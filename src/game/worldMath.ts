import { fbm2D } from './noise';
import type {
  BiomeType,
  CollectibleDef,
  LandmarkDef,
  RaceCourseDef,
  ResourceDef,
} from './types';
import {
  BUILDING_ZONES,
  CITY_CENTER,
  CITY_RADIUS,
  LAKE_CENTER,
  LAKE_RADIUS,
  RING_ROAD_RADIUS,
  ROUNDABOUT_DECK_Y,
  ROUNDABOUT_INNER_R,
  ROUNDABOUT_LANE_R,
  ROUNDABOUT_OUTER_R,
  SEA_LEVEL,
  SPAWN_POINT,
  TERRAIN_EXTENT,
  WORLD_BRIDGES,
  WORLD_DISTRICTS,
  WORLD_HALF_SIZE,
  WORLD_NODES,
  WORLD_SEGMENTS,
  WORLD_TUNNELS,
  findNearestRoadNode,
  findRoadRoute,
  getAuthoritativeSurfaceHeight,
  getBaseTerrainHeight,
  getGradedTerrainHeight,
  getGuardrailColliders,
  getRiverCenterX,
  getRiverHalfWidth,
  sampleRoadNetwork,
  validateWorldPlan,
  type BridgeDef,
  type BuildingLot,
  type DistrictDef,
  type GuardrailCollider,
  type RoadNode,
  type RoadQueryResult,
  type RoadSegmentDef,
  type TunnelDef,
  type ValidationReport,
  type Vec2,
} from './worldPlan';

export {
  BUILDING_ZONES,
  CITY_CENTER,
  CITY_RADIUS,
  LAKE_CENTER,
  LAKE_RADIUS,
  RING_ROAD_RADIUS,
  ROUNDABOUT_DECK_Y,
  ROUNDABOUT_INNER_R,
  ROUNDABOUT_LANE_R,
  ROUNDABOUT_OUTER_R,
  SEA_LEVEL,
  SPAWN_POINT,
  TERRAIN_EXTENT,
  WORLD_BRIDGES,
  WORLD_DISTRICTS,
  WORLD_HALF_SIZE,
  WORLD_NODES,
  WORLD_SEGMENTS,
  WORLD_TUNNELS,
  findNearestRoadNode,
  findRoadRoute,
  getAuthoritativeSurfaceHeight,
  getBaseTerrainHeight,
  getGradedTerrainHeight,
  getGuardrailColliders,
  getRiverCenterX,
  getRiverHalfWidth,
  sampleRoadNetwork,
  validateWorldPlan,
  type BridgeDef,
  type BuildingLot,
  type DistrictDef,
  type GuardrailCollider,
  type RoadNode,
  type RoadQueryResult,
  type RoadSegmentDef,
  type TunnelDef,
  type ValidationReport,
  type Vec2,
};

export const WATER_LEVEL = SEA_LEVEL;
export const ROAD_WIDTH = 13;

export interface RoadInfo {
  distance: number;
  onRoad: boolean;
  onShoulder: boolean;
  onSidewalk: boolean;
  onRoundabout: boolean;
  onBridge: boolean;
  inTunnel: boolean;
  deckHeight: number;
  width: number;
  roadId: string;
}

export function isInsideCity(x: number, z: number): boolean {
  return Math.hypot(x - CITY_CENTER.x, z - CITY_CENTER.z) < CITY_RADIUS;
}

export function getRawTerrainHeight(x: number, z: number): number {
  return getBaseTerrainHeight(x, z);
}

export function getRoadInfo(x: number, z: number): RoadInfo {
  const q = sampleRoadNetwork(x, z);
  return {
    distance: q.distance,
    onRoad: q.onRoad,
    onShoulder: q.onShoulder,
    onSidewalk: q.onSidewalk,
    onRoundabout: q.onRoundabout,
    onBridge: q.onBridge,
    inTunnel: q.inTunnel,
    deckHeight: q.deckHeight,
    width: q.width,
    roadId: q.roadId,
  };
}

export function getTerrainHeight(x: number, z: number): number {
  return getGradedTerrainHeight(x, z);
}

export function getSurfaceHeight(x: number, z: number): number {
  return getAuthoritativeSurfaceHeight(x, z);
}

export function getCityBuildingLots(): BuildingLot[] {
  return BUILDING_ZONES;
}

