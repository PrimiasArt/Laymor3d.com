import {
  IOrder,
  IOrderItem,
  IPrinterDevice,
  INITIAL_ORDERS,
  WORKSHOP_PRINTERS,
  OrderFulfillmentStatus,
  OrderPaymentMethod,
  OrderPaymentStatus,
} from '@/backend/domain/order';
import { supabaseCloudService } from '@/backend/db/supabaseClient';
import { executeNeonQuery, isNeonConfigured } from '@/backend/services/neon/neonClient';

class OrderRepository {
  private orders: IOrder[] = [...INITIAL_ORDERS];
  private printers: IPrinterDevice[] = [...WORKSHOP_PRINTERS];
  private hydratedFromCloud = false;
  private hydrationPromise: Promise<void> | null = null;
  private neonTableReady = false;

  constructor() {
    this.hydrateFromCloudStore();
  }

  private async ensureNeonTables(): Promise<void> {
    if (this.neonTableReady || !isNeonConfigured()) return;
    await executeNeonQuery(
      `CREATE TABLE IF NOT EXISTS laymor_orders_store (
        id VARCHAR(64) PRIMARY KEY,
        payload JSONB NOT NULL DEFAULT '{}'::jsonb,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );`
    );
    await executeNeonQuery(
      `CREATE TABLE IF NOT EXISTS orders (
        id VARCHAR(64) PRIMARY KEY,
        customer_name VARCHAR(150) NOT NULL,
        customer_phone VARCHAR(30) NOT NULL,
        customer_address TEXT,
        model_id VARCHAR(64),
        model_title VARCHAR(255) NOT NULL,
        material VARCHAR(50) DEFAULT 'PLA Standard',
        color VARCHAR(50) DEFAULT 'Trắng Sữa',
        infill_percent INT DEFAULT 15,
        layer_height_mm NUMERIC(4, 2) DEFAULT 0.20,
        quantity INT DEFAULT 1,
        total_price_vnd NUMERIC(15, 2) NOT NULL,
        status VARCHAR(50) DEFAULT 'pending',
        shipping_code VARCHAR(100),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );`
    );
    this.neonTableReady = true;
  }

  private hydrateFromCloudStore() {
    if (this.hydratedFromCloud) return;
    this.hydratedFromCloud = true;
    this.hydrationPromise = (async () => {
      if (isNeonConfigured()) {
        try {
          await this.ensureNeonTables();
          const res = await executeNeonQuery<{ payload: { orders?: IOrder[]; printers?: IPrinterDevice[] } }>(
            `SELECT payload FROM laymor_orders_store WHERE id = 'primary' LIMIT 1;`
          );
          const saved = res.data?.[0]?.payload;
          if (saved?.orders && Array.isArray(saved.orders) && saved.orders.length > 0) {
            this.orders = saved.orders;
          }
          if (saved?.printers && Array.isArray(saved.printers) && saved.printers.length > 0) {
            this.printers = saved.printers;
          }
          if (saved?.orders?.length) return;
        } catch {
          // Fallback to Supabase KV
        }
      }

      try {
        const saved = await supabaseCloudService.loadKvState<{
          orders?: IOrder[];
          printers?: IPrinterDevice[];
        }>('laymor_orders_state');
        if (saved?.orders && Array.isArray(saved.orders) && saved.orders.length > 0) {
          this.orders = saved.orders;
        }
        if (saved?.printers && Array.isArray(saved.printers) && saved.printers.length > 0) {
          this.printers = saved.printers;
        }
      } catch {
        // Ignore offline hydration error
      }
    })();
  }

  public async ensureHydrated(): Promise<void> {
    if (!this.hydratedFromCloud) {
      this.hydrateFromCloudStore();
    }
    if (!this.hydrationPromise) return;
    await Promise.race([
      this.hydrationPromise,
      new Promise<void>((resolve) => setTimeout(resolve, 2200)),
    ]);
  }

