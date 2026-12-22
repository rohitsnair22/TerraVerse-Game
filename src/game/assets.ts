import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type { VehicleConfig } from './types';
import type { VehicleRig } from './models';

export interface LoadedAssetMap {
  envMap: THREE.Texture | null;
  ferrariAoTex: THREE.Texture | null;
  ferrari: GLTF | null;
  soldier: GLTF | null;
  stork: GLTF | null;
  buildings: { key: string; gltf: GLTF; styleHint: 'tower' | 'mid' | 'coastal' }[];
  pines: GLTF[];
  commons: GLTF[];
  birches: GLTF[];
  palms: GLTF[];
  bushes: GLTF[];
  rocks: GLTF[];
  streetSingleLamp: GLTF | null;
  streetDoubleLamp: GLTF | null;
  trafficLight: GLTF | null;
  stopSign: GLTF | null;
  npcCars: GLTF[];
  suvLuxury: GLTF | null;
  dispose: () => void;
}

export interface BuildingEmissiveEntry {
  mat: THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  isGlass: boolean;
}

export interface TrafficSignalEntry {
  red: THREE.MeshStandardMaterial | THREE.MeshBasicMaterial;
  amber: THREE.MeshStandardMaterial | THREE.MeshBasicMaterial;
  green: THREE.MeshStandardMaterial | THREE.MeshBasicMaterial;
  phase: number;
}

export interface GlbPlayerRig {
  root: THREE.Group;
  model: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  actions: {
    idle?: THREE.AnimationAction;
    walk?: THREE.AnimationAction;
    run?: THREE.AnimationAction;
  };
  activeAction: 'idle' | 'walk' | 'run';
  dispose: () => void;
}

const BUILDING_SPECS: { key: string; path: string; styleHint: 'tower' | 'mid' | 'coastal' }[] = [
  { key: 'Building4', path: '/assets/models/Building4.glb', styleHint: 'tower' },
  { key: '6Story_Stack_Mat', path: '/assets/models/6Story_Stack_Mat.glb', styleHint: 'tower' },
  { key: 'Building3_Big', path: '/assets/models/Building3_Big.glb', styleHint: 'mid' },
  { key: '4Story_Wide_2Doors_Roof_Mat', path: '/assets/models/4Story_Wide_2Doors_Roof_Mat.glb', styleHint: 'coastal' },
  { key: '3Story_Balcony_Mat', path: '/assets/models/3Story_Balcony_Mat.glb', styleHint: 'coastal' },
  { key: '2Story_Columns_Mat', path: '/assets/models/2Story_Columns_Mat.glb', styleHint: 'coastal' },
];

