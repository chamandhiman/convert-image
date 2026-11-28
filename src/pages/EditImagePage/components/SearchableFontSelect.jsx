import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Search, ChevronDown, Check, X } from 'lucide-react';
import {
  GOOGLE_FONTS,
  WEB_SAFE_FONTS,
  ALL_FONT_NAMES,
  CATEGORY_GROUPS,
  FONT_META_BY_NAME,
  matchesFontQuery,
  loadGoogleFont,
} from '../utils/googleFonts';
import styles from './SearchableFontSelect.module.css';

const FILTER_CATEGORIES = [
  'All',
  'Basic',
  'Google Fonts',
  'Hindi',
  'Punjabi',
];

const BASIC_FONT_NAMES = [
  'Arial',
  'Inter',
  'Roboto',
  'Open Sans',
  'Lato',
  'Montserrat',
  'Poppins',
  'Helvetica',
  'Georgia',
  'Times New Roman',
  'Verdana',
  'Courier New',
];

const WEB_SAFE_META = WEB_SAFE_FONTS.map((name) => ({
  id: `Basic::${name}`,
  name,
  section: 'Basic Fonts',
  category: 'Basic',
  languages: ['English', 'Latin'],
  aliases: ['basic', 'system', 'english', 'latin'],
  script: 'Latin',
  weights: ['400', '700'],
  sampleText: 'The quick brown fox jumps over the lazy dog.',
}));

const FLYOUT_WIDTH = 320;
const FLYOUT_MAX_HEIGHT = 430;

