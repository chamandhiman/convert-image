import { useState, useEffect } from 'react';
import { X, RotateCcw } from 'lucide-react';
import { WARP_STYLES } from '../utils/typographyEngine';
import styles from './WarpTextModal.module.css';

const DEFAULT_WARP = {
  style: 'arc',
  orientation: 'horizontal',
  bend: 50,
  hDistortion: 0,
  vDistortion: 0,
};

export function WarpTextModal({ isOpen, initialWarp, onPreviewWarp, onApplyWarp, onCancel }) {
  const [warp, setWarp] = useState(() => ({ ...DEFAULT_WARP, ...(initialWarp || {}) }));

  useEffect(() => {
    if (isOpen) {
      const next = {
        ...DEFAULT_WARP,
        ...(initialWarp && initialWarp.style && initialWarp.style !== 'none' ? initialWarp : {}),
      };
      setWarp(next);
      onPreviewWarp?.(next);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const updateField = (patch) => {
    const next = { ...warp, ...patch };
    setWarp(next);
    onPreviewWarp?.(next);
  };

  const handleReset = () => {
    const resetVal = { style: 'none', orientation: 'horizontal', bend: 0, hDistortion: 0, vDistortion: 0 };
    setWarp(resetVal);
    onPreviewWarp?.(resetVal);
  };

  return (
    <div className={styles.backdrop} data-testid="warp-text-modal-backdrop">
      <div className={styles.modal} data-testid="warp-text-modal" role="dialog" aria-label="Warp Text">
        <div className={styles.header}>
          <span className={styles.title}>Warp Text</span>
          <button type="button" className={styles.closeBtn} onClick={onCancel} title="Close">
            <X size={14} />
          </button>
        </div>

        <div className={styles.body}>
          <div className={styles.row}>
            <label className={styles.label}>Style:</label>
            <select
              className={styles.select}
              value={warp.style}
              onChange={(e) => updateField({ style: e.target.value })}
              data-testid="select-warp-style"
            >
              {WARP_STYLES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.row}>
            <span className={styles.label}>Orientation:</span>
            <div className={styles.radioGroup}>
              <label className={styles.radioLabel}>
                <input
                  type="radio"
                  name="warp-orientation"
                  checked={warp.orientation !== 'vertical'}
                  onChange={() => updateField({ orientation: 'horizontal' })}
                />
                <span>Horizontal</span>
              </label>
              <label className={styles.radioLabel}>
                <input
                  type="radio"
                  name="warp-orientation"
                  checked={warp.orientation === 'vertical'}
                  onChange={() => updateField({ orientation: 'vertical' })}
                />
                <span>Vertical</span>
              </label>
            </div>
          </div>

          <div className={styles.sliderRow}>
            <div className={styles.sliderTop}>
              <span className={styles.label}>Bend:</span>
              <span className={styles.val}>{warp.bend}%</span>
            </div>
            <input
              type="range"
              min="-100"
              max="100"
              value={warp.bend}
              onChange={(e) => updateField({ bend: Number(e.target.value) })}
              className={styles.slider}
              disabled={warp.style === 'none'}
              data-testid="slider-warp-bend"
            />
          </div>

          <div className={styles.sliderRow}>
            <div className={styles.sliderTop}>
              <span className={styles.label}>Horizontal Distortion:</span>
              <span className={styles.val}>{warp.hDistortion}%</span>
            </div>
            <input
              type="range"
              min="-100"
              max="100"
              value={warp.hDistortion}
              onChange={(e) => updateField({ hDistortion: Number(e.target.value) })}
              className={styles.slider}
              disabled={warp.style === 'none'}
              data-testid="slider-warp-hdist"
            />
          </div>

          <div className={styles.sliderRow}>
            <div className={styles.sliderTop}>
              <span className={styles.label}>Vertical Distortion:</span>
              <span className={styles.val}>{warp.vDistortion}%</span>
            </div>
            <input
              type="range"
              min="-100"
              max="100"
              value={warp.vDistortion}
              onChange={(e) => updateField({ vDistortion: Number(e.target.value) })}
              className={styles.slider}
              disabled={warp.style === 'none'}
              data-testid="slider-warp-vdist"
            />
          </div>
        </div>

        <div className={styles.footer}>
          <button type="button" className={styles.resetBtn} onClick={handleReset} data-testid="btn-warp-reset">
            <RotateCcw size={12} /> Reset
          </button>
          <div className={styles.footerRight}>
            <button type="button" className={styles.cancelBtn} onClick={onCancel} data-testid="btn-warp-cancel">
              Cancel
            </button>
            <button
              type="button"
              className={styles.okBtn}
              onClick={() => onApplyWarp?.(warp)}
              data-testid="btn-warp-ok"
            >
              OK
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default WarpTextModal;

