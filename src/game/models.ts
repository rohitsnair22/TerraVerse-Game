import * as THREE from 'three';
import type { ProceduralTextureSet } from './textures';
import type { VehicleConfig } from './types';

export interface PlayerRig {
  root: THREE.Group;
  body: THREE.Group;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  headGroup: THREE.Group;
  shadow: THREE.Mesh;
}

export function createContactShadow(tex: THREE.CanvasTexture, rx: number, rz: number): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(rx * 2, rz * 2), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.04;
  return mesh;
}

/**
 * Detailed articulated humanoid explorer (bottom-center pivot at y = 0).
 */
export function buildPlayerRig(textures: ProceduralTextureSet): PlayerRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const jacketMat = new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.72, metalness: 0.08 });
  const vestMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.58, metalness: 0.22 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x2f3b4a, roughness: 0.88, metalness: 0.02 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xe8b58b, roughness: 0.62, metalness: 0.0 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x271d18, roughness: 0.82 });
  const visorMat = new THREE.MeshPhysicalMaterial({ color: 0x0ea5e9, roughness: 0.1, metalness: 0.88, clearcoat: 1.0, emissive: 0x0284c7, emissiveIntensity: 0.22 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.78, metalness: 0.08 });
  const packMat = new THREE.MeshStandardMaterial({ color: 0x3b4d3e, roughness: 0.8, metalness: 0.05 });
  const bedrollMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.85 });

  // Sculpted upper torso + tactical vest + shoulder pads + collar
  const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.2, 0.28, 12), vestMat);
  waist.position.y = 0.88;
  waist.scale.set(1.12, 1, 0.76);
  waist.castShadow = true;
  body.add(waist);

  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.22, 0.44, 12), jacketMat);
  chest.position.y = 1.22;
  chest.scale.set(1.18, 1, 0.74);
  chest.castShadow = true;
  body.add(chest);

  const vest = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.34, 0.34), vestMat);
  vest.position.set(0, 1.21, 0);
  body.add(vest);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.045, 8, 14), vestMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 1.44;
  body.add(collar);

  [-0.31, 0.31].forEach((sx) => {
    const pad = new THREE.Mesh(new THREE.SphereGeometry(0.125, 10, 8), jacketMat);
    pad.position.set(sx, 1.38, 0);
    pad.scale.set(1.0, 0.85, 0.9);
    pad.castShadow = true;
    body.add(pad);
  });

  // Expedition backpack with rolled blanket, straps, and cyan locator beacon
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.44, 0.22), packMat);
  pack.position.set(0, 1.2, 0.24);
  pack.castShadow = true;
  body.add(pack);
  const packPocket = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.09), vestMat);
  packPocket.position.set(0, 1.12, 0.35);
  body.add(packPocket);
  const bedroll = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.38, 12), bedrollMat);
  bedroll.rotation.z = Math.PI / 2;
  bedroll.position.set(0, 1.46, 0.24);
  body.add(bedroll);
  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.048, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
  );
  beacon.position.set(0.14, 1.44, 0.32);
  body.add(beacon);

  // Neck + sculpted Head + hair + sunglasses/visor
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.12, 10), skinMat);
  neck.position.y = 1.49;
  body.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.y = 1.66;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.185, 16, 14), skinMat);
  head.scale.set(0.95, 1.06, 0.98);
  head.castShadow = true;
  headGroup.add(head);

  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.198, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.64),
    hairMat,
  );
  hair.position.set(0, 0.03, 0.015);
  hair.castShadow = true;
  headGroup.add(hair);

  // Cap brim facing -Z forward
  const capBrim = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.025, 0.18), vestMat);
  capBrim.position.set(0, 0.085, -0.17);
  capBrim.rotation.x = 0.08;
  headGroup.add(capBrim);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.068, 0.07), visorMat);
  visor.position.set(0, 0.015, -0.175);
  headGroup.add(visor);
  body.add(headGroup);

  // Articulated arms with cuffs & gloved hands
  const makeArm = (side: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.34, 1.38, 0);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.24, 6, 10), jacketMat);
    upper.position.y = -0.16;
    upper.castShadow = true;
    pivot.add(upper);
    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.2, 6, 10), vestMat);
    forearm.position.set(0, -0.39, -0.02);
    forearm.rotation.x = -0.18;
    forearm.castShadow = true;
    pivot.add(forearm);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), bootMat);
    hand.position.set(0, -0.54, -0.055);
    pivot.add(hand);
    return pivot;
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  body.add(leftArm, rightArm);

  // Articulated legs with kneepads & rugged hiking boots
  const makeLeg = (side: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.145, 0.8, 0);
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.28, 6, 10), pantsMat);
    thigh.position.y = -0.2;
    thigh.castShadow = true;
    pivot.add(thigh);
    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.074, 0.28, 6, 10), pantsMat);
    shin.position.y = -0.5;
    shin.castShadow = true;
    pivot.add(shin);
    const knee = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.06), vestMat);
    knee.position.set(0, -0.36, -0.08);
    pivot.add(knee);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.13, 0.29), bootMat);
    boot.position.set(0, -0.735, -0.045);
    boot.castShadow = true;
    pivot.add(boot);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.035, 0.305), vestMat);
    sole.position.set(0, -0.785, -0.045);
    pivot.add(sole);
    return pivot;
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  body.add(leftLeg, rightLeg);

  const shadow = createContactShadow(textures.contactShadow, 0.56, 0.56);
  root.add(shadow);

  return { root, body, leftArm, rightArm, leftLeg, rightLeg, headGroup, shadow };
}

