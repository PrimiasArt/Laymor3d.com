import React, { useState, useEffect } from 'react';
import {
  IconSliders,
  IconCube,
  IconSupport,
  IconVelocity,
  IconThermal,
  IconFlow,
  IconLayers,
  IconTerminal,
  IconAngle,
  IconKeyMinimal,
  IconChevronLeft,
  IconChevronRight,
} from '@/components/icons/MinimalIcons';
import {
  ISimulationProfile,
  MaterialType,
  InfillPattern,
  SupportType,
  BrimTypeMode,
  FuzzySkinMode,
  SeamPositionType,
} from '@/types/simulator';
import { PRESET_PROFILES, MATERIAL_PALETTE } from '@/services/presetProfiles';
import { ParamHintTooltip } from './ParamHintTooltip';
import { FilamentColorDropdown } from './FilamentColorDropdown';

interface ProfileSettingsPanelProps {
  profile: ISimulationProfile;
  onChangeProfile: (updated: Partial<ISimulationProfile>) => void;
  onApplyPreset: (presetId: string) => void;
  isOpen: boolean;
  onToggleOpen: () => void;
  onOpenSupportAIModal?: () => void;
  onOpenGeminiKeyModal?: () => void;
  onOpenLocalSlicerModal?: () => void;
  isAdmin?: boolean;
  uiMode?: 'basic' | 'pro';
  onChangeUiMode?: (mode: 'basic' | 'pro') => void;
}

type SettingsTab = 'basic' | 'support' | 'quality' | 'advanced';

