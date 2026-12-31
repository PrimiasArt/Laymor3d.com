import { ICartItem } from './shop';

export type OrderPaymentMethod = 'wallet' | 'vietqr' | 'momo' | 'cod';
export type OrderPaymentStatus = 'pending' | 'paid' | 'refunded';

export type OrderFulfillmentStatus =
  | 'pending_review'   // Chờ duyệt file 3D & thông số in
  | 'slicing'          // Đang cắt lớp (OrcaSlicer / Bambu Studio)
  | 'queued'           // Đã xếp hàng chờ máy in
  | 'printing'         // Đang in trực tiếp trên máy
  | 'post_processing'  // Hậu kỳ (gỡ support, sấy UV, xử lý bề mặt)
  | 'packaging'        // Đóng gói chống sốc
  | 'delivering'       // Đang giao hàng (Viettel Post/GHN)
  | 'completed'        // Đã giao thành công
  | 'cancelled'        // Đã hủy
  | 'warranty_claimed' // Khiếu nại bảo hành 1 đổi 1
  | 'warranty_reprinting'; // Xưởng đang in lại bảo hành

export interface IOrderItem extends ICartItem {
  technology?: string;
  material?: string;
  color?: string;
  infillPercent?: number;
  weightGrams?: number;
  estimatedPrintHours?: number;
  aiTier?: 'tripo_fast' | 'trellis_pro' | 'meshy_ultra' | 'none';
}

export interface IOrderPaymentIssue {
  type: 'underpaid' | 'order_cancelled' | 'already_paid';
  receivedVnd: number;
  ref: string;
  at: string;
}

export interface IOrder {
  id: string;
  userId: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  customerEmail?: string;
  notes?: string;
  items: IOrderItem[];
  totalAmountVnd: number;
  paymentMethod: OrderPaymentMethod;
  paymentStatus: OrderPaymentStatus;
  paidAt?: string;
  paymentRef?: string;
  paidAmountVnd?: number;
  /** Các khoản chuyển đến không tự khớp được (thiếu tiền, đơn đã hủy, trả trùng) — Admin cần xử lý tay. */
  paymentIssues?: IOrderPaymentIssue[];
  fulfillmentStatus: OrderFulfillmentStatus;
  assignedPrinter?: string;
  trackingCode?: string;
  estimatedCompletion?: string;
  createdAt: string;
  updatedAt: string;
  // Giai đoạn 3: Bảo hành 1 đổi 1 & Đánh giá
  warrantyReason?: string;
  warrantyNotes?: string;
  warrantyStatus?: 'pending' | 'approved' | 'rejected' | 'reprinting';
  rating?: number; // 1 - 5
  reviewText?: string;
}

export interface IPrinterDevice {
  id: string;
  name: string;
  type: 'FDM' | 'SLA';
  status: 'idle' | 'printing' | 'maintenance' | 'offline';
  currentOrderId?: string;
  currentProgressPercent?: number;
  nozzleTemp?: number;
  bedTemp?: number;
  chamberTemp?: number;
  materialLoaded?: string;
}

export const WORKSHOP_PRINTERS: IPrinterDevice[] = [
  {
    id: 'prt-bambu-x1c-01',
    name: 'Bambu Lab X1-Carbon #01 (AMS 4 Màu)',
    type: 'FDM',
    status: 'printing',
    currentOrderId: 'DH3D-778921',
    currentProgressPercent: 78,
    nozzleTemp: 220,
    bedTemp: 55,
    chamberTemp: 38,
    materialLoaded: 'PLA Matte Đen / Trắng / Đỏ / Xám',
  },
  {
    id: 'prt-bambu-x1c-02',
    name: 'Bambu Lab X1-Carbon #02 (High Temp)',
    type: 'FDM',
    status: 'printing',
    currentOrderId: 'DH3D-882104',
    currentProgressPercent: 42,
    nozzleTemp: 270,
    bedTemp: 90,
    chamberTemp: 45,
    materialLoaded: 'PETG-CF Carbon Fiber Đen',
  },
  {
    id: 'prt-bambu-p1s-01',
    name: 'Bambu Lab P1S #01 (High-Speed)',
    type: 'FDM',
    status: 'idle',
    nozzleTemp: 25,
    bedTemp: 25,
    materialLoaded: 'PLA Basic Trắng',
  },
  {
    id: 'prt-anycubic-sla-01',
    name: 'Anycubic Photon Mono M5s (12K SLA)',
    type: 'SLA',
    status: 'idle',
    materialLoaded: 'High Precision Standard Grey Resin 8K',
  },
];
