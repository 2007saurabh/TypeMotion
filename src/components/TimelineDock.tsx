import { useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { Maximize2, Minus, Plus } from 'lucide-react';
import type { TextBlock } from '../types';
import { clamp, computeActualEndTime, formatShortSec } from '../engine/easings';

interface TimelineDockProps {
  blocks: TextBlock[];
  selectedBlockId: string | null;
  currentTime: number;
  totalLimit: number;
  onSeek: (time: number) => void;
  onSelectBlock: (id: string) => void;
  onUpdateBlockTiming: (id: string, startTime: number, duration: number) => void;
  onAddBlock: () => void;
  onTotalLimitChange: (limit: number) => void;
  onAutoFit: () => void;
}

type DragState =
  | {
      kind: 'move' | 'resize-right' | 'resize-left';
      blockId: string;
      initialX: number;
      initialStart: number;
      initialDuration: number;
    }
  | { kind: 'scrub' }
  | null;

export function TimelineDock({
  blocks,
  selectedBlockId,
  currentTime,
  totalLimit,
  onSeek,
  onSelectBlock,
  onUpdateBlockTiming,
  onAddBlock,
  onTotalLimitChange,
  onAutoFit,
}: TimelineDockProps) {
  const [pxPerSec, setPxPerSec] = useState(92);
  const trackAreaRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState>(null);

  const actualEnd = computeActualEndTime(blocks);
  const timelineSpan = Math.max(totalLimit + 2, actualEnd + 2, 10);
  const timelineWidth = Math.ceil(timelineSpan * pxPerSec);
  const exceedsLimit = actualEnd > totalLimit + 0.05;

  const ticks = useMemo(() => {
    const step = pxPerSec < 60 ? 2 : 1;
    const out: number[] = [];
    for (let s = 0; s <= Math.ceil(timelineSpan); s += step) {
      out.push(s);
    }
    return out;
  }, [timelineSpan, pxPerSec]);

  const timeFromClientX = (clientX: number): number => {
    const el = trackAreaRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const x = clientX - rect.left;
    return clamp(x / pxPerSec, 0, timelineSpan);
  };

  const handleRulerPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { kind: 'scrub' };
    onSeek(timeFromClientX(e.clientX));
  };

  const handleRulerPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.kind !== 'scrub') return;
    onSeek(timeFromClientX(e.clientX));
  };

  const handleRulerPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.kind === 'scrub') {
      dragRef.current = null;
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const startBlockDrag = (
    e: ReactPointerEvent<HTMLElement>,
    block: TextBlock,
    kind: 'move' | 'resize-right' | 'resize-left'
  ) => {
    e.stopPropagation();
    onSelectBlock(block.id);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      kind,
      blockId: block.id,
      initialX: e.clientX,
      initialStart: block.startTime,
      initialDuration: block.duration,
    };
  };

  const moveBlockDrag = (e: ReactPointerEvent<HTMLElement>, blockId: string) => {
    const drag = dragRef.current;
    if (!drag || drag.kind === 'scrub' || drag.blockId !== blockId) return;
    const deltaSec = (e.clientX - drag.initialX) / pxPerSec;
    if (drag.kind === 'move') {
      const nextStart = Math.max(0, Number((drag.initialStart + deltaSec).toFixed(2)));
      onUpdateBlockTiming(blockId, nextStart, drag.initialDuration);
    } else if (drag.kind === 'resize-right') {
      const nextDuration = Math.max(0.5, Number((drag.initialDuration + deltaSec).toFixed(2)));
      onUpdateBlockTiming(blockId, drag.initialStart, nextDuration);
    } else if (drag.kind === 'resize-left') {
      const maxShift = drag.initialDuration - 0.5;
      const clampedShift = clamp(deltaSec, -drag.initialStart, maxShift);
      const nextStart = Number((drag.initialStart + clampedShift).toFixed(2));
      const nextDuration = Number((drag.initialDuration - clampedShift).toFixed(2));
      onUpdateBlockTiming(blockId, nextStart, nextDuration);
    }
  };

  const endBlockDrag = (e: ReactPointerEvent<HTMLElement>) => {
    if (dragRef.current && dragRef.current.kind !== 'scrub') {
      dragRef.current = null;
      try {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {
        // ignore if already released
      }
    }
  };

  return (
    <div className="shrink-0 h-[196px] border-t border-[#1E242E] bg-[#101318] flex flex-col select-none">
      {/* Timeline Toolbar */}
      <div className="shrink-0 h-10 px-4 border-b border-[#1A2029] flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onAddBlock}
            className="h-7 px-2.5 rounded-md bg-[#1C222D] hover:bg-[#252D3B] text-[#F1F4F8] text-xs font-medium flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Scene</span>
          </button>

          <div className="h-4 w-px bg-[#232A36]" />

          <label className="flex items-center gap-2 text-xs text-[#9AA4B2] whitespace-nowrap shrink-0">
            <span>Time Limit</span>
            <input
              type="number"
              min={2}
              max={120}
              step={0.5}
              value={totalLimit}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                if (!Number.isNaN(v)) onTotalLimitChange(clamp(v, 2, 120));
              }}
              className="w-16 h-7 px-2 rounded-md bg-[#181D26] border border-[#28303E] text-[#F1F4F8] font-mono text-xs tabular-nums focus:outline-none focus:border-[#3882F6]"
            />
            <span className="text-[#6B7586] font-mono">s</span>
          </label>

          <button
            type="button"
            onClick={onAutoFit}
            className={`h-7 px-2.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              exceedsLimit
                ? 'bg-[#D97706]/20 text-[#FBBF24] hover:bg-[#D97706]/30'
                : 'bg-[#181D26] text-[#A9B3C1] hover:text-white hover:bg-[#222936]'
            }`}
            title="Distribute all scenes neatly inside the time limit"
          >
            <Maximize2 className="w-3 h-3" />
            <span>Fit to Limit</span>
          </button>

          {exceedsLimit && (
            <span className="hidden lg:inline text-xs text-[#FBBF24] whitespace-nowrap">
              Scenes end at {formatShortSec(actualEnd)} (over limit)
            </span>
          )}
        </div>

        {/* Legend & Zoom */}
        <div className="flex items-center gap-4 shrink-0">
          <div className="hidden md:flex items-center gap-3 text-[11px] text-[#8B95A5] whitespace-nowrap">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2 rounded-xs bg-[#22C55E]/70" />
              Appear
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2 rounded-xs bg-[#3882F6]/65" />
              Hold
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2 rounded-xs bg-[#F97316]/75" />
              Disappear
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setPxPerSec((z) => clamp(z - 18, 36, 200))}
              className="w-7 h-7 rounded-md flex items-center justify-center text-[#9AA4B2] hover:text-white hover:bg-[#1C222D] transition-colors cursor-pointer"
              aria-label="Zoom out timeline"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="w-10 text-center font-mono text-[11px] tabular-nums text-[#8B95A5]">
              {Math.round((pxPerSec / 92) * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setPxPerSec((z) => clamp(z + 18, 36, 200))}
              className="w-7 h-7 rounded-md flex items-center justify-center text-[#9AA4B2] hover:text-white hover:bg-[#1C222D] transition-colors cursor-pointer"
              aria-label="Zoom in timeline"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable Track Area */}
      <div className="flex-1 min-h-0 overflow-x-auto overflow-y-auto px-4">
        <div
          ref={trackAreaRef}
          className="relative min-h-full pb-4"
          style={{ width: `${timelineWidth}px` }}
        >
          {/* Time Ruler */}
          <div
            onPointerDown={handleRulerPointerDown}
            onPointerMove={handleRulerPointerMove}
            onPointerUp={handleRulerPointerUp}
            className="relative h-7 border-b border-[#1E242E] cursor-ew-resize"
          >
            {ticks.map((sec) => (
              <div
                key={sec}
                className="absolute top-0 bottom-0 flex flex-col justify-between"
                style={{ left: `${sec * pxPerSec}px` }}
              >
                <span className="font-mono text-[10px] tabular-nums text-[#6F7B8C] pl-1 pt-1">
                  {sec}s
                </span>
                <span className="w-px h-2 bg-[#2B3340]" />
              </div>
            ))}
          </div>

          {/* Total Limit Marker */}
          <div
            className="pointer-events-none absolute top-0 bottom-0 z-10 border-r border-dashed border-[#F59E0B]/70"
            style={{ left: `${totalLimit * pxPerSec}px` }}
          >
            <span className="absolute top-1 left-1 text-[10px] font-mono tabular-nums text-[#FBBF24] bg-[#101318]/90 px-1 rounded">
              Limit {formatShortSec(totalLimit)}
            </span>
          </div>

          {/* Text Scene Track Rows */}
          <div className="relative pt-3 space-y-2">
            {blocks.length === 0 ? (
              <div className="h-12 flex items-center text-xs text-[#6F7B8C]">
                Add a text scene to begin animating on the timeline.
              </div>
            ) : (
              blocks.map((block, idx) => {
                const isSelected = block.id === selectedBlockId;
                const leftPx = block.startTime * pxPerSec;
                const widthPx = Math.max(44, block.duration * pxPerSec);
                const inPct = clamp((block.animation.inDuration / Math.max(0.01, block.duration)) * 100, 0, 85);
                const outPct = clamp(
                  (block.animation.outDuration / Math.max(0.01, block.duration)) * 100,
                  0,
                  100 - inPct
                );
                const holdPct = Math.max(0, 100 - inPct - outPct);
                const snippet = block.text.replace(/\s+/g, ' ').trim() || `Scene ${idx + 1}`;

                return (
                  <div key={block.id} className="relative h-10">
                    {/* Track guide line */}
                    <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-px bg-[#191F28]" />

                    {/* Draggable Clip */}
                    <div
                      onPointerDown={(e) => startBlockDrag(e, block, 'move')}
                      onPointerMove={(e) => moveBlockDrag(e, block.id)}
                      onPointerUp={endBlockDrag}
                      className={`group absolute top-0 bottom-0 rounded-md overflow-hidden cursor-grab active:cursor-grabbing flex items-center border transition-colors ${
                        isSelected
                          ? 'border-[#3882F6] bg-[#1B2433] shadow-[0_0_0_1px_rgba(56,130,246,0.35)]'
                          : 'border-[#2A3342] bg-[#161B24] hover:border-[#3E4B61]'
                      }`}
                      style={{ left: `${leftPx}px`, width: `${widthPx}px` }}
                    >
                      {/* Phase segments background */}
                      <div className="pointer-events-none absolute inset-0 flex opacity-40">
                        <div
                          className="h-full bg-[#22C55E]"
                          style={{ width: `${inPct}%` }}
                        />
                        <div
                          className="h-full bg-[#3882F6]"
                          style={{ width: `${holdPct}%` }}
                        />
                        <div
                          className="h-full bg-[#F97316]"
                          style={{ width: `${outPct}%` }}
                        />
                      </div>

                      {/* Left Resize Handle */}
                      <div
                        onPointerDown={(e) => startBlockDrag(e, block, 'resize-left')}
                        onPointerMove={(e) => moveBlockDrag(e, block.id)}
                        onPointerUp={endBlockDrag}
                        className="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-white/25 z-10"
                        title="Trim start"
                      />

                      {/* Label */}
                      <div className="relative z-[1] px-2.5 flex items-center justify-between gap-2 w-full min-w-0 pointer-events-none">
                        <span className="text-[11px] font-medium text-[#F1F4F8] truncate">
                          {idx + 1}. {snippet}
                        </span>
                        {widthPx > 105 && (
                          <span className="font-mono text-[10px] tabular-nums text-[#CBD5E1] shrink-0">
                            {formatShortSec(block.duration)}
                          </span>
                        )}
                      </div>

                      {/* Right Resize Handle */}
                      <div
                        onPointerDown={(e) => startBlockDrag(e, block, 'resize-right')}
                        onPointerMove={(e) => moveBlockDrag(e, block.id)}
                        onPointerUp={endBlockDrag}
                        className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-white/25 z-10"
                        title="Drag to change duration"
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Playhead Vertical Line */}
          <div
            className="pointer-events-none absolute top-0 bottom-0 z-20"
            style={{ left: `${currentTime * pxPerSec}px` }}
          >
            <div className="w-2.5 h-2.5 -ml-[5px] bg-[#F1F4F8] rotate-45 -mt-0.5 rounded-[1px]" />
            <div className="w-px h-full bg-[#F1F4F8] -ml-[0.5px]" />
          </div>
        </div>
      </div>
    </div>
  );
}
