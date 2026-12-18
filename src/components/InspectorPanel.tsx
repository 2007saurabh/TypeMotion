import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Copy,
  Play,
  Plus,
  SplitSquareHorizontal,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  APPEAR_ANIMATIONS,
  DISAPPEAR_ANIMATIONS,
  EASING_OPTIONS,
  EMPHASIS_MOTIONS,
  FONT_OPTIONS,
  GRADIENT_PRESETS,
  TEXT_SWATCHES,
} from '../presets';
import type {
  AspectRatioId,
  BackgroundStyle,
  CanvasSettings,
  Granularity,
  ProjectState,
  TextAnimationConfig,
  TextBackdrop,
  TextBlock,
  TypographyStyle,
} from '../types';
import { clamp, formatShortSec, splitTextIntoSegments } from '../engine/easings';

export type InspectorTab = 'script' | 'animate' | 'style';

interface InspectorPanelProps {
  activeTab: InspectorTab;
  onTabChange: (tab: InspectorTab) => void;
  project: ProjectState;
  selectedBlock: TextBlock | null;
  onSelectBlock: (id: string) => void;
  onUpdateBlock: (id: string, patch: Partial<TextBlock>) => void;
  onUpdateBlockAnimation: (id: string, patch: Partial<TextAnimationConfig>) => void;
  onApplyAnimationToAll: (anim: TextAnimationConfig) => void;
  onAddBlock: () => void;
  onDuplicateBlock: (id: string) => void;
  onDeleteBlock: (id: string) => void;
  onMoveBlock: (id: string, direction: -1 | 1) => void;
  onSplitParagraph: (segments: string[], replaceAll: boolean) => void;
  onUpdateTypography: (patch: Partial<TypographyStyle>) => void;
  onUpdateBackground: (patch: Partial<BackgroundStyle>) => void;
  onUpdateCanvas: (patch: Partial<CanvasSettings>) => void;
  onPreviewBlock: (block: TextBlock) => void;
}

const ASPECT_OPTIONS: Array<{ id: AspectRatioId; label: string; sub: string }> = [
  { id: '16:9', label: '16:9', sub: 'YouTube' },
  { id: '9:16', label: '9:16', sub: 'Reels' },
  { id: '1:1', label: '1:1', sub: 'Square' },
  { id: '4:5', label: '4:5', sub: 'Portrait' },
];

const BACKDROP_OPTIONS: Array<{ id: TextBackdrop; label: string }> = [
  { id: 'none', label: 'Clean' },
  { id: 'shadow', label: 'Shadow' },
  { id: 'outline', label: 'Outline' },
  { id: 'line-box', label: 'Line Box' },
  { id: 'card', label: 'Card' },
  { id: 'highlight-bar', label: 'Bar' },
];

