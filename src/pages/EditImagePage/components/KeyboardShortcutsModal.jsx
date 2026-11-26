import { useEffect } from 'react';
import { Keyboard, X } from 'lucide-react';
import styles from './KeyboardShortcutsModal.module.css';

const SHORTCUT_SECTIONS = [
  {
    id: 'tools',
    title: 'Tools',
    shortcuts: [
      { desc: 'Move Tool', keys: ['V'] },
      { desc: 'Marquee Tool', keys: ['M'] },
      { desc: 'Lasso Tool', keys: ['L'] },
      { desc: 'Magic Wand', keys: ['W'] },
      { desc: 'Crop Tool', keys: ['C'] },
      { desc: 'Eyedropper', keys: ['I'] },
      { desc: 'Patch Tool', keys: ['J'] },
      { desc: 'Brush Tool', keys: ['B'] },
      { desc: 'Eraser Tool', keys: ['E'] },
      { desc: 'Gradient Tool', keys: ['G'] },
      { desc: 'Pen Tool', keys: ['P'] },
      { desc: 'Shape Tools', keys: ['U'] },
      { desc: 'Text Tool', keys: ['T'] },
      { desc: 'Hand / Pan Tool', keys: ['H'] },
      { desc: 'Zoom Tool', keys: ['Z'] },
    ],
  },
  {
    id: 'canvas',
    title: 'Canvas & Navigation',
    shortcuts: [
      { desc: 'Fit on Screen', keys: ['Ctrl', '0'] },
      { desc: '100% Zoom', keys: ['Ctrl', '1'] },
      { desc: 'Pan Canvas (Hold)', keys: ['Space'] },
      { desc: 'Next Document', keys: ['Ctrl', 'Tab'] },
      { desc: 'Previous Document', keys: ['Ctrl', 'Shift', 'Tab'] },
      { desc: 'Close Document', keys: ['Ctrl', 'W'] },
    ],
  },
  {
    id: 'editing',
    title: 'Canvas & Editing',
    shortcuts: [
      { desc: 'Undo / Redo', keys: ['Ctrl', 'Z'], orKeys: ['Ctrl', 'Y'] },
      { desc: 'Free Transform', keys: ['Ctrl', 'T'] },
      { desc: 'Select All', keys: ['Ctrl', 'A'] },
      { desc: 'Select All Layers', keys: ['Ctrl', 'Alt', 'A'] },
      { desc: 'Deselect', keys: ['Ctrl', 'D'] },
      { desc: 'Invert Selection', keys: ['Ctrl', 'Shift', 'I'] },
      { desc: 'Duplicate Layer / Object', keys: ['Ctrl', 'J'], orKeys: ['Ctrl', 'D'] },
      { desc: 'Delete Layer / Selection', keys: ['Del'] },
      { desc: 'Copy / Paste', keys: ['Ctrl', 'C'], orKeys: ['Ctrl', 'V'] },
      { desc: 'Cut Layer', keys: ['Ctrl', 'X'] },
      { desc: 'Swap Colors', keys: ['X'] },
      { desc: 'Default Colors', keys: ['D'] },
      { desc: 'Fill Foreground Color', keys: ['Alt', 'Del'], orKeys: ['Alt', 'Backspace'] },
      { desc: 'Fill Background Color', keys: ['Ctrl', 'Del'], orKeys: ['Ctrl', 'Backspace'] },
    ],
  },
  {
    id: 'layers',
    title: 'Layers & Arrangement',
    shortcuts: [
      { desc: 'Group Layers', keys: ['Ctrl', 'G'] },
      { desc: 'Ungroup Layers', keys: ['Ctrl', 'Shift', 'G'] },
      { desc: 'Move Layer Up', keys: ['{'] },
      { desc: 'Move Layer Down', keys: ['}'] },
      { desc: 'Clipping Mask', keys: ['Ctrl', 'Alt', 'G'] },
      { desc: 'Bring to Front', keys: ['Ctrl', 'Shift', ']'] },
      { desc: 'Send to Back', keys: ['Ctrl', 'Shift', '['] },
      { desc: 'Set Layer Opacity', keys: ['1 - 0'] },
    ],
  },
  {
    id: 'file',
    title: 'File & Project',
    shortcuts: [
      { desc: 'New Project', keys: ['Ctrl', 'N'] },
      { desc: 'Open Image / File', keys: ['Ctrl', 'O'] },
      { desc: 'Save Project (.psd)', keys: ['Ctrl', 'S'] },
      { desc: 'Save Project As', keys: ['Ctrl', 'Shift', 'S'] },
      { desc: 'Export As', keys: ['Ctrl', 'Alt', 'Shift', 'S'] },
    ],
  },
];