export function getBiome(x: number, z: number): BiomeType {
  const raw = getBaseTerrainHeight(x, z);
  const distFromCenter = Math.hypot(x, z);
  if (distFromCenter < CITY_RADIUS - 8) return 'city';

  const lakeDist = Math.hypot(x - LAKE_CENTER.x, z - LAKE_CENTER.z);
  if (lakeDist < LAKE_RADIUS - 6 && raw < WATER_LEVEL + 0.1) return 'lake';

  const riverX = getRiverCenterX(z);
  if (z > -180 && Math.abs(x - riverX) < getRiverHalfWidth(z) - 2 && raw < WATER_LEVEL + 0.1) {
    return 'river';
  }

  if (raw < WATER_LEVEL + 0.05) return 'ocean';
  if (raw < 2.2) return 'beach';
  if (raw > 44) return 'snow';
  if (raw > 21) return 'mountain';

  const moisture = fbm2D(x * 0.009 + 11.4, z * 0.009 - 7.1, 3, 2.0, 0.5, 909);
  if (moisture > 0.08) return 'forest';
  return 'grassland';
}

const arcBridge = WORLD_BRIDGES.find((b) => b.id === 'arcadia_suspension')!;
const arcMidX = (arcBridge.startX + arcBridge.endX) * 0.5;
const arcMidZ = (arcBridge.startZ + arcBridge.endZ) * 0.5;
const northTun = WORLD_TUNNELS[0];

export const LANDMARKS: LandmarkDef[] = [
  {
    id: 'solaris_plaza',
    name: 'Solaris City Plaza',
    kind: 'city',
    x: 0,
    z: 0,
    radius: 30,
    description: 'Central Solaris Roundabout monument in the heart of TerraVerse.',
    rewardCoins: 100,
    rewardXp: 80,
  },
  {
    id: 'grand_river_bridge',
    name: 'Arcadia Suspension Bridge',
    kind: 'bridge',
    x: arcMidX,
    z: arcMidZ,
    radius: 26,
    description: 'Twin-pylon suspension bridge spanning the eastern river.',
    rewardCoins: 120,
    rewardXp: 90,
  },
  {
    id: 'alpine_observatory',
    name: 'Summit Observatory',
    kind: 'observatory',
    x: -212,
    z: -195,
    radius: 26,
    description: 'High-altitude sky dome overlooking the entire archipelago.',
    rewardCoins: 250,
    rewardXp: 180,
  },
  {
    id: 'ridge_tunnel',
    name: 'Northridge Tunnel',
    kind: 'tunnel',
    x: northTun.centerX,
    z: northTun.centerZ,
    radius: 24,
    description: 'Vaulted highway passage bored beneath the northwest ridge.',
    rewardCoins: 140,
    rewardXp: 110,
  },
  {
    id: 'cape_lighthouse',
    name: 'Westwind Lighthouse',
    kind: 'lighthouse',
    x: -175,
    z: 235,
    radius: 25,
    description: 'Coastal beacon guiding ships past the rocky southwest cape.',
    rewardCoins: 180,
    rewardXp: 140,
  },
  {
    id: 'sunken_ruins',
    name: 'Verdant Monoliths',
    kind: 'ruins',
    x: -226,
    z: 55,
    radius: 26,
    description: 'Ancient stone ring set atop the western highland terrace.',
    rewardCoins: 220,
    rewardXp: 170,
  },
  {
    id: 'emerald_basin',
    name: 'Emerald Lake Overlook',
    kind: 'waterfall',
    x: 245,
    z: -145,
    radius: 26,
    description: 'Mirror-calm alpine lake fed by northern mountain streams.',
    rewardCoins: 190,
    rewardXp: 150,
  },
];

export const COLLECTIBLES: CollectibleDef[] = [
  { id: 'c_plaza', title: 'City Dawn Beacon', x: 18, z: 46, heightOffset: 1.6, rewardCoins: 75, rewardXp: 60 },
  { id: 'c_bridge', title: 'Bridge Spire Shard', x: arcMidX, z: arcMidZ, heightOffset: 1.8, rewardCoins: 100, rewardXp: 75 },
  { id: 'c_park', title: 'Fountain Echo', x: -20, z: 22, heightOffset: 1.5, rewardCoins: 75, rewardXp: 60 },
  { id: 'c_west_ruins', title: 'Ancient Astral Seal', x: -226, z: 55, heightOffset: 1.8, rewardCoins: 150, rewardXp: 110 },
  { id: 'c_lighthouse', title: 'Beacon Prism', x: -175, z: 226, heightOffset: 1.8, rewardCoins: 120, rewardXp: 90 },
  { id: 'c_lake_dock', title: 'Lagoon Crystal', x: 144, z: -135, heightOffset: 1.6, rewardCoins: 125, rewardXp: 95 },
  { id: 'c_alpine_peak', title: 'Zenith Star Relic', x: -212, z: -206, heightOffset: 2.0, rewardCoins: 200, rewardXp: 150 },
  { id: 'c_south_beach', title: 'Tide Pearl', x: 18, z: 242, heightOffset: 1.5, rewardCoins: 90, rewardXp: 70 },
  { id: 'c_east_ridge', title: 'Pinecrest Amber', x: 220, z: 0, heightOffset: 1.7, rewardCoins: 130, rewardXp: 100 },
  { id: 'c_north_valley', title: 'Glacier Core', x: 0, z: -215, heightOffset: 1.7, rewardCoins: 140, rewardXp: 105 },
];

