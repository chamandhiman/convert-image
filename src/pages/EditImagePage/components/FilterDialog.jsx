import { useState, useEffect, useRef } from 'react';
import { X, RotateCcw } from 'lucide-react';
import styles from './FilterDialog.module.css';

export function FilterDialog({
  filter,
  onClose,
  onApply,
  onLivePreview,
}) {
  const [val, setVal] = useState(filter?.defaultVal ?? 5);
  const [previewEnabled, setPreviewEnabled] = useState(true);
  const [pos, setPos] = useState(null);
  const dialogRef = useRef(null);
  const dragRef = useRef(null);

  // Reset value & trigger initial live preview when filter changes
  useEffect(() => {
    if (!filter) return;
    const initVal = filter.defaultVal ?? 5;
    setVal(initVal);
    if (previewEnabled) {
      onLivePreview?.(filter, initVal);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter?.id, filter?.type]);

  // Center dialog on first open within viewport
  useEffect(() => {
    if (!filter || pos !== null) return;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const dlgW = Math.min(360, vw - 24);
    const dlgH = 260;
    setPos({
      x: Math.max(12, Math.round((vw - dlgW) / 2)),
      y: Math.max(56, Math.round((vh - dlgH) / 2)),
    });
  }, [filter, pos]);

  // Keyboard shortcuts: Enter to Apply, Escape to Cancel & restore original
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        onApply?.(val);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [val, onApply, onClose]);

  if (!filter) return null;

  const getCoords = (evt) => {
    if (evt.touches && evt.touches.length > 0) {
      return { clientX: evt.touches[0].clientX, clientY: evt.touches[0].clientY };
    }
    return { clientX: evt.clientX, clientY: evt.clientY };
  };

  const handleHeaderPointerDown = (e) => {
    if (e.target.closest('button')) return;
    if (e.cancelable) e.preventDefault();
    const { clientX, clientY } = getCoords(e);
    const rect = dialogRef.current?.getBoundingClientRect();
    const startX = pos?.x ?? rect?.left ?? 20;
    const startY = pos?.y ?? rect?.top ?? 60;
    dragRef.current = { startClientX: clientX, startClientY: clientY, startX, startY };

    const handleMove = (moveEvt) => {
      if (!dragRef.current) return;
      if (moveEvt.cancelable) moveEvt.preventDefault();
      const { clientX: mx, clientY: my } = getCoords(moveEvt);
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const dRect = dialogRef.current?.getBoundingClientRect();
      const dW = dRect?.width || 340;
      const dH = dRect?.height || 240;
      const nextX = Math.max(8, Math.min(vw - dW - 8, dragRef.current.startX + (mx - dragRef.current.startClientX)));
      const nextY = Math.max(8, Math.min(vh - dH - 8, dragRef.current.startY + (my - dragRef.current.startClientY)));
      setPos({ x: Math.round(nextX), y: Math.round(nextY) });
    };

    const handleUp = () => {
      dragRef.current = null;
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
      window.removeEventListener('touchmove', handleMove);
      window.removeEventListener('touchend', handleUp);
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    window.addEventListener('touchmove', handleMove, { passive: false });
    window.addEventListener('touchend', handleUp);
  };

  const handleChange = (newVal) => {
    setVal(newVal);
    if (previewEnabled) {
      onLivePreview?.(filter, newVal);
    }
  };

  const handleTogglePreview = (checked) => {
    setPreviewEnabled(checked);
    if (checked) {
      onLivePreview?.(filter, val);
    } else {
      onLivePreview?.(filter, null);
    }
  };

  const handleReset = () => {
    const defVal = filter.defaultVal ?? 5;
    setVal(defVal);
    if (previewEnabled) {
      onLivePreview?.(filter, defVal);
    }
  };

  return (
    <div className={styles.floatingLayer} data-testid="filter-dialog-backdrop">
      <div
        ref={dialogRef}
        className={styles.filterDialog}
        style={pos ? { left: pos.x, top: pos.y } : undefined}
        onClick={(e) => e.stopPropagation()}
        data-testid="filter-dialog"
        role="dialog"
        aria-label={filter.label}
      >
        <div
          className={styles.filterHeader}
          onMouseDown={handleHeaderPointerDown}
          onTouchStart={handleHeaderPointerDown}
          data-testid="filter-dialog-drag-handle"
          title="Drag to move panel"
        >
          <h3 className={styles.filterTitle}>{filter.label}</h3>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            aria-label="Close"
            data-testid="filter-close-btn"
          >
            <X size={17} />
          </button>
        </div>

        <div className={styles.filterBody}>
          <div className={styles.paramRow}>
            <div className={styles.paramHeader}>
              <span className={styles.paramLabel}>{filter.paramName || 'Amount'}</span>
              <span className={styles.paramValue} data-testid="filter-param-value">
                {val} {filter.unit || ''}
              </span>
            </div>
            <input
              type="range"
              min={filter.min ?? 1}
              max={filter.max ?? 100}
              step={filter.step ?? 1}
              value={val}
              onChange={(e) => handleChange(Number(e.target.value))}
              className={styles.paramSlider}
              data-testid="filter-param-slider"
            />
          </div>

          <label className={styles.previewCheckboxRow}>
            <input
              type="checkbox"
              checked={previewEnabled}
              onChange={(e) => handleTogglePreview(e.target.checked)}
              className={styles.previewCheckbox}
              data-testid="filter-live-preview-checkbox"
            />
            <span>Live Preview</span>
          </label>
        </div>

        <div className={styles.filterFooter}>
          <button
            type="button"
            className={styles.btnReset}
            onClick={handleReset}
            data-testid="filter-reset-btn"
            title="Reset to default settings"
          >
            <RotateCcw size={13} />
            <span>Reset</span>
          </button>
          <div className={styles.footerActions}>
            <button
              type="button"
              className={styles.btnCancel}
              onClick={onClose}
              data-testid="filter-cancel-btn"
            >
              Cancel
            </button>
            <button
              type="button"
              className={styles.btnApply}
              onClick={() => onApply?.(val)}
              data-testid="filter-apply-btn"
            >
              Apply
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default FilterDialog;
