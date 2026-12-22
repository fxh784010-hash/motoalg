import React, { useRef, useState } from 'react';
import { Move, RotateCcw, Save, X } from 'lucide-react';
import {
  DEFAULT_HUD_LAYOUT,
  HUD_CONTROL_META,
  HUD_CONTROL_ORDER,
  HUD_MAX_OPACITY,
  HUD_MAX_SCALE,
  HUD_MIN_OPACITY,
  cloneHudLayout,
  getMinAllowedScale,
  resolveNonOverlappingPosition,
  type HudControlId,
  type HudLayoutConfig,
} from '../game/hudLayout';

interface HudLayoutEditorProps {
  initialLayout: HudLayoutConfig;
  onSave: (layout: HudLayoutConfig) => void;
  onCancel: () => void;
}

export const HudLayoutEditor: React.FC<HudLayoutEditorProps> = ({
  initialLayout,
  onSave,
  onCancel,
}) => {
  const [draft, setDraft] = useState<HudLayoutConfig>(() => cloneHudLayout(initialLayout));
  const [selectedId, setSelectedId] = useState<HudControlId>('steer');
  const dragRef = useRef<{
    id: HudControlId;
    pointerId: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  const selected = draft.controls[selectedId];
  const minScale = getMinAllowedScale(selectedId);

  const handlePointerDown = (id: HudControlId, e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setSelectedId(id);
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    dragRef.current = {
      id,
      pointerId: e.pointerId,
      offsetX: e.clientX - cx,
      offsetY: e.clientY - cy,
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (id: HudControlId, e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== id || drag.pointerId !== e.pointerId) return;
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;
    const xPct = ((e.clientX - drag.offsetX) / vw) * 100;
    const yPct = ((e.clientY - drag.offsetY) / vh) * 100;

    setDraft((prev) => {
      const next = cloneHudLayout(prev);
      next.customized = true;
      next.controls[id] = resolveNonOverlappingPosition(prev, id, { xPct, yPct }, vw, vh);
      return next;
    });
  };

  const handlePointerUp = (id: HudControlId, e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.id === id && dragRef.current?.pointerId === e.pointerId) {
      dragRef.current = null;
    }
  };

  const updateSelected = (patch: { scale?: number; opacity?: number }) => {
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;
    setDraft((prev) => {
      const next = cloneHudLayout(prev);
      next.customized = true;
      next.controls[selectedId] = resolveNonOverlappingPosition(
        prev,
        selectedId,
        { ...prev.controls[selectedId], ...patch },
        vw,
        vh
      );
      return next;
    });
  };

  const handleReset = () => {
    setDraft(cloneHudLayout(DEFAULT_HUD_LAYOUT));
  };

  return (
    <div
      data-testid="hud-layout-editor"
      role="dialog"
      aria-modal="true"
      aria-label="HUD Layout Editor"
      className="fixed inset-0 z-[70] bg-black/65 select-none overflow-hidden"
    >
      {/* Subtle safe-area guide frame */}
      <div
        className="pointer-events-none fixed inset-0 border-2 border-dashed border-emerald-400/25"
        style={{ margin: '2.5% 2%' }}
      />

      {/* Draggable control previews */}
      {HUD_CONTROL_ORDER.map((id) => {
        const meta = HUD_CONTROL_META[id];
        const cfg = draft.controls[id];
        const isSelected = selectedId === id;
        const w = Math.max(48, Math.round(meta.baseWidthPx * cfg.scale));
        const h = Math.max(48, Math.round(meta.baseHeightPx * cfg.scale));
        const isRound = id === 'steer' || id === 'speedometer';

        return (
          <div
            key={id}
            role="button"
            tabIndex={0}
            data-testid={`hud-drag-${id}`}
            aria-label={`Move ${meta.label}`}
            onPointerDown={(e) => handlePointerDown(id, e)}
            onPointerMove={(e) => handlePointerMove(id, e)}
            onPointerUp={(e) => handlePointerUp(id, e)}
            onPointerCancel={(e) => handlePointerUp(id, e)}
            onFocus={() => setSelectedId(id)}
            style={{
              left: `${cfg.xPct}%`,
              top: `${cfg.yPct}%`,
              width: `${w}px`,
              height: `${h}px`,
              opacity: cfg.opacity,
              transform: 'translate(-50%, -50%)',
              touchAction: 'none',
            }}
            className={`fixed flex flex-col items-center justify-center gap-0.5 border-2 cursor-move transition-colors ${
              isRound ? 'rounded-full' : 'rounded-xl'
            } ${
              isSelected
                ? 'bg-emerald-900/75 border-emerald-300 shadow-[0_0_20px_rgba(52,211,153,0.45)] text-white z-20'
                : 'bg-[#0B121C]/80 border-slate-400/75 text-slate-100 hover:border-sky-300 z-10'
            }`}
          >
            <Move className="w-4 h-4 opacity-80 pointer-events-none" />
            <span className="text-[11px] font-bold tracking-wide text-center leading-tight px-1 pointer-events-none">
              {meta.label}
            </span>
          </div>
        );
      })}

      {/* Floating Editor Toolbar (centered top/middle so corners stay free to drag) */}
      <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-30 w-[min(92vw,390px)] rounded-xl bg-[#0B121C]/95 border-2 border-slate-600 shadow-[0_24px_64px_rgba(0,0,0,0.85)] p-4 text-slate-100">
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-800">
          <div>
            <h2 className="font-display font-extrabold italic text-xl tracking-wide text-white leading-none">
              CUSTOMIZE HUD
            </h2>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Drag any control to reposition · Selected:{' '}
              <span className="text-emerald-300 font-semibold">{HUD_CONTROL_META[selectedId].label}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancel HUD customization"
            className="w-9 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Quick control selector strip */}
        <div className="mt-2.5 flex flex-wrap gap-1">
          {HUD_CONTROL_ORDER.map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => setSelectedId(id)}
              className={`px-2 py-1 rounded text-[11px] font-semibold border cursor-pointer transition ${
                selectedId === id
                  ? 'bg-emerald-950/90 border-emerald-400 text-emerald-200'
                  : 'bg-[#121D2D] border-slate-700 text-slate-300 hover:border-slate-500'
              }`}
            >
              {HUD_CONTROL_META[id].label}
            </button>
          ))}
        </div>

        {/* Size & Opacity sliders */}
        <div className="mt-3 space-y-2.5 bg-[#101926] border border-slate-800 rounded-lg p-3">
          <label className="block">
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="text-slate-200 font-semibold">Size</span>
              <span data-testid="hud-editor-scale-value" className="font-mono-num text-emerald-400 font-bold">
                {selected.scale.toFixed(2)}×
              </span>
            </div>
            <input
              type="range"
              aria-label="Control size"
              min={minScale}
              max={HUD_MAX_SCALE}
              step={0.05}
              value={selected.scale}
              onChange={(e) => updateSelected({ scale: parseFloat(e.target.value) })}
              className="w-full accent-emerald-400 cursor-pointer h-1.5"
            />
          </label>

          <label className="block">
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="text-slate-200 font-semibold">Opacity</span>
              <span data-testid="hud-editor-opacity-value" className="font-mono-num text-emerald-400 font-bold">
                {Math.round(selected.opacity * 100)}%
              </span>
            </div>
            <input
              type="range"
              aria-label="Control opacity"
              min={HUD_MIN_OPACITY}
              max={HUD_MAX_OPACITY}
              step={0.05}
              value={selected.opacity}
              onChange={(e) => updateSelected({ opacity: parseFloat(e.target.value) })}
              className="w-full accent-emerald-400 cursor-pointer h-1.5"
            />
          </label>
        </div>

        {/* Action buttons */}
        <div className="mt-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleReset}
            className="h-10 px-3 rounded-lg bg-[#141F2E] hover:bg-[#1C2A3F] border border-slate-700 text-xs font-bold text-amber-300 flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset to Default</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="h-10 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => onSave(cloneHudLayout(draft))}
              className="h-10 px-4 rounded-lg bg-[#007A3D] hover:bg-[#008F48] text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