export interface VehicleRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  wheels: THREE.Object3D[];
  frontWheelPivots: THREE.Object3D[];
  headlightMeshes: THREE.Mesh[];
  taillightMats: THREE.MeshStandardMaterial[];
  headSpot: THREE.SpotLight | null;
  shadow: THREE.Mesh;
}

/**
 * Helper to extrude a sleek automotive side profile along X, centered cleanly on origin facing -Z.
 */
function buildCarBodyGeometry(bodyStyle: 'sports' | 'suv' | 'hyper', width: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  if (bodyStyle === 'suv') {
    s.moveTo(-2.22, 0.42);
    s.lineTo(2.22, 0.42);
    s.lineTo(2.26, 0.85);
    s.lineTo(2.14, 1.32);
    s.lineTo(1.75, 1.88);
    s.lineTo(-0.45, 1.92);
    s.lineTo(-0.98, 1.28);
    s.lineTo(-2.08, 1.18);
    s.lineTo(-2.28, 0.82);
    s.closePath();
  } else if (bodyStyle === 'hyper') {
    s.moveTo(-2.32, 0.24);
    s.lineTo(2.3, 0.28);
    s.lineTo(2.34, 0.72);
    s.lineTo(2.05, 0.92);
    s.lineTo(1.05, 1.06);
    s.lineTo(0.45, 1.32);
    s.lineTo(-0.55, 1.3);
    s.lineTo(-1.35, 0.86);
    s.lineTo(-2.26, 0.62);
    s.closePath();
  } else {
    // Sleek sculpted fastback sports coupe (Apex GT)
    s.moveTo(-2.24, 0.28);
    s.lineTo(2.22, 0.32);
    s.lineTo(2.26, 0.78);
    s.lineTo(2.0, 0.98);
    s.lineTo(1.18, 1.06);
    s.lineTo(0.55, 1.4);
    s.lineTo(-0.48, 1.38);
    s.lineTo(-1.22, 0.94);
    s.lineTo(-2.16, 0.74);
    s.lineTo(-2.28, 0.5);
    s.closePath();
  }

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: width - 0.16,
    bevelEnabled: true,
    bevelThickness: 0.11,
    bevelSize: 0.08,
    bevelSegments: 4,
    curveSegments: 12,
  });
  // Center extrusion depth and rotate so profile X -> -Z (forward)
  geo.translate(0, 0, -(width - 0.16) / 2);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Multi-spoke alloy wheel + tire + brake caliper assembly.
 */
function buildWheelAssembly(radius: number, width: number, tireMat: THREE.Material, alloyMat: THREE.Material, caliperMat: THREE.Material): THREE.Group {
  const spin = new THREE.Group();
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 24);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  spin.add(tire);

  const rimGeo = new THREE.CylinderGeometry(radius * 0.68, radius * 0.68, width + 0.025, 20);
  rimGeo.rotateZ(Math.PI / 2);
  const innerDark = new THREE.Mesh(
    rimGeo,
    new THREE.MeshStandardMaterial({ color: 0x11151b, roughness: 0.65, metalness: 0.4 }),
  );
  spin.add(innerDark);

  // Outer polished rim lip
  const lipGeo = new THREE.TorusGeometry(radius * 0.66, radius * 0.055, 8, 24);
  lipGeo.rotateY(Math.PI / 2);
  [-width / 2 - 0.01, width / 2 + 0.01].forEach((side) => {
    const lip = new THREE.Mesh(lipGeo, alloyMat);
    lip.position.x = side;
    spin.add(lip);
  });

  // 5-spoke sculpted alloy design
  const spokeGeo = new THREE.BoxGeometry(width + 0.04, radius * 1.24, radius * 0.13);
  for (let i = 0; i < 5; i++) {
    const spoke = new THREE.Mesh(spokeGeo, alloyMat);
    spoke.rotation.x = (i / 5) * Math.PI * 2;
    spin.add(spoke);
  }

  // Center hubcap + caliper accent
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.18, radius * 0.18, width + 0.06, 12), caliperMat);
  hub.rotation.z = Math.PI / 2;
  spin.add(hub);

  return spin;
}

/**
 * AAA sculpted composite 3D vehicle facing -Z forward with clearcoat metallic paint,
 * extruded aerodynamic profile, wheel arches, multi-spoke rims, side mirrors, diffuser,
 * functioning headlights & dynamic brake lights.
 */
