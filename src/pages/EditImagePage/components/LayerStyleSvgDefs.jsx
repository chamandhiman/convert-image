import React from 'react';
import { getPatternDataUrl } from '../utils/layerEffectsCompositor';

/**
 * Renders per-layer SVG <filter> definitions so Photoshop-style layer effects
 * (Drop Shadow, Outer Glow, Stroke, Inner Shadow, Inner Glow, Bevel & Emboss, Satin, Pattern Overlay)
 * follow the exact alpha silhouette of text glyphs, vector shapes, and raster cutouts.
 */
export function hasSvgLayerEffects(styles) {
  if (!styles) return false;
  return Boolean(
    styles.dropShadow?.enabled ||
      styles.outerGlow?.enabled ||
      styles.stroke?.enabled ||
      styles.innerShadow?.enabled ||
      styles.innerGlow?.enabled ||
      styles.bevelEmboss?.enabled ||
      styles.satin?.enabled ||
      styles.patternOverlay?.enabled
  );
}

function isLayerHiddenWithAncestors(layer, allLayers) {
  if (!layer || layer.hidden) return true;
  let cur = layer;
  while (cur && cur.parentId) {
    const parent = allLayers.find((l) => l.id === cur.parentId);
    if (!parent) break;
    if (parent.hidden) return true;
    cur = parent;
  }
  return false;
}

