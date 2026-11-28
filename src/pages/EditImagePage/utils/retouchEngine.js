/**
 * Retouch Engine: Eyedropper Sampling & Spot Healing Brush Texture Reconstruction
 */

export function rgbToHex(r, g, b) {
  const toHex = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Sample average pixel color from a canvas context over a square kernel (1, 3, 5, or 11).
 */
export function sampleContextColor(ctx, x, y, canvasW, canvasH, sampleSize = 'point') {
  const radius =
    sampleSize === '3x3' ? 1 : sampleSize === '5x5' ? 2 : sampleSize === '11x11' ? 5 : 0;

  const cx = Math.max(0, Math.min(canvasW - 1, Math.round(x)));
  const cy = Math.max(0, Math.min(canvasH - 1, Math.round(y)));

  const minX = Math.max(0, cx - radius);
  const maxX = Math.min(canvasW - 1, cx + radius);
  const minY = Math.max(0, cy - radius);
  const maxY = Math.min(canvasH - 1, cy + radius);
  const w = maxX - minX + 1;
  const h = maxY - minY + 1;

  const data = ctx.getImageData(minX, minY, w, h).data;
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let aWeightSum = 0;
  let count = 0;

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a > 0) {
      const weight = a / 255;
      rSum += data[i] * weight;
      gSum += data[i + 1] * weight;
      bSum += data[i + 2] * weight;
      aWeightSum += weight;
    }
    count++;
  }

  if (aWeightSum <= 0) {
    return { hex: '#ffffff', r: 255, g: 255, b: 255, a: 0, count };
  }

  const r = Math.round(rSum / aWeightSum);
  const g = Math.round(gSum / aWeightSum);
  const b = Math.round(bSum / aWeightSum);
  return { hex: rgbToHex(r, g, b), r, g, b, a: 255, count };
}

/**
 * Render a small local region of visible layers onto a scratch canvas for fast Eyedropper / Sample-All-Layers.
 */
