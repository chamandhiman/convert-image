import { useState, useEffect, useRef } from 'react';
import { Files, X, Save, AlertCircle, Loader2 } from 'lucide-react';
import styles from './SaveProjectModal.module.css';

export function SaveProjectModal({
  isOpen,
  onClose,
  onSave,
  defaultFileName = 'Untitled-1.psd',
  documentStats = null,
  isSaving = false,
  error = null,
}) {
  const [fileName, setFileName] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      let initialName = defaultFileName || 'Untitled-1.psd';
      if (!initialName.toLowerCase().endsWith('.psd')) {
        initialName = `${initialName.replace(/\.[^/.]+$/, '')}.psd`;
      }
      setFileName(initialName);
      // Focus and highlight name excluding extension
      setTimeout(() => {
        if (inputRef.current) {
          inputRef.current.focus();
          const dotIdx = initialName.lastIndexOf('.');
          if (dotIdx > 0) {
            inputRef.current.setSelectionRange(0, dotIdx);
          } else {
            inputRef.current.select();
          }
        }
      }, 50);
    }
  }, [isOpen, defaultFileName]);

  // Handle Enter to Save; Escape is disabled to prevent accidental dismissal
  useEffect(() => {
    function handleKeyDown(e) {
      if (!isOpen || isSaving) return;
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
  }, [isOpen, isSaving, fileName]);

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    if (e) e.preventDefault();
    let sanitized = (fileName || 'Untitled-1.psd').trim();
    if (!sanitized) sanitized = 'Untitled-1.psd';
    if (!sanitized.toLowerCase().endsWith('.psd')) {
      sanitized = `${sanitized}.psd`;
    }
    onSave?.(sanitized);
  };

  return (
    <div
      className={styles.modalBackdrop}
      role="dialog"
      aria-modal="true"
      aria-labelledby="save-project-title"
      data-testid="save-project-modal"
    >
      <div className={styles.modalCard} onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className={styles.modalHeader}>
          <div className={styles.headerTitleRow}>
            <div className={styles.iconCircle}>
              <Files size={20} className={styles.headerIcon} />
            </div>
            <div>
              <h2 id="save-project-title" className={styles.modalTitle}>
                Save Project As
              </h2>
              <p className={styles.modalSubtitle}>
                Save your editable layered Photoshop (.psd) project
              </p>
            </div>
          </div>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            disabled={isSaving}
            aria-label="Close dialog"
            data-testid="btn-cancel-save-project"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className={styles.modalBody}>
          {error && (
            <div className={styles.errorAlert} role="alert" data-testid="save-project-error">
              <AlertCircle size={15} />
              <span>{error}</span>
            </div>
          )}

          <div className={styles.formGroup}>
            <label htmlFor="psd-filename-input" className={styles.inputLabel}>
              File Name
            </label>
            <div className={styles.inputWrapper}>
              <input
                id="psd-filename-input"
                ref={inputRef}
                type="text"
                className={styles.textInput}
                value={fileName}
                onChange={(e) => setFileName(e.target.value)}
                disabled={isSaving}
                placeholder="MyProject.psd"
                data-testid="input-project-filename"
              />
              <span className={styles.extBadge}>.psd</span>
            </div>
            <p className={styles.hintText}>
              Format: Adobe Photoshop Document (*.psd)
            </p>
          </div>

          {/* Footer */}
          <div className={styles.modalFooter}>
            <button
              type="button"
              className={styles.cancelBtn}
              onClick={onClose}
              disabled={isSaving}
              data-testid="btn-cancel-save-project-footer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className={styles.saveBtn}
              disabled={isSaving || !fileName.trim()}
              data-testid="btn-confirm-save-project"
            >
              {isSaving ? (
                <>
                  <Loader2 size={15} className={styles.spinnerIcon} />
                  <span>Saving PSD...</span>
                </>
              ) : (
                <>
                  <Save size={15} />
                  <span>Save</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