export function buildVehicleRig(
  config: VehicleConfig,
  textures: ProceduralTextureSet,
  withSpotlight = false,
): VehicleRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const isSuv = config.bodyStyle === 'suv';
  const isHyper = config.bodyStyle === 'hyper';
  const width = isSuv ? 2.12 : 2.0;
  const length = isSuv ? 4.52 : isHyper ? 4.65 : 4.46;

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: config.color,
    roughness: 0.24,
    metalness: 0.56,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    envMapIntensity: 0.95,
  });
  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x161b22,
    roughness: 0.45,
    metalness: 0.45,
  });
  const alloyMat = new THREE.MeshStandardMaterial({
    color: 0xdbe4ee,
    roughness: 0.18,
    metalness: 0.94,
    envMapIntensity: 1.3,
  });
  const caliperMat = new THREE.MeshStandardMaterial({
    color: isHyper ? 0x38bdf8 : 0xe63946,
    roughness: 0.35,
    metalness: 0.5,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1522,
    roughness: 0.05,
    metalness: 0.35,
    clearcoat: 1.0,
    envMapIntensity: 1.6,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: config.accentColor,
    roughness: 0.3,
    metalness: 0.45,
    emissive: isHyper ? config.accentColor : 0x000000,
    emissiveIntensity: isHyper ? 0.55 : 0,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x141619,
    roughness: 0.92,
    metalness: 0.02,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfffce8,
    emissive: 0xfff3c4,
    emissiveIntensity: 1.4,
    roughness: 0.12,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xff2b38,
    emissive: 0xdc1424,
    emissiveIntensity: 1.25,
    roughness: 0.16,
  });

  // Sculpted extruded automotive body
  const shellGeo = buildCarBodyGeometry(config.bodyStyle, width);
  const shell = new THREE.Mesh(shellGeo, paintMat);
  shell.castShadow = true;
  shell.receiveShadow = true;
  bodyGroup.add(shell);

  // Dark lower carbon splitter / side skirts / rear diffuser
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(width + 0.08, 0.12, length * 0.98), carbonMat);
  skirt.position.y = isSuv ? 0.42 : 0.28;
  bodyGroup.add(skirt);

  // Front grille recess + aero splitter lip
  const grille = new THREE.Mesh(new THREE.BoxGeometry(width * 0.58, isSuv ? 0.34 : 0.22, 0.12), carbonMat);
  grille.position.set(0, isSuv ? 0.78 : 0.48, -length * 0.51);
  bodyGroup.add(grille);

  // Tinted panoramic windshield + rear glass overlays
  const ws = new THREE.Mesh(new THREE.PlaneGeometry(width * 0.78, isSuv ? 0.72 : 0.78), glassMat);
  ws.position.set(0, isSuv ? 1.54 : 1.15, isSuv ? -0.78 : -0.78);
  ws.rotation.x = isSuv ? -0.7 : -1.04;
  ws.rotation.y = Math.PI;
  bodyGroup.add(ws);

  const rearGlass = new THREE.Mesh(new THREE.PlaneGeometry(width * 0.74, isSuv ? 0.56 : 0.8), glassMat);
  rearGlass.position.set(0, isSuv ? 1.58 : 1.14, isSuv ? 1.98 : 0.92);
  rearGlass.rotation.x = isSuv ? -0.45 : -1.08;
  bodyGroup.add(rearGlass);

  // Side window strips
  const sideWinGeo = new THREE.BoxGeometry(width + 0.04, isSuv ? 0.48 : 0.28, isSuv ? 2.4 : 1.65);
  const sideWin = new THREE.Mesh(sideWinGeo, glassMat);
  sideWin.position.set(0, isSuv ? 1.56 : 1.14, isSuv ? 0.52 : 0.12);
  bodyGroup.add(sideWin);

  // Racing / trim stripe along hood & roof
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(isHyper ? 0.18 : 0.28, 0.025, length * 0.76), accentMat);
  stripe.position.set(0, isSuv ? 2.0 : 1.48, -0.05);
  bodyGroup.add(stripe);

  // Side wing mirrors
  [-1, 1].forEach((s) => {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.11, 0.16), paintMat);
    mirror.position.set(s * (width * 0.54), isSuv ? 1.32 : 0.98, -0.68);
    bodyGroup.add(mirror);
  });

  // Style-specific details
  if (isSuv) {
    const rack = new THREE.Mesh(new THREE.BoxGeometry(width * 0.76, 0.07, 2.3), carbonMat);
    rack.position.set(0, 2.04, 0.58);
    bodyGroup.add(rack);
    const bull = new THREE.Mesh(new THREE.BoxGeometry(width * 0.7, 0.34, 0.14), alloyMat);
    bull.position.set(0, 0.68, -length * 0.53);
    bodyGroup.add(bull);
    const spare = buildWheelAssembly(0.39, 0.24, tireMat, alloyMat, caliperMat);
    spare.rotation.y = Math.PI / 2;
    spare.position.set(0, 1.1, length * 0.54);
    bodyGroup.add(spare);
  } else {
    // Sculpted rear GT wing
    [-0.64, 0.64].forEach((px) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.26, 0.18), carbonMat);
      post.position.set(px, 0.98, length * 0.42);
      bodyGroup.add(post);
    });
    const wing = new THREE.Mesh(new THREE.BoxGeometry(width * 0.98, 0.055, 0.34), isHyper ? accentMat : carbonMat);
    wing.position.set(0, 1.12, length * 0.45);
    wing.rotation.x = 0.08;
    bodyGroup.add(wing);
  }

  // Sculpted LED DRL Headlights & Full-Width Rear Lightbar (proud of extruded bumper)
  const headlightMeshes: THREE.Mesh[] = [];
  [-1, 1].forEach((s) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.09, 0.09), headlightMat);
    hl.position.set(s * (width * 0.33), isSuv ? 0.98 : 0.66, -length * 0.525);
    bodyGroup.add(hl);
    headlightMeshes.push(hl);

    // Exhaust tips
    const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.24, 12), alloyMat);
    ex.rotation.x = Math.PI / 2;
    ex.position.set(s * 0.52, isSuv ? 0.46 : 0.36, length * 0.53);
    bodyGroup.add(ex);
  });

  // Dark rear fascia housing framing the full-width glowing LED tailbar
  const rearDiffuser = new THREE.Mesh(new THREE.BoxGeometry(width * 0.92, isSuv ? 0.22 : 0.2, 0.1), carbonMat);
  rearDiffuser.position.set(0, isSuv ? 0.5 : 0.38, length * 0.515);
  bodyGroup.add(rearDiffuser);

  const rearBezel = new THREE.Mesh(new THREE.BoxGeometry(width * 0.88, 0.14, 0.09), carbonMat);
  rearBezel.position.set(0, isSuv ? 0.98 : 0.72, length * 0.515);
  bodyGroup.add(rearBezel);

  const lightbar = new THREE.Mesh(new THREE.BoxGeometry(width * 0.82, 0.085, 0.1), taillightMat);
  lightbar.position.set(0, isSuv ? 0.98 : 0.72, length * 0.528);
  bodyGroup.add(lightbar);

  // 4 rotating multi-spoke wheels with steering front pivots
  const wheelRadius = isSuv ? 0.46 : 0.37;
  const wheelWidth = isSuv ? 0.34 : 0.29;
  const wheelX = width * 0.51;
  const frontZ = -1.36;
  const rearZ = 1.38;

  const wheels: THREE.Object3D[] = [];
  const frontWheelPivots: THREE.Object3D[] = [];
  const wPos: [number, number, boolean][] = [
    [-wheelX, frontZ, true],
    [wheelX, frontZ, true],
    [-wheelX, rearZ, false],
    [wheelX, rearZ, false],
  ];
  for (const [wx, wz, isFront] of wPos) {
    const pivot = new THREE.Group();
    pivot.position.set(wx, wheelRadius, wz);
    const spin = buildWheelAssembly(wheelRadius, wheelWidth, tireMat, alloyMat, caliperMat);
    pivot.add(spin);
    root.add(pivot);
    wheels.push(spin);
    if (isFront) frontWheelPivots.push(pivot);
  }

  let headSpot: THREE.SpotLight | null = null;
  if (withSpotlight) {
    headSpot = new THREE.SpotLight(0xfff4d6, 0, 65, Math.PI / 4.4, 0.55, 1.2);
    headSpot.position.set(0, isSuv ? 1.05 : 0.72, -length * 0.48);
    headSpot.target.position.set(0, 0, -28);
    root.add(headSpot, headSpot.target);
  }

  const shadow = createContactShadow(textures.contactShadow, width * 0.76, length * 0.64);
  root.add(shadow);

  return {
    root,
    bodyGroup,
    wheels,
    frontWheelPivots,
    headlightMeshes,
    taillightMats: [taillightMat],
    headSpot,
    shadow,
  };
}