  private persistOrderToCloud(order?: IOrder) {
    const snapshot = { orders: this.orders, printers: this.printers };

    if (isNeonConfigured()) {
      (async () => {
        try {
          await this.ensureNeonTables();
          await executeNeonQuery(
            `INSERT INTO laymor_orders_store (id, payload, updated_at)
             VALUES ('primary', $1::jsonb, CURRENT_TIMESTAMP)
             ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload, updated_at = CURRENT_TIMESTAMP;`,
            [JSON.stringify(snapshot)]
          );
          if (order) {
            const firstItem = order.items?.[0];
            const totalQty = (order.items || []).reduce((s, it) => s + (it.quantity || 1), 0) || 1;
            await executeNeonQuery(
              `INSERT INTO orders (
                id, customer_name, customer_phone, customer_address, model_id, model_title,
                material, color, infill_percent, quantity, total_price_vnd, status, shipping_code, created_at, updated_at
              ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
              ON CONFLICT (id) DO UPDATE SET
                status = EXCLUDED.status,
                shipping_code = EXCLUDED.shipping_code,
                updated_at = EXCLUDED.updated_at;`,
              [
                order.id,
                order.customerName,
                order.customerPhone,
                order.customerAddress || '',
                firstItem?.id || 'custom',
                firstItem?.title || `Đơn hàng ${order.items?.length || 1} sản phẩm`,
                firstItem?.material || 'PLA Standard',
                firstItem?.color || 'Tiêu chuẩn',
                firstItem?.infillPercent || 15,
                totalQty,
                Number(order.totalAmountVnd || 0),
                order.fulfillmentStatus,
                order.trackingCode || '',
                order.createdAt,
                order.updatedAt,
              ]
            );
          }
        } catch {
          // Ignore background Neon write error
        }
      })();
    }

    supabaseCloudService
      .saveKvState('laymor_orders_state', snapshot)
      .catch(() => {});

    if (order) {
      supabaseCloudService
        .upsertTable('laymor_orders', [
          {
            id: order.id,
            user_id: order.userId || 'guest',
            customer_name: order.customerName,
            customer_phone: order.customerPhone,
            customer_address: order.customerAddress,
            customer_email: order.customerEmail || '',
            notes: order.notes || '',
            items: order.items || [],
            total_amount_vnd: Number(order.totalAmountVnd || 0),
            payment_method: order.paymentMethod,
            payment_status: order.paymentStatus,
            fulfillment_status: order.fulfillmentStatus,
            assigned_printer_id: order.assignedPrinter || null,
            ai_tier: (order as any).aiTier || 'none',
            created_at: order.createdAt,
            updated_at: order.updatedAt,
          },
        ])
        .catch(() => {});
    }
  }

  getAllOrders(): IOrder[] {
    return this.orders;
  }

  getOrderById(id: string): IOrder | undefined {
    return this.orders.find((o) => o.id === id);
  }

  getOrdersByUser(userId: string): IOrder[] {
    return this.orders.filter((o) => o.userId === userId);
  }

