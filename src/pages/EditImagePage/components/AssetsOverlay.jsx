import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  LayoutGrid,
  X,
  Search,
  Image as ImageIcon,
  Shapes,
  Sparkles,
  Type,
  Plug,
  Clock,
  Heart,
  Layers,
  AlertCircle,
  Loader2,
  Plus,
  ExternalLink,
  Check,
  RotateCcw,
} from 'lucide-react';
import {
  GOOGLE_FONTS,
  matchesFontQuery,
  loadGoogleFont,
} from '../utils/googleFonts';
import {
  PHOTO_CATEGORIES,
  ICONIFY_COLLECTIONS,
  ICON_CATEGORIES,
  SHAPE_ASSETS,
  ILLUSTRATION_CATEGORIES,
  ILLUSTRATION_ASSETS,
  PLUGIN_INTEGRATIONS,
  fetchUnsplashPhotos,
  searchIconifyIcons,
  fetchIconifySvgAsset,
  getLastAssetsCategory,
  setLastAssetsCategory,
  getFavoriteAssets,
  toggleFavoriteAsset,
  getRecentAssets,
  recordRecentAsset,
  getRecentFonts,
  recordRecentFont,
} from '../utils/assetsService';
import styles from './AssetsOverlay.module.css';

const TOP_TABS = [
  { id: 'all', label: 'All', icon: Layers },
  { id: 'photos', label: 'Photos', icon: ImageIcon },
  { id: 'icons', label: 'Icons', icon: Sparkles },
  { id: 'shapes', label: 'Shapes', icon: Shapes },
  { id: 'illustrations', label: 'Illustrations', icon: Sparkles },
  { id: 'fonts', label: 'Fonts', icon: Type },
  { id: 'plugins', label: 'Plugins', icon: Plug },
];

const ORIENTATIONS = [
  { id: '', label: 'All Orientations' },
  { id: 'landscape', label: 'Landscape' },
  { id: 'portrait', label: 'Portrait' },
  { id: 'squarish', label: 'Square' },
];

function renderShapePreviewSvg(shapeType) {
  switch (shapeType) {
    case 'rect':
      return <rect x="10" y="14" width="44" height="36" fill="currentColor" rx="2" />;
    case 'rounded-rect':
      return <rect x="10" y="14" width="44" height="36" fill="currentColor" rx="10" />;
    case 'circle':
      return <circle cx="32" cy="32" r="20" fill="currentColor" />;
    case 'ellipse':
      return <ellipse cx="32" cy="32" rx="24" ry="15" fill="currentColor" />;
    case 'triangle':
      return <polygon points="32,10 54,52 10,52" fill="currentColor" />;
    case 'star':
      return (
        <polygon
          points="32,8 39,23 55,25 43,36 46,52 32,44 18,52 21,36 9,25 25,23"
          fill="currentColor"
        />
      );
    case 'polygon':
      return <polygon points="32,9 52,20 52,44 32,55 12,44 12,20" fill="currentColor" />;
    case 'arrow':
      return (
        <path
          d="M10 32 H48 M36 20 L50 32 L36 44"
          stroke="currentColor"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      );
    case 'line':
      return <line x1="8" y1="32" x2="56" y2="32" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />;
    case 'speech-bubble':
      return (
        <path
          d="M12 14 H52 A6 6 0 0 1 58 20 V40 A6 6 0 0 1 52 46 H28 L16 56 V46 H12 A6 6 0 0 1 6 40 V20 A6 6 0 0 1 12 14 Z"
          fill="currentColor"
        />
      );
    case 'custom-shape':
      return (
        <path
          d="M32 52 C14 40 8 28 14 18 C20 10 29 14 32 20 C35 14 44 10 50 18 C56 28 50 40 32 52 Z"
          fill="currentColor"
        />
      );
    case 'diamond':
      return <polygon points="32,8 56,32 32,56 8,32" fill="currentColor" />;
    default:
      return <rect x="10" y="14" width="44" height="36" fill="currentColor" />;
  }
}

function renderIllustrationPreviewSvg(illus) {
  return (
    <svg viewBox={illus.viewBox} className={styles.vectorThumbSvg}>
      {illus.elements.map((el, idx) => {
        const Tag = el.tag;
        const attrs = { ...el.attrs };
        if (!illus.isMultiColor && !attrs.fill && attrs.fill !== 'none') {
          attrs.fill = illus.defaultFill || '#ffffff';
        }
        return <Tag key={idx} {...attrs} />;
      })}
    </svg>
  );
}

let lastAssetsModalPos = null;