let cachedNpcBodyGeo: THREE.ExtrudeGeometry | null = null;

/**
 * Sleek extruded NPC traffic sedan.
 */
export function buildNpcCar(color: number): THREE.Group {
  const g = new THREE.Group();
  if (!cachedNpcBodyGeo) {
    const s = new THREE.Shape();
    s.moveTo(-2.0, 0.28);
    s.lineTo(1.96, 0.28);
    s.lineTo(2.0, 0.72);
    s.lineTo(1.62, 0.88);
    s.lineTo(0.86, 1.02);
    s.lineTo(0.38, 1.38);
    s.lineTo(-0.72, 1.36);
    s.lineTo(-1.35, 0.9);
    s.lineTo(-2.02, 0.68);
    s.closePath();
    cachedNpcBodyGeo = new THREE.ExtrudeGeometry(s, {
      depth: 1.66,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.06,
      bevelSegments: 2,
    });
    cachedNpcBodyGeo.translate(0, 0, -0.83);
    cachedNpcBodyGeo.rotateY(Math.PI / 2);
    cachedNpcBodyGeo.computeVertexNormals();
  }

  const bodyMat = new THREE.MeshPhysicalMaterial({ color, roughness: 0.28, metalness: 0.62, clearcoat: 0.85 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.12, metalness: 0.45 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x161618, roughness: 0.9 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.25, metalness: 0.85 });

  g.add(new THREE.Mesh(cachedNpcBodyGeo, bodyMat));
  const win = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.34, 1.85), glassMat);
  win.position.set(0, 1.13, 0.16);
  g.add(win);

  const wGeo = new THREE.CylinderGeometry(0.33, 0.33, 0.22, 14);
  wGeo.rotateZ(Math.PI / 2);
  const rGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.24, 10);
  rGeo.rotateZ(Math.PI / 2);
  [[-0.92, -1.25], [0.92, -1.25], [-0.92, 1.25], [0.92, 1.25]].forEach(([x, z]) => {
    const w = new THREE.Mesh(wGeo, wheelMat);
    const rim = new THREE.Mesh(rGeo, rimMat);
    w.position.set(x, 0.33, z);
    rim.position.set(x, 0.33, z);
    g.add(w, rim);
  });

  const hlMat = new THREE.MeshBasicMaterial({ color: 0xfff8dc });
  const tlMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  [-0.58, 0.58].forEach((x) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.09, 0.06), hlMat);
    hl.position.set(x, 0.64, -2.02);
    g.add(hl);
  });
  const tl = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.085, 0.06), tlMat);
  tl.position.set(0, 0.68, 2.02);
  g.add(tl);
  return g;
}

