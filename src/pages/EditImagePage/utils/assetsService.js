/**
 * Assets Library Service
 *
 * Unified data & caching layer for:
 * - Unsplash Photos (via backend /api/unsplash/* proxy)
 * - Iconify Open-Source Icons (https://api.iconify.design)
 * - Editable Vector Shapes
 * - Searchable SVG Vector Illustrations
 * - Local persistence for Favorites, Recently Used, and Last Selected Category
 */

const STORAGE_KEY = 'image_convert_assets_state_v1';

// ---------------------------------------------------------------------------
// 1. LOCAL PERSISTENCE (Favorites, Recently Used, Last Category)
// ---------------------------------------------------------------------------
const DEFAULT_PERSISTED_STATE = {
  lastCategory: 'photos',
  favorites: [],
  recentAssets: [],
  recentFonts: [],
};

export function loadAssetsPersistedState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PERSISTED_STATE };
    const parsed = JSON.parse(raw);
    return {
      lastCategory: parsed.lastCategory || 'photos',
      favorites: Array.isArray(parsed.favorites) ? parsed.favorites : [],
      recentAssets: Array.isArray(parsed.recentAssets) ? parsed.recentAssets : [],
      recentFonts: Array.isArray(parsed.recentFonts) ? parsed.recentFonts : [],
    };
  } catch {
    return { ...DEFAULT_PERSISTED_STATE };
  }
}

export function saveAssetsPersistedState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota errors
  }
}

export function getLastAssetsCategory() {
  return loadAssetsPersistedState().lastCategory || 'photos';
}

export function setLastAssetsCategory(category) {
  const state = loadAssetsPersistedState();
  state.lastCategory = category;
  saveAssetsPersistedState(state);
}

export function getFavoriteAssets() {
  return loadAssetsPersistedState().favorites;
}

export function isAssetFavorited(assetKey) {
  return loadAssetsPersistedState().favorites.some((item) => item.key === assetKey);
}

export function toggleFavoriteAsset(asset) {
  if (!asset || !asset.key) return [];
  const state = loadAssetsPersistedState();
  const exists = state.favorites.some((f) => f.key === asset.key);
  if (exists) {
    state.favorites = state.favorites.filter((f) => f.key !== asset.key);
  } else {
    state.favorites = [{ ...asset, favoritedAt: Date.now() }, ...state.favorites].slice(0, 60);
  }
  saveAssetsPersistedState(state);
  return state.favorites;
}

export function getRecentAssets() {
  return loadAssetsPersistedState().recentAssets;
}

export function recordRecentAsset(asset) {
  if (!asset || !asset.key) return [];
  const state = loadAssetsPersistedState();
  const filtered = state.recentAssets.filter((r) => r.key !== asset.key);
  state.recentAssets = [{ ...asset, usedAt: Date.now() }, ...filtered].slice(0, 40);
  saveAssetsPersistedState(state);
  return state.recentAssets;
}

export function getRecentFonts() {
  return loadAssetsPersistedState().recentFonts;
}

export function recordRecentFont(fontName) {
  if (!fontName) return [];
  const state = loadAssetsPersistedState();
  const filtered = state.recentFonts.filter((f) => f !== fontName);
  state.recentFonts = [fontName, ...filtered].slice(0, 20);
  saveAssetsPersistedState(state);
  return state.recentFonts;
}

// ---------------------------------------------------------------------------
// 2. UNSPLASH PHOTOS API (via backend proxy)
// ---------------------------------------------------------------------------
export const PHOTO_CATEGORIES = [
  { id: 'all', label: 'All Photos', query: '' },
  { id: 'nature', label: 'Nature', query: 'nature' },
  { id: 'people', label: 'People', query: 'people portrait' },
  { id: 'technology', label: 'Technology', query: 'technology' },
  { id: 'business', label: 'Business', query: 'business office' },
  { id: 'food', label: 'Food & Drink', query: 'food drink' },
  { id: 'travel', label: 'Travel', query: 'travel landscape' },
  { id: 'architecture', label: 'Architecture', query: 'architecture building' },
  { id: 'backgrounds', label: 'Backgrounds', query: 'minimal background gradient' },
  { id: 'textures', label: 'Textures', query: 'texture pattern' },
];