export function AssetsOverlay({
  isOpen,
  onClose,
  onInsertAsset,
  onApplyFont,
  selectedShapeCount = 0,
}) {
  const [activeTab, setActiveTab] = useState(() => getLastAssetsCategory());
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [sidebarMode, setSidebarMode] = useState('browse'); // 'browse' | 'recent' | 'favorites'
  const [selectedItem, setSelectedItem] = useState(null);
  const [isDraggingAsset, setIsDraggingAsset] = useState(false);
  const [insertingKey, setInsertingKey] = useState(null);

  // Photos state
  const [photoCat, setPhotoCat] = useState('all');
  const [photoOrientation, setPhotoOrientation] = useState('');
  const [photos, setPhotos] = useState([]);
  const [photoPage, setPhotoPage] = useState(1);
  const [photoTotalPages, setPhotoTotalPages] = useState(1);
  const [photosLoading, setPhotosLoading] = useState(false);
  const [photosError, setPhotosError] = useState(null);
  const [photosRetryNonce, setPhotosRetryNonce] = useState(0);

  // Movable modal position (persisted for the editor session)
  const [modalPos, setModalPos] = useState(() => lastAssetsModalPos);
  const modalRef = useRef(null);
  const modalDragRef = useRef(null);

  // Icons state
  const [iconCollection, setIconCollection] = useState('all');
  const [iconStyle, setIconStyle] = useState('all'); // 'all' | 'outline' | 'solid'
  const [iconCatQuery, setIconCatQuery] = useState('');
  const [icons, setIcons] = useState([]);
  const [iconsLoading, setIconsLoading] = useState(false);
  const [iconsError, setIconsError] = useState(null);

  // Illustrations state
  const [illusCategory, setIllusCategory] = useState('all');

  // Fonts state
  const [fontSection, setFontSection] = useState('all');

  // Persisted lists
  const [favorites, setFavorites] = useState(() => getFavoriteAssets());
  const [recentAssets, setRecentAssets] = useState(() => getRecentAssets());
  const [recentFonts, setRecentFonts] = useState(() => getRecentFonts());

  const searchInputRef = useRef(null);
  const photoAbortRef = useRef(null);
  const iconAbortRef = useRef(null);
  const insertLockRef = useRef(false);

  // Persist tab choice
  const handleTabChange = (tabId) => {
    setActiveTab(tabId);
    setSidebarMode('browse');
    setSelectedItem(null);
    setLastAssetsCategory(tabId);
  };

  // Focus search input when opening & refresh persisted lists
  useEffect(() => {
    if (!isOpen) return;
    setFavorites(getFavoriteAssets());
    setRecentAssets(getRecentAssets());
    setRecentFonts(getRecentFonts());
    setIsDraggingAsset(false);
    setTimeout(() => {
      searchInputRef.current?.focus();
    }, 30);
  }, [isOpen]);

  // Escape key closes overlay
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, onClose]);

  // Debounce search query (250ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchQuery.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Fetch Unsplash photos when on Photos or All tab
  useEffect(() => {
    if (!isOpen) return;
    if (activeTab !== 'photos' && activeTab !== 'all') return;
    if (sidebarMode !== 'browse') return;

    if (photoAbortRef.current) {
      photoAbortRef.current.abort();
    }
    const controller = new AbortController();
    photoAbortRef.current = controller;

    const catObj = PHOTO_CATEGORIES.find((c) => c.id === photoCat);
    const catQuery = activeTab === 'photos' && catObj ? catObj.query : '';

    setPhotosLoading(true);
    setPhotosError(null);
    setPhotoPage(1);

    fetchUnsplashPhotos({
      query: debouncedQuery,
      categoryQuery: catQuery,
      orientation: activeTab === 'photos' ? photoOrientation : '',
      page: 1,
      perPage: activeTab === 'all' ? 9 : 24,
      signal: controller.signal,
    })
      .then((res) => {
        setPhotos(res.results || []);
        setPhotoTotalPages(res.totalPages || 1);
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setPhotos([]);
        setPhotosError(err.message || 'Unable to load Unsplash photos.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setPhotosLoading(false);
      });

    return () => controller.abort();
  }, [isOpen, activeTab, sidebarMode, debouncedQuery, photoCat, photoOrientation, photosRetryNonce]);

  const handleRetryPhotos = useCallback(() => {
    setPhotosError(null);
    setPhotosRetryNonce((n) => n + 1);
  }, []);

  const clampModalPos = useCallback((x, y) => {
    const rect = modalRef.current?.getBoundingClientRect();
    const modalW = rect?.width || Math.min(880, window.innerWidth * 0.92);
    const modalH = rect?.height || Math.min(640, window.innerHeight * 0.84);
    const minX = 8;
    const minY = 8;
    const maxX = Math.max(minX, window.innerWidth - modalW - 8);
    const maxY = Math.max(minY, window.innerHeight - modalH - 8);
    return {
      x: Math.round(Math.max(minX, Math.min(maxX, x))),
      y: Math.round(Math.max(minY, Math.min(maxY, y))),
    };
  }, []);

  useEffect(() => {
    if (!isOpen || !lastAssetsModalPos) return;
    const clamped = clampModalPos(lastAssetsModalPos.x, lastAssetsModalPos.y);
    lastAssetsModalPos = clamped;
    setModalPos(clamped);
  }, [isOpen, clampModalPos]);

  const handleResetModalPos = useCallback(() => {
    lastAssetsModalPos = null;
    setModalPos(null);
  }, []);

  const handleHeaderPointerDown = useCallback((e) => {
    if (e.button !== 0) return;
    if (e.target.closest('button, input, select, a, [role="tab"]')) return;
    const rect = modalRef.current?.getBoundingClientRect();
    if (!rect) return;
    e.preventDefault();
    modalDragRef.current = {
      startClientX: e.clientX,
      startClientY: e.clientY,
      startLeft: rect.left,
      startTop: rect.top,
    };

    const handleMove = (moveEvt) => {
      if (!modalDragRef.current) return;
      const dx = moveEvt.clientX - modalDragRef.current.startClientX;
      const dy = moveEvt.clientY - modalDragRef.current.startClientY;
      const next = clampModalPos(
        modalDragRef.current.startLeft + dx,
        modalDragRef.current.startTop + dy
      );
      lastAssetsModalPos = next;
      setModalPos(next);
    };

    const handleUp = () => {
      modalDragRef.current = null;
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  }, [clampModalPos]);

  const handleLoadMorePhotos = async () => {
    if (photosLoading || photoPage >= photoTotalPages) return;
    const nextPage = photoPage + 1;
    const catObj = PHOTO_CATEGORIES.find((c) => c.id === photoCat);
    setPhotosLoading(true);
    try {
      const res = await fetchUnsplashPhotos({
        query: debouncedQuery,
        categoryQuery: catObj?.query || '',
        orientation: photoOrientation,
        page: nextPage,
        perPage: 24,
      });
      setPhotos((prev) => [...prev, ...(res.results || [])]);
      setPhotoPage(nextPage);
    } catch (err) {
      setPhotosError(err.message || 'Failed to load more photos.');
    } finally {
      setPhotosLoading(false);
    }
  };

  // Fetch Iconify icons when on Icons or All tab
  useEffect(() => {
    if (!isOpen) return;
    if (activeTab !== 'icons' && activeTab !== 'all') return;
    if (sidebarMode !== 'browse') return;

    if (iconAbortRef.current) {
      iconAbortRef.current.abort();
    }
    const controller = new AbortController();
    iconAbortRef.current = controller;

    const effectiveQuery = debouncedQuery || iconCatQuery || (activeTab === 'all' ? 'star' : '');

    setIconsLoading(true);
    setIconsError(null);

    searchIconifyIcons({
      query: effectiveQuery,
      collection: activeTab === 'icons' ? iconCollection : 'all',
      styleVariant: activeTab === 'icons' ? iconStyle : 'all',
      limit: activeTab === 'all' ? 16 : 72,
      signal: controller.signal,
    })
      .then((res) => {
        setIcons(res.results || []);
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setIcons([]);
        setIconsError(err.message || 'Unable to load Iconify icons.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setIconsLoading(false);
      });

    return () => controller.abort();
  }, [isOpen, activeTab, sidebarMode, debouncedQuery, iconCollection, iconStyle, iconCatQuery]);

  // Filtered Shapes
  const filteredShapes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return SHAPE_ASSETS;
    return SHAPE_ASSETS.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.shapeType.toLowerCase().includes(q) ||
        s.keywords.some((k) => k.includes(q))
    );
  }, [searchQuery]);

  // Filtered Illustrations
  const filteredIllustrations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ILLUSTRATION_ASSETS.filter((ill) => {
      const catOk = illusCategory === 'all' || ill.category === illusCategory;
      const qOk =
        !q ||
        ill.name.toLowerCase().includes(q) ||
        ill.category.toLowerCase().includes(q) ||
        ill.keywords.some((k) => k.includes(q));
      return catOk && qOk;
    });
  }, [searchQuery, illusCategory]);

  // Filtered Fonts (reusing googleFonts.js)
  const filteredFonts = useMemo(() => {
    const q = searchQuery.trim();
    const seen = new Set();
    const out = [];
    for (const font of GOOGLE_FONTS) {
      if (seen.has(font.name)) continue;
      if (fontSection !== 'all' && font.section !== fontSection) continue;
      if (!matchesFontQuery(font, q)) continue;
      seen.add(font.name);
      out.push(font);
    }
    return out.slice(0, 80);
  }, [searchQuery, fontSection]);

  const favoriteKeySet = useMemo(() => new Set(favorites.map((f) => f.key)), [favorites]);

  const handleToggleFav = (e, asset) => {
    e.stopPropagation();
    e.preventDefault();
    const next = toggleFavoriteAsset(asset);
    setFavorites(next);
  };

  // Resolve full asset payload (e.g. fetch Iconify SVG on demand) and insert into canvas
  const prepareAndInsertAsset = useCallback(
    async (asset, options = {}) => {
      if (!asset || insertLockRef.current) return;
      insertLockRef.current = true;
      setInsertingKey(asset.key || asset.name);

      try {
        let payload = asset;
        if (asset.assetType === 'icon' && !asset.elements) {
          const svgData = await fetchIconifySvgAsset(asset.prefix, asset.name);
          payload = {
            ...asset,
            viewBox: svgData.viewBox,
            vbWidth: svgData.vbWidth,
            vbHeight: svgData.vbHeight,
            elements: svgData.elements,
            isMultiColor: svgData.isMultiColor,
            singlePathData: svgData.singlePathData,
          };
        }

        if (payload.assetType === 'font') {
          loadGoogleFont(payload.name);
          setRecentFonts(recordRecentFont(payload.name));
          onApplyFont?.(payload.name);
        } else {
          setRecentAssets(recordRecentAsset(asset));
          await onInsertAsset?.(payload, options);
        }
        onClose?.();
      } catch (err) {
        console.error('[AssetsOverlay] Failed to insert asset:', err);
      } finally {
        insertLockRef.current = false;
        setInsertingKey(null);
      }
    },
    [onInsertAsset, onApplyFont, onClose]
  );

  // Drag start handler: hide overlay pointer events so user can drop directly on canvas
  const handleAssetDragStart = (e, asset) => {
    e.stopPropagation();
    const serialized = JSON.stringify(asset);
    try {
      e.dataTransfer.setData('application/x-image-convert-asset', serialized);
      e.dataTransfer.effectAllowed = 'copy';
    } catch {
      // ignore
    }
    window.__draggedAssetPayload = asset;
    setIsDraggingAsset(true);
  };

  const handleAssetDragEnd = () => {
    setIsDraggingAsset(false);
    setTimeout(() => {
      if (window.__draggedAssetPayload) {
        window.__draggedAssetPayload = null;
      }
    }, 200);
  };

  if (!isOpen) return null;

  const displayedSidebarFavorites = favorites.filter((f) => {
    if (activeTab === 'all') return true;
    if (activeTab === 'photos') return f.assetType === 'photo';
    if (activeTab === 'icons') return f.assetType === 'icon';
    if (activeTab === 'shapes') return f.assetType === 'shape';
    if (activeTab === 'illustrations') return f.assetType === 'illustration';
    return true;
  });

  const displayedSidebarRecent = recentAssets.filter((r) => {
    if (activeTab === 'all') return true;
    if (activeTab === 'photos') return r.assetType === 'photo';
    if (activeTab === 'icons') return r.assetType === 'icon';
    if (activeTab === 'shapes') return r.assetType === 'shape';
    if (activeTab === 'illustrations') return r.assetType === 'illustration';
    return true;
  });

  const renderPhotoCard = (photo) => {
    const isFav = favoriteKeySet.has(photo.key);
    const isSel = selectedItem?.key === photo.key;
    return (
      <div
        key={photo.key}
        className={`${styles.photoCard} ${isSel ? styles.cardSelected : ''}`}
        draggable
        onDragStart={(e) => handleAssetDragStart(e, photo)}
        onDragEnd={handleAssetDragEnd}
        onClick={() => prepareAndInsertAsset(photo)}
        onDoubleClick={() => prepareAndInsertAsset(photo, { center: true })}
        data-testid={`asset-photo-${photo.id}`}
        title={`${photo.title} by ${photo.photographerName}`}
      >
        <img
          src={photo.thumbUrl}
          alt={photo.alt || 'Unsplash photo'}
          loading="lazy"
          className={styles.photoThumb}
        />
        <button
          type="button"
          className={`${styles.favBtn} ${isFav ? styles.favBtnActive : ''}`}
          onClick={(e) => handleToggleFav(e, photo)}
          title={isFav ? 'Remove from Favorites' : 'Save to Favorites'}
          aria-label="Toggle Favorite"
          data-testid={`fav-btn-${photo.key}`}
        >
          <Heart size={13} fill={isFav ? 'currentColor' : 'none'} />
        </button>
        {isSel && (
          <span className={styles.selectedCheck}>
            <Check size={12} />
          </span>
        )}
        <div className={styles.photoAttribution}>
          <a
            href={photo.photographerUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className={styles.attrLink}
          >
            {photo.photographerName}
          </a>
        </div>
      </div>
    );
  };

  const renderIconCard = (icon) => {
    const isFav = favoriteKeySet.has(icon.key);
    const isSel = selectedItem?.key === icon.key;
    return (
      <div
        key={icon.key}
        className={`${styles.iconCard} ${isSel ? styles.cardSelected : ''}`}
        draggable
        onDragStart={(e) => handleAssetDragStart(e, icon)}
        onDragEnd={handleAssetDragEnd}
        onClick={() => prepareAndInsertAsset(icon)}
        onDoubleClick={() => prepareAndInsertAsset(icon, { center: true })}
        title={`${icon.name} (${icon.collectionName})`}
        data-testid={`asset-icon-${icon.id}`}
      >
        <img
          src={icon.previewUrl}
          alt={icon.name}
          loading="lazy"
          className={styles.iconThumb}
        />
        <span className={styles.iconLabel}>{icon.name}</span>
        <button
          type="button"
          className={`${styles.favBtnSmall} ${isFav ? styles.favBtnActive : ''}`}
          onClick={(e) => handleToggleFav(e, icon)}
          title={isFav ? 'Remove from Favorites' : 'Save to Favorites'}
          aria-label="Toggle Favorite"
          data-testid={`fav-btn-${icon.key}`}
        >
          <Heart size={11} fill={isFav ? 'currentColor' : 'none'} />
        </button>
      </div>
    );
  };

  const renderShapeCard = (shape) => {
    const isFav = favoriteKeySet.has(shape.key);
    return (
      <div
        key={shape.key}
        className={styles.shapeCard}
        draggable
        onDragStart={(e) => handleAssetDragStart(e, shape)}
        onDragEnd={handleAssetDragEnd}
        onClick={() => prepareAndInsertAsset(shape)}
        onDoubleClick={() => prepareAndInsertAsset(shape, { center: true })}
        data-testid={`asset-shape-${shape.shapeType}`}
        title={shape.name}
      >
        <svg viewBox="0 0 64 64" className={styles.shapeThumbSvg}>
          {renderShapePreviewSvg(shape.shapeType)}
        </svg>
        <span className={styles.cardLabel}>{shape.name}</span>
        <button
          type="button"
          className={`${styles.favBtnSmall} ${isFav ? styles.favBtnActive : ''}`}
          onClick={(e) => handleToggleFav(e, shape)}
          title={isFav ? 'Remove from Favorites' : 'Save to Favorites'}
          aria-label="Toggle Favorite"
        >
          <Heart size={11} fill={isFav ? 'currentColor' : 'none'} />
        </button>
      </div>
    );
  };

  const renderIllustrationCard = (illus) => {
    const isFav = favoriteKeySet.has(illus.key);
    return (
      <div
        key={illus.key}
        className={styles.illustrationCard}
        draggable
        onDragStart={(e) => handleAssetDragStart(e, illus)}
        onDragEnd={handleAssetDragEnd}
        onClick={() => prepareAndInsertAsset(illus)}
        onDoubleClick={() => prepareAndInsertAsset(illus, { center: true })}
        data-testid={`asset-illus-${illus.key}`}
        title={illus.name}
      >
        {renderIllustrationPreviewSvg(illus)}
        <span className={styles.cardLabel}>{illus.name}</span>
        <button
          type="button"
          className={`${styles.favBtnSmall} ${isFav ? styles.favBtnActive : ''}`}
          onClick={(e) => handleToggleFav(e, illus)}
          title={isFav ? 'Remove from Favorites' : 'Save to Favorites'}
          aria-label="Toggle Favorite"
        >
          <Heart size={11} fill={isFav ? 'currentColor' : 'none'} />
        </button>
      </div>
    );
  };

  return (
    <div
      className={`${styles.overlayBackdrop} ${isDraggingAsset ? styles.overlayDraggingPassThrough : ''}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
      data-testid="assets-overlay-backdrop"
    >
      <div
        ref={modalRef}
        className={styles.overlayModal}
        role="dialog"
        aria-modal="false"
        aria-label="Assets Library"
        data-testid="assets-overlay"
        style={
          modalPos
            ? {
              position: 'fixed',
              left: `${modalPos.x}px`,
              top: `${modalPos.y}px`,
              margin: 0,
              animation: 'none',
            }
            : undefined
        }
      >
        {/* Header (Draggable Handle) */}
        <div
          className={styles.header}
          onPointerDown={handleHeaderPointerDown}
          onDoubleClick={(e) => {
            if (e.target.closest('button, input, select, a')) return;
            handleResetModalPos();
          }}
          title="Drag to move Assets window (Double-click to center)"
          data-testid="assets-modal-header"
        >
          <div className={styles.headerTitleWrap}>
            <div className={styles.headerIconBadge}>
              <LayoutGrid size={16} />
            </div>
            <h2 className={styles.headerTitle}>Assets</h2>
            {selectedShapeCount > 0 && (
              <span className={styles.shapeFillBanner} data-testid="shape-fill-hint">
                {selectedShapeCount === 1
                  ? 'Tip: Click or drag a photo to fill the selected shape'
                  : `Tip: Click or drag a photo to fill ${selectedShapeCount} selected shapes`}
              </span>
            )}
          </div>
          <div className={styles.headerActions}>
            {modalPos && (
              <button
                type="button"
                className={styles.closeBtn}
                onClick={handleResetModalPos}
                title="Reset modal position"
                aria-label="Reset Assets position"
                data-testid="assets-reset-pos-btn"
              >
                <RotateCcw size={14} />
              </button>
            )}
            <button
              type="button"
              className={styles.closeBtn}
              onClick={onClose}
              aria-label="Close Assets"
              data-testid="assets-close-btn"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Category Tabs */}
        <div className={styles.tabsRow} role="tablist" aria-label="Asset Categories">
          {TOP_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`${styles.tabBtn} ${isActive ? styles.tabBtnActive : ''}`}
                onClick={() => handleTabChange(tab.id)}
                data-testid={`assets-tab-${tab.id}`}
              >
                <Icon size={14} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Search Bar + Attribution/Filters */}
        <div className={styles.searchBarRow}>
          <div className={styles.searchInputWrap}>
            <Search size={15} className={styles.searchIcon} />
            <input
              ref={searchInputRef}
              type="text"
              className={styles.searchInput}
              placeholder={
                activeTab === 'photos'
                  ? 'Search photos on Unsplash...'
                  : activeTab === 'icons'
                    ? 'Search Iconify icons (e.g. home, arrow, user)...'
                    : activeTab === 'fonts'
                      ? 'Search fonts by name, language (Hindi, Punjabi), script...'
                      : 'Search assets...'
              }
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (sidebarMode !== 'browse') setSidebarMode('browse');
              }}
              onKeyDown={(e) => {
                e.stopPropagation();
                e.nativeEvent?.stopImmediatePropagation?.();
              }}
              data-testid="assets-search-input"
            />
            {searchQuery && (
              <button
                type="button"
                className={styles.clearSearchBtn}
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {activeTab === 'photos' && (
            <div className={styles.photoRightMeta}>
              <select
                value={photoOrientation}
                onChange={(e) => setPhotoOrientation(e.target.value)}
                className={styles.filterSelect}
                aria-label="Filter by orientation"
                data-testid="photos-orientation-select"
              >
                {ORIENTATIONS.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
              <a
                href="https://unsplash.com/?utm_source=image_convert&utm_medium=referral"
                target="_blank"
                rel="noopener noreferrer"
                className={styles.unsplashCredit}
              >
                Powered by <strong>Unsplash</strong>
                <ExternalLink size={11} />
              </a>
            </div>
          )}

          {activeTab === 'icons' && (
            <div className={styles.photoRightMeta}>
              <select
                value={iconStyle}
                onChange={(e) => setIconStyle(e.target.value)}
                className={styles.filterSelect}
                aria-label="Icon style"
                data-testid="icons-style-select"
              >
                <option value="all">All Styles</option>
                <option value="outline">Outline</option>
                <option value="solid">Solid / Filled</option>
              </select>
            </div>
          )}
        </div>

        {/* Body: Sidebar + Scrollable Grid */}
        <div className={styles.body}>
          {/* Left Sub-navigation */}
          <aside className={styles.sidebar}>
            {activeTab === 'photos' && (
              <div className={styles.sidebarGroup}>
                {PHOTO_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    className={`${styles.sidebarItem} ${sidebarMode === 'browse' && photoCat === cat.id ? styles.sidebarItemActive : ''
                      }`}
                    onClick={() => {
                      setSidebarMode('browse');
                      setPhotoCat(cat.id);
                    }}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            )}

            {activeTab === 'icons' && (
              <div className={styles.sidebarGroup}>
                <div className={styles.sidebarHeading}>Collections</div>
                {ICONIFY_COLLECTIONS.map((col) => (
                  <button
                    key={col.prefix}
                    type="button"
                    className={`${styles.sidebarItem} ${sidebarMode === 'browse' && iconCollection === col.prefix ? styles.sidebarItemActive : ''
                      }`}
                    onClick={() => {
                      setSidebarMode('browse');
                      setIconCollection(col.prefix);
                    }}
                  >
                    {col.name}
                  </button>
                ))}
                <div className={styles.sidebarDivider} />
                <div className={styles.sidebarHeading}>Categories</div>
                {ICON_CATEGORIES.map((ic) => (
                  <button
                    key={ic.id}
                    type="button"
                    className={`${styles.sidebarItem} ${sidebarMode === 'browse' && iconCatQuery === ic.query ? styles.sidebarItemActive : ''
                      }`}
                    onClick={() => {
                      setSidebarMode('browse');
                      setIconCatQuery(ic.query);
                      setSearchQuery(ic.query);
                    }}
                  >
                    {ic.label}
                  </button>
                ))}
              </div>
            )}

            {activeTab === 'illustrations' && (
              <div className={styles.sidebarGroup}>
                {ILLUSTRATION_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    className={`${styles.sidebarItem} ${sidebarMode === 'browse' && illusCategory === cat.id ? styles.sidebarItemActive : ''
                      }`}
                    onClick={() => {
                      setSidebarMode('browse');
                      setIllusCategory(cat.id);
                    }}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            )}

            {activeTab === 'fonts' && (
              <div className={styles.sidebarGroup}>
                {['all', 'General Fonts', 'Indian Languages', 'International Languages'].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    className={`${styles.sidebarItem} ${sidebarMode === 'browse' && fontSection === sec ? styles.sidebarItemActive : ''
                      }`}
                    onClick={() => {
                      setSidebarMode('browse');
                      setFontSection(sec);
                    }}
                  >
                    {sec === 'all' ? 'All Fonts' : sec}
                  </button>
                ))}
              </div>
            )}

            {(activeTab === 'all' || activeTab === 'shapes' || activeTab === 'plugins') && (
              <div className={styles.sidebarGroup}>
                <button
                  type="button"
                  className={`${styles.sidebarItem} ${sidebarMode === 'browse' ? styles.sidebarItemActive : ''}`}
                  onClick={() => setSidebarMode('browse')}
                >
                  Browse All
                </button>
              </div>
            )}

            <div className={styles.sidebarDivider} />

            <div className={styles.sidebarGroup}>
              <button
                type="button"
                className={`${styles.sidebarItem} ${sidebarMode === 'recent' ? styles.sidebarItemActive : ''}`}
                onClick={() => setSidebarMode('recent')}
                data-testid="assets-sidebar-recent"
              >
                <Clock size={13} />
                <span>Recent ({displayedSidebarRecent.length})</span>
              </button>
              <button
                type="button"
                className={`${styles.sidebarItem} ${sidebarMode === 'favorites' ? styles.sidebarItemActive : ''}`}
                onClick={() => setSidebarMode('favorites')}
                data-testid="assets-sidebar-favorites"
              >
                <Heart size={13} />
                <span>Favorites ({displayedSidebarFavorites.length})</span>
              </button>
            </div>
          </aside>

          {/* Main Content Area */}
          <div className={styles.contentArea}>
            {/* RECENT OR FAVORITES VIEW */}
            {sidebarMode !== 'browse' && (
              <div className={styles.sectionWrap}>
                <h3 className={styles.sectionTitle}>
                  {sidebarMode === 'favorites' ? 'Favorite Assets' : 'Recently Used Assets'}
                </h3>
                {(sidebarMode === 'favorites' ? displayedSidebarFavorites : displayedSidebarRecent).length === 0 ? (
                  <div className={styles.emptyState}>
                    {sidebarMode === 'favorites'
                      ? 'No favorites yet. Click the heart icon on any asset to save it here.'
                      : 'No recently used assets yet. Insert an asset to see it here.'}
                  </div>
                ) : (
                  <div className={styles.mixedGrid}>
                    {(sidebarMode === 'favorites' ? displayedSidebarFavorites : displayedSidebarRecent).map((item) => {
                      if (item.assetType === 'photo') return renderPhotoCard(item);
                      if (item.assetType === 'icon') return renderIconCard(item);
                      if (item.assetType === 'shape') return renderShapeCard(item);
                      if (item.assetType === 'illustration') return renderIllustrationCard(item);
                      return null;
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ALL TAB */}
            {sidebarMode === 'browse' && activeTab === 'all' && (
              <div className={styles.allTabWrap}>
                {recentAssets.length > 0 && !debouncedQuery && (
                  <div className={styles.sectionWrap}>
                    <h3 className={styles.sectionTitle}>Recently Used</h3>
                    <div className={styles.mixedGrid}>
                      {recentAssets.slice(0, 6).map((item) => {
                        if (item.assetType === 'photo') return renderPhotoCard(item);
                        if (item.assetType === 'icon') return renderIconCard(item);
                        if (item.assetType === 'shape') return renderShapeCard(item);
                        if (item.assetType === 'illustration') return renderIllustrationCard(item);
                        return null;
                      })}
                    </div>
                  </div>
                )}

                <div className={styles.sectionWrap}>
                  <h3 className={styles.sectionTitle}>Shapes</h3>
                  <div className={styles.shapesGrid}>{filteredShapes.slice(0, 8).map(renderShapeCard)}</div>
                </div>

                <div className={styles.sectionWrap}>
                  <h3 className={styles.sectionTitle}>Illustrations</h3>
                  <div className={styles.shapesGrid}>
                    {filteredIllustrations.slice(0, 6).map(renderIllustrationCard)}
                  </div>
                </div>

                <div className={styles.sectionWrap}>
                  <h3 className={styles.sectionTitle}>Popular Icons</h3>
                  {iconsLoading ? (
                    <div className={styles.loadingRow}>
                      <Loader2 size={16} className={styles.spinner} /> Loading icons...
                    </div>
                  ) : (
                    <div className={styles.iconsGrid}>{icons.slice(0, 16).map(renderIconCard)}</div>
                  )}
                </div>

                <div className={styles.sectionWrap}>
                  <h3 className={styles.sectionTitle}>Unsplash Photos</h3>
                  {photosError ? (
                    <div className={styles.errorBanner}>
                      <AlertCircle size={15} />
                      <span>{photosError}</span>
                      <button type="button" className={styles.retryBtn} onClick={handleRetryPhotos} data-testid="photos-retry-btn">
                        Retry
                      </button>
                    </div>
                  ) : (
                    <div className={styles.photosGrid}>{photos.slice(0, 9).map(renderPhotoCard)}</div>
                  )}
                </div>
              </div>
            )}

            {/* PHOTOS TAB */}
            {sidebarMode === 'browse' && activeTab === 'photos' && (
              <div className={styles.sectionWrap}>
                {photosLoading && photos.length === 0 ? (
                  <div className={styles.photosGrid}>
                    {Array.from({ length: 9 }).map((_, i) => (
                      <div key={i} className={styles.photoSkeleton} />
                    ))}
                  </div>
                ) : photosError ? (
                  <div className={styles.errorState} data-testid="photos-error-state">
                    <AlertCircle size={24} />
                    <p>{photosError}</p>
                    <button type="button" className={styles.retryBtn} onClick={handleRetryPhotos} data-testid="photos-retry-btn">
                      Retry
                    </button>
                  </div>
                ) : photos.length === 0 ? (
                  <div className={styles.emptyState}>No photos found for &ldquo;{debouncedQuery}&rdquo;.</div>
                ) : (
                  <>
                    <div className={styles.photosGrid}>{photos.map(renderPhotoCard)}</div>
                    {photoPage < photoTotalPages && (
                      <div className={styles.loadMoreWrap}>
                        <button
                          type="button"
                          className={styles.loadMoreBtn}
                          onClick={handleLoadMorePhotos}
                          disabled={photosLoading}
                        >
                          {photosLoading ? 'Loading...' : 'Load More Photos'}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* ICONS TAB */}
            {sidebarMode === 'browse' && activeTab === 'icons' && (
              <div className={styles.sectionWrap}>
                {iconsLoading ? (
                  <div className={styles.iconsGrid}>
                    {Array.from({ length: 24 }).map((_, i) => (
                      <div key={i} className={styles.iconSkeleton} />
                    ))}
                  </div>
                ) : iconsError ? (
                  <div className={styles.errorState}>
                    <AlertCircle size={24} />
                    <p>{iconsError}</p>
                  </div>
                ) : icons.length === 0 ? (
                  <div className={styles.emptyState}>No icons found. Try a different keyword or collection.</div>
                ) : (
                  <div className={styles.iconsGrid}>{icons.map(renderIconCard)}</div>
                )}
              </div>
            )}

            {/* SHAPES TAB */}
            {sidebarMode === 'browse' && activeTab === 'shapes' && (
              <div className={styles.sectionWrap}>
                {filteredShapes.length === 0 ? (
                  <div className={styles.emptyState}>No shapes matching &ldquo;{searchQuery}&rdquo;.</div>
                ) : (
                  <div className={styles.shapesGrid}>{filteredShapes.map(renderShapeCard)}</div>
                )}
              </div>
            )}

            {/* ILLUSTRATIONS TAB */}
            {sidebarMode === 'browse' && activeTab === 'illustrations' && (
              <div className={styles.sectionWrap}>
                {filteredIllustrations.length === 0 ? (
                  <div className={styles.emptyState}>No illustrations matching &ldquo;{searchQuery}&rdquo;.</div>
                ) : (
                  <div className={styles.shapesGrid}>{filteredIllustrations.map(renderIllustrationCard)}</div>
                )}
              </div>
            )}

            {/* FONTS TAB */}
            {sidebarMode === 'browse' && activeTab === 'fonts' && (
              <div className={styles.sectionWrap}>
                {recentFonts.length > 0 && !searchQuery.trim() && (
                  <div className={styles.recentFontsRow}>
                    <span className={styles.recentFontsLabel}>Recent:</span>
                    {recentFonts.slice(0, 6).map((rf) => (
                      <button
                        key={rf}
                        type="button"
                        className={styles.recentFontChip}
                        onClick={() =>
                          prepareAndInsertAsset({ key: `font:${rf}`, assetType: 'font', name: rf })
                        }
                      >
                        {rf}
                      </button>
                    ))}
                  </div>
                )}
                {filteredFonts.length === 0 ? (
                  <div className={styles.emptyState}>No fonts found.</div>
                ) : (
                  <div className={styles.fontsList}>
                    {filteredFonts.map((font) => (
                      <button
                        key={font.id}
                        type="button"
                        className={styles.fontRow}
                        onMouseEnter={() => loadGoogleFont(font.name)}
                        onClick={() =>
                          prepareAndInsertAsset({
                            key: `font:${font.name}`,
                            assetType: 'font',
                            name: font.name,
                          })
                        }
                        data-testid={`asset-font-${font.name}`}
                      >
                        <div className={styles.fontRowLeft}>
                          <span
                            className={styles.fontRowName}
                            style={{ fontFamily: `"${font.name}", sans-serif` }}
                          >
                            {font.name}
                          </span>
                          <span className={styles.fontRowMeta}>
                            {font.category} • {font.script}
                          </span>
                        </div>
                        <span
                          className={styles.fontRowSample}
                          style={{ fontFamily: `"${font.name}", sans-serif` }}
                        >
                          {font.sampleText}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* PLUGINS TAB */}
            {sidebarMode === 'browse' && activeTab === 'plugins' && (
              <div className={styles.pluginsGrid}>
                {PLUGIN_INTEGRATIONS.map((pl) => (
                  <div key={pl.id} className={styles.pluginCard}>
                    <div className={styles.pluginHeader}>
                      <span className={styles.pluginName}>{pl.name}</span>
                      <span className={styles.comingSoonBadge}>{pl.status}</span>
                    </div>
                    <p className={styles.pluginDesc}>{pl.description}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className={styles.footer}>
          <div className={styles.footerLeft}>
            {insertingKey ? (
              <span className={styles.insertingStatus}>
                <Loader2 size={14} className={styles.spinner} /> Inserting asset...
              </span>
            ) : selectedItem ? (
              <span className={styles.selectedStatus}>1 selected: {selectedItem.title || selectedItem.name}</span>
            ) : (
              <span className={styles.hintStatus}>
                Click or double-click an asset to insert, or drag directly onto the canvas
              </span>
            )}
          </div>
          <div className={styles.footerActions}>
            <button type="button" className={styles.cancelBtn} onClick={onClose}>
              Cancel
            </button>
            {selectedItem && (
              <button
                type="button"
                className={styles.addBtn}
                onClick={() => prepareAndInsertAsset(selectedItem)}
              >
                <Plus size={14} />
                <span>
                  {selectedShapeCount > 0 && selectedItem.assetType === 'photo'
                    ? 'Fill Selected Shape'
                    : 'Add to Canvas'}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
