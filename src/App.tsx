import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { DEFAULT_PROJECT } from './presets';
import type {
  BackgroundStyle,
  CanvasSettings,
  ProjectState,
  SavedProjectMeta,
  StudioTemplate,
  TextAnimationConfig,
  TextBlock,
  TypographyStyle,
} from './types';
import {
  autoFitBlocksToDuration,
  buildBlocksFromSegments,
  clamp,
  computeActualEndTime,
  generateBlockId,
} from './engine/easings';
import {
  exportProjectVideo,
  triggerDownload,
  type ExportProgress,
  type ExportResult,
} from './engine/exporter';
import { CanvasStage } from './components/CanvasStage';
import { InspectorPanel, type InspectorTab } from './components/InspectorPanel';
import { TimelineDock } from './components/TimelineDock';
import { ExportModal, ProjectsModal, TemplatesModal } from './components/StudioModals';

const STORAGE_CURRENT_KEY = 'typemotion_current_project_v1';
const STORAGE_SAVED_KEY = 'typemotion_saved_projects_v1';

function loadInitialProject(): ProjectState {
  try {
    const raw = localStorage.getItem(STORAGE_CURRENT_KEY);
    if (!raw) return DEFAULT_PROJECT;
    const parsed = JSON.parse(raw) as ProjectState;
    if (parsed && Array.isArray(parsed.blocks) && parsed.typography && parsed.background && parsed.canvas) {
      return parsed;
    }
  } catch {
    // ignore corrupted cache
  }
  return DEFAULT_PROJECT;
}

