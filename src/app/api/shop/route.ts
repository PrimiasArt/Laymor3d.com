import { isBankInfoConfigured, isMomoConfigured } from '@/backend/domain/payment';
import { NextRequest, NextResponse } from 'next/server';
import { shopService } from '@/backend/services/shop/ShopService';
import { orderRepository } from '@/backend/repositories/OrderRepository';
import { InsufficientBalanceError } from '@/backend/repositories/UserRepository';
import { withdrawalRepository } from '@/modules/wallet-orders/backend/repositories/WithdrawalRepository';
import { resolveRequestActiveUser } from '@/backend/services/auth/sessionGuard';
import { priceCart } from '@/modules/shop/backend/cartPricing';
import type { OrderPaymentMethod } from '@/backend/domain/order';
import { apiErrorResponse, unauthorizedResponse } from '@/backend/services/http/apiError';

export async function GET(req: NextRequest) {
  try {
    await shopService.ensureHydrated();
    const { searchParams } = new URL(req.url);
    const action = searchParams.get('action');
    const id = searchParams.get('id');
    const category = searchParams.get('category');
    const search = searchParams.get('search') || undefined;
    const material = searchParams.get('material') || undefined;
    const brand = searchParams.get('brand') || undefined;
    const subCategory = searchParams.get('subCategory') || undefined;
    const slicer = searchParams.get('slicer') || undefined;
    const isFreeParam = searchParams.get('isFree');
    const isFree = isFreeParam !== null ? isFreeParam === 'true' : undefined;

    // Lấy danh sách sản phẩm của Seller
    if (action === 'get_seller_products') {
      const { user: activeUser } = await resolveRequestActiveUser(req);
      const sellerId = searchParams.get('sellerId') || activeUser?.id;
      if (!sellerId) return unauthorizedResponse();
      const products = shopService.getSellerProducts(sellerId);
      return NextResponse.json({ success: true, products });
    }

    // Lấy hàng đợi kiểm duyệt dành cho Admin & Mod
    if (action === 'get_pending_moderation') {
      const { user: activeUser } = await resolveRequestActiveUser(req);
      if (!activeUser || (activeUser.role !== 'admin' && activeUser.role !== 'mod')) {
        return NextResponse.json({ error: 'Không có quyền truy cập hàng đợi kiểm duyệt' }, { status: 403 });
      }
      const pending = shopService.getPendingModerationProducts();
      return NextResponse.json({ success: true, pending });
    }

    // Lấy danh sách yêu cầu rút tiền của Seller
    if (action === 'get_withdrawals') {
      const { user: activeUser } = await resolveRequestActiveUser(req);
      if (!activeUser) return unauthorizedResponse();
      const sellerId = (activeUser.role === 'admin' || activeUser.role === 'mod')
        ? (searchParams.get('sellerId') || undefined)
        : activeUser.id;
      const withdrawals = await withdrawalRepository.list(sellerId);
      return NextResponse.json({ success: true, withdrawals });
    }

    // Lấy kho tệp 3D cá nhân (Vault)
    if (action === 'get_user_assets') {
      const { user: activeUser } = await resolveRequestActiveUser(req);
      if (!activeUser) return unauthorizedResponse();
      const userId =
        activeUser.role === 'admin' || activeUser.role === 'mod'
          ? searchParams.get('userId') || activeUser.id
          : activeUser.id;
      const assets = shopService.getUserAssets(userId);
      return NextResponse.json({ success: true, assets });
    }

    // Lấy thống kê KPI tồn kho cho Admin & Mod
    if (action === 'inventory_stats') {
      const stats = shopService.getInventoryStats();
      return NextResponse.json({ success: true, stats });
    }

    // Lấy chi tiết 1 sản phẩm
    if (id) {
      const item = shopService.getItemById(id);
      if (!item) {
        return NextResponse.json({ error: 'Không tìm thấy sản phẩm' }, { status: 404 });
      }
      return NextResponse.json({ item });
    }

    // Trả về theo từng tab danh mục
    if (category === 'filaments_accessories') {
      const filaments = shopService.getFilaments({ material, brand, search });
      const accessories = shopService.getAccessories({ subCategory, brand, search });
      return NextResponse.json({ filaments, accessories });
    }

    // Trả về theo từng tab danh mục
    if (category === 'printing_services') {
      const services = shopService.getPrintingServices();
      const profiles = shopService.getPrintProfiles({ slicer, isFree, search });
      return NextResponse.json({ services, profiles });
    }

    if (category === 'models_marketplace') {
      const models = shopService.getShopModels({ isFree, category: subCategory, search });
      return NextResponse.json({ models });
    }

    // Mặc định trả về toàn bộ dữ liệu tổng hợp
    const filaments = shopService.getFilaments({ search });
    const accessories = shopService.getAccessories({ search });
    const services = shopService.getPrintingServices();
    const profiles = shopService.getPrintProfiles({ search });
    const models = shopService.getShopModels({ search });
    const inventoryStats = shopService.getInventoryStats();

    return NextResponse.json({
      filaments,
      accessories,
      services,
      profiles,
      models,
      inventoryStats,
    });
  } catch (error) {
    return apiErrorResponse(error, 'Lỗi server khi lấy dữ liệu shop');
  }
}

