import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { X, Plus, Trash2 } from 'lucide-react';
import styles from './GradientEditorWindow.module.css';

/**
 * Format an array of stops into CSS gradient stop syntax
 */
export function buildStopsCss(stops, reverse = false) {
  if (!stops || stops.length === 0) return '#000000 0%, #ffffff 100%';
  const sorted = [...stops].sort((a, b) => a.offset - b.offset);
  const effective = reverse
    ? sorted.map((s, idx) => ({
      ...s,
      offset: 1 - sorted[sorted.length - 1 - idx].offset,
      color: sorted[sorted.length - 1 - idx].color,
    }))
    : sorted;

  return effective
    .map((s) => `${s.color} ${Math.round(s.offset * 100)}%`)
    .join(', ');
}

/**
 * Generate CSS gradient string according to gradient type, angle, reverse, and stops
 */
export function generateGradientCss(type = 'linear', angle = 90, stops = [], reverse = false) {
  const stopsCss = buildStopsCss(stops, reverse);

  switch (type) {
    case 'radial':
      return `radial-gradient(circle at center, ${stopsCss})`;
    case 'angle':
      return `conic-gradient(from ${angle}deg at 50% 50%, ${stopsCss})`;
    case 'reflected': {
      const sorted = [...stops].sort((a, b) => a.offset - b.offset);
      const base = reverse ? [...sorted].reverse() : sorted;
      const left = [...base].reverse().map((s) => `${s.color} ${Math.round((1 - s.offset) * 50)}%`);
      const right = base.map((s) => `${s.color} ${Math.round(50 + s.offset * 50)}%`);
      const reflectedStops = [...left, ...right].join(', ');
      return `linear-gradient(${angle}deg, ${reflectedStops})`;
    }
    case 'diamond':
      return `radial-gradient(ellipse at center, ${stopsCss})`;
    case 'linear':
    default:
      return `linear-gradient(${angle}deg, ${stopsCss})`;
  }
}

