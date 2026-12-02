import { config } from '../config';

export type PortraitSource = ImageBitmap | HTMLCanvasElement | Blob | string;

export interface PortraitPointData {
  positions: Float32Array;
  brightness: Float32Array;
  aspectRatio: number;
  widthWorld: number;
  heightWorld: number;
}

interface SampledPoint {
  x: number;
  y: number;
  luma: number;
}

const BASE_SAMPLE_WIDTH = 400;
const MAX_SAMPLE_WIDTH = 720;
const FALLBACK_WIDTH = 400;
const FALLBACK_HEIGHT = 500;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        resolve(img);
      } else {
        reject(new Error(`Image ${src} loaded with zero dimensions`));
      }
    };
    img.onerror = () => {
      reject(new Error(`Failed to load image ${src}`));
    };
    img.src = src;
  });
}

async function decodeBlobToBitmap(blob: Blob): Promise<ImageBitmap> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(blob, { imageOrientation: 'from-image' });
    } catch {
      // Fall back to HTMLImageElement decoding below
    }
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await loadImage(objectUrl);
    return await createImageBitmap(img);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function createProceduralPortraitCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = FALLBACK_WIDTH;
  canvas.height = FALLBACK_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context for procedural portrait');
  }

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Soft shoulders
  const shoulderGrad = ctx.createRadialGradient(200, 465, 25, 200, 470, 175);
  shoulderGrad.addColorStop(0, 'rgba(225, 225, 225, 1)');
  shoulderGrad.addColorStop(0.55, 'rgba(145, 145, 145, 0.95)');
  shoulderGrad.addColorStop(1, 'rgba(40, 40, 40, 0)');
  ctx.fillStyle = shoulderGrad;
  ctx.beginPath();
  ctx.ellipse(200, 470, 165, 95, 0, Math.PI, Math.PI * 2);
  ctx.lineTo(365, 500);
  ctx.lineTo(35, 500);
  ctx.closePath();
  ctx.fill();

  // Neck
  const neckGrad = ctx.createLinearGradient(0, 290, 0, 395);
  neckGrad.addColorStop(0, 'rgba(180, 180, 180, 1)');
  neckGrad.addColorStop(1, 'rgba(130, 130, 130, 1)');
  ctx.fillStyle = neckGrad;
  ctx.beginPath();
  ctx.roundRect(160, 295, 80, 110, 24);
  ctx.fill();

  // Hair / outer head halo
  const hairGrad = ctx.createRadialGradient(200, 180, 45, 200, 195, 138);
  hairGrad.addColorStop(0, 'rgba(155, 155, 155, 1)');
  hairGrad.addColorStop(0.72, 'rgba(88, 88, 88, 0.98)');
  hairGrad.addColorStop(1, 'rgba(30, 30, 30, 0)');
  ctx.fillStyle = hairGrad;
  ctx.beginPath();
  ctx.ellipse(200, 185, 122, 145, 0, 0, Math.PI * 2);
  ctx.fill();

  // Face oval with soft 3D shading
  const faceGrad = ctx.createRadialGradient(200, 190, 16, 200, 200, 108);
  faceGrad.addColorStop(0, 'rgba(248, 248, 248, 1)');
  faceGrad.addColorStop(0.6, 'rgba(195, 195, 195, 1)');
  faceGrad.addColorStop(1, 'rgba(95, 95, 95, 0.95)');
  ctx.fillStyle = faceGrad;
  ctx.beginPath();
  ctx.ellipse(200, 200, 88, 112, 0, 0, Math.PI * 2);
  ctx.fill();

  // Subtle eyebrows
  ctx.strokeStyle = 'rgba(40, 40, 40, 0.9)';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(146, 160);
  ctx.quadraticCurveTo(166, 149, 184, 158);
  ctx.moveTo(216, 158);
  ctx.quadraticCurveTo(234, 149, 254, 160);
  ctx.stroke();

  // Eyes (dark sockets + bright catchlights)
  for (const ex of [165, 235]) {
    ctx.fillStyle = 'rgba(20, 20, 20, 0.95)';
    ctx.beginPath();
    ctx.ellipse(ex, 180, 14, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 255, 255, 1)';
    ctx.beginPath();
    ctx.arc(ex - 4, 177, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Nose bridge highlight
  const noseGrad = ctx.createLinearGradient(200, 182, 200, 226);
  noseGrad.addColorStop(0, 'rgba(255, 255, 255, 0.7)');
  noseGrad.addColorStop(1, 'rgba(245, 245, 245, 0.95)');
  ctx.strokeStyle = noseGrad;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(200, 184);
  ctx.lineTo(200, 224);
  ctx.stroke();

  // Warm smile with bright teeth highlight
  ctx.strokeStyle = 'rgba(28, 28, 28, 0.95)';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(200, 228, 42, 0.16 * Math.PI, 0.84 * Math.PI);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(200, 229, 40, 0.23 * Math.PI, 0.77 * Math.PI);
  ctx.stroke();

  return canvas;
}

function drawSourceScaled(
  source: CanvasImageSource,
  srcWidth: number,
  srcHeight: number
): HTMLCanvasElement {
  const aspect = srcWidth / Math.max(1, srcHeight);
  const targetWidth = Math.min(
    MAX_SAMPLE_WIDTH,
    Math.max(BASE_SAMPLE_WIDTH, Math.round(BASE_SAMPLE_WIDTH * Math.sqrt(aspect)))
  );
  const scale = targetWidth / Math.max(1, srcWidth);
  const width = targetWidth;
  const height = Math.max(1, Math.round(srcHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context');
  }
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);
  return canvas;
}

async function resolveSourceToCanvas(source: PortraitSource): Promise<HTMLCanvasElement> {
  if (typeof source === 'string') {
    try {
      const img = await loadImage(source);
      return drawSourceScaled(img, img.naturalWidth, img.naturalHeight);
    } catch {
      console.warn(
        `[imageToPoints] Could not load "${source}". Using procedural placeholder portrait.`
      );
      return createProceduralPortraitCanvas();
    }
  }

  if (source instanceof HTMLCanvasElement) {
    return drawSourceScaled(source, source.width, source.height);
  }

  if (source instanceof Blob) {
    const bitmap = await decodeBlobToBitmap(source);
    try {
      return drawSourceScaled(bitmap, bitmap.width, bitmap.height);
    } finally {
      bitmap.close();
    }
  }

  return drawSourceScaled(source, source.width, source.height);
}

function computeAdjustedLuma(r: number, g: number, b: number): number {
  const raw = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  const contrasted = clamp01((raw - 0.5) * config.portrait.contrast + 0.5);
  return Math.pow(contrasted, config.portrait.gamma);
}

function countPointsAtSpacing(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  spacing: number
): number {
  let count = 0;
  const minLuma = config.portrait.minLuma;
  const step = Math.max(0.5, spacing);

  for (let y = step * 0.5; y < height; y += step) {
    const py = Math.floor(y);
    const rowOffset = py * width;
    for (let x = step * 0.5; x < width; x += step) {
      const px = Math.floor(x);
      const idx = (rowOffset + px) * 4;
      if (data[idx + 3] <= 127) continue;
      const luma = computeAdjustedLuma(data[idx], data[idx + 1], data[idx + 2]);
      if (luma >= minLuma) {
        count += 1;
      }
    }
  }
  return count;
}

function samplePointsAtSpacing(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  spacing: number
): SampledPoint[] {
  const points: SampledPoint[] = [];
  const minLuma = config.portrait.minLuma;
  const step = Math.max(0.5, spacing);

  for (let y = step * 0.5; y < height; y += step) {
    const py = Math.floor(y);
    const rowOffset = py * width;
    for (let x = step * 0.5; x < width; x += step) {
      const px = Math.floor(x);
      const idx = (rowOffset + px) * 4;
      if (data[idx + 3] <= 127) continue;
      const luma = computeAdjustedLuma(data[idx], data[idx + 1], data[idx + 2]);
      if (luma >= minLuma) {
        points.push({ x, y, luma });
      }
    }
  }
  return points;
}

function findBestGridSpacing(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  targetCount: number
): number {
  if (typeof config.portrait.gridSpacing === 'number') {
    return Math.max(0.5, config.portrait.gridSpacing);
  }

  let low = 1.0;
  let high = Math.max(4.0, Math.min(width, height) * 0.25);
  let bestSpacing = 2.0;
  let bestDiff = Number.POSITIVE_INFINITY;

  for (let iter = 0; iter < 24; iter++) {
    const mid = (low + high) * 0.5;
    const count = countPointsAtSpacing(data, width, height, mid);
    const diff = Math.abs(count - targetCount);

    if (diff < bestDiff) {
      bestDiff = diff;
      bestSpacing = mid;
    }

    if (count > targetCount) {
      low = mid;
    } else {
      high = mid;
    }
  }

  return bestSpacing;
}

export async function buildPortraitPoints(
  source: PortraitSource,
  targetCount: number
): Promise<PortraitPointData> {
  const canvas = await resolveSourceToCanvas(source);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context');
  }

  const { width, height } = canvas;
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;

  const spacing = findBestGridSpacing(data, width, height, targetCount);
  let sampled = samplePointsAtSpacing(data, width, height, spacing);

  if (sampled.length === 0) {
    console.warn('[imageToPoints] No visible pixels found; falling back to centered dot ring.');
    sampled = [{ x: width * 0.5, y: height * 0.5, luma: 1.0 }];
  }

  // Match exact dot count N
  if (sampled.length > targetCount) {
    for (let i = sampled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = sampled[i];
      sampled[i] = sampled[j];
      sampled[j] = tmp;
    }
    sampled.length = targetCount;
  } else if (sampled.length < targetCount) {
    const sourceLen = sampled.length;
    const maxJitter = spacing * 0.45;
    while (sampled.length < targetCount) {
      const srcPt = sampled[Math.floor(Math.random() * sourceLen)];
      sampled.push({
        x: srcPt.x + (Math.random() * 2 - 1) * maxJitter,
        y: srcPt.y + (Math.random() * 2 - 1) * maxJitter,
        luma: srcPt.luma,
      });
    }
  }

  // Compute bounding box of sampled points so portrait, square and landscape photos fit cleanly
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < sampled.length; i++) {
    const p = sampled[i];
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }

  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const centerX = (minX + maxX) * 0.5;
  const centerY = (minY + maxY) * 0.5;

  const maxWorldHeight = config.portrait.heightWorld;
  const maxWorldWidth = maxWorldHeight * config.portrait.maxAspect;
  const worldScale = Math.min(maxWorldHeight / spanY, maxWorldWidth / spanX);
  const widthWorld = spanX * worldScale;
  const heightWorld = spanY * worldScale;
  const aspectRatio = spanX / spanY;

  const positions = new Float32Array(targetCount * 3);
  const brightness = new Float32Array(targetCount);

  const { sizeMin, sizeMax } = config.portrait;
  const sizeSpan = sizeMax - sizeMin;

  for (let i = 0; i < targetCount; i++) {
    const pt = sampled[i];
    const idx = i * 3;
    positions[idx] = (pt.x - centerX) * worldScale;
    positions[idx + 1] = -(pt.y - centerY) * worldScale;
    positions[idx + 2] = (Math.random() - 0.5) * 0.12;

    brightness[i] = sizeMin + clamp01(pt.luma) * sizeSpan;
  }

  return { positions, brightness, aspectRatio, widthWorld, heightWorld };
}

export async function imageToPoints(
  targetCount: number,
  src = '/portrait-cutout.png'
): Promise<PortraitPointData> {
  return buildPortraitPoints(src, targetCount);
}
