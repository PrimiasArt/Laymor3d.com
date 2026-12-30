import type { IOrderItem } from '@/backend/domain/order';
import {
  LAYMOR_ACCESSORIES_CATALOG,
  LAYMOR_FILAMENTS_CATALOG,
  LAYMOR_PRINTERS_CATALOG,
} from '@/backend/domain/laymor-catalog';
import { shopService } from '@/modules/shop/backend/ShopService';

/** Phí sàn giữ lại trên doanh thu sản phẩm của Seller. */
export const PLATFORM_FEE_RATE = 0.08;
const MAX_QTY_PER_LINE = 99;
const MAX_LINES = 50;

export interface PricedCart {
  items: IOrderItem[];
  totalAmountVnd: number;
  sellerPayouts: Record<string, number>;
}

interface CatalogHit {
  title: string;
  priceVnd: number;
  type: IOrderItem['type'];
  inStock: boolean;
  sellerId?: string;
}

function lookupCatalogItem(id: string): CatalogHit | null {
  const printer = LAYMOR_PRINTERS_CATALOG.find((p) => p.id === id);
  if (printer) return { title: printer.name, priceVnd: printer.priceVnd, type: 'accessory', inStock: printer.inStock };

  const filament = LAYMOR_FILAMENTS_CATALOG.find((f) => f.id === id);
  if (filament) {
    return {
      title: filament.name,
      priceVnd: filament.priceVnd,
      type: 'filament',
      inStock: (filament as { inStock?: boolean }).inStock !== false,
    };
  }

  const accessory = LAYMOR_ACCESSORIES_CATALOG.find((a) => a.id === id);
  if (accessory) {
    return {
      title: accessory.name,
      priceVnd: accessory.priceVnd,
      type: 'accessory',
      inStock: (accessory as { inStock?: boolean }).inStock !== false,
    };
  }

  const hit = shopService.getItemById(id);
  if (!hit || hit.type === 'service') return null; // dịch vụ in cần báo giá riêng, không mua thẳng qua giỏ
  const data = hit.data as {
    name?: string;
    title?: string;
    priceVnd?: number;
    isFree?: boolean;
    inStock?: boolean;
    status?: string;
    sellerId?: string;
  };
  if (data.status && data.status !== 'active') return null; // sản phẩm seller chưa được duyệt / bị từ chối
  const price = data.isFree ? 0 : Number(data.priceVnd);
  if (!Number.isFinite(price) || price < 0) return null;
  return {
    title: data.name || data.title || id,
    priceVnd: Math.round(price),
    type: hit.type as IOrderItem['type'],
    inStock: data.inStock !== false,
    sellerId: data.sellerId,
  };
}

/**
 * Tính lại giỏ hàng hoàn toàn ở server: giá, tên, người bán lấy từ catalog; client chỉ gửi id + số lượng.
 */
export function priceCart(rawItems: unknown): PricedCart | { error: string } {
  if (!Array.isArray(rawItems) || rawItems.length === 0) return { error: 'Giỏ hàng trống' };
  if (rawItems.length > MAX_LINES) return { error: 'Giỏ hàng có quá nhiều dòng sản phẩm.' };

  const items: IOrderItem[] = [];
  const sellerPayouts: Record<string, number> = {};
  let total = 0;

  for (const raw of rawItems as Array<Record<string, unknown>>) {
    const id = typeof raw?.id === 'string' ? raw.id : '';
    const qty = Math.floor(Number(raw?.quantity ?? 1));
    if (!id) return { error: 'Sản phẩm trong giỏ không hợp lệ.' };
    if (!Number.isFinite(qty) || qty < 1 || qty > MAX_QTY_PER_LINE) {
      return { error: `Số lượng sản phẩm phải từ 1 đến ${MAX_QTY_PER_LINE}.` };
    }
    const hit = lookupCatalogItem(id);
    if (!hit) return { error: `Sản phẩm "${String(raw?.title || id)}" không còn được bán.` };
    if (!hit.inStock) return { error: `Sản phẩm "${hit.title}" hiện đã hết hàng.`, };

    const lineTotal = hit.priceVnd * qty;
    total += lineTotal;
    items.push({
      id,
      title: hit.title,
      priceVnd: hit.priceVnd,
      quantity: qty,
      type: hit.type,
      imageUrl: typeof raw?.imageUrl === 'string' ? raw.imageUrl.slice(0, 500) : '',
      subText: typeof raw?.subText === 'string' ? raw.subText.slice(0, 200) : undefined,
      sellerId: hit.sellerId,
    });
    if (hit.sellerId && lineTotal > 0) {
      sellerPayouts[hit.sellerId] = (sellerPayouts[hit.sellerId] || 0) + Math.round(lineTotal * (1 - PLATFORM_FEE_RATE));
    }
  }

  if (!Number.isSafeInteger(total) || total < 0) return { error: 'Tổng tiền không hợp lệ.' };
  return { items, totalAmountVnd: total, sellerPayouts };
}