const unsplashCache = new Map();

export async function fetchUnsplashPhotos({
  query = '',
  categoryQuery = '',
  orientation = '',
  page = 1,
  perPage = 24,
  orderBy = 'popular',
  signal,
} = {}) {
  const effectiveQuery = [query.trim(), categoryQuery.trim()].filter(Boolean).join(' ').trim();
  const cacheKey = `${effectiveQuery}|${orientation}|${page}|${perPage}|${orderBy}`;
  if (unsplashCache.has(cacheKey)) {
    return unsplashCache.get(cacheKey);
  }

  let url;
  if (effectiveQuery) {
    const params = new URLSearchParams({
      query: effectiveQuery,
      page: String(page),
      per_page: String(perPage),
    });
    if (orientation) params.set('orientation', orientation);
    url = `/api/unsplash/search?${params.toString()}`;
  } else {
    const params = new URLSearchParams({
      page: String(page),
      per_page: String(perPage),
      order_by: orderBy,
    });
    url = `/api/unsplash/photos?${params.toString()}`;
  }

  let res;
  try {
    res = await fetch(url, { signal });
  } catch (networkErr) {
    if (networkErr?.name === 'AbortError') throw networkErr;
    const err = new Error('Unable to reach /api/unsplash. Start the backend API server (npm run dev:server) and ensure UNSPLASH_ACCESS_KEY is configured in server/.env.');
    err.code = 'UNSPLASH_NETWORK_ERROR';
    throw err;
  }
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    const fallbackMsg =
      res.status === 503
        ? 'UNSPLASH_ACCESS_KEY is not configured in server/.env.'
        : res.status === 502 || res.status === 504 || res.status === 404
          ? 'Unsplash API proxy unavailable. Ensure npm run dev:server is running and UNSPLASH_ACCESS_KEY is set in server/.env.'
          : `Unsplash error (${res.status})`;
    const err = new Error(data.error || fallbackMsg);
    err.code = data.code || (res.status === 503 ? 'UNSPLASH_NOT_CONFIGURED' : 'UNSPLASH_ERROR');
    throw err;
  }

  const normalized = {
    results: (data.results || []).map((p) => ({
      ...p,
      key: `photo:${p.id}`,
      assetType: 'photo',
      title: p.alt || 'Unsplash Photo',
    })),
    page: data.page || page,
    totalPages: data.totalPages || 1,
    total: data.total || (data.results ? data.results.length : 0),
  };

  unsplashCache.set(cacheKey, normalized);
  return normalized;
}

export async function triggerUnsplashDownload(downloadLocation) {
  if (!downloadLocation) return;
  try {
    await fetch('/api/unsplash/download', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ downloadLocation }),
    });
  } catch {
    // Non-blocking tracking call
  }
}

// ---------------------------------------------------------------------------
// 3. ICONIFY OPEN-SOURCE ICON LIBRARY
// ---------------------------------------------------------------------------
export const ICONIFY_COLLECTIONS = [
  { prefix: 'all', name: 'All Collections' },
  { prefix: 'material-symbols', name: 'Material Symbols' },
  { prefix: 'mdi', name: 'Material Design Icons' },
  { prefix: 'fa6-solid', name: 'Font Awesome Solid' },
  { prefix: 'fa6-regular', name: 'Font Awesome Regular' },
  { prefix: 'tabler', name: 'Tabler Icons' },
  { prefix: 'lucide', name: 'Lucide' },
  { prefix: 'ph', name: 'Phosphor' },
  { prefix: 'bi', name: 'Bootstrap Icons' },
  { prefix: 'heroicons', name: 'Heroicons' },
  { prefix: 'fluent', name: 'Fluent UI' },
  { prefix: 'ri', name: 'Remix Icons' },
];

