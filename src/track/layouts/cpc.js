import { realRoute } from '../route.js';

// Connaught Place at its real size (1:1), every metre of it driven in a 2022
// drive round CP (YouTube, Anuj N, "4K Drive in Connaught Place"): traced
// from OpenStreetMap. The lap starts on the Outer Circle before Janpath and
// runs clockwise, as CP's traffic does, round the south, west and north of
// the Outer Circle (Palika Bazar's park, the Charkha, Baba Kharak Singh
// Marg, the petrol pump by the Marina), right into Radial Road 4 past Plaza,
// left onto the Inner Circle round Central Park, left out along Radial Road
// 7 past the petrol pumps, and right onto the Outer Circle again at
// Barakhamba Road, under Statesman House.

const geo = { origin: [14663, -17981], scale: 1 }; // (Central Park's centre)

const { points, marks: m } = realRoute({
  ...geo,
  radius: 30,
  spacing: 12, // (the junction turns are tight: they need the control points)
  waypoints: [
    [14705, -17684, { mark: 'start' }],
    [14674, -17680],
    [14641, -17679, { mark: 'janpath' }],
    [14614, -17682],
    [14585, -17687],
    [14557, -17694],
    [14531, -17704],
    [14502, -17716],
    [14487, -17721, { mark: 'sansad' }],
    [14473, -17729],
    [14452, -17749],
    [14433, -17770],
    [14414, -17791],
    [14394, -17812],
    [14374, -17834],
    [14356, -17863, { mark: 'bks' }],
    [14350, -17885],
    [14343, -17913],
    [14338, -17941],
    [14333, -17970],
    [14329, -17998],
    [14329, -18015, { mark: 'west' }],
    [14330, -18029],
    [14339, -18059],
    [14350, -18086],
    [14362, -18114],
    [14375, -18140],
    [14388, -18166, { mark: 'panchkuian' }],
    [14406, -18191],
    [14426, -18212],
    [14445, -18233],
    [14452, -18241, { mark: 'bp' }],
    [14465, -18254],
    [14486, -18274],
    [14513, -18290],
    [14524, -18295, { mark: 'chelmsford' }],
    [14540, -18302],
    [14568, -18310],
    [14597, -18316],
    [14667, -18324, { r: 20, mark: 'rr4' }],
    [14665, -18272],
    [14663, -18244],
    [14661, -18210, { mark: 'middleN' }],
    [14660, -18186],
    [14656, -18126, { r: 18, mark: 'innerN' }],
    [14713, -18108],
    [14734, -18092, { mark: 'rr5in' }],
    [14759, -18061],
    [14768, -18039, { mark: 'rr6in' }],
    [14774, -18003],
    [14771, -17974],
    [14753, -17932, { r: 18, mark: 'rr7' }],
    [14785, -17911],
    [14809, -17896],
    [14834, -17880],
    [14860, -17864, { mark: 'middleSE' }],
    [14882, -17850],
    [14917, -17830, { r: 20, mark: 'barakhamba' }],
    [14891, -17793],
    [14870, -17770],
    [14848, -17751],
    [14823, -17730],
    [14795, -17713, { mark: 'kgmarg' }],
    [14768, -17701],
    [14740, -17691],
  ],
});

export const CPC = {
  id: 'cpc',
  city: 'delhi',
  rev: 1,
  // online, only on a race server that knows the track (its welcome lists
  // this feature; see server/app/rooms.py TRACK_CAP), and only with racers
  // whose builds list it (Multiplayer.js CAPS)
  needs: 'cpc',
  name: 'CONNAUGHT PLACE',
  short: 'Connaught Place',
  tag: 'CP',
  tagline: 'Round the real Outer and Inner Circles of CP, under LIC and Statesman House',
  // every road here is about 19 m kerb to kerb (measured off the drive)
  halfWidth: 9.5,
  sampleSpacing: 1.0,
  // (a 2 km lap with four tight junction turns: cans a little closer, the
  // same 8 to the kilometre as the other Delhi tracks)
  nitroEvery: 115,
  env: { paver: 'granite', ground: [0.88, 0.96, 0.8], lamps: 'heritage', treeScale: 1.2, lowrise: 'colonial', shopSides: 'colonial', foliage: [0.68, 0.84, 0.66], kerb: 'cp', junctions: 'island', hoardings: { zone: 'cpcOuter', side: -1 }, parkTrees: 'none', gapTrees: 0.1, road: 'smooth' },
  geo,
  points,
  marks: m,
  startBanner: 'banner_start_delhi',

  zones: [
    { name: 'outer', kind: 'cpcOuter', from: [m.barakhamba, 0], to: [m.rr4, 0], style: 'boulevard' },
    { name: 'radial4', kind: 'cpcRadial', from: [m.rr4, 0], to: [m.innerN, 0], style: 'boulevard' },
    { name: 'inner', kind: 'cpcInner', from: [m.innerN, 0], to: [m.rr7, 0], style: 'boulevard' },
    { name: 'radial7', kind: 'cpcRadial', from: [m.rr7, 0], to: [m.barakhamba, 0], style: 'boulevard' },
  ],

  elevation: [],
  underpasses: [],
  dividedRoads: [],
  metro: null,
  stations: [],

  // the real Connaught Place round the lap (world/cpReal.js): the colonnaded
  // blocks along the real circles, Central Park, the towers, metro gates and
  // petrol pumps where the map has them
  delhi: {
    cpReal: { centre: [14663, -17981] },
    cpStreet: {
      // (the parks' hedges and railings come from the map's parks: buildCPStreet)
      // Palika Bazar's raised park along the Outer Circle (on the right): its
      // white wall only from just past Sansad Marg to Baba Kharak Singh Marg
      // (the drive, 0:57-1:29); from Janpath to Sansad Marg the park meets the
      // road with a railing, under big trees
      plinths: [{ from: [m.sansad, 26], to: [m.bks, -26], side: 1 }],
      charkha: { at: [14397, -17849], base: 2.14 }, // (on the park, up on the market's roof)
    },
    // the 207 ft flag where the map has its mast (south-west of the park's middle), a 90 x 60 ft flag
    flag: { at: [14620, -17922], pole: 63, w: 27, h: 18 },
  },

  mapLabels: [['RAJIV CHOWK', 14663, -17985], ['PALIKA BAZAR', 14560, -17775], ['JANPATH', 14640, -17590], ['BARAKHAMBA RD', 15010, -17760], ['SHIVAJI STADIUM', 14240, -18045], ['STATE ENTRY RD', 14670, -18420]],

  // CP's own streets at their real width (the map's classes would draw them
  // as lanes): the circles and the radial roads are all about 19 m across
  streetWidths: {
    'Outer Circle': 19, 'Inner Circle': 19, 'Middle Circle': 8.5,
    'Radial Road 1': 19, 'Radial Road 2': 19, 'Radial Road 3': 19, 'Radial Road 4': 19, 'Radial Road 5': 19, 'Radial Road 6': 19, 'Radial Road 7': 19,
  },

  cityBounds: { minX: -520, maxX: 520, minZ: -520, maxZ: 520 },
  // (every building round CP is from the real map: world/cpReal.js)
  cityFill: { style: 'delhi', density: 0 },

  decor: {
    speedSigns: [[m.janpath, 30], [m.bks, 40], [m.chelmsford, 40], [m.rr5in, 20], [m.kgmarg, 30]],
  },
};
