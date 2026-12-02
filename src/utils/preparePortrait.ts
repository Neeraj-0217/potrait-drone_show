import { config } from '../config';
import { strings } from '../app/strings';

export interface PreparedPortraitResult {
  canvas: HTMLCanvasElement;
  usedFallbackNotice: string | null;
}

export interface PreparePortraitCallbacks {
  onProgress?: (progress: number, message: string) => void;
}

const LOCAL_WASM_ROOT = '/mediapipe';
const LOCAL_MODEL_PATH = '/mediapipe/selfie_segmenter.tflite';
const REMOTE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';

type SegmenterInstance = import('@mediapipe/tasks-vision').ImageSegmenter;
let segmenterPromise: Promise<SegmenterInstance> | null = null;

function nextAnimationFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

async function decodeToBitmap(blob: Blob): Promise<ImageBitmap> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(blob, { imageOrientation: 'from-image' });
    } catch {
      // Fallback below
    }
  }

  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode image'));
      el.src = url;
    });
    return await createImageBitmap(img);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function getSegmenter(): Promise<SegmenterInstance> {
  if (!segmenterPromise) {
    segmenterPromise = (async () => {
      const vision = await import('@mediapipe/tasks-vision');
      const fileset = await vision.FilesetResolver.forVisionTasks(LOCAL_WASM_ROOT);

      try {
        return await vision.ImageSegmenter.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: LOCAL_MODEL_PATH,
          },
          runningMode: 'IMAGE',
          outputConfidenceMasks: true,
          outputCategoryMask: false,
        });
      } catch {
        return await vision.ImageSegmenter.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: REMOTE_MODEL_URL,
          },
          runningMode: 'IMAGE',
          outputConfidenceMasks: true,
          outputCategoryMask: false,
        });
      }
    })().catch((err) => {
      segmenterPromise = null;
      throw err;
    });
  }

  return segmenterPromise;
}

function hasExistingTransparency(data: Uint8ClampedArray, totalPixels: number): boolean {
  let transparentCount = 0;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 250) {
      transparentCount += 1;
    }
  }
  return transparentCount / Math.max(1, totalPixels) > 0.05;
}

function applySoftOvalMask(data: Uint8ClampedArray, width: number, height: number): void {
  const cx = width * 0.5;
  const cy = height * 0.44;
  const rx = Math.max(1, width * 0.36);
  const ry = Math.max(1, height * 0.44);

  for (let y = 0; y < height; y++) {
    const dy = (y - cy) / ry;
    const dy2 = dy * dy;
    const rowOffset = y * width;
    for (let x = 0; x < width; x++) {
      const dx = (x - cx) / rx;
      const dist = Math.sqrt(dx * dx + dy2);
      const mask = 1.0 - smoothstep(0.65, 1.0, dist);
      const alphaIdx = (rowOffset + x) * 4 + 3;
      data[alphaIdx] = Math.round(data[alphaIdx] * mask);
    }
  }
}

