import crypto from 'node:crypto';
import {
  IOrder,
  IOrderItem,
  IOrderPaymentIssue,
  IPrinterDevice,
  OrderFulfillmentStatus,
  OrderPaymentMethod,
  OrderPaymentStatus,
} from '@/backend/domain/order';
import { getDb } from '@/backend/db/schema';
import { PG_CHECK_VIOLATION, PG_UNIQUE_VIOLATION, pgErrorCode, SqlStatement } from '@/backend/db/sql';
import {
  InsufficientBalanceError,
  newId,
  userRepository,
} from '@/modules/wallet-orders/backend/repositories/UserRepository';

export const ORDER_FULFILLMENT_STATUSES: OrderFulfillmentStatus[] = [
  'pending_review',
  'slicing',
  'queued',
  'printing',
  'post_processing',
  'packaging',
  'delivering',
  'completed',
  'cancelled',
  'warranty_claimed',
  'warranty_reprinting',
];

interface OrderRow {
  id: string;
  user_id: string;
  payment_method: OrderPaymentMethod;
  payment_status: OrderPaymentStatus;
  fulfillment_status: OrderFulfillmentStatus;
  total_amount_vnd: string | number;
  data: IOrder & { sellerPayouts?: Record<string, number> };
  created_at: string | Date;
  updated_at: string | Date;
}

function toIso(v: string | Date): string {
  return v instanceof Date ? v.toISOString() : new Date(v).toISOString();
}

