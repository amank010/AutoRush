// The map areas fetch-osm.mjs downloads and build-geo.mjs reads (each in
// its own real-metre frame, see src/track/route.js GEO_FRAMES).

// south, west, north, east
export const AREAS = {
  gurugram: [28.42, 76.99, 28.52, 77.13], // Cyber City, MG Road, IFFCO Chowk, NH-48 to the Delhi border
  mahipalpur: [28.525, 77.1, 28.56, 77.15], // Mahipalpur, Rangpuri, Aerocity
  delhi: [28.596, 77.185, 28.665, 77.255], // Connaught Place, Jantar Mantar, Parliament, India Gate, New Delhi station, Red Fort
  cp: [28.624, 77.208, 28.641, 77.229], // just Connaught Place, in detail (the 1:1 track, cpc)
  // South Mumbai: Marine Drive, Nariman Point, Churchgate, and across Back Bay
  // to Girgaum Chowpatty and Malabar Hill (the skyline over the water)
  mumbai: [18.912, 72.79, 18.962, 72.84],
  // Indiranagar at 1:1 (the track indiranagar): 100 Feet Road, Double Road and
  // CMH Road under the Purple Line, the Domlur flyover, Embassy GolfLinks' towers
  // to the south, the metro out to Halasuru and Swami Vivekananda Road
  bengaluru: [12.948, 77.624, 12.99, 77.656],
  // the Atal Tunnel (the track atal): Dhundi below the South Portal (the
  // switchbacks, the bridge over the Solang Nala, the snow gallery, the camp)
  // and Teling below the North Portal (the bridge over the Chandra, NH-3 down
  // the valley towards Sissu, NH-505 up it); the game moves the north side
  // south by what it takes out of the tunnel (layout.geo.shift)
  manali: [32.33, 77.09, 32.47, 77.21],
  // central Bandung (the track asiaafrika): Braga, Asia-Afrika from the
  // Alun-alun and the Masjid Raya to the Preanger and the Asian-African
  // Conference monument, Lembong, Veteran, Banceuy and ABC; Bank Indonesia
  // and the railway to the north, Dalem Kaum and Pungkur to the south
  bandung: [-6.9275, 107.5985, -6.9095, 107.6235],
  // central Kolkata (the Christmas event's track parkstreet, race/christmas.js):
  // Park Street from Chowringhee to Park Circus' side, Camac Street, Shakespeare
  // Sarani, Chowringhee (Jawaharlal Nehru Road) and the Park Street flyover; the
  // Maidan, Victoria Memorial, St Paul's Cathedral and the Birla Planetarium
  kolkata: [22.536, 88.338, 22.562, 88.372],
  // Bangkok's Chinatown (the track yaowarat): Yaowarat and Charoen Krung from the Ong Ang
  // canal to the Odeon Circle, Maha Chai, the river to the south, Wat Mangkon and its MRT
  // station, Wat Traimit
  bangkok: [13.7325, 100.4985, 13.7495, 100.5195],
};
