/**
 * textLayout.js
 * Comprehensive text measurement, auto-wrapping, and layout calculations
 * for Photoshop-style point text and paragraph text boxes.
 */

let measurementCtx = null;
let domMirrorEl = null;

/**
 * Returns a cached 2D canvas rendering context for measuring text strings.
 */
const getMeasurementCtx = () => {
  if (typeof document === 'undefined') return null;
  if (!measurementCtx) {
    const canvas = document.createElement('canvas');
    measurementCtx = canvas.getContext('2d');
  }
  return measurementCtx;
};

/**
 * Returns a cached offscreen DOM element that mirrors `.stageTextContent` /
 * `.inlineEditTextarea` typography and box styling so Unicode shaping,
 * Devanagari/Gurmukhi matras, conjuncts, and CSS wrapping match 1:1.
 */
const getDomMirror = () => {
  if (typeof document === 'undefined' || !document.body) return null;
  if (!domMirrorEl || !document.body.contains(domMirrorEl)) {
    domMirrorEl = document.createElement('div');
    domMirrorEl.setAttribute('aria-hidden', 'true');
    domMirrorEl.setAttribute('data-text-measure-mirror', 'true');
    Object.assign(domMirrorEl.style, {
      position: 'fixed',
      left: '-99999px',
      top: '-99999px',
      visibility: 'hidden',
      pointerEvents: 'none',
      boxSizing: 'border-box',
      margin: '0',
      padding: '4px',
      border: '0',
      overflow: 'visible',
    });
    document.body.appendChild(domMirrorEl);
  }
  return domMirrorEl;
};

/**
 * Measures text using the browser's actual DOM shaping/layout engine.
 * Returns null if DOM is unavailable (e.g. SSR).
 */
const measureTextWithDomMirror = (text, options = {}) => {
  const mirror = getDomMirror();
  if (!mirror) return null;

  const {
    fontSize = 32,
    fontFamily = 'Poppins',
    fontWeight = 'bold',
    fontStyle = 'normal',
    letterSpacing = 0,
    lineHeight = 1.2,
    width = 180,
    autoWidth = false,
    padding = 8,
  } = options;

  const padSide = Math.max(0, padding / 2);
  const resolvedFamily = fontFamily
    ? `"${fontFamily}", "Noto Sans Devanagari", "Noto Sans Gurmukhi", sans-serif`
    : 'sans-serif';

  mirror.style.fontFamily = resolvedFamily;
  mirror.style.fontSize = `${fontSize}px`;
  mirror.style.fontWeight = String(fontWeight || 'normal');
  mirror.style.fontStyle = fontStyle || 'normal';
  mirror.style.letterSpacing = `${letterSpacing || 0}px`;
  mirror.style.lineHeight = String(lineHeight || 1.2);
  mirror.style.padding = `${padSide}px`;

  if (autoWidth) {
    mirror.style.display = 'inline-block';
    mirror.style.width = 'auto';
    mirror.style.minWidth = '0px';
    mirror.style.maxWidth = 'none';
    mirror.style.whiteSpace = 'pre';
    mirror.style.wordBreak = 'normal';
    mirror.style.overflowWrap = 'normal';
  } else {
    mirror.style.display = 'block';
    mirror.style.width = `${Math.max(24, width || 180)}px`;
    mirror.style.minWidth = `${Math.max(24, width || 180)}px`;
    mirror.style.maxWidth = `${Math.max(24, width || 180)}px`;
    mirror.style.whiteSpace = 'pre-wrap';
    mirror.style.wordBreak = 'break-word';
    mirror.style.overflowWrap = 'break-word';
  }

  // Ensure trailing newline or empty string still measures a full line height
  const raw = text ?? '';
  const displayText = raw === '' ? 'M' : raw.endsWith('\n') ? `${raw}\u200b` : raw;
  // Force text layout invalidation when only fontSize/fontFamily changes on identical text
  mirror.textContent = '';
  mirror.textContent = displayText;

  const rect = mirror.getBoundingClientRect();
  let ctxMaxLineW = 0;
  if (autoWidth) {
    const ctx = getMeasurementCtx();
    if (ctx) {
      ctx.font = `${fontStyle || 'normal'} ${fontWeight || 'normal'} ${fontSize}px ${resolvedFamily}`;
      if (ctx.letterSpacing !== undefined) {
        ctx.letterSpacing = `${letterSpacing || 0}px`;
      }
      for (const line of displayText.split('\n')) {
        const w = ctx.measureText(line).width;
        if (w > ctxMaxLineW) ctxMaxLineW = w;
      }
    }
  }
  const minLineH = Math.round(fontSize * (lineHeight || 1.2)) + padding + 2;
  const measuredW = autoWidth
    ? Math.max(Math.ceil(fontSize * 0.8) + padding + 6, Math.ceil(rect.width) + 6, Math.ceil(ctxMaxLineW) + padding + 6)
    : Math.max(24, width || 180);
  const measuredH = Math.max(minLineH, Math.ceil(rect.height) + 2);

  return { width: measuredW, height: measuredH };
};

/**
 * Measures text wrap lines matching DOM stage layout and canvas export 1:1.
 * Supports manual newlines (\n), natural word wrapping at box boundaries,
 * and character breaking for long unbroken strings.
 *
 * @param {string} text - The raw text content
 * @param {Object} options - Typography and layout settings
 * @returns {Object} { wrappedLines: string[], widestLine: number, maxLineWidth: number }
 */
