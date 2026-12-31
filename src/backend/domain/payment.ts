export type PaymentMethod = 'vietqr' | 'momo' | 'wallet';

export type TransactionType = 'deposit' | 'order_payment' | 'ai_generation' | 'profile_unlock' | 'withdraw';

export type TransactionStatus = 'pending' | 'completed' | 'failed' | 'cancelled';

export interface IPaymentTransaction {
  id: string;
  userId: string;
  amountVnd: number;
  method: PaymentMethod;
  type: TransactionType;
  status: TransactionStatus;
  description: string;
  qrCodeUrl?: string;
  transferContent?: string;
  accountNumber?: string;
  accountName?: string;
  bankName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface IBankInfo {
  bankId: string; // 'MB' | 'VCB' | 'ICB'
  bankName: string;
  accountNumber: string;
  accountName: string;
}

/**
 * Thông tin tài khoản nhận tiền — cấu hình bằng biến môi trường (thông tin công khai, nên dùng NEXT_PUBLIC_
 * để hiển thị được cả ở trình duyệt). KHÔNG còn giá trị mặc định giả: chưa cấu hình => tắt nạp tiền / chuyển khoản.
 *   NEXT_PUBLIC_PAYMENT_BANK_ID            Mã ngân hàng VietQR (VD: MB, VCB, ICB, TCB, ACB)
 *   NEXT_PUBLIC_PAYMENT_BANK_NAME          Tên ngân hàng hiển thị
 *   NEXT_PUBLIC_PAYMENT_BANK_ACCOUNT       Số tài khoản
 *   NEXT_PUBLIC_PAYMENT_BANK_ACCOUNT_NAME  Tên chủ tài khoản (IN HOA, không dấu)
 *   NEXT_PUBLIC_PAYMENT_MOMO_PHONE / NEXT_PUBLIC_PAYMENT_MOMO_NAME (tùy chọn)
 */
export const OFFICIAL_BANK_INFO: IBankInfo = {
  bankId: process.env.NEXT_PUBLIC_PAYMENT_BANK_ID || '',
  bankName: process.env.NEXT_PUBLIC_PAYMENT_BANK_NAME || '',
  accountNumber: process.env.NEXT_PUBLIC_PAYMENT_BANK_ACCOUNT || '',
  accountName: process.env.NEXT_PUBLIC_PAYMENT_BANK_ACCOUNT_NAME || '',
};

export const OFFICIAL_MOMO_INFO = {
  phoneNumber: process.env.NEXT_PUBLIC_PAYMENT_MOMO_PHONE || '',
  accountName: process.env.NEXT_PUBLIC_PAYMENT_MOMO_NAME || '',
};

export function isBankInfoConfigured(): boolean {
  return Boolean(OFFICIAL_BANK_INFO.bankId && OFFICIAL_BANK_INFO.accountNumber && OFFICIAL_BANK_INFO.accountName);
}

export function isMomoConfigured(): boolean {
  return Boolean(OFFICIAL_MOMO_INFO.phoneNumber && OFFICIAL_MOMO_INFO.accountName);
}

/** Đã cấu hình khóa xác thực webhook đối soát ngân hàng tự động (chỉ đọc được ở server). */
export function isBankWebhookConfigured(): boolean {
  return Boolean(
    process.env.PAYMENT_WEBHOOK_SECRET ||
      process.env.SEPAY_API_KEY ||
      process.env.PAYOS_CHECKSUM_KEY ||
      process.env.CASSO_SECURE_TOKEN
  );
}

/** Nạp tiền thử (tự cộng tiền không cần chuyển khoản) — chỉ bật tường minh cho môi trường thử nghiệm. */
export function isSandboxTopupEnabled(): boolean {
  return process.env.ALLOW_SANDBOX_TOPUP === 'true';
}

/**
 * Tạo URL mã QR thanh toán chuẩn VietQR (Napas 24/7)
 */
export function generateVietQRUrl(amount: number, transferContent: string): string {
  const bank = OFFICIAL_BANK_INFO;
  const encodedContent = encodeURIComponent(transferContent);
  const encodedName = encodeURIComponent(bank.accountName);
  return `https://img.vietqr.io/image/${bank.bankId}-${bank.accountNumber}-compact2.png?amount=${amount}&addInfo=${encodedContent}&accountName=${encodedName}`;
}

/**
 * Tạo URL mã QR MoMo
 */
export function generateMoMoQRUrl(amount: number, transferContent: string): string {
  // Sinh mã QR MoMo qua gateway chuẩn QuickPay QR
  const encodedContent = encodeURIComponent(transferContent);
  const momoPayload = `2|99|${OFFICIAL_MOMO_INFO.phoneNumber}|${OFFICIAL_MOMO_INFO.accountName}|${amount}|0|0|${transferContent}|transfer_p2p`;
  return `https://api.qrserver.com/v1/create-qr-code/?size=280x280&data=${encodeURIComponent(momoPayload)}`;
}

/** Nội dung chuyển khoản của đơn hàng: chính là mã đơn do server cấp, bỏ dấu gạch (VD: DH3D12345678). */
export function orderTransferContent(orderId: string): string {
  return orderId.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** Tìm mã đơn trong nội dung sao kê (ngân hàng có thể thêm tiền tố, bỏ dấu cách hoặc dấu gạch). */
export function extractOrderIds(bankContent: string): string[] {
  const key = (bankContent || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return [...new Set([...key.matchAll(/DH3D(\d{8})/g)].map((m) => `DH3D-${m[1]}`))];
}
