import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { userRepository } from '@/backend/repositories/UserRepository';
import { orderRepository } from '@/backend/repositories/OrderRepository';
import { extractOrderIds } from '@/backend/domain/payment';
import { executeNeonQuery, isNeonConfigured } from '@/backend/services/neon/neonClient';

interface NormalizedBankEvent {
  gateway: 'sepay' | 'casso' | 'payos' | 'vietqr-generic';
  transferContent: string;
  amountVnd: number;
  referenceCode: string;
}

function timingSafeCompare(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyPayOsSignature(dataObj: Record<string, any>, signature: string, checksumKey: string): boolean {
  if (!dataObj || !signature || !checksumKey) return false;
  const sortedQuery = Object.keys(dataObj)
    .sort()
    .map((key) => {
      const val = dataObj[key];
      const normalized =
        val === null || val === undefined
          ? ''
          : typeof val === 'object'
            ? JSON.stringify(val)
            : String(val);
      return `${key}=${normalized}`;
    })
    .join('&');
  const computed = crypto.createHmac('sha256', checksumKey).update(sortedQuery).digest('hex');
  return timingSafeCompare(computed.toLowerCase(), signature.toLowerCase());
}

function verifyWebhookAuth(req: NextRequest, body: any): { ok: boolean; error?: string } {
  const sepayKey = process.env.SEPAY_API_KEY || '';
  const cassoToken = process.env.CASSO_SECURE_TOKEN || '';
  const payosChecksum = process.env.PAYOS_CHECKSUM_KEY || '';
  const genericSecret = process.env.PAYMENT_WEBHOOK_SECRET || '';

  if (!sepayKey && !cassoToken && !payosChecksum && !genericSecret) {
    return {
      ok: false,
      error:
        'Chưa cấu hình biến môi trường xác thực Webhook ngân hàng (SEPAY_API_KEY / CASSO_SECURE_TOKEN / PAYOS_CHECKSUM_KEY / PAYMENT_WEBHOOK_SECRET).',
    };
  }

  // 1. PayOS HMAC-SHA256 payload verification
  if (payosChecksum && body?.signature && body?.data && typeof body.data === 'object') {
    if (verifyPayOsSignature(body.data, String(body.signature), payosChecksum)) {
      return { ok: true };
    }
  }

  // 2. SePay Authorization: Apikey <SEPAY_API_KEY>
  const authHeader = req.headers.get('authorization') || '';
  if (sepayKey && authHeader.toLowerCase().startsWith('apikey ')) {
    const token = authHeader.slice(7).trim();
    if (timingSafeCompare(token, sepayKey)) {
      return { ok: true };
    }
  }

  // 3. Casso secure-token header
  const secureTokenHeader = req.headers.get('secure-token') || '';
  if (cassoToken && timingSafeCompare(secureTokenHeader, cassoToken)) {
    return { ok: true };
  }

  // 4. Generic Webhook Secret (x-webhook-secret or Bearer token)
  const headerSecret =
    req.headers.get('x-webhook-secret') ||
    (authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '');
  if (genericSecret && timingSafeCompare(headerSecret, genericSecret)) {
    return { ok: true };
  }

  return { ok: false, error: 'Chữ ký hoặc khóa xác thực Webhook không hợp lệ.' };
}

function extractBankEvents(body: any): NormalizedBankEvent[] {
  const events: NormalizedBankEvent[] = [];

  // Casso format: { error: 0, data: [{ id, tid, description, amount, ... }] }
  if (Array.isArray(body?.data)) {
    for (const row of body.data) {
      const amount = Number(row?.amount || 0);
      if (amount <= 0) continue;
      events.push({
        gateway: 'casso',
        transferContent: String(row?.description || row?.content || ''),
        amountVnd: amount,
        referenceCode: String(row?.tid || row?.reference || row?.id || ''),
      });
    }
    return events;
  }

  // PayOS format: { code: '00', data: { orderCode, amount, description, reference, ... }, signature }
  if (body?.data && typeof body.data === 'object' && !Array.isArray(body.data)) {
    const d = body.data;
    const amount = Number(d.amount || 0);
    if (amount > 0) {
      events.push({
        gateway: 'payos',
        transferContent: String(d.description || d.content || ''),
        amountVnd: amount,
        referenceCode: String(d.reference || d.paymentLinkId || d.orderCode || ''),
      });
    }
    return events;
  }

  // SePay format: { id, gateway, transferType: 'in', transferAmount, content, referenceCode }
  if (body?.transferAmount !== undefined || body?.transferType !== undefined) {
    if (body.transferType && String(body.transferType).toLowerCase() !== 'in') {
      return events;
    }
    const amount = Number(body.transferAmount || 0);
    if (amount > 0) {
      events.push({
        gateway: 'sepay',
        transferContent: String(body.content || body.description || ''),
        amountVnd: amount,
        referenceCode: String(body.referenceCode || body.id || ''),
      });
    }
    return events;
  }

  // Generic VietQR webhook format
  const genericAmount = Number(body?.amountVnd ?? body?.amount ?? 0);
  if (genericAmount > 0) {
    events.push({
      gateway: 'vietqr-generic',
      transferContent: String(body?.transferContent || body?.content || body?.description || ''),
      amountVnd: genericAmount,
      referenceCode: String(body?.referenceCode || body?.transactionId || body?.tid || ''),
    });
  }

  return events;
}

/** Khớp khoản tiền với đơn hàng theo mã đơn trong nội dung chuyển khoản. Trả về null nếu không có đơn nào. */
async function settleOrderPayment(ev: NormalizedBankEvent, externalRef: string): Promise<Record<string, unknown> | null> {
  for (const orderId of extractOrderIds(ev.transferContent)) {
    const ref = externalRef || `${ev.gateway}:order:${orderId}`;
    const result = await orderRepository.markOrderPaid(orderId, ev.amountVnd, ref);
    if (result.status === 'not_found') continue;
    if (result.status === 'duplicate_ref') {
      return { orderId, referenceCode: ev.referenceCode, status: 'ignored_duplicate' };
    }
    if (result.status !== 'paid') {
      console.warn(`[Webhook] Đơn ${orderId} nhận ${ev.amountVnd} đ nhưng không tự khớp: ${result.status} (${ref})`);
      await orderRepository.recordPaymentIssue(orderId, { type: result.status, receivedVnd: ev.amountVnd, ref });
    }
    return {
      orderId,
      referenceCode: ref,
      expectedVnd: result.order?.totalAmountVnd,
      receivedVnd: ev.amountVnd,
      status: result.status === 'paid' ? 'order_paid' : result.status,
    };
  }
  return null;
}

export async function GET() {
  return NextResponse.json({ success: true, endpoint: '/api/payment/webhook' });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Payload không hợp lệ' }, { status: 400 });
    }

    const auth = verifyWebhookAuth(req, body);
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: 401 });
    }

    const events = extractBankEvents(body);
    if (events.length === 0) {
      return NextResponse.json({
        success: true,
        matchedCount: 0,
        message: 'Không có biến động số dư chiều vào cần xử lý.',
      });
    }

    const processedResults: Array<Record<string, unknown>> = [];

    for (const ev of events) {
      const externalRef = ev.referenceCode ? `${ev.gateway}:${ev.referenceCode}` : '';
      if (externalRef && (await userRepository.hasProcessedExternalReference(externalRef))) {
        processedResults.push({ referenceCode: ev.referenceCode, status: 'ignored_duplicate' });
        continue;
      }

      const orderResult = await settleOrderPayment(ev, externalRef);
      if (orderResult) {
        processedResults.push(orderResult);
        continue;
      }

      const pendingTx = await userRepository.findPendingDepositByTransferContent(ev.transferContent);
      if (!pendingTx) {
        processedResults.push({
          referenceCode: ev.referenceCode,
          transferContent: ev.transferContent,
          status: 'unmatched_content',
        });
        continue;
      }

      if (ev.amountVnd < pendingTx.amountVnd) {
        processedResults.push({
          transactionId: pendingTx.id,
          referenceCode: ev.referenceCode,
          expectedVnd: pendingTx.amountVnd,
          receivedVnd: ev.amountVnd,
          status: 'underpaid',
        });
        continue;
      }

      // Không có mã tham chiếu => dùng id giao dịch nội bộ (trạng thái pending->completed vẫn chỉ đổi được 1 lần).
      const refLabel = externalRef || `${ev.gateway}:${pendingTx.id}`;
      const result = await userRepository.completeDeposit(pendingTx.id, refLabel);

      if (result.duplicateRef) {
        processedResults.push({ referenceCode: ev.referenceCode, status: 'ignored_duplicate' });
        continue;
      }

      if (result.ok && !result.alreadyCompleted && isNeonConfigured()) {
        await executeNeonQuery(
          `INSERT INTO system_audit_logs (module_name, action, operator_id, details)
           VALUES ('payment_webhook', 'vietqr_auto_credit', $1, $2::jsonb);`,
          [
            pendingTx.userId,
            JSON.stringify({
              gateway: ev.gateway,
              transactionId: pendingTx.id,
              referenceCode: refLabel,
              amountVnd: pendingTx.amountVnd,
              receivedVnd: ev.amountVnd,
            }),
          ]
        ).catch((err) => console.error('[Webhook] Không ghi được audit log:', err));
      }

      processedResults.push({
        transactionId: pendingTx.id,
        creditedVnd: result.ok && !result.alreadyCompleted ? pendingTx.amountVnd : 0,
        referenceCode: refLabel,
        status: !result.ok ? 'failed' : result.alreadyCompleted ? 'already_completed' : 'credited',
      });
    }

    return NextResponse.json({
      success: true,
      matchedCount: processedResults.filter((r) => r.status === 'credited' || r.status === 'order_paid').length,
      results: processedResults,
    });
  } catch (err) {
    console.error('[Webhook] Lỗi xử lý webhook ngân hàng:', err);
    return NextResponse.json({ success: false, error: 'Lỗi xử lý Webhook ngân hàng' }, { status: 500 });
  }
}