export async function loadTerraAssets(
  renderer: THREE.WebGLRenderer,
  onProgress?: (loaded: number, total: number, label: string) => void,
): Promise<LoadedAssetMap> {
  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath('/draco/gltf/');

  const gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(dracoLoader);

  const hdrLoader = new HDRLoader();
  const texLoader = new THREE.TextureLoader();
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const allPaths = [
    '/assets/hdri/venice_sunset_1k.hdr',
    '/assets/models/ferrari_ao.png',
    '/assets/models/ferrari.glb',
    '/assets/models/Soldier.glb',
    '/assets/models/Stork.glb',
    ...BUILDING_SPECS.map((b) => b.path),
    '/assets/models/PineTree_1.glb',
    '/assets/models/PineTree_2.glb',
    '/assets/models/CommonTree_1.glb',
    '/assets/models/CommonTree_2.glb',
    '/assets/models/BirchTree_1.glb',
    '/assets/models/PalmTree_1.glb',
    '/assets/models/PalmTree_2.glb',
    '/assets/models/Bush_1.glb',
    '/assets/models/Rock_1.glb',
    '/assets/models/Rock_2.glb',
    '/assets/models/Rock_Moss_1.glb',
    '/assets/models/Streetlight_Single.glb',
    '/assets/models/Streetlight_Double.glb',
    '/assets/models/TrafficLight.glb',
    '/assets/models/Sign_Stop.glb',
    '/assets/models/suv-luxury.glb',
    '/assets/models/sedan-sports.glb',
    '/assets/models/sedan.glb',
    '/assets/models/hatchback-sports.glb',
  ];

  let completed = 0;
  const total = allPaths.length;
  const tick = (label: string) => {
    completed += 1;
    onProgress?.(completed, total, label);
  };

  const loadGltf = async (path: string): Promise<GLTF | null> => {
    try {
      const gltf = await gltfLoader.loadAsync(path);
      tick(path.split('/').pop() || path);
      return gltf;
    } catch (err) {
      console.warn(`[TerraAssets] Failed to load GLB ${path}`, err);
      tick(path.split('/').pop() || path);
      return null;
    }
  };

  const loadHdr = async (path: string): Promise<THREE.Texture | null> => {
    try {
      const tex = await hdrLoader.loadAsync(path);
      tex.mapping = THREE.EquirectangularReflectionMapping;
      const envRT = pmrem.fromEquirectangular(tex);
      tex.dispose();
      tick('HDRI lighting');
      return envRT.texture;
    } catch (err) {
      console.warn(`[TerraAssets] Failed to load HDRI ${path}`, err);
      tick('HDRI lighting');
      return null;
    }
  };

  const loadTex = async (path: string): Promise<THREE.Texture | null> => {
    try {
      const t = await texLoader.loadAsync(path);
      t.colorSpace = THREE.NoColorSpace;
      tick(path.split('/').pop() || path);
      return t;
    } catch (err) {
      console.warn(`[TerraAssets] Failed to load texture ${path}`, err);
      tick(path.split('/').pop() || path);
      return null;
    }
  };

  const [
    envMap,
    ferrariAoTex,
    ferrari,
    soldier,
    stork,
    b0, b1, b2, b3, b4, b5,
    pine1, pine2,
    common1, common2,
    birch1,
    palm1, palm2,
    bush1,
    rock1, rock2, rockMoss1,
    streetSingleLamp,
    streetDoubleLamp,
    trafficLight,
    stopSign,
    suvLuxury,
    sedanSports,
    sedan,
    hatchbackSports,
  ] = await Promise.all([
    loadHdr('/assets/hdri/venice_sunset_1k.hdr'),
    loadTex('/assets/models/ferrari_ao.png'),
    loadGltf('/assets/models/ferrari.glb'),
    loadGltf('/assets/models/Soldier.glb'),
    loadGltf('/assets/models/Stork.glb'),
    ...BUILDING_SPECS.map((b) => loadGltf(b.path)),
    loadGltf('/assets/models/PineTree_1.glb'),
    loadGltf('/assets/models/PineTree_2.glb'),
    loadGltf('/assets/models/CommonTree_1.glb'),
    loadGltf('/assets/models/CommonTree_2.glb'),
    loadGltf('/assets/models/BirchTree_1.glb'),
    loadGltf('/assets/models/PalmTree_1.glb'),
    loadGltf('/assets/models/PalmTree_2.glb'),
    loadGltf('/assets/models/Bush_1.glb'),
    loadGltf('/assets/models/Rock_1.glb'),
    loadGltf('/assets/models/Rock_2.glb'),
    loadGltf('/assets/models/Rock_Moss_1.glb'),
    loadGltf('/assets/models/Streetlight_Single.glb'),
    loadGltf('/assets/models/Streetlight_Double.glb'),
    loadGltf('/assets/models/TrafficLight.glb'),
    loadGltf('/assets/models/Sign_Stop.glb'),
    loadGltf('/assets/models/suv-luxury.glb'),
    loadGltf('/assets/models/sedan-sports.glb'),
    loadGltf('/assets/models/sedan.glb'),
    loadGltf('/assets/models/hatchback-sports.glb'),
  ]);

  dracoLoader.dispose();
  pmrem.dispose();

  const rawBuildings = [b0, b1, b2, b3, b4, b5];
  const buildings = BUILDING_SPECS
    .map((spec, idx) => ({
      key: spec.key,
      gltf: rawBuildings[idx],
      styleHint: spec.styleHint,
    }))
    .filter((entry): entry is { key: string; gltf: GLTF; styleHint: 'tower' | 'mid' | 'coastal' } => entry.gltf !== null);

  const nonNull = (arr: (GLTF | null)[]): GLTF[] => arr.filter((x): x is GLTF => x !== null);

  return {
    envMap,
    ferrariAoTex,
    ferrari,
    soldier,
    stork,
    buildings,
    pines: nonNull([pine1, pine2]),
    commons: nonNull([common1, common2]),
    birches: nonNull([birch1]),
    palms: nonNull([palm1, palm2]),
    bushes: nonNull([bush1]),
    rocks: nonNull([rock1, rock2, rockMoss1]),
    streetSingleLamp,
    streetDoubleLamp,
    trafficLight,
    stopSign,
    npcCars: nonNull([sedan, sedanSports, hatchbackSports, suvLuxury]),
    suvLuxury,
    dispose: () => {
      envMap?.dispose();
      ferrariAoTex?.dispose();
    },
  };
}

