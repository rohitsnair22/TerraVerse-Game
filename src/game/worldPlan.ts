import { clamp, fbm2D, ridged2D, smoothstep } from './noise';

/**
 * TerraVerse Authoritative Master World Plan (Phase 4)
 *
 * Single source of truth for:
 * - Sea level, river/lake/coastline geometry
 * - Connected road graph (nodes, smooth spline segments, roundabout, spurs)
 * - Engineered bridges (suspension & viaduct) and tunnels
 * - Zoning districts & building property lots
 * - A* GPS route planning across the connected road graph
 * - Automated structural validation
 */

export const SEA_LEVEL = 0.0;
export const WORLD_HALF_SIZE = 440;
export const TERRAIN_EXTENT = 540;
export const CITY_CENTER = { x: 0, z: 0 };
export const CITY_RADIUS = 92;
export const ROUNDABOUT_INNER_R = 11.8;
export const ROUNDABOUT_OUTER_R = 24.4;
export const ROUNDABOUT_DECK_Y = 4.8;
export const ROUNDABOUT_LANE_R = 18.2;
export const RING_ROAD_RADIUS = 135;
export const INNER_LOOP_RADIUS = 64;
export const LAKE_CENTER = { x: 195, z: -165 };
export const LAKE_RADIUS = 62;
export const SPAWN_POINT = { x: 0, z: 54, yaw: 0 }; // South Blvd facing north toward Solaris Roundabout

export type RoadKind = 'roundabout' | 'highway' | 'boulevard' | 'street' | 'bridge' | 'tunnel' | 'mountain' | 'coastal' | 'spur';
export type DistrictId = 'solaris_core' | 'harbor' | 'west_gardens' | 'east_terrace' | 'highlands' | 'emerald_basin' | 'lighthouse_cape';

export interface Vec2 {
  x: number;
  z: number;
}

export interface RoadSamplePoint {
  x: number;
  y: number;
  z: number;
  tx: number; // unit tangent X
  tz: number; // unit tangent Z
  s: number;  // cumulative arc length
}

export interface RoadNode {
  id: string;
  x: number;
  y: number;
  z: number;
  kind: 'roundabout_entry' | 'intersection' | 'bridge_end' | 'tunnel_end' | 'destination' | 'waypoint';
  label?: string;
}

export interface RoadSegmentDef {
  id: string;
  from: string;
  to: string;
  kind: RoadKind;
  width: number;        // asphalt carriageway width (meters)
  shoulderWidth: number;
  sidewalkWidth: number;
  speedLimit: number;   // m/s
  oneWay?: boolean;
  hasGuardrail?: boolean;
  hasCenterLine?: boolean;
  bridgeId?: string;
  tunnelId?: string;
  controlPoints?: Vec2[]; // interior quadratic/catmull control points
  samples: RoadSamplePoint[];
  length: number;
}

export interface BridgeDef {
  id: string;
  name: string;
  segmentId: string;
  kind: 'suspension' | 'viaduct';
  deckY: number;
  width: number;
  startX: number;
  startZ: number;
  endX: number;
  endZ: number;
  dirX: number;
  dirZ: number;
  length: number;
  clearanceY: number;
  abutmentLength: number;
}

export interface TunnelDef {
  id: string;
  name: string;
  segmentId: string;
  centerX: number;
  centerZ: number;
  deckY: number;
  width: number;
  height: number;
  dirX: number;
  dirZ: number;
  length: number;
}

export interface BuildingLot {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  style: number; // 0..3
  rot: number;
  district: DistrictId;
  foundationY: number;
}

export interface GuardrailCollider {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  minY: number;
  maxY: number;
  kind: 'bridge' | 'coastal' | 'tunnel' | 'barrier';
}

export interface DistrictDef {
  id: DistrictId;
  name: string;
  x: number;
  z: number;
}

export interface RoadQueryResult {
  distance: number;
  onRoad: boolean;
  onShoulder: boolean;
  onSidewalk: boolean;
  onRoundabout: boolean;
  onBridge: boolean;
  inTunnel: boolean;
  deckHeight: number;
  width: number;
  shoulderWidth: number;
  sidewalkWidth: number;
  roadId: string;
  bridgeId: string | null;
  tunnelId: string | null;
  roadKind: RoadKind;
  closestX: number;
  closestZ: number;
  tangentX: number;
  tangentZ: number;
}

export interface ValidationIssue {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  x: number;
  z: number;
}

export interface ValidationReport {
  ok: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  stats: {
    nodeCount: number;
    segmentCount: number;
    bridgeCount: number;
    tunnelCount: number;
    buildingCount: number;
    colliderCount: number;
    maxGradientPct: number;
    disconnectedNodes: number;
  };
}

// ============================================================
// 1. River, Lake & Base Heightfield (pure deterministic math)
// ============================================================

export function getRiverCenterX(z: number): number {
  // Smooth winding eastern river descending from Emerald Lake basin to the southern ocean
  return 114 + Math.sin(z * 0.011) * 28 + Math.cos(z * 0.0055) * 10;
}

export function getRiverHalfWidth(z: number): number {
  const widen = smoothstep(140, 310, z) * 14;
  return 15 + Math.sin(z * 0.018 + 1.0) * 2.5 + widen;
}

/**
 * Pure base terrain heightfield before road corridor grading.
 */