function rowToOrder(row: OrderRow): IOrder {
  const { sellerPayouts: _internal, ...data } = row.data || ({} as IOrder);
  return {
    ...data,
    id: row.id,
    userId: row.user_id,
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    fulfillmentStatus: row.fulfillment_status,
    totalAmountVnd: Number(row.total_amount_vnd || 0),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function generateOrderId(): string {
  return `DH3D-${crypto.randomInt(10_000_000, 99_999_999)}`;
}

class OrderRepository {
  async getAllOrders(limit = 500): Promise<IOrder[]> {
    const db = await getDb();
    const rows = await db.query<OrderRow>(`SELECT * FROM lm_orders ORDER BY created_at DESC LIMIT $1`, [limit]);
    return rows.map(rowToOrder);
  }

  async getOrderById(id: string): Promise<IOrder | undefined> {
    if (!id) return undefined;
    const db = await getDb();
    const rows = await db.query<OrderRow>(`SELECT * FROM lm_orders WHERE id = $1`, [id]);
    return rows[0] ? rowToOrder(rows[0]) : undefined;
  }

  async getOrdersByUser(userId: string, limit = 200): Promise<IOrder[]> {
    const db = await getDb();
    const rows = await db.query<OrderRow>(
      `SELECT * FROM lm_orders WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2`,
      [userId, limit]
    );
    return rows.map(rowToOrder);
  }

  /**
   * Tạo đơn hàng. Với thanh toán ví: trừ ví + ghi lịch sử + tạo đơn + ký quỹ Seller trong CÙNG 1 transaction.
   * Phương thức khác (COD / chuyển khoản) => đơn ở trạng thái chờ thanh toán ('pending').
   * `totalAmountVnd` và `items` phải được tính / xác thực ở server trước khi gọi.
   */
  async placeOrder(data: {
    userId: string;
    customerName: string;
    customerPhone: string;
    customerAddress: string;
    customerEmail?: string;
    notes?: string;
    items: IOrderItem[];
    totalAmountVnd: number;
    paymentMethod: OrderPaymentMethod;
    sellerPayouts?: Record<string, number>;
  }): Promise<{ order: IOrder; newBalanceVnd: number }> {
    const total = Math.round(data.totalAmountVnd);
    if (!Number.isFinite(total) || total < 0) throw new Error('Tổng tiền đơn hàng không hợp lệ');
    const paidByWallet = data.paymentMethod === 'wallet';
    const paymentStatus: OrderPaymentStatus = paidByWallet ? 'paid' : 'pending';
    const db = await getDb();

    for (let attempt = 0; attempt < 3; attempt++) {
      const now = new Date().toISOString();
      const order: IOrder & { sellerPayouts?: Record<string, number> } = {
        id: generateOrderId(),
        userId: data.userId,
        customerName: data.customerName,
        customerPhone: data.customerPhone,
        customerAddress: data.customerAddress,
        customerEmail: data.customerEmail,
        notes: data.notes,
        items: data.items,
        totalAmountVnd: total,
        paymentMethod: data.paymentMethod,
        paymentStatus,
        fulfillmentStatus: 'pending_review',
        createdAt: now,
        updatedAt: now,
        sellerPayouts: data.sellerPayouts && Object.keys(data.sellerPayouts).length ? data.sellerPayouts : undefined,
      };

      const statements: SqlStatement[] = [];
      if (paidByWallet && total > 0) {
        statements.push(
          {
            text: `UPDATE lm_users SET wallet_balance_vnd = wallet_balance_vnd - $2, updated_at = now() WHERE id = $1`,
            params: [data.userId, total],
          },
          {
            text: `INSERT INTO lm_wallet_tx (id, user_id, amount_vnd, method, type, status, description)
                   VALUES ($1, $2, $3, 'wallet', 'order_payment', 'completed', $4)`,
            params: [newId('tx'), data.userId, total, `Thanh toán đơn hàng #${order.id} (${data.items.length} món)`],
          }
        );
      }
      statements.push({
        text: `INSERT INTO lm_orders (id, user_id, payment_method, payment_status, fulfillment_status, total_amount_vnd, data)
               SELECT $1, $2, $3, $4, 'pending_review', $5, $6::jsonb
               WHERE EXISTS (SELECT 1 FROM lm_users WHERE id = $2 AND status = 'active')
               RETURNING id`,
        params: [order.id, data.userId, data.paymentMethod, paymentStatus, total, JSON.stringify(order)],
      });
      if (paidByWallet) {
        for (const [sellerId, amount] of Object.entries(order.sellerPayouts || {})) {
          if (!(amount > 0)) continue;
          statements.push(
            {
              text: `UPDATE lm_users SET seller_pending_balance_vnd = seller_pending_balance_vnd + $2, updated_at = now()
                     WHERE id = $1`,
              params: [sellerId, amount],
            },
            {
              text: `INSERT INTO lm_wallet_tx (id, user_id, amount_vnd, method, type, status, description)
                     SELECT $1, $2, $3, 'wallet', 'order_payment', 'completed', $4
                     WHERE EXISTS (SELECT 1 FROM lm_users WHERE id = $2)`,
              params: [newId('tx'), sellerId, amount, `Ký quỹ doanh thu đơn hàng #${order.id} (sau 8% phí sàn)`],
            }
          );
        }
      }

      try {
        const results = await db.transaction(statements);
        const insertResult = results[paidByWallet && total > 0 ? 2 : 0];
        if (!insertResult || insertResult.length === 0) {
          throw new Error('Tài khoản không hợp lệ hoặc đã bị khóa.');
        }
        const created = await this.getOrderById(order.id);
        return {
          order: created || order,
          newBalanceVnd: await userRepository.getBalance(data.userId),
        };
      } catch (err) {
        const code = pgErrorCode(err);
        if (code === PG_CHECK_VIOLATION) {
          throw new InsufficientBalanceError(await userRepository.getBalance(data.userId));
        }
        if (code === PG_UNIQUE_VIOLATION && attempt < 2) continue; // trùng mã đơn, thử mã khác
        throw err;
      }
    }
    throw new Error('Không tạo được mã đơn hàng, vui lòng thử lại.');
  }

  /**
   * Ghi nhận thanh toán (webhook ngân hàng hoặc Admin xác nhận tay) trong 1 câu lệnh nguyên tử:
   * đơn pending -> paid, lưu mã tham chiếu UNIQUE (chống xử lý trùng), ghi ký quỹ Seller.
   */
  async markOrderPaid(
    id: string,
    receivedVnd: number,
    externalRef: string
  ): Promise<{ status: 'paid' | 'already_paid' | 'underpaid' | 'order_cancelled' | 'duplicate_ref' | 'not_found'; order?: IOrder }> {
    const received = Math.floor(Number(receivedVnd));
    if (!Number.isFinite(received) || received < 0 || !externalRef) throw new Error('Thông tin thanh toán không hợp lệ');
    const db = await getDb();
    let rows: OrderRow[];
    try {
      rows = await db.query<OrderRow>(
        `WITH upd AS (
           UPDATE lm_orders SET payment_status = 'paid',
             data = data || jsonb_build_object('paymentStatus', 'paid', 'paidAt', $5::text,
               'paymentRef', $3::text, 'paidAmountVnd', $2::bigint),
             updated_at = now()
           WHERE id = $1 AND payment_status = 'pending' AND fulfillment_status <> 'cancelled' AND total_amount_vnd <= $2::bigint
           RETURNING *
         ), pay_tx AS (
           INSERT INTO lm_wallet_tx (id, user_id, amount_vnd, method, type, status, description, external_ref)
           SELECT $4::text, upd.user_id, upd.total_amount_vnd, upd.payment_method, 'order_payment', 'completed',
             'Thanh toán trực tiếp đơn hàng #' || upd.id, $3::text
           FROM upd
           RETURNING id
         ), payout AS (
           SELECT upd.id AS order_id, p.key AS seller_id, round(p.value::numeric)::bigint AS amount
           FROM upd, jsonb_each_text(COALESCE(upd.data->'sellerPayouts', '{}'::jsonb)) p
         ), credit AS (
           UPDATE lm_users u SET seller_pending_balance_vnd = u.seller_pending_balance_vnd + payout.amount, updated_at = now()
           FROM payout WHERE u.id = payout.seller_id AND payout.amount > 0
           RETURNING u.id, payout.amount, payout.order_id
         ), credit_tx AS (
           INSERT INTO lm_wallet_tx (id, user_id, amount_vnd, method, type, status, description)
           SELECT $4::text || '-' || credit.id, credit.id, credit.amount, 'wallet', 'order_payment', 'completed',
             'Ký quỹ doanh thu đơn hàng #' || credit.order_id || ' (sau 8% phí sàn)'
           FROM credit
           RETURNING id
         )
         SELECT * FROM upd`,
        [id, received, externalRef, newId('tx'), new Date().toISOString()]
      );
    } catch (err) {
      if (pgErrorCode(err) === PG_UNIQUE_VIOLATION) return { status: 'duplicate_ref' };
      throw err;
    }
    if (rows[0]) return { status: 'paid', order: rowToOrder(rows[0]) };

    const order = await this.getOrderById(id);
    if (!order) return { status: 'not_found' };
    if (order.paymentRef === externalRef) return { status: 'duplicate_ref', order };
    if (order.fulfillmentStatus === 'cancelled') return { status: 'order_cancelled', order };
    if (order.paymentStatus !== 'pending') return { status: 'already_paid', order };
    return { status: 'underpaid', order };
  }

  /** Lưu khoản tiền không tự khớp được vào đơn để Admin thấy và xử lý; cùng mã tham chiếu chỉ lưu 1 lần. */
  async recordPaymentIssue(id: string, issue: Omit<IOrderPaymentIssue, 'at'>): Promise<void> {
    const db = await getDb();
    await db.query(
      `UPDATE lm_orders SET
         data = data || jsonb_build_object('paymentIssues', COALESCE(data->'paymentIssues', '[]'::jsonb) || jsonb_build_array($2::jsonb)),
         updated_at = now()
       WHERE id = $1
         AND NOT (COALESCE(data->'paymentIssues', '[]'::jsonb) @> jsonb_build_array(jsonb_build_object('ref', $3::text)))`,
      [id, JSON.stringify({ ...issue, at: new Date().toISOString() }), issue.ref]
    );
  }

  async getPrinters(): Promise<IPrinterDevice[]> {
    const db = await getDb();
    const rows = await db.query<{ data: IPrinterDevice }>(`SELECT data FROM lm_printers ORDER BY id`);
    return rows.map((r) => r.data);
  }

  private async patchPrinterByName(name: string, patch: Record<string, unknown>): Promise<void> {
    const db = await getDb();
    // Các khóa có giá trị null sẽ bị xóa khỏi JSON (jsonb_strip_nulls).
    await db.query(
      `UPDATE lm_printers SET data = jsonb_strip_nulls(data || $2::jsonb), updated_at = now() WHERE data->>'name' = $1`,
      [name, JSON.stringify(patch)]
    );
  }

  async updateFulfillmentStatus(
    id: string,
    status: OrderFulfillmentStatus,
    printer?: string
  ): Promise<IOrder | undefined> {
    if (!ORDER_FULFILLMENT_STATUSES.includes(status)) return undefined;
    if (status === 'cancelled') {
      // Hủy đơn luôn đi qua cancelOrder để hoàn tiền / ký quỹ đúng.
      return undefined;
    }
    const db = await getDb();
    const patch: Record<string, unknown> = { fulfillmentStatus: status };
    if (printer !== undefined) patch.assignedPrinter = printer;
    const rows = await db.query<OrderRow>(
      `UPDATE lm_orders SET fulfillment_status = $2, data = data || $3::jsonb, updated_at = now()
       WHERE id = $1 AND fulfillment_status <> 'cancelled' RETURNING *`,
      [id, status, JSON.stringify(patch)]
    );
    if (!rows[0]) return undefined;
    const order = rowToOrder(rows[0]);
    if (order.assignedPrinter) {
      if (status === 'printing') {
        await this.patchPrinterByName(order.assignedPrinter, {
          status: 'printing',
          currentOrderId: order.id,
          currentProgressPercent: 15,
        });
      } else if (status === 'completed') {
        await this.patchPrinterByName(order.assignedPrinter, {
          status: 'idle',
          currentOrderId: null,
          currentProgressPercent: null,
        });
      }
    }
    return order;
  }

  async assignPrinter(id: string, printerName: string): Promise<IOrder | undefined> {
    const db = await getDb();
    const rows = await db.query<OrderRow>(
      `UPDATE lm_orders SET fulfillment_status = 'printing',
         data = data || jsonb_build_object('assignedPrinter', $2::text, 'fulfillmentStatus', 'printing'),
         updated_at = now()
       WHERE id = $1 AND fulfillment_status <> 'cancelled' RETURNING *`,
      [id, printerName]
    );
    if (!rows[0]) return undefined;
    await this.patchPrinterByName(printerName, {
      status: 'printing',
      currentOrderId: id,
      currentProgressPercent: 10,
    });
    return rowToOrder(rows[0]);
  }

  async updatePrinterProgress(printerId: string, progressPercent: number): Promise<boolean> {
    const pct = Math.max(0, Math.min(100, Math.round(Number(progressPercent) || 0)));
    const db = await getDb();
    const rows = await db.query(
      `UPDATE lm_printers SET data = data || jsonb_build_object('currentProgressPercent', $2::int), updated_at = now()
       WHERE id = $1 RETURNING id`,
      [printerId, pct]
    );
    return rows.length > 0;
  }

  async getWorkshopStats() {
    const db = await getDb();
    const [orderStats] = await db.query<Record<string, string>>(
      `SELECT
         count(*) AS total_orders,
         count(*) FILTER (WHERE fulfillment_status = 'completed') AS completed_orders,
         count(*) FILTER (WHERE fulfillment_status = 'printing') AS active_printing_jobs,
         count(*) FILTER (WHERE fulfillment_status IN ('pending_review', 'slicing')) AS pending_review_count,
         COALESCE(sum(total_amount_vnd) FILTER (WHERE payment_status = 'paid'), 0) AS total_revenue_vnd
       FROM lm_orders`
    );
    const [printerStats] = await db.query<Record<string, string>>(
      `SELECT count(*) AS total, count(*) FILTER (WHERE data->>'status' = 'printing') AS active FROM lm_printers`
    );
    return {
      totalOrders: Number(orderStats?.total_orders || 0),
      completedOrders: Number(orderStats?.completed_orders || 0),
      activePrintingJobs: Number(orderStats?.active_printing_jobs || 0),
      pendingReviewCount: Number(orderStats?.pending_review_count || 0),
      totalRevenueVnd: Number(orderStats?.total_revenue_vnd || 0),
      activePrintersCount: Number(printerStats?.active || 0),
      totalPrintersCount: Number(printerStats?.total || 0),
    };
  }

  /**
   * Hủy đơn + hoàn tiền vào ví người mua trong 1 câu lệnh nguyên tử:
   * hai yêu cầu hủy đồng thời chỉ có 1 yêu cầu thành công, nên không thể hoàn tiền 2 lần.
   */
  async cancelOrder(
    id: string,
    reason?: string
  ): Promise<{ success: boolean; message: string; refundedAmount: number; order?: IOrder }> {
    const existing = await this.getOrderById(id);
    if (!existing) return { success: false, message: 'Không tìm thấy đơn hàng', refundedAmount: 0 };
    if (existing.fulfillmentStatus === 'cancelled') {
      return { success: false, message: 'Đơn hàng này đã được hủy trước đó', refundedAmount: 0 };
    }
    if (existing.fulfillmentStatus === 'delivering' || existing.fulfillmentStatus === 'completed') {
      return {
        success: false,
        message: 'Đơn hàng đang giao hoặc đã hoàn tất. Bạn không thể hủy đơn, vui lòng sử dụng tính năng Bảo Hành 1 Đổi 1!',
        refundedAmount: 0,
      };
    }

    const notes = reason ? `${existing.notes ? `${existing.notes} | ` : ''}Lý do hủy: ${String(reason).slice(0, 500)}` : existing.notes;
    const db = await getDb();
    const rows = await db.query<{ id: string; old_payment_status: string; total_amount_vnd: string; user_id: string; data: OrderRow['data'] }>(
      `WITH upd AS (
         UPDATE lm_orders o SET
           fulfillment_status = 'cancelled',
           payment_status = CASE WHEN o.payment_status = 'paid' THEN 'refunded' ELSE o.payment_status END,
           data = o.data || jsonb_build_object(
             'fulfillmentStatus', 'cancelled',
             'paymentStatus', CASE WHEN o.payment_status = 'paid' THEN 'refunded' ELSE o.payment_status END,
             'notes', $3::text),
           updated_at = now()
         WHERE o.id = $1 AND o.fulfillment_status NOT IN ('cancelled', 'delivering', 'completed')
         RETURNING o.id,
           -- Suy ra từ giá trị vừa ghi (không đọc trước) để không mất tiền khi webhook báo tiền về đúng lúc khách hủy.
           CASE WHEN o.payment_status = 'refunded' THEN 'paid' ELSE o.payment_status END AS old_payment_status, o.total_amount_vnd, o.user_id, o.data
       ), refund AS (
         UPDATE lm_users u SET wallet_balance_vnd = u.wallet_balance_vnd + upd.total_amount_vnd, updated_at = now()
         FROM upd WHERE u.id = upd.user_id AND upd.old_payment_status = 'paid' AND upd.total_amount_vnd > 0
         RETURNING u.id
       ), refund_tx AS (
         INSERT INTO lm_wallet_tx (id, user_id, amount_vnd, method, type, status, description)
         SELECT $2, upd.user_id, upd.total_amount_vnd, 'wallet', 'deposit', 'completed', 'Hoàn 100% tiền hủy đơn hàng #' || upd.id
         FROM upd JOIN refund ON refund.id = upd.user_id
         RETURNING id
       )
       SELECT upd.id, upd.old_payment_status, upd.total_amount_vnd, upd.user_id, upd.data,
         (SELECT count(*) FROM refund_tx) AS refund_count
       FROM upd`,
      [id, newId('tx'), notes || '']
    );

    const row = rows[0];
    if (!row) {
      return { success: false, message: 'Đơn hàng đã thay đổi trạng thái, không thể hủy. Vui lòng tải lại trang.', refundedAmount: 0 };
    }
    const refunded = row.old_payment_status === 'paid' ? Number(row.total_amount_vnd) : 0;

    // Thu hồi ký quỹ đã ghi nhận cho Seller (nếu có).
    const payouts = row.data?.sellerPayouts || {};
    for (const [sellerId, amount] of Object.entries(payouts)) {
      if (!(amount > 0) || refunded === 0) continue;
      try {
        await db.transaction([
          {
            text: `UPDATE lm_users SET seller_pending_balance_vnd = GREATEST(0, seller_pending_balance_vnd - $2), updated_at = now()
                   WHERE id = $1`,
            params: [sellerId, amount],
          },
          {
            text: `INSERT INTO lm_wallet_tx (id, user_id, amount_vnd, method, type, status, description)
                   SELECT $1, $2, $3, 'wallet', 'withdraw', 'completed', $4 WHERE EXISTS (SELECT 1 FROM lm_users WHERE id = $2)`,
            params: [newId('tx'), sellerId, amount, `Thu hồi ký quỹ do đơn hàng #${id} bị hủy`],
          },
        ]);
      } catch (err) {
        console.error(`[Orders] Không thu hồi được ký quỹ seller ${sellerId} cho đơn ${id}:`, err);
      }
    }

    if (existing.assignedPrinter) {
      await this.patchPrinterByName(existing.assignedPrinter, {
        status: 'idle',
        currentOrderId: null,
        currentProgressPercent: null,
      }).catch(() => undefined);
    }

    return {
      success: true,
      message:
        refunded > 0
          ? `Đã hủy đơn hàng thành công và hoàn trả 100% (${refunded.toLocaleString('vi-VN')} đ) vào ví số dư của bạn!`
          : 'Đã hủy đơn hàng thành công!',
      refundedAmount: refunded,
      order: await this.getOrderById(id),
    };
  }

  async claimWarranty(id: string, reason: string, notes?: string): Promise<{ success: boolean; message: string }> {
    const db = await getDb();
    const rows = await db.query(
      `UPDATE lm_orders SET fulfillment_status = 'warranty_claimed',
         data = data || jsonb_build_object('fulfillmentStatus', 'warranty_claimed', 'warrantyStatus', 'pending',
           'warrantyReason', $2::text, 'warrantyNotes', $3::text),
         updated_at = now()
       WHERE id = $1 AND fulfillment_status IN ('delivering', 'completed') RETURNING id`,
      [id, String(reason).slice(0, 1000), notes ? String(notes).slice(0, 2000) : '']
    );
    if (!rows[0]) {
      return { success: false, message: 'Chỉ yêu cầu bảo hành được với đơn đang giao hoặc đã giao.' };
    }
    return {
      success: true,
      message: 'Đã tiếp nhận yêu cầu bảo hành 1 đổi 1. Kỹ thuật viên xưởng sẽ kiểm tra và in lại miễn phí trong 24h!',
    };
  }

  async reviewOrder(id: string, rating: number, reviewText?: string): Promise<{ success: boolean; message: string }> {
    const db = await getDb();
    const stars = Math.max(1, Math.min(5, Math.round(Number(rating) || 5)));
    const rows = await db.query(
      `UPDATE lm_orders SET data = data || jsonb_build_object('rating', $2::int, 'reviewText', $3::text), updated_at = now()
       WHERE id = $1 AND fulfillment_status <> 'cancelled' RETURNING id`,
      [id, stars, reviewText ? String(reviewText).slice(0, 2000) : '']
    );
    if (!rows[0]) return { success: false, message: 'Không tìm thấy đơn hàng' };
    return { success: true, message: 'Cảm ơn bạn đã gửi đánh giá trải nghiệm sản phẩm!' };
  }
}

export const orderRepository = new OrderRepository();
