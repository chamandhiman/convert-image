/**
 * Paint Engine Utilities for Brush, Pencil, and Color Replacement Tools
 * Pure canvas/ImageData operations designed for layer-based non-destructive editing.
 */

export function parseHexColor(hex = '#000000') {
  const clean = String(hex || '#000000').replace('#', '').trim();
  if (clean.length === 3) {
    return {
      r: parseInt(clean[0] + clean[0], 16) || 0,
      g: parseInt(clean[1] + clean[1], 16) || 0,
      b: parseInt(clean[2] + clean[2], 16) || 0,
    };
  }
  const num = parseInt(clean.slice(0, 6), 16);
  if (Number.isNaN(num)) return { r: 0, g: 0, b: 0 };
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function rgbToHsl(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }
  return { h, s, l };
}

function hue2rgb(p, q, t) {
  let tn = t;
  if (tn < 0) tn += 1;
  if (tn > 1) tn -= 1;
  if (tn < 1 / 6) return p + (q - p) * 6 * tn;
  if (tn < 1 / 2) return q;
  if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6;
  return p;
}

function hslToRgb(h, s, l) {
  if (s === 0) {
    const v = Math.round(l * 255);
    return { r: v, g: v, b: v };
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return {
    r: Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
    g: Math.round(hue2rgb(p, q, h) * 255),
    b: Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
  };
}

/**
 * Stamp a soft or hard round Brush dab onto a stroke canvas.
 */
export function stampBrushDab(ctx, x, y, size, hardness, flowAlpha, colorHex, pressure = 1) {
  const effPressure = pressure > 0 && pressure <= 1 ? pressure : 1;
  const effSize = Math.max(1, size * (0.35 + 0.65 * effPressure));
  const radius = Math.max(0.5, effSize / 2);
  const { r, g, b } = parseHexColor(colorHex);
  const alpha = Math.max(0.01, Math.min(1, flowAlpha * effPressure));

  ctx.save();
  if (hardness >= 98) {
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha})`;
  } else {
    const innerR = radius * Math.max(0, Math.min(0.98, hardness / 100));
    const grad = ctx.createRadialGradient(x, y, innerR, x, y, radius);
    grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${alpha})`);
    grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    ctx.fillStyle = grad;
  }
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Draw a smooth continuous Brush stroke segment between two points.
 */
export function drawBrushSegment(ctx, x1, y1, x2, y2, size, hardness, flowAlpha, colorHex, pressure = 1) {
  const dist = Math.hypot(x2 - x1, y2 - y1);
  const step = Math.max(0.75, Math.min(size / 6, 4));
  const steps = Math.max(1, Math.ceil(dist / step));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    stampBrushDab(
      ctx,
      x1 + (x2 - x1) * t,
      y1 + (y2 - y1) * t,
      size,
      hardness,
      flowAlpha,
      colorHex,
      pressure
    );
  }
}

/**
 * Stamp a crisp, hard-edged, un-feathered Pencil dab (pixel-aligned).
 */
export function stampPencilDab(ctx, x, y, size, colorHex) {
  const intSize = Math.max(1, Math.round(size));
  const ix = Math.round(x);
  const iy = Math.round(y);
  ctx.save();
  ctx.fillStyle = colorHex;
  if (intSize <= 1) {
    ctx.fillRect(ix, iy, 1, 1);
    ctx.restore();
    return;
  }
  if (intSize === 2) {
    ctx.fillRect(ix - 1, iy - 1, 2, 2);
    ctx.restore();
    return;
  }
  const r = intSize / 2;
  const rSq = r * r;
  const startY = Math.floor(iy - r);
  const endY = Math.ceil(iy + r);
  const startX = Math.floor(ix - r);
  const endX = Math.ceil(ix + r);
  for (let py = startY; py <= endY; py++) {
    const dy = py + 0.5 - iy;
    for (let px = startX; px <= endX; px++) {
      const dx = px + 0.5 - ix;
      if (dx * dx + dy * dy <= rSq) {
        ctx.fillRect(px, py, 1, 1);
      }
    }
  }
  ctx.restore();
}

/**
 * Draw a continuous hard-edged Pencil segment using integer Bresenham stepping.
 */
export function drawPencilSegment(ctx, x1, y1, x2, y2, size, colorHex) {
  let ix1 = Math.round(x1);
  let iy1 = Math.round(y1);
  const ix2 = Math.round(x2);
  const iy2 = Math.round(y2);
  const dx = Math.abs(ix2 - ix1);
  const dy = Math.abs(iy2 - iy1);
  const sx = ix1 < ix2 ? 1 : -1;
  const sy = iy1 < iy2 ? 1 : -1;
  let err = dx - dy;

  while (true) {
    stampPencilDab(ctx, ix1, iy1, size, colorHex);
    if (ix1 === ix2 && iy1 === iy2) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      ix1 += sx;
    }
    if (e2 < dx) {
      err += dx;
      iy1 += sy;
    }
  }
}

/**
 * Sample RGB color at integer document coordinates from ImageData.
 */
