import { NextRequest, NextResponse } from 'next/server';
import { userRepository } from '@/backend/repositories/UserRepository';
import { userWalletService } from '@/backend/services/wallet/UserWalletService';
import { resolveRequestActiveUser } from '@/backend/services/auth/sessionGuard';

export async function POST(req: NextRequest) {
  try {
    await userRepository.ensureHydrated();
    const { user: activeUser } = await resolveRequestActiveUser(req);
    const body = await req.json();
    const { transactionId, action } = body;

    if (!transactionId) {
      return NextResponse.json({ error: 'Thiếu mã giao dịch (transactionId).' }, { status: 400 });
    }

    const tx = userRepository.getAllTransactions().find((t) => t.id === transactionId);
    if (!tx) {
      return NextResponse.json({ error: 'Không tìm thấy giao dịch nạp tiền này.' }, { status: 404 });
    }

    if (tx.userId !== activeUser.id && activeUser.role !== 'admin') {
      return NextResponse.json(
        { error: 'Bạn không có quyền xác nhận giao dịch của tài khoản khác.' },
        { status: 403 }
      );
    }

    // Nếu giao dịch đã được đối soát tự động qua Webhook ngân hàng trước đó
    if (tx.status === 'completed') {
      return NextResponse.json({
        success: true,
        status: 'completed',
        verifiedByWebhook: true,
        creditedAmountVnd: tx.amountVnd,
        newBalanceVnd: userWalletService.getBalance(tx.userId),
        message: `Giao dịch +${tx.amountVnd.toLocaleString('vi-VN')} đ đã được xác nhận thành công!`,
      });
    }

    // Chế độ Polling tự động từ TopUpModal (chỉ kiểm tra trạng thái, không tự cộng tiền)
    if (action === 'check_status') {
      return NextResponse.json({
        success: true,
        status: tx.status,
        creditedAmountVnd: 0,
        newBalanceVnd: userWalletService.getBalance(tx.userId),
      });
    }

    const webhookConfigured = Boolean(
      process.env.PAYMENT_WEBHOOK_SECRET ||
        process.env.SEPAY_API_KEY ||
        process.env.PAYOS_CHECKSUM_KEY ||
        process.env.CASSO_SECURE_TOKEN
    );

    // Khi đã bật Webhook ngân hàng thực tế: chặn người dùng tự cộng tiền thủ công
    if (webhookConfigured && activeUser.role !== 'admin') {
      return NextResponse.json(
        {
          success: false,
          pendingWebhook: true,
          status: tx.status,
          error:
            'Hệ thống đang chờ ngân hàng đối soát tự động qua VietQR Webhook (thường mất 5–30 giây sau khi chuyển khoản). Số dư sẽ tự động cộng ngay khi tiền về!',
        },
        { status: 202 }
      );
    }

    // Chế độ Sandbox (chưa gắn khóa Webhook) hoặc Quản trị viên (Admin) duyệt tay:
    // Luôn lấy số tiền gốc tx.amountVnd trên máy chủ, tuyệt đối không tin body.amount từ client
    const completed = userRepository.completeTransaction(
      tx.id,
      activeUser.role === 'admin' ? 'ADMIN-MANUAL' : 'SANDBOX-DEMO'
    );

    return NextResponse.json({
      success: true,
      status: 'completed',
      creditedAmountVnd: tx.amountVnd,
      message: `Nạp thành công ${tx.amountVnd.toLocaleString('vi-VN')} đ vào ví!`,
      newBalanceVnd: completed.newBalanceVnd ?? userWalletService.getBalance(tx.userId),
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