export const ICON_CATEGORIES = [
  { id: 'popular', label: 'Popular', query: 'arrow' },
  { id: 'ui', label: 'UI & Navigation', query: 'menu' },
  { id: 'social', label: 'Social & Media', query: 'share' },
  { id: 'business', label: 'Business', query: 'chart' },
  { id: 'commerce', label: 'Commerce', query: 'cart' },
  { id: 'communication', label: 'Communication', query: 'mail' },
  { id: 'devices', label: 'Devices', query: 'laptop' },
  { id: 'weather', label: 'Weather & Nature', query: 'sun' },
];

const iconSearchCache = new Map();
const iconSvgCache = new Map();

export async function searchIconifyIcons({
  query = '',
  collection = 'all',
  styleVariant = 'all',
  limit = 64,
  start = 0,
  signal,
} = {}) {
  let effectiveQuery = (query || '').trim();
  if (styleVariant === 'outline' && effectiveQuery && !effectiveQuery.includes('outline')) {
    effectiveQuery = `${effectiveQuery} outline`;
  } else if (styleVariant === 'solid' && effectiveQuery && !effectiveQuery.includes('solid')) {
    effectiveQuery = `${effectiveQuery} solid`;
  }

  const cacheKey = `${effectiveQuery}|${collection}|${styleVariant}|${limit}|${start}`;
  if (iconSearchCache.has(cacheKey)) {
    return iconSearchCache.get(cacheKey);
  }

  let icons = [];
  let total = 0;

  if (effectiveQuery) {
    const params = new URLSearchParams({
      query: effectiveQuery,
      limit: String(limit),
      start: String(start),
    });
    if (collection && collection !== 'all') {
      params.set('prefix', collection);
    }
    const res = await fetch(`https://api.iconify.design/search?${params.toString()}`, { signal });
    if (!res.ok) throw new Error(`Iconify search failed (${res.status})`);
    const data = await res.json();
    icons = data.icons || [];
    total = data.total || icons.length;
  } else {
    // Browse a collection on demand when query is empty
    const targetPrefix = collection && collection !== 'all' ? collection : 'material-symbols';
    const res = await fetch(`https://api.iconify.design/collection?prefix=${encodeURIComponent(targetPrefix)}`, { signal });
    if (!res.ok) throw new Error(`Iconify collection failed (${res.status})`);
    const data = await res.json();
    const collected = [];
    if (Array.isArray(data.uncategorized)) {
      collected.push(...data.uncategorized);
    }
    if (data.categories && typeof data.categories === 'object') {
      for (const catIcons of Object.values(data.categories)) {
        if (Array.isArray(catIcons)) collected.push(...catIcons);
      }
    }
    const uniqueNames = [...new Set(collected)];
    total = uniqueNames.length;
    icons = uniqueNames.slice(start, start + limit).map((n) => `${targetPrefix}:${n}`);
  }

  const normalized = {
    results: icons.map((fullId) => {
      const [prefix, name] = fullId.split(':');
      const colMeta = ICONIFY_COLLECTIONS.find((c) => c.prefix === prefix);
      return {
        key: `icon:${fullId}`,
        id: fullId,
        prefix,
        name,
        collectionName: colMeta?.name || prefix,
        assetType: 'icon',
        title: name.replace(/-/g, ' '),
        previewUrl: `https://api.iconify.design/${prefix}/${name}.svg`,
      };
    }),
    total,
  };

  iconSearchCache.set(cacheKey, normalized);
  return normalized;
}

/**
 * Parse an SVG string into a normalized viewBox + vector element list
 * so icons and illustrations render natively as editable vector layers in DOM & Canvas export.
 */