/**
 * Engineered Suspension Bridge anchored strictly to authoritative BridgeDef endpoints.
 * Concrete flared abutments seat deeply into both banks, piers plunge to seabed (y=-12),
 * and twin pylons/cables/guardrails sit strictly OUTSIDE driving lanes.
 */
export function buildSuspensionBridge(
  bridge: {
    startX: number;
    startZ: number;
    endX: number;
    endZ: number;
    deckY: number;
    width: number;
    length: number;
    abutmentLength: number;
  },
  textures: ProceduralTextureSet,
): THREE.Group {
  const g = new THREE.Group();
  const cx = (bridge.startX + bridge.endX) * 0.5;
  const cz = (bridge.startZ + bridge.endZ) * 0.5;
  const yaw = -Math.atan2(bridge.endZ - bridge.startZ, bridge.endX - bridge.startX);
  const span = bridge.length;
  const w = bridge.width;
  const deckY = bridge.deckY;

  const concreteMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.84, metalness: 0.06 });
  const darkConcreteMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9, metalness: 0.05 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xb93c14, roughness: 0.38, metalness: 0.72 });
  const cableMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.84 });

  const deckTex = textures.roadAlbedo.clone();
  deckTex.needsUpdate = true;
  deckTex.repeat.set(1, span / 12);
  deckTex.rotation = Math.PI / 2;
  deckTex.center.set(0.5, 0.5);
  const deckMat = new THREE.MeshStandardMaterial({ map: deckTex, roughness: 0.76, metalness: 0.05 });

  const local = new THREE.Group();

  // Structural deck slab + asphalt surface
  const deckSlab = new THREE.Mesh(new THREE.BoxGeometry(span + 2.4, 1.15, w + 3.0), darkConcreteMat);
  deckSlab.position.set(0, -0.58, 0);
  deckSlab.castShadow = true;
  deckSlab.receiveShadow = true;
  local.add(deckSlab);

  const asphalt = new THREE.Mesh(new THREE.BoxGeometry(span + 2.6, 0.14, w), deckMat);
  asphalt.position.set(0, -0.02, 0);
  asphalt.receiveShadow = true;
  local.add(asphalt);

  // Flared concrete end abutments extending deep beneath the embankment (-12m)
  [-span * 0.5 - 3.6, span * 0.5 + 3.6].forEach((ax) => {
    const ab = new THREE.Mesh(new THREE.BoxGeometry(8.5, deckY + 12.0, w + 5.2), concreteMat);
    ab.position.set(ax, -(deckY + 12.0) * 0.5 - 0.1, 0);
    ab.receiveShadow = true;
    local.add(ab);
    // Wing walls
    [-w * 0.5 - 2.1, w * 0.5 + 2.1].forEach((wz) => {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(10.0, 2.6, 0.9), concreteMat);
      wing.position.set(ax + Math.sign(ax) * 1.6, 0.3, wz);
      local.add(wing);
    });
  });

  // Raised pedestrian walkways & guardrails strictly OUTSIDE driving lanes (±(w/2 + 0.65))
  [-w * 0.5 - 0.72, w * 0.5 + 0.72].forEach((zOff) => {
    const walk = new THREE.Mesh(new THREE.BoxGeometry(span + 2.4, 0.38, 1.4), concreteMat);
    walk.position.set(0, 0.18, zOff);
    local.add(walk);

    const railZ = zOff + Math.sign(zOff) * 0.58;
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(span + 2.4, 0.22, 0.22), steelMat);
    topRail.position.set(0, 1.15, railZ);
    const midRail = new THREE.Mesh(new THREE.BoxGeometry(span + 2.4, 0.14, 0.16), steelMat);
    midRail.position.set(0, 0.68, railZ);
    local.add(topRail, midRail);

    const postCount = Math.max(8, Math.floor(span / 4.5));
    for (let i = 0; i <= postCount; i++) {
      const px = -span * 0.5 + (i / postCount) * span;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.12, 0.22), steelMat);
      post.position.set(px, 0.62, railZ);
      local.add(post);
    }
  });

  // Twin art-deco suspension pylons + underwater piers extending to riverbed
  const pylonXs = [-span * 0.24, span * 0.24];
  const pylonTop = 23.0;
  pylonXs.forEach((px) => {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(4.2, deckY + 12.0, w + 4.4), darkConcreteMat);
    pier.position.set(px, -(deckY + 12.0) * 0.5 - 0.8, 0);
    local.add(pier);

    [-w * 0.5 - 1.35, w * 0.5 + 1.35].forEach((pz) => {
      const col = new THREE.Mesh(new THREE.BoxGeometry(2.2, pylonTop + 1.0, 2.0), concreteMat);
      col.position.set(px, pylonTop * 0.5, pz);
      col.castShadow = true;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.2, 2.3), steelMat);
      cap.position.set(px, pylonTop + 0.5, pz);
      local.add(col, cap);
    });
    const crossHigh = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.8, w + 3.4), steelMat);
    crossHigh.position.set(px, pylonTop - 2.6, 0);
    const crossMid = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.3, w + 3.0), steelMat);
    crossMid.position.set(px, 11.2, 0); // Generous truck/camera clearance above roadway
    local.add(crossHigh, crossMid);
  });

  // Main catenary cables + vertical suspenders anchored outside driving width
  [-w * 0.5 - 1.35, w * 0.5 + 1.35].forEach((pz) => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-span * 0.5, 1.4, pz),
      new THREE.Vector3(pylonXs[0], pylonTop - 0.2, pz),
      new THREE.Vector3(0, 4.9, pz),
      new THREE.Vector3(pylonXs[1], pylonTop - 0.2, pz),
      new THREE.Vector3(span * 0.5, 1.4, pz),
    ]);
    local.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 36, 0.22, 8, false), cableMat));

    for (let i = 1; i <= 15; i++) {
      const pt = curve.getPoint(i / 16);
      const h = Math.max(0.5, pt.y - 0.2);
      const hanger = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, h, 5), cableMat);
      hanger.position.set(pt.x, h * 0.5 + 0.2, pz);
      local.add(hanger);
    }
  });

  local.position.set(cx, deckY, cz);
  local.rotation.y = yaw;
  g.add(local);
  return g;
}

