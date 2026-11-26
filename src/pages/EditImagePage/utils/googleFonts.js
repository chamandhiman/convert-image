/**
 * Google Fonts Catalog & Dynamic Loader
 *
 * Categorized multilingual font library organized into:
 * 1. General Fonts (Sans Serif, Serif, Display, Handwriting, Monospace, Script)
 * 2. Indian Languages (Hindi – Devanagari, Punjabi – Gurmukhi, Bengali, Gujarati,
 *    Tamil, Telugu, Kannada, Malayalam, Odia, Assamese)
 * 3. International Languages (Arabic, Urdu, Chinese, Japanese, Korean, Thai,
 *    Russian and Cyrillic, Greek, Hebrew)
 *
 * Includes searchable language/script/category metadata, sample preview text,
 * and on-demand cached Google Fonts CSS2 loading.
 */

export const SECTION_ORDER = [
  'General Fonts',
  'Indian Languages',
  'International Languages',
];

export const CATEGORY_GROUPS = [
  {
    section: 'General Fonts',
    categories: ['Sans Serif', 'Serif', 'Display', 'Handwriting', 'Monospace', 'Script'],
  },
  {
    section: 'Indian Languages',
    categories: [
      'Hindi – Devanagari',
      'Punjabi – Gurmukhi',
      'Bengali',
      'Gujarati',
      'Tamil',
      'Telugu',
      'Kannada',
      'Malayalam',
      'Odia',
      'Assamese',
    ],
  },
  {
    section: 'International Languages',
    categories: [
      'Arabic',
      'Urdu',
      'Chinese',
      'Japanese',
      'Korean',
      'Thai',
      'Russian and Cyrillic',
      'Greek',
      'Hebrew',
    ],
  },
];

export const ALL_FONT_CATEGORIES = CATEGORY_GROUPS.flatMap((g) => g.categories);

const LATIN_SAMPLE = 'The quick brown fox jumps over the lazy dog.';

function makeGeneralFonts(category, names, extra = {}) {
  return names.map((item) => {
    const isObj = typeof item === 'object';
    const name = isObj ? item.name : item;
    const weights = (isObj && item.weights) || extra.weights || ['400', '700'];
    const languages = (isObj && item.languages) || ['English', 'Latin'];
    const aliases = (isObj && item.aliases) || ['english', 'latin', 'general'];
    return {
      id: `${category}::${name}`,
      name,
      section: 'General Fonts',
      category,
      languages,
      aliases,
      script: 'Latin',
      weights,
      sampleText: LATIN_SAMPLE,
    };
  });
}

function makeRegionalFonts({ section, category, script, languages, aliases, sampleText, fonts }) {
  return fonts.map((item) => {
    const isObj = typeof item === 'object';
    const name = isObj ? item.name : item;
    const weights = (isObj && item.weights) || ['400', '700'];
    return {
      id: `${category}::${name}`,
      name,
      section,
      category,
      languages: (isObj && item.languages) || languages,
      aliases: [...aliases, ...((isObj && item.aliases) || [])],
      script,
      weights,
      sampleText: (isObj && item.sampleText) || sampleText,
    };
  });
}

