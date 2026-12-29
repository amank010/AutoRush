import { paintSheet, BRUSH } from './bangkokAtlas.js';
import { DELHI_STATIONS, stationKey } from './signs.js';
import { cells, stops, say, both, board, letters, upright, guide, GREEN, HINDI } from './gurugramSheet.js';

/**
 * Delhi's painted sheets (as gurugramSheet.js, whose brushes and rooms these use), one for New
 * Delhi's avenues and one for the old city's and the station's bazaars, each only what its streets
 * show, so that a phone paints half of Gurugram's: the ministries' steel windows with their coolers
 * and air conditioners, Lutyens' tall casements and green shutters, the old city's framed ones,
 * red sandstone screens, the names over the gates, the green and the blue street-name boards, the
 * bus stops' names, the shops' boards. A place's name is the real one, a shop's is invented.
 */
const { box, lin, flecks, runs } = BRUSH;
const SHEETS = {};
/** town: the bazaars' (Red Fort, New Delhi station); else the avenues'. */
export function delhiSheet(lite, town) {
  const id = (town ? 'town' : 'avenue') + (lite ? ':lite' : '');
  return (SHEETS[id] ||= paintSheet((add) => {
    cells((key, ...a) => (town ? TOWN : AVENUE).test(key) && !OWN.has(key) && add(key, ...a));
    delhi(add, town);
  }, lite, { W: 4096, ppm: 96 }));
}
const SHARED = 'ad_(chai|phone|wed|villa)|p_[a-z]+|ac|vent|police|menu|rail|fence|bar_work|in_lobby2?|b_(chai|momo|dosa|bank[12])';
const AVENUE = new RegExp(`^(${SHARED}|w_(alu2?|cool|warm|band2?|sq2?)|in_bank)$`);
const TOWN = new RegExp(`^(${SHARED}|ad_film|meters|wash|pots|jaali|chev|cage|w_(alu[23]?|cool|warm|grill[23]?|hotel[23]?|band2?)|d_bal[23]?|sh_[a-z]+|in_[a-z]+|wp_[a-z]+|b_[a-z_0-9]+|u_[a-z0-9]+)$`);

/** Boards of Delhi's own, as gurugramSheet.js BOARDS. */
const BOARDS = {
  hard: ['DILLI HARDWARE STORE', 'दिल्ली हार्डवेयर · सैनिटरी', ['#e24a1f', '#b5330f'], '#ffffff', { ink: '#ffe25a', stroke: '#5a1606' }],
  taxi: ['LAL QILA TAXI STAND', 'लाल क़िला टैक्सी स्टैंड', ['#ffd21a', '#f5b800'], '#121212', {}],
  h_runway: ['HOTEL RAIL VIEW', '2 MIN FROM NDLS PLATFORM 1', ['#0d2f66', '#081f45'], '#ffffff', { sub: '2 MIN FROM NDLS PLATFORM 1', ink: '#8fd0ff' }],
  h_udaan: ['HOTEL DILLI DARBAR', 'होटल दिल्ली दरबार', ['#7a1420', '#4f0a12'], '#ffd98a', { weight: 700 }],
  h_safar: ['HOTEL SAFAR', 'ROOMS · AC · WIFI', ['#0f6a5a', '#0a4a3f'], '#ffffff', { sub: 'ROOMS · AC · WIFI', ink: '#ffe49a' }],
  pustak: ['DARYA BOOK DEPOT', 'दरिया बुक डिपो · थोक एवं खुदरा', ['#f7efdc', '#ecdcb6'], '#1d3a7a', { ink: '#a3231d' }],
  surg: ['JEEVAN SURGICALS', 'जीवन सर्जिकल्स · WHOLESALE', ['#ffffff', '#e3f1ee'], '#0a6a5a', { mark: 'plus', ink: '#a3231d' }],
  kebab: ['PURANI DILLI KEBAB', 'पुरानी दिल्ली कबाब · बिरयानी', ['#0f5a34', '#083d22'], '#ffe25a', { stroke: '#052415', ink: '#ffffff' }],
  ittar: ['GULAB ITTAR GHAR', 'गुलाब इत्र घर', ['#5a1236', '#360a20'], '#f0cc78', { weight: 600 }],
  camera: ['CHANDNI CAMERA HOUSE', 'चाँदनी कैमरा · लेंस · मरम्मत', ['#17181c', '#2c2e34'], '#ffffff', { ink: '#ffcf3a', mark: 'eye' }],
  saree: ['BANARASI SAREE KENDRA', 'बनारसी साड़ी केन्द्र', ['#b3123a', '#7c0b28'], '#ffe2a0', { stroke: '#4a0618' }],
  parantha: ['PARANTHE WALI GALI', 'पराँठे वाली गली', ['#ffcf2a', '#f0a800'], '#8c1410', { ink: '#5a1a08' }],
};
const UP = {
  u_hotel1: ['HOTEL', 'DILLI|DARBAR', '#a3121c', '#6d0a12', '#ffffff', '#ffd45a'],
  u_hotel2: ['HOTEL', 'RAIL|VIEW', '#0b3d8c', '#07265a', '#ffffff', '#8fd8ff'],
};
const OWN = new Set([...Object.keys(BOARDS).map((k) => 'b_' + k), ...Object.keys(UP), 'police', 'b_kirana', 'b_press', 'b_tailor', 'b_tiffin', 'b_chicken', 'b_paan', 'b_pg', 'b_rent', 'b_cyber', 'b_bike2']);

