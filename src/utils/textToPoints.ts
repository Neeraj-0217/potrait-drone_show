export interface TextPointData {
  targets: Float32Array;
  starts: Float32Array;
  seeds: Float32Array;
  orderX: Float32Array;
  aspectRatio: number;
}

interface SampledTextPoint {
  x: number;
  y: number;
}

const CANVAS_WIDTH = 960;
const CANVAS_HEIGHT = 240;

function sampleTextAtSpacing(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  spacing: number
): SampledTextPoint[] {
  const points: SampledTextPoint[] = [];
  const step = Math.max(0.5, spacing);

  for (let y = step * 0.5; y < height; y += step) {
    const py = Math.floor(y);
    const rowOffset = py * width;
    for (let x = step * 0.5; x < width; x += step) {
      const px = Math.floor(x);
      const alpha = data[(rowOffset + px) * 4 + 3];
      if (alpha > 110) {
        points.push({ x, y });
      }
    }
  }
  return points;
}

function countTextAtSpacing(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  spacing: number
): number {
  let count = 0;
  const step = Math.max(0.5, spacing);

  for (let y = step * 0.5; y < height; y += step) {
    const py = Math.floor(y);
    const rowOffset = py * width;
    for (let x = step * 0.5; x < width; x += step) {
      const px = Math.floor(x);
      if (data[(rowOffset + px) * 4 + 3] > 110) {
        count += 1;
      }
    }
  }
  return count;
}

export function textToPoints(text: string, targetCount: number): TextPointData {
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context for text sampling');
  }

  ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 132px "Segoe UI", "Helvetica Neue", Arial, sans-serif';

  // Draw with generous letter spacing so each letter reads crisply as drone dots
  const chars = Array.from(text);
  const tracking = 28;
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const totalWidth =
    widths.reduce((sum, w) => sum + w, 0) + Math.max(0, chars.length - 1) * tracking;

  let cursorX = (CANVAS_WIDTH - totalWidth) * 0.5;
  const centerY = CANVAS_HEIGHT * 0.5;
  for (let i = 0; i < chars.length; i++) {
    const charW = widths[i];
    ctx.fillText(chars[i], cursorX + charW * 0.5, centerY);
    cursorX += charW + tracking;
  }

  const imageData = ctx.getImageData(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  const data = imageData.data;

  // Binary search spacing to match targetCount
  let low = 1.0;
  let high = 24.0;
  let bestSpacing = 4.0;
  let bestDiff = Number.POSITIVE_INFINITY;

  for (let iter = 0; iter < 22; iter++) {
    const mid = (low + high) * 0.5;
    const count = countTextAtSpacing(data, CANVAS_WIDTH, CANVAS_HEIGHT, mid);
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

  const sampled = sampleTextAtSpacing(data, CANVAS_WIDTH, CANVAS_HEIGHT, bestSpacing);
  if (sampled.length === 0) {
    sampled.push({ x: CANVAS_WIDTH * 0.5, y: CANVAS_HEIGHT * 0.5 });
  }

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
    const jitter = bestSpacing * 0.4;
    while (sampled.length < targetCount) {
      const srcPt = sampled[Math.floor(Math.random() * sourceLen)];
      sampled.push({
        x: srcPt.x + (Math.random() * 2 - 1) * jitter,
        y: srcPt.y + (Math.random() * 2 - 1) * jitter,
      });
    }
  }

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
  const aspectRatio = spanX / spanY;
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;

  const targets = new Float32Array(targetCount * 3);
  const starts = new Float32Array(targetCount * 3);
  const seeds = new Float32Array(targetCount);
  const orderX = new Float32Array(targetCount);

  for (let i = 0; i < targetCount; i++) {
    const p = sampled[i];
    const normX = (p.x - cx) / spanY;
    const normY = -(p.y - cy) / spanY;
    const normZ = (Math.random() - 0.5) * 0.04;

    const i3 = i * 3;
    targets[i3] = normX;
    targets[i3 + 1] = normY;
    targets[i3 + 2] = normZ;

    // Gentle upward-and-inward drift offset in normalized text space
    starts[i3] = normX - 0.35 + (Math.random() - 0.5) * 0.45;
    starts[i3 + 1] = normY - 0.85 - Math.random() * 0.7;
    starts[i3 + 2] = normZ + (Math.random() - 0.5) * 0.9;

    seeds[i] = Math.random();
    orderX[i] = (p.x - minX) / spanX;
  }

  return { targets, starts, seeds, orderX, aspectRatio };
}