export const GOOGLE_FONTS = [
  // =========================================================================
  // 1. GENERAL FONTS
  // =========================================================================
  ...makeGeneralFonts('Sans Serif', [
    'Roboto', 'Open Sans', 'Montserrat', 'Poppins', 'Inter', 'Lato',
    'Oswald', 'Raleway', 'Nunito', 'Rubik', 'Ubuntu', 'Work Sans',
    'DM Sans', 'Plus Jakarta Sans', 'Outfit', 'Cabin', 'Quicksand', 'Karla',
    'Barlow', 'Fira Sans', 'PT Sans', 'Oxygen', 'Kanit', 'Heebo',
    'Mulish', 'Josefin Sans', 'Titillium Web', 'Assistant', 'Dosis', 'Overpass',
    'Exo 2', 'Manrope', 'Figtree', 'Red Hat Display', 'Urbanist', 'Lexend',
  ]),

  ...makeGeneralFonts('Serif', [
    'Merriweather', 'Playfair Display', 'Lora', 'PT Serif', 'EB Garamond',
    'Cormorant Garamond', 'Bitter', 'Cinzel', 'Libre Baskerville', 'Arvo',
    'Noto Serif', 'DM Serif Display', 'Bodoni Moda', 'Crimson Text', 'Spectral',
    { name: 'Prata', weights: ['400'] },
    'Frank Ruhl Libre', 'Zilla Slab', 'Rokkitt', 'Cardo',
    { name: 'Abril Fatface', weights: ['400'] },
    'Castoro', 'Besley', 'Volkhov', 'Domine',
    'Cinzel Decorative', 'Vollkorn', 'Bree Serif', 'Faustina', 'Alegreya',
  ]),

  ...makeGeneralFonts('Display', [
    { name: 'Bebas Neue', weights: ['400'] },
    { name: 'Anton', weights: ['400'] },
    { name: 'Righteous', weights: ['400'] },
    { name: 'Bangers', weights: ['400'] },
    { name: 'Permanent Marker', weights: ['400'] },
    'Comfortaa',
    'Fredoka',
    'Passion One',
    { name: 'Alfa Slab One', weights: ['400'] },
    { name: 'Ruslan Display', weights: ['400'] },
    { name: 'Bungee', weights: ['400'] },
    { name: 'Shrikhand', weights: ['400'] },
    { name: 'Ultra', weights: ['400'] },
    { name: 'Titan One', weights: ['400'] },
    { name: 'Monoton', weights: ['400'] },
    { name: 'Creepster', weights: ['400'] },
    { name: 'Black Ops One', weights: ['400'] },
    { name: 'Press Start 2P', weights: ['400'] },
    { name: 'Luckiest Guy', weights: ['400'] },
    { name: 'Audiowide', weights: ['400'] },
    { name: 'Faster One', weights: ['400'] },
    { name: 'Graduate', weights: ['400'] },
    { name: 'Carter One', weights: ['400'] },
    { name: 'Fugaz One', weights: ['400'] },
    { name: 'Special Elite', weights: ['400'] },
    { name: 'Sigmar', weights: ['400'] },
    { name: 'Chango', weights: ['400'] },
    { name: 'Russo One', weights: ['400'] },
    { name: 'Squada One', weights: ['400'] },
  ]),

  ...makeGeneralFonts('Handwriting', [
    'Caveat',
    { name: 'Shadows Into Light', weights: ['400'] },
    { name: 'Indie Flower', weights: ['400'] },
    'Kalam',
    { name: 'Homemade Apple', weights: ['400'] },
    'Amatic SC',
    { name: 'Bad Script', weights: ['400'] },
    { name: 'Gloria Hallelujah', weights: ['400'] },
    { name: 'Just Another Hand', weights: ['400'] },
    { name: 'Reenie Beanie', weights: ['400'] },
    { name: 'Rock Salt', weights: ['400'] },
    { name: 'Cedarville Cursive', weights: ['400'] },
  ]),

  ...makeGeneralFonts('Monospace', [
    'Roboto Mono', 'Fira Code', 'Source Code Pro', 'Space Mono',
    'Inconsolata', 'JetBrains Mono', 'Courier Prime', 'IBM Plex Mono',
    'Ubuntu Mono', { name: 'VT323', weights: ['400'] }, 'Share Tech Mono',
    'Anonymous Pro', { name: 'Cutive Mono', weights: ['400'] },
    { name: 'Major Mono Display', weights: ['400'] },
    { name: 'Nova Mono', weights: ['400'] }, 'Overpass Mono',
  ]),

  ...makeGeneralFonts('Script', [
    'Dancing Script',
    { name: 'Pacifico', weights: ['400'] },
    { name: 'Lobster', weights: ['400'] },
    { name: 'Satisfy', weights: ['400'] },
    { name: 'Great Vibes', weights: ['400'] },
    { name: 'Sacramento', weights: ['400'] },
    { name: 'Yellowtail', weights: ['400'] },
    { name: 'Kaushan Script', weights: ['400'] },
    { name: 'Parisienne', weights: ['400'] },
    { name: 'Marck Script', weights: ['400'] },
    { name: 'Alex Brush', weights: ['400'] },
    { name: 'Courgette', weights: ['400'] },
    { name: 'Allura', weights: ['400'] },
    { name: 'Cookie', weights: ['400'] },
    { name: 'Damion', weights: ['400'] },
    'Tangerine',
    { name: 'Rochester', weights: ['400'] },
  ], { aliases: ['script', 'calligraphy', 'cursive', 'handwriting'] }),

  // =========================================================================
  // 2. INDIAN LANGUAGES
  // =========================================================================
  ...makeRegionalFonts({
    section: 'Indian Languages',
    category: 'Hindi – Devanagari',
    script: 'Devanagari',
    languages: ['Hindi', 'Marathi', 'Sanskrit', 'Nepali'],
    aliases: ['hindi', 'devanagari', 'devnagari', 'marathi', 'sanskrit', 'nepali', 'indian'],
    sampleText: 'नमस्ते दुनिया',
    fonts: [
      'Noto Sans Devanagari',
      'Noto Serif Devanagari',
      'Hind',
      'Mukta',
      'Kalam',
      { name: 'Tiro Devanagari Hindi', weights: ['400'] },
      { name: 'Yatra One', weights: ['400'] },
      { name: 'Rozha One', weights: ['400'] },
      'Anek Devanagari',
    ],
  }),

  ...makeRegionalFonts({
    section: 'Indian Languages',
    category: 'Punjabi – Gurmukhi',
    script: 'Gurmukhi',
    languages: ['Punjabi'],
    aliases: ['punjabi', 'panjabi', 'gurmukhi', 'indian'],
    sampleText: 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ',
    fonts: [
      'Noto Sans Gurmukhi',
      'Noto Serif Gurmukhi',
      'Anek Gurmukhi',
      'Baloo Paaji 2',
      'Mukta Mahee',
      { name: 'Tiro Gurmukhi', weights: ['400'] },
      { name: 'Langar', weights: ['400'] },
      { name: 'Braah One', weights: ['400'] },
    ],
  }),

  ...makeRegionalFonts({
    section: 'Indian Languages',
    category: 'Bengali',
    script: 'Bengali',
    languages: ['Bengali', 'Bangla'],
    aliases: ['bengali', 'bangla', 'indian'],
    sampleText: 'নমস্কার',
    fonts: [
      'Noto Sans Bengali',
      'Noto Serif Bengali',
      'Hind Siliguri',
      'Anek Bangla',
      'Baloo Da 2',
      'Mina',
      { name: 'Tiro Bangla', weights: ['400'] },
      { name: 'Galada', weights: ['400'] },
    ],
  }),

  ...makeRegionalFonts({
    section: 'Indian Languages',
    category: 'Gujarati',
    script: 'Gujarati',
    languages: ['Gujarati'],
    aliases: ['gujarati', 'gujrati', 'indian'],
    sampleText: 'નમસ્તે',
    fonts: [
      'Noto Sans Gujarati',
      'Noto Serif Gujarati',
      'Hind Vadodara',
      'Anek Gujarati',
      'Baloo Bhai 2',
      'Mukta Vaani',
      'Rasa',
      { name: 'Shrikhand', weights: ['400'] },
    ],
  }),

  ...makeRegionalFonts({
    section: 'Indian Languages',
    category: 'Tamil',
    script: 'Tamil',
    languages: ['Tamil'],
    aliases: ['tamil', 'tamizh', 'indian'],
    sampleText: 'வணக்கம்',
    fonts: [
      'Noto Sans Tamil',
      'Noto Serif Tamil',
      'Hind Madurai',
      'Anek Tamil',
      'Baloo Thambi 2',
      'Mukta Malar',
      { name: 'Kavivanar', weights: ['400'] },
      'Catamaran',
      'Arima',
    ],
  }),

  ...makeRegionalFonts({
    section: 'Indian Languages',
    category: 'Telugu',
    script: 'Telugu',
    languages: ['Telugu'],
    aliases: ['telugu', 'indian'],
    sampleText: 'నమస్కారం',
    fonts: [
      'Noto Sans Telugu',
      'Noto Serif Telugu',
      'Anek Telugu',
      'Baloo Tammudu 2',
      { name: 'Mallanna', weights: ['400'] },
      { name: 'Mandali', weights: ['400'] },
      { name: 'Ramabhadra', weights: ['400'] },
      { name: 'Tiro Telugu', weights: ['400'] },
    ],
  }),

  ...makeRegionalFonts({
    section: 'Indian Languages',
    category: 'Kannada',
    script: 'Kannada',
    languages: ['Kannada'],
    aliases: ['kannada', 'kanada', 'indian'],
    sampleText: 'ನಮಸ್ಕಾರ',
    fonts: [
      'Noto Sans Kannada',
      'Noto Serif Kannada',
      'Anek Kannada',
      'Baloo Tamma 2',
      { name: 'Tiro Kannada', weights: ['400'] },
      { name: 'Hubballi', weights: ['400'] },
    ],
  }),

  ...makeRegionalFonts({
    section: 'Indian Languages',
    category: 'Malayalam',
    script: 'Malayalam',
    languages: ['Malayalam'],
    aliases: ['malayalam', 'malyalam', 'indian'],
    sampleText: 'നമസ്കാരം',
    fonts: [
      'Noto Sans Malayalam',
      'Noto Serif Malayalam',
      'Anek Malayalam',
      'Baloo Chettan 2',
      'Manjari',
      { name: 'Chilanka', weights: ['400'] },
      'Gayathri',
    ],
  }),

  ...makeRegionalFonts({
    section: 'Indian Languages',
    category: 'Odia',
    script: 'Odia',
    languages: ['Odia', 'Oriya'],
    aliases: ['odia', 'oriya', 'indian'],
    sampleText: 'ନମସ୍କାର',
    fonts: [
      'Noto Sans Odia',
      'Noto Serif Odia',
      'Anek Odia',
      'Baloo Bhaina 2',
    ],
  }),

  ...makeRegionalFonts({
    section: 'Indian Languages',
    category: 'Assamese',
    script: 'Assamese',
    languages: ['Assamese'],
    aliases: ['assamese', 'asamiya', 'bengali', 'indian'],
    sampleText: 'নমস্কাৰ',
    fonts: [
      'Noto Sans Bengali',
      'Noto Serif Bengali',
      'Anek Bangla',
      'Hind Siliguri',
    ],
  }),

  // =========================================================================
  // 3. INTERNATIONAL LANGUAGES
  // =========================================================================
  ...makeRegionalFonts({
    section: 'International Languages',
    category: 'Arabic',
    script: 'Arabic',
    languages: ['Arabic'],
    aliases: ['arabic', 'arabi', 'rtl'],
    sampleText: 'مرحبا بالعالم',
    fonts: [
      'Noto Sans Arabic',
      'Noto Kufi Arabic',
      'Cairo',
      'Tajawal',
      'Amiri',
      'Almarai',
      'IBM Plex Sans Arabic',
      'Readex Pro',
    ],
  }),

  ...makeRegionalFonts({
    section: 'International Languages',
    category: 'Urdu',
    script: 'Arabic / Nastaliq',
    languages: ['Urdu'],
    aliases: ['urdu', 'nastaliq', 'arabic', 'rtl'],
    sampleText: 'السلام علیکم',
    fonts: [
      'Noto Nastaliq Urdu',
      { name: 'Gulzar', weights: ['400'] },
    ],
  }),

  ...makeRegionalFonts({
    section: 'International Languages',
    category: 'Chinese',
    script: 'Hanzi',
    languages: ['Chinese', 'Mandarin', 'Simplified Chinese', 'Traditional Chinese'],
    aliases: ['chinese', 'mandarin', 'hanzi', 'cjk', 'sc', 'tc'],
    sampleText: '你好世界',
    fonts: [
      'Noto Sans SC',
      'Noto Serif SC',
      'Noto Sans TC',
      'Noto Serif TC',
      { name: 'Ma Shan Zheng', weights: ['400'] },
      { name: 'ZCOOL XiaoWei', weights: ['400'] },
    ],
  }),

  ...makeRegionalFonts({
    section: 'International Languages',
    category: 'Japanese',
    script: 'Kanji / Kana',
    languages: ['Japanese'],
    aliases: ['japanese', 'kanji', 'hiragana', 'katakana', 'nihongo', 'cjk'],
    sampleText: 'こんにちは',
    fonts: [
      'Noto Sans JP',
      'Noto Serif JP',
      'M PLUS Rounded 1c',
      'Zen Kaku Gothic New',
      { name: 'Kosugi Maru', weights: ['400'] },
      'Shippori Mincho',
    ],
  }),

  ...makeRegionalFonts({
    section: 'International Languages',
    category: 'Korean',
    script: 'Hangul',
    languages: ['Korean'],
    aliases: ['korean', 'hangul', 'hangeul', 'cjk'],
    sampleText: '안녕하세요',
    fonts: [
      'Noto Sans KR',
      'Noto Serif KR',
      'Nanum Gothic',
      { name: 'Jua', weights: ['400'] },
      { name: 'Do Hyeon', weights: ['400'] },
      { name: 'Black Han Sans', weights: ['400'] },
    ],
  }),

  ...makeRegionalFonts({
    section: 'International Languages',
    category: 'Thai',
    script: 'Thai',
    languages: ['Thai'],
    aliases: ['thai'],
    sampleText: 'สวัสดีชาวโลก',
    fonts: [
      'Noto Sans Thai',
      'Noto Serif Thai',
      'Prompt',
      'Kanit',
      'Sarabun',
      'Chakra Petch',
      'Mitr',
    ],
  }),

  ...makeRegionalFonts({
    section: 'International Languages',
    category: 'Russian and Cyrillic',
    script: 'Cyrillic',
    languages: ['Russian', 'Ukrainian', 'Bulgarian', 'Serbian'],
    aliases: ['russian', 'cyrillic', 'ukrainian', 'bulgarian', 'serbian', 'slavic'],
    sampleText: 'Привет мир',
    fonts: [
      'Roboto',
      'Open Sans',
      'Montserrat',
      'PT Sans',
      'PT Serif',
      'Merriweather',
      'Inter',
      'Rubik',
      'Playfair Display',
      'Fira Sans',
    ],
  }),

  ...makeRegionalFonts({
    section: 'International Languages',
    category: 'Greek',
    script: 'Greek',
    languages: ['Greek'],
    aliases: ['greek', 'hellenic'],
    sampleText: 'Γεια σου κόσμε',
    fonts: [
      'Noto Sans',
      'Noto Serif',
      'Roboto',
      'Open Sans',
      'Inter',
      'Montserrat',
      'EB Garamond',
      'Alegreya',
      'Fira Sans',
    ],
  }),

  ...makeRegionalFonts({
    section: 'International Languages',
    category: 'Hebrew',
    script: 'Hebrew',
    languages: ['Hebrew'],
    aliases: ['hebrew', 'ivrit', 'rtl'],
    sampleText: 'שלום עולם',
    fonts: [
      'Noto Sans Hebrew',
      'Noto Serif Hebrew',
      'Heebo',
      'Assistant',
      'Rubik',
      'Frank Ruhl Libre',
      { name: 'Varela Round', weights: ['400'] },
      { name: 'Secular One', weights: ['400'] },
    ],
  }),
];

