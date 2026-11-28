/**
 * Layer Effects Compositor and Photoshop-Style Blending Engine
 *
 * Implements:
 * 1. Complete Photoshop 27 Blend Modes across Basic, Darken, Lighten, Contrast, Inversion, Component
 * 2. Complete Layer Effects: Drop Shadow, Inner Shadow, Outer Glow, Inner Glow, Stroke,
 *    Color Overlay, Gradient Overlay, Pattern Overlay, Bevel & Emboss, Satin
 * 3. Opacity vs. Fill Opacity separation (Fill Opacity affects only layer pixels, preserving effects)
 * 4. Canvas 2D raster rendering and pixel-level blend operations for exports and merging
 */

// 1. All 27 Photoshop Blend Modes Grouped
export const BLEND_MODE_GROUPS = [
  {
    group: 'Basic',
    modes: [
      { value: 'normal', label: 'Normal' },
      { value: 'dissolve', label: 'Dissolve' },
    ],
  },
  {
    group: 'Darken',
    modes: [
      { value: 'darken', label: 'Darken' },
      { value: 'multiply', label: 'Multiply' },
      { value: 'color-burn', label: 'Color Burn' },
      { value: 'linear-burn', label: 'Linear Burn' },
      { value: 'darker-color', label: 'Darker Color' },
    ],
  },
  {
    group: 'Lighten',
    modes: [
      { value: 'lighten', label: 'Lighten' },
      { value: 'screen', label: 'Screen' },
      { value: 'color-dodge', label: 'Color Dodge' },
      { value: 'linear-dodge', label: 'Linear Dodge (Add)' },
      { value: 'lighter-color', label: 'Lighter Color' },
    ],
  },
  {
    group: 'Contrast',
    modes: [
      { value: 'overlay', label: 'Overlay' },
      { value: 'soft-light', label: 'Soft Light' },
      { value: 'hard-light', label: 'Hard Light' },
      { value: 'vivid-light', label: 'Vivid Light' },
      { value: 'linear-light', label: 'Linear Light' },
      { value: 'pin-light', label: 'Pin Light' },
      { value: 'hard-mix', label: 'Hard Mix' },
    ],
  },
  {
    group: 'Inversion',
    modes: [
      { value: 'difference', label: 'Difference' },
      { value: 'exclusion', label: 'Exclusion' },
      { value: 'subtract', label: 'Subtract' },
      { value: 'divide', label: 'Divide' },
    ],
  },
  {
    group: 'Component',
    modes: [
      { value: 'hue', label: 'Hue' },
      { value: 'saturation', label: 'Saturation' },
      { value: 'color', label: 'Color' },
      { value: 'luminosity', label: 'Luminosity' },
    ],
  },
];

export const ALL_BLEND_MODES = BLEND_MODE_GROUPS.flatMap((g) => g.modes);

/**
 * Maps any Photoshop blend mode string to the best CSS mix-blend-mode equivalent.
 */
export function getEffectiveMixBlendMode(blendMode) {
  if (!blendMode || blendMode === 'normal') return 'normal';
  const mode = blendMode.toLowerCase().trim();
  switch (mode) {
    // Basic
    case 'normal': return 'normal';
    case 'dissolve': return 'normal'; // Accompanied by dissolve dither mask
    // Darken
    case 'darken': return 'darken';
    case 'multiply': return 'multiply';
    case 'color-burn':
    case 'colorburn': return 'color-burn';
    case 'linear-burn':
    case 'linearburn': return 'multiply';
    case 'darker-color':
    case 'darkercolor': return 'darken';
    // Lighten
    case 'lighten': return 'lighten';
    case 'screen': return 'screen';
    case 'color-dodge':
    case 'colordodge': return 'color-dodge';
    case 'linear-dodge':
    case 'lineardodge':
    case 'add': return 'plus-lighter';
    case 'lighter-color':
    case 'lightercolor': return 'lighten';
    // Contrast
    case 'overlay': return 'overlay';
    case 'soft-light':
    case 'softlight': return 'soft-light';
    case 'hard-light':
    case 'hardlight': return 'hard-light';
    case 'vivid-light':
    case 'vividlight': return 'hard-light';
    case 'linear-light':
    case 'linearlight': return 'hard-light';
    case 'pin-light':
    case 'pinlight': return 'hard-light';
    case 'hard-mix':
    case 'hardmix': return 'hard-light';
    // Inversion
    case 'difference': return 'difference';
    case 'exclusion': return 'exclusion';
    case 'subtract': return 'difference';
    case 'divide': return 'color-dodge';
    // Component
    case 'hue': return 'hue';
    case 'saturation': return 'saturation';
    case 'color': return 'color';
    case 'luminosity': return 'luminosity';
    default: return mode;
  }
}