  createOrder(data: {
    userId: string;
    customerName: string;
    customerPhone: string;
    customerAddress: string;
    customerEmail?: string;
    notes?: string;
    items: IOrderItem[];
    totalAmountVnd: number;
    paymentMethod: OrderPaymentMethod;
    paymentStatus?: OrderPaymentStatus;
    aiTier?: 'tripo_fast' | 'trellis_pro' | 'meshy_ultra' | 'none';
  }): IOrder {
    const newOrder: IOrder = {
      id: `DH3D-${Math.floor(100000 + Math.random() * 900000)}`,
      userId: data.userId,
      customerName: data.customerName,
      customerPhone: data.customerPhone,
      customerAddress: data.customerAddress,
      customerEmail: data.customerEmail,
      notes: data.notes,
      items: data.items,
      totalAmountVnd: data.totalAmountVnd,
      paymentMethod: data.paymentMethod,
      paymentStatus: data.paymentStatus || (data.paymentMethod === 'cod' ? 'pending' : 'paid'),
      fulfillmentStatus: 'pending_review',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    this.orders.unshift(newOrder);
    this.persistOrderToCloud(newOrder);
    return newOrder;
  }

  updateFulfillmentStatus(
    id: string,
    status: OrderFulfillmentStatus,
    printer?: string
  ): IOrder | undefined {
    const order = this.getOrderById(id);
    if (!order) return undefined;

    order.fulfillmentStatus = status;
    if (printer !== undefined) {
      order.assignedPrinter = printer;
    }
    order.updatedAt = new Date().toISOString();

    // Tự động đồng bộ trạng thái máy in tương ứng
    if (order.assignedPrinter) {
      const prt = this.printers.find((p) => p.name === order.assignedPrinter);
      if (prt) {
        if (status === 'printing') {
          prt.status = 'printing';
          prt.currentOrderId = order.id;
          prt.currentProgressPercent = prt.currentProgressPercent || 15;
        } else if (status === 'completed' || status === 'cancelled') {
          prt.status = 'idle';
          prt.currentOrderId = undefined;
          prt.currentProgressPercent = undefined;
        }
      }
    }

    this.persistOrderToCloud(order);
    return order;
  }

  assignPrinter(id: string, printerName: string): IOrder | undefined {
    const order = this.getOrderById(id);
    if (!order) return undefined;

    order.assignedPrinter = printerName;
    order.fulfillmentStatus = 'printing';
    order.updatedAt = new Date().toISOString();

    const prt = this.printers.find((p) => p.name === printerName);
    if (prt) {
      prt.status = 'printing';
      prt.currentOrderId = order.id;
      prt.currentProgressPercent = 10;
    }

    this.persistOrderToCloud(order);
    return order;
  }

  getPrinters(): IPrinterDevice[] {
    return this.printers;
  }

  updatePrinterProgress(printerId: string, progressPercent: number): boolean {
    const prt = this.printers.find((p) => p.id === printerId);
    if (!prt) return false;
    prt.currentProgressPercent = progressPercent;
    this.persistOrderToCloud();
    return true;
  }

  getWorkshopStats() {
    const totalOrders = this.orders.length;
    const completedOrders = this.orders.filter((o) => o.fulfillmentStatus === 'completed').length;
    const activePrintingJobs = this.orders.filter((o) => o.fulfillmentStatus === 'printing').length;
    const pendingReviewCount = this.orders.filter((o) => o.fulfillmentStatus === 'pending_review' || o.fulfillmentStatus === 'slicing').length;
    const totalRevenueVnd = this.orders
      .filter((o) => o.paymentStatus === 'paid')
      .reduce((sum, o) => sum + o.totalAmountVnd, 0);

    const activePrintersCount = this.printers.filter((p) => p.status === 'printing').length;
    const totalPrintersCount = this.printers.length;

    return {
      totalOrders,
      completedOrders,
      activePrintingJobs,
      pendingReviewCount,
      totalRevenueVnd,
      activePrintersCount,
      totalPrintersCount,
    };
  }

  // Giai đoạn 3: Hủy đơn hoàn tiền, Khiếu nại bảo hành 1 đổi 1, Đánh giá sản phẩm
  cancelOrder(id: string, reason?: string): { success: boolean; message: string; refundedAmount: number } {
    const order = this.getOrderById(id);
    if (!order) return { success: false, message: 'Không tìm thấy đơn hàng', refundedAmount: 0 };

    if (order.fulfillmentStatus === 'delivering' || order.fulfillmentStatus === 'completed') {
      return {
        success: false,
        message: 'Đơn hàng đang giao hoặc đã hoàn tất. Bạn không thể hủy đơn, vui lòng sử dụng tính năng Bảo Hành 1 Đổi 1!',
        refundedAmount: 0,
      };
    }

    if (order.fulfillmentStatus === 'cancelled') {
      return { success: false, message: 'Đơn hàng này đã được hủy trước đó', refundedAmount: 0 };
    }

    order.fulfillmentStatus = 'cancelled';
    order.updatedAt = new Date().toISOString();
    if (reason) order.notes = (order.notes ? `${order.notes} | ` : '') + `Lý do hủy: ${reason}`;

    // Giải phóng máy in nếu đã gán
    if (order.assignedPrinter) {
      const prt = this.printers.find((p) => p.name === order.assignedPrinter);
      if (prt && prt.currentOrderId === order.id) {
        prt.status = 'idle';
        prt.currentOrderId = undefined;
        prt.currentProgressPercent = undefined;
      }
    }

    let refunded = 0;
    if (order.paymentStatus === 'paid') {
      order.paymentStatus = 'refunded';
      refunded = order.totalAmountVnd;
    }

    this.persistOrderToCloud(order);

    return {
      success: true,
      message: refunded > 0
        ? `Đã hủy đơn hàng thành công và hoàn trả 100% (${refunded.toLocaleString('vi-VN')} đ) vào ví số dư của bạn!`
        : 'Đã hủy đơn hàng thành công!',
      refundedAmount: refunded,
    };
  }

  claimWarranty(id: string, reason: string, notes?: string): { success: boolean; message: string } {
    const order = this.getOrderById(id);
    if (!order) return { success: false, message: 'Không tìm thấy đơn hàng' };

    order.fulfillmentStatus = 'warranty_claimed';
    order.warrantyStatus = 'pending';
    order.warrantyReason = reason;
    order.warrantyNotes = notes;
    order.updatedAt = new Date().toISOString();
    this.persistOrderToCloud(order);

    return {
      success: true,
      message: 'Đã tiếp nhận yêu cầu bảo hành 1 đổi 1. Kỹ thuật viên xưởng sẽ kiểm tra và in lại miễn phí trong 24h!',
    };
  }

  reviewOrder(id: string, rating: number, reviewText?: string): { success: boolean; message: string } {
    const order = this.getOrderById(id);
    if (!order) return { success: false, message: 'Không tìm thấy đơn hàng' };

    order.rating = Math.max(1, Math.min(5, rating));
    order.reviewText = reviewText;
    order.updatedAt = new Date().toISOString();
    this.persistOrderToCloud(order);

    return {
      success: true,
      message: 'Cảm ơn bạn đã gửi đánh giá trải nghiệm sản phẩm!',
    };
  }
}

export const orderRepository = new OrderRepository();