// System Web-Safe Fallback Fonts
export const WEB_SAFE_FONTS = [
  'Arial',
  'Helvetica',
  'Times New Roman',
  'Georgia',
  'Courier New',
  'Verdana',
  'Trebuchet MS',
  'Impact',
  'Comic Sans MS',
];

// Unique Google Font metadata lookup by family name (first occurrence wins for weights/sample)
export const FONT_META_BY_NAME = (() => {
  const map = new Map();
  for (const font of GOOGLE_FONTS) {
    if (!map.has(font.name)) {
      map.set(font.name, font);
    }
  }
  return map;
})();

// Flattened list of unique font names (for <select> sync and legacy consumers)
export const ALL_FONT_NAMES = [
  ...Array.from(FONT_META_BY_NAME.keys()),
  ...WEB_SAFE_FONTS,
];

/**
 * Search helper matching font family name, language names/aliases, script, and category.
 *
 * @param {object} font
 * @param {string} query
 * @returns {boolean}
 */
export function matchesFontQuery(font, query) {
  const q = (query || '').toLowerCase().trim();
  if (!q) return true;

  if (font.name.toLowerCase().includes(q)) return true;
  if (font.category.toLowerCase().includes(q)) return true;
  if (font.section.toLowerCase().includes(q)) return true;
  if (font.script && font.script.toLowerCase().includes(q)) return true;
  if (font.languages?.some((lang) => lang.toLowerCase().includes(q))) return true;
  if (font.aliases?.some((alias) => alias.toLowerCase().includes(q))) return true;

  // Support multi-word queries where every token matches somewhere in the font's metadata
  const tokens = q.split(/\s+/).filter(Boolean);
  if (tokens.length > 1) {
    const haystack = [
      font.name,
      font.category,
      font.section,
      font.script || '',
      ...(font.languages || []),
      ...(font.aliases || []),
    ]
      .join(' ')
      .toLowerCase();
    return tokens.every((tok) => haystack.includes(tok));
  }

  return false;
}