export function ProfileSettingsPanel({
  profile,
  onChangeProfile,
  onApplyPreset,
  isOpen,
  onToggleOpen,
  onOpenSupportAIModal,
  onOpenGeminiKeyModal,
  onOpenLocalSlicerModal,
  isAdmin = false,
  uiMode = 'pro',
  onChangeUiMode,
}: ProfileSettingsPanelProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('basic');

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && window.innerWidth < 1024) {
        onToggleOpen();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onToggleOpen]);

  const materials: MaterialType[] = ['PLA', 'PETG', 'ABS', 'TPU', 'PLA-CF', 'ASA', 'PA-CF'];
  const nozzleSizes = [0.2, 0.4, 0.6, 0.8];
  const infillTypes: { id: InfillPattern; label: string }[] = [
    { id: 'gyroid', label: 'Gyroid (Đẳng hướng 3D)' },
    { id: 'grid', label: 'Grid (Lưới trực giao)' },
    { id: 'honeycomb', label: 'Honeycomb (Tổ ong)' },
    { id: 'triangles', label: 'Triangles (Tam giác)' },
    { id: 'concentric', label: 'Concentric (Đồng tâm)' },
    { id: 'cubic', label: 'Cubic (Lập phương 3D)' },
    { id: 'lightning', label: 'Lightning (Tia chớp nhẹ)' },
  ];
  const supportModes: { id: SupportType; label: string }[] = [
    { id: 'none', label: 'Tắt' },
    { id: 'tree', label: 'Tree C++' },
    { id: 'normal', label: 'Normal (Trụ)' },
  ];

  const tabs: { id: SettingsTab; label: string; icon: React.ReactNode }[] = [
    { id: 'basic', label: 'Chất Lượng', icon: <IconSliders size={13} /> },
    { id: 'support', label: 'Cây Đỡ', icon: <IconSupport size={13} /> },
    { id: 'quality', label: 'Độ Bền', icon: <IconCube size={13} /> },
    { id: 'advanced', label: 'Tốc & Nhiệt', icon: <IconVelocity size={13} /> },
  ];

  const quickIntents = [
    {
      id: 'figurine',
      title: 'Tượng Mịn',
      sub: '0.16mm • Tree Organic',
      isMatch:
        profile.layerHeight <= 0.16 &&
        profile.supportMode === 'tree' &&
        (profile.treeStyle || 'organic') === 'organic',
      apply: () =>
        onChangeProfile({
          layerHeight: 0.16,
          wallLoops: 2,
          infillDensity: 15,
          infillType: 'gyroid',
          supportMode: 'tree',
          treeStyle: 'organic',
          supportTopZDistance: 0.2,
          supportAngleThreshold: 30,
          brimEnabled: false,
          brimType: 'none',
          printSpeed: 180,
        }),
    },
    {
      id: 'balanced',
      title: 'Tiêu Chuẩn',
      sub: '0.20mm • Cân bằng',
      isMatch:
        Math.abs(profile.layerHeight - 0.2) < 0.01 &&
        profile.wallLoops <= 3 &&
        profile.infillDensity >= 10 &&
        profile.infillDensity <= 20,
      apply: () =>
        onChangeProfile({
          layerHeight: 0.2,
          wallLoops: 2,
          infillDensity: 15,
          infillType: 'gyroid',
          supportMode: 'tree',
          treeStyle: 'organic',
          supportTopZDistance: 0.2,
          supportAngleThreshold: 30,
          brimEnabled: false,
          brimType: 'none',
          printSpeed: 220,
        }),
    },
    {
      id: 'strong',
      title: 'Chịu Lực',
      sub: '4 Tường • 35% Gyroid',
      isMatch: profile.wallLoops >= 4 && profile.infillDensity >= 30,
      apply: () =>
        onChangeProfile({
          layerHeight: 0.2,
          wallLoops: 4,
          topShellLayers: 5,
          bottomShellLayers: 4,
          infillDensity: 35,
          infillType: 'gyroid',
          supportMode: 'tree',
          treeStyle: 'strong',
          supportAngleThreshold: 30,
          brimEnabled: false,
          brimType: 'none',
          printSpeed: 160,
        }),
    },
  ];

  return (
    <>
      {isOpen && (
        <div
          onClick={onToggleOpen}
          aria-hidden="true"
          className="lg:hidden absolute inset-0 z-30 bg-slate-950/40 backdrop-blur-[2px] studio-backdrop-reveal"
        />
      )}
      <aside
        className={`transition-[width] duration-200 ${
          isOpen
            ? 'absolute inset-y-0 left-0 z-40 w-[min(352px,calc(100vw-16px))] lg:relative lg:inset-auto lg:z-20 lg:w-[328px] xl:w-[352px] lg:shrink-0 h-full studio-drawer-reveal lg:animate-none'
            : 'absolute top-2.5 left-2.5 z-30 w-11 lg:relative lg:top-auto lg:left-auto lg:z-20 lg:w-12 lg:shrink-0 lg:h-full'
        }`}
      >
        {!isOpen ? (
          /* Collapsed Vertical Studio Dock */
          <div className="w-11 lg:w-12 lg:h-full rounded-2xl lg:rounded-none glass-panel lg:border-y-0 lg:border-l-0 lg:border-r py-1.5 lg:py-2 px-1.5 flex flex-col items-center gap-1.5">
            <button
              type="button"
              data-testid="toggle-profile-panel-btn"
              onClick={onToggleOpen}
              aria-label="Mở bảng thông số cắt lớp"
              className="w-9 h-9 lg:w-8 lg:h-8 rounded-xl studio-gold-badge hover:opacity-90 flex items-center justify-center transition-colors cursor-pointer"
              title="Mở bảng thông số in 3D"
            >
              <IconChevronRight size={14} />
            </button>

            {uiMode === 'pro' && (
              <>
                <div className="w-5 h-[1px] bg-[var(--border-hairline)] my-0.5" />

                {tabs.map((t) => {
                  const isActive = activeTab === t.id;
                  return (
                    <button
                      type="button"
                      key={t.id}
                      onClick={() => {
                        setActiveTab(t.id);
                        onToggleOpen();
                      }}
                      aria-label={`Mở tab ${t.label}`}
                      className={`w-8 h-8 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
                        isActive ? 'studio-pill-active' : 'studio-pill-inactive'
                      }`}
                      title={`Mở nhanh: ${t.label}`}
                    >
                      {t.icon}
                    </button>
                  );
                })}
              </>
            )}
          </div>
        ) : (
          <div className="h-full glass-panel lg:rounded-none rounded-r-2xl border-y-0 border-l-0 border-r studio-border overflow-hidden flex flex-col">
            {/* Header / Collapse Toggle */}
            <div className="px-3.5 py-2.5 border-b studio-border flex items-center justify-between bg-[var(--bg-subtle)] shrink-0">
              <div className="flex items-center gap-2.5 overflow-hidden">
                <div className="w-7 h-7 rounded-lg studio-gold-badge flex items-center justify-center shrink-0">
                  <IconSliders size={13} />
                </div>
                <div className="leading-tight min-w-0">
                  <h3 className="text-xs font-bold studio-text-primary tracking-tight truncate">
                    {uiMode === 'basic' ? 'Cấu Hình Nhanh (Cơ Bản)' : 'Thiết Lập Thông Số In'}
                  </h3>
                  <p className="text-[10px] studio-text-secondary font-mono truncate">
                    {uiMode === 'basic'
                      ? `${profile.material} • ${
                          profile.supportMode === 'none' ? 'Không chân đỡ' : 'Có chân đỡ tự động'
                        }`
                      : `${profile.material} • ${profile.nozzleDiameter || 0.4}mm • Lớp ${profile.layerHeight}mm • ${
                          profile.supportMode === 'tree'
                            ? `Tree (${profile.treeStyle || 'organic'})`
                            : profile.supportMode === 'normal'
                            ? 'Support Trụ'
                            : 'Không Support'
                        }`}
                  </p>
                </div>
              </div>

              <button
                type="button"
                data-testid="toggle-profile-panel-btn"
                onClick={onToggleOpen}
                aria-label="Thu gọn bảng thông số"
                className="w-7 h-7 rounded-lg studio-card hover:bg-[var(--bg-hover)] studio-text-secondary hover:studio-text-primary flex items-center justify-center transition-all cursor-pointer shrink-0"
                title="Thu gọn bảng thông số"
              >
                <IconChevronLeft size={13} />
              </button>
            </div>

            {uiMode === 'basic' ? (
              /* Friendly Non-Expert 3-Step Configuration View */
              <div
                data-testid="basic-settings-view"
                className="flex-1 min-h-0 p-3 space-y-3 overflow-y-auto text-xs"
              >
                {/* Step 1: Print Goal */}
                <div className="p-3 rounded-xl studio-card space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold studio-text-primary">
                      1. Chọn Mục Đích In
                    </span>
                    <span className="text-[10px] studio-text-gold font-medium">1-Chạm</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      {
                        id: 'figurine',
                        title: 'Đẹp & Mịn',
                        sub: 'Trưng bày, ít lộ vân',
                        isMatch: quickIntents[0].isMatch,
                        apply: quickIntents[0].apply,
                      },
                      {
                        id: 'balanced',
                        title: 'Tiêu Chuẩn',
                        sub: 'Cân bằng đẹp & nhanh',
                        isMatch: quickIntents[1].isMatch && profile.layerHeight <= 0.22,
                        apply: quickIntents[1].apply,
                      },
                      {
                        id: 'strong',
                        title: 'Siêu Bền',
                        sub: 'Chịu lực, lắp máy',
                        isMatch: quickIntents[2].isMatch,
                        apply: quickIntents[2].apply,
                      },
                      {
                        id: 'draft',
                        title: 'Nhanh Tiết Kiệm',
                        sub: 'Thử mẫu, ít hao nhựa',
                        isMatch: profile.layerHeight >= 0.26,
                        apply: () =>
                          onChangeProfile({
                            layerHeight: 0.28,
                            wallLoops: 2,
                            infillDensity: 10,
                            infillType: 'lightning',
                            supportMode: 'tree',
                            treeStyle: 'organic',
                            supportAngleThreshold: 30,
                            printSpeed: 240,
                          }),
                      },
                    ].map((goal) => (
                      <button
                        type="button"
                        key={goal.id}
                        onClick={goal.apply}
                        className={`p-2 rounded-xl text-left transition-all cursor-pointer ${
                          goal.isMatch
                            ? 'studio-pill-active'
                            : 'studio-card studio-pill-inactive'
                        }`}
                      >
                        <ParamHintTooltip hint={goal.sub} showIcon={false} className="w-full">
                          <span className="text-[11px] font-bold leading-tight">{goal.title}</span>
                        </ParamHintTooltip>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Step 2: Material & Color */}
                <div className="p-3 rounded-xl studio-card space-y-2.5">
                  <div className="flex items-center justify-between">
                    <ParamHintTooltip
                      hint="Chọn loại nhựa in 3D phù hợp mục đích sử dụng và màu sắc hiển thị xem trước trên mô hình."
                      className="text-[11px] font-bold studio-text-primary"
                    >
                      2. Loại Nhựa &amp; Màu Sắc
                    </ParamHintTooltip>
                    <span className="text-[10px] studio-text-secondary font-mono">
                      {profile.material}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      { id: 'PLA' as MaterialType, label: 'PLA Phổ Thông', sub: 'Đẹp mịn, dễ in nhất, phù hợp trưng bày & mô hình.' },
                      { id: 'PETG' as MaterialType, label: 'PETG Dẻo Dai', sub: 'Chịu nước, va đập tốt và bền ngoài trời hơn PLA.' },
                      { id: 'ABS' as MaterialType, label: 'ABS Chịu Nhiệt', sub: 'Cứng cáp, chịu nhiệt cao cho chi tiết kỹ thuật.' },
                      { id: 'TPU' as MaterialType, label: 'TPU Dẻo Cao Su', sub: 'Uốn dẻo đàn hồi chống sốc như cao su.' },
                    ].map((mat) => (
                      <button
                        type="button"
                        key={mat.id}
                        onClick={() => onChangeProfile({ material: mat.id })}
                        className={`p-2 rounded-xl text-left transition-all cursor-pointer ${
                          profile.material === mat.id
                            ? 'studio-pill-active'
                            : 'studio-card studio-pill-inactive'
                        }`}
                      >
                        <ParamHintTooltip hint={mat.sub} showIcon={false} className="w-full">
                          <span className="text-[11px] font-bold leading-tight">{mat.label}</span>
                        </ParamHintTooltip>
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t studio-border">
                    <ParamHintTooltip
                      hint="Click vào ô màu để mở danh sách chọn màu nhựa mô phỏng."
                      className="text-[10px] studio-text-secondary"
                      showIcon={false}
                    >
                      Màu nhựa:
                    </ParamHintTooltip>
                    <FilamentColorDropdown
                      colors={MATERIAL_PALETTE[profile.material] || MATERIAL_PALETTE.PLA}
                      value={profile.materialColor}
                      onChange={(hex) => onChangeProfile({ materialColor: hex })}
                      testId="basic-color-dropdown"
                    />
                  </div>
                </div>

                {/* Step 3: Auto Support Switch */}
                <div className="p-3 rounded-xl studio-card space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <ParamHintTooltip
                        hint="Tự động tạo cây đỡ chống xệ cho các chi tiết nhô ra lơ lửng (khuyên bật)."
                        className="text-[11px] font-bold studio-text-primary"
                      >
                        3. Chân Đỡ Chỗ Nhô Ra
                      </ParamHintTooltip>
                    </div>
                    <button
                      type="button"
                      data-testid="basic-support-toggle-btn"
                      onClick={() =>
                        onChangeProfile(
                          profile.supportMode === 'none'
                            ? { supportMode: 'tree', treeStyle: 'organic' }
                            : { supportMode: 'none' }
                        )
                      }
                      className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer shrink-0 ${
                        profile.supportMode !== 'none'
                          ? 'bg-emerald-500 text-slate-950 shadow-xs'
                          : 'studio-card studio-text-secondary'
                      }`}
                    >
                      {profile.supportMode !== 'none' ? 'ĐANG BẬT' : 'ĐANG TẮT'}
                    </button>
                  </div>
                </div>

                {/* Compact Hover Tip for 360 Control */}
                <div className="flex items-center justify-between px-1">
                  <ParamHintTooltip
                    hint="Nhấn nút tròn 360° ở góc dưới màn hình 3D để mở khóa xoay bàn, di chuyển hoặc xoay mẫu. Khi tắt, màn hình được khóa an toàn để tránh xoay nhầm."
                    className="text-[10px] font-semibold studio-text-secondary"
                  >
                    Mẹo thao tác 360°
                  </ParamHintTooltip>
                </div>

                {/* Upgrade to Pro Mode */}
                {onChangeUiMode && (
                  <button
                    type="button"
                    data-testid="switch-to-pro-btn"
                    onClick={() => onChangeUiMode('pro')}
                    className="w-full py-2.5 px-3 rounded-xl studio-card hover:border-[var(--accent-gold)] text-[11px] font-bold studio-text-primary flex items-center justify-between transition-all cursor-pointer"
                  >
                    <span>Mở Chế Độ Chuyên Gia (Pro)</span>
                    <span className="studio-text-gold">Kỹ Thuật →</span>
                  </button>
                )}
              </div>
            ) : (
              <>
                {/* Clean 4-Tab Bambu-Style Segmented Navigation */}
                <div className="grid grid-cols-4 border-b studio-border bg-[var(--bg-subtle)] p-1.5 gap-1 shrink-0">
                  {tabs.map((t) => {
                    const isActive = activeTab === t.id;
                    return (
                      <button
                        type="button"
                        key={t.id}
                        onClick={() => setActiveTab(t.id)}
                        className={`flex flex-col items-center justify-center gap-1 py-1.5 px-1 rounded-xl text-[11px] transition-all cursor-pointer ${
                          isActive ? 'studio-pill-active' : 'studio-pill-inactive font-medium'
                        }`}
                      >
                        {t.icon}
                        <span className="leading-none whitespace-nowrap">{t.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Scrollable Inspector Body */}
                <div className="flex-1 min-h-0 p-3 space-y-3 overflow-y-auto text-xs">
              {/* ================= TAB 1: CHẤT LƯỢNG & CƠ BẢN ================= */}
              {activeTab === 'basic' && (
                <>
                  {/* 0. 1-Click Quick Intents for Beginners */}
                  <div className="p-2.5 rounded-xl studio-card space-y-2">
                    <div className="flex items-center justify-between">
                      <ParamHintTooltip
                        hint="Áp nhanh bộ thông số chuẩn theo mục đích in chỉ với 1 chạm."
                        className="text-[11px] font-bold studio-text-primary"
                      >
                        Chế độ nhanh (1-Chạm)
                      </ParamHintTooltip>
                      <span className="text-[9px] font-mono studio-text-gold">1-Chạm</span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {quickIntents.map((qi) => (
                        <button
                          key={qi.id}
                          type="button"
                          onClick={qi.apply}
                          className={`py-2 px-1.5 rounded-xl text-center transition-all cursor-pointer ${
                            qi.isMatch
                              ? 'studio-pill-active font-bold'
                              : 'studio-card studio-pill-inactive font-medium'
                          }`}
                        >
                          <ParamHintTooltip hint={qi.sub} showIcon={false} className="justify-center">
                            <span className="text-[11px] leading-tight">{qi.title}</span>
                          </ParamHintTooltip>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 1. System Preset & Nozzle */}
                  <div className="p-3 rounded-xl studio-card space-y-2.5">
                    <div className="flex items-center justify-between">
                      <ParamHintTooltip
                        hint="Bộ thông số chuẩn hóa theo dòng máy Bambu Lab (độ dày lớp, tường, nhiệt độ, tốc độ)."
                        className="text-[11px] font-semibold studio-text-primary"
                      >
                        Hồ sơ máy in
                      </ParamHintTooltip>
                      <span className="text-[9px] font-mono studio-text-gold uppercase">
                        Kim {profile.nozzleDiameter || 0.4}mm
                      </span>
                    </div>
                    <select
                      value={profile.id}
                      onChange={(e) => onApplyPreset(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl glass-input text-xs font-medium cursor-pointer"
                    >
                      {PRESET_PROFILES.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>

                    <div className="pt-2 border-t studio-border flex items-center justify-between gap-2">
                      <ParamHintTooltip
                        hint="Đường kính đầu phun: 0.2mm siêu chi tiết, 0.4mm tiêu chuẩn, 0.6–0.8mm in dày & nhanh."
                        className="text-[10px] studio-text-secondary shrink-0"
                        showIcon={false}
                      >
                        Đường kính kim:
                      </ParamHintTooltip>
                      <div className="grid grid-cols-4 gap-1 flex-1 max-w-[190px]">
                        {nozzleSizes.map((nz) => (
                          <button
                            type="button"
                            key={nz}
                            onClick={() =>
                              onChangeProfile({
                                nozzleDiameter: nz,
                                lineWidth: Number((nz * 1.05).toFixed(2)),
                                outerWallLineWidth: Number(nz.toFixed(2)),
                              })
                            }
                            className={`py-1 rounded-lg text-[10px] font-mono transition-all cursor-pointer ${
                              (profile.nozzleDiameter || 0.4) === nz
                                ? 'studio-pill-active font-bold'
                                : 'studio-card studio-pill-inactive'
                            }`}
                          >
                            {nz.toFixed(1)}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* 2. Filament Material & Compact Color Dropdown */}
                  <div className="p-3 rounded-xl studio-card space-y-2.5">
                    <label className="text-[11px] font-semibold studio-text-primary flex items-center justify-between">
                      <ParamHintTooltip hint="Loại nhựa in 3D quyết định nhiệt độ đầu phun, bàn nhiệt, mật độ nhựa và độ bền cơ học.">
                        Vật liệu nhựa (Filament)
                      </ParamHintTooltip>
                      <span className="text-[10px] font-mono studio-text-secondary">
                        {profile.nozzleTemp}°C / {profile.bedTemp}°C
                      </span>
                    </label>

                    <div className="grid grid-cols-4 gap-1">
                      {materials.map((m) => (
                        <button
                          type="button"
                          key={m}
                          onClick={() => onChangeProfile({ material: m })}
                          className={`py-1.5 px-1 rounded-lg text-[10px] transition-all cursor-pointer ${
                            profile.material === m
                              ? 'studio-pill-active font-bold'
                              : 'studio-card studio-pill-inactive font-medium'
                          }`}
                        >
                          {m}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center justify-between pt-1.5 border-t studio-border">
                      <ParamHintTooltip
                        hint="Click vào ô màu để sổ ra danh sách màu nhựa có sẵn cho loại vật liệu đang chọn."
                        className="text-[10px] studio-text-secondary"
                        showIcon={false}
                      >
                        Màu nhựa:
                      </ParamHintTooltip>
                      <FilamentColorDropdown
                        colors={MATERIAL_PALETTE[profile.material] || MATERIAL_PALETTE.PLA}
                        value={profile.materialColor}
                        onChange={(hex) => onChangeProfile({ materialColor: hex })}
                        testId="pro-color-dropdown"
                      />
                    </div>
                  </div>

                  {/* 3. Layer Height */}
                  <div className="p-3 rounded-xl studio-card space-y-2">
                    <div className="flex justify-between items-center text-[11px]">
                      <span className="studio-text-primary flex items-center gap-1.5 font-semibold">
                        <IconLayers size={12} className="studio-text-gold" />
                        <ParamHintTooltip hint="Chiều cao mỗi lớp nhựa: 0.08–0.12mm siêu mịn ít lộ vân, 0.20mm chuẩn cân bằng, 0.28–0.32mm in nhanh.">
                          Độ dày lớp (Layer)
                        </ParamHintTooltip>
                      </span>
                      <span className="font-mono font-semibold text-[11px] px-2 py-0.5 rounded studio-gold-badge">
                        {profile.layerHeight.toFixed(2)} mm
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0.08"
                      max="0.32"
                      step="0.02"
                      value={profile.layerHeight}
                      onChange={(e) => onChangeProfile({ layerHeight: Number(e.target.value) })}
                      className="w-full cursor-pointer"
                    />
                    <div className="flex justify-between text-[9px] studio-text-muted font-mono">
                      <span>0.08 mm</span>
                      <span>0.20 mm</span>
                      <span>0.32 mm</span>
                    </div>
                  </div>

                  {/* 4. Sparse Infill */}
                  <div className="p-3 rounded-xl studio-card space-y-2">
                    <div className="flex justify-between items-center text-[11px]">
                      <ParamHintTooltip
                        hint="Tỷ lệ nhựa đan ruột bên trong mô hình: 10–15% tiết kiệm cho đồ trưng bày, 25–40% cho chi tiết chịu lực."
                        className="studio-text-primary font-semibold"
                      >
                        Mật độ ruột (Infill)
                      </ParamHintTooltip>
                      <span className="font-mono font-semibold text-[11px] px-2 py-0.5 rounded studio-gold-badge">
                        {profile.infillDensity}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      step="5"
                      value={profile.infillDensity}
                      onChange={(e) => onChangeProfile({ infillDensity: Number(e.target.value) })}
                      className="w-full cursor-pointer"
                    />
                    <select
                      value={profile.infillType}
                      onChange={(e) => onChangeProfile({ infillType: e.target.value as InfillPattern })}
                      className="w-full px-2.5 py-1.5 rounded-lg glass-input text-xs font-medium cursor-pointer"
                    >
                      {infillTypes.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* 5. Quick Support Summary & Shortcut */}
                  <div className="p-3 rounded-xl studio-card space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold studio-text-primary flex items-center gap-1.5">
                        <IconSupport size={12} className="text-emerald-500" />
                        <ParamHintTooltip hint="Hệ thống cây đỡ nâng đỡ các phần nhô ra (Overhang). Tree C++ tạo cành hữu cơ né mẫu và tiết kiệm nhựa.">
                          Cây Đỡ (Support)
                        </ParamHintTooltip>
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveTab('support')}
                        className="text-[10px] studio-text-gold hover:underline cursor-pointer font-semibold"
                      >
                        Tùy chỉnh sâu →
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      {supportModes.map((sm) => (
                        <button
                          type="button"
                          key={sm.id}
                          onClick={() => onChangeProfile({ supportMode: sm.id })}
                          className={`py-1.5 px-2 rounded-lg text-[11px] transition-all cursor-pointer ${
                            profile.supportMode === sm.id
                              ? 'studio-pill-active'
                              : 'studio-card studio-pill-inactive font-medium'
                          }`}
                        >
                          {sm.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {/* ================= TAB 2: CÂY ĐỠ (ORCA C++ TREE SUPPORT & BRIM) ================= */}
              {activeTab === 'support' && (
                <div className="space-y-3">
                  {/* OrcaSlicer C++ WASM Engine Card */}
                  <div className="p-3 rounded-xl glass-panel-accent space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold studio-text-primary flex items-center gap-1.5">
                        <IconSupport size={13} className="text-emerald-500" />
                        <ParamHintTooltip hint="Nhánh rỗng tự động uốn vòng né vỏ mẫu (0.00mm xuyên mẫu), có lớp đệm đỉnh Interface giúp bóc tách sạch sẽ không để lại sẹo.">
                          Tree Support Hữu Cơ C++
                        </ParamHintTooltip>
                      </span>
                      <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 font-bold">
                        {isAdmin ? 'ORCA WASM' : 'AUTO 3D'}
                      </span>
                    </div>
                    <div className={`grid ${onOpenLocalSlicerModal ? 'grid-cols-2' : 'grid-cols-1'} gap-1.5 pt-0.5`}>
                      {onOpenSupportAIModal && (
                        <button
                          type="button"
                          onClick={onOpenSupportAIModal}
                          className="py-1.5 px-2 rounded-lg studio-cta-primary font-semibold text-[10px] transition-all cursor-pointer flex items-center justify-center gap-1.5"
                        >
                          <IconAngle size={11} />
                          <span>AI Tối Ưu Góc Đặt</span>
                        </button>
                      )}
                      {onOpenLocalSlicerModal && (
                        <button
                          type="button"
                          onClick={onOpenLocalSlicerModal}
                          className="py-1.5 px-2 rounded-lg studio-card hover:bg-[var(--bg-hover)] studio-text-primary font-medium text-[10px] transition-all cursor-pointer flex items-center justify-center gap-1.5"
                        >
                          <IconTerminal size={11} className="studio-text-gold" />
                          <span>Nạp .gcode.3mf</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* 1. Support Mode Selection */}
                  <div className="p-3 rounded-xl studio-card space-y-2">
                    <label className="text-[11px] font-semibold studio-text-primary">
                      <ParamHintTooltip hint="Chọn kiểu cây đỡ: Tree Hữu Cơ uốn cành tiết kiệm nhựa, dễ bóc; Trụ Lưới (Normal) vững chắc cho đáy phẳng lớn.">
                        Loại cấu trúc đỡ
                      </ParamHintTooltip>
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['none', 'tree', 'normal'] as const).map((mode) => (
                        <button
                          type="button"
                          key={mode}
                          onClick={() => onChangeProfile({ supportMode: mode })}
                          className={`py-1.5 px-1 rounded-lg text-[11px] transition-all cursor-pointer text-center ${
                            profile.supportMode === mode
                              ? 'studio-pill-active'
                              : 'studio-card studio-pill-inactive font-medium'
                          }`}
                        >
                          {mode === 'none' ? 'Tắt' : mode === 'tree' ? 'Tree Hữu Cơ' : 'Trụ Lưới'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 2. Visual Tree Style Cards */}
                  {profile.supportMode === 'tree' && (
                    <div className="p-3 rounded-xl studio-card space-y-2">
                      <label className="text-[11px] font-semibold studio-text-primary">
                        <ParamHintTooltip hint="Chọn hình dáng nhánh cây đỡ phù hợp trọng lượng và độ phức tạp của mô hình.">
                          Kiểu nhánh Tree Support
                        </ParamHintTooltip>
                      </label>
                      <div className="grid grid-cols-2 gap-1.5">
                        {[
                          {
                            id: 'organic',
                            name: 'Organic',
                            desc: 'Thân rỗng mượt, uốn vòng né vỏ mẫu tối ưu cho tượng & figurine.',
                          },
                          {
                            id: 'slim',
                            name: 'Slim',
                            desc: 'Nhánh mảnh gọn, tiết kiệm nhựa và rút ngắn thời gian in nhất.',
                          },
                          {
                            id: 'strong',
                            name: 'Strong',
                            desc: 'Thân dày chịu lực tốt, chống rung lắc cho mô hình lớn và nặng.',
                          },
                          {
                            id: 'hybrid',
                            name: 'Hybrid',
                            desc: 'Kết hợp cành cây bên ngoài với trụ thẳng cho mặt đáy phẳng lớn.',
                          },
                        ].map((st) => {
                          const isSelected = (profile.treeStyle || 'organic') === st.id;
                          return (
                            <button
                              type="button"
                              key={st.id}
                              onClick={() => onChangeProfile({ treeStyle: st.id as any })}
                              className={`p-2 rounded-xl text-left transition-all cursor-pointer ${
                                isSelected
                                  ? 'studio-pill-active font-bold'
                                  : 'studio-card studio-pill-inactive'
                              }`}
                            >
                              <ParamHintTooltip hint={st.desc} showIcon={false} className="w-full justify-between">
                                <span className="text-[11px] font-bold flex items-center justify-between w-full">
                                  <span>{st.name}</span>
                                  {isSelected && (
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                                  )}
                                </span>
                              </ParamHintTooltip>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* 3. Overhang Threshold, Z-Gap & Branch Geometry */}
                  {profile.supportMode !== 'none' && (
                    <div className="p-3 rounded-xl studio-card space-y-3">
                      <div className="space-y-1.5">
                        <div className="flex justify-between items-center text-[11px]">
                          <ParamHintTooltip
                            hint="Góc nghiêng tối thiểu so với mặt phẳng ngang sẽ được tạo cây đỡ. 30° là mức chuẩn Bambu; tăng lên sẽ đỡ kỹ hơn."
                            className="studio-text-primary font-semibold"
                          >
                            Góc nghiêng cần đỡ
                          </ParamHintTooltip>
                          <span className="font-mono font-semibold px-2 py-0.5 rounded studio-gold-badge">
                            {profile.supportAngleThreshold ?? 30}°
                          </span>
                        </div>
                        <input
                          type="range"
                          min="10"
                          max="55"
                          step="5"
                          value={profile.supportAngleThreshold ?? 30}
                          onChange={(e) =>
                            onChangeProfile({ supportAngleThreshold: Number(e.target.value) })
                          }
                          className="w-full cursor-pointer"
                        />
                        <div className="flex justify-between text-[9px] studio-text-muted font-mono">
                          <span>10°</span>
                          <span>30°</span>
                          <span>55°</span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-2 border-t studio-border">
                        <div className="space-y-1">
                          <ParamHintTooltip
                            hint="Khoảng hở dọc giữa đỉnh cây đỡ và bề mặt mẫu (Top Z Distance). Lớn hơn dễ bóc nhưng mặt đáy hơi xệ; chuẩn 0.20mm."
                            className="text-[10px] studio-text-secondary"
                            showIcon={false}
                          >
                            Khe hở đỉnh (Top Z)
                          </ParamHintTooltip>
                          <input
                            type="number"
                            step="0.02"
                            min="0.08"
                            max="0.40"
                            value={profile.supportTopZDistance ?? 0.2}
                            onChange={(e) =>
                              onChangeProfile({ supportTopZDistance: Number(e.target.value) })
                            }
                            className="w-full px-2 py-1.5 rounded-lg glass-input text-xs font-mono font-semibold"
                          />
                        </div>
                        <div className="space-y-1">
                          <ParamHintTooltip
                            hint="Khoảng hở dọc giữa chân cây đỡ và bề mặt mẫu phía dưới (Bottom Z Distance) khi nhánh mọc trên mô hình."
                            className="text-[10px] studio-text-secondary"
                            showIcon={false}
                          >
                            Khe hở đáy (Bot Z)
                          </ParamHintTooltip>
                          <input
                            type="number"
                            step="0.02"
                            min="0.08"
                            max="0.40"
                            value={profile.supportBottomZDistance ?? 0.2}
                            onChange={(e) =>
                              onChangeProfile({ supportBottomZDistance: Number(e.target.value) })
                            }
                            className="w-full px-2 py-1.5 rounded-lg glass-input text-xs font-mono font-semibold"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 pt-2 border-t studio-border">
                        <div className="space-y-1">
                          <ParamHintTooltip
                            hint="Đường kính cơ sở của nhánh Tree Support (mm). Tăng để thân cây chắc hơn với mẫu cao."
                            className="text-[10px] studio-text-secondary"
                            showIcon={false}
                          >
                            ĐK Nhánh
                          </ParamHintTooltip>
                          <input
                            type="number"
                            step="0.2"
                            min="1.0"
                            max="5.0"
                            value={profile.supportBranchDiameter ?? 2.2}
                            onChange={(e) =>
                              onChangeProfile({ supportBranchDiameter: Number(e.target.value) })
                            }
                            className="w-full px-2 py-1.5 rounded-lg glass-input text-xs font-mono font-semibold"
                          />
                        </div>
                        <div className="space-y-1">
                          <ParamHintTooltip
                            hint="Góc vươn tối đa của nhánh cây (độ). Góc lớn giúp cành vươn xa để né thân mẫu."
                            className="text-[10px] studio-text-secondary"
                            showIcon={false}
                          >
                            Góc Nhánh
                          </ParamHintTooltip>
                          <input
                            type="number"
                            step="5"
                            min="25"
                            max="65"
                            value={profile.supportBranchAngle ?? 45}
                            onChange={(e) =>
                              onChangeProfile({ supportBranchAngle: Number(e.target.value) })
                            }
                            className="w-full px-2 py-1.5 rounded-lg glass-input text-xs font-mono font-semibold"
                          />
                        </div>
                        <div className="space-y-1">
                          <ParamHintTooltip
                            hint="Số lớp đệm tiếp xúc (Support Interface Layers) tạo mặt phẳng mịn giúp dễ bóc cây đỡ."
                            className="text-[10px] studio-text-secondary"
                            showIcon={false}
                          >
                            Đệm Đỉnh
                          </ParamHintTooltip>
                          <input
                            type="number"
                            min="0"
                            max="5"
                            value={profile.supportInterfaceLayers ?? 2}
                            onChange={(e) =>
                              onChangeProfile({ supportInterfaceLayers: Number(e.target.value) })
                            }
                            className="w-full px-2 py-1.5 rounded-lg glass-input text-xs font-mono font-semibold"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-2 border-t studio-border">
                        <div className="space-y-1">
                          <ParamHintTooltip
                            hint="Khoảng cách an toàn theo phương ngang XY giữa cây đỡ và thành mẫu để tránh dính liền."
                            className="text-[10px] studio-text-secondary"
                            showIcon={false}
                          >
                            Khe XY (mm)
                          </ParamHintTooltip>
                          <input
                            type="number"
                            step="0.05"
                            min="0.15"
                            max="1.2"
                            value={profile.supportXyDistanceMm ?? 0.35}
                            onChange={(e) =>
                              onChangeProfile({ supportXyDistanceMm: Number(e.target.value) })
                            }
                            className="w-full px-2 py-1.5 rounded-lg glass-input text-xs font-mono font-semibold"
                          />
                        </div>
                        <div className="space-y-1">
                          <ParamHintTooltip
                            hint="Mở rộng hoặc thu hẹp vùng phủ cây đỡ theo phương ngang (mm) xung quanh vùng overhang."
                            className="text-[10px] studio-text-secondary"
                            showIcon={false}
                          >
                            Mở rộng vùng đỡ
                          </ParamHintTooltip>
                          <input
                            type="number"
                            step="0.2"
                            min="-1.0"
                            max="2.5"
                            value={profile.supportExpansionMm ?? 0}
                            onChange={(e) =>
                              onChangeProfile({ supportExpansionMm: Number(e.target.value) })
                            }
                            className="w-full px-2 py-1.5 rounded-lg glass-input text-xs font-mono font-semibold"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <ParamHintTooltip
                            hint="Mật độ cành nhỏ chia nhánh tại vùng đầu tiếp xúc mặt mẫu (%)."
                            className="text-[10px] studio-text-secondary"
                            showIcon={false}
                          >
                            Mật độ đỉnh (%)
                          </ParamHintTooltip>
                          <input
                            type="number"
                            step="5"
                            min="10"
                            max="100"
                            value={profile.treeTopRatePercent ?? 30}
                            onChange={(e) =>
                              onChangeProfile({ treeTopRatePercent: Number(e.target.value) })
                            }
                            className="w-full px-2 py-1.5 rounded-lg glass-input text-xs font-mono font-semibold"
                          />
                        </div>
                        <div className="space-y-1">
                          <ParamHintTooltip
                            hint="Khoảng cách giữa các đường nét trên lớp đệm đỉnh (mm). Nhỏ hơn đỡ mịn hơn; chuẩn 0.4–0.5mm."
                            className="text-[10px] studio-text-secondary"
                            showIcon={false}
                          >
                            Khoảng cách đệm
                          </ParamHintTooltip>
                          <input
                            type="number"
                            step="0.1"
                            min="0"
                            max="1.0"
                            value={profile.supportInterfaceSpacingMm ?? 0.4}
                            onChange={(e) =>
                              onChangeProfile({ supportInterfaceSpacingMm: Number(e.target.value) })
                            }
                            className="w-full px-2 py-1.5 rounded-lg glass-input text-xs font-mono font-semibold"
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t studio-border">
                        <ParamHintTooltip
                          hint="Chỉ cho phép cây đỡ mọc từ mặt bàn in lên, tránh để lại vết sẹo trên bề mặt mô hình."
                          className="text-[11px] studio-text-primary font-medium"
                        >
                          Chỉ mọc từ mặt bàn in
                        </ParamHintTooltip>
                        <input
                          type="checkbox"
                          checked={profile.supportOnBuildPlateOnly !== false}
                          onChange={(e) =>
                            onChangeProfile({ supportOnBuildPlateOnly: e.target.checked })
                          }
                          className="w-4 h-4 accent-[var(--accent-gold)] rounded cursor-pointer"
                        />
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t studio-border">
                        <ParamHintTooltip
                          hint="Giảm độ phân giải xem trước cho mẫu siêu cao để cắt lớp nhanh hơn. Tắt mặc định để giữ nguyên 100% chiều cao lớp thực."
                          className="text-[11px] studio-text-primary font-medium"
                        >
                          Xem nhanh mẫu siêu cao
                        </ParamHintTooltip>
                        <input
                          type="checkbox"
                          checked={Boolean(profile.fastPreviewMode)}
                          onChange={(e) =>
                            onChangeProfile({ fastPreviewMode: e.target.checked })
                          }
                          className="w-4 h-4 accent-[var(--accent-gold)] rounded cursor-pointer"
                        />
                      </div>
                    </div>
                  )}

                  {/* 4. Bed Adhesion (Brim & Raft) */}
                  <div className="p-3 rounded-xl studio-card space-y-2.5">
                    <div className="flex items-center justify-between">
                      <ParamHintTooltip
                        hint="Vành nhựa bám mở rộng quanh chân mẫu giúp chống cong vênh, chống bong đáy khi in mẫu cao hoặc đáy nhỏ."
                        className="text-[11px] font-semibold studio-text-primary"
                      >
                        Vành Bám Bàn (Brim &amp; Raft)
                      </ParamHintTooltip>
                    </div>
                    <select
                      value={profile.brimEnabled ? profile.brimType || 'outer_only' : 'none'}
                      onChange={(e) => {
                        const val = e.target.value as BrimTypeMode;
                        onChangeProfile({
                          brimType: val,
                          brimEnabled: val !== 'none',
                          brimWidthMm:
                            val !== 'none' && !profile.brimWidthMm ? 5 : profile.brimWidthMm,
                        });
                      }}
                      className="w-full px-3 py-1.5 rounded-lg glass-input text-xs font-medium cursor-pointer"
                    >
                      <option value="none">Không dùng vành Brim</option>
                      <option value="outer_only">Vành bao ngoài (Outer Brim)</option>
                      <option value="inner_only">Vành lòng trong (Inner Brim)</option>
                      <option value="outer_and_inner">Cả trong &amp; ngoài</option>
                      <option value="mouse_ears">Tai chuột 4 góc (Mouse Ears)</option>
                    </select>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div className="space-y-1">
                        <span className="text-[10px] studio-text-secondary">Rộng Brim (mm)</span>
                        <input
                          type="number"
                          min="0"
                          max="15"
                          value={profile.brimWidthMm}
                          onChange={(e) => {
                            const w = Number(e.target.value);
                            onChangeProfile({ brimWidthMm: w, brimEnabled: w > 0 });
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg glass-input text-xs font-mono font-semibold"
                        />
                      </div>
                      <div className="space-y-1">
                        <span className="text-[10px] studio-text-secondary">Đế Raft (Lớp)</span>
                        <input
                          type="number"
                          min="0"
                          max="5"
                          value={profile.raftLayers ?? 0}
                          onChange={(e) => onChangeProfile({ raftLayers: Number(e.target.value) })}
                          className="w-full px-2.5 py-1.5 rounded-lg glass-input text-xs font-mono font-semibold"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* ================= TAB 3: ĐỘ BỀN, VÁCH TƯỜNG & BỀ MẶT ================= */}
              {activeTab === 'quality' && (
                <div className="space-y-3">
                  {/* Wall Loops */}
                  <div className="p-3 rounded-xl studio-card space-y-2">
                    <div className="flex justify-between items-center text-[11px]">
                      <ParamHintTooltip
                        hint="Số lớp vỏ bao quanh chu vi mẫu. Tăng số vòng tường giúp chi tiết cứng cáp và chịu lực hơn nhiều so với chỉ tăng Infill."
                        className="studio-text-primary font-semibold"
                      >
                        Số vòng tường (Wall Loops)
                      </ParamHintTooltip>
                      <span className="font-mono font-semibold px-2 py-0.5 rounded studio-gold-badge">
                        {profile.wallLoops} vòng
                      </span>
                    </div>
                    <input
                      type="range"
                      min="1"
                      max="8"
                      step="1"
                      value={profile.wallLoops}
                      onChange={(e) => onChangeProfile({ wallLoops: Number(e.target.value) })}
                      className="w-full cursor-pointer"
                    />
                  </div>

                  {/* Line Width */}
                  <div className="grid grid-cols-2 gap-2">
                    <div className="p-2.5 rounded-xl studio-card space-y-1">
                      <ParamHintTooltip
                        hint="Độ rộng đường nhựa đùn tiêu chuẩn (mm), thường bằng 105% đường kính đầu phun."
                        className="text-[10px] studio-text-secondary"
                        showIcon={false}
                      >
                        Bề rộng nét (mm)
                      </ParamHintTooltip>
                      <input
                        type="number"
                        step="0.02"
                        min="0.20"
                        max="0.90"
                        value={profile.lineWidth || 0.42}
                        onChange={(e) => onChangeProfile({ lineWidth: Number(e.target.value) })}
                        className="w-full px-2 py-1.5 rounded-lg glass-input text-xs font-mono font-semibold"
                      />
                    </div>
                    <div className="p-2.5 rounded-xl studio-card space-y-1">
                      <ParamHintTooltip
                        hint="Độ rộng đường nhựa lớp vỏ ngoài cùng, ảnh hưởng trực tiếp độ sắc nét chi tiết bề mặt."
                        className="text-[10px] studio-text-secondary"
                        showIcon={false}
                      >
                        Nét vỏ ngoài (mm)
                      </ParamHintTooltip>
                      <input
                        type="number"
                        step="0.02"
                        min="0.20"
                        max="0.85"
                        value={profile.outerWallLineWidth || 0.42}
                        onChange={(e) =>
                          onChangeProfile({ outerWallLineWidth: Number(e.target.value) })
                        }
                        className="w-full px-2 py-1.5 rounded-lg glass-input text-xs font-mono font-semibold"
                      />
                    </div>
                  </div>

                  {/* Top / Bottom Shell Layers */}
                  <div className="grid grid-cols-3 gap-2">
                    <div className="p-2.5 rounded-xl studio-card space-y-1">
                      <ParamHintTooltip
                        hint="Số lớp nhựa đặc đóng kín mặt đỉnh mẫu, giúp mặt trên phẳng mịn không bị lõm (pillowing)."
                        className="text-[10px] studio-text-secondary"
                        showIcon={false}
                      >
                        Lớp Nóc
                      </ParamHintTooltip>
                      <input
                        type="number"
                        min="1"
                        max="10"
                        value={profile.topShellLayers ?? 4}
                        onChange={(e) => onChangeProfile({ topShellLayers: Number(e.target.value) })}
                        className="w-full px-2 py-1.5 rounded-lg glass-input text-xs font-mono font-semibold"
                      />
                    </div>
                    <div className="p-2.5 rounded-xl studio-card space-y-1">
                      <ParamHintTooltip
                        hint="Số lớp nhựa đặc ở đáy mẫu tiếp xúc bàn in."
                        className="text-[10px] studio-text-secondary"
                        showIcon={false}
                      >
                        Lớp Đáy
                      </ParamHintTooltip>
                      <input
                        type="number"
                        min="1"
                        max="10"
                        value={profile.bottomShellLayers ?? 3}
                        onChange={(e) =>
                          onChangeProfile({ bottomShellLayers: Number(e.target.value) })
                        }
                        className="w-full px-2 py-1.5 rounded-lg glass-input text-xs font-mono font-semibold"
                      />
                    </div>
                    <div className="p-2.5 rounded-xl studio-card space-y-1">
                      <ParamHintTooltip
                        hint="Độ ăn khớp giữa lưới ruột Infill và tường trong (%), giúp liên kết khối chắc chắn."
                        className="text-[10px] studio-text-secondary"
                        showIcon={false}
                      >
                        Overlap %
                      </ParamHintTooltip>
                      <input
                        type="number"
                        min="5"
                        max="35"
                        value={profile.infillOverlapPercent ?? 15}
                        onChange={(e) =>
                          onChangeProfile({ infillOverlapPercent: Number(e.target.value) })
                        }
                        className="w-full px-2 py-1.5 rounded-lg glass-input text-xs font-mono font-semibold"
                      />
                    </div>
                  </div>

                  {/* Z-Seam */}
                  <div className="p-3 rounded-xl studio-card space-y-1.5">
                    <div className="flex items-center justify-between">
                      <ParamHintTooltip
                        hint="Điểm bắt đầu/kết thúc mỗi vòng lớp (Z-Seam). Chọn Aligned để giấu khéo vào các góc khuất."
                        className="text-[11px] font-semibold studio-text-primary"
                      >
                        Vị trí đường nối Z-Seam
                      </ParamHintTooltip>
                    </div>
                    <select
                      value={profile.seamPosition || 'aligned'}
                      onChange={(e) =>
                        onChangeProfile({ seamPosition: e.target.value as SeamPositionType })
                      }
                      className="w-full px-3 py-1.5 rounded-lg glass-input text-xs font-medium cursor-pointer"
                    >
                      <option value="aligned">Aligned (Giấu góc cạnh)</option>
                      <option value="nearest">Nearest (Gần nhất)</option>
                      <option value="back">Back (Mặt lưng sau)</option>
                      <option value="random">Random (Ngẫu nhiên)</option>
                    </select>
                  </div>

                  {/* Ironing & Fuzzy Skin */}
                  <div className="p-3 rounded-xl studio-card space-y-2.5">
                    <div className="flex items-center justify-between">
                      <ParamHintTooltip
                        hint="Đầu phun đi lượt là mịn với lượng nhựa nhỏ trên các mặt phẳng nằm ngang trên cùng để bề mặt bóng phẳng."
                        className="text-[11px] font-semibold studio-text-primary"
                      >
                        Là mịn mặt đỉnh (Ironing)
                      </ParamHintTooltip>
                      <input
                        type="checkbox"
                        checked={Boolean(profile.ironingEnabled)}
                        onChange={(e) => onChangeProfile({ ironingEnabled: e.target.checked })}
                        className="w-4 h-4 accent-[var(--accent-gold)] rounded cursor-pointer"
                      />
                    </div>

                    <div className="pt-2 border-t studio-border space-y-2">
                      <div className="flex items-center justify-between">
                        <ParamHintTooltip
                          hint="Tạo hiệu ứng bề mặt sần nhám nghệ thuật giúp che vết vân lớp và tăng độ bám tay."
                          className="text-[11px] font-semibold studio-text-primary"
                        >
                          Tạo nhám vỏ (Fuzzy Skin)
                        </ParamHintTooltip>
                        <span className="text-[10px] font-mono studio-text-gold">
                          {profile.fuzzySkin || 'none'}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            { id: 'none', label: 'Tắt (Mịn)' },
                            { id: 'outside', label: 'Vỏ Ngoài' },
                            { id: 'all', label: 'Toàn Bộ' },
                          ] as { id: FuzzySkinMode; label: string }[]
                        ).map((fz) => (
                          <button
                            type="button"
                            key={fz.id}
                            onClick={() => onChangeProfile({ fuzzySkin: fz.id })}
                            className={`py-1.5 px-2 rounded-lg text-[10px] transition-all cursor-pointer ${
                              (profile.fuzzySkin || 'none') === fz.id
                                ? 'studio-pill-active font-bold'
                                : 'studio-card studio-pill-inactive'
                            }`}
                          >
                            {fz.label}
                          </button>
                        ))}
                      </div>

                      {profile.fuzzySkin && profile.fuzzySkin !== 'none' && (
                        <div className="space-y-1 pt-1">
                          <div className="flex justify-between text-[10px]">
                            <span className="studio-text-secondary">Biên độ hạt nhám:</span>
                            <span className="font-mono studio-text-gold">
                              {(profile.fuzzySkinThickness || 0.3).toFixed(2)} mm
                            </span>
                          </div>
                          <input
                            type="range"
                            min="0.10"
                            max="0.60"
                            step="0.05"
                            value={profile.fuzzySkinThickness || 0.3}
                            onChange={(e) =>
                              onChangeProfile({ fuzzySkinThickness: Number(e.target.value) })
                            }
                            className="w-full cursor-pointer"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* ================= TAB 4: TỐC ĐỘ, NHIỆT ĐỘ & ĐÙN NHỰA ================= */}
              {activeTab === 'advanced' && (
                <div className="space-y-3">
                  {/* Speed Group */}
                  <div className="p-3 rounded-xl studio-card space-y-2.5">
                    <div className="flex justify-between items-center text-[11px]">
                      <span className="studio-text-primary font-semibold flex items-center gap-1.5">
                        <IconVelocity size={12} className="studio-text-gold" />
                        <ParamHintTooltip hint="Tốc độ di chuyển đầu phun khi in (mm/s). Giảm tốc độ giúp bề mặt bóng đẹp và ít rung sọc hơn.">
                          Tốc độ in chuẩn
                        </ParamHintTooltip>
                      </span>
                      <span className="font-mono font-semibold px-2 py-0.5 rounded studio-gold-badge">
                        {profile.printSpeed} mm/s
                      </span>
                    </div>
                    <input
                      type="range"
                      min="30"
                      max="450"
                      step="10"
                      value={profile.printSpeed}
                      onChange={(e) => onChangeProfile({ printSpeed: Number(e.target.value) })}
                      className="w-full cursor-pointer"
                    />

                    <div className="grid grid-cols-2 gap-2 pt-1.5 border-t studio-border">
                      <div className="space-y-1">
                        <ParamHintTooltip
                          hint="Tốc độ in lớp tường ngoài cùng. Chậm hơn tốc độ chung để vỏ ngoài bóng đều và chính xác kích thước."
                          className="text-[10px] studio-text-secondary"
                          showIcon={false}
                        >
                          Tường ngoài (mm/s)
                        </ParamHintTooltip>
                        <input
                          type="number"
                          value={profile.outerWallSpeed || Math.round(profile.printSpeed * 0.6)}
                          onChange={(e) =>
                            onChangeProfile({ outerWallSpeed: Number(e.target.value) })
                          }
                          className="w-full px-2 py-1.5 rounded-lg glass-input text-xs font-mono font-semibold"
                        />
                      </div>
                      <div className="space-y-1">
                        <ParamHintTooltip
                          hint="Tốc độ di chuyển đầu phun giữa các vùng khi không đùn nhựa (Travel Speed)."
                          className="text-[10px] studio-text-secondary"
                          showIcon={false}
                        >
                          Chạy không tải
                        </ParamHintTooltip>
                        <input
                          type="number"
                          value={profile.travelSpeed || 500}
                          onChange={(e) => onChangeProfile({ travelSpeed: Number(e.target.value) })}
                          className="w-full px-2 py-1.5 rounded-lg glass-input text-xs font-mono font-semibold"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Thermal & Cooling Group */}
                  <div className="p-3 rounded-xl studio-card space-y-2.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold studio-text-primary">
                      <IconThermal size={12} className="studio-text-gold" />
                      <ParamHintTooltip hint="Thiết lập nhiệt độ nóng chảy nhựa và làm mát từng lớp để chống cong vênh, chảy xệ.">
                        Nhiệt độ &amp; Làm mát
                      </ParamHintTooltip>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <ParamHintTooltip
                          hint="Nhiệt độ đầu phun (°C): PLA ~210–220°C, PETG ~245–255°C, ABS ~260–270°C."
                          className="text-[10px] studio-text-secondary"
                          showIcon={false}
                        >
                          Đầu phun (°C)
                        </ParamHintTooltip>
                        <input
                          type="number"
                          step="5"
                          min="180"
                          max="310"
                          value={profile.nozzleTemp}
                          onChange={(e) => onChangeProfile({ nozzleTemp: Number(e.target.value) })}
                          className="w-full px-2 py-1.5 rounded-lg glass-input text-xs font-mono font-semibold"
                        />
                      </div>
                      <div className="space-y-1">
                        <ParamHintTooltip
                          hint="Nhiệt độ bàn nhiệt giúp lớp đầu tiên bám chắc: PLA ~55°C, PETG ~70°C, ABS ~95–100°C."
                          className="text-[10px] studio-text-secondary"
                          showIcon={false}
                        >
                          Bàn nhiệt (°C)
                        </ParamHintTooltip>
                        <input
                          type="number"
                          step="5"
                          min="30"
                          max="120"
                          value={profile.bedTemp}
                          onChange={(e) => onChangeProfile({ bedTemp: Number(e.target.value) })}
                          className="w-full px-2 py-1.5 rounded-lg glass-input text-xs font-mono font-semibold"
                        />
                      </div>
                    </div>

                    <div className="pt-1.5 border-t studio-border space-y-1">
                      <div className="flex justify-between text-[10px]">
                        <ParamHintTooltip
                          hint="Công suất quạt thổi làm nguội nhựa ngay sau khi đùn. PLA cần 100%, ABS nên giảm thấp để tránh nứt lớp."
                          className="studio-text-secondary"
                          showIcon={false}
                        >
                          Quạt làm mát (Part Fan)
                        </ParamHintTooltip>
                        <span className="font-mono studio-text-gold font-bold">
                          {profile.coolingFanSpeed}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="100"
                        step="10"
                        value={profile.coolingFanSpeed}
                        onChange={(e) =>
                          onChangeProfile({ coolingFanSpeed: Number(e.target.value) })
                        }
                        className="w-full cursor-pointer"
                      />
                    </div>
                  </div>

                  {/* Volumetric Flow & Retraction */}
                  <div className="p-3 rounded-xl studio-card space-y-2.5">
                    <div className="flex justify-between items-center text-[11px]">
                      <span className="studio-text-primary font-semibold flex items-center gap-1.5">
                        <IconFlow size={12} className="studio-text-gold" />
                        <ParamHintTooltip hint="Giới hạn thể tích nhựa nóng chảy tối đa mỗi giây (mm³/s), tránh hiện tượng thiếu nhựa khi in nhanh.">
                          Lưu lượng đùn tối đa
                        </ParamHintTooltip>
                      </span>
                      <span className="font-mono font-semibold studio-text-gold">
                        {profile.flowRateMm3s || 21} mm³/s
                      </span>
                    </div>
                    <input
                      type="range"
                      min="4"
                      max="35"
                      step="1"
                      value={profile.flowRateMm3s || 21}
                      onChange={(e) => onChangeProfile({ flowRateMm3s: Number(e.target.value) })}
                      className="w-full cursor-pointer"
                    />

                    <div className="grid grid-cols-3 gap-2 pt-1.5 border-t studio-border">
                      <div className="space-y-1">
                        <ParamHintTooltip
                          hint="Hệ số bù lưu lượng đùn nhựa (chuẩn Bambu PLA = 0.98)."
                          className="text-[10px] studio-text-secondary"
                          showIcon={false}
                        >
                          Flow Ratio
                        </ParamHintTooltip>
                        <input
                          type="number"
                          step="0.01"
                          min="0.80"
                          max="1.20"
                          value={profile.flowRatio ?? 0.98}
                          onChange={(e) => onChangeProfile({ flowRatio: Number(e.target.value) })}
                          className="w-full px-2 py-1.5 rounded-lg glass-input text-xs font-mono font-semibold"
                        />
                      </div>
                      <div className="space-y-1">
                        <ParamHintTooltip
                          hint="Độ dài kéo ngược sợi nhựa (mm) khi nhấc đầu phun để chống kéo chỉ tơ (stringing)."
                          className="text-[10px] studio-text-secondary"
                          showIcon={false}
                        >
                          Rút nhựa
                        </ParamHintTooltip>
                        <input
                          type="number"
                          step="0.2"
                          min="0"
                          max="6"
                          value={profile.retractionDistanceMm ?? 0.8}
                          onChange={(e) =>
                            onChangeProfile({ retractionDistanceMm: Number(e.target.value) })
                          }
                          className="w-full px-2 py-1.5 rounded-lg glass-input text-xs font-mono font-semibold"
                        />
                      </div>
                      <div className="space-y-1">
                        <ParamHintTooltip
                          hint="Độ nhấc đầu phun theo trục Z (mm) khi di chuyển qua vùng trống để tránh quẹt gãy cây đỡ."
                          className="text-[10px] studio-text-secondary"
                          showIcon={false}
                        >
                          Z-Hop (mm)
                        </ParamHintTooltip>
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          max="2"
                          value={profile.zHopMm ?? 0.4}
                          onChange={(e) => onChangeProfile({ zHopMm: Number(e.target.value) })}
                          className="w-full px-2 py-1.5 rounded-lg glass-input text-xs font-mono font-semibold"
                        />
                      </div>
                    </div>
                  </div>

                  {isAdmin && onOpenGeminiKeyModal && (
                    <button
                      type="button"
                      onClick={onOpenGeminiKeyModal}
                      className="w-full py-2 px-3 rounded-xl studio-card hover:bg-[var(--bg-hover)] text-left transition-all cursor-pointer flex items-center justify-between text-xs"
                    >
                      <div className="flex items-center gap-2 studio-text-secondary">
                        <IconKeyMinimal size={12} className="studio-text-gold" />
                        <span>Cấu hình Gemini API Key</span>
                      </div>
                      <span className="text-[10px] studio-text-gold font-semibold">Mở →</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    )}
      </aside>
    </>
  );
}
