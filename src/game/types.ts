export type GameScreenState = 'title' | 'playing' | 'paused';
export type CameraMode = 'third' | 'first';
export type WeatherType = 'sunny' | 'rainy' | 'foggy';
export type GraphicsPreset = 'low' | 'medium' | 'high' | 'ultra';
export type BiomeType =
  | 'ocean'
  | 'lake'
  | 'river'
  | 'beach'
  | 'grassland'
  | 'forest'
  | 'city'
  | 'mountain'
  | 'snow';

export type VehicleId = 'apex_gt' | 'vanguard_suv' | 'solstice_ev';

export interface VehicleConfig {
  id: VehicleId;
  name: string;
  category: string;
  color: number;
  accentColor: number;
  topSpeed: number; // m/s
  acceleration: number; // m/s^2
  braking: number; // m/s^2
  handling: number; // steering rad/s factor
  offroadGrip: number; // 0..1
  price: number;
  description: string;
  bodyStyle: 'sports' | 'suv' | 'hyper';
}

export interface LandmarkDef {
  id: string;
  name: string;
  kind: 'city' | 'observatory' | 'lighthouse' | 'ruins' | 'waterfall' | 'tunnel' | 'bridge';
  x: number;
  z: number;
  radius: number;
  description: string;
  rewardCoins: number;
  rewardXp: number;
}

export type ResourceKind = 'quartz' | 'timber' | 'solar_shard' | 'relic_core';

export interface ResourceDef {
  id: string;
  kind: ResourceKind;
  label: string;
  x: number;
  z: number;
  value: number;
  xp: number;
}

export interface CollectibleDef {
  id: string;
  title: string;
  x: number;
  z: number;
  heightOffset: number;
  rewardCoins: number;
  rewardXp: number;
}

export interface RaceCheckpoint {
  x: number;
  z: number;
  radius: number;
}

export interface RaceCourseDef {
  id: string;
  name: string;
  description: string;
  startX: number;
  startZ: number;
  rewardCoins: number;
  rewardXp: number;
  parTime: number; // seconds
  checkpoints: RaceCheckpoint[];
}

export interface MissionDef {
  id: string;
  title: string;
  description: string;
  type: 'discover' | 'collect' | 'resource' | 'race' | 'drive_distance';
  target: number;
  rewardCoins: number;
  rewardXp: number;
}

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  metric: 'landmarks' | 'collectibles' | 'resources' | 'races' | 'distance_driven' | 'vehicles_owned' | 'coins_earned';
  target: number;
}

export interface InventoryItem {
  id: ResourceKind | 'star_relic';
  name: string;
  count: number;
  unitValue: number;
}

export interface GraphicsSettings {
  preset: GraphicsPreset;
  bloom: boolean;
  motionBlur: boolean;
  showFps: boolean;
}

export interface GameSettings {
  graphics: GraphicsSettings;
  weather: WeatherType;
  timeOfDay: number; // 0..24 hours
  autoCycleTime: boolean;
  cameraMode: CameraMode;
  mouseSensitivity: number; // 0.3..2.0
  masterVolume: number; // 0..1
  muted: boolean;
}

export interface SaveData {
  version: number;
  coins: number;
  totalCoinsEarned: number;
  xp: number;
  level: number;
  discoveredLandmarks: string[];
  collectedIds: string[];
  harvestedResourceIds: string[];
  ownedVehicles: VehicleId[];
  activeVehicle: VehicleId;
  completedRaces: Record<string, number>; // raceId -> best time in seconds
  completedMissions: string[];
  unlockedAchievements: string[];
  inventory: Record<string, number>;
  stats: {
    distanceWalked: number;
    distanceDriven: number;
    resourcesCollected: number;
    jumps: number;
  };
  playerPos: { x: number; z: number; yaw: number };
  settings: GameSettings;
}

export interface HudNotification {
  id: number;
  title: string;
  subtitle: string;
  kind: 'landmark' | 'mission' | 'achievement' | 'collect' | 'race' | 'vehicle';
}

export interface ActiveRaceState {
  courseId: string;
  courseName: string;
  checkpointIndex: number;
  totalCheckpoints: number;
  elapsed: number;
  parTime: number;
}

export interface RaceFinishSummary {
  courseName: string;
  time: number;
  parTime: number;
  isNewBest: boolean;
  rewardCoins: number;
  rewardXp: number;
}

export interface InteractionPrompt {
  key: string;
  label: string;
  sublabel?: string;
}

export interface MinimapEntity {
  x: number;
  z: number;
  kind: 'landmark' | 'discovered' | 'collectible' | 'resource' | 'vehicle' | 'race' | 'npc_car' | 'waypoint';
  label?: string;
}

export interface HudSnapshot {
  screen: GameScreenState;
  fps: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  biome: BiomeType;
  inVehicle: boolean;
  vehicleName: string;
  vehicleId: VehicleId;
  speedKmh: number;
  rpmRatio: number; // 0..1
  gear: number; // -1..6
  boost: number; // 0..1
  isBoosting: boolean;
  cameraMode: CameraMode;
  timeOfDay: number;
  weather: WeatherType;
  coins: number;
  xp: number;
  xpForNext: number;
  level: number;
  discoveredCount: number;
  totalLandmarks: number;
  collectedCount: number;
  totalCollectibles: number;
  activeMission: {
    id: string;
    title: string;
    description: string;
    progress: number;
    target: number;
    rewardCoins: number;
  } | null;
  prompt: InteractionPrompt | null;
  activeRace: ActiveRaceState | null;
  raceFinish: RaceFinishSummary | null;
  waypoint: { x: number; z: number } | null;
  isPointerLocked: boolean;
  isSwimming: boolean;
}

export interface GraphicsProfile {
  label: string;
  pixelRatioCap: number;
  shadowMapSize: number;
  shadowsEnabled: boolean;
  drawDistance: number;
  fogScale: number;
  treeDensity: number;
  grassCount: number;
  rainCount: number;
  cloudLayers: number;
  enableBloom: boolean;
}
