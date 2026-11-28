/**
 * Local Phonetic Transliteration Engine for Hindi (Devanagari) & Punjabi (Gurmukhi).
 *
 * Works 100% locally with zero external API dependencies:
 * 1. High-frequency word dictionary with ranked multiple candidates.
 * 2. Rule-based phonetic syllable/matra/conjunct converter for arbitrary Roman words.
 */

export const INPUT_LANGUAGES = [
  { id: 'en', label: 'English', nativeName: 'English', shortLabel: 'EN', script: 'Latin', group: 'Default', mode: 'direct' },
  // Indian Languages (Hindi & Punjabi first, plus 9 additional)
  { id: 'hi', label: 'हिंदी (Hindi)', nativeName: 'हिंदी', shortLabel: 'हिं', script: 'Devanagari', defaultFont: 'Noto Sans Devanagari', group: 'Indian Languages', mode: 'transliteration' },
  { id: 'pa', label: 'ਪੰਜਾਬੀ (Punjabi)', nativeName: 'ਪੰਜਾਬੀ', shortLabel: 'ਪੰ', script: 'Gurmukhi', defaultFont: 'Noto Sans Gurmukhi', group: 'Indian Languages', mode: 'transliteration' },
  { id: 'bn', label: 'বাংলা (Bengali)', nativeName: 'বাংলা', shortLabel: 'বাং', script: 'Bengali', defaultFont: 'Noto Sans Bengali', group: 'Indian Languages', mode: 'transliteration' },
  { id: 'gu', label: 'ગુજરાતી (Gujarati)', nativeName: 'ગુજરાતી', shortLabel: 'ગુ', script: 'Gujarati', defaultFont: 'Noto Sans Gujarati', group: 'Indian Languages', mode: 'transliteration' },
  { id: 'mr', label: 'मराठी (Marathi)', nativeName: 'मराठी', shortLabel: 'म', script: 'Devanagari', defaultFont: 'Noto Sans Devanagari', group: 'Indian Languages', mode: 'transliteration' },
  { id: 'ta', label: 'தமிழ் (Tamil)', nativeName: 'தமிழ்', shortLabel: 'த', script: 'Tamil', defaultFont: 'Noto Sans Tamil', group: 'Indian Languages', mode: 'transliteration' },
  { id: 'te', label: 'తెలుగు (Telugu)', nativeName: 'తెలుగు', shortLabel: 'తె', script: 'Telugu', defaultFont: 'Noto Sans Telugu', group: 'Indian Languages', mode: 'transliteration' },
  { id: 'kn', label: 'ಕನ್ನಡ (Kannada)', nativeName: 'ಕನ್ನಡ', shortLabel: 'ಕ', script: 'Kannada', defaultFont: 'Noto Sans Kannada', group: 'Indian Languages', mode: 'transliteration' },
  { id: 'ml', label: 'മലയാളം (Malayalam)', nativeName: 'മലയാളം', shortLabel: 'മ', script: 'Malayalam', defaultFont: 'Noto Sans Malayalam', group: 'Indian Languages', mode: 'transliteration' },
  { id: 'ur', label: 'اردو (Urdu)', nativeName: 'اردو', shortLabel: 'ار', script: 'Arabic / Nastaliq', defaultFont: 'Noto Nastaliq Urdu', rtl: true, group: 'Indian Languages', mode: 'transliteration' },
  { id: 'or', label: 'ଓଡ଼ିଆ (Odia)', nativeName: 'ଓଡ଼ିଆ', shortLabel: 'ଓ', script: 'Odia', defaultFont: 'Noto Sans Odia', group: 'Indian Languages', mode: 'transliteration' },
  // International Languages
  { id: 'ar', label: 'العربية (Arabic)', nativeName: 'العربية', shortLabel: 'ع', script: 'Arabic', defaultFont: 'Noto Sans Arabic', rtl: true, group: 'International Languages', mode: 'transliteration' },
  { id: 'es', label: 'Español (Spanish)', nativeName: 'Español', shortLabel: 'ES', script: 'Latin', defaultFont: 'Poppins', group: 'International Languages', mode: 'direct' },
  { id: 'fr', label: 'Français (French)', nativeName: 'Français', shortLabel: 'FR', script: 'Latin', defaultFont: 'Poppins', group: 'International Languages', mode: 'direct' },
  { id: 'de', label: 'Deutsch (German)', nativeName: 'Deutsch', shortLabel: 'DE', script: 'Latin', defaultFont: 'Poppins', group: 'International Languages', mode: 'direct' },
  { id: 'pt', label: 'Português (Portuguese)', nativeName: 'Português', shortLabel: 'PT', script: 'Latin', defaultFont: 'Poppins', group: 'International Languages', mode: 'direct' },
  { id: 'ru', label: 'Русский (Russian)', nativeName: 'Русский', shortLabel: 'RU', script: 'Cyrillic', defaultFont: 'Roboto', group: 'International Languages', mode: 'transliteration' },
  { id: 'ja', label: '日本語 (Japanese)', nativeName: '日本語', shortLabel: 'JA', script: 'Kanji / Kana', defaultFont: 'Noto Sans JP', group: 'International Languages', mode: 'transliteration' },
  { id: 'zh', label: '简体中文 (Chinese Simplified)', nativeName: '简体中文', shortLabel: 'ZH', script: 'Hanzi', defaultFont: 'Noto Sans SC', group: 'International Languages', mode: 'direct' },
];

export const HINDI_RECOMMENDED_FONTS = [
  'Noto Sans Devanagari',
  'Noto Serif Devanagari',
  'Mukta',
  'Hind',
  'Kalam',
  'Tiro Devanagari Hindi',
  'Anek Devanagari',
  'Rozha One',
  'Yatra One',
];

