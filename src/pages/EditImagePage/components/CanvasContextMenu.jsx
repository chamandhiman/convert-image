import { useState, useEffect, useRef } from 'react';
import {
  ChevronRight,
  RotateCw,
  FlipHorizontal,
  FlipVertical,
  Copy,
  Trash2,
  Sliders,
  Layers,
  Box,
  FileCode,
  Folder,
  FolderMinus,
} from 'lucide-react';
import styles from './CanvasContextMenu.module.css';

// Custom SVG Icons matching Photoshop Transform Mockup
export const TransformIcon = ({ size = 15, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <rect x="5" y="5" width="14" height="14" rx="1.5" />
    <rect x="3" y="3" width="4" height="4" fill="currentColor" />
    <rect x="17" y="3" width="4" height="4" fill="currentColor" />
    <rect x="17" y="17" width="4" height="4" fill="currentColor" />
    <rect x="3" y="17" width="4" height="4" fill="currentColor" />
  </svg>
);

export const SkewIcon = ({ size = 15, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <polygon points="7 4 21 4 17 20 3 20" />
  </svg>
);

export const DistortIcon = ({ size = 15, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <polygon points="5 3 20 6 18 21 3 17" />
  </svg>
);

export const PerspectiveIcon = ({ size = 15, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <polygon points="7 4 17 4 21 20 3 20" />
  </svg>
);

export const WarpIcon = ({ size = 15, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M4 4c5 3 11 3 16 0v16c-5-3-11-3-16 0V4z" />
    <line x1="12" y1="5.5" x2="12" y2="18.5" />
    <line x1="4" y1="12" x2="20" y2="12" />
  </svg>
);

export const SmartObjectIcon = ({ size = 15, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <rect x="3" y="3" width="18" height="18" rx="2" />
    <rect x="13" y="13" width="7" height="7" rx="1" fill="currentColor" fillOpacity="0.25" stroke="currentColor" />
  </svg>
);

export const RasterizeIcon = ({ size = 15, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M4 4h4v4H4zM10 4h4v4h-4zM16 4h4v4h-4zM4 10h4v4H4zM10 10h4v4h-4zM16 10h4v4h-4zM4 16h4v4H4zM10 16h4v4h-4zM16 16h4v4h-4z" />
  </svg>
);

export function CanvasContextMenu({
  isOpen,
  x,
  y,
  layer,
  onClose,
  onSelectTransformMode,
  onRotate180,
  onRotate90CW,
  onRotate90CCW,
  onFlipHorizontal,
  onFlipVertical,
  onDuplicate,
  onDelete,
  onConvertToSmartObject,
  onRasterize,
  onOpenBlendingOptions,
  onGroupSelected,
  onUngroup,
}) {
  const [activeSubmenu, setActiveSubmenu] = useState(null);
  const menuRef = useRef(null);
  const [menuPos, setMenuPos] = useState({ top: y, left: x, flipSubmenu: false });

  // Viewport bounding
  useEffect(() => {
    if (!isOpen) {
      setActiveSubmenu(null);
      return;
    }

    const pad = 12;
    const menuW = 225;
    const menuH = 430;
    const subW = 190;

    let posX = Math.max(pad, Math.min(x, window.innerWidth - menuW - pad));
    let posY = Math.max(pad, Math.min(y, window.innerHeight - menuH - pad));

    const flipSub = posX + menuW + subW > window.innerWidth - pad;

    setMenuPos({ top: posY, left: posX, flipSubmenu: flipSub });
  }, [isOpen, x, y]);

  // Close on Escape or click outside
  useEffect(() => {
    if (!isOpen) return;

    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleAction = (callback) => {
    onClose();
    callback?.();
  };

  return (
    <div
      className={styles.contextMenuBackdrop}
      onClick={onClose}
      onContextMenu={(e) => {
        e.preventDefault();
        onClose();
      }}
      data-testid="canvas-context-menu"
    >
      <div
        ref={menuRef}
        className={styles.contextMenuCard}
        style={{ top: menuPos.top, left: menuPos.left }}
        onClick={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.preventDefault()}
        data-testid="context-menu-card"
      >
        {/* 1. Transform > (Submenu: Free Transform, Scale, Rotate, Skew, Distort, Perspective, Warp) */}
        <div
          className={`${styles.menuItem} ${activeSubmenu === 'transform' ? styles.menuItemActive : ''}`}
          onMouseEnter={() => setActiveSubmenu('transform')}
          onMouseOver={() => setActiveSubmenu('transform')}
          onClick={() => setActiveSubmenu((prev) => (prev === 'transform' ? null : 'transform'))}
          data-testid="ctx-menu-transform"
        >
          <div className={styles.itemLeft}>
            <span className={styles.itemIcon}>
              <TransformIcon size={15} />
            </span>
            <span className={styles.itemLabel}>Transform</span>
          </div>
          <div className={styles.itemRight}>
            <ChevronRight size={14} className={styles.chevronIcon} />
          </div>

          {/* Transform Submenu */}
          {activeSubmenu === 'transform' && (
            <div
              className={`${styles.submenuCard} ${menuPos.flipSubmenu ? styles.submenuLeft : styles.submenuRight}`}
              data-testid="ctx-submenu-transform"
            >
              <div
                className={styles.menuItem}
                onClick={() => handleAction(() => onSelectTransformMode?.('free'))}
                data-testid="ctx-item-free-transform"
              >
                <div className={styles.itemLeft}>
                  <span className={styles.itemLabel}>Free Transform</span>
                </div>
                <div className={styles.itemRight}>
                  <span className={styles.shortcutBadge}>Ctrl+T</span>
                </div>
              </div>

              <div
                className={styles.menuItem}
                onClick={() => handleAction(() => onSelectTransformMode?.('scale'))}
                data-testid="ctx-item-scale"
              >
                <div className={styles.itemLeft}>
                  <span className={styles.itemLabel}>Scale</span>
                </div>
              </div>

              <div
                className={styles.menuItem}
                onClick={() => handleAction(() => onSelectTransformMode?.('rotate'))}
                data-testid="ctx-item-rotate"
              >
                <div className={styles.itemLeft}>
                  <span className={styles.itemLabel}>Rotate</span>
                </div>
              </div>

              <div
                className={styles.menuItem}
                onClick={() => handleAction(() => onSelectTransformMode?.('skew'))}
                data-testid="ctx-item-skew"
              >
                <div className={styles.itemLeft}>
                  <span className={styles.itemLabel}>Skew</span>
                </div>
              </div>

              <div
                className={styles.menuItem}
                onClick={() => handleAction(() => onSelectTransformMode?.('distort'))}
                data-testid="ctx-item-distort"
              >
                <div className={styles.itemLeft}>
                  <span className={styles.itemLabel}>Distort</span>
                </div>
              </div>

              <div
                className={styles.menuItem}
                onClick={() => handleAction(() => onSelectTransformMode?.('perspective'))}
                data-testid="ctx-item-perspective"
              >
                <div className={styles.itemLeft}>
                  <span className={styles.itemLabel}>Perspective</span>
                </div>
              </div>

              <div
                className={styles.menuItem}
                onClick={() => handleAction(() => onSelectTransformMode?.('warp'))}
                data-testid="ctx-item-warp"
              >
                <div className={styles.itemLeft}>
                  <span className={styles.itemLabel}>Warp</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 2. Direct Skew */}
        <div
          className={styles.menuItem}
          onMouseEnter={() => setActiveSubmenu(null)}
          onClick={() => handleAction(() => onSelectTransformMode?.('skew'))}
          data-testid="ctx-quick-skew"
        >
          <div className={styles.itemLeft}>
            <span className={styles.itemIcon}>
              <SkewIcon size={15} />
            </span>
            <span className={styles.itemLabel}>Skew</span>
          </div>
        </div>

        {/* 3. Direct Distort */}
        <div
          className={styles.menuItem}
          onMouseEnter={() => setActiveSubmenu(null)}
          onClick={() => handleAction(() => onSelectTransformMode?.('distort'))}
          data-testid="ctx-quick-distort"
        >
          <div className={styles.itemLeft}>
            <span className={styles.itemIcon}>
              <DistortIcon size={15} />
            </span>
            <span className={styles.itemLabel}>Distort</span>
          </div>
        </div>

        {/* 4. Direct Perspective */}
        <div
          className={styles.menuItem}
          onMouseEnter={() => setActiveSubmenu(null)}
          onClick={() => handleAction(() => onSelectTransformMode?.('perspective'))}
          data-testid="ctx-quick-perspective"
        >
          <div className={styles.itemLeft}>
            <span className={styles.itemIcon}>
              <PerspectiveIcon size={15} />
            </span>
            <span className={styles.itemLabel}>Perspective</span>
          </div>
        </div>

        {/* 5. Direct Warp */}
        <div
          className={styles.menuItem}
          onMouseEnter={() => setActiveSubmenu(null)}
          onClick={() => handleAction(() => onSelectTransformMode?.('warp'))}
          data-testid="ctx-quick-warp"
        >
          <div className={styles.itemLeft}>
            <span className={styles.itemIcon}>
              <WarpIcon size={15} />
            </span>
            <span className={styles.itemLabel}>Warp</span>
          </div>
        </div>

        <div className={styles.menuDivider} />

        {/* 6. Rotate > (Submenu: 180°, 90° CW, 90° CCW) */}
        <div
          className={`${styles.menuItem} ${activeSubmenu === 'rotate' ? styles.menuItemActive : ''}`}
          onMouseEnter={() => setActiveSubmenu('rotate')}
          onMouseOver={() => setActiveSubmenu('rotate')}
          onClick={() => setActiveSubmenu((prev) => (prev === 'rotate' ? null : 'rotate'))}
          data-testid="ctx-menu-rotate"
        >
          <div className={styles.itemLeft}>
            <span className={styles.itemIcon}>
              <RotateCw size={15} />
            </span>
            <span className={styles.itemLabel}>Rotate</span>
          </div>
          <div className={styles.itemRight}>
            <ChevronRight size={14} className={styles.chevronIcon} />
          </div>

          {activeSubmenu === 'rotate' && (
            <div
              className={`${styles.submenuCard} ${menuPos.flipSubmenu ? styles.submenuLeft : styles.submenuRight}`}
              data-testid="ctx-submenu-rotate"
            >
              <div
                className={styles.menuItem}
                onClick={() => handleAction(onRotate180)}
                data-testid="ctx-item-rotate-180"
              >
                <span className={styles.itemLabel}>180°</span>
              </div>
              <div
                className={styles.menuItem}
                onClick={() => handleAction(onRotate90CW)}
                data-testid="ctx-item-rotate-90-cw"
              >
                <span className={styles.itemLabel}>90° Clockwise</span>
              </div>
              <div
                className={styles.menuItem}
                onClick={() => handleAction(onRotate90CCW)}
                data-testid="ctx-item-rotate-90-ccw"
              >
                <span className={styles.itemLabel}>90° Counter Clockwise</span>
              </div>
            </div>
          )}
        </div>

        {/* 7. Flip > (Submenu: Flip Horizontal, Flip Vertical) */}
        <div
          className={`${styles.menuItem} ${activeSubmenu === 'flip' ? styles.menuItemActive : ''}`}
          onMouseEnter={() => setActiveSubmenu('flip')}
          onMouseOver={() => setActiveSubmenu('flip')}
          onClick={() => setActiveSubmenu((prev) => (prev === 'flip' ? null : 'flip'))}
          data-testid="ctx-menu-flip"
        >
          <div className={styles.itemLeft}>
            <span className={styles.itemIcon}>
              <FlipHorizontal size={15} />
            </span>
            <span className={styles.itemLabel}>Flip</span>
          </div>
          <div className={styles.itemRight}>
            <ChevronRight size={14} className={styles.chevronIcon} />
          </div>

          {activeSubmenu === 'flip' && (
            <div
              className={`${styles.submenuCard} ${menuPos.flipSubmenu ? styles.submenuLeft : styles.submenuRight}`}
              data-testid="ctx-submenu-flip"
            >
              <div
                className={styles.menuItem}
                onClick={() => handleAction(onFlipHorizontal)}
                data-testid="ctx-item-flip-h"
              >
                <span className={styles.itemLabel}>Flip Horizontal</span>
              </div>
              <div
                className={styles.menuItem}
                onClick={() => handleAction(onFlipVertical)}
                data-testid="ctx-item-flip-v"
              >
                <span className={styles.itemLabel}>Flip Vertical</span>
              </div>
            </div>
          )}
        </div>

        <div className={styles.menuDivider} />

        {/* 8. Duplicate */}
        <div
          className={styles.menuItem}
          onMouseEnter={() => setActiveSubmenu(null)}
          onClick={() => handleAction(onDuplicate)}
          data-testid="ctx-item-duplicate"
        >
          <div className={styles.itemLeft}>
            <span className={styles.itemIcon}>
              <Copy size={15} />
            </span>
            <span className={styles.itemLabel}>Duplicate</span>
          </div>
          <div className={styles.itemRight}>
            <span className={styles.shortcutBadge}>Ctrl+D</span>
          </div>
        </div>

        {/* Group Selected Layers */}
        {onGroupSelected && (
          <div
            className={styles.menuItem}
            onMouseEnter={() => setActiveSubmenu(null)}
            onClick={() => handleAction(onGroupSelected)}
            data-testid="ctx-item-group-layers"
          >
            <div className={styles.itemLeft}>
              <span className={styles.itemIcon}>
                <Folder size={15} />
              </span>
              <span className={styles.itemLabel}>Group Layers</span>
            </div>
            <div className={styles.itemRight}>
              <span className={styles.shortcutBadge}>Ctrl+G</span>
            </div>
          </div>
        )}

        {/* Ungroup Layers */}
        {onUngroup && (
          <div
            className={styles.menuItem}
            onMouseEnter={() => setActiveSubmenu(null)}
            onClick={() => handleAction(onUngroup)}
            data-testid="ctx-item-ungroup-layers"
          >
            <div className={styles.itemLeft}>
              <span className={styles.itemIcon}>
                <FolderMinus size={15} />
              </span>
              <span className={styles.itemLabel}>Ungroup Layers</span>
            </div>
            <div className={styles.itemRight}>
              <span className={styles.shortcutBadge}>Ctrl+Shift+G</span>
            </div>
          </div>
        )}

        {/* 9. Delete */}
        <div
          className={styles.menuItem}
          onMouseEnter={() => setActiveSubmenu(null)}
          onClick={() => handleAction(onDelete)}
          data-testid="ctx-item-delete"
        >
          <div className={styles.itemLeft}>
            <span className={styles.itemIcon}>
              <Trash2 size={15} />
            </span>
            <span className={styles.itemLabel}>Delete</span>
          </div>
          <div className={styles.itemRight}>
            <span className={styles.shortcutBadge}>Del</span>
          </div>
        </div>

        <div className={styles.menuDivider} />

        {/* 10. Convert to Smart Object */}
        <div
          className={styles.menuItem}
          onMouseEnter={() => setActiveSubmenu(null)}
          onClick={() => handleAction(onConvertToSmartObject)}
          data-testid="ctx-item-smart-object"
        >
          <div className={styles.itemLeft}>
            <span className={styles.itemIcon}>
              <SmartObjectIcon size={15} />
            </span>
            <span className={styles.itemLabel}>Convert to Smart Object</span>
          </div>
        </div>

        {/* 11. Rasterize Layer */}
        <div
          className={styles.menuItem}
          onMouseEnter={() => setActiveSubmenu(null)}
          onClick={() => handleAction(onRasterize)}
          data-testid="ctx-item-rasterize"
        >
          <div className={styles.itemLeft}>
            <span className={styles.itemIcon}>
              <RasterizeIcon size={15} />
            </span>
            <span className={styles.itemLabel}>Rasterize Layer</span>
          </div>
        </div>

        {/* 12. Blending Options... */}
        <div
          className={styles.menuItem}
          onMouseEnter={() => setActiveSubmenu(null)}
          onClick={() => handleAction(onOpenBlendingOptions)}
          data-testid="ctx-item-blending-options"
        >
          <div className={styles.itemLeft}>
            <span className={styles.itemIcon}>
              <Sliders size={15} />
            </span>
            <span className={styles.itemLabel}>Blending Options...</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default CanvasContextMenu;
