import { getSqlExecutor, SqlExecutor } from './sql';
import { hashPasswordScrypt, isScryptHash } from '@/backend/services/auth/password';
import { WORKSHOP_PRINTERS } from '@/backend/domain/order';

/**
 * Schema quan hệ cho tài khoản / ví / đơn hàng (thay cho các bảng JSONB "snapshot" cũ
 * laymor_users_store & laymor_orders_store vốn bị ghi đè lẫn nhau giữa các instance serverless).
 *
 * Tăng SCHEMA_VERSION mỗi khi đổi DDL; mọi câu lệnh đều idempotent.
 */
const SCHEMA_VERSION = 1;

const DDL: string[] = [
  `CREATE TABLE IF NOT EXISTS lm_meta (
    key TEXT PRIMARY KEY,
    value JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS lm_users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    password_hash TEXT,
    name TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'mod', 'seller', 'staff', 'user')),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
    avatar TEXT NOT NULL DEFAULT '',
    phone TEXT,
    address TEXT,
    google_id TEXT,
    seller_store_name TEXT,
    seller_rating NUMERIC(3, 2),
    wallet_balance_vnd BIGINT NOT NULL DEFAULT 0 CHECK (wallet_balance_vnd >= 0),
    seller_pending_balance_vnd BIGINT NOT NULL DEFAULT 0 CHECK (seller_pending_balance_vnd >= 0),
    allowed_modules JSONB,
    allowed_features JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS lm_users_username_key ON lm_users (lower(username))`,
  `CREATE INDEX IF NOT EXISTS lm_users_email_idx ON lm_users (lower(email))`,
  `CREATE TABLE IF NOT EXISTS lm_wallet_tx (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    amount_vnd BIGINT NOT NULL CHECK (amount_vnd >= 0),
    method TEXT NOT NULL,
    type TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending', 'completed', 'failed', 'cancelled')),
    description TEXT NOT NULL DEFAULT '',
    transfer_content TEXT,
    transfer_key TEXT,
    external_ref TEXT,
    meta JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS lm_wallet_tx_external_ref_key ON lm_wallet_tx (external_ref) WHERE external_ref IS NOT NULL`,
  `CREATE UNIQUE INDEX IF NOT EXISTS lm_wallet_tx_transfer_key ON lm_wallet_tx (transfer_key) WHERE transfer_key IS NOT NULL`,
  `CREATE INDEX IF NOT EXISTS lm_wallet_tx_user_idx ON lm_wallet_tx (user_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS lm_orders (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    payment_method TEXT NOT NULL,
    payment_status TEXT NOT NULL CHECK (payment_status IN ('pending', 'paid', 'refunded')),
    fulfillment_status TEXT NOT NULL,
    total_amount_vnd BIGINT NOT NULL CHECK (total_amount_vnd >= 0),
    data JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS lm_orders_user_idx ON lm_orders (user_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS lm_printers (
    id TEXT PRIMARY KEY,
    data JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS lm_profile_unlocks (
    user_id TEXT NOT NULL,
    profile_id TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, profile_id)
  )`,
  `CREATE TABLE IF NOT EXISTS lm_withdrawals (
    id TEXT PRIMARY KEY,
    seller_id TEXT NOT NULL,
    amount_vnd BIGINT NOT NULL CHECK (amount_vnd > 0),
    status TEXT NOT NULL CHECK (status IN ('pending', 'completed', 'rejected')),
    data JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    completed_at TIMESTAMPTZ
  )`,
  `CREATE INDEX IF NOT EXISTS lm_withdrawals_seller_idx ON lm_withdrawals (seller_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS lm_rate_limits (
    key TEXT PRIMARY KEY,
    count INT NOT NULL,
    window_start TIMESTAMPTZ NOT NULL
  )`,
];

