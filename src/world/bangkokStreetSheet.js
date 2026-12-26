import { BRUSH } from './bangkokAtlas.js';
import { THAI } from './bangkokOrnament.js';
import { LETTERS } from './bangkokSignSheet.js';

/**
 * What stands along Yaowarat's footpaths, painted: the blue street-name plates, bus-stop panels,
 * finger posts, power cabinets, a transformer's fins, what is stuck on the poles. On the stalls'
 * sheet (bangkokStallSheet.js), for one draw between them. The streets' names are the map's.
 */
const { lin, flecks, runs } = BRUSH;
const { write, LATIN } = LETTERS;
const box = (c, x, y, w, h, f) => {
  c.fillStyle = f;
  c.fillRect(x, y, w, h);
};
const shade = (h, k) => `rgb(${[1, 3, 5].map((i) => Math.max(0, Math.min(255, Math.round(parseInt(h.slice(i, i + 2), 16) * k)))).join(',')})`;
/** Drawn alike on the sheet and, k as bright, on its light: what a street lamp shows of a plate at night. */
const both = (g, e, k, draw) => {
  draw(g, (f) => f);
  draw(e, (f) => shade(f, k));
};
const NIGHT = 0.3;

/** The streets that open off the lap: [their middle (m along it), side, id]. */
export const MOUTHS = [
  [66, 1, 'phadung'], [72, -1, 'phadung'], [182, 1, 'plaeng'], [200, -1, 'phanit'], [396, -1, 'mangkon'], [398, 1, 'mangkon'],
  [528, -1, 'ratcha'], [536, 1, 'ratcha'], [582, -1, 'yw21'], [626, -1, 'yw23'], [628, 1, 'ck12'], [712, -1, 'mahachak'], [712, 1, 'mahachak'],
  [868, 1, 'chakkra'], [886, -1, 'chakkra'], [1000, 1, 'boriphat'], [1172, -1, 'phira'], [1414, -1, 'boriphat'], [1416, 1, 'boriphat'],
  [1442, -1, 'ck9'], [1544, -1, 'ck11'], [1578, -1, 'ck13'], [1618, -1, 'wora'], [1622, 1, 'chakkra'], [1660, -1, 'ck15'],
  [1774, -1, 'mahachak'], [1774, 1, 'mahachak'], [1868, -1, 'sitham'], [1868, 1, 'ck12'], [1946, -1, 'suea'], [1948, 1, 'ratcha'],
  [2034, 1, 'ck14'], [2066, -1, 'mangkon'], [2070, 1, 'mangkon'], [2282, -1, 'phlap'], [2286, 1, 'plaeng'], [2414, 1, 'phadung'],
  [2534, -1, 'mittra'], [2548, 1, 'song'], [2668, -1, 'lamphun'], [2668, 1, 'lamphun'], [2764, -1, 'kalan'], [2918, -1, 'krung'],
  [3022, -1, 'yw5'], [3118, -1, 'yw7'], [3208, 1, 'lamphun'], [3278, -1, 'song'], [3278, 1, 'song'],
];
const STREETS = {
  yaowarat: ['ถนนเยาวราช', 'Yaowarat Rd.'], krung: ['ถนนเจริญกรุง', 'Charoen Krung Rd.'], mahachai: ['ถนนมหาไชย', 'Maha Chai Rd.'],
  phadung: ['ถนนผดุงด้าว', 'Phadung Dao Rd.'], plaeng: ['ถนนแปลงนาม', 'Plaeng Nam Rd.'], phanit: ['ถนนเยาวพานิชย์', 'Yaowaphanit Rd.'],
  mangkon: ['ถนนมังกร', 'Mangkon Rd.'], ratcha: ['ถนนราชวงศ์', 'Ratchawong Rd.'], mahachak: ['ถนนมหาจักร', 'Mahachak Rd.'],
  chakkra: ['ถนนจักรวรรดิ์', 'Chakkrawat Rd.'], boriphat: ['ถนนบริพัตร', 'Boriphat Rd.'], phira: ['ถนนพีรพงษ์', 'Phiraphong Rd.'],
  wora: ['ถนนวรจักร', 'Worachak Rd.'], sitham: ['ถนนศรีธรรมาธิราช', 'Si Thammathirat Rd.'], suea: ['ถนนเสือป่า', 'Suea Pa Rd.'],
  phlap: ['ถนนพลับพลาไชย', 'Phlapphla Chai Rd.'], mittra: ['ถนนมิตรพันธ์', 'Mittraphan Rd.'], song: ['ถนนทรงสวัสดิ์', 'Song Sawat Rd.'],
  lamphun: ['ถนนลำพูนไชย', 'Lamphun Chai Rd.'], kalan: ['ถนนกลันตัน', 'Kalantan Rd.'],
  yw5: ['ซอยเยาวราช 5', 'Soi Yaowarat 5'], yw7: ['ซอยเยาวราช 7', 'Soi Yaowarat 7'], yw21: ['ซอยเยาวราช 21', 'Soi Yaowarat 21'], yw23: ['ซอยเยาวราช 23', 'Soi Yaowarat 23'],
  ck9: ['ซอยเจริญกรุง 9', 'Soi Charoen Krung 9'], ck11: ['ซอยเจริญกรุง 11', 'Soi Charoen Krung 11'], ck12: ['ซอยเจริญกรุง 12', 'Soi Charoen Krung 12'],
  ck13: ['ซอยเจริญกรุง 13', 'Soi Charoen Krung 13'], ck14: ['ซอยเจริญกรุง 14', 'Soi Charoen Krung 14'], ck15: ['ซอยเจริญกรุง 15', 'Soi Charoen Krung 15'],
};
/** The lap's bus stops, where the map has them (all on the left: the way everyone drives), their names where a street or a place gave them one. */
export const STOPS = [[13, 'chaloem'], [410, 'talat'], [754, 'wattuek'], [1144, null], [1510, 'sab'], [1834, null], [1903, 'khlong'], [2411, null], [2755, 'krung'], [3133, null], [3270, 'chaloem']];
const STOP_NAMES = { chaloem: 'แยกเฉลิมบุรี', talat: 'ตลาดเก่าเยาวราช', wattuek: 'วัดตึก', sab: 'แยก เอส เอ บี', khlong: 'คลองถม', krung: 'เจริญกรุง', none: '' };

