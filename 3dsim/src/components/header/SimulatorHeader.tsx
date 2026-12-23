import React, { useRef, useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  IconCube,
  IconAxis,
  IconLayers,
  IconToolpath,
  IconNozzle,
  IconSupport,
  IconAngle,
  IconImport,
  IconExport,
  IconArchive,
  IconMeshGen,
  IconTerminal,
  IconCheckShield,
  IconSliders,
  IconKeyMinimal,
  IconAperture,
  IconSun,
  IconMoon,
  IconChevronDown,
  IconChevronLeft,
  User,
  LogIn,
} from '@/components/icons/MinimalIcons';
import {
  ISampleModel,
  IPreflightReport,
  SlicerRenderMode,
  SimulatorEngineType,
  ViewportDisplayMode,
} from '@/types/simulator';
import { SAMPLE_MODELS } from '@/services/sampleModels';
import { ILaymorUser } from '@/hooks/useLaymorAuth';

export interface IOrcaEngineHeaderStatus {
  active: boolean;
  ready: boolean;
  percent: number | null;
  label: string | null;
}

interface SimulatorHeaderProps {
  currentModel: ISampleModel;
  onSelectSample: (model: ISampleModel) => void;
  onUploadFile: (file: File) => void;
  preflightReport: IPreflightReport;
  onOpenReportModal: () => void;
  isEmbedded: boolean;
  onResetSimulation: () => void;
  simulatorEngine: SimulatorEngineType;
  onSetEngine: (engine: SimulatorEngineType) => void;
  onOpenEngineModal: () => void;
  showHeatmap: boolean;
  onToggleHeatmap: () => void;
  showToolhead: boolean;
  onToggleToolhead: () => void;
  showSupport: boolean;
  onToggleSupport: () => void;
  hasSupport: boolean;
  cameraView: 'iso' | 'top' | 'front' | 'nozzle';
  onSetCameraView: (view: 'iso' | 'top' | 'front' | 'nozzle') => void;
  renderMode: SlicerRenderMode;
  onSetRenderMode: (mode: SlicerRenderMode) => void;
  viewMode: ViewportDisplayMode;
  onSetViewMode: (mode: ViewportDisplayMode) => void;
  onOpenExportModal: () => void;
  onOpenTimelapseModal: () => void;
  onOpenSupportAIModal: () => void;
  hasGeminiKey: boolean;
  onOpenGeminiKeyModal: () => void;
  onOpenLocalSlicerModal: () => void;
  onOpenModelLibrary?: () => void;
  onOpenLiveInspectorModal?: () => void;
  onOpenSupabaseHub?: () => void;
  isSupabaseConnected?: boolean;
  onOpenAI3DModal?: () => void;
  onOpenDefectKnowledgeModal?: () => void;
  theme?: 'dark' | 'light';
  onToggleTheme?: () => void;
  onSyncToStudio?: (openOrderModal?: boolean) => void;
  currentUser?: ILaymorUser | null;
  onOpenAuthModal?: () => void;
  orcaStatus?: IOrcaEngineHeaderStatus;
  onQuickGenerateTree?: () => void;
  uiMode?: 'basic' | 'pro';
  onChangeUiMode?: (mode: 'basic' | 'pro') => void;
}

