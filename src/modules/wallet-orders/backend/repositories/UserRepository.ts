import crypto from 'node:crypto';
import {
  IUser,
  UserRole,
  DEFAULT_USER_FEATURE_PERMISSIONS,
  IUserFeaturePermissions,
} from '@/backend/domain/user';
import { SystemModuleKey, DEFAULT_MODULE_PERMISSIONS } from '@/backend/domain/config';
import { IPaymentTransaction, PaymentMethod, TransactionStatus, TransactionType } from '@/backend/domain/payment';
import { getDb, MASTER_ADMIN_ID, normalizeTransferKey } from '@/backend/db/schema';
import { PG_CHECK_VIOLATION, PG_UNIQUE_VIOLATION, pgErrorCode } from '@/backend/db/sql';
import { hashPasswordScrypt, isScryptHash, verifyPasswordScrypt } from '@/backend/services/auth/password';

export { hashPasswordScrypt, verifyPasswordScrypt };

export const VALID_ROLES: UserRole[] = ['admin', 'mod', 'seller', 'staff', 'user'];

export function isMasterAdminId(id?: string | null): boolean {
  return id === MASTER_ADMIN_ID;
}

export function sanitizeUserForClient(user: IUser): IUser {
  const { password: _omitted, ...safe } = user;
  return safe;
}

export class InsufficientBalanceError extends Error {
  constructor(public balanceVnd = 0) {
    super('Số dư ví không đủ');
    this.name = 'InsufficientBalanceError';
  }
}

interface UserRow {
  id: string;
  username: string;
  email: string;
  password_hash: string | null;
  name: string;
  role: UserRole;
  status: 'active' | 'suspended';
  avatar: string;
  phone: string | null;
  address: string | null;
  google_id: string | null;
  seller_store_name: string | null;
  seller_rating: string | number | null;
  wallet_balance_vnd: string | number;
  seller_pending_balance_vnd: string | number;
  allowed_modules: Partial<Record<SystemModuleKey, boolean>> | null;
  allowed_features: Partial<IUserFeaturePermissions> | null;
  created_at: string | Date;
}

interface TxRow {
  id: string;
  user_id: string;
  amount_vnd: string | number;
  method: PaymentMethod;
  type: TransactionType;
  status: TransactionStatus;
  description: string;
  transfer_content: string | null;
  external_ref: string | null;
  meta: Record<string, string | undefined> | null;
  created_at: string | Date;
  updated_at: string | Date;
}

function toIso(v: string | Date): string {
  return v instanceof Date ? v.toISOString() : new Date(v).toISOString();
}

function defaultModulesFor(role: UserRole): Partial<Record<SystemModuleKey, boolean>> {
  const mods: Partial<Record<SystemModuleKey, boolean>> = {};
  (Object.keys(DEFAULT_MODULE_PERMISSIONS) as SystemModuleKey[]).forEach((key) => {
    mods[key] = DEFAULT_MODULE_PERMISSIONS[key][role] ?? true;
  });
  return mods;
}

function rowToUser(row: UserRow, includePassword = false): IUser {
  const user: IUser = {
    id: row.id,
    username: row.username,
    name: row.name,
    email: row.email,
    role: row.role,
    avatar: row.avatar,
    walletBalanceVnd: Number(row.wallet_balance_vnd || 0),
    phone: row.phone || '',
    address: row.address || undefined,
    createdAt: toIso(row.created_at),
    status: row.status,
    googleId: row.google_id || undefined,
    sellerStoreName: row.seller_store_name || undefined,
    sellerRating: row.seller_rating !== null ? Number(row.seller_rating) : undefined,
    sellerPendingBalanceVnd: Number(row.seller_pending_balance_vnd || 0),
    allowedModules: { ...defaultModulesFor(row.role), ...(row.allowed_modules || {}) },
    allowedFeatures: {
      ...(DEFAULT_USER_FEATURE_PERMISSIONS[row.role] || DEFAULT_USER_FEATURE_PERMISSIONS.user),
      ...(row.allowed_features || {}),
    },
  };
  if (includePassword) user.password = row.password_hash || undefined;
  return user;
}