/**
 * Wraps a cloned GLB object in a clean container Group, scales it to target size,
 * and positions its bounding box bottom center flush at (0, yOffset, 0).
 */
export function normalizeAndGround(
  obj: THREE.Object3D,
  target: number,
  mode: 'height' | 'maxXZ' | 'length' = 'height',
  yOffset = 0,
): { wrapper: THREE.Group; size: THREE.Vector3; scale: number } {
  const wrapper = new THREE.Group();
  wrapper.add(obj);
  wrapper.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(obj);
  const rawSize = new THREE.Vector3();
  const rawCenter = new THREE.Vector3();
  box.getSize(rawSize);
  box.getCenter(rawCenter);

  let basis = rawSize.y;
  if (mode === 'maxXZ') basis = Math.max(rawSize.x, rawSize.z);
  else if (mode === 'length') basis = Math.max(rawSize.x, rawSize.z);

  const safeBasis = Math.max(basis, 0.0001);
  const scale = target / safeBasis;
  obj.scale.multiplyScalar(scale);
  wrapper.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(obj);
  const scaledCenter = new THREE.Vector3();
  const scaledSize = new THREE.Vector3();
  scaledBox.getCenter(scaledCenter);
  scaledBox.getSize(scaledSize);

  obj.position.x -= scaledCenter.x;
  obj.position.z -= scaledCenter.z;
  obj.position.y -= scaledBox.min.y - yOffset;
  wrapper.updateMatrixWorld(true);

  return { wrapper, size: scaledSize, scale };
}

/**
 * Scales a building GLB to fit cleanly inside a city lot footprint (w × d) with realistic height.
 */
export function fitBuildingToLot(
  gltf: GLTF,
  lotW: number,
  lotD: number,
  targetH: number,
  emissiveList: BuildingEmissiveEntry[],
  castShadow: boolean,
): THREE.Group {
  const clone = gltf.scene.clone(true);
  clone.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(clone);
  const rawSize = new THREE.Vector3();
  box.getSize(rawSize);

  const maxFootprint = Math.max(0.001, Math.max(rawSize.x, rawSize.z));
  const rawH = Math.max(0.001, rawSize.y);
  const targetFoot = Math.min(lotW, lotD) * 0.94;
  const sXZ = targetFoot / maxFootprint;
  // Blend natural aspect ratio with desired lot height so skyscrapers feel monumental without distortion
  const desiredH = Math.max(rawH * sXZ, Math.min(targetH, rawH * sXZ * 1.48));
  const sY = desiredH / rawH;

  clone.scale.set(
    clone.scale.x * sXZ,
    clone.scale.y * sY,
    clone.scale.z * sXZ,
  );
  clone.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(clone);
  const scaledCenter = new THREE.Vector3();
  scaledBox.getCenter(scaledCenter);
  clone.position.x -= scaledCenter.x;
  clone.position.z -= scaledCenter.z;
  clone.position.y -= scaledBox.min.y + 0.08;

  const wrapper = new THREE.Group();
  wrapper.add(clone);

  enhanceBuildingMaterials(clone, emissiveList, castShadow);
  return wrapper;
}

