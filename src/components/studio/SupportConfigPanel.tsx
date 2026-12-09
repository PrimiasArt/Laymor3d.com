'use client';

import React from 'react';
import { GitBranch, Shield, Sparkles, Check, AlertCircle, Info } from '@/components/icons/MinimalIcons';
import { ISupportConfig, IPrintEstimation } from '@/backend/domain/slicing';
import { SampleModelId } from '@/backend/domain/sample-models';
import { ParamTooltip } from '@/components/common/ParamTooltip';

interface SupportConfigPanelProps {
  supportConfig: ISupportConfig;
  onUpdateSupport: (patch: Partial<ISupportConfig>) => void;
  estimation: IPrintEstimation;
  selectedModelId?: SampleModelId;
  disabled?: boolean;
}

export function SupportConfigPanel({
  supportConfig,
  onUpdateSupport,
  estimation,
  selectedModelId = 'benchy',
  disabled,
}: SupportConfigPanelProps) {
  const isRecommendedActive = supportConfig.type === estimation.aiSupportRecommendation.suggestedType;

  const modelAdviceMap: Partial<Record<SampleModelId, { label: string; hint: string; tone: 'amber' | 'emerald' }>> = {
    gear: {
      label: 'Lưu ý mẫu bánh răng',
      hint: 'Mô hình cơ khí tự thoát góc 45°. Không nên bật support để tránh kẹt các rãnh răng chuyển động.',
      tone: 'amber',
    },
    dragon: {
      label: 'Gợi ý Tree Support Rồng',
      hint: 'Các nhánh cây uốn lượn ôm sát cằm và sừng, tự động né tránh hoàn toàn các khớp cầu xoay (Print-in-Place).',
      tone: 'emerald',
    },
    helmet: {
      label: 'Gợi ý Tree Support Nón Giáp',
      hint: 'Hệ thống cành cây ôm khít vòm cằm màng lọc, ốp má và cụm tai nghe 2 bên, để hở mặt kính visor.',
      tone: 'emerald',
    },
    turbine: {
      label: 'Gợi ý Support Động Cơ',
      hint: 'Trụ đỡ kiên cố mép miệng hút gió tròn phía trước và bụng dưới thân vỏ nacelle.',
      tone: 'emerald',
    },
    eiffel: {
      label: 'Gợi ý Tree Support Tháp Eiffel',
      hint: 'Chùm cành cây hội tụ nâng đỡ mặt trần vòm La Mã trung tâm dưới sàn quan sát tầng 1.',
      tone: 'emerald',
    },
  };
  const activeAdvice = supportConfig.enabled ? modelAdviceMap[selectedModelId] : undefined;

  return (
    <div className="space-y-3.5 p-4 rounded-[24px] vision-glass border border-slate-200/90 bg-white/85 shadow-xs">
      <div className="flex items-center justify-between">
        <label className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
          <GitBranch className="w-3.5 h-3.5 text-cyan-600" />
          <ParamTooltip hint="Cấu trúc đỡ nâng các phần nhô ra (overhang) tránh chảy xệ khi in 3D.">
            <span>Hệ Thống Support In 3D</span>
          </ParamTooltip>
        </label>

        {/* Support Toggle Switch */}
        <label className="relative inline-flex items-center cursor-pointer">
          <input
            type="checkbox"
            checked={supportConfig.enabled}
            onChange={(e) => onUpdateSupport({ enabled: e.target.checked })}
            disabled={disabled}
            className="sr-only peer"
          />
          <div className="w-10 h-5.5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[3px] after:left-[3px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-cyan-600"></div>
          <span className="ml-2 text-xs font-bold text-slate-800">
            {supportConfig.enabled ? 'BẬT' : 'TẮT'}
          </span>
        </label>
      </div>

      {activeAdvice && (
        <div className="flex items-center justify-between px-1">
          <ParamTooltip
            hint={activeAdvice.hint}
            className={`text-[11px] font-semibold ${
              activeAdvice.tone === 'amber' ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            <span className="inline-flex items-center gap-1">
              {activeAdvice.tone === 'amber' ? (
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Info className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{activeAdvice.label}</span>
            </span>
          </ParamTooltip>
        </div>
      )}

      {supportConfig.enabled && (
        <div className="space-y-3 pt-1">
          {/* Support Type Radio Options */}
          <div className="grid grid-cols-2 gap-2">
            {/* Tree Support */}
            <div
              onClick={() => !disabled && onUpdateSupport({ type: 'tree' })}
              className={`p-3 rounded-2xl border cursor-pointer transition-all flex items-center justify-between backdrop-blur-xl ${
                supportConfig.type === 'tree'
                  ? 'bg-emerald-50/95 border-emerald-400 text-emerald-950 shadow-xs ring-1 ring-emerald-400'
                  : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
              }`}
            >
              <ParamTooltip
                hint="Ôm sát mô hình, uốn nhánh né chi tiết, tiết kiệm ~45% nhựa và dễ bóc tách bằng tay không để lại vết sẹo."
                className="text-xs font-bold text-slate-900"
              >
                <span className="inline-flex items-center gap-1.5">
                  <GitBranch className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Tree Support</span>
                </span>
              </ParamTooltip>
              {supportConfig.type === 'tree' && <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
            </div>

            {/* Normal Support */}
            <div
              onClick={() => !disabled && onUpdateSupport({ type: 'normal' })}
              className={`p-3 rounded-2xl border cursor-pointer transition-all flex items-center justify-between backdrop-blur-xl ${
                supportConfig.type === 'normal'
                  ? 'bg-cyan-50/95 border-cyan-400 text-cyan-950 shadow-xs ring-1 ring-cyan-400'
                  : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
              }`}
            >
              <ParamTooltip
                hint="Trụ đỡ lưới thẳng đứng chắc chắn và kiên cố, phù hợp cho bề mặt phẳng ngang diện tích lớn."
                className="text-xs font-bold text-slate-900"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-cyan-600" />
                  <span>Normal Support</span>
                </span>
              </ParamTooltip>
              {supportConfig.type === 'normal' && <Check className="w-3.5 h-3.5 text-cyan-600 shrink-0" />}
            </div>
          </div>

          {/* Overhang Threshold Slider */}
          <div className="space-y-1 bg-slate-50 p-3 rounded-2xl border border-slate-200">
            <div className="flex items-center justify-between text-xs text-slate-700 px-0.5">
              <ParamTooltip
                hint="Góc nghiêng tối đa máy tự in không cần đỡ: 40° tạo nhiều support an toàn hơn, 50° là chuẩn FDM, 65° ít support hơn."
                className="font-medium text-slate-700"
              >
                Ngưỡng góc Overhang
              </ParamTooltip>
              <span className="font-mono font-bold text-cyan-900">
                {supportConfig.overhangThresholdDegrees}°
              </span>
            </div>
            <input
              type="range"
              min="40"
              max="65"
              step="1"
              value={supportConfig.overhangThresholdDegrees}
              onChange={(e) => onUpdateSupport({ overhangThresholdDegrees: Number(e.target.value) })}
              disabled={disabled}
              className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-cyan-600"
            />
            <div className="flex justify-between text-[10px] text-slate-500 font-mono px-0.5">
              <span>40°</span>
              <span>50°</span>
              <span>65°</span>
            </div>
          </div>
        </div>
      )}

      {/* Compact AI Support Advisor Strip (hover reveals full reasoning) */}
      <div className="px-3 py-2.5 rounded-2xl bg-cyan-50/80 border border-cyan-200 flex items-center justify-between gap-2 backdrop-blur-xl">
        <ParamTooltip
          hint={estimation.aiSupportRecommendation.reason}
          className="text-xs font-bold text-cyan-950"
        >
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-cyan-600" />
            <span>AI Đề Xuất: {estimation.aiSupportRecommendation.suggestedType === 'tree' ? 'Tree Support' : 'Normal Support'}</span>
          </span>
        </ParamTooltip>
        {!isRecommendedActive && (
          <button
            type="button"
            onClick={() => onUpdateSupport({ enabled: true, type: estimation.aiSupportRecommendation.suggestedType })}
            className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-cyan-600 hover:bg-cyan-700 text-white transition-all shadow-xs shrink-0 cursor-pointer"
          >
            Áp dụng
          </button>
        )}
      </div>
    </div>
  );
}