// Cache of already requested/loaded font families
const loadedFontFamilies = new Set(WEB_SAFE_FONTS);

// In-flight font loading promises
const fontLoadPromises = new Map();

function buildGoogleFontHref(cleanName) {
  const fontSlug = encodeURIComponent(cleanName).replace(/%20/g, '+');
  const meta = FONT_META_BY_NAME.get(cleanName);
  const weights = meta?.weights?.length ? meta.weights : ['400', '700'];

  if (weights.length === 1 && weights[0] === '400') {
    return `https://fonts.googleapis.com/css2?family=${fontSlug}&display=swap`;
  }
  return `https://fonts.googleapis.com/css2?family=${fontSlug}:wght@${weights.join(';')}&display=swap`;
}

/**
 * Dynamically load a Google Font family on demand.
 *
 * @param {string} fontFamily
 * @returns {Promise<boolean>} Resolves to true when the font is ready for canvas rendering
 */
export function loadGoogleFont(fontFamily) {
  if (!fontFamily) return Promise.resolve(false);

  const cleanName = fontFamily.replace(/['"]/g, '').trim();
  if (!cleanName) return Promise.resolve(false);

  // If web-safe or already loaded, return immediately
  if (WEB_SAFE_FONTS.includes(cleanName) || loadedFontFamilies.has(cleanName)) {
    return Promise.resolve(true);
  }

  // If currently loading, return the existing promise
  if (fontLoadPromises.has(cleanName)) {
    return fontLoadPromises.get(cleanName);
  }

  const meta = FONT_META_BY_NAME.get(cleanName);
  const sampleChar = meta?.sampleText ? meta.sampleText.slice(0, 4) : 'BESbswy';

  const promise = new Promise((resolve) => {
    try {
      const fontSlug = encodeURIComponent(cleanName).replace(/%20/g, '+');
      const linkId = `gfont-${fontSlug.toLowerCase()}`;
      let link = document.getElementById(linkId);

      const triggerFontsLoad = () => {
        if (document.fonts && document.fonts.load) {
          Promise.race([
            Promise.all([
              document.fonts.load(`400 16px "${cleanName}"`, sampleChar),
              meta?.weights?.includes('700')
                ? document.fonts.load(`700 16px "${cleanName}"`, sampleChar).catch(() => { })
                : Promise.resolve(),
            ]),
            new Promise((r) => setTimeout(r, 4000)),
          ])
            .then(() => {
              loadedFontFamilies.add(cleanName);
              fontLoadPromises.delete(cleanName);
              resolve(true);
            })
            .catch(() => {
              loadedFontFamilies.add(cleanName);
              fontLoadPromises.delete(cleanName);
              resolve(true);
            });
        } else {
          setTimeout(() => {
            loadedFontFamilies.add(cleanName);
            fontLoadPromises.delete(cleanName);
            resolve(true);
          }, 150);
        }
      };

      if (!link) {
        link = document.createElement('link');
        link.id = linkId;
        link.rel = 'stylesheet';
        link.href = buildGoogleFontHref(cleanName);
        link.onload = triggerFontsLoad;
        link.onerror = () => {
          loadedFontFamilies.add(cleanName);
          fontLoadPromises.delete(cleanName);
          resolve(false);
        };
        document.head.appendChild(link);
      } else {
        triggerFontsLoad();
      }
    } catch (err) {
      console.warn(`[GoogleFonts] Failed to load ${cleanName}:`, err);
      loadedFontFamilies.add(cleanName);
      fontLoadPromises.delete(cleanName);
      resolve(false);
    }
  });

  fontLoadPromises.set(cleanName, promise);
  return promise;
}

/**
 * Pre-load all Google Fonts used across layers in a project.
 * Essential before canvas export (PNG, JPG, WebP) and PSD export.
 *
 * @param {Array<object>} layers
 * @returns {Promise<void>}
 */
export async function loadAllProjectFonts(layers = []) {
  if (!Array.isArray(layers)) return;
  const textLayers = layers.filter((l) => l && l.type === 'text' && l.fontFamily);
  const uniqueFonts = [...new Set(textLayers.map((l) => l.fontFamily))];

  await Promise.all(uniqueFonts.map((font) => loadGoogleFont(font)));
}
