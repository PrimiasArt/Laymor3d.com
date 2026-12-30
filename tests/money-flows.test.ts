/**
 * Kiểm thử luồng tiền / tài khoản / đơn hàng trên Postgres thật (PGlite trong bộ nhớ).
 * Chạy: npm run test:db
 */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { createPgliteExecutorFrom, setSqlExecutorForTesting, SqlExecutor } from '@/backend/db/sql';
import { getDb, resetDbForTesting, MASTER_ADMIN_ID } from '@/backend/db/schema';
import { hashPasswordScrypt } from '@/backend/services/auth/password';
import { userRepository, InsufficientBalanceError } from '@/modules/wallet-orders/backend/repositories/UserRepository';
import { orderRepository } from '@/modules/wallet-orders/backend/repositories/OrderRepository';
import { withdrawalRepository } from '@/modules/wallet-orders/backend/repositories/WithdrawalRepository';
import { userWalletService } from '@/modules/wallet-orders/backend/services/UserWalletService';
import { priceCart } from '@/modules/shop/backend/cartPricing';
import { LAYMOR_FILAMENTS_CATALOG } from '@/backend/domain/laymor-catalog';
import { consumeRateLimit } from '@/backend/services/security/rateLimit';
import { createSignedSsoToken, verifySignedSsoToken } from '@/backend/services/auth/sessionGuard';

let db: SqlExecutor;

before(async () => {
  process.env.ADMIN_USERNAME = 'boss';
  process.env.ADMIN_PASSWORD_HASH = hashPasswordScrypt('correct-horse-battery');
  const pg = new PGlite();
  const exec = createPgliteExecutorFrom(pg);

  // Giả lập dữ liệu snapshot JSONB cũ để kiểm tra bước nhập dữ liệu.
  await exec.query(`CREATE TABLE laymor_users_store (id VARCHAR(64) PRIMARY KEY, payload JSONB NOT NULL)`);
  await exec.query(`INSERT INTO laymor_users_store VALUES ('primary', $1::jsonb)`, [
    JSON.stringify({
      users: [
        { id: 'usr-admin-1', username: 'hlcai_admin', password: 'leaked', role: 'admin', walletBalanceVnd: 50000000 },
        { id: 'usr-customer-1', username: 'demo_user', password: 'user_2026', role: 'user', walletBalanceVnd: 250000 },
        { id: 'usr-real-1', username: 'khach_that', email: 'kt@example.com', password: 'plainpass1', role: 'user', walletBalanceVnd: 120000, status: 'active', createdAt: '2026-05-01T00:00:00.000Z' },
      ],
      transactions: [
        { id: 'tx-init-2', userId: 'usr-admin-1', amountVnd: 50000000, type: 'deposit', status: 'completed', method: 'wallet' },
        { id: 'tx-real-1', userId: 'usr-real-1', amountVnd: 120000, type: 'deposit', status: 'completed', method: 'vietqr', description: 'Nạp [Mã GD: FT123]' },
      ],
    }),
  ]);
  setSqlExecutorForTesting(exec);
  resetDbForTesting();
  db = await getDb();
});

async function makeUser(username: string, balance = 0) {
  const res = await userRepository.createUser(username, `${username}@example.com`, 'user', undefined, {
    username,
    password: 'password-123',
    walletBalanceVnd: balance,
  });
  assert.ok(res.user, res.error);
  return res.user!;
}

test('nhập dữ liệu cũ: bỏ tài khoản mẫu, giữ khách thật, băm lại mật khẩu thô', async () => {
  const demo = await userRepository.getUserById('usr-customer-1');
  assert.equal(demo, undefined);
  const real = await userRepository.getUserById('usr-real-1');
  assert.equal(real?.walletBalanceVnd, 120000);
  const login = await userRepository.authenticate('khach_that', 'plainpass1');
  assert.ok(login.user);
  const rows = await db.query<{ password_hash: string }>(`SELECT password_hash FROM lm_users WHERE id = 'usr-real-1'`);
  assert.ok(rows[0].password_hash.startsWith('scrypt$'));
  assert.equal(await userRepository.hasProcessedExternalReference('FT123'), true);
  const seedTx = await userRepository.getTransactionById('tx-init-2');
  assert.equal(seedTx, undefined);
});

