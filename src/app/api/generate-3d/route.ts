import { NextRequest, NextResponse } from 'next/server';
import { aiService } from '@/backend/services/ai/AIService';
import { AIProviderType } from '@/backend/domain/models';
import { isStrictAdmin, resolveRequestUser } from '@/backend/services/auth/sessionGuard';
import { consumeRateLimit } from '@/backend/services/security/rateLimit';

export async function POST(req: NextRequest) {
  try {
    const { user } = await resolveRequestUser(req);
    if (!user) {
      return NextResponse.json(
        { error: 'Vui lòng đăng nhập tài khoản LAYMOR để sử dụng tính năng Tạo Mô Hình 3D Bằng AI.' },
        { status: 401 }
      );
    }

    if (!isStrictAdmin(user)) {
      const quota = await consumeRateLimit(`generate-3d:${user.id}`, 10, 60 * 60);
      if (!quota.allowed) {
        return NextResponse.json(
          { error: 'Bạn đã dùng hết lượt tạo mô hình AI trong giờ này. Vui lòng thử lại sau.' },
          { status: 429, headers: { 'Retry-After': String(quota.retryAfterSec) } }
        );
      }
    }

    const body = await req.json();
    const { imageUrl, imageBase64, engine = 'simulation', prompt, modelType = 'organic' } = body;

    const sourceImage = imageUrl || imageBase64;
    if (!sourceImage) {
      return NextResponse.json({ error: 'Hình ảnh 2D là bắt buộc (imageUrl hoặc imageBase64)' }, { status: 400 });
    }

    const job = await aiService.generate3D(sourceImage, engine as AIProviderType, {
      prompt,
      modelType,
    });

    return NextResponse.json({ success: true, job });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Lỗi khi tạo mô hình 3D' }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  const { user } = await resolveRequestUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Vui lòng đăng nhập tài khoản LAYMOR.' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const jobId = searchParams.get('jobId');

  if (jobId) {
    const job = await aiService.getJob(jobId);
    if (!job) {
      return NextResponse.json({ error: 'Không tìm thấy job' }, { status: 404 });
    }
    return NextResponse.json({ job });
  }

  if (!isStrictAdmin(user)) {
    return NextResponse.json({ error: 'Chỉ Admin mới có quyền liệt kê toàn bộ lịch sử AI Jobs.' }, { status: 403 });
  }

  const jobs = aiService.getAllJobs();
  return NextResponse.json({ jobs });
}