/** Letters on a wall or over a gate: [words, colour, edge]. */
const NAMES = {
  l_krishi: ['कृषि भवन KRISHI BHAWAN', '#4a1f16', null],
  l_shastri: ['शास्त्री भवन SHASTRI BHAWAN', '#4a1f16', null],
  l_udyog: ['उद्योग भवन UDYOG BHAWAN', '#4a1f16', null],
  l_rail: ['रेल भवन RAIL BHAWAN', '#4a1f16', null],
  l_parivahan: ['परिवहन भवन PARIVAHAN BHAWAN', '#2a2a2c', null],
  l_akash: ['आकाशवाणी भवन AKASHVANI BHAWAN', '#3a2a1e', null],
  l_patel: ['सरदार पटेल भवन SARDAR PATEL BHAWAN', '#2a2a2c', null],
  l_palika: ['पालिका केन्द्र PALIKA KENDRA', '#f3efe4', null],
  l_kartavya: ['कर्तव्य भवन KARTAVYA BHAVAN', '#4a3222', null],
  l_vanijya: ['वाणिज्य भवन VANIJYA BHAWAN', '#4a1f16', null],
  l_baroda: ['बड़ौदा हाउस BARODA HOUSE', '#4a1f16', null],
  l_jaipur: ['जयपुर हाउस JAIPUR HOUSE', '#4a1f16', null],
  l_bank: ['RESERVE BANK', '#d8b45a', null],
  l_press: ['PRESS TRUST', '#f3efe4', null],
};
/** Street-name boards: [Hindi, English, the foot]. New Delhi's are green, the old city's blue. */
const ROADS = {
  st_sansad: ['संसद मार्ग', 'SANSAD MARG'], st_jantar: ['जंतर मंतर रोड', 'JANTAR MANTAR ROAD'], st_raisina: ['रायसीना रोड', 'RAISINA ROAD'], st_ashoka: ['अशोक रोड', 'ASHOKA ROAD'],
  st_kartavya: ['कर्तव्य पथ', 'KARTAVYA PATH'], st_janpath: ['जनपथ', 'JANPATH'], st_hexagon: ['सी-हेक्सागन', 'C-HEXAGON'], st_prasad: ['डॉ. राजेन्द्र प्रसाद रोड', 'DR RAJENDRA PRASAD ROAD'], st_connaught: ['कनॉट प्लेस', 'CONNAUGHT PLACE'],
};
const BLUE = {
  st_netaji: ['नेताजी सुभाष मार्ग', 'NETAJI SUBHASH MARG'], st_chandni: ['चाँदनी चौक', 'CHANDNI CHOWK'], st_darya: ['दरियागंज', 'DARYAGANJ'], st_spm: ['श्यामा प्रसाद मुखर्जी मार्ग', 'S.P. MUKHERJI MARG'], st_shanti: ['शान्तिवन', 'SHANTIVAN'],
  st_chelms: ['चेम्सफ़ोर्ड रोड', 'CHELMSFORD ROAD'], st_bhav: ['भवभूति मार्ग', 'BHAVBHUTI MARG'], st_minto: ['मिंटो रोड', 'MINTO ROAD'], st_pahar: ['पहाड़गंज', 'PAHARGANJ'], st_connaught: ['कनॉट प्लेस', 'CONNAUGHT PLACE'],
};
/** The bus stops, [Hindi, English], as the map has them. */
const AVENUE_STOPS = {
  n_krishi: ['कृषि भवन', 'Krishi Bhawan'], n_redcross: ['रेड क्रॉस रोड', 'Red Cross Road'], n_akash: ['आकाशवाणी भवन', 'Akashvani Bhawan'], n_parl: ['संसद मार्ग', 'Parliament Street'],
  n_udyog: ['उद्योग भवन', 'Udyog Bhawan'], n_super: ['सुपर बाज़ार', 'Super Bazar'], n_shivaji: ['शिवाजी स्टेडियम', 'Shivaji Stadium'], n_barakhamba: ['बाराखम्बा रोड', 'Barakhamba Road'], n_ngma: ['जयपुर हाउस', 'Jaipur House'], n_baroda: ['बड़ौदा हाउस', 'Baroda House'], n_patiala: ['पटियाला हाउस', 'Patiala House'],
};
const TOWN_STOPS = {
  n_lal: ['लाल क़िला', 'Lal Quila'], n_jama: ['जामा मस्जिद', 'Jama Masjid'], n_vijay: ['विजय घाट', 'Vijay Ghat'], n_super: ['सुपर बाज़ार', 'Super Bazar'], n_kamla: ['कमला मार्केट', 'Kamla Market'],
  n_ndls: ['नई दिल्ली रेलवे स्टेशन', 'New Delhi Rly Station'], n_minto: ['मिंटो रोड', 'Minto Road'], n_marina: ['मरीना होटल', 'Marina Hotel'],
};