/**
 * Engineered Concrete Viaduct Bridge for Ring Highway river crossings.
 * Perfectly aligned between BridgeDef endpoints with solid riverbed piers & outer barriers.
 */
export function buildViaductBridge(
  bridge: {
    startX: number;
    startZ: number;
    endX: number;
    endZ: number;
    deckY: number;
    width: number;
    length: number;
  },
  textures: ProceduralTextureSet,
): THREE.Group {
  const g = new THREE.Group();
  const cx = (bridge.startX + bridge.endX) * 0.5;
  const cz = (bridge.startZ + bridge.endZ) * 0.5;
  const yaw = -Math.atan2(bridge.endZ - bridge.startZ, bridge.endX - bridge.startX);
  const span = bridge.length;
  const w = bridge.width;
  const deckY = bridge.deckY;

  const concreteMat = new THREE.MeshStandardMaterial({ color: 0xc8d1db, roughness: 0.86, metalness: 0.05 });
  const pierMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9, metalness: 0.05 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.65 });
  const deckTex = textures.roadAlbedo.clone();
  deckTex.needsUpdate = true;
  deckTex.repeat.set(1, span / 12);
  deckTex.rotation = Math.PI / 2;
  deckTex.center.set(0.5, 0.5);
  const deckMat = new THREE.MeshStandardMaterial({ map: deckTex, roughness: 0.78, metalness: 0.04 });

  const local = new THREE.Group();

  // Girder box & asphalt surface
  const girder = new THREE.Mesh(new THREE.BoxGeometry(span + 2.0, 1.4, w + 1.8), concreteMat);
  girder.position.set(0, -0.72, 0);
  girder.castShadow = true;
  girder.receiveShadow = true;
  const asphalt = new THREE.Mesh(new THREE.BoxGeometry(span + 2.4, 0.14, w), deckMat);
  asphalt.position.set(0, -0.02, 0);
  asphalt.receiveShadow = true;
  local.add(girder, asphalt);

  // Heavy end abutments seated solidly into dry banks
  [-span * 0.5 - 3.2, span * 0.5 + 3.2].forEach((ax) => {
    const ab = new THREE.Mesh(new THREE.BoxGeometry(7.2, deckY + 12.0, w + 3.4), concreteMat);
    ab.position.set(ax, -(deckY + 12.0) * 0.5 - 0.1, 0);
    ab.receiveShadow = true;
    local.add(ab);
  });

  // Intermediate twin-column concrete piers into riverbed
  const pierCount = Math.max(2, Math.floor(span / 20));
  for (let i = 1; i < pierCount; i++) {
    const px = -span * 0.5 + (i / pierCount) * span;
    const capBeam = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.1, w + 1.0), concreteMat);
    capBeam.position.set(px, -1.7, 0);
    local.add(capBeam);
    [-w * 0.34, w * 0.34].forEach((pz) => {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.15, deckY + 11.5, 12), pierMat);
      col.position.set(px, -(deckY + 11.5) * 0.5 - 1.5, pz);
      local.add(col);
    });
  }

  // Jersey concrete parapets + steel guardrails strictly outside lanes
  [-w * 0.5 - 0.45, w * 0.5 + 0.45].forEach((zOff) => {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(span + 2.2, 0.72, 0.55), concreteMat);
    curb.position.set(0, 0.36, zOff);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(span + 2.2, 0.2, 0.24), railMat);
    rail.position.set(0, 1.05, zOff);
    local.add(curb, rail);
  });

  // Deck streetlights alternating cleanly along outside edges
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  for (let px = -span * 0.38; px <= span * 0.38; px += 18) {
    [-w * 0.5 - 0.55, w * 0.5 + 0.55].forEach((lz) => {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 4.6, 8), railMat);
      pole.position.set(px, 2.3, lz);
      const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.16, 0.4), lampMat);
      bulb.position.set(px, 4.6, lz - Math.sign(lz) * 0.3);
      local.add(pole, bulb);
    });
  }

  local.position.set(cx, deckY, cz);
  local.rotation.y = yaw;
  g.add(local);
  return g;
}

/**
 * Curved Northridge Tunnel built directly from the authoritative segment samples.
 * Guarantees full clearance across every meter of roadway and flush concrete portals.
 */