function buildFeatheredMask(
  rawMask: Float32Array,
  maskW: number,
  maskH: number,
  targetW: number,
  targetH: number
): Float32Array {
  const upscaled = new Float32Array(targetW * targetH);
  const scaleX = maskW / targetW;
  const scaleY = maskH / targetH;

  // Bilinear upscale + smoothstep(0.35, 0.65)
  for (let y = 0; y < targetH; y++) {
    const sy = Math.min(maskH - 1, Math.max(0, (y + 0.5) * scaleY - 0.5));
    const y0 = Math.floor(sy);
    const y1 = Math.min(maskH - 1, y0 + 1);
    const fy = sy - y0;
    const row0 = y0 * maskW;
    const row1 = y1 * maskW;
    const dstRow = y * targetW;

    for (let x = 0; x < targetW; x++) {
      const sx = Math.min(maskW - 1, Math.max(0, (x + 0.5) * scaleX - 0.5));
      const x0 = Math.floor(sx);
      const x1 = Math.min(maskW - 1, x0 + 1);
      const fx = sx - x0;

      const v00 = rawMask[row0 + x0];
      const v10 = rawMask[row0 + x1];
      const v01 = rawMask[row1 + x0];
      const v11 = rawMask[row1 + x1];

      const top = v00 + (v10 - v00) * fx;
      const bot = v01 + (v11 - v01) * fx;
      const val = top + (bot - top) * fy;

      upscaled[dstRow + x] = smoothstep(0.35, 0.65, val);
    }
  }

  // Light 1-2px feather using a 3x3 weighted kernel
  const feathered = new Float32Array(targetW * targetH);
  for (let y = 0; y < targetH; y++) {
    const ym = y > 0 ? y - 1 : 0;
    const yp = y < targetH - 1 ? y + 1 : targetH - 1;
    const r0 = ym * targetW;
    const r1 = y * targetW;
    const r2 = yp * targetW;

    for (let x = 0; x < targetW; x++) {
      const xm = x > 0 ? x - 1 : 0;
      const xp = x < targetW - 1 ? x + 1 : targetW - 1;

      const sum =
        upscaled[r0 + xm] +
        upscaled[r0 + x] * 2 +
        upscaled[r0 + xp] +
        upscaled[r1 + xm] * 2 +
        upscaled[r1 + x] * 4 +
        upscaled[r1 + xp] * 2 +
        upscaled[r2 + xm] +
        upscaled[r2 + x] * 2 +
        upscaled[r2 + xp];

      feathered[r1 + x] = sum / 16;
    }
  }

  return feathered;
}

function cropToAlphaBounds(source: HTMLCanvasElement): HTMLCanvasElement {
  const ctx = source.getContext('2d');
  if (!ctx) return source;

  const { width, height } = source;
  const data = ctx.getImageData(0, 0, width, height).data;

  let minX = width;
  let maxX = -1;
  let minY = height;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      if (data[(row + x) * 4 + 3] > 20) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX <= minX || maxY <= minY) {
    return source;
  }

  const boxW = maxX - minX + 1;
  const boxH = maxY - minY + 1;
  const padX = Math.round(boxW * 0.04);
  const padY = Math.round(boxH * 0.04);

  const sx = Math.max(0, minX - padX);
  const sy = Math.max(0, minY - padY);
  const ex = Math.min(width, maxX + 1 + padX);
  const ey = Math.min(height, maxY + 1 + padY);
  const cropW = Math.max(1, ex - sx);
  const cropH = Math.max(1, ey - sy);

  const cropped = document.createElement('canvas');
  cropped.width = cropW;
  cropped.height = cropH;
  const cropCtx = cropped.getContext('2d');
  if (!cropCtx) return source;

  cropCtx.drawImage(source, sx, sy, cropW, cropH, 0, 0, cropW, cropH);
  return cropped;
}

function applyAutoLevels(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const { width, height } = canvas;
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;

  const histogram = new Uint32Array(256);
  let keptCount = 0;

  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] <= 127) continue;
    const luma = Math.min(
      255,
      Math.max(0, Math.round(0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]))
    );
    histogram[luma] += 1;
    keptCount += 1;
  }

  if (keptCount < 16) return;

  const lowTarget = keptCount * 0.02;
  const highTarget = keptCount * 0.98;
  let cumulative = 0;
  let p2Idx = 0;
  let p98Idx = 255;
  let foundLow = false;

  for (let b = 0; b < 256; b++) {
    cumulative += histogram[b];
    if (!foundLow && cumulative >= lowTarget) {
      p2Idx = b;
      foundLow = true;
    }
    if (cumulative >= highTarget) {
      p98Idx = b;
      break;
    }
  }

  const p2 = p2Idx / 255;
  const p98 = Math.max(p2 + 0.05, p98Idx / 255);
  const span = p98 - p2;

  // Compute mean luminance after 2%-98% stretch to choose auto-gamma toward 0.5
  let sumStretched = 0;
  for (let b = 0; b < 256; b++) {
    const count = histogram[b];
    if (count === 0) continue;
    const stretched = clamp01((b / 255 - p2) / span);
    sumStretched += stretched * count;
  }
  const meanStretched = Math.min(0.95, Math.max(0.05, sumStretched / keptCount));
  const autoGamma = Math.min(1.8, Math.max(0.6, Math.log(0.5) / Math.log(meanStretched)));

  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] <= 20) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const oldLuma = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

    if (oldLuma <= 0.001) {
      const lifted = Math.round(Math.pow(clamp01((0.02 - p2) / span), autoGamma) * 255);
      data[i] = lifted;
      data[i + 1] = lifted;
      data[i + 2] = lifted;
      continue;
    }

    const stretched = clamp01((oldLuma - p2) / span);
    const newLuma = Math.pow(stretched, autoGamma);
    const ratio = newLuma / oldLuma;

    data[i] = Math.min(255, Math.max(0, Math.round(r * ratio)));
    data[i + 1] = Math.min(255, Math.max(0, Math.round(g * ratio)));
    data[i + 2] = Math.min(255, Math.max(0, Math.round(b * ratio)));
  }

  ctx.putImageData(imageData, 0, 0);
}