export const PUNJABI_RECOMMENDED_FONTS = [
  'Noto Sans Gurmukhi',
  'Noto Serif Gurmukhi',
  'Mukta Mahee',
  'Baloo Paaji 2',
  'Tiro Gurmukhi',
  'Anek Gurmukhi',
  'Langar',
  'Braah One',
];

const LANGUAGE_COMPATIBLE_FONTS = {
  hi: HINDI_RECOMMENDED_FONTS,
  mr: HINDI_RECOMMENDED_FONTS,
  pa: PUNJABI_RECOMMENDED_FONTS,
  bn: ['Noto Sans Bengali', 'Noto Serif Bengali', 'Hind Siliguri', 'Anek Bangla', 'Galada', 'Mina'],
  gu: ['Noto Sans Gujarati', 'Noto Serif Gujarati', 'Hind Vadodara', 'Mukta Vaani', 'Anek Gujarati'],
  ta: ['Noto Sans Tamil', 'Noto Serif Tamil', 'Hind Madurai', 'Mukta Malar', 'Anek Tamil', 'Catamaran'],
  te: ['Noto Sans Telugu', 'Noto Serif Telugu', 'Hind Guntur', 'Anek Telugu', 'Mandali', 'Ramabhadra'],
  kn: ['Noto Sans Kannada', 'Noto Serif Kannada', 'Anek Kannada', 'Baloo Tamma 2'],
  ml: ['Noto Sans Malayalam', 'Noto Serif Malayalam', 'Anek Malayalam', 'Manjari', 'Chilanka'],
  or: ['Noto Sans Odia', 'Noto Serif Odia', 'Anek Odia', 'Baloo Bhaina 2'],
  ur: ['Noto Nastaliq Urdu', 'Gulzar', 'Noto Sans Arabic'],
  ar: ['Noto Sans Arabic', 'Cairo', 'Tajawal', 'Amiri', 'Noto Kufi Arabic'],
  ru: ['Roboto', 'Open Sans', 'Montserrat', 'PT Sans', 'PT Serif', 'Merriweather', 'Inter', 'Rubik', 'Playfair Display', 'Fira Sans'],
  ja: ['Noto Sans JP', 'Noto Serif JP', 'M PLUS Rounded 1c'],
  zh: ['Noto Sans SC', 'Noto Serif SC', 'Noto Sans TC'],
};

export function isRtlLanguage(lang) {
  return lang === 'ar' || lang === 'ur';
}

export function hasRtlCharacters(text) {
  return /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\u0590-\u05FF]/.test(text || '');
}

export function isFontCompatibleWithLanguage(fontName, lang) {
  if (!fontName || lang === 'en' || lang === 'es' || lang === 'fr' || lang === 'de' || lang === 'pt') return true;
  const list = LANGUAGE_COMPATIBLE_FONTS[lang];
  return list ? list.includes(fontName) : true;
}

export function getDefaultFontForLanguage(lang) {
  const entry = INPUT_LANGUAGES.find((l) => l.id === lang);
  return entry?.defaultFont || null;
}

// ============================================================================
// HINDI (DEVANAGARI) DICTIONARY & PHONETIC ENGINE
// ============================================================================

