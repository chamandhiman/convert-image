import { useState, useEffect, useRef } from 'react';
import {
  computeVerticalTextLayout,
  computePathTextLayout,
  computeShapeTextLayout,
  computeWarpedTextLayout,
  getShapeDocPoints,
  segmentGraphemes,
} from '../utils/typographyEngine';
import { generateSvgPath } from '../utils/vectorPathUtils';
import { useTransliterationInput } from '../hooks/useTransliterationInput';
import { TransliterationPopup } from './TransliterationPopup';
import { isRtlLanguage } from '../utils/transliterationEngine';

/**
 * VectorTextRenderer
 * Renders Vertical Type, Type-on-Path, Text-Inside-Shape, and Warped Text
 * as editable vector SVG text on the canvas stage, with live blinking caret
 * and full IME/Unicode support during editing.
 */
export function VectorTextRenderer({
  layer,
  allLayers = [],
  isEditing = false,
  isSelected = false,
  onStartEdit,
  onChangeText,
  onFinishEdit,
  onCancelEdit,
  canvasWidth = 800,
  canvasHeight = 600,
  inputLanguage = 'en',
}) {
  const inputRef = useRef(null);
  const mountedAtRef = useRef(Date.now());
  const [caretIndex, setCaretIndex] = useState((layer.text || '').length);

  const translit = useTransliterationInput({
    inputLanguage,
    inputRef,
    onCommitText: (val) => {
      onChangeText?.(val);
    },
  });

  useEffect(() => {
    if (isEditing && inputRef.current) {
      mountedAtRef.current = Date.now();
      inputRef.current.focus();
      const len = (layer.text || '').length;
      setCaretIndex(len);
    }
  }, [isEditing]);

  const textMode = layer.textMode || (layer.orientation === 'vertical' ? 'vertical' : 'horizontal');
  const hasWarp = Boolean(layer.warp?.style && layer.warp.style !== 'none');
  const effectiveColor = layer.styles?.colorOverlay?.enabled
    ? layer.styles.colorOverlay.color
    : layer.color || '#000000';

  const fontFamily = `"${layer.fontFamily || 'Poppins'}", "Noto Sans Devanagari", "Noto Sans Gurmukhi", sans-serif`;
  const fontWeight = layer.fontWeight || 'bold';
  const fontStyle = layer.fontStyle || 'normal';
  const textDecoration = [
    layer.underline ? 'underline' : '',
    layer.strikethrough ? 'line-through' : '',
  ]
    .filter(Boolean)
    .join(' ') || 'none';

  const renderLinkedTextarea = () => {
    if (!isEditing) return null;
    return (
      <>
        <textarea
          ref={inputRef}
          autoFocus
          data-text-editor="true"
          data-testid="inline-text-editor"
          dir={isRtlLanguage(inputLanguage) ? 'rtl' : 'ltr'}
          value={layer.text || ''}
          onChange={(e) => {
            setCaretIndex(e.target.selectionStart ?? e.target.value.length);
            translit.handleChangeWithTransliteration(e);
          }}
          onCompositionStart={translit.handleCompositionStart}
          onCompositionEnd={translit.handleCompositionEnd}
          onSelect={(e) => {
            setCaretIndex(e.target.selectionStart ?? 0);
            translit.handleSelectOrClickCaret(e);
          }}
          onKeyUp={(e) => setCaretIndex(e.target.selectionStart ?? 0)}
          onMouseDown={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            translit.handleSelectOrClickCaret(e);
          }}
          onBlur={(e) => {
            if (Date.now() - mountedAtRef.current < 250) {
              inputRef.current?.focus();
              return;
            }
            const rel = e.relatedTarget;
            if (
              rel &&
              (rel.closest('[data-testid="contextual-toolbar"]') ||
                rel.closest('[data-testid="properties-panel"]') ||
                rel.closest('[data-testid="warp-text-modal"]') ||
                rel.closest('[data-testid="transliteration-popup"]'))
            ) {
              return;
            }
            translit.clearSuggestions();
            onFinishEdit?.();
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (translit.handleKeyDownWithTransliteration(e)) {
              return;
            }
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault();
              translit.clearSuggestions();
              onFinishEdit?.();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              translit.clearSuggestions();
              onCancelEdit?.();
            }
          }}
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width: '100%',
            height: '100%',
            opacity: 0.01,
            color: 'transparent',
            background: 'transparent',
            border: 'none',
            outline: 'none',
            resize: 'none',
            zIndex: 20,
          }}
        />
        <TransliterationPopup
          suggestions={translit.suggestions}
          activeIndex={translit.activeIndex}
          anchorRect={translit.anchorRect}
          inputLanguage={inputLanguage}
          onSelectSuggestion={(val) => translit.commitSuggestion(val, false)}
        />
      </>
    );
  };

  // 1. TYPE ON A PATH (Full-canvas coordinate space relative to layer)
  if (textMode === 'path') {
    const targetShape =
      allLayers.find((l) => l.id === layer.pathLayerId) ||
      (layer.pathPoints ? { x: 0, y: 0, points: layer.pathPoints } : null);
    const docPts = targetShape
      ? getShapeDocPoints(targetShape)
      : layer.pathPoints || [];
    const closed = layer.pathClosed !== undefined ? layer.pathClosed : true;
    const { glyphs } = computePathTextLayout(layer.text || '', docPts, closed, layer);

    const lx = layer.x || 0;
    const ly = layer.y || 0;
    const pathD = docPts.length >= 2 ? generateSvgPath(docPts, closed) : '';

    return (
      <div
        data-text-content="true"
        data-text-mode="path"
        onDoubleClick={(e) => {
          e.stopPropagation();
          onStartEdit?.(e);
        }}
        style={{ position: 'relative', width: '100%', height: '100%', overflow: 'visible', userSelect: 'none' }}
      >
        {renderLinkedTextarea()}
        <svg
          width={canvasWidth}
          height={canvasHeight}
          viewBox={`0 0 ${canvasWidth} ${canvasHeight}`}
          style={{
            position: 'absolute',
            left: -lx,
            top: -ly,
            overflow: 'visible',
            pointerEvents: 'none',
          }}
        >
          {(isSelected || isEditing) && pathD && (
            <path
              d={pathD}
              fill="none"
              stroke="rgba(59, 130, 246, 0.7)"
              strokeWidth="1.25"
              strokeDasharray="4 3"
            />
          )}
          {glyphs.map((g, idx) => (
            <text
              key={`pg-${idx}`}
              x={0}
              y={0}
              fill={effectiveColor}
              fontFamily={fontFamily}
              fontSize={g.fontSize}
              fontWeight={fontWeight}
              fontStyle={fontStyle}
              textDecoration={textDecoration}
              textAnchor="middle"
              dominantBaseline="central"
              transform={`translate(${g.x}, ${g.y}) rotate(${g.angleDeg}) scale(${g.scaleX}, ${g.scaleY})`}
              stroke={layer.strokeWidth > 0 ? layer.strokeColor : 'none'}
              strokeWidth={layer.strokeWidth > 0 ? layer.strokeWidth : 0}
              paintOrder="stroke fill"
            >
              {g.char}
            </text>
          ))}
        </svg>
      </div>
    );
  }

  // 2. TEXT INSIDE SHAPE
  if (textMode === 'shape') {
    const targetShape = allLayers.find((l) => l.id === layer.shapeLayerId);
    const docPts = targetShape ? getShapeDocPoints(targetShape) : layer.shapePoints || [];
    const { lines } = computeShapeTextLayout(layer.text || '', docPts, layer);
    const lx = layer.x || 0;
    const ly = layer.y || 0;
    const pathD = docPts.length >= 2 ? generateSvgPath(docPts, true) : '';

    return (
      <div
        data-text-content="true"
        data-text-mode="shape"
        onDoubleClick={(e) => {
          e.stopPropagation();
          onStartEdit?.(e);
        }}
        style={{ position: 'relative', width: '100%', height: '100%', overflow: 'visible', userSelect: 'none' }}
      >
        {renderLinkedTextarea()}
        <svg
          width={canvasWidth}
          height={canvasHeight}
          viewBox={`0 0 ${canvasWidth} ${canvasHeight}`}
          style={{
            position: 'absolute',
            left: -lx,
            top: -ly,
            overflow: 'visible',
            pointerEvents: 'none',
          }}
        >
          {(isSelected || isEditing) && pathD && (
            <path
              d={pathD}
              fill="none"
              stroke="rgba(59, 130, 246, 0.7)"
              strokeWidth="1.25"
              strokeDasharray="4 3"
            />
          )}
          {lines.map((line, idx) => (
            <text
              key={`sl-${idx}`}
              x={line.x}
              y={line.y}
              fill={effectiveColor}
              fontFamily={fontFamily}
              fontSize={layer.fontSize || 24}
              fontWeight={fontWeight}
              fontStyle={fontStyle}
              textDecoration={textDecoration}
              dominantBaseline="central"
              stroke={layer.strokeWidth > 0 ? layer.strokeColor : 'none'}
              strokeWidth={layer.strokeWidth > 0 ? layer.strokeWidth : 0}
              paintOrder="stroke fill"
            >
              {line.text}
            </text>
          ))}
        </svg>
      </div>
    );
  }

  // 3. VERTICAL TYPE (Top-to-bottom upright graphemes + blinking caret)
  if (textMode === 'vertical') {
    const layout = computeVerticalTextLayout(layer.text || '', layer);
    const glyphs = hasWarp
      ? computeWarpedTextLayout(layer.text || '', layer).glyphs
      : layout.glyphs;

    const w = Math.max(layer.width || layout.width, layout.width);
    const h = Math.max(layer.height || layout.height, layout.height);

    // Map caretIndex (UTF-16 code units) to grapheme index
    const prefix = (layer.text || '').slice(0, caretIndex);
    const caretGraphemeIdx = segmentGraphemes(prefix.replace(/\n/g, '')).length;
    const targetGlyph = glyphs[Math.max(0, Math.min(glyphs.length - 1, caretGraphemeIdx - 1))];
    const caretX = targetGlyph ? targetGlyph.x : w / 2;
    const caretY = targetGlyph
      ? caretGraphemeIdx === 0
        ? targetGlyph.y - layout.charStepY * 0.45
        : targetGlyph.y + layout.charStepY * 0.48
      : 16;

    return (
      <div
        data-text-content="true"
        data-text-mode="vertical"
        onDoubleClick={(e) => {
          e.stopPropagation();
          onStartEdit?.(e);
        }}
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          overflow: 'visible',
          userSelect: 'none',
          backgroundColor: layer.bgColor && layer.bgColor !== 'transparent' ? layer.bgColor : 'transparent',
          border: isEditing ? '1px dashed rgba(59, 130, 246, 0.85)' : 'none',
        }}
      >
        {renderLinkedTextarea()}
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ overflow: 'visible', display: 'block', pointerEvents: 'none' }}>
          {glyphs.map((g, idx) => (
            <text
              key={`vg-${idx}`}
              x={0}
              y={0}
              fill={effectiveColor}
              fontFamily={fontFamily}
              fontSize={g.fontSize}
              fontWeight={fontWeight}
              fontStyle={fontStyle}
              textDecoration={textDecoration}
              textAnchor="middle"
              dominantBaseline="central"
              transform={`translate(${g.x}, ${g.y}) rotate(${g.angleDeg || 0}) scale(${g.scaleX}, ${g.scaleY})`}
              stroke={layer.strokeWidth > 0 ? layer.strokeColor : 'none'}
              strokeWidth={layer.strokeWidth > 0 ? layer.strokeWidth : 0}
              paintOrder="stroke fill"
            >
              {g.char}
            </text>
          ))}
          {isEditing && (
            <line
              x1={caretX - 10}
              y1={caretY}
              x2={caretX + 10}
              y2={caretY}
              stroke={effectiveColor}
              strokeWidth="2"
              data-testid="vertical-text-caret"
            >
              <animate attributeName="opacity" values="1;0;1" dur="1s" repeatCount="indefinite" />
            </line>
          )}
        </svg>
      </div>
    );
  }

  // 4. WARPED HORIZONTAL TEXT (or advanced typography horizontal text)
  const warped = computeWarpedTextLayout(layer.text || '', layer);
  const w = layer.width || 220;
  const h = layer.height || 80;

  return (
    <div
      data-text-content="true"
      data-text-mode={hasWarp ? 'warped' : 'horizontal'}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onStartEdit?.(e);
      }}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'visible',
        userSelect: 'none',
        border: isEditing ? '1px dashed rgba(59, 130, 246, 0.85)' : 'none',
      }}
    >
      {renderLinkedTextarea()}
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ overflow: 'visible', display: 'block', pointerEvents: 'none' }}>
        {warped.glyphs.map((g, idx) => (
          <text
            key={`wg-${idx}`}
            x={0}
            y={0}
            fill={effectiveColor}
            fontFamily={fontFamily}
            fontSize={g.fontSize}
            fontWeight={fontWeight}
            fontStyle={fontStyle}
            textDecoration={textDecoration}
            textAnchor="middle"
            dominantBaseline="alphabetic"
            transform={`translate(${g.x}, ${g.y}) rotate(${g.angleDeg}) scale(${g.scaleX}, ${g.scaleY})`}
            stroke={layer.strokeWidth > 0 ? layer.strokeColor : 'none'}
            strokeWidth={layer.strokeWidth > 0 ? layer.strokeWidth : 0}
            paintOrder="stroke fill"
          >
            {g.char}
          </text>
        ))}
      </svg>
    </div>
  );
}

export default VectorTextRenderer;

