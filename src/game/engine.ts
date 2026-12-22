import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createRng, clamp } from './noise';
import { createProceduralTextures, type ProceduralTextureSet } from './textures';
import { SoundEngine } from './audio';
import {
  buildFerrariVehicleRig,
  buildGlbPlayerRig,
  buildKenneyVehicleRig,
  cloneGlbNpcCar,
  cloneGlbStork,
  enhanceNatureMaterials,
  enhanceStreetlightMesh,
  enhanceTrafficLightMesh,
  fitBuildingToLot,
  loadTerraAssets,
  normalizeAndGround,
  setGlbPlayerAction,
  type BuildingEmissiveEntry,
  type GlbPlayerRig,
  type LoadedAssetMap,
  type TrafficSignalEntry,
} from './assets';
import {
  buildCollectibleMesh,
  buildLandmarkMesh,
  buildNpcCar,
  buildPlayerRig,
  buildResourceMesh,
  buildSeabird,
  buildSuspensionBridge,
  buildAlignedTunnel,
  buildVehicleRig,
  buildViaductBridge,
  type PlayerRig,
  type VehicleRig,
} from './models';
import {
  TrafficSystem,
  getAllTrafficLanes,
} from './traffic';
import {
  BUILDING_ZONES,
  COLLECTIBLES,
  LAKE_CENTER,
  LANDMARKS,
  RACE_COURSES,
  RESOURCE_NODES,
  RING_ROAD_RADIUS,
  ROUNDABOUT_DECK_Y,
  ROUNDABOUT_INNER_R,
  ROUNDABOUT_OUTER_R,
  SPAWN_POINT,
  TERRAIN_EXTENT,
  WATER_LEVEL,
  WORLD_BRIDGES,
  WORLD_NODES,
  WORLD_SEGMENTS,
  WORLD_TUNNELS,
  findNearestRoadNode,
  findRoadRoute,
  getBiome,
  getCityBuildingLots,
  getGuardrailColliders,
  getRawTerrainHeight,
  getRoadInfo,
  getSurfaceHeight,
  getTerrainHeight,
  validateWorldPlan,
  type GuardrailCollider,
  type ValidationReport,
  type Vec2,
} from './worldMath';
import {
  RESOURCE_META,
  VEHICLES,
  addXp,
  evaluateMissionsAndAchievements,
  getActiveMission,
  persistSaveData,
  xpForLevel,
} from './progression';
import type {
  ActiveRaceState,
  GameScreenState,
  GameSettings,
  GraphicsPreset,
  GraphicsProfile,
  HudNotification,
  HudSnapshot,
  InteractionPrompt,
  RaceCourseDef,
  RaceFinishSummary,
  SaveData,
  VehicleId,
} from './types';

export const GRAPHICS_PROFILES: Record<GraphicsPreset, GraphicsProfile> = {
  low: {
    label: 'Low',
    pixelRatioCap: 1.0,
    shadowMapSize: 512,
    shadowsEnabled: false,
    drawDistance: 360,
    fogScale: 1.25,
    treeDensity: 0.45,
    grassCount: 0,
    rainCount: 450,
    cloudLayers: 16,
    enableBloom: false,
  },
  medium: {
    label: 'Medium',
    pixelRatioCap: 1.25,
    shadowMapSize: 1024,
    shadowsEnabled: true,
    drawDistance: 520,
    fogScale: 1.0,
    treeDensity: 0.72,
    grassCount: 550,
    rainCount: 900,
    cloudLayers: 26,
    enableBloom: false,
  },
  high: {
    label: 'High',
    pixelRatioCap: 1.75,
    shadowMapSize: 2048,
    shadowsEnabled: true,
    drawDistance: 760,
    fogScale: 0.85,
    treeDensity: 1.0,
    grassCount: 1100,
    rainCount: 1400,
    cloudLayers: 36,
    enableBloom: true,
  },
  ultra: {
    label: 'Ultra',
    pixelRatioCap: 2.0,
    shadowMapSize: 2048,
    shadowsEnabled: true,
    drawDistance: 980,
    fogScale: 0.72,
    treeDensity: 1.25,
    grassCount: 1650,
    rainCount: 1900,
    cloudLayers: 46,
    enableBloom: true,
  },
};

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onSaveChange: (save: SaveData) => void;
  onNotification: (note: HudNotification) => void;
  onScreenChange: (screen: GameScreenState) => void;
  onToggleModal: (modal: 'map' | 'inventory' | 'settings' | 'pause' | null) => void;
  onContextLost: (lost: boolean) => void;
  onAssetProgress?: (progress: { loaded: number; total: number; label: string; done: boolean }) => void;
}

interface CircleCollider {
  x: number;
  z: number;
  r: number;
}

interface BoxCollider {
  x: number;
  z: number;
  hx: number;
  hz: number;
}

interface NpcPedestrian {
  group: THREE.Group;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  x: number;
  z: number;
  dir: number;
  axis: 'x' | 'z';
  min: number;
  max: number;
  speed: number;
  phase: number;
}

interface NpcCar {
  group: THREE.Group;
  agentIndex: number;
}

interface Particle {
  active: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  color: THREE.Color;
}

