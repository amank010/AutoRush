/**
 * Auto-rickshaw liveries, and each one's place in the garage economy.
 *
 * stats     base multipliers (speed, acceleration, grip). CPU rivals always
 *           drive the base auto; only the player's own auto gets upgrades.
 * maxStats  the same auto with all five upgrade levels in every stat.
 * price     points to unlock (0: owned from the start).
 * upgrade   cost of the first level of each stat; each further level costs
 *           `growth` times the one before, so every auto upgrades at its own
 *           rate — the premium autos are dearer to tune but go further.
 */
import { CITIES } from '../track/cities.js';

export const LIVERIES = [
  {
    id: 'classic',
    tag: 'मेरा भारत महान',
    name: 'Dilli Classic',
    tagline: 'The green-yellow CNG legend of Delhi NCR',
    body: '#1e8c4e',
    roof: '#f6c62a',
    trim: '#f6c62a',
    stripe: '#e8403a',
    seat: '#7a2e2e',
    shirt: '#b8a06a',
    slogan: 'KEEP DISTANCE',
    plate: 'HR 26 CN 4207',
    stats: { topSpeed: 1.0, accel: 1.0, handling: 1.0 },
    maxStats: { topSpeed: 1.08, accel: 1.12, handling: 1.1 },
    tier: 'STARTER',
    price: 0,
    upgrade: { topSpeed: 720, accel: 600, handling: 480, growth: 1.45 },
  },
  {
    id: 'mumbai',
    tag: 'आज नगद कल उधार',
    name: 'Mumbai Kaali-Peeli',
    tagline: 'Black & yellow, zero patience',
    body: '#1f1f26',
    roof: '#f6c62a',
    trim: '#f6c62a',
    stripe: '#f6c62a',
    seat: '#3a3a48',
    shirt: '#8a95a6',
    slogan: 'HORN OK PLEASE',
    plate: 'MH 02 AB 1987',
    stats: { topSpeed: 0.98, accel: 1.06, handling: 0.99 },
    maxStats: { topSpeed: 1.06, accel: 1.17, handling: 1.08 },
    tier: 'STARTER',
    price: 0,
    upgrade: { topSpeed: 770, accel: 530, handling: 580, growth: 1.45 },
  },
  {
    id: 'pink',
    tag: 'देखो मगर प्यार से',
    name: 'Pink Rani',
    tagline: 'Quick hands, quicker turns',
    body: '#ff4f9a',
    roof: '#ffe0ef',
    trim: '#ffffff',
    stripe: '#ffffff',
    seat: '#b81d5e',
    shirt: '#f1e3c8',
    slogan: 'माँ का आशीर्वाद',
    plate: 'HR 55 PK 0508',
    stats: { topSpeed: 0.99, accel: 1.03, handling: 1.09 },
    maxStats: { topSpeed: 1.08, accel: 1.14, handling: 1.21 },
    tier: 'STREET',
    price: 6000,
    upgrade: { topSpeed: 960, accel: 840, handling: 670, growth: 1.5 },
  },
  {
    id: 'electric',
    tag: 'बिजली की रफ़्तार',
    name: 'Bijli Blue',
    tagline: 'Electric torque, whisper quiet',
    body: '#2463d6',
    roof: '#e9f2ff',
    trim: '#3ee0ff',
    stripe: '#3ee0ff',
    seat: '#1b2a4a',
    shirt: '#d8dde6',
    slogan: 'ZERO POLLUTION',
    plate: 'DL 1R EV 2030',
    stats: { topSpeed: 1.01, accel: 1.13, handling: 1.04 },
    maxStats: { topSpeed: 1.11, accel: 1.28, handling: 1.16 },
    tier: 'PRO',
    price: 24000,
    upgrade: { topSpeed: 1440, accel: 1080, handling: 1200, growth: 1.55 },
  },
  {
    id: 'raja',
    tag: 'राजा की सवारी',
    name: 'Raja Red',
    tagline: 'Gold trim, top speed, no brakes',
    body: '#c8242b',
    roof: '#1d1d22',
    trim: '#e8b33c',
    stripe: '#e8b33c',
    seat: '#5a1a1a',
    shirt: '#e9e2cf',
    slogan: 'बुरी नज़र वाले तेरा मुँह काला',
    plate: 'HR 26 RJ 0001',
    stats: { topSpeed: 1.07, accel: 1.0, handling: 0.97 },
    maxStats: { topSpeed: 1.21, accel: 1.19, handling: 1.17 },
    tier: 'LEGEND',
    price: 36000,
    upgrade: { topSpeed: 1560, accel: 1440, handling: 1320, growth: 1.6 },
  },
  {
    id: 'neon',
    tag: 'रात का राही',
    name: 'Neon Tuk',
    tagline: 'Cyber City after dark',
    body: '#6b2bff',
    roof: '#241440',
    trim: '#3dfcff',
    stripe: '#ff3fae',
    seat: '#241440',
    shirt: '#2a2a3a',
    slogan: 'USE DIPPER AT NIGHT',
    plate: 'HR 26 NE 0N0N',
    stats: { topSpeed: 1.04, accel: 1.04, handling: 1.02 },
    maxStats: { topSpeed: 1.15, accel: 1.19, handling: 1.14 },
    tier: 'PRO',
    price: 16800,
    upgrade: { topSpeed: 1250, accel: 1080, handling: 1010, growth: 1.55 },
  },
  {
    id: 'sunshine',
    tag: 'जय हो',
    name: 'Chennai Sunshine',
    tagline: 'All-yellow, all-rounder',
    body: '#ffc21a',
    roof: '#1d1d22',
    trim: '#1d1d22',
    stripe: '#1d1d22',
    seat: '#3a2a1a',
    shirt: '#f0f0f0',
    slogan: 'जय माता दी',
    plate: 'TN 09 AU 7777',
    stats: { topSpeed: 1.0, accel: 1.0, handling: 1.02 },
    maxStats: { topSpeed: 1.07, accel: 1.1, handling: 1.13 },
    tier: 'STARTER',
    price: 0,
    upgrade: { topSpeed: 720, accel: 670, handling: 480, growth: 1.45 },
  },
  {
    id: 'tiger',
    tag: 'बाघ की चाल',
    name: 'Bengal Tiger',
    tagline: 'Orange blur on MG Road',
    body: '#ff7a1a',
    roof: '#1d1d22',
    trim: '#ffffff',
    stripe: '#1d1d22',
    seat: '#1d1d22',
    shirt: '#c9c2a8',
    slogan: 'SOUND HORN',
    plate: 'WB 04 TG 3131',
    stats: { topSpeed: 1.03, accel: 1.02, handling: 1.0 },
    maxStats: { topSpeed: 1.14, accel: 1.16, handling: 1.13 },
    tier: 'STREET',
    price: 10800,
    upgrade: { topSpeed: 1080, accel: 910, handling: 910, growth: 1.5 },
  },
  {
    // Indonesia's: the orange three-wheeler of Jakarta's streets, built as its
    // own kit on our auto (vehicles/bajajKit.js: bullet lamps, half-doors,
    // chrome rails, steel wheels)
    id: 'oranye',
    tag: 'RODA TIGA JAYA',
    kit: 'bajaj',
    name: 'Jakarta Oranye',
    tagline: 'Two-stroke orange from the streets of Jakarta',
    body: '#f2561d',
    roof: '#1b1c1f',
    trim: '#1f55c9',
    stripe: '#f3d51b',
    seat: '#2257c4',
    rim: '#2a9d8f',
    shirt: '#b2464f',
    slogan: 'HATI-HATI DI JALAN',
    band: 'SUKSES SELALU',
    route: 'SIAP ANTAR KE MANA SAJA',
    plate: 'B 1945 JK',
    stats: { topSpeed: 1.02, accel: 1.06, handling: 1.0 },
    maxStats: { topSpeed: 1.13, accel: 1.22, handling: 1.12 },
    tier: 'STREET',
    price: 14400,
    upgrade: { topSpeed: 1080, accel: 960, handling: 910, growth: 1.5 },
  },
  {
    // Dr. D's: the Doomsday event's boss (race/doomsday.js), won by wrecking him before the
    // clock runs out, never sold (`reward`), and kept for good once won, after the event too.
    // Riveted gunmetal armour with gold trim over our auto, a torn green canvas canopy and
    // cape, green eyes for lamps, a spiked bumper, twin pipes (vehicles/drdKit.js)
    id: 'drd',
    tag: 'DOOMSDAY',
    kit: 'drd',
    reward: 'doomsday',
    name: 'Dr. D',
    tagline: 'Twin pipes, twice the nitro, won off the boss', // (12 Dec: its boost, nitroBoost, said where it's seen)
    body: '#3b4045',
    roof: '#1d5a35',
    trim: '#b48a3a',
    stripe: '#38e889',
    seat: '#2b2521',
    rim: '#2b2e33',
    shirt: '#26332a',
    slogan: 'FEAR THE CLOCK',
    plate: 'DR 0 D 2026',
    stats: { topSpeed: 1.07, accel: 1.07, handling: 1.04 },
    maxStats: { topSpeed: 1.2, accel: 1.24, handling: 1.17 },
    // (its two side pipes: twice any other auto's boost when the player drives it, Vehicle.step:
    // nitro adds twice the speed over its top and pushes twice as hard; the user, 12 Dec)
    nitroBoost: 2,
    tier: 'BOSS',
    price: 0,
    upgrade: { topSpeed: 1560, accel: 1440, handling: 1320, growth: 1.6 },
  },
  // ---- the Christmas event's three (race/christmas.js): won on Park Street, kept for good, never
  // sold (reward); dressed by vehicles/xmasKits.js (`xmas`). Barasingha and Taara drive as the
  // Dilli Classic (a look, not an edge); Christmas Baba as Dr. D, without his pipes (the user's
  // pick, 21 Dec 2026)
  {
    id: 'barasingha',
    tag: 'हिरन की रफ़्तार',
    // (the rear panel's words in the player's language, Settings → Language / where they are: tagText)
    tags: { en: 'FAST AS A DEER', ta: 'மான் வேகம்', te: 'జింక వేగం', kn: 'ಜಿಂಕೆ ವೇಗ', mr: 'हरणाचा वेग', id: 'SECEPAT RUSA' },
    xmas: 'deer',
    reward: 'christmas',
    name: 'Barasingha',
    tagline: "The reindeer auto, named after India's own antlered deer",
    body: '#7b4a2a',
    roof: '#5b3620',
    trim: '#efe0c2',
    stripe: '#efe0c2',
    seat: '#4a2c1a',
    rim: '#3b2416',
    shirt: '#2f6b3a',
    slogan: 'DASHER',
    plate: 'WB 25 RD 0008',
    stats: { topSpeed: 1.0, accel: 1.0, handling: 1.0 },
    maxStats: { topSpeed: 1.08, accel: 1.12, handling: 1.1 },
    tier: 'CHRISTMAS',
    price: 0,
    upgrade: { topSpeed: 720, accel: 600, handling: 480, growth: 1.45 },
  },
  {
    id: 'taara',
    tag: 'शुभ बड़ा दिन',
    tags: { en: "SEASON'S GREETINGS", ta: 'கிறிஸ்துமஸ் வாழ்த்துகள்', te: 'క్రిస్మస్ శుభాకాంక్షలు', kn: 'ಕ್ರಿಸ್ಮಸ್ ಶುಭಾಶಯಗಳು', mr: 'नाताळच्या शुभेच्छा', id: 'SALAM NATAL' },
    xmas: 'star',
    reward: 'christmas',
    name: 'Taara',
    tagline: 'A Christmas tree on three wheels, its star lantern lit',
    body: '#0f5a3a',
    roof: '#0f5a3a',
    trim: '#e0b13c',
    stripe: '#d4102a',
    seat: '#5a1220',
    rim: '#e0b13c',
    shirt: '#f4f1ea',
    slogan: 'MERRY CHRISTMAS',
    plate: 'WB 25 XM 2412',
    stats: { topSpeed: 1.0, accel: 1.0, handling: 1.0 },
    maxStats: { topSpeed: 1.08, accel: 1.12, handling: 1.1 },
    tier: 'CHRISTMAS',
    price: 0,
    upgrade: { topSpeed: 720, accel: 600, handling: 480, growth: 1.45 },
  },
  {
    id: 'christmas-baba',
    tag: 'बड़ा दिन मुबारक',
    tags: { en: 'HAPPY CHRISTMAS', ta: 'இனிய கிறிஸ்துமஸ்', te: 'శుభ క్రిస్మస్', kn: 'ಶುಭ ಕ್ರಿಸ್ಮಸ್', mr: 'शुभ नाताळ', id: 'SELAMAT NATAL' },
    xmas: 'santa',
    reward: 'christmas',
    name: 'Christmas Baba',
    tagline: "Santa's auto: his hat for a canopy, sleigh rails, a sack of presents",
    body: '#c4122f',
    roof: '#c4122f',
    trim: '#e0b13c',
    stripe: '#ffffff',
    seat: '#6d0f1c',
    rim: '#e0b13c',
    shirt: '#c4122f',
    slogan: 'HO HO HO',
    plate: 'WB 25 XM 2512',
    stats: { topSpeed: 1.07, accel: 1.07, handling: 1.04 },
    maxStats: { topSpeed: 1.2, accel: 1.24, handling: 1.17 },
    tier: 'CHRISTMAS',
    price: 0,
    upgrade: { topSpeed: 1560, accel: 1440, handling: 1320, growth: 1.6 },
  },
  {
    // Thailand's: Bangkok's tuk-tuk, a body of its own (vehicles/tuktukKit.js: three round lamps,
    // the windscreen in a surround of another colour, open sides, a pleated bench over a chrome
    // rack, a canopy with a fringe and a TAXI lamp). Bought with coins, at the price of Indonesia's
    // (the user's call, 27 Dec 2026). mask: the surround; accent: piping, fringe; lining: the canopy's inside; glow: the
    // line of light under it by night. (Last in the list: saves name an auto by its place in it)
    id: 'tuktuk',
    tag: 'สายฟ้าเยาวราช',
    tagLatin: 'SAI FAH YAOWARAT',
    kit: 'tuktuk',
    name: 'Bangkok Sai Fah',
    tagline: 'Yaowarat lightning: a real Bangkok tuk-tuk',
    body: '#1b4db3',
    mask: '#f3b51f',
    roof: '#25272d',
    trim: '#f3b51f',
    stripe: '#e8402c',
    accent: '#e2352a',
    lining: '#a3173a',
    seat: '#1f63c8',
    rim: '#f0b21c',
    ink: '#e0322a',
    glow: '#ff3aa6',
    shirt: '#8fb3d9',
    slogan: 'THANK YOU',
    plate: 'สก 4281',
    stats: { topSpeed: 1.04, accel: 1.04, handling: 1.0 },
    maxStats: { topSpeed: 1.15, accel: 1.19, handling: 1.12 },
    tier: 'STREET',
    price: 14400,
    upgrade: { topSpeed: 1080, accel: 960, handling: 910, growth: 1.5 },
  },
];