export function rowToTransaction(row: TxRow): IPaymentTransaction {
  let description = row.description || '';
  if (row.external_ref && row.status === 'completed' && !description.includes('[Mã GD:')) {
    description = `${description} [Mã GD: ${row.external_ref}]`;
  }
  return {
    id: row.id,
    userId: row.user_id,
    amountVnd: Number(row.amount_vnd || 0),
    method: row.method,
    type: row.type,
    status: row.status,
    description,
    transferContent: row.transfer_content || undefined,
    qrCodeUrl: row.meta?.qrCodeUrl,
    accountNumber: row.meta?.accountNumber,
    accountName: row.meta?.accountName,
    bankName: row.meta?.bankName,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

export function newId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`;
}

/** SQL chèn 1 dòng lịch sử ví (dùng lại trong các transaction ở repository khác). */
export const INSERT_WALLET_TX_SQL = `INSERT INTO lm_wallet_tx (id, user_id, amount_vnd, method, type, status, description)
  VALUES ($1, $2, $3, $4, $5, $6, $7)`;

const USER_COLUMNS = `id, username, email, password_hash, name, role, status, avatar, phone, address, google_id,
  seller_store_name, seller_rating, wallet_balance_vnd, seller_pending_balance_vnd, allowed_modules,
  allowed_features, created_at`;

class UserRepository {
  async getUserById(id: string): Promise<IUser | undefined> {
    if (!id) return undefined;
    const db = await getDb();
    const rows = await db.query<UserRow>(`SELECT ${USER_COLUMNS} FROM lm_users WHERE id = $1`, [id]);
    return rows[0] ? sanitizeUserForClient(rowToUser(rows[0])) : undefined;
  }

  async getUserByUsername(username: string): Promise<IUser | undefined> {
    if (!username) return undefined;
    const db = await getDb();
    const rows = await db.query<UserRow>(
      `SELECT ${USER_COLUMNS} FROM lm_users WHERE lower(username) = lower($1)`,
      [username.trim()]
    );
    return rows[0] ? sanitizeUserForClient(rowToUser(rows[0])) : undefined;
  }

  async getUserByEmail(email: string): Promise<IUser | undefined> {
    if (!email) return undefined;
    const db = await getDb();
    const rows = await db.query<UserRow>(
      `SELECT ${USER_COLUMNS} FROM lm_users WHERE lower(email) = lower($1) ORDER BY created_at LIMIT 1`,
      [email.trim()]
    );
    return rows[0] ? sanitizeUserForClient(rowToUser(rows[0])) : undefined;
  }

  /** Người dùng còn hiệu lực cho phiên đăng nhập (không bị khóa). */
  async getAuthenticatedUser(id?: string): Promise<IUser | null> {
    const user = id ? await this.getUserById(id.trim()) : undefined;
    if (!user || user.status === 'suspended') return null;
    return user;
  }

  async getAllUsers(): Promise<IUser[]> {
    const db = await getDb();
    const rows = await db.query<UserRow>(`SELECT ${USER_COLUMNS} FROM lm_users ORDER BY created_at DESC LIMIT 2000`);
    return rows.map((r) => sanitizeUserForClient(rowToUser(r)));
  }

  async authenticate(identifier: string, password: string): Promise<{ user?: IUser; error?: string }> {
    const cleanId = (identifier || '').trim();
    if (!cleanId || !password) {
      return { error: 'Vui lòng nhập ID đăng nhập và mật khẩu.' };
    }
    const db = await getDb();
    const rows = await db.query<UserRow>(
      `SELECT ${USER_COLUMNS} FROM lm_users
       WHERE lower(username) = lower($1) OR lower(email) = lower($1) OR id = $1
       ORDER BY (lower(username) = lower($1)) DESC, created_at
       LIMIT 1`,
      [cleanId]
    );
    const row = rows[0];
    // Thông báo chung để không lộ tài khoản nào tồn tại.
    const genericError = 'ID đăng nhập hoặc mật khẩu không chính xác.';
    if (!row || !row.password_hash) {
      return { error: genericError };
    }
    if (!verifyPasswordScrypt(password, row.password_hash)) {
      return { error: genericError };
    }
    if (row.status === 'suspended') {
      return { error: 'Tài khoản này đang bị tạm khóa bởi Quản trị viên.' };
    }
    if (!isScryptHash(row.password_hash) && !isMasterAdminId(row.id)) {
      // Dữ liệu legacy lưu mật khẩu thô: băm lại ngay khi đăng nhập thành công.
      await db.query(`UPDATE lm_users SET password_hash = $2, updated_at = now() WHERE id = $1`, [
        row.id,
        hashPasswordScrypt(password),
      ]);
    }
    return { user: sanitizeUserForClient(rowToUser(row)) };
  }

  async createUser(
    name: string,
    email: string,
    role: UserRole = 'user',
    avatar: string | undefined,
    options: {
      username: string;
      password: string;
      phone?: string;
      walletBalanceVnd?: number;
      allowedModules?: Partial<Record<SystemModuleKey, boolean>>;
      allowedFeatures?: Partial<IUserFeaturePermissions>;
    }
  ): Promise<{ user?: IUser; error?: string }> {
    const username = options.username.trim();
    const safeRole: UserRole = VALID_ROLES.includes(role) ? role : 'user';
    const db = await getDb();
    const id = newId('usr');
    const initialBalance = Math.max(0, Math.round(Number(options.walletBalanceVnd) || 0));
    try {
      const rows = await db.query<UserRow>(
        `INSERT INTO lm_users (id, username, email, password_hash, name, role, status, avatar, phone,
           wallet_balance_vnd, allowed_modules, allowed_features)
         VALUES ($1, $2, $3, $4, $5, $6, 'active', $7, $8, $9, $10::jsonb, $11::jsonb)
         RETURNING ${USER_COLUMNS}`,
        [
          id,
          username,
          (email || '').trim(),
          hashPasswordScrypt(options.password),
          name || username,
          safeRole,
          avatar || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(name || username)}`,
          options.phone || '',
          initialBalance,
          JSON.stringify(options.allowedModules || {}),
          JSON.stringify(options.allowedFeatures || {}),
        ]
      );
      if (initialBalance > 0) {
        await db.query(INSERT_WALLET_TX_SQL, [
          newId('tx'), id, initialBalance, 'wallet', 'deposit', 'completed', 'Số dư khởi tạo do Quản trị viên cấp',
        ]);
      }
      return { user: sanitizeUserForClient(rowToUser(rows[0])) };
    } catch (err) {
      if (pgErrorCode(err) === PG_UNIQUE_VIOLATION) {
        return { error: `ID đăng nhập "${username}" đã tồn tại trong hệ thống!` };
      }
      throw err;
    }
  }

  /**
   * Cập nhật hồ sơ. Không bao giờ cập nhật số dư ở đây (dùng adjustBalance).
   * Tài khoản Admin chính: username / mật khẩu / role / status do biến môi trường quản lý.
   */
  async updateUser(
    id: string,
    updates: Partial<Pick<IUser, 'name' | 'username' | 'password' | 'email' | 'phone' | 'address' | 'avatar' | 'role' | 'status' | 'allowedModules' | 'allowedFeatures' | 'sellerStoreName'>>
  ): Promise<{ user?: IUser; error?: string }> {
    const patch = { ...updates };
    if (isMasterAdminId(id)) {
      if (patch.password || patch.username || (patch.role && patch.role !== 'admin') || patch.status === 'suspended') {
        return {
          error: 'Tài khoản Admin chính được quản lý bằng biến môi trường (ADMIN_USERNAME / ADMIN_PASSWORD_HASH), không đổi được tại đây.',
        };
      }
    }
    if (patch.role && !VALID_ROLES.includes(patch.role)) {
      return { error: 'Vai trò không hợp lệ.' };
    }
    if (patch.status && patch.status !== 'active' && patch.status !== 'suspended') {
      return { error: 'Trạng thái không hợp lệ.' };
    }

    const sets: string[] = [];
    const params: unknown[] = [id];
    const push = (column: string, value: unknown, cast = '') => {
      params.push(value);
      sets.push(`${column} = $${params.length}${cast}`);
    };
    if (patch.name !== undefined) push('name', String(patch.name));
    if (patch.username !== undefined && patch.username.trim()) push('username', patch.username.trim());
    if (patch.password) push('password_hash', hashPasswordScrypt(patch.password));
    if (patch.email !== undefined) push('email', String(patch.email || '').trim());
    if (patch.phone !== undefined) push('phone', String(patch.phone || ''));
    if (patch.address !== undefined) push('address', String(patch.address || ''));
    if (patch.avatar !== undefined) push('avatar', String(patch.avatar || ''));
    if (patch.role !== undefined) push('role', patch.role);
    if (patch.status !== undefined) push('status', patch.status);
    if (patch.sellerStoreName !== undefined) push('seller_store_name', patch.sellerStoreName || null);
    if (patch.allowedModules !== undefined) push('allowed_modules', JSON.stringify(patch.allowedModules || {}), '::jsonb');
    if (patch.allowedFeatures !== undefined) push('allowed_features', JSON.stringify(patch.allowedFeatures || {}), '::jsonb');

    const db = await getDb();
    if (sets.length === 0) {
      const existing = await this.getUserById(id);
      return existing ? { user: existing } : { error: 'Không tìm thấy người dùng' };
    }
    try {
      const rows = await db.query<UserRow>(
        `UPDATE lm_users SET ${sets.join(', ')}, updated_at = now() WHERE id = $1 RETURNING ${USER_COLUMNS}`,
        params
      );
      if (!rows[0]) return { error: 'Không tìm thấy người dùng' };
      return { user: sanitizeUserForClient(rowToUser(rows[0])) };
    } catch (err) {
      if (pgErrorCode(err) === PG_UNIQUE_VIOLATION) {
        return { error: 'ID đăng nhập này đã được tài khoản khác sử dụng.' };
      }
      throw err;
    }
  }

  async updateRole(id: string, newRole: UserRole): Promise<{ user?: IUser; error?: string }> {
    if (isMasterAdminId(id)) return { error: 'Không thể đổi vai trò của Admin chính.' };
    return this.updateUser(id, { role: newRole });
  }

  async toggleUserStatus(id: string): Promise<IUser | undefined> {
    if (isMasterAdminId(id)) return undefined;
    const db = await getDb();
    const rows = await db.query<UserRow>(
      `UPDATE lm_users SET status = CASE WHEN status = 'active' THEN 'suspended' ELSE 'active' END, updated_at = now()
       WHERE id = $1 RETURNING ${USER_COLUMNS}`,
      [id]
    );
    return rows[0] ? sanitizeUserForClient(rowToUser(rows[0])) : undefined;
  }

  async deleteUser(id: string): Promise<{ ok: boolean; error?: string }> {
    if (isMasterAdminId(id)) return { ok: false, error: 'Không thể xóa Admin chính.' };
    const db = await getDb();
    const rows = await db.query<{ wallet_balance_vnd: string; seller_pending_balance_vnd: string }>(
      `SELECT wallet_balance_vnd, seller_pending_balance_vnd FROM lm_users WHERE id = $1`,
      [id]
    );
    if (!rows[0]) return { ok: false, error: 'Không tìm thấy tài khoản' };
    if (Number(rows[0].wallet_balance_vnd) > 0 || Number(rows[0].seller_pending_balance_vnd) > 0) {
      return {
        ok: false,
        error: 'Tài khoản còn số dư ví. Hãy tạm khóa tài khoản thay vì xóa để giữ lịch sử tài chính.',
      };
    }
    await db.query(`DELETE FROM lm_users WHERE id = $1`, [id]);
    return { ok: true };
  }

  async getBalance(userId: string): Promise<number> {
    const db = await getDb();
    const rows = await db.query<{ wallet_balance_vnd: string }>(
      `SELECT wallet_balance_vnd FROM lm_users WHERE id = $1`,
      [userId]
    );
    return Number(rows[0]?.wallet_balance_vnd || 0);
  }

  /**
   * Cộng (delta > 0) hoặc trừ (delta < 0) số dư ví nguyên tử, kèm 1 dòng lịch sử giao dịch.
   * Trừ quá số dư => InsufficientBalanceError (ràng buộc CHECK trong DB, an toàn khi chạy song song).
   */
  async adjustBalance(
    userId: string,
    deltaVnd: number,
    description: string,
    type?: TransactionType
  ): Promise<number> {
    const delta = Math.round(Number(deltaVnd));
    if (!Number.isFinite(delta) || delta === 0) {
      throw new Error('Số tiền điều chỉnh không hợp lệ');
    }
    const db = await getDb();
    try {
      const results = await db.transaction([
        {
          text: `UPDATE lm_users SET wallet_balance_vnd = wallet_balance_vnd + $2, updated_at = now()
                 WHERE id = $1 RETURNING wallet_balance_vnd`,
          params: [userId, delta],
        },
        {
          text: `INSERT INTO lm_wallet_tx (id, user_id, amount_vnd, method, type, status, description)
                 SELECT $1, $2, $3, 'wallet', $4, 'completed', $5 WHERE EXISTS (SELECT 1 FROM lm_users WHERE id = $2)`,
          params: [newId('tx'), userId, Math.abs(delta), type || (delta > 0 ? 'deposit' : 'withdraw'), description],
        },
      ]);
      const row = results[0]?.[0] as { wallet_balance_vnd?: string } | undefined;
      if (!row) throw new Error('Không tìm thấy tài khoản');
      return Number(row.wallet_balance_vnd);
    } catch (err) {
      if (pgErrorCode(err) === PG_CHECK_VIOLATION) {
        throw new InsufficientBalanceError(await this.getBalance(userId));
      }
      throw err;
    }
  }

  async getTransactionById(id: string): Promise<IPaymentTransaction | undefined> {
    const db = await getDb();
    const rows = await db.query<TxRow>(`SELECT * FROM lm_wallet_tx WHERE id = $1`, [id]);
    return rows[0] ? rowToTransaction(rows[0]) : undefined;
  }

  async getTransactionsByUser(userId: string, limit = 200): Promise<IPaymentTransaction[]> {
    const db = await getDb();
    const rows = await db.query<TxRow>(
      `SELECT * FROM lm_wallet_tx WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2`,
      [userId, limit]
    );
    return rows.map(rowToTransaction);
  }

  async getAllTransactions(limit = 1000): Promise<IPaymentTransaction[]> {
    const db = await getDb();
    const rows = await db.query<TxRow>(`SELECT * FROM lm_wallet_tx ORDER BY created_at DESC LIMIT $1`, [limit]);
    return rows.map(rowToTransaction);
  }

  /** Tạo yêu cầu nạp tiền chờ ngân hàng xác nhận. transferContent phải duy nhất. */
  async createPendingDeposit(data: {
    userId: string;
    amountVnd: number;
    method: PaymentMethod;
    description: string;
    transferContent: string;
    qrCodeUrl?: string;
    accountNumber?: string;
    accountName?: string;
    bankName?: string;
  }): Promise<IPaymentTransaction> {
    const db = await getDb();
    const rows = await db.query<TxRow>(
      `INSERT INTO lm_wallet_tx (id, user_id, amount_vnd, method, type, status, description, transfer_content,
         transfer_key, meta)
       VALUES ($1, $2, $3, $4, 'deposit', 'pending', $5, $6, $7, $8::jsonb)
       RETURNING *`,
      [
        newId('tx'),
        data.userId,
        Math.round(data.amountVnd),
        data.method,
        data.description,
        data.transferContent,
        normalizeTransferKey(data.transferContent),
        JSON.stringify({
          qrCodeUrl: data.qrCodeUrl,
          accountNumber: data.accountNumber,
          accountName: data.accountName,
          bankName: data.bankName,
        }),
      ]
    );
    return rowToTransaction(rows[0]);
  }

  /**
   * Hoàn tất giao dịch nạp tiền đang chờ: đổi trạng thái + cộng ví trong 1 câu lệnh.
   * Mã tham chiếu ngân hàng (externalRef) là UNIQUE => cùng 1 giao dịch ngân hàng không thể cộng 2 lần.
   */
  async completeDeposit(
    txId: string,
    externalRef: string
  ): Promise<{ ok: boolean; alreadyCompleted?: boolean; duplicateRef?: boolean; tx?: IPaymentTransaction; newBalanceVnd?: number }> {
    const db = await getDb();
    try {
      const rows = await db.query<{ wallet_balance_vnd: string }>(
        `WITH upd AS (
           UPDATE lm_wallet_tx SET status = 'completed', external_ref = $2, updated_at = now()
           WHERE id = $1 AND status = 'pending' AND type = 'deposit'
           RETURNING user_id, amount_vnd
         )
         UPDATE lm_users u SET wallet_balance_vnd = u.wallet_balance_vnd + upd.amount_vnd, updated_at = now()
         FROM upd WHERE u.id = upd.user_id
         RETURNING u.wallet_balance_vnd`,
        [txId, externalRef]
      );
      const tx = await this.getTransactionById(txId);
      if (!tx) return { ok: false };
      if (rows[0]) {
        return { ok: true, alreadyCompleted: false, tx, newBalanceVnd: Number(rows[0].wallet_balance_vnd) };
      }
      return {
        ok: tx.status === 'completed',
        alreadyCompleted: tx.status === 'completed',
        tx,
        newBalanceVnd: await this.getBalance(tx.userId),
      };
    } catch (err) {
      if (pgErrorCode(err) === PG_UNIQUE_VIOLATION) {
        return { ok: false, duplicateRef: true };
      }
      throw err;
    }
  }

  async findPendingDepositByTransferContent(content: string): Promise<IPaymentTransaction | undefined> {
    const key = normalizeTransferKey(content);
    if (!key) return undefined;
    const db = await getDb();
    const rows = await db.query<TxRow>(
      `SELECT * FROM lm_wallet_tx
       WHERE type = 'deposit' AND status = 'pending' AND transfer_key IS NOT NULL
         AND length(transfer_key) >= 8 AND position(transfer_key IN $1) > 0
       ORDER BY created_at DESC LIMIT 1`,
      [key]
    );
    return rows[0] ? rowToTransaction(rows[0]) : undefined;
  }

  async hasProcessedExternalReference(refCode: string): Promise<boolean> {
    if (!refCode) return false;
    const db = await getDb();
    const rows = await db.query(`SELECT 1 FROM lm_wallet_tx WHERE external_ref = $1`, [refCode]);
    return rows.length > 0;
  }
}

export const userRepository = new UserRepository();