export async function preparePortrait(
  file: Blob,
  callbacks: PreparePortraitCallbacks = {}
): Promise<PreparedPortraitResult> {
  callbacks.onProgress?.(0.15, strings.preparing.reading);

  const bitmap = await decodeToBitmap(file);
  let workingCanvas: HTMLCanvasElement;
  try {
    const maxSide = config.upload.workingSize;
    const longest = Math.max(bitmap.width, bitmap.height, 1);
    const scale = Math.min(1, maxSide / longest);
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    workingCanvas = document.createElement('canvas');
    workingCanvas.width = width;
    workingCanvas.height = height;

    const ctx = workingCanvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not acquire 2D canvas context');
    }
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
  } finally {
    bitmap.close();
  }

  const ctx = workingCanvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context');
  }

  const { width, height } = workingCanvas;
  const totalPixels = width * height;
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;

  let usedFallbackNotice: string | null = null;

  if (!hasExistingTransparency(data, totalPixels)) {
    if (config.upload.removeBackground) {
      callbacks.onProgress?.(0.38, strings.preparing.segmenting);
      // Paint progress UI before segment() blocks the main thread
      await nextAnimationFrame();

      let segmentedApplied = false;
      try {
        const segmenter = await getSegmenter();
        await nextAnimationFrame();
        const result = segmenter.segment(workingCanvas);

        try {
          const masks = result.confidenceMasks;
          if (masks && masks.length > 0) {
            const personMask = masks.length > 1 ? masks[1] : masks[0];
            const rawMask = personMask.getAsFloat32Array();
            const feathered = buildFeatheredMask(
              rawMask,
              personMask.width,
              personMask.height,
              width,
              height
            );

            let visibleCount = 0;
            for (let i = 0; i < totalPixels; i++) {
              const alphaIdx = i * 4 + 3;
              const nextAlpha = Math.round(data[alphaIdx] * feathered[i]);
              data[alphaIdx] = nextAlpha;
              if (nextAlpha > 127) {
                visibleCount += 1;
              }
            }

            if (visibleCount / totalPixels >= 0.05) {
              segmentedApplied = true;
            }
          }
        } finally {
          result.close();
        }
      } catch (err) {
        console.warn('[preparePortrait] Segmentation failed, using soft oval fallback:', err);
      }

      if (!segmentedApplied) {
        // Restore full alpha before applying soft oval fallback
        const original = ctx.getImageData(0, 0, width, height).data;
        for (let i = 3; i < data.length; i += 4) {
          data[i] = original[i];
        }
        applySoftOvalMask(data, width, height);
        usedFallbackNotice = strings.preparing.softCropNotice;
      }
      ctx.putImageData(imageData, 0, 0);
    } else {
      applySoftOvalMask(data, width, height);
      ctx.putImageData(imageData, 0, 0);
    }
  }

  callbacks.onProgress?.(0.72, strings.preparing.drones);
  const croppedCanvas = cropToAlphaBounds(workingCanvas);
  applyAutoLevels(croppedCanvas);

  return {
    canvas: croppedCanvas,
    usedFallbackNotice,
  };
}
