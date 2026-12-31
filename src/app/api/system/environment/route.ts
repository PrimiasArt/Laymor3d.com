import { COMPANY_INFO } from '@/backend/domain/company';
import { NextRequest, NextResponse } from 'next/server';
import { configRepository } from '@/backend/repositories/ConfigRepository';
import { resolveRequestUser } from '@/backend/services/auth/sessionGuard';

export async function GET(req: NextRequest) {
  try {
    const [{ user }] = await Promise.all([
      resolveRequestUser(req),
      configRepository.ensureHydratedAsync(),
    ]);
    const isAdmin = Boolean(user && user.role === 'admin');
    const config = configRepository.getConfig();
    return NextResponse.json({
      success: true,
      environment: config.environment || 'official',
      commercial: {
        brandName: config.commercial?.brandName || COMPANY_INFO.brandName,
        companyName: config.commercial?.companyName || COMPANY_INFO.companyName,
        hotline: config.commercial?.hotline || COMPANY_INFO.hotline,
        supportEmail: config.commercial?.supportEmail || COMPANY_INFO.supportEmail,
        address: config.commercial?.address || COMPANY_INFO.address,
        ...(isAdmin
          ? {
              taxCode: config.commercial?.taxCode || COMPANY_INFO.taxCode,
              commercialMarginPercent: config.commercial?.commercialMarginPercent ?? 25,
            }
          : {}),
        warrantyPolicy: config.commercial?.warrantyPolicy || 'Bảo hành 1 đổi 1 trong 7 ngày nếu lỗi in',
        vatEnabled: config.commercial?.vatEnabled ?? true,
      },
      ...(isAdmin
        ? {
            profitMarginPercent: config.operations?.profitMarginPercent ?? 0,
            updatedAt: config.updatedAt,
            updatedBy: config.updatedBy,
          }
        : {}),
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const [{ user }] = await Promise.all([
      resolveRequestUser(req),
      configRepository.ensureHydratedAsync(),
    ]);

    if (!user || user.role !== 'admin') {
      return NextResponse.json(
        { error: 'Chỉ tài khoản Quản Trị Viên (Admin) mới có quyền chuyển đổi môi trường Staging / Official!' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const { environment } = body;

    if (environment !== 'staging' && environment !== 'official') {
      return NextResponse.json(
        { error: 'Môi trường không hợp lệ. Chỉ chấp nhận "staging" hoặc "official".' },
        { status: 400 }
      );
    }

    const updatedConfig = configRepository.setEnvironment(environment, user.name || user.username || 'Admin');
    await configRepository.persistDurableAsync();

    return NextResponse.json({
      success: true,
      environment: updatedConfig.environment,
      message:
        environment === 'official'
          ? '🌟 Đã kích hoạt [Bản Thương Mại Official]: Vận hành sản xuất thực tế & bảng giá thương mại niêm yết.'
          : '🧪 Đã chuyển sang [Bản Thử Nghiệm Staging]: Kích hoạt sandbox thử nghiệm, giá gốc 0% phụ thu.',
      updatedConfig: {
        ...updatedConfig,
        apiKeys: undefined,
      },
    });
  } catch (err: any) {
    console.error('Error in POST /api/system/environment:', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
