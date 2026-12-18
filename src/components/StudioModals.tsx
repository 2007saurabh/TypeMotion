import { Check, Download, FolderOpen, Loader2, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { GRADIENT_PRESETS, STUDIO_TEMPLATES } from '../presets';
import type { ExportProgress, ExportResult } from '../engine/exporter';
import type { ProjectState, SavedProjectMeta, StudioTemplate } from '../types';
import { formatShortSec, getCanvasDimensions } from '../engine/easings';

interface TemplatesModalProps {
  open: boolean;
  onClose: () => void;
  onSelectTemplate: (template: StudioTemplate) => void;
}

export function TemplatesModal({ open, onClose, onSelectTemplate }: TemplatesModalProps) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[85vh] rounded-xl bg-[#12151B] border border-[#242B37] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-[#1E242E] flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#F8FAFC]">Starter Templates</h2>
            <p className="text-xs text-[#8B95A5] mt-0.5">
              Choose a ready-made text animation layout and replace the script with your own.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-md flex items-center justify-center text-[#9AA4B2] hover:text-white hover:bg-[#1E2530] cursor-pointer"
            aria-label="Close templates"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-4">
          {STUDIO_TEMPLATES.map((tpl) => {
            const bg = tpl.project.background;
            const grad = GRADIENT_PRESETS.find((g) => g.id === bg.gradientId);
            const previewStyle =
              bg.type === 'chroma'
                ? { backgroundColor: '#00FF00' }
                : bg.type === 'solid'
                  ? { backgroundColor: bg.solidColor }
                  : {
                      backgroundImage: `linear-gradient(${grad?.angle ?? 145}deg, ${(grad?.stops ?? ['#0B0D10', '#161C27']).join(', ')})`,
                    };
            const firstText = tpl.project.blocks[0]?.text.split('\n')[0] || tpl.name;
            const isLight = bg.gradientId === 'editorial-paper';

            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => {
                  onSelectTemplate(tpl);
                  onClose();
                }}
                className="group text-left rounded-lg overflow-hidden border border-[#232A36] hover:border-[#3882F6] bg-[#0E1117] transition-colors cursor-pointer flex flex-col"
              >
                <div
                  className="h-28 px-4 flex items-center justify-center overflow-hidden"
                  style={previewStyle}
                >
                  <span
                    className={`text-sm font-bold text-center line-clamp-2 ${
                      bg.type === 'chroma'
                        ? 'bg-[#111827] text-white px-2.5 py-1'
                        : isLight
                          ? 'text-[#14171D]'
                          : 'text-white'
                    }`}
                    style={{ fontFamily: `"${tpl.project.typography.fontFamily}", sans-serif` }}
                  >
                    {firstText}
                  </span>
                </div>
                <div className="p-3.5 flex-1 flex flex-col">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#F1F4F8] truncate">
                      {tpl.name}
                    </span>
                    <span className="text-[11px] text-[#7D8796] shrink-0">
                      {tpl.category}
                    </span>
                  </div>
                  <p className="text-xs text-[#8B95A5] mt-1 leading-relaxed">
                    {tpl.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface ProjectsModalProps {
  open: boolean;
  currentProject: ProjectState;
  savedProjects: SavedProjectMeta[];
  onClose: () => void;
  onSaveCurrent: (customName: string) => void;
  onLoadProject: (project: ProjectState) => void;
  onDeleteProject: (id: string) => void;
}

export function ProjectsModal({
  open,
  currentProject,
  savedProjects,
  onClose,
  onSaveCurrent,
  onLoadProject,
  onDeleteProject,
}: ProjectsModalProps) {
  const [nameInput, setNameInput] = useState(currentProject.name);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[82vh] rounded-xl bg-[#12151B] border border-[#242B37] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-[#1E242E] flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#F8FAFC]">Saved Projects</h2>
            <p className="text-xs text-[#8B95A5] mt-0.5">
              Stored locally in your browser so you can resume editing anytime.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-md flex items-center justify-center text-[#9AA4B2] hover:text-white hover:bg-[#1E2530] cursor-pointer"
            aria-label="Close saved projects"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-4 border-b border-[#1E242E] flex items-center gap-2">
          <input
            type="text"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            placeholder="Project name"
            className="flex-1 h-9 px-3 rounded-md bg-[#0B0D10] border border-[#28303E] text-sm text-[#F1F4F8] focus:outline-none focus:border-[#3882F6]"
          />
          <button
            type="button"
            onClick={() => {
              onSaveCurrent(nameInput.trim() || currentProject.name);
            }}
            className="h-9 px-4 rounded-md bg-[#F1F4F8] hover:bg-white text-[#0B0D10] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors"
          >
            Save Draft
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-2 flex-1">
          {savedProjects.length === 0 ? (
            <div className="py-10 text-center space-y-1.5">
              <FolderOpen className="w-7 h-7 text-[#4B5565] mx-auto" />
              <p className="text-sm text-[#9AA4B2]">No saved drafts yet</p>
              <p className="text-xs text-[#6B7586]">
                Save your current animation above to revisit it later.
              </p>
            </div>
          ) : (
            savedProjects.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 px-3.5 py-3 rounded-lg bg-[#0E1117] border border-[#202632] hover:border-[#333F52] transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[#F1F4F8] truncate">
                    {item.name}
                  </div>
                  <div className="text-xs text-[#7D8796] mt-0.5 tabular-nums">
                    {item.aspectRatio} · {item.blockCount} scenes · {formatShortSec(item.totalDuration)}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      onLoadProject(item.project);
                      onClose();
                    }}
                    className="h-8 px-3 rounded-md bg-[#1C222D] hover:bg-[#262F3E] text-xs font-medium text-[#F1F4F8] cursor-pointer whitespace-nowrap"
                  >
                    Open
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteProject(item.id)}
                    className="w-8 h-8 rounded-md flex items-center justify-center text-[#7D8796] hover:text-[#F87171] hover:bg-[#1C222D] cursor-pointer"
                    aria-label={`Delete ${item.name}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

interface ExportModalProps {
  open: boolean;
  project: ProjectState;
  effectiveDuration: number;
  actualEndTime: number;
  isExporting: boolean;
  progress: ExportProgress | null;
  result: ExportResult | null;
  error: string | null;
  onClose: () => void;
  onRenameProject: (name: string) => void;
  onStartExport: (durationToExport: number) => void;
  onCancelExport: () => void;
  onDownloadAgain: () => void;
  onUpdateCanvas: (patch: Partial<ProjectState['canvas']>) => void;
}

export function ExportModal({
  open,
  project,
  effectiveDuration,
  actualEndTime,
  isExporting,
  progress,
  result,
  error,
  onClose,
  onRenameProject,
  onStartExport,
  onCancelExport,
  onDownloadAgain,
  onUpdateCanvas,
}: ExportModalProps) {
  const [useLimitDuration, setUseLimitDuration] = useState(true);

  if (!open) return null;

  const dims = getCanvasDimensions(project.canvas.aspectRatio, project.canvas.resolution);
  const chosenDuration = useLimitDuration ? project.canvas.totalDurationLimit : Math.max(1, actualEndTime);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={() => {
        if (!isExporting) onClose();
      }}
    >
      <div
        className="w-full max-w-md rounded-xl bg-[#12151B] border border-[#242B37] overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-[#1E242E] flex items-center justify-between">
          <h2 className="text-base font-semibold text-[#F8FAFC]">Export Video (MP4)</h2>
          {!isExporting && (
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-md flex items-center justify-center text-[#9AA4B2] hover:text-white hover:bg-[#1E2530] cursor-pointer"
              aria-label="Close export modal"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="p-6 space-y-5">
          {isExporting && progress ? (
            <div className="space-y-4 py-2">
              <div className="flex items-center justify-between text-sm">
                <span className="flex items-center gap-2 text-[#F1F4F8] font-medium">
                  <Loader2 className="w-4 h-4 animate-spin text-[#3882F6]" />
                  {progress.phase === 'preparing'
                    ? 'Preparing fonts & canvas…'
                    : progress.phase === 'finalizing'
                      ? 'Muxing MP4 container…'
                      : 'Encoding video frames…'}
                </span>
                <span className="font-mono text-xs tabular-nums text-[#CBD5E1]">
                  {progress.percent}%
                </span>
              </div>

              <div className="w-full h-2 rounded-full bg-[#1E242E] overflow-hidden">
                <div
                  className="h-full bg-[#3882F6] transition-all duration-150"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-xs text-[#8B95A5] font-mono tabular-nums">
                <span>
                  Frame {progress.currentFrame} / {progress.totalFrames}
                </span>
                <span>
                  {dims.width}×{dims.height} · {project.canvas.fps} fps
                </span>
              </div>

              <button
                type="button"
                onClick={onCancelExport}
                className="w-full h-9 rounded-md bg-[#1C222D] hover:bg-[#273040] text-xs font-medium text-[#E2E8F0] cursor-pointer transition-colors"
              >
                Cancel Export
              </button>
            </div>
          ) : result ? (
            <div className="space-y-4 py-1">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-full bg-[#16A34A]/20 text-[#4ADE80] flex items-center justify-center shrink-0">
                  <Check className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#F8FAFC]">
                    Video ready &amp; downloaded
                  </div>
                  <div className="text-xs text-[#8B95A5] mt-1 font-mono tabular-nums break-all">
                    {result.filename} · {(result.blob.size / (1024 * 1024)).toFixed(2)} MB
                  </div>
                  <div className="text-xs text-[#7D8796] mt-0.5 tabular-nums">
                    {result.width}×{result.height} · {result.fps} fps · {formatShortSec(result.duration)}
                  </div>
                </div>
              </div>

              {result.extension === 'webm' && (
                <p className="text-xs text-[#FBBF24] bg-[#D97706]/10 border border-[#D97706]/30 rounded-md p-3">
                  This browser lacks native H.264 MP4 encoding, so the video was saved as WebM. For direct MP4 output, open this app in Chrome or Edge.
                </p>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={onDownloadAgain}
                  className="flex-1 h-10 rounded-md bg-[#F1F4F8] hover:bg-white text-[#0B0D10] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <Download className="w-4 h-4" />
                  <span>Download {result.extension.toUpperCase()} Again</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="h-10 px-4 rounded-md bg-[#1C222D] hover:bg-[#262F3E] text-xs font-medium text-[#E2E8F0] cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <>
              <label className="space-y-1.5 block">
                <span className="text-xs text-[#9AA4B2]">File Name</span>
                <input
                  type="text"
                  value={project.name}
                  onChange={(e) => onRenameProject(e.target.value)}
                  className="w-full h-9 px-3 rounded-md bg-[#0B0D10] border border-[#28303E] text-sm text-[#F1F4F8] focus:outline-none focus:border-[#3882F6]"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <span className="text-xs text-[#9AA4B2]">Resolution</span>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-[#0B0D10] rounded-md">
                    {(['720p', '1080p'] as const).map((res) => (
                      <button
                        key={res}
                        type="button"
                        onClick={() => onUpdateCanvas({ resolution: res })}
                        className={`h-7 rounded text-xs font-mono cursor-pointer transition-colors ${
                          project.canvas.resolution === res
                            ? 'bg-[#1F2734] text-white'
                            : 'text-[#8B95A5] hover:text-white'
                        }`}
                      >
                        {res}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <span className="text-xs text-[#9AA4B2]">Frame Rate</span>
                  <div className="grid grid-cols-3 gap-1 p-1 bg-[#0B0D10] rounded-md">
                    {([24, 30, 60] as const).map((fps) => (
                      <button
                        key={fps}
                        type="button"
                        onClick={() => onUpdateCanvas({ fps })}
                        className={`h-7 rounded text-xs font-mono cursor-pointer transition-colors ${
                          project.canvas.fps === fps
                            ? 'bg-[#1F2734] text-white'
                            : 'text-[#8B95A5] hover:text-white'
                        }`}
                      >
                        {fps}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <span className="text-xs text-[#9AA4B2]">Export Length</span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setUseLimitDuration(true)}
                    className={`p-2.5 rounded-md border text-left cursor-pointer transition-colors ${
                      useLimitDuration
                        ? 'bg-[#1A2535] border-[#3882F6] text-white'
                        : 'bg-[#0E1117] border-[#202632] text-[#A0AAB8]'
                    }`}
                  >
                    <div className="text-xs font-medium">Time Limit</div>
                    <div className="font-mono text-[11px] text-[#8B95A5] mt-0.5 tabular-nums">
                      {formatShortSec(project.canvas.totalDurationLimit)} exact
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setUseLimitDuration(false)}
                    className={`p-2.5 rounded-md border text-left cursor-pointer transition-colors ${
                      !useLimitDuration
                        ? 'bg-[#1A2535] border-[#3882F6] text-white'
                        : 'bg-[#0E1117] border-[#202632] text-[#A0AAB8]'
                    }`}
                  >
                    <div className="text-xs font-medium">Full Sequence</div>
                    <div className="font-mono text-[11px] text-[#8B95A5] mt-0.5 tabular-nums">
                      {formatShortSec(effectiveDuration)} total
                    </div>
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs text-[#8B95A5] pt-2 border-t border-[#1E242E] font-mono tabular-nums">
                <span>
                  {project.canvas.aspectRatio} · {dims.width}×{dims.height}
                </span>
                <span>{Math.round(chosenDuration * project.canvas.fps)} frames</span>
              </div>

              {error && (
                <p className="text-xs text-[#FCA5A5] bg-[#DC2626]/12 border border-[#DC2626]/35 rounded-md p-3">
                  {error}
                </p>
              )}

              <button
                type="button"
                onClick={() => onStartExport(chosenDuration)}
                className="w-full h-10 rounded-md bg-[#3882F6] hover:bg-[#4B90FA] text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Render &amp; Download MP4</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