/** Tài khoản / dữ liệu mẫu từng viết cứng trong mã nguồn (mật khẩu đã lộ) — KHÔNG được nhập sang bảng mới. */
export const LEGACY_SEED_USER_IDS = new Set([
  'usr-admin-1',
  'usr-trainer-1',
  'usr-trainer-2',
  'usr-trainer-3',
  'usr-mod-1',
  'usr-seller-1',
  'usr-staff-1',
  'usr-customer-1',
]);
const LEGACY_SEED_ORDER_IDS = new Set(['DH3D-778921', 'DH3D-882104', 'DH3D-319982']);
const LEGACY_SEED_WITHDRAWAL_IDS = new Set(['wdr-101', 'wdr-102']);

export const MASTER_ADMIN_ID = 'usr-admin-1';

/** Chuẩn hóa nội dung chuyển khoản để so khớp (ngân hàng hay bỏ dấu cách / ký tự đặc biệt). */
export function normalizeTransferKey(content: string): string {
  return (content || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

async function tableExists(db: SqlExecutor, name: string): Promise<boolean> {
  const rows = await db.query<{ reg: string | null }>(`SELECT to_regclass($1)::text AS reg`, [name]);
  return Boolean(rows[0]?.reg);
}

type LegacyRecord = Record<string, unknown>;

function asArray(value: unknown): LegacyRecord[] {
  return Array.isArray(value) ? (value.filter((v) => v && typeof v === 'object') as LegacyRecord[]) : [];
}

function str(v: unknown): string | null {
  return typeof v === 'string' && v.length > 0 ? v : null;
}

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
}

/**
 * Nhập 1 lần dữ liệu thật từ các bảng snapshot JSONB cũ (nếu có) sang bảng quan hệ mới.
 * Bỏ qua toàn bộ tài khoản / đơn / giao dịch mẫu. Idempotent nhờ ON CONFLICT DO NOTHING + cờ lm_meta.
 */
async function importLegacySnapshots(db: SqlExecutor): Promise<void> {
  const done = await db.query(`SELECT 1 FROM lm_meta WHERE key = 'legacy_import_v1'`);
  if (done.length > 0) return;

  const summary = { users: 0, transactions: 0, orders: 0, printers: 0, withdrawals: 0 };

  if (await tableExists(db, 'public.laymor_users_store')) {
    const rows = await db.query<{ payload: { users?: unknown; transactions?: unknown } }>(
      `SELECT payload FROM laymor_users_store WHERE id = 'primary' LIMIT 1`
    );
    const payload = rows[0]?.payload || {};
    const users = asArray(payload.users).filter((u) => str(u.id) && !LEGACY_SEED_USER_IDS.has(String(u.id)));
    const importedIds = new Set(users.map((u) => String(u.id)));
    const mappedUsers = users.map((u) => {
      const rawPass = str(u.password);
      return {
        id: String(u.id),
        username: str(u.username) || String(u.id),
        email: str(u.email) || '',
        password_hash: rawPass ? (isScryptHash(rawPass) ? rawPass : hashPasswordScrypt(rawPass)) : null,
        name: str(u.name) || '',
        role: ['admin', 'mod', 'seller', 'staff', 'user'].includes(String(u.role)) ? String(u.role) : 'user',
        status: u.status === 'suspended' ? 'suspended' : 'active',
        avatar: str(u.avatar) || '',
        phone: str(u.phone),
        address: str(u.address),
        google_id: str(u.googleId),
        seller_store_name: str(u.sellerStoreName),
        wallet_balance_vnd: num(u.walletBalanceVnd),
        seller_pending_balance_vnd: num(u.sellerPendingBalanceVnd),
        allowed_modules: u.allowedModules ?? null,
        allowed_features: u.allowedFeatures ?? null,
        created_at: str(u.createdAt) || new Date().toISOString(),
      };
    });
    if (mappedUsers.length > 0) {
      const inserted = await db.query(
        `INSERT INTO lm_users (id, username, email, password_hash, name, role, status, avatar, phone, address,
           google_id, seller_store_name, wallet_balance_vnd, seller_pending_balance_vnd, allowed_modules,
           allowed_features, created_at)
         SELECT id, username, email, password_hash, name, role, status, avatar, phone, address,
           google_id, seller_store_name, wallet_balance_vnd, seller_pending_balance_vnd, allowed_modules,
           allowed_features, created_at
         FROM jsonb_to_recordset($1::jsonb) AS x(id text, username text, email text, password_hash text, name text,
           role text, status text, avatar text, phone text, address text, google_id text, seller_store_name text,
           wallet_balance_vnd bigint, seller_pending_balance_vnd bigint, allowed_modules jsonb,
           allowed_features jsonb, created_at timestamptz)
         ON CONFLICT DO NOTHING
         RETURNING id`,
        [JSON.stringify(mappedUsers)]
      );
      summary.users = inserted.length;
    }

    const txs = asArray(payload.transactions)
      .filter((t) => str(t.id) && !String(t.id).startsWith('tx-init-') && importedIds.has(String(t.userId)))
      .map((t) => {
        const description = str(t.description) || '';
        const refMatch = description.match(/\[Mã GD: ([^\]]+)\]/);
        const transferContent = str(t.transferContent);
        return {
          id: String(t.id),
          user_id: String(t.userId),
          amount_vnd: num(t.amountVnd),
          method: str(t.method) || 'wallet',
          type: str(t.type) || 'deposit',
          status: ['pending', 'completed', 'failed', 'cancelled'].includes(String(t.status)) ? String(t.status) : 'failed',
          description,
          transfer_content: transferContent,
          transfer_key: transferContent ? normalizeTransferKey(transferContent) : null,
          external_ref: refMatch ? refMatch[1] : null,
          meta: {
            qrCodeUrl: t.qrCodeUrl,
            accountNumber: t.accountNumber,
            accountName: t.accountName,
            bankName: t.bankName,
          },
          created_at: str(t.createdAt) || new Date().toISOString(),
          updated_at: str(t.updatedAt) || str(t.createdAt) || new Date().toISOString(),
        };
      });
    if (txs.length > 0) {
      const inserted = await db.query(
        `INSERT INTO lm_wallet_tx (id, user_id, amount_vnd, method, type, status, description, transfer_content,
           transfer_key, external_ref, meta, created_at, updated_at)
         SELECT id, user_id, amount_vnd, method, type, status, description, transfer_content, transfer_key,
           external_ref, meta, created_at, updated_at
         FROM jsonb_to_recordset($1::jsonb) AS x(id text, user_id text, amount_vnd bigint, method text, type text,
           status text, description text, transfer_content text, transfer_key text, external_ref text, meta jsonb,
           created_at timestamptz, updated_at timestamptz)
         ON CONFLICT DO NOTHING
         RETURNING id`,
        [JSON.stringify(txs)]
      );
      summary.transactions = inserted.length;
    }
  }

  if (await tableExists(db, 'public.laymor_orders_store')) {
    const rows = await db.query<{ payload: { orders?: unknown; printers?: unknown } }>(
      `SELECT payload FROM laymor_orders_store WHERE id = 'primary' LIMIT 1`
    );
    const payload = rows[0]?.payload || {};
    const orders = asArray(payload.orders)
      .filter((o) => str(o.id) && !LEGACY_SEED_ORDER_IDS.has(String(o.id)))
      .map((o) => ({
        id: String(o.id),
        user_id: str(o.userId) || 'unknown',
        payment_method: str(o.paymentMethod) || 'wallet',
        payment_status: ['pending', 'paid', 'refunded'].includes(String(o.paymentStatus)) ? String(o.paymentStatus) : 'pending',
        fulfillment_status: str(o.fulfillmentStatus) || 'pending_review',
        total_amount_vnd: num(o.totalAmountVnd),
        data: o,
        created_at: str(o.createdAt) || new Date().toISOString(),
        updated_at: str(o.updatedAt) || str(o.createdAt) || new Date().toISOString(),
      }));
    if (orders.length > 0) {
      const inserted = await db.query(
        `INSERT INTO lm_orders (id, user_id, payment_method, payment_status, fulfillment_status, total_amount_vnd,
           data, created_at, updated_at)
         SELECT id, user_id, payment_method, payment_status, fulfillment_status, total_amount_vnd, data,
           created_at, updated_at
         FROM jsonb_to_recordset($1::jsonb) AS x(id text, user_id text, payment_method text, payment_status text,
           fulfillment_status text, total_amount_vnd bigint, data jsonb, created_at timestamptz, updated_at timestamptz)
         ON CONFLICT DO NOTHING
         RETURNING id`,
        [JSON.stringify(orders)]
      );
      summary.orders = inserted.length;
    }
    const printers = asArray(payload.printers).filter((p) => str(p.id));
    if (printers.length > 0) {
      const inserted = await db.query(
        `INSERT INTO lm_printers (id, data)
         SELECT x->>'id', x FROM jsonb_array_elements($1::jsonb) AS x
         ON CONFLICT DO NOTHING RETURNING id`,
        [JSON.stringify(printers)]
      );
      summary.printers = inserted.length;
    }
  }

  if (await tableExists(db, 'public.shop_catalog_store')) {
    const rows = await db.query<{ payload: { sellerWithdrawals?: unknown } }>(
      `SELECT payload FROM shop_catalog_store WHERE id = 'primary' LIMIT 1`
    );
    const wdrs = asArray(rows[0]?.payload?.sellerWithdrawals)
      .filter((w) => str(w.id) && !LEGACY_SEED_WITHDRAWAL_IDS.has(String(w.id)) && num(w.amountVnd) > 0)
      .map((w) => ({
        id: String(w.id),
        seller_id: str(w.sellerId) || 'unknown',
        amount_vnd: num(w.amountVnd),
        status: ['pending', 'completed', 'rejected'].includes(String(w.status)) ? String(w.status) : 'pending',
        data: w,
        created_at: str(w.createdAt) || new Date().toISOString(),
        completed_at: str(w.completedAt),
      }));
    if (wdrs.length > 0) {
      const inserted = await db.query(
        `INSERT INTO lm_withdrawals (id, seller_id, amount_vnd, status, data, created_at, completed_at)
         SELECT id, seller_id, amount_vnd, status, data, created_at, completed_at
         FROM jsonb_to_recordset($1::jsonb) AS x(id text, seller_id text, amount_vnd bigint, status text, data jsonb,
           created_at timestamptz, completed_at timestamptz)
         ON CONFLICT DO NOTHING RETURNING id`,
        [JSON.stringify(wdrs)]
      );
      summary.withdrawals = inserted.length;
    }
  }

  await db.query(
    `INSERT INTO lm_meta (key, value) VALUES ('legacy_import_v1', $1::jsonb) ON CONFLICT (key) DO NOTHING`,
    [JSON.stringify({ ...summary, at: new Date().toISOString() })]
  );
  console.info('[DB] Đã nhập dữ liệu cũ sang bảng quan hệ:', summary);
}