export function LayerStyleSvgDefs({ layers = [] }) {
  const styledLayers = (layers || []).filter((l) => !isLayerHiddenWithAncestors(l, layers) && hasSvgLayerEffects(l.styles));
  if (styledLayers.length === 0) return null;

  return (
    <svg
      width="0"
      height="0"
      style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden', pointerEvents: 'none' }}
      aria-hidden="true"
    >
      <defs>
        {styledLayers.map((layer) => {
          const st = layer.styles || {};
          const filterId = `layer-fx-${layer.id}`;
          let cur = 'SourceGraphic';

          const nodes = [];
          let needInvAlpha = false;

          const ensureInvAlpha = () => {
            if (needInvAlpha) return;
            needInvAlpha = true;
            nodes.push(
              <feComponentTransfer key="inv-alpha" in="SourceAlpha" result="invAlpha">
                <feFuncA type="table" tableValues="1 0" />
              </feComponentTransfer>
            );
          };

          // 0. Pattern Overlay (tiled inside SourceAlpha)
          if (st.patternOverlay?.enabled) {
            const po = st.patternOverlay;
            const tileSize = Math.max(4, Math.round(16 * ((po.scale ?? 100) / 100)));
            const patUrl = getPatternDataUrl(po.pattern, po.scale, '#000000');
            const poOp = Math.max(0, Math.min(1, (po.opacity ?? 75) / 100));
            const rawMode = (po.blendMode || 'overlay').toLowerCase();
            const svgBlend = ['normal', 'multiply', 'screen', 'darken', 'lighten', 'overlay'].includes(rawMode)
              ? rawMode
              : 'normal';

            nodes.push(
              <feImage key="po-img" href={patUrl} x="0" y="0" width={tileSize} height={tileSize} result="poTile" />,
              <feTile key="po-tile" in="poTile" result="poFull" />,
              <feComponentTransfer key="po-alpha" in="poFull" result="poAlpha">
                <feFuncA type="linear" slope={poOp} />
              </feComponentTransfer>,
              <feComposite key="po-in" in="poAlpha" in2="SourceAlpha" operator="in" result="poClipped" />,
              <feBlend key="po-blend" mode={svgBlend} in="poClipped" in2={cur} result="afterPO" />
            );
            cur = 'afterPO';
          }

          // 1. Inner Shadow (strictly inside SourceAlpha)
          if (st.innerShadow?.enabled) {
            ensureInvAlpha();
            const is = st.innerShadow;
            const rad = ((is.angle ?? 90) * Math.PI) / 180;
            const dist = is.distance ?? 5;
            const dx = Math.round(Math.cos(rad) * dist);
            const dy = Math.round(Math.sin(rad) * dist);
            const std = Math.max(0.5, (is.blur ?? 8) / 2);
            const op = Math.max(0, Math.min(1, (is.opacity ?? 50) / 100));

            nodes.push(
              <feOffset key="is-off" in="invAlpha" dx={dx} dy={dy} result="isOff" />,
              <feGaussianBlur key="is-blur" in="isOff" stdDeviation={std} result="isBlur" />,
              <feFlood key="is-flood" floodColor={is.color || '#000000'} floodOpacity={op} result="isFlood" />,
              <feComposite key="is-in1" in="isFlood" in2="isBlur" operator="in" result="isRaw" />,
              <feComposite key="is-in2" in="isRaw" in2="SourceAlpha" operator="in" result="isClipped" />,
              <feMerge key="is-merge" result="afterIS">
                <feMergeNode in={cur} />
                <feMergeNode in="isClipped" />
              </feMerge>
            );
            cur = 'afterIS';
          }

          // 2. Inner Glow (strictly inside SourceAlpha)
          if (st.innerGlow?.enabled) {
            ensureInvAlpha();
            const ig = st.innerGlow;
            const std = Math.max(0.5, (ig.blur ?? 10) / 2);
            const op = Math.max(0, Math.min(1, (ig.opacity ?? 60) / 100));

            nodes.push(
              <feGaussianBlur key="ig-blur" in="invAlpha" stdDeviation={std} result="igBlur" />,
              <feFlood key="ig-flood" floodColor={ig.color || '#ffffff'} floodOpacity={op} result="igFlood" />,
              <feComposite key="ig-in1" in="igFlood" in2="igBlur" operator="in" result="igRaw" />,
              <feComposite key="ig-in2" in="igRaw" in2="SourceAlpha" operator="in" result="igClipped" />,
              <feMerge key="ig-merge" result="afterIG">
                <feMergeNode in={cur} />
                <feMergeNode in="igClipped" />
              </feMerge>
            );
            cur = 'afterIG';
          }

          // 3. Satin (silky internal wave inside SourceAlpha)
          if (st.satin?.enabled) {
            const sat = st.satin;
            const rad = ((sat.angle ?? 45) * Math.PI) / 180;
            const dist = sat.distance ?? 10;
            const dx = Math.round(Math.cos(rad) * dist);
            const dy = Math.round(Math.sin(rad) * dist);
            const std = Math.max(0.5, (sat.size ?? 14) / 2);
            const op = Math.max(0, Math.min(1, (sat.opacity ?? 50) / 100));

            nodes.push(
              <feOffset key="sat-a" in="SourceAlpha" dx={dx} dy={dy} result="satA" />,
              <feOffset key="sat-b" in="SourceAlpha" dx={-dx} dy={-dy} result="satB" />,
              <feComposite key="sat-xor" in="satA" in2="satB" operator="xor" result="satXor" />,
              <feGaussianBlur key="sat-blur" in="satXor" stdDeviation={std} result="satBlur" />,
              <feFlood key="sat-flood" floodColor={sat.color || '#000000'} floodOpacity={op} result="satFlood" />,
              <feComposite key="sat-in1" in="satFlood" in2="satBlur" operator="in" result="satRaw" />,
              <feComposite key="sat-in2" in="satRaw" in2="SourceAlpha" operator="in" result="satClipped" />,
              <feMerge key="sat-merge" result="afterSat">
                <feMergeNode in={cur} />
                <feMergeNode in="satClipped" />
              </feMerge>
            );
            cur = 'afterSat';
          }

          // 4. Bevel & Emboss (3D lighting highlight + shadow along contour)
          if (st.bevelEmboss?.enabled) {
            const be = st.bevelEmboss;
            const size = Math.max(1, be.size ?? 5);
            const std = Math.max(0.8, size / 2);
            const depthRatio = Math.min(2, Math.max(0.2, (be.depth ?? 100) / 100));
            const angle = be.angle ?? 120;
            const oppAngle = (angle + 180) % 360;
            const isOuter = be.style === 'outer-bevel';
            const clipOp = isOuter ? 'out' : 'in';

            nodes.push(
              <feGaussianBlur key="be-blur" in="SourceAlpha" stdDeviation={std} result="beBlur" />,
              <feSpecularLighting
                key="be-hi-light"
                in="beBlur"
                surfaceScale={depthRatio * 4}
                specularConstant="0.9"
                specularExponent="16"
                lightingColor="#ffffff"
                result="beHiRaw"
              >
                <feDistantLight azimuth={angle} elevation={42} />
              </feSpecularLighting>,
              <feComposite key="be-hi-clip" in="beHiRaw" in2="SourceAlpha" operator={clipOp} result="beHi" />,
              <feSpecularLighting
                key="be-sh-light"
                in="beBlur"
                surfaceScale={depthRatio * 4}
                specularConstant="0.85"
                specularExponent="14"
                lightingColor="#ffffff"
                result="beShRaw"
              >
                <feDistantLight azimuth={oppAngle} elevation={42} />
              </feSpecularLighting>,
              <feColorMatrix
                key="be-sh-dark"
                in="beShRaw"
                type="matrix"
                values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0.7 0 0 0 0"
                result="beShDark"
              />,
              <feComposite key="be-sh-clip" in="beShDark" in2="SourceAlpha" operator={clipOp} result="beSh" />,
              <feMerge key="be-merge" result="afterBevel">
                <feMergeNode in={cur} />
                <feMergeNode in="beSh" />
                <feMergeNode in="beHi" />
              </feMerge>
            );
            cur = 'afterBevel';
          }

          // 5. Stroke (smooth morphological dilation instead of blocky 4-corner drop-shadow)
          if (st.stroke?.enabled) {
            const strk = st.stroke;
            const sz = Math.min(24, Math.max(1, strk.size ?? 3));
            const op = Math.max(0, Math.min(1, (strk.opacity ?? 100) / 100));

            nodes.push(
              <feMorphology key="st-dilate" in="SourceAlpha" operator="dilate" radius={sz} result="stDilate" />,
              <feFlood key="st-flood" floodColor={strk.color || '#000000'} floodOpacity={op} result="stFlood" />,
              <feComposite key="st-in" in="stFlood" in2="stDilate" operator="in" result="stOutline" />,
              <feMerge key="st-merge" result="afterStroke">
                <feMergeNode in="stOutline" />
                <feMergeNode in={cur} />
              </feMerge>
            );
            cur = 'afterStroke';
          }

          // 6. Outer Glow (behind layer & stroke)
          if (st.outerGlow?.enabled) {
            const og = st.outerGlow;
            const std = Math.max(0.5, (og.blur ?? 15) / 2);
            const op = Math.max(0, Math.min(1, (og.opacity ?? 75) / 100));

            nodes.push(
              <feGaussianBlur key="og-blur" in="SourceAlpha" stdDeviation={std} result="ogBlur" />,
              <feFlood key="og-flood" floodColor={og.color || '#ffd700'} floodOpacity={op} result="ogFlood" />,
              <feComposite key="og-in" in="ogFlood" in2="ogBlur" operator="in" result="ogGlow" />,
              <feMerge key="og-merge" result="afterOG">
                <feMergeNode in="ogGlow" />
                <feMergeNode in={cur} />
              </feMerge>
            );
            cur = 'afterOG';
          }

          // 7. Drop Shadow (behind everything)
          if (st.dropShadow?.enabled) {
            const ds = st.dropShadow;
            const rad = ((ds.angle ?? 90) * Math.PI) / 180;
            const dist = ds.distance ?? 5;
            const dx = Math.round(Math.cos(rad) * dist);
            const dy = Math.round(Math.sin(rad) * dist);
            const std = Math.max(0, (ds.blur ?? 10) / 2);
            const op = Math.max(0, Math.min(1, (ds.opacity ?? 75) / 100));

            nodes.push(
              <feOffset key="ds-off" in="SourceAlpha" dx={dx} dy={dy} result="dsOff" />,
              <feGaussianBlur key="ds-blur" in="dsOff" stdDeviation={std} result="dsBlur" />,
              <feFlood key="ds-flood" floodColor={ds.color || '#000000'} floodOpacity={op} result="dsFlood" />,
              <feComposite key="ds-in" in="dsFlood" in2="dsBlur" operator="in" result="dsShadow" />,
              <feMerge key="ds-merge" result="afterDS">
                <feMergeNode in="dsShadow" />
                <feMergeNode in={cur} />
              </feMerge>
            );
            cur = 'afterDS';
          }

          return (
            <filter
              key={filterId}
              id={filterId}
              x="-35%"
              y="-35%"
              width="170%"
              height="170%"
              colorInterpolationFilters="sRGB"
            >
              {nodes}
            </filter>
          );
        })}
      </defs>
    </svg>
  );
}

export default LayerStyleSvgDefs;