export async function POST(req: NextRequest) {
  try {
    await shopService.ensureHydrated();
    const { user: activeUser } = await resolveRequestActiveUser(req);
    if (!activeUser) {
      return unauthorizedResponse('Vui lòng đăng nhập để đặt hàng và quản lý tài khoản.');
    }
    const body = await req.json().catch(() => ({}));
    const { action } = body || {};

    // 1. THANH TOÁN ĐƠN HÀNG: giá & tổng tiền luôn tính lại ở server, client chỉ gửi id + số lượng.
    if (action === 'checkout') {
      const { customerInfo } = body;
      const paymentMethod: OrderPaymentMethod =
        body.paymentMethod === 'wallet' || body.paymentMethod === 'cod'
          ? body.paymentMethod
          : body.paymentMethod === 'momo'
            ? 'momo'
            : 'vietqr';

      if (
        (paymentMethod === 'vietqr' && !isBankInfoConfigured()) ||
        (paymentMethod === 'momo' && !isMomoConfigured())
      ) {
        return NextResponse.json(
          { error: 'Hình thức thanh toán này hiện chưa khả dụng. Vui lòng chọn hình thức khác.' },
          { status: 400 }
        );
      }

      const priced = priceCart(body.items);
      if ('error' in priced) {
        return NextResponse.json({ error: priced.error }, { status: 400 });
      }

      const stockCheck = shopService.validateOrderStock(priced.items);
      if (!stockCheck.ok) {
        return NextResponse.json(
          { error: stockCheck.error || 'Sản phẩm trong giỏ hàng đã hết tồn kho.', outOfStock: true },
          { status: 400 }
        );
      }

      const customerName = String(customerInfo?.name || activeUser.name || '').trim().slice(0, 120);
      const customerPhone = String(customerInfo?.phone || activeUser.phone || '').trim().slice(0, 20);
      const customerAddress = String(customerInfo?.address || activeUser.address || '').trim().slice(0, 500);
      if (!customerName || !customerPhone || !customerAddress) {
        return NextResponse.json(
          { error: 'Vui lòng nhập đầy đủ họ tên, số điện thoại và địa chỉ nhận hàng.' },
          { status: 400 }
        );
      }

      let placed;
      try {
        placed = await orderRepository.placeOrder({
          userId: activeUser.id,
          customerName,
          customerPhone,
          customerAddress,
          customerEmail: activeUser.email,
          notes: customerInfo?.notes ? String(customerInfo.notes).slice(0, 1000) : undefined,
          items: priced.items,
          totalAmountVnd: priced.totalAmountVnd,
          paymentMethod,
          sellerPayouts: priced.sellerPayouts,
        });
      } catch (err) {
        if (err instanceof InsufficientBalanceError) {
          return NextResponse.json(
            {
              error: `Số dư ví không đủ (${err.balanceVnd.toLocaleString('vi-VN')} đ). Vui lòng nạp thêm tiền!`,
              balanceVnd: err.balanceVnd,
              needTopUp: true,
            },
            { status: 402 }
          );
        }
        throw err;
      }

      // Khấu trừ tồn kho vật tư sau khi đơn đã được ghi nhận
      const deductedSkus = shopService.commitOrderStockDeduction(priced.items);
      const { order, newBalanceVnd } = placed;

      return NextResponse.json({
        success: true,
        orderId: order.id,
        order,
        deductedSkus,
        inventoryStats: shopService.getInventoryStats(),
        message:
          order.paymentStatus === 'paid'
            ? 'Đặt hàng thành công!'
            : 'Đã ghi nhận đơn hàng. Đơn sẽ được xử lý sau khi LAYMOR xác nhận thanh toán.',
        totalAmountVnd: order.totalAmountVnd,
        newBalanceVnd,
        paymentMethod,
        paymentStatus: order.paymentStatus,
        itemsCount: priced.items.length,
        createdAt: order.createdAt,
      });
    }

    // 2. SELLER ĐĂNG BÁN SẢN PHẨM MỚI (Chờ kiểm duyệt)
    if (action === 'create_seller_product') {
      const { productType, productData } = body;
      if (!productType || !productData) {
        return NextResponse.json({ error: 'Thiếu thông tin sản phẩm cần đăng bán' }, { status: 400 });
      }

      const created = shopService.createSellerProduct({
        sellerId: activeUser.id,
        sellerName: activeUser.name,
        productType,
        productData,
      });

      return NextResponse.json({
        success: true,
        message: 'Sản phẩm đã được gửi lên hệ thống và đang chờ Admin/Mod phê duyệt!',
        item: created,
      });
    }

    // 3. SELLER YÊU CẦU RÚT TIỀN (Settlement & Withdrawal)
    if (action === 'request_withdrawal') {
      const { amountVnd, bankName, bankAccount, accountHolder, notes } = body;
      const numAmount = Math.round(Number(amountVnd));
      if (!Number.isFinite(numAmount) || numAmount < 50000) {
        return NextResponse.json({ error: 'Số tiền rút tối thiểu là 50.000 đ' }, { status: 400 });
      }
      if (!bankName || !bankAccount) {
        return NextResponse.json({ error: 'Vui lòng nhập ngân hàng và số tài khoản nhận tiền.' }, { status: 400 });
      }

      try {
        const { withdrawal, newBalanceVnd } = await withdrawalRepository.create({
          sellerId: activeUser.id,
          sellerName: activeUser.name,
          amountVnd: numAmount,
          bankName: String(bankName),
          bankAccount: String(bankAccount),
          accountHolder: String(accountHolder || activeUser.name),
          notes,
        });
        return NextResponse.json({
          success: true,
          message: 'Đã tạo yêu cầu rút tiền thành công! Sàn sẽ phê duyệt và chuyển khoản trong vòng 24h.',
          withdrawal,
          newBalanceVnd,
        });
      } catch (err) {
        if (err instanceof InsufficientBalanceError) {
          return NextResponse.json(
            { error: `Số dư ví khả dụng không đủ (${err.balanceVnd.toLocaleString('vi-VN')} đ)` },
            { status: 400 }
          );
        }
        throw err;
      }
    }

    // 4. QUẢN LÝ TỆP 3D CÁ NHÂN (USER 3D ASSETS VAULT)
    if (action === 'user_assets') {
      const { subAction } = body;

      if (subAction === 'add') {
        const asset = shopService.addUserAsset({
          ...(body.assetData || {}),
          userId: activeUser.id,
        });
        return NextResponse.json({
          success: true,
          asset,
          message: 'Đã lưu mô hình 3D vào Vault cá nhân thành công!',
        });
      }

      if (subAction === 'delete') {
        const ok = shopService.deleteUserAsset(body.assetId, activeUser.id);
        return NextResponse.json({ success: ok });
      }

      return NextResponse.json({ error: 'subAction không hợp lệ' }, { status: 400 });
    }

    // ==========================================
    // CÁC HÀNH ĐỘNG QUẢN LÝ KHO DÀNH CHO ADMIN & MOD
    // ==========================================
    const isAuthorized = activeUser && (activeUser.role === 'admin' || activeUser.role === 'mod');

    if (!isAuthorized) {
      return NextResponse.json(
        { error: 'Chỉ Quản trị viên (Admin) và Quản lý (Mod) mới có quyền quản lý kho hàng và sản phẩm' },
        { status: 403 }
      );
    }

    // 2. TẠO SẢN PHẨM MỚI (Filament hoặc Accessory)
    if (action === 'create_product') {
      const { productType, productData } = body;
      if (!productType || !productData) {
        return NextResponse.json({ error: 'Thiếu thông tin sản phẩm cần tạo' }, { status: 400 });
      }

      let createdItem;
      if (productType === 'filament') {
        createdItem = shopService.addFilament(productData);
      } else if (productType === 'accessory') {
        createdItem = shopService.addAccessory(productData);
      } else {
        return NextResponse.json({ error: 'Loại sản phẩm không hợp lệ (phải là filament hoặc accessory)' }, { status: 400 });
      }

      return NextResponse.json({
        success: true,
        message: `Đã thêm sản phẩm "${createdItem.name}" vào kho!`,
        item: createdItem,
        stats: shopService.getInventoryStats(),
      });
    }

    // 3. CẬP NHẬT THÔNG TIN SẢN PHẨM
    if (action === 'update_product') {
      const { id, productType, productData } = body;
      if (!id || !productType || !productData) {
        return NextResponse.json({ error: 'Thiếu thông tin cập nhật sản phẩm' }, { status: 400 });
      }

      let updatedItem = null;
      if (productType === 'filament') {
        updatedItem = shopService.updateFilament(id, productData);
      } else if (productType === 'accessory') {
        updatedItem = shopService.updateAccessory(id, productData);
      }

      if (!updatedItem) {
        return NextResponse.json({ error: 'Không tìm thấy sản phẩm cần cập nhật' }, { status: 404 });
      }

      return NextResponse.json({
        success: true,
        message: `Đã cập nhật sản phẩm "${updatedItem.name}"!`,
        item: updatedItem,
        stats: shopService.getInventoryStats(),
      });
    }

    // 4. XÓA SẢN PHẨM KHỎI KHO
    if (action === 'delete_product') {
      const { id, productType } = body;
      if (!id || !productType) {
        return NextResponse.json({ error: 'Thiếu ID hoặc loại sản phẩm cần xóa' }, { status: 400 });
      }

      let deleted = false;
      if (productType === 'filament') {
        deleted = shopService.deleteFilament(id);
      } else if (productType === 'accessory') {
        deleted = shopService.deleteAccessory(id);
      }

      if (!deleted) {
        return NextResponse.json({ error: 'Không thể xóa hoặc không tìm thấy sản phẩm' }, { status: 404 });
      }

      return NextResponse.json({
        success: true,
        message: 'Đã xóa sản phẩm khỏi kho hàng thành công!',
        stats: shopService.getInventoryStats(),
      });
    }

    // 5. ĐIỀU CHỈNH SỐ LƯỢNG TỒN KHO NHANH (+1, -1, +5, set exact, toggle inStock)
    if (action === 'update_stock') {
      const { id, productType, delta, exact, inStock } = body;
      if (!id || !productType) {
        return NextResponse.json({ error: 'Thiếu thông tin sản phẩm cần cập nhật kho' }, { status: 400 });
      }

      const result = shopService.updateStock(id, productType, { delta, exact, inStock });
      if (!result.success) {
        return NextResponse.json({ error: result.message || 'Không thể cập nhật tồn kho' }, { status: 400 });
      }

      return NextResponse.json({
        success: true,
        message: `Đã cập nhật tồn kho cho "${result.item?.name}" (Tồn hiện tại: ${result.item?.stockCount})`,
        item: result.item,
        stats: shopService.getInventoryStats(),
      });
    }

    // 6. KIỂM DUYỆT SẢN PHẨM CỦA SELLER (ADMIN & MOD)
    if (action === 'moderate_product') {
      const { id, productType, decision, feedback } = body;
      if (!id || !productType || !decision) {
        return NextResponse.json({ error: 'Thiếu thông tin kiểm duyệt' }, { status: 400 });
      }

      const res = shopService.moderateProduct(id, productType, decision, feedback);
      if (!res.success) {
        return NextResponse.json({ error: res.message }, { status: 400 });
      }

      return NextResponse.json({
        success: true,
        message: res.message,
        item: res.item,
      });
    }

    // 7. DUYỆT LỆNH RÚT TIỀN CỦA SELLER (ADMIN & MOD)
    if (action === 'approve_withdrawal') {
      if (activeUser.role !== 'admin') {
        return NextResponse.json({ error: 'Chỉ Admin được xác nhận giải ngân.' }, { status: 403 });
      }
      const { withdrawalId } = body;
      if (!withdrawalId) {
        return NextResponse.json({ error: 'Thiếu mã lệnh rút tiền' }, { status: 400 });
      }

      const ok = await withdrawalRepository.approve(String(withdrawalId));
      if (!ok) {
        return NextResponse.json({ error: 'Không tìm thấy lệnh rút tiền hoặc đã xử lý' }, { status: 404 });
      }

      return NextResponse.json({
        success: true,
        message: 'Đã xác nhận giải ngân lệnh rút tiền thành công!',
      });
    }

    return NextResponse.json({ error: 'Action không hợp lệ' }, { status: 400 });
  } catch (error) {
    return apiErrorResponse(error, 'Lỗi xử lý yêu cầu shop');
  }
}