/** Which country's cities each kit auto is from (CITIES country). */
const KIT_COUNTRY = { bajaj: 'id', tuktuk: 'th' };
/** Which engine an auto has, for its sound (core/audio.js ENGINES). */
export const engineOf = (lv) => (lv?.kit === 'tuktuk' ? 'triple' : 'single');

/** The country whose own auto this is ('id', 'th'), else null. */
export const autoCountry = (lv) => KIT_COUNTRY[lv?.kit] || null;

/**
 * Whether the garage offers a livery: a country's own auto (lv.kit) only in a
 * build that has one of its cities (the Android app leaves a city out until
 * it has been tried on phones: track/cities.js HIDDEN_CITIES). It still draws
 * if a bot online drives it. An event's prize (lv.reward) only to a player who
 * won it (owns: id => bool; none, as for what's on sale: never).
 */
export const liveryOffered = (lv, owns = null) => {
  // (an event's prize, lv.reward: never for sale; in the garage once won)
  if (lv?.reward) return typeof owns === 'function' && !!owns(lv.id);
  return !lv?.kit || CITIES.some((c) => c.country === autoCountry(lv));
};

/**
 * The words on an auto's rear panel for a player talking `lang` (progress/talkLang.js: Settings →
 * Language, else where they are): the Christmas autos' own in Hinglish's Hindi, Tamil, Telugu,
 * Kannada, Marathi, Bahasa and English (outside India: never Hindi, the user's rule of 11 Dec;
 * the user, 22 Dec). Every other auto keeps its one tag, as it's painted.
 */
