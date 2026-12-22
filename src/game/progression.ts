import type {
  AchievementDef,
  GameSettings,
  MissionDef,
  ResourceKind,
  SaveData,
  VehicleConfig,
  VehicleId,
} from './types';
import { LANDMARKS, COLLECTIBLES, SPAWN_POINT } from './worldMath';

export const SAVE_STORAGE_KEY = 'terraverse_save_v1';
export const SAVE_VERSION = 1;

export const VEHICLES: Record<VehicleId, VehicleConfig> = {
  apex_gt: {
    id: 'apex_gt',
    name: 'Apex GT',
    category: 'Sports Coupe',
    color: 0xe63946,
    accentColor: 0xf4a261,
    topSpeed: 42, // ~151 km/h display scale
    acceleration: 24,
    braking: 34,
    handling: 2.35,
    offroadGrip: 0.72,
    price: 0,
    description: 'Razor-sharp coastal grand tourer balanced for highways and city sweeps.',
    bodyStyle: 'sports',
  },
  vanguard_suv: {
    id: 'vanguard_suv',
    name: 'Vanguard 4x4',
    category: 'All-Terrain SUV',
    color: 0x2a6f68,
    accentColor: 0xe9c46a,
    topSpeed: 33,
    acceleration: 19,
    braking: 28,
    handling: 1.95,
    offroadGrip: 0.98,
    price: 350,
    description: 'Heavy-duty expedition rig built to conquer alpine passes and riverbanks.',
    bodyStyle: 'suv',
  },
  solstice_ev: {
    id: 'solstice_ev',
    name: 'Solstice EV',
    category: 'Electric Hyper-Coupe',
    color: 0x2563eb,
    accentColor: 0x38bdf8,
    topSpeed: 54,
    acceleration: 34,
    braking: 42,
    handling: 2.65,
    offroadGrip: 0.82,
    price: 850,
    description: 'Instant-torque aero prototype capable of shattering every island time trial.',
    bodyStyle: 'hyper',
  },
};

export const RESOURCE_META: Record<ResourceKind, { name: string; unitValue: number }> = {
  quartz: { name: 'Azure Quartz', unitValue: 35 },
  timber: { name: 'Cedar Timber', unitValue: 30 },
  solar_shard: { name: 'Solar Shard', unitValue: 45 },
  relic_core: { name: 'Relic Core', unitValue: 90 },
};

export const MISSIONS: MissionDef[] = [
  {
    id: 'm_discover_first',
    title: 'First Horizons',
    description: 'Discover 2 landmarks across TerraVerse.',
    type: 'discover',
    target: 2,
    rewardCoins: 150,
    rewardXp: 120,
  },
  {
    id: 'm_harvest_starter',
    title: 'Field Survey',
    description: 'Collect 3 natural resource nodes (quartz, timber, or shards).',
    type: 'resource',
    target: 3,
    rewardCoins: 180,
    rewardXp: 140,
  },
  {
    id: 'm_collect_beacons',
    title: 'Echo Hunter',
    description: 'Recover 4 hidden crystal collectibles.',
    type: 'collect',
    target: 4,
    rewardCoins: 260,
    rewardXp: 200,
  },
  {
    id: 'm_drive_cruise',
    title: 'Island Touring',
    description: 'Drive 800 meters across roads and bridges.',
    type: 'drive_distance',
    target: 800,
    rewardCoins: 240,
    rewardXp: 180,
  },
  {
    id: 'm_win_race',
    title: 'Time Trial Challenger',
    description: 'Complete any exploration race course.',
    type: 'race',
    target: 1,
    rewardCoins: 300,
    rewardXp: 250,
  },
  {
    id: 'm_discover_all',
    title: 'Cartographer Master',
    description: `Discover all ${LANDMARKS.length} island landmarks.`,
    type: 'discover',
    target: LANDMARKS.length,
    rewardCoins: 500,
    rewardXp: 400,
  },
  {
    id: 'm_collect_all',
    title: 'Keeper of Relics',
    description: `Recover all ${COLLECTIBLES.length} hidden collectibles.`,
    type: 'collect',
    target: COLLECTIBLES.length,
    rewardCoins: 600,
    rewardXp: 500,
  },
];

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'a_first_landmark',
    title: 'Trailblazer',
    description: 'Discover your first landmark.',
    metric: 'landmarks',
    target: 1,
  },
  {
    id: 'a_world_explorer',
    title: 'Atlas Completed',
    description: `Discover all ${LANDMARKS.length} landmarks.`,
    metric: 'landmarks',
    target: LANDMARKS.length,
  },
  {
    id: 'a_harvester',
    title: 'Resourceful',
    description: 'Harvest 5 resource nodes.',
    metric: 'resources',
    target: 5,
  },
  {
    id: 'a_relic_finder',
    title: 'Shard Seeker',
    description: 'Collect 5 hidden collectibles.',
    metric: 'collectibles',
    target: 5,
  },
  {
    id: 'a_racer',
    title: 'Checkered Flag',
    description: 'Finish an island time trial.',
    metric: 'races',
    target: 1,
  },
  {
    id: 'a_roadtrip',
    title: 'Open Road',
    description: 'Drive 1,500 meters in any vehicle.',
    metric: 'distance_driven',
    target: 1500,
  },
  {
    id: 'a_collector',
    title: 'Garage Builder',
    description: 'Own 2 or more vehicles.',
    metric: 'vehicles_owned',
    target: 2,
  },
  {
    id: 'a_tycoon',
    title: 'Island Patron',
    description: 'Earn 1,500 total credits.',
    metric: 'coins_earned',
    target: 1500,
  },
];