export function parseSvgStringToVectorElements(svgText) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgText, 'image/svg+xml');
  const svgEl = doc.querySelector('svg');
  if (!svgEl) {
    throw new Error('Invalid SVG markup');
  }

  let viewBox = svgEl.getAttribute('viewBox');
  if (!viewBox) {
    const w = parseFloat(svgEl.getAttribute('width') || '24') || 24;
    const h = parseFloat(svgEl.getAttribute('height') || '24') || 24;
    viewBox = `0 0 ${w} ${h}`;
  }

  const vbParts = viewBox.trim().split(/[\s,]+/).map(Number);
  const vbWidth = vbParts[2] > 0 ? vbParts[2] : 24;
  const vbHeight = vbParts[3] > 0 ? vbParts[3] : 24;

  const SUPPORTED_TAGS = new Set(['path', 'circle', 'rect', 'ellipse', 'polygon', 'polyline', 'line']);
  const elements = [];
  const distinctColors = new Set();

  const walk = (node, inheritedFill, inheritedStroke, inheritedStrokeWidth) => {
    for (const child of node.children || []) {
      const tag = child.tagName.toLowerCase();
      if (tag === 'defs' || tag === 'title' || tag === 'desc' || tag === 'metadata') continue;

      const fill = child.getAttribute('fill') ?? inheritedFill;
      const stroke = child.getAttribute('stroke') ?? inheritedStroke;
      const strokeWidth = child.getAttribute('stroke-width') ?? inheritedStrokeWidth;

      if (tag === 'g') {
        walk(child, fill, stroke, strokeWidth);
        continue;
      }

      if (!SUPPORTED_TAGS.has(tag)) continue;

      const attrs = {};
      const CAMEL_ATTR_MAP = {
        'stroke-width': 'strokeWidth',
        'stroke-linecap': 'strokeLinecap',
        'stroke-linejoin': 'strokeLinejoin',
        'stroke-dasharray': 'strokeDasharray',
        'stroke-dashoffset': 'strokeDashoffset',
        'stroke-opacity': 'strokeOpacity',
        'fill-rule': 'fillRule',
        'fill-opacity': 'fillOpacity',
        'clip-rule': 'clipRule',
      };
      for (const attr of child.attributes) {
        const key = CAMEL_ATTR_MAP[attr.name] || attr.name;
        attrs[key] = attr.value;
      }
      if (fill && !attrs.fill) attrs.fill = fill;
      if (stroke && !attrs.stroke) attrs.stroke = stroke;
      if (strokeWidth && !attrs.strokeWidth) attrs.strokeWidth = strokeWidth;

      if (attrs.fill && attrs.fill !== 'none' && attrs.fill !== 'currentColor') {
        distinctColors.add(attrs.fill.toLowerCase());
      }
      if (attrs.stroke && attrs.stroke !== 'none' && attrs.stroke !== 'currentColor') {
        distinctColors.add(attrs.stroke.toLowerCase());
      }

      elements.push({ tag, attrs });
    }
  };

  walk(
    svgEl,
    svgEl.getAttribute('fill') || null,
    svgEl.getAttribute('stroke') || null,
    svgEl.getAttribute('stroke-width') || null
  );

  const isMultiColor = distinctColors.size > 1;
  const singlePathData =
    elements.length === 1 && elements[0].tag === 'path' ? elements[0].attrs.d : null;

  return {
    viewBox,
    vbWidth,
    vbHeight,
    elements,
    isMultiColor,
    singlePathData,
  };
}