const HINDI_DICT = {
  namaste: ['नमस्ते', 'नमसते'],
  namaskar: ['नमस्कार'],
  mera: ['मेरा', 'मेरा'],
  meri: ['मेरी'],
  mere: ['मेरे'],
  naam: ['नाम', 'नम'],
  aap: ['आप', 'अप'],
  aapka: ['आपका'],
  aapki: ['आपकी'],
  aapke: ['आपके'],
  kaise: ['कैसे', 'केसे'],
  kaisi: ['कैसी'],
  kaisa: ['कैसा'],
  hain: ['हैं', 'हैन'],
  hai: ['है', 'हे'],
  hoon: ['हूँ', 'हुन'],
  hun: ['हूँ', 'हुन'],
  ho: ['हो'],
  bharat: ['भारत', 'भरत'],
  india: ['इंडिया'],
  hindi: ['हिंदी', 'हिन्दी'],
  kya: ['क्या'],
  kyu: ['क्यूँ', 'क्यों'],
  kyun: ['क्यूँ', 'क्यों'],
  kyon: ['क्यों', 'क्यूँ'],
  nahi: ['नहीं', 'नहि'],
  nahin: ['नहीं'],
  na: ['ना', 'न'],
  haan: ['हाँ', 'हान'],
  ha: ['हा', 'हाँ'],
  ji: ['जी'],
  shukriya: ['शुक्रिया'],
  dhanyawad: ['धन्यवाद'],
  dhanyavaad: ['धन्यवाद'],
  duniya: ['दुनिया'],
  pyar: ['प्यार'],
  pyaar: ['प्यार'],
  prem: ['प्रेम'],
  dost: ['दोस्त'],
  ghar: ['घर'],
  desh: ['देश'],
  paani: ['पानी'],
  pani: ['पानी'],
  khana: ['खाना'],
  subah: ['सुबह'],
  shaam: ['शाम'],
  sham: ['शाम'],
  raat: ['रात'],
  din: ['दिन'],
  aaj: ['आज'],
  kal: ['कल'],
  abhi: ['अभी'],
  yahan: ['यहाँ', 'यहा'],
  wahan: ['वहाँ', 'वहा'],
  kahan: ['कहाँ'],
  kab: ['कब'],
  kaun: ['कौन'],
  kitna: ['कितना'],
  kitne: ['कितने'],
  accha: ['अच्छा'],
  achha: ['अच्छा'],
  acha: ['अच्छा'],
  bura: ['बुरा'],
  sundar: ['सुंदर', 'सुन्दर'],
  khush: ['खुश', 'ख़ुश'],
  khushi: ['खुशी', 'ख़ुशी'],
  dukh: ['दुःख', 'दुख'],
  sukh: ['सुख'],
  shanti: ['शांति', 'शान्ति'],
  satya: ['सत्य'],
  sach: ['सच'],
  jhooth: ['झूठ'],
  bhai: ['भाई'],
  behen: ['बहन', 'बेहन'],
  bahan: ['बहन'],
  maa: ['माँ', 'मा'],
  mata: ['माता'],
  pita: ['पिता'],
  guru: ['गुरु'],
  jai: ['जय'],
  hind: ['हिंद', 'हिन्द'],
  ram: ['राम'],
  krishna: ['कृष्ण'],
  shiva: ['शिव'],
  shiv: ['शिव'],
  om: ['ॐ', 'ओम'],
  tum: ['तुम'],
  tumhara: ['तुम्हारा'],
  main: ['मैं', 'में'],
  mein: ['में', 'मैं'],
  hum: ['हम'],
  ham: ['हम'],
  humara: ['हमारा'],
  hamara: ['हमारा'],
  woh: ['वह', 'वो'],
  wo: ['वो', 'वह'],
  yeh: ['यह', 'ये'],
  ye: ['ये', 'यह'],
  aur: ['और'],
  ya: ['या'],
  par: ['पर'],
  lekin: ['लेकिन'],
  kyunki: ['क्योंकि'],
  agar: ['अगर'],
  toh: ['तो'],
  to: ['तो'],
  bhi: ['भी'],
  hi: ['ही', 'हि'],
  sab: ['सब'],
  sabhi: ['सभी'],
  bahut: ['बहुत'],
  bohot: ['बहुत'],
  thoda: ['थोड़ा'],
  zyada: ['ज़्यादा', 'ज्यादा'],
  jyada: ['ज्यादा', 'ज़्यादा'],
  theek: ['ठीक'],
  thik: ['ठीक'],
  chalo: ['चलो'],
  aao: ['आओ'],
  jao: ['जाओ'],
  karo: ['करो'],
  karna: ['करना'],
  hona: ['होना'],
  milte: ['मिलते'],
  phir: ['फिर'],
  fir: ['फिर'],
  alvida: ['अलविदा'],
  swagat: ['स्वागत'],
  badhai: ['बधाई'],
  shubh: ['शुभ'],
  prabhat: ['प्रभात'],
  ratri: ['रात्रि'],
  punjab: ['पंजाब'],
  delhi: ['दिल्ली'],
  mumbai: ['मुंबई'],
  school: ['स्कूल'],
  computer: ['कंप्यूटर'],
  photo: ['फोटो'],
  design: ['डिज़ाइन', 'डिजाइन'],
  studio: ['स्टूडियो'],
};

const HI_VOWELS = [
  ['ai', 'ऐ', 'ै'],
  ['au', 'औ', 'ौ'],
  ['aa', 'आ', 'ा'],
  ['ee', 'ई', 'ी'],
  ['ii', 'ई', 'ी'],
  ['oo', 'ऊ', 'ू'],
  ['uu', 'ऊ', 'ू'],
  ['ri', 'ऋ', 'ृ'],
  ['a', 'अ', ''],
  ['i', 'इ', 'ि'],
  ['u', 'उ', 'ु'],
  ['e', 'ए', 'े'],
  ['o', 'ओ', 'ो'],
];

const HI_CONSONANTS = [
  ['ksh', 'क्ष'],
  ['gya', 'ज्ञ'],
  ['shr', 'श्र'],
  ['chh', 'छ'],
  ['kh', 'ख'],
  ['gh', 'घ'],
  ['ch', 'च'],
  ['jh', 'झ'],
  ['th', 'थ'],
  ['dh', 'ध'],
  ['ph', 'फ'],
  ['bh', 'भ'],
  ['sh', 'श'],
  ['k', 'क'],
  ['g', 'ग'],
  ['j', 'ज'],
  ['t', 'त'],
  ['d', 'द'],
  ['n', 'न'],
  ['p', 'प'],
  ['f', 'फ'],
  ['b', 'ब'],
  ['m', 'म'],
  ['y', 'य'],
  ['r', 'र'],
  ['l', 'ल'],
  ['v', 'व'],
  ['w', 'व'],
  ['s', 'स'],
  ['h', 'ह'],
  ['q', 'क़'],
  ['z', 'ज़'],
  ['x', 'क्स'],
  ['c', 'क'],
];

const HI_RETROFLEX_MAP = {
  त: 'ट',
  थ: 'ठ',
  द: 'ड',
  ध: 'ढ',
  न: 'ण',
  श: 'ष',
};

function transliterateToDevanagari(raw, { retroflex = false } = {}) {
  const word = raw.toLowerCase();
  let i = 0;
  let out = '';
  let prevWasConsonant = false;

  while (i < word.length) {
    // Handle nasalization 'n'/'m' before consonant or at end
    if ((word[i] === 'n' || word[i] === 'm') && i + 1 < word.length) {
      const next = word[i + 1];
      const isNextVowel = 'aeiou'.includes(next);
      if (!isNextVowel && word[i] === 'n' && next !== 'y') {
        out += 'ं';
        prevWasConsonant = false;
        i += 1;
        continue;
      }
    }

    // Match vowel
    let matchedVowel = null;
    for (const [rom, indep, matra] of HI_VOWELS) {
      if (word.startsWith(rom, i)) {
        matchedVowel = [rom, indep, matra];
        break;
      }
    }

    if (matchedVowel) {
      const [rom, indep, matra] = matchedVowel;
      if (prevWasConsonant) {
        out += matra;
      } else {
        out += indep;
      }
      prevWasConsonant = false;
      i += rom.length;
      continue;
    }

    // Match consonant
    let matchedCons = null;
    for (const [rom, dev] of HI_CONSONANTS) {
      if (word.startsWith(rom, i)) {
        matchedCons = [rom, dev];
        break;
      }
    }

    if (matchedCons) {
      const [rom, devRaw] = matchedCons;
      const dev = retroflex && HI_RETROFLEX_MAP[devRaw] ? HI_RETROFLEX_MAP[devRaw] : devRaw;
      if (prevWasConsonant) {
        out += '्';
      }
      out += dev;
      prevWasConsonant = true;
      i += rom.length;
      continue;
    }

    out += word[i];
    prevWasConsonant = false;
    i += 1;
  }

  return out;
}

