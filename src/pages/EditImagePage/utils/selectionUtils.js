/**
 * Photoshop-style Pixel Selection, Masking, Edge-Following & Object Selection Utilities
 */

/**
 * Check if a 2D point is inside a polygon
 */
export function isPointInPolygon([x, y], vs) {
  let inside = false;
  for (let i = 0, j = vs.length - 1; i < vs.length; j = i++) {
    const xi = vs[i].x, yi = vs[i].y;
    const xj = vs[j].x, yj = vs[j].y;
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export const pointInPolygon = isPointInPolygon;

/**
 * Rasterizes any selection object (rect, ellipse, lasso, polygon, mask)
 * into a Uint8Array alpha mask (0..255) of size docWidth * docHeight.
 */
export function selectionToMask(selection, docWidth, docHeight) {
  const w = Math.max(1, Math.round(docWidth));
  const h = Math.max(1, Math.round(docHeight));
  const mask = new Uint8Array(w * h);
  if (!selection) return mask;

  if ((selection.type === 'mask' || selection.type === 'wand') && selection.mask) {
    if (selection.mask.length === w * h) {
      for (let i = 0; i < mask.length; i++) {
        mask[i] = selection.mask[i] > 1 ? selection.mask[i] : selection.mask[i] ? 255 : 0;
      }
      return mask;
    }
  }

  if (selection.type === 'rect') {
    const minX = Math.max(0, Math.round(selection.x || 0));
    const minY = Math.max(0, Math.round(selection.y || 0));
    const maxX = Math.min(w, Math.round((selection.x || 0) + (selection.width || 0)));
    const maxY = Math.min(h, Math.round((selection.y || 0) + (selection.height || 0)));
    for (let y = minY; y < maxY; y++) {
      const row = y * w;
      for (let x = minX; x < maxX; x++) {
        mask[row + x] = 255;
      }
    }
    return mask;
  }

  if (selection.type === 'ellipse') {
    const cx = (selection.x || 0) + (selection.width || 0) / 2;
    const cy = (selection.y || 0) + (selection.height || 0) / 2;
    const rx = Math.abs((selection.width || 0) / 2);
    const ry = Math.abs((selection.height || 0) / 2);
    if (rx <= 0 || ry <= 0) return mask;
    const minX = Math.max(0, Math.floor(cx - rx));
    const maxX = Math.min(w, Math.ceil(cx + rx));
    const minY = Math.max(0, Math.floor(cy - ry));
    const maxY = Math.min(h, Math.ceil(cy + ry));
    for (let y = minY; y < maxY; y++) {
      const dy = (y + 0.5 - cy) / ry;
      const dy2 = dy * dy;
      const row = y * w;
      for (let x = minX; x < maxX; x++) {
        const dx = (x + 0.5 - cx) / rx;
        if (dx * dx + dy2 <= 1) mask[row + x] = 255;
      }
    }
    return mask;
  }

  if ((selection.type === 'lasso' || selection.type === 'polygon') && selection.points?.length >= 3) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    selection.points.forEach((p, idx) => {
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
    ctx.fill();
    const imgData = ctx.getImageData(0, 0, w, h).data;
    for (let i = 0; i < w * h; i++) {
      mask[i] = imgData[i * 4 + 3];
    }
  }

  return mask;
}

/**
 * Builds an SVG path string (d) tracing the outer & inner boundaries
 * of a pixel mask for crisp animated marching ants.
 */
export function maskToContourPath(mask, width, height, step = 2) {
  if (!mask || width <= 0 || height <= 0) return '';
  const segs = [];
  const s = Math.max(1, step);
  for (let y = 0; y < height; y += s) {
    const row = y * width;
    for (let x = 0; x < width; x += s) {
      const inside = mask[row + x] > 127;
      if (!inside) continue;
      const topOut = y - s < 0 || mask[(y - s) * width + x] <= 127;
      const botOut = y + s >= height || mask[(y + s) * width + x] <= 127;
      const leftOut = x - s < 0 || mask[row + (x - s)] <= 127;
      const rightOut = x + s >= width || mask[row + (x + s)] <= 127;
      if (topOut) segs.push(`M${x},${y}h${s}`);
      if (botOut) segs.push(`M${x},${y + s}h${s}`);
      if (leftOut) segs.push(`M${x},${y}v${s}`);
      if (rightOut) segs.push(`M${x + s},${y}v${s}`);
    }
  }
  return segs.join('');
}

/**
 * Combines two selections using Photoshop boolean modes:
 * 'replace' | 'add' | 'subtract' | 'intersect'
 */
export function combineSelections(existingSel, newSel, mode = 'replace', docWidth = 800, docHeight = 600) {
  if (!newSel) return existingSel || null;
  if (mode === 'replace' || !existingSel) return newSel;

  const w = Math.max(1, Math.round(docWidth));
  const h = Math.max(1, Math.round(docHeight));
  const maskA = selectionToMask(existingSel, w, h);
  const maskB = selectionToMask(newSel, w, h);
  const outMask = new Uint8Array(w * h);

  let minX = w, minY = h, maxX = -1, maxY = -1;

  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const idx = row + x;
      const a = maskA[idx];
      const b = maskB[idx];
      let val = 0;
      if (mode === 'add') val = a > b ? a : b;
      else if (mode === 'subtract') val = a > b ? a - b : 0;
      else if (mode === 'intersect') val = a < b ? a : b;

      if (val > 127) {
        outMask[idx] = val;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return null; // Empty selection
  }

  const selW = maxX - minX + 1;
  const selH = maxY - minY + 1;
  const contourStep = Math.max(1, Math.min(4, Math.round(Math.max(selW, selH) / 180)));
  const contourPath = maskToContourPath(outMask, w, h, contourStep);

  return {
    type: 'mask',
    mask: outMask,
    maskWidth: w,
    maskHeight: h,
    contourPath,
    x: minX,
    y: minY,
    width: selW,
    height: selH,
    feather: newSel.feather ?? existingSel.feather ?? 0,
  };
}

/**
 * Magic Wand Selection by color tolerance.
 * Supports contiguous flood-fill OR global non-contiguous matching,
 * anti-aliasing, and contour path generation.
 */
export function magicWandSelect(ctx, arg2, arg3, arg4, arg5, arg6) {
  let width, height, startX, startY, tolerance = 32, contiguous = true;

  if (typeof arg4 === 'object' && arg4 !== null) {
    width = ctx.canvas?.width || 800;
    height = ctx.canvas?.height || 600;
    startX = arg2;
    startY = arg3;
    tolerance = arg4.tolerance ?? 32;
    contiguous = arg4.contiguous !== undefined ? arg4.contiguous : true;
  } else if (typeof arg5 === 'number' || typeof arg6 === 'number') {
    width = arg2;
    height = arg3;
    startX = arg4;
    startY = arg5;
    tolerance = arg6 ?? 32;
  } else {
    width = ctx.canvas?.width || 800;
    height = ctx.canvas?.height || 600;
    startX = arg2;
    startY = arg3;
    tolerance = arg4 ?? 32;
  }

  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;
  const mask = new Uint8Array(width * height);

  const sx = Math.max(0, Math.min(width - 1, Math.round(startX)));
  const sy = Math.max(0, Math.min(height - 1, Math.round(startY)));
  const startIdx = (sy * width + sx) * 4;
  const targetR = data[startIdx];
  const targetG = data[startIdx + 1];
  const targetB = data[startIdx + 2];
  const targetA = data[startIdx + 3];

  const tolSq = tolerance * tolerance * 3;
  let minX = sx, maxX = sx, minY = sy, maxY = sy;

  if (contiguous) {
    const queue = [sx, sy];
    mask[sy * width + sx] = 255;

    while (queue.length > 0) {
      const cy = queue.pop();
      const cx = queue.pop();
      if (cx < minX) minX = cx;
      if (cx > maxX) maxX = cx;
      if (cy < minY) minY = cy;
      if (cy > maxY) maxY = cy;

      const neighbors = [
        [cx + 1, cy],
        [cx - 1, cy],
        [cx, cy + 1],
        [cx, cy - 1],
      ];

      for (const [nx, ny] of neighbors) {
        if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
          const nIdx = ny * width + nx;
          if (mask[nIdx] === 0) {
            const pIdx = nIdx * 4;
            const dr = data[pIdx] - targetR;
            const dg = data[pIdx + 1] - targetG;
            const db = data[pIdx + 2] - targetB;
            const da = data[pIdx + 3] - targetA;
            const distSq = dr * dr + dg * dg + db * db + da * da;
            if (distSq <= tolSq) {
              mask[nIdx] = 255;
              queue.push(nx, ny);
            }
          }
        }
      }
    }
  } else {
    // Non-contiguous: match across entire image
    for (let y = 0; y < height; y++) {
      const row = y * width;
      for (let x = 0; x < width; x++) {
        const nIdx = row + x;
        const pIdx = nIdx * 4;
        const dr = data[pIdx] - targetR;
        const dg = data[pIdx + 1] - targetG;
        const db = data[pIdx + 2] - targetB;
        const da = data[pIdx + 3] - targetA;
        if (dr * dr + dg * dg + db * db + da * da <= tolSq) {
          mask[nIdx] = 255;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
  }

  const selW = Math.max(1, maxX - minX + 1);
  const selH = Math.max(1, maxY - minY + 1);
  const contourStep = Math.max(1, Math.min(4, Math.round(Math.max(selW, selH) / 180)));
  const contourPath = maskToContourPath(mask, width, height, contourStep);

  // Also extract boundary points for legacy callers
  const points = [];
  const step = Math.max(2, Math.round(Math.max(selW, selH) / 60));
  for (let y = minY; y <= maxY; y += step) {
    for (let x = minX; x <= maxX; x += step) {
      if (mask[y * width + x] > 127) {
        const isEdge =
          x === 0 || x === width - 1 || y === 0 || y === height - 1 ||
          mask[y * width + (x - 1)] === 0 || mask[y * width + (x + 1)] === 0 ||
          mask[(y - 1) * width + x] === 0 || mask[(y + 1) * width + x] === 0;
        if (isEdge) points.push({ x, y });
      }
    }
  }
  if (points.length < 3) {
    points.push({ x: minX, y: minY }, { x: maxX, y: minY }, { x: maxX, y: maxY }, { x: minX, y: maxY });
  }

  return {
    mask,
    maskWidth: width,
    maskHeight: height,
    contourPath,
    points,
    x: minX,
    y: minY,
    width: selW,
    height: selH,
  };
}

// ============================================================================
// MAGNETIC LASSO: Sobel Edge Gradient Map & Edge Snapping
// ============================================================================

export function computeEdgeGradientMap(imageData) {
  const { width, height, data } = imageData;
  const lum = new Float32Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const idx = i * 4;
    lum[i] = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
  }

  const grad = new Float32Array(width * height);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const gx =
        -lum[i - width - 1] + lum[i - width + 1] -
        2 * lum[i - 1] + 2 * lum[i + 1] -
        lum[i + width - 1] + lum[i + width + 1];
      const gy =
        -lum[i - width - 1] - 2 * lum[i - width] - lum[i - width + 1] +
        lum[i + width - 1] + 2 * lum[i + width] + lum[i + width + 1];
      grad[i] = Math.min(255, Math.hypot(gx, gy) * 0.25);
    }
  }
  return { grad, width, height };
}

export function snapToNearestEdge(edgeMap, x, y, searchRadius = 10, contrastThreshold = 10) {
  if (!edgeMap || !edgeMap.grad) return { x, y, snapped: false };
  const { grad, width, height } = edgeMap;
  const cx = Math.max(0, Math.min(width - 1, Math.round(x)));
  const cy = Math.max(0, Math.min(height - 1, Math.round(y)));
  const r = Math.max(2, Math.min(40, Math.round(searchRadius)));
  const minThreshold = Math.max(4, contrastThreshold * 0.8);

  let bestX = cx;
  let bestY = cy;
  let bestScore = -1;

  for (let dy = -r; dy <= r; dy++) {
    const ny = cy + dy;
    if (ny < 0 || ny >= height) continue;
    for (let dx = -r; dx <= r; dx++) {
      const nx = cx + dx;
      if (nx < 0 || nx >= width) continue;
      const dist = Math.hypot(dx, dy);
      if (dist > r) continue;
      const g = grad[ny * width + nx];
      if (g < minThreshold) continue;
      // Favor strong edges closer to cursor
      const score = g - dist * 1.5;
      if (score > bestScore) {
        bestScore = score;
        bestX = nx;
        bestY = ny;
      }
    }
  }

  return bestScore > 0 ? { x: bestX, y: bestY, snapped: true } : { x: cx, y: cy, snapped: false };
}

// ============================================================================
// OBJECT SELECTION TOOL: Foreground Isolation inside Dragged Box
// ============================================================================

export function objectSelectInRect(ctx, rx, ry, rw, rh, docW, docH) {
  const x0 = Math.max(0, Math.round(rx));
  const y0 = Math.max(0, Math.round(ry));
  const x1 = Math.min(docW, Math.round(rx + rw));
  const y1 = Math.min(docH, Math.round(ry + rh));
  const boxW = x1 - x0;
  const boxH = y1 - y0;
  if (boxW < 4 || boxH < 4) return null;

  const imgData = ctx.getImageData(0, 0, docW, docH);
  const data = imgData.data;

  // Sample border pixels of the box as background reference
  let bgR = 0, bgG = 0, bgB = 0, bgA = 0, bgCount = 0;
  const samplePx = (px, py) => {
    const i = (py * docW + px) * 4;
    bgR += data[i];
    bgG += data[i + 1];
    bgB += data[i + 2];
    bgA += data[i + 3];
    bgCount++;
  };
  for (let x = x0; x < x1; x += 2) {
    samplePx(x, y0);
    samplePx(x, y1 - 1);
  }
  for (let y = y0; y < y1; y += 2) {
    samplePx(x0, y);
    samplePx(x1 - 1, y);
  }
  if (bgCount > 0) {
    bgR /= bgCount;
    bgG /= bgCount;
    bgB /= bgCount;
    bgA /= bgCount;
  }

  const mask = new Uint8Array(docW * docH);
  let minX = docW, minY = docH, maxX = -1, maxY = -1;
  const centerX = (x0 + x1) / 2;
  const centerY = (y0 + y1) / 2;

  for (let y = y0; y < y1; y++) {
    const row = y * docW;
    for (let x = x0; x < x1; x++) {
      const pIdx = (row + x) * 4;
      const a = data[pIdx + 3];
      if (a < 20) continue;
      const dr = data[pIdx] - bgR;
      const dg = data[pIdx + 1] - bgG;
      const db = data[pIdx + 2] - bgB;
      const colorDist = Math.hypot(dr, dg, db);
      // Combine color contrast against border + center bias
      const normDist = Math.hypot((x - centerX) / (boxW / 2), (y - centerY) / (boxH / 2));
      const isForeground = bgA < 20 ? a > 30 : colorDist > 28 + normDist * 14;
      if (isForeground) {
        mask[row + x] = 255;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  // Fallback to box rect if uniform region
  if (maxX < minX || maxY < minY) {
    return {
      type: 'rect',
      x: x0,
      y: y0,
      width: boxW,
      height: boxH,
      feather: 0,
    };
  }

  const selW = maxX - minX + 1;
  const selH = maxY - minY + 1;
  const contourStep = Math.max(1, Math.min(3, Math.round(Math.max(selW, selH) / 160)));
  const contourPath = maskToContourPath(mask, docW, docH, contourStep);

  return {
    type: 'mask',
    mask,
    maskWidth: docW,
    maskHeight: docH,
    contourPath,
    x: minX,
    y: minY,
    width: selW,
    height: selH,
    feather: 0,
  };
}

/**
 * Delete pixels on a canvas inside an active selection
 */
export function deletePixelsInSelection(ctx, width, height, selection) {
  if (!selection) return;

  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;

  if (selection.type === 'rect') {
    const { x, y, width: w, height: h } = selection;
    const minX = Math.max(0, Math.min(Math.round(x), Math.round(x + w)));
    const maxX = Math.min(width, Math.max(Math.round(x), Math.round(x + w)));
    const minY = Math.max(0, Math.min(Math.round(y), Math.round(y + h)));
    const maxY = Math.min(height, Math.max(Math.round(y), Math.round(y + h)));

    for (let cy = minY; cy < maxY; cy++) {
      for (let cx = minX; cx < maxX; cx++) {
        const idx = (cy * width + cx) * 4;
        data[idx + 3] = 0;
      }
    }
  } else if (selection.type === 'ellipse') {
    const cx = selection.x + selection.width / 2;
    const cy = selection.y + selection.height / 2;
    const rX = Math.abs(selection.width / 2);
    const rY = Math.abs(selection.height / 2);
    if (rX <= 0 || rY <= 0) return;

    const minX = Math.max(0, Math.floor(cx - rX));
    const maxX = Math.min(width, Math.ceil(cx + rX));
    const minY = Math.max(0, Math.floor(cy - rY));
    const maxY = Math.min(height, Math.ceil(cy + rY));

    for (let y = minY; y < maxY; y++) {
      for (let x = minX; x < maxX; x++) {
        const dx = (x - cx) / rX;
        const dy = (y - cy) / rY;
        if (dx * dx + dy * dy <= 1) {
          const idx = (y * width + x) * 4;
          data[idx + 3] = 0;
        }
      }
    }
  } else if (selection.type === 'lasso' || selection.type === 'polygon') {
    const points = selection.points || [];
    if (points.length < 3) return;

    let minX = width, maxX = 0, minY = height, maxY = 0;
    for (const p of points) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    minX = Math.max(0, Math.floor(minX));
    maxX = Math.min(width, Math.ceil(maxX));
    minY = Math.max(0, Math.floor(minY));
    maxY = Math.min(height, Math.ceil(maxY));

    for (let y = minY; y < maxY; y++) {
      for (let x = minX; x < maxX; x++) {
        if (isPointInPolygon([x, y], points)) {
          const idx = (y * width + x) * 4;
          data[idx + 3] = 0;
        }
      }
    }
  } else if ((selection.type === 'wand' || selection.type === 'mask') && selection.mask) {
    const mask = selection.mask;
    const mW = selection.maskWidth || width;
    const mH = selection.maskHeight || height;
    const ox = Math.round(selection.offsetX || 0);
    const oy = Math.round(selection.offsetY || 0);
    for (let y = 0; y < height; y++) {
      const my = y - oy;
      if (my < 0 || my >= mH) continue;
      for (let x = 0; x < width; x++) {
        const mx = x - ox;
        if (mx < 0 || mx >= mW) continue;
        const mVal = mask[my * mW + mx];
        if (mVal > 0) {
          const alpha = mVal > 1 ? mVal / 255 : 1;
          const pIdx = (y * width + x) * 4 + 3;
          data[pIdx] = Math.round(data[pIdx] * (1 - alpha));
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

/**
 * High-level helper: Delete pixels inside selection from a dataURL
 */
export async function deletePixelsInsideSelection(
  dataUrl,
  selection,
  layerPos = { x: 0, y: 0 },
  layerSize = null
) {
  if (!dataUrl || !selection) return dataUrl;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const w = layerSize?.width || img.naturalWidth || img.width;
      const h = layerSize?.height || img.naturalHeight || img.height;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);

      const localSelection = {
        ...selection,
        x: (selection.x || 0) - (layerPos.x || 0),
        y: (selection.y || 0) - (layerPos.y || 0),
        offsetX: -(layerPos.x || 0),
        offsetY: -(layerPos.y || 0),
        points: selection.points
          ? selection.points.map((p) => ({
            x: p.x - (layerPos.x || 0),
            y: p.y - (layerPos.y || 0),
          }))
          : undefined,
      };

      deletePixelsInSelection(ctx, w, h, localSelection);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

/**
 * Extract pixels inside an active selection into a transparent PNG dataUrl
 */
export async function extractPixelsFromSelection(
  dataUrl,
  selection,
  layerPos = { x: 0, y: 0 },
  layerSize = null
) {
  if (!dataUrl || !selection) return null;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const origW = layerSize?.width || img.naturalWidth || img.width;
      const origH = layerSize?.height || img.naturalHeight || img.height;

      const selX = Math.round(selection.x ?? 0);
      const selY = Math.round(selection.y ?? 0);
      const selW = Math.max(1, Math.round(selection.width ?? 1));
      const selH = Math.max(1, Math.round(selection.height ?? 1));

      const lX = Math.round(layerPos.x ?? 0);
      const lY = Math.round(layerPos.y ?? 0);

      const outCanvas = document.createElement('canvas');
      outCanvas.width = selW;
      outCanvas.height = selH;
      const outCtx = outCanvas.getContext('2d');

      const fullCanvas = document.createElement('canvas');
      fullCanvas.width = origW;
      fullCanvas.height = origH;
      const fullCtx = fullCanvas.getContext('2d');
      fullCtx.drawImage(img, 0, 0, origW, origH);

      const relX = selX - lX;
      const relY = selY - lY;

      outCtx.drawImage(fullCanvas, relX, relY, selW, selH, 0, 0, selW, selH);

      if (selection.type === 'ellipse') {
        const maskCanvas = document.createElement('canvas');
        maskCanvas.width = selW;
        maskCanvas.height = selH;
        const mCtx = maskCanvas.getContext('2d');
        mCtx.fillStyle = '#000000';
        mCtx.beginPath();
        mCtx.ellipse(selW / 2, selH / 2, selW / 2, selH / 2, 0, 0, Math.PI * 2);
        mCtx.fill();

        outCtx.globalCompositeOperation = 'destination-in';
        outCtx.drawImage(maskCanvas, 0, 0);
      } else if (selection.type === 'lasso' || selection.type === 'polygon') {
        const points = selection.points || [];
        if (points.length >= 3) {
          const maskCanvas = document.createElement('canvas');
          maskCanvas.width = selW;
          maskCanvas.height = selH;
          const mCtx = maskCanvas.getContext('2d');
          mCtx.fillStyle = '#000000';
          mCtx.beginPath();
          points.forEach((p, idx) => {
            const px = p.x - selX;
            const py = p.y - selY;
            if (idx === 0) mCtx.moveTo(px, py);
            else mCtx.lineTo(px, py);
          });
          mCtx.closePath();
          mCtx.fill();

          outCtx.globalCompositeOperation = 'destination-in';
          outCtx.drawImage(maskCanvas, 0, 0);
        }
      } else if ((selection.type === 'mask' || selection.type === 'wand') && selection.mask) {
        const outImg = outCtx.getImageData(0, 0, selW, selH);
        const oData = outImg.data;
        const mW = selection.maskWidth || origW;
        const mH = selection.maskHeight || origH;
        for (let y = 0; y < selH; y++) {
          const my = selY + y;
          if (my < 0 || my >= mH) continue;
          for (let x = 0; x < selW; x++) {
            const mx = selX + x;
            if (mx < 0 || mx >= mW) continue;
            const mVal = selection.mask[my * mW + mx];
            const alpha = mVal > 1 ? mVal / 255 : mVal ? 1 : 0;
            oData[(y * selW + x) * 4 + 3] = Math.round(oData[(y * selW + x) * 4 + 3] * alpha);
          }
        }
        outCtx.putImageData(outImg, 0, 0);
      }

      resolve({
        dataUrl: outCanvas.toDataURL('image/png'),
        width: selW,
        height: selH,
        x: selX,
        y: selY,
      });
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}