export function InspectorPanel({
  activeTab,
  onTabChange,
  project,
  selectedBlock,
  onSelectBlock,
  onUpdateBlock,
  onUpdateBlockAnimation,
  onApplyAnimationToAll,
  onAddBlock,
  onDuplicateBlock,
  onDeleteBlock,
  onMoveBlock,
  onSplitParagraph,
  onUpdateTypography,
  onUpdateBackground,
  onUpdateCanvas,
  onPreviewBlock,
}: InspectorPanelProps) {
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteDraft, setPasteDraft] = useState('');
  const [splitMode, setSplitMode] = useState<'sentence' | 'line' | 'chunk'>('sentence');
  const [appliedFlash, setAppliedFlash] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleRunSplit = () => {
    const segments = splitTextIntoSegments(pasteDraft, splitMode);
    if (segments.length === 0) return;
    onSplitParagraph(segments, true);
    setPasteOpen(false);
    setPasteDraft('');
  };

  const handleImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUpdateBackground({ type: 'image', imageDataUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleApplyAllClick = () => {
    if (!selectedBlock) return;
    onApplyAnimationToAll(selectedBlock.animation);
    setAppliedFlash(true);
    setTimeout(() => setAppliedFlash(false), 1400);
  };

  const selectedFont = FONT_OPTIONS.find((f) => f.family === project.typography.fontFamily) || FONT_OPTIONS[0];

  return (
    <aside className="w-full lg:w-[356px] xl:w-[380px] shrink-0 border-b lg:border-b-0 lg:border-r border-[#1E242E] bg-[#12151B] flex flex-col min-h-0 max-h-[55vh] lg:max-h-none">
      {/* Segmented Inspector Tabs */}
      <div className="shrink-0 p-3 border-b border-[#1E242E]">
        <div className="grid grid-cols-3 gap-1 p-1 bg-[#0B0D10] rounded-lg">
          {(['script', 'animate', 'style'] as InspectorTab[]).map((tab) => {
            const active = activeTab === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => onTabChange(tab)}
                className={`h-8 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#1D232E] text-[#F8FAFC]'
                    : 'text-[#8B95A5] hover:text-[#E2E8F0]'
                }`}
              >
                {tab}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Inspector Body */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-6">
        {activeTab === 'script' && (
          <>
            {/* Quick Paragraph / Sentence Splitter */}
            <div className="space-y-3 pb-5 border-b border-[#1E242E]">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold text-[#CBD5E1]">
                  Text &amp; Paragraph Input
                </h2>
                <button
                  type="button"
                  onClick={() => setPasteOpen((v) => !v)}
                  className="h-7 px-2.5 rounded-md bg-[#1C222D] hover:bg-[#262E3D] text-[#E2E8F0] text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <SplitSquareHorizontal className="w-3.5 h-3.5" />
                  <span>{pasteOpen ? 'Close Splitter' : 'Split Paragraph'}</span>
                </button>
              </div>

              {pasteOpen ? (
                <div className="space-y-3 pt-1">
                  <textarea
                    rows={4}
                    value={pasteDraft}
                    onChange={(e) => setPasteDraft(e.target.value)}
                    placeholder="Paste a paragraph or multiple sentences. Each part will become a timed animated scene."
                    className="w-full px-3 py-2.5 rounded-lg bg-[#0D1015] border border-[#28303E] text-sm text-[#F1F4F8] placeholder:text-[#5B6472] focus:outline-none focus:border-[#3882F6] resize-none leading-relaxed"
                  />
                  <div className="grid grid-cols-3 gap-1 p-1 bg-[#0B0D10] rounded-lg">
                    {(
                      [
                        { id: 'sentence', label: 'Sentences' },
                        { id: 'line', label: 'Lines' },
                        { id: 'chunk', label: 'Captions' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setSplitMode(m.id)}
                        className={`h-7 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          splitMode === m.id
                            ? 'bg-[#1F2734] text-white'
                            : 'text-[#8B95A5] hover:text-white'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-[#7D8796]">
                      {splitTextIntoSegments(pasteDraft, splitMode).length} scenes detected
                    </span>
                    <button
                      type="button"
                      onClick={handleRunSplit}
                      disabled={splitTextIntoSegments(pasteDraft, splitMode).length === 0}
                      className="h-8 px-3.5 rounded-md bg-[#3882F6] hover:bg-[#4B90FA] disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Create Scenes
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-[#7D8796] leading-relaxed">
                  Edit individual scenes below, or click <strong className="text-[#CBD5E1] font-medium">Split Paragraph</strong> to paste a full script and turn it into timed clips.
                </p>
              )}
            </div>

            {/* Scene List */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#CBD5E1]">
                  Scenes ({project.blocks.length})
                </span>
                <button
                  type="button"
                  onClick={onAddBlock}
                  className="text-xs font-medium text-[#7AB0FF] hover:text-[#9BC3FF] flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Scene</span>
                </button>
              </div>

              <div className="space-y-2.5">
                {project.blocks.map((block, index) => {
                  const isSelected = selectedBlock?.id === block.id;
                  return (
                    <div
                      key={block.id}
                      onClick={() => onSelectBlock(block.id)}
                      className={`rounded-lg p-3 border transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#171C25] border-[#3882F6]/80'
                          : 'bg-[#0E1117] border-[#202632] hover:border-[#2F394A]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="text-[11px] font-medium text-[#9AA4B2] tabular-nums">
                          Scene {index + 1} · {formatShortSec(block.startTime)} – {formatShortSec(block.startTime + block.duration)}
                        </span>
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onMoveBlock(block.id, -1);
                            }}
                            disabled={index === 0}
                            className="w-6 h-6 rounded flex items-center justify-center text-[#7D8796] hover:text-white hover:bg-[#232A36] disabled:opacity-30 cursor-pointer"
                            title="Move up"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onMoveBlock(block.id, 1);
                            }}
                            disabled={index === project.blocks.length - 1}
                            className="w-6 h-6 rounded flex items-center justify-center text-[#7D8796] hover:text-white hover:bg-[#232A36] disabled:opacity-30 cursor-pointer"
                            title="Move down"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDuplicateBlock(block.id);
                            }}
                            className="w-6 h-6 rounded flex items-center justify-center text-[#7D8796] hover:text-white hover:bg-[#232A36] cursor-pointer"
                            title="Duplicate scene"
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteBlock(block.id);
                            }}
                            disabled={project.blocks.length <= 1}
                            className="w-6 h-6 rounded flex items-center justify-center text-[#7D8796] hover:text-[#F87171] hover:bg-[#232A36] disabled:opacity-30 cursor-pointer"
                            title="Delete scene"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      <textarea
                        rows={isSelected ? 3 : 2}
                        value={block.text}
                        onChange={(e) => onUpdateBlock(block.id, { text: e.target.value })}
                        placeholder="Enter a sentence or paragraph..."
                        className="w-full px-2.5 py-2 rounded-md bg-[#0B0D10] border border-[#232A36] text-sm text-[#F1F4F8] placeholder:text-[#525B69] focus:outline-none focus:border-[#3882F6] resize-none leading-snug"
                      />

                      {isSelected && (
                        <div className="mt-3 pt-3 border-t border-[#232A36] space-y-3">
                          <div className="grid grid-cols-2 gap-2.5">
                            <label className="space-y-1 block">
                              <span className="text-[11px] text-[#8B95A5]">Start (s)</span>
                              <input
                                type="number"
                                min={0}
                                max={120}
                                step={0.1}
                                value={block.startTime}
                                onChange={(e) => {
                                  const v = parseFloat(e.target.value);
                                  if (!Number.isNaN(v)) {
                                    onUpdateBlock(block.id, { startTime: Math.max(0, Number(v.toFixed(2))) });
                                  }
                                }}
                                className="w-full h-8 px-2.5 rounded-md bg-[#0B0D10] border border-[#232A36] text-xs font-mono tabular-nums text-[#F1F4F8] focus:outline-none focus:border-[#3882F6]"
                              />
                            </label>
                            <label className="space-y-1 block">
                              <span className="text-[11px] text-[#8B95A5]">Duration (s)</span>
                              <input
                                type="number"
                                min={0.5}
                                max={60}
                                step={0.1}
                                value={block.duration}
                                onChange={(e) => {
                                  const v = parseFloat(e.target.value);
                                  if (!Number.isNaN(v)) {
                                    onUpdateBlock(block.id, { duration: clamp(Number(v.toFixed(2)), 0.5, 60) });
                                  }
                                }}
                                className="w-full h-8 px-2.5 rounded-md bg-[#0B0D10] border border-[#232A36] text-xs font-mono tabular-nums text-[#F1F4F8] focus:outline-none focus:border-[#3882F6]"
                              />
                            </label>
                          </div>

                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-[#8B95A5]">Vertical Position</span>
                              <span className="font-mono tabular-nums text-[#CBD5E1]">
                                {Math.round(block.positionY * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={-0.38}
                              max={0.38}
                              step={0.01}
                              value={block.positionY}
                              onChange={(e) => onUpdateBlock(block.id, { positionY: parseFloat(e.target.value) })}
                              className="studio-slider"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {activeTab === 'animate' && selectedBlock && (
          <>
            {/* Preview & Apply All Row */}
            <div className="flex items-center justify-between gap-2 pb-4 border-b border-[#1E242E]">
              <button
                type="button"
                onClick={() => onPreviewBlock(selectedBlock)}
                className="h-8 px-3 rounded-md bg-[#F1F4F8] hover:bg-white text-[#0B0D10] text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
              >
                <Play className="w-3 h-3 fill-current" />
                <span>Replay Scene</span>
              </button>
              <button
                type="button"
                onClick={handleApplyAllClick}
                className="h-8 px-3 rounded-md bg-[#1C222D] hover:bg-[#262E3D] text-[#E2E8F0] text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 transition-colors"
              >
                {appliedFlash ? 'Applied to All' : 'Apply to All'}
              </button>
            </div>

            {/* Granularity */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-[#CBD5E1]">Animate By</h3>
              </div>
              <div className="grid grid-cols-4 gap-1 p-1 bg-[#0B0D10] rounded-lg">
                {(
                  [
                    { id: 'block', label: 'Block' },
                    { id: 'line', label: 'Line' },
                    { id: 'word', label: 'Word' },
                    { id: 'char', label: 'Char' },
                  ] as Array<{ id: Granularity; label: string }>
                ).map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => onUpdateBlockAnimation(selectedBlock.id, { granularity: g.id })}
                    className={`h-8 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      selectedBlock.animation.granularity === g.id
                        ? 'bg-[#1F2734] text-white'
                        : 'text-[#8B95A5] hover:text-white'
                    }`}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Appear Animation Picker */}
            <div className="space-y-2.5 pt-2 border-t border-[#1E242E]">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-[#CBD5E1]">Appear Animation (In)</h3>
                <span className="font-mono text-[11px] tabular-nums text-[#4ADE80]">
                  {formatShortSec(selectedBlock.animation.inDuration)}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {APPEAR_ANIMATIONS.map((opt) => {
                  const active = selectedBlock.animation.appear === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        onUpdateBlockAnimation(selectedBlock.id, { appear: opt.id });
                        onPreviewBlock({
                          ...selectedBlock,
                          animation: { ...selectedBlock.animation, appear: opt.id },
                        });
                      }}
                      className={`px-2.5 py-2 rounded-md text-left border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#1A2535] border-[#3882F6] text-white'
                          : 'bg-[#0E1117] border-[#202632] text-[#CBD5E1] hover:border-[#344054]'
                      }`}
                    >
                      <div className="text-xs font-medium truncate">{opt.label}</div>
                      <div className="text-[10px] text-[#7D8796] truncate">{opt.shortDesc}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Disappear Animation Picker */}
            <div className="space-y-2.5 pt-2 border-t border-[#1E242E]">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-[#CBD5E1]">Disappear Animation (Out)</h3>
                <span className="font-mono text-[11px] tabular-nums text-[#FB923C]">
                  {formatShortSec(selectedBlock.animation.outDuration)}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {DISAPPEAR_ANIMATIONS.map((opt) => {
                  const active = selectedBlock.animation.disappear === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        onUpdateBlockAnimation(selectedBlock.id, { disappear: opt.id });
                      }}
                      className={`px-2.5 py-2 rounded-md text-left border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#291C16] border-[#F97316] text-white'
                          : 'bg-[#0E1117] border-[#202632] text-[#CBD5E1] hover:border-[#344054]'
                      }`}
                    >
                      <div className="text-xs font-medium truncate">{opt.label}</div>
                      <div className="text-[10px] text-[#7D8796] truncate">{opt.shortDesc}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Timing & Motion Sliders */}
            <div className="space-y-4 pt-3 border-t border-[#1E242E]">
              <h3 className="text-xs font-semibold text-[#CBD5E1]">Timing &amp; Pacing</h3>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#9AA4B2]">Appear Duration</span>
                  <span className="font-mono tabular-nums text-[#F1F4F8]">
                    {selectedBlock.animation.inDuration.toFixed(2)}s
                  </span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={Math.max(0.5, Number((selectedBlock.duration * 0.8).toFixed(2)))}
                  step={0.05}
                  value={selectedBlock.animation.inDuration}
                  onChange={(e) =>
                    onUpdateBlockAnimation(selectedBlock.id, { inDuration: parseFloat(e.target.value) })
                  }
                  className="studio-slider"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#9AA4B2]">Disappear Duration</span>
                  <span className="font-mono tabular-nums text-[#F1F4F8]">
                    {selectedBlock.animation.outDuration.toFixed(2)}s
                  </span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={Math.max(0.5, Number((selectedBlock.duration * 0.7).toFixed(2)))}
                  step={0.05}
                  value={selectedBlock.animation.outDuration}
                  onChange={(e) =>
                    onUpdateBlockAnimation(selectedBlock.id, { outDuration: parseFloat(e.target.value) })
                  }
                  className="studio-slider"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#9AA4B2]">Stagger Spread</span>
                  <span className="font-mono tabular-nums text-[#F1F4F8]">
                    {Math.round(selectedBlock.animation.stagger * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.75}
                  step={0.05}
                  value={selectedBlock.animation.stagger}
                  onChange={(e) =>
                    onUpdateBlockAnimation(selectedBlock.id, { stagger: parseFloat(e.target.value) })
                  }
                  className="studio-slider"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <label className="space-y-1 block">
                  <span className="text-[11px] text-[#9AA4B2]">Easing Curve</span>
                  <select
                    value={selectedBlock.animation.easing}
                    onChange={(e) =>
                      onUpdateBlockAnimation(selectedBlock.id, {
                        easing: e.target.value as TextAnimationConfig['easing'],
                      })
                    }
                    className="w-full h-8 px-2 rounded-md bg-[#0B0D10] border border-[#28303E] text-xs text-[#F1F4F8] focus:outline-none focus:border-[#3882F6]"
                  >
                    {EASING_OPTIONS.map((eo) => (
                      <option key={eo.id} value={eo.id}>
                        {eo.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1 block">
                  <span className="text-[11px] text-[#9AA4B2]">Hold Motion</span>
                  <select
                    value={selectedBlock.animation.emphasis}
                    onChange={(e) =>
                      onUpdateBlockAnimation(selectedBlock.id, {
                        emphasis: e.target.value as TextAnimationConfig['emphasis'],
                      })
                    }
                    className="w-full h-8 px-2 rounded-md bg-[#0B0D10] border border-[#28303E] text-xs text-[#F1F4F8] focus:outline-none focus:border-[#3882F6]"
                  >
                    {EMPHASIS_MOTIONS.map((em) => (
                      <option key={em.id} value={em.id}>
                        {em.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          </>
        )}

        {activeTab === 'style' && (
          <>
            {/* Frame Format */}
            <div className="space-y-3 pb-5 border-b border-[#1E242E]">
              <h3 className="text-xs font-semibold text-[#CBD5E1]">Video Format</h3>
              <div className="grid grid-cols-4 gap-1.5">
                {ASPECT_OPTIONS.map((opt) => {
                  const active = project.canvas.aspectRatio === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateCanvas({ aspectRatio: opt.id })}
                      className={`py-2 px-1.5 rounded-md border text-center transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#1A2535] border-[#3882F6] text-white'
                          : 'bg-[#0E1117] border-[#202632] text-[#A0AAB8] hover:border-[#344054]'
                      }`}
                    >
                      <div className="font-mono text-xs font-medium">{opt.label}</div>
                      <div className="text-[10px] text-[#7D8796]">{opt.sub}</div>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <span className="text-[11px] text-[#9AA4B2]">Resolution</span>
                  <div className="grid grid-cols-2 gap-1 p-0.5 bg-[#0B0D10] rounded-md">
                    {(['720p', '1080p'] as const).map((res) => (
                      <button
                        key={res}
                        type="button"
                        onClick={() => onUpdateCanvas({ resolution: res })}
                        className={`h-7 rounded text-xs font-mono transition-colors cursor-pointer ${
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

                <div className="space-y-1">
                  <span className="text-[11px] text-[#9AA4B2]">Frame Rate</span>
                  <div className="grid grid-cols-3 gap-1 p-0.5 bg-[#0B0D10] rounded-md">
                    {([24, 30, 60] as const).map((fps) => (
                      <button
                        key={fps}
                        type="button"
                        onClick={() => onUpdateCanvas({ fps })}
                        className={`h-7 rounded text-xs font-mono transition-colors cursor-pointer ${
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
            </div>

            {/* Typography */}
            <div className="space-y-3.5 pb-5 border-b border-[#1E242E]">
              <h3 className="text-xs font-semibold text-[#CBD5E1]">Typography</h3>

              <label className="space-y-1 block">
                <span className="text-[11px] text-[#9AA4B2]">Font Family</span>
                <select
                  value={project.typography.fontFamily}
                  onChange={(e) => {
                    const nextFont = FONT_OPTIONS.find((f) => f.family === e.target.value);
                    const nextWeight =
                      nextFont && !nextFont.weights.includes(project.typography.fontWeight)
                        ? nextFont.weights[nextFont.weights.length - 1]
                        : project.typography.fontWeight;
                    onUpdateTypography({ fontFamily: e.target.value, fontWeight: nextWeight });
                  }}
                  className="w-full h-9 px-2.5 rounded-md bg-[#0B0D10] border border-[#28303E] text-sm text-[#F1F4F8] focus:outline-none focus:border-[#3882F6]"
                >
                  {FONT_OPTIONS.map((f) => (
                    <option key={f.family} value={f.family}>
                      {f.label} — {f.category}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="space-y-1 block">
                  <span className="text-[11px] text-[#9AA4B2]">Weight</span>
                  <select
                    value={project.typography.fontWeight}
                    onChange={(e) =>
                      onUpdateTypography({
                        fontWeight: parseInt(e.target.value, 10) as TypographyStyle['fontWeight'],
                      })
                    }
                    className="w-full h-8 px-2 rounded-md bg-[#0B0D10] border border-[#28303E] text-xs text-[#F1F4F8] focus:outline-none focus:border-[#3882F6]"
                  >
                    {selectedFont.weights.map((w) => (
                      <option key={w} value={w}>
                        {w}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="space-y-1">
                  <span className="text-[11px] text-[#9AA4B2]">Align</span>
                  <div className="grid grid-cols-3 gap-1 p-0.5 bg-[#0B0D10] rounded-md h-8">
                    {(
                      [
                        { id: 'left', Icon: AlignLeft },
                        { id: 'center', Icon: AlignCenter },
                        { id: 'right', Icon: AlignRight },
                      ] as const
                    ).map(({ id, Icon }) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onUpdateTypography({ textAlign: id })}
                        className={`rounded flex items-center justify-center cursor-pointer transition-colors ${
                          project.typography.textAlign === id
                            ? 'bg-[#1F2734] text-white'
                            : 'text-[#8B95A5] hover:text-white'
                        }`}
                        aria-label={`Align ${id}`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#9AA4B2]">Size</span>
                  <span className="font-mono tabular-nums text-[#F1F4F8]">
                    {project.typography.fontSize}px
                  </span>
                </div>
                <input
                  type="range"
                  min={28}
                  max={130}
                  step={1}
                  value={project.typography.fontSize}
                  onChange={(e) => onUpdateTypography({ fontSize: parseInt(e.target.value, 10) })}
                  className="studio-slider"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#9AA4B2]">Line Height</span>
                    <span className="font-mono tabular-nums text-[#F1F4F8]">
                      {project.typography.lineHeight.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1.0}
                    max={1.85}
                    step={0.05}
                    value={project.typography.lineHeight}
                    onChange={(e) => onUpdateTypography({ lineHeight: parseFloat(e.target.value) })}
                    className="studio-slider"
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#9AA4B2]">Tracking</span>
                    <span className="font-mono tabular-nums text-[#F1F4F8]">
                      {project.typography.letterSpacing.toFixed(1)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-3}
                    max={14}
                    step={0.5}
                    value={project.typography.letterSpacing}
                    onChange={(e) => onUpdateTypography({ letterSpacing: parseFloat(e.target.value) })}
                    className="studio-slider"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-xs text-[#9AA4B2]">Uppercase Text</span>
                <button
                  type="button"
                  onClick={() => onUpdateTypography({ uppercase: !project.typography.uppercase })}
                  className={`w-10 h-5 rounded-full transition-colors cursor-pointer relative ${
                    project.typography.uppercase ? 'bg-[#3882F6]' : 'bg-[#28303E]'
                  }`}
                  aria-pressed={project.typography.uppercase}
                >
                  <span
                    className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                      project.typography.uppercase ? 'left-5.5' : 'left-0.5'
                    }`}
                  />
                </button>
              </div>

              {/* Text Color */}
              <div className="space-y-2 pt-1">
                <span className="text-[11px] text-[#9AA4B2]">Text Color</span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {TEXT_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => onUpdateTypography({ textColor: hex })}
                      className={`w-6 h-6 rounded-md border transition-transform cursor-pointer ${
                        project.typography.textColor.toLowerCase() === hex.toLowerCase()
                          ? 'border-[#3882F6] scale-110 ring-1 ring-[#3882F6]'
                          : 'border-white/15 hover:scale-105'
                      }`}
                      style={{ backgroundColor: hex }}
                      aria-label={`Color ${hex}`}
                    />
                  ))}
                  <input
                    type="color"
                    value={project.typography.textColor}
                    onChange={(e) => onUpdateTypography({ textColor: e.target.value })}
                    className="w-7 h-6 rounded bg-transparent border border-[#28303E] cursor-pointer"
                    title="Custom color"
                  />
                </div>
              </div>

              {/* Backdrop */}
              <div className="space-y-2 pt-2">
                <span className="text-[11px] text-[#9AA4B2]">Text Backing</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {BACKDROP_OPTIONS.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => onUpdateTypography({ backdrop: b.id })}
                      className={`h-8 rounded-md text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                        project.typography.backdrop === b.id
                          ? 'bg-[#1A2535] border-[#3882F6] text-white'
                          : 'bg-[#0E1117] border-[#202632] text-[#A0AAB8] hover:border-[#344054]'
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
                {project.typography.backdrop !== 'none' && (
                  <div className="flex items-center gap-3 pt-1">
                    <input
                      type="color"
                      value={project.typography.backdropColor}
                      onChange={(e) => onUpdateTypography({ backdropColor: e.target.value })}
                      className="w-8 h-7 rounded bg-transparent border border-[#28303E] cursor-pointer shrink-0"
                    />
                    <div className="flex-1 space-y-1">
                      <div className="flex justify-between text-[10px] text-[#8B95A5]">
                        <span>Opacity</span>
                        <span className="font-mono tabular-nums">
                          {Math.round(project.typography.backdropOpacity * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.1}
                        max={1}
                        step={0.05}
                        value={project.typography.backdropOpacity}
                        onChange={(e) =>
                          onUpdateTypography({ backdropOpacity: parseFloat(e.target.value) })
                        }
                        className="studio-slider"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Background */}
            <div className="space-y-3">
              <h3 className="text-xs font-semibold text-[#CBD5E1]">Background</h3>

              <div className="grid grid-cols-4 gap-1 p-1 bg-[#0B0D10] rounded-lg">
                {(
                  [
                    { id: 'gradient', label: 'Grad' },
                    { id: 'solid', label: 'Solid' },
                    { id: 'chroma', label: 'Green' },
                    { id: 'image', label: 'Image' },
                  ] as const
                ).map((bt) => (
                  <button
                    key={bt.id}
                    type="button"
                    onClick={() => onUpdateBackground({ type: bt.id })}
                    className={`h-7 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      project.background.type === bt.id
                        ? 'bg-[#1F2734] text-white'
                        : 'text-[#8B95A5] hover:text-white'
                    }`}
                  >
                    {bt.label}
                  </button>
                ))}
              </div>

              {project.background.type === 'gradient' && (
                <div className="grid grid-cols-2 gap-1.5">
                  {GRADIENT_PRESETS.map((g) => {
                    const active = project.background.gradientId === g.id;
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => onUpdateBackground({ gradientId: g.id })}
                        className={`h-11 rounded-md border overflow-hidden relative flex items-end p-1.5 text-left transition-colors cursor-pointer ${
                          active ? 'border-[#3882F6] ring-1 ring-[#3882F6]' : 'border-[#252D3B] hover:border-[#3E4B61]'
                        }`}
                        style={{
                          backgroundImage: `linear-gradient(${g.angle}deg, ${g.stops.join(', ')})`,
                        }}
                      >
                        <span
                          className={`text-[10px] font-medium px-1 rounded ${
                            g.id === 'editorial-paper'
                              ? 'text-[#14171D] bg-white/70'
                              : 'text-white bg-black/45'
                          }`}
                        >
                          {g.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {project.background.type === 'solid' && (
                <div className="flex items-center gap-3">
                  <input
                    type="color"
                    value={project.background.solidColor}
                    onChange={(e) => onUpdateBackground({ solidColor: e.target.value })}
                    className="w-10 h-9 rounded bg-transparent border border-[#28303E] cursor-pointer"
                  />
                  <span className="font-mono text-xs text-[#CBD5E1] uppercase">
                    {project.background.solidColor}
                  </span>
                </div>
              )}

              {project.background.type === 'chroma' && (
                <p className="text-xs text-[#8B95A5] leading-relaxed">
                  Pure chroma key green (#00FF00) with zero glow or grain so you can key out the background cleanly in Premiere Pro, CapCut, or DaVinci Resolve.
                </p>
              )}

              {project.background.type === 'image' && (
                <div className="space-y-3">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleImageUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full h-10 rounded-md bg-[#1C222D] hover:bg-[#252D3C] border border-[#2C3545] text-xs font-medium text-[#F1F4F8] flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{project.background.imageDataUrl ? 'Replace Background Image' : 'Upload Background Image'}</span>
                  </button>
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[11px] text-[#9AA4B2]">
                      <span>Dim Overlay</span>
                      <span className="font-mono tabular-nums">
                        {Math.round(project.background.imageDim * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={0.85}
                      step={0.05}
                      value={project.background.imageDim}
                      onChange={(e) => onUpdateBackground({ imageDim: parseFloat(e.target.value) })}
                      className="studio-slider"
                    />
                  </div>
                </div>
              )}

              {project.background.type !== 'chroma' && (
                <div className="space-y-2 pt-2">
                  {(
                    [
                      { key: 'ambientGlow', label: 'Ambient Motion Glow' },
                      { key: 'subtleVignette', label: 'Edge Vignette' },
                      { key: 'filmGrain', label: 'Subtle Film Grain' },
                    ] as const
                  ).map((opt) => (
                    <div key={opt.key} className="flex items-center justify-between">
                      <span className="text-xs text-[#9AA4B2]">{opt.label}</span>
                      <button
                        type="button"
                        onClick={() => onUpdateBackground({ [opt.key]: !project.background[opt.key] })}
                        className={`w-9 h-5 rounded-full transition-colors cursor-pointer relative ${
                          project.background[opt.key] ? 'bg-[#3882F6]' : 'bg-[#28303E]'
                        }`}
                        aria-pressed={project.background[opt.key]}
                      >
                        <span
                          className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                            project.background[opt.key] ? 'left-4.5' : 'left-0.5'
                          }`}
                        />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
