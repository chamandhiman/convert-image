import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Search, Globe, Check } from 'lucide-react';
import { INPUT_LANGUAGES } from '../utils/transliterationEngine';
import styles from './InputLanguageSelect.module.css';

const DROPDOWN_WIDTH = 264;
const DROPDOWN_MAX_HEIGHT = 340;

export function InputLanguageSelect({
  value = 'en',
  onChange,
  dataTestId = 'select-text-input-language',
  compact = false,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [dropdownPos, setDropdownPos] = useState({
    top: 0,
    left: 0,
    maxHeight: DROPDOWN_MAX_HEIGHT,
  });

  const wrapRef = useRef(null);
  const dropdownRef = useRef(null);
  const searchRef = useRef(null);
  const itemRefs = useRef(new Map());

  const selectedLang = useMemo(
    () => INPUT_LANGUAGES.find((l) => l.id === value) || INPUT_LANGUAGES[0],
    [value]
  );

  const updateDropdownPosition = useCallback(() => {
    if (!wrapRef.current) return;
    const rect = wrapRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 8;

    const width = Math.min(DROPDOWN_WIDTH, vw - margin * 2);
    let left = rect.left;
    if (left + width > vw - margin) {
      left = Math.max(margin, vw - width - margin);
    }
    if (left < margin) left = margin;

    const spaceBelow = vh - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    let top = rect.bottom + 4;
    let maxHeight = Math.min(DROPDOWN_MAX_HEIGHT, Math.max(180, spaceBelow));

    if (spaceBelow < 200 && spaceAbove > spaceBelow) {
      maxHeight = Math.min(DROPDOWN_MAX_HEIGHT, Math.max(180, spaceAbove));
      top = Math.max(margin, rect.top - maxHeight - 4);
    }

    setDropdownPos({ top, left, maxHeight });
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    updateDropdownPosition();
    setTimeout(() => searchRef.current?.focus(), 10);

    const onDocClick = (e) => {
      const inWrap = wrapRef.current && wrapRef.current.contains(e.target);
      const inDropdown = dropdownRef.current && dropdownRef.current.contains(e.target);
      if (!inWrap && !inDropdown) {
        setIsOpen(false);
        setQuery('');
      }
    };
    const onReposition = () => updateDropdownPosition();

    document.addEventListener('mousedown', onDocClick, true);
    document.addEventListener('pointerdown', onDocClick, true);
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, true);
    return () => {
      document.removeEventListener('mousedown', onDocClick, true);
      document.removeEventListener('pointerdown', onDocClick, true);
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
    };
  }, [isOpen, updateDropdownPosition]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return INPUT_LANGUAGES;
    return INPUT_LANGUAGES.filter(
      (l) =>
        l.label.toLowerCase().includes(q) ||
        l.nativeName.toLowerCase().includes(q) ||
        l.id.toLowerCase().includes(q) ||
        l.script.toLowerCase().includes(q) ||
        l.group.toLowerCase().includes(q)
    );
  }, [query]);

  const groups = useMemo(() => {
    const order = ['Default', 'Indian Languages', 'International Languages'];
    return order
      .map((g) => ({
        group: g,
        items: filtered.filter((l) => l.group === g),
      }))
      .filter((g) => g.items.length > 0);
  }, [filtered]);

  const flatItems = useMemo(() => {
    const items = [];
    for (const grp of groups) {
      for (const item of grp.items) {
        items.push(item);
      }
    }
    return items;
  }, [groups]);

  useEffect(() => {
    if (!isOpen) return;
    if (flatItems.length === 0) {
      setActiveIndex(-1);
      return;
    }
    const idx = flatItems.findIndex((l) => l.id === selectedLang.id);
    setActiveIndex(idx >= 0 && !query.trim() ? idx : 0);
  }, [isOpen, flatItems, selectedLang.id, query]);

  useEffect(() => {
    if (!isOpen || activeIndex < 0 || activeIndex >= flatItems.length) return;
    const item = flatItems[activeIndex];
    const el = item && itemRefs.current.get(item.id);
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [isOpen, activeIndex, flatItems]);

  const handleSelect = useCallback(
    (langId) => {
      onChange?.(langId);
      setIsOpen(false);
      setQuery('');
    },
    [onChange]
  );

  const handleDropdownKeyDown = useCallback(
    (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setIsOpen(false);
        setQuery('');
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        if (flatItems.length > 0) {
          setActiveIndex((prev) => (prev + 1) % flatItems.length);
        }
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        if (flatItems.length > 0) {
          setActiveIndex((prev) => (prev - 1 + flatItems.length) % flatItems.length);
        }
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        if (activeIndex >= 0 && activeIndex < flatItems.length) {
          handleSelect(flatItems[activeIndex].id);
        }
      }
    },
    [flatItems, activeIndex, handleSelect]
  );

  useEffect(() => {
    if (!isOpen) return;
    const onGlobalKeyDown = (e) => {
      if (['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(e.key)) {
        handleDropdownKeyDown(e);
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown, true);
    return () => window.removeEventListener('keydown', onGlobalKeyDown, true);
  }, [isOpen, handleDropdownKeyDown]);

  let flatIdxCounter = -1;

  const dropdownEl = isOpen ? (
    <div
      ref={dropdownRef}
      className={styles.dropdown}
      style={{
        top: `${dropdownPos.top}px`,
        left: `${dropdownPos.left}px`,
        maxHeight: `${dropdownPos.maxHeight}px`,
      }}
      role="listbox"
      aria-label="Select Input Language"
      data-testid="input-language-dropdown"
      onMouseDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className={styles.searchWrap}>
        <Search size={12} className={styles.searchIcon} aria-hidden="true" />
        <input
          ref={searchRef}
          type="text"
          className={styles.searchInput}
          placeholder="Search language..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          data-testid="input-language-search"
          onKeyDown={(e) => e.stopPropagation()}
        />
      </div>

      <div className={styles.list}>
        {groups.length === 0 ? (
          <div className={styles.empty}>No languages found</div>
        ) : (
          groups.map((grp) => (
            <div key={grp.group} className={styles.groupBlock}>
              <div className={styles.groupTitle}>{grp.group}</div>
              {grp.items.map((lang) => {
                flatIdxCounter += 1;
                const itemIdx = flatIdxCounter;
                const isSelected = lang.id === selectedLang.id;
                const isHighlighted = itemIdx === activeIndex;
                return (
                  <button
                    key={lang.id}
                    ref={(el) => {
                      if (el) itemRefs.current.set(lang.id, el);
                      else itemRefs.current.delete(lang.id);
                    }}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    data-lang-option={lang.id}
                    data-highlighted={isHighlighted ? 'true' : 'false'}
                    className={`${styles.item} ${isSelected ? styles.itemActive : ''} ${isHighlighted ? styles.itemHighlighted : ''
                      }`}
                    onMouseEnter={() => setActiveIndex(itemIdx)}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSelect(lang.id);
                    }}
                  >
                    <span className={styles.itemLeft}>
                      {isSelected ? (
                        <Check size={12} className={styles.checkIcon} aria-hidden="true" />
                      ) : (
                        <span className={styles.checkSpacer} aria-hidden="true" />
                      )}
                      <span className={styles.itemLabel}>{lang.label}</span>
                    </span>
                    <span className={styles.itemMode}>
                      {lang.mode === 'transliteration' ? 'Phonetic' : 'Native'}
                    </span>
                  </button>
                );
              })}
            </div>
          ))
        )}
      </div>
    </div>
  ) : null;

  return (
    <div ref={wrapRef} className={`${styles.wrap} ${compact ? styles.wrapCompact : ''}`}>
      <button
        type="button"
        className={`${styles.trigger} ${isOpen ? styles.triggerOpen : ''}`}
        onClick={(e) => {
          e.stopPropagation();
          setIsOpen((p) => !p);
        }}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        aria-label="Input Language"
        data-testid={dataTestId}
        data-value={selectedLang.id}
        title={`Input Language: ${selectedLang.label}`}
      >
        <Globe size={12} className={styles.globeIcon} aria-hidden="true" />
        <span className={styles.triggerLabel}>{selectedLang.label}</span>
        <ChevronDown
          size={11}
          className={`${styles.chevron} ${isOpen ? styles.chevronOpen : ''}`}
          aria-hidden="true"
        />
      </button>

      {dropdownEl &&
        (typeof document !== 'undefined' ? createPortal(dropdownEl, document.body) : dropdownEl)}
    </div>
  );
}

export default InputLanguageSelect;
