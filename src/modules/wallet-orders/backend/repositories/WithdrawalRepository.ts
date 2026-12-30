import { ISellerWithdrawal } from '@/backend/domain/shop';
import { getDb } from '@/backend/db/schema';
import { PG_CHECK_VIOLATION, pgErrorCode } from '@/backend/db/sql';
import {
  InsufficientBalanceError,
  newId,
  userRepository,
} from '@/modules/wallet-orders/backend/repositories/UserRepository';

interface WithdrawalRow {
  id: string;
  seller_id: string;
  amount_vnd: string | number;
  status: ISellerWithdrawal['status'];
  data: ISellerWithdrawal;
  created_at: string | Date;
  completed_at: string | Date | null;
}

function toIso(v: string | Date): string {
  return v instanceof Date ? v.toISOString() : new Date(v).toISOString();
}

function rowToWithdrawal(row: WithdrawalRow): ISellerWithdrawal {
  return {
    ...row.data,
    id: row.id,
    sellerId: row.seller_id,
    amountVnd: Number(row.amount_vnd),
    status: row.status,
    createdAt: toIso(row.created_at),
    completedAt: row.completed_at ? toIso(row.completed_at) : undefined,
  };
}

class WithdrawalRepository {
  /** Trừ số dư + tạo lệnh rút + ghi lịch sử trong 1 transaction. */
  async create(params: {
    sellerId: string;
    sellerName: string;
    amountVnd: number;
    bankName: string;
    bankAccount: string;
    accountHolder: string;
    notes?: string;
  }): Promise<{ withdrawal: ISellerWithdrawal; newBalanceVnd: number }> {
    const amount = Math.round(Number(params.amountVnd));
    if (!Number.isFinite(amount) || amount <= 0) throw new Error('Số tiền rút không hợp lệ');
    const id = newId('WDR');
    const withdrawal: ISellerWithdrawal = {
      id,
      sellerId: params.sellerId,
      sellerName: params.sellerName,
      amountVnd: amount,
      bankName: String(params.bankName || '').slice(0, 120),
      bankAccount: String(params.bankAccount || '').slice(0, 64),
      accountHolder: String(params.accountHolder || '').toUpperCase().slice(0, 120),
      status: 'pending',
      createdAt: new Date().toISOString(),
      notes: params.notes ? String(params.notes).slice(0, 1000) : undefined,
    };
    const db = await getDb();
    try {
      const results = await db.transaction([
        {
          text: `UPDATE lm_users SET wallet_balance_vnd = wallet_balance_vnd - $2, updated_at = now()
                 WHERE id = $1 RETURNING wallet_balance_vnd`,
          params: [params.sellerId, amount],
        },
        {
          text: `INSERT INTO lm_withdrawals (id, seller_id, amount_vnd, status, data)
                 SELECT $1, $2, $3, 'pending', $4::jsonb WHERE EXISTS (SELECT 1 FROM lm_users WHERE id = $2)
                 RETURNING id`,
          params: [id, params.sellerId, amount, JSON.stringify(withdrawal)],
        },
        {
          text: `INSERT INTO lm_wallet_tx (id, user_id, amount_vnd, method, type, status, description)
                 SELECT $1, $2, $3, 'wallet', 'withdraw', 'completed', $4 WHERE EXISTS (SELECT 1 FROM lm_users WHERE id = $2)`,
          params: [newId('tx'), params.sellerId, amount, `Yêu cầu rút tiền #${id} về ${withdrawal.bankName} (${withdrawal.bankAccount})`],
        },
      ]);
      const balanceRow = results[0]?.[0] as { wallet_balance_vnd?: string } | undefined;
      if (!balanceRow || !results[1]?.length) throw new Error('Không tìm thấy tài khoản');
      return { withdrawal, newBalanceVnd: Number(balanceRow.wallet_balance_vnd) };
    } catch (err) {
      if (pgErrorCode(err) === PG_CHECK_VIOLATION) {
        throw new InsufficientBalanceError(await userRepository.getBalance(params.sellerId));
      }
      throw err;
    }
  }

  async list(sellerId?: string): Promise<ISellerWithdrawal[]> {
    const db = await getDb();
    const rows = sellerId
      ? await db.query<WithdrawalRow>(
          `SELECT * FROM lm_withdrawals WHERE seller_id = $1 ORDER BY created_at DESC LIMIT 500`,
          [sellerId]
        )
      : await db.query<WithdrawalRow>(`SELECT * FROM lm_withdrawals ORDER BY created_at DESC LIMIT 1000`);
    return rows.map(rowToWithdrawal);
  }

  async approve(id: string): Promise<boolean> {
    const db = await getDb();
    const rows = await db.query(
      `UPDATE lm_withdrawals SET status = 'completed', completed_at = now(),
         data = data || jsonb_build_object('status', 'completed')
       WHERE id = $1 AND status = 'pending' RETURNING id`,
      [id]
    );
    return rows.length > 0;
  }
}

export const withdrawalRepository = new WithdrawalRepository();