const plate = (th, en) => (g, e, w, h, r) => {
  both(g, e, NIGHT, (c, k) => {
    box(c, 0, 0, w, h, k('#1b4ba6'));
    c.strokeStyle = k('#eef2f6');
    c.lineWidth = h * 0.03;
    c.strokeRect(h * 0.055, h * 0.055, w - h * 0.11, h - h * 0.11);
    c.fillStyle = k('#ffffff');
    write(c, th, w / 2, h * 0.4, h * 0.42, THAI, 700, w * 0.88);
    write(c, en, w / 2, h * 0.79, h * 0.19, LATIN, 600, w * 0.84);
  });
  runs(g, 0, 0, w, h, r, 5, 0.12);
  flecks(g, 0, 0, w, h, r, 40, 0.16, 0.1);
};
/** The plates on the signals' arms: a blue board with pointed ends on white. */
const pointed = (th, en) => (g, e, w, h, r) => {
  both(g, e, NIGHT, (c, k) => {
    box(c, 0, 0, w, h, k('#f1f3f4'));
    c.fillStyle = k('#1746a2');
    const m = h * 0.07, q = h * 0.36;
    c.beginPath();
    for (const [x, y] of [[m, h / 2], [m + q, m], [w - m - q, m], [w - m, h / 2], [w - m - q, h - m], [m + q, h - m]]) c.lineTo(x, y);
    c.fill();
    c.fillStyle = k('#ffffff');
    write(c, th, w / 2, h * 0.41, h * 0.4, THAI, 700, w * 0.66);
    write(c, en, w / 2, h * 0.76, h * 0.17, LATIN, 600, w * 0.6);
  });
  runs(g, 0, 0, w, h, r, 4, 0.1);
};

