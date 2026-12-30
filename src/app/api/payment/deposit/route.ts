import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { userRepository } from '@/backend/repositories/UserRepository';
import { resolveRequestActiveUser } from '@/backend/services/auth/sessionGuard';
import {
  generateVietQRUrl,
  generateMoMoQRUrl,
  OFFICIAL_BANK_INFO,
  OFFICIAL_MOMO_INFO,
  isBankInfoConfigured,
  isBankWebhookConfigured,
  isMomoConfigured,
} from '@/backend/domain/payment';
import { apiErrorResponse, unauthorizedResponse } from '@/backend/services/http/apiError';
import { consumeRateLimit } from '@/backend/services/security/rateLimit';
import { PG_UNIQUE_VIOLATION, pgErrorCode } from '@/backend/db/sql';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomCode(length: number): string {
  let out = '';
  for (let i = 0; i < length; i++) out += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  return out;
}

export async function POST(req: NextRequest) {
  try {
    const { user: activeUser } = await resolveRequestActiveUser(req);
    if (!activeUser) return unauthorizedResponse('Vui lòng đăng nhập để nạp tiền vào ví.');

    const body = await req.json().catch(() => ({}));
    const method: 'vietqr' | 'momo' = body?.method === 'momo' ? 'momo' : 'vietqr';

    if (method === 'vietqr' && !isBankInfoConfigured()) {
      return NextResponse.json({ error: 'Kênh nạp tiền chuyển khoản đang tạm đóng. Vui lòng liên hệ LAYMOR.' }, { status: 503 });
    }
    if (method === 'momo' && !isMomoConfigured()) {
      return NextResponse.json({ error: 'Kênh nạp tiền MoMo chưa được mở.' }, { status: 503 });
    }

    const depositAmount = Math.round(Number(body?.amount) || 50000);
    if (depositAmount < 10000) {
      return NextResponse.json({ error: 'Số tiền nạp tối thiểu là 10.000 VNĐ' }, { status: 400 });
    }
    if (depositAmount > 100_000_000) {
      return NextResponse.json({ error: 'Số tiền nạp tối đa mỗi giao dịch là 100.000.000 VNĐ' }, { status: 400 });
    }

    const limit = await consumeRateLimit(`deposit:${activeUser.id}`, 20, 60 * 60);
    if (!limit.allowed) {
      return NextResponse.json({ error: 'Bạn đã tạo quá nhiều yêu cầu nạp tiền. Vui lòng thử lại sau.' }, { status: 429 });
    }

    for (let attempt = 0; attempt < 3; attempt++) {
      // Mã nội dung chuyển khoản duy nhất (10 ký tự ngẫu nhiên) để webhook đối soát chính xác.
      const transferContent = `LAYMOR NAP ${randomCode(10)}`;
      const qrCodeUrl =
        method === 'vietqr'
          ? generateVietQRUrl(depositAmount, transferContent)
          : generateMoMoQRUrl(depositAmount, transferContent);
      try {
        const transaction = await userRepository.createPendingDeposit({
          userId: activeUser.id,
          amountVnd: depositAmount,
          method,
          description: `Nạp ${depositAmount.toLocaleString('vi-VN')} đ qua ${method === 'vietqr' ? 'VietQR Napas 24/7' : 'Ví MoMo'}`,
          qrCodeUrl,
          transferContent,
          accountNumber: method === 'vietqr' ? OFFICIAL_BANK_INFO.accountNumber : OFFICIAL_MOMO_INFO.phoneNumber,
          accountName: method === 'vietqr' ? OFFICIAL_BANK_INFO.accountName : OFFICIAL_MOMO_INFO.accountName,
          bankName: method === 'vietqr' ? OFFICIAL_BANK_INFO.bankName : 'Ví Điện Tử MoMo',
        });
        return NextResponse.json({
          success: true,
          transaction,
          bankInfo: OFFICIAL_BANK_INFO,
          momoInfo: OFFICIAL_MOMO_INFO,
          qrCodeUrl,
          transferContent,
          amountVnd: depositAmount,
          webhookEnabled: isBankWebhookConfigured(),
        });
      } catch (err) {
        if (pgErrorCode(err) === PG_UNIQUE_VIOLATION && attempt < 2) continue;
        throw err;
      }
    }
    return NextResponse.json({ error: 'Không tạo được mã nạp tiền, vui lòng thử lại.' }, { status: 500 });
  } catch (err) {
    return apiErrorResponse(err);
  }
}