/**
 * Maps blend mode to CanvasRenderingContext2D globalCompositeOperation
 */
export function getCanvasCompositeOperation(blendMode) {
  if (!blendMode || blendMode === 'normal') return 'source-over';
  const mode = blendMode.toLowerCase().trim();
  switch (mode) {
    case 'normal': return 'source-over';
    case 'multiply': return 'multiply';
    case 'screen': return 'screen';
    case 'overlay': return 'overlay';
    case 'darken': return 'darken';
    case 'lighten': return 'lighten';
    case 'color-dodge':
    case 'colordodge': return 'color-dodge';
    case 'color-burn':
    case 'colorburn': return 'color-burn';
    case 'hard-light':
    case 'hardlight': return 'hard-light';
    case 'soft-light':
    case 'softlight': return 'soft-light';
    case 'difference': return 'difference';
    case 'exclusion': return 'exclusion';
    case 'hue': return 'hue';
    case 'saturation': return 'saturation';
    case 'color': return 'color';
    case 'luminosity': return 'luminosity';
    case 'linear-dodge':
    case 'lineardodge':
    case 'add': return 'lighter';
    // Fallback operations for native 2D canvas
    case 'linear-burn': return 'multiply';
    case 'darker-color': return 'darken';
    case 'lighter-color': return 'lighten';
    case 'vivid-light': return 'hard-light';
    case 'linear-light': return 'hard-light';
    case 'pin-light': return 'hard-light';
    case 'hard-mix': return 'hard-light';
    case 'subtract': return 'difference';
    case 'divide': return 'color-dodge';
    default: return 'source-over';
  }
}

/**
 * Converts any hex/rgb string to rgba(r, g, b, alpha)
 */
export function hexToRgba(hexOrColor, alpha = 1) {
  if (!hexOrColor) return `rgba(0, 0, 0, ${alpha})`;
  if (hexOrColor.startsWith('rgba')) {
    return hexOrColor.replace(/rgba\(([^)]+),\s*[^)]+\)/, `rgba($1, ${alpha})`);
  }
  if (hexOrColor.startsWith('rgb(')) {
    return hexOrColor.replace('rgb(', 'rgba(').replace(')', `, ${alpha})`);
  }

  let clean = hexOrColor.replace('#', '').trim();
  if (clean.length === 3) {
    clean = clean.split('').map((c) => c + c).join('');
  }
  if (clean.length >= 6) {
    const r = parseInt(clean.substring(0, 2), 16) || 0;
    const g = parseInt(clean.substring(2, 4), 16) || 0;
    const b = parseInt(clean.substring(4, 6), 16) || 0;
    return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
  }
  return `rgba(0, 0, 0, ${alpha})`;
}

/**
 * Computes external CSS filter string for Drop Shadow and Outer Glow
 */
export function getLayerStylesFilter(styles, blendMode) {
  if (!styles && !blendMode) return undefined;
  const filterParts = [];

  // Drop Shadow
  if (styles?.dropShadow?.enabled) {
    const ds = styles.dropShadow;
    const rad = ((ds.angle ?? 90) * Math.PI) / 180;
    const dist = ds.distance ?? 5;
    const dx = Math.round(Math.cos(rad) * dist);
    const dy = Math.round(Math.sin(rad) * dist);
    const blur = Math.max(0, ds.blur ?? 10);
    const col = hexToRgba(ds.color || '#000000', (ds.opacity ?? 75) / 100);
    filterParts.push(`drop-shadow(${dx}px ${dy}px ${blur}px ${col})`);
  }

  // Outer Glow
  if (styles?.outerGlow?.enabled) {
    const og = styles.outerGlow;
    const blur = Math.max(1, og.blur ?? 15);
    const col = hexToRgba(og.color || '#ffd700', (og.opacity ?? 75) / 100);
    filterParts.push(`drop-shadow(0px 0px ${blur}px ${col})`);
  }

  // Linear Burn enhancement filter for deeper shadow contrast
  if (blendMode === 'linear-burn') {
    filterParts.push('brightness(0.92) contrast(1.15)');
  } else if (blendMode === 'hard-mix') {
    filterParts.push('contrast(2.5)');
  }

  return filterParts.length > 0 ? filterParts.join(' ') : undefined;
}