// ============================================================================
// PUNJABI (GURMUKHI) DICTIONARY & PHONETIC ENGINE
// ============================================================================

const PUNJABI_DICT = {
  sat: ['ਸਤ'],
  sri: ['ਸ੍ਰੀ', 'ਸ਼੍ਰੀ'],
  shri: ['ਸ਼੍ਰੀ', 'ਸ੍ਰੀ'],
  akal: ['ਅਕਾਲ', 'ਅਕਲ'],
  akaal: ['ਅਕਾਲ'],
  mera: ['ਮੇਰਾ'],
  meri: ['ਮੇਰੀ'],
  mere: ['ਮੇਰੇ'],
  naam: ['ਨਾਮ'],
  tusi: ['ਤੁਸੀਂ', 'ਤੁਸੀ'],
  tusin: ['ਤੁਸੀਂ'],
  tuhada: ['ਤੁਹਾਡਾ'],
  tuhadi: ['ਤੁਹਾਡੀ'],
  kive: ['ਕਿਵੇਂ', 'ਕਿਵੇ'],
  kiven: ['ਕਿਵੇਂ'],
  ho: ['ਹੋ'],
  haan: ['ਹਾਂ'],
  han: ['ਹਾਂ', 'ਹਨ'],
  hain: ['ਹੈਂ'],
  hai: ['ਹੈ'],
  si: ['ਸੀ'],
  punjab: ['ਪੰਜਾਬ'],
  panjab: ['ਪੰਜਾਬ'],
  punjabi: ['ਪੰਜਾਬੀ'],
  panjabi: ['ਪੰਜਾਬੀ'],
  waheguru: ['ਵਾਹਿਗੁਰੂ'],
  vaheguru: ['ਵਾਹਿਗੁਰੂ'],
  khalsa: ['ਖਾਲਸਾ', 'ਖ਼ਾਲਸਾ'],
  fateh: ['ਫਤਿਹ', 'ਫ਼ਤਿਹ'],
  ji: ['ਜੀ'],
  haanji: ['ਹਾਂਜੀ'],
  hanji: ['ਹਾਂਜੀ'],
  nahi: ['ਨਹੀਂ'],
  nahin: ['ਨਹੀਂ'],
  na: ['ਨਾ', 'ਨ'],
  ki: ['ਕੀ'],
  haal: ['ਹਾਲ'],
  hal: ['ਹਾਲ', 'ਹਲ'],
  changa: ['ਚੰਗਾ'],
  changi: ['ਚੰਗੀ'],
  vadiya: ['ਵਧੀਆ'],
  wadhiya: ['ਵਧੀਆ'],
  bahut: ['ਬਹੁਤ'],
  bohat: ['ਬਹੁਤ'],
  pyar: ['ਪਿਆਰ'],
  pyaar: ['ਪਿਆਰ'],
  pind: ['ਪਿੰਡ'],
  shehar: ['ਸ਼ਹਿਰ'],
  shahar: ['ਸ਼ਹਿਰ'],
  ghar: ['ਘਰ'],
  dost: ['ਦੋਸਤ'],
  veer: ['ਵੀਰ'],
  bhaji: ['ਭਾਜੀ'],
  paaji: ['ਪਾਜੀ'],
  bhen: ['ਭੈਣ'],
  bhain: ['ਭੈਣ'],
  mata: ['ਮਾਤਾ'],
  pita: ['ਪਿਤਾ'],
  baba: ['ਬਾਬਾ'],
  babaji: ['ਬਾਬਾਜੀ'],
  guru: ['ਗੁਰੂ'],
  gurdwara: ['ਗੁਰਦੁਆਰਾ'],
  singh: ['ਸਿੰਘ'],
  kaur: ['ਕੌਰ'],
  amrit: ['ਅੰਮ੍ਰਿਤ'],
  amritsar: ['ਅੰਮ੍ਰਿਤਸਰ'],
  ludhiana: ['ਲੁਧਿਆਣਾ'],
  chandigarh: ['ਚੰਡੀਗੜ੍ਹ'],
  jalandhar: ['ਜਲੰਧਰ'],
  patiala: ['ਪਟਿਆਲਾ'],
  bhangra: ['ਭੰਗੜਾ'],
  giddha: ['ਗਿੱਧਾ'],
  lassi: ['ਲੱਸੀ'],
  roti: ['ਰੋਟੀ'],
  saag: ['ਸਾਗ'],
  makki: ['ਮੱਕੀ'],
  duniya: ['ਦੁਨੀਆ', 'ਦੁਨੀਆਂ'],
  zindagi: ['ਜ਼ਿੰਦਗੀ', 'ਜਿੰਦਗੀ'],
  rab: ['ਰੱਬ', 'ਰਬ'],
  rabb: ['ਰੱਬ'],
  khush: ['ਖੁਸ਼', 'ਖ਼ੁਸ਼'],
  shukriya: ['ਸ਼ੁਕਰੀਆ'],
  meherbani: ['ਮਿਹਰਬਾਨੀ'],
  tera: ['ਤੇਰਾ'],
  sada: ['ਸਾਡਾ'],
  saada: ['ਸਾਡਾ'],
  oh: ['ਉਹ'],
  eh: ['ਇਹ'],
  kithe: ['ਕਿੱਥੇ'],
  kado: ['ਕਦੋਂ'],
  kadon: ['ਕਦੋਂ'],
  kyon: ['ਕਿਉਂ'],
  kyun: ['ਕਿਉਂ'],
  kaun: ['ਕੌਣ'],
  sab: ['ਸਭ', 'ਸਬ'],
  theek: ['ਠੀਕ'],
  thik: ['ਠੀਕ'],
  acha: ['ਅੱਛਾ'],
  achha: ['ਅੱਛਾ'],
  chalo: ['ਚੱਲੋ', 'ਚਲੋ'],
  aao: ['ਆਓ'],
  jao: ['ਜਾਓ'],
  main: ['ਮੈਂ'],
  mein: ['ਮੈਂ'],
  asi: ['ਅਸੀਂ'],
  asin: ['ਅਸੀਂ'],
  hun: ['ਹੁਣ'],
  aaj: ['ਅੱਜ'],
  ajj: ['ਅੱਜ'],
  kal: ['ਕੱਲ੍ਹ', 'ਕਲ'],
  kall: ['ਕੱਲ੍ਹ'],
  din: ['ਦਿਨ'],
  raat: ['ਰਾਤ'],
  subah: ['ਸਵੇਰ', 'ਸੁਬ੍ਹਾ'],
  saver: ['ਸਵੇਰ'],
  paani: ['ਪਾਣੀ'],
  pani: ['ਪਾਣੀ'],
  khana: ['ਖਾਣਾ'],
  desh: ['ਦੇਸ਼'],
};