export function buildAlignedTunnel(
  samples: { x: number; y: number; z: number; tx: number; tz: number }[],
  roadWidth: number,
): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x56606d, roughness: 0.9, metalness: 0.06 });
  const innerMat = new THREE.MeshStandardMaterial({ color: 0x161d26, roughness: 0.95, side: THREE.BackSide });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.65, metalness: 0.25 });
  const lightMat = new THREE.MeshBasicMaterial({ color: 0xfde68a });

  const innerR = roadWidth * 0.5 + 1.45;
  const outerR = innerR + 1.15;

  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i];
    const b = samples[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z) + 0.55;
    const mx = (a.x + b.x) * 0.5;
    const my = (a.y + b.y) * 0.5;
    const mz = (a.z + b.z) * 0.5;
    const yaw = Math.atan2(b.x - a.x, b.z - a.z);

    const ring = new THREE.Group();
    const outer = new THREE.Mesh(
      new THREE.CylinderGeometry(outerR, outerR, len, 14, 1, true, 0, Math.PI),
      stoneMat,
    );
    outer.rotation.x = Math.PI / 2;
    outer.rotation.z = Math.PI / 2;
    outer.castShadow = true;
    outer.receiveShadow = true;

    const inner = new THREE.Mesh(
      new THREE.CylinderGeometry(innerR, innerR, len + 0.1, 14, 1, true, 0, Math.PI),
      innerMat,
    );
    inner.rotation.x = Math.PI / 2;
    inner.rotation.z = Math.PI / 2;
    ring.add(outer, inner);

    if (i % 2 === 0) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.2, 0.6), lightMat);
      strip.position.set(0, innerR - 0.35, 0);
      ring.add(strip);
    }

    // Thick vertical concrete wing walls anchoring arch cleanly below roadway
    [-innerR, innerR].forEach((wx) => {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.2, len), trimMat);
      wall.position.set(wx, -0.5, 0);
      ring.add(wall);
    });

    ring.position.set(mx, my + 0.05, mz);
    ring.rotation.y = yaw;
    g.add(ring);
  }

  // Portal arches strictly at exact start and end tunnel nodes
  [0, samples.length - 1].forEach((idx) => {
    const s = samples[idx];
    const portal = new THREE.Mesh(new THREE.TorusGeometry(innerR + 0.45, 0.95, 10, 22, Math.PI), trimMat);
    portal.position.set(s.x, s.y + 0.05, s.z);
    portal.rotation.y = Math.atan2(s.tx, s.tz);
    g.add(portal);
  });

  return g;
}

/**
 * Detailed exploration landmarks (Observatory, Lighthouse, Verdant Monoliths, Solaris Fountain Plaza).
 */
export function buildLandmarkMesh(kind: string): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xd6d3cd, roughness: 0.85, metalness: 0.05 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x2a3441, roughness: 0.32, metalness: 0.82 });
  const glowAmber = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
  const glowCyan = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

  if (kind === 'observatory') {
    const terrace = new THREE.Mesh(new THREE.CylinderGeometry(12.2, 13.5, 1.4, 24), stoneMat);
    terrace.position.y = 0.7;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 9.2, 8.2, 20), stoneMat);
    base.position.y = 4.8;
    base.castShadow = true;
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(8.7, 8.7, 1.2, 20), darkMetal);
    collar.position.y = 9.0;
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(8.0, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.52),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.24, metalness: 0.76 }),
    );
    dome.position.y = 9.4;
    dome.castShadow = true;
    const slit = new THREE.Mesh(new THREE.BoxGeometry(2.3, 6.2, 6.6), darkMetal);
    slit.position.set(0, 12.8, 4.2);
    slit.rotation.x = -0.35;
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.05, 6.8, 16), darkMetal);
    scope.rotation.x = Math.PI / 3;
    scope.position.set(0, 14.0, 6.7);
    g.add(terrace, base, collar, dome, slit, scope);
  } else if (kind === 'lighthouse') {
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.72 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xc92a2a, roughness: 0.65 });
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.8, 1.8, 16), stoneMat);
    plinth.position.y = 0.9;
    g.add(plinth);
    for (let i = 0; i < 4; i++) {
      const seg = new THREE.Mesh(
        new THREE.CylinderGeometry(3.4 - i * 0.42, 3.8 - i * 0.42, 6.2, 16),
        i % 2 === 0 ? whiteMat : redMat,
      );
      seg.position.y = 4.6 + i * 6.2;
      seg.castShadow = true;
      g.add(seg);
    }
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 2.8, 0.8, 18), darkMetal);
    deck.position.y = 26.5;
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 3.0, 14), glowAmber);
    lantern.position.y = 28.3;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(2.6, 2.8, 14), redMat);
    cap.position.y = 31.2;
    g.add(deck, lantern, cap);
  } else if (kind === 'ruins') {
    const mossStone = new THREE.MeshStandardMaterial({ color: 0x736c64, roughness: 0.94, metalness: 0.04 });
    const dais = new THREE.Mesh(new THREE.CylinderGeometry(11.5, 13.0, 1.4, 16), mossStone);
    dais.position.y = 0.7;
    g.add(dais);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(2.0, 9.0 + (i % 2) * 2.5, 1.6), mossStone);
      pillar.position.set(Math.cos(a) * 8.4, 4.9, Math.sin(a) * 8.4);
      pillar.rotation.y = -a;
      pillar.castShadow = true;
      g.add(pillar);
      if (i % 2 === 0) {
        const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.0, 4.6), mossStone);
        lintel.position.set(Math.cos(a + 0.25) * 8.2, 10.6, Math.sin(a + 0.25) * 8.2);
        lintel.rotation.y = -(a + 0.25);
        g.add(lintel);
      }
    }
    const obelisk = new THREE.Mesh(new THREE.OctahedronGeometry(1.8, 0), glowCyan);
    obelisk.position.y = 5.6;
    obelisk.scale.set(0.65, 1.85, 0.65);
    g.add(obelisk);
  } else if (kind === 'city') {
    const basinOuter = new THREE.Mesh(new THREE.CylinderGeometry(9.6, 10.4, 1.2, 32), stoneMat);
    basinOuter.position.y = 0.6;
    basinOuter.receiveShadow = true;
    const water = new THREE.Mesh(
      new THREE.CylinderGeometry(8.5, 8.5, 0.3, 32),
      new THREE.MeshPhysicalMaterial({ color: 0x0b7285, roughness: 0.08, metalness: 0.15, transparent: true, opacity: 0.88, clearcoat: 1 }),
    );
    water.position.y = 1.15;
    const tier1 = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.8, 0.9, 24), stoneMat);
    tier1.position.y = 1.65;
    const spireBase = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.4, 3.2, 12), darkMetal);
    spireBase.position.y = 3.2;
    const spire = new THREE.Mesh(new THREE.OctahedronGeometry(2.2, 0), darkMetal);
    spire.position.y = 6.9;
    spire.scale.set(0.5, 2.35, 0.5);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.18, 10, 32), glowCyan);
    ring.position.y = 6.2;
    ring.rotation.x = Math.PI / 2;
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.12, 10, 28), glowAmber);
    ring2.position.y = 6.2;
    ring2.rotation.y = Math.PI / 4;
    g.add(basinOuter, water, tier1, spireBase, spire, ring, ring2);
  }
  return g;
}

