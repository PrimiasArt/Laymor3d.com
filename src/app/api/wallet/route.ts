import { NextRequest, NextResponse } from 'next/server';
import { expertProfileService } from '@/backend/services/slicing/ExpertProfileService';
import { userWalletService } from '@/backend/services/wallet/UserWalletService';
import { resolveRequestActiveUser } from '@/backend/services/auth/sessionGuard';

export async function GET(req: NextRequest) {
  const { user } = await resolveRequestActiveUser(req);
  return NextResponse.json({
    success: true,
    userId: user.id,
    balanceVnd: userWalletService.getBalance(user.id),
    unlockedProfileIds: userWalletService.getUnlockedProfiles(user.id),
  });
}

export async function POST(req: NextRequest) {
  try {
    const { user } = await resolveRequestActiveUser(req);
    const body = await req.json();
    const { action, amount, modelId } = body;

    // 1. Nạp tiền vào tài khoản (khóa chế độ tự cộng tiền khi đã bật Webhook Ngân Hàng thực tế)
    if (action === 'topup') {
      const webhookConfigured = Boolean(
        process.env.PAYMENT_WEBHOOK_SECRET ||
          process.env.SEPAY_API_KEY ||
          process.env.PAYOS_CHECKSUM_KEY ||
          process.env.CASSO_SECURE_TOKEN
      );
      if (webhookConfigured && user.role !== 'admin') {
        return NextResponse.json(
          {
            error:
              'Hệ thống đối soát ngân hàng tự động đang bật. Vui lòng tạo mã VietQR tại cửa sổ Nạp Tiền để chuyển khoản!',
          },
          { status: 403 }
        );
      }

      const topUpAmount = Math.max(1000, Math.min(50_000_000, Number(amount) || 50000));
      const newBal = userWalletService.deposit(
        topUpAmount,
        user.role === 'admin' ? 'Nạp số dư ví quản trị (Admin)' : 'Nạp thử nghiệm ví Sandbox',
        user.id
      );
      return NextResponse.json({
        success: true,
        message: `Nạp thành công ${topUpAmount.toLocaleString('vi-VN')} đ!`,
        newBalanceVnd: newBal,
      });
    }

    // 2. Mở khóa Profile In Pro (Phí: 1.000 VNĐ - cô lập theo từng userId)
    if (action === 'unlock') {
      const UNLOCK_COST = 1000;
      if (!modelId) {
        return NextResponse.json({ error: 'Thiếu modelId' }, { status: 400 });
      }

      if (userWalletService.hasUnlocked(modelId, user.id)) {
        const profile = expertProfileService.getProfile(modelId);
        return NextResponse.json({
          success: true,
          alreadyUnlocked: true,
          profile,
          balanceVnd: userWalletService.getBalance(user.id),
          unlockedProfileIds: userWalletService.getUnlockedProfiles(user.id),
        });
      }

      const result = userWalletService.unlock(modelId, UNLOCK_COST, user.id);
      if (!result.success) {
        return NextResponse.json(
          {
            error: 'Số dư không đủ. Vui lòng nạp thêm tiền để mở khóa Profile Pro!',
            balanceVnd: userWalletService.getBalance(user.id),
            requiredVnd: UNLOCK_COST,
          },
          { status: 402 }
        );
      }

      const profile = expertProfileService.getProfile(modelId);
      return NextResponse.json({
        success: true,
        message: `Đã mở khóa thành công Profile In Chuyên Nghiệp (-1.000 đ)`,
        profile,
        balanceVnd: userWalletService.getBalance(user.id),
        unlockedProfileIds: userWalletService.getUnlockedProfiles(user.id),
      });
    }

    // 3. Khóa lại Profile In (Dành cho Demo tính năng - cô lập theo từng userId)
    if (action === 'lock') {
      if (!modelId) {
        return NextResponse.json({ error: 'Thiếu modelId' }, { status: 400 });
      }

      userWalletService.lock(modelId, 1000, user.id);

      return NextResponse.json({
        success: true,
        message: `Đã khóa lại Profile in mẫu (+1.000 đ hoàn lại)`,
        balanceVnd: userWalletService.getBalance(user.id),
        unlockedProfileIds: userWalletService.getUnlockedProfiles(user.id),
      });
    }

    return NextResponse.json({ error: 'Action không hợp lệ' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