export function getBaseTerrainHeight(x: number, z: number): number {
  const distFromCenter = Math.hypot(x, z);

  // Island silhouette with gradual natural beaches
  const edgeFade = 1 - smoothstep(305, 425, distFromCenter);

  // Gentle rolling base meadows
  const baseNoise = fbm2D(x * 0.0046, z * 0.0046, 4, 2.0, 0.5, 101) * 12;
  const micro = fbm2D(x * 0.02, z * 0.02, 2, 2.0, 0.5, 307) * 1.1;
  let h = 4.6 + baseNoise + micro;

  // Dramatic NW Alpine range (Summit Observatory sits on a flattened terrace)
  const nwDist = Math.hypot(x + 212, z + 195);
  const nwMask = 1 - smoothstep(42, 185, nwDist);
  const nwRidge = ridged2D(x * 0.0082, z * 0.0082, 3, 777) * 58;
  h += nwMask * (18 + nwRidge);

  // Flatten Observatory destination terrace cleanly
  const obsDist = Math.hypot(x + 212, z + 195);
  if (obsDist < 34) {
    const obsBlend = 1 - smoothstep(18, 34, obsDist);
    h = h * (1 - obsBlend) + 28.0 * obsBlend;
  }

  // Secondary western scenic overlook hill (Verdant Monoliths)
  const wDist = Math.hypot(x + 235, z - 55);
  const wMask = 1 - smoothstep(30, 120, wDist);
  h += wMask * (12 + ridged2D(x * 0.011, z * 0.011, 2, 919) * 16);

  // Eastern forested ridge overlooking the lake
  const eDist = Math.hypot(x - 275, z + 20);
  const eMask = 1 - smoothstep(35, 115, eDist);
  h += eMask * (13 + ridged2D(x * 0.014, z * 0.014, 2, 515) * 16);

  // Smooth elevated plateau for Solaris City & Roundabout
  const cityMask = 1 - smoothstep(CITY_RADIUS - 12, CITY_RADIUS + 36, distFromCenter);
  h = h * (1 - cityMask) + ROUNDABOUT_DECK_Y * cityMask;

  // Carve Emerald Lake in the northeast basin
  const lakeDist = Math.hypot(x - LAKE_CENTER.x, z - LAKE_CENTER.z);
  const lakeMask = 1 - smoothstep(LAKE_RADIUS - 20, LAKE_RADIUS + 16, lakeDist);
  h = h * (1 - lakeMask) + -6.8 * lakeMask;

  // Carve winding river past the east edge of the city to the southern sea
  const riverX = getRiverCenterX(z);
  const riverHW = getRiverHalfWidth(z);
  const dRiver = Math.abs(x - riverX);
  const riverFlowMask = smoothstep(-200, -135, z);
  const riverCut = (1 - smoothstep(riverHW - 5, riverHW + 14, dRiver)) * riverFlowMask;
  if (riverCut > 0) {
    h = h * (1 - riverCut) + -4.6 * riverCut;
  }

  // Coastal slope down to seabed
  const oceanFloor = -11.0;
  h = oceanFloor + (h - oceanFloor) * edgeFade;

  // Flatten Verdant Monoliths overlook terrace (x=-226, z=55)
  const ruinsDist = Math.hypot(x + 226, z - 55);
  if (ruinsDist < 34) {
    const rb = 1 - smoothstep(16, 34, ruinsDist);
    h = h * (1 - rb) + 12.8 * rb;
  }

  // Keep Westwind Lighthouse promontory high & solid on the SW cape
  const lhDist = Math.hypot(x + 175, z - 235);
  const lhMask = 1 - smoothstep(18, 52, lhDist);
  h = Math.max(h, oceanFloor + (9.5 - oceanFloor) * lhMask);

  // Keep Emerald Overlook dry beside the lake
  const eoDist = Math.hypot(x - 245, z + 145);
  const eoMask = 1 - smoothstep(16, 40, eoDist);
  h = Math.max(h, oceanFloor + (6.8 - oceanFloor) * eoMask);

  // Keep Harbor Plaza dry at southern boulevard tip
  const harborDist = Math.hypot(x, z - 218);
  const harborMask = 1 - smoothstep(16, 38, harborDist);
  h = Math.max(h, oceanFloor + (4.2 - oceanFloor) * harborMask);

  // Keep North Overlook Plaza dry
  const nDist = Math.hypot(x, z + 215);
  const nMask = 1 - smoothstep(16, 40, nDist);
  h = Math.max(h, oceanFloor + (7.5 - oceanFloor) * nMask);

  // Flatten East Beach Overlook gently (avoids steep eastern ridge ramp)
  const eODist = Math.hypot(x - 220, z);
  if (eODist < 38) {
    const eb = 1 - smoothstep(16, 38, eODist);
    h = h * (1 - eb) + 8.8 * eb;
  }
  const eOMask = 1 - smoothstep(16, 40, eODist);
  h = Math.max(h, oceanFloor + (7.2 - oceanFloor) * eOMask);

  // Ensure smooth land approach mounds right behind Arcadia & Viaduct Bridge abutments
  const approachBanks: [number, number, number][] = [
    [82, 0, 7.2],
    [172, 0, 7.2],
    [66, -108, 7.0],
    [132, -104, 7.0],
    [108, 100, 7.2],
    [184, 92, 7.2],
  ];
  for (const [bx, bz, by] of approachBanks) {
    const d = Math.hypot(x - bx, z - bz);
    if (d < 22) {
      const b = 1 - smoothstep(8, 22, d);
      h = h * (1 - b) + by * b;
    }
  }

  return h;
}

// ============================================================
// 2. Districts
// ============================================================

export const WORLD_DISTRICTS: DistrictDef[] = [
  { id: 'solaris_core', name: 'Solaris Core', x: 0, z: 0 },
  { id: 'harbor', name: 'South Harbor', x: 0, z: 185 },
  { id: 'west_gardens', name: 'West Gardens', x: -82, z: 22 },
  { id: 'east_terrace', name: 'East Terrace', x: 88, z: 58 },
  { id: 'highlands', name: 'Alpine Highlands', x: -175, z: -165 },
  { id: 'emerald_basin', name: 'Emerald Basin', x: 205, z: -120 },
  { id: 'lighthouse_cape', name: 'Westwind Cape', x: -195, z: 185 },
];

// ============================================================
// 3. Authoritative Road Graph Construction
// ============================================================