// Reusable scratch objects (zero GC in render loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _c = new THREE.Color();
const _up = new THREE.Vector3(0, 1, 0);

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class TerraVerseEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTextureSet;
  private sound: SoundEngine;

  // Cannon-es physics world for physical dynamics & grounded reference
  private physWorld: CANNON.World;
  private physPlayerBody: CANNON.Body;

  // Lighting & Atmosphere
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private moonLight: THREE.DirectionalLight;
  private skyMat: THREE.ShaderMaterial;
  private starsPoints: THREE.Points;
  private fog: THREE.FogExp2;
  private waterMesh: THREE.Mesh;
  private waterShaderMat: THREE.ShaderMaterial;
  private cloudGroup: THREE.Group;
  private rainPoints: THREE.Points;
  private rainPositions: Float32Array;
  private motesPoints: THREE.Points;
  private buildingEmissiveMats: THREE.MeshStandardMaterial[] = [];
  private glbBuildingEmissives: BuildingEmissiveEntry[] = [];
  private storefrontGlowMats: THREE.MeshBasicMaterial[] = [];
  private streetLampGlowMats: THREE.MeshBasicMaterial[] = [];
  private glbLampGlowMats: THREE.MeshStandardMaterial[] = [];
  private lampGroundDiscs: THREE.Mesh[] = [];
  private trafficLights: { red: THREE.MeshBasicMaterial; amber: THREE.MeshBasicMaterial; green: THREE.MeshBasicMaterial; phase: number }[] = [];
  private glbTrafficLights: TrafficSignalEntry[] = [];
  private waterfallMat: THREE.MeshBasicMaterial | null = null;
  private seabirds: { group: THREE.Group; leftWing: THREE.Mesh; rightWing: THREE.Mesh; angle: number; radius: number; height: number; speed: number; centerX: number; centerZ: number; flapPhase: number; mixer?: THREE.AnimationMixer }[] = [];

  // Async GLB / HDRI asset library & swap groups
  private assets: LoadedAssetMap | null = null;
  private cityBuildingsGroup: THREE.Group;
  private streetPropsGroup: THREE.Group;
  private glbPlayerRig: GlbPlayerRig | null = null;
  private foliageSwayGroups: { obj: THREE.Object3D; phase: number; amp: number }[] = [];

  // Terrain & world objects
  private terrainChunks: THREE.LOD[] = [];
  private forestGroup: THREE.Group;
  private grassMesh: THREE.InstancedMesh | null = null;
  private treeColliders: CircleCollider[] = [];
  private boxColliders: BoxCollider[] = [];
  private railColliders: GuardrailCollider[] = [];
  private debugOverlayGroup: THREE.Group | null = null;
  private debugOverlayVisible = false;
  private cachedGpsRoute: { key: string; points: Vec2[]; distance: number } | null = null;
  private collectibleMeshes = new Map<string, THREE.Group>();
  private resourceMeshes = new Map<string, THREE.Group>();
  private landmarkBeacons = new Map<string, THREE.Mesh>();
  private raceStartRings = new Map<string, THREE.Group>();
  private activeCheckpointMesh: THREE.Group;
  private waypointMesh: THREE.Group;

  // Entities
  private playerRig: PlayerRig;
  private vehicleRig: VehicleRig;
  private trafficSystem: TrafficSystem = new TrafficSystem(12);
  private npcCars: NpcCar[] = [];
  private npcPeds: NpcPedestrian[] = [];

  // Particles (fixed-capacity ring buffer rendered via InstancedMesh)
  private particles: Particle[] = [];
  private particleCursor = 0;
  private particleMesh: THREE.InstancedMesh;

  // Game & save state
  private save: SaveData;
  private screen: GameScreenState = 'title';
  private modalOpen = false;
  private notifId = 1;
  private lastHudPush = 0;
  private lastSavePush = 0;
  private fpsSamples = 0;
  private fpsAccum = 0;
  private currentFps = 60;
  private elapsedTime = 0;
  private frameId = 0;
  private isTimer = false;
  private lastTimestamp = 0;
  private disposed = false;

  // Player kinematic state
  private playerX = SPAWN_POINT.x;
  private playerY = 6;
  private playerZ = SPAWN_POINT.z;
  private playerVx = 0;
  private playerVy = 0;
  private playerVz = 0;
  private playerYaw = SPAWN_POINT.yaw;
  private onGround = true;
  private isSwimming = false;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private walkCycle = 0;
  private squashY = 1;
  private lastFootstepPhase = 0;

  // Vehicle kinematic state
  private inVehicle = false;
  private vehX = SPAWN_POINT.x + 8;
  private vehY = 5.5;
  private vehZ = SPAWN_POINT.z - 8;
  private vehYaw = Math.PI * 0.85;
  private vehSpeed = 0; // forward m/s
  private vehSteer = 0;
  private vehWheelSpin = 0;
  private vehPitch = 0;
  private vehRoll = 0;
  private vehBoost = 1.0;
  private isBoosting = false;

  // Camera state
  private camYaw = SPAWN_POINT.yaw;
  private camPitch = 0.22;
  private camPos = new THREE.Vector3(SPAWN_POINT.x, 12, SPAWN_POINT.z + 18);
  private camLook = new THREE.Vector3(SPAWN_POINT.x, 6, SPAWN_POINT.z);
  private camTrauma = 0;
  private isPointerLocked = false;
  private isMouseDragging = false;
  private lastMouseX = 0;
  private lastMouseY = 0;

  // Race & Waypoint
  private activeRace: ActiveRaceState | null = null;
  private activeCourseDef: RaceCourseDef | null = null;
  private raceFinish: RaceFinishSummary | null = null;
  private raceFinishTimer = 0;
  private waypoint: { x: number; z: number } | null = null;
  private currentPrompt: InteractionPrompt | null = null;

  // Input state
  private keys = new Set<string>();
  private justPressed = new Set<string>();

  // Bound event listeners
  private onResizeBound: () => void;
  private onKeyDownBound: (e: KeyboardEvent) => void;
  private onKeyUpBound: (e: KeyboardEvent) => void;
  private onMouseMoveBound: (e: MouseEvent) => void;
  private onMouseDownBound: (e: MouseEvent) => void;
  private onMouseUpBound: () => void;
  private onWheelBound: (e: WheelEvent) => void;
  private onPointerLockChangeBound: () => void;
  private onBlurBound: () => void;
  private onVisibilityBound: () => void;
  private onContextLostBound: (e: Event) => void;
  private onContextRestoredBound: () => void;
  private resizeObserver: ResizeObserver;

  private camDistance = 8.5;

  constructor(container: HTMLElement, initialSave: SaveData, callbacks: EngineCallbacks) {
    this.container = container;
    this.save = structuredClone(initialSave);
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();
    this.sound = new SoundEngine();
    this.sound.setVolume(this.save.settings.masterVolume, this.save.settings.muted);

    // 1. Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.14;
    this.renderer.shadowMap.enabled =
      !this.isSoftwareGl && GRAPHICS_PROFILES[this.save.settings.graphics.preset].shadowsEnabled;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(Math.max(1, container.clientWidth), Math.max(1, container.clientHeight));
    this.renderer.setPixelRatio(
      this.isSoftwareGl
        ? 1
        : Math.min(window.devicePixelRatio, GRAPHICS_PROFILES[this.save.settings.graphics.preset].pixelRatioCap),
    );
    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    // 2. Scene, Camera, Custom Procedural HDR Sky/Ground Reflection Environment
    this.scene = new THREE.Scene();
    const profile = GRAPHICS_PROFILES[this.save.settings.graphics.preset];
    this.camera = new THREE.PerspectiveCamera(
      58,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.25,
      1600,
    );
    this.fog = new THREE.FogExp2(0xc4dcf0, 0.00118 * profile.fogScale);
    this.scene.fog = this.fog;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    const envSkyGeo = new THREE.SphereGeometry(24, 16, 12);
    const envSkyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: `
        varying vec3 vPos;
        void main() { vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: `
        varying vec3 vPos;
        void main() {
          float h = clamp(normalize(vPos).y, -1.0, 1.0);
          vec3 ground = vec3(0.18, 0.21, 0.16);
          vec3 horizon = vec3(0.86, 0.91, 0.96);
          vec3 zenith = vec3(0.22, 0.48, 0.85);
          vec3 col = h >= 0.0 ? mix(horizon, zenith, pow(h, 0.6)) : mix(horizon, ground, pow(-h, 0.5));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    envScene.add(new THREE.Mesh(envSkyGeo, envSkyMat));
    // Bright studio sun softbox panel inside PMREM for crisp specular car paint highlights
    const sunPanel = new THREE.Mesh(
      new THREE.SphereGeometry(3.2, 8, 8),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(4.5, 4.1, 3.3) }),
    );
    sunPanel.position.set(14, 13, 10);
    envScene.add(sunPanel);
    const fillPanel = new THREE.Mesh(
      new THREE.SphereGeometry(4.0, 8, 8),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 1.9, 2.6) }),
    );
    fillPanel.position.set(-14, 10, -10);
    envScene.add(fillPanel);
    this.scene.environment = pmrem.fromScene(envScene, 0.025).texture;
    envSkyGeo.dispose();
    envSkyMat.dispose();
    pmrem.dispose();

    // 3. Textures
    this.textures = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());

    // 4. Physics world (cannon-es)
    this.physWorld = new CANNON.World();
    this.physWorld.gravity.set(0, -22, 0);
    const groundBody = new CANNON.Body({ mass: 0, shape: new CANNON.Plane() });
    groundBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    this.physWorld.addBody(groundBody);
    this.physPlayerBody = new CANNON.Body({
      mass: 75,
      shape: new CANNON.Sphere(0.55),
      fixedRotation: true,
    });
    this.physWorld.addBody(this.physPlayerBody);

    // 5. Sky dome shader + stars
    const { skyMat, stars } = this.createSkyDome();
    this.skyMat = skyMat;
    this.starsPoints = stars;

    // 6. Lighting rig (Warm Sun Key + Cool Hemisphere Fill + Subtle Moon Rim)
    this.hemiLight = new THREE.HemisphereLight(0xaad4f5, 0x4b5c42, 0.95);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.25);
    this.sunLight.position.set(160, 220, 120);
    this.sunLight.castShadow = this.renderer.shadowMap.enabled;
    this.sunLight.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 420;
    const d = 110;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.moonLight = new THREE.DirectionalLight(0x8bb6f2, 0.35);
    this.moonLight.position.set(-140, 100, -140);
    this.scene.add(this.moonLight);

    // 7. World geometry (chunked terrain LOD, distant mountains, waterfall, roads, bridge, tunnel, city, water, forests)
    this.forestGroup = new THREE.Group();
    this.cityBuildingsGroup = new THREE.Group();
    this.streetPropsGroup = new THREE.Group();
    this.scene.add(this.forestGroup);
    this.scene.add(this.cityBuildingsGroup);
    this.scene.add(this.streetPropsGroup);
    this.buildTerrainChunks();
    this.buildDistantMountainRing();
    const { mesh: waterMesh, mat: waterShaderMat } = this.createWater();
    this.waterMesh = waterMesh;
    this.waterShaderMat = waterShaderMat;
    this.buildWaterfall();
    this.buildRoadNetwork();
    this.buildCityAndProps();
    this.buildLandmarksCollectiblesAndResources();
    this.rebuildVegetation(profile);

    // 8. Clouds, Rain & Ambient Motes/Fireflies
    this.cloudGroup = new THREE.Group();
    this.scene.add(this.cloudGroup);
    this.buildClouds(profile.cloudLayers);
    const { points: rainPoints, positions: rainPositions } = this.createRain(1900);
    this.rainPoints = rainPoints;
    this.rainPositions = rainPositions;
    this.rainPoints.visible = false;
    this.motesPoints = this.createAmbientMotes();
    this.spawnSeabirds();

    // 9. Active Race Checkpoint Ring & Waypoint Pillar
    this.activeCheckpointMesh = this.createCheckpointRing();
    this.activeCheckpointMesh.visible = false;
    this.scene.add(this.activeCheckpointMesh);

    this.waypointMesh = this.createWaypointBeacon();
    this.waypointMesh.visible = false;
    this.scene.add(this.waypointMesh);

    // 10. Player, Active Vehicle, NPC Cars, NPC Pedestrians
    this.playerRig = buildPlayerRig(this.textures);
    this.scene.add(this.playerRig.root);

    this.vehicleRig = buildVehicleRig(VEHICLES[this.save.activeVehicle], this.textures, !this.isSoftwareGl);
    this.scene.add(this.vehicleRig.root);

    this.spawnNpcTraffic();
    this.spawnNpcPedestrians();

    // 11. Pooled particle ring buffer
    const pGeo = new THREE.IcosahedronGeometry(0.18, 0);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 });
    const maxParticles = 140;
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, maxParticles);
    this.particleMesh.frustumCulled = false;
    for (let i = 0; i < maxParticles; i++) {
      this.particles.push({
        active: false,
        life: 0,
        maxLife: 1,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        size: 1,
        color: new THREE.Color(0xffffff),
      });
      _m4.makeTranslation(0, -999, 0);
      this.particleMesh.setMatrixAt(i, _m4);
      this.particleMesh.setColorAt(i, _c.setHex(0xffffff));
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.particleMesh);

    // 12. Position player & starter vehicle at spawn / save
    this.resetPositionsFromSave();

    // 13. Post-processing bloom (desktop GPU High/Ultra only)
    this.setupComposer();

    // 14. Apply initial lighting/time/weather
    this.updateAtmosphere(0);

    // 15. Bind listeners
    this.onResizeBound = () => this.handleResize();
    this.onKeyDownBound = (e) => this.handleKeyDown(e);
    this.onKeyUpBound = (e) => this.handleKeyUp(e);
    this.onMouseMoveBound = (e) => this.handleMouseMove(e);
    this.onMouseDownBound = (e) => this.handleMouseDown(e);
    this.onMouseUpBound = () => { this.isMouseDragging = false; };
    this.onWheelBound = (e) => {
      this.camDistance = clamp(this.camDistance + e.deltaY * 0.008, 4.5, 16);
    };
    this.onPointerLockChangeBound = () => {
      this.isPointerLocked = document.pointerLockElement === this.renderer.domElement;
    };
    this.onBlurBound = () => {
      this.keys.clear();
      this.isMouseDragging = false;
    };
    this.onVisibilityBound = () => {
      if (document.hidden) {
        this.keys.clear();
        this.isMouseDragging = false;
        this.sound.pauseLoops();
      }
    };
    this.onContextLostBound = (e) => {
      e.preventDefault();
      this.callbacks.onContextLost(true);
    };
    this.onContextRestoredBound = () => {
      this.callbacks.onContextLost(false);
    };

    window.addEventListener('resize', this.onResizeBound);
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('mousemove', this.onMouseMoveBound);
    this.renderer.domElement.addEventListener('mousedown', this.onMouseDownBound);
    window.addEventListener('mouseup', this.onMouseUpBound);
    this.renderer.domElement.addEventListener('wheel', this.onWheelBound, { passive: true });
    document.addEventListener('pointerlockchange', this.onPointerLockChangeBound);
    window.addEventListener('blur', this.onBlurBound);
    document.addEventListener('visibilitychange', this.onVisibilityBound);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLostBound);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestoredBound);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    // Pre-warm shaders on GPU (skip on software WebGL)
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Start loop immediately with procedural fallbacks while GLBs & HDRI stream in
    this.lastTimestamp = performance.now();
    this.scheduleNextFrame();

    // Load bundled CC0/MIT GLB models + golden-hour HDRI asynchronously
    void this.initGlbAssets();
  }

  private async initGlbAssets(): Promise<void> {
    const assets = await loadTerraAssets(this.renderer, (loaded, total, label) => {
      if (!this.disposed) {
        this.callbacks.onAssetProgress?.({ loaded, total, label, done: loaded >= total });
      }
    });
    if (this.disposed) {
      assets.dispose();
      return;
    }
    this.assets = assets;

    // 1. Real golden-hour HDRI environment lighting (Poly Haven venice_sunset_1k.hdr)
    if (assets.envMap) {
      this.scene.environment = assets.envMap;
    }

    // 2. Upgrade hero player to rigged animated Soldier.glb
    if (assets.soldier) {
      this.playerRig.root.visible = false;
      const glbRig = buildGlbPlayerRig(assets.soldier, !this.isSoftwareGl);
      this.glbPlayerRig = glbRig;
      glbRig.root.position.set(this.playerX, this.playerY, this.playerZ);
      glbRig.root.rotation.y = this.playerYaw;
      glbRig.root.visible = !this.inVehicle && this.save.settings.cameraMode === 'third';
      this.scene.add(glbRig.root);
    }

    // 3. Upgrade active vehicle to Ferrari 458 (ferrari.glb) or luxury SUV (suv-luxury.glb)
    this.swapActiveVehicleRig(this.save.activeVehicle);

    // 4. Upgrade city skyline to varied Quaternius CC0 buildings
    if (assets.buildings.length > 0) {
      this.upgradeCityBuildingsToGlb();
    }

    // 5. Upgrade streetlights, traffic signals & stop signs to GLB street pack
    if (assets.streetSingleLamp || assets.streetDoubleLamp || assets.trafficLight || assets.stopSign) {
      this.upgradeStreetPropsToGlb();
    }

    // 6. Upgrade foliage, coastal palms, bushes & rocks to Quaternius nature GLBs
    if (assets.pines.length || assets.commons.length || assets.palms.length) {
      this.rebuildVegetation(GRAPHICS_PROFILES[this.save.settings.graphics.preset]);
    }

    // 7. Upgrade NPC traffic cars to Kenney CC0 GLBs
    if (assets.npcCars.length > 0) {
      this.upgradeNpcTrafficToGlb();
    }

    // 8. Upgrade coastal seabirds to animated Stork.glb
    if (assets.stork) {
      this.upgradeSeabirdsToGlb();
    }

    // Notify done & re-apply atmosphere so emissives/HDRI sync immediately
    this.updateAtmosphere(0);
    this.callbacks.onAssetProgress?.({ loaded: 1, total: 1, label: 'Ready', done: true });
  }

  private swapActiveVehicleRig(vehicleId: VehicleId): void {
    const cfg = VEHICLES[vehicleId];
    const castShadows = !this.isSoftwareGl && GRAPHICS_PROFILES[this.save.settings.graphics.preset].shadowsEnabled;
    let nextRig: VehicleRig | null = null;

    if (this.assets) {
      if (cfg.bodyStyle === 'suv' && this.assets.suvLuxury) {
        nextRig = buildKenneyVehicleRig(this.assets.suvLuxury, cfg, castShadows);
      } else if (this.assets.ferrari) {
        nextRig = buildFerrariVehicleRig(this.assets.ferrari, cfg, this.assets.ferrariAoTex, castShadows);
      }
    }

    if (!nextRig) {
      nextRig = buildVehicleRig(cfg, this.textures, castShadows);
    }

    this.scene.remove(this.vehicleRig.root);
    this.vehicleRig = nextRig;
    this.vehicleRig.root.position.set(this.vehX, this.vehY, this.vehZ);
    this.vehicleRig.root.rotation.set(this.vehPitch, this.vehYaw, this.vehRoll, 'YXZ');
    this.scene.add(this.vehicleRig.root);
  }

  private upgradeCityBuildingsToGlb(): void {
    if (!this.assets || this.assets.buildings.length === 0) return;

    while (this.cityBuildingsGroup.children.length > 0) {
      this.cityBuildingsGroup.remove(this.cityBuildingsGroup.children[0]);
    }
    this.glbBuildingEmissives = [];
    const castShadow = !this.isSoftwareGl && GRAPHICS_PROFILES[this.save.settings.graphics.preset].shadowsEnabled;

    const towers = this.assets.buildings.filter((b) => b.styleHint === 'tower' && b.key !== 'Building4');
    const mids = this.assets.buildings.filter((b) => b.styleHint === 'mid' || b.styleHint === 'coastal');
    const pool = this.assets.buildings.filter((b) => b.key !== 'Building4');
    const activePool = pool.length > 0 ? pool : this.assets.buildings;

    const lots = getCityBuildingLots();
    lots.forEach((lot, li) => {
      const groundY = getTerrainHeight(lot.x, lot.z);
      let chosen = activePool[li % activePool.length];
      if (lot.h >= 28 && towers.length > 0) {
        chosen = towers[li % towers.length];
      } else if (mids.length > 0) {
        chosen = mids[li % mids.length];
      }
      const bObj = fitBuildingToLot(chosen.gltf, lot.w, lot.d, lot.h * 1.1, this.glbBuildingEmissives, castShadow);
      bObj.position.set(lot.x, groundY, lot.z);
      // Deep solid concrete foundation skirt sunk 3.2m underground so zero buildings float on slopes
      const found = new THREE.Mesh(
        new THREE.BoxGeometry(lot.w + 0.8, 3.8, lot.d + 0.8),
        new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.92, metalness: 0.05 }),
      );
      found.position.set(0, -1.75, 0);
      bObj.add(found);
      // Orient detailed front/window façades outward toward the main avenue and south plaza camera
      if (lot.z > 0 && lot.x > 0) {
        bObj.rotation.y = Math.PI / 2;
      } else if (lot.z > 0 && lot.x < 0) {
        bObj.rotation.y = -Math.PI / 2;
      } else if (Math.abs(lot.x) > Math.abs(lot.z)) {
        bObj.rotation.y = lot.x > 0 ? Math.PI / 2 : -Math.PI / 2;
      } else {
        bObj.rotation.y = 0;
      }
      this.cityBuildingsGroup.add(bObj);
    });
  }

  private upgradeStreetPropsToGlb(): void {
    if (!this.assets) return;
    while (this.streetPropsGroup.children.length > 0) {
      this.streetPropsGroup.remove(this.streetPropsGroup.children[0]);
    }
    this.glbLampGlowMats = [];
    this.glbTrafficLights = [];
    const castShadow = !this.isSoftwareGl && GRAPHICS_PROFILES[this.save.settings.graphics.preset].shadowsEnabled;

    // Streetlights lining central boulevards strictly outside roundabout (r > 26)
    const lampTpl = this.assets.streetDoubleLamp || this.assets.streetSingleLamp;
    const singleTpl = this.assets.streetSingleLamp || this.assets.streetDoubleLamp;
    const addGlbLamp = (lx: number, lz: number, rotY: number, isDouble: boolean) => {
      const tpl = isDouble ? lampTpl : singleTpl;
      if (!tpl) return;
      const ly = getTerrainHeight(lx, lz);
      if (ly < 1.5) return;
      const obj = enhanceStreetlightMesh(tpl, 6.8, this.glbLampGlowMats, castShadow);
      obj.position.set(lx, ly + 0.1, lz);
      obj.rotation.y = rotY;
      this.streetPropsGroup.add(obj);
    };

    for (let z = -76; z <= 76; z += 22) {
      if (Math.abs(z) < 28 || Math.abs(z - 64) < 9 || Math.abs(z + 64) < 9) continue;
      addGlbLamp(-8.2, z, -Math.PI / 2, false);
      addGlbLamp(8.2, z, Math.PI / 2, false);
    }
    for (let x = -76; x <= 76; x += 22) {
      if (Math.abs(x) < 28 || Math.abs(x - 64) < 9 || Math.abs(x + 64) < 9) continue;
      addGlbLamp(x, -8.2, 0, false);
      addGlbLamp(x, 8.2, Math.PI, false);
    }
    // Feature double-arm lamps flanking outer Solaris Roundabout corners (outside driving ring!)
    [[-21, 21, 0], [21, 21, 0], [-21, -21, Math.PI], [21, -21, Math.PI]].forEach(([x, z, r]) =>
      addGlbLamp(x, z, r, true),
    );

    // Animated traffic signals at Solaris Roundabout approaches (outside outer curb r = 24.4)
    if (this.assets.trafficLight) {
      const specs: [number, number, number, number][] = [
        [-7.6, 26.8, Math.PI / 2, 0],
        [7.6, -26.8, -Math.PI / 2, 0],
        [26.8, 7.6, 0, Math.PI],
        [-26.8, -7.6, Math.PI, Math.PI],
      ];
      for (const [tx, tz, rotY, phase] of specs) {
        const ty = getTerrainHeight(tx, tz);
        const { wrapper, signal } = enhanceTrafficLightMesh(this.assets.trafficLight, 6.2, phase, castShadow);
        wrapper.position.set(tx, ty + 0.1, tz);
        wrapper.rotation.y = rotY;
        this.streetPropsGroup.add(wrapper);
        if (signal) this.glbTrafficLights.push(signal);
      }
    }

    // Stop signs cleanly outside roundabout curb
    if (this.assets.stopSign) {
      const stopSpecs: [number, number, number][] = [
        [7.6, 27.6, 0],
        [-7.6, -27.6, Math.PI],
        [27.6, -7.6, Math.PI / 2],
        [-27.6, 7.6, -Math.PI / 2],
      ];
      for (const [sx, sz, rotY] of stopSpecs) {
        const sy = getTerrainHeight(sx, sz);
        const obj = normalizeAndGround(this.assets.stopSign.scene.clone(true), 2.85, 'height').wrapper;
        obj.position.set(sx, sy + 0.1, sz);
        obj.rotation.y = rotY;
        this.streetPropsGroup.add(obj);
      }
    }

    // Deciduous planter trees strictly OUTSIDE Solaris Roundabout lanes (r >= 29m)
    const planterTreePool = [...this.assets.commons, ...this.assets.birches];
    if (planterTreePool.length > 0) {
      const parkSpots: [number, number][] = [
        [-21.5, 21.5],
        [21.5, 21.5],
        [-21.5, -21.5],
        [21.5, -21.5],
        [-13.2, 48],
        [13.2, 48],
      ];
      parkSpots.forEach(([px, pz], idx) => {
        const py = getTerrainHeight(px, pz);
        const tpl = planterTreePool[idx % planterTreePool.length].scene.clone(true);
        enhanceNatureMaterials(tpl, castShadow);
        const treeObj = normalizeAndGround(tpl, 5.2, 'height').wrapper;
        treeObj.position.set(px, py + 0.56, pz);
        treeObj.rotation.y = idx * 1.4;
        this.streetPropsGroup.add(treeObj);
      });
    }
  }

  private upgradeNpcTrafficToGlb(): void {
    if (!this.assets || this.assets.npcCars.length === 0) return;
    const castShadow = !this.isSoftwareGl && GRAPHICS_PROFILES[this.save.settings.graphics.preset].shadowsEnabled;
    this.npcCars.forEach((car, i) => {
      this.scene.remove(car.group);
      const tpl = this.assets!.npcCars[i % this.assets!.npcCars.length];
      const nextGroup = cloneGlbNpcCar(tpl, castShadow);
      nextGroup.position.copy(car.group.position);
      nextGroup.rotation.copy(car.group.rotation);
      this.scene.add(nextGroup);
      car.group = nextGroup;
    });
  }

  private upgradeSeabirdsToGlb(): void {
    if (!this.assets?.stork) return;
    for (const bird of this.seabirds) {
      this.scene.remove(bird.group);
      const { group, mixer } = cloneGlbStork(this.assets.stork);
      group.position.copy(bird.group.position);
      this.scene.add(group);
      bird.group = group;
      bird.mixer = mixer;
    }
  }

  private setupComposer(): void {
    this.composer = null;
    this.bloomPass = null;
    const profile = GRAPHICS_PROFILES[this.save.settings.graphics.preset];
    if (this.isSoftwareGl || !profile.enableBloom || !this.save.settings.graphics.bloom) {
      return;
    }
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.22, 0.38, 0.86);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
  }

  private createSkyDome(): { skyMat: THREE.ShaderMaterial; stars: THREE.Points } {
    const skyGeo = new THREE.SphereGeometry(1250, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x1e5ca6) },
        horizonColor: { value: new THREE.Color(0xc2dcf2) },
        sunDir: { value: new THREE.Vector3(0.4, 0.6, 0.3).normalize() },
        sunColor: { value: new THREE.Color(0xfff4d4) },
        nightFactor: { value: 0 },
        time: { value: 0 },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        uniform vec3 sunDir;
        uniform vec3 sunColor;
        uniform float nightFactor;
        uniform float time;
        varying vec3 vWorldDir;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }
        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * vnoise(p);
            p *= 2.04;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, 0.0, 1.0);
          // Rayleigh-inspired zenith-to-horizon scatter
          vec3 col = mix(horizonColor, topColor, pow(h, 0.52));

          // Mie forward scatter halo + crisp solar disc
          float sunDot = max(dot(dir, normalize(sunDir)), 0.0);
          float mie = pow(sunDot, 10.0) * 0.32 * (1.0 - nightFactor * 0.85);
          float coreGlow = pow(sunDot, 96.0) * 0.65 * (1.0 - nightFactor * 0.9);
          float disc = smoothstep(0.9985, 0.9995, sunDot) * (1.0 - nightFactor);
          col += sunColor * (mie + coreGlow + disc * 1.9);

          // Procedural drifting volumetric-style cirrus & cumulus wisps
          if (dir.y > 0.04) {
            vec2 cuv = dir.xz / (dir.y + 0.16) * 1.15 + vec2(time * 0.006, time * 0.002);
            float cn = fbm(cuv);
            float cloudMask = smoothstep(0.49, 0.78, cn) * smoothstep(0.04, 0.24, dir.y);
            vec3 cloudLight = mix(vec3(0.96, 0.97, 0.99), sunColor, 0.22 + mie * 0.45);
            vec3 cloudNight = vec3(0.14, 0.19, 0.28);
            vec3 cloudCol = mix(cloudLight, cloudNight, nightFactor);
            col = mix(col, cloudCol, cloudMask * 0.62);
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.scene.add(new THREE.Mesh(skyGeo, skyMat));

    // Starfield visible at dusk/night
    const starCount = 650;
    const starPos = new Float32Array(starCount * 3);
    const rng = createRng(7711);
    for (let i = 0; i < starCount; i++) {
      const theta = rng() * Math.PI * 2;
      const phi = Math.acos(0.12 + rng() * 0.88);
      const r = 920;
      starPos[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      starPos[i * 3 + 1] = Math.cos(phi) * r;
      starPos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 2.2,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const stars = new THREE.Points(starGeo, starMat);
    this.scene.add(stars);
    return { skyMat, stars };
  }

  private buildTerrainChunks(): void {
    const grid = 4; // 4x4 high-res LOD chunks across TERRAIN_EXTENT*2
    const totalSize = TERRAIN_EXTENT * 2;
    const chunkSize = totalSize / grid;

    const terrainMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: this.textures.terrainDetail,
      normalMap: this.textures.terrainNormal,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: this.textures.terrainRoughness,
      roughness: 0.92,
      metalness: 0.03,
    });

    const colorForPoint = (x: number, z: number, h: number, slope: number): THREE.Color => {
      const c = new THREE.Color();
      const biome = getBiome(x, z);
      const road = getRoadInfo(x, z);
      if (road.distance < road.width * 0.95 && h > 0.6 && !road.onBridge && !road.inTunnel) {
        return c.setHex(0x555c54);
      }
      if (h < WATER_LEVEL - 0.8) {
        return c.setHex(0x304c52);
      }
      if (h < 1.85 || biome === 'beach') {
        const wet = clamp(h / 1.5, 0, 1);
        return c.setHex(0x8e7c5a).lerp(_c.setHex(0xcfb98f), wet);
      }
      if (biome === 'city') {
        const edgeDist = road.distance - (road.width * 0.5 + 3.0);
        const lawnMix = clamp(edgeDist / 4.2, 0, 1);
        return c.setHex(0x7c837d).lerp(_c.setHex(0x416e3a), lawnMix);
      }
      if (h > 44) {
        return slope > 0.62 ? c.setHex(0x7e858c) : c.setHex(0xeaf2f8);
      }
      if (h > 21 || slope > 0.52) {
        const strata = Math.sin(h * 1.1) * 0.05;
        const rockMix = clamp((Math.max(h - 19, slope * 32 - 12)) / 15, 0, 1);
        return c.setHex(0x4b6340).lerp(_c.setHex(0x6e7173).offsetHSL(0, 0, strata), rockMix);
      }
      if (biome === 'forest') {
        return c.setHex(0x2f542c).lerp(_c.setHex(0x3f6b36), clamp((h - 2) / 16, 0, 1));
      }
      return c.setHex(0x4c7834).lerp(_c.setHex(0x688f3d), clamp((h - 2) / 14, 0, 1));
    };

    const makeChunkGeo = (cx: number, cz: number, segs: number): THREE.BufferGeometry => {
      const geo = new THREE.PlaneGeometry(chunkSize, chunkSize, segs, segs);
      geo.rotateX(-Math.PI / 2);
      const pos = geo.attributes.position as THREE.BufferAttribute;
      const colors = new Float32Array(pos.count * 3);

      for (let i = 0; i < pos.count; i++) {
        const lx = pos.getX(i);
        const lz = pos.getZ(i);
        const wx = cx + lx;
        const wz = cz + lz;
        const y = getTerrainHeight(wx, wz);
        pos.setY(i, y);

        const hx = getTerrainHeight(wx + 2, wz);
        const hz = getTerrainHeight(wx, wz + 2);
        const slope = Math.hypot(hx - y, hz - y) * 0.5;
        const col = colorForPoint(wx, wz, y, slope);
        colors[i * 3] = col.r;
        colors[i * 3 + 1] = col.g;
        colors[i * 3 + 2] = col.b;
      }

      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.computeVertexNormals();
      return geo;
    };

    for (let gx = 0; gx < grid; gx++) {
      for (let gz = 0; gz < grid; gz++) {
        const cx = -TERRAIN_EXTENT + chunkSize * (gx + 0.5);
        const cz = -TERRAIN_EXTENT + chunkSize * (gz + 0.5);

        const lod = new THREE.LOD();
        lod.position.set(cx, 0, cz);

        const hiSegs = gx >= 1 && gx <= 2 && gz >= 1 && gz <= 2 ? 64 : 38;
        const hi = new THREE.Mesh(makeChunkGeo(cx, cz, hiSegs), terrainMat);
        hi.receiveShadow = true;
        const lo = new THREE.Mesh(makeChunkGeo(cx, cz, 18), terrainMat);
        lo.receiveShadow = true;

        lod.addLevel(hi, 0);
        lod.addLevel(lo, 340);
        this.scene.add(lod);
        this.terrainChunks.push(lod);
      }
    }
  }

  private buildDistantMountainRing(): void {
    // Sculpted continuous coastal alpine mountain ridge ring with organic height & slope-blended snow
    const innerR = 490;
    const outerR = 880;
    const segAng = 128;
    const segRad = 10;
    const positions: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];

    const ridgeNoise = (a: number, t: number): number => {
      const peakEnvelope = Math.sin(t * Math.PI);
      const n1 = Math.sin(a * 5 + 0.6) * 0.4 + Math.cos(a * 3 - 0.8) * 0.35;
      const n2 = Math.sin(a * 11 + t * 2.5) * 0.22 + Math.cos(a * 17 - t * 3.1) * 0.14;
      const n3 = Math.sin(a * 29 + 1.2) * 0.07;
      const base = Math.max(0, 0.52 + n1 * 0.48 + n2 * 0.45 + n3);
      return peakEnvelope * base * 168 - 10;
    };

    const lowRock = new THREE.Color(0x4f6356);
    const midRock = new THREE.Color(0x606c76);
    const snowCol = new THREE.Color(0xdfe9f2);
    const tmpCol = new THREE.Color();

    for (let ir = 0; ir <= segRad; ir++) {
      const t = ir / segRad;
      const r = innerR + (outerR - innerR) * t;
      for (let ia = 0; ia <= segAng; ia++) {
        const a = (ia / segAng) * Math.PI * 2;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        const y = ridgeNoise(a, t);
        positions.push(x, y, z);

        if (y > 92) {
          tmpCol.copy(midRock).lerp(snowCol, clamp((y - 92) / 38, 0, 1));
        } else if (y > 32) {
          tmpCol.copy(lowRock).lerp(midRock, clamp((y - 32) / 50, 0, 1));
        } else {
          tmpCol.copy(lowRock);
        }
        colors.push(tmpCol.r, tmpCol.g, tmpCol.b);
      }
    }

    const row = segAng + 1;
    for (let ir = 0; ir < segRad; ir++) {
      for (let ia = 0; ia < segAng; ia++) {
        const a = ir * row + ia;
        const b = a + 1;
        const c = a + row;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    const ridgeMesh = new THREE.Mesh(geo, mat);
    this.scene.add(ridgeMesh);
  }

  private buildWaterfall(): void {
    // Cascading cliff waterfall feeding Emerald Lake from the northeast ridge
    const wfGroup = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({
      map: this.textures.waterfallAlbedo,
      transparent: true,
      opacity: 0.86,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.waterfallMat = mat;

    const x = 238;
    const z = -205;
    const baseY = WATER_LEVEL;
    const cliffRock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(16, 1),
      new THREE.MeshStandardMaterial({ color: 0x5c6368, roughness: 0.94 }),
    );
    cliffRock.scale.set(1.2, 1.5, 0.9);
    cliffRock.position.set(x + 4, baseY + 12, z - 8);
    wfGroup.add(cliffRock);

    const curtain = new THREE.Mesh(new THREE.PlaneGeometry(11, 28, 1, 6), mat);
    curtain.position.set(x, baseY + 13, z);
    curtain.rotation.y = -0.35;
    curtain.rotation.x = 0.22;
    wfGroup.add(curtain);

    // Foaming plunge pool mist ring
    const foam = new THREE.Mesh(
      new THREE.CircleGeometry(10, 20),
      new THREE.MeshBasicMaterial({
        map: this.textures.cloudPuff,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      }),
    );
    foam.rotation.x = -Math.PI / 2;
    foam.position.set(x - 1, baseY + 0.16, z + 3);
    wfGroup.add(foam);

    this.scene.add(wfGroup);
  }

  private createWater(): { mesh: THREE.Mesh; mat: THREE.ShaderMaterial } {
    const geo = new THREE.PlaneGeometry(2400, 2400, 96, 96);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: true,
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: new THREE.Vector3(0.6, 0.3, 0.4).normalize() },
        uSunColor: { value: new THREE.Color(0xffbe7a) },
        uHorizonColor: { value: new THREE.Color(0xdcb08a) },
        uSkyColor: { value: new THREE.Color(0x2867a8) },
        uDeepColor: { value: new THREE.Color(0x062f42) },
        uShallowColor: { value: new THREE.Color(0x136f82) },
        uFogColor: { value: new THREE.Color(0xc4dcf0) },
        uFogDensity: { value: 0.0012 },
        uNightFactor: { value: 0.0 },
      },
      vertexShader: `
        uniform float uTime;
        varying vec3 vWorldPos;
        varying float vWaveH;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float w1 = sin(wp.x * 0.045 + uTime * 1.15) * 0.16;
          float w2 = cos(wp.z * 0.055 - uTime * 0.92 + wp.x * 0.02) * 0.13;
          float w3 = sin((wp.x + wp.z) * 0.11 + uTime * 1.6) * 0.05;
          wp.y += w1 + w2 + w3;
          vWaveH = w1 + w2 + w3;
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSkyColor;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform float uNightFactor;
        varying vec3 vWorldPos;
        varying float vWaveH;

        float hash21(vec2 p) {
          p = fract(p * vec2(234.34, 435.345));
          p += dot(p, p + 34.23);
          return fract(p.x * p.y);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        void main() {
          vec2 uv = vWorldPos.xz;
          // Multi-octave animated wave normal perturbation
          float eps = 0.65;
          float h0 = noise(uv * 0.16 + vec2(uTime * 0.18, uTime * 0.11)) * 0.6
                   + noise(uv * 0.42 - vec2(uTime * 0.25, -uTime * 0.16)) * 0.35;
          float hx = noise((uv + vec2(eps, 0.0)) * 0.16 + vec2(uTime * 0.18, uTime * 0.11)) * 0.6
                   + noise((uv + vec2(eps, 0.0)) * 0.42 - vec2(uTime * 0.25, -uTime * 0.16)) * 0.35;
          float hz = noise((uv + vec2(0.0, eps)) * 0.16 + vec2(uTime * 0.18, uTime * 0.11)) * 0.6
                   + noise((uv + vec2(0.0, eps)) * 0.42 - vec2(uTime * 0.25, -uTime * 0.16)) * 0.35;
          vec3 N = normalize(vec3((h0 - hx) * 1.15, 1.0, (h0 - hz) * 1.15));

          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 R = reflect(-V, N);
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 4.0);
          fresnel = clamp(0.06 + fresnel * 0.92, 0.0, 0.96);

          // Coastal & lake shallow turquoise tint using radial heuristics
          float rCenter = length(uv);
          float nearCoast = smoothstep(420.0, 290.0, rCenter);
          float nearLake = 1.0 - smoothstep(32.0, 74.0, length(uv - vec2(185.0, -165.0)));
          float shallowMask = clamp(nearCoast * 0.72 + nearLake * 0.85, 0.0, 1.0);
          vec3 waterBase = mix(uDeepColor, uShallowColor, shallowMask);

          // Reflected sky + horizon gradient
          float ry = clamp(R.y, 0.0, 1.0);
          vec3 reflSky = mix(uHorizonColor, uSkyColor, pow(ry, 0.55));
          vec3 col = mix(waterBase, reflSky, fresnel * 0.86);

          // Solar specular glint trail (tight + broad Mie shimmer)
          vec3 L = normalize(uSunDir);
          vec3 H = normalize(L + V);
          float specTight = pow(max(dot(N, H), 0.0), 220.0) * 2.2 * (1.0 - uNightFactor * 0.85);
          float specBroad = pow(max(dot(N, H), 0.0), 22.0) * 0.28 * (1.0 - uNightFactor * 0.8);
          col += uSunColor * (specTight + specBroad);

          // Animated coastal foam highlights near shallow wave crests
          float foamBand = smoothstep(0.68, 0.92, h0) * shallowMask * 0.45;
          float crestFoam = smoothstep(0.18, 0.34, vWaveH) * 0.22;
          vec3 foamCol = mix(vec3(0.92, 0.96, 0.98), uSunColor, 0.2);
          col = mix(col, foamCol, clamp(foamBand + crestFoam, 0.0, 0.55));

          // Seamless exponential fog blend
          float dist = length(cameraPosition - vWorldPos);
          float fogAmt = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
          col = mix(col, uFogColor, clamp(fogAmt, 0.0, 1.0));

          float alpha = mix(0.84, 0.96, fresnel);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = WATER_LEVEL;
    this.scene.add(mesh);
    return { mesh, mat };
  }

  private buildRibbonRoad(
    points: THREE.Vector3[],
    width: number,
    closed: boolean,
    texRepeatScale = 14,
  ): THREE.Mesh {
    const hw = width * 0.5;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    let arcLen = 0;

    const n = points.length;
    const segCount = closed ? n : n - 1;

    for (let i = 0; i <= segCount; i++) {
      const curr = points[i % n];
      const prev = points[(i - 1 + n) % n];
      const next = points[(i + 1) % n];

      if (i > 0) arcLen += curr.distanceTo(prev);

      const tx = (closed || (i > 0 && i < n - 1) ? next.x - prev.x : i === 0 ? next.x - curr.x : curr.x - prev.x);
      const tz = (closed || (i > 0 && i < n - 1) ? next.z - prev.z : i === 0 ? next.z - curr.z : curr.z - prev.z);
      const len = Math.hypot(tx, tz) || 1;
      const nx = -tz / len;
      const nz = tx / len;

      positions.push(curr.x + nx * hw, curr.y, curr.z + nz * hw);
      positions.push(curr.x - nx * hw, curr.y, curr.z - nz * hw);
      const v = arcLen / texRepeatScale;
      uvs.push(0, v, 1, v);

      if (i < segCount) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, c, b, b, c, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      map: this.textures.roadAlbedo,
      normalMap: this.textures.roadNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: this.textures.roadRoughness,
      roughness: 0.78,
      metalness: 0.08,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    return mesh;
  }

  private buildRoadNetwork(): void {
    const embankmentMat = new THREE.MeshStandardMaterial({
      color: 0x4b5563,
      roughness: 0.94,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    const guardrailMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.42,
      metalness: 0.72,
    });
    const paintMat = new THREE.MeshBasicMaterial({
      color: 0xf8fafc,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });

    // 1. Build every non-bridge continuous spline road strictly from WORLD_SEGMENTS
    //    (bridge decks are rendered exclusively by bridge builders to eliminate z-fighting!)
    for (const seg of WORLD_SEGMENTS) {
      if (seg.bridgeId) continue;

      const pts = seg.samples.map((p) => new THREE.Vector3(p.x, p.y + 0.08, p.z));
      this.scene.add(this.buildRibbonRoad(pts, seg.width, false));

      // Solid gravel/concrete embankment foundation skirt along road edges so roads never float
      const shoulderPts = seg.samples.map((p) => new THREE.Vector3(p.x, p.y - 0.14, p.z));
      const skirtMesh = this.buildRibbonRoad(shoulderPts, seg.width + seg.shoulderWidth * 2.1, false);
      skirtMesh.material = embankmentMat;
      this.scene.add(skirtMesh);
    }

    // 2. Central Solaris Roundabout ring (paved circular carriageway r = 11.8..24.4)
    const rbMat = new THREE.MeshStandardMaterial({
      color: 0x30363f,
      roughness: 0.78,
      metalness: 0.06,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const rbRing = new THREE.Mesh(
      new THREE.RingGeometry(ROUNDABOUT_INNER_R, ROUNDABOUT_OUTER_R, 64),
      rbMat,
    );
    rbRing.rotation.x = -Math.PI / 2;
    rbRing.position.set(0, ROUNDABOUT_DECK_Y + 0.06, 0);
    rbRing.receiveShadow = true;
    this.scene.add(rbRing);

    // Dashed circular lane divider right down the roundabout center
    const laneR = (ROUNDABOUT_INNER_R + ROUNDABOUT_OUTER_R) * 0.5;
    for (let i = 0; i < 32; i++) {
      if (i % 2 === 1) continue;
      const a0 = (i / 32) * Math.PI * 2;
      const a1 = ((i + 1) / 32) * Math.PI * 2;
      const dash = new THREE.Mesh(new THREE.RingGeometry(laneR - 0.14, laneR + 0.14, 4, 1, a0, a1 - a0), paintMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(0, ROUNDABOUT_DECK_Y + 0.09, 0);
      this.scene.add(dash);
    }

    // Raised granite central island curb & manicured grass turf holding Solaris monument cleanly inside
    const islandCurb = new THREE.Mesh(
      new THREE.CylinderGeometry(ROUNDABOUT_INNER_R + 0.3, ROUNDABOUT_INNER_R + 0.45, 0.55, 48),
      new THREE.MeshStandardMaterial({ color: 0xbac3cd, roughness: 0.8 }),
    );
    islandCurb.position.set(0, ROUNDABOUT_DECK_Y + 0.12, 0);
    islandCurb.receiveShadow = true;
    this.scene.add(islandCurb);

    const islandTurf = new THREE.Mesh(
      new THREE.CylinderGeometry(ROUNDABOUT_INNER_R - 0.4, ROUNDABOUT_INNER_R - 0.4, 0.58, 48),
      new THREE.MeshStandardMaterial({ color: 0x3b7a38, roughness: 0.92 }),
    );
    islandTurf.position.set(0, ROUNDABOUT_DECK_Y + 0.14, 0);
    islandTurf.receiveShadow = true;
    this.scene.add(islandTurf);

    // 3. Paved circular turnaround plazas at every scenic road destination
    for (const node of WORLD_NODES.values()) {
      if (node.kind !== 'destination') continue;
      const plaza = new THREE.Mesh(
        new THREE.CylinderGeometry(11.5, 13.0, 0.65, 28),
        embankmentMat,
      );
      plaza.position.set(node.x, node.y - 0.22, node.z);
      plaza.receiveShadow = true;
      this.scene.add(plaza);
      const top = new THREE.Mesh(new THREE.CircleGeometry(10.8, 28), rbMat);
      top.rotation.x = -Math.PI / 2;
      top.position.set(node.x, node.y + 0.11, node.z);
      top.receiveShadow = true;
      this.scene.add(top);
    }

    // 4. Engineered Bridges from authoritative WORLD_BRIDGES definitions
    for (const bridge of WORLD_BRIDGES) {
      if (bridge.kind === 'suspension') {
        this.scene.add(buildSuspensionBridge(bridge, this.textures));
      } else {
        this.scene.add(buildViaductBridge(bridge, this.textures));
      }
    }

    // 5. Aligned Curved Northridge Tunnel from authoritative segment samples
    for (const tun of WORLD_TUNNELS) {
      const tunSeg = WORLD_SEGMENTS.find((s) => s.id === tun.segmentId);
      if (tunSeg) {
        this.scene.add(buildAlignedTunnel(tunSeg.samples, tunSeg.width));
      }
    }

    // 6. Store solid guardrail/bridge-railing/tunnel-wall segment colliders & draw coastal W-beam barriers
    this.railColliders = getGuardrailColliders();
    for (let i = 0; i < this.railColliders.length; i++) {
      const rc = this.railColliders[i];
      if (rc.kind !== 'coastal') continue;
      const len = Math.hypot(rc.x2 - rc.x1, rc.z2 - rc.z1);
      if (len < 0.5) continue;
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.34, len + 0.2), guardrailMat);
      beam.position.set((rc.x1 + rc.x2) * 0.5, rc.minY + 1.65, (rc.z1 + rc.z2) * 0.5);
      beam.rotation.y = Math.atan2(rc.x2 - rc.x1, rc.z2 - rc.z1);
      this.scene.add(beam);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.0, 0.16), guardrailMat);
      post.position.set(rc.x1, rc.minY + 1.25, rc.z1);
      this.scene.add(post);
    }
  }

  private buildCityAndProps(): void {
    // PBR building materials with tangent-space normals, roughness maps, and night-lit emissive masks
    this.buildingEmissiveMats = this.textures.buildingFacades.map((map, idx) => {
      return new THREE.MeshStandardMaterial({
        map,
        normalMap: this.textures.buildingNormals[idx],
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughnessMap: this.textures.buildingRoughness[idx],
        emissive: 0xffffff,
        emissiveMap: this.textures.buildingEmissive[idx],
        emissiveIntensity: 0.1,
        roughness: 0.62,
        metalness: 0.28,
      });
    });

    const roofMat = new THREE.MeshStandardMaterial({ color: 0x364152, roughness: 0.76, metalness: 0.32 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.58, metalness: 0.22 });
    const darkTrimMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.64, metalness: 0.4 });
    const glassPentMat = new THREE.MeshPhysicalMaterial({
      color: 0x1e3a5f,
      roughness: 0.08,
      metalness: 0.65,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    });
    const balconyGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x8cc8eb,
      transparent: true,
      opacity: 0.48,
      roughness: 0.1,
      metalness: 0.35,
    });

    const paverMat = new THREE.MeshStandardMaterial({
      map: this.textures.paverAlbedo,
      normalMap: this.textures.paverNormal,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughness: 0.86,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const curbMat = new THREE.MeshStandardMaterial({ color: 0xbac3cd, roughness: 0.82, metalness: 0.05 });

    // Sidewalks & raised curbs strictly lining cardinal boulevards between Roundabout (24.4) and Inner Loop (64)
    const addSidewalkStrip = (x: number, z: number, w: number, d: number) => {
      const y = getTerrainHeight(x, z);
      const sw = new THREE.Mesh(new THREE.BoxGeometry(w, 0.3, d), paverMat);
      sw.position.set(x, y + 0.14, z);
      sw.receiveShadow = true;
      this.scene.add(sw);
    };
    const swBlocks: [number, number, number, number][] = [
      [-7.4, -44, 3.0, 32],
      [7.4, -44, 3.0, 32],
      [-7.4, 44, 3.0, 32],
      [7.4, 44, 3.0, 32],
      [-44, -7.4, 32, 3.0],
      [-44, 7.4, 32, 3.0],
      [44, -7.4, 32, 3.0],
      [44, 7.4, 32, 3.0],
    ];
    swBlocks.forEach(([x, z, w, d]) => addSidewalkStrip(x, z, w, d));

    // Painted parking bay framing the starter Ferrari right along South Blvd
    const bayX = SPAWN_POINT.x + 3.1;
    const bayZ = SPAWN_POINT.z - 8.0;
    const bayY = getSurfaceHeight(bayX, bayZ);
    const bayGroup = new THREE.Group();
    bayGroup.position.set(bayX, bayY + 0.09, bayZ);
    const paintMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.85 });
    [-1.65, 1.65].forEach((lx) => {
      const line = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 5.8), paintMat);
      line.rotation.x = -Math.PI / 2;
      line.position.set(lx, 0.02, 0);
      bayGroup.add(line);
    });
    const endLine = new THREE.Mesh(new THREE.PlaneGeometry(3.42, 0.12), paintMat);
    endLine.rotation.x = -Math.PI / 2;
    endLine.position.set(0, 0.02, -2.85);
    bayGroup.add(endLine);
    this.scene.add(bayGroup);

    // Zebra crosswalk stripes cleanly at Solaris Roundabout approaches (outside outer curb)
    const addCrosswalk = (cx: number, cz: number, horizontal: boolean) => {
      const cy = getSurfaceHeight(cx, cz) + 0.11;
      for (let i = -4; i <= 4; i++) {
        const stripe = new THREE.Mesh(
          new THREE.PlaneGeometry(horizontal ? 0.55 : 2.8, horizontal ? 2.8 : 0.55),
          paintMat,
        );
        stripe.rotation.x = -Math.PI / 2;
        stripe.position.set(cx + (horizontal ? i * 1.1 : 0), cy, cz + (horizontal ? 0 : i * 1.1));
        this.scene.add(stripe);
      }
    };
    addCrosswalk(0, 26.2, true);
    addCrosswalk(0, -26.2, true);
    addCrosswalk(26.2, 0, false);
    addCrosswalk(-26.2, 0, false);

    // Detailed modern architectural buildings
    const awningColors = [0xb91c1c, 0x0f766e, 0x1d4ed8, 0xc2410c, 0x334155];
    const lots = getCityBuildingLots();
    for (let li = 0; li < lots.length; li++) {
      const lot = lots[li];
      const groundY = getTerrainHeight(lot.x, lot.z);
      const bGroup = new THREE.Group();
      bGroup.position.set(lot.x, groundY, lot.z);

      const mat = this.buildingEmissiveMats[lot.style % this.buildingEmissiveMats.length];

      // Ground podium with recessed commercial storefront glass + entrance door + awnings
      const podH = 4.0;
      const podium = new THREE.Mesh(new THREE.BoxGeometry(lot.w + 1.0, podH, lot.d + 1.0), darkTrimMat);
      podium.position.y = podH * 0.5;
      podium.castShadow = true;
      podium.receiveShadow = true;
      bGroup.add(podium);

      const storefrontMat = new THREE.MeshBasicMaterial({
        color: li % 2 === 0 ? 0x3b678c : 0x2d5473,
        transparent: true,
        opacity: 0.92,
      });
      this.storefrontGlowMats.push(storefrontMat);
      const shopBandF = new THREE.Mesh(new THREE.BoxGeometry(lot.w * 0.86, 2.55, lot.d + 1.08), storefrontMat);
      shopBandF.position.y = 1.65;
      const shopBandS = new THREE.Mesh(new THREE.BoxGeometry(lot.w + 1.08, 2.55, lot.d * 0.86), storefrontMat);
      shopBandS.position.y = 1.65;
      bGroup.add(shopBandF, shopBandS);

      // Ground-floor window mullions framing commercial glazing bays
      const mullGeo = new THREE.BoxGeometry(0.18, 2.65, lot.d + 1.16);
      [-lot.w * 0.22, 0, lot.w * 0.22].forEach((mx) => {
        const mul = new THREE.Mesh(mullGeo, darkTrimMat);
        mul.position.set(mx, 1.65, 0);
        bGroup.add(mul);
      });
      const mullSideGeo = new THREE.BoxGeometry(lot.w + 1.16, 2.65, 0.18);
      [-lot.d * 0.22, 0, lot.d * 0.22].forEach((mz) => {
        const mul = new THREE.Mesh(mullSideGeo, darkTrimMat);
        mul.position.set(0, 1.65, mz);
        bGroup.add(mul);
      });

      // Side awnings / entrance canopies
      const awMat = new THREE.MeshStandardMaterial({
        color: awningColors[li % awningColors.length],
        roughness: 0.78,
        metalness: 0.08,
      });
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(lot.w + 2.4, 0.24, lot.d + 2.4), awMat);
      canopy.position.y = 3.25;
      canopy.castShadow = true;
      bGroup.add(canopy);

      // Main tower with architectural corner pilasters
      const mainH = lot.h;
      const tower = new THREE.Mesh(new THREE.BoxGeometry(lot.w, mainH - podH, lot.d), mat);
      tower.position.y = podH + (mainH - podH) * 0.5;
      tower.castShadow = true;
      tower.receiveShadow = true;
      bGroup.add(tower);

      const pilasterGeo = new THREE.BoxGeometry(0.65, mainH - podH + 0.5, 0.65);
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
        const pil = new THREE.Mesh(pilasterGeo, trimMat);
        pil.position.set(sx * (lot.w * 0.5 - 0.12), podH + (mainH - podH) * 0.5, sz * (lot.d * 0.5 - 0.12));
        bGroup.add(pil);
      });

      // Projecting glass balconies on residential/mixed style buildings
      if (lot.style % 2 === 1 && mainH > 16) {
        const bFloors = Math.min(5, Math.floor((mainH - podH - 3) / 4.2));
        const faceSign = lot.x >= 0 ? -1 : 1;
        for (let fi = 0; fi < bFloors; fi++) {
          const by = podH + 3.4 + fi * 4.2;
          const slab = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.18, lot.d * 0.42), trimMat);
          slab.position.set(faceSign * (lot.w * 0.5 + 0.5), by, (fi % 2 === 0 ? -1 : 1) * lot.d * 0.18);
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.82, lot.d * 0.42), balconyGlassMat);
          rail.position.set(slab.position.x + faceSign * 0.52, by + 0.45, slab.position.z);
          bGroup.add(slab, rail);
        }
      }

      // Roof parapet rim
      const parapetF = new THREE.Mesh(new THREE.BoxGeometry(lot.w + 0.4, 1.0, 0.45), trimMat);
      parapetF.position.set(0, mainH + 0.5, lot.d * 0.5);
      const parapetB = parapetF.clone();
      parapetB.position.z = -lot.d * 0.5;
      const parapetL = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.0, lot.d + 0.4), trimMat);
      parapetL.position.set(-lot.w * 0.5, mainH + 0.5, 0);
      const parapetR = parapetL.clone();
      parapetR.position.x = lot.w * 0.5;
      bGroup.add(parapetF, parapetB, parapetL, parapetR);

      // Stepped crown / glass sky lounge + HVAC mechanical boxes
      const crownH = 3.8 + (li % 3) * 1.1;
      const crown = new THREE.Mesh(
        new THREE.BoxGeometry(lot.w * 0.62, crownH, lot.d * 0.62),
        lot.style % 2 === 0 ? glassPentMat : roofMat,
      );
      crown.position.y = mainH + crownH * 0.5;
      bGroup.add(crown);

      const hvac1 = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.2, 1.7), curbMat);
      hvac1.position.set(lot.w * 0.28, mainH + 0.6, -lot.d * 0.26);
      const hvac2 = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.9, 10), darkTrimMat);
      hvac2.position.set(-lot.w * 0.26, mainH + 0.45, lot.d * 0.25);
      bGroup.add(hvac1, hvac2);

      if (lot.h > 32) {
        const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.22, 11.5, 6), trimMat);
        antenna.position.y = mainH + crownH + 5.75;
        const beacon = new THREE.Mesh(
          new THREE.SphereGeometry(0.34, 8, 8),
          new THREE.MeshBasicMaterial({ color: 0xef4444 }),
        );
        beacon.position.y = mainH + crownH + 11.6;
        bGroup.add(antenna, beacon);
      }

      this.cityBuildingsGroup.add(bGroup);
      this.boxColliders.push({ x: lot.x, z: lot.z, hx: lot.w * 0.54, hz: lot.d * 0.54 });
    }

    // Pocket city park (planters, benches, ornamental trees flanking plaza south-west & south-east)
    const benchWoodMat = new THREE.MeshStandardMaterial({ color: 0x854d27, roughness: 0.85 });
    const benchIronMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.45, metalness: 0.72 });
    const planterGrassMat = new THREE.MeshStandardMaterial({ color: 0x3b7a38, roughness: 0.92 });
    const plazaLeafMat = new THREE.MeshStandardMaterial({ color: 0x45853b, roughness: 0.84 });
    const plazaTrunkMat = new THREE.MeshStandardMaterial({
      map: this.textures.barkAlbedo,
      normalMap: this.textures.barkNormal,
      roughness: 0.92,
    });

    const parkSpots: [number, number][] = [
      [-21.5, 21.5],
      [21.5, 21.5],
      [-21.5, -21.5],
      [21.5, -21.5],
      [-13.2, 48],
      [13.2, 48],
    ];
    parkSpots.forEach(([px, pz], idx) => {
      const py = getTerrainHeight(px, pz);
      const planter = new THREE.Group();
      planter.position.set(px, py + 0.14, pz);
      const box = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.52, 3.8), curbMat);
      box.position.y = 0.26;
      const soil = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.08, 3.3), planterGrassMat);
      soil.position.y = 0.52;
      // Organic 3-lobe fallback canopy attached to streetPropsGroup so GLB swap removes it cleanly
      const fallbackTree = new THREE.Group();
      fallbackTree.position.set(px, py + 0.14, pz);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.25, 2.85, 8), plazaTrunkMat);
      trunk.position.y = 1.9;
      const leafDark = new THREE.MeshStandardMaterial({ color: 0x356b31, roughness: 0.86 });
      const lobeMain = new THREE.Mesh(new THREE.DodecahedronGeometry(1.25, 0), plazaLeafMat);
      lobeMain.position.set(0, 3.85, 0);
      lobeMain.scale.set(1.12, 0.82, 1.05);
      lobeMain.castShadow = true;
      const lobeL = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 0), leafDark);
      lobeL.position.set(-0.78, 3.35, 0.42);
      lobeL.castShadow = true;
      const lobeR = new THREE.Mesh(new THREE.DodecahedronGeometry(0.88, 0), plazaLeafMat);
      lobeR.position.set(0.72, 3.45, -0.38);
      lobeR.castShadow = true;
      fallbackTree.add(trunk, lobeMain, lobeL, lobeR);
      this.streetPropsGroup.add(fallbackTree);
      planter.add(box, soil);
      this.scene.add(planter);

      // Adjacent park bench tucked neatly alongside planter, facing avenue or central plaza
      const bench = new THREE.Group();
      if (idx >= 4) {
        bench.position.set(px + (px > 0 ? -2.75 : 2.75), py + 0.14, pz);
        bench.rotation.y = px > 0 ? -Math.PI / 2 : Math.PI / 2;
      } else {
        const toCenter = Math.atan2(-px, -pz);
        bench.position.set(px + Math.sin(toCenter) * 2.85, py + 0.14, pz + Math.cos(toCenter) * 2.85);
        bench.rotation.y = toCenter;
      }
      const seat = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.12, 0.55), benchWoodMat);
      seat.position.y = 0.48;
      const back = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.46, 0.1), benchWoodMat);
      back.position.set(0, 0.78, -0.22);
      [-0.78, 0.78].forEach((lx) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.48, 0.5), benchIronMat);
        leg.position.set(lx, 0.24, 0);
        bench.add(leg);
      });
      bench.add(seat, back);
      this.scene.add(bench);
    });

    // Animated traffic signals at main plaza boulevard approaches
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.38, metalness: 0.78 });
    const addTrafficSignal = (tx: number, tz: number, rotY: number, phase: number) => {
      const ty = getTerrainHeight(tx, tz);
      const sg = new THREE.Group();
      sg.position.set(tx, ty + 0.1, tz);
      sg.rotation.y = rotY;
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 6.2, 8), poleMat);
      mast.position.y = 3.1;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 3.6), poleMat);
      arm.position.set(0, 6.0, -1.7);
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.25, 0.38), darkTrimMat);
      box.position.set(0, 5.55, -3.1);
      const red = new THREE.MeshBasicMaterial({ color: 0xef4444 });
      const amber = new THREE.MeshBasicMaterial({ color: 0x45340a });
      const green = new THREE.MeshBasicMaterial({ color: 0x0b3a1f });
      const rMesh = new THREE.Mesh(new THREE.CircleGeometry(0.13, 12), red);
      rMesh.position.set(0, 5.9, -2.9);
      const aMesh = new THREE.Mesh(new THREE.CircleGeometry(0.13, 12), amber);
      aMesh.position.set(0, 5.55, -2.9);
      const gMesh = new THREE.Mesh(new THREE.CircleGeometry(0.13, 12), green);
      gMesh.position.set(0, 5.2, -2.9);
      sg.add(mast, arm, box, rMesh, aMesh, gMesh);
      this.streetPropsGroup.add(sg);
      this.trafficLights.push({ red, amber, green, phase });
    };
    addTrafficSignal(-7.6, 26.8, Math.PI / 2, 0);
    addTrafficSignal(7.6, -26.8, -Math.PI / 2, 0);
    addTrafficSignal(26.8, 7.6, 0, Math.PI);
    addTrafficSignal(-26.8, -7.6, Math.PI, Math.PI);

    // Streetlights with night ground glow pools
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xfff3c4 });
    this.streetLampGlowMats.push(glowMat);

    const addLamp = (lx: number, lz: number, rotY: number) => {
      const ly = getTerrainHeight(lx, lz);
      if (ly < 1.5) return;
      const lamp = new THREE.Group();
      lamp.position.set(lx, ly + 0.12, lz);
      lamp.rotation.y = rotY;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 6.4, 8), poleMat);
      pole.position.y = 3.2;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 1.9), poleMat);
      arm.position.set(0, 6.28, -0.85);
      const hood = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.18, 0.42), darkTrimMat);
      hood.position.set(0, 6.24, -1.65);
      const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.3), glowMat);
      bulb.position.set(0, 6.13, -1.65);
      lamp.add(pole, arm, hood, bulb);
      this.streetPropsGroup.add(lamp);

      const disc = new THREE.Mesh(
        new THREE.PlaneGeometry(8.5, 8.5),
        new THREE.MeshBasicMaterial({
          map: this.textures.lampGlowDisc,
          transparent: true,
          opacity: 0.0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      disc.rotation.x = -Math.PI / 2;
      const ox = -Math.sin(rotY) * 1.65;
      const oz = -Math.cos(rotY) * 1.65;
      disc.position.set(lx + ox, ly + 0.2, lz + oz);
      this.scene.add(disc);
      this.lampGroundDiscs.push(disc);
    };

    for (let z = -76; z <= 76; z += 24) {
      if (Math.abs(z) < 22) continue;
      addLamp(-8.2, z, -Math.PI / 2);
      addLamp(8.2, z, Math.PI / 2);
    }
    for (let x = -76; x <= 76; x += 24) {
      if (Math.abs(x) < 22) continue;
      addLamp(x, -8.2, 0);
      addLamp(x, 8.2, Math.PI);
    }

    // Road signs (Stop/City speed markers)
    const signRedMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 });
    const addRoadSign = (sx: number, sz: number, rotY: number) => {
      const sy = getTerrainHeight(sx, sz);
      const g = new THREE.Group();
      g.position.set(sx, sy + 0.1, sz);
      g.rotation.y = rotY;
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.7, 6), poleMat);
      p.position.y = 1.35;
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 8), signRedMat);
      plate.rotation.x = Math.PI / 2;
      plate.position.y = 2.65;
      g.add(p, plate);
      this.streetPropsGroup.add(g);
    };
    addRoadSign(7.6, 27.6, 0);
    addRoadSign(-7.6, -27.6, Math.PI);
    addRoadSign(27.6, -7.6, Math.PI / 2);
    addRoadSign(-27.6, 7.6, -Math.PI / 2);
  }

  private buildLandmarksCollectiblesAndResources(): void {
    const beaconGeo = new THREE.CylinderGeometry(0.18, 0.22, 58, 8, 1, true);
    for (const lm of LANDMARKS) {
      const y = getSurfaceHeight(lm.x, lm.z);
      const mesh = buildLandmarkMesh(lm.kind);
      mesh.position.set(lm.x, y, lm.z);
      this.scene.add(mesh);

      // Tall subtle discovery sky-beacon visible until discovered
      const discovered = this.save.discoveredLandmarks.includes(lm.id);
      const bMat = new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: discovered ? 0 : 0.055,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const beam = new THREE.Mesh(beaconGeo, bMat);
      beam.position.set(lm.x, y + 29, lm.z);
      this.scene.add(beam);
      this.landmarkBeacons.set(lm.id, beam);
    }

    for (const col of COLLECTIBLES) {
      const g = buildCollectibleMesh();
      const y = getSurfaceHeight(col.x, col.z) + col.heightOffset;
      g.position.set(col.x, y, col.z);
      g.visible = !this.save.collectedIds.includes(col.id);
      this.scene.add(g);
      this.collectibleMeshes.set(col.id, g);
    }

    for (const res of RESOURCE_NODES) {
      const g = buildResourceMesh(res.kind);
      const y = getSurfaceHeight(res.x, res.z);
      g.position.set(res.x, y, res.z);
      g.visible = !this.save.harvestedResourceIds.includes(res.id);
      this.scene.add(g);
      this.resourceMeshes.set(res.id, g);
    }

    // Race start gates
    for (const course of RACE_COURSES) {
      const ring = this.createCheckpointRing(0xf59e0b, 6.2);
      const y = getSurfaceHeight(course.startX, course.startZ);
      ring.position.set(course.startX, y + 0.5, course.startZ);
      this.scene.add(ring);
      this.raceStartRings.set(course.id, ring);
    }
  }

  private createCheckpointRing(color = 0x22d3ee, radius = 7.2): THREE.Group {
    const g = new THREE.Group();
    const torus = new THREE.Mesh(
      new THREE.TorusGeometry(radius, 0.35, 10, 32),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85 }),
    );
    torus.position.y = radius;
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.4, 0.8, 52, 8, 1, true),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    beam.position.y = 26;
    g.add(torus, beam);
    return g;
  }

  private createWaypointBeacon(): THREE.Group {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.38,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 120, 8, 1, true), mat);
    shaft.position.y = 60;
    const diamond = new THREE.Mesh(
      new THREE.OctahedronGeometry(1.5, 0),
      new THREE.MeshBasicMaterial({ color: 0x7dd3fc }),
    );
    diamond.position.y = 14;
    g.add(shaft, diamond);
    return g;
  }

  private rebuildVegetation(profile: GraphicsProfile): void {
    // Clear old foliage cleanly (both instanced fallback & GLB groups)
    while (this.forestGroup.children.length > 0) {
      const child = this.forestGroup.children.pop()!;
      if (child instanceof THREE.InstancedMesh) {
        child.geometry.dispose();
        (child.material as THREE.Material).dispose();
      }
    }
    this.foliageSwayGroups = [];
    this.treeColliders = [];
    this.grassMesh = null;

    const rng = createRng(2026);
    const pinePlacements: { x: number; y: number; z: number; s: number; rot: number; tint: number }[] = [];
    const oakPlacements: { x: number; y: number; z: number; s: number; rot: number; tint: number }[] = [];
    const rockPlacements: { x: number; y: number; z: number; sx: number; sy: number; sz: number; rot: number }[] = [];

    const maxAttempts = Math.round(980 * profile.treeDensity);
    for (let i = 0; i < maxAttempts; i++) {
      const x = (rng() * 2 - 1) * 340;
      const z = (rng() * 2 - 1) * 340;
      const distCenter = Math.hypot(x, z);
      if (distCenter < 86 || distCenter > 335) continue;

      const road = getRoadInfo(x, z);
      if (road.distance < road.width * 0.95) continue;

      // Avoid blocking spawn, landmarks, lake
      if (Math.hypot(x - SPAWN_POINT.x, z - SPAWN_POINT.z) < 20) continue;
      if (Math.hypot(x - LAKE_CENTER.x, z - LAKE_CENTER.z) < 62) continue;

      const y = getTerrainHeight(x, z);
      if (y < 2.2 || y > 38) {
        if (y > 2.0 && y < 48 && rng() < 0.25) {
          rockPlacements.push({
            x,
            y: y - 0.3,
            z,
            sx: 1.2 + rng() * 2.4,
            sy: 0.9 + rng() * 1.8,
            sz: 1.2 + rng() * 2.4,
            rot: rng() * Math.PI * 2,
          });
        }
        continue;
      }

      const biome = getBiome(x, z);
      const isForest = biome === 'forest';
      if (!isForest && rng() > 0.32) continue;

      let nearLandmark = false;
      for (const lm of LANDMARKS) {
        if (Math.hypot(x - lm.x, z - lm.z) < 18) {
          nearLandmark = true;
          break;
        }
      }
      if (nearLandmark) continue;

      const scale = 0.85 + rng() * 0.45;
      if (y > 14 || rng() < 0.56) {
        pinePlacements.push({ x, y, z, s: scale, rot: rng() * Math.PI * 2, tint: rng() });
      } else {
        oakPlacements.push({ x, y, z, s: scale, rot: rng() * Math.PI * 2, tint: rng() });
      }
      this.treeColliders.push({ x, z, r: 0.72 * scale });
    }

    // If Quaternius CC0 nature GLBs are loaded, place high-detail trees, coastal palms, bushes & rocks
    if (this.assets && (this.assets.pines.length > 0 || this.assets.commons.length > 0)) {
      const castShadow = !this.isSoftwareGl && profile.shadowsEnabled;
      const pineTemplates = this.assets.pines.map((g) => {
        const clone = g.scene.clone(true);
        enhanceNatureMaterials(clone, castShadow);
        return normalizeAndGround(clone, 10.5, 'height').wrapper;
      });
      const commonTemplates = [...this.assets.commons, ...this.assets.birches].map((g) => {
        const clone = g.scene.clone(true);
        enhanceNatureMaterials(clone, castShadow);
        return normalizeAndGround(clone, 9.2, 'height').wrapper;
      });
      const palmTemplates = this.assets.palms.map((g) => {
        const clone = g.scene.clone(true);
        enhanceNatureMaterials(clone, castShadow);
        return normalizeAndGround(clone, 9.8, 'height').wrapper;
      });
      const rockTemplates = this.assets.rocks.map((g) => {
        const clone = g.scene.clone(true);
        enhanceNatureMaterials(clone, false);
        return normalizeAndGround(clone, 2.6, 'maxXZ').wrapper;
      });
      const bushTemplates = this.assets.bushes.map((g) => {
        const clone = g.scene.clone(true);
        enhanceNatureMaterials(clone, false);
        return normalizeAndGround(clone, 1.8, 'height').wrapper;
      });

      // Keep crisp high density focused on the core ~500×500m district for smooth RTX performance
      const capTrees = Math.round(240 * profile.treeDensity);
      const stepPine = Math.max(1, Math.floor(pinePlacements.length / Math.max(1, Math.round(capTrees * 0.56))));
      pinePlacements.forEach((p, idx) => {
        if (idx % stepPine !== 0 || pineTemplates.length === 0) return;
        const tpl = pineTemplates[idx % pineTemplates.length].clone(true);
        tpl.position.set(p.x, p.y - 0.15, p.z);
        tpl.rotation.y = p.rot;
        tpl.scale.setScalar(p.s);
        this.forestGroup.add(tpl);
        if (idx % 3 === 0) this.foliageSwayGroups.push({ obj: tpl, phase: idx * 0.7, amp: 0.018 });
      });

      const stepOak = Math.max(1, Math.floor(oakPlacements.length / Math.max(1, Math.round(capTrees * 0.44))));
      oakPlacements.forEach((p, idx) => {
        if (idx % stepOak !== 0 || commonTemplates.length === 0) return;
        const tpl = commonTemplates[idx % commonTemplates.length].clone(true);
        tpl.position.set(p.x, p.y - 0.15, p.z);
        tpl.rotation.y = p.rot;
        tpl.scale.setScalar(p.s * 1.05);
        this.forestGroup.add(tpl);
        if (idx % 3 === 0) this.foliageSwayGroups.push({ obj: tpl, phase: idx * 1.1, amp: 0.02 });
      });

      // Coastal palm trees along genuine shorelines & outer promenades (never overhanging city roads)
      if (palmTemplates.length > 0) {
        const palmSpots: [number, number][] = [
          [22, 165], [-28, 172], [44, 158], [-55, 162],
          [85, 128], [140, 92], [-88, 148], [-122, 176],
          [16, 198], [-18, 212], [58, 186], [-62, 194],
          [192, 48], [198, -28], [-194, 96], [-212, 138],
        ];
        palmSpots.forEach(([px, pz], idx) => {
          const road = getRoadInfo(px, pz);
          if (road.distance < road.width * 0.5 + 9.5) return;
          const py = getTerrainHeight(px, pz);
          if (py < 1.2) return;
          const palm = palmTemplates[idx % palmTemplates.length].clone(true);
          const sc = 0.92 + (idx % 4) * 0.1;
          palm.position.set(px, py - 0.08, pz);
          palm.rotation.y = Math.atan2(px, pz) + (idx % 2 === 0 ? 0.35 : -0.35);
          palm.scale.setScalar(sc);
          this.forestGroup.add(palm);
          this.foliageSwayGroups.push({ obj: palm, phase: idx * 0.9, amp: 0.022 });
        });
      }

      // Coastal rocks & mossy boulders
      if (rockTemplates.length > 0) {
        rockPlacements.slice(0, 75).forEach((r, idx) => {
          const rk = rockTemplates[idx % rockTemplates.length].clone(true);
          rk.position.set(r.x, r.y - 0.15, r.z);
          rk.rotation.y = r.rot;
          rk.scale.set(r.sx * 0.72, r.sy * 0.65, r.sz * 0.72);
          this.forestGroup.add(rk);
        });
      }

      // Roadside & park bushes
      if (bushTemplates.length > 0) {
        const bCount = Math.round(70 * profile.treeDensity);
        let placed = 0;
        for (let i = 0; i < bCount * 3 && placed < bCount; i++) {
          const x = (rng() * 2 - 1) * 210;
          const z = (rng() * 2 - 1) * 210;
          if (Math.hypot(x, z) < 18) continue;
          const road = getRoadInfo(x, z);
          if (road.distance < road.width * 0.85) continue;
          const y = getTerrainHeight(x, z);
          if (y < 2.2 || y > 26) continue;
          const bush = bushTemplates[placed % bushTemplates.length].clone(true);
          bush.position.set(x, y - 0.08, z);
          bush.rotation.y = rng() * Math.PI * 2;
          bush.scale.setScalar(0.75 + rng() * 0.6);
          this.forestGroup.add(bush);
          placed++;
        }
      }
      return;
    }

    // Pine trees (Bark-textured trunks + 4 layered conifer tiers)
    const barkMat = new THREE.MeshStandardMaterial({
      map: this.textures.barkAlbedo,
      normalMap: this.textures.barkNormal,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughness: 0.94,
    });
    if (pinePlacements.length > 0) {
      const trunkGeo = new THREE.CylinderGeometry(0.2, 0.44, 4.6, 8);
      trunkGeo.translate(0, 2.3, 0);
      const trunks = new THREE.InstancedMesh(trunkGeo, barkMat, pinePlacements.length);
      trunks.castShadow = true;

      const c1Geo = new THREE.ConeGeometry(2.9, 4.4, 8);
      c1Geo.translate(0, 4.4, 0);
      const c2Geo = new THREE.ConeGeometry(2.4, 4.0, 8);
      c2Geo.translate(0, 6.3, 0);
      const c3Geo = new THREE.ConeGeometry(1.8, 3.6, 8);
      c3Geo.translate(0, 8.1, 0);
      const c4Geo = new THREE.ConeGeometry(1.15, 2.8, 8);
      c4Geo.translate(0, 9.7, 0);
      const foliageMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84 });
      const c1 = new THREE.InstancedMesh(c1Geo, foliageMat, pinePlacements.length);
      const c2 = new THREE.InstancedMesh(c2Geo, foliageMat, pinePlacements.length);
      const c3 = new THREE.InstancedMesh(c3Geo, foliageMat, pinePlacements.length);
      const c4 = new THREE.InstancedMesh(c4Geo, foliageMat, pinePlacements.length);
      c1.castShadow = true;
      c2.castShadow = true;
      c3.castShadow = true;
      c4.castShadow = true;

      pinePlacements.forEach((p, idx) => {
        _e.set(0, p.rot, 0);
        _q.setFromEuler(_e);
        _v1.set(p.x, p.y - 0.15, p.z);
        _v2.set(p.s, p.s, p.s);
        _m4.compose(_v1, _q, _v2);
        trunks.setMatrixAt(idx, _m4);
        c1.setMatrixAt(idx, _m4);
        c2.setMatrixAt(idx, _m4);
        c3.setMatrixAt(idx, _m4);
        c4.setMatrixAt(idx, _m4);
        _c.setHSL(0.32 + (p.tint - 0.5) * 0.04, 0.38, 0.21 + p.tint * 0.08);
        c1.setColorAt(idx, _c);
        c2.setColorAt(idx, _c.offsetHSL(0, 0.02, 0.03));
        c3.setColorAt(idx, _c.offsetHSL(0, 0.02, 0.03));
        c4.setColorAt(idx, _c.offsetHSL(0, 0.02, 0.04));
      });
      trunks.computeBoundingSphere();
      c1.computeBoundingSphere();
      c2.computeBoundingSphere();
      c3.computeBoundingSphere();
      c4.computeBoundingSphere();
      this.forestGroup.add(trunks, c1, c2, c3, c4);
    }

    // Broadleaf oaks (Bark-textured trunks + 3-lobe asymmetric foliage crowns)
    if (oakPlacements.length > 0) {
      const trunkGeo = new THREE.CylinderGeometry(0.24, 0.46, 4.1, 8);
      trunkGeo.translate(0, 2.05, 0);
      const trunks = new THREE.InstancedMesh(trunkGeo, barkMat, oakPlacements.length);
      trunks.castShadow = true;

      const mainCrownGeo = new THREE.DodecahedronGeometry(2.35, 1);
      mainCrownGeo.translate(0, 5.4, 0);
      const sideCrownGeo = new THREE.DodecahedronGeometry(1.75, 1);
      sideCrownGeo.translate(1.45, 4.75, 0.65);
      const backCrownGeo = new THREE.DodecahedronGeometry(1.65, 1);
      backCrownGeo.translate(-1.25, 4.9, -0.8);
      const crownMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86 });
      const crowns1 = new THREE.InstancedMesh(mainCrownGeo, crownMat, oakPlacements.length);
      const crowns2 = new THREE.InstancedMesh(sideCrownGeo, crownMat, oakPlacements.length);
      const crowns3 = new THREE.InstancedMesh(backCrownGeo, crownMat, oakPlacements.length);
      crowns1.castShadow = true;
      crowns2.castShadow = true;

      oakPlacements.forEach((p, idx) => {
        _e.set(0, p.rot, 0);
        _q.setFromEuler(_e);
        _v1.set(p.x, p.y - 0.15, p.z);
        _v2.set(p.s, p.s, p.s);
        _m4.compose(_v1, _q, _v2);
        trunks.setMatrixAt(idx, _m4);
        crowns1.setMatrixAt(idx, _m4);
        crowns2.setMatrixAt(idx, _m4);
        crowns3.setMatrixAt(idx, _m4);
        _c.setHSL(0.26 + (p.tint - 0.5) * 0.06, 0.44, 0.29 + p.tint * 0.08);
        crowns1.setColorAt(idx, _c);
        crowns2.setColorAt(idx, _c.offsetHSL(0.01, 0.02, 0.04));
        crowns3.setColorAt(idx, _c.offsetHSL(-0.01, -0.02, -0.03));
      });
      trunks.computeBoundingSphere();
      crowns1.computeBoundingSphere();
      crowns2.computeBoundingSphere();
      crowns3.computeBoundingSphere();
      this.forestGroup.add(trunks, crowns1, crowns2, crowns3);
    }

    // Forest & roadside bushes / shrubs
    const shrubCount = Math.round(320 * profile.treeDensity);
    if (shrubCount > 0) {
      const shrubGeo = new THREE.DodecahedronGeometry(0.95, 1);
      shrubGeo.scale(1.2, 0.72, 1.15);
      const shrubMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
      const shrubs = new THREE.InstancedMesh(shrubGeo, shrubMat, shrubCount);
      let placed = 0;
      for (let i = 0; i < shrubCount * 2 && placed < shrubCount; i++) {
        const x = (rng() * 2 - 1) * 280;
        const z = (rng() * 2 - 1) * 280;
        if (Math.hypot(x, z) < 76) continue;
        const road = getRoadInfo(x, z);
        if (road.distance < road.width * 0.78) continue;
        const y = getTerrainHeight(x, z);
        if (y < 2.1 || y > 28) continue;
        const s = 0.65 + rng() * 0.95;
        _e.set(0, rng() * Math.PI * 2, 0);
        _q.setFromEuler(_e);
        _v1.set(x, y + 0.35 * s, z);
        _v2.set(s, s, s);
        _m4.compose(_v1, _q, _v2);
        shrubs.setMatrixAt(placed, _m4);
        _c.setHSL(0.25 + (rng() - 0.5) * 0.06, 0.42, 0.25 + rng() * 0.09);
        shrubs.setColorAt(placed, _c);
        placed++;
      }
      shrubs.count = placed;
      shrubs.computeBoundingSphere();
      this.forestGroup.add(shrubs);
    }

    // Scatter rocky boulders
    if (rockPlacements.length > 0) {
      const rockGeo = new THREE.DodecahedronGeometry(1.0, 1);
      const rockMat = new THREE.MeshStandardMaterial({
        color: 0x7a8288,
        normalMap: this.textures.terrainNormal,
        roughness: 0.92,
        metalness: 0.05,
      });
      const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockPlacements.length);
      rockPlacements.forEach((r, idx) => {
        _e.set(r.rot * 0.2, r.rot, r.rot * 0.1);
        _q.setFromEuler(_e);
        _v1.set(r.x, r.y + r.sy * 0.3, r.z);
        _v2.set(r.sx, r.sy, r.sz);
        _m4.compose(_v1, _q, _v2);
        rocks.setMatrixAt(idx, _m4);
      });
      rocks.computeBoundingSphere();
      this.forestGroup.add(rocks);
    }

    // Denser instanced grass tufts near meadows & hills
    if (profile.grassCount > 0) {
      const bladeGeo = new THREE.ConeGeometry(0.22, 0.92, 3);
      bladeGeo.translate(0, 0.46, 0);
      const bladeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 });
      const grass = new THREE.InstancedMesh(bladeGeo, bladeMat, profile.grassCount);
      let placed = 0;
      for (let i = 0; i < profile.grassCount * 2 && placed < profile.grassCount; i++) {
        const x = (rng() * 2 - 1) * 230;
        const z = (rng() * 2 - 1) * 230;
        if (Math.hypot(x, z) < 76) continue;
        const road = getRoadInfo(x, z);
        if (road.distance < road.width * 0.72) continue;
        const y = getTerrainHeight(x, z);
        if (y < 2.2 || y > 25) continue;
        const s = 0.75 + rng() * 0.95;
        _e.set((rng() - 0.5) * 0.22, rng() * Math.PI, (rng() - 0.5) * 0.22);
        _q.setFromEuler(_e);
        _v1.set(x, y - 0.05, z);
        _v2.set(s, s, s);
        _m4.compose(_v1, _q, _v2);
        grass.setMatrixAt(placed, _m4);
        _c.setHSL(0.24 + rng() * 0.06, 0.44, 0.34 + rng() * 0.11);
        grass.setColorAt(placed, _c);
        placed++;
      }
      grass.count = placed;
      grass.computeBoundingSphere();
      this.grassMesh = grass;
      this.forestGroup.add(grass);
    }
  }

  private buildClouds(count: number): void {
    while (this.cloudGroup.children.length > 0) {
      this.cloudGroup.remove(this.cloudGroup.children[0]);
    }
    const rng = createRng(9944);
    const mat = new THREE.MeshBasicMaterial({
      map: this.textures.cloudPuff,
      color: 0xfef3e2,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const geo = new THREE.PlaneGeometry(78, 42);
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set((rng() * 2 - 1) * 480, 125 + rng() * 55, (rng() * 2 - 1) * 480);
      m.rotation.x = Math.PI / 2;
      const sc = 0.8 + rng() * 1.1;
      m.scale.set(sc, sc * (0.7 + rng() * 0.5), 1);
      m.userData.speed = 2.5 + rng() * 4.5;
      this.cloudGroup.add(m);
    }
  }

  private createRain(count: number): { points: THREE.Points; positions: Float32Array } {
    const positions = new Float32Array(count * 3);
    const rng = createRng(5566);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (rng() * 2 - 1) * 80;
      positions[i * 3 + 1] = rng() * 48;
      positions[i * 3 + 2] = (rng() * 2 - 1) * 80;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xcbd5e1,
      size: 0.34,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    this.scene.add(points);
    return { points, positions };
  }

  private createAmbientMotes(): THREE.Points {
    const count = 160;
    const pos = new Float32Array(count * 3);
    const rng = createRng(3344);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (rng() * 2 - 1) * 140;
      pos[i * 3 + 1] = 4 + rng() * 18;
      pos[i * 3 + 2] = (rng() * 2 - 1) * 140;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xffe8a3,
      size: 0.42,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    this.scene.add(pts);
    return pts;
  }

  private spawnSeabirds(): void {
    const configs = [
      { cx: 12, cz: -10, r: 58, h: 46, sp: 0.24 },
      { cx: 18, cz: -5, r: 74, h: 52, sp: 0.2 },
      { cx: 165, cz: 0, r: 52, h: 38, sp: 0.28 },
      { cx: 158, cz: 10, r: 46, h: 34, sp: -0.25 },
      { cx: LAKE_CENTER.x, cz: LAKE_CENTER.z, r: 48, h: 30, sp: 0.3 },
      { cx: LAKE_CENTER.x - 10, cz: LAKE_CENTER.z + 12, r: 62, h: 36, sp: -0.22 },
      { cx: -32, cz: 58, r: 42, h: 34, sp: 0.26 },
      { cx: 42, cz: 48, r: 46, h: 40, sp: -0.21 },
    ];
    configs.forEach((cfg, idx) => {
      const bird = buildSeabird();
      this.scene.add(bird.group);
      this.seabirds.push({
        group: bird.group,
        leftWing: bird.leftWing,
        rightWing: bird.rightWing,
        angle: idx * 0.9,
        radius: cfg.r,
        height: cfg.h,
        speed: cfg.sp,
        centerX: cfg.cx,
        centerZ: cfg.cz,
        flapPhase: idx * 1.3,
      });
    });
  }

  private spawnNpcTraffic(): void {
    const colors = [0xf8fafc, 0x2563eb, 0x475569, 0x059669, 0xd97706, 0xb91c1c, 0x94a3b8, 0x0ea5e9];
    this.trafficSystem = new TrafficSystem(12);
    this.npcCars = [];
    this.trafficSystem.agents.forEach((agent, i) => {
      const group = buildNpcCar(colors[i % colors.length]);
      group.position.set(agent.x, agent.y, agent.z);
      group.rotation.y = agent.yaw;
      this.scene.add(group);
      this.npcCars.push({ group, agentIndex: i });
    });
  }

  private spawnNpcPedestrians(): void {
    const shirtColors = [0x2a5470, 0x3b6e5c, 0x8f4332, 0xc29258, 0x4b5563, 0x5c4d6e, 0x3e6282];
    const legGeo = new THREE.CapsuleGeometry(0.085, 0.5, 4, 8);
    const torsoGeo = new THREE.CapsuleGeometry(0.19, 0.34, 6, 10);
    const headGeo = new THREE.SphereGeometry(0.145, 12, 10);
    const hairGeo = new THREE.SphereGeometry(0.152, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62);
    const armGeo = new THREE.CapsuleGeometry(0.06, 0.4, 4, 6);
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x263241, roughness: 0.88 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xe3b18a, roughness: 0.68 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x2b211a, roughness: 0.85 });

    for (let i = 0; i < 14; i++) {
      const group = new THREE.Group();
      const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColors[i % shirtColors.length], roughness: 0.82 });
      const torso = new THREE.Mesh(torsoGeo, shirtMat);
      torso.position.y = 1.05;
      torso.scale.set(1.12, 1.0, 0.72);
      const head = new THREE.Mesh(headGeo, skinMat);
      head.position.y = 1.54;
      const hair = new THREE.Mesh(hairGeo, hairMat);
      hair.position.set(0, 1.56, 0.01);
      const leftArm = new THREE.Mesh(armGeo, shirtMat);
      leftArm.position.set(-0.24, 1.02, 0);
      const rightArm = new THREE.Mesh(armGeo, shirtMat);
      rightArm.position.set(0.24, 1.02, 0);
      const leftLeg = new THREE.Mesh(legGeo, pantsMat);
      leftLeg.position.set(-0.1, 0.4, 0);
      const rightLeg = new THREE.Mesh(legGeo, pantsMat);
      rightLeg.position.set(0.1, 0.4, 0);
      group.add(torso, head, hair, leftArm, rightArm, leftLeg, rightLeg);

      const onNS = i % 2 === 0;
      const side = i % 4 < 2 ? -9.2 : 9.2;
      const posAlong = -62 + ((i * 15) % 124);
      const x = onNS ? side : posAlong;
      const z = onNS ? posAlong : side;
      group.position.set(x, getSurfaceHeight(x, z), z);
      this.scene.add(group);
      this.npcPeds.push({
        group,
        leftLeg,
        rightLeg,
        x,
        z,
        dir: i % 2 === 0 ? 1 : -1,
        axis: onNS ? 'z' : 'x',
        min: -70,
        max: 70,
        speed: 1.45 + (i % 3) * 0.3,
        phase: i * 1.1,
      });
    }
  }

  private resetPositionsFromSave(): void {
    this.playerX = this.save.playerPos.x;
    this.playerZ = this.save.playerPos.z;
    this.playerY = Math.max(getSurfaceHeight(this.playerX, this.playerZ), WATER_LEVEL + 0.2);
    this.playerYaw = this.save.playerPos.yaw;
    this.camYaw = this.playerYaw;
    this.playerVx = 0;
    this.playerVy = 0;
    this.playerVz = 0;
    this.inVehicle = false;

    // Park the active vehicle cleanly on the right lane of South Blvd beside player
    this.vehX = SPAWN_POINT.x + 3.1;
    this.vehZ = SPAWN_POINT.z - 8.0;
    this.vehY = getSurfaceHeight(this.vehX, this.vehZ);
    this.vehYaw = 0;
    this.vehSpeed = 0;
    this.vehBoost = 1.0;

    this.playerRig.root.position.set(this.playerX, this.playerY, this.playerZ);
    this.playerRig.root.rotation.y = this.playerYaw;
    this.vehicleRig.root.position.set(this.vehX, this.vehY, this.vehZ);
    this.vehicleRig.root.rotation.y = this.vehYaw;
    this.snapGameplayCamera();
  }

  private snapGameplayCamera(): void {
    const yaw = this.inVehicle ? this.vehYaw : this.playerYaw;
    this.camYaw = yaw;
    this.camPitch = 0.18;
    const dist = this.inVehicle ? 9.4 : this.camDistance;
    const horiz = Math.cos(this.camPitch) * dist;
    const tx = this.inVehicle ? this.vehX : this.playerX;
    const tz = this.inVehicle ? this.vehZ : this.playerZ;
    const ty = this.inVehicle ? this.vehY : this.playerY;
    const cx = tx + Math.sin(yaw) * horiz;
    const cz = tz + Math.cos(yaw) * horiz;
    const cy = Math.max(getSurfaceHeight(cx, cz) + 1.2, ty + 2.4 + Math.sin(this.camPitch) * dist * 0.72);
    this.camPos.set(cx, cy, cz);
    this.camLook.set(tx, ty + 1.65, tz);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  // ---- Public API called from React Shell ----

  startNewGame(newSave: SaveData): void {
    this.save = structuredClone(newSave);
    this.resetPositionsFromSave();
    this.activeRace = null;
    this.activeCourseDef = null;
    this.activeCheckpointMesh.visible = false;
    this.raceFinish = null;
    this.syncWorldVisibilityFromSave();
    this.setScreen('playing');
    this.sound.unlock();
    this.pushHud(true);
  }

  continueGame(): void {
    this.setScreen('playing');
    this.sound.unlock();
    this.pushHud(true);
  }

  setScreen(next: GameScreenState): void {
    this.screen = next;
    document.body.dataset.state = next;
    if (next === 'playing') {
      this.keys.clear();
      this.justPressed.clear();
      this.modalOpen = false;
      this.snapGameplayCamera();
    } else {
      this.exitPointerLock();
      this.sound.pauseLoops();
    }
    this.callbacks.onScreenChange(next);
    this.pushHud(true);
  }

  setModalOpen(open: boolean): void {
    this.modalOpen = open;
    if (open) {
      this.exitPointerLock();
      this.keys.clear();
    }
  }

  exitPointerLock(): void {
    try {
      if (document.pointerLockElement) document.exitPointerLock();
    } catch {
      // Ignore
    }
  }

  applySettings(settings: GameSettings): void {
    const prevPreset = this.save.settings.graphics.preset;
    const prevBloom = this.save.settings.graphics.bloom;
    this.save.settings = structuredClone(settings);
    this.sound.setVolume(settings.masterVolume, settings.muted);

    if (prevPreset !== settings.graphics.preset) {
      const p = GRAPHICS_PROFILES[settings.graphics.preset];
      this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, p.pixelRatioCap));
      this.renderer.shadowMap.enabled = !this.isSoftwareGl && p.shadowsEnabled;
      this.sunLight.castShadow = this.renderer.shadowMap.enabled;
      this.rebuildVegetation(p);
      this.buildClouds(p.cloudLayers);
      this.setupComposer();
    } else if (prevBloom !== settings.graphics.bloom) {
      this.setupComposer();
    }
    persistSaveData(this.save);
    this.callbacks.onSaveChange(structuredClone(this.save));
    this.pushHud(true);
  }

  selectOrSpawnVehicle(vehicleId: VehicleId, updatedSave: SaveData): void {
    this.save = structuredClone(updatedSave);
    // Spawn vehicle safely beside player
    const sx = this.inVehicle ? this.vehX : this.playerX + Math.cos(this.playerYaw) * 5.2;
    const sz = this.inVehicle ? this.vehZ : this.playerZ - Math.sin(this.playerYaw) * 5.2;
    this.vehX = sx;
    this.vehZ = sz;
    this.vehY = getSurfaceHeight(sx, sz);
    this.vehYaw = this.playerYaw;
    this.vehSpeed = 0;
    this.swapActiveVehicleRig(vehicleId);

    persistSaveData(this.save);
    this.callbacks.onSaveChange(structuredClone(this.save));
    this.notify(VEHICLES[vehicleId].name, 'Vehicle delivered nearby', 'vehicle');
    this.pushHud(true);
  }

  setWaypoint(pt: { x: number; z: number } | null): void {
    this.waypoint = pt;
    if (pt) {
      this.waypointMesh.position.set(pt.x, getSurfaceHeight(pt.x, pt.z), pt.z);
      this.waypointMesh.visible = true;
    } else {
      this.waypointMesh.visible = false;
    }
    this.pushHud(true);
  }

  fastTravelTo(x: number, z: number): void {
    const y = Math.max(getSurfaceHeight(x, z), WATER_LEVEL + 0.5);
    if (this.inVehicle) {
      this.vehX = x;
      this.vehZ = z;
      this.vehY = y;
      this.vehSpeed = 0;
    } else {
      this.playerX = x;
      this.playerZ = z;
      this.playerY = y;
      this.playerVx = 0;
      this.playerVy = 0;
      this.playerVz = 0;
      this.vehX = x + 6;
      this.vehZ = z + 4;
      this.vehY = getSurfaceHeight(this.vehX, this.vehZ);
    }
    this.pushHud(true);
  }

  respawnAtCity(): void {
    this.inVehicle = false;
    this.resetPositionsFromSave();
    this.pushHud(true);
  }

  saveNow(): void {
    this.save.playerPos = { x: this.playerX, z: this.playerZ, yaw: this.playerYaw };
    persistSaveData(this.save);
    this.callbacks.onSaveChange(structuredClone(this.save));
  }

  getSaveSnapshot(): SaveData {
    return structuredClone(this.save);
  }

  private syncWorldVisibilityFromSave(): void {
    for (const lm of LANDMARKS) {
      const beam = this.landmarkBeacons.get(lm.id);
      if (beam) {
        (beam.material as THREE.MeshBasicMaterial).opacity =
          this.save.discoveredLandmarks.includes(lm.id) ? 0 : 0.18;
      }
    }
    for (const c of COLLECTIBLES) {
      const mesh = this.collectibleMeshes.get(c.id);
      if (mesh) mesh.visible = !this.save.collectedIds.includes(c.id);
    }
    for (const r of RESOURCE_NODES) {
      const mesh = this.resourceMeshes.get(r.id);
      if (mesh) mesh.visible = !this.save.harvestedResourceIds.includes(r.id);
    }
  }

  private notify(title: string, subtitle: string, kind: HudNotification['kind']): void {
    this.callbacks.onNotification({ id: this.notifId++, title, subtitle, kind });
  }

  private applyProgressionRewards(): void {
    const evalRes = evaluateMissionsAndAchievements(this.save);
    this.save = evalRes.save;
    for (const m of evalRes.newlyCompletedMissions) {
      this.notify(`Mission Complete: ${m.title}`, `+${m.rewardCoins} cr · +${m.rewardXp} XP`, 'mission');
      this.sound.playDiscovery();
    }
    for (const a of evalRes.newlyUnlockedAchievements) {
      this.notify(`Achievement: ${a.title}`, a.description, 'achievement');
    }
    persistSaveData(this.save);
    this.callbacks.onSaveChange(structuredClone(this.save));
  }

  // ---- Input Handlers ----

  private handleKeyDown(e: KeyboardEvent): void {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    const code = e.code;

    if (this.screen === 'title') {
      if (code === 'Enter' || code === 'Space') {
        e.preventDefault();
        this.sound.unlock();
        this.setScreen('playing');
      }
      return;
    }

    if (code === 'Escape' || code === 'KeyP') {
      if (this.screen === 'playing') {
        this.callbacks.onToggleModal('pause');
        this.setScreen('paused');
      } else if (this.screen === 'paused') {
        this.callbacks.onToggleModal(null);
        this.setScreen('playing');
      }
      return;
    }

    if (code === 'KeyM' && this.screen === 'playing') {
      this.callbacks.onToggleModal('map');
      return;
    }
    if (code === 'KeyI' && this.screen === 'playing') {
      this.callbacks.onToggleModal('inventory');
      return;
    }
    if (code === 'F3' && this.screen === 'playing') {
      e.preventDefault();
      this.toggleDebugOverlay();
      return;
    }

    if (this.screen !== 'playing' || this.modalOpen) return;

    if (!this.keys.has(code)) {
      this.justPressed.add(code);
    }
    this.keys.add(code);

    if (code === 'Space' || code === 'ArrowUp' || code === 'ArrowDown') {
      e.preventDefault();
    }
    this.sound.unlock();
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private handleMouseDown(e: MouseEvent): void {
    if (this.screen !== 'playing' || this.modalOpen) return;
    this.sound.unlock();
    this.isMouseDragging = true;
    this.lastMouseX = e.clientX;
    this.lastMouseY = e.clientY;
  }

  private handleMouseMove(e: MouseEvent): void {
    if (this.screen !== 'playing' || this.modalOpen) return;
    const sens = 0.0032 * this.save.settings.mouseSensitivity;
    if (this.isPointerLocked) {
      this.camYaw -= e.movementX * sens;
      this.camPitch = clamp(this.camPitch + e.movementY * sens, -0.35, 1.05);
    } else if (this.isMouseDragging) {
      const dx = e.clientX - this.lastMouseX;
      const dy = e.clientY - this.lastMouseY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      this.camYaw -= dx * sens * 1.4;
      this.camPitch = clamp(this.camPitch + dy * sens * 1.2, -0.35, 1.05);
    }
  }

  private handleResize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) this.composer.setSize(w, h);
  }

  // ---- Particles ----

  private emitParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    maxLife: number,
    colorHex: number,
  ): void {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % this.particles.length;
    p.active = true;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.size = size;
    p.color.setHex(colorHex);
  }

  private emitBurst(x: number, y: number, z: number, colorHex: number, count = 14): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 2 + Math.random() * 5.5;
      this.emitParticle(
        x,
        y,
        z,
        Math.cos(a) * sp,
        2.5 + Math.random() * 5,
        Math.sin(a) * sp,
        0.55 + Math.random() * 0.7,
        0.45 + Math.random() * 0.45,
        colorHex,
      );
    }
  }

  private updateParticles(dt: number): void {
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _m4.makeTranslation(0, -999, 0);
        this.particleMesh.setMatrixAt(i, _m4);
        continue;
      }
      p.vy -= 9.5 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const t = p.life / p.maxLife;
      const s = p.size * t;
      _v1.set(p.x, p.y, p.z);
      _v2.set(s, s, s);
      _q.identity();
      _m4.compose(_v1, _q, _v2);
      this.particleMesh.setMatrixAt(i, _m4);
      this.particleMesh.setColorAt(i, p.color);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
  }

  // ---- Collision Helpers ----

  private resolveCollisions(x: number, z: number, radius: number): { x: number; z: number; hit: boolean } {
    let rx = x;
    let rz = z;
    let hit = false;

    // World perimeter clamp (gentle ocean boundary)
    const dist = Math.hypot(rx, rz);
    if (dist > 375) {
      rx *= 375 / dist;
      rz *= 375 / dist;
      hit = true;
    }

    // City building AABBs
    for (let i = 0; i < this.boxColliders.length; i++) {
      const b = this.boxColliders[i];
      const dx = rx - b.x;
      const dz = rz - b.z;
      const px = b.hx + radius - Math.abs(dx);
      const pz = b.hz + radius - Math.abs(dz);
      if (px > 0 && pz > 0) {
        if (px < pz) {
          rx += dx > 0 ? px : -px;
        } else {
          rz += dz > 0 ? pz : -pz;
        }
        hit = true;
      }
    }

    // Central Solaris Monument solid circular island barrier (radius = 11.4m)
    const monDist = Math.hypot(rx, rz);
    const monMin = ROUNDABOUT_INNER_R - 0.35 + radius;
    if (monDist < monMin && monDist > 0.0001) {
      const push = monMin - monDist;
      rx += (rx / monDist) * push;
      rz += (rz / monDist) * push;
      hit = true;
    }

    // Bridge railings, tunnel walls, and coastal guardrail segments
    const curY = this.inVehicle ? this.vehY : this.playerY;
    for (let i = 0; i < this.railColliders.length; i++) {
      const rc = this.railColliders[i];
      if (curY < rc.minY - 1.0 || curY > rc.maxY + 1.0) continue;
      const vx = rc.x2 - rc.x1;
      const vz = rc.z2 - rc.z1;
      const lenSq = vx * vx + vz * vz;
      const t = lenSq > 1e-6 ? clamp(((rx - rc.x1) * vx + (rz - rc.z1) * vz) / lenSq, 0, 1) : 0;
      const cx = rc.x1 + vx * t;
      const cz = rc.z1 + vz * t;
      const dx = rx - cx;
      const dz = rz - cz;
      const minD = radius + 0.32;
      const dSq = dx * dx + dz * dz;
      if (dSq < minD * minD && dSq > 0.00001) {
        const d = Math.sqrt(dSq);
        const push = minD - d;
        rx += (dx / d) * push;
        rz += (dz / d) * push;
        hit = true;
      }
    }

    // Tree trunks
    for (let i = 0; i < this.treeColliders.length; i++) {
      const t = this.treeColliders[i];
      const dx = rx - t.x;
      const dz = rz - t.z;
      const minD = t.r + radius;
      const dSq = dx * dx + dz * dz;
      if (dSq < minD * minD && dSq > 0.0001) {
        const d = Math.sqrt(dSq);
        const push = minD - d;
        rx += (dx / d) * push;
        rz += (dz / d) * push;
        hit = true;
      }
    }

    return { x: rx, z: rz, hit };
  }

  // ---- Developer World Infrastructure Debug Overlay (F3) ----

  toggleDebugOverlay(force?: boolean): boolean {
    this.debugOverlayVisible = force !== undefined ? force : !this.debugOverlayVisible;
    if (!this.debugOverlayGroup && this.debugOverlayVisible) {
      this.buildDebugOverlay();
    }
    if (this.debugOverlayGroup) {
      this.debugOverlayGroup.visible = this.debugOverlayVisible;
    }
    if (this.debugOverlayVisible) {
      const rep = validateWorldPlan();
      this.notify(
        'Infrastructure Debug',
        `${rep.stats.nodeCount} nodes · ${rep.stats.segmentCount} roads · ${rep.stats.bridgeCount} bridges · ${rep.errors.length} err`,
        'landmark',
      );
    }
    return this.debugOverlayVisible;
  }

  isDebugOverlayVisible(): boolean {
    return this.debugOverlayVisible;
  }

  getValidationReport(): ValidationReport {
    return validateWorldPlan();
  }

  getGpsRoute(): { points: Vec2[]; distance: number } | null {
    if (!this.waypoint) return null;
    const px = this.inVehicle ? this.vehX : this.playerX;
    const pz = this.inVehicle ? this.vehZ : this.playerZ;
    const key = `${Math.round(px / 10)}_${Math.round(pz / 10)}_${Math.round(this.waypoint.x)}_${Math.round(this.waypoint.z)}`;
    if (this.cachedGpsRoute && this.cachedGpsRoute.key === key) {
      return { points: this.cachedGpsRoute.points, distance: this.cachedGpsRoute.distance };
    }
    const route = findRoadRoute(px, pz, this.waypoint.x, this.waypoint.z);
    this.cachedGpsRoute = { key, ...route };
    return route;
  }

  private buildDebugOverlay(): void {
    const g = new THREE.Group();
    const roadMat = new THREE.LineBasicMaterial({ color: 0x22d3ee });
    const laneMat = new THREE.LineBasicMaterial({ color: 0xfacc15 });
    const railMat = new THREE.LineBasicMaterial({ color: 0xf97316 });
    const lotMat = new THREE.MeshBasicMaterial({ color: 0xa855f7, wireframe: true });

    // Road centerlines
    for (const seg of WORLD_SEGMENTS) {
      const pts = seg.samples.map((p) => new THREE.Vector3(p.x, p.y + 0.65, p.z));
      g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), roadMat));
    }
    // Directed traffic lanes
    for (const lane of getAllTrafficLanes()) {
      const pts = lane.points.map((p) => new THREE.Vector3(p.x, p.y + 0.85, p.z));
      g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), laneMat));
    }
    // Graph nodes
    const nodeGeo = new THREE.SphereGeometry(0.95, 8, 8);
    const nodeMat = new THREE.MeshBasicMaterial({ color: 0x10b981 });
    for (const node of WORLD_NODES.values()) {
      const m = new THREE.Mesh(nodeGeo, nodeMat);
      m.position.set(node.x, node.y + 1.4, node.z);
      g.add(m);
    }
    // Guardrail / bridge / tunnel colliders
    for (const rc of this.railColliders) {
      const pts = [new THREE.Vector3(rc.x1, rc.minY + 1.8, rc.z1), new THREE.Vector3(rc.x2, rc.minY + 1.8, rc.z2)];
      g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), railMat));
    }
    // Building zoning footprints
    for (const b of BUILDING_ZONES) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(b.w, 1.5, b.d), lotMat);
      box.position.set(b.x, b.foundationY + 0.9, b.z);
      g.add(box);
    }
    this.debugOverlayGroup = g;
    this.scene.add(g);
  }

  // ---- Atmosphere & World Simulation ----

  private updateAtmosphere(dt: number): void {
    const s = this.save.settings;
    if (s.autoCycleTime && this.screen === 'playing' && !this.modalOpen) {
      s.timeOfDay = (s.timeOfDay + dt * 0.08) % 24;
    }

    // Title screen showcases luminous golden-hour coastal sunlight matching venice_sunset_1k.hdr
    const isTitle = this.screen === 'title';
    const hour = isTitle ? 15.65 : s.timeOfDay;
    const sunAngle = ((hour - 6) / 24) * Math.PI * 2;
    const elev = Math.sin(sunAngle); // -1 midnight .. +1 noon
    const azim = Math.cos(sunAngle);
    const dayFactor = clamp((elev + 0.14) / 0.35, 0, 1);
    const duskFactor = isTitle ? 0.58 : clamp(1 - Math.abs(elev - 0.24) / 0.34, 0, 1);
    const nightFactor = isTitle ? 0 : 1 - dayFactor;

    const focusX = this.inVehicle ? this.vehX : this.playerX;
    const focusZ = this.inVehicle ? this.vehZ : this.playerZ;
    if (isTitle) {
      // Cross-lighting across the avenue & ornate façades from warm west-southwest golden hour
      this.sunLight.position.set(focusX - 150, 118, focusZ + 125);
    } else {
      this.sunLight.position.set(focusX + azim * 180, Math.max(25, elev * 210), focusZ + 110);
    }
    this.sunLight.target.position.set(focusX, 4, focusZ);
    this.sunLight.target.updateMatrixWorld();

    const sunCol = _c.setHex(0xfff4de).lerp(new THREE.Color(0xffb86c), duskFactor * 0.65);
    this.sunLight.color.copy(sunCol);
    const rainDim = s.weather === 'rainy' ? 0.52 : s.weather === 'foggy' ? 0.7 : 1.0;
    this.sunLight.intensity = (isTitle ? 2.95 : dayFactor * 2.85) * rainDim;
    this.moonLight.intensity = nightFactor * 0.62 + 0.18;

    // Sky & fog colors synchronized seamlessly
    const topDay = new THREE.Color(s.weather === 'rainy' ? 0x526576 : 0x2f7dd1);
    const topNight = new THREE.Color(0x091322);
    const horDay = new THREE.Color(
      s.weather === 'rainy' ? 0x8698a6 : s.weather === 'foggy' ? 0xd8e1e8 : 0xd6e9f8,
    );
    const horDusk = new THREE.Color(0xf8cf9c);
    const horNight = new THREE.Color(0x132238);

    const topCol = isTitle
      ? new THREE.Color(0x3171b8)
      : topNight.clone().lerp(topDay, dayFactor).lerp(new THREE.Color(0x3a6fa8), duskFactor * 0.25);
    const horCol = isTitle
      ? new THREE.Color(0xf4cda1)
      : horNight.clone().lerp(horDay, dayFactor).lerp(horDusk, duskFactor * 0.62);
    const sunDirVec = isTitle
      ? _v1.set(-0.62, 0.26, -0.74).normalize()
      : _v1.set(azim, Math.max(-0.2, elev), 0.55).normalize();
    this.skyMat.uniforms.topColor.value.copy(topCol);
    this.skyMat.uniforms.horizonColor.value.copy(horCol);
    this.skyMat.uniforms.sunDir.value.copy(sunDirVec);
    this.skyMat.uniforms.sunColor.value.copy(sunCol);
    this.skyMat.uniforms.nightFactor.value = nightFactor;
    this.skyMat.uniforms.time.value = this.elapsedTime;

    this.fog.color.copy(horCol);
    const profile = GRAPHICS_PROFILES[s.graphics.preset];
    const baseFog = s.weather === 'foggy' ? 0.0046 : s.weather === 'rainy' ? 0.0026 : 0.00095;
    this.fog.density = baseFog * profile.fogScale;

    this.hemiLight.intensity = (isTitle ? 0.88 : 0.3 + dayFactor * 0.58) * (s.weather === 'rainy' ? 0.78 : 1.0);
    (this.starsPoints.material as THREE.PointsMaterial).opacity =
      nightFactor > 0.3 ? (nightFactor - 0.3) * 1.2 * (s.weather === 'sunny' ? 0.85 : 0.2) : 0;

    // City window glow + GLB emissive windows + street lamps + headlights at dusk/night
    const lampPower = clamp(nightFactor * 1.4 + duskFactor * 0.58 + (s.weather === 'rainy' ? 0.25 : 0), 0.08, 1.35);
    for (const mat of this.buildingEmissiveMats) {
      mat.emissiveIntensity = lampPower;
    }
    for (const entry of this.glbBuildingEmissives) {
      entry.mat.emissiveIntensity = entry.isGlass ? lampPower * 0.65 : lampPower * 0.2;
    }
    for (const lm of this.glbLampGlowMats) {
      lm.emissiveIntensity = clamp(lampPower * 1.8, 0.25, 2.2);
    }
    const sfDay = new THREE.Color(0x3a6a91);
    const sfNight = new THREE.Color(0xffdca2);
    const sfCol = sfDay.lerp(sfNight, clamp(nightFactor * 1.2 + duskFactor * 0.6, 0, 1));
    for (const mat of this.storefrontGlowMats) {
      mat.color.copy(sfCol);
      mat.opacity = 0.92;
    }
    const discOpacity = clamp(nightFactor * 0.58 + duskFactor * 0.28 + (s.weather === 'rainy' ? 0.18 : 0), 0, 0.62);
    for (const disc of this.lampGroundDiscs) {
      (disc.material as THREE.MeshBasicMaterial).opacity = discOpacity;
    }
    if (this.vehicleRig.headSpot) {
      this.vehicleRig.headSpot.intensity = this.inVehicle && lampPower > 0.35 ? 34 * lampPower : 0;
    }

    // Animated traffic signals (12s cycle)
    const sigT = this.elapsedTime % 12;
    for (const tl of this.trafficLights) {
      const t = (sigT + (tl.phase > 0 ? 6 : 0)) % 12;
      const isGreen = t < 4.8;
      const isAmber = t >= 4.8 && t < 6.0;
      tl.green.color.setHex(isGreen ? 0x22c55e : 0x0b3a1f);
      tl.amber.color.setHex(isAmber ? 0xf59e0b : 0x45340a);
      tl.red.color.setHex(!isGreen && !isAmber ? 0xef4444 : 0x450a0a);
    }
    for (const gtl of this.glbTrafficLights) {
      const t = (sigT + (gtl.phase > 0 ? 6 : 0)) % 12;
      const isGreen = t < 4.8;
      const isAmber = t >= 4.8 && t < 6.0;
      if ('emissiveIntensity' in gtl.green) gtl.green.emissiveIntensity = isGreen ? 1.9 : 0.05;
      if ('emissiveIntensity' in gtl.amber) gtl.amber.emissiveIntensity = isAmber ? 1.9 : 0.05;
      if ('emissiveIntensity' in gtl.red) gtl.red.emissiveIntensity = !isGreen && !isAmber ? 1.9 : 0.05;
    }

    // Sync custom animated coastal water shader uniforms
    this.waterShaderMat.uniforms.uTime.value = this.elapsedTime;
    this.waterShaderMat.uniforms.uSunDir.value.copy(sunDirVec);
    this.waterShaderMat.uniforms.uSunColor.value.copy(sunCol);
    this.waterShaderMat.uniforms.uHorizonColor.value.copy(horCol);
    this.waterShaderMat.uniforms.uSkyColor.value.copy(topCol);
    this.waterShaderMat.uniforms.uFogColor.value.copy(horCol);
    this.waterShaderMat.uniforms.uFogDensity.value = this.fog.density;
    this.waterShaderMat.uniforms.uNightFactor.value = nightFactor;

    if (this.waterfallMat && this.waterfallMat.map) {
      this.waterfallMat.map.offset.y += dt * 0.65;
    }

    // Gentle breeze sway on coastal palms and hero foliage
    for (let i = 0; i < this.foliageSwayGroups.length; i++) {
      const item = this.foliageSwayGroups[i];
      item.obj.rotation.z = Math.sin(this.elapsedTime * 1.1 + item.phase) * item.amp;
      item.obj.rotation.x = Math.cos(this.elapsedTime * 0.8 + item.phase) * item.amp * 0.6;
    }

    // Drifting ambient pollen motes / night fireflies
    if (this.motesPoints) {
      this.motesPoints.position.y = Math.sin(this.elapsedTime * 0.45) * 1.1;
      this.motesPoints.rotation.y += dt * 0.012;
      const mm = this.motesPoints.material as THREE.PointsMaterial;
      mm.color.setHex(nightFactor > 0.45 ? 0xfde047 : 0xfff5d6);
      mm.opacity = nightFactor > 0.45 ? 0.72 : 0.36;
    }

    // Drifting clouds
    for (const cloud of this.cloudGroup.children) {
      cloud.position.x += (cloud.userData.speed as number) * dt;
      if (cloud.position.x > 520) cloud.position.x = -520;
    }

    // Rain streaks centered around camera
    this.rainPoints.visible = s.weather === 'rainy' && this.screen !== 'paused';
    if (this.rainPoints.visible) {
      const fx = this.camera.position.x;
      const fz = this.camera.position.z;
      const count = profile.rainCount;
      const posAttr = this.rainPoints.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < count; i++) {
        let ry = this.rainPositions[i * 3 + 1] - 38 * dt;
        if (ry < 0) ry += 48;
        this.rainPositions[i * 3 + 1] = ry;
      }
      this.rainPoints.position.set(fx, 0, fz);
      this.rainPoints.geometry.setDrawRange(0, count);
      posAttr.needsUpdate = true;
    }
  }

  private updateNpcs(dt: number): void {
    // Lane-based AI traffic using authoritative graph, traffic lights, and obstacle yielding
    const focusX = this.inVehicle ? this.vehX : this.playerX;
    const focusZ = this.inVehicle ? this.vehZ : this.playerZ;
    this.trafficSystem.update(dt, focusX, focusZ);
    for (const car of this.npcCars) {
      const agent = this.trafficSystem.agents[car.agentIndex];
      if (!agent) continue;
      car.group.position.set(agent.x, agent.y, agent.z);
      car.group.rotation.y = agent.yaw;
    }

    // NPC pedestrians strolling sidewalks
    for (const ped of this.npcPeds) {
      ped.phase += dt * ped.speed * 4.5;
      if (ped.axis === 'z') {
        ped.z += ped.dir * ped.speed * dt;
        if (ped.z > ped.max || ped.z < ped.min) ped.dir *= -1;
        ped.group.rotation.y = ped.dir > 0 ? Math.PI : 0;
      } else {
        ped.x += ped.dir * ped.speed * dt;
        if (ped.x > ped.max || ped.x < ped.min) ped.dir *= -1;
        ped.group.rotation.y = ped.dir > 0 ? -Math.PI / 2 : Math.PI / 2;
      }
      ped.group.position.set(ped.x, getSurfaceHeight(ped.x, ped.z), ped.z);
      const swing = Math.sin(ped.phase) * 0.45;
      ped.leftLeg.rotation.x = swing;
      ped.rightLeg.rotation.x = -swing;
    }

    // Soaring coastal seabirds circling city skyline, suspension bridge & lake
    for (const bird of this.seabirds) {
      bird.angle += bird.speed * dt;
      bird.flapPhase += dt * 7.2;
      const x = bird.centerX + Math.cos(bird.angle) * bird.radius;
      const z = bird.centerZ + Math.sin(bird.angle) * bird.radius;
      const y = bird.height + Math.sin(bird.angle * 2.0) * 2.4;
      bird.group.position.set(x, y, z);
      const dirSign = bird.speed >= 0 ? 1 : -1;
      const tx = -Math.sin(bird.angle) * dirSign;
      const tz = Math.cos(bird.angle) * dirSign;
      bird.group.rotation.y = Math.atan2(-tx, -tz);
      bird.group.rotation.z = dirSign * 0.16;
      if (bird.mixer) {
        bird.mixer.update(dt);
      } else {
        const flap = Math.sin(bird.flapPhase) * 0.46;
        bird.leftWing.rotation.z = flap;
        bird.rightWing.rotation.z = -flap;
      }
    }
  }

  // ---- Player & Vehicle Simulation ----

  private updatePlayer(dt: number): void {
    if (this.justPressed.has('KeyC')) {
      this.save.settings.cameraMode = this.save.settings.cameraMode === 'third' ? 'first' : 'third';
      this.callbacks.onSaveChange(structuredClone(this.save));
    }

    // Check quick interactions
    if (this.currentPrompt && this.justPressed.has('KeyE')) {
      this.triggerInteraction();
      if (this.inVehicle) return;
    }

    let moveF = 0;
    let moveR = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveF += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveF -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveR += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveR -= 1;

    const len = Math.hypot(moveF, moveR);
    if (len > 0) {
      moveF /= len;
      moveR /= len;
    }

    const sprinting = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const targetSpeed = len > 0 ? (sprinting ? 14.5 : 8.0) * (this.isSwimming ? 0.65 : 1) : 0;

    // Movement relative to camera yaw
    const fwdX = -Math.sin(this.camYaw);
    const fwdZ = -Math.cos(this.camYaw);
    const rightX = Math.cos(this.camYaw);
    const rightZ = -Math.sin(this.camYaw);

    const desiredVx = (fwdX * moveF + rightX * moveR) * targetSpeed;
    const desiredVz = (fwdZ * moveF + rightZ * moveR) * targetSpeed;
    const accel = this.onGround ? 12 : 5;
    const alpha = 1 - Math.exp(-accel * dt);
    this.playerVx += (desiredVx - this.playerVx) * alpha;
    this.playerVz += (desiredVz - this.playerVz) * alpha;

    const horizSpeed = Math.hypot(this.playerVx, this.playerVz);
    if (horizSpeed > 0.35) {
      const targetYaw = Math.atan2(-this.playerVx, -this.playerVz);
      let diff = targetYaw - this.playerYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.playerYaw += diff * (1 - Math.exp(-12 * dt));
    }

    // Jump input buffer + coyote time
    if (this.justPressed.has('Space')) this.jumpBufferTimer = 0.14;
    else this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    if (this.onGround) this.coyoteTimer = 0.1;
    else this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);

    if (this.jumpBufferTimer > 0 && (this.coyoteTimer > 0 || this.isSwimming)) {
      this.playerVy = this.isSwimming ? 7.5 : 10.2;
      this.onGround = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      this.squashY = 1.18;
      this.save.stats.jumps += 1;
      this.sound.playJump();
    }

    // Gravity & water buoyancy
    this.playerVy -= (this.isSwimming ? 10 : 25) * dt;
    const nx = this.playerX + this.playerVx * dt;
    const nz = this.playerZ + this.playerVz * dt;
    const resolved = this.resolveCollisions(nx, nz, 0.55);
    const movedDist = Math.hypot(resolved.x - this.playerX, resolved.z - this.playerZ);
    this.save.stats.distanceWalked += movedDist;
    this.playerX = resolved.x;
    this.playerZ = resolved.z;

    const groundY = getSurfaceHeight(this.playerX, this.playerZ);
    this.isSwimming = groundY < WATER_LEVEL - 0.85;
    const floorY = this.isSwimming ? WATER_LEVEL - 0.65 : groundY;
    const wasGrounded = this.onGround;
    this.playerY += this.playerVy * dt;

    if (this.playerY <= floorY) {
      if (!wasGrounded && this.playerVy < -5) {
        this.squashY = 0.8;
        this.sound.playLand();
      }
      this.playerY = floorY;
      this.playerVy = 0;
      this.onGround = true;
    } else {
      this.onGround = false;
    }

    // Sync cannon-es reference body
    this.physPlayerBody.position.set(this.playerX, this.playerY + 0.55, this.playerZ);

    // Distance-synced articulated walk/run animation + squash-stretch recovery
    this.squashY = THREE.MathUtils.damp(this.squashY, 1.0, 12, dt);
    const invSq = 1 / Math.sqrt(this.squashY);
    this.playerRig.body.scale.set(invSq, this.squashY, invSq);

    if (horizSpeed > 0.4 && this.onGround) {
      this.walkCycle += movedDist * 1.45;
      const swing = Math.sin(this.walkCycle) * clamp(horizSpeed / 10, 0.25, 0.95);
      this.playerRig.leftLeg.rotation.x = swing;
      this.playerRig.rightLeg.rotation.x = -swing;
      this.playerRig.leftArm.rotation.x = -swing * 0.85;
      this.playerRig.rightArm.rotation.x = swing * 0.85;
      this.playerRig.body.position.y = Math.abs(Math.cos(this.walkCycle)) * 0.08;
      // Forward sprint lean
      const targetLean = sprinting && horizSpeed > 9 ? -0.14 : -0.04;
      this.playerRig.body.rotation.x = THREE.MathUtils.damp(this.playerRig.body.rotation.x, targetLean, 9, dt);
      this.playerRig.headGroup.rotation.y = THREE.MathUtils.damp(this.playerRig.headGroup.rotation.y, 0, 8, dt);
      if (Math.floor(this.walkCycle / Math.PI) !== this.lastFootstepPhase) {
        this.lastFootstepPhase = Math.floor(this.walkCycle / Math.PI);
        this.sound.playFootstep(this.isSwimming);
      }
    } else if (!this.onGround) {
      // Airborne jump / fall pose
      this.playerRig.leftLeg.rotation.x = THREE.MathUtils.damp(this.playerRig.leftLeg.rotation.x, -0.35, 10, dt);
      this.playerRig.rightLeg.rotation.x = THREE.MathUtils.damp(this.playerRig.rightLeg.rotation.x, 0.45, 10, dt);
      this.playerRig.leftArm.rotation.x = THREE.MathUtils.damp(this.playerRig.leftArm.rotation.x, -0.75, 10, dt);
      this.playerRig.rightArm.rotation.x = THREE.MathUtils.damp(this.playerRig.rightArm.rotation.x, 0.35, 10, dt);
      this.playerRig.body.rotation.x = THREE.MathUtils.damp(this.playerRig.body.rotation.x, -0.08, 8, dt);
    } else {
      // Subtle idle breathing & calm head look sway
      const breath = Math.sin(this.elapsedTime * 2.1) * 0.025;
      this.playerRig.leftLeg.rotation.x = THREE.MathUtils.damp(this.playerRig.leftLeg.rotation.x, 0, 10, dt);
      this.playerRig.rightLeg.rotation.x = THREE.MathUtils.damp(this.playerRig.rightLeg.rotation.x, 0, 10, dt);
      this.playerRig.leftArm.rotation.x = THREE.MathUtils.damp(this.playerRig.leftArm.rotation.x, breath * 1.4, 8, dt);
      this.playerRig.rightArm.rotation.x = THREE.MathUtils.damp(this.playerRig.rightArm.rotation.x, -breath * 1.4, 8, dt);
      this.playerRig.body.position.y = THREE.MathUtils.damp(this.playerRig.body.position.y, breath, 8, dt);
      this.playerRig.body.rotation.x = THREE.MathUtils.damp(this.playerRig.body.rotation.x, 0, 8, dt);
      this.playerRig.headGroup.rotation.y = Math.sin(this.elapsedTime * 0.65) * 0.12;
    }

    this.playerRig.root.position.set(this.playerX, this.playerY, this.playerZ);
    this.playerRig.root.rotation.y = this.playerYaw;
    const showThird = this.save.settings.cameraMode === 'third';
    if (this.glbPlayerRig) {
      this.playerRig.root.visible = false;
      this.glbPlayerRig.root.visible = showThird;
      this.glbPlayerRig.root.position.set(this.playerX, this.playerY, this.playerZ);
      this.glbPlayerRig.root.rotation.y = this.playerYaw;
      if (horizSpeed > 9.5 && this.onGround) {
        setGlbPlayerAction(this.glbPlayerRig, 'run');
      } else if (horizSpeed > 0.45 && this.onGround) {
        setGlbPlayerAction(this.glbPlayerRig, 'walk');
      } else {
        setGlbPlayerAction(this.glbPlayerRig, 'idle');
      }
      this.glbPlayerRig.mixer.update(dt);
    } else {
      this.playerRig.root.visible = showThird;
    }

    this.sound.updateContinuous(false, 0, false, this.save.settings.weather === 'rainy');
  }

  private updateVehicle(dt: number): void {
    const cfg = VEHICLES[this.save.activeVehicle];

    if (this.justPressed.has('KeyE')) {
      this.inVehicle = false;
      this.playerX = this.vehX + Math.cos(this.vehYaw) * 2.8;
      this.playerZ = this.vehZ - Math.sin(this.vehYaw) * 2.8;
      this.playerY = getSurfaceHeight(this.playerX, this.playerZ);
      this.playerYaw = this.vehYaw;
      this.vehSpeed *= 0.25;
      if (this.glbPlayerRig) {
        this.glbPlayerRig.root.visible = true;
      } else {
        this.playerRig.root.visible = true;
      }
      this.sound.playDoorToggle();
      this.pushHud(true);
      return;
    }

    if (this.justPressed.has('KeyC')) {
      this.save.settings.cameraMode = this.save.settings.cameraMode === 'third' ? 'first' : 'third';
      this.callbacks.onSaveChange(structuredClone(this.save));
    }

    if (this.justPressed.has('KeyH')) this.sound.playHorn();
    if (this.justPressed.has('KeyR')) {
      // Recover vehicle upright onto nearest connected road node
      const nearest = findNearestRoadNode(this.vehX, this.vehZ);
      this.vehX = nearest.x;
      this.vehZ = nearest.z;
      this.vehY = nearest.y + 0.35;
      this.vehSpeed = 0;
      this.notify('Recovered', nearest.label || 'Back on road', 'vehicle');
    }

    const throttle = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
                     (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const steerInput = (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0) -
                       (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0);
    const handbrake = this.keys.has('Space');
    const boostHeld = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');

    this.isBoosting = boostHeld && throttle > 0 && this.vehBoost > 0.08;
    if (this.isBoosting) {
      this.vehBoost = Math.max(0, this.vehBoost - dt * 0.34);
    } else {
      this.vehBoost = Math.min(1, this.vehBoost + dt * 0.16);
    }

    const road = getRoadInfo(this.vehX, this.vehZ);
    const surfaceGrip = road.onRoad ? 1.0 : cfg.offroadGrip;
    const maxSpd = cfg.topSpeed * (this.isBoosting ? 1.28 : 1.0) * (road.onRoad ? 1.0 : 0.85);

    if (throttle > 0) {
      this.vehSpeed += cfg.acceleration * (this.isBoosting ? 1.55 : 1.0) * surfaceGrip * dt;
    } else if (throttle < 0) {
      if (this.vehSpeed > 1) {
        this.vehSpeed -= cfg.braking * dt;
      } else {
        this.vehSpeed -= cfg.acceleration * 0.55 * dt;
      }
    } else {
      this.vehSpeed *= Math.exp(-1.8 * dt);
    }

    if (handbrake) {
      this.vehSpeed *= Math.exp(-4.2 * dt);
    }
    this.vehSpeed = clamp(this.vehSpeed, -14, maxSpd);

    // Steering responds proportionally to speed
    const targetSteer = steerInput * 0.52;
    this.vehSteer = THREE.MathUtils.damp(this.vehSteer, targetSteer, 11, dt);
    const speedFactor = clamp(Math.abs(this.vehSpeed) / 9, 0, 1);
    const dirSign = this.vehSpeed >= -0.2 ? 1 : -1;
    const driftBoost = handbrake && Math.abs(this.vehSpeed) > 6 ? 1.38 : 1.0;
    this.vehYaw += steerInput * cfg.handling * speedFactor * dirSign * driftBoost * dt;

    // Move vehicle forward (-Z local direction)
    const fwdX = -Math.sin(this.vehYaw);
    const fwdZ = -Math.cos(this.vehYaw);
    const nx = this.vehX + fwdX * this.vehSpeed * dt;
    const nz = this.vehZ + fwdZ * this.vehSpeed * dt;

    const resolved = this.resolveCollisions(nx, nz, 1.55);
    if (resolved.hit && Math.abs(this.vehSpeed) > 4) {
      this.vehSpeed *= -0.32;
      this.camTrauma = Math.min(1, this.camTrauma + 0.35);
    }
    // Solid vehicle-to-NPC-car bounce collision
    let vx = resolved.x;
    let vz = resolved.z;
    for (const agent of this.trafficSystem.agents) {
      const dx = vx - agent.x;
      const dz = vz - agent.z;
      const minD = 3.2;
      const dSq = dx * dx + dz * dz;
      if (dSq < minD * minD && dSq > 0.0001) {
        const d = Math.sqrt(dSq);
        const push = minD - d;
        vx += (dx / d) * push;
        vz += (dz / d) * push;
        if (Math.abs(this.vehSpeed) > 3.5) {
          this.vehSpeed *= -0.25;
          this.camTrauma = Math.min(1, this.camTrauma + 0.28);
        }
      }
    }
    const moved = Math.hypot(vx - this.vehX, vz - this.vehZ);
    this.save.stats.distanceDriven += moved;
    this.vehX = vx;
    this.vehZ = vz;

    // Prevent driving deep underwater (drag + water recovery prompt)
    const surfY = getSurfaceHeight(this.vehX, this.vehZ);
    if (surfY < WATER_LEVEL - 0.55) {
      this.vehSpeed *= Math.exp(-4.5 * dt);
    }
    this.vehY = THREE.MathUtils.damp(this.vehY, Math.max(surfY, WATER_LEVEL - 0.35), 14, dt);

    // Subtle suspension pitch/roll + terrain slope alignment
    const hFront = getSurfaceHeight(this.vehX + fwdX * 1.8, this.vehZ + fwdZ * 1.8);
    const hBack = getSurfaceHeight(this.vehX - fwdX * 1.8, this.vehZ - fwdZ * 1.8);
    const slopePitch = Math.atan2(hFront - hBack, 3.6);
    const targetPitch = slopePitch - throttle * 0.035 + (handbrake ? 0.045 : 0);
    const targetRoll = -steerInput * clamp(Math.abs(this.vehSpeed) / cfg.topSpeed, 0, 1) * 0.08;
    this.vehPitch = THREE.MathUtils.damp(this.vehPitch, targetPitch, 9, dt);
    this.vehRoll = THREE.MathUtils.damp(this.vehRoll, targetRoll, 9, dt);

    // Wheel spin & steering visual
    this.vehWheelSpin -= (this.vehSpeed * dt) / 0.4;
    for (const w of this.vehicleRig.wheels) w.rotation.x = this.vehWheelSpin;
    for (const p of this.vehicleRig.frontWheelPivots) p.rotation.y = this.vehSteer;

    // Functioning LED brake lights (bright glow on braking/reversing/handbrake)
    const isBraking = throttle < 0 || handbrake;
    const targetBrakeGlow = isBraking ? 2.8 : 0.9;
    for (const tm of this.vehicleRig.taillightMats) {
      tm.emissiveIntensity = THREE.MathUtils.damp(tm.emissiveIntensity, targetBrakeGlow, 14, dt);
    }

    // Tire smoke on hard braking / drifting, plus exhaust boost & off-road dust
    const drifting = handbrake && Math.abs(this.vehSpeed) > 6;
    if (drifting || (isBraking && Math.abs(this.vehSpeed) > 10)) {
      this.emitParticle(
        this.vehX - fwdX * 1.45 + (Math.random() - 0.5) * 1.5,
        this.vehY + 0.25,
        this.vehZ - fwdZ * 1.45 + (Math.random() - 0.5) * 1.5,
        (Math.random() - 0.5) * 1.2,
        1.4 + Math.random() * 1.0,
        (Math.random() - 0.5) * 1.2,
        0.65,
        0.48,
        0xe2e8f0,
      );
    } else if (Math.abs(this.vehSpeed) > 10 && Math.random() < (this.isBoosting ? 0.85 : road.onRoad ? 0.15 : 0.55)) {
      this.emitParticle(
        this.vehX - fwdX * 2.3 + (Math.random() - 0.5) * 1.1,
        this.vehY + 0.35,
        this.vehZ - fwdZ * 2.3 + (Math.random() - 0.5) * 1.1,
        -fwdX * 2 + (Math.random() - 0.5),
        1.1 + Math.random() * 1.2,
        -fwdZ * 2 + (Math.random() - 0.5),
        this.isBoosting ? 0.45 : 0.55,
        0.38,
        this.isBoosting ? 0xf59e0b : road.onRoad ? 0xcbd5e1 : 0xb09b77,
      );
    }

    this.vehicleRig.root.position.set(this.vehX, this.vehY, this.vehZ);
    this.vehicleRig.root.rotation.set(this.vehPitch, this.vehYaw, this.vehRoll, 'YXZ');

    // Sync player position silently to vehicle
    this.playerX = this.vehX;
    this.playerY = this.vehY;
    this.playerZ = this.vehZ;
    this.playerYaw = this.vehYaw;
    this.playerRig.root.visible = false;
    if (this.glbPlayerRig) {
      this.glbPlayerRig.root.visible = false;
    }

    this.sound.updateContinuous(
      true,
      Math.abs(this.vehSpeed) / cfg.topSpeed,
      this.isBoosting,
      this.save.settings.weather === 'rainy',
    );
  }

  private updateGameplayChecks(dt: number): void {
    const px = this.inVehicle ? this.vehX : this.playerX;
    const pz = this.inVehicle ? this.vehZ : this.playerZ;
    let prompt: InteractionPrompt | null = null;

    // 1. Landmark discovery (automatic proximity)
    for (const lm of LANDMARKS) {
      if (this.save.discoveredLandmarks.includes(lm.id)) continue;
      if (Math.hypot(px - lm.x, pz - lm.z) < lm.radius) {
        this.save.discoveredLandmarks.push(lm.id);
        this.save.coins += lm.rewardCoins;
        this.save.totalCoinsEarned += lm.rewardCoins;
        this.save = addXp(this.save, lm.rewardXp).save;
        const beam = this.landmarkBeacons.get(lm.id);
        if (beam) (beam.material as THREE.MeshBasicMaterial).opacity = 0;
        this.notify(`Discovered: ${lm.name}`, `+${lm.rewardCoins} cr · +${lm.rewardXp} XP`, 'landmark');
        this.sound.playDiscovery();
        this.applyProgressionRewards();
      }
    }

    // 2. Collectibles (walk or drive through)
    for (const col of COLLECTIBLES) {
      const mesh = this.collectibleMeshes.get(col.id);
      if (!mesh || !mesh.visible) continue;
      mesh.rotation.y += dt * 1.8;
      mesh.position.y = getSurfaceHeight(col.x, col.z) + col.heightOffset + Math.sin(this.elapsedTime * 2.5 + col.x) * 0.25;
      if (Math.hypot(px - col.x, pz - col.z) < (this.inVehicle ? 5.2 : 3.4)) {
        mesh.visible = false;
        this.save.collectedIds.push(col.id);
        this.save.coins += col.rewardCoins;
        this.save.totalCoinsEarned += col.rewardCoins;
        this.save = addXp(this.save, col.rewardXp).save;
        this.emitBurst(col.x, mesh.position.y, col.z, 0x38bdf8, 18);
        this.notify(`Collected: ${col.title}`, `+${col.rewardCoins} cr · +${col.rewardXp} XP`, 'collect');
        this.sound.playPickup();
        this.applyProgressionRewards();
      }
    }

    // 3. Resources (proximity prompt [E] or auto-pickup on touch)
    for (const res of RESOURCE_NODES) {
      const mesh = this.resourceMeshes.get(res.id);
      if (!mesh || !mesh.visible) continue;
      const dist = Math.hypot(px - res.x, pz - res.z);
      if (dist < (this.inVehicle ? 4.8 : 2.6)) {
        this.harvestResource(res.id);
      } else if (!this.inVehicle && dist < 6.0 && !prompt) {
        prompt = { key: 'E', label: `Harvest ${res.label}`, sublabel: `+${res.value} cr` };
      }
    }

    // 4. Water recovery prompt when vehicle enters deep water
    if (this.inVehicle && !prompt && getSurfaceHeight(this.vehX, this.vehZ) < WATER_LEVEL - 0.55) {
      prompt = { key: 'R', label: 'Recover to Nearest Road', sublabel: 'Deep water' };
    }

    // 4b. Vehicle entry prompt when on foot
    if (!this.inVehicle && !prompt) {
      const dVeh = Math.hypot(px - this.vehX, pz - this.vehZ);
      if (dVeh < 5.5) {
        prompt = { key: 'E', label: `Drive ${VEHICLES[this.save.activeVehicle].name}`, sublabel: 'Enter vehicle' };
      }
    }

    // 5. Race start gates
    if (!this.activeRace) {
      for (const course of RACE_COURSES) {
        const ring = this.raceStartRings.get(course.id);
        if (ring) {
          ring.visible = true;
          ring.rotation.y += dt * 0.4;
        }
        const d = Math.hypot(px - course.startX, pz - course.startZ);
        if (d < 10.5 && !prompt) {
          prompt = { key: 'E', label: `Start Race: ${course.name}`, sublabel: `Par ${course.parTime}s` };
        }
      }
    } else if (this.activeCourseDef) {
      for (const ring of this.raceStartRings.values()) ring.visible = false;
      this.activeRace.elapsed += dt;
      const cp = this.activeCourseDef.checkpoints[this.activeRace.checkpointIndex];
      const cpY = getSurfaceHeight(cp.x, cp.z);
      this.activeCheckpointMesh.position.set(cp.x, cpY + 0.5, cp.z);
      this.activeCheckpointMesh.rotation.y += dt * 1.4;
      this.activeCheckpointMesh.visible = true;

      if (Math.hypot(px - cp.x, pz - cp.z) < cp.radius) {
        this.sound.playCheckpoint();
        this.emitBurst(cp.x, cpY + 4, cp.z, 0x22d3ee, 14);
        this.activeRace.checkpointIndex += 1;
        if (this.activeRace.checkpointIndex >= this.activeCourseDef.checkpoints.length) {
          this.finishRace();
        }
      }
    }

    if (this.raceFinish && this.raceFinishTimer > 0) {
      this.raceFinishTimer -= dt;
      if (this.raceFinishTimer <= 0) this.raceFinish = null;
    }

    // Clear waypoint when reached
    if (this.waypoint && Math.hypot(px - this.waypoint.x, pz - this.waypoint.z) < 12) {
      this.setWaypoint(null);
      this.notify('Waypoint Reached', 'Destination arrived', 'landmark');
    }

    this.currentPrompt = prompt;
  }

  private harvestResource(resId: string): void {
    const res = RESOURCE_NODES.find((r) => r.id === resId);
    if (!res || this.save.harvestedResourceIds.includes(resId)) return;
    const mesh = this.resourceMeshes.get(resId);
    if (mesh) mesh.visible = false;
    this.save.harvestedResourceIds.push(resId);
    this.save.inventory[res.kind] = (this.save.inventory[res.kind] || 0) + 1;
    this.save.stats.resourcesCollected += 1;
    this.save.coins += res.value;
    this.save.totalCoinsEarned += res.value;
    this.save = addXp(this.save, res.xp).save;
    this.emitBurst(res.x, getSurfaceHeight(res.x, res.z) + 1.2, res.z, 0xfbbf24, 14);
    this.notify(`Harvested: ${RESOURCE_META[res.kind].name}`, `+${res.value} cr`, 'collect');
    this.sound.playPickup();
    this.applyProgressionRewards();
  }

  private triggerInteraction(): void {
    const px = this.inVehicle ? this.vehX : this.playerX;
    const pz = this.inVehicle ? this.vehZ : this.playerZ;

    // Prioritize entering vehicle if near
    if (!this.inVehicle && Math.hypot(px - this.vehX, pz - this.vehZ) < 5.5) {
      this.inVehicle = true;
      this.camYaw = this.vehYaw;
      this.sound.playDoorToggle();
      this.pushHud(true);
      return;
    }

    // Race start?
    if (!this.activeRace) {
      for (const course of RACE_COURSES) {
        if (Math.hypot(px - course.startX, pz - course.startZ) < 10.5) {
          this.activeCourseDef = course;
          this.activeRace = {
            courseId: course.id,
            courseName: course.name,
            checkpointIndex: 0,
            totalCheckpoints: course.checkpoints.length,
            elapsed: 0,
            parTime: course.parTime,
          };
          this.raceFinish = null;
          this.sound.playCheckpoint();
          this.notify(`Race Started: ${course.name}`, 'Pass through glowing rings!', 'race');
          this.pushHud(true);
          return;
        }
      }
    }

    // Nearby resource
    for (const res of RESOURCE_NODES) {
      if (this.save.harvestedResourceIds.includes(res.id)) continue;
      if (Math.hypot(px - res.x, pz - res.z) < 6.0) {
        this.harvestResource(res.id);
        return;
      }
    }
  }

  private finishRace(): void {
    if (!this.activeRace || !this.activeCourseDef) return;
    const time = this.activeRace.elapsed;
    const course = this.activeCourseDef;
    const prevBest = this.save.completedRaces[course.id];
    const isNewBest = prevBest === undefined || time < prevBest;
    if (isNewBest) this.save.completedRaces[course.id] = time;

    const bonus = time <= course.parTime ? 100 : 0;
    const rewardCoins = course.rewardCoins + bonus;
    const rewardXp = course.rewardXp;
    this.save.coins += rewardCoins;
    this.save.totalCoinsEarned += rewardCoins;
    this.save = addXp(this.save, rewardXp).save;

    this.raceFinish = {
      courseName: course.name,
      time,
      parTime: course.parTime,
      isNewBest,
      rewardCoins,
      rewardXp,
    };
    this.raceFinishTimer = 6.5;
    this.activeRace = null;
    this.activeCourseDef = null;
    this.activeCheckpointMesh.visible = false;
    this.sound.playDiscovery();
    this.notify(`Finished: ${course.name}`, `${time.toFixed(1)}s · +${rewardCoins} cr`, 'race');
    this.applyProgressionRewards();
  }

  // ---- Camera ----

  private clampCameraDistToBuildings(
    originX: number,
    originZ: number,
    dirX: number,
    dirZ: number,
    maxDist: number,
  ): number {
    const pad = 0.85;
    let best = maxDist;
    for (let i = 0; i < this.boxColliders.length; i++) {
      const b = this.boxColliders[i];
      const minX = b.x - b.hx - pad;
      const maxX = b.x + b.hx + pad;
      const minZ = b.z - b.hz - pad;
      const maxZ = b.z + b.hz + pad;

      let tmin = 0;
      let tmax = best;

      if (Math.abs(dirX) < 1e-6) {
        if (originX < minX || originX > maxX) continue;
      } else {
        const inv = 1 / dirX;
        let t1 = (minX - originX) * inv;
        let t2 = (maxX - originX) * inv;
        if (t1 > t2) [t1, t2] = [t2, t1];
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) continue;
      }

      if (Math.abs(dirZ) < 1e-6) {
        if (originZ < minZ || originZ > maxZ) continue;
      } else {
        const inv = 1 / dirZ;
        let t1 = (minZ - originZ) * inv;
        let t2 = (maxZ - originZ) * inv;
        if (t1 > t2) [t1, t2] = [t2, t1];
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) continue;
      }

      if (tmin > 0 && tmin < best) {
        best = Math.max(1.8, tmin - 0.15);
      }
    }
    return best;
  }

  private updateCamera(dt: number): void {
    if (this.screen === 'title') {
      // Golden-hour sweeping drone arc framing the sunlit coastal boulevard, Ferrari, ornate skyline & bay
      const t = this.elapsedTime * 0.08;
      const sway = Math.sin(t) * 0.36;
      const baseAngle = 0.16 + sway;
      const r = 90;
      const tx = Math.sin(baseAngle) * r;
      const tz = Math.cos(baseAngle) * r + 8;
      const ty = 19 + Math.sin(t * 1.4) * 3.8;
      this.camera.position.set(tx, ty, tz);
      this.camera.lookAt(0, 9, 6);
      return;
    }

    const mode = this.save.settings.cameraMode;
    const speedRatio = this.inVehicle ? clamp(Math.abs(this.vehSpeed) / VEHICLES[this.save.activeVehicle].topSpeed, 0, 1.3) : 0;
    const targetFov = 62 + speedRatio * (this.isBoosting ? 18 : 11);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, dt);
    this.camera.updateProjectionMatrix();

    if (this.inVehicle) {
      // Follow car gently while letting manual mouse look override
      if (!this.isPointerLocked && !this.isMouseDragging && Math.abs(this.vehSpeed) > 1.5) {
        let diff = this.vehYaw - this.camYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.camYaw += diff * (1 - Math.exp(-4.4 * dt));
      }
      if (mode === 'first') {
        const fwdX = -Math.sin(this.vehYaw);
        const fwdZ = -Math.cos(this.vehYaw);
        this.camPos.set(this.vehX + fwdX * 0.15, this.vehY + 1.52, this.vehZ + fwdZ * 0.15);
        this.camLook.set(this.vehX + fwdX * 24, this.vehY + 1.3, this.vehZ + fwdZ * 24);
        this.camera.position.copy(this.camPos);
        this.camera.lookAt(this.camLook);
      } else {
        const dist = this.clampCameraDistToBuildings(
          this.vehX,
          this.vehZ,
          Math.sin(this.camYaw),
          Math.cos(this.camYaw),
          9.0 + speedRatio * 1.8,
        );
        const height = 3.5 + Math.sin(this.camPitch) * 3.6;
        const desiredX = this.vehX + Math.sin(this.camYaw) * dist;
        const desiredZ = this.vehZ + Math.cos(this.camYaw) * dist;
        const desiredY = Math.max(getSurfaceHeight(desiredX, desiredZ) + 1.4, this.vehY + height);
        const k = 1 - Math.exp(-9.5 * dt);
        this.camPos.lerp(_v1.set(desiredX, desiredY, desiredZ), k);
        this.camLook.lerp(_v2.set(this.vehX, this.vehY + 1.5, this.vehZ), 1 - Math.exp(-14 * dt));
        this.camera.position.copy(this.camPos);
        this.camera.lookAt(this.camLook);
      }
    } else if (mode === 'first') {
      const lookX = -Math.sin(this.camYaw) * Math.cos(this.camPitch);
      const lookY = -Math.sin(this.camPitch) * 0.85;
      const lookZ = -Math.cos(this.camYaw) * Math.cos(this.camPitch);
      this.camera.position.set(this.playerX, this.playerY + 1.65, this.playerZ);
      this.camera.lookAt(this.playerX + lookX * 12, this.playerY + 1.65 + lookY * 12, this.playerZ + lookZ * 12);
    } else {
      const horizFull = Math.cos(this.camPitch) * this.camDistance;
      const horiz = this.clampCameraDistToBuildings(
        this.playerX,
        this.playerZ,
        Math.sin(this.camYaw),
        Math.cos(this.camYaw),
        horizFull,
      );
      const desiredX = this.playerX + Math.sin(this.camYaw) * horiz;
      const desiredZ = this.playerZ + Math.cos(this.camYaw) * horiz;
      const desiredY = Math.max(
        getSurfaceHeight(desiredX, desiredZ) + 1.0,
        this.playerY + 2.0 + Math.sin(this.camPitch) * this.camDistance * 0.72,
      );
      const k = 1 - Math.exp(-10 * dt);
      this.camPos.lerp(_v1.set(desiredX, desiredY, desiredZ), k);
      this.camLook.lerp(_v2.set(this.playerX, this.playerY + 1.55, this.playerZ), 1 - Math.exp(-14 * dt));
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
    }

    // Decaying trauma shake on vehicle collision
    if (this.camTrauma > 0.001) {
      const shake = this.camTrauma * this.camTrauma;
      this.camera.position.x += (Math.random() - 0.5) * shake * 0.9;
      this.camera.position.y += (Math.random() - 0.5) * shake * 0.6;
      this.camTrauma = Math.max(0, this.camTrauma - dt * 1.9);
    }
  }

  // ---- Minimap Canvas Helper ----

  drawMinimap(ctx: CanvasRenderingContext2D, size: number): void {
    const cx = size / 2;
    const cy = size / 2;
    const range = 175; // world meters shown from center to edge
    const scale = cx / range;
    const px = this.inVehicle ? this.vehX : this.playerX;
    const pz = this.inVehicle ? this.vehZ : this.playerZ;

    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, cx - 1, 0, Math.PI * 2);
    ctx.clip();

    // Ocean backdrop
    ctx.fillStyle = '#0f3045';
    ctx.fillRect(0, 0, size, size);

    // Terrain elevation dots (fast sampled grid)
    const step = 12;
    for (let dx = -range; dx <= range; dx += step) {
      for (let dz = -range; dz <= range; dz += step) {
        const wx = px + dx;
        const wz = pz + dz;
        const h = getRawTerrainHeight(wx, wz);
        if (h < WATER_LEVEL) continue;
        const b = getBiome(wx, wz);
        if (b === 'city') ctx.fillStyle = '#475569';
        else if (b === 'beach') ctx.fillStyle = '#bfa678';
        else if (b === 'snow') ctx.fillStyle = '#cbd5e1';
        else if (b === 'mountain') ctx.fillStyle = '#646b68';
        else if (b === 'forest') ctx.fillStyle = '#2d5330';
        else ctx.fillStyle = '#426b38';
        ctx.fillRect(cx + dx * scale - step * scale * 0.55, cy + dz * scale - step * scale * 0.55, step * scale + 1.2, step * scale + 1.2);
      }
    }

    // Authoritative road network (bridges highlighted amber, regular roads slate)
    for (const seg of WORLD_SEGMENTS) {
      ctx.strokeStyle = seg.bridgeId ? '#f59e0b' : seg.tunnelId ? '#a78bfa' : '#94a3b8';
      ctx.lineWidth = seg.kind === 'highway' ? 3.2 : seg.bridgeId ? 3.6 : 2.2;
      ctx.beginPath();
      seg.samples.forEach((p, idx) => {
        const sx = cx + (p.x - px) * scale;
        const sy = cy + (p.z - pz) * scale;
        if (idx === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.stroke();
    }

    // Solaris Roundabout ring
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(cx - px * scale, cy - pz * scale, ((ROUNDABOUT_INNER_R + ROUNDABOUT_OUTER_R) * 0.5) * scale, 0, Math.PI * 2);
    ctx.stroke();

    // Zoned buildings
    ctx.fillStyle = '#334155';
    for (const b of BUILDING_ZONES) {
      ctx.fillRect(
        cx + (b.x - b.w * 0.5 - px) * scale,
        cy + (b.z - b.d * 0.5 - pz) * scale,
        Math.max(2, b.w * scale),
        Math.max(2, b.d * scale),
      );
    }

    // Active A* GPS route polyline
    const gps = this.getGpsRoute();
    if (gps && gps.points.length > 1) {
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      gps.points.forEach((p, idx) => {
        const sx = cx + (p.x - px) * scale;
        const sy = cy + (p.z - pz) * scale;
        if (idx === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.stroke();
    }

    // Landmarks
    for (const lm of LANDMARKS) {
      const mx = cx + (lm.x - px) * scale;
      const my = cy + (lm.z - pz) * scale;
      const found = this.save.discoveredLandmarks.includes(lm.id);
      ctx.fillStyle = found ? '#38bdf8' : '#f59e0b';
      ctx.beginPath();
      ctx.arc(mx, my, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Collectibles remaining
    ctx.fillStyle = '#7dd3fc';
    for (const col of COLLECTIBLES) {
      if (this.save.collectedIds.includes(col.id)) continue;
      ctx.fillRect(cx + (col.x - px) * scale - 2, cy + (col.z - pz) * scale - 2, 4, 4);
    }

    // Parked vehicle dot
    if (!this.inVehicle) {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(cx + (this.vehX - px) * scale, cy + (this.vehZ - pz) * scale, 3.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Active race checkpoint
    if (this.activeRace && this.activeCourseDef) {
      const cp = this.activeCourseDef.checkpoints[this.activeRace.checkpointIndex];
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx + (cp.x - px) * scale, cy + (cp.z - pz) * scale, 5.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Waypoint
    if (this.waypoint) {
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(cx + (this.waypoint.x - px) * scale, cy + (this.waypoint.z - pz) * scale, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player heading chevron at center
    ctx.translate(cx, cy);
    ctx.rotate(-this.playerYaw);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 5);
    ctx.lineTo(0, 2);
    ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // ---- Main Loop & Software-WebGL Pacing ----

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.isTimer = false;
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.isTimer = true;
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.isTimer = true;
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.isTimer = true;
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.isTimer = true;
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick(): void {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = Math.max(0.001, (now - this.lastTimestamp) / 1000);
    this.lastTimestamp = now;
    const dt = Math.min(rawDt, 0.05);
    this.elapsedTime += dt;

    // FPS counter smoothing
    this.fpsAccum += rawDt;
    this.fpsSamples += 1;
    if (this.fpsAccum >= 0.45) {
      this.currentFps = Math.round(this.fpsSamples / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsSamples = 0;
    }

    if (this.screen === 'playing' && !this.modalOpen) {
      this.physWorld.step(1 / 60, dt, 2);
      if (this.inVehicle) this.updateVehicle(dt);
      else this.updatePlayer(dt);
      this.updateGameplayChecks(dt);
      this.justPressed.clear();
    }

    if (this.screen !== 'paused') {
      this.updateAtmosphere(dt);
      this.updateNpcs(dt);
      this.updateParticles(dt);
      this.updateCamera(dt);
      if (this.screen === 'title' && this.glbPlayerRig) {
        setGlbPlayerAction(this.glbPlayerRig, 'idle');
        this.glbPlayerRig.mixer.update(dt);
      }
    }

    // Update waypoint crystal bob
    if (this.waypointMesh.visible) {
      this.waypointMesh.children[1].rotation.y += dt * 2.2;
    }

    // Render
    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    // Throttled HUD updates (<= 10 Hz)
    if (now - this.lastHudPush >= 100) {
      this.pushHud(false);
      this.lastHudPush = now;
    }

    // Periodic autosave (every 12s)
    if (this.screen === 'playing' && now - this.lastSavePush > 12000) {
      this.saveNow();
      this.lastSavePush = now;
    }

    this.scheduleNextFrame();
  }

  private pushHud(force: boolean): void {
    if (!force && this.disposed) return;
    const cfg = VEHICLES[this.save.activeVehicle];
    const absSpeed = Math.abs(this.vehSpeed);
    const speedKmh = Math.round(absSpeed * 3.8);
    const ratio = clamp(absSpeed / cfg.topSpeed, 0, 1);
    const gear = this.vehSpeed < -0.5 ? -1 : absSpeed < 1 ? 0 : Math.min(6, Math.floor(ratio * 5.8) + 1);
    const rpmRatio = gear <= 0 ? 0.14 : clamp((ratio * 6) % 1 * 0.72 + 0.28, 0.2, 1);
    const activeMission = getActiveMission(this.save);

    this.callbacks.onHudUpdate({
      screen: this.screen,
      fps: this.currentFps,
      x: Math.round(this.playerX),
      y: Math.round(this.playerY),
      z: Math.round(this.playerZ),
      yaw: this.playerYaw,
      biome: getBiome(this.playerX, this.playerZ),
      inVehicle: this.inVehicle,
      vehicleName: cfg.name,
      vehicleId: this.save.activeVehicle,
      speedKmh,
      rpmRatio,
      gear,
      boost: this.vehBoost,
      isBoosting: this.isBoosting,
      cameraMode: this.save.settings.cameraMode,
      timeOfDay: this.save.settings.timeOfDay,
      weather: this.save.settings.weather,
      coins: this.save.coins,
      xp: this.save.xp,
      xpForNext: xpForLevel(this.save.level),
      level: this.save.level,
      discoveredCount: this.save.discoveredLandmarks.length,
      totalLandmarks: LANDMARKS.length,
      collectedCount: this.save.collectedIds.length,
      totalCollectibles: COLLECTIBLES.length,
      activeMission: activeMission
        ? {
            id: activeMission.def.id,
            title: activeMission.def.title,
            description: activeMission.def.description,
            progress: activeMission.progress,
            target: activeMission.def.target,
            rewardCoins: activeMission.def.rewardCoins,
          }
        : null,
      prompt: this.currentPrompt,
      activeRace: this.activeRace ? { ...this.activeRace } : null,
      raceFinish: this.raceFinish ? { ...this.raceFinish } : null,
      waypoint: this.waypoint ? { ...this.waypoint } : null,
      isPointerLocked: this.isPointerLocked,
      isSwimming: this.isSwimming,
    });
  }

  dispose(): void {
    this.disposed = true;
    if (this.isTimer) window.clearTimeout(this.frameId);
    else cancelAnimationFrame(this.frameId);

    this.resizeObserver.disconnect();
    window.removeEventListener('resize', this.onResizeBound);
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('mousemove', this.onMouseMoveBound);
    this.renderer.domElement.removeEventListener('mousedown', this.onMouseDownBound);
    window.removeEventListener('mouseup', this.onMouseUpBound);
    this.renderer.domElement.removeEventListener('wheel', this.onWheelBound);
    document.removeEventListener('pointerlockchange', this.onPointerLockChangeBound);
    window.removeEventListener('blur', this.onBlurBound);
    document.removeEventListener('visibilitychange', this.onVisibilityBound);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLostBound);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestoredBound);

    this.glbPlayerRig?.dispose();
    this.assets?.dispose();
    this.sound.dispose();
    this.textures.dispose();
    this.renderer.dispose();
  }
}