export const computeTextWrapLines = (text, options = {}) => {
  const {
    fontSize = 32,
    fontFamily = 'Poppins',
    fontWeight = 'bold',
    fontStyle = 'normal',
    letterSpacing = 0,
    width = 180,
    autoWidth = false,
    padding = 8, // 4px left + 4px right padding matching DOM .stageTextContent
  } = options;

  const rawText = text ?? '';
  const maxLineWidth = autoWidth ? Infinity : Math.max(20, width - padding);

  const ctx = getMeasurementCtx();
  if (ctx) {
    ctx.font = `${fontStyle || 'normal'} ${fontWeight || 'normal'} ${fontSize}px "${fontFamily}", "Noto Sans Devanagari", "Noto Sans Gurmukhi", sans-serif`;
    if (ctx.letterSpacing !== undefined) {
      ctx.letterSpacing = `${letterSpacing || 0}px`;
    }
  }

  const measure = (str) => {
    if (!str) return 0;
    if (!ctx) return str.length * (fontSize * 0.55);
    return ctx.measureText(str).width;
  };

  const paragraphs = rawText.split('\n');
  const wrappedLines = [];
  let widestLine = 0;

  paragraphs.forEach((para) => {
    if (!para) {
      wrappedLines.push('');
      return;
    }

    if (autoWidth) {
      wrappedLines.push(para);
      widestLine = Math.max(widestLine, measure(para));
      return;
    }

    const words = para.split(' ');
    let currentLine = '';

    words.forEach((word) => {
      const testLine = currentLine ? `${currentLine} ${word}` : word;
      const testW = measure(testLine);

      if (testW <= maxLineWidth) {
        currentLine = testLine;
      } else {
        if (currentLine !== '') {
          wrappedLines.push(currentLine);
          widestLine = Math.max(widestLine, measure(currentLine));
          currentLine = '';
        }

        // If a single unbroken word exceeds maxLineWidth, split by characters
        const wordW = measure(word);
        if (wordW > maxLineWidth) {
          let chunk = '';
          for (const char of word) {
            const testChunk = chunk + char;
            if (measure(testChunk) > maxLineWidth && chunk !== '') {
              wrappedLines.push(chunk);
              widestLine = Math.max(widestLine, measure(chunk));
              chunk = char;
            } else {
              chunk = testChunk;
            }
          }
          currentLine = chunk;
        } else {
          currentLine = word;
        }
      }
    });

    if (currentLine !== '') {
      wrappedLines.push(currentLine);
      widestLine = Math.max(widestLine, measure(currentLine));
    }
  });

  return {
    wrappedLines: wrappedLines.length > 0 ? wrappedLines : [''],
    widestLine,
    maxLineWidth,
  };
};

/**
 * Calculates dynamic width and height for text layers.
 * - Point text (autoWidth: true): expands horizontally to fit actual rendered
 *   lines and expands vertically for explicit newlines without unintended wrapping.
 * - Paragraph text (autoWidth: false): preserves fixed width and expands height
 *   to fit all wrapped lines.
 *
 * @param {string} text - Text content
 * @param {Object} options - Typography and layout options
 * @returns {Object} { width, height, wrappedLines, lineCount, lineHeightPx, widestLine }
 */
export const calculateTextDimensions = (text, options = {}) => {
  const {
    fontSize = 32,
    fontFamily = 'Poppins',
    fontWeight = 'bold',
    fontStyle = 'normal',
    letterSpacing = 0,
    lineHeight = 1.2,
    width = 180,
    autoWidth = false,
    padding = 8,
  } = options;

  const domMeasured = measureTextWithDomMirror(text, {
    fontSize,
    fontFamily,
    fontWeight,
    fontStyle,
    letterSpacing,
    lineHeight,
    width,
    autoWidth,
    padding,
  });

  let targetWidth = domMeasured ? domMeasured.width : (width || 180);

  if (!domMeasured && autoWidth) {
    const ctx = getMeasurementCtx();
    if (ctx) {
      ctx.font = `${fontStyle || 'normal'} ${fontWeight || 'normal'} ${fontSize}px "${fontFamily}", "Noto Sans Devanagari", "Noto Sans Gurmukhi", sans-serif`;
      if (ctx.letterSpacing !== undefined) {
        ctx.letterSpacing = `${letterSpacing || 0}px`;
      }
    }
    const measure = (str) => {
      if (!str) return 0;
      if (!ctx) return str.length * (fontSize * 0.55);
      return ctx.measureText(str).width;
    };

    const paragraphs = (text || '').split('\n');
    let maxSingleLineWidth = 0;
    paragraphs.forEach((p) => {
      const w = measure(p);
      if (w > maxSingleLineWidth) maxSingleLineWidth = w;
    });

    targetWidth = Math.max(Math.ceil(fontSize * 0.8) + padding + 4, Math.ceil(maxSingleLineWidth + padding + 4));
  }

  const { wrappedLines, widestLine } = computeTextWrapLines(text, {
    fontSize,
    fontFamily,
    fontWeight,
    fontStyle,
    letterSpacing,
    width: targetWidth,
    autoWidth,
    padding,
  });

  const lineCount = Math.max(1, wrappedLines.length);
  const lineH = Math.round(fontSize * (lineHeight || 1.2));
  const fallbackHeight = Math.max(36, lineCount * lineH + padding);
  const height = domMeasured ? domMeasured.height : fallbackHeight;

  return {
    width: targetWidth,
    height,
    wrappedLines,
    lineCount,
    lineHeightPx: lineH,
    widestLine,
  };
};
