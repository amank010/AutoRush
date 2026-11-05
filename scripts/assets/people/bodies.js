// The reference bodies and how to read them. Only each model's SHAPE is used:
// its textures, UVs and faces are thrown away and the game paints its own.
// Files live in ../People:NPC (not in this repo). `licence` is what the file
// itself says; see public/credits.txt for what the game credits.

export const PART = { SKIN: 0, TOP: 1, BOTTOM: 2, HAIR: 3, SHOES: 4, TRIM: 5, HAT: 6, EYE: 7 };
const { SKIN, TOP, BOTTOM, HAIR, SHOES, TRIM, HAT, EYE } = PART;
const SKIP = -1;

const avatar = (name) => {
  if (/Eyelash|Cornea|Teeth/i.test(name)) return SKIP;
  if (/Eyeball/i.test(name)) return EYE;
  if (/AvatarBody|AvatarHead/i.test(name)) return SKIN;
  if (/haircut/i.test(name)) return HAIR;
  return null;
};

export const BODIES = {
  man_kurta: {
    file: 'indian man in kurta (1).fbx', height: 1.72, female: false, source: 'Sketchfab Free Standard, Nodeaxis Interactive',
    part(name, y) {
      const a = avatar(name);
      if (a !== null) return a;
      return y > 0.5 ? TOP : y > 0.095 ? BOTTOM : SHOES;
    },
    hairFromScalp: true,
  },
  man_shirt: {
    file: 'indian overweight man striped shirt.fbx', height: 1.68, female: false, source: 'CC-BY-4.0 Nodeaxis Interactive',
    part(name, y, lum) {
      const a = avatar(name);
      if (a !== null) return a;
      if (/top/.test(name)) return TOP;
      if (/shoes/.test(name)) return SHOES;
      return lum < 0.09 && y > 0.8 ? TRIM : BOTTOM; // (the belt)
    },
    hairFromScalp: true,
  },
  teen: {
    file: 'indian teenager.fbx', height: 1.7, female: false, source: 'CC-BY-4.0 Nodeaxis Interactive',
    part(name, y) {
      const a = avatar(name);
      if (a !== null) return a;
      if (/top/.test(name)) return TOP;
      if (/shoes/.test(name)) return SHOES;
      return BOTTOM;
    },
    hairFromScalp: true,
  },
  saree: {
    file: 'Catwalk Idle.fbx', height: 1.6, female: true, source: 'Sketchfab Free Standard, Nodeaxis Interactive', hem: 'sari', solid: [TOP],
    part(name, y, lum, sat, hue, mat, mi, arm) {
      const a = avatar(name);
      if (a !== null) return a;
      // the blouse's sleeves, and the sari round all the rest. (Told apart by the texture's colours,
      // its printed border and motifs came out as patches and a saw's edge: it looked torn.)
      return arm > 0.5 && y < 1.3 ? TRIM : TOP;
    },
    hairFromScalp: false,
  },
  woman_kurta: {
    file: 'south_indian_women.glb', skeleton: 0, height: 1.58, female: true, source: 'CC-BY-4.0 alnmathew',
    part(name, y, lum, sat, hue, mat) {
      if (/Eyelash|material_0|Flower/.test(mat)) return SKIP;
      if (/Eyes/.test(mat)) return EYE;
      if (/Head|Arms/.test(mat)) return SKIN;
      if (/Hair/.test(mat)) return HAIR;
      if (/Kurta/.test(mat)) return TOP;
      if (/Legs/.test(mat)) return y > 0.09 ? BOTTOM : SHOES;
      return TRIM;
    },
    hairFromScalp: false,
  },
  woman_lehenga: {
    file: 'south_indian_women.glb', skeleton: 1, height: 1.58, female: true, source: 'CC-BY-4.0 alnmathew', hem: true, solid: [TOP, BOTTOM, TRIM],
    part(name, y, lum, sat, hue, mat, meshIdx, arm) {
      if (/Eyelash|material_0|Flower/.test(mat)) return SKIP;
      if (/Eyes/.test(mat)) return EYE;
      if (/Head|Arms/.test(mat)) return SKIN;
      if (/Hair/.test(mat)) return HAIR;
      if (/Blouse/.test(mat)) return TRIM;
      if (arm > 0.5 && y < 1.05) return SKIP; // (her bangles, with the cloth's material: made solid they'd be cuffs)
      // (nothing under the skirt but her feet: legs have no business showing through it)
      if (/Legs/.test(mat)) return y > 0.09 ? SKIP : SHOES;
      // (the skirt, and the half-sari over it, are separate pieces of the one material)
      return meshIdx === 0 ? BOTTOM : TOP;
    },
    hairFromScalp: false,
  },
  // A constable: a CC BY body in a plain khaki uniform, a peaked cap built in code (extract.js).
  // Not police.fbx: that's "Indian Police Cop" by LegendKanwar, CC BY-NC, and the site runs ads.
  police: {
    file: 'indian teenager.fbx', height: 1.74, female: false, source: 'CC-BY-4.0 Nodeaxis Interactive', cap: true, belt: [1.02, 1.07],
    part(name, y) {
      const a = avatar(name);
      if (a !== null) return a;
      if (/shoes/.test(name)) return SHOES;
      if (/top/.test(name)) return TOP;
      return BOTTOM;
    },
    hairFromScalp: true,
  },
};

// the joints the game animates; everything else in a rig folds into these
export const JOINTS = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase', 'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase'];
export const PARENTS = [-1, 0, 1, 2, 3, 4, 3, 6, 7, 8, 3, 10, 11, 12, 0, 14, 15, 16, 0, 18, 19, 20];
