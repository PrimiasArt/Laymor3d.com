import { neon } from '@neondatabase/serverless';

/**
 * Bộ thực thi SQL dùng chung cho dữ liệu tiền / tài khoản / đơn hàng.
 *
 * - Production: bắt buộc Neon (DATABASE_URL / NEON_DATABASE_URL). Thiếu cấu hình => ném lỗi,
 *   KHÔNG lặng lẽ rơi về dữ liệu RAM như trước.
 * - Dev (NODE_ENV !== 'production') khi chưa có DATABASE_URL: dùng PGlite (Postgres chạy trong tiến trình,
 *   lưu tại thư mục .pglite-dev/) để cùng một bộ SQL chạy được ở máy cá nhân.
 *
 * Mọi thao tác cộng/trừ tiền phải là 1 câu lệnh nguyên tử hoặc nằm trong `transaction()`.
 */

export interface SqlStatement {
  text: string;
  params?: unknown[];
}

export interface SqlExecutor {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
  /** Chạy nhiều câu lệnh trong 1 transaction; lỗi ở bất kỳ câu nào => rollback toàn bộ. */
  transaction(statements: SqlStatement[]): Promise<Record<string, unknown>[][]>;
}

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super('Hệ thống chưa cấu hình cơ sở dữ liệu (DATABASE_URL). Vui lòng liên hệ quản trị viên.');
    this.name = 'DatabaseNotConfiguredError';
  }
}

/** Mã lỗi Postgres hay dùng. */
export const PG_CHECK_VIOLATION = '23514';
export const PG_UNIQUE_VIOLATION = '23505';

export function pgErrorCode(err: unknown): string | undefined {
  if (err && typeof err === 'object') {
    const anyErr = err as { code?: unknown; cause?: { code?: unknown } };
    if (typeof anyErr.code === 'string') return anyErr.code;
    if (anyErr.cause && typeof anyErr.cause.code === 'string') return anyErr.cause.code;
  }
  return undefined;
}

function getConnectionString(): string {
  const conn = process.env.DATABASE_URL || process.env.NEON_DATABASE_URL || '';
  if (!conn || !conn.startsWith('postgres') || conn.includes('placeholder')) return '';
  return conn;
}

function createNeonExecutor(conn: string): SqlExecutor {
  const sql = neon(conn);
  return {
    async query<T>(text: string, params: unknown[] = []) {
      return (await sql.query(text, params as never[])) as T[];
    },
    async transaction(statements: SqlStatement[]) {
      const results = await sql.transaction(
        statements.map((s) => sql.query(s.text, (s.params || []) as never[]))
      );
      return results as Record<string, unknown>[][];
    },
  };
}

async function createPgliteExecutor(): Promise<SqlExecutor> {
  const moduleName = '@electric-sql/pglite';
  const { PGlite } = (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ moduleName)) as typeof import('@electric-sql/pglite');
  const dataDir = process.env.PGLITE_DATA_DIR || './.pglite-dev';
  const db = dataDir === 'memory' ? new PGlite() : new PGlite(dataDir);
  return createPgliteExecutorFrom(db);
}

/** Dùng chung cho test: bọc một instance PGlite thành SqlExecutor. */
export function createPgliteExecutorFrom(db: import('@electric-sql/pglite').PGlite): SqlExecutor {
  return {
    async query<T>(text: string, params: unknown[] = []) {
      const res = await db.query(text, params as unknown[]);
      return res.rows as T[];
    },
    async transaction(statements: SqlStatement[]) {
      return db.transaction(async (tx) => {
        const out: Record<string, unknown>[][] = [];
        for (const s of statements) {
          const res = await tx.query(s.text, (s.params || []) as unknown[]);
          out.push(res.rows as Record<string, unknown>[]);
        }
        return out;
      });
    },
  };
}

let executorPromise: Promise<SqlExecutor> | null = null;

/** Cho phép test thay bộ thực thi. */
export function setSqlExecutorForTesting(executor: SqlExecutor | null): void {
  executorPromise = executor ? Promise.resolve(executor) : null;
}

export function isDatabaseConfigured(): boolean {
  return Boolean(getConnectionString()) || process.env.NODE_ENV !== 'production';
}

export function getSqlExecutor(): Promise<SqlExecutor> {
  if (!executorPromise) {
    const conn = getConnectionString();
    if (conn) {
      executorPromise = Promise.resolve(createNeonExecutor(conn));
    } else if (process.env.NODE_ENV !== 'production') {
      console.warn('[DB] Chưa có DATABASE_URL — dùng PGlite cục bộ (.pglite-dev/) cho môi trường dev.');
      executorPromise = createPgliteExecutor().catch((err) => {
        executorPromise = null;
        throw err;
      });
    } else {
      return Promise.reject(new DatabaseNotConfiguredError());
    }
  }
  return executorPromise;
}