const PA_VOWELS = [
  ['ai', 'ਐ', 'ੈ'],
  ['au', 'ਔ', 'ੌ'],
  ['aa', 'ਆ', 'ਾ'],
  ['ee', 'ਈ', 'ੀ'],
  ['ii', 'ਈ', 'ੀ'],
  ['oo', 'ਊ', 'ੂ'],
  ['uu', 'ਊ', 'ੂ'],
  ['a', 'ਅ', ''],
  ['i', 'ਇ', 'ਿ'],
  ['u', 'ਉ', 'ੁ'],
  ['e', 'ਏ', 'ੇ'],
  ['o', 'ਓ', 'ੋ'],
];

const PA_CONSONANTS = [
  ['chh', 'ਛ'],
  ['kh', 'ਖ'],
  ['gh', 'ਘ'],
  ['ch', 'ਚ'],
  ['jh', 'ਝ'],
  ['th', 'ਥ'],
  ['dh', 'ਧ'],
  ['ph', 'ਫ'],
  ['bh', 'ਭ'],
  ['sh', 'ਸ਼'],
  ['sr', 'ਸ੍ਰ'],
  ['pr', 'ਪ੍ਰ'],
  ['kr', 'ਕ੍ਰ'],
  ['tr', 'ਤ੍ਰ'],
  ['k', 'ਕ'],
  ['g', 'ਗ'],
  ['j', 'ਜ'],
  ['t', 'ਤ'],
  ['d', 'ਦ'],
  ['n', 'ਨ'],
  ['p', 'ਪ'],
  ['f', 'ਫ'],
  ['b', 'ਬ'],
  ['m', 'ਮ'],
  ['y', 'ਯ'],
  ['r', 'ਰ'],
  ['l', 'ਲ'],
  ['v', 'ਵ'],
  ['w', 'ਵ'],
  ['s', 'ਸ'],
  ['h', 'ਹ'],
  ['z', 'ਜ਼'],
  ['q', 'ਕ'],
  ['x', 'ਕਸ'],
  ['c', 'ਕ'],
];

const PA_RETROFLEX_MAP = {
  ਤ: 'ਟ',
  ਥ: 'ਠ',
  ਦ: 'ਡ',
  ਧ: 'ਢ',
  ਨ: 'ਣ',
  ਲ: 'ਲ਼',
};

function transliterateToGurmukhi(raw, { retroflex = false } = {}) {
  const word = raw.toLowerCase();
  let i = 0;
  let out = '';
  let prevWasConsonant = false;

  while (i < word.length) {
    // Handle nasalization 'n' before consonant -> tippi or bindi
    if (word[i] === 'n' && i + 1 < word.length) {
      const next = word[i + 1];
      if (!'aeiou'.includes(next) && next !== 'y' && next !== 'n') {
        // Use tippi (ੰ) after short vowels/consonants, bindi (ਂ) after long vowels
        const lastChar = out[out.length - 1] || '';
        const longVowels = ['ਾ', 'ੀ', 'ੂ', 'ੇ', 'ੈ', 'ੋ', 'ੌ'];
        out += longVowels.includes(lastChar) ? 'ਂ' : 'ੰ';
        prevWasConsonant = false;
        i += 1;
        continue;
      }
    }

    // Match vowel
    let matchedVowel = null;
    for (const [rom, indep, matra] of PA_VOWELS) {
      if (word.startsWith(rom, i)) {
        matchedVowel = [rom, indep, matra];
        break;
      }
    }

    if (matchedVowel) {
      const [rom, indep, matra] = matchedVowel;
      if (prevWasConsonant) {
        out += matra;
      } else {
        out += indep;
      }
      prevWasConsonant = false;
      i += rom.length;
      continue;
    }

    // Match consonant
    let matchedCons = null;
    for (const [rom, gurm] of PA_CONSONANTS) {
      if (word.startsWith(rom, i)) {
        matchedCons = [rom, gurm];
        break;
      }
    }

    if (matchedCons) {
      const [rom, gurmRaw] = matchedCons;
      const gurm = retroflex && PA_RETROFLEX_MAP[gurmRaw] ? PA_RETROFLEX_MAP[gurmRaw] : gurmRaw;
      // Handle doubled consonant (e.g. 'bb', 'kk', 'jj') -> addak (ੱ)
      if (prevWasConsonant && out.endsWith(gurm)) {
        out = out.slice(0, -gurm.length) + 'ੱ' + gurm;
      } else {
        out += gurm;
      }
      prevWasConsonant = true;
      i += rom.length;
      continue;
    }

    out += word[i];
    prevWasConsonant = false;
    i += 1;
  }

  return out;
}