export const DEFAULT_SETTINGS: GameSettings = {
  graphics: {
    preset: 'high',
    bloom: true,
    motionBlur: true,
    showFps: true,
  },
  weather: 'sunny',
  timeOfDay: 10.2, // Bright crisp morning light showcasing city & peaks
  autoCycleTime: true,
  cameraMode: 'third',
  mouseSensitivity: 1.0,
  masterVolume: 0.55,
  muted: false,
};

export function createDefaultSave(existingSettings?: GameSettings): SaveData {
  return {
    version: SAVE_VERSION,
    coins: 200,
    totalCoinsEarned: 200,
    xp: 0,
    level: 1,
    discoveredLandmarks: [],
    collectedIds: [],
    harvestedResourceIds: [],
    ownedVehicles: ['apex_gt'],
    activeVehicle: 'apex_gt',
    completedRaces: {},
    completedMissions: [],
    unlockedAchievements: [],
    inventory: {
      quartz: 0,
      timber: 0,
      solar_shard: 0,
      relic_core: 0,
    },
    stats: {
      distanceWalked: 0,
      distanceDriven: 0,
      resourcesCollected: 0,
      jumps: 0,
    },
    playerPos: { x: SPAWN_POINT.x, z: SPAWN_POINT.z, yaw: SPAWN_POINT.yaw },
    settings: existingSettings ? structuredClone(existingSettings) : structuredClone(DEFAULT_SETTINGS),
  };
}

export function xpForLevel(level: number): number {
  return Math.round(150 + (level - 1) * 90);
}

export function addXp(save: SaveData, amount: number): { save: SaveData; leveledUp: boolean } {
  let xp = save.xp + Math.max(0, Math.round(amount));
  let level = save.level;
  let leveledUp = false;

  while (xp >= xpForLevel(level)) {
    xp -= xpForLevel(level);
    level += 1;
    leveledUp = true;
  }

  return {
    save: { ...save, xp, level },
    leveledUp,
  };
}

export function getMissionProgress(save: SaveData, mission: MissionDef): number {
  switch (mission.type) {
    case 'discover':
      return save.discoveredLandmarks.length;
    case 'collect':
      return save.collectedIds.length;
    case 'resource':
      return save.stats.resourcesCollected;
    case 'race':
      return Object.keys(save.completedRaces).length;
    case 'drive_distance':
      return Math.floor(save.stats.distanceDriven);
  }
}