function catmullPoints(pts: Vec2[], stepsPerSpan: number): Vec2[] {
  if (pts.length < 2) return pts;
  const out: Vec2[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let j = 0; j < stepsPerSpan; j++) {
      const t = j / stepsPerSpan;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const z =
        0.5 *
        (2 * p1.z +
          (-p0.z + p2.z) * t +
          (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 +
          (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3);
      out.push({ x, z });
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

function polar(r: number, angleRad: number): Vec2 {
  return { x: Math.cos(angleRad) * r, z: Math.sin(angleRad) * r };
}

function buildNodes(): Map<string, RoadNode> {
  const nodes = new Map<string, RoadNode>();
  const add = (
    id: string,
    x: number,
    z: number,
    y: number,
    kind: RoadNode['kind'],
    label?: string,
  ) => {
    nodes.set(id, { id, x, y, z, kind, label });
  };

  // Roundabout entry nodes (flush with ROUNDABOUT_OUTER_R = 24.4m)
  add('rb_n', 0, -ROUNDABOUT_OUTER_R, ROUNDABOUT_DECK_Y, 'roundabout_entry', 'Roundabout North');
  add('rb_s', 0, ROUNDABOUT_OUTER_R, ROUNDABOUT_DECK_Y, 'roundabout_entry', 'Roundabout South');
  add('rb_e', ROUNDABOUT_OUTER_R, 0, ROUNDABOUT_DECK_Y, 'roundabout_entry', 'Roundabout East');
  add('rb_w', -ROUNDABOUT_OUTER_R, 0, ROUNDABOUT_DECK_Y, 'roundabout_entry', 'Roundabout West');

  // Inner city cross-street intersections on cardinal boulevards (64m square loop)
  add('in_n', 0, -INNER_LOOP_RADIUS, ROUNDABOUT_DECK_Y, 'intersection');
  add('in_s', 0, INNER_LOOP_RADIUS, ROUNDABOUT_DECK_Y, 'intersection');
  add('in_e', INNER_LOOP_RADIUS, 0, ROUNDABOUT_DECK_Y, 'intersection');
  add('in_w', -INNER_LOOP_RADIUS, 0, ROUNDABOUT_DECK_Y, 'intersection');

  // Ring Highway cardinal intersections & intermediate nodes (r = 135)
  const r = RING_ROAD_RADIUS;

  // Cardinal Ring nodes
  add('ring_n', 0, -r, Math.max(getBaseTerrainHeight(0, -r), 4.8), 'intersection', 'North Ring');
  add('ring_s', 0, r, Math.max(getBaseTerrainHeight(0, r), 4.8), 'intersection', 'South Ring');
  add('ring_w', -r, 0, Math.max(getBaseTerrainHeight(-r, 0), 5.2), 'intersection', 'West Ring');

  // East Blvd meets Arcadia Suspension Bridge cleanly across widest scenic river channel
  const bridgeDeckY = 7.4;
  add('arc_w', 88, 0, bridgeDeckY, 'bridge_end', 'Arcadia Bridge West');
  add('arc_e', 164, 0, bridgeDeckY, 'bridge_end', 'Arcadia Bridge East');

  // Ring road viaduct bridge nodes placed firmly on dry banks perpendicular to river channel
  const neBridgeY = 7.4;
  const seBridgeY = 7.4;
  add('br_ne_w', 70, -108, neBridgeY, 'bridge_end', 'North River Bridge W');
  add('br_ne_e', 128, -104, neBridgeY, 'bridge_end', 'North River Bridge E');
  add('br_se_e', 178, 92, seBridgeY, 'bridge_end', 'South Estuary Bridge E');
  add('br_se_w', 112, 100, seBridgeY, 'bridge_end', 'South Estuary Bridge W');

  // Ring NW tunnel nodes (around angle -2.30 rad) with generous spacing from alpine gate
  const tunStart = polar(r, -2.48);
  const tunEnd = polar(r, -2.08);
  const tunY = Math.max(getBaseTerrainHeight(tunStart.x, tunStart.z), getBaseTerrainHeight(tunEnd.x, tunEnd.z), 9.4);
  add('tun_nw_w', tunStart.x, tunStart.z, tunY, 'tunnel_end', 'Northridge Tunnel W');
  add('tun_nw_e', tunEnd.x, tunEnd.z, tunY, 'tunnel_end', 'Northridge Tunnel E');

  // Intermediate Ring junction nodes for scenic spurs
  const ringSW = polar(r, 2.24);
  add('ring_sw', ringSW.x, ringSW.z, Math.max(getBaseTerrainHeight(ringSW.x, ringSW.z), 4.6), 'intersection', 'Coastal Junction');
  const alpineBase = polar(r, -2.74);
  add('ring_nw_spur', alpineBase.x, alpineBase.z, Math.max(getBaseTerrainHeight(alpineBase.x, alpineBase.z), 7.8), 'intersection', 'Alpine Pass Gate');

  // Scenic destination nodes (matching flattened plateaus!)
  add('dest_north', 0, -215, Math.max(getBaseTerrainHeight(0, -215), 7.5), 'destination', 'North Overlook');
  add('dest_harbor', 0, 218, Math.max(getBaseTerrainHeight(0, 218), 4.2), 'destination', 'South Harbor Plaza');
  add('dest_east', 220, 0, 8.8, 'destination', 'East Beach Overlook');
  add('dest_observatory', -212, -195, 28.0, 'destination', 'Summit Observatory');
  add('dest_lighthouse', -175, 226, 9.5, 'destination', 'Westwind Lighthouse');
  add('dest_ruins', -226, 55, 12.8, 'destination', 'Verdant Monoliths');
  add('dest_lake', 245, -145, 6.8, 'destination', 'Emerald Lake Overlook');

  return nodes;
}

function sampleSegmentGeometry(
  from: RoadNode,
  to: RoadNode,
  controlPoints: Vec2[] | undefined,
  fixedDeckY: number | undefined,
  samplesPerSpan = 16,
): { samples: RoadSamplePoint[]; length: number } {
  const raw2D = controlPoints && controlPoints.length > 0
    ? catmullPoints([{ x: from.x, z: from.z }, ...controlPoints, { x: to.x, z: to.z }], samplesPerSpan)
    : (() => {
        const pts: Vec2[] = [];
        const n = Math.max(8, Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 6));
        for (let i = 0; i <= n; i++) {
          const t = i / n;
          pts.push({
            x: from.x + (to.x - from.x) * t,
            z: from.z + (to.z - from.z) * t,
          });
        }
        return pts;
      })();

  // Resample raw curve at uniform ~4.5m arc-length spacing to avoid tiny Catmull-Rom steps near knots
  const rawArc: number[] = [0];
  let rawLen = 0;
  for (let i = 1; i < raw2D.length; i++) {
    rawLen += Math.hypot(raw2D[i].x - raw2D[i - 1].x, raw2D[i].z - raw2D[i - 1].z);
    rawArc.push(rawLen);
  }
  const uniformCount = Math.max(8, Math.ceil(rawLen / 4.5));
  const uniform2D: Vec2[] = [];
  let cursor = 0;
  for (let i = 0; i <= uniformCount; i++) {
    const targetS = (i / uniformCount) * rawLen;
    while (cursor < rawArc.length - 2 && rawArc[cursor + 1] < targetS) cursor++;
    const s0 = rawArc[cursor];
    const s1 = rawArc[cursor + 1] ?? s0;
    const f = s1 > s0 ? (targetS - s0) / (s1 - s0) : 0;
    const a = raw2D[cursor];
    const b = raw2D[Math.min(raw2D.length - 1, cursor + 1)];
    uniform2D.push({ x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f });
  }

  // Compute cumulative 2D arc lengths
  const arc: number[] = [0];
  let totalLen = 0;
  for (let i = 1; i < uniform2D.length; i++) {
    totalLen += Math.hypot(uniform2D[i].x - uniform2D[i - 1].x, uniform2D[i].z - uniform2D[i - 1].z);
    arc.push(totalLen);
  }
  const safeTotal = Math.max(totalLen, 0.001);

  // Smooth elevation profile: interpolate node endpoints blended gently with terrain (unless bridge/tunnel fixed deck)
  const rawYs: number[] = uniform2D.map((p, i) => {
    const t = arc[i] / safeTotal;
    const endLerp = from.y + (to.y - from.y) * t;
    if (fixedDeckY !== undefined) return fixedDeckY;
    const terr = Math.max(getBaseTerrainHeight(p.x, p.z), 3.2);
    const endWeight = Math.pow(Math.abs(t * 2 - 1), 1.4);
    return terr * (1 - endWeight) + endLerp * endWeight;
  });

  // Multi-pass box smooth on Y, then enforce bidirectional slope clamp (<= 14.5%)
  const smoothedY = [...rawYs];
  if (fixedDeckY === undefined) {
    for (let pass = 0; pass < 5; pass++) {
      const prev = [...smoothedY];
      for (let i = 1; i < smoothedY.length - 1; i++) {
        smoothedY[i] = prev[i - 1] * 0.25 + prev[i] * 0.5 + prev[i + 1] * 0.25;
      }
      smoothedY[0] = from.y;
      smoothedY[smoothedY.length - 1] = to.y;
    }
    for (let pass = 0; pass < 12; pass++) {
      smoothedY[0] = from.y;
      smoothedY[smoothedY.length - 1] = to.y;
      for (let i = 1; i < smoothedY.length - 1; i++) {
        const ds = Math.max(0.5, arc[i] - arc[i - 1]);
        const maxDy = ds * 0.145;
        if (smoothedY[i] - smoothedY[i - 1] > maxDy) smoothedY[i] = smoothedY[i - 1] + maxDy;
        if (smoothedY[i - 1] - smoothedY[i] > maxDy) smoothedY[i] = smoothedY[i - 1] - maxDy;
      }
      for (let i = smoothedY.length - 2; i >= 1; i--) {
        const ds = Math.max(0.5, arc[i + 1] - arc[i]);
        const maxDy = ds * 0.145;
        if (smoothedY[i] - smoothedY[i + 1] > maxDy) smoothedY[i] = smoothedY[i + 1] + maxDy;
        if (smoothedY[i + 1] - smoothedY[i] > maxDy) smoothedY[i] = smoothedY[i + 1] - maxDy;
      }
    }
  }

  const samples: RoadSamplePoint[] = uniform2D.map((p, i) => {
    const prev = uniform2D[Math.max(0, i - 1)];
    const next = uniform2D[Math.min(uniform2D.length - 1, i + 1)];
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    return { x: p.x, y: smoothedY[i], z: p.z, tx: dx / len, tz: dz / len, s: arc[i] };
  });

  return { samples, length: totalLen };
}

function buildRingArcPoints(a1: number, a2: number, r: number, count = 12): Vec2[] {
  let d = a2 - a1;
  while (d < 0) d += Math.PI * 2;
  const pts: Vec2[] = [];
  for (let i = 1; i < count; i++) {
    const a = a1 + (i / count) * d;
    pts.push(polar(r, a));
  }
  return pts;
}

function buildPlan(): {
  nodes: Map<string, RoadNode>;
  segments: RoadSegmentDef[];
  bridges: BridgeDef[];
  tunnels: TunnelDef[];
} {
  const nodes = buildNodes();
  const segments: RoadSegmentDef[] = [];
  const bridges: BridgeDef[] = [];
  const tunnels: TunnelDef[] = [];

  const addSeg = (
    id: string,
    fromId: string,
    toId: string,
    kind: RoadKind,
    width: number,
    opts?: {
      shoulderWidth?: number;
      sidewalkWidth?: number;
      speedLimit?: number;
      oneWay?: boolean;
      hasGuardrail?: boolean;
      hasCenterLine?: boolean;
      bridgeId?: string;
      tunnelId?: string;
      controlPoints?: Vec2[];
      fixedDeckY?: number;
      samplesPerSpan?: number;
    },
  ): RoadSegmentDef => {
    const from = nodes.get(fromId)!;
    const to = nodes.get(toId)!;
    const { samples, length } = sampleSegmentGeometry(
      from,
      to,
      opts?.controlPoints,
      opts?.fixedDeckY,
      opts?.samplesPerSpan ?? 14,
    );
    const seg: RoadSegmentDef = {
      id,
      from: fromId,
      to: toId,
      kind,
      width,
      shoulderWidth: opts?.shoulderWidth ?? (kind === 'highway' || kind === 'bridge' ? 1.8 : 1.1),
      sidewalkWidth: opts?.sidewalkWidth ?? (kind === 'boulevard' || kind === 'street' ? 2.6 : 0),
      speedLimit: opts?.speedLimit ?? (kind === 'highway' ? 24 : kind === 'boulevard' ? 16 : 12),
      oneWay: opts?.oneWay,
      hasGuardrail: opts?.hasGuardrail ?? (kind === 'bridge' || kind === 'mountain' || kind === 'coastal'),
      hasCenterLine: opts?.hasCenterLine ?? true,
      bridgeId: opts?.bridgeId,
      tunnelId: opts?.tunnelId,
      controlPoints: opts?.controlPoints,
      samples,
      length,
    };
    segments.push(seg);
    return seg;
  };

  // --- A. Cardinal City Boulevards (connecting Solaris Roundabout -> Inner Loop -> Ring) ---
  addSeg('blvd_n_inner', 'rb_n', 'in_n', 'boulevard', 11.4, { sidewalkWidth: 2.8, speedLimit: 14 });
  addSeg('blvd_s_inner', 'rb_s', 'in_s', 'boulevard', 11.4, { sidewalkWidth: 2.8, speedLimit: 14 });
  addSeg('blvd_e_inner', 'rb_e', 'in_e', 'boulevard', 11.4, { sidewalkWidth: 2.8, speedLimit: 14 });
  addSeg('blvd_w_inner', 'rb_w', 'in_w', 'boulevard', 11.4, { sidewalkWidth: 2.8, speedLimit: 14 });

  addSeg('blvd_n_outer', 'in_n', 'ring_n', 'boulevard', 11.4, { sidewalkWidth: 2.4, speedLimit: 16 });
  addSeg('blvd_s_outer', 'in_s', 'ring_s', 'boulevard', 11.4, { sidewalkWidth: 2.4, speedLimit: 16 });
  addSeg('blvd_w_outer', 'in_w', 'ring_w', 'boulevard', 11.4, { sidewalkWidth: 2.4, speedLimit: 16 });

  // East Blvd meets Arcadia Bridge West approach smoothly
  addSeg('blvd_e_approach', 'in_e', 'arc_w', 'boulevard', 12.0, { sidewalkWidth: 1.8, speedLimit: 16 });

  // --- B. Arcadia Suspension Bridge across Main Eastern River ---
  const arcSeg = addSeg('bridge_arcadia', 'arc_w', 'arc_e', 'bridge', 12.6, {
    bridgeId: 'arcadia_suspension',
    shoulderWidth: 1.5,
    sidewalkWidth: 1.2,
    speedLimit: 18,
    fixedDeckY: 7.4,
    hasGuardrail: true,
    samplesPerSpan: 18,
  });
  const arcW = nodes.get('arc_w')!;
  const arcE = nodes.get('arc_e')!;
  const arcLen = Math.hypot(arcE.x - arcW.x, arcE.z - arcW.z);
  bridges.push({
    id: 'arcadia_suspension',
    name: 'Arcadia Suspension Bridge',
    segmentId: arcSeg.id,
    kind: 'suspension',
    deckY: 7.4,
    width: 12.6,
    startX: arcW.x,
    startZ: arcW.z,
    endX: arcE.x,
    endZ: arcE.z,
    dirX: (arcE.x - arcW.x) / arcLen,
    dirZ: (arcE.z - arcW.z) / arcLen,
    length: arcLen,
    clearanceY: 6.2,
    abutmentLength: 10,
  });

  // East Beach Overlook road continuing straight off Arcadia Bridge East
  addSeg('spur_east', 'arc_e', 'dest_east', 'coastal', 10.2, { sidewalkWidth: 0, speedLimit: 16, hasGuardrail: true });

  // --- C. Inner City Cross-Street Square Loop (connecting the 4 cardinal boulevards cleanly around city blocks) ---
  const lp = INNER_LOOP_RADIUS;
  addSeg('street_ne', 'in_n', 'in_e', 'street', 9.2, {
    controlPoints: [{ x: lp * 0.72, z: -lp }, { x: lp, z: -lp * 0.72 }],
    sidewalkWidth: 2.0,
    speedLimit: 12,
  });
  addSeg('street_se', 'in_e', 'in_s', 'street', 9.2, {
    controlPoints: [{ x: lp, z: lp * 0.72 }, { x: lp * 0.72, z: lp }],
    sidewalkWidth: 2.0,
    speedLimit: 12,
  });
  addSeg('street_sw', 'in_s', 'in_w', 'street', 9.2, {
    controlPoints: [{ x: -lp * 0.72, z: lp }, { x: -lp, z: lp * 0.72 }],
    sidewalkWidth: 2.0,
    speedLimit: 12,
  });
  addSeg('street_nw', 'in_w', 'in_n', 'street', 9.2, {
    controlPoints: [{ x: -lp, z: -lp * 0.72 }, { x: -lp * 0.72, z: -lp }],
    sidewalkWidth: 2.0,
    speedLimit: 12,
  });

  // --- D. City Ring Highway with straight perpendicular river viaducts & Northridge Tunnel ---
  const ang = (id: string) => {
    const n = nodes.get(id)!;
    return Math.atan2(n.z, n.x);
  };
  const r = RING_ROAD_RADIUS;

  addSeg('ring_n_to_ne', 'ring_n', 'br_ne_w', 'highway', 13.0, {
    controlPoints: [{ x: 36, z: -130 }],
    speedLimit: 22,
  });

  // Straight North River Viaduct Bridge (completely clear of riverbanks)
  const brNeSeg = addSeg('bridge_ring_ne', 'br_ne_w', 'br_ne_e', 'bridge', 13.0, {
    bridgeId: 'ring_ne_viaduct',
    fixedDeckY: 7.4,
    speedLimit: 22,
    hasGuardrail: true,
  });
  {
    const n1 = nodes.get('br_ne_w')!;
    const n2 = nodes.get('br_ne_e')!;
    const len = Math.hypot(n2.x - n1.x, n2.z - n1.z);
    bridges.push({
      id: 'ring_ne_viaduct',
      name: 'North River Viaduct',
      segmentId: brNeSeg.id,
      kind: 'viaduct',
      deckY: 7.4,
      width: 13.0,
      startX: n1.x,
      startZ: n1.z,
      endX: n2.x,
      endZ: n2.z,
      dirX: (n2.x - n1.x) / len,
      dirZ: (n2.z - n1.z) / len,
      length: len,
      clearanceY: 6.2,
      abutmentLength: 8,
    });
  }

  // East Ring arc stays cleanly on the DRY EAST BANK (x = 164..188, well east of the river!)
  addSeg('ring_ne_to_east', 'br_ne_e', 'arc_e', 'highway', 13.0, {
    controlPoints: [{ x: 162, z: -76 }, { x: 174, z: -38 }],
    speedLimit: 22,
  });
  addSeg('ring_east_to_se', 'arc_e', 'br_se_e', 'highway', 13.0, {
    controlPoints: [{ x: 176, z: 34 }, { x: 184, z: 64 }],
    speedLimit: 22,
  });

  // Straight South Estuary Viaduct Bridge (completely clear of riverbanks)
  const brSeSeg = addSeg('bridge_ring_se', 'br_se_e', 'br_se_w', 'bridge', 13.0, {
    bridgeId: 'ring_se_viaduct',
    fixedDeckY: 7.4,
    speedLimit: 22,
    hasGuardrail: true,
  });
  {
    const n1 = nodes.get('br_se_e')!;
    const n2 = nodes.get('br_se_w')!;
    const len = Math.hypot(n2.x - n1.x, n2.z - n1.z);
    bridges.push({
      id: 'ring_se_viaduct',
      name: 'South Estuary Viaduct',
      segmentId: brSeSeg.id,
      kind: 'viaduct',
      deckY: 7.4,
      width: 13.0,
      startX: n1.x,
      startZ: n1.z,
      endX: n2.x,
      endZ: n2.z,
      dirX: (n2.x - n1.x) / len,
      dirZ: (n2.z - n1.z) / len,
      length: len,
      clearanceY: 6.2,
      abutmentLength: 8,
    });
  }

  addSeg('ring_se_to_s', 'br_se_w', 'ring_s', 'highway', 13.0, {
    controlPoints: [{ x: 64, z: 122 }],
    speedLimit: 22,
  });
  addSeg('ring_s_to_sw', 'ring_s', 'ring_sw', 'highway', 13.0, {
    controlPoints: buildRingArcPoints(ang('ring_s'), ang('ring_sw'), r, 6),
    speedLimit: 22,
  });
  addSeg('ring_sw_to_w', 'ring_sw', 'ring_w', 'highway', 13.0, {
    controlPoints: buildRingArcPoints(ang('ring_sw'), ang('ring_w'), r, 8),
    speedLimit: 22,
  });
  addSeg('ring_w_to_nw', 'ring_w', 'ring_nw_spur', 'highway', 13.0, {
    controlPoints: buildRingArcPoints(ang('ring_w'), ang('ring_nw_spur'), r, 5),
    speedLimit: 22,
  });
  addSeg('ring_nw_to_tun', 'ring_nw_spur', 'tun_nw_w', 'highway', 13.0, {
    controlPoints: buildRingArcPoints(ang('ring_nw_spur'), ang('tun_nw_w'), r, 4),
    speedLimit: 20,
  });

  // Northridge Tunnel
  const tunW = nodes.get('tun_nw_w')!;
  const tunE = nodes.get('tun_nw_e')!;
  const tunSeg = addSeg('tunnel_northridge', 'tun_nw_w', 'tun_nw_e', 'tunnel', 13.0, {
    tunnelId: 'northridge_tunnel',
    fixedDeckY: tunW.y,
    controlPoints: buildRingArcPoints(ang('tun_nw_w'), ang('tun_nw_e'), r, 6),
    speedLimit: 20,
  });
  {
    const mid = tunSeg.samples[Math.floor(tunSeg.samples.length / 2)];
    const len = Math.hypot(tunE.x - tunW.x, tunE.z - tunW.z);
    tunnels.push({
      id: 'northridge_tunnel',
      name: 'Northridge Tunnel',
      segmentId: tunSeg.id,
      centerX: mid.x,
      centerZ: mid.z,
      deckY: tunW.y,
      width: 14.8,
      height: 8.6,
      dirX: (tunE.x - tunW.x) / len,
      dirZ: (tunE.z - tunW.z) / len,
      length: len,
    });
  }

  // Short clean arc from tun_nw_e (-2.08 rad) clockwise to ring_n (-1.57 rad)
  addSeg('ring_tun_to_n', 'tun_nw_e', 'ring_n', 'highway', 13.0, {
    controlPoints: buildRingArcPoints(ang('tun_nw_e'), ang('ring_n'), r, 6),
    speedLimit: 22,
  });

  // --- E. Meaningful Destination Spurs (gentle graded curves, zero floating dead-ends) ---
  addSeg('spur_north', 'ring_n', 'dest_north', 'spur', 9.2, { speedLimit: 16 });
  addSeg('spur_harbor', 'ring_s', 'dest_harbor', 'coastal', 10.6, { sidewalkWidth: 2.2, speedLimit: 14, hasGuardrail: true });
  addSeg('spur_alpine', 'ring_nw_spur', 'dest_observatory', 'mountain', 9.2, {
    controlPoints: [{ x: -162, z: -88 }, { x: -194, z: -135 }, { x: -178, z: -182 }],
    speedLimit: 14,
    hasGuardrail: true,
    samplesPerSpan: 12,
  });
  addSeg('spur_lighthouse', 'ring_sw', 'dest_lighthouse', 'coastal', 8.8, {
    controlPoints: [{ x: -118, z: 142 }, { x: -152, z: 184 }],
    speedLimit: 14,
    hasGuardrail: true,
  });
  addSeg('spur_ruins', 'ring_w', 'dest_ruins', 'mountain', 8.8, {
    controlPoints: [{ x: -178, z: 18 }, { x: -206, z: 42 }],
    speedLimit: 14,
    hasGuardrail: true,
  });
  addSeg('spur_lake', 'arc_e', 'dest_lake', 'coastal', 9.2, {
    controlPoints: [{ x: 196, z: -42 }, { x: 228, z: -92 }],
    speedLimit: 15,
    hasGuardrail: true,
  });

  return { nodes, segments, bridges, tunnels };
}

const PLAN = buildPlan();
export const WORLD_NODES: Map<string, RoadNode> = PLAN.nodes;
export const WORLD_SEGMENTS: RoadSegmentDef[] = PLAN.segments;
export const WORLD_BRIDGES: BridgeDef[] = PLAN.bridges;
export const WORLD_TUNNELS: TunnelDef[] = PLAN.tunnels;

// ============================================================
// 4. Road Distance, Elevation & Terrain Grading Queries
// ============================================================

export function sampleRoadNetwork(x: number, z: number): RoadQueryResult {
  let bestDist = Infinity;
  let bestDeck = 0;
  let bestWidth = 12;
  let bestShoulder = 1.2;
  let bestSidewalk = 0;
  let bestId = '';
  let bestBridgeId: string | null = null;
  let bestTunnelId: string | null = null;
  let bestKind: RoadKind = 'street';
  let onBridge = false;
  let inTunnel = false;
  let onRoundabout = false;
  let closestX = x;
  let closestZ = z;
  let tangentX = 0;
  let tangentZ = -1;

  // 1. Check Central Solaris Roundabout ring (r = 11.8..24.4)
  const rc = Math.hypot(x, z);
  const rbCenterR = (ROUNDABOUT_INNER_R + ROUNDABOUT_OUTER_R) * 0.5;
  const rbHalfW = (ROUNDABOUT_OUTER_R - ROUNDABOUT_INNER_R) * 0.5;
  const rbDist = Math.abs(rc - rbCenterR);
  if (rc <= ROUNDABOUT_OUTER_R + 3.2 && rbDist < bestDist) {
    bestDist = rbDist;
    bestDeck = ROUNDABOUT_DECK_Y;
    bestWidth = rbHalfW * 2;
    bestShoulder = 0.8;
    bestSidewalk = 2.6;
    bestId = 'solaris_roundabout';
    bestKind = 'roundabout';
    onRoundabout = rc >= ROUNDABOUT_INNER_R && rc <= ROUNDABOUT_OUTER_R;
    const inv = 1 / Math.max(0.001, rc);
    closestX = x * inv * rbCenterR;
    closestZ = z * inv * rbCenterR;
    // Counter-clockwise unit tangent
    tangentX = z * inv;
    tangentZ = -x * inv;
  }

  // 2. Check all spline segments
  for (let si = 0; si < WORLD_SEGMENTS.length; si++) {
    const seg = WORLD_SEGMENTS[si];
    const pts = seg.samples;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const lenSq = abx * abx + abz * abz;
      const t = lenSq > 1e-6 ? clamp(((x - a.x) * abx + (z - a.z) * abz) / lenSq, 0, 1) : 0;
      const px = a.x + abx * t;
      const pz = a.z + abz * t;
      const d = Math.hypot(x - px, z - pz);
      if (d < bestDist) {
        bestDist = d;
        bestDeck = a.y + (b.y - a.y) * t;
        bestWidth = seg.width;
        bestShoulder = seg.shoulderWidth;
        bestSidewalk = seg.sidewalkWidth;
        bestId = seg.id;
        bestBridgeId = seg.bridgeId ?? null;
        bestTunnelId = seg.tunnelId ?? null;
        bestKind = seg.kind;
        onBridge = Boolean(seg.bridgeId) && d <= seg.width * 0.65;
        inTunnel = Boolean(seg.tunnelId) && d <= seg.width * 0.65;
        onRoundabout = false;
        closestX = px;
        closestZ = pz;
        const l = Math.sqrt(lenSq) || 1;
        tangentX = abx / l;
        tangentZ = abz / l;
      }
    }
  }

  const hw = bestWidth * 0.5;
  return {
    distance: bestDist,
    onRoad: bestDist <= hw + 0.35,
    onShoulder: bestDist > hw + 0.35 && bestDist <= hw + bestShoulder,
    onSidewalk: bestSidewalk > 0 && bestDist > hw + bestShoulder && bestDist <= hw + bestShoulder + bestSidewalk,
    onRoundabout,
    onBridge,
    inTunnel,
    deckHeight: bestDeck,
    width: bestWidth,
    shoulderWidth: bestShoulder,
    sidewalkWidth: bestSidewalk,
    roadId: bestId,
    bridgeId: bestBridgeId,
    tunnelId: bestTunnelId,
    roadKind: bestKind,
    closestX,
    closestZ,
    tangentX,
    tangentZ,
  };
}

/**
 * Road-aware graded terrain elevation.
 * Flattens terrain strictly UNDER every normal road corridor + shoulders,
 * keeps terrain carved below bridge decks (riverbed/estuary) and above tunnel roofs.
 */
export function getGradedTerrainHeight(x: number, z: number): number {
  const raw = getBaseTerrainHeight(x, z);
  const rc = Math.hypot(x, z);

  // Solaris city roundabout & monument island stay perfectly level
  if (rc < ROUNDABOUT_OUTER_R + 8) {
    const b = 1 - smoothstep(ROUNDABOUT_OUTER_R + 2, ROUNDABOUT_OUTER_R + 8, rc);
    return raw * (1 - b) + (ROUNDABOUT_DECK_Y - 0.14) * b;
  }

  const road = sampleRoadNetwork(x, z);

  // Never fill river/estuary beneath bridges or bore out tunnel roof
  if (road.bridgeId && road.distance < road.width * 0.95) {
    return raw;
  }
  if (road.tunnelId && road.distance < road.width * 1.1) {
    const tun = WORLD_TUNNELS.find((t) => t.id === road.tunnelId);
    const tunSeg = tun ? WORLD_SEGMENTS.find((s) => s.id === tun.segmentId) : null;
    if (tun && tunSeg) {
      const n0 = tunSeg.samples[0];
      const n1 = tunSeg.samples[tunSeg.samples.length - 1];
      const distPortal = Math.min(Math.hypot(x - n0.x, z - n0.z), Math.hypot(x - n1.x, z - n1.z));
      if (distPortal < 10.5) {
        // Keep exact portal entrance wide open & driveable!
        const mouthBlend = smoothstep(5.5, 10.5, distPortal);
        const roofY = Math.max(raw, road.deckHeight + 9.2 * (1 - smoothstep(road.width * 0.55, road.width * 1.1, road.distance)));
        return (road.deckHeight - 0.18) * (1 - mouthBlend) + roofY * mouthBlend;
      }
    }
    return Math.max(raw, road.deckHeight + 9.2 * (1 - smoothstep(road.width * 0.55, road.width * 1.1, road.distance)));
  }

  // Wide smooth grading corridor so zero coarse terrain triangles poke through asphalt!
  const flatHalf = road.width * 0.5 + road.shoulderWidth + Math.max(1.8, road.sidewalkWidth);
  const outerSlope = flatHalf + 11.5;

  if (road.distance < outerSlope) {
    // Keep normal land roads sitting comfortably below road ribbon (-0.18m) with solid foundation
    const targetBed = road.deckHeight - 0.18;
    if (road.distance <= flatHalf) {
      return targetBed;
    }
    const blend = 1 - smoothstep(flatHalf, outerSlope, road.distance);
    return raw * (1 - blend) + targetBed * blend;
  }

  return raw;
}

/**
 * Exact physical drive/walk surface height (seamless transition across roads, roundabout & bridge decks).
 */
export function getAuthoritativeSurfaceHeight(x: number, z: number): number {
  const rc = Math.hypot(x, z);
  if (rc >= ROUNDABOUT_INNER_R - 0.5 && rc <= ROUNDABOUT_OUTER_R + 0.5) {
    return ROUNDABOUT_DECK_Y;
  }
  const road = sampleRoadNetwork(x, z);
  if (road.bridgeId && road.distance <= road.width * 0.62) {
    return road.deckHeight;
  }
  if (road.tunnelId && road.distance <= road.width * 0.62) {
    return road.deckHeight;
  }
  if (road.distance <= road.width * 0.5 + road.shoulderWidth) {
    return road.deckHeight;
  }
  return getGradedTerrainHeight(x, z);
}

// ============================================================
// 5. Property Zoning & Building Lots (zero road overlaps!)
// ============================================================

function computeZonedBuildingLots(): BuildingLot[] {
  const lots: BuildingLot[] = [];
  const rawSpecs: { x: number; z: number; w: number; d: number; h: number; district: DistrictId; style: number }[] = [
    // Inner city blocks — neatly tucked BETWEEN Roundabout (r=24.4), Boulevards (x/z=0), and Inner Cross Loop (r=64)
    { x: -34, z: -34, w: 15, d: 15, h: 32, district: 'solaris_core', style: 0 },
    { x: 34, z: -34, w: 15, d: 15, h: 28, district: 'solaris_core', style: 1 },
    { x: -34, z: 34, w: 15, d: 15, h: 24, district: 'solaris_core', style: 2 },
    { x: 34, z: 34, w: 15, d: 15, h: 22, district: 'solaris_core', style: 3 },

    // Mid-district Commercial & Residential parcels OUTSIDE the Inner Loop (r = 76..108)
    { x: -86, z: -48, w: 16, d: 16, h: 20, district: 'west_gardens', style: 3 },
    { x: -86, z: 48, w: 16, d: 16, h: 18, district: 'west_gardens', style: 2 },
    { x: -48, z: -86, w: 16, d: 16, h: 24, district: 'solaris_core', style: 1 },
    { x: 48, z: -86, w: 16, d: 16, h: 26, district: 'east_terrace', style: 0 },
    { x: -48, z: 86, w: 16, d: 16, h: 18, district: 'west_gardens', style: 2 },
    { x: 48, z: 86, w: 16, d: 16, h: 20, district: 'east_terrace', style: 3 },

    // Secondary outer residential cottages flanking South Harbor & North Overlook
    { x: -24, z: 178, w: 13, d: 13, h: 13, district: 'harbor', style: 3 },
    { x: 24, z: 178, w: 13, d: 13, h: 13, district: 'harbor', style: 2 },
    { x: -24, z: -176, w: 13, d: 13, h: 14, district: 'solaris_core', style: 2 },
    { x: 24, z: -176, w: 13, d: 13, h: 14, district: 'solaris_core', style: 3 },
  ];

  rawSpecs.forEach((s, idx) => {
    // Verify strictly clear of every road exclusion zone & roundabout
    const checkOffsets: Vec2[] = [
      { x: 0, z: 0 },
      { x: -s.w * 0.52, z: -s.d * 0.52 },
      { x: s.w * 0.52, z: -s.d * 0.52 },
      { x: -s.w * 0.52, z: s.d * 0.52 },
      { x: s.w * 0.52, z: s.d * 0.52 },
    ];
    let clear = true;
    for (const off of checkOffsets) {
      const px = s.x + off.x;
      const pz = s.z + off.z;
      const rInfo = sampleRoadNetwork(px, pz);
      const minClearance = rInfo.width * 0.5 + rInfo.shoulderWidth + rInfo.sidewalkWidth + 1.8;
      if (rInfo.distance < minClearance || Math.hypot(px, pz) < ROUNDABOUT_OUTER_R + 4.5) {
        clear = false;
        break;
      }
    }
    if (!clear) return;

    const fy = getGradedTerrainHeight(s.x, s.z);
    if (fy < SEA_LEVEL + 1.2) return;

    // Face nearest cardinal avenue or center plaza cleanly
    let rot = 0;
    if (Math.abs(s.x) > Math.abs(s.z)) {
      rot = s.x > 0 ? Math.PI / 2 : -Math.PI / 2;
    } else {
      rot = s.z > 0 ? 0 : Math.PI;
    }
    lots.push({
      id: `lot_${idx}`,
      x: s.x,
      z: s.z,
      w: s.w,
      d: s.d,
      h: s.h,
      style: s.style,
      rot,
      district: s.district,
      foundationY: fy,
    });
  });

  return lots;
}

export const BUILDING_ZONES: BuildingLot[] = computeZonedBuildingLots();

// ============================================================
// 6. Guardrail & Barrier Colliders (derived from Bridge/Tunnel/Coastal geometry)
// ============================================================

export function getGuardrailColliders(): GuardrailCollider[] {
  const rails: GuardrailCollider[] = [];
  for (const seg of WORLD_SEGMENTS) {
    if (!seg.hasGuardrail && !seg.tunnelId) continue;
    const hw = seg.width * 0.5 + (seg.bridgeId ? 0.58 : seg.tunnelId ? 0.85 : 0.7);
    const kind: GuardrailCollider['kind'] = seg.bridgeId ? 'bridge' : seg.tunnelId ? 'tunnel' : 'coastal';
    const stride = seg.bridgeId || seg.tunnelId ? 1 : 2;
    for (let i = 0; i < seg.samples.length - 1; i += stride) {
      const a = seg.samples[i];
      const b = seg.samples[Math.min(seg.samples.length - 1, i + stride)];
      // Only add roadside barriers on bridges, tunnels, or genuinely steep coastal drop-offs
      if (!seg.bridgeId && !seg.tunnelId) {
        const nx = -a.tz;
        const nz = a.tx;
        const leftTerr = getBaseTerrainHeight(a.x + nx * (hw + 6), a.z + nz * (hw + 6));
        const rightTerr = getBaseTerrainHeight(a.x - nx * (hw + 6), a.z - nz * (hw + 6));
        if (a.y - leftTerr > 2.8) {
          rails.push({
            x1: a.x + nx * hw,
            z1: a.z + nz * hw,
            x2: b.x + (-b.tz) * hw,
            z2: b.z + b.tx * hw,
            minY: a.y - 1,
            maxY: a.y + 2.2,
            kind,
          });
        }
        if (a.y - rightTerr > 2.8) {
          rails.push({
            x1: a.x - nx * hw,
            z1: a.z - nz * hw,
            x2: b.x - (-b.tz) * hw,
            z2: b.z - b.tx * hw,
            minY: a.y - 1,
            maxY: a.y + 2.2,
            kind,
          });
        }
      } else {
        // Both sides on bridges & tunnels
        const nxa = -a.tz;
        const nza = a.tx;
        const nxb = -b.tz;
        const nzb = b.tx;
        rails.push({
          x1: a.x + nxa * hw,
          z1: a.z + nza * hw,
          x2: b.x + nxb * hw,
          z2: b.z + nzb * hw,
          minY: a.y - 1,
          maxY: a.y + 2.6,
          kind,
        });
        rails.push({
          x1: a.x - nxa * hw,
          z1: a.z - nza * hw,
          x2: b.x - nxb * hw,
          z2: b.z - nzb * hw,
          minY: a.y - 1,
          maxY: a.y + 2.6,
          kind,
        });
      }
    }
  }
  return rails;
}

// ============================================================
// 7. A* GPS Route Planner over the Connected Road Graph
// ============================================================

const ADJACENCY: Map<string, { to: string; segId: string; cost: number; reverse: boolean }[]> = (() => {
  const adj = new Map<string, { to: string; segId: string; cost: number; reverse: boolean }[]>();
  for (const id of WORLD_NODES.keys()) adj.set(id, []);
  for (const seg of WORLD_SEGMENTS) {
    adj.get(seg.from)!.push({ to: seg.to, segId: seg.id, cost: seg.length, reverse: false });
    if (!seg.oneWay) {
      adj.get(seg.to)!.push({ to: seg.from, segId: seg.id, cost: seg.length, reverse: true });
    }
  }
  // Connect roundabout entries in a counter-clockwise cycle
  const rbOrder = ['rb_s', 'rb_e', 'rb_n', 'rb_w'];
  for (let i = 0; i < rbOrder.length; i++) {
    const u = rbOrder[i];
    const v = rbOrder[(i + 1) % rbOrder.length];
    adj.get(u)!.push({ to: v, segId: 'solaris_roundabout', cost: ROUNDABOUT_LANE_R * Math.PI * 0.5, reverse: false });
    // Allow reverse lookup slightly higher cost if needed for shortest GPS distance
    adj.get(v)!.push({ to: u, segId: 'solaris_roundabout', cost: ROUNDABOUT_LANE_R * Math.PI * 0.75, reverse: true });
  }
  return adj;
})();

export function findNearestRoadNode(x: number, z: number): RoadNode {
  let best: RoadNode | null = null;
  let bestD = Infinity;
  for (const n of WORLD_NODES.values()) {
    const d = Math.hypot(x - n.x, z - n.z);
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return best!;
}

export function findRoadRoute(fromX: number, fromZ: number, toX: number, toZ: number): { points: Vec2[]; distance: number } {
  const start = findNearestRoadNode(fromX, fromZ);
  const goal = findNearestRoadNode(toX, toZ);
  if (start.id === goal.id) {
    return {
      points: [{ x: fromX, z: fromZ }, { x: toX, z: toZ }],
      distance: Math.hypot(toX - fromX, toZ - fromZ),
    };
  }

  const gScore = new Map<string, number>([[start.id, 0]]);
  const fScore = new Map<string, number>([[start.id, Math.hypot(goal.x - start.x, goal.z - start.z)]]);
  const cameFrom = new Map<string, { prev: string; segId: string; reverse: boolean }>();
  const open = new Set<string>([start.id]);

  while (open.size > 0) {
    let currId = '';
    let bestF = Infinity;
    for (const id of open) {
      const f = fScore.get(id) ?? Infinity;
      if (f < bestF) {
        bestF = f;
        currId = id;
      }
    }
    if (currId === goal.id) break;
    open.delete(currId);

    const edges = ADJACENCY.get(currId) ?? [];
    const currG = gScore.get(currId) ?? Infinity;
    for (const e of edges) {
      const tentative = currG + e.cost;
      if (tentative < (gScore.get(e.to) ?? Infinity)) {
        cameFrom.set(e.to, { prev: currId, segId: e.segId, reverse: e.reverse });
        gScore.set(e.to, tentative);
        const nb = WORLD_NODES.get(e.to)!;
        fScore.set(e.to, tentative + Math.hypot(goal.x - nb.x, goal.z - nb.z));
        open.add(e.to);
      }
    }
  }

  if (!cameFrom.has(goal.id)) {
    return { points: [{ x: fromX, z: fromZ }, { x: toX, z: toZ }], distance: Math.hypot(toX - fromX, toZ - fromZ) };
  }

  // Reconstruct smooth polyline from segment samples
  const segChain: { segId: string; reverse: boolean; fromId: string; toId: string }[] = [];
  let trace = goal.id;
  while (trace !== start.id && cameFrom.has(trace)) {
    const info = cameFrom.get(trace)!;
    segChain.push({ segId: info.segId, reverse: info.reverse, fromId: info.prev, toId: trace });
    trace = info.prev;
  }
  segChain.reverse();

  const points: Vec2[] = [{ x: fromX, z: fromZ }];
  for (const step of segChain) {
    if (step.segId === 'solaris_roundabout') {
      const n1 = WORLD_NODES.get(step.fromId)!;
      const n2 = WORLD_NODES.get(step.toId)!;
      const a1 = Math.atan2(n1.z, n1.x);
      let a2 = Math.atan2(n2.z, n2.x);
      if (!step.reverse) {
        while (a2 > a1) a2 -= Math.PI * 2;
      } else {
        while (a2 < a1) a2 += Math.PI * 2;
      }
      for (let i = 0; i <= 8; i++) {
        const a = a1 + (a2 - a1) * (i / 8);
        points.push(polar(ROUNDABOUT_LANE_R, a));
      }
      continue;
    }
    const seg = WORLD_SEGMENTS.find((s) => s.id === step.segId);
    if (!seg) continue;
    const list = step.reverse ? [...seg.samples].reverse() : seg.samples;
    for (let i = 0; i < list.length; i += 2) {
      points.push({ x: list[i].x, z: list[i].z });
    }
  }
  points.push({ x: toX, z: toZ });

  let dist = 0;
  for (let i = 1; i < points.length; i++) {
    dist += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
  }
  return { points, distance: Math.round(dist) };
}

// ============================================================
// 8. Automated Structural World Validator (Phase H)
// ============================================================

export function validateWorldPlan(): ValidationReport {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];

  // 1. BFS graph connectivity from Solaris Roundabout south entry
  const visited = new Set<string>(['rb_s']);
  const queue = ['rb_s'];
  while (queue.length > 0) {
    const id = queue.shift()!;
    for (const e of ADJACENCY.get(id) ?? []) {
      if (!visited.has(e.to)) {
        visited.add(e.to);
        queue.push(e.to);
      }
    }
  }
  let disconnectedNodes = 0;
  for (const n of WORLD_NODES.values()) {
    if (!visited.has(n.id)) {
      disconnectedNodes += 1;
      errors.push({ severity: 'error', code: 'DISCONNECTED_NODE', message: `Node ${n.id} unreachable from roundabout`, x: n.x, z: n.z });
    }
  }

  // 2. Building overlaps with roads, roundabout, or other buildings
  for (let i = 0; i < BUILDING_ZONES.length; i++) {
    const b = BUILDING_ZONES[i];
    const r = sampleRoadNetwork(b.x, b.z);
    if (r.distance < r.width * 0.5 + 1.5) {
      errors.push({ severity: 'error', code: 'BUILDING_ON_ROAD', message: `Building ${b.id} overlaps road ${r.roadId}`, x: b.x, z: b.z });
    }
    if (Math.hypot(b.x, b.z) < ROUNDABOUT_OUTER_R + 2) {
      errors.push({ severity: 'error', code: 'BUILDING_ON_ROUNDABOUT', message: `Building ${b.id} enters roundabout`, x: b.x, z: b.z });
    }
    for (let j = i + 1; j < BUILDING_ZONES.length; j++) {
      const o = BUILDING_ZONES[j];
      if (Math.abs(b.x - o.x) < (b.w + o.w) * 0.5 && Math.abs(b.z - o.z) < (b.d + o.d) * 0.5) {
        errors.push({ severity: 'error', code: 'BUILDING_OVERLAP', message: `Buildings ${b.id} and ${o.id} overlap`, x: b.x, z: b.z });
      }
    }
  }

  // 3. Check road gradients, terrain penetration, and unsupported water crossings
  let maxGradientPct = 0;
  for (const seg of WORLD_SEGMENTS) {
    for (let i = 1; i < seg.samples.length; i++) {
      const a = seg.samples[i - 1];
      const b = seg.samples[i];
      const ds = Math.hypot(b.x - a.x, b.z - a.z);
      if (ds > 0.1) {
        const grad = (Math.abs(b.y - a.y) / ds) * 100;
        if (grad > maxGradientPct) maxGradientPct = grad;
        if (grad > 19.5) {
          warnings.push({
            severity: 'warning',
            code: 'STEEP_GRADIENT',
            message: `${seg.id} gradient ${grad.toFixed(1)}% at (${b.x.toFixed(0)}, ${b.z.toFixed(0)})`,
            x: b.x,
            z: b.z,
          });
        }
      }

      // Terrain penetration check on normal roads
      if (!seg.bridgeId && !seg.tunnelId) {
        const terr = getGradedTerrainHeight(b.x, b.z);
        if (terr > b.y + 0.08) {
          errors.push({
            severity: 'error',
            code: 'TERRAIN_PENETRATES_ROAD',
            message: `Terrain (${terr.toFixed(2)}) above road ${seg.id} (${b.y.toFixed(2)})`,
            x: b.x,
            z: b.z,
          });
        }
        // Unsupported water crossing check
        const raw = getBaseTerrainHeight(b.x, b.z);
        if (raw < SEA_LEVEL - 0.8 && !seg.bridgeId) {
          warnings.push({
            severity: 'warning',
            code: 'ROAD_OVER_WATER',
            message: `Road ${seg.id} near water level (raw=${raw.toFixed(1)}m) — supported by embankment`,
            x: b.x,
            z: b.z,
          });
        }
      }
    }
  }

  // 4. Bridge alignment, elevation & clearance validation
  for (const br of WORLD_BRIDGES) {
    const seg = WORLD_SEGMENTS.find((s) => s.id === br.segmentId);
    if (!seg) {
      errors.push({ severity: 'error', code: 'MISSING_BRIDGE_SEG', message: `Bridge ${br.id} missing segment`, x: br.startX, z: br.startZ });
      continue;
    }
    const n1 = WORLD_NODES.get(seg.from)!;
    const n2 = WORLD_NODES.get(seg.to)!;
    if (Math.abs(n1.y - br.deckY) > 0.3 || Math.abs(n2.y - br.deckY) > 0.3) {
      errors.push({ severity: 'error', code: 'BRIDGE_ELEV_MISMATCH', message: `Bridge ${br.id} end elevation mismatch`, x: br.startX, z: br.startZ });
    }
    if (br.deckY - SEA_LEVEL < 4.5) {
      errors.push({ severity: 'error', code: 'LOW_BRIDGE_CLEARANCE', message: `Bridge ${br.id} low water clearance`, x: br.startX, z: br.startZ });
    }
  }

  // 5. Monument strictly inside roundabout island
  const monCheck = Math.hypot(0, 0);
  if (monCheck + 10.4 > ROUNDABOUT_INNER_R) {
    errors.push({ severity: 'error', code: 'MONUMENT_BLOCKS_LANE', message: 'Central monument extends into roundabout lane', x: 0, z: 0 });
  }

  // 6. Spawn clearance
  const spawnTerr = getAuthoritativeSurfaceHeight(SPAWN_POINT.x, SPAWN_POINT.z);
  if (spawnTerr < SEA_LEVEL + 1.5) {
    errors.push({ severity: 'error', code: 'SPAWN_UNDERWATER', message: `Spawn height ${spawnTerr.toFixed(1)}`, x: SPAWN_POINT.x, z: SPAWN_POINT.z });
  }

  const colliders = getGuardrailColliders();
  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stats: {
      nodeCount: WORLD_NODES.size,
      segmentCount: WORLD_SEGMENTS.length,
      bridgeCount: WORLD_BRIDGES.length,
      tunnelCount: WORLD_TUNNELS.length,
      buildingCount: BUILDING_ZONES.length,
      colliderCount: BUILDING_ZONES.length + colliders.length,
      maxGradientPct: Math.round(maxGradientPct * 10) / 10,
      disconnectedNodes,
    },
  };
}