// ============================================================================
// ADDITIONAL INDIC SCRIPTS (Bengali, Gujarati, Marathi, Tamil, Telugu, Kannada, Malayalam, Odia)
// ============================================================================

const INDIC_BLOCK_OFFSETS = {
  bn: 0x0080, // Bengali U+0980
  gu: 0x0180, // Gujarati U+0A80
  or: 0x0200, // Odia U+0B00
  ta: 0x0280, // Tamil U+0B80
  te: 0x0300, // Telugu U+0C00
  kn: 0x0380, // Kannada U+0C80
  ml: 0x0400, // Malayalam U+0D00
};

const TAMIL_CONSONANT_FALLBACK = {
  ख: 'क',
  ग: 'क',
  घ: 'क',
  छ: 'च',
  झ: 'ज',
  ठ: 'ट',
  ड: 'ट',
  ढ: 'ट',
  थ: 'त',
  द: 'त',
  ध: 'त',
  फ: 'प',
  ब: 'प',
  भ: 'प',
  श: 'स',
};

function convertDevanagariToBrahmic(devanagari, lang) {
  const offset = INDIC_BLOCK_OFFSETS[lang];
  if (!offset) return devanagari;
  let out = '';
  for (const ch of devanagari) {
    const mapped = lang === 'ta' && TAMIL_CONSONANT_FALLBACK[ch] ? TAMIL_CONSONANT_FALLBACK[ch] : ch;
    const code = mapped.charCodeAt(0);
    if (code >= 0x0901 && code <= 0x094d) {
      out += String.fromCharCode(code + offset);
    } else {
      out += mapped;
    }
  }
  return out;
}

const EXTRA_INDIC_DICTS = {
  mr: {
    namaskar: ['नमस्कार'],
    dhanyawad: ['धन्यवाद'],
    marathi: ['मराठी'],
    maharashtra: ['महाराष्ट्र'],
    mumbai: ['मुंबई'],
    pune: ['पुणे'],
    kasa: ['कसा'],
    kashi: ['कशी'],
    aahat: ['आहात'],
    majhe: ['माझे'],
    naav: ['नाव'],
  },
  bn: {
    nomoshkar: ['নমস্কার'],
    namaskar: ['নমস্কার'],
    namashkar: ['নমস্কার'],
    bangla: ['বাংলা'],
    dhanyabad: ['ধন্যবাদ'],
    dhonnobad: ['ধন্যবাদ'],
    bhalo: ['ভালো'],
    ami: ['আমি'],
    tumi: ['তুমি'],
    kolkata: ['কলকাতা'],
    desh: ['দেশ'],
  },
  gu: {
    namaste: ['નમસ્તે'],
    kem: ['કેમ'],
    cho: ['છો'],
    chho: ['છો'],
    majama: ['મજામાં'],
    gujarat: ['ગુજરાત'],
    gujarati: ['ગુજરાતી'],
    aabhar: ['આભાર'],
    maru: ['મારું'],
    naam: ['નામ'],
  },
  ta: {
    vanakkam: ['வணக்கம்'],
    nandri: ['நன்றி'],
    tamil: ['தமிழ்'],
    chennai: ['சென்னை'],
    eppadi: ['எப்படி'],
    nalla: ['நல்ல'],
    naan: ['நான்'],
    peyar: ['பெயர்'],
  },
  te: {
    namaskaram: ['నమస్కారం'],
    dhanyavadalu: ['ధన్యవాదాలు'],
    telugu: ['తెలుగు'],
    bagunnara: ['బాగున్నారా'],
    hyderabad: ['హైదరాబాద్'],
    naa: ['నా'],
    peru: ['పేరు'],
  },
  kn: {
    namaskara: ['ನಮಸ್ಕಾರ'],
    dhanyavadagalu: ['ಧನ್ಯವಾದಗಳು'],
    kannada: ['ಕನ್ನಡ'],
    bengaluru: ['ಬೆಂಗಳೂರು'],
    hegiddira: ['ಹೇಗಿದ್ದೀರಾ'],
    nanna: ['ನನ್ನ'],
    hesaru: ['ಹೆಸರು'],
  },
  ml: {
    namaskaram: ['നമസ്കാരം'],
    nanni: ['നന്ദി'],
    malayalam: ['മലയാളം'],
    kerala: ['കേരളം'],
    sukhamano: ['സുഖമാണോ'],
    ente: ['എന്റെ'],
    peru: ['പേര്'],
  },
  or: {
    namaskar: ['ନମସ୍କାର'],
    dhanyabad: ['ଧନ୍ୟବାଦ'],
    odia: ['ଓଡ଼ିଆ'],
    odisha: ['ଓଡ଼ିଶା'],
    kemiti: ['କେମିତି'],
    achanti: ['ଅଛନ୍ତି'],
    mora: ['ମୋର'],
    naa: ['ନାଁ'],
  },
};

// ============================================================================
// ARABIC, URDU, RUSSIAN & JAPANESE TRANSLITERATION
// ============================================================================

