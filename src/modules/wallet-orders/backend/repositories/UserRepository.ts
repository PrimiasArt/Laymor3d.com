import crypto from 'node:crypto';
import {
  IUser,
  UserRole,
  INITIAL_USERS,
  AI_TRAINER_ACCOUNTS,
  MASTER_ADMIN_CREDENTIALS,
  DEFAULT_USER_FEATURE_PERMISSIONS,
  IUserFeaturePermissions,
} from '@/backend/domain/user';
import { SystemModuleKey, DEFAULT_MODULE_PERMISSIONS } from '@/backend/domain/config';
import { IPaymentTransaction } from '@/backend/domain/payment';
import { supabaseCloudService } from '@/backend/db/supabaseClient';
import { executeNeonQuery, isNeonConfigured } from '@/backend/services/neon/neonClient';

const SCRYPT_PREFIX = 'scrypt$';

export function hashPasswordScrypt(plain: string): string {
  if (!plain) return '';
  if (plain.startsWith(SCRYPT_PREFIX)) return plain;
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 32).toString('hex');
  return `${SCRYPT_PREFIX}${salt}$${derived}`;
}

export function verifyPasswordScrypt(plain: string, stored?: string): boolean {
  if (!stored) return false;
  if (stored.startsWith(SCRYPT_PREFIX)) {
    const parts = stored.split('$');
    if (parts.length !== 3) return false;
    const [, salt, expectedHex] = parts;
    const actual = crypto.scryptSync(plain || '', salt, 32);
    const expected = Buffer.from(expectedHex, 'hex');
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  }
  const a = Buffer.from(plain || '', 'utf8');
  const b = Buffer.from(stored, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function sanitizeUserForClient(user: IUser): IUser {
  const { password: _omitted, ...safe } = user;
  return safe;
}

class UserRepository {
  private users: IUser[] = INITIAL_USERS.map((u) => ({
    ...u,
    password: u.password ? hashPasswordScrypt(u.password) : undefined,
  }));
  private activeUserId: string = '';
  private hydratedFromCloud = false;
  private hydrationPromise: Promise<void> | null = null;
  private neonTableReady = false;
  private transactions: IPaymentTransaction[] = [
    {
      id: 'tx-init-1',
      userId: 'usr-customer-1',
      amountVnd: 250000,
      method: 'vietqr',
      type: 'deposit',
      status: 'completed',
      description: 'Nạp tiền ví qua VietQR Napas 24/7',
      createdAt: '2026-03-10T10:30:00.000Z',
      updatedAt: '2026-03-10T10:30:30.000Z',
    },
    {
      id: 'tx-init-2',
      userId: 'usr-admin-1',
      amountVnd: 50000000,
      method: 'wallet',
      type: 'deposit',
      status: 'completed',
      description: 'Khởi tạo số dư hệ thống quản trị HLCAI Admin',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ];

  constructor() {
    this.ensureMasterAdmin();
    this.hydrateFromCloudStore();
  }

  private async ensureNeonTables(): Promise<void> {
    if (this.neonTableReady || !isNeonConfigured()) return;
    await executeNeonQuery(
      `CREATE TABLE IF NOT EXISTS laymor_users_store (
        id VARCHAR(64) PRIMARY KEY,
        payload JSONB NOT NULL DEFAULT '{}'::jsonb,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );`
    );
    await executeNeonQuery(
      `CREATE TABLE IF NOT EXISTS wallet_transactions (
        id VARCHAR(64) PRIMARY KEY,
        user_id VARCHAR(64) NOT NULL,
        type VARCHAR(30) NOT NULL,
        amount_vnd NUMERIC(15, 2) NOT NULL,
        balance_after_vnd NUMERIC(15, 2) NOT NULL,
        description TEXT,
        reference_code VARCHAR(100),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );`
    );
    this.neonTableReady = true;
  }

  private ensureMasterAdmin() {
    const masterTemplate = INITIAL_USERS.find((u) => u.id === MASTER_ADMIN_CREDENTIALS.id) || INITIAL_USERS[0];
    const hashedMasterPassword = hashPasswordScrypt(MASTER_ADMIN_CREDENTIALS.password);
    const existingIdx = this.users.findIndex(
      (u) => u.id === MASTER_ADMIN_CREDENTIALS.id || u.username === MASTER_ADMIN_CREDENTIALS.username
    );
    if (existingIdx === -1) {
      this.users.unshift({
        ...masterTemplate,
        password: hashedMasterPassword,
      });
    } else {
      this.users[existingIdx] = {
        ...this.users[existingIdx],
        id: MASTER_ADMIN_CREDENTIALS.id,
        username: MASTER_ADMIN_CREDENTIALS.username,
        password: hashedMasterPassword,
        role: 'admin',
        status: 'active',
        allowedModules: { ...masterTemplate.allowedModules },
        allowedFeatures: { ...masterTemplate.allowedFeatures },
      };
    }

    for (const trainer of AI_TRAINER_ACCOUNTS) {
      const hasTrainer = this.users.some(
        (u) => u.id === trainer.id || u.username === trainer.username
      );
      if (!hasTrainer) {
        this.users.push({
          ...trainer,
          password: trainer.password ? hashPasswordScrypt(trainer.password) : undefined,
          allowedModules: trainer.allowedModules ? { ...trainer.allowedModules } : undefined,
          allowedFeatures: trainer.allowedFeatures ? { ...trainer.allowedFeatures } : undefined,
        });
      }
    }

    for (const u of this.users) {
      if (!u.username) {
        u.username = u.email ? u.email.split('@')[0] : u.id;
      }
      if (u.password && !u.password.startsWith(SCRYPT_PREFIX)) {
        u.password = hashPasswordScrypt(u.password);
      }
      if (!u.allowedFeatures) {
        u.allowedFeatures = {
          ...(DEFAULT_USER_FEATURE_PERMISSIONS[u.role] || DEFAULT_USER_FEATURE_PERMISSIONS.user),
        };
      }
      if (!u.allowedModules) {
        const defaultMods: Partial<Record<SystemModuleKey, boolean>> = {};
        (Object.keys(DEFAULT_MODULE_PERMISSIONS) as SystemModuleKey[]).forEach((modKey) => {
          defaultMods[modKey] = DEFAULT_MODULE_PERMISSIONS[modKey][u.role] ?? true;
        });
        u.allowedModules = defaultMods;
      }
    }
  }

  private hydrateFromCloudStore() {
    if (this.hydratedFromCloud) return;
    this.hydratedFromCloud = true;
    this.hydrationPromise = (async () => {
      if (isNeonConfigured()) {
        try {
          await this.ensureNeonTables();
          const res = await executeNeonQuery<{ payload: any }>(
            `SELECT payload FROM laymor_users_store WHERE id = 'primary' LIMIT 1;`
          );
          const saved = res.data?.[0]?.payload;
          if (saved?.users && Array.isArray(saved.users) && saved.users.length > 0) {
            this.users = saved.users;
            this.ensureMasterAdmin();
          }
          if (saved?.transactions && Array.isArray(saved.transactions) && saved.transactions.length > 0) {
            this.transactions = saved.transactions;
          }
          if (saved?.users?.length) return;
        } catch {
          // Fallback to Supabase KV if Neon query fails
        }
      }

      try {
        const saved = await supabaseCloudService.loadKvState<{
          users?: IUser[];
          transactions?: IPaymentTransaction[];
        }>('laymor_users_state');
        if (saved?.users && Array.isArray(saved.users) && saved.users.length > 0) {
          this.users = saved.users;
          this.ensureMasterAdmin();
        }
        if (saved?.transactions && Array.isArray(saved.transactions) && saved.transactions.length > 0) {
          this.transactions = saved.transactions;
        }
      } catch {
        // Ignore offline hydration error
      }
    })();
  }

  public async ensureHydrated(): Promise<void> {
    if (!this.hydratedFromCloud) {
      this.hydrateFromCloudStore();
    }
    if (!this.hydrationPromise) return;
    await Promise.race([
      this.hydrationPromise,
      new Promise<void>((resolve) => setTimeout(resolve, 2200)),
    ]);
  }

  public upsertVerifiedSessionUser(snapshot: IUser): IUser {
    this.ensureMasterAdmin();
    const existing = this.getUserById(snapshot.id) || this.getUserByUsername(snapshot.username);
    if (existing) {
      return existing;
    }
    this.users.push({
      ...snapshot,
      status: snapshot.status || 'active',
    });
    this.ensureMasterAdmin();
    return this.getUserById(snapshot.id) || snapshot;
  }

  private persistUsersToCloud(targetUser?: IUser, latestTx?: IPaymentTransaction) {
    this.ensureMasterAdmin();
    const stateSnapshot = {
      users: this.users,
      transactions: this.transactions,
    };

    if (isNeonConfigured()) {
      (async () => {
        try {
          await this.ensureNeonTables();
          await executeNeonQuery(
            `INSERT INTO laymor_users_store (id, payload, updated_at)
             VALUES ('primary', $1::jsonb, CURRENT_TIMESTAMP)
             ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload, updated_at = CURRENT_TIMESTAMP;`,
            [JSON.stringify(stateSnapshot)]
          );
          if (latestTx) {
            const owner = this.getUserById(latestTx.userId);
            await executeNeonQuery(
              `INSERT INTO wallet_transactions (id, user_id, type, amount_vnd, balance_after_vnd, description, reference_code, created_at)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
               ON CONFLICT (id) DO NOTHING;`,
              [
                latestTx.id,
                latestTx.userId,
                latestTx.type,
                Number(latestTx.amountVnd || 0),
                Number(owner?.walletBalanceVnd || 0),
                latestTx.description || '',
                latestTx.transferContent || '',
                latestTx.createdAt,
              ]
            );
          }
        } catch {
          // Ignore async Neon persistence failure
        }
      })();
    }

    supabaseCloudService.saveKvState('laymor_users_state', stateSnapshot).catch(() => {});

    if (targetUser) {
      supabaseCloudService
        .upsertTable('laymor_users', [
          {
            id: targetUser.id,
            name: targetUser.name,
            email: targetUser.email,
            role: targetUser.role || 'user',
            avatar: targetUser.avatar || '',
            wallet_balance_vnd: Number(targetUser.walletBalanceVnd || 0),
            updated_at: new Date().toISOString(),
          },
        ])
        .catch(() => {});
    }
  }

  getAllUsers(sanitize = true): IUser[] {
    this.ensureMasterAdmin();
    return sanitize ? this.users.map(sanitizeUserForClient) : this.users;
  }

  getUserById(id: string): IUser | undefined {
    this.ensureMasterAdmin();
    return this.users.find((u) => u.id === id || u.username === id);
  }

  getAuthenticatedUser(cookieUid?: string): IUser | null {
    this.ensureMasterAdmin();
    const targetId = cookieUid ? cookieUid.trim() : '';
    if (!targetId) return null;
    const user = this.getUserById(targetId);
    if (!user || user.status === 'suspended') {
      return null;
    }
    return user;
  }

  getDefaultCustomer(): IUser {
    this.ensureMasterAdmin();
    const fallbackCustomer = this.users.find((u) => u.role === 'user' && u.status === 'active');
    return fallbackCustomer || this.users[this.users.length - 1] || INITIAL_USERS[INITIAL_USERS.length - 1];
  }

  getActiveUser(cookieUid?: string): IUser {
    const authUser = this.getAuthenticatedUser(cookieUid);
    if (authUser) return authUser;
    return this.getDefaultCustomer();
  }

  authenticate(identifier: string, password: string): { user?: IUser; error?: string } {
    this.ensureMasterAdmin();
    const cleanId = (identifier || '').trim();
    const cleanLower = cleanId.toLowerCase();
    const rawPass = password || '';

    if (
      cleanLower === MASTER_ADMIN_CREDENTIALS.username.toLowerCase() &&
      rawPass === MASTER_ADMIN_CREDENTIALS.password
    ) {
      const adminUser = this.getUserById(MASTER_ADMIN_CREDENTIALS.id)!;
      return { user: sanitizeUserForClient(adminUser) };
    }

    const found = this.users.find(
      (u) =>
        (u.username && u.username.toLowerCase() === cleanLower) ||
        u.id.toLowerCase() === cleanLower ||
        u.email.toLowerCase() === cleanLower
    );

    if (!found) {
      return { error: 'Không tìm thấy tài khoản với ID / Username hoặc Email này.' };
    }

    if (found.status === 'suspended') {
      return { error: 'Tài khoản này đang bị tạm khóa bởi Quản trị viên.' };
    }

    if (!verifyPasswordScrypt(rawPass, found.password)) {
      return { error: 'Mật khẩu không chính xác. Vui lòng kiểm tra lại!' };
    }

    return { user: sanitizeUserForClient(found) };
  }

  logout(): void {
    this.activeUserId = '';
  }

  switchActiveUser(id: string): IUser | undefined {
    const user = this.getUserById(id);
    return user ? sanitizeUserForClient(user) : undefined;
  }

  updateBalance(id: string, deltaVnd: number): number {
    const user = this.getUserById(id);
    if (!user) return 0;
    user.walletBalanceVnd = Math.max(0, user.walletBalanceVnd + deltaVnd);
    this.persistUsersToCloud(user);
    return user.walletBalanceVnd;
  }

  addSellerPendingBalance(id: string, deltaVnd: number): number {
    const user = this.getUserById(id);
    if (!user) return 0;
    user.sellerPendingBalanceVnd = Math.max(0, (user.sellerPendingBalanceVnd || 0) + deltaVnd);
    this.persistUsersToCloud(user);
    return user.sellerPendingBalanceVnd;
  }

  addTransaction(tx: Omit<IPaymentTransaction, 'id' | 'createdAt' | 'updatedAt'>): IPaymentTransaction {
    const newTx: IPaymentTransaction = {
      ...tx,
      id: `tx-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.transactions.unshift(newTx);
    this.persistUsersToCloud(undefined, newTx);
    return newTx;
  }

  completeTransaction(
    txId: string,
    externalRef?: string
  ): { ok: boolean; alreadyCompleted?: boolean; tx?: IPaymentTransaction; newBalanceVnd?: number } {
    const tx = this.transactions.find((t) => t.id === txId);
    if (!tx) return { ok: false };
    if (tx.status === 'completed') {
      const owner = this.getUserById(tx.userId);
      return { ok: true, alreadyCompleted: true, tx, newBalanceVnd: owner?.walletBalanceVnd ?? 0 };
    }
    tx.status = 'completed';
    tx.updatedAt = new Date().toISOString();
    if (externalRef) {
      tx.description = `${tx.description} [Mã GD: ${externalRef}]`;
    }
    const newBal = this.updateBalance(tx.userId, tx.amountVnd);
    this.persistUsersToCloud(this.getUserById(tx.userId), tx);
    return { ok: true, alreadyCompleted: false, tx, newBalanceVnd: newBal };
  }

  findPendingDepositByTransferContent(content: string): IPaymentTransaction | undefined {
    const upper = (content || '').toUpperCase();
    return this.transactions.find(
      (t) =>
        t.type === 'deposit' &&
        t.status === 'pending' &&
        Boolean(t.transferContent && upper.includes(t.transferContent.toUpperCase()))
    );
  }

  hasProcessedExternalReference(refCode: string): boolean {
    if (!refCode) return false;
    const tag = `[Mã GD: ${refCode}]`;
    return this.transactions.some((t) => t.status === 'completed' && (t.description || '').includes(tag));
  }

  getTransactionsByUser(userId: string): IPaymentTransaction[] {
    return this.transactions.filter((t) => t.userId === userId);
  }

  updateRole(id: string, newRole: UserRole): boolean {
    if (id === MASTER_ADMIN_CREDENTIALS.id || id === MASTER_ADMIN_CREDENTIALS.username) {
      return false;
    }
    const user = this.getUserById(id);
    if (!user) return false;
    user.role = newRole;
    this.persistUsersToCloud(user);
    return true;
  }

  toggleUserStatus(id: string): IUser | undefined {
    if (id === MASTER_ADMIN_CREDENTIALS.id || id === MASTER_ADMIN_CREDENTIALS.username) {
      return undefined;
    }
    const user = this.getUserById(id);
    if (!user) return undefined;
    user.status = user.status === 'active' ? 'suspended' : 'active';
    this.persistUsersToCloud(user);
    return sanitizeUserForClient(user);
  }

  updateUser(id: string, updates: Partial<IUser>): IUser | undefined {
    const user = this.getUserById(id);
    if (!user) return undefined;
    const patch = { ...updates };
    if (patch.password) {
      patch.password = hashPasswordScrypt(patch.password);
    }
    if (user.id === MASTER_ADMIN_CREDENTIALS.id) {
      patch.username = MASTER_ADMIN_CREDENTIALS.username;
      patch.password = hashPasswordScrypt(MASTER_ADMIN_CREDENTIALS.password);
      patch.role = 'admin';
      patch.status = 'active';
    }
    Object.assign(user, patch);
    this.persistUsersToCloud(user);
    return sanitizeUserForClient(user);
  }

  deleteUser(id: string): boolean {
    if (
      id === this.activeUserId ||
      id === MASTER_ADMIN_CREDENTIALS.id ||
      id === MASTER_ADMIN_CREDENTIALS.username
    ) {
      return false;
    }
    const idx = this.users.findIndex((u) => u.id === id || u.username === id);
    if (idx !== -1) {
      this.users.splice(idx, 1);
      this.persistUsersToCloud();
      return true;
    }
    return false;
  }

  getUserByEmail(email: string): IUser | undefined {
    return this.users.find((u) => u.email.trim().toLowerCase() === email.trim().toLowerCase());
  }

  getUserByUsername(username: string): IUser | undefined {
    return this.users.find((u) => u.username.trim().toLowerCase() === username.trim().toLowerCase());
  }

  createUser(
    name: string,
    email: string,
    role: UserRole = 'user',
    avatar?: string,
    options?: {
      username?: string;
      password?: string;
      phone?: string;
      walletBalanceVnd?: number;
      allowedModules?: Partial<Record<SystemModuleKey, boolean>>;
      allowedFeatures?: Partial<IUserFeaturePermissions>;
    }
  ): IUser {
    const cleanUsername = (options?.username || email.split('@')[0] || `user_${Date.now()}`).trim();
    const existingByUsername = this.getUserByUsername(cleanUsername);
    if (existingByUsername) {
      return sanitizeUserForClient(existingByUsername);
    }

    const defaultMods: Partial<Record<SystemModuleKey, boolean>> = {};
    (Object.keys(DEFAULT_MODULE_PERMISSIONS) as SystemModuleKey[]).forEach((modKey) => {
      defaultMods[modKey] = DEFAULT_MODULE_PERMISSIONS[modKey][role] ?? true;
    });

    const newUser: IUser = {
      id: `usr-${Date.now()}`,
      username: cleanUsername,
      password: hashPasswordScrypt(options?.password || '123456'),
      name,
      email: email || `${cleanUsername}@laymor3d.com`,
      role,
      phone: options?.phone || '',
      avatar:
        avatar ||
        `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(name || cleanUsername)}`,
      walletBalanceVnd: options?.walletBalanceVnd ?? 100000,
      createdAt: new Date().toISOString(),
      status: 'active',
      allowedModules: {
        ...defaultMods,
        ...(options?.allowedModules || {}),
      },
      allowedFeatures: {
        ...(DEFAULT_USER_FEATURE_PERMISSIONS[role] || DEFAULT_USER_FEATURE_PERMISSIONS.user),
        ...(options?.allowedFeatures || {}),
      },
    };
    this.users.push(newUser);
    this.persistUsersToCloud(newUser);
    return sanitizeUserForClient(newUser);
  }

  getAllTransactions(): IPaymentTransaction[] {
    return this.transactions;
  }
}

export const userRepository = new UserRepository();
