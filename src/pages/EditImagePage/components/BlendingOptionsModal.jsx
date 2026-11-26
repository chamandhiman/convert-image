import { useState, useEffect, useRef, useCallback } from 'react';
import { X } from 'lucide-react';
import { BLEND_MODE_GROUPS } from '../utils/layerEffectsCompositor';
import styles from './BlendingOptionsModal.module.css';

let savedModalPosition = null;

const SECTIONS = [
  { id: 'general', label: 'Blending Options' },
  { id: 'dropShadow', label: 'Drop Shadow', hasCheck: true },
  { id: 'innerShadow', label: 'Inner Shadow', hasCheck: true },
  { id: 'outerGlow', label: 'Outer Glow', hasCheck: true },
  { id: 'innerGlow', label: 'Inner Glow', hasCheck: true },
  { id: 'stroke', label: 'Stroke', hasCheck: true },
  { id: 'colorOverlay', label: 'Color Overlay', hasCheck: true },
  { id: 'gradientOverlay', label: 'Gradient Overlay', hasCheck: true },
  { id: 'patternOverlay', label: 'Pattern Overlay', hasCheck: true },
  { id: 'bevelEmboss', label: 'Bevel and Emboss', hasCheck: true },
  { id: 'satin', label: 'Satin', hasCheck: true },
];