function KeyCombo({ keys }) {
  return (
    <span className={styles.keyCombo}>
      {keys.map((k, idx) => (
        <span key={idx} className={styles.keyWrapper}>
          <kbd className={styles.kbd}>{k}</kbd>
          {idx < keys.length - 1 && <span className={styles.keyPlus}>+</span>}
        </span>
      ))}
    </span>
  );
}

export function KeyboardShortcutsModal({ isOpen, onClose }) {
  // Prevent dismissal on Escape as required by the application modal rules
  useEffect(() => {
    if (!isOpen) return;

    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
      }
    }

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className={styles.modalBackdrop}
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-dialog-title"
      data-testid="keyboard-shortcuts-modal"
    >
      <div
        className={styles.modalCard}
        onClick={(e) => e.stopPropagation()}
        data-testid="shortcuts-modal-card"
      >
        {/* Header */}
        <div className={styles.modalHeader}>
          <div className={styles.headerTitleRow}>
            <div className={styles.iconCircle}>
              <Keyboard size={18} className={styles.headerIcon} />
            </div>
            <div>
              <h2 id="shortcuts-dialog-title" className={styles.modalTitle} data-testid="shortcuts-title">
                Keyboard Shortcuts
              </h2>
              <p className={styles.modalSubtitle}>Quick keyboard references for tools and editing</p>
            </div>
          </div>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            aria-label="Close keyboard shortcuts dialog"
            title="Close dialog"
            data-testid="btn-close-shortcuts-modal"
          >
            <X size={16} />
          </button>
        </div>

        {/* Content Body: Two-column clean grid with organized sections */}
        <div className={styles.modalBody} data-testid="shortcuts-list-container">
          <div className={styles.columnsGrid}>
            {/* Column 1: Tools */}
            <div className={styles.column}>
              <div className={styles.sectionCard}>
                <h3 className={styles.sectionHeading}>{SHORTCUT_SECTIONS[0].title}</h3>
                <ul className={styles.shortcutsList}>
                  {SHORTCUT_SECTIONS[0].shortcuts.map((s, idx) => (
                    <li key={idx} className={styles.shortcutRow}>
                      <span className={styles.shortcutDesc}>{s.desc}</span>
                      <div className={styles.keysGroup}>
                        <KeyCombo keys={s.keys} />
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Column 2: Canvas, Editing, Layers & File */}
            <div className={styles.column}>
              {SHORTCUT_SECTIONS.slice(1).map((sec) => (
                <div key={sec.id} className={styles.sectionCard}>
                  <h3 className={styles.sectionHeading}>{sec.title}</h3>
                  <ul className={styles.shortcutsList}>
                    {sec.shortcuts.map((s, idx) => (
                      <li key={idx} className={styles.shortcutRow}>
                        <span className={styles.shortcutDesc}>{s.desc}</span>
                        <div className={styles.keysGroup}>
                          <KeyCombo keys={s.keys} />
                          {s.orKeys && (
                            <>
                              <span className={styles.keyOr}>/</span>
                              <KeyCombo keys={s.orKeys} />
                            </>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className={styles.modalFooter}>
          <span className={styles.footerHint}>
            Press <kbd className={styles.footerKbd}>Ctrl</kbd> + <kbd className={styles.footerKbd}>/</kbd> anytime to open this guide
          </span>
          <button
            type="button"
            className={styles.closeActionBtn}
            onClick={onClose}
            data-testid="btn-footer-close-shortcuts"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

export default KeyboardShortcutsModal;
