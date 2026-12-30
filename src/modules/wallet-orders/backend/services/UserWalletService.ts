import {
  userRepository,
  InsufficientBalanceError,
  newId,
} from '@/modules/wallet-orders/backend/repositories/UserRepository';
import { getDb } from '@/backend/db/schema';
import { PG_CHECK_VIOLATION, pgErrorCode } from '@/backend/db/sql';

/** Profile mẫu luôn mở khóa miễn phí. */
const FREE_PROFILE_IDS = ['benchy'];

class UserWalletService {
  async getBalance(userId: string): Promise<number> {
    return userRepository.getBalance(userId);
  }

  async getUnlockedProfiles(userId: string): Promise<string[]> {
    const db = await getDb();
    const rows = await db.query<{ profile_id: string }>(
      `SELECT profile_id FROM lm_profile_unlocks WHERE user_id = $1 ORDER BY created_at`,
      [userId]
    );
    return Array.from(new Set([...FREE_PROFILE_IDS, ...rows.map((r) => r.profile_id)]));
  }

  async hasUnlocked(profileId: string, userId: string): Promise<boolean> {
    if (FREE_PROFILE_IDS.includes(profileId)) return true;
    const db = await getDb();
    const rows = await db.query(
      `SELECT 1 FROM lm_profile_unlocks WHERE user_id = $1 AND profile_id = $2`,
      [userId, profileId]
    );
    return rows.length > 0;
  }

  /** Mở khóa profile: ghi nhận + trừ tiền trong 1 câu lệnh (không trừ 2 lần khi bấm liên tục). */
  async unlock(profileId: string, cost: number, userId: string): Promise<{ success: boolean; error?: string }> {
    if (await this.hasUnlocked(profileId, userId)) return { success: true };
    const db = await getDb();
    try {
      await db.query(
        `WITH ins AS (
           INSERT INTO lm_profile_unlocks (user_id, profile_id) VALUES ($1, $2)
           ON CONFLICT DO NOTHING RETURNING user_id
         ), charge AS (
           UPDATE lm_users SET wallet_balance_vnd = wallet_balance_vnd - $3, updated_at = now()
           FROM ins WHERE lm_users.id = ins.user_id RETURNING lm_users.id
         )
         INSERT INTO lm_wallet_tx (id, user_id, amount_vnd, method, type, status, description)
         SELECT $4, id, $3, 'wallet', 'profile_unlock', 'completed', $5 FROM charge`,
        [userId, profileId, cost, newId('tx'), `Mở khóa Profile In Pro: ${profileId}`]
      );
      return { success: true };
    } catch (err) {
      if (pgErrorCode(err) === PG_CHECK_VIOLATION) {
        return { success: false, error: 'Số dư ví không đủ' };
      }
      throw err;
    }
  }

  /** Khóa lại profile và hoàn tiền — chỉ hoàn nếu thực sự xóa được bản ghi mở khóa. */
  async lock(profileId: string, refund: number, userId: string): Promise<void> {
    if (FREE_PROFILE_IDS.includes(profileId)) return;
    const db = await getDb();
    await db.query(
      `WITH del AS (
         DELETE FROM lm_profile_unlocks WHERE user_id = $1 AND profile_id = $2 RETURNING user_id
       ), credit AS (
         UPDATE lm_users SET wallet_balance_vnd = wallet_balance_vnd + $3, updated_at = now()
         FROM del WHERE lm_users.id = del.user_id RETURNING lm_users.id
       )
       INSERT INTO lm_wallet_tx (id, user_id, amount_vnd, method, type, status, description)
       SELECT $4, id, $3, 'wallet', 'deposit', 'completed', $5 FROM credit`,
      [userId, profileId, refund, newId('tx'), `Hoàn tiền khóa lại Profile: ${profileId}`]
    );
  }

  async deduct(
    amount: number,
    reason: string,
    userId: string
  ): Promise<{ success: boolean; newBalance: number; error?: string }> {
    const value = Math.round(Number(amount));
    if (!Number.isFinite(value) || value <= 0) {
      return { success: false, newBalance: await this.getBalance(userId), error: 'Số tiền không hợp lệ' };
    }
    try {
      const newBalance = await userRepository.adjustBalance(userId, -value, reason, 'withdraw');
      return { success: true, newBalance };
    } catch (err) {
      if (err instanceof InsufficientBalanceError) {
        return { success: false, newBalance: err.balanceVnd, error: 'Số dư ví không đủ' };
      }
      throw err;
    }
  }

  async deposit(amount: number, reason: string, userId: string): Promise<number> {
    const value = Math.round(Number(amount));
    if (!Number.isFinite(value) || value <= 0) {
      throw new Error('Số tiền không hợp lệ');
    }
    return userRepository.adjustBalance(userId, value, reason, 'deposit');
  }
}

export const userWalletService = new UserWalletService();