function BlendModeSelect({ value, onChange, className, testId }) {
  return (
    <select
      value={value || 'normal'}
      onChange={(e) => onChange(e.target.value)}
      className={className || styles.selectInput}
      data-testid={testId}
    >
      {BLEND_MODE_GROUPS.map((group) => (
        <optgroup key={group.group} label={group.group}>
          {group.modes.map((bm) => (
            <option key={bm.value} value={bm.value}>
              {bm.label}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

export function BlendingOptionsModal({
  isOpen,
  layer,
  onClose,
  onApply,
  onLiveChange,
}) {
  const modalRef = useRef(null);
  const dragRef = useRef({
    isDragging: false,
    startX: 0,
    startY: 0,
    initialX: 0,
    initialY: 0,
  });

  const [position, setPosition] = useState(() => {
    const width = 740;
    const height = 560;
    const winW = typeof window !== 'undefined' ? window.innerWidth : 1200;
    const winH = typeof window !== 'undefined' ? window.innerHeight : 800;
    if (savedModalPosition) {
      const maxX = Math.max(0, winW - width);
      const maxY = Math.max(0, winH - height);
      return {
        x: Math.max(0, Math.min(maxX, savedModalPosition.x)),
        y: Math.max(0, Math.min(maxY, savedModalPosition.y)),
      };
    }
    return {
      x: Math.max(20, Math.round((winW - width) / 2)),
      y: Math.max(20, Math.round((winH - height) / 2)),
    };
  });

  // Clamp within viewport if window resizes
  useEffect(() => {
    const handleResize = () => {
      setPosition((prev) => {
        const modalEl = modalRef.current;
        const width = modalEl ? modalEl.offsetWidth : 740;
        const height = modalEl ? modalEl.offsetHeight : 560;
        const maxX = Math.max(0, window.innerWidth - width);
        const maxY = Math.max(0, window.innerHeight - height);
        const nextX = Math.max(0, Math.min(maxX, prev.x));
        const nextY = Math.max(0, Math.min(maxY, prev.y));
        if (nextX === prev.x && nextY === prev.y) return prev;
        savedModalPosition = { x: nextX, y: nextY };
        return { x: nextX, y: nextY };
      });
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const handleHeaderPointerDown = (e) => {
    if (e.button !== 0) return;
    if (e.target.closest('button')) return;

    dragRef.current = {
      isDragging: true,
      startX: e.clientX,
      startY: e.clientY,
      initialX: position.x,
      initialY: position.y,
    };

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch (err) {
      // ignore
    }
  };

  const handleHeaderPointerMove = (e) => {
    if (!dragRef.current.isDragging) return;

    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;

    const modalEl = modalRef.current;
    const modalWidth = modalEl ? modalEl.offsetWidth : 740;
    const modalHeight = modalEl ? modalEl.offsetHeight : 560;

    const maxX = Math.max(0, window.innerWidth - modalWidth);
    const maxY = Math.max(0, window.innerHeight - modalHeight);

    const nextX = Math.max(0, Math.min(maxX, dragRef.current.initialX + dx));
    const nextY = Math.max(0, Math.min(maxY, dragRef.current.initialY + dy));

    savedModalPosition = { x: nextX, y: nextY };
    setPosition({ x: nextX, y: nextY });
  };

  const handleHeaderPointerUp = (e) => {
    if (dragRef.current.isDragging) {
      dragRef.current.isDragging = false;
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch (err) {
        // ignore
      }
    }
  };

  const [activeSection, setActiveSection] = useState('general');

  // Working state copy
  const [stylesState, setStylesState] = useState(() => ({
    blendMode: layer?.blendMode || 'normal',
    opacity: layer?.opacity ?? 100,
    fillOpacity: layer?.fillOpacity ?? 100,
    dropShadow: {
      enabled: Boolean(layer?.styles?.dropShadow?.enabled),
      blendMode: layer?.styles?.dropShadow?.blendMode || 'multiply',
      color: layer?.styles?.dropShadow?.color || '#000000',
      opacity: layer?.styles?.dropShadow?.opacity ?? 75,
      angle: layer?.styles?.dropShadow?.angle ?? 90,
      distance: layer?.styles?.dropShadow?.distance ?? 5,
      spread: layer?.styles?.dropShadow?.spread ?? 0,
      blur: layer?.styles?.dropShadow?.blur ?? 10,
    },
    innerShadow: {
      enabled: Boolean(layer?.styles?.innerShadow?.enabled),
      blendMode: layer?.styles?.innerShadow?.blendMode || 'multiply',
      color: layer?.styles?.innerShadow?.color || '#000000',
      opacity: layer?.styles?.innerShadow?.opacity ?? 50,
      angle: layer?.styles?.innerShadow?.angle ?? 90,
      distance: layer?.styles?.innerShadow?.distance ?? 5,
      blur: layer?.styles?.innerShadow?.blur ?? 8,
    },
    outerGlow: {
      enabled: Boolean(layer?.styles?.outerGlow?.enabled),
      blendMode: layer?.styles?.outerGlow?.blendMode || 'screen',
      color: layer?.styles?.outerGlow?.color || '#ffd700',
      opacity: layer?.styles?.outerGlow?.opacity ?? 75,
      spread: layer?.styles?.outerGlow?.spread ?? 0,
      blur: layer?.styles?.outerGlow?.blur ?? 15,
    },
    innerGlow: {
      enabled: Boolean(layer?.styles?.innerGlow?.enabled),
      blendMode: layer?.styles?.innerGlow?.blendMode || 'screen',
      color: layer?.styles?.innerGlow?.color || '#ffffff',
      opacity: layer?.styles?.innerGlow?.opacity ?? 60,
      blur: layer?.styles?.innerGlow?.blur ?? 10,
    },
    stroke: {
      enabled: Boolean(layer?.styles?.stroke?.enabled),
      size: layer?.styles?.stroke?.size ?? 3,
      position: layer?.styles?.stroke?.position || 'outside',
      blendMode: layer?.styles?.stroke?.blendMode || 'normal',
      color: layer?.styles?.stroke?.color || '#000000',
      opacity: layer?.styles?.stroke?.opacity ?? 100,
    },
    colorOverlay: {
      enabled: Boolean(layer?.styles?.colorOverlay?.enabled),
      color: layer?.styles?.colorOverlay?.color || '#ffffff',
      blendMode: layer?.styles?.colorOverlay?.blendMode || 'normal',
      opacity: layer?.styles?.colorOverlay?.opacity ?? 100,
    },
    gradientOverlay: {
      enabled: Boolean(layer?.styles?.gradientOverlay?.enabled),
      color1: layer?.styles?.gradientOverlay?.color1 || '#ffffff',
      color2: layer?.styles?.gradientOverlay?.color2 || '#ec4899',
      angle: layer?.styles?.gradientOverlay?.angle ?? 90,
      opacity: layer?.styles?.gradientOverlay?.opacity ?? 100,
      blendMode: layer?.styles?.gradientOverlay?.blendMode || 'normal',
    },
    patternOverlay: {
      enabled: Boolean(layer?.styles?.patternOverlay?.enabled),
      pattern: layer?.styles?.patternOverlay?.pattern || 'dots',
      scale: layer?.styles?.patternOverlay?.scale ?? 100,
      opacity: layer?.styles?.patternOverlay?.opacity ?? 75,
      blendMode: layer?.styles?.patternOverlay?.blendMode || 'overlay',
    },
    bevelEmboss: {
      enabled: Boolean(layer?.styles?.bevelEmboss?.enabled),
      style: layer?.styles?.bevelEmboss?.style || 'inner-bevel',
      size: layer?.styles?.bevelEmboss?.size ?? 5,
      depth: layer?.styles?.bevelEmboss?.depth ?? 100,
      angle: layer?.styles?.bevelEmboss?.angle ?? 120,
    },
    satin: {
      enabled: Boolean(layer?.styles?.satin?.enabled),
      blendMode: layer?.styles?.satin?.blendMode || 'multiply',
      color: layer?.styles?.satin?.color || '#000000',
      opacity: layer?.styles?.satin?.opacity ?? 50,
      angle: layer?.styles?.satin?.angle ?? 45,
      distance: layer?.styles?.satin?.distance ?? 10,
      size: layer?.styles?.satin?.size ?? 14,
    },
  }));

  // Synchronize initial state when opening for a new layer
  useEffect(() => {
    if (layer) {
      setStylesState({
        blendMode: layer.blendMode || 'normal',
        opacity: layer.opacity ?? 100,
        fillOpacity: layer.fillOpacity ?? 100,
        dropShadow: {
          enabled: Boolean(layer.styles?.dropShadow?.enabled),
          blendMode: layer.styles?.dropShadow?.blendMode || 'multiply',
          color: layer.styles?.dropShadow?.color || '#000000',
          opacity: layer.styles?.dropShadow?.opacity ?? 75,
          angle: layer.styles?.dropShadow?.angle ?? 90,
          distance: layer.styles?.dropShadow?.distance ?? 5,
          spread: layer.styles?.dropShadow?.spread ?? 0,
          blur: layer.styles?.dropShadow?.blur ?? 10,
        },
        innerShadow: {
          enabled: Boolean(layer.styles?.innerShadow?.enabled),
          blendMode: layer.styles?.innerShadow?.blendMode || 'multiply',
          color: layer.styles?.innerShadow?.color || '#000000',
          opacity: layer.styles?.innerShadow?.opacity ?? 50,
          angle: layer.styles?.innerShadow?.angle ?? 90,
          distance: layer.styles?.innerShadow?.distance ?? 5,
          blur: layer.styles?.innerShadow?.blur ?? 8,
        },
        outerGlow: {
          enabled: Boolean(layer.styles?.outerGlow?.enabled),
          blendMode: layer.styles?.outerGlow?.blendMode || 'screen',
          color: layer.styles?.outerGlow?.color || '#ffd700',
          opacity: layer.styles?.outerGlow?.opacity ?? 75,
          spread: layer.styles?.outerGlow?.spread ?? 0,
          blur: layer.styles?.outerGlow?.blur ?? 15,
        },
        innerGlow: {
          enabled: Boolean(layer.styles?.innerGlow?.enabled),
          blendMode: layer.styles?.innerGlow?.blendMode || 'screen',
          color: layer.styles?.innerGlow?.color || '#ffffff',
          opacity: layer.styles?.innerGlow?.opacity ?? 60,
          blur: layer.styles?.innerGlow?.blur ?? 10,
        },
        stroke: {
          enabled: Boolean(layer.styles?.stroke?.enabled),
          size: layer.styles?.stroke?.size ?? 3,
          position: layer.styles?.stroke?.position || 'outside',
          blendMode: layer.styles?.stroke?.blendMode || 'normal',
          color: layer.styles?.stroke?.color || '#000000',
          opacity: layer.styles?.stroke?.opacity ?? 100,
        },
        colorOverlay: {
          enabled: Boolean(layer.styles?.colorOverlay?.enabled),
          color: layer.styles?.colorOverlay?.color || '#ffffff',
          blendMode: layer.styles?.colorOverlay?.blendMode || 'normal',
          opacity: layer.styles?.colorOverlay?.opacity ?? 100,
        },
        gradientOverlay: {
          enabled: Boolean(layer.styles?.gradientOverlay?.enabled),
          color1: layer.styles?.gradientOverlay?.color1 || '#ffffff',
          color2: layer.styles?.gradientOverlay?.color2 || '#ec4899',
          angle: layer.styles?.gradientOverlay?.angle ?? 90,
          opacity: layer.styles?.gradientOverlay?.opacity ?? 100,
          blendMode: layer.styles?.gradientOverlay?.blendMode || 'normal',
        },
        patternOverlay: {
          enabled: Boolean(layer.styles?.patternOverlay?.enabled),
          pattern: layer.styles?.patternOverlay?.pattern || 'dots',
          scale: layer.styles?.patternOverlay?.scale ?? 100,
          opacity: layer.styles?.patternOverlay?.opacity ?? 75,
          blendMode: layer.styles?.patternOverlay?.blendMode || 'overlay',
        },
        bevelEmboss: {
          enabled: Boolean(layer.styles?.bevelEmboss?.enabled),
          style: layer.styles?.bevelEmboss?.style || 'inner-bevel',
          size: layer.styles?.bevelEmboss?.size ?? 5,
          depth: layer.styles?.bevelEmboss?.depth ?? 100,
          angle: layer.styles?.bevelEmboss?.angle ?? 120,
        },
        satin: {
          enabled: Boolean(layer.styles?.satin?.enabled),
          blendMode: layer.styles?.satin?.blendMode || 'multiply',
          color: layer.styles?.satin?.color || '#000000',
          opacity: layer.styles?.satin?.opacity ?? 50,
          angle: layer.styles?.satin?.angle ?? 45,
          distance: layer.styles?.satin?.distance ?? 10,
          size: layer.styles?.satin?.size ?? 14,
        },
      });
    }
  }, [layer]);

  const isInitialMount = useRef(true);
  const currentLayerIdRef = useRef(layer?.id);

  // Live preview effect: Immediately notify parent of state changes
  useEffect(() => {
    if (currentLayerIdRef.current !== layer?.id) {
      currentLayerIdRef.current = layer?.id;
      isInitialMount.current = true;
      return;
    }
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }
    onLiveChange?.(stylesState);
  }, [stylesState, onLiveChange, layer?.id]);

  // Support Enter to Apply and Escape to Cancel
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Enter') {
        const tag = document.activeElement?.tagName;
        if (tag === 'TEXTAREA' || tag === 'INPUT') return;
        e.preventDefault();
        onApply(stylesState);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, stylesState, onApply, onClose]);

  if (!isOpen || !layer) return null;

  const updateState = (updater) => {
    setStylesState((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : { ...prev, ...updater };
      return next;
    });
  };

  const toggleEffect = (effectKey, e) => {
    e?.stopPropagation();
    updateState((prev) => ({
      ...prev,
      [effectKey]: {
        ...prev[effectKey],
        enabled: !prev[effectKey]?.enabled,
      },
    }));
  };

  return (
    <div className={styles.modalBackdrop} data-testid="blending-options-modal">
      <div
        ref={modalRef}
        className={styles.modalWindow}
        style={{
          left: `${position.x}px`,
          top: `${position.y}px`,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className={styles.modalHeader}
          onPointerDown={handleHeaderPointerDown}
          onPointerMove={handleHeaderPointerMove}
          onPointerUp={handleHeaderPointerUp}
          onPointerCancel={handleHeaderPointerUp}
          data-testid="blending-modal-header"
        >
          <h3 className={styles.modalTitle}>Layer Style — {layer.name || 'Layer'}</h3>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            aria-label="Close"
            data-testid="btn-close-blending-modal"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className={styles.modalBody}>
          {/* Sidebar */}
          <div className={styles.sidebar}>
            {SECTIONS.map((sec) => {
              const isEffect = sec.hasCheck;
              const isChecked = isEffect ? Boolean(stylesState[sec.id]?.enabled) : false;
              const isActive = activeSection === sec.id;

              return (
                <div
                  key={sec.id}
                  className={`${styles.sidebarItem} ${isActive ? styles.sidebarItemActive : ''}`}
                  onClick={() => {
                    setActiveSection(sec.id);
                    if (isEffect && !stylesState[sec.id]?.enabled) {
                      updateState((prev) => ({
                        ...prev,
                        [sec.id]: { ...prev[sec.id], enabled: true },
                      }));
                    }
                  }}
                  data-testid={`effect-tab-${sec.id}`}
                >
                  {isEffect && (
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={(e) => toggleEffect(sec.id, e)}
                      className={styles.effectCheckbox}
                      data-testid={`checkbox-effect-${sec.id}`}
                    />
                  )}
                  <span>{sec.label}</span>
                </div>
              );
            })}
          </div>

          {/* Main Settings Panel */}
          <div className={styles.mainSettings}>
            {/* General Blending */}
            {activeSection === 'general' && (
              <>
                <h4 className={styles.sectionHeading}>General Blending</h4>
                <div className={styles.formGrid}>
                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Blend Mode</label>
                    <BlendModeSelect
                      value={stylesState.blendMode}
                      onChange={(val) => updateState({ blendMode: val })}
                      testId="select-general-blend-mode"
                    />
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Opacity</label>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={stylesState.opacity}
                      onChange={(e) => updateState({ opacity: Number(e.target.value) })}
                      className={styles.sliderInput}
                      data-testid="slider-general-opacity"
                    />
                    <span className={styles.valueBadge}>{stylesState.opacity}%</span>
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Fill Opacity</label>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={stylesState.fillOpacity}
                      onChange={(e) => updateState({ fillOpacity: Number(e.target.value) })}
                      className={styles.sliderInput}
                      data-testid="slider-general-fill-opacity"
                    />
                    <span className={styles.valueBadge}>{stylesState.fillOpacity}%</span>
                  </div>
                </div>
              </>
            )}

            {/* Drop Shadow */}
            {activeSection === 'dropShadow' && (
              <>
                <h4 className={styles.sectionHeading}>Drop Shadow Structure</h4>
                <div className={styles.formGrid}>
                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Blend Mode</label>
                    <BlendModeSelect
                      value={stylesState.dropShadow.blendMode}
                      onChange={(val) =>
                        updateState((p) => ({
                          ...p,
                          dropShadow: { ...p.dropShadow, blendMode: val },
                        }))
                      }
                      testId="select-dropshadow-blend-mode"
                    />
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Shadow Color</label>
                    <div className={styles.colorInputWrap}>
                      <input
                        type="color"
                        value={stylesState.dropShadow.color}
                        onChange={(e) =>
                          updateState((p) => ({
                            ...p,
                            dropShadow: { ...p.dropShadow, color: e.target.value },
                          }))
                        }
                        className={styles.colorPicker}
                        data-testid="color-dropshadow"
                      />
                      <span>{stylesState.dropShadow.color.toUpperCase()}</span>
                    </div>
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Opacity</label>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={stylesState.dropShadow.opacity}
                      onChange={(e) =>
                        updateState((p) => ({
                          ...p,
                          dropShadow: { ...p.dropShadow, opacity: Number(e.target.value) },
                        }))
                      }
                      className={styles.sliderInput}
                      data-testid="slider-dropshadow-opacity"
                    />
                    <span className={styles.valueBadge}>{stylesState.dropShadow.opacity}%</span>
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Angle</label>
                    <input
                      type="range"
                      min="0"
                      max="360"
                      value={stylesState.dropShadow.angle}
                      onChange={(e) =>
                        updateState((p) => ({
                          ...p,
                          dropShadow: { ...p.dropShadow, angle: Number(e.target.value) },
                        }))
                      }
                      className={styles.sliderInput}
                      data-testid="slider-dropshadow-angle"
                    />
                    <span className={styles.valueBadge}>{stylesState.dropShadow.angle}°</span>
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Distance</label>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={stylesState.dropShadow.distance}
                      onChange={(e) =>
                        updateState((p) => ({
                          ...p,
                          dropShadow: { ...p.dropShadow, distance: Number(e.target.value) },
                        }))
                      }
                      className={styles.sliderInput}
                      data-testid="slider-dropshadow-distance"
                    />
                    <span className={styles.valueBadge}>{stylesState.dropShadow.distance}px</span>
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Spread</label>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={stylesState.dropShadow.spread}
                      onChange={(e) =>
                        updateState((p) => ({
                          ...p,
                          dropShadow: { ...p.dropShadow, spread: Number(e.target.value) },
                        }))
                      }
                      className={styles.sliderInput}
                      data-testid="slider-dropshadow-spread"
                    />
                    <span className={styles.valueBadge}>{stylesState.dropShadow.spread}%</span>
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Size / Blur</label>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={stylesState.dropShadow.blur}
                      onChange={(e) =>
                        updateState((p) => ({
                          ...p,
                          dropShadow: { ...p.dropShadow, blur: Number(e.target.value) },
                        }))
                      }
                      className={styles.sliderInput}
                      data-testid="slider-dropshadow-blur"
                    />
                    <span className={styles.valueBadge}>{stylesState.dropShadow.blur}px</span>
                  </div>
                </div>
              </>
            )}

            {/* Inner Shadow */}
            {activeSection === 'innerShadow' && (
              <>
                <h4 className={styles.sectionHeading}>Inner Shadow Structure</h4>
                <div className={styles.formGrid}>
                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Blend Mode</label>
                    <BlendModeSelect
                      value={stylesState.innerShadow.blendMode}
                      onChange={(val) =>
                        updateState((p) => ({
                          ...p,
                          innerShadow: { ...p.innerShadow, blendMode: val },
                        }))
                      }
                      testId="select-innershadow-blend-mode"
                    />
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Shadow Color</label>
                    <div className={styles.colorInputWrap}>
                      <input
                        type="color"
                        value={stylesState.innerShadow.color}
                        onChange={(e) =>
                          updateState((p) => ({
                            ...p,
                            innerShadow: { ...p.innerShadow, color: e.target.value },
                          }))
                        }
                        className={styles.colorPicker}
                        data-testid="color-innershadow"
                      />
                      <span>{stylesState.innerShadow.color.toUpperCase()}</span>
                    </div>
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Opacity</label>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={stylesState.innerShadow.opacity}
                      onChange={(e) =>
                        updateState((p) => ({
                          ...p,
                          innerShadow: { ...p.innerShadow, opacity: Number(e.target.value) },
                        }))
                      }
                      className={styles.sliderInput}
                      data-testid="slider-innershadow-opacity"
                    />
                    <span className={styles.valueBadge}>{stylesState.innerShadow.opacity}%</span>
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Angle</label>
                    <input
                      type="range"
                      min="0"
                      max="360"
                      value={stylesState.innerShadow.angle}
                      onChange={(e) =>
                        updateState((p) => ({
                          ...p,
                          innerShadow: { ...p.innerShadow, angle: Number(e.target.value) },
                        }))
                      }
                      className={styles.sliderInput}
                      data-testid="slider-innershadow-angle"
                    />
                    <span className={styles.valueBadge}>{stylesState.innerShadow.angle}°</span>
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Distance</label>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={stylesState.innerShadow.distance}
                      onChange={(e) =>
                        updateState((p) => ({
                          ...p,
                          innerShadow: { ...p.innerShadow, distance: Number(e.target.value) },
                        }))
                      }
                      className={styles.sliderInput}
                      data-testid="slider-innershadow-distance"
                    />
                    <span className={styles.valueBadge}>{stylesState.innerShadow.distance}px</span>
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Size / Blur</label>
                    <input
                      type="range"
                      min="1"
                      max="100"
                      value={stylesState.innerShadow.blur}
                      onChange={(e) =>
                        updateState((p) => ({
                          ...p,
                          innerShadow: { ...p.innerShadow, blur: Number(e.target.value) },
                        }))
                      }
                      className={styles.sliderInput}
                      data-testid="slider-innershadow-blur"
                    />
                    <span className={styles.valueBadge}>{stylesState.innerShadow.blur}px</span>
                  </div>
                </div>
              </>
            )}

            {/* Outer Glow */}
            {activeSection === 'outerGlow' && (
              <>
                <h4 className={styles.sectionHeading}>Outer Glow Structure</h4>
                <div className={styles.formGrid}>
                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Blend Mode</label>
                    <BlendModeSelect
                      value={stylesState.outerGlow.blendMode}
                      onChange={(val) =>
                        updateState((p) => ({
                          ...p,
                          outerGlow: { ...p.outerGlow, blendMode: val },
                        }))
                      }
                      testId="select-outerglow-blend-mode"
                    />
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Glow Color</label>
                    <div className={styles.colorInputWrap}>
                      <input
                        type="color"
                        value={stylesState.outerGlow.color}
                        onChange={(e) =>
                          updateState((p) => ({
                            ...p,
                            outerGlow: { ...p.outerGlow, color: e.target.value },
                          }))
                        }
                        className={styles.colorPicker}
                        data-testid="color-outerglow"
                      />
                      <span>{stylesState.outerGlow.color.toUpperCase()}</span>
                    </div>
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Opacity</label>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={stylesState.outerGlow.opacity}
                      onChange={(e) =>
                        updateState((p) => ({
                          ...p,
                          outerGlow: { ...p.outerGlow, opacity: Number(e.target.value) },
                        }))
                      }
                      className={styles.sliderInput}
                      data-testid="slider-outerglow-opacity"
                    />
                    <span className={styles.valueBadge}>{stylesState.outerGlow.opacity}%</span>
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Size / Blur</label>
                    <input
                      type="range"
                      min="1"
                      max="100"
                      value={stylesState.outerGlow.blur}
                      onChange={(e) =>
                        updateState((p) => ({
                          ...p,
                          outerGlow: { ...p.outerGlow, blur: Number(e.target.value) },
                        }))
                      }
                      className={styles.sliderInput}
                      data-testid="slider-outerglow-blur"
                    />
                    <span className={styles.valueBadge}>{stylesState.outerGlow.blur}px</span>
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Spread</label>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={stylesState.outerGlow.spread}
                      onChange={(e) =>
                        updateState((p) => ({
                          ...p,
                          outerGlow: { ...p.outerGlow, spread: Number(e.target.value) },
                        }))
                      }
                      className={styles.sliderInput}
                      data-testid="slider-outerglow-spread"
                    />
                    <span className={styles.valueBadge}>{stylesState.outerGlow.spread}%</span>
                  </div>
                </div>
              </>
            )}

            {/* Inner Glow */}
            {activeSection === 'innerGlow' && (
              <>
                <h4 className={styles.sectionHeading}>Inner Glow Structure</h4>
                <div className={styles.formGrid}>
                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Blend Mode</label>
                    <BlendModeSelect
                      value={stylesState.innerGlow.blendMode}
                      onChange={(val) =>
                        updateState((p) => ({
                          ...p,
                          innerGlow: { ...p.innerGlow, blendMode: val },
                        }))
                      }
                      testId="select-innerglow-blend-mode"
                    />
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Glow Color</label>
                    <div className={styles.colorInputWrap}>
                      <input
                        type="color"
                        value={stylesState.innerGlow.color}
                        onChange={(e) =>
                          updateState((p) => ({
                            ...p,
                            innerGlow: { ...p.innerGlow, color: e.target.value },
                          }))
                        }
                        className={styles.colorPicker}
                        data-testid="color-innerglow"
                      />
                      <span>{stylesState.innerGlow.color.toUpperCase()}</span>
                    </div>
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Opacity</label>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={stylesState.innerGlow.opacity}
                      onChange={(e) =>
                        updateState((p) => ({
                          ...p,
                          innerGlow: { ...p.innerGlow, opacity: Number(e.target.value) },
                        }))
                      }
                      className={styles.sliderInput}
                      data-testid="slider-innerglow-opacity"
                    />
                    <span className={styles.valueBadge}>{stylesState.innerGlow.opacity}%</span>
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Size / Blur</label>
                    <input
                      type="range"
                      min="1"
                      max="100"
                      value={stylesState.innerGlow.blur}
                      onChange={(e) =>
                        updateState((p) => ({
                          ...p,
                          innerGlow: { ...p.innerGlow, blur: Number(e.target.value) },
                        }))
                      }
                      className={styles.sliderInput}
                      data-testid="slider-innerglow-blur"
                    />
                    <span className={styles.valueBadge}>{stylesState.innerGlow.blur}px</span>
                  </div>
                </div>
              </>
            )}

            {/* Stroke */}
            {activeSection === 'stroke' && (
              <>
                <h4 className={styles.sectionHeading}>Stroke Structure</h4>
                <div className={styles.formGrid}>
                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Size</label>
                    <input
                      type="range"
                      min="1"
                      max="50"
                      value={stylesState.stroke.size}
                      onChange={(e) =>
                        updateState((p) => ({
                          ...p,
                          stroke: { ...p.stroke, size: Number(e.target.value) },
                        }))
                      }
                      className={styles.sliderInput}
                      data-testid="slider-stroke-size"
                    />
                    <span className={styles.valueBadge}>{stylesState.stroke.size}px</span>
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Position</label>
                    <select
                      value={stylesState.stroke.position}
                      onChange={(e) =>
                        updateState((p) => ({
                          ...p,
                          stroke: { ...p.stroke, position: e.target.value },
                        }))
                      }
                      className={styles.selectInput}
                      data-testid="select-stroke-position"
                    >
                      <option value="outside">Outside</option>
                      <option value="inside">Inside</option>
                      <option value="center">Center</option>
                    </select>
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Blend Mode</label>
                    <BlendModeSelect
                      value={stylesState.stroke.blendMode}
                      onChange={(val) =>
                        updateState((p) => ({
                          ...p,
                          stroke: { ...p.stroke, blendMode: val },
                        }))
                      }
                      testId="select-stroke-blend-mode"
                    />
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Opacity</label>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={stylesState.stroke.opacity}
                      onChange={(e) =>
                        updateState((p) => ({
                          ...p,
                          stroke: { ...p.stroke, opacity: Number(e.target.value) },
                        }))
                      }
                      className={styles.sliderInput}
                      data-testid="slider-stroke-opacity"
                    />
                    <span className={styles.valueBadge}>{stylesState.stroke.opacity}%</span>
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Color</label>
                    <div className={styles.colorInputWrap}>
                      <input
                        type="color"
                        value={stylesState.stroke.color}
                        onChange={(e) =>
                          updateState((p) => ({
                            ...p,
                            stroke: { ...p.stroke, color: e.target.value },
                          }))
                        }
                        className={styles.colorPicker}
                        data-testid="color-stroke"
                      />
                      <span>{stylesState.stroke.color.toUpperCase()}</span>
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* Color Overlay */}
            {activeSection === 'colorOverlay' && (
              <>
                <h4 className={styles.sectionHeading}>Color Overlay</h4>
                <div className={styles.formGrid}>
                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Blend Mode</label>
                    <BlendModeSelect
                      value={stylesState.colorOverlay.blendMode}
                      onChange={(val) =>
                        updateState((p) => ({
                          ...p,
                          colorOverlay: { ...p.colorOverlay, blendMode: val },
                        }))
                      }
                      testId="select-coloroverlay-blend-mode"
                    />
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Overlay Color</label>
                    <div className={styles.colorInputWrap}>
                      <input
                        type="color"
                        value={stylesState.colorOverlay.color}
                        onChange={(e) =>
                          updateState((p) => ({
                            ...p,
                            colorOverlay: { ...p.colorOverlay, color: e.target.value },
                          }))
                        }
                        className={styles.colorPicker}
                        data-testid="color-coloroverlay"
                      />
                      <span>{stylesState.colorOverlay.color.toUpperCase()}</span>
                    </div>
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Opacity</label>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={stylesState.colorOverlay.opacity}
                      onChange={(e) =>
                        updateState((p) => ({
                          ...p,
                          colorOverlay: { ...p.colorOverlay, opacity: Number(e.target.value) },
                        }))
                      }
                      className={styles.sliderInput}
                      data-testid="slider-coloroverlay-opacity"
                    />
                    <span className={styles.valueBadge}>{stylesState.colorOverlay.opacity}%</span>
                  </div>
                </div>
              </>
            )}

            {/* Gradient Overlay */}
            {activeSection === 'gradientOverlay' && (
              <>
                <h4 className={styles.sectionHeading}>Gradient Overlay</h4>
                <div className={styles.formGrid}>
                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Blend Mode</label>
                    <BlendModeSelect
                      value={stylesState.gradientOverlay.blendMode}
                      onChange={(val) =>
                        updateState((p) => ({
                          ...p,
                          gradientOverlay: { ...p.gradientOverlay, blendMode: val },
                        }))
                      }
                      testId="select-gradientoverlay-blend-mode"
                    />
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Gradient Start</label>
                    <div className={styles.colorInputWrap}>
                      <input
                        type="color"
                        value={stylesState.gradientOverlay.color1}
                        onChange={(e) =>
                          updateState((p) => ({
                            ...p,
                            gradientOverlay: { ...p.gradientOverlay, color1: e.target.value },
                          }))
                        }
                        className={styles.colorPicker}
                        data-testid="color-gradient-start"
                      />
                      <span>{stylesState.gradientOverlay.color1.toUpperCase()}</span>
                    </div>
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Gradient End</label>
                    <div className={styles.colorInputWrap}>
                      <input
                        type="color"
                        value={stylesState.gradientOverlay.color2}
                        onChange={(e) =>
                          updateState((p) => ({
                            ...p,
                            gradientOverlay: { ...p.gradientOverlay, color2: e.target.value },
                          }))
                        }
                        className={styles.colorPicker}
                        data-testid="color-gradient-end"
                      />
                      <span>{stylesState.gradientOverlay.color2.toUpperCase()}</span>
                    </div>
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Angle</label>
                    <input
                      type="range"
                      min="0"
                      max="360"
                      value={stylesState.gradientOverlay.angle}
                      onChange={(e) =>
                        updateState((p) => ({
                          ...p,
                          gradientOverlay: { ...p.gradientOverlay, angle: Number(e.target.value) },
                        }))
                      }
                      className={styles.sliderInput}
                      data-testid="slider-gradient-angle"
                    />
                    <span className={styles.valueBadge}>{stylesState.gradientOverlay.angle}°</span>
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Opacity</label>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={stylesState.gradientOverlay.opacity}
                      onChange={(e) =>
                        updateState((p) => ({
                          ...p,
                          gradientOverlay: { ...p.gradientOverlay, opacity: Number(e.target.value) },
                        }))
                      }
                      className={styles.sliderInput}
                      data-testid="slider-gradient-opacity"
                    />
                    <span className={styles.valueBadge}>{stylesState.gradientOverlay.opacity}%</span>
                  </div>
                </div>
              </>
            )}

            {/* Pattern Overlay */}
            {activeSection === 'patternOverlay' && (
              <>
                <h4 className={styles.sectionHeading}>Pattern Overlay</h4>
                <div className={styles.formGrid}>
                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Blend Mode</label>
                    <BlendModeSelect
                      value={stylesState.patternOverlay.blendMode}
                      onChange={(val) =>
                        updateState((p) => ({
                          ...p,
                          patternOverlay: { ...p.patternOverlay, blendMode: val },
                        }))
                      }
                      testId="select-patternoverlay-blend-mode"
                    />
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Pattern</label>
                    <select
                      value={stylesState.patternOverlay.pattern}
                      onChange={(e) =>
                        updateState((p) => ({
                          ...p,
                          patternOverlay: { ...p.patternOverlay, pattern: e.target.value },
                        }))
                      }
                      className={styles.selectInput}
                      data-testid="select-pattern-type"
                    >
                      <option value="dots">Dots</option>
                      <option value="lines">Diagonal Lines</option>
                      <option value="checkerboard">Checkerboard</option>
                      <option value="grid">Grid</option>
                    </select>
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Scale</label>
                    <input
                      type="range"
                      min="25"
                      max="250"
                      value={stylesState.patternOverlay.scale}
                      onChange={(e) =>
                        updateState((p) => ({
                          ...p,
                          patternOverlay: { ...p.patternOverlay, scale: Number(e.target.value) },
                        }))
                      }
                      className={styles.sliderInput}
                      data-testid="slider-pattern-scale"
                    />
                    <span className={styles.valueBadge}>{stylesState.patternOverlay.scale}%</span>
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Opacity</label>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={stylesState.patternOverlay.opacity}
                      onChange={(e) =>
                        updateState((p) => ({
                          ...p,
                          patternOverlay: { ...p.patternOverlay, opacity: Number(e.target.value) },
                        }))
                      }
                      className={styles.sliderInput}
                      data-testid="slider-pattern-opacity"
                    />
                    <span className={styles.valueBadge}>{stylesState.patternOverlay.opacity}%</span>
                  </div>
                </div>
              </>
            )}

            {/* Bevel and Emboss */}
            {activeSection === 'bevelEmboss' && (
              <>
                <h4 className={styles.sectionHeading}>Bevel and Emboss Structure</h4>
                <div className={styles.formGrid}>
                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Style</label>
                    <select
                      value={stylesState.bevelEmboss.style}
                      onChange={(e) =>
                        updateState((p) => ({
                          ...p,
                          bevelEmboss: { ...p.bevelEmboss, style: e.target.value },
                        }))
                      }
                      className={styles.selectInput}
                      data-testid="select-bevelemboss-style"
                    >
                      <option value="inner-bevel">Inner Bevel</option>
                      <option value="outer-bevel">Outer Bevel</option>
                      <option value="emboss">Emboss</option>
                    </select>
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Depth</label>
                    <input
                      type="range"
                      min="1"
                      max="500"
                      value={stylesState.bevelEmboss.depth}
                      onChange={(e) =>
                        updateState((p) => ({
                          ...p,
                          bevelEmboss: { ...p.bevelEmboss, depth: Number(e.target.value) },
                        }))
                      }
                      className={styles.sliderInput}
                      data-testid="slider-bevelemboss-depth"
                    />
                    <span className={styles.valueBadge}>{stylesState.bevelEmboss.depth}%</span>
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Size</label>
                    <input
                      type="range"
                      min="1"
                      max="50"
                      value={stylesState.bevelEmboss.size}
                      onChange={(e) =>
                        updateState((p) => ({
                          ...p,
                          bevelEmboss: { ...p.bevelEmboss, size: Number(e.target.value) },
                        }))
                      }
                      className={styles.sliderInput}
                      data-testid="slider-bevelemboss-size"
                    />
                    <span className={styles.valueBadge}>{stylesState.bevelEmboss.size}px</span>
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Angle</label>
                    <input
                      type="range"
                      min="0"
                      max="360"
                      value={stylesState.bevelEmboss.angle}
                      onChange={(e) =>
                        updateState((p) => ({
                          ...p,
                          bevelEmboss: { ...p.bevelEmboss, angle: Number(e.target.value) },
                        }))
                      }
                      className={styles.sliderInput}
                      data-testid="slider-bevelemboss-angle"
                    />
                    <span className={styles.valueBadge}>{stylesState.bevelEmboss.angle}°</span>
                  </div>
                </div>
              </>
            )}

            {/* Satin */}
            {activeSection === 'satin' && (
              <>
                <h4 className={styles.sectionHeading}>Satin Structure</h4>
                <div className={styles.formGrid}>
                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Blend Mode</label>
                    <BlendModeSelect
                      value={stylesState.satin.blendMode}
                      onChange={(val) =>
                        updateState((p) => ({
                          ...p,
                          satin: { ...p.satin, blendMode: val },
                        }))
                      }
                      testId="select-satin-blend-mode"
                    />
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Color</label>
                    <div className={styles.colorInputWrap}>
                      <input
                        type="color"
                        value={stylesState.satin.color}
                        onChange={(e) =>
                          updateState((p) => ({
                            ...p,
                            satin: { ...p.satin, color: e.target.value },
                          }))
                        }
                        className={styles.colorPicker}
                        data-testid="color-satin"
                      />
                      <span>{stylesState.satin.color.toUpperCase()}</span>
                    </div>
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Opacity</label>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={stylesState.satin.opacity}
                      onChange={(e) =>
                        updateState((p) => ({
                          ...p,
                          satin: { ...p.satin, opacity: Number(e.target.value) },
                        }))
                      }
                      className={styles.sliderInput}
                      data-testid="slider-satin-opacity"
                    />
                    <span className={styles.valueBadge}>{stylesState.satin.opacity}%</span>
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Angle</label>
                    <input
                      type="range"
                      min="0"
                      max="360"
                      value={stylesState.satin.angle}
                      onChange={(e) =>
                        updateState((p) => ({
                          ...p,
                          satin: { ...p.satin, angle: Number(e.target.value) },
                        }))
                      }
                      className={styles.sliderInput}
                      data-testid="slider-satin-angle"
                    />
                    <span className={styles.valueBadge}>{stylesState.satin.angle}°</span>
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Distance</label>
                    <input
                      type="range"
                      min="1"
                      max="50"
                      value={stylesState.satin.distance}
                      onChange={(e) =>
                        updateState((p) => ({
                          ...p,
                          satin: { ...p.satin, distance: Number(e.target.value) },
                        }))
                      }
                      className={styles.sliderInput}
                      data-testid="slider-satin-distance"
                    />
                    <span className={styles.valueBadge}>{stylesState.satin.distance}px</span>
                  </div>

                  <div className={styles.formRow}>
                    <label className={styles.formLabel}>Size</label>
                    <input
                      type="range"
                      min="1"
                      max="50"
                      value={stylesState.satin.size}
                      onChange={(e) =>
                        updateState((p) => ({
                          ...p,
                          satin: { ...p.satin, size: Number(e.target.value) },
                        }))
                      }
                      className={styles.sliderInput}
                      data-testid="slider-satin-size"
                    />
                    <span className={styles.valueBadge}>{stylesState.satin.size}px</span>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className={styles.modalFooter}>
          <div />
          <div className={styles.footerActions}>
            <button type="button" className={styles.btnCancel} onClick={onClose} data-testid="blending-cancel-btn">
              Cancel
            </button>
            <button
              type="button"
              className={styles.btnApply}
              onClick={() => onApply(stylesState)}
              data-testid="blending-apply-btn"
            >
              OK
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default BlendingOptionsModal;