export async function renderCompositeRegion({
  layers = [],
  selectedLayerId = null,
  sampleMode = 'all',
  canvasBgOption = 'transparent',
  canvasCustomColor = '#ffffff',
  currentWidth = 800,
  currentHeight = 600,
  currentDataUrl = '',
  regionX = 0,
  regionY = 0,
  regionW = 15,
  regionH = 15,
}) {
  const c = document.createElement('canvas');
  c.width = regionW;
  c.height = regionH;
  const ctx = c.getContext('2d', { willReadFrequently: true });

  if (sampleMode === 'all') {
    if (canvasBgOption === 'white') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, regionW, regionH);
    } else if (canvasBgOption === 'black') {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, regionW, regionH);
    } else if ((canvasBgOption === 'custom' || canvasBgOption === 'color') && canvasCustomColor) {
      ctx.fillStyle = canvasCustomColor;
      ctx.fillRect(0, 0, regionW, regionH);
    }
  }

  const targetLayers =
    sampleMode === 'current' && selectedLayerId
      ? layers.filter((l) => l.id === selectedLayerId && !l.hidden)
      : layers.filter((l) => !l.hidden);

  const loadImg = (src) =>
    new Promise((resolve) => {
      if (!src) return resolve(null);
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });

  ctx.save();
  ctx.translate(-regionX, -regionY);

  for (const layer of targetLayers) {
    const lx = layer.x || 0;
    const ly = layer.y || 0;
    const lw = layer.width || currentWidth || 100;
    const lh = layer.height || currentHeight || 100;
    const alpha = Math.max(0, Math.min(1, (layer.opacity ?? 100) / 100));

    ctx.save();
    ctx.globalAlpha = alpha;
    if (layer.blendMode && layer.blendMode !== 'normal') {
      ctx.globalCompositeOperation = layer.blendMode;
    }
    if (layer.rotation) {
      ctx.translate(lx + lw / 2, ly + lh / 2);
      ctx.rotate((layer.rotation * Math.PI) / 180);
      ctx.translate(-(lx + lw / 2), -(ly + lh / 2));
    }

    if (layer.type === 'image' || (layer.type === 'blank' && layer.dataUrl)) {
      const src = layer.dataUrl || (layer.id === 'background' ? currentDataUrl : null);
      const img = await loadImg(src);
      if (img) {
        ctx.drawImage(img, lx, ly, lw, lh);
      }
    } else if (layer.type === 'shape') {
      ctx.fillStyle = layer.fillColor && layer.fillColor !== 'transparent' ? layer.fillColor : 'transparent';
      ctx.strokeStyle = layer.strokeColor || 'transparent';
      ctx.lineWidth = layer.strokeWidth || 0;
      const st = layer.shapeType || 'rect';
      ctx.beginPath();
      if (st === 'circle' || st === 'ellipse') {
        ctx.ellipse(lx + lw / 2, ly + lh / 2, lw / 2, lh / 2, 0, 0, Math.PI * 2);
      } else if (st === 'triangle') {
        ctx.moveTo(lx + lw / 2, ly);
        ctx.lineTo(lx + lw, ly + lh);
        ctx.lineTo(lx, ly + lh);
        ctx.closePath();
      } else if (st === 'diamond') {
        ctx.moveTo(lx + lw / 2, ly);
        ctx.lineTo(lx + lw, ly + lh / 2);
        ctx.lineTo(lx + lw / 2, ly + lh);
        ctx.lineTo(lx, ly + lh / 2);
        ctx.closePath();
      } else {
        ctx.rect(lx, ly, lw, lh);
      }
      if (layer.fillColor && layer.fillColor !== 'transparent') ctx.fill();
      if (layer.strokeWidth > 0 && layer.strokeColor && layer.strokeColor !== 'transparent') ctx.stroke();
    } else if (layer.type === 'text') {
      const fontSize = layer.fontSize || 32;
      const fontWeight = layer.fontWeight || 'normal';
      const fontStyle = layer.fontStyle || 'normal';
      const fontFamily = layer.fontFamily || 'sans-serif';
      ctx.font = `${fontStyle} ${fontWeight} ${fontSize}px ${fontFamily}`;
      ctx.fillStyle = layer.color || '#000000';
      ctx.textBaseline = 'top';
      const lines = String(layer.text || '').split('\n');
      const lineH = fontSize * (layer.lineHeight || 1.2);
      lines.forEach((line, idx) => {
        ctx.fillText(line, lx, ly + idx * lineH);
      });
    }

    ctx.restore();
  }

  ctx.restore();
  return c;
}

/**
 * Mark a circular brush dab into a Float32Array mask (0..1) for Spot Healing.
 */
export function stampMaskCircle(mask, width, height, cx, cy, radius, hardness = 80) {
  const minX = Math.max(0, Math.floor(cx - radius));
  const maxX = Math.min(width - 1, Math.ceil(cx + radius));
  const minY = Math.max(0, Math.floor(cy - radius));
  const maxY = Math.min(height - 1, Math.ceil(cy + radius));
  const rSq = radius * radius;
  const hardRatio = Math.max(0, Math.min(0.98, hardness / 100));

  for (let py = minY; py <= maxY; py++) {
    const dy = py - cy;
    for (let px = minX; px <= maxX; px++) {
      const dx = px - cx;
      const dSq = dx * dx + dy * dy;
      if (dSq <= rSq) {
        const dist = Math.sqrt(dSq);
        let weight = 1;
        if (hardRatio < 0.98 && radius > 0) {
          const norm = dist / radius;
          if (norm > hardRatio) {
            weight = Math.max(0, 1 - (norm - hardRatio) / (1 - hardRatio));
          }
        }
        const idx = py * width + px;
        if (weight > mask[idx]) {
          mask[idx] = weight;
        }
      }
    }
  }
}

/**
 * Spot Healing Brush Reconstruction:
 * Reconstructs masked pixels using multi-directional surrounding ring texture synthesis
 * and smooth boundary-matched blending (not a simple flat blur).
 */
