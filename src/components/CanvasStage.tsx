import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Frame,
  Pause,
  Play,
  Repeat,
  RotateCcw,
} from 'lucide-react';
import type { ProjectState } from '../types';
import { formatTimecode, getCanvasDimensions } from '../engine/easings';
import { ensureProjectFontsLoaded, renderFrame } from '../engine/renderer';

interface CanvasStageProps {
  project: ProjectState;
  currentTime: number;
  effectiveDuration: number;
  isPlaying: boolean;
  loop: boolean;
  onTogglePlay: () => void;
  onRestart: () => void;
  onStep: (deltaSeconds: number) => void;
  onToggleLoop: () => void;
  onToggleSafeGuides: () => void;
}

export function CanvasStage({
  project,
  currentTime,
  effectiveDuration,
  isPlaying,
  loop,
  onTogglePlay,
  onRestart,
  onStep,
  onToggleLoop,
  onToggleSafeGuides,
}: CanvasStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgImgRef = useRef<HTMLImageElement | null>(null);
  const [fontsTick, setFontsTick] = useState(0);
  const [imgTick, setImgTick] = useState(0);

  const dims = getCanvasDimensions(project.canvas.aspectRatio, project.canvas.resolution);
  // Keep live preview fast while preserving crisp sharpness
  const maxPreviewLongSide = 1280;
  const scaleFactor = Math.min(1, maxPreviewLongSide / Math.max(dims.width, dims.height));
  const previewW = Math.floor((dims.width * scaleFactor) / 2) * 2;
  const previewH = Math.floor((dims.height * scaleFactor) / 2) * 2;

  useEffect(() => {
    let active = true;
    ensureProjectFontsLoaded(project).then(() => {
      if (active) setFontsTick((t) => t + 1);
    });
    return () => {
      active = false;
    };
  }, [project.typography.fontFamily, project.typography.fontWeight]);

  useEffect(() => {
    if (project.background.type !== 'image' || !project.background.imageDataUrl) {
      bgImgRef.current = null;
      return;
    }
    const img = new Image();
    img.onload = () => {
      bgImgRef.current = img;
      setImgTick((t) => t + 1);
    };
    img.onerror = () => {
      bgImgRef.current = null;
    };
    img.src = project.background.imageDataUrl;
  }, [project.background.type, project.background.imageDataUrl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (canvas.width !== previewW || canvas.height !== previewH) {
      canvas.width = previewW;
      canvas.height = previewH;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    renderFrame(ctx, previewW, previewH, project, currentTime, {
      showSafeGuides: project.canvas.showSafeGuides,
      backgroundImage: bgImgRef.current,
    });
  }, [project, currentTime, previewW, previewH, fontsTick, imgTick]);

  const isVertical = project.canvas.aspectRatio === '9:16' || project.canvas.aspectRatio === '4:5';
  const aspectCss = project.canvas.aspectRatio.replace(':', ' / ');

  return (
    <section className="relative flex-1 min-w-0 min-h-0 flex flex-col studio-stage-grid">
      {/* Main Canvas Viewport */}
      <div className="flex-1 min-h-0 flex items-center justify-center p-5 md:p-8 overflow-hidden">
        <div
          className={`relative rounded-lg overflow-hidden shadow-[0_24px_70px_rgba(0,0,0,0.65)] ring-1 ring-white/10 transition-[aspect-ratio] duration-200 ${
            isVertical ? 'h-full max-h-[540px] w-auto' : 'w-full max-w-[920px] max-h-full'
          }`}
          style={{ aspectRatio: aspectCss }}
        >
          <canvas
            ref={canvasRef}
            width={previewW}
            height={previewH}
            onClick={onTogglePlay}
            className="w-full h-full block cursor-pointer"
            title="Click to play or pause"
          />
        </div>
      </div>

      {/* Transport Bar */}
      <div className="shrink-0 h-14 px-5 border-t border-[#1E242E] bg-[#0F1218]/95 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-mono text-xs tabular-nums text-[#F1F4F8] whitespace-nowrap">
            {formatTimecode(currentTime)}
          </span>
          <span className="text-[#4B5565] text-xs" aria-hidden="true">
            /
          </span>
          <span className="font-mono text-xs tabular-nums text-[#8B95A5] whitespace-nowrap">
            {formatTimecode(effectiveDuration)}
          </span>
          <span className="hidden sm:inline text-[#4B5565] text-xs" aria-hidden="true">
            ·
          </span>
          <span className="hidden sm:inline font-mono text-xs tabular-nums text-[#8B95A5] whitespace-nowrap">
            {dims.width}×{dims.height} · {project.canvas.fps} fps
          </span>
        </div>

        {/* Center Playback Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onRestart}
            className="w-8 h-8 rounded-md flex items-center justify-center text-[#A0AAB8] hover:text-white hover:bg-[#1C222D] transition-colors cursor-pointer"
            aria-label="Restart playback"
            title="Restart (R)"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onStep(-0.1)}
            className="w-8 h-8 rounded-md flex items-center justify-center text-[#A0AAB8] hover:text-white hover:bg-[#1C222D] transition-colors cursor-pointer"
            aria-label="Step back 0.1 seconds"
            title="Back 0.1s (←)"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            className="h-9 px-4 rounded-md bg-[#F1F4F8] hover:bg-white text-[#0B0D10] font-medium text-xs flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            aria-label={isPlaying ? 'Pause' : 'Play'}
            title="Play / Pause (Space)"
          >
            {isPlaying ? (
              <>
                <Pause className="w-3.5 h-3.5 fill-current" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Play</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => onStep(0.1)}
            className="w-8 h-8 rounded-md flex items-center justify-center text-[#A0AAB8] hover:text-white hover:bg-[#1C222D] transition-colors cursor-pointer"
            aria-label="Step forward 0.1 seconds"
            title="Forward 0.1s (→)"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Right Stage Toggles */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleLoop}
            className={`h-8 px-2.5 rounded-md flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              loop
                ? 'bg-[#3882F6]/18 text-[#7AB0FF]'
                : 'text-[#8B95A5] hover:text-white hover:bg-[#1C222D]'
            }`}
            aria-pressed={loop}
            title="Loop playback"
          >
            <Repeat className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Loop</span>
          </button>
          <button
            type="button"
            onClick={onToggleSafeGuides}
            className={`h-8 px-2.5 rounded-md flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              project.canvas.showSafeGuides
                ? 'bg-[#3882F6]/18 text-[#7AB0FF]'
                : 'text-[#8B95A5] hover:text-white hover:bg-[#1C222D]'
            }`}
            aria-pressed={project.canvas.showSafeGuides}
            title="Preview safe margins (hidden on export)"
          >
            <Frame className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Guides</span>
          </button>
        </div>
      </div>
    </section>
  );
}