const ARABIC_DICT = {
  salam: ['سلام', 'سالم'],
  salaam: ['سلام'],
  marhaba: ['مرحبا'],
  shukran: ['شكرا', 'شكراً'],
  ahlan: ['أهلا'],
  habibi: ['حبيبي'],
  allah: ['الله'],
  inshallah: ['إن شاء الله'],
  arabic: ['العربية'],
  dubai: ['دبي'],
  naam: ['نعم'],
  la: ['لا'],
};

const URDU_DICT = {
  salam: ['سلام'],
  salaam: ['سلام'],
  shukriya: ['شکریہ'],
  urdu: ['اردو'],
  pakistan: ['پاکستان'],
  lahore: ['لاہور'],
  karachi: ['کراچی'],
  namaste: ['نمستے'],
  khush: ['خوش'],
  pyar: ['پیار'],
  dost: ['دوست'],
  mohabbat: ['محبت'],
  zindagi: ['زندگی'],
  mera: ['میرا'],
  naam: ['نام'],
  aap: ['آپ'],
  kaise: ['کیسے'],
  hain: ['ہیں'],
};

const RUSSIAN_DICT = {
  privet: ['привет'],
  spasibo: ['спасибо'],
  mir: ['мир'],
  moskva: ['москва'],
  rossiya: ['россия'],
  da: ['да'],
  net: ['нет'],
  druzya: ['друзья'],
  lubov: ['любовь'],
};

const RU_MULTI = [
  ['shch', 'щ'],
  ['zh', 'ж'],
  ['kh', 'х'],
  ['ts', 'ц'],
  ['ch', 'ч'],
  ['sh', 'ш'],
  ['yu', 'ю'],
  ['ya', 'я'],
  ['yo', 'ё'],
  ['ye', 'е'],
];

const RU_SINGLE = {
  a: 'а', b: 'б', v: 'в', w: 'в', g: 'г', d: 'д', e: 'е', z: 'з', i: 'и', y: 'й',
  k: 'к', l: 'л', m: 'м', n: 'н', o: 'о', p: 'п', r: 'р', s: 'с', t: 'т', u: 'у',
  f: 'ф', c: 'к', q: 'к', j: 'ж', h: 'х', x: 'кс',
};

function transliterateToCyrillic(raw) {
  const word = raw.toLowerCase();
  let i = 0;
  let out = '';
  while (i < word.length) {
    let matched = false;
    for (const [rom, cyr] of RU_MULTI) {
      if (word.startsWith(rom, i)) {
        out += cyr;
        i += rom.length;
        matched = true;
        break;
      }
    }
    if (matched) continue;
    out += RU_SINGLE[word[i]] || word[i];
    i += 1;
  }
  return out;
}

const JAPANESE_DICT = {
  konnichiwa: ['こんにちは', '今日は'],
  arigatou: ['ありがとう'],
  arigato: ['ありがとう'],
  ohayou: ['おはよう'],
  sayonara: ['さよなら'],
  nihon: ['にほん', '日本'],
  sakura: ['さくら', '桜'],
  tokyo: ['とうきょう', '東京'],
  kawaii: ['かわいい'],
  sushi: ['すし'],
};

const JA_ROMAJI = [
  ['sha', 'しゃ'], ['shu', 'しゅ'], ['sho', 'しょ'],
  ['cha', 'ちゃ'], ['chu', 'ちゅ'], ['cho', 'ちょ'],
  ['kya', 'きゃ'], ['kyu', 'きゅ'], ['kyo', 'きょ'],
  ['shi', 'し'], ['chi', 'ち'], ['tsu', 'つ'], ['fu', 'ふ'],
  ['ka', 'か'], ['ki', 'き'], ['ku', 'く'], ['ke', 'け'], ['ko', 'こ'],
  ['sa', 'さ'], ['su', 'す'], ['se', 'せ'], ['so', 'そ'],
  ['ta', 'た'], ['te', 'て'], ['to', 'と'],
  ['na', 'な'], ['ni', 'に'], ['nu', 'ぬ'], ['ne', 'ね'], ['no', 'の'],
  ['ha', 'は'], ['hi', 'ひ'], ['he', 'へ'], ['ho', 'ほ'],
  ['ma', 'ま'], ['mi', 'み'], ['mu', 'む'], ['me', 'め'], ['mo', 'も'],
  ['ya', 'や'], ['yu', 'ゆ'], ['yo', 'よ'],
  ['ra', 'ら'], ['ri', 'り'], ['ru', 'る'], ['re', 'れ'], ['ro', 'ろ'],
  ['wa', 'わ'], ['wo', 'を'],
  ['ga', 'が'], ['gi', 'ぎ'], ['gu', 'ぐ'], ['ge', 'げ'], ['go', 'ご'],
  ['za', 'ざ'], ['ji', 'じ'], ['zu', 'ず'], ['ze', 'ぜ'], ['zo', 'ぞ'],
  ['da', 'だ'], ['de', 'で'], ['do', 'ど'],
  ['ba', 'ば'], ['bi', 'び'], ['bu', 'ぶ'], ['be', 'べ'], ['bo', 'ぼ'],
  ['pa', 'ぱ'], ['pi', 'ぴ'], ['pu', 'ぷ'], ['pe', 'ぺ'], ['po', 'ぽ'],
  ['a', 'あ'], ['i', 'い'], ['u', 'う'], ['e', 'え'], ['o', 'お'],
  ['n', 'ん'],
];

function transliterateToHiragana(raw) {
  const word = raw.toLowerCase();
  let i = 0;
  let out = '';
  while (i < word.length) {
    let matched = false;
    for (const [rom, kana] of JA_ROMAJI) {
      if (word.startsWith(rom, i)) {
        out += kana;
        i += rom.length;
        matched = true;
        break;
      }
    }
    if (matched) continue;
    out += word[i];
    i += 1;
  }
  return out;
}