export function GradientEditorWindow({
  isOpen = false,
  onClose,
  gradientState,
  onChange,
  onApply,
  onCancel,
  foregroundColor = '#ffffff',
  backgroundColor = '#ffffff',
  initialPosition = { x: 580, y: 130 },
}) {
  const [position, setPosition] = useState(initialPosition);
  const [activeStopId, setActiveStopId] = useState(null);
  const [customPresets, setCustomPresets] = useState([]);
  const dragRef = useRef({ isDragging: false, startX: 0, startY: 0, initialX: 0, initialY: 0 });
  const trackRef = useRef(null);
  const colorInputRef = useRef(null);

  // Escape is disabled to prevent accidental dismissal
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  // Default built-in presets matching mockup
  const builtInPresets = useMemo(
    () => [
      {
        id: 'preset-purple-pink',
        name: 'Purple Pink',
        stops: [
          { id: 'p0', offset: 0, color: '#ffffff' },
          { id: 'p1', offset: 1, color: '#ec4899' },
        ],
      },
      {
        id: 'preset-cyan-blue',
        name: 'Cyan Blue',
        stops: [
          { id: 'c0', offset: 0, color: '#00d2ff' },
          { id: 'c1', offset: 1, color: '#3a7bd5' },
        ],
      },
      {
        id: 'preset-orange-yellow',
        name: 'Orange Yellow',
        stops: [
          { id: 'o0', offset: 0, color: '#ff512f' },
          { id: 'o1', offset: 1, color: '#f09819' },
        ],
      },
      {
        id: 'preset-rainbow',
        name: 'Rainbow',
        stops: [
          { id: 'r0', offset: 0, color: '#ef4444' },
          { id: 'r1', offset: 0.2, color: '#f59e0b' },
          { id: 'r2', offset: 0.4, color: '#10b981' },
          { id: 'r3', offset: 0.6, color: '#06b6d4' },
          { id: 'r4', offset: 0.8, color: '#3b82f6' },
          { id: 'r5', offset: 1, color: '#6366f1' },
        ],
      },
      {
        id: 'preset-pastel',
        name: 'Pastel Glow',
        stops: [
          { id: 'pa0', offset: 0, color: '#fbc2eb' },
          { id: 'pa1', offset: 1, color: '#a6c1ee' },
        ],
      },
      {
        id: 'preset-navy-blue',
        name: 'Deep Blue',
        stops: [
          { id: 'nb0', offset: 0, color: '#2563eb' },
          { id: 'nb1', offset: 1, color: '#1e3a8a' },
        ],
      },
      {
        id: 'preset-fg-bg',
        name: 'Foreground to Background',
        stops: [
          { id: 'fg0', offset: 0, color: foregroundColor || '#ffffff' },
          { id: 'bg1', offset: 1, color: backgroundColor || '#ffffff' },
        ],
      },
      {
        id: 'preset-fg-trans',
        name: 'Foreground to Transparent',
        stops: [
          { id: 'fgt0', offset: 0, color: foregroundColor || '#ffffff' },
          { id: 'fgt1', offset: 1, color: 'transparent' },
        ],
      },
    ],
    [foregroundColor, backgroundColor]
  );

  const allPresets = useMemo(() => [...builtInPresets, ...customPresets], [builtInPresets, customPresets]);

  const currentStops = gradientState?.stops || [
    { id: 'stop-0', offset: 0, color: '#ffffff' },
    { id: 'stop-1', offset: 1, color: '#ec4899' },
  ];

  const currentType = gradientState?.type || 'linear';
  const currentAngle = gradientState?.angle ?? 90;
  const currentReverse = Boolean(gradientState?.reverse);
  const currentOpacity = gradientState?.opacity ?? 100;

  // Selected stop
  const selectedStop = currentStops.find((s) => s.id === activeStopId) || currentStops[0];

  // Draggable window logic
  const handleHeaderPointerDown = (e) => {
    if (e.target.closest('button')) return;
    dragRef.current = {
      isDragging: true,
      startX: e.clientX,
      startY: e.clientY,
      initialX: position.x,
      initialY: position.y,
    };

    const handlePointerMove = (me) => {
      if (!dragRef.current.isDragging) return;
      const dx = me.clientX - dragRef.current.startX;
      const dy = me.clientY - dragRef.current.startY;
      setPosition({
        x: Math.max(20, Math.min(window.innerWidth - 390, dragRef.current.initialX + dx)),
        y: Math.max(50, Math.min(window.innerHeight - 300, dragRef.current.initialY + dy)),
      });
    };

    const handlePointerUp = () => {
      dragRef.current.isDragging = false;
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
  };

  // Add stop on track click
  const handleTrackClick = (e) => {
    if (e.target.closest('[data-stop-marker="true"]')) return;
    if (!trackRef.current) return;
    const rect = trackRef.current.getBoundingClientRect();
    const rawOffset = (e.clientX - rect.left) / rect.width;
    const newOffset = Math.max(0, Math.min(1, Math.round(rawOffset * 100) / 100));

    // Sample color from closest stop or default
    const newStopId = 'stop_' + Date.now();
    const newStop = {
      id: newStopId,
      offset: newOffset,
      color: selectedStop?.color || '#ec4899',
    };

    const nextStops = [...currentStops, newStop].sort((a, b) => a.offset - b.offset);
    setActiveStopId(newStopId);
    onChange?.({
      ...gradientState,
      stops: nextStops,
      presetId: null,
    });
  };

  // Stop drag logic
  const handleStopPointerDown = (e, stopId) => {
    e.stopPropagation();
    setActiveStopId(stopId);

    const startX = e.clientX;
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect) return;

    const handleStopMove = (me) => {
      const offset = Math.max(0, Math.min(1, (me.clientX - rect.left) / rect.width));
      const rounded = Math.round(offset * 100) / 100;

      const nextStops = currentStops.map((s) => (s.id === stopId ? { ...s, offset: rounded } : s));
      onChange?.({
        ...gradientState,
        stops: nextStops,
      });
    };

    const handleStopUp = () => {
      window.removeEventListener('pointermove', handleStopMove);
      window.removeEventListener('pointerup', handleStopUp);
    };

    window.addEventListener('pointermove', handleStopMove);
    window.addEventListener('pointerup', handleStopUp);
  };

  // Delete current stop
  const handleDeleteStop = () => {
    if (currentStops.length <= 2) return;
    const nextStops = currentStops.filter((s) => s.id !== selectedStop.id);
    setActiveStopId(nextStops[0]?.id || null);
    onChange?.({
      ...gradientState,
      stops: nextStops,
      presetId: null,
    });
  };

  // Change stop color
  const handleColorChange = (newColor) => {
    const nextStops = currentStops.map((s) => (s.id === selectedStop.id ? { ...s, color: newColor } : s));
    onChange?.({
      ...gradientState,
      stops: nextStops,
      presetId: null,
    });
  };

  // Preset selection
  const handleSelectPreset = (preset) => {
    onChange?.({
      ...gradientState,
      presetId: preset.id,
      stops: preset.stops.map((s, idx) => ({ ...s, id: `stop-${idx}-${Date.now()}` })),
    });
  };

  // Save current gradient as new custom preset
  const handleAddCustomPreset = () => {
    const newPreset = {
      id: 'custom-' + Date.now(),
      name: `Preset ${customPresets.length + 1}`,
      stops: JSON.parse(JSON.stringify(currentStops)),
    };
    setCustomPresets((prev) => [...prev, newPreset]);
  };

  // Circular angle dial drag
  const handleDialPointerDown = (e) => {
    const dialEl = e.currentTarget;
    const rect = dialEl.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;

    const updateAngleFromEvent = (me) => {
      const dx = me.clientX - cx;
      const dy = me.clientY - cy;
      let deg = Math.round((Math.atan2(dy, dx) * 180) / Math.PI);
      if (deg < 0) deg += 360;
      onChange?.({
        ...gradientState,
        angle: deg,
      });
    };

    updateAngleFromEvent(e);

    const onDialMove = (me) => updateAngleFromEvent(me);
    const onDialUp = () => {
      window.removeEventListener('pointermove', onDialMove);
      window.removeEventListener('pointerup', onDialUp);
    };

    window.addEventListener('pointermove', onDialMove);
    window.addEventListener('pointerup', onDialUp);
  };

  if (!isOpen) return null;

  const previewCss = generateGradientCss(currentType, currentAngle, currentStops, currentReverse);

  return (
    <div
      className={styles.gradientEditorWindow}
      style={{ left: `${position.x}px`, top: `${position.y}px` }}
      data-testid="gradient-editor-window"
      role="dialog"
      aria-label="Gradient Editor"
    >
      {/* Draggable Header */}
      <div className={styles.header} onPointerDown={handleHeaderPointerDown}>
        <h3 className={styles.headerTitle}>Gradient Editor</h3>
        <button
          type="button"
          className={styles.closeBtn}
          onClick={onClose}
          title="Close Gradient Editor"
          data-testid="gradient-editor-close-btn"
        >
          <X size={15} />
        </button>
      </div>

      <div className={styles.contentBody}>
        {/* Presets Row */}
        <div className={styles.presetsRow} data-testid="gradient-presets-row">
          {allPresets.map((preset) => {
            const isSelected = gradientState?.presetId === preset.id;
            const swatchCss = `linear-gradient(90deg, ${buildStopsCss(preset.stops)})`;
            return (
              <button
                key={preset.id}
                type="button"
                className={`${styles.presetItem} ${isSelected ? styles.presetItemActive : ''}`}
                style={{ background: swatchCss }}
                onClick={() => handleSelectPreset(preset)}
                title={preset.name}
                data-testid={`gradient-preset-${preset.id}`}
              />
            );
          })}
          <button
            type="button"
            className={styles.addPresetBtn}
            onClick={handleAddCustomPreset}
            title="Save current gradient as new preset"
            data-testid="btn-add-gradient-preset"
          >
            <Plus size={15} />
          </button>
        </div>

        {/* Gradient Bar Preview & Color Stops */}
        <div className={styles.gradientBarSection}>
          <div className={styles.checkerboardWrap}>
            <div
              className={styles.gradientBarPreview}
              style={{ background: `linear-gradient(90deg, ${buildStopsCss(currentStops, currentReverse)})` }}
            />
          </div>

          {/* Interactive Stop Track */}
          <div
            ref={trackRef}
            className={styles.stopTrack}
            onClick={handleTrackClick}
            title="Click track to add stop. Drag stops to re-position."
            data-testid="gradient-stop-track"
          >
            {currentStops.map((stop) => {
              const isSelected = stop.id === selectedStop.id;
              const leftPercent = `${stop.offset * 100}%`;
              return (
                <div
                  key={stop.id}
                  className={`${styles.stopMarker} ${isSelected ? styles.stopMarkerSelected : ''}`}
                  style={{ left: leftPercent }}
                  data-stop-marker="true"
                  data-stop-id={stop.id}
                  onPointerDown={(e) => handleStopPointerDown(e, stop.id)}
                  onDoubleClick={() => colorInputRef.current?.click()}
                  title={`Stop at ${Math.round(stop.offset * 100)}%: ${stop.color}. Double click to change color.`}
                >
                  <svg width="14" height="18" viewBox="0 0 14 18">
                    <polygon
                      points="7,0 14,5 14,18 0,18 0,5"
                      fill="#ffffff"
                      stroke={isSelected ? '#ffffff' : '#94a3b8'}
                      strokeWidth={isSelected ? '2' : '1.2'}
                    />
                    <rect x="2.5" y="6.5" width="9" height="9.5" rx="1" fill={stop.color} />
                  </svg>
                </div>
              );
            })}
          </div>
        </div>

        {/* Active Stop Details (Color Swatch + Remove) */}
        {selectedStop && (
          <div className={styles.activeStopDetails} data-testid="gradient-stop-details">
            <div className={styles.stopColorControl}>
              <span>Color:</span>
              <button
                type="button"
                className={styles.stopColorSwatchBtn}
                style={{ backgroundColor: selectedStop.color }}
                onClick={() => colorInputRef.current?.click()}
                title="Change stop color"
                data-testid="gradient-stop-color-swatch"
              />
              <input
                ref={colorInputRef}
                type="color"
                value={selectedStop.color.startsWith('#') ? selectedStop.color : '#ffffff'}
                onChange={(e) => handleColorChange(e.target.value)}
                style={{ position: 'absolute', opacity: 0, pointerEvents: 'none', width: 0, height: 0 }}
                data-testid="gradient-stop-native-color-input"
              />
              <span>{Math.round(selectedStop.offset * 100)}%</span>
            </div>

            {currentStops.length > 2 && (
              <button
                type="button"
                className={styles.deleteStopBtn}
                onClick={handleDeleteStop}
                title="Delete this color stop"
                data-testid="btn-delete-gradient-stop"
              >
                <Trash2 size={12} />
                <span>Delete</span>
              </button>
            )}
          </div>
        )}

        {/* Type Selector */}
        <div className={styles.formRow}>
          <label className={styles.fieldLabel}>Type</label>
          <select
            className={styles.selectInput}
            value={currentType}
            onChange={(e) => onChange?.({ ...gradientState, type: e.target.value })}
            data-testid="gradient-type-select"
          >
            <option value="linear">Linear</option>
            <option value="radial">Radial</option>
            <option value="angle">Angle</option>
            <option value="reflected">Reflected</option>
            <option value="diamond">Diamond</option>
          </select>
        </div>

        {/* Angle Dial & Reverse Checkbox */}
        <div className={styles.formRow}>
          <label className={styles.fieldLabel}>Angle</label>
          <div className={styles.angleControlWrap}>
            <div
              className={styles.angleDial}
              onPointerDown={handleDialPointerDown}
              title="Click & drag to rotate angle"
              data-testid="gradient-angle-dial"
            >
              <div className={styles.angleDialPivot} />
              <div
                className={styles.anglePointer}
                style={{ transform: `rotate(${currentAngle}deg)` }}
              />
            </div>
            <input
              type="number"
              className={styles.angleInput}
              value={currentAngle}
              min="0"
              max="360"
              onChange={(e) =>
                onChange?.({
                  ...gradientState,
                  angle: Math.max(0, Math.min(360, parseInt(e.target.value, 10) || 0)),
                })
              }
              data-testid="gradient-angle-input"
            />
            <span>°</span>

            <label className={styles.checkboxLabel}>
              <input
                type="checkbox"
                className={styles.checkboxInput}
                checked={currentReverse}
                onChange={(e) => onChange?.({ ...gradientState, reverse: e.target.checked })}
                data-testid="gradient-reverse-checkbox"
              />
              <span>Reverse</span>
            </label>
          </div>
        </div>

        {/* Opacity Slider */}
        <div className={styles.formRow}>
          <label className={styles.fieldLabel}>Opacity</label>
          <div className={styles.sliderWrap}>
            <input
              type="range"
              min="0"
              max="100"
              value={currentOpacity}
              className={styles.sliderInput}
              onChange={(e) =>
                onChange?.({
                  ...gradientState,
                  opacity: parseInt(e.target.value, 10),
                })
              }
              data-testid="gradient-opacity-slider"
            />
            <span className={styles.opacityValue}>{currentOpacity}%</span>
          </div>
        </div>

        {/* Footer Actions */}
        <div className={styles.footerActions}>
          <button
            type="button"
            className={styles.cancelBtn}
            onClick={onCancel}
            data-testid="gradient-cancel-btn"
          >
            Cancel
          </button>
          <button
            type="button"
            className={styles.applyBtn}
            onClick={onApply}
            data-testid="gradient-apply-btn"
          >
            Apply
          </button>
        </div>
      </div>
    </div>
  );
}