export const tagText = (lv, lang = 'hi') => (lv?.tags ? (lang === 'hi' ? lv.tag : lv.tags[lang] || lv.tags.en) : lv?.tag);

export const CPU_NAMES = ['Raju', 'Pappu', 'Bunty', 'Chintu', 'Guddu', 'Sonu', 'Tinku', 'Babloo', 'Munna', 'Pinky'];
/** The rivals' names in Indonesia (Bandung's are Sundanese names, Asep, Ujang, Cecep, with the country's commonest). */
export const CPU_NAMES_ID = ['Asep', 'Ujang', 'Cecep', 'Budi', 'Agus', 'Joko', 'Dedi', 'Wahyu', 'Yanto', 'Rudi'];
/** The rivals' names in Thailand: the short names Thais go by (Lek, Noi, Daeng), and a few first names. */
export const CPU_NAMES_TH = ['Somchai', 'Lek', 'Noi', 'Daeng', 'Dam', 'Chai', 'Ton', 'Somsak', 'Nok', 'Preecha'];

/**
 * The rivals in an Indonesian city drive the Indonesian auto (kit 'bajaj'),
 * in the colours its fleets run in: Jakarta's orange (blue, green or white
 * striped) and the newer blue gas ones. Not in the garage; built the first
 * time a race there needs them (Game._gridAutos). Stock stats.
 */
