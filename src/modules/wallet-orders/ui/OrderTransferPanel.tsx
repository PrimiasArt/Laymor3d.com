'use client';

import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import { Check, Copy } from '@/components/icons/MinimalIcons';
import {
  generateMoMoQRUrl,
  generateVietQRUrl,
  OFFICIAL_BANK_INFO,
  OFFICIAL_MOMO_INFO,
  orderTransferContent,
} from '@/backend/domain/payment';

const POLL_INTERVAL_MS = 5000;
const POLL_LIMIT_MS = 15 * 60 * 1000;

interface OrderTransferPanelProps {
  orderId: string;
  amountVnd: number;
  method: 'vietqr' | 'momo';
}

/** Mã QR + nội dung chuyển khoản cố định theo mã đơn; tự kiểm tra trạng thái thanh toán mỗi 5 giây. */
export function OrderTransferPanel({ orderId, amountVnd, method }: OrderTransferPanelProps) {
  const [isPaid, setIsPaid] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  const content = orderTransferContent(orderId);
  const isBank = method === 'vietqr';

  useEffect(() => {
    if (isPaid) return;
    const startedAt = Date.now();
    const timer = setInterval(async () => {
      if (Date.now() - startedAt > POLL_LIMIT_MS) {
        clearInterval(timer);
        return;
      }
      if (document.hidden) return;
      try {
        const res = await fetch(`/api/orders?id=${encodeURIComponent(orderId)}`, { cache: 'no-store' });
        const data = await res.json();
        if (res.ok && data.order?.paymentStatus === 'paid') setIsPaid(true);
      } catch {
        // Lỗi mạng tạm thời: lần kiểm tra sau sẽ thử lại.
      }
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [orderId, isPaid]);

  if (isPaid) {
    return (
      <div role="status" className="w-full p-4 rounded-2xl bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs font-bold text-center">
        Đã nhận thanh toán {amountVnd.toLocaleString('vi-VN')} đ. Cảm ơn bạn!
      </div>
    );
  }

  const copyContent = () => {
    navigator.clipboard
      .writeText(content)
      .then(() => {
        setIsCopied(true);
        setTimeout(() => setIsCopied(false), 2000);
      })
      .catch(() => undefined);
  };

  return (
    <div className="w-full p-4 rounded-2xl bg-slate-50 border border-slate-200 text-center space-y-3 text-slate-900">
      <div className="relative w-44 h-44 mx-auto bg-white p-2 rounded-2xl border border-slate-200">
        <Image
          src={isBank ? generateVietQRUrl(amountVnd, content) : generateMoMoQRUrl(amountVnd, content)}
          alt={`Mã QR thanh toán đơn ${orderId}`}
          fill
          className="object-contain p-1"
          unoptimized
        />
      </div>
      <div className="text-[11px] text-left space-y-1.5 bg-white p-3 rounded-xl border border-slate-200">
        <div className="flex justify-between gap-3">
          <span className="text-slate-500">Tài khoản nhận:</span>
          <span className="font-bold text-right">
            {isBank
              ? `${OFFICIAL_BANK_INFO.accountNumber} (${OFFICIAL_BANK_INFO.bankName || OFFICIAL_BANK_INFO.bankId})`
              : `${OFFICIAL_MOMO_INFO.phoneNumber} (MoMo)`}
          </span>
        </div>
        <div className="flex justify-between gap-3">
          <span className="text-slate-500">Chủ tài khoản:</span>
          <span className="font-bold text-right">
            {isBank ? OFFICIAL_BANK_INFO.accountName : OFFICIAL_MOMO_INFO.accountName}
          </span>
        </div>
        <div className="flex justify-between gap-3">
          <span className="text-slate-500">Số tiền:</span>
          <span className="font-bold">{amountVnd.toLocaleString('vi-VN')} đ</span>
        </div>
        <div className="flex justify-between items-center gap-3">
          <span className="text-slate-500">Nội dung CK:</span>
          <button
            type="button"
            onClick={copyContent}
            aria-label={`Sao chép nội dung chuyển khoản ${content}`}
            className="font-mono font-bold text-cyan-700 hover:underline flex items-center gap-1 cursor-pointer"
          >
            <span>{content}</span>
            {isCopied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3 text-slate-400" />}
          </button>
        </div>
      </div>
      <p role="status" className="text-[11px] text-slate-600">
        Đang chờ thanh toán. Giữ nguyên nội dung chuyển khoản để đơn được xác nhận.
      </p>
    </div>
  );
}
