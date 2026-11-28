import { useState, useRef, useEffect } from 'react';
import {
  Minus,
  Plus,
  Maximize,
  ChevronDown,
  FileImage,
  X,
  Layers as LayersIcon,
  SlidersHorizontal,
  Clock,
} from 'lucide-react';
import styles from './BottomStatusBar.module.css';

export function BottomStatusBar({
  documents = [],
  activeDocumentId,
  activeDocumentName,
  isDirty = false,
  onSelectDocument,
  onCloseDocument,
  onNewBlankCanvas,
  onNewDocument,
  currentWidth = 0,
  currentHeight = 0,
  zoom = 1,
  onZoomChange,
  onFitScreen,
  mobilePanelTab = null,
  onToggleMobilePanel,
}) {
  const [zoomMenuOpen, setZoomMenuOpen] = useState(false);
  const [mobileDocMenuOpen, setMobileDocMenuOpen] = useState(false);
  const zoomMenuRef = useRef(null);
  const mobileDocMenuRef = useRef(null);
  const tabsContainerRef = useRef(null);

  // Close zoom & mobile doc menus on outside click
  useEffect(() => {
    function handleClickOutside(e) {
      if (zoomMenuRef.current && !zoomMenuRef.current.contains(e.target)) {
        setZoomMenuOpen(false);
      }
      if (mobileDocMenuRef.current && !mobileDocMenuRef.current.contains(e.target)) {
        setMobileDocMenuOpen(false);
      }
    }
    if (zoomMenuOpen || mobileDocMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [zoomMenuOpen, mobileDocMenuOpen]);

  // Close on Escape key
  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        setZoomMenuOpen(false);
        setMobileDocMenuOpen(false);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // When activeDocumentId changes, scroll active tab into view smoothly
  useEffect(() => {
    if (!tabsContainerRef.current) return;
    const activeTabEl = tabsContainerRef.current.querySelector('[data-active="true"]');
    if (activeTabEl && typeof activeTabEl.scrollIntoView === 'function') {
      activeTabEl.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    }
  }, [activeDocumentId]);

  const activeDoc = documents.find((d) => d.id === activeDocumentId);
  const activeName = activeDocumentName || activeDoc?.name || 'Untitled-1.png';
  const docIsDirty = isDirty || Boolean(activeDoc?.isDirty);

  // Normalize list of open documents as horizontal tabs
  const docList = documents.length > 0
    ? documents
    : [
      {
        id: activeDocumentId || 'default-doc',
        name: activeName,
        isDirty: docIsDirty,
        width: currentWidth,
        height: currentHeight,
      },
    ];

  const totalPixels = (currentWidth || 0) * (currentHeight || 0);
  const megapixels = totalPixels > 0 ? (totalPixels / 1000000).toFixed(2) : '0.00';
  const zoomPct = Math.round((zoom || 1) * 100);

  const ZOOM_PRESETS = [0.25, 0.45, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];

  const handleZoomOut = () => {
    onZoomChange?.(Math.max(0.1, Number((zoom - 0.1).toFixed(2))));
  };

  const handleZoomIn = () => {
    onZoomChange?.(Math.min(5, Number((zoom + 0.1).toFixed(2))));
  };

  return (
    <footer className={styles.statusBar} data-testid="bottom-status-bar" role="contentinfo">
      {/* Left: Document tabs side by side, dimensions, and megapixels */}
      <div className={styles.leftStats} data-testid="status-bar-info">
        {/* Mobile-only compact active document filename / multi-doc switcher */}
        <div className={styles.mobileDocSwitcherWrap} ref={mobileDocMenuRef}>
          {docList.length > 1 ? (
            <button
              type="button"
              className={styles.mobileDocTrigger}
              onClick={() => setMobileDocMenuOpen((p) => !p)}
              title={activeName}
              aria-expanded={mobileDocMenuOpen}
              data-testid="mobile-doc-switcher-btn"
            >
              <FileImage size={13} className={styles.mobileDocIcon} />
              <span className={styles.mobileDocName}>{activeName}</span>
              {docIsDirty && <span className={styles.dirtyDot} title="Unsaved changes" />}
              <ChevronDown size={12} className={styles.mobileDocChevron} />
            </button>
          ) : (
            <div className={styles.mobileDocStatic} title={activeName} data-testid="mobile-doc-filename">
              <FileImage size={13} className={styles.mobileDocIcon} />
              <span className={styles.mobileDocName}>{activeName}</span>
              {docIsDirty && <span className={styles.dirtyDot} title="Unsaved changes" />}
            </div>
          )}

          {mobileDocMenuOpen && docList.length > 1 && (
            <div className={styles.mobileDocMenu} role="menu" data-testid="mobile-doc-switcher-menu">
              {docList.map((doc) => {
                const isActive = doc.id === activeDocumentId;
                const displayName = isActive && activeDocumentName ? activeDocumentName : doc.name;
                const itemIsDirty = isActive ? docIsDirty : Boolean(doc.isDirty);
                return (
                  <div
                    key={doc.id}
                    className={`${styles.mobileDocItem} ${isActive ? styles.mobileDocItemActive : ''}`}
                    role="menuitem"
                  >
                    <button
                      type="button"
                      className={styles.mobileDocItemBtn}
                      onClick={() => {
                        onSelectDocument?.(doc.id);
                        setMobileDocMenuOpen(false);
                      }}
                      data-testid={`mobile-doc-option-${doc.id}`}
                    >
                      <FileImage size={13} className={styles.mobileDocIcon} />
                      <span className={styles.mobileDocItemName}>{displayName}</span>
                      {itemIsDirty && <span className={styles.dirtyDot} title="Unsaved changes" />}
                    </button>
                    <button
                      type="button"
                      className={styles.mobileDocCloseBtn}
                      onClick={(e) => {
                        e.stopPropagation();
                        onCloseDocument?.(doc.id, e);
                        setMobileDocMenuOpen(false);
                      }}
                      aria-label={`Close ${displayName}`}
                      data-testid={`mobile-doc-close-${doc.id}`}
                    >
                      <X size={13} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Horizontal Document Tabs Container (Desktop) */}
        <div
          ref={tabsContainerRef}
          className={styles.docTabsContainer}
          data-testid="status-doc-tabs-container"
          role="tablist"
          aria-label="Open documents"
        >
          {docList.map((doc) => {
            const isActive = doc.id === activeDocumentId || docList.length === 1;
            const displayName = isActive && activeDocumentName ? activeDocumentName : doc.name;
            const itemIsDirty = isActive ? docIsDirty : Boolean(doc.isDirty);

            return (
              <div
                key={doc.id}
                role="tab"
                aria-selected={isActive}
                tabIndex={0}
                className={`${styles.docTab} ${isActive ? styles.docTabActive : styles.docTabInactive}`}
                onClick={() => onSelectDocument?.(doc.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectDocument?.(doc.id);
                  }
                }}
                data-testid={`status-doc-tab-${doc.id}`}
                data-active={isActive ? 'true' : 'false'}
                title={`${displayName}${itemIsDirty ? ' • (unsaved)' : ''}`}
              >
                <FileImage
                  size={14}
                  className={isActive ? styles.tabIconActive : styles.tabIconInactive}
                />
                <span
                  className={styles.tabName}
                  data-testid={isActive ? 'status-doc-name' : `status-doc-name-${doc.id}`}
                  title={displayName}
                >
                  {displayName}
                </span>
                {itemIsDirty && (
                  <span
                    className={styles.tabDirtyDot}
                    title="Unsaved changes"
                    data-testid="status-doc-dirty"
                  >
                    *
                  </span>
                )}
                <button
                  type="button"
                  className={`${styles.tabCloseBtn} ${isActive ? styles.tabCloseBtnActive : styles.tabCloseBtnInactive
                    }`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseDocument?.(doc.id, e);
                  }}
                  title={`Close ${displayName}`}
                  aria-label={`Close ${displayName}`}
                  data-testid={`status-doc-close-${doc.id}`}
                >
                  <X size={12} />
                </button>
              </div>
            );
          })}
          {(onNewBlankCanvas || onNewDocument) && (
            <button
              type="button"
              className={styles.newDocTabBtn}
              onClick={() => (onNewBlankCanvas || onNewDocument)?.()}
              title="New Document"
              aria-label="Create New Document"
              data-testid="status-doc-new-btn"
            >
              <Plus size={13} />
            </button>
          )}
        </div>

        {/* Divider */}
        <span className={styles.statDivider}>|</span>

        {/* Document Dimensions */}
        <span className={styles.statItem} data-testid="status-bar-dimensions">
          {currentWidth || 0} × {currentHeight || 0} px
        </span>

        {/* Divider */}
        <span className={styles.statDivider}>|</span>

        {/* Megapixels */}
        <span className={styles.statItem} data-testid="status-bar-megapixels">
          {megapixels} MP
        </span>
      </div>

      {/* Right: Zoom Out, Zoom Percentage Dropdown, Zoom In, Fullscreen */}
      <div className={styles.rightControls} data-testid="status-bar-controls">
        {/* Zoom Out Button */}
        <button
          type="button"
          className={styles.zoomBtn}
          onClick={handleZoomOut}
          title="Zoom Out (Ctrl -)"
          aria-label="Zoom Out"
          data-testid="status-zoom-out"
        >
          <Minus size={13} />
        </button>

        {/* Zoom Percentage Dropdown */}
        <div className={styles.zoomDropdownWrap} ref={zoomMenuRef}>
          <button
            type="button"
            className={styles.zoomDisplayBtn}
            onClick={() => setZoomMenuOpen((p) => !p)}
            title="Choose Zoom Level"
            aria-expanded={zoomMenuOpen}
            data-testid="status-zoom-display"
          >
            <span>{zoomPct}%</span>
            <ChevronDown size={11} />
          </button>

          {zoomMenuOpen && (
            <div className={styles.zoomDropdownMenu} role="menu">
              {ZOOM_PRESETS.map((z) => (
                <button
                  key={z}
                  type="button"
                  className={`${styles.zoomMenuItem} ${Math.round(z * 100) === zoomPct ? styles.zoomMenuItemActive : ''
                    }`}
                  onClick={() => {
                    onZoomChange?.(z);
                    setZoomMenuOpen(false);
                  }}
                >
                  {Math.round(z * 100)}%
                </button>
              ))}
              <div style={{ height: '1px', background: '#f1f5f9', margin: '2px 0' }} />
              <button
                type="button"
                className={styles.zoomMenuItem}
                onClick={() => {
                  onFitScreen?.();
                  setZoomMenuOpen(false);
                }}
              >
                Fit Screen
              </button>
            </div>
          )}
        </div>

        {/* Zoom In Button */}
        <button
          type="button"
          className={styles.zoomBtn}
          onClick={handleZoomIn}
          title="Zoom In (Ctrl +)"
          aria-label="Zoom In"
          data-testid="status-zoom-in"
        >
          <Plus size={13} />
        </button>

        {/* Fullscreen / Fit Screen Button */}
        <button
          type="button"
          className={styles.fullscreenBtn}
          onClick={onFitScreen}
          title="Fit Canvas to Screen (Ctrl 0)"
          aria-label="Fit Canvas to Screen"
          data-testid="status-fullscreen-btn"
        >
          <Maximize size={13} />
        </button>
      </div>

      {/* Mobile-only Panel Triggers: Icon-only Layers, Properties, History */}
      {onToggleMobilePanel && (
        <div className={styles.mobilePanelBar} data-testid="mobile-panel-bar">
          <button
            type="button"
            className={`${styles.mobilePanelBtn} ${mobilePanelTab === 'layers' ? styles.mobilePanelBtnActive : ''}`}
            onClick={() => onToggleMobilePanel('layers')}
            aria-label="Layers Panel"
            title="Layers"
            data-testid="mobile-panel-btn-layers"
          >
            <LayersIcon size={16} />
          </button>
          <button
            type="button"
            className={`${styles.mobilePanelBtn} ${mobilePanelTab === 'properties' ? styles.mobilePanelBtnActive : ''}`}
            onClick={() => onToggleMobilePanel('properties')}
            aria-label="Properties Panel"
            title="Properties"
            data-testid="mobile-panel-btn-properties"
          >
            <SlidersHorizontal size={16} />
          </button>
          <button
            type="button"
            className={`${styles.mobilePanelBtn} ${mobilePanelTab === 'history' ? styles.mobilePanelBtnActive : ''}`}
            onClick={() => onToggleMobilePanel('history')}
            aria-label="History Panel"
            title="History"
            data-testid="mobile-panel-btn-history"
          >
            <Clock size={16} />
          </button>
        </div>
      )}
    </footer>
  );
}

export default BottomStatusBar;
