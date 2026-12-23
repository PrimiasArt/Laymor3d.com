'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useShop } from '@/hooks/useShop';
import { PrintingServicesProfilesView } from '@/components/shop/PrintingServicesProfilesView';
import { ModelMarketplaceView } from '@/components/shop/ModelMarketplaceView';
import { CartDrawer } from '@/components/shop/CartDrawer';
import { ProductDetailModal } from '@/components/shop/ProductDetailModal';
import { OrderServiceModal } from '@/components/shop/OrderServiceModal';
import { IPrintingServicePackage, IServiceQuoteResult } from '@/backend/domain/shop';
import {
  LAYMOR_PRINTER_BRANDS,
  LAYMOR_PRINTERS_CATALOG,
  LAYMOR_FILAMENT_BRANDS,
  LAYMOR_FILAMENTS_CATALOG,
  LAYMOR_ACCESSORIES_CATALOG,
} from '@/backend/domain/laymor-catalog';
import { LaymorRefTag } from '@/components/common/LaymorLogo';
import {
  CheckCircle2,
  Search,
  ShoppingCart,
  Printer,
  Layers,
  Wrench,
  Box,
  Sparkles,
  ChevronRight,
  Sliders,
  Trash2,
  X,
} from '@/components/icons/MinimalIcons';

type LaymorShopTab = 'printers' | 'filaments' | 'accessories' | 'models' | 'services';

const ALL_PRINTER_MODELS = [
  'H2D',
  'X2D',
  'P2S',
  'A2L',
  'A1',
  'Creator 5 Pro',
  'U1',
  'i8',
  'i7 combo',
  'K3',
  'Carbon 2 combo',
];

const ACCESSORY_TYPES = ['Build Plate', 'Hotend', 'Upgrade Parts', 'Air & Filtration'];