export function SearchableFontSelect({ value, onChange, dataTestId }) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [activeIndex, setActiveIndex] = useState(0);
  const [hoveredFont, setHoveredFont] = useState(null);
  const [fontLoadError, setFontLoadError] = useState(null);
  const [flyoutPos, setFlyoutPos] = useState({ top: 0, left: 0, maxHeight: FLYOUT_MAX_HEIGHT });

  const wrapperRef = useRef(null);
  const flyoutRef = useRef(null);
  const searchInputRef = useRef(null);
  const listRef = useRef(null);
  const itemRefs = useRef(new Map());

  const currentFont = value || 'Poppins';

  // Ensure the currently active font is always loaded on demand
  useEffect(() => {
    if (currentFont) {
      loadGoogleFont(currentFont);
    }
  }, [currentFont]);

  // Compute viewport-safe position for the portaled flyout
  const updateFlyoutPosition = useCallback(() => {
    if (!wrapperRef.current) return;
    const rect = wrapperRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 8;

    let left = rect.left;
    if (left + FLYOUT_WIDTH > vw - margin) {
      left = Math.max(margin, vw - FLYOUT_WIDTH - margin);
    }
    if (left < margin) left = margin;

    const spaceBelow = vh - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    let top = rect.bottom + 4;
    let maxHeight = Math.min(FLYOUT_MAX_HEIGHT, Math.max(220, spaceBelow));

    if (spaceBelow < 240 && spaceAbove > spaceBelow) {
      maxHeight = Math.min(FLYOUT_MAX_HEIGHT, Math.max(220, spaceAbove));
      top = Math.max(margin, rect.top - maxHeight - 4);
    }

    setFlyoutPos({ top, left, maxHeight });
  }, []);

  // Close when clicking outside both trigger and portaled flyout
  useEffect(() => {
    if (!isOpen) return;

    updateFlyoutPosition();
    const handleClickOutside = (e) => {
      const inWrapper = wrapperRef.current && wrapperRef.current.contains(e.target);
      const inFlyout = flyoutRef.current && flyoutRef.current.contains(e.target);
      if (!inWrapper && !inFlyout) {
        setIsOpen(false);
      }
    };

    const handleReposition = () => updateFlyoutPosition();

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [isOpen, updateFlyoutPosition]);

  // Auto-focus search input when opening
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        searchInputRef.current?.focus();
      }, 10);
    } else {
      setSearchQuery('');
      setHoveredFont(null);
    }
  }, [isOpen]);

  // Combined catalog (Web-safe Basic + Google Fonts) deduplicated by name
  const allCatalogFonts = useMemo(() => {
    const seen = new Set();
    const combined = [];
    for (const f of [...WEB_SAFE_META, ...GOOGLE_FONTS]) {
      if (!seen.has(f.name)) {
        seen.add(f.name);
        combined.push(f);
      }
    }
    return combined;
  }, []);

  // Filtered fonts based on the 5 categories and live search query
  const filteredFonts = useMemo(() => {
    const q = searchQuery.trim();
    return allCatalogFonts.filter((font) => {
      let matchCat = true;
      if (selectedCategory === 'Basic') {
        matchCat = BASIC_FONT_NAMES.includes(font.name);
      } else if (selectedCategory === 'Google Fonts') {
        matchCat = !WEB_SAFE_FONTS.includes(font.name);
      } else if (selectedCategory === 'Hindi') {
        matchCat = font.category === 'Hindi – Devanagari';
      } else if (selectedCategory === 'Punjabi') {
        matchCat = font.category === 'Punjabi – Gurmukhi';
      }
      return matchCat && matchesFontQuery(font, q);
    });
  }, [allCatalogFonts, searchQuery, selectedCategory]);

  // Preload visible Hindi / Punjabi / Basic fonts when opening or switching category
  useEffect(() => {
    if (!isOpen) return;
    if (selectedCategory === 'Hindi' || selectedCategory === 'Punjabi' || selectedCategory === 'Basic') {
      filteredFonts.slice(0, 12).forEach((f) => {
        loadGoogleFont(f.name);
      });
    }
  }, [isOpen, selectedCategory, filteredFonts]);

  // Group filtered fonts into sections -> categories with preserved order
  const groupedSections = useMemo(() => {
    const byCategory = new Map();
    for (const font of filteredFonts) {
      if (!byCategory.has(font.category)) {
        byCategory.set(font.category, []);
      }
      byCategory.get(font.category).push(font);
    }

    const sections = [];
    if (byCategory.has('Basic')) {
      sections.push({
        section: 'Basic Fonts',
        categories: [{ category: 'Basic', items: byCategory.get('Basic') }],
      });
    }
    for (const group of CATEGORY_GROUPS) {
      const categories = [];
      for (const cat of group.categories) {
        const items = byCategory.get(cat);
        if (items && items.length > 0) {
          categories.push({ category: cat, items });
        }
      }
      if (categories.length > 0) {
        sections.push({ section: group.section, categories });
      }
    }
    return sections;
  }, [filteredFonts]);

  // Flat ordered list matching visual render order for keyboard navigation
  const flatItems = useMemo(() => {
    const items = [];
    for (const sec of groupedSections) {
      for (const cat of sec.categories) {
        for (const font of cat.items) {
          items.push(font);
        }
      }
    }
    return items;
  }, [groupedSections]);

  // Reset or clamp activeIndex when filtered results change
  useEffect(() => {
    if (!isOpen) return;
    if (flatItems.length === 0) {
      setActiveIndex(-1);
      return;
    }
    const selectedIdx = flatItems.findIndex((f) => f.name === currentFont);
    setActiveIndex(selectedIdx >= 0 && !searchQuery.trim() ? selectedIdx : 0);
  }, [isOpen, flatItems, currentFont, searchQuery]);

  // Scroll highlighted item into view and preload its font for preview
  useEffect(() => {
    if (!isOpen || activeIndex < 0 || activeIndex >= flatItems.length) return;
    const activeFont = flatItems[activeIndex];
    if (!activeFont) return;
    loadGoogleFont(activeFont.name);
    const el = itemRefs.current.get(activeFont.id);
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [isOpen, activeIndex, flatItems]);

  const handleSelectFont = useCallback(
    async (fontName) => {
      setFontLoadError(null);
      const ok = await loadGoogleFont(fontName);
      if (!ok && !WEB_SAFE_FONTS.includes(fontName)) {
        setFontLoadError(`Could not load "${fontName}". Using fallback font.`);
      }
      onChange?.(fontName);
      setIsOpen(false);
    },
    [onChange]
  );

  // Preview font metadata (hovered > keyboard-active > currently selected)
  const previewFont = useMemo(() => {
    if (hoveredFont) return hoveredFont;
    if (activeIndex >= 0 && flatItems[activeIndex]) return flatItems[activeIndex];
    return (
      FONT_META_BY_NAME.get(currentFont) || {
        name: currentFont,
        category: 'Font',
        languages: ['English'],
        script: 'Latin',
        sampleText: 'The quick brown fox jumps over the lazy dog.',
      }
    );
  }, [hoveredFont, activeIndex, flatItems, currentFont]);

  const handleSearchKeyDown = (e) => {
    e.stopPropagation();
    e.nativeEvent?.stopImmediatePropagation?.();

    if (e.key === 'Escape') {
      e.preventDefault();
      setIsOpen(false);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (flatItems.length > 0) {
        setActiveIndex((prev) => (prev + 1) % flatItems.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (flatItems.length > 0) {
        setActiveIndex((prev) => (prev <= 0 ? flatItems.length - 1 : prev - 1));
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target =
        (activeIndex >= 0 && flatItems[activeIndex]) || flatItems[0];
      if (target) {
        handleSelectFont(target.name);
      }
    }
  };

  let runningIndex = -1;

  const flyoutNode = isOpen
    ? createPortal(
        <div
          ref={flyoutRef}
          className={styles.dropdownFlyout}
          role="listbox"
          aria-label="Font Family List"
          data-testid="font-dropdown-flyout"
          style={{
            top: `${flyoutPos.top}px`,
            left: `${flyoutPos.left}px`,
            width: `${FLYOUT_WIDTH}px`,
            maxHeight: `${flyoutPos.maxHeight}px`,
          }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {/* Search Header */}
          <div className={styles.searchHeader}>
            <div className={styles.searchInputWrap}>
              <Search size={13} className={styles.searchIcon} aria-hidden="true" />
              <input
                ref={searchInputRef}
                type="text"
                placeholder="Search font, language (Hindi, Punjabi)..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                }}
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                onKeyDown={handleSearchKeyDown}
                className={styles.searchInput}
                data-testid="font-search-input"
                aria-label="Search fonts by name, language, script, or category"
              />
              {searchQuery && (
                <button
                  type="button"
                  className={styles.clearSearchBtn}
                  onClick={() => {
                    setSearchQuery('');
                    searchInputRef.current?.focus();
                  }}
                  title="Clear search"
                  aria-label="Clear font search"
                  data-testid="font-search-clear"
                >
                  <X size={12} />
                </button>
              )}
            </div>

            {/* Category Filter Pills */}
            <div className={styles.categoryTabs} role="tablist" aria-label="Font Categories" data-testid="font-category-tabs">
              {FILTER_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={selectedCategory === cat}
                  data-testid={`font-cat-${cat.toLowerCase().replace(/\s+/g, '-')}`}
                  className={`${styles.catTab} ${selectedCategory === cat ? styles.catTabActive : ''}`}
                  onClick={() => setSelectedCategory(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>
            {fontLoadError && (
              <div role="alert" style={{ fontSize: 11, color: '#f87171', padding: '2px 4px' }}>
                {fontLoadError}
              </div>
            )}
          </div>

          {/* Live Sample Preview Bar */}
          {previewFont && (
            <div className={styles.previewBanner} data-testid="font-preview-banner">
              <div className={styles.previewMeta}>
                <span className={styles.previewFontName}>{previewFont.name}</span>
                <span className={styles.previewScriptTag}>
                  {previewFont.script || previewFont.category}
                </span>
              </div>
              <div
                className={styles.previewSampleText}
                style={{ fontFamily: `"${previewFont.name}", sans-serif` }}
              >
                {previewFont.sampleText || 'The quick brown fox jumps over the lazy dog.'}
              </div>
            </div>
          )}

          {/* Scrollable Categorized Font List */}
          <div ref={listRef} className={styles.fontList}>
            {flatItems.length === 0 ? (
              <div className={styles.noResults} data-testid="font-no-results">
                No fonts found
              </div>
            ) : (
              groupedSections.map((sec, secIdx) => (
                <div key={sec.section} className={styles.sectionBlock}>
                  {secIdx > 0 && <div className={styles.sectionSeparator} />}
                  <div className={styles.sectionHeading}>{sec.section}</div>
                  {sec.categories.map((catGroup, catIdx) => (
                    <div key={catGroup.category} className={styles.categoryBlock}>
                      {catIdx > 0 && <div className={styles.categorySeparator} />}
                      <div className={styles.categoryHeading}>
                        <span>{catGroup.category}</span>
                        <span className={styles.categoryCount}>{catGroup.items.length}</span>
                      </div>
                      {catGroup.items.map((font) => {
                        runningIndex += 1;
                        const itemIdx = runningIndex;
                        const isSelected = font.name === currentFont;
                        const isHighlighted = itemIdx === activeIndex;
                        return (
                          <button
                            key={font.id}
                            ref={(el) => {
                              if (el) itemRefs.current.set(font.id, el);
                              else itemRefs.current.delete(font.id);
                            }}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            data-font-name={font.name}
                            data-highlighted={isHighlighted ? 'true' : 'false'}
                            className={`${styles.fontItem} ${isSelected ? styles.fontItemSelected : ''} ${isHighlighted ? styles.fontItemHighlighted : ''}`}
                            onClick={() => handleSelectFont(font.name)}
                            onMouseEnter={() => {
                              loadGoogleFont(font.name);
                              setHoveredFont(font);
                              setActiveIndex(itemIdx);
                            }}
                          >
                            <div className={styles.fontItemMain}>
                              <span
                                className={styles.fontItemName}
                                style={{ fontFamily: `"${font.name}", sans-serif` }}
                              >
                                {font.name}
                              </span>
                              {font.section !== 'General Fonts' && (
                                <span
                                  className={styles.fontItemSample}
                                  style={{ fontFamily: `"${font.name}", sans-serif` }}
                                >
                                  {font.sampleText}
                                </span>
                              )}
                            </div>
                            <span className={styles.fontItemRight}>
                              {isSelected && <Check size={13} className={styles.checkIcon} />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              ))
            )}
          </div>
        </div>,
        document.body
      )
    : null;

  return (
    <div ref={wrapperRef} className={styles.fontSelectWrapper}>
      {/* Compact Trigger Button */}
      <button
        type="button"
        className={`${styles.triggerBtn} ${isOpen ? styles.triggerBtnActive : ''}`}
        onClick={() => setIsOpen((prev) => !prev)}
        title={`Font Family: ${currentFont}`}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        data-testid="font-select-trigger"
      >
        <span
          className={styles.triggerText}
          style={{ fontFamily: `"${currentFont}", sans-serif` }}
        >
          {currentFont}
        </span>
        <ChevronDown
          size={12}
          className={`${styles.triggerChevron} ${isOpen ? styles.triggerChevronOpen : ''}`}
          aria-hidden="true"
        />
      </button>

      {/* Hidden select for legacy DOM querying / Playwright / test compatibility */}
      <select
        value={ALL_FONT_NAMES.includes(currentFont) ? currentFont : 'Poppins'}
        onChange={(e) => handleSelectFont(e.target.value)}
        className={styles.hiddenSyncSelect}
        data-testid={dataTestId}
        tabIndex={-1}
        aria-hidden="true"
      >
        {ALL_FONT_NAMES.map((f) => (
          <option key={f} value={f}>
            {f}
          </option>
        ))}
        {WEB_SAFE_FONTS.map((f) => (
          <option key={`ws-${f}`} value={f}>
            {f}
          </option>
        ))}
      </select>

      {flyoutNode}
    </div>
  );
}
