import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import url from './models/props.glb?url';

/**
 * Props and buildings converted from reference models (scripts/assets/props/):
 * restyled, vertex coloured, in the game's own materials. By name:
 * cart_body_0, tower_frame_0, tower_glass_0, office_frame_0, office_glass_0.
 */
let lib = null;
let loading = null;

/** Plain floats in metres, what GeoBuilder.addGeometry takes. */
function plainGeometry(mesh) {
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
  const nor = plain(src.attributes.normal);
  g.setAttribute('normal', nor);
  g.setAttribute('color', plain(src.attributes.color));
  g.setIndex(src.index.clone());
  g.computeBoundingBox();
  return g;
}

export function loadProps() {
  loading ||= new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .loadAsync(url)
    .then((gltf) => {
      lib = { geo: {}, meta: gltf.scene.userData.props || gltf.parser.json.scenes[0].extras.props };
      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse((o) => {
        if (o.isMesh) lib.geo[o.name] = plainGeometry(o);
      });
      return lib;
    });
  return loading;
}

export const propModels = () => lib;
