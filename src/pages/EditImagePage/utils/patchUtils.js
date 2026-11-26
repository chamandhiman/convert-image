/**
 * Photoshop-style Patch Tool Algorithm
 * Replaces target selection pixels with sampled source pixels with tone-matching & smooth distance-based feathering.
 */

export function applyPatch(ctx, width, height, selection, deltaX, deltaY, feather = 8, mode = 'source') {
  if (!selection || (deltaX === 0 && deltaY === 0)) return;

  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;
  const copy = new Uint8ClampedArray(data);

  const isInBaseSelection = (px, py) => {
    if (selection.type === 'rect') {
      const minX = Math.min(selection.x, selection.x + selection.width);
      const maxX = Math.max(selection.x, selection.x + selection.width);
      const minY = Math.min(selection.y, selection.y + selection.height);
      const maxY = Math.max(selection.y, selection.y + selection.height);
      return px >= minX && px <= maxX && py >= minY && py <= maxY;
    }
    if (selection.type === 'ellipse') {
      const cx = selection.x + selection.width / 2;
      const cy = selection.y + selection.height / 2;
      const rx = Math.abs(selection.width / 2);
      const ry = Math.abs(selection.height / 2);
      if (rx <= 0 || ry <= 0) return false;
      const dx = (px - cx) / rx;
      const dy = (py - cy) / ry;
      return dx * dx + dy * dy <= 1;
    }
    if (selection.points && selection.points.length >= 3) {
      let inside = false;
      const vs = selection.points;
      for (let i = 0, j = vs.length - 1; i < vs.length; j = i++) {
        const xi = vs[i].x;
        const yi = vs[i].y;
        const xj = vs[j].x;
        const yj = vs[j].y;
        const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
        if (intersect) inside = !inside;
      }
      return inside;
    }
    return false;
  };

  // In 'source' mode: selection is the target area, shifted by (+deltaX, +deltaY) to read source.
  // In 'destination' mode: selection is the source area, shifted by (+deltaX, +deltaY) to write destination.
  const targetOffsetX = mode === 'destination' ? Math.round(deltaX) : 0;
  const targetOffsetY = mode === 'destination' ? Math.round(deltaY) : 0;
  const sampleOffsetX = mode === 'destination' ? -Math.round(deltaX) : Math.round(deltaX);
  const sampleOffsetY = mode === 'destination' ? -Math.round(deltaY) : Math.round(deltaY);

  // Build target mask
  const mask = new Uint8Array(width * height);
  let minX = width;
  let maxX = -1;
  let minY = height;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (isInBaseSelection(x - targetOffsetX, y - targetOffsetY)) {
        mask[y * width + x] = 1;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return;

  // Compute boundary-ring mean RGB for tone-matched seamless blending
  let tgtR = 0;
  let tgtG = 0;
  let tgtB = 0;
  let srcR = 0;
  let srcG = 0;
  let srcB = 0;
  let ringCount = 0;

  for (let y = Math.max(1, minY); y <= Math.min(height - 2, maxY); y++) {
    for (let x = Math.max(1, minX); x <= Math.min(width - 2, maxX); x++) {
      const idx = y * width + x;
      if (!mask[idx]) continue;
      const isEdge =
        !mask[idx - 1] || !mask[idx + 1] || !mask[idx - width] || !mask[idx + width];
      if (!isEdge) continue;

      const tOff = idx * 4;
      const sx = Math.max(0, Math.min(width - 1, x + sampleOffsetX));
      const sy = Math.max(0, Math.min(height - 1, y + sampleOffsetY));
      const sOff = (sy * width + sx) * 4;
      if (copy[tOff + 3] > 0 && copy[sOff + 3] > 0) {
        tgtR += copy[tOff];
        tgtG += copy[tOff + 1];
        tgtB += copy[tOff + 2];
        srcR += copy[sOff];
        srcG += copy[sOff + 1];
        srcB += copy[sOff + 2];
        ringCount++;
      }
    }
  }

  const diffR = ringCount > 0 ? (tgtR - srcR) / ringCount : 0;
  const diffG = ringCount > 0 ? (tgtG - srcG) / ringCount : 0;
  const diffB = ringCount > 0 ? (tgtB - srcB) / ringCount : 0;

  // Compute approximate inward distance from boundary for smooth feathering
  const effFeather = Math.max(1, Math.min(24, feather));
  const distMap = new Float32Array(width * height);
  distMap.fill(effFeather + 1);
  const queue = [];

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const idx = y * width + x;
      if (!mask[idx]) continue;
      const isEdge =
        x === 0 ||
        x === width - 1 ||
        y === 0 ||
        y === height - 1 ||
        !mask[idx - 1] ||
        !mask[idx + 1] ||
        !mask[idx - width] ||
        !mask[idx + width];
      if (isEdge) {
        distMap[idx] = 0;
        queue.push(x, y);
      }
    }
  }

  let head = 0;
  while (head < queue.length) {
    const px = queue[head++];
    const py = queue[head++];
    const curD = distMap[py * width + px];
    if (curD >= effFeather) continue;
    const neighbors = [
      [px + 1, py],
      [px - 1, py],
      [px, py + 1],
      [px, py - 1],
    ];
    for (const [nx, ny] of neighbors) {
      if (nx < minX || nx > maxX || ny < minY || ny > maxY) continue;
      const nIdx = ny * width + nx;
      if (!mask[nIdx]) continue;
      if (distMap[nIdx] > curD + 1) {
        distMap[nIdx] = curD + 1;
        queue.push(nx, ny);
      }
    }
  }

  // Blend tone-adjusted source pixels into target using smooth feather alpha
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const idx = y * width + x;
      if (!mask[idx]) continue;

      const tOff = idx * 4;
      if (copy[tOff + 3] === 0) continue; // Preserve transparency

      const sx = Math.max(0, Math.min(width - 1, x + sampleOffsetX));
      const sy = Math.max(0, Math.min(height - 1, y + sampleOffsetY));
      const sOff = (sy * width + sx) * 4;

      const d = distMap[idx];
      const featherAlpha = Math.max(0.15, Math.min(1, (d + 1) / (effFeather + 1)));
      const toneWeight = Math.max(0.2, 1 - d / (effFeather * 2.5));

      const adjR = Math.max(0, Math.min(255, copy[sOff] + diffR * toneWeight));
      const adjG = Math.max(0, Math.min(255, copy[sOff + 1] + diffG * toneWeight));
      const adjB = Math.max(0, Math.min(255, copy[sOff + 2] + diffB * toneWeight));

      data[tOff] = Math.round(copy[tOff] + (adjR - copy[tOff]) * featherAlpha);
      data[tOff + 1] = Math.round(copy[tOff + 1] + (adjG - copy[tOff + 1]) * featherAlpha);
      data[tOff + 2] = Math.round(copy[tOff + 2] + (adjB - copy[tOff + 2]) * featherAlpha);
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

/**
 * High-level helper: applyPatchBlend on a dataURL
 */
export async function applyPatchBlend(
  dataUrl,
  selection,
  sourceOffset = { x: 0, y: 0 },
  mode = 'source',
  feather = 4
) {
  if (!dataUrl || !selection) return dataUrl;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);

      const dx = Math.round(sourceOffset.x || 0);
      const dy = Math.round(sourceOffset.y || 0);

      applyPatch(ctx, w, h, selection, dx, dy, feather, mode);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}
