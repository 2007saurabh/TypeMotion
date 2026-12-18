import { GRADIENT_PRESETS } from '../presets';
import type {
  AppearAnimation,
  BackgroundStyle,
  DisappearAnimation,
  ProjectState,
  TextBlock,
  TypographyStyle,
} from '../types';
import { clamp, evaluateEasing, evaluateExitEasing, lerp } from './easings';

export interface RenderOptions {
  showSafeGuides?: boolean;
  backgroundImage?: HTMLImageElement | null;
}

interface LayoutWord {
  text: string;
  x: number;
  width: number;
  wordIndex: number;
}

interface LayoutLine {
  text: string;
  words: LayoutWord[];
  width: number;
  y: number;
  lineIndex: number;
}

// Cached deterministic film grain tile so exporting stays fast
let grainCanvas: HTMLCanvasElement | null = null;
function getGrainPatternCanvas(): HTMLCanvasElement {
  if (grainCanvas) return grainCanvas;
  const c = document.createElement('canvas');
  c.width = 180;
  c.height = 180;
  const g = c.getContext('2d');
  if (g) {
    const img = g.createImageData(c.width, c.height);
    const data = img.data;
    let seed = 4219;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < data.length; i += 4) {
      const v = Math.floor(rand() * 255);
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 22;
    }
    g.putImageData(img, 0, 0);
  }
  grainCanvas = c;
  return c;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : clean;
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 0;
  const b = parseInt(full.slice(4, 6), 16) || 0;
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1)})`;
}

function measureTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  letterSpacing: number
): number {
  if (!text) return 0;
  if (Math.abs(letterSpacing) < 0.05) {
    return ctx.measureText(text).width;
  }
  let width = 0;
  for (let i = 0; i < text.length; i++) {
    width += ctx.measureText(text[i]).width;
    if (i < text.length - 1) width += letterSpacing;
  }
  return width;
}

function drawTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  letterSpacing: number,
  strokeOnly = false
): void {
  if (!text) return;
  if (Math.abs(letterSpacing) < 0.05) {
    if (strokeOnly) ctx.strokeText(text, x, y);
    else ctx.fillText(text, x, y);
    return;
  }
  let cursor = x;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (strokeOnly) ctx.strokeText(ch, cursor, y);
    else ctx.fillText(ch, cursor, y);
    cursor += ctx.measureText(ch).width + letterSpacing;
  }
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function wrapParagraph(
  ctx: CanvasRenderingContext2D,
  rawText: string,
  maxWidth: number,
  letterSpacing: number,
  lineHeightPx: number
): { lines: LayoutLine[]; totalHeight: number; maxLineWidth: number; totalWords: number; totalChars: number } {
  const paragraphs = rawText.split('\n');
  const rawLines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trimEnd();
    if (!trimmed) {
      rawLines.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (current && measureTrackedText(ctx, candidate, letterSpacing) > maxWidth) {
        rawLines.push(current);
        current = word;
      } else {
        current = candidate;
      }
    }
    if (current) rawLines.push(current);
  }

  const totalHeight = rawLines.length * lineHeightPx;
  let globalWordIndex = 0;
  let totalChars = 0;
  let maxLineWidth = 0;

  const lines: LayoutLine[] = rawLines.map((lineText, idx) => {
    const lineWidth = measureTrackedText(ctx, lineText, letterSpacing);
    maxLineWidth = Math.max(maxLineWidth, lineWidth);
    const spaceWidth = measureTrackedText(ctx, ' ', letterSpacing) + (Math.abs(letterSpacing) < 0.05 ? 0 : letterSpacing);

    const words: LayoutWord[] = [];
    const tokens = lineText ? lineText.split(' ') : [];
    let wx = 0;
    for (const tok of tokens) {
      const wWidth = measureTrackedText(ctx, tok, letterSpacing);
      words.push({
        text: tok,
        x: wx,
        width: wWidth,
        wordIndex: globalWordIndex++,
      });
      totalChars += tok.length;
      wx += wWidth + spaceWidth;
    }

    return {
      text: lineText,
      words,
      width: lineWidth,
      y: idx * lineHeightPx,
      lineIndex: idx,
    };
  });

  return { lines, totalHeight, maxLineWidth, totalWords: globalWordIndex, totalChars };
}

interface UnitTransform {
  opacity: number;
  dx: number;
  dy: number;
  scale: number;
  rotation: number; // radians
  blur: number; // px
  extraTracking: number; // px
  wipeClipIn: number; // 0..1 (1 = fully visible)
  wipeClipOut: number; // 0..1 (0 = fully visible, 1 = wiped away)
  glitchAmount: number; // 0..1
}

function defaultTransform(): UnitTransform {
  return {
    opacity: 1,
    dx: 0,
    dy: 0,
    scale: 1,
    rotation: 0,
    blur: 0,
    extraTracking: 0,
    wipeClipIn: 1,
    wipeClipOut: 0,
    glitchAmount: 0,
  };
}

function applyAppearEffect(
  tr: UnitTransform,
  appear: AppearAnimation,
  p: number, // eased 0..1
  rawP: number, // linear 0..1
  fontSize: number,
  seed: number
): void {
  const c = clamp(rawP, 0, 1);
  switch (appear) {
    case 'fade':
      tr.opacity *= clamp(p, 0, 1);
      break;
    case 'slide-up':
      tr.opacity *= clamp(c * 1.45, 0, 1);
      tr.dy += (1 - p) * fontSize * 0.95;
      break;
    case 'slide-down':
      tr.opacity *= clamp(c * 1.45, 0, 1);
      tr.dy -= (1 - p) * fontSize * 0.95;
      break;
    case 'slide-left':
      tr.opacity *= clamp(c * 1.45, 0, 1);
      tr.dx += (1 - p) * fontSize * 1.7;
      break;
    case 'slide-right':
      tr.opacity *= clamp(c * 1.45, 0, 1);
      tr.dx -= (1 - p) * fontSize * 1.7;
      break;
    case 'pop':
      tr.opacity *= clamp(c * 2.5, 0, 1);
      tr.scale *= lerp(0.45, 1, p);
      break;
    case 'zoom-in':
      tr.opacity *= clamp(c * 1.5, 0, 1);
      tr.scale *= lerp(1.42, 1, p);
      tr.blur += Math.max(0, (1 - p) * fontSize * 0.08);
      break;
    case 'blur-in':
      tr.opacity *= clamp(p, 0, 1);
      tr.blur += Math.max(0, (1 - p) * fontSize * 0.24);
      tr.scale *= lerp(1.06, 1, p);
      break;
    case 'wipe-right':
      tr.wipeClipIn = Math.min(tr.wipeClipIn, clamp(p, 0, 1));
      tr.opacity *= c > 0.001 ? 1 : 0;
      break;
    case 'drop-bounce':
      tr.opacity *= clamp(c * 2.2, 0, 1);
      tr.dy -= (1 - p) * fontSize * 1.4;
      tr.scale *= lerp(1.12, 1, clamp(p, 0, 1.08));
      break;
    case 'tracking-expand':
      tr.opacity *= clamp(c * 1.6, 0, 1);
      tr.extraTracking += (1 - p) * fontSize * 0.38;
      tr.scale *= lerp(0.95, 1, clamp(p, 0, 1));
      break;
    case 'rotate-rise':
      tr.opacity *= clamp(c * 1.5, 0, 1);
      tr.dy += (1 - p) * fontSize * 0.9;
      tr.rotation += (1 - p) * 0.11;
      break;
    case 'glitch-in': {
      const env = Math.max(0, 1 - c);
      tr.opacity *= c > 0.05 ? (Math.sin(c * 45 + seed * 7) > -0.3 ? 1 : 0.35) : 0;
      tr.glitchAmount = Math.max(tr.glitchAmount, env);
      tr.dx += env * Math.sin(c * 60 + seed * 13) * fontSize * 0.28;
      break;
    }
    case 'typewriter':
      // Handled at character slice level
      break;
  }
}

function applyDisappearEffect(
  tr: UnitTransform,
  disappear: DisappearAnimation,
  p: number, // eased exit 0..1 (0 = still visible, 1 = fully gone)
  rawP: number,
  fontSize: number,
  seed: number
): void {
  if (disappear === 'none') return;
  const c = clamp(rawP, 0, 1);
  switch (disappear) {
    case 'fade':
      tr.opacity *= clamp(1 - p, 0, 1);
      break;
    case 'slide-up':
      tr.opacity *= clamp(1 - c * 1.2, 0, 1);
      tr.dy -= p * fontSize * 0.95;
      break;
    case 'slide-down':
      tr.opacity *= clamp(1 - c * 1.2, 0, 1);
      tr.dy += p * fontSize * 0.95;
      break;
    case 'slide-left':
      tr.opacity *= clamp(1 - c * 1.2, 0, 1);
      tr.dx -= p * fontSize * 1.8;
      break;
    case 'slide-right':
      tr.opacity *= clamp(1 - c * 1.2, 0, 1);
      tr.dx += p * fontSize * 1.8;
      break;
    case 'shrink':
      tr.opacity *= clamp(1 - c * 1.15, 0, 1);
      tr.scale *= Math.max(0.01, lerp(1, 0.35, p));
      break;
    case 'zoom-out':
      tr.opacity *= clamp(1 - c * 1.2, 0, 1);
      tr.scale *= lerp(1, 1.48, p);
      tr.blur += p * fontSize * 0.14;
      break;
    case 'blur-out':
      tr.opacity *= clamp(1 - p, 0, 1);
      tr.blur += p * fontSize * 0.24;
      tr.scale *= lerp(1, 0.96, p);
      break;
    case 'wipe-left':
      tr.wipeClipOut = Math.max(tr.wipeClipOut, clamp(p, 0, 1));
      break;
    case 'tracking-collapse':
      tr.opacity *= clamp(1 - c * 1.2, 0, 1);
      tr.extraTracking -= p * fontSize * 0.18;
      tr.scale *= lerp(1, 0.9, p);
      break;
    case 'glitch-out': {
      const env = c;
      tr.opacity *= c < 0.92 ? (Math.sin(c * 48 + seed * 5) > -0.35 ? 1 - c * 0.7 : 0.15) : 0;
      tr.glitchAmount = Math.max(tr.glitchAmount, env);
      tr.dx += env * Math.sin(c * 72 + seed * 11) * fontSize * 0.32;
      break;
    }
    case 'typewriter-erase':
      // Handled at character slice level
      break;
  }
}

function unitProgress(
  elapsed: number,
  windowDuration: number,
  index: number,
  totalUnits: number,
  stagger: number
): number {
  if (windowDuration <= 0.001) return 1;
  if (totalUnits <= 1 || stagger <= 0.01) {
    return clamp(elapsed / windowDuration, 0, 1);
  }
  const spread = windowDuration * clamp(stagger, 0, 0.78);
  const unitDur = Math.max(0.08, windowDuration - spread);
  const unitStart = (index / Math.max(1, totalUnits - 1)) * spread;
  return clamp((elapsed - unitStart) / unitDur, 0, 1);
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  bg: BackgroundStyle,
  time: number,
  backgroundImage?: HTMLImageElement | null
): void {
  if (bg.type === 'chroma') {
    ctx.fillStyle = '#00FF00';
    ctx.fillRect(0, 0, width, height);
    return;
  }

  if (bg.type === 'solid') {
    ctx.fillStyle = bg.solidColor || '#0B0D10';
    ctx.fillRect(0, 0, width, height);
  } else if (bg.type === 'image' && backgroundImage && backgroundImage.complete && backgroundImage.naturalWidth > 0) {
    const imgRatio = backgroundImage.naturalWidth / backgroundImage.naturalHeight;
    const canvasRatio = width / height;
    let drawW = width;
    let drawH = height;
    let ox = 0;
    let oy = 0;
    if (imgRatio > canvasRatio) {
      drawH = height;
      drawW = height * imgRatio;
      ox = (width - drawW) / 2;
    } else {
      drawW = width;
      drawH = width / imgRatio;
      oy = (height - drawH) / 2;
    }
    ctx.drawImage(backgroundImage, ox, oy, drawW, drawH);
    if (bg.imageDim > 0) {
      ctx.fillStyle = `rgba(5, 7, 11, ${clamp(bg.imageDim, 0, 0.9)})`;
      ctx.fillRect(0, 0, width, height);
    }
  } else {
    // Gradient preset
    const preset = GRADIENT_PRESETS.find((g) => g.id === bg.gradientId) || GRADIENT_PRESETS[0];
    const rad = (preset.angle * Math.PI) / 180;
    const cx = width / 2;
    const cy = height / 2;
    const r = Math.hypot(width, height) / 2;
    const x0 = cx - Math.cos(rad) * r;
    const y0 = cy - Math.sin(rad) * r;
    const x1 = cx + Math.cos(rad) * r;
    const y1 = cy + Math.sin(rad) * r;
    const grad = ctx.createLinearGradient(x0, y0, x1, y1);
    preset.stops.forEach((stop, i) => {
      grad.addColorStop(i / (preset.stops.length - 1), stop);
    });
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    if (bg.ambientGlow) {
      const gx = width * (0.5 + Math.sin(time * 0.45) * 0.14);
      const gy = height * (0.45 + Math.cos(time * 0.35) * 0.1);
      const glowRadius = Math.max(width, height) * 0.58;
      const radial = ctx.createRadialGradient(gx, gy, 0, gx, gy, glowRadius);
      radial.addColorStop(0, preset.glowColor);
      radial.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = radial;
      ctx.fillRect(0, 0, width, height);
    }
  }

  if (bg.subtleVignette) {
    const vig = ctx.createRadialGradient(
      width / 2,
      height / 2,
      Math.min(width, height) * 0.25,
      width / 2,
      height / 2,
      Math.hypot(width, height) * 0.55
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.42)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);
  }

  if (bg.filmGrain) {
    const tile = getGrainPatternCanvas();
    const pattern = ctx.createPattern(tile, 'repeat');
    if (pattern) {
      ctx.save();
      const ox = (Math.floor(time * 12) * 37) % tile.width;
      const oy = (Math.floor(time * 12) * 53) % tile.height;
      ctx.translate(-ox, -oy);
      ctx.fillStyle = pattern;
      ctx.fillRect(ox, oy, width, height);
      ctx.restore();
    }
  }
}

function drawSafeGuidesOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): void {
  ctx.save();
  ctx.strokeStyle = 'rgba(241, 244, 248, 0.28)';
  ctx.lineWidth = Math.max(1, width / 900);
  ctx.setLineDash([8, 6]);

  // Action safe (90%)
  const ax = width * 0.05;
  const ay = height * 0.05;
  ctx.strokeRect(ax, ay, width * 0.9, height * 0.9);

  // Title safe (80%)
  ctx.strokeStyle = 'rgba(56, 130, 246, 0.42)';
  const tx = width * 0.1;
  const ty = height * 0.1;
  ctx.strokeRect(tx, ty, width * 0.8, height * 0.8);

  // Center crosshair
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(241, 244, 248, 0.22)';
  const cSize = Math.min(width, height) * 0.02;
  ctx.beginPath();
  ctx.moveTo(width / 2 - cSize, height / 2);
  ctx.lineTo(width / 2 + cSize, height / 2);
  ctx.moveTo(width / 2, height / 2 - cSize);
  ctx.lineTo(width / 2, height / 2 + cSize);
  ctx.stroke();

  ctx.restore();
}

function renderSingleTextUnit(
  ctx: CanvasRenderingContext2D,
  text: string,
  anchorX: number,
  baselineY: number,
  unitWidth: number,
  fontSize: number,
  baseLetterSpacing: number,
  typo: TypographyStyle,
  tr: UnitTransform,
  isChromaBg: boolean
): void {
  if (tr.opacity <= 0.005 || !text) return;

  ctx.save();
  const centerX = anchorX + unitWidth / 2;
  const centerY = baselineY - fontSize * 0.34;

  ctx.translate(centerX + tr.dx, centerY + tr.dy);
  if (Math.abs(tr.rotation) > 0.0005) ctx.rotate(tr.rotation);
  if (Math.abs(tr.scale - 1) > 0.001) ctx.scale(tr.scale, tr.scale);
  ctx.translate(-centerX, -centerY);

  const effectiveSpacing = baseLetterSpacing + tr.extraTracking;
  const drawWidth =
    Math.abs(tr.extraTracking) > 0.05
      ? measureTrackedText(ctx, text, effectiveSpacing)
      : unitWidth;
  const drawX =
    typo.textAlign === 'center'
      ? centerX - drawWidth / 2
      : typo.textAlign === 'right'
        ? anchorX + unitWidth - drawWidth
        : anchorX;

  // Apply wipe clipping
  if (tr.wipeClipIn < 0.999 || tr.wipeClipOut > 0.001) {
    const padX = fontSize * 0.3;
    const clipTop = baselineY - fontSize * 1.15;
    const clipHeight = fontSize * 1.55;
    const totalW = drawWidth + padX * 2;
    const leftEdge = drawX - padX + totalW * tr.wipeClipOut;
    const visibleW = Math.max(0, totalW * (tr.wipeClipIn - tr.wipeClipOut));
    ctx.beginPath();
    ctx.rect(leftEdge, clipTop, visibleW, clipHeight);
    ctx.clip();
  }

  ctx.globalAlpha = clamp(tr.opacity, 0, 1);

  if (tr.blur > 0.25 && typeof ctx.filter === 'string') {
    ctx.filter = `blur(${tr.blur.toFixed(1)}px)`;
  }

  // Glitch chromatic split
  if (tr.glitchAmount > 0.08 && !isChromaBg) {
    const offset = tr.glitchAmount * fontSize * 0.14;
    ctx.save();
    ctx.fillStyle = 'rgba(244, 63, 94, 0.72)';
    drawTrackedText(ctx, text, drawX - offset, baselineY, effectiveSpacing);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.72)';
    drawTrackedText(ctx, text, drawX + offset, baselineY, effectiveSpacing);
    ctx.restore();
  }

  // Backdrop modes per unit/line
  if (typo.backdrop === 'shadow' && !isChromaBg) {
    ctx.shadowColor = hexToRgba(typo.backdropColor || '#000000', Math.max(0.35, typo.backdropOpacity));
    ctx.shadowBlur = fontSize * 0.32;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = fontSize * 0.09;
  }

  if (typo.backdrop === 'outline') {
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(2, fontSize * 0.12);
    ctx.strokeStyle = hexToRgba(typo.backdropColor || '#000000', Math.max(0.65, typo.backdropOpacity));
    drawTrackedText(ctx, text, drawX, baselineY, effectiveSpacing, true);
  }

  ctx.fillStyle = typo.textColor;
  drawTrackedText(ctx, text, drawX, baselineY, effectiveSpacing, false);

  ctx.restore();
}

function renderBlock(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  block: TextBlock,
  globalTime: number,
  typo: TypographyStyle,
  isChromaBg: boolean
): void {
  const localT = globalTime - block.startTime;
  if (localT < 0 || localT > block.duration) return;

  const displayText = typo.uppercase ? block.text.toUpperCase() : block.text;
  if (!displayText.trim()) return;

  // Reference scale based on shorter side so 9:16, 16:9, 1:1 all feel balanced
  const refScale = Math.min(width, height) / 1080;
  const fontSize = Math.max(18, Math.round(typo.fontSize * refScale * (width > height ? 1.0 : 0.92)));
  const letterSpacing = typo.letterSpacing * refScale;
  const lineHeightPx = fontSize * typo.lineHeight;
  const maxWidth = width * clamp(typo.maxWidthPct, 0.4, 0.94);

  ctx.save();
  ctx.font = `${typo.fontWeight} ${fontSize}px "${typo.fontFamily}", sans-serif`;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  const layout = wrapParagraph(ctx, displayText, maxWidth, letterSpacing, lineHeightPx);
  const blockTopY = height * (0.5 + block.positionY) - layout.totalHeight / 2;

  const anim = block.animation;
  const inDur = clamp(anim.inDuration, 0, block.duration * 0.85);
  const outDur = clamp(anim.outDuration, 0, block.duration - inDur * 0.5);
  const outStart = Math.max(0, block.duration - outDur);

  const inElapsed = localT;
  const outElapsed = localT - outStart;

  // Emphasis transform applied to whole block
  const lifeRatio = clamp(localT / Math.max(0.01, block.duration), 0, 1);
  let emphasisScale = 1;
  let emphasisDy = 0;
  if (anim.emphasis === 'slow-zoom') {
    emphasisScale = lerp(0.97, 1.06, lifeRatio);
  } else if (anim.emphasis === 'gentle-float') {
    emphasisDy = Math.sin(localT * 2.1) * fontSize * 0.14;
  } else if (anim.emphasis === 'subtle-pulse') {
    emphasisScale = 1 + Math.sin(localT * 4.2) * 0.025;
  }

  // Whole-block transform
  const blockTr = defaultTransform();
  if (anim.granularity === 'block') {
    const rawIn = inDur > 0.001 ? clamp(inElapsed / inDur, 0, 1) : 1;
    const easedIn = evaluateEasing(rawIn, anim.easing);
    if (rawIn < 1) {
      applyAppearEffect(blockTr, anim.appear, easedIn, rawIn, fontSize, 1);
    }
  }
  if (anim.granularity === 'block' && outElapsed > 0 && outDur > 0.001 && anim.disappear !== 'typewriter-erase') {
    const rawOut = clamp(outElapsed / outDur, 0, 1);
    const easedOut = evaluateExitEasing(rawOut, anim.easing);
    applyDisappearEffect(blockTr, anim.disappear, easedOut, rawOut, fontSize, 2);
  }

  // Check whole-block opacity early out
  const blockCenterY = blockTopY + layout.totalHeight / 2;
  ctx.translate(width / 2, blockCenterY + emphasisDy);
  if (Math.abs(emphasisScale - 1) > 0.001) {
    ctx.scale(emphasisScale, emphasisScale);
  }
  ctx.translate(-width / 2, -blockCenterY);

  // Align left origin for the wrapped box
  const getLineLeftX = (lineW: number) => {
    if (typo.textAlign === 'center') return width / 2 - lineW / 2;
    if (typo.textAlign === 'right') return width / 2 + maxWidth / 2 - lineW;
    return width / 2 - maxWidth / 2;
  };

  // Optional card backdrop behind entire paragraph
  if (typo.backdrop === 'card') {
    const padX = fontSize * 0.65;
    const padY = fontSize * 0.45;
    const boxW = layout.maxLineWidth + padX * 2;
    const boxH = layout.totalHeight + padY * 2 - (lineHeightPx - fontSize) * 0.35;
    const boxX =
      typo.textAlign === 'center'
        ? width / 2 - boxW / 2
        : typo.textAlign === 'right'
          ? width / 2 + maxWidth / 2 - layout.maxLineWidth - padX
          : width / 2 - maxWidth / 2 - padX;
    const boxY = blockTopY - padY + (lineHeightPx - fontSize) * 0.15;

    ctx.save();
    const cardAlpha =
      anim.granularity === 'block'
        ? blockTr.opacity
        : clamp(inDur > 0.01 ? inElapsed / Math.min(inDur, 0.35) : 1, 0, 1) *
          (outElapsed > 0 && outDur > 0.01 && anim.disappear !== 'none'
            ? clamp(1 - outElapsed / outDur, 0, 1)
            : 1);
    ctx.globalAlpha = cardAlpha;
    ctx.fillStyle = hexToRgba(typo.backdropColor || '#0F172A', typo.backdropOpacity);
    drawRoundedRect(ctx, boxX, boxY, boxW, boxH, fontSize * 0.32);
    ctx.fill();
    ctx.restore();
  }

  // Optional highlight-bar backdrop (left-accent editorial lower third style inside video canvas)
  if (typo.backdrop === 'highlight-bar') {
    const padX = fontSize * 0.55;
    const padY = fontSize * 0.35;
    const boxW = layout.maxLineWidth + padX * 2;
    const boxH = layout.totalHeight + padY * 2 - (lineHeightPx - fontSize) * 0.3;
    const boxX =
      typo.textAlign === 'center'
        ? width / 2 - boxW / 2
        : typo.textAlign === 'right'
          ? width / 2 + maxWidth / 2 - layout.maxLineWidth - padX
          : width / 2 - maxWidth / 2 - padX;
    const boxY = blockTopY - padY + (lineHeightPx - fontSize) * 0.1;

    ctx.save();
    const barAlpha =
      inDur > 0.01
        ? evaluateEasing(clamp(inElapsed / Math.min(0.4, inDur), 0, 1), 'snappy')
        : 1;
    const barOut =
      outElapsed > 0 && outDur > 0.01 && anim.disappear !== 'none'
        ? 1 - evaluateExitEasing(clamp(outElapsed / outDur, 0, 1), anim.easing)
        : 1;
    ctx.globalAlpha = clamp(barAlpha * barOut, 0, 1);
    ctx.fillStyle = hexToRgba(typo.backdropColor || '#111827', typo.backdropOpacity);
    ctx.fillRect(boxX, boxY, boxW, boxH);
    ctx.fillStyle = block.accentColor || '#3882F6';
    ctx.fillRect(boxX, boxY, Math.max(4, fontSize * 0.12), boxH);
    ctx.restore();
  }

  // Typewriter slice logic if either appear or disappear uses typewriter
  const isTypeIn = anim.appear === 'typewriter';
  const isTypeOut = anim.disappear === 'typewriter-erase';
  const plainCharsCount = layout.lines.reduce((sum, l) => sum + l.text.length, 0);
  let visibleCharLimit = plainCharsCount;
  let showCursor = false;

  if (isTypeIn && inElapsed < inDur && inDur > 0.01) {
    const p = clamp(inElapsed / inDur, 0, 1);
    visibleCharLimit = Math.floor(p * plainCharsCount);
    showCursor = true;
  } else if (isTypeIn && inElapsed < inDur + 0.55) {
    showCursor = Math.floor(globalTime * 2.5) % 2 === 0;
  }

  if (isTypeOut && outElapsed > 0 && outDur > 0.01) {
    const p = clamp(outElapsed / outDur, 0, 1);
    visibleCharLimit = Math.min(visibleCharLimit, Math.floor((1 - p) * plainCharsCount));
    showCursor = p < 0.96;
  }

  let consumedChars = 0;

  // Draw each line
  for (const line of layout.lines) {
    if (!line.text) {
      consumedChars += 1;
      continue;
    }

    const lineX = getLineLeftX(line.width);
    const baselineY = blockTopY + line.y + fontSize * 0.92;

    // Typewriter substring for this line
    let lineTextToDraw = line.text;
    let cursorXOnThisLine: number | null = null;
    if (isTypeIn || isTypeOut) {
      const remaining = visibleCharLimit - consumedChars;
      if (remaining <= 0) {
        if (remaining === 0 && showCursor) {
          cursorXOnThisLine = lineX;
        }
        consumedChars += line.text.length;
        if (cursorXOnThisLine !== null) {
          ctx.fillStyle = typo.textColor;
          ctx.fillRect(cursorXOnThisLine + 2, baselineY - fontSize * 0.82, Math.max(2, fontSize * 0.06), fontSize * 0.95);
        }
        continue;
      }
      if (remaining < line.text.length) {
        lineTextToDraw = line.text.slice(0, remaining);
        cursorXOnThisLine = lineX + measureTrackedText(ctx, lineTextToDraw, letterSpacing);
      } else if (remaining === line.text.length && consumedChars + line.text.length === plainCharsCount && showCursor) {
        cursorXOnThisLine = lineX + line.width;
      }
      consumedChars += line.text.length;
    }

    // Optional per-line pill/box backdrop (great for Reels captions)
    if (typo.backdrop === 'line-box') {
      const boxPadX = fontSize * 0.28;
      const boxPadY = fontSize * 0.16;
      const drawnW = measureTrackedText(ctx, lineTextToDraw, letterSpacing);
      if (drawnW > 0) {
        const lineBoxTr = defaultTransform();
        if (anim.granularity === 'line') {
          const rIn = unitProgress(inElapsed, inDur, line.lineIndex, layout.lines.length, anim.stagger);
          applyAppearEffect(lineBoxTr, anim.appear, evaluateEasing(rIn, anim.easing), rIn, fontSize, line.lineIndex + 1);
          if (outElapsed > 0 && anim.disappear !== 'none') {
            const rOut = unitProgress(outElapsed, outDur, line.lineIndex, layout.lines.length, anim.stagger);
            applyDisappearEffect(lineBoxTr, anim.disappear, evaluateExitEasing(rOut, anim.easing), rOut, fontSize, line.lineIndex + 3);
          }
        } else {
          lineBoxTr.opacity = blockTr.opacity;
          lineBoxTr.dx = blockTr.dx;
          lineBoxTr.dy = blockTr.dy;
          lineBoxTr.scale = blockTr.scale;
        }
        ctx.save();
        ctx.globalAlpha = clamp(lineBoxTr.opacity, 0, 1);
        ctx.fillStyle = hexToRgba(typo.backdropColor || '#0F172A', typo.backdropOpacity);
        drawRoundedRect(
          ctx,
          lineX - boxPadX + lineBoxTr.dx,
          baselineY - fontSize * 0.88 - boxPadY + lineBoxTr.dy,
          drawnW + boxPadX * 2,
          fontSize * 1.08 + boxPadY * 2,
          fontSize * 0.18
        );
        ctx.fill();
        ctx.restore();
      }
    }

    // Render granularity
    if (isTypeIn || isTypeOut) {
      const tr = { ...blockTr };
      if (!isTypeIn && inElapsed < inDur && anim.granularity !== 'block') {
        const rIn = clamp(inElapsed / Math.max(0.01, inDur), 0, 1);
        applyAppearEffect(tr, anim.appear, evaluateEasing(rIn, anim.easing), rIn, fontSize, line.lineIndex);
      }
      if (!isTypeOut && outElapsed > 0 && anim.disappear !== 'none' && anim.granularity !== 'block') {
        const rOut = clamp(outElapsed / Math.max(0.01, outDur), 0, 1);
        applyDisappearEffect(tr, anim.disappear, evaluateExitEasing(rOut, anim.easing), rOut, fontSize, line.lineIndex + 5);
      }
      const w = measureTrackedText(ctx, lineTextToDraw, letterSpacing);
      renderSingleTextUnit(ctx, lineTextToDraw, lineX, baselineY, w, fontSize, letterSpacing, typo, tr, isChromaBg);
      if (cursorXOnThisLine !== null) {
        ctx.save();
        ctx.globalAlpha = clamp(tr.opacity, 0, 1);
        ctx.fillStyle = typo.textColor;
        ctx.fillRect(
          cursorXOnThisLine + Math.max(2, fontSize * 0.06),
          baselineY - fontSize * 0.82,
          Math.max(2, fontSize * 0.06),
          fontSize * 0.94
        );
        ctx.restore();
      }
      continue;
    }

    if (anim.granularity === 'block') {
      renderSingleTextUnit(ctx, line.text, lineX, baselineY, line.width, fontSize, letterSpacing, typo, blockTr, isChromaBg);
    } else if (anim.granularity === 'line') {
      const tr = defaultTransform();
      const rawIn = unitProgress(inElapsed, inDur, line.lineIndex, layout.lines.length, anim.stagger);
      applyAppearEffect(tr, anim.appear, evaluateEasing(rawIn, anim.easing), rawIn, fontSize, line.lineIndex + 1);
      if (outElapsed > 0 && anim.disappear !== 'none') {
        const rawOut = unitProgress(outElapsed, outDur, line.lineIndex, layout.lines.length, anim.stagger);
        applyDisappearEffect(tr, anim.disappear, evaluateExitEasing(rawOut, anim.easing), rawOut, fontSize, line.lineIndex + 7);
      }
      renderSingleTextUnit(ctx, line.text, lineX, baselineY, line.width, fontSize, letterSpacing, typo, tr, isChromaBg);
    } else if (anim.granularity === 'word') {
      for (const word of line.words) {
        const tr = defaultTransform();
        const rawIn = unitProgress(inElapsed, inDur, word.wordIndex, layout.totalWords, anim.stagger);
        applyAppearEffect(tr, anim.appear, evaluateEasing(rawIn, anim.easing), rawIn, fontSize, word.wordIndex + 1);
        if (outElapsed > 0 && anim.disappear !== 'none') {
          const rawOut = unitProgress(outElapsed, outDur, word.wordIndex, layout.totalWords, anim.stagger);
          applyDisappearEffect(tr, anim.disappear, evaluateExitEasing(rawOut, anim.easing), rawOut, fontSize, word.wordIndex + 11);
        }
        renderSingleTextUnit(ctx, word.text, lineX + word.x, baselineY, word.width, fontSize, letterSpacing, typo, tr, isChromaBg);
      }
    } else {
      // Character granularity
      let charCursorX = lineX;
      let localCharIdx = 0;
      const lineCharStart = layout.lines
        .slice(0, line.lineIndex)
        .reduce((sum, l) => sum + l.text.replace(/\s+/g, '').length, 0);

      for (let i = 0; i < line.text.length; i++) {
        const ch = line.text[i];
        const chWidth = ctx.measureText(ch).width;
        if (ch !== ' ') {
          const globalIdx = lineCharStart + localCharIdx++;
          const tr = defaultTransform();
          const rawIn = unitProgress(inElapsed, inDur, globalIdx, layout.totalChars, anim.stagger);
          applyAppearEffect(tr, anim.appear, evaluateEasing(rawIn, anim.easing), rawIn, fontSize, globalIdx + 1);
          if (outElapsed > 0 && anim.disappear !== 'none') {
            const rawOut = unitProgress(outElapsed, outDur, globalIdx, layout.totalChars, anim.stagger);
            applyDisappearEffect(tr, anim.disappear, evaluateExitEasing(rawOut, anim.easing), rawOut, fontSize, globalIdx + 13);
          }
          renderSingleTextUnit(ctx, ch, charCursorX, baselineY, chWidth, fontSize, 0, typo, tr, isChromaBg);
        }
        charCursorX += chWidth + letterSpacing;
      }
    }
  }

  ctx.restore();
}

export function renderFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  project: ProjectState,
  time: number,
  options: RenderOptions = {}
): void {
  ctx.clearRect(0, 0, width, height);

  drawBackground(ctx, width, height, project.background, time, options.backgroundImage);

  const isChromaBg = project.background.type === 'chroma';
  for (const block of project.blocks) {
    renderBlock(ctx, width, height, block, time, project.typography, isChromaBg);
  }

  if (options.showSafeGuides) {
    drawSafeGuidesOverlay(ctx, width, height);
  }
}

export async function ensureProjectFontsLoaded(project: ProjectState): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  const family = project.typography.fontFamily;
  const weight = project.typography.fontWeight;
  try {
    await document.fonts.load(`${weight} 48px "${family}"`);
    await document.fonts.ready;
  } catch {
    // Fallback gracefully if a browser blocks font API checks
  }
}