/**
 * The direction boards (as gurugramSheet.js GUIDES): the New Delhi council's green ones, the old city's
 * and the highways' blue. Each names what a driver there comes to, each arrow a road that is there.
 */
const JMR = 'Jantar Mantar Road', SM = 'Sansad Marg', NS = 'Netaji Subhash Marg';
const GUIDES = [
  { // ---- the avenues
    g_ashoka: [8.8, { on: GREEN, road: JMR, to: [['विंडसर प्लेस', 'Windsor Place', 'left'], ['रायसीना रोड', 'Raisina Road', 'up']] }],
    g_raisina: [6.4, { on: GREEN, road: JMR, to: [['संसद भवन, विजय चौक', 'Parliament House, Vijay Chowk', 'turnr']] }],
    g_parl: [7.6, { on: GREEN, road: JMR, to: [['संसद भवन', 'Parliament House', 'up'], ['राष्ट्रपति भवन', 'Rashtrapati Bhavan', 'upright']] }],
    g_cp: [7.4, { on: GREEN, road: SM, to: [['पटेल चौक', 'Patel Chowk', 'up'], ['कनॉट प्लेस', 'Connaught Place', 'up']] }],
    g_patel: [9.2, { on: GREEN, road: SM, to: [['गोल डाकखाना', 'Gol Dak Khana', 'left'], ['कनॉट प्लेस', 'Connaught Place', 'up'], ['इंडिया गेट', 'India Gate', 'right']] }],
    g_jantar: [7.4, { on: GREEN, road: SM, to: [['कनॉट प्लेस', 'Connaught Place', 'up'], ['जंतर मंतर', 'Jantar Mantar', 'turnr']] }],
    g_janpath: [7.6, { on: GREEN, road: 'Dr Rajendra Prasad Road', to: [['जनपथ', 'Janpath', 'left'], ['संसद भवन', 'Parliament House', 'up']] }],
    g_sansad: [7.4, { on: GREEN, road: 'Connaught Circus', to: [['संसद मार्ग', 'Sansad Marg', 'left'], ['पंचकुइयाँ रोड', 'Panchkuian Road', 'up']] }],
    g_chelms: [7.4, { on: GREEN, road: 'Connaught Circus', to: [['नई दिल्ली रेलवे स्टेशन', 'New Delhi Rly Station', 'left']] }],
  },
  { // ---- the old city, the station
    g_lalqila: [7.2, { road: NS, to: [['लाल क़िला', 'Red Fort', 'up'], ['कश्मीरी गेट', 'Kashmere Gate', 'up']] }],
    g_chandni: [6.4, { road: NS, to: [['चाँदनी चौक, फतेहपुरी', 'Chandni Chowk, Fatehpuri', 'left']] }],
    g_rajghat: [7.2, { road: 'Mahatma Gandhi Marg', to: [['राजघाट', 'Rajghat', 'up'], ['आई.टी.ओ.', 'ITO', 'up']] }],
    g_jama: [7, { road: 'Nishad Raj Marg', to: [['दरियागंज', 'Daryaganj', 'up'], ['जामा मस्जिद', 'Jama Masjid', 'up']] }],
    g_darya: [8, { road: 'Nishad Raj Marg', to: [['दिल्ली गेट', 'Delhi Gate', 'left'], ['लाल क़िला', 'Red Fort', 'turnr']] }],
    g_ndls: [7.8, { road: 'Chelmsford Road', to: [['पहाड़गंज', 'Paharganj', 'left'], ['नई दिल्ली स्टेशन', 'New Delhi Station', 'up']] }],
    g_ajmeri: [7.4, { road: 'Bhavbhuti Marg', to: [['मिंटो रोड', 'Minto Road', 'up'], ['कनॉट प्लेस', 'Connaught Place', 'up']] }],
    g_chelms: [7.4, { on: GREEN, road: 'Connaught Circus', to: [['नई दिल्ली रेलवे स्टेशन', 'New Delhi Rly Station', 'turnl']] }],
    g_minto: [7, { road: 'Bhavbhuti Marg', to: [['मिंटो रोड, कनॉट प्लेस', 'Minto Road, Connaught Place', 'turnr']] }],
  },
];

