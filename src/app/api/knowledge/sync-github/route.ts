import { NextRequest, NextResponse } from 'next/server';
import { GitHubVaultSyncService } from '@/backend/services/knowledge/GitHubVaultSyncService';
import { isStrictAdmin, resolveRequestUser } from '@/backend/services/auth/sessionGuard';

export async function GET(req: NextRequest) {
  const { user } = await resolveRequestUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Vui lòng đăng nhập Admin.' }, { status: 401 });
  }
  if (!isStrictAdmin(user)) {
    return NextResponse.json({ error: 'Chỉ Master Admin mới có quyền xem cấu hình GitHub Sync.' }, { status: 403 });
  }

  const isConfigured = GitHubVaultSyncService.isConfigured();
  const localFiles = GitHubVaultSyncService.getLocalVaultFiles();

  return NextResponse.json({
    status: isConfigured ? 'ready' : 'unconfigured',
    isConfigured,
    totalFiles: localFiles.length,
    files: localFiles.map((f) => f.relativePath),
    instruction: isConfigured
      ? 'Gửi POST request đến route này để bắt đầu đồng bộ toàn bộ file markdown lên GitHub repository.'
      : 'Vui lòng cung cấp GITHUB_VAULT_SYNC_TOKEN trong biến môi trường Server.',
  });
}

export async function POST(req: NextRequest) {
  const { user } = await resolveRequestUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Vui lòng đăng nhập Admin.' }, { status: 401 });
  }
  if (!isStrictAdmin(user)) {
    return NextResponse.json({ error: 'Chỉ Master Admin mới có quyền kích hoạt đồng bộ GitHub.' }, { status: 403 });
  }

  const result = await GitHubVaultSyncService.syncAllNotes();
  return NextResponse.json(result, { status: result.success ? 200 : 207 });
}