/** A bus from in front: the pictogram. */
function bus(c, x, y, s, ink, hole) {
  c.fillStyle = ink;
  c.beginPath();
  c.roundRect(x - s * 0.42, y - s * 0.5, s * 0.84, s * 0.86, s * 0.1);
  c.fill();
  box(c, x - s * 0.34, y + s * 0.34, s * 0.16, s * 0.15, ink);
  box(c, x + s * 0.18, y + s * 0.34, s * 0.16, s * 0.15, ink);
  for (const m of [-1, 1]) box(c, x + m * s * 0.47 - s * 0.035, y - s * 0.28, s * 0.07, s * 0.22, ink);
  box(c, x - s * 0.34, y - s * 0.24, s * 0.68, s * 0.3, hole);
  box(c, x - s * 0.2, y - s * 0.43, s * 0.4, s * 0.1, hole);
  c.fillStyle = hole;
  for (const m of [-1, 1]) {
    c.beginPath();
    c.arc(x + m * s * 0.27, y + s * 0.21, s * 0.065, 0, Math.PI * 2);
    c.fill();
  }
}
const ROUTES = [['1', '4', '7', '25', '40', '53'], ['1', '7', '21', '25', '73', '85'], ['4', '7', '25', '40', '73', '53']];
const stop = (name, n) => (g, e, w, h, r) => {
  both(g, e, 0.42, (c, k) => {
    box(c, 0, 0, w, h, k('#1b4ba6'));
    c.fillStyle = k('#f4f6f7');
    c.beginPath();
    c.roundRect(w * 0.17, h * 0.045, w * 0.66, w * 0.62, w * 0.07);
    c.fill();
    bus(c, w / 2, h * 0.045 + w * 0.33, w * 0.54, k('#16181c'), k('#f4f6f7'));
    c.fillStyle = k('#ffffff');
    write(c, 'ป้ายหยุดรถประจำทาง', w / 2, h * 0.515, h * 0.07, THAI, 700, w * 0.9);
    box(c, 0, h * 0.58, w, h * 0.36, k('#f4f6f7'));
    if (name) {
      c.fillStyle = k('#1b4ba6');
      write(c, name, w / 2, h * 0.64, h * 0.075, THAI, 700, w * 0.9);
    }
    ROUTES[n % 3].forEach((t, i) => {
      const x = w * (0.2 + (i % 3) * 0.3), y = h * (name ? 0.755 + (i > 2 ? 0.115 : 0) : 0.69 + (i > 2 ? 0.14 : 0));
      c.fillStyle = k(['#d8261c', '#1b4ba6', '#e2861c', '#1f8a4a'][(i + n) % 4]);
      c.beginPath();
      c.roundRect(x - w * 0.125, y - h * 0.045, w * 0.25, h * 0.09, h * 0.02);
      c.fill();
      c.fillStyle = k('#ffffff');
      write(c, t, x, y, h * 0.062, LATIN, 800, w * 0.2);
    });
  });
  flecks(g, 0, 0, w, h, r, 40, 0.14, 0.1);
};

/** A finger pointing left (its tip cut to a point): a place, how far. */
const finger = (th, en, far) => (g, e, w, h) => {
  g.clearRect(0, 0, w, h);
  both(g, e, NIGHT, (c, k) => {
    c.fillStyle = k('#f3f2ea');
    c.beginPath();
    for (const [x, y] of [[0, h / 2], [h * 0.55, 0], [w, 0], [w, h], [h * 0.55, h]]) c.lineTo(x, y);
    c.fill();
    c.strokeStyle = k('#1f5c3c');
    c.lineWidth = h * 0.05;
    c.stroke();
    c.fillStyle = k('#1c4a32');
    write(c, th, w * 0.46, h * 0.35, h * 0.38, THAI, 700, w * 0.62);
    write(c, en, w * 0.46, h * 0.76, h * 0.23, LATIN, 600, w * 0.62);
    write(c, far, w * 0.89, h * 0.5, h * 0.36, LATIN, 700, w * 0.17);
  });
};

