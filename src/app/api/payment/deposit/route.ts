import { NextRequest, NextResponse } from 'next/server';
import { userRepository } from '@/backend/repositories/UserRepository';
import { resolveRequestActiveUser } from '@/backend/services/auth/sessionGuard';
import {
  generateVietQRUrl,
  generateMoMoQRUrl,
  OFFICIAL_BANK_INFO,
  OFFICIAL_MOMO_INFO,
  PaymentMethod,
} from '@/backend/domain/payment';

export async function POST(req: NextRequest) {
  try {
    const { user: activeUser } = await resolveRequestActiveUser(req);
    const body = await req.json();
    const { amount, method = 'vietqr' } = body;

    const depositAmount = Math.round(Number(amount) || 50000);
    if (depositAmount < 10000) {
      return NextResponse.json({ error: 'Số tiền nạp tối thiểu là 10.000 VNĐ' }, { status: 400 });
    }
    if (depositAmount > 100_000_000) {
      return NextResponse.json({ error: 'Số tiền nạp tối đa mỗi giao dịch là 100.000.000 VNĐ' }, { status: 400 });
    }

    const shortCode = Math.random().toString(36).substring(2, 8).toUpperCase();
    const cleanUserTag = activeUser.id.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase();
    const transferContent = `3DHUB NAP ${cleanUserTag} ${shortCode}`;

    const qrCodeUrl =
      method === 'vietqr'
        ? generateVietQRUrl(depositAmount, transferContent)
        : generateMoMoQRUrl(depositAmount, transferContent);

    const transaction = userRepository.addTransaction({
      userId: activeUser.id,
      amountVnd: depositAmount,
      method: method as PaymentMethod,
      type: 'deposit',
      status: 'pending',
      description: `Nạp ${depositAmount.toLocaleString('vi-VN')} đ qua ${method === 'vietqr' ? 'VietQR Napas 24/7' : 'Ví MoMo'}`,
      qrCodeUrl,
      transferContent,
      accountNumber: method === 'vietqr' ? OFFICIAL_BANK_INFO.accountNumber : OFFICIAL_MOMO_INFO.phoneNumber,
      accountName: method === 'vietqr' ? OFFICIAL_BANK_INFO.accountName : OFFICIAL_MOMO_INFO.accountName,
      bankName: method === 'vietqr' ? OFFICIAL_BANK_INFO.bankName : 'Ví Điện Tử MoMo',
    });

    const webhookEnabled = Boolean(
      process.env.PAYMENT_WEBHOOK_SECRET ||
        process.env.SEPAY_API_KEY ||
        process.env.PAYOS_CHECKSUM_KEY ||
        process.env.CASSO_SECURE_TOKEN
    );

    return NextResponse.json({
      success: true,
      transaction,
      bankInfo: OFFICIAL_BANK_INFO,
      momoInfo: OFFICIAL_MOMO_INFO,
      qrCodeUrl,
      transferContent,
      amountVnd: depositAmount,
      webhookEnabled,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
