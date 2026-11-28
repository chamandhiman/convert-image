import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { INPUT_LANGUAGES } from '../utils/transliterationEngine';
import styles from './TransliterationPopup.module.css';

/**
 * Compact floating transliteration suggestion popup anchored near the active text caret,
 * or docked cleanly above the keyboard on mobile viewports.
 */
export function TransliterationPopup({
  suggestions = [],
  activeIndex = 0,
  anchorRect = null,
  inputLanguage = 'en',
  onSelectSuggestion,
}) {
  const [isMobile, setIsMobile] = useState(
    () => typeof window !== 'undefined' && window.innerWidth <= 768
  );

  useEffect(() => {
    const onResize = () => {
      setIsMobile(window.innerWidth <= 768);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  if (!suggestions || suggestions.length === 0 || inputLanguage === 'en') {
    return null;
  }

  const langEntry = INPUT_LANGUAGES.find((l) => l.id === inputLanguage);
  const langBadge = langEntry?.nativeName || inputLanguage.toUpperCase();
  const fontStack = langEntry?.defaultFont
    ? `"${langEntry.defaultFont}", sans-serif`
    : 'inherit';

  let style = {};
  if (!isMobile && anchorRect) {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const left = Math.max(12, Math.min(anchorRect.left, vw - 280));
    const preferBelow = anchorRect.bottom + 8 + 180 < vh;
    const top = preferBelow ? anchorRect.bottom + 8 : Math.max(56, anchorRect.top - 52);
    style = { left: `${left}px`, top: `${top}px` };
  }

  const popup = (
    <div
      className={`${styles.popup} ${isMobile ? styles.popupMobile : ''}`}
      style={style}
      role="listbox"
      aria-label="Transliteration Suggestions"
      data-testid="transliteration-popup"
      onMouseDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <div className={styles.header}>
        <span className={styles.langBadge}>{langBadge}</span>
        <span className={styles.hint}>Space / Enter</span>
      </div>
      <div className={styles.list}>
        {suggestions.map((item, idx) => {
          const isActive = idx === activeIndex;
          return (
            <button
              key={`${item}-${idx}`}
              type="button"
              role="option"
              aria-selected={isActive}
              data-testid={`translit-option-${idx}`}
              className={`${styles.option} ${isActive ? styles.optionActive : ''}`}
              style={{ fontFamily: fontStack }}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onSelectSuggestion?.(item);
              }}
            >
              <span className={styles.optionIndex}>{idx + 1}.</span>
              <span>{item}</span>
            </button>
          );
        })}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(popup, document.body) : popup;
}

export default TransliterationPopup;