// ============================================================================
// PUBLIC API
// ============================================================================

/**
 * Returns ranked transliteration suggestions for a Roman word token.
 * @param {string} romanToken
 * @param {string} lang
 * @returns {string[]}
 */
export function getTransliterationSuggestions(romanToken, lang) {
  const clean = (romanToken || '').trim();
  if (!clean || !/^[A-Za-z']+$/.test(clean)) {
    return [];
  }

  const langMeta = INPUT_LANGUAGES.find((l) => l.id === lang);
  if (!langMeta || langMeta.mode === 'direct') {
    return [];
  }

  const lower = clean.toLowerCase();
  const candidates = [];
  const pushUnique = (val) => {
    if (val && !candidates.includes(val)) {
      candidates.push(val);
    }
  };

  if (lang === 'hi') {
    const dictMatches = HINDI_DICT[lower];
    if (dictMatches) {
      dictMatches.forEach(pushUnique);
    }
    pushUnique(transliterateToDevanagari(lower, { retroflex: false }));
    const retro = transliterateToDevanagari(lower, { retroflex: true });
    pushUnique(retro);

    // Prefix dictionary matches if token is >= 2 chars
    if (lower.length >= 2 && candidates.length < 5) {
      for (const [key, vals] of Object.entries(HINDI_DICT)) {
        if (key.startsWith(lower) && key !== lower) {
          vals.forEach((v) => {
            if (candidates.length < 6) pushUnique(v);
          });
        }
      }
    }
    // Keep raw Roman word as final escape-hatch option
    pushUnique(clean);
    return candidates.slice(0, 6);
  }

  if (lang === 'pa') {
    const dictMatches = PUNJABI_DICT[lower];
    if (dictMatches) {
      dictMatches.forEach(pushUnique);
    }
    pushUnique(transliterateToGurmukhi(lower, { retroflex: false }));
    const retro = transliterateToGurmukhi(lower, { retroflex: true });
    pushUnique(retro);

    if (lower.length >= 2 && candidates.length < 5) {
      for (const [key, vals] of Object.entries(PUNJABI_DICT)) {
        if (key.startsWith(lower) && key !== lower) {
          vals.forEach((v) => {
            if (candidates.length < 6) pushUnique(v);
          });
        }
      }
    }
    pushUnique(clean);
    return candidates.slice(0, 6);
  }

  if (lang === 'mr') {
    const extraDict = EXTRA_INDIC_DICTS.mr;
    if (extraDict[lower]) extraDict[lower].forEach(pushUnique);
    if (HINDI_DICT[lower]) HINDI_DICT[lower].forEach(pushUnique);
    pushUnique(transliterateToDevanagari(lower, { retroflex: false }));
    pushUnique(transliterateToDevanagari(lower, { retroflex: true }));
    pushUnique(clean);
    return candidates.slice(0, 6);
  }

  if (INDIC_BLOCK_OFFSETS[lang]) {
    const extraDict = EXTRA_INDIC_DICTS[lang] || {};
    if (extraDict[lower]) extraDict[lower].forEach(pushUnique);
    const devBase = transliterateToDevanagari(lower, { retroflex: false });
    pushUnique(convertDevanagariToBrahmic(devBase, lang));
    const devRetro = transliterateToDevanagari(lower, { retroflex: true });
    pushUnique(convertDevanagariToBrahmic(devRetro, lang));
    pushUnique(clean);
    return candidates.slice(0, 6);
  }

  if (lang === 'ar') {
    if (ARABIC_DICT[lower]) ARABIC_DICT[lower].forEach(pushUnique);
    if (lower.length >= 2) {
      for (const [k, vals] of Object.entries(ARABIC_DICT)) {
        if (k.startsWith(lower) && k !== lower) vals.forEach((v) => candidates.length < 5 && pushUnique(v));
      }
    }
    if (candidates.length === 0) return [];
    pushUnique(clean);
    return candidates.slice(0, 6);
  }

  if (lang === 'ur') {
    if (URDU_DICT[lower]) URDU_DICT[lower].forEach(pushUnique);
    if (lower.length >= 2) {
      for (const [k, vals] of Object.entries(URDU_DICT)) {
        if (k.startsWith(lower) && k !== lower) vals.forEach((v) => candidates.length < 5 && pushUnique(v));
      }
    }
    if (candidates.length === 0) return [];
    pushUnique(clean);
    return candidates.slice(0, 6);
  }

  if (lang === 'ru') {
    if (RUSSIAN_DICT[lower]) RUSSIAN_DICT[lower].forEach(pushUnique);
    pushUnique(transliterateToCyrillic(lower));
    pushUnique(clean);
    return candidates.slice(0, 6);
  }

  if (lang === 'ja') {
    if (JAPANESE_DICT[lower]) JAPANESE_DICT[lower].forEach(pushUnique);
    pushUnique(transliterateToHiragana(lower));
    pushUnique(clean);
    return candidates.slice(0, 6);
  }

  return [];
}

/**
 * Finds the active ASCII Roman word immediately before `caretPos`.
 * Never touches already-committed Unicode characters.
 * @param {string} text
 * @param {number} caretPos
 * @returns {{ token: string, start: number, end: number } | null}
 */
export function extractRomanTokenBeforeCaret(text, caretPos) {
  if (typeof text !== 'string' || caretPos == null || caretPos <= 0) return null;
  const before = text.slice(0, caretPos);
  const match = before.match(/([A-Za-z']+)$/);
  if (!match) return null;
  const token = match[1];
  return {
    token,
    start: caretPos - token.length,
    end: caretPos,
  };
}