export function enhanceBuildingMaterials(
  root: THREE.Object3D,
  emissiveList: BuildingEmissiveEntry[],
  castShadow: boolean,
): void {
  const seen = new Map<string, THREE.Material>();
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    child.castShadow = castShadow;
    child.receiveShadow = true;

    const origMats = Array.isArray(child.material) ? child.material : [child.material];
    const upgraded = origMats.map((m) => {
      if (!(m instanceof THREE.MeshStandardMaterial)) return m;
      const cacheKey = `${m.uuid}`;
      if (seen.has(cacheKey)) return seen.get(cacheKey)!;

      const name = (m.name || '').toLowerCase();
      const isGlass =
        name.includes('glass') ||
        name.includes('window') ||
        name.includes('lightblue') ||
        name.includes('lightyellow');

      if (isGlass) {
        const phys = new THREE.MeshPhysicalMaterial({
          name: m.name,
          color: name.includes('lightyellow') ? 0xdbe7f2 : m.color.clone().multiplyScalar(0.82),
          metalness: 0.78,
          roughness: 0.08,
          clearcoat: 1.0,
          clearcoatRoughness: 0.06,
          envMapIntensity: 1.9,
          emissive: new THREE.Color(0xffd28e),
          emissiveIntensity: 0.08,
        });
        emissiveList.push({ mat: phys, baseColor: phys.color.clone(), isGlass: true });
        seen.set(cacheKey, phys);
        return phys;
      }

      const std = m.clone();
      std.roughness = name.includes('dark') || name.includes('grey') ? 0.76 : 0.86;
      std.metalness = name.includes('grey') ? 0.14 : 0.04;
      std.envMapIntensity = 0.88;
      seen.set(cacheKey, std);
      return std;
    });

    child.material = Array.isArray(child.material) ? upgraded : upgraded[0];
  });
}

export function enhanceNatureMaterials(root: THREE.Object3D, castShadow: boolean): void {
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    child.castShadow = castShadow;
    child.receiveShadow = true;

    const origMats = Array.isArray(child.material) ? child.material : [child.material];
    const upgraded = origMats.map((m) => {
      if (!(m instanceof THREE.MeshStandardMaterial)) return m;
      const mat = m.clone();
      const name = (mat.name || '').toLowerCase();
      const isFoliage =
        name.includes('green') || name.includes('leaf') || name.includes('grass') || name.includes('palm');
      if (isFoliage) {
        mat.roughness = 0.84;
        mat.metalness = 0.0;
        mat.side = THREE.DoubleSide;
        mat.envMapIntensity = 0.78;
      } else if (name.includes('rock') || name.includes('stone')) {
        mat.roughness = 0.93;
        mat.metalness = 0.04;
      } else {
        // Bark / wood
        mat.roughness = 0.95;
        mat.metalness = 0.0;
      }
      return mat;
    });
    child.material = Array.isArray(child.material) ? upgraded : upgraded[0];
  });
}

export function enhanceStreetlightMesh(
  gltf: GLTF,
  targetHeight: number,
  lampGlowMats: THREE.MeshStandardMaterial[],
  castShadow: boolean,
): THREE.Group {
  const clone = gltf.scene.clone(true);
  clone.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    child.castShadow = castShadow;
    child.receiveShadow = true;
    const origMats = Array.isArray(child.material) ? child.material : [child.material];
    const upgraded = origMats.map((m) => {
      if (!(m instanceof THREE.MeshStandardMaterial)) return m;
      const nm = (m.name || '').toLowerCase();
      const mat = m.clone();
      if (nm.includes('light') || nm.includes('glass')) {
        mat.color.setHex(0xfff1c9);
        mat.emissive.setHex(0xffd27d);
        mat.emissiveIntensity = 0.35;
        mat.roughness = 0.18;
        lampGlowMats.push(mat);
      } else {
        mat.roughness = 0.42;
        mat.metalness = 0.72;
      }
      return mat;
    });
    child.material = Array.isArray(child.material) ? upgraded : upgraded[0];
  });
  return normalizeAndGround(clone, targetHeight, 'height').wrapper;
}

