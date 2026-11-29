/**
 * Solves an 8x8 linear system Ax = b using Gaussian elimination with partial pivoting.
 * @param {number[][]} A
 * @param {number[]} b
 * @returns {number[] | null}
 */
function solveLinearSystem(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let maxRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const val = Math.abs(M[r][col]);
      if (val > maxVal) {
        maxVal = val;
        maxRow = r;
      }
    }
    if (maxVal < 1e-10) return null;

    if (maxRow !== col) {
      const tmp = M[col];
      M[col] = M[maxRow];
      M[maxRow] = tmp;
    }

    const pivot = M[col][col];
    for (let r = col + 1; r < n; r++) {
      const factor = M[r][col] / pivot;
      if (factor === 0) continue;
      for (let c = col; c <= n; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }

  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let sum = M[r][n];
    for (let c = r + 1; c < n; c++) {
      sum -= M[r][c] * x[c];
    }
    x[r] = sum / M[r][r];
  }
  return x;
}

/**
 * Computes a 3x3 projective homography H mapping srcPts[i] -> dstPts[i].
 * Returns flat 9-element array [h0..h7, 1] or null if degenerate.
 */
export function computeHomography(srcPts, dstPts) {
  if (!srcPts || !dstPts || srcPts.length !== 4 || dstPts.length !== 4) return null;

  const A = [];
  const b = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = srcPts[i];
    const { x: u, y: v } = dstPts[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }

  const h = solveLinearSystem(A, b);
  if (!h) return null;
  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}

function dist(a, b) {
  return Math.hypot((b.x || 0) - (a.x || 0), (b.y || 0) - (a.y || 0));
}

/**
 * Computes natural output dimensions for a 4-corner perspective quad [TL, TR, BR, BL].
 */
export function getPerspectiveOutputSize(corners) {
  if (!corners || corners.length !== 4) return { width: 1, height: 1 };
  const [tl, tr, br, bl] = corners;
  const width = Math.max(4, Math.round(Math.max(dist(tl, tr), dist(bl, br))));
  const height = Math.max(4, Math.round(Math.max(dist(tl, bl), dist(tr, br))));
  return { width, height };
}

/**
 * Warps source image/canvas using projective homography from destination rectangle
 * back to the 4 source corners [TL, TR, BR, BL] with bilinear interpolation.
 */
export function warpPerspectiveCanvas(sourceImgOrCanvas, corners, targetWidth, targetHeight) {
  const srcW = sourceImgOrCanvas.naturalWidth || sourceImgOrCanvas.width;
  const srcH = sourceImgOrCanvas.naturalHeight || sourceImgOrCanvas.height;

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = srcW;
  srcCanvas.height = srcH;
  const srcCtx = srcCanvas.getContext('2d');
  srcCtx.drawImage(sourceImgOrCanvas, 0, 0, srcW, srcH);
  const srcData = srcCtx.getImageData(0, 0, srcW, srcH).data;

  const autoSize = getPerspectiveOutputSize(corners);
  const outW = Math.max(4, Math.round(targetWidth || autoSize.width));
  const outH = Math.max(4, Math.round(targetHeight || autoSize.height));

  const dstRect = [
    { x: 0, y: 0 },
    { x: outW, y: 0 },
    { x: outW, y: outH },
    { x: 0, y: outH },
  ];

  // Backward mapping: destination (x, y) -> source (u, v)
  const H = computeHomography(dstRect, corners);
  if (!H) {
    throw new Error('Perspective corners are collinear or degenerate.');
  }

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const outCtx = outCanvas.getContext('2d');
  const outImg = outCtx.createImageData(outW, outH);
  const out = outImg.data;

  const [h0, h1, h2, h3, h4, h5, h6, h7, h8] = H;

  for (let y = 0; y < outH; y++) {
    const rowBase = y * outW * 4;
    for (let x = 0; x < outW; x++) {
      const denom = h6 * x + h7 * y + h8;
      if (Math.abs(denom) < 1e-8) continue;

      const u = (h0 * x + h1 * y + h2) / denom;
      const v = (h3 * x + h4 * y + h5) / denom;

      if (u < 0 || u >= srcW - 1 || v < 0 || v >= srcH - 1) {
        // Nearest-edge clamp if within 1px border, else transparent
        if (u >= -0.5 && u <= srcW - 0.5 && v >= -0.5 && v <= srcH - 0.5) {
          const cu = Math.max(0, Math.min(srcW - 1, Math.round(u)));
          const cv = Math.max(0, Math.min(srcH - 1, Math.round(v)));
          const sIdx = (cv * srcW + cu) * 4;
          const dIdx = rowBase + x * 4;
          out[dIdx] = srcData[sIdx];
          out[dIdx + 1] = srcData[sIdx + 1];
          out[dIdx + 2] = srcData[sIdx + 2];
          out[dIdx + 3] = srcData[sIdx + 3];
        }
        continue;
      }

      const x0 = Math.floor(u);
      const y0 = Math.floor(v);
      const x1 = Math.min(srcW - 1, x0 + 1);
      const y1 = Math.min(srcH - 1, y0 + 1);
      const fx = u - x0;
      const fy = v - y0;
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const i00 = (y0 * srcW + x0) * 4;
      const i10 = (y0 * srcW + x1) * 4;
      const i01 = (y1 * srcW + x0) * 4;
      const i11 = (y1 * srcW + x1) * 4;
      const dIdx = rowBase + x * 4;

      out[dIdx] = srcData[i00] * w00 + srcData[i10] * w10 + srcData[i01] * w01 + srcData[i11] * w11;
      out[dIdx + 1] = srcData[i00 + 1] * w00 + srcData[i10 + 1] * w10 + srcData[i01 + 1] * w01 + srcData[i11 + 1] * w11;
      out[dIdx + 2] = srcData[i00 + 2] * w00 + srcData[i10 + 2] * w10 + srcData[i01 + 2] * w01 + srcData[i11 + 2] * w11;
      out[dIdx + 3] = srcData[i00 + 3] * w00 + srcData[i10 + 3] * w10 + srcData[i01 + 3] * w01 + srcData[i11 + 3] * w11;
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  return { canvas: outCanvas, width: outW, height: outH };
}