export async function fetchIconifySvgAsset(prefix, name, signal) {
  const fullId = `${prefix}:${name}`;
  if (iconSvgCache.has(fullId)) {
    return iconSvgCache.get(fullId);
  }

  let svgText = null;
  try {
    const jsonUrl = `https://api.iconify.design/${encodeURIComponent(prefix)}.json?icons=${encodeURIComponent(name)}`;
    const jsonRes = await fetch(jsonUrl, { signal });
    if (jsonRes.ok) {
      const data = await jsonRes.json();
      const iconEntry = data?.icons?.[name];
      if (iconEntry?.body) {
        const w = iconEntry.width || data.width || 24;
        const h = iconEntry.height || data.height || 24;
        svgText = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">${iconEntry.body}</svg>`;
      }
    }
  } catch {
    // Fall back to direct SVG endpoint below
  }

  if (!svgText) {
    const url = `https://api.iconify.design/${encodeURIComponent(prefix)}/${encodeURIComponent(name)}.svg`;
    const res = await fetch(url, { signal });
    if (!res.ok) {
      throw new Error(`Failed to load SVG for ${fullId} (${res.status})`);
    }
    svgText = await res.text();
  }

  const parsed = parseSvgStringToVectorElements(svgText);
  const result = {
    ...parsed,
    svgText,
    id: fullId,
    name,
    prefix,
  };
  iconSvgCache.set(fullId, result);
  return result;
}

// ---------------------------------------------------------------------------
// 4. REUSABLE EDITABLE SHAPES CATALOG
// ---------------------------------------------------------------------------
export const SHAPE_ASSETS = [
  { key: 'shape:rect', assetType: 'shape', shapeType: 'rect', name: 'Rectangle', keywords: ['box', 'square', 'rectangle', 'frame'] },
  { key: 'shape:rounded-rect', assetType: 'shape', shapeType: 'rounded-rect', name: 'Rounded Rectangle', keywords: ['rounded', 'card', 'button', 'pill'] },
  { key: 'shape:circle', assetType: 'shape', shapeType: 'circle', name: 'Circle', keywords: ['round', 'dot', 'avatar', 'circle'] },
  { key: 'shape:ellipse', assetType: 'shape', shapeType: 'ellipse', name: 'Ellipse', keywords: ['oval', 'ellipse'] },
  { key: 'shape:triangle', assetType: 'shape', shapeType: 'triangle', name: 'Triangle', keywords: ['pyramid', 'play', 'triangle'] },
  { key: 'shape:star', assetType: 'shape', shapeType: 'star', name: 'Star', keywords: ['rating', 'favorite', 'star', 'badge'] },
  { key: 'shape:polygon', assetType: 'shape', shapeType: 'polygon', name: 'Polygon (Hexagon)', keywords: ['hexagon', 'polygon', 'badge'] },
  { key: 'shape:arrow', assetType: 'shape', shapeType: 'arrow', name: 'Arrow', keywords: ['direction', 'pointer', 'arrow'] },
  { key: 'shape:line', assetType: 'shape', shapeType: 'line', name: 'Line', keywords: ['divider', 'separator', 'line'] },
  { key: 'shape:speech-bubble', assetType: 'shape', shapeType: 'speech-bubble', name: 'Speech Bubble', keywords: ['chat', 'quote', 'callout', 'dialog', 'bubble'] },
  { key: 'shape:custom-shape', assetType: 'shape', shapeType: 'custom-shape', name: 'Heart', keywords: ['love', 'like', 'heart'] },
  { key: 'shape:diamond', assetType: 'shape', shapeType: 'diamond', name: 'Diamond', keywords: ['rhombus', 'gem', 'diamond'] },
];

// ---------------------------------------------------------------------------
// 5. SEARCHABLE VECTOR ILLUSTRATIONS CATALOG
// ---------------------------------------------------------------------------
export const ILLUSTRATION_CATEGORIES = [
  { id: 'all', label: 'All' },
  { id: 'badges', label: 'Badges & Ribbons' },
  { id: 'abstract', label: 'Abstract' },
  { id: 'nature', label: 'Nature & Sparkles' },
  { id: 'decorative', label: 'Decorative' },
];