export function enhanceTrafficLightMesh(
  gltf: GLTF,
  targetHeight: number,
  phase: number,
  castShadow: boolean,
): { wrapper: THREE.Group; signal: TrafficSignalEntry | null } {
  const clone = gltf.scene.clone(true);
  let red: THREE.MeshStandardMaterial | null = null;
  let amber: THREE.MeshStandardMaterial | null = null;
  let green: THREE.MeshStandardMaterial | null = null;

  clone.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    child.castShadow = castShadow;
    child.receiveShadow = true;
    const origMats = Array.isArray(child.material) ? child.material : [child.material];
    const upgraded = origMats.map((m) => {
      if (!(m instanceof THREE.MeshStandardMaterial)) return m;
      const nm = (m.name || '').toLowerCase();
      const mat = m.clone();
      if (nm.includes('red')) {
        mat.emissive.setHex(0xef4444);
        mat.emissiveIntensity = 1.6;
        red = mat;
      } else if (nm.includes('yellow') || nm.includes('amber')) {
        mat.emissive.setHex(0xf59e0b);
        mat.emissiveIntensity = 0.05;
        amber = mat;
      } else if (nm.includes('green')) {
        mat.emissive.setHex(0x22c55e);
        mat.emissiveIntensity = 0.05;
        green = mat;
      } else {
        mat.roughness = 0.45;
        mat.metalness = 0.7;
      }
      return mat;
    });
    child.material = Array.isArray(child.material) ? upgraded : upgraded[0];
  });

  const { wrapper } = normalizeAndGround(clone, targetHeight, 'height');
  const signal = red && amber && green ? { red, amber, green, phase } : null;
  return { wrapper, signal };
}

/**
 * Builds the Ferrari 458 Italia hero VehicleRig from ferrari.glb + AO shadow map.
 * Oriented so the front faces -Z in local space (matching TerraVerse driving physics).
 */
