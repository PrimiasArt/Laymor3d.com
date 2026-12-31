import { NextRequest, NextResponse } from 'next/server';
import { orderRepository } from '@/backend/repositories/OrderRepository';
import { shopService } from '@/backend/services/shop/ShopService';
import { userWalletService } from '@/backend/services/wallet/UserWalletService';
import { OrderFulfillmentStatus } from '@/backend/domain/order';
import { resolveRequestActiveUser, isInternalStaff, isStrictAdmin } from '@/backend/services/auth/sessionGuard';
import { apiErrorResponse, unauthorizedResponse } from '@/backend/services/http/apiError';

export async function GET(req: NextRequest) {
  try {
    const { user: activeUser } = await resolveRequestActiveUser(req);
    if (!activeUser) return unauthorizedResponse('Vui lòng đăng nhập để xem đơn hàng.');

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    const myOrdersOnly = searchParams.get('myOrders') === 'true';
    const isStaffOrAdmin = isInternalStaff(activeUser);

    if (id) {
      const order = await orderRepository.getOrderById(id);
      if (!order || (!isStaffOrAdmin && order.userId !== activeUser.id)) {
        return NextResponse.json({ error: 'Không tìm thấy đơn hàng' }, { status: 404 });
      }
      return NextResponse.json({ order });
    }

    const orders =
      myOrdersOnly || !isStaffOrAdmin
        ? await orderRepository.getOrdersByUser(activeUser.id)
        : await orderRepository.getAllOrders();

    return NextResponse.json({
      success: true,
      orders,
      printers: isStaffOrAdmin ? await orderRepository.getPrinters() : [],
      stats: isStaffOrAdmin ? await orderRepository.getWorkshopStats() : undefined,
      currentUserRole: activeUser.role,
    });
  } catch (err) {
    return apiErrorResponse(err, 'Lỗi lấy thông tin đơn hàng');
  }
}

