// Color contrast & high-visibility caret calculation helpers

export function parseColorToRgb(color) {
  if (!color || typeof color !== 'string' || color === 'transparent') return null;
  const c = color.trim().toLowerCase();
  if (c.startsWith('#')) {
    const hex = c.slice(1);
    if (hex.length === 3) {
      return {
        r: parseInt(hex[0] + hex[0], 16),
        g: parseInt(hex[1] + hex[1], 16),
        b: parseInt(hex[2] + hex[2], 16),
        a: 1,
      };
    }
    if (hex.length === 6) {
      return {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16),
        a: 1,
      };
    }
    if (hex.length === 8) {
      return {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16),
        a: parseInt(hex.slice(6, 8), 16) / 255,
      };
    }
  }
  const rgbMatch = c.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/);
  if (rgbMatch) {
    return {
      r: parseFloat(rgbMatch[1]),
      g: parseFloat(rgbMatch[2]),
      b: parseFloat(rgbMatch[3]),
      a: rgbMatch[4] !== undefined ? parseFloat(rgbMatch[4]) : 1,
    };
  }
  if (c === 'black') return { r: 0, g: 0, b: 0, a: 1 };
  if (c === 'white') return { r: 255, g: 255, b: 255, a: 1 };
  if (c === 'purple') return { r: 128, g: 0, b: 128, a: 1 };
  if (c === 'red') return { r: 255, g: 0, b: 0, a: 1 };
  return null;
}

export function getLuminance(rgb) {
  if (!rgb) return 255;
  return 0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b;
}

export function getColorDistance(rgb1, rgb2) {
  if (!rgb1 || !rgb2) return 255;
  return Math.sqrt(
    Math.pow(rgb1.r - rgb2.r, 2) +
    Math.pow(rgb1.g - rgb2.g, 2) +
    Math.pow(rgb1.b - rgb2.b, 2)
  );
}

export function getEffectiveBg(layer, layers = [], canvasBgOption = 'transparent', canvasCustomColor = '#ffffff') {
  if (layer?.bgColor && layer.bgColor !== 'transparent' && layer.bgColor !== 'rgba(0, 0, 0, 0)') {
    return layer.bgColor;
  }
  if (canvasBgOption === 'white') return '#ffffff';
  if (canvasBgOption === 'black') return '#000000';
  if ((canvasBgOption === 'custom' || canvasBgOption === 'color') && canvasCustomColor) {
    return canvasCustomColor;
  }
  if (layers && layers.length > 0) {
    const layerIdx = layer ? layers.findIndex((l) => l.id === layer.id) : layers.length;
    const searchIdx = layerIdx > 0 ? layerIdx - 1 : layers.length - 1;
    for (let k = searchIdx; k >= 0; k--) {
      const lower = layers[k];
      if (!lower || lower.hidden) continue;
      if (lower.id === 'background' || lower.isBackground || lower.fillColor || lower.bgColor) {
        const bgVal = lower.fillColor || lower.bgColor || (lower.styles?.colorOverlay?.enabled ? lower.styles.colorOverlay.color : null);
        if (bgVal && bgVal !== 'transparent') {
          return bgVal;
        }
      }
      if (lower.type === 'shape' && (lower.fill || lower.color)) {
        const shapeFill = lower.fill || lower.color;
        if (shapeFill && shapeFill !== 'transparent') {
          return shapeFill;
        }
      }
    }
  }
  return '#ffffff';
}

export function getContrastingCaretColor(textColor, effectiveBg) {
  const textRgb = parseColorToRgb(textColor);
  const bgRgb = parseColorToRgb(effectiveBg) || { r: 255, g: 255, b: 255, a: 1 };
  const bgLum = getLuminance(bgRgb);
  const textLum = textRgb ? getLuminance(textRgb) : (bgLum < 140 ? 255 : 0);
  const colorDist = getColorDistance(textRgb, bgRgb);

  // If text color and background are close in color or luminance (e.g. purple text on purple bg)
  const isCloseToBg = colorDist < 130 || Math.abs(bgLum - textLum) < 50;
  if (isCloseToBg) {
    return bgLum < 140 ? '#ffffff' : '#000000';
  }

  // If background is dark or purple (bgLum < 140), white caret gives maximum visibility
  if (bgLum < 140) {
    return '#ffffff';
  }

  // If background is light (bgLum >= 140) and text is light
  if (textLum > 180) {
    return '#000000';
  }

  return textColor || '#000000';
}