export function buildFerrariVehicleRig(
  gltf: GLTF,
  cfg: VehicleConfig,
  aoTex: THREE.Texture | null,
  enableShadows: boolean,
): VehicleRig {
  const root = new THREE.Group();
  const model = gltf.scene.clone(true);

  const wheels: THREE.Object3D[] = [];
  const frontWheelPivots: THREE.Object3D[] = [];
  const taillightMats: THREE.MeshStandardMaterial[] = [];

  const bodyPaint = new THREE.MeshPhysicalMaterial({
    color: cfg.color,
    metalness: 0.88,
    roughness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 2.15,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1624,
    metalness: 0.25,
    roughness: 0.06,
    transmission: 0.0,
    transparent: true,
    opacity: 0.78,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 2.0,
  });

  const tailMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    emissive: 0xff1a1a,
    emissiveIntensity: 0.9,
    roughness: 0.18,
    metalness: 0.2,
  });
  taillightMats.push(tailMat);

  const headMat = new THREE.MeshStandardMaterial({
    color: 0xfefce8,
    emissive: 0xfff5d6,
    emissiveIntensity: 1.2,
    roughness: 0.15,
  });

  const wheelNames = new Set(['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr']);
  const foundWheelNodes: THREE.Object3D[] = [];

  model.traverse((child) => {
    if (wheelNames.has(child.name)) {
      foundWheelNodes.push(child);
    }
    if (child instanceof THREE.Mesh) {
      child.castShadow = enableShadows;
      child.receiveShadow = true;
      const nm = (child.name || '').toLowerCase();
      const matName = !Array.isArray(child.material) ? (child.material.name || '').toLowerCase() : '';
      if (nm === 'body' || matName.includes('body_color')) {
        child.material = bodyPaint;
      } else if (nm === 'glass' || matName.includes('glass_gray')) {
        child.material = glassMat;
      } else if (nm === 'lights_red' || matName.includes('taillight')) {
        child.material = tailMat;
      } else if (nm === 'lights' || nm === 'leds' || matName.includes('projector')) {
        child.material = headMat;
      }
    }
  });

  // Ensure front faces -Z (Three.js ferrari.glb natively faces -Z with Z-forward flipped check)
  model.updateMatrixWorld(true);
  const bbox = new THREE.Box3().setFromObject(model);
  const center = new THREE.Vector3();
  bbox.getCenter(center);
  const size = new THREE.Vector3();
  bbox.getSize(size);
  const scale = 4.6 / Math.max(size.x, size.z, 0.1);
  model.scale.multiplyScalar(scale);
  model.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(model);
  const scaledCenter = new THREE.Vector3();
  scaledBox.getCenter(scaledCenter);
  model.position.x -= scaledCenter.x;
  model.position.z -= scaledCenter.z;
  model.position.y -= scaledBox.min.y;
  root.add(model);

  // Wire steering pivots around front wheels cleanly after scaling
  for (const wn of foundWheelNodes) {
    if (wn.name === 'wheel_fl' || wn.name === 'wheel_fr') {
      const pivot = new THREE.Group();
      pivot.position.copy(wn.position);
      wn.position.set(0, 0, 0);
      wn.parent?.add(pivot);
      pivot.add(wn);
      frontWheelPivots.push(pivot);
    }
    wheels.push(wn);
  }

  // Contact AO shadow plane from ferrari_ao.png
  let shadow: THREE.Mesh;
  if (aoTex) {
    shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.655 * 4.5, 1.3 * 4.4),
      new THREE.MeshBasicMaterial({
        map: aoTex,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      }),
    );
  } else {
    shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 4.8),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }),
    );
  }
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  root.add(shadow);

  // Headlight spotlight (enabled at dusk/night)
  let headSpot: THREE.SpotLight | null = null;
  if (enableShadows) {
    headSpot = new THREE.SpotLight(0xfff4d6, 0, 58, Math.PI / 4.4, 0.55, 1.25);
    headSpot.position.set(0, 0.85, -2.0);
    headSpot.target.position.set(0, 0.2, -16);
    root.add(headSpot);
    root.add(headSpot.target);
  }

  return { root, bodyGroup: root, wheels, frontWheelPivots, headlightMeshes: [], taillightMats, headSpot, shadow };
}

/**
 * Builds a GLB VehicleRig from a Kenney car pack GLB (used for Vanguard SUV & NPC traffic).
 */
export function buildKenneyVehicleRig(
  gltf: GLTF,
  cfg: VehicleConfig,
  enableShadows: boolean,
): VehicleRig {
  const root = new THREE.Group();
  const model = gltf.scene.clone(true);
  // Kenney cars natively face +Z; rotate 180 deg to face -Z matching TerraVerse physics
  model.rotation.y = Math.PI;

  const { wrapper } = normalizeAndGround(model, cfg.bodyStyle === 'suv' ? 4.8 : 4.4, 'length');
  const wheels: THREE.Object3D[] = [];
  const frontWheelPivots: THREE.Object3D[] = [];
  const taillightMats: THREE.MeshStandardMaterial[] = [];

  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xb91c1c,
    emissive: 0xff1e1e,
    emissiveIntensity: 0.9,
    roughness: 0.2,
  });
  taillightMats.push(tailMat);

  // Subtle glowing rear taillight bar for dynamic brake response
  const tailBar = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.14, 0.08), tailMat);
  tailBar.position.set(0, 0.86, 2.38);
  root.add(tailBar);

  wrapper.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = enableShadows;
      child.receiveShadow = true;
      if (child.material instanceof THREE.MeshStandardMaterial) {
        const mat = child.material.clone();
        mat.roughness = 0.28;
        mat.metalness = 0.45;
        mat.envMapIntensity = 1.45;
        child.material = mat;
      }
    }
    const nm = child.name.toLowerCase();
    if (nm.includes('wheel-front-left') || nm.includes('wheel-front-right')) {
      const pivot = new THREE.Group();
      pivot.position.copy(child.position);
      child.position.set(0, 0, 0);
      child.parent?.add(pivot);
      pivot.add(child);
      frontWheelPivots.push(pivot);
      wheels.push(child);
    } else if (nm.includes('wheel-back-left') || nm.includes('wheel-back-right')) {
      wheels.push(child);
    }
  });

  root.add(wrapper);

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 5.0),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.34, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  root.add(shadow);

  let headSpot: THREE.SpotLight | null = null;
  if (enableShadows) {
    headSpot = new THREE.SpotLight(0xfff4d6, 0, 56, Math.PI / 4.4, 0.55, 1.25);
    headSpot.position.set(0, 1.0, -2.1);
    headSpot.target.position.set(0, 0.25, -15);
    root.add(headSpot);
    root.add(headSpot.target);
  }

  return { root, bodyGroup: wrapper, wheels, frontWheelPivots, headlightMeshes: [], taillightMats, headSpot, shadow };
}

