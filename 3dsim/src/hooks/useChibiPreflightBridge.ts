/**
 * Cầu nối Preflight / Slicer → Chibi Companion
 * - Mỗi khi tập lỗi preflight thay đổi (debounce), Chibi nói ra tối đa 2 lỗi
 *   quan trọng nhất dạng bong bóng kèm nút "Sửa giúp mình" + "Chi tiết".
 * - Khi đang cắt lớp, Chibi chuyển sang biểu cảm "thinking" kèm % tiến trình.
 * Bảng PreflightReportModal vẫn được giữ làm bản "Xem chi tiết".
 */
import { useEffect, useRef } from 'react';
import type { IPreflightError, IPreflightReport, ISimulationProfile } from '@/types/simulator';
import { companion } from '@/services/companionStore';

interface BridgeOptions {
  report: IPreflightReport;
  modelName: string;
  slicing: { active: boolean; percent: number | null; label: string | null };
  onApplyFix: (patch: Partial<ISimulationProfile>) => void;
  onOpenReport: () => void;
  enabled?: boolean;
}

const SEVERITY_RANK: Record<IPreflightError['severity'], number> = {
  critical: 2,
  warning: 1,
  info: 0,
};

function shorten(text: string, max = 170): string {
  const t = (text || '').trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

export function useChibiPreflightBridge({
  report,
  modelName,
  slicing,
  onApplyFix,
  onOpenReport,
  enabled = true,
}: BridgeOptions) {
  const applyRef = useRef(onApplyFix);
  const openReportRef = useRef(onOpenReport);
  applyRef.current = onApplyFix;
  openReportRef.current = onOpenReport;

  const lastSignatureRef = useRef<string>('');
  const isSlicing = slicing.active && slicing.percent !== null && slicing.percent < 100;

  // ---- Trạng thái đang cắt lớp → biểu cảm "thinking" ----
  useEffect(() => {
    if (!enabled) return;
    if (isSlicing) {
      companion.setBusy({ label: slicing.label || 'Mình đang cắt lớp mẫu in...', percent: slicing.percent });
    } else {
      companion.setBusy(null);
    }
  }, [enabled, isSlicing, slicing.label, slicing.percent]);

  // ---- Lỗi preflight → bong bóng ----
  useEffect(() => {
    if (!enabled || isSlicing) return;

    const relevant = [...report.errors]
      .filter((e) => e.severity !== 'info')
      .sort(
        (a, b) =>
          SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] ||
          b.impactScorePenalty - a.impactScorePenalty
      );
    const signature = `${modelName}|${relevant.map((e) => e.id).join(',')}`;
    if (signature === lastSignatureRef.current) return;

    const timer = setTimeout(() => {
      const isFirstRun = lastSignatureRef.current === '';
      const prevModel = lastSignatureRef.current.split('|')[0];
      lastSignatureRef.current = signature;
      companion.dismissByKeyPrefix('preflight:');

      if (relevant.length === 0) {
        // Chỉ chúc mừng khi vừa hết lỗi hoặc đổi mẫu mới, không spam lúc vừa mở trang
        if (!isFirstRun) {
          companion.say({
            key: 'preflight:ok',
            level: 'success',
            title: prevModel === modelName ? 'Hết lỗi rồi! 🎉' : 'Mẫu này in ổn đó!',
            text: `**${modelName}** đạt **${report.printabilityScore}/100** điểm an toàn. Bạn có thể bắt đầu in rồi nha.`,
            actions: [
              { id: 'report', label: 'Xem báo cáo', run: () => openReportRef.current() },
            ],
          });
        }
        return;
      }

      const top = relevant.slice(0, 2);
      top.forEach((err) => {
        const patch = err.autoFixAction && Object.keys(err.autoFixAction).length > 0 ? err.autoFixAction : null;
        companion.say({
          key: `preflight:${err.id}`,
          level: err.severity === 'critical' ? 'critical' : 'warning',
          title: err.title,
          text: `${shorten(err.description, 130)}\n💡 ${shorten(err.suggestedFix, 150)}`,
          actions: [
            ...(patch
              ? [
                  {
                    id: 'fix',
                    label: 'Sửa giúp mình',
                    variant: 'primary' as const,
                    run: () => {
                      applyRef.current(patch);
                      companion.say({
                        key: 'preflight:applied',
                        level: 'success',
                        mood: 'happy',
                        text: `Xong! Mình đã chỉnh thông số để xử lý **${err.title}**.`,
                        ttlMs: 4500,
                      });
                    },
                  },
                ]
              : []),
            { id: 'detail', label: 'Chi tiết', run: () => openReportRef.current(), dismissOnRun: false },
          ],
        });
      });

      if (relevant.length > top.length) {
        companion.say({
          key: 'preflight:more',
          level: 'info',
          text: `Còn **${relevant.length - top.length}** lưu ý khác. Điểm an toàn hiện tại: **${report.printabilityScore}/100**.`,
          ttlMs: null,
          actions: [
            { id: 'report', label: 'Xem báo cáo đầy đủ', run: () => openReportRef.current() },
          ],
        });
      }
    }, 1200);

    return () => clearTimeout(timer);
  }, [enabled, isSlicing, report, modelName]);
}