/** The front of a power cabinet: two doors, louvres, a handle, the yellow triangle. */
const cabinet = (g, e, w, h, r) => {
  box(e, 0, 0, w, h, '#000');
  box(g, 0, 0, w, h, lin(g, 0, 0, 0, h, ['#8d9b90', '#7b897f']));
  for (const x of [0, w / 2]) {
    g.strokeStyle = 'rgba(20,28,24,0.75)';
    g.lineWidth = 2;
    g.strokeRect(x + 5, 6, w / 2 - 10, h - 18);
    for (const y0 of [0.1, 0.78]) for (let k = 0; k < 6; k++) {
      box(g, x + w * 0.1, h * (y0 + k * 0.018), w * 0.3, 2, 'rgba(16,22,18,0.7)');
      box(g, x + w * 0.1, h * (y0 + k * 0.018) + 2, w * 0.3, 1, 'rgba(230,240,232,0.35)');
    }
  }
  box(g, w * 0.44, h * 0.44, 5, h * 0.12, '#2a302c');
  g.fillStyle = '#e8b81a';
  g.beginPath();
  g.moveTo(w * 0.25, h * 0.3);
  g.lineTo(w * 0.35, h * 0.45);
  g.lineTo(w * 0.15, h * 0.45);
  g.fill();
  g.fillStyle = '#17130a';
  g.beginPath();
  for (const [x, y] of [[0.262, 0.345], [0.232, 0.4], [0.252, 0.4], [0.24, 0.437], [0.272, 0.385], [0.25, 0.385]]) g.lineTo(w * x, h * y);
  g.fill();
  // (what is stuck on it, and torn off again)
  for (let k = 0; k < 5; k++) {
    g.fillStyle = `rgba(${['236,230,214', '244,222,120', '214,228,238'][k % 3]},${0.55 + r() * 0.4})`;
    const x = w * (0.08 + r() * 0.76), y = h * (0.46 + r() * 0.26);
    g.save();
    g.translate(x, y);
    g.rotate((r() - 0.5) * 0.24);
    g.fillRect(0, 0, w * (0.08 + r() * 0.07), h * (0.05 + r() * 0.07));
    g.restore();
  }
  runs(g, 0, 0, w, h, r, 16, 0.34, '60,44,28');
  flecks(g, 0, 0, w, h, r, 260, 0.32, 0.12);
};
/** A transformer's cooling fins. */
const fins = (g, e, w, h, r) => {
  box(e, 0, 0, w, h, '#000');
  box(g, 0, 0, w, h, '#4d565a');
  for (let k = 0; k < 14; k++) {
    const x = (k / 14) * w;
    box(g, x, h * 0.06, w / 28, h * 0.88, lin(g, x, 0, x + w / 28, 0, ['#c2c9ca', '#8d9698']));
  }
  runs(g, 0, 0, w, h, r, 12, 0.3, '70,46,26');
};
/** Small bills pasted round a pole. */
const bill = (o) => (g, e, w, h, r) => {
  box(e, 0, 0, w, h, '#000');
  box(g, 0, 0, w, h, o.ground);
  g.fillStyle = o.ink;
  write(g, o.head, w / 2, h * 0.24, h * 0.2, THAI, 800, w * 0.9);
  g.fillStyle = '#23262e';
  write(g, o.line, w / 2, h * 0.5, h * 0.1, THAI, 600, w * 0.86);
  for (let k = 0; k < 3; k++) box(g, w * 0.12, h * (0.62 + k * 0.08), w * (0.76 - k * 0.12), h * 0.028, 'rgba(40,40,48,0.6)');
  flecks(g, 0, 0, w, h, r, 40, 0.22, 0.2);
};
const letterBox = (g, e, w, h, r) => {
  both(g, e, 0.16, (c, k) => {
    box(c, 0, 0, w, h, k('#c81e1e'));
    box(c, w * 0.1, h * 0.2, w * 0.8, h * 0.055, k('#1a0f0d'));
    box(c, w * 0.08, h * 0.17, w * 0.84, h * 0.035, k('#e0504a'));
    box(c, 0, h * 0.34, w, h * 0.15, k('#f2c021'));
    c.fillStyle = k('#8f1212');
    write(c, 'ตู้ไปรษณีย์', w / 2, h * 0.415, h * 0.11, THAI, 800, w * 0.88);
    box(c, w * 0.16, h * 0.58, w * 0.68, h * 0.28, k('#f3efe6'));
    for (let q = 0; q < 4; q++) box(c, w * 0.22, h * (0.62 + q * 0.055), w * (0.56 - (q % 2) * 0.14), h * 0.018, k('#5a5a60'));
  });
  runs(g, 0, 0, w, h, r, 5, 0.16);
  flecks(g, 0, 0, w, h, r, 60, 0.2, 0.1);
};

export function streetCells(add) {
  for (const [id, [th, en]] of Object.entries(STREETS)) add('n_' + id, 1.3, 0.42, plate(th, en));
  for (const id of ['yaowarat', 'krung', 'ratcha', 'chakkra', 'wora', 'suea', 'plaeng', 'mangkon', 'song', 'phlap']) {
    const [th, en] = STREETS[id];
    add('x_' + id, 1.5, 0.52, pointed(th.replace('ถนน', 'ถ.'), en));
  }
  Object.entries(STOP_NAMES).forEach(([id, name], k) => add('bus_' + id, 0.56, 0.92, stop(name, k)));
  add('f_mangkon', 1.05, 0.2, finger('วัดมังกรกมลาวาส', 'Wat Mangkon', '600 m'));
  add('f_traimit', 1.05, 0.2, finger('วัดไตรมิตร', 'Wat Traimit', '900 m'));
  add('f_market', 1.05, 0.2, finger('ตลาดเก่า', 'Old Market', '150 m'));
  add('f_canal', 1.05, 0.2, finger('คลองโอ่งอ่าง', 'Ong Ang Canal', '500 m'));
  add('f_mrt', 1.05, 0.2, finger('สถานีรถไฟฟ้า', 'MRT', '250 m'));
  add('cab', 0.95, 1.2, cabinet);
  add('fins', 0.62, 0.66, fins);
  add('letters', 0.46, 0.84, letterBox);
  add('ad_1', 0.24, 0.34, bill({ ground: '#f3e27a', ink: '#c4161c', head: 'ให้เช่า', line: 'ห้องแถว 2 ชั้น' }));
  add('ad_2', 0.24, 0.34, bill({ ground: '#f2efe6', ink: '#1b4ba6', head: 'รับซ่อม', line: 'แอร์ ตู้เย็น' }));
  add('ad_3', 0.24, 0.34, bill({ ground: '#e88aa8', ink: '#6a1030', head: 'รับสมัคร', line: 'พนักงานขาย' }));
}
