/**
 * Yaowarat's own signs, drawn into the city's sign atlas (world/signs.js): the start banner here;
 * the shops', the towers' and the restaurants' boards, every name invented.
 */
export function registerBangkokSigns(atlas, startBanner) {
  atlas.add('banner_start_bangkok', 1536, 200, startBanner('BANGKOK GRAND PRIX  ·  YAOWARAT', ['#a3121f', '#e0a21c']));
  // Thailand's warning boards at a bend: black arrows on amber
  atlas.add('chevron_th', 512, 128, (g, w, h) => {
    g.fillStyle = '#b07c00';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#17130a';
    g.lineWidth = 6;
    g.strokeRect(5, 5, w - 10, h - 10);
    g.fillStyle = '#120e06';
    const n = 4, c = (w - 28) / n;
    for (let i = 0; i < n; i++) {
      const x = 14 + i * c + c * 0.12;
      g.beginPath();
      g.moveTo(x, h * 0.14);
      g.lineTo(x + c * 0.38, h * 0.14);
      g.lineTo(x + c * 0.78, h * 0.5);
      g.lineTo(x + c * 0.38, h * 0.86);
      g.lineTo(x, h * 0.86);
      g.lineTo(x + c * 0.4, h * 0.5);
      g.fill();
    }
  });
}
