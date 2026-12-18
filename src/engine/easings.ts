import type { AspectRatioId, EasingName, ResolutionTier, TextAnimationConfig, TextBlock } from '../types';

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function evaluateEasing(t: number, easing: EasingName): number {
  const x = clamp(t, 0, 1);
  switch (easing) {
    case 'linear':
      return x;
    case 'ease-out':
      return 1 - Math.pow(1 - x, 3);
    case 'cinematic': {
      // Smooth quintic ease-out / soft editorial settle
      return 1 - Math.pow(1 - x, 5);
    }
    case 'snappy': {
      // Fast exponential ease-out used in motion graphics
      return x === 1 ? 1 : 1 - Math.pow(2, -10 * x);
    }
    case 'spring': {
      // Subtle overshoot back ease-out
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
    }
    default:
      return 1 - Math.pow(1 - x, 3);
  }
}

export function evaluateExitEasing(t: number, easing: EasingName): number {
  const x = clamp(t, 0, 1);
  switch (easing) {
    case 'linear':
      return x;
    case 'spring':
    case 'snappy':
      // Crisp ease-in accelerate out
      return Math.pow(x, 3);
    case 'cinematic':
      return x * x * x * (x * (x * 6 - 15) + 10);
    case 'ease-out':
    default:
      return x * x;
  }
}

export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const hundredths = Math.floor((safe - Math.floor(safe)) * 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

export function formatShortSec(seconds: number): string {
  return `${seconds.toFixed(1)}s`;
}

export function getCanvasDimensions(
  aspectRatio: AspectRatioId,
  resolution: ResolutionTier
): { width: number; height: number } {
  const high = resolution === '1080p';
  switch (aspectRatio) {
    case '16:9':
      return high ? { width: 1920, height: 1080 } : { width: 1280, height: 720 };
    case '9:16':
      return high ? { width: 1080, height: 1920 } : { width: 720, height: 1280 };
    case '1:1':
      return high ? { width: 1080, height: 1080 } : { width: 720, height: 720 };
    case '4:5':
      return high ? { width: 1080, height: 1350 } : { width: 720, height: 900 };
    default:
      return high ? { width: 1920, height: 1080 } : { width: 1280, height: 720 };
  }
}

export function generateBlockId(): string {
  return `blk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function splitTextIntoSegments(
  rawText: string,
  mode: 'sentence' | 'line' | 'chunk'
): string[] {
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  if (mode === 'line') {
    return normalized
      .split(/\n+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  if (mode === 'sentence') {
    // Split on sentence-ending punctuation or blank lines while preserving abbreviations reasonably
    const paragraphs = normalized.split(/\n+/);
    const out: string[] = [];
    for (const para of paragraphs) {
      const trimmed = para.trim();
      if (!trimmed) continue;
      const matches = trimmed.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g);
      if (matches) {
        for (const m of matches) {
          const clean = m.trim();
          if (clean) out.push(clean);
        }
      } else {
        out.push(trimmed);
      }
    }
    return out;
  }

  // Short caption chunks (4-6 words per beat, ideal for Reels/TikTok/Shorts)
  const words = normalized.split(/\s+/).filter(Boolean);
  const chunks: string[] = [];
  const chunkSize = 5;
  for (let i = 0; i < words.length; i += chunkSize) {
    chunks.push(words.slice(i, i + chunkSize).join(' '));
  }
  return chunks;
}

export function buildBlocksFromSegments(
  segments: string[],
  templateAnimation: TextAnimationConfig,
  totalLimit: number,
  autoFit: boolean,
  positionY = 0
): TextBlock[] {
  if (segments.length === 0) return [];
  const count = segments.length;
  const gap = 0.08;
  const totalGaps = Math.max(0, count - 1) * gap;

  const perBlock = autoFit
    ? Math.max(0.8, (totalLimit - totalGaps) / count)
    : Math.max(2.0, Math.min(5.0, Math.max(2.2, 1.4 + segments[0].length * 0.03)));

  let cursor = 0;
  return segments.map((text) => {
    const duration = autoFit
      ? Number(perBlock.toFixed(2))
      : Number(clamp(1.6 + text.split(/\s+/).length * 0.28, 1.8, 6.0).toFixed(2));
    const inDur = Number(
      Math.min(templateAnimation.inDuration, duration * 0.4).toFixed(2)
    );
    const outDur = Number(
      Math.min(templateAnimation.outDuration, duration * 0.35).toFixed(2)
    );
    const block: TextBlock = {
      id: generateBlockId(),
      text,
      startTime: Number(cursor.toFixed(2)),
      duration,
      positionY,
      animation: {
        ...templateAnimation,
        inDuration: inDur,
        outDuration: outDur,
      },
    };
    cursor += duration + gap;
    return block;
  });
}

export function autoFitBlocksToDuration(
  blocks: TextBlock[],
  totalLimit: number,
  gap = 0.06
): TextBlock[] {
  if (blocks.length === 0) return blocks;
  const safeLimit = Math.max(1, totalLimit);
  const totalGaps = Math.max(0, blocks.length - 1) * gap;
  const available = Math.max(0.6 * blocks.length, safeLimit - totalGaps);

  // Weight duration gently by character count so long paragraphs get slightly more reading time
  const weights = blocks.map((b) => Math.max(12, b.text.trim().length + 10));
  const sumWeights = weights.reduce((acc, w) => acc + w, 0);

  let cursor = 0;
  return blocks.map((b, idx) => {
    const rawDur = (weights[idx] / sumWeights) * available;
    const duration = Number(Math.max(0.6, rawDur).toFixed(2));
    const inDuration = Number(Math.min(b.animation.inDuration, duration * 0.38).toFixed(2));
    const outDuration = Number(Math.min(b.animation.outDuration, duration * 0.32).toFixed(2));
    const next: TextBlock = {
      ...b,
      startTime: Number(cursor.toFixed(2)),
      duration,
      animation: {
        ...b.animation,
        inDuration,
        outDuration,
      },
    };
    cursor += duration + gap;
    return next;
  });
}

export function computeActualEndTime(blocks: TextBlock[]): number {
  if (blocks.length === 0) return 0;
  return blocks.reduce((max, b) => Math.max(max, b.startTime + b.duration), 0);
}