/**
 * Builds an animated rigged character from Soldier.glb with Idle / Walk / Run crossfades.
 */
export function buildGlbPlayerRig(gltf: GLTF, enableShadows: boolean): GlbPlayerRig {
  const root = new THREE.Group();
  const model = SkeletonUtils.clone(gltf.scene);
  model.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = enableShadows;
      child.receiveShadow = true;
      if (child.material instanceof THREE.MeshStandardMaterial) {
        const mat = child.material.clone();
        mat.envMapIntensity = 1.1;
        child.material = mat;
      }
    }
  });

  // Soldier.glb natively faces -Z in Three.js examples (verify in Chromium!)
  const { wrapper } = normalizeAndGround(model, 1.82, 'height');
  root.add(wrapper);

  const mixer = new THREE.AnimationMixer(model);
  const actions: GlbPlayerRig['actions'] = {};

  for (const clip of gltf.animations) {
    const nm = clip.name.toLowerCase();
    if (nm === 'idle') actions.idle = mixer.clipAction(clip);
    else if (nm === 'walk') actions.walk = mixer.clipAction(clip);
    else if (nm === 'run') actions.run = mixer.clipAction(clip);
  }

  if (actions.idle) {
    actions.idle.play();
  }

  return {
    root,
    model,
    mixer,
    actions,
    activeAction: 'idle',
    dispose: () => {
      mixer.stopAllAction();
    },
  };
}

export function setGlbPlayerAction(rig: GlbPlayerRig, next: 'idle' | 'walk' | 'run'): void {
  if (rig.activeAction === next) return;
  const fromAction = rig.actions[rig.activeAction];
  const toAction = rig.actions[next];
  if (!toAction) return;
  toAction.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
  if (fromAction) {
    fromAction.crossFadeTo(toAction, 0.22, false);
  }
  rig.activeAction = next;
}

export function cloneGlbNpcCar(gltf: GLTF, enableShadows: boolean): THREE.Group {
  const clone = gltf.scene.clone(true);
  // Kenney cars face +Z -> rotate to face -Z matching TerraVerse traffic direction
  clone.rotation.y = Math.PI;
  clone.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = enableShadows;
      child.receiveShadow = true;
      if (child.material instanceof THREE.MeshStandardMaterial) {
        const mat = child.material.clone();
        mat.roughness = 0.28;
        mat.metalness = 0.42;
        mat.envMapIntensity = 1.4;
        child.material = mat;
      }
    }
  });
  return normalizeAndGround(clone, 4.35, 'length').wrapper;
}

export function cloneGlbStork(gltf: GLTF): { group: THREE.Group; mixer: THREE.AnimationMixer } {
  const clone = SkeletonUtils.clone(gltf.scene);
  clone.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = false;
      child.receiveShadow = false;
    }
  });
  const { wrapper } = normalizeAndGround(clone, 2.2, 'maxXZ');
  const mixer = new THREE.AnimationMixer(clone);
  if (gltf.animations.length > 0) {
    const act = mixer.clipAction(gltf.animations[0]);
    act.time = Math.random() * gltf.animations[0].duration;
    act.play();
  }
  return { group: wrapper, mixer };
}