async function seedPrintersIfEmpty(db: SqlExecutor): Promise<void> {
  await db.query(
    `INSERT INTO lm_printers (id, data)
     SELECT x->>'id', x FROM jsonb_array_elements($1::jsonb) AS x
     WHERE NOT EXISTS (SELECT 1 FROM lm_printers)
     ON CONFLICT DO NOTHING`,
    [JSON.stringify(WORKSHOP_PRINTERS.map((p) => ({ ...p, status: 'idle', currentOrderId: undefined, currentProgressPercent: undefined })))]
  );
}

/**
 * Tạo / cập nhật tài khoản Admin chính từ biến môi trường:
 *   ADMIN_USERNAME + ADMIN_PASSWORD_HASH (khuyên dùng, tạo bằng `npm run admin:hash`)
 *   hoặc ADMIN_PASSWORD (mật khẩu thô, sẽ được băm khi khởi động).
 * Biến môi trường là nguồn sự thật duy nhất cho mật khẩu Admin chính.
 */
async function ensureMasterAdmin(db: SqlExecutor): Promise<void> {
  const username = (process.env.ADMIN_USERNAME || '').trim();
  const hashEnv = (process.env.ADMIN_PASSWORD_HASH || '').trim();
  const plainEnv = process.env.ADMIN_PASSWORD || '';
  if (!username || (!hashEnv && !plainEnv)) {
    console.warn('[DB] Chưa đặt ADMIN_USERNAME + ADMIN_PASSWORD_HASH — hệ thống không có tài khoản Admin chính.');
    return;
  }
  if (hashEnv && !isScryptHash(hashEnv)) {
    console.error('[DB] ADMIN_PASSWORD_HASH không đúng định dạng scrypt$<salt>$<hash>. Bỏ qua tạo Admin.');
    return;
  }
  if (!hashEnv && plainEnv.length < 12) {
    console.error('[DB] ADMIN_PASSWORD phải dài tối thiểu 12 ký tự. Bỏ qua tạo Admin.');
    return;
  }
  const passwordHash = hashEnv || hashPasswordScrypt(plainEnv);
  const email = (process.env.ADMIN_EMAIL || '').trim();
  try {
    await db.query(
      `INSERT INTO lm_users (id, username, email, password_hash, name, role, status, allowed_modules, allowed_features)
       VALUES ($1, $2, $3, $4, 'LAYMOR Admin', 'admin', 'active', $5::jsonb, $6::jsonb)
       ON CONFLICT (id) DO UPDATE SET
         username = EXCLUDED.username,
         password_hash = EXCLUDED.password_hash,
         email = CASE WHEN EXCLUDED.email <> '' THEN EXCLUDED.email ELSE lm_users.email END,
         role = 'admin',
         status = 'active',
         updated_at = now()`,
      [
        MASTER_ADMIN_ID,
        username,
        email,
        passwordHash,
        JSON.stringify({
          studio: true, dsim: true, shop: true, services: true, marketplace: true,
          trends: true, seller_hub: true, wallet: true, admin_hub: true,
        }),
        JSON.stringify({
          canEditPrintProfile: true, canExport3MF: true, canSubmitDefectKnowledge: true,
          canUseAI3DGenerator: true, canUseCrossReference: true, canOrderPrintService: true,
          canManageKnowledgeBase: true,
        }),
      ]
    );
  } catch (err) {
    console.error('[DB] Không tạo được Admin chính (có thể ADMIN_USERNAME trùng tài khoản khác):', err);
  }
}

