import { NextRequest, NextResponse } from 'next/server';
import { userRepository } from '@/backend/repositories/UserRepository';
import { resolveRequestActiveUser, isStrictAdmin } from '@/backend/services/auth/sessionGuard';
import { isSandboxTopupEnabled } from '@/backend/domain/payment';
import { apiErrorResponse, unauthorizedResponse } from '@/backend/services/http/apiError';

/**
 * Kiểm tra / xác nhận giao dịch nạp tiền.
 * - Khách hàng: chỉ xem trạng thái (số dư được cộng bởi webhook ngân hàng).
 * - Admin: được duyệt tay (đã đối chiếu sao kê ngân hàng).
 * - Sandbox (ALLOW_SANDBOX_TOPUP=true): khách tự xác nhận — chỉ dùng cho môi trường thử nghiệm.
 */
export async function POST(req: NextRequest) {
  try {
    const { user: activeUser } = await resolveRequestActiveUser(req);
    if (!activeUser) return unauthorizedResponse();
    const body = await req.json().catch(() => ({}));
    const { transactionId, action } = body || {};

    if (!transactionId) {
      return NextResponse.json({ error: 'Thiếu mã giao dịch (transactionId).' }, { status: 400 });
    }

    const tx = await userRepository.getTransactionById(String(transactionId));
    if (!tx || tx.type !== 'deposit') {
      return NextResponse.json({ error: 'Không tìm thấy giao dịch nạp tiền này.' }, { status: 404 });
    }

    const callerIsAdmin = isStrictAdmin(activeUser);
    if (tx.userId !== activeUser.id && !callerIsAdmin) {
      return NextResponse.json({ error: 'Bạn không có quyền xem giao dịch của tài khoản khác.' }, { status: 403 });
    }

    if (tx.status === 'completed') {
      return NextResponse.json({
        success: true,
        status: 'completed',
        verifiedByWebhook: true,
        creditedAmountVnd: tx.amountVnd,
        newBalanceVnd: await userRepository.getBalance(tx.userId),
        message: `Giao dịch +${tx.amountVnd.toLocaleString('vi-VN')} đ đã được xác nhận thành công!`,
      });
    }

    if (action === 'check_status' || (!callerIsAdmin && !isSandboxTopupEnabled())) {
      return NextResponse.json(
        {
          success: action === 'check_status',
          pendingWebhook: true,
          status: tx.status,
          creditedAmountVnd: 0,
          newBalanceVnd: await userRepository.getBalance(tx.userId),
          ...(action === 'check_status'
            ? {}
            : {
                error:
                  'Hệ thống đang chờ ngân hàng xác nhận (thường 5–30 giây sau khi chuyển khoản). Số dư sẽ tự động cộng ngay khi tiền về!',
              }),
        },
        { status: action === 'check_status' ? 200 : 202 }
      );
    }

    if (tx.status !== 'pending') {
      return NextResponse.json({ error: 'Giao dịch không còn ở trạng thái chờ.' }, { status: 400 });
    }

    const ref = callerIsAdmin
      ? `ADMIN-MANUAL-${activeUser.id}-${tx.id}`
      : `SANDBOX-${tx.id}`;
    const completed = await userRepository.completeDeposit(tx.id, ref);
    if (!completed.ok) {
      return NextResponse.json({ error: 'Không xác nhận được giao dịch.' }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      status: 'completed',
      creditedAmountVnd: tx.amountVnd,
      message: `Nạp thành công ${tx.amountVnd.toLocaleString('vi-VN')} đ vào ví!`,
      newBalanceVnd: completed.newBalanceVnd,
    });
  } catch (err) {
    return apiErrorResponse(err);
  }
}
