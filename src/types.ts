export type AppearAnimation =
  | 'fade'
  | 'slide-up'
  | 'slide-down'
  | 'slide-left'
  | 'slide-right'
  | 'pop'
  | 'zoom-in'
  | 'blur-in'
  | 'typewriter'
  | 'wipe-right'
  | 'drop-bounce'
  | 'tracking-expand'
  | 'glitch-in'
  | 'rotate-rise';

export type DisappearAnimation =
  | 'fade'
  | 'slide-up'
  | 'slide-down'
  | 'slide-left'
  | 'slide-right'
  | 'shrink'
  | 'zoom-out'
  | 'blur-out'
  | 'typewriter-erase'
  | 'wipe-left'
  | 'tracking-collapse'
  | 'glitch-out'
  | 'none';

export type EmphasisMotion = 'none' | 'slow-zoom' | 'gentle-float' | 'subtle-pulse';

export type Granularity = 'block' | 'line' | 'word' | 'char';

export type EasingName = 'ease-out' | 'cinematic' | 'spring' | 'snappy' | 'linear';

export type TextAlignMode = 'left' | 'center' | 'right';

export type TextBackdrop =
  | 'none'
  | 'shadow'
  | 'outline'
  | 'line-box'
  | 'card'
  | 'highlight-bar';

export type AspectRatioId = '16:9' | '9:16' | '1:1' | '4:5';

export type ResolutionTier = '720p' | '1080p';

export type BackgroundType = 'solid' | 'gradient' | 'chroma' | 'image';

export interface TextAnimationConfig {
  appear: AppearAnimation;
  disappear: DisappearAnimation;
  emphasis: EmphasisMotion;
  granularity: Granularity;
  easing: EasingName;
  inDuration: number; // seconds
  outDuration: number; // seconds
  stagger: number; // fraction of inDuration/outDuration spread across units (0..0.75)
}

export interface TextBlock {
  id: string;
  text: string;
  startTime: number; // seconds
  duration: number; // total visible duration (in + hold + out)
  positionY: number; // -0.42 to +0.42 offset relative to canvas height (0 = centered)
  animation: TextAnimationConfig;
  accentColor?: string;
}

export interface TypographyStyle {
  fontFamily: string;
  fontSize: number; // scaled relative to 1080px reference width/height
  fontWeight: 400 | 500 | 600 | 700 | 800;
  lineHeight: number; // 1.0 - 1.9
  letterSpacing: number; // px at reference scale
  textAlign: TextAlignMode;
  textColor: string;
  uppercase: boolean;
  backdrop: TextBackdrop;
  backdropColor: string;
  backdropOpacity: number; // 0..1
  maxWidthPct: number; // 0.45..0.92
}

export interface BackgroundStyle {
  type: BackgroundType;
  solidColor: string;
  gradientId: string;
  imageDataUrl?: string;
  imageDim: number; // 0..0.8
  subtleVignette: boolean;
  ambientGlow: boolean;
  filmGrain: boolean;
}

export interface CanvasSettings {
  aspectRatio: AspectRatioId;
  resolution: ResolutionTier;
  fps: 24 | 30 | 60;
  totalDurationLimit: number; // seconds (enforced / visual limit)
  autoFitToLimit: boolean;
  showSafeGuides: boolean;
}

export interface ProjectState {
  id: string;
  name: string;
  blocks: TextBlock[];
  typography: TypographyStyle;
  background: BackgroundStyle;
  canvas: CanvasSettings;
  updatedAt: number;
}

export interface AnimationOption<T extends string> {
  id: T;
  label: string;
  shortDesc: string;
}

export interface GradientPreset {
  id: string;
  label: string;
  stops: [string, string] | [string, string, string];
  angle: number; // degrees
  glowColor: string;
}

export interface FontOption {
  family: string;
  label: string;
  category: string;
  weights: Array<400 | 500 | 600 | 700 | 800>;
}

export interface StudioTemplate {
  id: string;
  name: string;
  category: string;
  description: string;
  project: Omit<ProjectState, 'id' | 'updatedAt'>;
}

export interface SavedProjectMeta {
  id: string;
  name: string;
  aspectRatio: AspectRatioId;
  blockCount: number;
  totalDuration: number;
  updatedAt: number;
  project: ProjectState;
}
