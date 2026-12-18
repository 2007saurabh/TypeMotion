import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import type { ProjectState } from '../types';
import { getCanvasDimensions } from './easings';
import { ensureProjectFontsLoaded, renderFrame } from './renderer';

export interface ExportProgress {
  phase: 'preparing' | 'rendering' | 'finalizing';
  currentFrame: number;
  totalFrames: number;
  percent: number;
  method: 'webcodecs-mp4' | 'mediarecorder-mp4' | 'mediarecorder-webm';
}

export interface ExportResult {
  blob: Blob;
  filename: string;
  extension: 'mp4' | 'webm';
  mimeType: string;
  width: number;
  height: number;
  fps: number;
  duration: number;
  method: 'webcodecs-mp4' | 'mediarecorder-mp4' | 'mediarecorder-webm';
}

function sanitizeFilename(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'typemotion-video';
}

async function loadImage(src?: string): Promise<HTMLImageElement | null> {
  if (!src) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function findSupportedH264Codec(
  width: number,
  height: number,
  bitrate: number,
  fps: number
): Promise<string | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    return null;
  }
  const candidates = [
    'avc1.640028', // High profile L4.0 (1080p)
    'avc1.4d002a', // Main profile L4.2
    'avc1.4d0028', // Main profile L4.0
    'avc1.420028', // Baseline L4.0
    'avc1.42E01E', // Constrained Baseline L3.0
    'avc1.42001f', // Baseline L3.1 (720p)
    'avc1.4d001f', // Main L3.1
  ];

  for (const codec of candidates) {
    try {
      const support = await VideoEncoder.isConfigSupported({
        codec,
        width,
        height,
        bitrate,
        framerate: fps,
      });
      if (support.supported) {
        return codec;
      }
    } catch {
      // Keep probing
    }
  }
  return null;
}

