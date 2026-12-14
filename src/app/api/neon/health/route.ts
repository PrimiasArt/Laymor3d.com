import { NextRequest, NextResponse } from 'next/server';
import { isNeonConfigured, executeNeonQuery } from '@/backend/services/neon/neonClient';
import { isStrictAdmin, resolveRequestUser } from '@/backend/services/auth/sessionGuard';

export async function GET(req: NextRequest) {
  const { user } = await resolveRequestUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Vui lòng đăng nhập Admin.' }, { status: 401 });
  }
  if (!isStrictAdmin(user)) {
    return NextResponse.json(
      { error: 'Chỉ Master Admin mới có quyền kiểm tra hạ tầng Database.' },
      { status: 403 }
    );
  }

  const configured = isNeonConfigured();

  if (!configured) {
    return NextResponse.json({
      status: 'unconfigured_fallback',
      message: 'DATABASE_URL chưa được thiết lập. Hệ thống đang chạy chế độ dự phòng.',
      database: 'Neon PostgreSQL (Scale-to-Zero)',
    });
  }

  const startTime = Date.now();
  const testRes = await executeNeonQuery('SELECT NOW() as current_time, version() as version;');
  const latencyMs = Date.now() - startTime;

  if (!testRes.success) {
    return NextResponse.json(
      {
        status: 'connection_error',
        error: testRes.error,
        latencyMs,
      },
      { status: 500 }
    );
  }

  const tablesRes = await executeNeonQuery(`
    SELECT table_name 
    FROM information_schema.tables 
    WHERE table_schema = 'public';
  `);

  return NextResponse.json({
    status: 'connected',
    message: 'Kết nối Neon Serverless PostgreSQL thành công!',
    latencyMs,
    version: testRes.data?.[0]?.version || 'PostgreSQL (Neon)',
    currentTime: testRes.data?.[0]?.current_time,
    existingTables: tablesRes.data?.map((t: any) => t.table_name) || [],
  });
}