test('Admin chính lấy từ biến môi trường, mật khẩu cũ bị vô hiệu', async () => {
  const admin = await userRepository.getUserById(MASTER_ADMIN_ID);
  assert.equal(admin?.username, 'boss');
  assert.equal(admin?.role, 'admin');
  assert.equal(admin?.walletBalanceVnd, 0);
  assert.ok((await userRepository.authenticate('boss', 'correct-horse-battery')).user);
  assert.ok((await userRepository.authenticate('hlcai_admin', 'hlcai_2026.!@#')).error);
  const upd = await userRepository.updateUser(MASTER_ADMIN_ID, { password: 'new-password-1' });
  assert.ok(upd.error);
});

test('token phiên chỉ tin id; chữ ký sai bị từ chối', async () => {
  const u = await makeUser('token_user');
  const token = createSignedSsoToken(u);
  assert.equal(verifySignedSsoToken(token)?.id, u.id);
  const [payload] = token.split('.');
  const forged = Buffer.from(JSON.stringify({ id: u.id, role: 'admin', exp: Date.now() + 1e6 })).toString('base64url');
  assert.equal(verifySignedSsoToken(`${forged}.${token.split('.')[1]}`), null);
  assert.equal(verifySignedSsoToken(`${payload}.xxx`), null);
});

test('giá giỏ hàng tính ở server, bỏ qua giá client gửi', () => {
  const fil = LAYMOR_FILAMENTS_CATALOG[0];
  const priced = priceCart([{ id: fil.id, quantity: 2, priceVnd: -999999, title: 'hack' }]);
  assert.ok(!('error' in priced));
  if (!('error' in priced)) {
    assert.equal(priced.totalAmountVnd, fil.priceVnd * 2);
    assert.equal(priced.items[0].priceVnd, fil.priceVnd);
  }
  assert.ok('error' in priceCart([{ id: 'khong-ton-tai', quantity: 1 }]));
  assert.ok('error' in priceCart([{ id: fil.id, quantity: -3 }]));
  assert.ok('error' in priceCart([]));
});

test('thanh toán ví: thiếu tiền bị từ chối, đủ tiền trừ đúng 1 lần', async () => {
  const u = await makeUser('buyer1', 100000);
  await assert.rejects(
    orderRepository.placeOrder({
      userId: u.id, customerName: 'A', customerPhone: '1', customerAddress: 'x',
      items: [], totalAmountVnd: 150000, paymentMethod: 'wallet',
    }),
    InsufficientBalanceError
  );
  assert.equal(await userRepository.getBalance(u.id), 100000);
  assert.equal((await orderRepository.getOrdersByUser(u.id)).length, 0);

  const { order, newBalanceVnd } = await orderRepository.placeOrder({
    userId: u.id, customerName: 'A', customerPhone: '1', customerAddress: 'x',
    items: [], totalAmountVnd: 60000, paymentMethod: 'wallet',
  });
  assert.equal(newBalanceVnd, 40000);
  assert.equal(order.paymentStatus, 'paid');
});

test('đơn chuyển khoản / COD ở trạng thái chờ thanh toán, hủy không hoàn tiền vào ví', async () => {
  const u = await makeUser('buyer_qr', 0);
  const { order } = await orderRepository.placeOrder({
    userId: u.id, customerName: 'A', customerPhone: '1', customerAddress: 'x',
    items: [], totalAmountVnd: 500000, paymentMethod: 'vietqr',
  });
  assert.equal(order.paymentStatus, 'pending');
  const res = await orderRepository.cancelOrder(order.id);
  assert.equal(res.success, true);
  assert.equal(res.refundedAmount, 0);
  assert.equal(await userRepository.getBalance(u.id), 0);
});