const GLASS = ['#5f6d70', '#39464a', '#222b2e'];
/** A steel casement in its frame: n lights across, a fanlight over them, the room dark behind. */
function casement(g, e, w, h, r, { n = 3, frame = '#d9d2bd', top = 0.24, state = 'dark', curtain = '#b9a67c' } = {}) {
  box(g, 0, 0, w, h, frame);
  const t = w * 0.034, q = (w - t) / n;
  for (let i = 0; i < n; i++) for (const [y0, y1] of [[t, h * top], [h * top + t, h - t]]) {
    const x = t + i * q, W = q - t, k = 0.8 + r() * 0.4;
    g.fillStyle = lin(g, x, y0, x + W * 0.5, y1, GLASS);
    g.fillRect(x, y0, W, y1 - y0);
    box(g, x, y0, W, (y1 - y0) * 0.2, `rgba(196,214,220,${0.16 * k})`);
    if (state === 'drawn' && y0 > t) box(g, x, y0, W, (y1 - y0) * (0.55 + r() * 0.45), curtain);
    box(e, x, y0, W, y1 - y0, state === 'lit' ? '#cfe0c8' : state === 'warm' ? '#d8a868' : '#000');
  }
  // (a leaf's own bars, its handle)
  for (let i = 0; i < n; i++) box(g, t + i * q + q * 0.44, h * 0.62, q * 0.05, h * 0.03, '#8f8a78');
  box(g, 0, h - t * 0.6, w, t * 0.6, 'rgba(60,48,34,0.35)');
}
function delhi(add, town) {
  // ---- windows
  for (const [k, o, more] of [
    ['w_gov', {}, 0], ['w_gov2', { state: 'lit' }, 0], ['w_gov3', { state: 'drawn' }, 0], ['w_gov4', { state: 'lit' }, 1], ['w_gov5', { state: 'drawn', curtain: '#8e9c86' }, 2],
  ]) add(k, 1.8, 1.7, (g, e, w, h, r) => {
    casement(g, e, w, h, r, o);
    if (more === 1) {
      // (an air conditioner let into the lower lights)
      box(g, w * 0.36, h * 0.66, w * 0.3, h * 0.3, '#d8d5cb');
      for (let q = 0; q < 6; q++) box(g, w * 0.375, h * (0.69 + q * 0.04), w * 0.19, h * 0.014, '#8b897f');
      box(e, w * 0.36, h * 0.66, w * 0.3, h * 0.3, '#000');
    } else if (more === 2) {
      // (a desert cooler on the sill, its three grass pads)
      box(g, w * 0.06, h * 0.5, w * 0.5, h * 0.48, '#9aa9ad');
      box(g, w * 0.1, h * 0.55, w * 0.42, h * 0.36, '#a58c58');
      for (let q = 0; q < 9; q++) box(g, w * 0.1, h * (0.56 + q * 0.04), w * 0.42, h * 0.012, '#7e8d92');
    }
    flecks(g, 0, 0, w, h, r, 40, 0.16, 0.05);
  });
  for (const [k, state, shut] of [['w_lut', 'dark', 1], ['w_lut2', 'warm', 0], ['w_lut3', 'drawn', 1]]) add(k, 1.9, 2.3, (g, e, w, h, r) => {
    // (a tall casement of small panes, its green louvred shutters folded back either side)
    box(g, 0, 0, w, h, '#efe9dc');
    const a = shut ? w * 0.24 : w * 0.08, W = w - 2 * a, n = 4, m = 5;
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
      const x = a + (W * i) / n + 2, y = h * 0.03 + (h * 0.94 * j) / m + 2;
      g.fillStyle = lin(g, x, y, x + W / n, y + h / m, GLASS);
      g.fillRect(x, y, W / n - 4, (h * 0.94) / m - 4);
      box(e, x, y, W / n - 4, (h * 0.94) / m - 4, state === 'warm' ? '#d8a868' : '#000');
      if (state === 'drawn' && j < 4) box(g, x, y, W / n - 4, (h * 0.94) / m - 4, 'rgba(214,202,170,0.8)');
    }
    if (shut) for (const x of [w * 0.02, w * 0.77]) {
      box(g, x, h * 0.02, w * 0.21, h * 0.96, '#2f5a44');
      for (let q = 0; q < 26; q++) box(g, x + w * 0.025, h * (0.05 + q * 0.035), w * 0.16, h * 0.012, q % 2 ? '#24483a' : '#3f7058');
    }
    void r;
  });
  add('jali', 2.4, 1.6, (g, e, w, h, r) => {
    // (pierced red sandstone: a square lattice with a star at each crossing, the dark behind it)
    box(g, 0, 0, w, h, '#b0644c');
    flecks(g, 0, 0, w, h, r, 260, 0.2, 0.12);
    const n = 9, q = w / n, m = Math.round(h / q);
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * q, y = ((j + 0.5) * h) / m;
      g.fillStyle = '#2c1812';
      g.beginPath();
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4, s = q * (k % 2 ? 0.25 : 0.4);
        k ? g.lineTo(x + Math.cos(a) * s, y + Math.sin(a) * s) : g.moveTo(x + Math.cos(a) * s, y + Math.sin(a) * s);
      }
      g.fill();
      box(g, x - q * 0.34, y + q * 0.3, q * 0.68, 1.6, 'rgba(255,214,190,0.4)');
    }
    box(g, 0, 0, w, 7, '#c27a60');
    box(g, 0, h - 7, w, 7, '#8f4c38');
    void e;
  });
  add('police', 3.2, 1.0, (g, e, w, h) => both(g, e, (c) => {
    box(c, 0, 0, w, h, '#1a3f8f');
    box(c, 0, h * 0.78, w, h * 0.22, '#c4161c');
    say(c, 'DELHI POLICE', w / 2, h * 0.3, w * 0.9, h * 0.4, '#ffffff');
    say(c, 'दिल्ली पुलिस · आपके साथ, आपके लिए', w / 2, h * 0.61, w * 0.88, h * 0.24, '#ffffff', { font: HINDI, weight: 700 });
  }, 0.4));
  // ---- the names of the roads: a plate on two posts
  for (const [k, [hi, en]] of Object.entries(town ? BLUE : ROADS)) add(k, 2.5, 0.95, (g, e, w, h, r) => {
    both(g, e, (c) => {
      box(c, 0, 0, w, h, '#ffffff');
      box(c, 5, 5, w - 10, h - 10, town ? '#17509c' : '#1c6b43');
      say(c, hi, w / 2, h * 0.34, w * 0.88, h * 0.36, '#ffffff', { font: HINDI, weight: 700 });
      say(c, en, w / 2, h * 0.7, w * 0.88, h * 0.23, '#ffffff', { weight: 700 });
    }, 0.24);
    runs(g, 0, 0, w, h, r, 8, 0.16, '40,34,28');
    flecks(g, 0, 0, w, h, r, 40, 0.14, 0.06);
  });
  add('no_park', 0.62, 0.9, (g, e, w, h) => {
    box(g, 0, 0, w, h, '#f4f2ea');
    for (const [q, f] of [[0.4, '#c4161c'], [0.31, '#1d4fa0']]) {
      g.fillStyle = f;
      g.beginPath();
      g.arc(w / 2, w * 0.48, w * q, 0, 7);
      g.fill();
    }
    g.save();
    g.translate(w / 2, w * 0.48);
    g.rotate(-Math.PI / 4);
    box(g, -w * 0.34, -w * 0.045, w * 0.68, w * 0.09, '#c4161c');
    g.restore();
    say(g, 'TOW-AWAY', w / 2, h * 0.8, w * 0.86, h * 0.12, '#1c1c1c');
    say(g, 'ZONE', w / 2, h * 0.92, w * 0.6, h * 0.1, '#1c1c1c');
    void e;
  });
  for (const [k, [w, o]] of Object.entries(GUIDES[town ? 1 : 0])) add(k, w, 1.5, (g, e, x, y, r) => guide(g, e, x, y, r, o));
  if (!town) {
    for (const [k, v] of Object.entries(NAMES)) add(k, 0.5 * v[0].length, 0.9, (g, e, w, h, r) => letters(g, e, w, h, r, v));
    stops(add, AVENUE_STOPS);
    metroCells(add, ['Central Secretariat', 'Patel Chowk', 'Seva Teerth'], [1, 2, 3, 4, 5, 6, 7, 8]);
    return;
  }
  // ---- the bazaars'
  for (const [k, state, wood] of [['w_old', 'dark', '#5a3a22'], ['w_old2', 'warm', '#2f5a5a'], ['w_old3', 'shut', '#4a5a34']]) add(k, 1.5, 2.2, (g, e, w, h, r) => {
    // (a cusped arch in a moulded frame, its wooden leaves in squares, coloured glass over them)
    box(g, 0, 0, w, h, '#d9c7a4');
    box(g, w * 0.05, h * 0.03, w * 0.9, h * 0.97, '#efe2c6');
    g.save();
    g.beginPath();
    g.moveTo(w * 0.14, h);
    g.lineTo(w * 0.14, h * 0.32);
    for (let q = 0; q < 5; q++) {
      const a = Math.PI + (Math.PI * (q + 1)) / 5, X = w / 2 + Math.cos(a) * w * 0.36, Y = h * 0.32 + Math.sin(a) * h * 0.2;
      g.quadraticCurveTo(w / 2 + Math.cos(a - Math.PI / 10) * w * 0.43, h * 0.32 + Math.sin(a - Math.PI / 10) * h * 0.27, X, Y);
    }
    g.lineTo(w * 0.86, h);
    g.clip();
    box(g, 0, 0, w, h, '#1c1612');
    for (let q = 0; q < 6; q++) {
      const f = ['#b8402e', '#d9a03a', '#2f7a5a', '#3a5fa0', '#d9a03a', '#b8402e'][q];
      box(g, w * (0.14 + q * 0.12), h * 0.1, w * 0.11, h * 0.24, f);
      if (state === 'warm') box(e, w * (0.14 + q * 0.12), h * 0.14, w * 0.11, h * 0.2, f);
    }
    for (const [x, o] of [[0.15, 0], [0.505, state === 'dark' ? 0.2 : 0]]) {
      if (o) {
        g.fillStyle = lin(g, 0, h * 0.36, w, h, ['#3a322a', '#17120e']);
        g.fillRect(w * x, h * 0.36, w * 0.35, h * 0.64);
        continue;
      }
      box(g, w * x, h * 0.36, w * 0.345, h * 0.64, wood);
      for (let j = 0; j < 4; j++) box(g, w * (x + 0.05), h * (0.4 + j * 0.15), w * 0.245, h * 0.115, 'rgba(0,0,0,0.26)');
      for (let j = 0; j < 4; j++) box(g, w * (x + 0.06), h * (0.41 + j * 0.15), w * 0.225, h * 0.09, 'rgba(255,255,255,0.08)');
    }
    g.restore();
    g.strokeStyle = 'rgba(120,88,52,0.5)';
    g.lineWidth = 3;
    g.strokeRect(w * 0.05, h * 0.03, w * 0.9, h * 0.97);
    runs(g, 0, 0, w, h, r, 7, 0.2, '70,48,30');
  });
  for (const [k, v] of Object.entries(BOARDS)) add('b_' + k, k.startsWith('h_') ? 6 : 4.6, k.startsWith('h_') ? 1.2 : 1.05, (g, e, w, h, r) => board(g, e, w, h, r, v));
  for (const [k, v] of Object.entries(UP)) add(k, 1.15, 5, (g, e, w, h, r) => upright(g, e, w, h, r, v));
  stops(add, TOWN_STOPS);
  metroCells(add, ['Lal Quila', 'Jama Masjid', 'New Delhi', 'Rajiv Chowk', 'Barakhambha Road']);
}