export function evaluateMissionsAndAchievements(save: SaveData): {
  save: SaveData;
  newlyCompletedMissions: MissionDef[];
  newlyUnlockedAchievements: AchievementDef[];
} {
  let next: SaveData = {
    ...save,
    completedMissions: [...save.completedMissions],
    unlockedAchievements: [...save.unlockedAchievements],
  };

  const newlyCompletedMissions: MissionDef[] = [];
  for (const m of MISSIONS) {
    if (next.completedMissions.includes(m.id)) continue;
    if (getMissionProgress(next, m) >= m.target) {
      next.completedMissions.push(m.id);
      next.coins += m.rewardCoins;
      next.totalCoinsEarned += m.rewardCoins;
      next = addXp(next, m.rewardXp).save;
      newlyCompletedMissions.push(m);
    }
  }

  const newlyUnlockedAchievements: AchievementDef[] = [];
  for (const a of ACHIEVEMENTS) {
    if (next.unlockedAchievements.includes(a.id)) continue;
    let value = 0;
    switch (a.metric) {
      case 'landmarks':
        value = next.discoveredLandmarks.length;
        break;
      case 'collectibles':
        value = next.collectedIds.length;
        break;
      case 'resources':
        value = next.stats.resourcesCollected;
        break;
      case 'races':
        value = Object.keys(next.completedRaces).length;
        break;
      case 'distance_driven':
        value = next.stats.distanceDriven;
        break;
      case 'vehicles_owned':
        value = next.ownedVehicles.length;
        break;
      case 'coins_earned':
        value = next.totalCoinsEarned;
        break;
    }
    if (value >= a.target) {
      next.unlockedAchievements.push(a.id);
      newlyUnlockedAchievements.push(a);
    }
  }

  return { save: next, newlyCompletedMissions, newlyUnlockedAchievements };
}

export function getActiveMission(save: SaveData): {
  def: MissionDef;
  progress: number;
} | null {
  for (const m of MISSIONS) {
    if (!save.completedMissions.includes(m.id)) {
      return { def: m, progress: Math.min(m.target, getMissionProgress(save, m)) };
    }
  }
  return null;
}

export function purchaseVehicle(save: SaveData, vehicleId: VehicleId): {
  ok: boolean;
  save: SaveData;
  reason?: string;
} {
  const cfg = VEHICLES[vehicleId];
  if (!cfg) return { ok: false, save, reason: 'Unknown vehicle.' };
  if (save.ownedVehicles.includes(vehicleId)) {
    return { ok: true, save: { ...save, activeVehicle: vehicleId } };
  }
  if (save.coins < cfg.price) {
    return { ok: false, save, reason: `Need ${cfg.price - save.coins} more credits.` };
  }
  const updated: SaveData = {
    ...save,
    coins: save.coins - cfg.price,
    ownedVehicles: [...save.ownedVehicles, vehicleId],
    activeVehicle: vehicleId,
  };
  const evaluated = evaluateMissionsAndAchievements(updated);
  return { ok: true, save: evaluated.save };
}

export function hasSavedGame(): boolean {
  try {
    return Boolean(localStorage.getItem(SAVE_STORAGE_KEY));
  } catch {
    return false;
  }
}

export function loadSaveData(): SaveData | null {
  try {
    const raw = localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    if (!parsed || typeof parsed !== 'object') return null;

    const base = createDefaultSave();
    return {
      ...base,
      ...parsed,
      inventory: { ...base.inventory, ...(parsed.inventory ?? {}) },
      stats: { ...base.stats, ...(parsed.stats ?? {}) },
      playerPos: parsed.playerPos ?? base.playerPos,
      completedRaces: parsed.completedRaces ?? {},
      settings: {
        ...base.settings,
        ...(parsed.settings ?? {}),
        graphics: {
          ...base.settings.graphics,
          ...(parsed.settings?.graphics ?? {}),
        },
      },
    };
  } catch {
    return null;
  }
}

export function persistSaveData(save: SaveData): void {
  try {
    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(save));
  } catch {
    // Ignore storage quota or private-mode errors gracefully
  }
}

export function clearSaveData(): void {
  try {
    localStorage.removeItem(SAVE_STORAGE_KEY);
  } catch {
    // Ignore
  }
}