export function sampleImageDataColor(imageData, x, y) {
  const { width, height, data } = imageData;
  const ix = Math.max(0, Math.min(width - 1, Math.round(x)));
  const iy = Math.max(0, Math.min(height - 1, Math.round(y)));
  const idx = (iy * width + ix) * 4;
  return {
    r: data[idx],
    g: data[idx + 1],
    b: data[idx + 2],
    a: data[idx + 3],
  };
}

/**
 * Apply a Color Replacement dab onto ImageData, preserving underlying luminance/shading and alpha.
 */
export function applyColorReplacementDab({
  imageData,
  origData,
  visitedMask,
  cx,
  cy,
  radius,
  hardness,
  tolerance,
  opacity,
  fgRgb,
  targetRgb,
  contiguous = true,
}) {
  const { width, height, data } = imageData;
  const minX = Math.max(0, Math.floor(cx - radius));
  const maxX = Math.min(width - 1, Math.ceil(cx + radius));
  const minY = Math.max(0, Math.floor(cy - radius));
  const maxY = Math.min(height - 1, Math.ceil(cy + radius));
  if (minX > maxX || minY > maxY) return false;

  const maxDist = Math.max(1, (tolerance / 100) * 441.67);
  const rSq = radius * radius;
  const fgHsl = rgbToHsl(fgRgb.r, fgRgb.g, fgRgb.b);
  const alphaMix = Math.max(0.01, Math.min(1, opacity / 100));
  const hardRatio = Math.max(0, Math.min(0.99, hardness / 100));
  let changed = false;

  const processPixel = (px, py, distFromCenterSq) => {
    const pIdx = py * width + px;
    if (visitedMask[pIdx]) return;

    const dIdx = pIdx * 4;
    const a = origData[dIdx + 3];
    if (a === 0) return;

    const r = origData[dIdx];
    const g = origData[dIdx + 1];
    const b = origData[dIdx + 2];

    const colorDist = Math.hypot(r - targetRgb.r, g - targetRgb.g, b - targetRgb.b);
    if (colorDist > maxDist) return;

    visitedMask[pIdx] = 1;

    // Softness falloff near edge
    let edgeFactor = 1;
    if (hardRatio < 0.99 && radius > 0) {
      const normDist = Math.sqrt(distFromCenterSq) / radius;
      if (normDist > hardRatio) {
        edgeFactor = Math.max(0, 1 - (normDist - hardRatio) / (1 - hardRatio));
      }
    }

    // Preserve underlying luminance while adopting Foreground hue & saturation
    const origHsl = rgbToHsl(r, g, b);
    const outRgb = hslToRgb(fgHsl.h, fgHsl.s, origHsl.l);
    const t = alphaMix * edgeFactor;

    data[dIdx] = Math.round(r + (outRgb.r - r) * t);
    data[dIdx + 1] = Math.round(g + (outRgb.g - g) * t);
    data[dIdx + 2] = Math.round(b + (outRgb.b - b) * t);
    changed = true;
  };

  if (!contiguous) {
    for (let py = minY; py <= maxY; py++) {
      const dy = py - cy;
      for (let px = minX; px <= maxX; px++) {
        const dx = px - cx;
        const dSq = dx * dx + dy * dy;
        if (dSq <= rSq) {
          processPixel(px, py, dSq);
        }
      }
    }
    return changed;
  }

  // Contiguous mode: BFS flood-fill constrained to the brush circle
  const seedX = Math.max(minX, Math.min(maxX, Math.round(cx)));
  const seedY = Math.max(minY, Math.min(maxY, Math.round(cy)));
  const localVisited = new Uint8Array((maxX - minX + 1) * (maxY - minY + 1));
  const boxW = maxX - minX + 1;
  const queue = [seedX, seedY];
  localVisited[(seedY - minY) * boxW + (seedX - minX)] = 1;

  let head = 0;
  while (head < queue.length) {
    const px = queue[head++];
    const py = queue[head++];
    const dx = px - cx;
    const dy = py - cy;
    const dSq = dx * dx + dy * dy;
    if (dSq > rSq) continue;

    const dIdx = (py * width + px) * 4;
    const a = origData[dIdx + 3];
    if (a === 0) continue;
    const colorDist = Math.hypot(
      origData[dIdx] - targetRgb.r,
      origData[dIdx + 1] - targetRgb.g,
      origData[dIdx + 2] - targetRgb.b
    );
    if (colorDist > maxDist) continue;

    processPixel(px, py, dSq);

    const neighbors = [
      [px + 1, py],
      [px - 1, py],
      [px, py + 1],
      [px, py - 1],
    ];
    for (const [nx, ny] of neighbors) {
      if (nx < minX || nx > maxX || ny < minY || ny > maxY) continue;
      const lIdx = (ny - minY) * boxW + (nx - minX);
      if (localVisited[lIdx]) continue;
      localVisited[lIdx] = 1;
      queue.push(nx, ny);
    }
  }

  return changed;
}