export function SimulatorHeader({
  currentModel,
  onSelectSample,
  onUploadFile,
  preflightReport,
  onOpenReportModal,
  isEmbedded,
  simulatorEngine,
  onSetEngine,
  onOpenEngineModal,
  showHeatmap,
  onToggleHeatmap,
  showToolhead,
  onToggleToolhead,
  showSupport,
  onToggleSupport,
  hasSupport,
  renderMode,
  onSetRenderMode,
  viewMode,
  onSetViewMode,
  onOpenExportModal,
  onOpenTimelapseModal,
  onOpenSupportAIModal,
  hasGeminiKey,
  onOpenGeminiKeyModal,
  onOpenLocalSlicerModal,
  onOpenModelLibrary,
  onOpenLiveInspectorModal,
  onOpenSupabaseHub,
  isSupabaseConnected,
  onOpenAI3DModal,
  onOpenDefectKnowledgeModal,
  theme = 'light',
  onToggleTheme,
  onSyncToStudio,
  currentUser,
  onOpenAuthModal,
  orcaStatus,
  onQuickGenerateTree,
  uiMode = 'pro',
  onChangeUiMode,
}: SimulatorHeaderProps) {
  const isStrictAdmin = Boolean(
    currentUser && (currentUser.role === 'admin' || currentUser.username === 'hlcai_admin')
  );
  const isInternalStaff = Boolean(
    currentUser &&
      (currentUser.role === 'admin' ||
        currentUser.role === 'mod' ||
        currentUser.role === 'staff' ||
        currentUser.username === 'hlcai_admin')
  );
  const isKnowledgeTrainer = Boolean(
    currentUser &&
      (isInternalStaff ||
        currentUser.username?.startsWith('ai_trainer_') ||
        currentUser.allowedFeatures?.canManageKnowledgeBase === true ||
        (currentUser.id !== 'usr-customer-1' &&
          currentUser.username !== 'demo_user' &&
          currentUser.role !== 'seller' &&
          currentUser.allowedFeatures?.canSubmitDefectKnowledge === true))
  );
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isStudioMenuOpen, setIsStudioMenuOpen] = useState(false);
  const studioBtnRef = useRef<HTMLButtonElement>(null);
  const studioPopoverRef = useRef<HTMLDivElement>(null);
  const [studioMenuPos, setStudioMenuPos] = useState<{ top: number; left: number }>({
    top: 56,
    left: 16,
  });

  useEffect(() => {
    if (!isStudioMenuOpen) return;

    const updateMenuPosition = () => {
      const btn = studioBtnRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const vw = window.innerWidth;
      const menuW = Math.min(336, vw - 24);
      const clampedLeft = Math.max(12, Math.min(vw - menuW - 12, rect.right - menuW));
      setStudioMenuPos({
        top: Math.max(48, Math.round(rect.bottom + 8)),
        left: Math.round(clampedLeft),
      });
    };

    updateMenuPosition();
    window.addEventListener('resize', updateMenuPosition);
    window.addEventListener('scroll', updateMenuPosition, true);
    return () => {
      window.removeEventListener('resize', updateMenuPosition);
      window.removeEventListener('scroll', updateMenuPosition, true);
    };
  }, [isStudioMenuOpen]);

  useEffect(() => {
    if (!isStudioMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (studioBtnRef.current?.contains(target)) return;
      if (studioPopoverRef.current?.contains(target)) return;
      setIsStudioMenuOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsStudioMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isStudioMenuOpen]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadFile(file);
      e.target.value = '';
    }
  };

  const renderModes: { id: SlicerRenderMode; label: string }[] = [
    { id: 'realistic', label: 'Vật Liệu PBR' },
    { id: 'features', label: 'Cấu Trúc Lớp' },
    { id: 'defects', label: 'Góc Overhang' },
    { id: 'speed', label: 'Lưu Lượng Đùn' },
  ];

  const studioDropdownPortal =
    isStudioMenuOpen && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={studioPopoverRef}
            style={{
              top: `${studioMenuPos.top}px`,
              left: `${studioMenuPos.left}px`,
            }}
            className="fixed w-[min(336px,calc(100vw-24px))] max-h-[calc(100dvh-72px)] overflow-y-auto rounded-2xl studio-popover studio-popover-reveal p-3 space-y-1.5 z-[220]"
          >
            <div className="px-1.5 pb-2 border-b studio-border flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-widest studio-text-muted">
                {isInternalStaff ? 'CÔNG CỤ KỸ THUẬT & AI' : 'TIỆN ÍCH IN 3D & AI'}
              </span>
              <span className="text-[9px] font-mono px-1.5 py-0.5 rounded studio-gold-badge font-semibold">
                {isInternalStaff ? 'ORCA C++ WASM' : 'LAYMOR STUDIO'}
              </span>
            </div>

            {/* 1. Kiểm Định Preflight */}
            <button
              type="button"
              onClick={() => {
                setIsStudioMenuOpen(false);
                onOpenReportModal();
              }}
              className="w-full flex items-center justify-between p-2 rounded-xl hover:bg-[var(--bg-hover)] text-left transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg studio-gold-badge flex items-center justify-center shrink-0">
                  <IconCheckShield size={15} />
                </div>
                <div>
                  <div className="text-xs font-semibold studio-text-primary flex items-center gap-1.5">
                    <span>Báo Cáo Kiểm Định Bản In</span>
                    <span className="text-[9px] px-1.5 py-0.2 rounded font-mono studio-gold-badge">
                      {preflightReport.printabilityScore}/100
                    </span>
                  </div>
                  <div className="text-[10px] studio-text-secondary">
                    Chẩn đoán Overhang, Warping &amp; tối ưu tự động
                  </div>
                </div>
              </div>
            </button>

            {/* 2. AI Print Consultant Copilot */}
            <button
              type="button"
              onClick={() => {
                setIsStudioMenuOpen(false);
                onOpenSupportAIModal();
              }}
              className="w-full flex items-center justify-between p-2 rounded-xl hover:bg-[var(--bg-hover)] text-left transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg studio-card flex items-center justify-center studio-text-gold shrink-0">
                  <IconAngle size={15} />
                </div>
                <div>
                  <div className="text-xs font-semibold studio-text-primary flex items-center gap-1.5">
                    <span>Chuyên Gia AI Tư Vấn In 3D</span>
                    <span className="text-[9px] px-1.5 py-0.2 rounded font-mono studio-gold-badge">
                      {currentUser ? 'COPILOT' : 'ĐĂNG NHẬP'}
                    </span>
                  </div>
                  <div className="text-[10px] studio-text-secondary">
                    Tối ưu thông số • Chat AI • Chẩn đoán ảnh lỗi
                  </div>
                </div>
              </div>
            </button>

            {/* 3. AI 3D Mesh Synthesis */}
            {onOpenAI3DModal && (
              <button
                type="button"
                data-testid="ai-3d-generator-btn"
                onClick={() => {
                  setIsStudioMenuOpen(false);
                  onOpenAI3DModal();
                }}
                className="w-full flex items-center justify-between p-2 rounded-xl hover:bg-[var(--bg-hover)] text-left transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg studio-card flex items-center justify-center studio-text-gold shrink-0">
                    <IconMeshGen size={15} />
                  </div>
                  <div>
                    <div className="text-xs font-semibold studio-text-primary flex items-center gap-1.5">
                      <span>Tạo Mô Hình 3D Bằng AI</span>
                      {!currentUser && (
                        <span className="text-[9px] px-1.5 py-0.2 rounded font-mono studio-gold-badge">
                          ĐĂNG NHẬP
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] studio-text-secondary">
                      Sinh lưới 3D từ mô tả văn bản hoặc ảnh chụp
                    </div>
                  </div>
                </div>
              </button>
            )}

            {/* 4. Bambu Timelapse Studio (Customer-safe preview utility) */}
            <button
              type="button"
              onClick={() => {
                setIsStudioMenuOpen(false);
                onOpenTimelapseModal();
              }}
              className="w-full flex items-center justify-between p-2 rounded-xl hover:bg-[var(--bg-hover)] text-left transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg studio-card flex items-center justify-center studio-text-secondary shrink-0">
                  <IconAperture size={15} />
                </div>
                <div>
                  <div className="text-xs font-semibold studio-text-primary">
                    Quay Video Timelapse In 3D
                  </div>
                  <div className="text-[10px] studio-text-secondary">
                    Ghi hình Smooth Timelapse quá trình đùn từng lớp
                  </div>
                </div>
              </div>
            </button>

            {/* 5. Defect Knowledge Base (STRICTLY AI Trainer / Staff / Mod / Admin ONLY) */}
            {isKnowledgeTrainer && onOpenDefectKnowledgeModal && (
              <button
                type="button"
                data-testid="defect-knowledge-header-btn"
                onClick={() => {
                  setIsStudioMenuOpen(false);
                  onOpenDefectKnowledgeModal();
                }}
                className="w-full flex items-center justify-between p-2 rounded-xl hover:bg-[var(--bg-hover)] text-left transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg studio-card flex items-center justify-center studio-text-gold shrink-0">
                    <IconCheckShield size={15} />
                  </div>
                  <div>
                    <div className="text-xs font-semibold studio-text-primary">
                      Dạy AI Lỗi Thực Tế &amp; Tri Thức (Nội Bộ)
                    </div>
                    <div className="text-[10px] studio-text-secondary">
                      Huấn luyện mẫu lỗi xưởng &amp; xuất/nhập Excel
                    </div>
                  </div>
                </div>
              </button>
            )}

            {/* 6. Cloud / Local Slicer CLI (STRICTLY Internal Staff / Admin ONLY) */}
            {isInternalStaff && (
              <button
                type="button"
                data-testid="local-slicer-cli-btn"
                onClick={() => {
                  setIsStudioMenuOpen(false);
                  onOpenLocalSlicerModal();
                }}
                className="w-full flex items-center justify-between p-2 rounded-xl hover:bg-[var(--bg-hover)] text-left transition-all cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg studio-card flex items-center justify-center studio-text-gold shrink-0">
                    <IconTerminal size={15} />
                  </div>
                  <div>
                    <div className="text-xs font-semibold studio-text-primary">
                      Nhập .gcode.3mf / Bambu Studio CLI
                    </div>
                    <div className="text-[10px] studio-text-secondary">
                      Nạp G-code gốc hoặc chạy Cloud/Local CLI nội bộ
                    </div>
                  </div>
                </div>
              </button>
            )}

            {/* 7. Gemini API Key (STRICTLY Master Admin ONLY — completely hidden for non-admins) */}
            {isStrictAdmin && (
              <button
                type="button"
                data-testid="gemini-key-modal-btn"
                onClick={() => {
                  setIsStudioMenuOpen(false);
                  onOpenGeminiKeyModal();
                }}
                className="w-full flex items-center justify-between p-2 rounded-xl hover:bg-[var(--bg-hover)] text-left transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg studio-card flex items-center justify-center studio-text-gold shrink-0">
                    <IconKeyMinimal size={15} />
                  </div>
                  <div>
                    <div className="text-xs font-semibold studio-text-primary flex items-center gap-2">
                      <span>Khóa Kết Nối Gemini API (Admin)</span>
                      <span
                        className={`text-[9px] px-1.5 py-0.2 rounded font-mono ${
                          hasGeminiKey
                            ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30'
                            : 'studio-gold-badge'
                        }`}
                      >
                        {hasGeminiKey ? 'ĐÃ LƯU SERVER' : 'CHƯA CẤU HÌNH'}
                      </span>
                    </div>
                    <div className="text-[10px] studio-text-secondary">
                      Cài đặt khóa API dùng chung toàn hệ thống
                    </div>
                  </div>
                </div>
              </button>
            )}

            {/* 8. Live Telemetry (Staff/Admin) & Supabase Hub (Strict Admin ONLY) */}
            {(isInternalStaff || isStrictAdmin) && (
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                {isInternalStaff && onOpenLiveInspectorModal && (
                  <button
                    type="button"
                    data-testid="report-live-header-btn"
                    onClick={() => {
                      setIsStudioMenuOpen(false);
                      onOpenLiveInspectorModal();
                    }}
                    className="flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-xl studio-card hover:bg-[var(--bg-hover)] text-[11px] font-semibold studio-text-primary cursor-pointer"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-gold)] animate-pulse" />
                    <span>Report Live</span>
                  </button>
                )}
                {isStrictAdmin && onOpenSupabaseHub && (
                  <button
                    type="button"
                    data-testid="supabase-hub-btn"
                    onClick={() => {
                      setIsStudioMenuOpen(false);
                      onOpenSupabaseHub();
                    }}
                    className="flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-xl studio-card hover:bg-[var(--bg-hover)] text-[11px] font-semibold studio-text-primary cursor-pointer"
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isSupabaseConnected ? 'bg-emerald-500' : 'bg-[var(--accent-gold)]'
                      }`}
                    />
                    <span>Supabase Hub</span>
                  </button>
                )}
              </div>
            )}

            {/* 9. Dual-Engine Switcher (STRICTLY Internal Staff / Admin ONLY) */}
            {isInternalStaff && (
              <div className="pt-2 border-t studio-border space-y-1.5">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[10px] font-medium studio-text-secondary">
                    Nhân Mô Phỏng (Core Engine):
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setIsStudioMenuOpen(false);
                      onOpenEngineModal();
                    }}
                    className="text-[10px] studio-text-gold hover:underline cursor-pointer"
                  >
                    Chi tiết kiến trúc →
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5 studio-card p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => onSetEngine('wasm_client')}
                    className={`flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] transition-all cursor-pointer ${
                      simulatorEngine === 'wasm_client'
                        ? 'studio-pill-active'
                        : 'studio-pill-inactive font-medium'
                    }`}
                  >
                    <span>Orca C++ Wasm</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetEngine('pro_local')}
                    className={`flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] transition-all cursor-pointer ${
                      simulatorEngine === 'pro_local'
                        ? 'studio-pill-active'
                        : 'studio-pill-inactive font-medium'
                    }`}
                  >
                    <span>G-Code Telemetry</span>
                  </button>
                </div>
              </div>
            )}
          </div>,
          document.body
        )
      : null;

  return (
    <header className="relative z-30 shrink-0 w-full border-b studio-border bg-[var(--bg-panel)] backdrop-blur-xl px-2 sm:px-3 py-1.5 pt-[max(0.375rem,env(safe-area-inset-top,0px))]">
      <div className="flex flex-wrap lg:flex-nowrap items-center justify-between gap-x-2 gap-y-1.5">
        {/* =====================================================================
            1. CỤM TRÁI: NHẬN DIỆN LAYMOR & CHỌN / TẢI FILE 3D
           ===================================================================== */}
        <div className="order-1 flex items-center gap-1.5 min-w-0 shrink-0">
          <a
            href="/"
            target="_top"
            data-testid="back-to-3dhub-btn"
            aria-label="Quay về Trang chủ LAYMOR"
            className="flex items-center gap-1 px-2 py-1.5 rounded-xl studio-card hover:border-[var(--border-strong)] transition-all cursor-pointer group shrink-0"
            title="Quay về Trang chủ LAYMOR"
          >
            <IconChevronLeft
              size={13}
              className="studio-text-secondary group-hover:-translate-x-0.5 transition-transform shrink-0"
            />
            <img
              src="/3dsim/brand/laymor-wordmark.png"
              width={78}
              height={17}
              style={{ height: '17px', maxHeight: '17px', width: 'auto' }}
              alt="LAYMOR"
              className="h-4 sm:h-[17px] w-auto object-contain select-none shrink-0 laymor-logo-adaptive"
            />
          </a>

          {!isEmbedded && onSyncToStudio && (
            <button
              type="button"
              onClick={() => onSyncToStudio(false)}
              aria-label="Quay về 3D Studio"
              className="hidden sm:flex items-center gap-1 px-2 py-1.5 rounded-xl studio-card hover:border-[var(--accent-gold)] text-xs font-semibold studio-text-primary transition-all cursor-pointer shrink-0"
              title="Quay về trang 3D Studio cùng toàn bộ thông số cắt lớp hiện tại"
            >
              <span className="studio-text-gold font-bold">←</span>
              <span className="hidden 2xl:inline">Studio</span>
            </button>
          )}

          {/* Unified Model Selector + Library + Upload Bar */}
          <div className="flex items-center rounded-xl studio-card p-0.5 min-w-0">
            <div className="flex items-center gap-1.5 px-2 py-1 min-w-0">
              <IconCube size={13} className="studio-text-gold shrink-0 hidden sm:block" />
              <select
                value={currentModel.id}
                onChange={(e) => {
                  const found = SAMPLE_MODELS.find((m) => m.id === e.target.value);
                  if (found) onSelectSample(found);
                }}
                aria-label="Chọn phôi mô hình 3D"
                className="bg-transparent text-xs font-medium studio-text-primary focus:outline-none cursor-pointer max-w-[92px] sm:max-w-[116px] 2xl:max-w-[156px] truncate"
                title={`Mô hình hiện tại: ${currentModel.name}`}
              >
                {!SAMPLE_MODELS.some((m) => m.id === currentModel.id) && (
                  <option value={currentModel.id}>
                    {currentModel.name} ({currentModel.accentBadge})
                  </option>
                )}
                {SAMPLE_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.accentBadge})
                  </option>
                ))}
              </select>
            </div>

            <div className="w-[1px] h-3.5 bg-[var(--border-hairline)] shrink-0" />

            {onOpenModelLibrary && (
              <button
                type="button"
                onClick={onOpenModelLibrary}
                aria-label="Thư viện phôi 3MF / STL"
                className="flex items-center gap-1 px-2 py-1 rounded-lg studio-pill-inactive text-[11px] font-medium transition-colors cursor-pointer shrink-0"
                title="Mở kho mẫu 3MF / STL có sẵn"
              >
                <IconArchive size={12} />
                <span className="hidden md:inline xl:hidden 2xl:inline">Kho Mẫu</span>
              </button>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept=".3mf,.gcode,.gco,.stl,.obj"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Tải file 3MF / STL / G-Code"
              className="flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-lg studio-gold-badge text-[11px] font-semibold transition-all cursor-pointer ml-0.5 hover:opacity-85 shrink-0"
              title="Tải file .3MF, .STL, .OBJ hoặc .GCODE từ máy tính — Tự động cắt lớp & dựng Tree Support C++"
            >
              <IconImport size={12} />
              <span className="hidden sm:inline whitespace-nowrap">Tải File</span>
            </button>
          </div>
        </div>

        {/* =====================================================================
            2. CỤM GIỮA: QUY TRÌNH 3 BƯỚC RÕ RÀNG (KHÔNG BAO GIỜ BỊ CẮT XÉN)
           ===================================================================== */}
        <div className="order-3 lg:order-2 w-full lg:w-auto flex items-center justify-center pt-1.5 lg:pt-0 border-t lg:border-t-0 studio-border shrink-0">
          <div className="flex items-center p-0.5 rounded-xl studio-card shrink-0">
            <button
              type="button"
              data-testid="view-mode-prepare-btn"
              onClick={() => onSetViewMode('prepare')}
              className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-[11px] transition-all cursor-pointer whitespace-nowrap ${
                viewMode === 'prepare' ? 'studio-pill-active' : 'studio-pill-inactive font-medium'
              }`}
              title={
                uiMode === 'basic'
                  ? 'Bước 1: Nhấn nút 360° dưới góc để xoay hoặc đặt mẫu lên bàn in'
                  : 'Bước 1: Định vị, Xoay góc & Phóng to/thu nhỏ phôi trên bàn in'
              }
            >
              <IconAxis size={12} />
              <span>{uiMode === 'basic' ? '1. Căn Chỉnh' : '1. Chuẩn Bị'}</span>
            </button>

            <button
              type="button"
              data-testid="view-mode-cad-btn"
              onClick={() => onSetViewMode('cad')}
              className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-[11px] transition-all cursor-pointer whitespace-nowrap ${
                viewMode === 'cad' ? 'studio-pill-active' : 'studio-pill-inactive font-medium'
              }`}
              title={
                uiMode === 'basic'
                  ? 'Bước 2: Xem sản phẩm hoàn chỉnh kèm chân đỡ an toàn'
                  : 'Bước 2: Xem phôi 3D hoàn chỉnh kèm Tree Support hữu cơ C++'
              }
            >
              <IconCube size={12} />
              <span>{uiMode === 'basic' ? '2. Xem In 3D' : '2. Mô Phỏng'}</span>
            </button>

            {uiMode === 'pro' && (
              <button
                type="button"
                data-testid="view-mode-filament-btn"
                onClick={() => onSetViewMode('filament_preview')}
                className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-[11px] transition-all cursor-pointer whitespace-nowrap ${
                  viewMode === 'filament_preview'
                    ? 'studio-pill-active'
                    : 'studio-pill-inactive font-medium'
                }`}
                title="Bước 3: Soi từng đường đùn sợi nhựa 3D (G-code Toolpath GPU thực tế)"
              >
                <IconToolpath size={12} />
                <span>3. Sợi In</span>
              </button>
            )}
          </div>
        </div>

        {/* =====================================================================
            3. CỤM PHẢI: CHẾ ĐỘ CƠ BẢN/PRO, TREE, AI, CÔNG CỤ, TÀI KHOẢN & XUẤT FILE
           ===================================================================== */}
        <div className="order-2 lg:order-3 flex items-center gap-1 sm:gap-1.5 shrink-0 ml-auto lg:ml-0">
          {/* 2-Tier UI Mode Switcher: Basic (Non-Expert) vs Pro (Engineering) */}
          {onChangeUiMode && (
            <div
              className="flex items-center p-0.5 rounded-xl studio-card shrink-0"
              title="Chuyển đổi giữa chế độ Cơ Bản (đơn giản cho người dùng phổ thông) và Chuyên Gia (đầy đủ thông số kỹ thuật)"
            >
              <button
                type="button"
                data-testid="ui-mode-basic-btn"
                onClick={() => {
                  setIsStudioMenuOpen(false);
                  onChangeUiMode('basic');
                }}
                className={`px-2 py-1 rounded-lg text-[11px] transition-all cursor-pointer whitespace-nowrap ${
                  uiMode === 'basic'
                    ? 'studio-pill-active font-bold'
                    : 'studio-pill-inactive font-medium'
                }`}
              >
                Cơ Bản
              </button>
              <button
                type="button"
                data-testid="ui-mode-pro-btn"
                onClick={() => onChangeUiMode('pro')}
                className={`px-2 py-1 rounded-lg text-[11px] transition-all cursor-pointer whitespace-nowrap ${
                  uiMode === 'pro'
                    ? 'studio-pill-active font-bold'
                    : 'studio-pill-inactive font-medium'
                }`}
              >
                Chuyên Gia
              </button>
            </div>
          )}

          {/* External 1-Click Tree Support Action & Live C++ Status Button */}
          {orcaStatus?.active ? (
            <button
              type="button"
              data-testid="header-tree-support-btn"
              onClick={onQuickGenerateTree}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-500 dark:text-emerald-400 text-[11px] font-mono font-bold shrink-0 cursor-pointer"
              title={
                uiMode === 'basic'
                  ? 'Đang tự động tính chân đỡ an toàn...'
                  : orcaStatus.label || 'OrcaSlicer C++ WASM đang dựng Tree Support trực tiếp...'
              }
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping shrink-0" />
              <span className="whitespace-nowrap">
                {uiMode === 'basic'
                  ? 'Đang tạo...'
                  : orcaStatus.percent !== null
                  ? hasSupport
                    ? `Tree ${orcaStatus.percent}%`
                    : `Cắt ${orcaStatus.percent}%`
                  : 'Đang cắt...'}
              </span>
            </button>
          ) : (
            <button
              type="button"
              data-testid="header-tree-support-btn"
              onClick={onQuickGenerateTree}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer shrink-0 ${
                hasSupport && showSupport
                  ? 'bg-emerald-500/15 border border-emerald-500/35 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/25'
                  : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-xs'
              }`}
              title={
                uiMode === 'basic'
                  ? 'Tự động tạo chân đỡ chỗ nhô ra để mẫu in không bị xệ hoặc đổ'
                  : 'Sinh ngay Tree Support C++ & Mở bảng chỉnh nhanh xem trước trực tiếp ngoài màn hình 3D'
              }
            >
              <IconSupport size={12} className="shrink-0" />
              <span className="whitespace-nowrap">
                {uiMode === 'basic'
                  ? hasSupport && showSupport
                    ? 'Chân Đỡ: BẬT'
                    : 'Bật Chân Đỡ'
                  : hasSupport && showSupport
                  ? 'Tree C++'
                  : 'Sinh Tree'}
              </span>
            </button>
          )}

          {/* Quick AI Consultant Button (Pro mode) */}
          {uiMode === 'pro' && (
            <button
              type="button"
              data-testid="ai-consultant-header-btn"
              onClick={onOpenSupportAIModal}
              aria-label="Mở Chuyên Gia AI Tư Vấn In 3D"
              className="flex items-center gap-1 px-2 py-1.5 rounded-xl text-[11px] font-semibold studio-gold-badge hover:opacity-90 transition-all cursor-pointer shrink-0"
              title="Chuyên Gia AI Tư Vấn In 3D (Tối ưu cấu hình, Chat AI & Chẩn đoán ảnh lỗi)"
            >
              <IconAngle size={12} className="shrink-0" />
              <span className="hidden md:inline whitespace-nowrap">Tư Vấn AI</span>
            </button>
          )}

          {/* Consolidated Studio & AI Tools Menu (Pro mode) */}
          {uiMode === 'pro' && (
            <button
              ref={studioBtnRef}
              type="button"
              data-testid="studio-tools-menu-btn"
              onClick={() => setIsStudioMenuOpen((prev) => !prev)}
              aria-label="Mở bộ công cụ kỹ thuật & AI"
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-medium transition-all cursor-pointer shrink-0 ${
                isStudioMenuOpen
                  ? 'studio-pill-active'
                  : 'studio-card hover:border-[var(--border-strong)] studio-text-primary'
              }`}
              title="Mở bộ công cụ Kiểm định, AI 3D, Bambu CLI, Timelapse, Gemini Key & Báo cáo"
            >
              <IconSliders size={12} className={isStudioMenuOpen ? '' : 'studio-text-gold'} />
              <span className="hidden sm:inline whitespace-nowrap">Công Cụ</span>
              <IconChevronDown
                size={11}
                className={`transition-transform ${isStudioMenuOpen ? 'rotate-180' : ''}`}
              />
            </button>
          )}

          {/* Dark / Light Mode Toggle */}
          {onToggleTheme && (
            <button
              type="button"
              data-testid="theme-toggle-btn"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối'}
              className="p-1.5 sm:p-2 rounded-xl studio-card hover:border-[var(--accent-gold)] transition-all cursor-pointer shrink-0"
              title={
                theme === 'dark'
                  ? 'Chuyển sang giao diện Sáng (Đồng bộ Trang chủ)'
                  : 'Chuyển sang giao diện Tối (Đồng bộ Trang chủ)'
              }
            >
              {theme === 'dark' ? (
                <IconSun size={14} className="studio-text-gold" />
              ) : (
                <IconMoon size={14} className="studio-text-gold" />
              )}
            </button>
          )}

          {/* Unified SSO Account / Login Button */}
          {onOpenAuthModal && (
            <button
              type="button"
              data-testid="laymor-sso-auth-btn"
              onClick={onOpenAuthModal}
              className={`flex items-center gap-1.5 rounded-xl studio-card hover:border-[var(--accent-gold)] transition-all cursor-pointer shrink-0 ${
                currentUser ? 'px-2 py-1' : 'px-2 py-1.5'
              }`}
              title={
                currentUser
                  ? `${currentUser.name} (@${currentUser.username}) — Đã đồng bộ SSO với Trang chủ LAYMOR`
                  : 'Đăng nhập tài khoản LAYMOR (Đồng bộ tự động với Trang chủ)'
              }
            >
              {currentUser ? (
                <>
                  <div className="relative flex items-center justify-center w-5 h-5 rounded-full overflow-hidden border border-[var(--border-hairline)] bg-[var(--bg-elevated)] shrink-0">
                    {currentUser.avatar ? (
                      <img
                        src={currentUser.avatar}
                        alt={currentUser.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <User size={12} className="studio-text-gold" />
                    )}
                    <span className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-500 ring-1 ring-[var(--bg-surface)]" />
                  </div>
                  <span className="hidden 2xl:inline text-[11px] font-bold studio-text-primary max-w-[76px] truncate">
                    {currentUser.username}
                  </span>
                </>
              ) : (
                <>
                  <LogIn size={13} className="studio-text-gold shrink-0" />
                  <span className="hidden 2xl:inline text-[11px] font-bold studio-text-primary whitespace-nowrap">
                    Đăng nhập
                  </span>
                </>
              )}
            </button>
          )}

          {/* Sync to Studio & Order CTA */}
          {onSyncToStudio && (
            <button
              type="button"
              data-testid="sync-to-studio-btn"
              onClick={() => onSyncToStudio(true)}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl studio-gold-badge hover:opacity-90 text-[11px] sm:text-xs font-bold transition-all active:scale-95 cursor-pointer shrink-0"
              title={
                isEmbedded
                  ? 'Áp dụng thông số cắt lớp & mở Đặt In ngay trên 3D Studio'
                  : 'Đồng bộ thông số cắt lớp về 3D Studio & Đặt In Dịch Vụ'
              }
            >
              <IconCheckShield size={13} className="shrink-0" />
              <span className="hidden 2xl:inline whitespace-nowrap">
                {isEmbedded ? 'Áp Dụng & Đặt In' : 'Đặt In Mẫu Này'}
              </span>
              <span className="2xl:hidden whitespace-nowrap">Đặt In</span>
            </button>
          )}

          {/* Primary Export CTA */}
          <button
            type="button"
            onClick={onOpenExportModal}
            className="flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-xl studio-cta-primary text-[11px] sm:text-xs font-bold transition-all active:scale-95 cursor-pointer shrink-0"
            title="Xuất file .3MF (Tùy chọn Kèm / Không kèm Tree Support), .STL hoặc .GCODE thực tế"
          >
            <IconExport size={13} className="shrink-0" />
            <span className="whitespace-nowrap">Xuất File</span>
          </button>
        </div>
      </div>

      {uiMode === 'pro' && studioDropdownPortal}
    </header>
  );
}