function loadSavedProjects(): SavedProjectMeta[] {
  try {
    const raw = localStorage.getItem(STORAGE_SAVED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [project, setProject] = useState<ProjectState>(loadInitialProject);
  const [savedProjects, setSavedProjects] = useState<SavedProjectMeta[]>(loadSavedProjects);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(
    () => loadInitialProject().blocks[0]?.id ?? null
  );
  const [activeTab, setActiveTab] = useState<InspectorTab>('script');

  // Undo / Redo history
  const [past, setPast] = useState<ProjectState[]>([]);
  const [future, setFuture] = useState<ProjectState[]>([]);

  // Playback state
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [loop, setLoop] = useState(true);
  const rafRef = useRef<number | null>(null);
  const lastFrameTsRef = useRef<number | null>(null);

  // Modals
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  // Export state
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);
  const [exportResult, setExportResult] = useState<ExportResult | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);

  const [toast, setToast] = useState<string | null>(null);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2200);
  }, []);

  // Persist current project
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CURRENT_KEY, JSON.stringify(project));
    } catch {
      // Ignore quota errors (e.g. very large uploaded image)
    }
  }, [project]);

  // Persist saved drafts list
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SAVED_KEY, JSON.stringify(savedProjects));
    } catch {
      // ignore
    }
  }, [savedProjects]);

  const actualEndTime = useMemo(() => computeActualEndTime(project.blocks), [project.blocks]);
  const effectiveDuration = useMemo(
    () => Math.max(project.canvas.totalDurationLimit, actualEndTime, 2),
    [project.canvas.totalDurationLimit, actualEndTime]
  );

  const selectedBlock = useMemo(() => {
    if (!project.blocks.length) return null;
    return project.blocks.find((b) => b.id === selectedBlockId) ?? project.blocks[0];
  }, [project.blocks, selectedBlockId]);

  const commitProject = useCallback(
    (updater: (prev: ProjectState) => ProjectState, recordHistory = true) => {
      setProject((prev) => {
        const next = { ...updater(prev), updatedAt: Date.now() };
        if (recordHistory) {
          setPast((h) => [...h.slice(-29), prev]);
          setFuture([]);
        }
        return next;
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    setPast((prevPast) => {
      if (prevPast.length === 0) return prevPast;
      const previous = prevPast[prevPast.length - 1];
      setFuture((f) => [project, ...f.slice(0, 29)]);
      setProject(previous);
      return prevPast.slice(0, -1);
    });
  }, [project]);

  const handleRedo = useCallback(() => {
    setFuture((prevFuture) => {
      if (prevFuture.length === 0) return prevFuture;
      const next = prevFuture[0];
      setPast((p) => [...p.slice(-29), project]);
      setProject(next);
      return prevFuture.slice(1);
    });
  }, [project]);

  // Playback RAF loop
  useEffect(() => {
    if (!isPlaying) {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      lastFrameTsRef.current = null;
      return;
    }

    const tick = (ts: number) => {
      if (lastFrameTsRef.current === null) {
        lastFrameTsRef.current = ts;
      }
      const dt = Math.min(0.1, (ts - lastFrameTsRef.current) / 1000);
      lastFrameTsRef.current = ts;

      setCurrentTime((prev) => {
        const next = prev + dt;
        if (next >= effectiveDuration) {
          if (loop) return 0;
          setIsPlaying(false);
          return effectiveDuration;
        }
        return next;
      });

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      lastFrameTsRef.current = null;
    };
  }, [isPlaying, effectiveDuration, loop]);

  const handleTogglePlay = useCallback(() => {
    setIsPlaying((playing) => {
      if (!playing && currentTime >= effectiveDuration - 0.05) {
        setCurrentTime(0);
      }
      return !playing;
    });
  }, [currentTime, effectiveDuration]);

  const handleRestart = useCallback(() => {
    setCurrentTime(0);
    setIsPlaying(true);
  }, []);

  const handleSeek = useCallback(
    (time: number) => {
      setCurrentTime(clamp(time, 0, Math.max(effectiveDuration, 120)));
    },
    [effectiveDuration]
  );

  const handleStep = useCallback(
    (delta: number) => {
      setIsPlaying(false);
      setCurrentTime((prev) => clamp(prev + delta, 0, effectiveDuration));
    },
    [effectiveDuration]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        if (!isTyping) {
          e.preventDefault();
          if (e.shiftKey) handleRedo();
          else handleUndo();
        }
        return;
      }

      if (isTyping || templatesOpen || projectsOpen || exportOpen) return;

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key.toLowerCase() === 'r' || e.key === 'Home') {
        e.preventDefault();
        handleRestart();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleStep(e.shiftKey ? -0.5 : -0.1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleStep(e.shiftKey ? 0.5 : 0.1);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTogglePlay, handleRestart, handleStep, handleUndo, handleRedo, templatesOpen, projectsOpen, exportOpen]);

  // Block mutations
  const handleUpdateBlock = useCallback(
    (id: string, patch: Partial<TextBlock>) => {
      commitProject(
        (prev) => ({
          ...prev,
          blocks: prev.blocks.map((b) => {
            if (b.id !== id) return b;
            const nextDuration = patch.duration ?? b.duration;
            const nextIn = Math.min(b.animation.inDuration, Number((nextDuration * 0.85).toFixed(2)));
            const nextOut = Math.min(b.animation.outDuration, Number((nextDuration * 0.75).toFixed(2)));
            return {
              ...b,
              ...patch,
              animation: {
                ...b.animation,
                inDuration: nextIn,
                outDuration: nextOut,
              },
            };
          }),
        }),
        false
      );
    },
    [commitProject]
  );

  const handleUpdateBlockTiming = useCallback(
    (id: string, startTime: number, duration: number) => {
      commitProject(
        (prev) => ({
          ...prev,
          blocks: prev.blocks.map((b) => {
            if (b.id !== id) return b;
            const inDuration = Math.min(b.animation.inDuration, Number((duration * 0.85).toFixed(2)));
            const outDuration = Math.min(b.animation.outDuration, Number((duration * 0.75).toFixed(2)));
            return {
              ...b,
              startTime,
              duration,
              animation: {
                ...b.animation,
                inDuration,
                outDuration,
              },
            };
          }),
        }),
        false
      );
    },
    [commitProject]
  );

  const handleUpdateBlockAnimation = useCallback(
    (id: string, patch: Partial<TextAnimationConfig>) => {
      commitProject((prev) => ({
        ...prev,
        blocks: prev.blocks.map((b) =>
          b.id === id ? { ...b, animation: { ...b.animation, ...patch } } : b
        ),
      }));
    },
    [commitProject]
  );

  const handleApplyAnimationToAll = useCallback(
    (anim: TextAnimationConfig) => {
      commitProject((prev) => ({
        ...prev,
        blocks: prev.blocks.map((b) => ({
          ...b,
          animation: {
            ...anim,
            inDuration: Math.min(anim.inDuration, Number((b.duration * 0.75).toFixed(2))),
            outDuration: Math.min(anim.outDuration, Number((b.duration * 0.65).toFixed(2))),
          },
        })),
      }));
      showToast('Applied animation to all scenes');
    },
    [commitProject, showToast]
  );

  const handleAddBlock = useCallback(() => {
    const newId = generateBlockId();
    commitProject((prev) => {
      const end = computeActualEndTime(prev.blocks);
      const refAnim: TextAnimationConfig = prev.blocks[prev.blocks.length - 1]?.animation ?? {
        appear: 'slide-up',
        disappear: 'fade',
        emphasis: 'none',
        granularity: 'word',
        easing: 'cinematic',
        inDuration: 0.7,
        outDuration: 0.5,
        stagger: 0.4,
      };
      const newBlock: TextBlock = {
        id: newId,
        text: 'Add your next sentence here.',
        startTime: Number((end + 0.12).toFixed(2)),
        duration: 2.8,
        positionY: prev.blocks[prev.blocks.length - 1]?.positionY ?? 0,
        animation: { ...refAnim },
      };
      return { ...prev, blocks: [...prev.blocks, newBlock] };
    });
    setSelectedBlockId(newId);
    setActiveTab('script');
  }, [commitProject]);

  const handleDuplicateBlock = useCallback(
    (id: string) => {
      const newId = generateBlockId();
      commitProject((prev) => {
        const idx = prev.blocks.findIndex((b) => b.id === id);
        if (idx === -1) return prev;
        const src = prev.blocks[idx];
        const copy: TextBlock = {
          ...src,
          id: newId,
          startTime: Number((src.startTime + src.duration + 0.12).toFixed(2)),
          animation: { ...src.animation },
        };
        const nextBlocks = [...prev.blocks];
        nextBlocks.splice(idx + 1, 0, copy);
        return { ...prev, blocks: nextBlocks };
      });
      setSelectedBlockId(newId);
    },
    [commitProject]
  );

  const handleDeleteBlock = useCallback(
    (id: string) => {
      commitProject((prev) => {
        if (prev.blocks.length <= 1) return prev;
        const nextBlocks = prev.blocks.filter((b) => b.id !== id);
        if (selectedBlockId === id) {
          setSelectedBlockId(nextBlocks[0]?.id ?? null);
        }
        return { ...prev, blocks: nextBlocks };
      });
    },
    [commitProject, selectedBlockId]
  );

  const handleMoveBlock = useCallback(
    (id: string, direction: -1 | 1) => {
      commitProject((prev) => {
        const idx = prev.blocks.findIndex((b) => b.id === id);
        const swapIdx = idx + direction;
        if (idx === -1 || swapIdx < 0 || swapIdx >= prev.blocks.length) return prev;
        const next = [...prev.blocks];
        const a = next[idx];
        const b = next[swapIdx];
        next[idx] = { ...b, startTime: a.startTime };
        next[swapIdx] = { ...a, startTime: b.startTime };
        return { ...prev, blocks: next };
      });
    },
    [commitProject]
  );

  const handleSplitParagraph = useCallback(
    (segments: string[]) => {
      const refAnim: TextAnimationConfig = selectedBlock?.animation ?? {
        appear: 'slide-up',
        disappear: 'fade',
        emphasis: 'slow-zoom',
        granularity: 'word',
        easing: 'cinematic',
        inDuration: 0.75,
        outDuration: 0.5,
        stagger: 0.42,
      };
      const newBlocks = buildBlocksFromSegments(
        segments,
        refAnim,
        project.canvas.totalDurationLimit,
        true,
        selectedBlock?.positionY ?? 0
      );
      commitProject((prev) => ({ ...prev, blocks: newBlocks }));
      setSelectedBlockId(newBlocks[0]?.id ?? null);
      setCurrentTime(0);
      setIsPlaying(true);
      showToast(`Created ${newBlocks.length} timed scenes`);
    },
    [commitProject, project.canvas.totalDurationLimit, selectedBlock, showToast]
  );

  const handleAutoFit = useCallback(() => {
    commitProject((prev) => ({
      ...prev,
      blocks: autoFitBlocksToDuration(prev.blocks, prev.canvas.totalDurationLimit),
    }));
    setCurrentTime(0);
    showToast(`Fitted scenes to ${project.canvas.totalDurationLimit}s limit`);
  }, [commitProject, project.canvas.totalDurationLimit, showToast]);

  const handleUpdateTypography = useCallback(
    (patch: Partial<TypographyStyle>) => {
      commitProject((prev) => ({
        ...prev,
        typography: { ...prev.typography, ...patch },
      }));
    },
    [commitProject]
  );

  const handleUpdateBackground = useCallback(
    (patch: Partial<BackgroundStyle>) => {
      commitProject((prev) => ({
        ...prev,
        background: { ...prev.background, ...patch },
      }));
    },
    [commitProject]
  );

  const handleUpdateCanvas = useCallback(
    (patch: Partial<CanvasSettings>) => {
      commitProject((prev) => ({
        ...prev,
        canvas: { ...prev.canvas, ...patch },
      }));
    },
    [commitProject]
  );

  const handlePreviewBlock = useCallback((block: TextBlock) => {
    setSelectedBlockId(block.id);
    setCurrentTime(Math.max(0, block.startTime));
    setIsPlaying(true);
  }, []);

  const handleSelectTemplate = useCallback(
    (tpl: StudioTemplate) => {
      const next: ProjectState = {
        ...JSON.parse(JSON.stringify(tpl.project)),
        id: `proj_${Date.now()}`,
        updatedAt: Date.now(),
      };
      commitProject(() => next);
      setSelectedBlockId(next.blocks[0]?.id ?? null);
      setCurrentTime(0);
      setIsPlaying(true);
      showToast(`Loaded "${tpl.name}" template`);
    },
    [commitProject, showToast]
  );

  const handleSaveCurrentDraft = useCallback(
    (customName: string) => {
      const trimmed = customName.trim() || 'Untitled Animation';
      const draftProject: ProjectState = {
        ...JSON.parse(JSON.stringify(project)),
        id: `draft_${Date.now()}`,
        name: trimmed,
        updatedAt: Date.now(),
      };
      const meta: SavedProjectMeta = {
        id: draftProject.id,
        name: trimmed,
        aspectRatio: draftProject.canvas.aspectRatio,
        blockCount: draftProject.blocks.length,
        totalDuration: Math.max(
          draftProject.canvas.totalDurationLimit,
          computeActualEndTime(draftProject.blocks)
        ),
        updatedAt: draftProject.updatedAt,
        project: draftProject,
      };
      setProject((prev) => ({ ...prev, name: trimmed }));
      setSavedProjects((prev) => [meta, ...prev]);
      showToast(`Saved "${trimmed}"`);
    },
    [project, showToast]
  );

  const handleLoadSavedProject = useCallback(
    (loaded: ProjectState) => {
      commitProject(() => JSON.parse(JSON.stringify(loaded)));
      setSelectedBlockId(loaded.blocks[0]?.id ?? null);
      setCurrentTime(0);
      setIsPlaying(false);
      showToast(`Opened "${loaded.name}"`);
    },
    [commitProject, showToast]
  );

  const handleDeleteSavedProject = useCallback((id: string) => {
    setSavedProjects((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const handleResetProject = useCallback(() => {
    commitProject(() => ({
      ...JSON.parse(JSON.stringify(DEFAULT_PROJECT)),
      id: `proj_${Date.now()}`,
    }));
    setSelectedBlockId(DEFAULT_PROJECT.blocks[0].id);
    setCurrentTime(0);
    setIsPlaying(false);
    showToast('Workspace reset to default');
  }, [commitProject, showToast]);

  // Export handlers
  const handleOpenExport = useCallback(() => {
    setIsPlaying(false);
    setExportError(null);
    setExportResult(null);
    setExportProgress(null);
    setExportOpen(true);
  }, []);

  const handleStartExport = useCallback(
    async (durationToExport: number) => {
      const controller = new AbortController();
      exportAbortRef.current = controller;
      setIsExporting(true);
      setExportError(null);
      setExportResult(null);

      try {
        const result = await exportProjectVideo(
          project,
          durationToExport,
          (p) => setExportProgress(p),
          controller.signal
        );
        setExportResult(result);
        triggerDownload(result.blob, result.filename);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          setExportError(null);
        } else {
          setExportError(
            err instanceof Error ? err.message : 'Video export failed. Please try again.'
          );
        }
      } finally {
        setIsExporting(false);
        exportAbortRef.current = null;
      }
    },
    [project]
  );

  const handleCancelExport = useCallback(() => {
    exportAbortRef.current?.abort();
  }, []);

  return (
    <div className="min-h-screen lg:h-screen w-full flex flex-col bg-[#0B0D10] text-[#F1F4F8] lg:overflow-hidden">
      {/* Strict 3-Zone Top Bar */}
      <header className="shrink-0 h-14 px-5 border-b border-[#1E242E] bg-[#0E1116] flex items-center justify-between gap-8">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            handleRestart();
          }}
          className="text-lg font-bold tracking-tight text-[#F8FAFC] whitespace-nowrap shrink-0"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          TypeMotion
        </a>

        <nav className="hidden sm:flex items-center gap-6 text-xs font-medium text-[#9AA4B2]">
          <button
            type="button"
            onClick={() => setTemplatesOpen(true)}
            className="hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Templates
          </button>
          <button
            type="button"
            onClick={() => setProjectsOpen(true)}
            className="hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Projects
          </button>
          <button
            type="button"
            onClick={handleUndo}
            disabled={past.length === 0}
            className="hover:text-white disabled:opacity-35 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Undo
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={future.length === 0}
            className="hover:text-white disabled:opacity-35 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Redo
          </button>
          <button
            type="button"
            onClick={handleResetProject}
            className="hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Reset
          </button>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handleOpenExport}
            className="h-9 px-4 rounded-md bg-[#3882F6] hover:bg-[#4B90FA] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export MP4</span>
          </button>
        </div>
      </header>

      {/* Main Studio Workspace */}
      <main className="flex-1 min-h-0 flex flex-col lg:flex-row">
        <InspectorPanel
          activeTab={activeTab}
          onTabChange={setActiveTab}
          project={project}
          selectedBlock={selectedBlock}
          onSelectBlock={setSelectedBlockId}
          onUpdateBlock={handleUpdateBlock}
          onUpdateBlockAnimation={handleUpdateBlockAnimation}
          onApplyAnimationToAll={handleApplyAnimationToAll}
          onAddBlock={handleAddBlock}
          onDuplicateBlock={handleDuplicateBlock}
          onDeleteBlock={handleDeleteBlock}
          onMoveBlock={handleMoveBlock}
          onSplitParagraph={handleSplitParagraph}
          onUpdateTypography={handleUpdateTypography}
          onUpdateBackground={handleUpdateBackground}
          onUpdateCanvas={handleUpdateCanvas}
          onPreviewBlock={handlePreviewBlock}
        />

        <CanvasStage
          project={project}
          currentTime={currentTime}
          effectiveDuration={effectiveDuration}
          isPlaying={isPlaying}
          loop={loop}
          onTogglePlay={handleTogglePlay}
          onRestart={handleRestart}
          onStep={handleStep}
          onToggleLoop={() => setLoop((v) => !v)}
          onToggleSafeGuides={() =>
            handleUpdateCanvas({ showSafeGuides: !project.canvas.showSafeGuides })
          }
        />
      </main>

      {/* Bottom Interactive Timeline */}
      <TimelineDock
        blocks={project.blocks}
        selectedBlockId={selectedBlock?.id ?? null}
        currentTime={currentTime}
        totalLimit={project.canvas.totalDurationLimit}
        onSeek={handleSeek}
        onSelectBlock={setSelectedBlockId}
        onUpdateBlockTiming={handleUpdateBlockTiming}
        onAddBlock={handleAddBlock}
        onTotalLimitChange={(limit) => handleUpdateCanvas({ totalDurationLimit: limit })}
        onAutoFit={handleAutoFit}
      />

      {/* Modals */}
      <TemplatesModal
        open={templatesOpen}
        onClose={() => setTemplatesOpen(false)}
        onSelectTemplate={handleSelectTemplate}
      />
      <ProjectsModal
        open={projectsOpen}
        currentProject={project}
        savedProjects={savedProjects}
        onClose={() => setProjectsOpen(false)}
        onSaveCurrent={handleSaveCurrentDraft}
        onLoadProject={handleLoadSavedProject}
        onDeleteProject={handleDeleteSavedProject}
      />
      <ExportModal
        open={exportOpen}
        project={project}
        effectiveDuration={effectiveDuration}
        actualEndTime={actualEndTime}
        isExporting={isExporting}
        progress={exportProgress}
        result={exportResult}
        error={exportError}
        onClose={() => setExportOpen(false)}
        onRenameProject={(name) => commitProject((prev) => ({ ...prev, name }), false)}
        onStartExport={handleStartExport}
        onCancelExport={handleCancelExport}
        onDownloadAgain={() => {
          if (exportResult) triggerDownload(exportResult.blob, exportResult.filename);
        }}
        onUpdateCanvas={handleUpdateCanvas}
      />

      {/* Subtle Action Toast */}
      {toast && (
        <div className="fixed bottom-[212px] left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-md bg-[#1D2430] border border-[#313D52] text-xs font-medium text-[#F8FAFC] shadow-lg pointer-events-none">
          {toast}
        </div>
      )}
    </div>
  );
}
