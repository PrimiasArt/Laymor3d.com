import React, { useState } from 'react';
import { ISimulationProfile } from '@/types/simulator';
import {
  IconTerminal,
  IconCheckShield,
  IconChevronDown,
  IconChevronUp,
  IconReset,
  IconLayers,
  IconSupport,
  IconClose,
  IconSliders,
} from '@/components/icons/MinimalIcons';

export interface ISimulationLogEntry {
  id: string;
  runNumber: number;
  timestamp: string;
  triggerLabel: string;
  modelName: string;
  material: string;
  layerHeight: number;
  infillDensity: number;
  infillType: string;
  supportMode: string;
  printSpeed: number;
  nozzleTemp: number;
  estimatedTimeSec: number;
  filamentGrams: number;
  totalLayers: number;
  score: number;
  overhangPercent: number;
  profileSnapshot: ISimulationProfile;
}

interface SimulationRunLogPanelProps {
  logs: ISimulationLogEntry[];
  isProfileOpen: boolean;
  onRecordManualLog: () => void;
  onRestoreProfile: (profile: ISimulationProfile) => void;
  onClearLogs: () => void;
  onOpenReportWithLog?: (logId: string) => void;
}

function formatDurationShort(sec: number): string {
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${s}s`;
  return `${s}s`;
}

interface ComparisonRow {
  label: string;
  getVal: (e: ISimulationLogEntry) => string;
}

const QC_COMPARISON_ROWS: ComparisonRow[] = [
  { label: 'Điểm An Toàn QC', getVal: (e) => `${e.score}/100` },
  { label: 'Thời Gian In Dự Kiến', getVal: (e) => formatDurationShort(e.estimatedTimeSec) },
  { label: 'Khối Lượng Nhựa', getVal: (e) => `${e.filamentGrams.toFixed(1)} g` },
  { label: 'Tổng Số Lớp (Layers)', getVal: (e) => `${e.totalLayers} lớp` },
  { label: 'Vật Liệu & Nhiệt Đầu In', getVal: (e) => `${e.material} • ${e.nozzleTemp}°C` },
  { label: 'Nhiệt Bàn In (Bed)', getVal: (e) => `${e.profileSnapshot.bedTemp ?? 55}°C` },
  { label: 'Độ Dày Lớp (Layer Height)', getVal: (e) => `${e.layerHeight} mm` },
  { label: 'Số Vòng Tường (Wall Loops)', getVal: (e) => `${e.profileSnapshot.wallLoops ?? 2}` },
  { label: 'Mật Độ & Kiểu Ruột Infill', getVal: (e) => `${e.infillDensity}% (${e.infillType})` },
  {
    label: 'Cây Chống (Support)',
    getVal: (e) =>
      e.supportMode === 'none'
        ? 'Tắt'
        : `${e.supportMode.toUpperCase()} (${e.profileSnapshot.treeStyle || 'organic'})`,
  },
  {
    label: 'Góc Ngưỡng Overhang / ĐK Gốc',
    getVal: (e) =>
      `${e.profileSnapshot.supportAngleThreshold ?? 30}° • Ø${e.profileSnapshot.supportBranchDiameter ?? 2.2}mm`,
  },
  {
    label: 'Tốc Độ In / Vách Ngoài',
    getVal: (e) =>
      `${e.printSpeed} / ${e.profileSnapshot.outerWallSpeed ?? Math.round(e.printSpeed * 0.65)} mm/s`,
  },
  {
    label: 'Vành Bám Bàn (Brim)',
    getVal: (e) =>
      e.profileSnapshot.brimEnabled ? `Bật (${e.profileSnapshot.brimWidthMm ?? 5}mm)` : 'Tắt',
  },
];

export function SimulationRunLogPanel({
  logs,
  onRecordManualLog,
  onRestoreProfile,
  onClearLogs,
}: SimulationRunLogPanelProps) {
  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const [isCompareModalOpen, setIsCompareModalOpen] = useState<boolean>(false);
  const [selectedCompareIds, setSelectedCompareIds] = useState<string[]>([]);
  const [lockedBaselineId, setLockedBaselineId] = useState<string | null>(null);

  const latestLog = logs[0];

  const openComparisonModal = () => {
    if (logs.length >= 2 && selectedCompareIds.length < 2) {
      setSelectedCompareIds(logs.slice(0, Math.min(3, logs.length)).map((l) => l.id));
    }
    setIsCompareModalOpen(true);
  };

  const toggleCompareId = (id: string) => {
    setSelectedCompareIds((prev) =>
      prev.includes(id)
        ? prev.length > 2
          ? prev.filter((x) => x !== id)
          : prev
        : prev.length < 4
        ? [...prev, id]
        : [...prev.slice(1), id]
    );
  };

  const comparedEntries = logs.filter((l) => selectedCompareIds.includes(l.id));

  const handleExportQcAuditJson = () => {
    if (comparedEntries.length === 0) return;
    const baseline =
      comparedEntries.find((e) => e.id === lockedBaselineId) || comparedEntries[0];
    const report = {
      reportType: 'LAYMOR_3D_QC_SESSION_AUDIT',
      exportedAt: new Date().toISOString(),
      modelName: baseline.modelName,
      lockedBaselineRun: `#${baseline.runNumber} (${baseline.triggerLabel})`,
      comparedRunsCount: comparedEntries.length,
      runs: comparedEntries.map((e) => ({
        runNumber: e.runNumber,
        timestamp: e.timestamp,
        label: e.triggerLabel,
        isLockedStandard: e.id === lockedBaselineId,
        qcScore: e.score,
        estimatedTimeSec: e.estimatedTimeSec,
        filamentGrams: e.filamentGrams,
        totalLayers: e.totalLayers,
        overhangPercent: e.overhangPercent,
        profile: e.profileSnapshot,
      })),
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `laymor3d-qc-audit-${baseline.modelName.replace(/\s+/g, '-').toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <div
        data-testid="simulation-run-log-panel"
        className="absolute top-2.5 left-15 lg:left-3 z-20 pointer-events-auto transition-all duration-200 max-w-[calc(100%-72px)] lg:max-w-[336px]"
      >
        <div
          className={`rounded-2xl glass-panel overflow-hidden shadow-lg border studio-border transition-all ${
            isExpanded ? 'w-[min(328px,calc(100vw-24px))]' : 'w-auto'
          }`}
        >
          {/* Header Bar */}
          <div className="px-2.5 py-1.5 flex items-center justify-between gap-2 bg-[var(--bg-subtle)]">
            <button
              type="button"
              onClick={() => setIsExpanded((prev) => !prev)}
              className="flex items-center gap-2 text-left cursor-pointer group min-w-0"
              title={isExpanded ? 'Thu gọn bảng nhật ký mô phỏng' : 'Mở rộng bảng nhật ký mô phỏng'}
            >
              <div className="w-6 h-6 rounded-lg studio-gold-badge flex items-center justify-center shrink-0">
                <IconTerminal size={12} />
              </div>
              <div className="leading-tight min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider studio-text-primary whitespace-nowrap">
                    Nhật Ký QC
                  </span>
                  <span className="px-1.5 py-0.2 rounded studio-gold-badge font-mono text-[9px] font-bold">
                    {logs.length}
                  </span>
                </div>
                {isExpanded && latestLog && (
                  <p className="text-[9px] studio-text-secondary font-mono truncate max-w-[140px]">
                    #{String(latestLog.runNumber).padStart(2, '0')} • {latestLog.material} • Điểm {latestLog.score}
                  </p>
                )}
              </div>
            </button>

            <div className="flex items-center gap-1 shrink-0">
              {logs.length >= 2 && (
                <button
                  type="button"
                  data-testid="open-qc-compare-modal-btn"
                  onClick={openComparisonModal}
                  className="px-2 py-1 rounded-lg studio-card hover:border-[var(--accent-gold)] studio-text-gold text-[10px] font-bold transition-all cursor-pointer whitespace-nowrap"
                  title="Đặt 2–4 cấu hình song song để đối chiếu sai lệch & xuất biên bản QC"
                >
                  Đối Chiếu ({logs.length})
                </button>
              )}
              <button
                type="button"
                data-testid="record-simulation-log-btn"
                onClick={onRecordManualLog}
                className="px-2 py-1 rounded-lg studio-cta-primary text-[10px] font-semibold transition-all cursor-pointer active:scale-95 whitespace-nowrap"
                title="Lưu thông số cấu hình hiện tại vào Nhật ký mô phỏng"
              >
                + Ghi Log
              </button>
              <button
                type="button"
                data-testid="toggle-simulation-log-btn"
                onClick={() => setIsExpanded((prev) => !prev)}
                aria-label={isExpanded ? 'Thu gọn nhật ký' : 'Mở rộng nhật ký'}
                className="w-6 h-6 rounded-lg studio-card hover:bg-[var(--bg-hover)] studio-text-secondary hover:studio-text-primary flex items-center justify-center transition-all cursor-pointer"
                title={isExpanded ? 'Thu gọn' : 'Mở rộng'}
              >
                {isExpanded ? <IconChevronUp size={12} /> : <IconChevronDown size={12} />}
              </button>
            </div>
          </div>

          {/* Expanded Log Entries List */}
          {isExpanded && (
            <div className="p-2.5 border-t studio-border space-y-2 max-h-[min(265px,44dvh)] overflow-y-auto text-[10px]">
              {logs.map((entry, idx) => {
                const prevEntry = logs[idx + 1];
                const scoreDelta = prevEntry ? entry.score - prevEntry.score : 0;
                const isLocked = lockedBaselineId === entry.id;

                return (
                  <div
                    key={entry.id}
                    className={`p-2.5 rounded-xl transition-all ${
                      isLocked
                        ? 'border-2 border-emerald-500/60 bg-emerald-500/10'
                        : idx === 0
                        ? 'studio-gold-badge'
                        : 'studio-card hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 mb-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono font-bold text-[10px] studio-text-primary">
                          #{String(entry.runNumber).padStart(2, '0')}
                        </span>
                        <span className="px-1.5 py-0.2 rounded bg-[var(--bg-subtle)] border studio-border text-[9px] font-medium studio-text-primary truncate max-w-[85px]">
                          {isLocked ? '★ Chuẩn Khóa' : entry.triggerLabel}
                        </span>
                        <span className="text-[9px] font-mono studio-text-muted shrink-0">
                          {entry.timestamp}
                        </span>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {scoreDelta !== 0 && (
                          <span
                            className={`text-[9px] font-mono font-bold ${
                              scoreDelta > 0 ? 'text-emerald-500' : 'text-rose-500'
                            }`}
                          >
                            {scoreDelta > 0 ? `+${scoreDelta}` : scoreDelta}đ
                          </span>
                        )}
                        <span
                          className={`flex items-center gap-0.5 px-1.5 py-0.5 rounded font-mono font-bold text-[9px] ${
                            entry.score >= 80
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                              : entry.score >= 50
                              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30'
                              : 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30'
                          }`}
                        >
                          <IconCheckShield size={10} />
                          <span>{entry.score}/100</span>
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-1 font-mono text-[9px] py-1 border-y studio-border my-1 studio-text-secondary">
                      <div className="truncate" title={`Vật liệu & Nhiệt độ: ${entry.material} ${entry.nozzleTemp}°C`}>
                        <strong className="studio-text-primary">{entry.material}</strong> {entry.nozzleTemp}°C
                      </div>
                      <div className="truncate flex items-center gap-1" title="Độ dày lớp & Mật độ ruột">
                        <IconLayers size={9} className="studio-text-gold shrink-0" />
                        <span>{entry.layerHeight}mm • {entry.infillDensity}%</span>
                      </div>
                      <div className="truncate flex items-center gap-1" title="Chế độ cây chống Support">
                        <IconSupport size={9} className="studio-text-gold shrink-0" />
                        <span className="uppercase">
                          {entry.supportMode === 'none' ? 'No Sup' : entry.supportMode}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-1.5 font-mono text-[9px] pt-1">
                      <div className="flex items-center gap-1.5 studio-text-secondary text-[9px]">
                        <span>
                          <strong className="studio-text-primary">{formatDurationShort(entry.estimatedTimeSec)}</strong>
                        </span>
                        <span>•</span>
                        <span>
                          <strong className="studio-text-primary">{entry.filamentGrams.toFixed(1)}g</strong>
                        </span>
                        <span>•</span>
                        <span>L{entry.totalLayers}</span>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setLockedBaselineId((prev) => (prev === entry.id ? null : entry.id))
                          }
                          className={`px-1.5 py-0.5 rounded-md font-sans font-semibold text-[9px] transition-all cursor-pointer ${
                            isLocked
                              ? 'bg-emerald-500 text-slate-950 font-bold'
                              : 'studio-card hover:bg-[var(--bg-hover)] studio-text-secondary'
                          }`}
                          title="Khóa làm hồ sơ chuẩn QC để đối chiếu"
                        >
                          {isLocked ? 'Đã Khóa' : 'Khóa QC'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onRestoreProfile(entry.profileSnapshot)}
                          className="flex items-center gap-1 px-2 py-0.5 rounded-md studio-card hover:bg-[var(--bg-hover)] studio-text-gold font-sans font-semibold text-[9px] transition-all cursor-pointer active:scale-95 shrink-0"
                          title="Khôi phục cấu hình của lần chạy này ra Studio 3D"
                        >
                          <IconReset size={10} />
                          <span>Nạp</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}

              {logs.length > 1 && (
                <div className="pt-1 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={openComparisonModal}
                    className="text-[10px] font-bold studio-text-gold hover:underline cursor-pointer"
                  >
                    Mở Bảng Đối Chiếu Song Song →
                  </button>
                  <button
                    type="button"
                    onClick={onClearLogs}
                    className="text-[9px] studio-text-muted hover:studio-text-primary transition-colors cursor-pointer"
                  >
                    Xóa lịch sử cũ
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Side-by-Side Multi-Session Comparison & QC Audit Modal */}
      {isCompareModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md animate-in fade-in">
          <div className="w-full max-w-5xl max-h-[88dvh] rounded-3xl glass-panel border studio-border shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b studio-border flex flex-wrap items-center justify-between gap-3 bg-[var(--bg-subtle)]">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl studio-gold-badge flex items-center justify-center">
                  <IconSliders size={18} />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-extrabold studio-text-primary">
                    Đối Chiếu Song Song Đa Cấu Hình &amp; Biên Bản Nghiệm Thu QC
                  </h3>
                  <p className="text-[11px] studio-text-secondary">
                    Chọn từ 2 đến 4 phiên chạy để so sánh trực tiếp thông số thay đổi (Churn), thời gian in, lượng nhựa và điểm an toàn vật lý.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportQcAuditJson}
                  className="px-3 py-1.5 rounded-xl studio-cta-primary text-xs font-bold cursor-pointer"
                >
                  Xuất Biên Bản QC (.JSON)
                </button>
                <button
                  type="button"
                  onClick={() => setIsCompareModalOpen(false)}
                  className="w-8 h-8 rounded-xl studio-card flex items-center justify-center studio-text-secondary hover:studio-text-primary cursor-pointer"
                >
                  <IconClose size={16} />
                </button>
              </div>
            </div>

            {/* Session Selector Pills */}
            <div className="px-5 py-2.5 border-b studio-border flex flex-wrap items-center gap-1.5 bg-[var(--bg-panel)]">
              <span className="text-[11px] font-bold studio-text-secondary mr-1">
                Phiên so sánh:
              </span>
              {logs.map((l) => {
                const active = selectedCompareIds.includes(l.id);
                return (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => toggleCompareId(l.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold transition-all cursor-pointer border ${
                      active
                        ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                        : 'studio-card studio-text-secondary hover:studio-text-primary'
                    }`}
                  >
                    #{String(l.runNumber).padStart(2, '0')} {l.material} ({l.score}đ)
                  </button>
                );
              })}
            </div>

            {/* Side-by-Side Comparison Matrix */}
            <div className="p-5 overflow-auto flex-1">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b studio-border">
                    <th className="py-2.5 px-3 font-bold studio-text-secondary w-52">
                      Thông Số Kỹ Thuật / QC
                    </th>
                    {comparedEntries.map((entry) => (
                      <th key={entry.id} className="py-2.5 px-3 min-w-[165px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-extrabold studio-text-primary">
                            Phiên #{String(entry.runNumber).padStart(2, '0')}
                          </span>
                          {lockedBaselineId === entry.id && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 text-[9px] font-bold">
                              CHUẨN QC
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] studio-text-secondary truncate mt-0.5">
                          {entry.triggerLabel} • {entry.timestamp}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y studio-border font-mono text-[11px]">
                  {QC_COMPARISON_ROWS.map((row) => {
                    const vals = comparedEntries.map((e) => row.getVal(e));
                    const hasDiff = new Set(vals).size > 1;
                    return (
                      <tr
                        key={row.label}
                        className={hasDiff ? 'bg-amber-500/10' : 'hover:bg-[var(--bg-subtle)]'}
                      >
                        <td className="py-2.5 px-3 font-sans font-semibold studio-text-primary flex items-center gap-1.5">
                          <span>{row.label}</span>
                          {hasDiff && (
                            <span className="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-400 text-[9px] font-bold">
                              Khác biệt
                            </span>
                          )}
                        </td>
                        {comparedEntries.map((e, i) => (
                          <td
                            key={e.id}
                            className={`py-2.5 px-3 ${
                              hasDiff ? 'font-bold studio-text-gold' : 'studio-text-secondary'
                            }`}
                          >
                            {vals[i]}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                  <tr>
                    <td className="py-3 px-3 font-sans font-bold studio-text-secondary">
                      Thao Tác Áp Dụng
                    </td>
                    {comparedEntries.map((entry) => (
                      <td key={entry.id} className="py-3 px-3">
                        <button
                          type="button"
                          onClick={() => {
                            onRestoreProfile(entry.profileSnapshot);
                            setIsCompareModalOpen(false);
                          }}
                          className="px-3 py-1.5 rounded-lg studio-cta-primary font-sans text-[11px] font-bold cursor-pointer"
                        >
                          Áp dụng Phiên #{String(entry.runNumber).padStart(2, '0')}
                        </button>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