export async function exportProjectVideo(
  project: ProjectState,
  durationSeconds: number,
  onProgress: (progress: ExportProgress) => void,
  signal?: AbortSignal
): Promise<ExportResult> {
  const rawDims = getCanvasDimensions(project.canvas.aspectRatio, project.canvas.resolution);
  // H.264 requires even dimensions
  const width = Math.floor(rawDims.width / 2) * 2;
  const height = Math.floor(rawDims.height / 2) * 2;
  const fps = project.canvas.fps;
  const safeDuration = Math.max(0.5, durationSeconds);
  const totalFrames = Math.max(1, Math.round(safeDuration * fps));
  const bitrate = width * height > 1280 * 720 ? 8_000_000 : 4_500_000;

  onProgress({
    phase: 'preparing',
    currentFrame: 0,
    totalFrames,
    percent: 0,
    method: 'webcodecs-mp4',
  });

  await ensureProjectFontsLoaded(project);
  const backgroundImage =
    project.background.type === 'image' ? await loadImage(project.background.imageDataUrl) : null;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context for video export.');
  }

  // Try crisp frame-accurate WebCodecs H.264 + mp4-muxer first
  const h264Codec = await findSupportedH264Codec(width, height, bitrate, fps);

  if (h264Codec) {
    const target = new ArrayBufferTarget();
    const muxer = new Muxer({
      target,
      video: {
        codec: 'avc',
        width,
        height,
      },
      fastStart: 'in-memory',
      firstTimestampBehavior: 'offset',
    });

    let encodeError: Error | null = null;
    const encoder = new VideoEncoder({
      output: (chunk, meta) => {
        try {
          muxer.addVideoChunk(chunk, meta);
        } catch (err) {
          encodeError = err instanceof Error ? err : new Error(String(err));
        }
      },
      error: (err) => {
        encodeError = err instanceof Error ? err : new Error(String(err));
      },
    });

    encoder.configure({
      codec: h264Codec,
      width,
      height,
      bitrate,
      framerate: fps,
      avc: { format: 'avc' },
    });

    const frameDurationUs = Math.round(1_000_000 / fps);
    const keyFrameInterval = fps * 2;

    try {
      for (let i = 0; i < totalFrames; i++) {
        if (signal?.aborted) {
          try {
            encoder.close();
          } catch {
            // ignore
          }
          throw new DOMException('Export cancelled', 'AbortError');
        }
        if (encodeError) {
          throw encodeError;
        }

        const timeSec = i / fps;
        renderFrame(ctx, width, height, project, timeSec, {
          showSafeGuides: false,
          backgroundImage,
        });

        const frame = new VideoFrame(canvas, {
          timestamp: i * frameDurationUs,
          duration: frameDurationUs,
        });

        // Backpressure so memory remains bounded on long 1080p60 videos
        while (encoder.encodeQueueSize > 8) {
          if (signal?.aborted) {
            frame.close();
            try {
              encoder.close();
            } catch {
              // ignore
            }
            throw new DOMException('Export cancelled', 'AbortError');
          }
          await new Promise((r) => setTimeout(r, 4));
        }

        encoder.encode(frame, { keyFrame: i % keyFrameInterval === 0 });
        frame.close();

        if (i % 2 === 0 || i === totalFrames - 1) {
          onProgress({
            phase: 'rendering',
            currentFrame: i + 1,
            totalFrames,
            percent: Math.round(((i + 1) / totalFrames) * 96),
            method: 'webcodecs-mp4',
          });
          // Yield to keep UI smooth
          await new Promise((r) => setTimeout(r, 0));
        }
      }

      onProgress({
        phase: 'finalizing',
        currentFrame: totalFrames,
        totalFrames,
        percent: 98,
        method: 'webcodecs-mp4',
      });

      await encoder.flush();
      if (encodeError) throw encodeError;
      encoder.close();
      muxer.finalize();

      const blob = new Blob([target.buffer], { type: 'video/mp4' });
      onProgress({
        phase: 'finalizing',
        currentFrame: totalFrames,
        totalFrames,
        percent: 100,
        method: 'webcodecs-mp4',
      });

      return {
        blob,
        filename: `${sanitizeFilename(project.name)}.mp4`,
        extension: 'mp4',
        mimeType: 'video/mp4',
        width,
        height,
        fps,
        duration: safeDuration,
        method: 'webcodecs-mp4',
      };
    } catch (err) {
      try {
        if (encoder.state !== 'closed') encoder.close();
      } catch {
        // ignore
      }
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      // Fall through to MediaRecorder fallback only if WebCodecs fails unexpectedly
      console.warn('WebCodecs MP4 encode failed, trying MediaRecorder fallback:', err);
    }
  }

  // Fallback: MediaRecorder (prefers native video/mp4 if supported, else webm)
  const mimeCandidates = [
    { mime: 'video/mp4;codecs=avc1', ext: 'mp4' as const, method: 'mediarecorder-mp4' as const },
    { mime: 'video/mp4', ext: 'mp4' as const, method: 'mediarecorder-mp4' as const },
    { mime: 'video/webm;codecs=vp9', ext: 'webm' as const, method: 'mediarecorder-webm' as const },
    { mime: 'video/webm;codecs=vp8', ext: 'webm' as const, method: 'mediarecorder-webm' as const },
    { mime: 'video/webm', ext: 'webm' as const, method: 'mediarecorder-webm' as const },
  ];

  const chosen = mimeCandidates.find(
    (c) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mime)
  );
  if (!chosen) {
    throw new Error(
      'Your browser does not support video export (WebCodecs or MediaRecorder unavailable). Try Chrome or Edge.'
    );
  }

  const stream = canvas.captureStream(fps);
  const recorder = new MediaRecorder(stream, {
    mimeType: chosen.mime,
    videoBitsPerSecond: bitrate,
  });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const stopPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: chosen.mime }));
    recorder.onerror = () => reject(new Error('MediaRecorder failed during video capture.'));
  });

  recorder.start(200);
  const startWall = performance.now();

  await new Promise<void>((resolve, reject) => {
    const step = () => {
      if (signal?.aborted) {
        recorder.stop();
        stream.getTracks().forEach((t) => t.stop());
        reject(new DOMException('Export cancelled', 'AbortError'));
        return;
      }
      const elapsed = (performance.now() - startWall) / 1000;
      const clampedT = Math.min(elapsed, safeDuration);
      renderFrame(ctx, width, height, project, clampedT, {
        showSafeGuides: false,
        backgroundImage,
      });
      const currentFrame = Math.min(totalFrames, Math.round(clampedT * fps));
      onProgress({
        phase: 'rendering',
        currentFrame,
        totalFrames,
        percent: Math.round((clampedT / safeDuration) * 98),
        method: chosen.method,
      });
      if (elapsed >= safeDuration) {
        resolve();
      } else {
        requestAnimationFrame(step);
      }
    };
    requestAnimationFrame(step);
  });

  onProgress({
    phase: 'finalizing',
    currentFrame: totalFrames,
    totalFrames,
    percent: 99,
    method: chosen.method,
  });
  recorder.stop();
  stream.getTracks().forEach((t) => t.stop());
  const blob = await stopPromise;

  return {
    blob,
    filename: `${sanitizeFilename(project.name)}.${chosen.ext}`,
    extension: chosen.ext,
    mimeType: chosen.mime,
    width,
    height,
    fps,
    duration: safeDuration,
    method: chosen.method,
  };
}

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