export function applySpotHealingToImageData(
  targetImageData,
  donorImageData,
  mask,
  width,
  height,
  mode = 'content-aware'
) {
  const out = targetImageData.data;
  const donor = donorImageData ? donorImageData.data : new Uint8ClampedArray(out);
  const orig = new Uint8ClampedArray(out);

  // Find bounding box of masked region
  let minX = width;
  let maxX = -1;
  let minY = height;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (mask[y * width + x] > 0.02) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return false;

  const spanW = maxX - minX + 1;
  const spanH = maxY - minY + 1;
  const ringPad = Math.max(8, Math.min(28, Math.round(Math.max(spanW, spanH) * 0.45)));

  // Collect donor ring pixels immediately outside the mask
  const ringPoints = [];
  const rMinX = Math.max(0, minX - ringPad);
  const rMaxX = Math.min(width - 1, maxX + ringPad);
  const rMinY = Math.max(0, minY - ringPad);
  const rMaxY = Math.min(height - 1, maxY + ringPad);
  const stride = spanW * spanH > 12000 ? 2 : 1;

  for (let y = rMinY; y <= rMaxY; y += stride) {
    for (let x = rMinX; x <= rMaxX; x += stride) {
      const idx = y * width + x;
      if (mask[idx] === 0 && donor[idx * 4 + 3] > 10) {
        ringPoints.push(x, y);
      }
    }
  }

  if (ringPoints.length === 0) return false;

  // 8-direction raycast + texture detail synthesis for every masked pixel
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [0.707, 0.707],
    [-0.707, 0.707],
    [0.707, -0.707],
    [-0.707, -0.707],
  ];
  const maxRay = Math.max(spanW, spanH) + ringPad;

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const idx = y * width + x;
      const mVal = mask[idx];
      if (mVal <= 0.02) continue;

      const dIdx = idx * 4;
      if (orig[dIdx + 3] === 0) continue;

      let rAcc = 0;
      let gAcc = 0;
      let bAcc = 0;
      let wAcc = 0;

      // Sample nearest unmasked boundary pixel along 8 radial directions, plus slight texture offset
      for (let d = 0; d < dirs.length; d++) {
        const [dx, dy] = dirs[d];
        for (let step = 1; step <= maxRay; step++) {
          const sx = Math.round(x + dx * step);
          const sy = Math.round(y + dy * step);
          if (sx < 0 || sx >= width || sy < 0 || sy >= height) break;
          const sIdx = sy * width + sx;
          if (mask[sIdx] === 0 && donor[sIdx * 4 + 3] > 10) {
            // In content-aware mode, step slightly deeper into donor texture proportionally to distance
            const texStep = mode === 'content-aware' ? Math.min(6, Math.floor(step * 0.35)) : 0;
            const tx = Math.max(0, Math.min(width - 1, Math.round(sx + dx * texStep)));
            const ty = Math.max(0, Math.min(height - 1, Math.round(sy + dy * texStep)));
            const tIdx = ty * width + tx;
            const useIdx = mask[tIdx] === 0 && donor[tIdx * 4 + 3] > 10 ? tIdx : sIdx;

            const weight = 1 / (step * step + 1);
            const pOff = useIdx * 4;
            rAcc += donor[pOff] * weight;
            gAcc += donor[pOff + 1] * weight;
            bAcc += donor[pOff + 2] * weight;
            wAcc += weight;
            break;
          }
        }
      }

      if (wAcc <= 0) continue;
      const recR = rAcc / wAcc;
      const recG = gAcc / wAcc;
      const recB = bAcc / wAcc;

      out[dIdx] = Math.round(orig[dIdx] + (recR - orig[dIdx]) * mVal);
      out[dIdx + 1] = Math.round(orig[dIdx + 1] + (recG - orig[dIdx + 1]) * mVal);
      out[dIdx + 2] = Math.round(orig[dIdx + 2] + (recB - orig[dIdx + 2]) * mVal);
    }
  }

  return true;
}

