import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Rig, JOINT_COUNT } from './Rig.js';
import { CLIPS, CLIP_NAMES, CLIP_FRAMES } from './clips.js';
import { faceAtlas } from './faces.js';
import { BONE_TEXELS } from './material.js';
import url from './models/people.glb?url';

/**
 * The bodies NPCs are made from (src/people/models/people.glb, built by
 * scripts/assets/people/): each with three levels of detail and a skeleton,
 * but no colours, textures or face. Those are the game's own, painted at
 * runtime (faces.js, material.js).
 */
export class PeopleLib {
  constructor(gltf, { lite = false } = {}) {
    this.lite = lite;
    const meta = gltf.scene.userData.people || gltf.parser.json.scenes[0].extras.people;
    this.bodies = {};
    for (const key of Object.keys(meta)) {
      const m = meta[key];
      this.bodies[key] = { key, female: m.female, height: m.height, rig: new Rig(m.joints, m.parents), lods: [null, null, null] };
    }
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      const mt = /^(.+)_(\d)$/.exec(o.name);
      if (!mt || !this.bodies[mt[1]]) return;
      o.updateMatrixWorld(true);
      this.bodies[mt[1]].lods[+mt[2]] = this._geometry(o);
    });
    this.keys = Object.keys(this.bodies);
    this.faces = faceAtlas(lite ? 512 : 1024);
    this.bones = this._boneTexture();
  }

  /** A loaded mesh as plain floats, in metres, attributes under the shader's names. */
  _geometry(mesh) {
    const src = mesh.geometry;
    const g = new THREE.BufferGeometry();
    const plain = (a) => {
      const out = new Float32Array(a.count * a.itemSize);
      for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.getComponent(i, k);
      return new THREE.BufferAttribute(out, a.itemSize);
    };
    const pos = plain(src.attributes.position);
    pos.applyMatrix4(mesh.matrixWorld);
    g.setAttribute('position', pos);
    g.setAttribute('normal', plain(src.attributes.normal));
    g.setAttribute('uv', plain(src.attributes.uv));
    g.setAttribute('aJoint', plain(src.attributes._jnt));
    g.setAttribute('aWeight', plain(src.attributes._wgt));
    g.setAttribute('aInfo', plain(src.attributes._info));
    g.setIndex(src.index.clone());
    g.computeBoundingSphere();
    return g;
  }

  /** Every clip of every body, solved once, as a texture of skin matrices. Rows: frames; 3 texels a joint. */
  _boneTexture() {
    const rows = this.keys.length * CLIP_NAMES.length * CLIP_FRAMES;
    const data = new Float32Array(BONE_TEXELS * rows * 4);
    const m = new Float32Array(JOINT_COUNT * 12);
    this.rowOf = {};
    let row = 0;
    for (const key of this.keys) {
      const { rig } = this.bodies[key];
      this.rowOf[key] = {};
      for (const name of CLIP_NAMES) {
        this.rowOf[key][name] = row;
        for (let f = 0; f < CLIP_FRAMES; f++, row++) {
          rig.solve(CLIPS[name].pose(rig, f / CLIP_FRAMES)).matrices(m, 0);
          data.set(m, row * BONE_TEXELS * 4);
        }
      }
    }
    const t = new THREE.DataTexture(data, BONE_TEXELS, rows, THREE.RGBAFormat, THREE.FloatType);
    t.minFilter = t.magFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    return t;
  }
}

let lib = null;
let loading = null;

/** Load the bodies (once). Await before anything builds a person. */
export function loadPeople(opts) {
  loading ||= new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .loadAsync(url)
    .then((gltf) => (lib = new PeopleLib(gltf, opts)));
  return loading;
}

export const peopleLib = () => lib;
