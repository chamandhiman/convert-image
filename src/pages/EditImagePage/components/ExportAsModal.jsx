import { useState, useEffect, useRef } from 'react';
import { Upload, X, Download, AlertCircle, Loader2, ChevronDown } from 'lucide-react';
import styles from './ExportAsModal.module.css';

export function ExportAsModal({
  isOpen,
  onClose,
  onExport,
  defaultFileName = 'Logo Placeholder',
  width = 1080,
  height = 1080,
  isExporting = false,
  error = null,
}) {
  const [fileName, setFileName] = useState('');
  const [format, setFormat] = useState('image/png');
  const [quality, setQuality] = useState(90);
  const inputRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      // Strip any extension from defaultFileName for clean editing
      const cleanName = (defaultFileName || 'Untitled-1').replace(/\.[^/.]+$/, '');
      setFileName(cleanName || 'Untitled-1');
      setFormat('image/png');
      setQuality(90);

      setTimeout(() => {
        if (inputRef.current) {
          inputRef.current.focus();
          inputRef.current.select();
        }
      }, 50);
    }
  }, [isOpen, defaultFileName]);

  // Handle Enter to Export; Escape is disabled to prevent accidental dismissal
  useEffect(() => {
    function handleKeyDown(e) {
      if (!isOpen || isExporting) return;
      if (e.key === 'Escape') {
        // Modal must not close on Escape
        e.preventDefault();
        e.stopPropagation();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        handleSubmit(e);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isExporting, fileName, format, quality]);

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    if (e) e.preventDefault();
    let sanitized = (fileName || 'Untitled-1').trim();
    if (!sanitized) sanitized = 'Untitled-1';

    onExport?.({
      fileName: sanitized,
      format,
      quality: Number(quality) || 90,
    });
  };

  return (
    <div
      className={styles.modalBackdrop}
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-as-title"
      data-testid="export-as-modal"
    >
      <div className={styles.modalCard} onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className={styles.modalHeader}>
          <div className={styles.headerTitleRow}>
            <div className={styles.iconCircle}>
              <Upload size={20} className={styles.headerIcon} />
            </div>
            <div>
              <h2 id="export-as-title" className={styles.modalTitle} data-testid="export-as-title">
                Export As
              </h2>
              <p className={styles.modalSubtitle} data-testid="export-as-subtitle">
                Save your design in a different format
              </p>
            </div>
          </div>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            disabled={isExporting}
            aria-label="Close dialog"
            data-testid="btn-close-export-as"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className={styles.modalBody}>
          {error && (
            <div className={styles.errorAlert} role="alert" data-testid="export-as-error">
              <AlertCircle size={15} />
              <span>{error}</span>
            </div>
          )}

          {/* File Name */}
          <div className={styles.formGroup}>
            <label htmlFor="export-filename-input" className={styles.inputLabel}>
              File Name
            </label>
            <input
              id="export-filename-input"
              ref={inputRef}
              type="text"
              className={styles.textInput}
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
              disabled={isExporting}
              placeholder="File name"
              data-testid="input-export-filename"
            />
          </div>

          {/* Format */}
          <div className={styles.formGroup}>
            <label htmlFor="export-format-select" className={styles.inputLabel}>
              Format
            </label>
            <div className={styles.selectWrapper}>
              <select
                id="export-format-select"
                className={styles.selectInput}
                value={format}
                onChange={(e) => setFormat(e.target.value)}
                disabled={isExporting}
                data-testid="select-export-format"
              >
                <option value="image/png">PNG (Recommended)</option>
                <option value="image/jpeg">JPG / JPEG</option>
                <option value="image/webp">WEBP</option>
              </select>
              <ChevronDown size={16} className={styles.selectChevron} />
            </div>
          </div>

          {/* Quality */}
          <div className={styles.formGroup}>
            <label htmlFor="export-quality-input" className={styles.inputLabel}>
              Quality
            </label>
            <div className={styles.qualityRow}>
              <input
                id="export-quality-input"
                type="range"
                min="1"
                max="100"
                step="1"
                className={styles.qualitySlider}
                value={quality}
                onChange={(e) => setQuality(Number(e.target.value))}
                disabled={isExporting}
                data-testid="input-export-quality"
                style={{
                  background: `#2b2b2b`,
                }}
              />
              <div className={styles.qualityDisplay} data-testid="export-quality-value">
                {quality}%
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className={styles.modalFooter}>
            <div className={styles.footerSizeInfo} data-testid="export-document-size">
              Size: {width} × {height} px
            </div>
            <div className={styles.footerActions}>
              <button
                type="button"
                className={styles.cancelBtn}
                onClick={onClose}
                disabled={isExporting}
                data-testid="btn-cancel-export"
              >
                Cancel
              </button>
              <button
                type="submit"
                className={styles.exportBtn}
                disabled={isExporting || !fileName.trim()}
                data-testid="btn-confirm-export"
              >
                {isExporting ? (
                  <>
                    <Loader2 size={15} className={styles.spinnerIcon} />
                    <span>Exporting...</span>
                  </>
                ) : (
                  <>
                    <Download size={15} />
                    <span>Export</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

