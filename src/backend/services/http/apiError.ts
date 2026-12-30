import { NextResponse } from 'next/server';
import { DatabaseNotConfiguredError } from '@/backend/db/sql';
import { AuthSecretMissingError } from '@/backend/services/auth/ssoSecret';
import { InsufficientBalanceError } from '@/modules/wallet-orders/backend/repositories/UserRepository';

/**
 * Chuyển lỗi thành phản hồi JSON an toàn: không trả nguyên văn err.message của lỗi nội bộ ra ngoài.
 */
export function apiErrorResponse(err: unknown, fallbackMessage = 'Lỗi máy chủ, vui lòng thử lại sau.') {
  if (err instanceof InsufficientBalanceError) {
    return NextResponse.json(
      { error: 'Số dư ví không đủ. Vui lòng nạp thêm tiền!', balanceVnd: err.balanceVnd, needTopUp: true },
      { status: 402 }
    );
  }
  if (err instanceof DatabaseNotConfiguredError || err instanceof AuthSecretMissingError) {
    console.error('[API] Thiếu cấu hình hệ thống:', err.message);
    return NextResponse.json({ error: 'Hệ thống đang bảo trì cấu hình. Vui lòng thử lại sau.' }, { status: 503 });
  }
  console.error('[API] Lỗi không xử lý:', err);
  return NextResponse.json({ error: fallbackMessage }, { status: 500 });
}

export function unauthorizedResponse(message = 'Vui lòng đăng nhập để tiếp tục.') {
  return NextResponse.json({ error: message, requireLogin: true }, { status: 401 });
}