const BASE_STATS = { stats: { topSpeed: 1.0, accel: 1.0, handling: 1.0 }, maxStats: { topSpeed: 1.0, accel: 1.0, handling: 1.0 }, tier: 'STARTER', price: 0, upgrade: { topSpeed: 0, accel: 0, handling: 0, growth: 1 } };
export const INDO_RIVALS = [
  { id: 'id-oranye-1', tag: 'SI BOLANG', body: '#f2561d', roof: '#1b1c1f', trim: '#1f55c9', stripe: '#f3d51b', seat: '#2257c4', rim: '#2a9d8f', shirt: '#3b6fb6', slogan: 'HATI-HATI DI JALAN', band: 'SABAR', route: 'TRAYEK 08  KOTA - SENEN', plate: 'B 2081 TU' },
  { id: 'id-oranye-2', tag: 'KUDA BESI', body: '#e9481b', roof: '#2c3326', trim: '#2e8b57', stripe: '#f4f1e8', seat: '#2e8b57', rim: '#d8d2c4', shirt: '#e9e2cf', slogan: 'DOA IBU', band: 'RIZKI LANCAR', route: 'TRAYEK 12  TANAH ABANG', plate: 'B 2349 PK' },
  { id: 'id-biru-1', tag: 'NGEBUT DIKIT', body: '#1f62c8', roof: '#141518', trim: '#f4f1e8', stripe: '#9bd0ff', seat: '#16397f', rim: '#c9ccd2', shirt: '#2f3238', slogan: 'GAS TERUS', band: 'BAHAN BAKAR GAS', route: 'B B G', plate: 'B 2706 GA' },
  { id: 'id-oranye-3', tag: 'ANAK BANDUNG', body: '#f06424', roof: '#262a33', trim: '#123c9c', stripe: '#ffe14d', seat: '#1f55c9', rim: '#1f8a70', shirt: '#c79a3a', slogan: 'PULANG MALU TAK PULANG RINDU', band: 'SUKSES', route: 'TRAYEK 05  BLOK M', plate: 'B 2514 KR' },
  { id: 'id-oranye-4', tag: 'MACAN JALANAN', body: '#d94a1e', roof: '#3a2a22', trim: '#f4f1e8', stripe: '#1f55c9', seat: '#7a2e2e', rim: '#2a9d8f', shirt: '#5e8c4a', slogan: 'SANTAI SAJA', band: 'BISMILLAH', route: 'TRAYEK 02  KAMPUNG MELAYU', plate: 'B 2187 BJ' },
  { id: 'id-biru-2', tag: 'SEMANGAT PAGI', body: '#2a5bd7', roof: '#1b1c1f', trim: '#f3d51b', stripe: '#f4f1e8', seat: '#1d2f6b', rim: '#9aa0a8', shirt: '#b2464f', slogan: 'JANGAN LUPA BAHAGIA', band: 'TERIMA KASIH', route: 'B B G', plate: 'B 2462 GS' },
  { id: 'id-oranye-5', tag: 'RODA TIGA', body: '#f25d14', roof: '#232427', trim: '#1aa39a', stripe: '#ffffff', seat: '#1aa39a', rim: '#f4f1e8', shirt: '#7a5aa6', slogan: 'RAJA JALANAN', band: 'MAJU TERUS', route: 'TRAYEK 15  PASAR BARU', plate: 'B 2930 RA' },
].map((lv) => ({ kit: 'bajaj', name: lv.id, tagline: '', ...BASE_STATS, ...lv }));