export async function POST(req: NextRequest) {
  try {
    const { user: activeUser } = await resolveRequestActiveUser(req);
    if (!activeUser) return unauthorizedResponse();
    await shopService.ensureHydrated();
    const body = await req.json().catch(() => ({}));
    const { action, orderId, status, printerName, printerId, progressPercent } = body || {};
    const isStaffOrAdmin = isInternalStaff(activeUser);

    const cancel = async (id: string, reason?: string) => {
      const order = await orderRepository.getOrderById(id);
      if (!order || (order.userId !== activeUser.id && !isStaffOrAdmin)) {
        return NextResponse.json({ error: 'Không tìm thấy đơn hàng' }, { status: 404 });
      }
      const cancelRes = await orderRepository.cancelOrder(id, reason);
      if (!cancelRes.success) {
        return NextResponse.json({ error: cancelRes.message }, { status: 400 });
      }
      // Hoàn lại tồn kho vật tư vào catalog
      shopService.restoreOrderStock(order.items || []);
      return NextResponse.json({
        success: true,
        message: cancelRes.message,
        refundedAmount: cancelRes.refundedAmount,
        order: cancelRes.order,
        newBalanceVnd: await userWalletService.getBalance(activeUser.id),
      });
    };

    // ===== KHÁCH HÀNG: HỦY ĐƠN, BẢO HÀNH, ĐÁNH GIÁ =====
    if (action === 'cancel_order') {
      if (!orderId) return NextResponse.json({ error: 'Thiếu mã đơn hàng' }, { status: 400 });
      return cancel(String(orderId), body.reason ? String(body.reason) : undefined);
    }

    if (action === 'claim_warranty') {
      if (!orderId || !body.reason) {
        return NextResponse.json({ error: 'Thiếu thông tin đơn hàng hoặc lý do yêu cầu bảo hành' }, { status: 400 });
      }
      const order = await orderRepository.getOrderById(String(orderId));
      if (!order || (order.userId !== activeUser.id && !isStaffOrAdmin)) {
        return NextResponse.json({ error: 'Không tìm thấy đơn hàng' }, { status: 404 });
      }
      const claimRes = await orderRepository.claimWarranty(order.id, String(body.reason), body.notes);
      if (!claimRes.success) return NextResponse.json({ error: claimRes.message }, { status: 400 });
      return NextResponse.json({ success: true, message: claimRes.message });
    }

    if (action === 'review_order') {
      if (!orderId || body.rating === undefined) {
        return NextResponse.json({ error: 'Thiếu mã đơn hàng hoặc số sao đánh giá' }, { status: 400 });
      }
      const order = await orderRepository.getOrderById(String(orderId));
      if (!order || order.userId !== activeUser.id) {
        return NextResponse.json({ error: 'Bạn chỉ có thể đánh giá đơn hàng của chính mình' }, { status: 403 });
      }
      const revRes = await orderRepository.reviewOrder(order.id, Number(body.rating), body.reviewText);
      return NextResponse.json(revRes);
    }

    // ===== XƯỞNG & QUẢN TRỊ (STAFF / MOD / ADMIN) =====
    if (!isStaffOrAdmin) {
      return NextResponse.json({ error: 'Bạn không có quyền quản lý đơn hàng.' }, { status: 403 });
    }

    if (action === 'update_status') {
      if (!orderId || !status) {
        return NextResponse.json({ error: 'Thiếu orderId hoặc status' }, { status: 400 });
      }
      if (status === 'cancelled') {
        // Hủy từ màn hình xưởng cũng phải hoàn tiền / thu hồi ký quỹ đúng quy trình.
        return cancel(String(orderId), body.reason ? String(body.reason) : `Xưởng hủy đơn (${activeUser.username})`);
      }
      const updated = await orderRepository.updateFulfillmentStatus(
        String(orderId),
        status as OrderFulfillmentStatus,
        printerName
      );
      if (!updated) {
        return NextResponse.json({ error: 'Không tìm thấy đơn hàng hoặc trạng thái không hợp lệ' }, { status: 404 });
      }
      return NextResponse.json({
        success: true,
        order: updated,
        message: `Đã cập nhật đơn #${orderId} sang trạng thái: ${status}`,
        stats: await orderRepository.getWorkshopStats(),
        printers: await orderRepository.getPrinters(),
      });
    }

    if (action === 'confirm_payment') {
      if (!isStrictAdmin(activeUser)) {
        return NextResponse.json({ error: 'Chỉ Admin được xác nhận thanh toán thủ công.' }, { status: 403 });
      }
      const target = orderId ? await orderRepository.getOrderById(String(orderId)) : undefined;
      if (!target) return NextResponse.json({ error: 'Không tìm thấy đơn hàng' }, { status: 404 });
      const paid = await orderRepository.markOrderPaid(
        target.id,
        target.totalAmountVnd,
        `ADMIN-MANUAL-${activeUser.id}-${target.id}`
      );
      if (paid.status !== 'paid') {
        return NextResponse.json({ error: 'Đơn đã thanh toán hoặc đã hủy, không thể xác nhận.' }, { status: 400 });
      }
      return NextResponse.json({ success: true, order: paid.order, message: `Đã xác nhận thanh toán đơn #${target.id}` });
    }

    if (action === 'assign_printer') {
      if (!orderId || !printerName) {
        return NextResponse.json({ error: 'Thiếu orderId hoặc printerName' }, { status: 400 });
      }
      const updated = await orderRepository.assignPrinter(String(orderId), String(printerName));
      if (!updated) return NextResponse.json({ error: 'Không tìm thấy đơn hàng' }, { status: 404 });
      return NextResponse.json({
        success: true,
        order: updated,
        message: `Đã phân bổ đơn #${orderId} tới máy in: ${printerName}`,
        stats: await orderRepository.getWorkshopStats(),
        printers: await orderRepository.getPrinters(),
      });
    }

    if (action === 'update_printer_progress') {
      if (!printerId || progressPercent === undefined) {
        return NextResponse.json({ error: 'Thiếu printerId hoặc progressPercent' }, { status: 400 });
      }
      const ok = await orderRepository.updatePrinterProgress(String(printerId), Number(progressPercent));
      return NextResponse.json({ success: ok, printers: await orderRepository.getPrinters() });
    }

    return NextResponse.json({ error: 'Action không hợp lệ' }, { status: 400 });
  } catch (err) {
    return apiErrorResponse(err, 'Lỗi máy chủ');
  }
}
