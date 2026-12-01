import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { userRepository } from '@/backend/repositories/UserRepository';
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

export async function GET() {
  const configured = Boolean(
    process.env.SEPAY_API_KEY ||
      process.env.CASSO_SECURE_TOKEN ||
      process.env.PAYOS_CHECKSUM_KEY ||
      process.env.PAYMENT_WEBHOOK_SECRET
  );
  return NextResponse.json({
    success: true,
    endpoint: '/api/payment/webhook',
    configured,
    supportedProviders: ['SePay', 'Casso', 'PayOS', 'VietQR-Generic'],
  });
}

export async function POST(req: NextRequest) {
  try {
    await userRepository.ensureHydrated();
    const body = await req.json();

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

    const processedResults: Array<Record<string, any>> = [];

    for (const ev of events) {
      if (ev.referenceCode && userRepository.hasProcessedExternalReference(ev.referenceCode)) {
        processedResults.push({
          referenceCode: ev.referenceCode,
          status: 'ignored_duplicate',
        });
        continue;
      }

      const pendingTx = userRepository.findPendingDepositByTransferContent(ev.transferContent);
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

      const refLabel = ev.referenceCode || `${ev.gateway.toUpperCase()}-${Date.now()}`;
      const result = userRepository.completeTransaction(pendingTx.id, refLabel);

      if (isNeonConfigured()) {
        executeNeonQuery(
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
        ).catch(() => {});
      }

      processedResults.push({
        transactionId: pendingTx.id,
        userId: pendingTx.userId,
        creditedVnd: pendingTx.amountVnd,
        newBalanceVnd: result.newBalanceVnd,
        referenceCode: refLabel,
        status: result.alreadyCompleted ? 'already_completed' : 'credited',
      });
    }

    return NextResponse.json({
      success: true,
      matchedCount: processedResults.filter((r) => r.status === 'credited').length,
      results: processedResults,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Lỗi xử lý Webhook ngân hàng' },
      { status: 500 }
    );
  }
}
