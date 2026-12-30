import { NextRequest, NextResponse } from 'next/server';
import { expertProfileService } from '@/backend/services/slicing/ExpertProfileService';
import { userWalletService } from '@/backend/services/wallet/UserWalletService';
import { resolveRequestActiveUser } from '@/backend/services/auth/sessionGuard';
import { apiErrorResponse, unauthorizedResponse } from '@/backend/services/http/apiError';
import { isSandboxTopupEnabled } from '@/backend/domain/payment';

const UNLOCK_COST = 1000;

export async function GET(req: NextRequest) {
  try {
    const { user } = await resolveRequestActiveUser(req);
    if (!user) {
      // Khách chưa đăng nhập: không có ví, chỉ có profile miễn phí.
      return NextResponse.json({
        success: true,
        userId: null,
        balanceVnd: 0,
        unlockedProfileIds: ['benchy'],
        requireLogin: true,
      });
    }
    return NextResponse.json({
      success: true,
      userId: user.id,
      balanceVnd: await userWalletService.getBalance(user.id),
      unlockedProfileIds: await userWalletService.getUnlockedProfiles(user.id),
    });
  } catch (err) {
    return apiErrorResponse(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const { user } = await resolveRequestActiveUser(req);
    if (!user) return unauthorizedResponse('Vui lòng đăng nhập để dùng ví LAYMOR.');
    const body = await req.json().catch(() => ({}));
    const { action, amount, modelId } = body || {};

    // 1. Nạp thử (sandbox) — CHỈ bật khi ALLOW_SANDBOX_TOPUP=true (môi trường thử nghiệm).
    //    Nạp tiền thật đi qua /api/payment/deposit + webhook ngân hàng.
    if (action === 'topup') {
      if (!isSandboxTopupEnabled()) {
        return NextResponse.json(
          { error: 'Vui lòng tạo mã VietQR tại cửa sổ Nạp Tiền để chuyển khoản. Số dư sẽ tự cộng khi ngân hàng xác nhận.' },
          { status: 403 }
        );
      }
      const topUpAmount = Math.max(1000, Math.min(5_000_000, Math.round(Number(amount) || 50000)));
      const newBal = await userWalletService.deposit(topUpAmount, 'Nạp thử nghiệm ví Sandbox', user.id);
      return NextResponse.json({
        success: true,
        message: `Nạp thử thành công ${topUpAmount.toLocaleString('vi-VN')} đ!`,
        newBalanceVnd: newBal,
      });
    }

    // 2. Mở khóa Profile In Pro (phí 1.000 đ)
    if (action === 'unlock') {
      if (!modelId || typeof modelId !== 'string') {
        return NextResponse.json({ error: 'Thiếu modelId' }, { status: 400 });
      }
      if (!expertProfileService.hasProfile(modelId)) {
        return NextResponse.json({ error: 'Không tìm thấy profile in' }, { status: 404 });
      }
      const profile = expertProfileService.getProfile(modelId);

      if (await userWalletService.hasUnlocked(modelId, user.id)) {
        return NextResponse.json({
          success: true,
          alreadyUnlocked: true,
          profile,
          balanceVnd: await userWalletService.getBalance(user.id),
          unlockedProfileIds: await userWalletService.getUnlockedProfiles(user.id),
        });
      }

      const result = await userWalletService.unlock(modelId, UNLOCK_COST, user.id);
      if (!result.success) {
        return NextResponse.json(
          {
            error: 'Số dư không đủ. Vui lòng nạp thêm tiền để mở khóa Profile Pro!',
            balanceVnd: await userWalletService.getBalance(user.id),
            requiredVnd: UNLOCK_COST,
          },
          { status: 402 }
        );
      }

      return NextResponse.json({
        success: true,
        message: `Đã mở khóa thành công Profile In Chuyên Nghiệp (-1.000 đ)`,
        profile,
        balanceVnd: await userWalletService.getBalance(user.id),
        unlockedProfileIds: await userWalletService.getUnlockedProfiles(user.id),
      });
    }

    // 3. Khóa lại Profile In (hoàn 1.000 đ nếu thực sự đang mở khóa)
    if (action === 'lock') {
      if (!modelId || typeof modelId !== 'string') {
        return NextResponse.json({ error: 'Thiếu modelId' }, { status: 400 });
      }
      await userWalletService.lock(modelId, UNLOCK_COST, user.id);
      return NextResponse.json({
        success: true,
        message: `Đã khóa lại Profile in mẫu (+1.000 đ hoàn lại)`,
        balanceVnd: await userWalletService.getBalance(user.id),
        unlockedProfileIds: await userWalletService.getUnlockedProfiles(user.id),
      });
    }

    return NextResponse.json({ error: 'Action không hợp lệ' }, { status: 400 });
  } catch (err) {
    return apiErrorResponse(err);
  }
}