export const RESOURCE_NODES: ResourceDef[] = [
  { id: 'r_q1', kind: 'quartz', label: 'Azure Quartz', x: 24, z: 88, value: 35, xp: 25 },
  { id: 'r_t1', kind: 'timber', label: 'Cedar Timber', x: -46, z: 102, value: 30, xp: 20 },
  { id: 'r_s1', kind: 'solar_shard', label: 'Solar Shard', x: 76, z: 46, value: 45, xp: 30 },
  { id: 'r_q2', kind: 'quartz', label: 'Alpine Quartz', x: -158, z: -120, value: 50, xp: 35 },
  { id: 'r_t2', kind: 'timber', label: 'Redwood Timber', x: -168, z: 14, value: 35, xp: 25 },
  { id: 'r_c1', kind: 'relic_core', label: 'Relic Core', x: -218, z: 68, value: 90, xp: 65 },
  { id: 'r_s2', kind: 'solar_shard', label: 'Shore Solar Shard', x: -158, z: 210, value: 50, xp: 35 },
  { id: 'r_q3', kind: 'quartz', label: 'Riverbank Quartz', x: 196, z: 54, value: 40, xp: 25 },
  { id: 'r_t3', kind: 'timber', label: 'Highland Timber', x: 216, z: -56, value: 35, xp: 25 },
  { id: 'r_c2', kind: 'relic_core', label: 'Summit Core', x: -194, z: -182, value: 95, xp: 70 },
  { id: 'r_s3', kind: 'solar_shard', label: 'Lake Solar Shard', x: 232, z: -152, value: 55, xp: 40 },
  { id: 'r_q4', kind: 'quartz', label: 'North Quartz', x: 46, z: -175, value: 45, xp: 30 },
];

// Build authoritative Ring Highway checkpoints straight from connected graph segments
function buildGraphRingCheckpoints(): { x: number; z: number; radius: number }[] {
  const orderedSegIds = [
    'ring_se_to_s',
    'bridge_ring_se',
    'ring_east_to_se',
    'ring_ne_to_east',
    'bridge_ring_ne',
    'ring_n_to_ne',
    'ring_tun_to_n',
    'tunnel_northridge',
    'ring_nw_to_tun',
    'ring_w_to_nw',
    'ring_sw_to_w',
    'ring_s_to_sw',
  ];
  const pts: { x: number; z: number; radius: number }[] = [];
  for (const id of orderedSegIds) {
    const seg = WORLD_SEGMENTS.find((s) => s.id === id);
    if (!seg) continue;
    const mid = seg.samples[Math.floor(seg.samples.length / 2)];
    pts.push({ x: mid.x, z: mid.z, radius: 14 });
  }
  return pts;
}

export const RACE_COURSES: RaceCourseDef[] = [
  {
    id: 'ring_grand_prix',
    name: 'Ring Highway Grand Prix',
    description: 'Full high-speed loop across both river viaducts, East Bank highway, and Northridge Tunnel.',
    startX: 0,
    startZ: RING_ROAD_RADIUS,
    rewardCoins: 350,
    rewardXp: 240,
    parTime: 52,
    checkpoints: buildGraphRingCheckpoints(),
  },
  {
    id: 'bridge_sprint',
    name: 'Bridge to Cape Sprint',
    description: 'Dash west across Arcadia Suspension Bridge around Solaris Roundabout and out to Westwind Lighthouse.',
    startX: 204,
    startZ: 0,
    rewardCoins: 240,
    rewardXp: 170,
    parTime: 36,
    checkpoints: [
      { x: 164, z: 0, radius: 14 },
      { x: arcMidX, z: 0, radius: 13 },
      { x: 64, z: 0, radius: 13 },
      { x: 18, z: 0, radius: 14 },
      { x: 0, z: 48, radius: 14 },
      { x: 0, z: 135, radius: 14 },
      { x: -83, z: 106, radius: 15 },
      { x: -175, z: 226, radius: 16 },
    ],
  },
];