test('hủy đơn đồng thời chỉ hoàn tiền 1 lần, thu hồi ký quỹ seller', async () => {
  const seller = await makeUser('seller_x', 0);
  const u = await makeUser('buyer2', 200000);
  const { order } = await orderRepository.placeOrder({
    userId: u.id, customerName: 'A', customerPhone: '1', customerAddress: 'x',
    items: [], totalAmountVnd: 100000, paymentMethod: 'wallet', sellerPayouts: { [seller.id]: 92000 },
  });
  assert.equal((await userRepository.getUserById(seller.id))?.sellerPendingBalanceVnd, 92000);
  const results = await Promise.all([1, 2, 3, 4].map(() => orderRepository.cancelOrder(order.id)));
  assert.equal(results.filter((r) => r.success).length, 1);
  assert.equal(await userRepository.getBalance(u.id), 200000);
  assert.equal((await userRepository.getUserById(seller.id))?.sellerPendingBalanceVnd, 0);
});

test('nạp tiền: webhook trùng mã / gọi lặp chỉ cộng 1 lần, khớp nội dung bị bỏ dấu cách', async () => {
  const u = await makeUser('depositor', 0);
  const tx = await userRepository.createPendingDeposit({
    userId: u.id, amountVnd: 300000, method: 'vietqr', description: 'Nạp', transferContent: 'LAYMOR NAP ABCDEFGH23',
  });
  const found = await userRepository.findPendingDepositByTransferContent('MBVCB.123.laymornapabcdefgh23.CT tu ...');
  assert.equal(found?.id, tx.id);
  const r = await Promise.all([
    userRepository.completeDeposit(tx.id, 'sepay:REF1'),
    userRepository.completeDeposit(tx.id, 'sepay:REF1'),
    userRepository.completeDeposit(tx.id, 'sepay:REF2'),
  ]);
  assert.equal(r.filter((x) => x.ok && !x.alreadyCompleted).length, 1);
  assert.equal(await userRepository.getBalance(u.id), 300000);

  const tx2 = await userRepository.createPendingDeposit({
    userId: u.id, amountVnd: 50000, method: 'vietqr', description: 'Nạp', transferContent: 'LAYMOR NAP ZZZZZZZZ22',
  });
  const dup = await userRepository.completeDeposit(tx2.id, 'sepay:REF1');
  assert.equal(dup.duplicateRef, true);
  assert.equal(await userRepository.getBalance(u.id), 300000);
});

test('trừ / rút tiền song song không làm số dư âm', async () => {
  const u = await makeUser('spender', 100000);
  const results = await Promise.all(
    [1, 2, 3, 4, 5].map(() => userWalletService.deduct(30000, 'test', u.id))
  );
  assert.equal(results.filter((r) => r.success).length, 3);
  assert.equal(await userRepository.getBalance(u.id), 10000);
  assert.equal((await userWalletService.deduct(-5000, 'neg', u.id)).success, false);
  await assert.rejects(
    withdrawalRepository.create({ sellerId: u.id, sellerName: 'x', amountVnd: 50000, bankName: 'MB', bankAccount: '1', accountHolder: 'x' }),
    InsufficientBalanceError
  );
});

test('mở khóa profile bấm liên tục chỉ trừ 1 lần, khóa lại hoàn 1 lần', async () => {
  const u = await makeUser('unlocker', 5000);
  await Promise.all([1, 2, 3].map(() => userWalletService.unlock('pro-x', 1000, u.id)));
  assert.equal(await userRepository.getBalance(u.id), 4000);
  await Promise.all([1, 2].map(() => userWalletService.lock('pro-x', 1000, u.id)));
  assert.equal(await userRepository.getBalance(u.id), 5000);
});

test('rate limit đếm chung và chặn khi vượt ngưỡng', async () => {
  const results = [];
  for (let i = 0; i < 4; i++) results.push(await consumeRateLimit('t:key', 3, 60));
  assert.deepEqual(results.map((r) => r.allowed), [true, true, true, false]);
});

test('không tạo trùng username (không phân biệt hoa thường)', async () => {
  await makeUser('Unique_Name');
  const dup = await userRepository.createUser('x', '', 'user', undefined, { username: 'unique_name', password: 'password-123' });
  assert.ok(dup.error);
});