function ShopInner() {
  const shop = useShop();
  const searchParams = useSearchParams();

  const [activeCatalogTab, setActiveCatalogTab] = useState<LaymorShopTab>('printers');
  const [selectedBrandFilter, setSelectedBrandFilter] = useState<string>('all');
  const [selectedModelCheckboxes, setSelectedModelCheckboxes] = useState<string[]>([]);
  const [selectedAccessoryTypes, setSelectedAccessoryTypes] = useState<string[]>([]);
  const [localSearch, setLocalSearch] = useState('');
  const [sortBy, setSortBy] = useState<'relevance' | 'price_asc' | 'price_desc'>('relevance');
  const [isMobileFilterOpen, setIsMobileFilterOpen] = useState(false);

  useEffect(() => {
    if (!isMobileFilterOpen || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsMobileFilterOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isMobileFilterOpen]);

  // State cho Service Order Modal
  const [isOrderModalOpen, setIsOrderModalOpen] = useState(false);
  const [selectedServiceForOrder, setSelectedServiceForOrder] =
    useState<IPrintingServicePackage | undefined>();
  const [selectedQuoteForOrder, setSelectedQuoteForOrder] =
    useState<IServiceQuoteResult | undefined>();

  // Đồng bộ URL query params (?category=printers&brand=Bambu Lab&model=H2D&q=...)
  useEffect(() => {
    const cat = searchParams.get('category') || searchParams.get('tab');
    const brand = searchParams.get('brand');
    const model = searchParams.get('model');
    const type = searchParams.get('type');
    const q = searchParams.get('q');

    if (cat === 'printers') {
      setActiveCatalogTab('printers');
    } else if (cat === 'filaments' || cat === 'filaments_accessories') {
      setActiveCatalogTab('filaments');
    } else if (cat === 'accessories') {
      setActiveCatalogTab('accessories');
    } else if (cat === 'models' || cat === 'models_marketplace') {
      setActiveCatalogTab('models');
    } else if (cat === 'services' || cat === 'printing_services' || cat === 'services_profiles') {
      setActiveCatalogTab('services');
    }

    if (brand) {
      setSelectedBrandFilter(brand);
    } else {
      setSelectedBrandFilter('all');
    }

    if (model) {
      setSelectedModelCheckboxes([model]);
    } else {
      setSelectedModelCheckboxes([]);
    }

    if (type) {
      setSelectedAccessoryTypes([type]);
    } else {
      setSelectedAccessoryTypes([]);
    }

    if (q) {
      setLocalSearch(q);
      shop.setSearchQuery(q);
    }
  }, [searchParams]);

  const toggleModelCheckbox = (modelCode: string) => {
    setSelectedModelCheckboxes((prev) =>
      prev.includes(modelCode) ? prev.filter((m) => m !== modelCode) : [...prev, modelCode]
    );
  };

  const toggleAccessoryType = (accType: string) => {
    setSelectedAccessoryTypes((prev) =>
      prev.includes(accType) ? prev.filter((t) => t !== accType) : [...prev, accType]
    );
  };

  const clearAllFilters = () => {
    setSelectedBrandFilter('all');
    setSelectedModelCheckboxes([]);
    setSelectedAccessoryTypes([]);
    setLocalSearch('');
  };

  const handleOpenOrderModal = (pkg?: IPrintingServicePackage, quote?: IServiceQuoteResult) => {
    setSelectedServiceForOrder(pkg);
    setSelectedQuoteForOrder(quote);
    setIsOrderModalOpen(true);
  };

  // Lọc danh sách Máy in 3D
  const filteredPrinters = LAYMOR_PRINTERS_CATALOG.filter((p) => {
    if (selectedBrandFilter !== 'all' && p.brand !== selectedBrandFilter) return false;
    if (
      selectedModelCheckboxes.length > 0 &&
      !selectedModelCheckboxes.includes(p.modelCode)
    ) {
      return false;
    }
    if (localSearch.trim()) {
      const q = localSearch.toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.modelCode.toLowerCase().includes(q) ||
        p.subtitle.toLowerCase().includes(q)
      );
    }
    return true;
  }).sort((a, b) => {
    if (sortBy === 'price_asc') return a.priceVnd - b.priceVnd;
    if (sortBy === 'price_desc') return b.priceVnd - a.priceVnd;
    return 0;
  });

  // Lọc danh sách Nhựa in 3D
  const filteredFilaments = LAYMOR_FILAMENTS_CATALOG.filter((f) => {
    if (selectedBrandFilter !== 'all' && f.brand !== selectedBrandFilter) return false;
    if (
      selectedModelCheckboxes.length > 0 &&
      !selectedModelCheckboxes.some((m) => f.compatiblePrinters.includes(m))
    ) {
      return false;
    }
    if (localSearch.trim()) {
      const q = localSearch.toLowerCase();
      return (
        f.name.toLowerCase().includes(q) ||
        f.brand.toLowerCase().includes(q) ||
        f.materialType.toLowerCase().includes(q) ||
        f.colorName.toLowerCase().includes(q)
      );
    }
    return true;
  }).sort((a, b) => {
    if (sortBy === 'price_asc') return a.priceVnd - b.priceVnd;
    if (sortBy === 'price_desc') return b.priceVnd - a.priceVnd;
    return 0;
  });

  // Lọc danh sách Linh kiện (Accessories)
  const filteredAccessories = LAYMOR_ACCESSORIES_CATALOG.filter((a) => {
    if (selectedBrandFilter !== 'all' && a.brand !== selectedBrandFilter) return false;
    if (
      selectedModelCheckboxes.length > 0 &&
      !selectedModelCheckboxes.some((m) => a.compatibleModels.includes(m))
    ) {
      return false;
    }
    if (
      selectedAccessoryTypes.length > 0 &&
      !selectedAccessoryTypes.includes(a.accessoryType)
    ) {
      return false;
    }
    if (localSearch.trim()) {
      const q = localSearch.toLowerCase();
      return (
        a.name.toLowerCase().includes(q) ||
        a.brand.toLowerCase().includes(q) ||
        a.accessoryType.toLowerCase().includes(q)
      );
    }
    return true;
  }).sort((a, b) => {
    if (sortBy === 'price_asc') return a.priceVnd - b.priceVnd;
    if (sortBy === 'price_desc') return b.priceVnd - a.priceVnd;
    return 0;
  });

  const activeFilterCount =
    (selectedBrandFilter !== 'all' ? 1 : 0) +
    selectedModelCheckboxes.length +
    selectedAccessoryTypes.length;

  const currentItemsCount =
    activeCatalogTab === 'printers'
      ? filteredPrinters.length
      : activeCatalogTab === 'filaments'
      ? filteredFilaments.length
      : filteredAccessories.length;

  const renderFilterSections = () => (
    <div className="space-y-6">
      {/* Filter Header */}
      <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
          <Sliders className="w-4 h-4 text-[#1A75FF] dark:text-[#3FA9F5]" />
          <span>Bộ lọc</span>
          {activeFilterCount > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-500/20 text-[#1D4ED8] dark:text-[#3FA9F5] text-[11px] font-mono">
              {activeFilterCount}
            </span>
          )}
        </div>
        {activeFilterCount > 0 && (
          <button
            type="button"
            onClick={clearAllFilters}
            className="px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition-colors cursor-pointer flex items-center gap-1"
            title="Xóa toàn bộ bộ lọc"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Đặt lại</span>
          </button>
        )}
      </div>

      {/* Cây thư mục Chọn Hãng */}
      <div className="space-y-1.5">
        <div className="text-xs font-extrabold uppercase tracking-wider text-slate-900 dark:text-slate-200 mb-2">
          Thương hiệu (Brand)
        </div>

        <button
          type="button"
          onClick={() => setSelectedBrandFilter('all')}
          className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs transition-colors cursor-pointer ${
            selectedBrandFilter === 'all'
              ? 'bg-[#1A75FF] text-white font-bold shadow-xs'
              : 'bg-transparent text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-[#1A75FF] font-medium'
          }`}
        >
          <span>Tất cả thương hiệu</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>

        {activeCatalogTab === 'printers' &&
          LAYMOR_PRINTER_BRANDS.map((b) => {
            const active = selectedBrandFilter === b.name;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => setSelectedBrandFilter(b.name)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#1A75FF] text-white font-bold shadow-xs'
                    : 'bg-transparent text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-[#1A75FF] font-medium'
                }`}
              >
                <span>{b.name}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            );
          })}

        {activeCatalogTab === 'filaments' &&
          LAYMOR_FILAMENT_BRANDS.map((b) => {
            const active = selectedBrandFilter === b.name;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => setSelectedBrandFilter(b.name)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#1A75FF] text-white font-bold shadow-xs'
                    : 'bg-transparent text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-[#1A75FF] font-medium'
                }`}
              >
                <span className="flex items-center gap-2">
                  <span>{b.name}</span>
                  {b.refTag && <LaymorRefTag type={b.refTag} size="xs" />}
                </span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            );
          })}
      </div>

      {/* Bộ lọc Checkbox Printer Model */}
      <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
        <div className="text-xs font-extrabold text-slate-900 dark:text-slate-200">
          Dòng máy (Printer Model)
        </div>
        <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
          {ALL_PRINTER_MODELS.map((modelCode) => {
            const checked = selectedModelCheckboxes.includes(modelCode);
            return (
              <label
                key={modelCode}
                className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer select-none py-0.5"
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleModelCheckbox(modelCode)}
                  className="w-4 h-4 rounded border-slate-300 text-[#1A75FF]"
                />
                <span>{modelCode}</span>
              </label>
            );
          })}
          <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer select-none py-0.5">
            <input
              type="checkbox"
              checked={selectedModelCheckboxes.length === 0}
              onChange={() => setSelectedModelCheckboxes([])}
              className="w-4 h-4 rounded border-slate-300 text-[#1A75FF]"
            />
            <span>Tất cả dòng máy</span>
          </label>
        </div>
      </div>

      {/* Bộ lọc Accessories Type */}
      {activeCatalogTab === 'accessories' && (
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
          <div className="text-xs font-extrabold text-slate-900 dark:text-slate-200">
            Nhóm linh kiện
          </div>
          <div className="space-y-2">
            {ACCESSORY_TYPES.map((type) => {
              const checked = selectedAccessoryTypes.includes(type);
              return (
                <label
                  key={type}
                  className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer select-none py-0.5"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleAccessoryType(type)}
                    className="w-4 h-4 rounded border-slate-300 text-[#1A75FF]"
                  />
                  <span>{type}</span>
                </label>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Smooth Slide-In Toast Notification */}
      {shop.toastMessage && (
        <div className="fixed top-20 right-4 sm:right-6 z-50 animate-toastSlideIn">
          <div className="flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-slate-900/95 backdrop-blur-md border border-[#3FA9F5]/60 text-white shadow-2xl text-xs font-semibold">
            <CheckCircle2 className="w-4 h-4 text-[#3FA9F5] shrink-0" />
            <span>{shop.toastMessage}</span>
          </div>
        </div>
      )}

      {/* 1. TOP BAR CHỌN NHÓM DANH MỤC SHOP & NÚT GIỎ HÀNG */}
      <div className="rounded-3xl laymor-surface p-3.5 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar pb-0.5 lg:pb-0">
          {(
            [
              { id: 'printers', label: 'Máy in 3D', icon: Printer, clear: true },
              { id: 'filaments', label: 'Nhựa in 3D', icon: Layers, clear: true },
              { id: 'accessories', label: 'Linh kiện', icon: Wrench, comingSoon: true, clear: true },
              { id: 'models', label: '3D Models', icon: Box, clear: false },
              { id: 'services', label: 'Dịch vụ in 3D', icon: Sparkles, clear: false },
            ] as const
          ).map((tab) => {
            const TabIcon = tab.icon;
            const active = activeCatalogTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveCatalogTab(tab.id);
                  if (tab.clear) clearAllFilters();
                }}
                className={`px-3.5 sm:px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                  active
                    ? 'bg-[#1A75FF] text-white shadow-xs'
                    : 'bg-transparent hover:bg-slate-100 dark:hover:bg-slate-800/80 text-slate-800 dark:text-slate-200'
                }`}
              >
                <TabIcon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
                {'comingSoon' in tab && tab.comingSoon && (
                  <LaymorRefTag type="coming_soon" size="xs" />
                )}
              </button>
            );
          })}
        </div>

        {/* Nút Giỏ hàng */}
        <button
          type="button"
          onClick={() => shop.setIsCartOpen(true)}
          className="self-end lg:self-auto flex items-center gap-2.5 px-5 py-2.5 rounded-full bg-slate-900 dark:bg-[#1A75FF] hover:bg-[#1A75FF] dark:hover:bg-[#1D4ED8] text-white text-xs font-bold transition-colors shadow-xs cursor-pointer shrink-0"
        >
          <ShoppingCart className="w-4 h-4" />
          <span>Giỏ hàng ({shop.cartItemsCount})</span>
        </button>
      </div>

      {/* 2. BỐ CỤC BAMBU STORE CHO MỤC MÁY IN / NHỰA IN / LINH KIỆN (TRANG 2, 3, 4 PDF) */}
      {(activeCatalogTab === 'printers' ||
        activeCatalogTab === 'filaments' ||
        activeCatalogTab === 'accessories') && (
        <div className="laymor-surface rounded-3xl p-4 sm:p-8 space-y-6">
          {/* Tiêu đề danh mục lớn */}
          <div className="border-b border-slate-200 dark:border-slate-800 pb-5 space-y-1.5">
            <div className="flex items-center gap-3">
              <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-slate-100">
                {activeCatalogTab === 'printers'
                  ? 'Máy in 3D Chính Hãng'
                  : activeCatalogTab === 'filaments'
                  ? 'Nhựa in 3D (Filaments)'
                  : 'Accessories & Linh Kiện'}
              </h1>
              {activeCatalogTab === 'accessories' && (
                <LaymorRefTag type="coming_soon" size="sm" />
              )}
            </div>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {activeCatalogTab === 'printers'
                ? 'Phân phối chính hãng Bambu Lab (A1, A2L, H2D, X2D, P2S), Flashforge Creator 5 Pro, Snapmaker U1, Creality (i8, i7 combo, K3) và Elegoo Carbon 2 combo.'
                : activeCatalogTab === 'filaments'
                ? 'Nhựa cuộn in 3D chính hãng Bambu Lab, Creality và dòng nhựa thương hiệu riêng LAYMOR (Coming soon).'
                : 'Linh kiện thay thế, bàn in PEI, cụm đầu phun Hotend và phụ kiện nâng cấp chính hãng cho từng dòng máy.'}
            </p>
          </div>

          {/* MOBILE / TABLET SLIDE-OVER FILTER DRAWER (< lg) */}
          {isMobileFilterOpen && (
            <div className="lg:hidden fixed inset-0 z-[70] flex">
              <div
                onClick={() => setIsMobileFilterOpen(false)}
                aria-hidden="true"
                className="fixed inset-0 bg-slate-950/45 backdrop-blur-xs animate-backdropFade"
              />
              <aside
                aria-label="Bộ lọc sản phẩm di động"
                className="relative z-10 w-[min(340px,86vw)] h-dvh bg-white dark:bg-slate-950 border-r border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden animate-drawerLeft"
              >
                <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <span className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                    Lọc sản phẩm ({currentItemsCount})
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsMobileFilterOpen(false)}
                    aria-label="Đóng bộ lọc"
                    className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto p-4">{renderFilterSections()}</div>
                <div className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2">
                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={clearAllFilters}
                      className="px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      Xóa lọc
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsMobileFilterOpen(false)}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-[#1A75FF] text-white text-xs font-bold cursor-pointer"
                  >
                    Xem {currentItemsCount} sản phẩm
                  </button>
                </div>
              </aside>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            {/* CỘT TRÁI DESKTOP (3 cols): BỘ LỌC SIDEBAR */}
            <aside className="hidden lg:block lg:col-span-3">{renderFilterSections()}</aside>

            {/* CỘT PHẢI (9 cols): THANH TÌM KIẾM + MOBILE FILTER BUTTON + FILTER CHIPS + LƯỚI SẢN PHẨM */}
            <div className="lg:col-span-9 space-y-5">
              {/* Search, Mobile Filter Trigger & Sort Bar */}
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsMobileFilterOpen(true)}
                    className="lg:hidden flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100 shrink-0 cursor-pointer"
                  >
                    <Sliders className="w-4 h-4 text-[#1A75FF] dark:text-[#3FA9F5]" />
                    <span>Bộ lọc</span>
                    {activeFilterCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-[#1A75FF] text-white text-[10px] font-mono">
                        {activeFilterCount}
                      </span>
                    )}
                  </button>

                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={localSearch}
                      onChange={(e) => setLocalSearch(e.target.value)}
                      placeholder="Tìm theo tên máy, hãng, mã model, chất liệu nhựa..."
                      className="w-full pl-10 pr-8 py-2.5 rounded-xl bg-slate-100/90 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-950 focus:border-[#1A75FF]"
                    />
                    {localSearch && (
                      <button
                        type="button"
                        onClick={() => setLocalSearch('')}
                        aria-label="Xóa từ khóa"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Active Filter Chips */}
                {(activeFilterCount > 0 || localSearch.trim() !== '') && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {selectedBrandFilter !== 'all' && (
                      <button
                        type="button"
                        onClick={() => setSelectedBrandFilter('all')}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-sky-50 dark:bg-sky-500/15 border border-sky-200 dark:border-sky-500/35 text-[11px] font-bold text-[#1D4ED8] dark:text-[#3FA9F5] cursor-pointer"
                      >
                        <span>Hãng: {selectedBrandFilter}</span>
                        <X className="w-3 h-3" />
                      </button>
                    )}
                    {selectedModelCheckboxes.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => toggleModelCheckbox(m)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-sky-50 dark:bg-sky-500/15 border border-sky-200 dark:border-sky-500/35 text-[11px] font-bold text-[#1D4ED8] dark:text-[#3FA9F5] cursor-pointer"
                      >
                        <span>Máy: {m}</span>
                        <X className="w-3 h-3" />
                      </button>
                    ))}
                    {selectedAccessoryTypes.map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => toggleAccessoryType(t)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-sky-50 dark:bg-sky-500/15 border border-sky-200 dark:border-sky-500/35 text-[11px] font-bold text-[#1D4ED8] dark:text-[#3FA9F5] cursor-pointer"
                      >
                        <span>{t}</span>
                        <X className="w-3 h-3" />
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={clearAllFilters}
                      className="px-2.5 py-1 rounded-full text-[11px] font-semibold text-slate-500 hover:text-rose-600 cursor-pointer"
                    >
                      Xóa tất cả
                    </button>
                  </div>
                )}

                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-semibold">{currentItemsCount} sản phẩm</span>

                  <div className="flex items-center gap-2">
                    <span>Sắp xếp:</span>
                    <select
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as any)}
                      className="font-bold text-slate-900 dark:text-slate-100 bg-transparent cursor-pointer"
                    >
                      <option value="relevance">Phù hợp nhất</option>
                      <option value="price_asc">Giá thấp → cao</option>
                      <option value="price_desc">Giá cao → thấp</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Empty State khi không khớp bộ lọc */}
              {currentItemsCount === 0 && (
                <div className="p-10 rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-3">
                  <div className="text-sm font-extrabold text-slate-800 dark:text-slate-100">
                    Không tìm thấy sản phẩm khớp bộ lọc hiện tại
                  </div>
                  <p className="text-xs text-slate-500">
                    Thử bỏ bớt điều kiện hãng / dòng máy hoặc đổi từ khóa tìm kiếm.
                  </p>
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="px-4 py-2 rounded-xl bg-[#1A75FF] text-white text-xs font-bold cursor-pointer"
                  >
                    Đặt lại bộ lọc
                  </button>
                </div>
              )}

              {/* LƯỚI SẢN PHẨM 1: MÁY IN 3D */}
              {activeCatalogTab === 'printers' && filteredPrinters.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5 sm:gap-6">
                  {filteredPrinters.map((printer) => (
                    <div
                      key={printer.id}
                      className="group flex flex-col justify-between rounded-2xl laymor-card overflow-hidden"
                    >
                      <div>
                        {/* Khung trưng bày Studio */}
                        <div className="relative h-54 bg-gradient-to-b from-slate-100 to-slate-200/70 dark:from-slate-800/90 dark:to-slate-900/90 flex flex-col items-center justify-center p-6">
                          <div className="absolute top-3 left-3 px-2.5 py-0.5 rounded-md bg-slate-900/85 text-white text-[10px] font-bold tracking-wide">
                            {printer.brand}
                          </div>
                          {printer.refTag && (
                            <div className="absolute top-3 right-3">
                              <LaymorRefTag type={printer.refTag} size="xs" />
                            </div>
                          )}

                          <div className="w-24 h-24 rounded-3xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 shadow-md flex flex-col items-center justify-center group-hover:scale-105 transition-transform duration-300">
                            <Printer className="w-11 h-11 text-[#1A75FF] dark:text-[#3FA9F5]" />
                            <span className="text-[10px] font-black text-slate-900 dark:text-slate-100 mt-1">
                              {printer.modelCode}
                            </span>
                          </div>

                          <div className="mt-3 px-2.5 py-1 rounded-full bg-white/80 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-700/80 text-[11px] font-mono text-slate-700 dark:text-slate-300">
                            {printer.buildVolumeMm} • {printer.maxSpeedMmS} mm/s
                          </div>
                        </div>

                        {/* Thông tin máy */}
                        <div className="p-4 space-y-2">
                          <div className="text-[11px] font-bold text-[#1D4ED8] dark:text-[#3FA9F5]">
                            {printer.series} • {printer.multiColorSupport}
                          </div>
                          <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 group-hover:text-[#1A75FF] dark:group-hover:text-[#3FA9F5] transition-colors">
                            {printer.name}
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                            {printer.subtitle}
                          </p>
                        </div>
                      </div>

                      <div className="px-4 pb-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                        <div>
                          <div className="text-[10px] text-slate-400">Giá niêm yết</div>
                          <div className="text-sm font-black text-slate-900 dark:text-slate-100 font-mono">
                            {printer.priceVnd.toLocaleString('vi-VN')} đ
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            shop.addToCart({
                              id: printer.id,
                              title: printer.name,
                              priceVnd: printer.priceVnd,
                              type: 'accessory',
                              imageUrl: '/thumbnails/robot.svg',
                              subText: `${printer.brand} • ${printer.buildVolumeMm}`,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1A75FF] hover:bg-[#1D4ED8] text-white text-xs font-bold transition-colors cursor-pointer"
                        >
                          <ShoppingCart className="w-3.5 h-3.5" />
                          <span>MUA NGAY</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* LƯỚI SẢN PHẨM 2: NHỰA IN 3D */}
              {activeCatalogTab === 'filaments' && filteredFilaments.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5 sm:gap-6">
                  {filteredFilaments.map((fil) => (
                    <div
                      key={fil.id}
                      className="group flex flex-col justify-between rounded-2xl laymor-card overflow-hidden"
                    >
                      <div>
                        <div className="relative h-52 bg-gradient-to-b from-slate-100 to-slate-200/70 dark:from-slate-800/90 dark:to-slate-900/90 flex flex-col items-center justify-center p-6">
                          <div className="absolute top-3 left-3 px-2.5 py-0.5 rounded-md bg-slate-900/85 text-white text-[10px] font-bold">
                            {fil.brand}
                          </div>
                          {fil.refTag && (
                            <div className="absolute top-3 right-3">
                              <LaymorRefTag type={fil.refTag} size="xs" />
                            </div>
                          )}

                          <div
                            className="w-24 h-24 rounded-full border-[10px] border-white dark:border-slate-900 shadow-lg flex items-center justify-center group-hover:scale-105 transition-transform duration-300"
                            style={{ backgroundColor: fil.colorHex }}
                          >
                            <div className="w-7 h-7 rounded-full bg-slate-200 dark:bg-slate-800 border border-slate-300 dark:border-slate-700" />
                          </div>

                          <div className="mt-3 px-2.5 py-0.5 rounded-full bg-white/80 dark:bg-slate-950/70 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                            {fil.colorName}
                          </div>
                        </div>

                        <div className="p-4 space-y-1.5">
                          <div className="text-[11px] font-bold text-[#1D4ED8] dark:text-[#3FA9F5]">
                            {fil.materialType} • {fil.weightKg}kg ({fil.diameterMm}mm)
                          </div>
                          <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                            {fil.name}
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Đầu phun: {fil.nozzleTemp} • Bàn nhiệt: {fil.bedTemp}
                          </p>
                        </div>
                      </div>

                      <div className="px-4 pb-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                        <div>
                          <div className="text-[10px] text-slate-400">Giá cuộn</div>
                          <div className="text-sm font-black text-slate-900 dark:text-slate-100 font-mono">
                            {fil.priceVnd.toLocaleString('vi-VN')} đ
                          </div>
                        </div>
                        {fil.refTag === 'coming_soon' ? (
                          <LaymorRefTag type="coming_soon" size="sm" />
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              shop.addToCart({
                                id: fil.id,
                                title: fil.name,
                                priceVnd: fil.priceVnd,
                                type: 'filament',
                                imageUrl: '/thumbnails/benchy.svg',
                                subText: `${fil.brand} • ${fil.colorName}`,
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1A75FF] hover:bg-[#1D4ED8] text-white text-xs font-bold transition-colors cursor-pointer"
                          >
                            <ShoppingCart className="w-3.5 h-3.5" />
                            <span>MUA NGAY</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* LƯỚI SẢN PHẨM 3: LINH KIỆN */}
              {activeCatalogTab === 'accessories' && filteredAccessories.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5 sm:gap-6">
                  {filteredAccessories.map((acc) => (
                    <div
                      key={acc.id}
                      className="group flex flex-col justify-between rounded-2xl laymor-card overflow-hidden"
                    >
                      <div>
                        <div className="relative h-52 bg-gradient-to-b from-slate-200/70 to-slate-300/50 dark:from-slate-800/90 dark:to-slate-900/90 flex flex-col items-center justify-center p-6">
                          <div className="absolute top-3 right-3">
                            <LaymorRefTag type="coming_soon" size="xs" />
                          </div>

                          <div className="w-24 h-24 rounded-2xl bg-slate-900 text-white shadow-md flex flex-col items-center justify-center group-hover:scale-105 transition-transform duration-300">
                            <Wrench className="w-10 h-10 text-[#3FA9F5]" />
                            <span className="text-[9px] font-mono uppercase text-slate-300 mt-1">
                              {acc.accessoryType}
                            </span>
                          </div>
                        </div>

                        <div className="p-4 space-y-1.5">
                          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                            {acc.name}
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                            {acc.description}
                          </p>
                          <div className="text-[11px] text-slate-400">
                            Tương thích: {acc.compatibleModels.join(', ')}
                          </div>
                        </div>
                      </div>

                      <div className="px-4 pb-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                        <div>
                          <span className="text-[11px] text-slate-400">Dự kiến </span>
                          <span className="text-sm font-black text-slate-900 dark:text-slate-100 font-mono">
                            {acc.priceVnd.toLocaleString('vi-VN')} đ
                          </span>
                        </div>
                        <LaymorRefTag type="coming_soon" size="xs" />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. TAB THƯ VIỆN 3D MODELS */}
      {activeCatalogTab === 'models' && (
        <ModelMarketplaceView
          models={shop.models}
          modelTypeFilter={shop.modelTypeFilter}
          setModelTypeFilter={shop.setModelTypeFilter}
          selectedCategory={shop.selectedModelCategory}
          setSelectedCategory={shop.setSelectedModelCategory}
          onAddToCart={shop.addToCart}
          onViewDetail={shop.setSelectedDetailItem}
          onShowToast={shop.showToast}
        />
      )}

      {/* 4. TAB DỊCH VỤ IN 3D & PROFILES */}
      {activeCatalogTab === 'services' && (
        <PrintingServicesProfilesView
          services={shop.services}
          profiles={shop.profiles}
          subTab={shop.serviceSubTab}
          setSubTab={shop.setServiceSubTab}
          selectedSlicer={shop.selectedSlicer}
          setSelectedSlicer={shop.setSelectedSlicer}
          quoteParams={shop.quoteParams}
          setQuoteParams={shop.setQuoteParams}
          quoteResult={shop.quoteResult}
          isCalculatingQuote={shop.isCalculatingQuote}
          onCalculateQuote={shop.calculateServiceQuote}
          onOpenOrderModal={handleOpenOrderModal}
          onAddToCart={shop.addToCart}
          onShowToast={shop.showToast}
        />
      )}

      {/* Cart Drawer */}
      <CartDrawer
        isOpen={shop.isCartOpen}
        onClose={() => shop.setIsCartOpen(false)}
        items={shop.cartItems}
        onUpdateQuantity={shop.updateQuantity}
        onRemoveItem={shop.removeFromCart}
        onClearCart={shop.clearCart}
        totalVnd={shop.cartTotalVnd}
        onCheckout={shop.handleCheckout}
        isProcessing={shop.isProcessingOrder}
      />

      {/* Product Detail Modal */}
      <ProductDetailModal
        item={shop.selectedDetailItem}
        onClose={() => shop.setSelectedDetailItem(null)}
        onAddToCart={shop.addToCart}
      />

      {/* Custom Service Order Modal */}
      {isOrderModalOpen && (
        <OrderServiceModal
          isOpen={isOrderModalOpen}
          onClose={() => setIsOrderModalOpen(false)}
          servicePackage={selectedServiceForOrder}
          quote={selectedQuoteForOrder}
          onShowToast={shop.showToast}
        />
      )}
    </div>
  );
}

export function ShopPage() {
  return (
    <Suspense
      fallback={<div className="p-12 text-center text-slate-500">Đang tải cửa hàng LAYMOR...</div>}
    >
      <ShopInner />
    </Suspense>
  );
}

export default ShopPage;