export const ILLUSTRATION_ASSETS = [
  {
    key: 'illus:sunburst-badge',
    assetType: 'illustration',
    category: 'badges',
    name: 'Sunburst Seal',
    keywords: ['badge', 'seal', 'promo', 'sticker', 'award', 'sunburst'],
    viewBox: '0 0 120 120',
    isMultiColor: false,
    defaultFill: '#2563EB',
    elements: [
      {
        tag: 'path',
        attrs: {
          d: 'M60 4 L71 19 L89 12 L92 30 L110 34 L103 52 L117 64 L103 76 L110 94 L92 98 L89 116 L71 109 L60 120 L49 109 L31 116 L28 98 L10 94 L17 76 L3 64 L17 52 L10 34 L28 30 L31 12 L49 19 Z',
        },
      },
    ],
  },
  {
    key: 'illus:ribbon-banner',
    assetType: 'illustration',
    category: 'badges',
    name: 'Ribbon Banner',
    keywords: ['ribbon', 'banner', 'label', 'header', 'title'],
    viewBox: '0 0 200 80',
    isMultiColor: true,
    elements: [
      { tag: 'path', attrs: { d: 'M10 22 L38 22 L38 66 L10 66 L22 44 Z', fill: '#5B21B6' } },
      { tag: 'path', attrs: { d: 'M190 22 L162 22 L162 66 L190 66 L178 44 Z', fill: '#1E40AF' } },
      { tag: 'rect', attrs: { x: '30', y: '14', width: '140', height: '44', rx: '6', fill: '#2563EB' } },
    ],
  },
  {
    key: 'illus:organic-blob',
    assetType: 'illustration',
    category: 'abstract',
    name: 'Organic Blob',
    keywords: ['blob', 'abstract', 'fluid', 'shape', 'background', 'modern'],
    viewBox: '0 0 120 120',
    isMultiColor: false,
    defaultFill: '#EC4899',
    elements: [
      {
        tag: 'path',
        attrs: {
          d: 'M89.7 23.6C101.8 34.4 109.1 51.3 106.5 67.1C103.9 82.9 91.4 97.6 76.2 104.7C61 111.8 43.1 111.3 28.6 102.7C14.1 94.1 3 77.4 4.1 60.8C5.2 44.2 18.5 27.7 34.3 17.5C50.1 7.3 68.4 3.4 81.2 11.4C84.3 13.3 87.1 18.2 89.7 23.6Z',
        },
      },
    ],
  },
  {
    key: 'illus:sparkle-cluster',
    assetType: 'illustration',
    category: 'nature',
    name: 'Sparkle Cluster',
    keywords: ['sparkle', 'star', 'magic', 'shine', 'twinkle', 'ai'],
    viewBox: '0 0 120 120',
    isMultiColor: true,
    elements: [
      { tag: 'path', attrs: { d: 'M52 10 L61 42 L93 51 L61 60 L52 92 L43 60 L11 51 L43 42 Z', fill: '#F59E0B' } },
      { tag: 'path', attrs: { d: 'M94 14 L98 28 L112 32 L98 36 L94 50 L90 36 L76 32 L90 28 Z', fill: '#FBBF24' } },
      { tag: 'path', attrs: { d: 'M90 74 L93 84 L103 87 L93 90 L90 100 L87 90 L77 87 L87 84 Z', fill: '#2563EB' } },
    ],
  },
  {
    key: 'illus:botanical-leaf',
    assetType: 'illustration',
    category: 'nature',
    name: 'Botanical Leaf',
    keywords: ['leaf', 'plant', 'nature', 'eco', 'green', 'botanical'],
    viewBox: '0 0 120 120',
    isMultiColor: true,
    elements: [
      { tag: 'path', attrs: { d: 'M20 100 C20 46, 56 16, 104 16 C104 64, 74 100, 20 100 Z', fill: '#10B981' } },
      { tag: 'path', attrs: { d: 'M20 100 L88 32', stroke: '#065F46', strokeWidth: '5', strokeLinecap: 'round', fill: 'none' } },
    ],
  },
  {
    key: 'illus:sunset-mountains',
    assetType: 'illustration',
    category: 'nature',
    name: 'Sunset Mountains',
    keywords: ['mountain', 'landscape', 'sun', 'nature', 'travel', 'scenery'],
    viewBox: '0 0 160 120',
    isMultiColor: true,
    elements: [
      { tag: 'circle', attrs: { cx: '116', cy: '36', r: '18', fill: '#F59E0B' } },
      { tag: 'polygon', attrs: { points: '10,108 62,34 114,108', fill: '#6366F1' } },
      { tag: 'polygon', attrs: { points: '66,108 106,52 150,108', fill: '#4F46E5' } },
    ],
  },
  {
    key: 'illus:layered-waves',
    assetType: 'illustration',
    category: 'abstract',
    name: 'Layered Waves',
    keywords: ['wave', 'ocean', 'abstract', 'divider', 'curve'],
    viewBox: '0 0 200 100',
    isMultiColor: true,
    elements: [
      { tag: 'path', attrs: { d: 'M0 40 Q50 10 100 40 T200 40 L200 100 L0 100 Z', fill: '#93C5FD' } },
      { tag: 'path', attrs: { d: 'M0 62 Q50 32 100 62 T200 62 L200 100 L0 100 Z', fill: '#3B82F6' } },
    ],
  },
  {
    key: 'illus:trophy-emblem',
    assetType: 'illustration',
    category: 'badges',
    name: 'Trophy Emblem',
    keywords: ['trophy', 'winner', 'award', 'prize', 'cup'],
    viewBox: '0 0 120 120',
    isMultiColor: true,
    elements: [
      { tag: 'path', attrs: { d: 'M34 22 H86 V54 C86 72 74 84 60 84 C46 84 34 72 34 54 Z', fill: '#F59E0B' } },
      { tag: 'rect', attrs: { x: '54', y: '84', width: '12', height: '16', fill: '#D97706' } },
      { tag: 'rect', attrs: { x: '38', y: '100', width: '44', height: '10', rx: '4', fill: '#B45309' } },
    ],
  },
  {
    key: 'illus:curved-arrow',
    assetType: 'illustration',
    category: 'decorative',
    name: 'Curved Callout Arrow',
    keywords: ['arrow', 'callout', 'pointer', 'doodle', 'handdrawn'],
    viewBox: '0 0 140 100',
    isMultiColor: false,
    defaultFill: '#0F172A',
    elements: [
      {
        tag: 'path',
        attrs: {
          d: 'M14 78 C24 32, 74 18, 114 34 L100 18 L130 38 L106 60 L114 42 C76 28, 34 40, 22 82 Z',
        },
      },
    ],
  },
  {
    key: 'illus:geometric-frame',
    assetType: 'illustration',
    category: 'decorative',
    name: 'Decorative Frame',
    keywords: ['frame', 'border', 'card', 'corner', 'decorative'],
    viewBox: '0 0 140 140',
    isMultiColor: false,
    defaultFill: '#2563EB',
    elements: [
      {
        tag: 'path',
        attrs: {
          d: 'M14 14 H126 V126 H14 Z M24 24 V116 H116 V24 Z',
          fillRule: 'evenodd',
        },
      },
    ],
  },
];

// ---------------------------------------------------------------------------
// 6. PLUGINS CATALOG (HONEST COMING SOON)
// ---------------------------------------------------------------------------
export const PLUGIN_INTEGRATIONS = [
  {
    id: 'pexels',
    name: 'Pexels Stock Photos',
    description: 'Search royalty-free stock photography and editorial imagery directly inside Image Convert.',
    status: 'Coming Soon',
  },
  {
    id: 'pixabay',
    name: 'Pixabay Media',
    description: 'Access community vectors, photos, and transparent cutouts.',
    status: 'Coming Soon',
  },
  {
    id: 'lottiefiles',
    name: 'LottieFiles Vector Frames',
    description: 'Import crisp vector frames from Lottie animations.',
    status: 'Coming Soon',
  },
  {
    id: 'brand-kit',
    name: 'Cloud Brand Kit Sync',
    description: 'Sync team logos, palettes, and typography across documents.',
    status: 'Coming Soon',
  },
];