async function migrate(db: SqlExecutor): Promise<void> {
  let currentVersion = 0;
  try {
    const rows = await db.query<{ value: { version?: number } }>(
      `SELECT value FROM lm_meta WHERE key = 'schema_version'`
    );
    currentVersion = Number(rows[0]?.value?.version || 0);
  } catch {
    currentVersion = 0;
  }

  if (currentVersion < SCHEMA_VERSION) {
    for (const stmt of DDL) {
      await db.query(stmt);
    }
    await importLegacySnapshots(db);
    await seedPrintersIfEmpty(db);
    await db.query(
      `INSERT INTO lm_meta (key, value) VALUES ('schema_version', $1::jsonb)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [JSON.stringify({ version: SCHEMA_VERSION })]
    );
  }
  await ensureMasterAdmin(db);
}

let readyPromise: Promise<SqlExecutor> | null = null;

/** Trả về executor đã sẵn sàng (schema + Admin chính đã đảm bảo). Gọi ở đầu mọi thao tác DB. */
export function getDb(): Promise<SqlExecutor> {
  if (!readyPromise) {
    readyPromise = (async () => {
      const db = await getSqlExecutor();
      await migrate(db);
      return db;
    })().catch((err) => {
      readyPromise = null;
      throw err;
    });
  }
  return readyPromise;
}

/** Dùng cho test: reset trạng thái khởi tạo. */
export function resetDbForTesting(): void {
  readyPromise = null;
}