/**
 * Glowing crystal collectible spire with floating ring.
 */
export function buildCollectibleMesh(): THREE.Group {
  const g = new THREE.Group();
  const core = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.92, 0),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.0,
      roughness: 0.12,
      metalness: 0.4,
    }),
  );
  core.scale.set(0.75, 1.35, 0.75);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(1.32, 0.08, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0xfde68a }),
  );
  ring.rotation.x = Math.PI / 3;
  g.add(core, ring);
  return g;
}

/**
 * Harvestable natural resource cluster.
 */
export function buildResourceMesh(kind: string): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'quartz') {
    const mat = new THREE.MeshStandardMaterial({ color: 0x67e8f9, emissive: 0x0891b2, emissiveIntensity: 0.45, roughness: 0.16, metalness: 0.25 });
    const c1 = new THREE.Mesh(new THREE.ConeGeometry(0.55, 2.2, 6), mat);
    c1.position.y = 1.1;
    const c2 = new THREE.Mesh(new THREE.ConeGeometry(0.38, 1.5, 6), mat);
    c2.position.set(0.55, 0.7, 0.2);
    c2.rotation.z = -0.35;
    const c3 = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.25, 6), mat);
    c3.position.set(-0.48, 0.55, -0.25);
    c3.rotation.z = 0.4;
    g.add(c1, c2, c3);
  } else if (kind === 'timber') {
    const logMat = new THREE.MeshStandardMaterial({ color: 0x6b3a1a, roughness: 0.92 });
    for (let i = 0; i < 3; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 2.2, 10), logMat);
      log.rotation.z = Math.PI / 2;
      log.position.set(0, i === 2 ? 0.75 : 0.28, i === 2 ? 0 : (i === 0 ? -0.34 : 0.34));
      g.add(log);
    }
  } else if (kind === 'solar_shard') {
    const mat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xd97706, emissiveIntensity: 0.75, roughness: 0.18, metalness: 0.72 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 0.35, 8), new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 }));
    base.position.y = 0.18;
    const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.75, 0), mat);
    shard.position.y = 1.45;
    shard.scale.set(0.6, 1.4, 0.6);
    g.add(base, shard);
  } else {
    const mat = new THREE.MeshStandardMaterial({ color: 0xa78bfa, emissive: 0x7c3aed, emissiveIntensity: 0.8, roughness: 0.18, metalness: 0.65 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.1, 0.5, 8), new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.8 }));
    base.position.y = 0.25;
    const core = new THREE.Mesh(new THREE.DodecahedronGeometry(0.68, 0), mat);
    core.position.y = 1.5;
    g.add(base, core);
  }
  return g;
}

/**
 * Simple flapping coastal seabird silhouette.
 */
export function buildSeabird(): { group: THREE.Group; leftWing: THREE.Mesh; rightWing: THREE.Mesh } {
  const group = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide });
  const wGeo = new THREE.PlaneGeometry(1.1, 0.32);
  wGeo.rotateX(-Math.PI / 2);
  const leftWing = new THREE.Mesh(wGeo, mat);
  leftWing.position.x = -0.55;
  const rightWing = new THREE.Mesh(wGeo, mat);
  rightWing.position.x = 0.55;
  group.add(leftWing, rightWing);
  return { group, leftWing, rightWing };
}