/**
 * The rivals in a Thai city: seven Bangkok tuk-tuks (kit 'tuktuk'), no two of a colour, a few words
 * across each one's back as they're painted there. Stock stats, not in the garage.
 */
export const THAI_RIVALS = [
  // (take it easy; the golden dragon; the city of smiles; the north star)
  { id: 'th-green', tag: 'ใจเย็นๆ', tagLatin: 'JAI YEN YEN', body: '#137a4b', mask: '#f4f1e8', roof: '#1d2f6e', trim: '#f3c321', stripe: '#f4f1e8', accent: '#f3c321', lining: '#157a5a', seat: '#1a8f57', rim: '#f4f1e8', ink: '#137a4b', glow: '#2dff9a', shirt: '#9db9d6', plate: 'สก 7315' },
  { id: 'th-red', tag: 'มังกรทอง', tagLatin: 'MANGKON THONG', body: '#c51d22', mask: '#f3b51f', roof: '#23242a', trim: '#f3b51f', stripe: '#ffd75a', accent: '#f3b51f', lining: '#1f3f8f', seat: '#b3161c', rim: '#f3b51f', ink: '#d89a12', glow: '#ff7a1f', shirt: '#e9e2cf', plate: 'สข 2094' },
  { id: 'th-yellow', tag: 'สยามเมืองยิ้ม', tagLatin: 'SIAM SMILE', body: '#f0b41a', mask: '#1b4db3', roof: '#1b4db3', trim: '#1b4db3', stripe: '#c51d22', accent: '#1b4db3', lining: '#c2571a', seat: '#e39a12', rim: '#c51d22', ink: '#1b4db3', glow: '#35b8ff', shirt: '#6f93bd', plate: 'สก 5562' },
  { id: 'th-purple', tag: 'ดาวเหนือ', tagLatin: 'DAO NUEA', body: '#6b2fa0', mask: '#f4f1e8', roof: '#2a2140', trim: '#ff9ad0', stripe: '#ff9ad0', accent: '#ff5aa8', lining: '#4a1f7a', seat: '#7d3cc0', rim: '#f4f1e8', ink: '#8a3cd0', glow: '#b45aff', shirt: '#8fb3d9', plate: 'สข 6830' },
  // (a cool breeze; the tiger who seldom smiles; the special express)
  { id: 'th-sky', tag: 'สายลมเย็น', tagLatin: 'SAI LOM', body: '#2f9fd6', mask: '#f07a1c', roof: '#6f7780', trim: '#f07a1c', stripe: '#ffffff', accent: '#f07a1c', lining: '#12688f', seat: '#1f7fb5', rim: '#f07a1c', ink: '#e0661a', glow: '#35e0ff', shirt: '#c9d3dc', plate: 'สก 1947' },
  { id: 'th-orange', tag: 'เสือยิ้มยาก', tagLatin: 'SUEA', body: '#e8641a', mask: '#17683f', roof: '#1f3d2c', trim: '#f4f1e8', stripe: '#17683f', accent: '#17683f', lining: '#8f2a12', seat: '#c94f12', rim: '#17683f', ink: '#17683f', glow: '#ffb52e', shirt: '#7fa3c9', plate: 'สข 3408' },
  { id: 'th-maroon', tag: 'ด่วนพิเศษ', tagLatin: 'DUAN PHISET', body: '#5c1626', mask: '#d8b25a', roof: '#17181c', trim: '#d8b25a', stripe: '#d8b25a', accent: '#d8b25a', lining: '#3a0f1a', seat: '#7a1f33', rim: '#d8b25a', ink: '#b98a28', glow: '#ff3a4a', shirt: '#8fb3d9', plate: 'สก 8126' },
].map((lv) => ({ kit: 'tuktuk', name: lv.id, tagline: '', slogan: '', ...BASE_STATS, ...lv }));

/** The rivals' autos and their drivers' names in each country that has its own (Game._gridAutos, _cup). */
export const COUNTRY_RIVALS = { id: INDO_RIVALS, th: THAI_RIVALS };
export const COUNTRY_NAMES = { id: CPU_NAMES_ID, th: CPU_NAMES_TH };