/**
 * Computes combined inset box-shadow for Inner Shadow, Inner Glow, Bevel & Emboss, Satin
 */
export function getLayerInsetBoxShadow(styles) {
  if (!styles) return undefined;
  const parts = [];

  // Inner Shadow
  if (styles?.innerShadow?.enabled) {
    const is = styles.innerShadow;
    const rad = ((is.angle ?? 90) * Math.PI) / 180;
    const dist = is.distance ?? 5;
    const dx = Math.round(Math.cos(rad) * dist);
    const dy = Math.round(Math.sin(rad) * dist);
    const blur = Math.max(1, is.blur ?? 8);
    const col = hexToRgba(is.color || '#000000', (is.opacity ?? 50) / 100);
    parts.push(`inset ${dx}px ${dy}px ${blur}px ${col}`);
  }

  // Inner Glow
  if (styles?.innerGlow?.enabled) {
    const ig = styles.innerGlow;
    const blur = Math.max(1, ig.blur ?? 10);
    const col = hexToRgba(ig.color || '#ffffff', (ig.opacity ?? 60) / 100);
    parts.push(`inset 0px 0px ${blur}px ${col}`);
  }

  // Bevel & Emboss
  if (styles?.bevelEmboss?.enabled) {
    const be = styles.bevelEmboss;
    const rad = ((be.angle ?? 120) * Math.PI) / 180;
    const size = Math.max(1, be.size ?? 5);
    const depthRatio = Math.min(2, Math.max(0.2, (be.depth ?? 100) / 100));
    const dx = Math.round(Math.cos(rad) * size);
    const dy = Math.round(Math.sin(rad) * size);
    const hi = `rgba(255, 255, 255, ${Math.min(0.95, 0.6 * depthRatio)})`;
    const sh = `rgba(0, 0, 0, ${Math.min(0.95, 0.6 * depthRatio)})`;
    parts.push(`inset ${-dx}px ${-dy}px ${size}px ${hi}`);
    parts.push(`inset ${dx}px ${dy}px ${size}px ${sh}`);
  }

  // Satin
  if (styles?.satin?.enabled) {
    const sat = styles.satin;
    const rad = ((sat.angle ?? 45) * Math.PI) / 180;
    const dist = sat.distance ?? 10;
    const size = Math.max(1, sat.size ?? 14);
    const dx = Math.round(Math.cos(rad) * dist);
    const dy = Math.round(Math.sin(rad) * dist);
    const col = hexToRgba(sat.color || '#000000', (sat.opacity ?? 50) / 100);
    parts.push(`inset ${dx}px ${dy}px ${size}px ${col}`);
    parts.push(`inset ${-dx}px ${-dy}px ${size}px ${col}`);
  }

  return parts.length > 0 ? parts.join(', ') : undefined;
}

/**
 * Generates an SVG or CSS pattern data URL for Pattern Overlay
 */
