/**
 * How capable this device is, for graphics settings that are on by default
 * only where they'll run well (Settings: "Sky reflections").
 *
 * Browsers don't say which phone or PC they run on, but most do say which
 * GPU draws the page (WebGL's renderer string: "Adreno (TM) 740", "Mali-G78",
 * "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 …)", "Apple M2"), and some say how
 * much memory and how many cores there are. That's enough to know a fast
 * device when we see one. Safari (every iPhone and iPad, and Safari on a Mac)
 * hides the GPU ("Apple GPU"), and some browsers hide everything: then we
 * don't know, and the setting starts off (the player can turn it on).
 *
 * tier: 'high' (on by default), 'low' (off), 'unknown' (off).
 */
export function classifyGpu(renderer, { mobile = false, memory = 0, cores = 0 } = {}) {
  const r = String(renderer || '');
  const verdict = (tier, why) => ({ tier, gpu: shortGpu(r), why });
  if (!r || /^(webkit webgl|mozilla|webgl)/i.test(r.trim())) return verdict('unknown', 'the browser hides the GPU');
  // a software renderer: no GPU at all (or a broken driver)
  if (/swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/i.test(r)) return verdict('low', 'software rendering');
  // too little memory or too few cores, whatever the GPU (only where the browser says)
  if (memory && memory < 4) return verdict('low', `${memory} GB memory`);
  if (cores && cores < 4) return verdict('low', `${cores} cores`);

  // ---- phones and tablets
  let m = r.match(/adreno[^0-9]*(\d{3})/i);
  if (m) {
    const n = +m[1];
    // 650/660 (Snapdragon 865/888) and up; 7xx from 725 (8 Gen 1, 7+ Gen 2 and up); 8xx all
    const high = n >= 800 || (n >= 725 && n < 800) || (n >= 650 && n < 700);
    return verdict(high ? 'high' : 'low', `Adreno ${n}`);
  }
  if (/immortalis/i.test(r)) return verdict('high', 'Immortalis');
  if (/xclipse/i.test(r)) return verdict('high', 'Xclipse');
  m = r.match(/mali-?\s*g(\d{2,3})/i);
  if (m) {
    const n = +m[1];
    // G710, G715, G720, G925 (Dimensity 9000s, Tensor G2+); G77/G78 only with the memory to go with them
    const high = n >= 710 || ((n === 77 || n === 78) && memory >= 8);
    return verdict(high ? 'high' : 'low', `Mali-G${n}`);
  }
  if (/mali|powervr|img\b|vivante|videocore|tegra/i.test(r)) return verdict('low', 'an older mobile GPU');
  if (/^apple gpu$/i.test(r.trim()) || /apple gpu/i.test(r)) return verdict('unknown', 'Safari hides which Apple chip');

  // ---- computers
  if (/apple m\d/i.test(r)) return verdict('high', 'Apple silicon');
  if (/nvidia|geforce|quadro|rtx/i.test(r)) {
    if (/rtx|quadro|titan/i.test(r)) return verdict('high', 'NVIDIA RTX');
    m = r.match(/gtx\s*(\d{3,4})/i);
    if (m) return verdict(+m[1] >= 950 ? 'high' : 'low', `GTX ${m[1]}`);
    // MX and GT: the small laptop and office parts
    return verdict('low', 'a small NVIDIA GPU');
  }
  if (/radeon|amd/i.test(r)) {
    // RX / Pro cards, and the big integrated ones (680M, 780M, 880M, 890M)
    if (/\brx\b|radeon\s*pro|radeon\s*\(tm\)\s*pro|[678]\d0m/i.test(r)) return verdict('high', 'AMD Radeon');
    return verdict('low', 'AMD integrated graphics');
  }
  if (/intel/i.test(r)) {
    if (/\barc\b/i.test(r)) return verdict('high', 'Intel Arc');
    return verdict('low', 'Intel integrated graphics');
  }
  // a GPU named but not one we know: fast enough only on a computer with the memory and cores to show for it
  if (!mobile && memory >= 8 && cores >= 8) return verdict('high', 'a computer with 8+ cores and 8+ GB');
  return verdict('unknown', 'an unfamiliar GPU');
}

/** The GPU's name without the driver noise ("ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x…) Direct3D11 …)" → "NVIDIA GeForce RTX 3060"). */
export function shortGpu(r) {
  let s = String(r || '');
  const angle = s.match(/^ANGLE \(([^,]*),\s*(.*)\)$/);
  if (angle) s = angle[2];
  s = s.replace(/ANGLE Metal Renderer:\s*/i, '')
    .replace(/\s*\(0x[0-9a-f]+\)/gi, '')
    .replace(/\s*(Direct3D\d*|OpenGL|Vulkan|Metal|D3D\d*)\b.*$/i, '')
    .replace(/,\s*Unspecified Version.*$/i, '')
    .replace(/,\s*or similar$/i, '')
    .replace(/\(TM\)|\(R\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  return s.slice(0, 40);
}

/** This device, from the renderer's WebGL context and the navigator. */
export function detectDeviceTier(gl, nav = globalThis.navigator, coarse = false) {
  let renderer = '';
  try {
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    renderer = (ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) || gl?.getParameter(gl.RENDERER) || '';
  } catch {
    renderer = '';
  }
  return classifyGpu(renderer, {
    mobile: coarse,
    memory: Number(nav?.deviceMemory) || 0,
    cores: Number(nav?.hardwareConcurrency) || 0,
  });
}