// ------------------------------------------------------------------ the metro's ways in (delhiMetro.js)

/** The station's name and the gate on the post by the kerb: [Hindi, English], the number. */
function totem(g, e, w, h, hi, en, n) {
  both(g, e, (c) => {
    box(c, 0, 0, w, h, '#123f86');
    say(c, hi, w / 2, h * 0.16, w * 0.88, h * 0.17, '#ffffff', { font: HINDI, weight: 700 });
    say(c, en, w / 2, h * 0.34, w * 0.88, h * 0.13, '#ffffff', { weight: 700 });
    box(c, w * 0.05, h * 0.46, w * 0.9, h * 0.015, '#ffffff');
    if (!n) return;
    box(c, w * 0.57, h * 0.53, w * 0.34, h * 0.4, '#ffd21a');
    say(c, String(n), w * 0.74, h * 0.745, w * 0.3, h * 0.38, '#14181f', { weight: 900 });
    say(c, 'गेट नं.', w * 0.3, h * 0.63, w * 0.46, h * 0.15, '#ffffff', { font: HINDI, weight: 700 });
    say(c, 'Gate No.', w * 0.3, h * 0.82, w * 0.46, h * 0.12, '#ffffff', { weight: 700 });
  }, 0.6);
}
function metroCells(add, names, gates = []) {
  add('metro_wall', 4.2, 2.4, (g, e, w, h, r) => {
    // (from the end wall, left, out to the way in, right: big pale tiles, a dado, two lit adverts, the arrow down)
    both(g, e, (c) => {
      box(c, 0, 0, w, h, '#e4ddcd');
      box(c, 0, h * 0.78, w, h * 0.22, '#a9785f');
      box(c, 0, h * 0.765, w, h * 0.02, '#6e4a3a');
      c.fillStyle = 'rgba(94,78,60,0.34)';
      for (let q = 1; q < 7; q++) c.fillRect((w * q) / 7, 0, 1.6, h);
      for (let q = 1; q < 4; q++) c.fillRect(0, h * 0.195 * q, w, 1.6);
      for (const [x, a, b, t, u] of [[0.1, '#1a62c4', '#0d3a7c', 'सफ़र आसान', 'RIDE THE METRO'], [0.56, '#c9365a', '#7c1234', 'मेला', 'DILLI MELA']]) {
        box(c, w * x, h * 0.2, w * 0.33, h * 0.46, '#fbfaf4');
        box(c, w * (x + 0.012), h * 0.222, w * 0.306, h * 0.416, lin(c, 0, h * 0.2, 0, h * 0.66, [a, b]));
        say(c, t, w * (x + 0.165), h * 0.37, w * 0.27, h * 0.14, '#ffffff', { font: HINDI });
        say(c, u, w * (x + 0.165), h * 0.53, w * 0.27, h * 0.08, '#ffe25a');
      }
    }, 0.42);
    runs(g, 0, 0, w, h, r, 6, 0.06, '60,48,36');
  });
  add('metro_disc', 2, 2, (g, e, w, h) => both(g, e, (c) => {
    box(c, 0, 0, w, h, '#ffffff');
    c.fillStyle = '#d7262f';
    c.beginPath();
    c.arc(w / 2, h / 2, w * 0.43, 0, 7);
    c.fill();
    say(c, 'M', w / 2, h * 0.54, w * 0.7, h * 0.58, '#ffffff', { weight: 900 });
  }, 0.7));
  for (const n of new Set([...names.map((k) => DELHI_STATIONS[k][2]), ...gates])) add('gn_' + n, 2.64, 0.62, (g, e, w, h) => both(g, e, (c) => {
    box(c, 0, 0, w, h, '#123f86');
    box(c, w * 0.8, h * 0.1, h * 0.8 * 1.02, h * 0.8, '#ffd21a');
    say(c, String(n), w * 0.8 + h * 0.41, h * 0.54, h * 0.7, h * 0.74, '#14181f', { weight: 900 });
    say(c, 'गेट नं.', w * 0.19, h * 0.53, w * 0.3, h * 0.6, '#ffffff', { font: HINDI, weight: 700 });
    say(c, 'Gate No.', w * 0.57, h * 0.54, w * 0.38, h * 0.52, '#ffffff', { weight: 700 });
  }, 0.62));
  for (const k of names) add('mp_' + stationKey(k), 1.86, 2.0, (g, e, w, h) => totem(g, e, w, h, DELHI_STATIONS[k][0], k, DELHI_STATIONS[k][2]));
}
