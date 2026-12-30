import type { NextRequest } from 'next/server';
import { getDb } from '@/backend/db/schema';

/**
 * Giới hạn tốc độ dùng chung giữa mọi instance serverless (lưu trong bảng lm_rate_limits).
 * Lỗi DB => cho qua (fail-open) và ghi log, để sự cố DB không khóa toàn bộ người dùng.
 */
export async function consumeRateLimit(
  key: string,
  limit: number,
  windowSec: number
): Promise<{ allowed: boolean; remaining: number; retryAfterSec: number }> {
  try {
    const db = await getDb();
    const rows = await db.query<{ count: number; retry: string | number }>(
      `INSERT INTO lm_rate_limits AS r (key, count, window_start) VALUES ($1, 1, now())
       ON CONFLICT (key) DO UPDATE SET
         count = CASE WHEN r.window_start < now() - make_interval(secs => $2::int) THEN 1 ELSE r.count + 1 END,
         window_start = CASE WHEN r.window_start < now() - make_interval(secs => $2::int) THEN now() ELSE r.window_start END
       RETURNING count, extract(epoch FROM (window_start + make_interval(secs => $2::int) - now())) AS retry`,
      [key.slice(0, 200), windowSec]
    );
    if (Math.random() < 0.01) {
      db.query(`DELETE FROM lm_rate_limits WHERE window_start < now() - interval '1 day'`).catch(() => undefined);
    }
    const count = Number(rows[0]?.count || 1);
    return {
      allowed: count <= limit,
      remaining: Math.max(0, limit - count),
      retryAfterSec: Math.max(1, Math.ceil(Number(rows[0]?.retry || windowSec))),
    };
  } catch (err) {
    console.error('[RateLimit] Lỗi kiểm tra giới hạn tốc độ (cho qua):', err);
    return { allowed: true, remaining: limit, retryAfterSec: 0 };
  }
}

export function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for') || '';
  const first = forwarded.split(',')[0]?.trim();
  return first || req.headers.get('x-real-ip') || 'unknown';
}