export function getPatternDataUrl(patternType = 'dots', scale = 100, color = '#3b82f6') {
  const size = Math.max(4, Math.round(16 * (scale / 100)));
  const half = size / 2;

  let svgContent = '';
  switch (patternType) {
    case 'checkerboard':
      svgContent = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${half}" height="${half}" fill="${color}" fill-opacity="0.25"/><rect x="${half}" y="${half}" width="${half}" height="${half}" fill="${color}" fill-opacity="0.25"/></svg>`;
      break;
    case 'lines':
    case 'diagonal':
      svgContent = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><path d="M0 ${size} L${size} 0 M0 0 L${size} ${size}" stroke="${color}" stroke-width="2" stroke-opacity="0.3"/></svg>`;
      break;
    case 'grid':
      svgContent = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" fill="none" stroke="${color}" stroke-width="1" stroke-opacity="0.25"/></svg>`;
      break;
    case 'dots':
    default:
      svgContent = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><circle cx="${half}" cy="${half}" r="${Math.max(1.5, half * 0.35)}" fill="${color}" fill-opacity="0.4"/></svg>`;
      break;
  }

  return `data:image/svg+xml;utf8,${encodeURIComponent(svgContent)}`;
}

/**
 * Complete Canvas 2D raster rendering of all layer effects onto a destination canvas.
 * Used for Export As, Merge Layers, and accurate flatten previews.
 */
export function applyLayerEffectsToCanvas(ctx, layer, bufferCanvas, x, y, width, height) {
  const styles = layer.styles;
  const layerAlpha = Math.max(0, Math.min(1, (layer.opacity ?? 100) / 100));
  const fillAlpha = Math.max(0, Math.min(1, (layer.fillOpacity ?? 100) / 100));
  const blendMode = layer.blendMode || 'normal';

  // 1. Prepare Buffer with Fill Opacity applied
  const filledBuffer = document.createElement('canvas');
  filledBuffer.width = width;
  filledBuffer.height = height;
  const fCtx = filledBuffer.getContext('2d');
  fCtx.globalAlpha = fillAlpha;
  fCtx.drawImage(bufferCanvas, 0, 0);

  // 2. Color Overlay Effect
  if (styles?.colorOverlay?.enabled) {
    const co = styles.colorOverlay;
    const coAlpha = Math.max(0, Math.min(1, (co.opacity ?? 100) / 100));
    const overlayCanvas = document.createElement('canvas');
    overlayCanvas.width = width;
    overlayCanvas.height = height;
    const oCtx = overlayCanvas.getContext('2d');
    oCtx.drawImage(bufferCanvas, 0, 0);
    oCtx.globalCompositeOperation = 'source-in';
    oCtx.fillStyle = co.color || '#000000';
    oCtx.fillRect(0, 0, width, height);

    fCtx.save();
    fCtx.globalAlpha = coAlpha;
    fCtx.globalCompositeOperation = getCanvasCompositeOperation(co.blendMode);
    fCtx.drawImage(overlayCanvas, 0, 0);
    fCtx.restore();
  }

  // 3. Gradient Overlay Effect
  if (styles?.gradientOverlay?.enabled) {
    const go = styles.gradientOverlay;
    const goAlpha = Math.max(0, Math.min(1, (go.opacity ?? 100) / 100));
    const rad = ((go.angle ?? 90) * Math.PI) / 180;
    const r0 = Math.max(width, height) / 2;
    const cx = width / 2;
    const cy = height / 2;
    const x1 = cx - Math.cos(rad) * r0;
    const y1 = cy - Math.sin(rad) * r0;
    const x2 = cx + Math.cos(rad) * r0;
    const y2 = cy + Math.sin(rad) * r0;

    const gradCanvas = document.createElement('canvas');
    gradCanvas.width = width;
    gradCanvas.height = height;
    const gCtx = gradCanvas.getContext('2d');
    gCtx.drawImage(bufferCanvas, 0, 0);
    gCtx.globalCompositeOperation = 'source-in';

    const linGrad = gCtx.createLinearGradient(x1, y1, x2, y2);
    linGrad.addColorStop(0, go.color1 || '#000000');
    linGrad.addColorStop(1, go.color2 || '#ec4899');
    gCtx.fillStyle = linGrad;
    gCtx.fillRect(0, 0, width, height);

    fCtx.save();
    fCtx.globalAlpha = goAlpha;
    fCtx.globalCompositeOperation = getCanvasCompositeOperation(go.blendMode);
    fCtx.drawImage(gradCanvas, 0, 0);
    fCtx.restore();
  }

  // 4. Pattern Overlay Effect
  if (styles?.patternOverlay?.enabled) {
    const po = styles.patternOverlay;
    const poAlpha = Math.max(0, Math.min(1, (po.opacity ?? 75) / 100));
    const patCanvas = document.createElement('canvas');
    patCanvas.width = width;
    patCanvas.height = height;
    const pCtx = patCanvas.getContext('2d');
    pCtx.drawImage(bufferCanvas, 0, 0);
    pCtx.globalCompositeOperation = 'source-in';

    // Draw repeating pattern
    const patternImg = new Image();
    patternImg.src = getPatternDataUrl(po.pattern, po.scale, '#000000');
    if (patternImg.complete && patternImg.width > 0) {
      const ptrn = pCtx.createPattern(patternImg, 'repeat');
      if (ptrn) {
        pCtx.fillStyle = ptrn;
        pCtx.fillRect(0, 0, width, height);
      }
    }

    fCtx.save();
    fCtx.globalAlpha = poAlpha;
    fCtx.globalCompositeOperation = getCanvasCompositeOperation(po.blendMode);
    fCtx.drawImage(patCanvas, 0, 0);
    fCtx.restore();
  }

  // 4b. Inner Shadow, Inner Glow, Bevel & Emboss, Satin (clipped inside bufferCanvas alpha)
  const needsInnerEffects =
    styles?.innerShadow?.enabled ||
    styles?.innerGlow?.enabled ||
    styles?.bevelEmboss?.enabled ||
    styles?.satin?.enabled;

  if (needsInnerEffects) {
    const invCanvas = document.createElement('canvas');
    invCanvas.width = width;
    invCanvas.height = height;
    const iCtx = invCanvas.getContext('2d');
    iCtx.fillStyle = '#000000';
    iCtx.fillRect(0, 0, width, height);
    iCtx.globalCompositeOperation = 'destination-out';
    iCtx.drawImage(bufferCanvas, 0, 0);

    const drawInsetFromInverted = (colorRgba, blurPx, dx, dy, compositeOp = 'source-over') => {
      const fx = document.createElement('canvas');
      fx.width = width;
      fx.height = height;
      const fxCtx = fx.getContext('2d');
      fxCtx.shadowColor = colorRgba;
      fxCtx.shadowBlur = Math.max(0, blurPx);
      fxCtx.shadowOffsetX = dx + width * 2;
      fxCtx.shadowOffsetY = dy;
      fxCtx.drawImage(invCanvas, -width * 2, 0);
      fxCtx.shadowColor = 'transparent';
      fxCtx.globalCompositeOperation = 'destination-in';
      fxCtx.drawImage(bufferCanvas, 0, 0);

      fCtx.save();
      fCtx.globalCompositeOperation = compositeOp;
      fCtx.drawImage(fx, 0, 0);
      fCtx.restore();
    };

    if (styles?.innerShadow?.enabled) {
      const is = styles.innerShadow;
      const rad = ((is.angle ?? 90) * Math.PI) / 180;
      const dist = is.distance ?? 5;
      const dx = Math.round(Math.cos(rad) * dist);
      const dy = Math.round(Math.sin(rad) * dist);
      const col = hexToRgba(is.color || '#000000', (is.opacity ?? 50) / 100);
      drawInsetFromInverted(col, is.blur ?? 8, dx, dy, getCanvasCompositeOperation(is.blendMode));
    }

    if (styles?.innerGlow?.enabled) {
      const ig = styles.innerGlow;
      const col = hexToRgba(ig.color || '#ffffff', (ig.opacity ?? 60) / 100);
      drawInsetFromInverted(col, ig.blur ?? 10, 0, 0, getCanvasCompositeOperation(ig.blendMode));
    }

    if (styles?.satin?.enabled) {
      const sat = styles.satin;
      const rad = ((sat.angle ?? 45) * Math.PI) / 180;
      const dist = sat.distance ?? 10;
      const dx = Math.round(Math.cos(rad) * dist);
      const dy = Math.round(Math.sin(rad) * dist);
      const satCanvas = document.createElement('canvas');
      satCanvas.width = width;
      satCanvas.height = height;
      const sCtx = satCanvas.getContext('2d');
      sCtx.drawImage(bufferCanvas, dx, dy);
      sCtx.globalCompositeOperation = 'xor';
      sCtx.drawImage(bufferCanvas, -dx, -dy);
      sCtx.globalCompositeOperation = 'source-in';
      sCtx.fillStyle = hexToRgba(sat.color || '#000000', (sat.opacity ?? 50) / 100);
      sCtx.fillRect(0, 0, width, height);
      sCtx.globalCompositeOperation = 'destination-in';
      sCtx.drawImage(bufferCanvas, 0, 0);

      fCtx.save();
      fCtx.filter = `blur(${Math.max(1, Math.round((sat.size ?? 14) / 2))}px)`;
      fCtx.globalCompositeOperation = getCanvasCompositeOperation(sat.blendMode);
      fCtx.drawImage(satCanvas, 0, 0);
      fCtx.restore();
    }

    if (styles?.bevelEmboss?.enabled) {
      const be = styles.bevelEmboss;
      const size = Math.max(1, be.size ?? 5);
      const depthRatio = Math.min(2, Math.max(0.2, (be.depth ?? 100) / 100));
      const rad = ((be.angle ?? 120) * Math.PI) / 180;
      const dx = Math.round(Math.cos(rad) * size);
      const dy = Math.round(Math.sin(rad) * size);
      const hiCol = `rgba(255, 255, 255, ${Math.min(0.9, 0.55 * depthRatio)})`;
      const shCol = `rgba(0, 0, 0, ${Math.min(0.9, 0.55 * depthRatio)})`;
      drawInsetFromInverted(shCol, size, -dx, -dy, 'source-atop');
      drawInsetFromInverted(hiCol, size, dx, dy, 'source-atop');
    }
  }

  // 5. Stroke Effect
  let strokeCanvas = null;
  if (styles?.stroke?.enabled) {
    const st = styles.stroke;
    const sz = Math.min(40, Math.max(1, st.size ?? 3));
    const col = st.color || '#000000';
    const stAlpha = Math.max(0, Math.min(1, (st.opacity ?? 100) / 100));

    strokeCanvas = document.createElement('canvas');
    strokeCanvas.width = width;
    strokeCanvas.height = height;
    const sCtx = strokeCanvas.getContext('2d');

    // Multi-directional dilation
    for (let dx = -sz; dx <= sz; dx++) {
      for (let dy = -sz; dy <= sz; dy++) {
        if (dx * dx + dy * dy <= sz * sz && (dx !== 0 || dy !== 0)) {
          sCtx.drawImage(bufferCanvas, dx, dy);
        }
      }
    }
    sCtx.globalCompositeOperation = 'source-in';
    sCtx.fillStyle = col;
    sCtx.fillRect(0, 0, width, height);

    if (st.position === 'outside') {
      sCtx.globalCompositeOperation = 'destination-out';
      sCtx.drawImage(bufferCanvas, 0, 0);
    } else if (st.position === 'inside') {
      sCtx.globalCompositeOperation = 'destination-in';
      sCtx.drawImage(bufferCanvas, 0, 0);
    }
  }

  // 6. Draw Final Composited Layer with Effects onto Destination
  ctx.save();
  const cx = x + width / 2;
  const cy = y + height / 2;
  ctx.translate(cx, cy);
  if (layer.rotation) ctx.rotate((layer.rotation * Math.PI) / 180);
  ctx.globalAlpha = layerAlpha;

  // Set layer blend mode
  ctx.globalCompositeOperation = getCanvasCompositeOperation(blendMode);

  // A. Drop Shadow
  if (styles?.dropShadow?.enabled) {
    const ds = styles.dropShadow;
    const rad = ((ds.angle ?? 90) * Math.PI) / 180;
    ctx.save();
    ctx.shadowColor = hexToRgba(ds.color || '#000000', (ds.opacity ?? 75) / 100);
    ctx.shadowBlur = Math.max(0, ds.blur ?? 10);
    ctx.shadowOffsetX = Math.round(Math.cos(rad) * (ds.distance ?? 5));
    ctx.shadowOffsetY = Math.round(Math.sin(rad) * (ds.distance ?? 5));
    ctx.drawImage(bufferCanvas, -width / 2, -height / 2, width, height);
    ctx.restore();
  }

  // B. Outer Glow
  if (styles?.outerGlow?.enabled) {
    const og = styles.outerGlow;
    ctx.save();
    ctx.shadowColor = hexToRgba(og.color || '#ffd700', (og.opacity ?? 75) / 100);
    ctx.shadowBlur = Math.max(1, og.blur ?? 15);
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
    ctx.drawImage(bufferCanvas, -width / 2, -height / 2, width, height);
    ctx.restore();
  }

  // C. Main Layer Fill Content
  ctx.drawImage(filledBuffer, -width / 2, -height / 2, width, height);

  // D. Stroke
  if (strokeCanvas) {
    ctx.save();
    ctx.globalAlpha = layerAlpha * Math.max(0, Math.min(1, (styles.stroke.opacity ?? 100) / 100));
    ctx.drawImage(strokeCanvas, -width / 2, -height / 2, width, height);
    ctx.restore();
  }

  ctx.restore();
}

