import {
  ROUNDABOUT_DECK_Y,
  ROUNDABOUT_LANE_R,
  WORLD_NODES,
  WORLD_SEGMENTS,
  type RoadSamplePoint,
} from './worldPlan';

/**
 * Pure Lane-Based AI Traffic System (Phase F)
 *
 * Uses the exact same authoritative WORLD_SEGMENTS & ROUNDABOUT_LANE_R graph as rendering,
 * physics, and GPS routing. Vehicles stay strictly in right-hand driving lanes, stop at
 * roundabout traffic signals, space cleanly behind ahead vehicles and the player, and
 * NEVER cut across buildings, sidewalks, monuments, or water.
 */

export interface TrafficLanePoint {
  x: number;
  y: number;
  z: number;
  tx: number;
  tz: number;
  s: number;
}

export interface TrafficLane {
  id: string;
  segmentId: string;
  fromNode: string;
  toNode: string;
  speedLimit: number;
  points: TrafficLanePoint[];
  length: number;
  isRoundabout?: boolean;
}

export interface TrafficAgent {
  id: number;
  laneId: string;
  s: number;
  speed: number;
  maxSpeed: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  stopped: boolean;
}

export interface SignalState {
  phase: 'NS' | 'EW';
  timer: number;
}

const LANE_CACHE: { lanes: Map<string, TrafficLane>; byFromNode: Map<string, TrafficLane[]> } = (() => {
  const lanes = new Map<string, TrafficLane>();
  const byFromNode = new Map<string, TrafficLane[]>();

  const register = (lane: TrafficLane) => {
    lanes.set(lane.id, lane);
    if (!byFromNode.has(lane.fromNode)) byFromNode.set(lane.fromNode, []);
    byFromNode.get(lane.fromNode)!.push(lane);
  };

  // Build offset right-hand lanes for every road segment (skip steep off-road dead ends for smoother loops)
  const buildOffsetLane = (
    id: string,
    segmentId: string,
    fromNode: string,
    toNode: string,
    src: RoadSamplePoint[],
    laneOffset: number,
    speedLimit: number,
  ) => {
    const pts: TrafficLanePoint[] = [];
    let s = 0;
    for (let i = 0; i < src.length; i++) {
      const p = src[i];
      // Right-hand perpendicular vector for tangent (tx, tz): ( -tz, tx ) points right in X-Z (where +Z is south, forward -Z -> right +X)
      const rx = -p.tz;
      const rz = p.tx;
      const x = p.x + rx * laneOffset;
      const z = p.z + rz * laneOffset;
      if (i > 0) {
        s += Math.hypot(x - pts[i - 1].x, z - pts[i - 1].z);
      }
      pts.push({ x, y: p.y, z, tx: p.tx, tz: p.tz, s });
    }
    register({ id, segmentId, fromNode, toNode, speedLimit, points: pts, length: Math.max(1, s) });
  };

  for (const seg of WORLD_SEGMENTS) {
    // Allow traffic on highways, boulevards, streets, bridges, tunnels (and loop-friendly spurs stay clean)
    if (seg.kind === 'spur' || seg.kind === 'mountain' || seg.kind === 'coastal') continue;
    const offset = Math.min(seg.width * 0.24, 3.1);
    buildOffsetLane(`${seg.id}_fwd`, seg.id, seg.from, seg.to, seg.samples, offset, seg.speedLimit * 0.72);
    if (!seg.oneWay) {
      const rev = [...seg.samples].reverse().map((p) => ({ ...p, tx: -p.tx, tz: -p.tz }));
      buildOffsetLane(`${seg.id}_rev`, seg.id, seg.to, seg.from, rev, offset, seg.speedLimit * 0.72);
    }
  }

  // Build counter-clockwise Solaris Roundabout ring lanes connecting rb_s -> rb_e -> rb_n -> rb_w
  const rbEntries: { id: string; angle: number }[] = [
    { id: 'rb_s', angle: Math.PI / 2 },
    { id: 'rb_e', angle: 0 },
    { id: 'rb_n', angle: -Math.PI / 2 },
    { id: 'rb_w', angle: Math.PI },
  ];
  for (let i = 0; i < rbEntries.length; i++) {
    const a = rbEntries[i];
    const b = rbEntries[(i + 1) % rbEntries.length];
    let a1 = a.angle;
    let a2 = b.angle;
    // Counter-clockwise in screen/top-down (decreasing angle from +pi/2 -> 0 -> -pi/2 -> -pi)
    while (a2 > a1) a2 -= Math.PI * 2;
    const pts: TrafficLanePoint[] = [];
    const steps = 10;
    let s = 0;
    for (let k = 0; k <= steps; k++) {
      const ang = a1 + (a2 - a1) * (k / steps);
      const x = Math.cos(ang) * ROUNDABOUT_LANE_R;
      const z = Math.sin(ang) * ROUNDABOUT_LANE_R;
      // Tangent for decreasing angle: (sin(ang), -cos(ang))
      const tx = Math.sin(ang);
      const tz = -Math.cos(ang);
      if (k > 0) s += Math.hypot(x - pts[k - 1].x, z - pts[k - 1].z);
      pts.push({ x, y: ROUNDABOUT_DECK_Y, z, tx, tz, s });
    }
    register({
      id: `rb_${a.id}_to_${b.id}`,
      segmentId: 'solaris_roundabout',
      fromNode: a.id,
      toNode: b.id,
      speedLimit: 9.2,
      points: pts,
      length: Math.max(1, s),
      isRoundabout: true,
    });
  }

  return { lanes, byFromNode };
})();

export function getAllTrafficLanes(): TrafficLane[] {
  return Array.from(LANE_CACHE.lanes.values());
}

function sampleLaneAt(lane: TrafficLane, s: number): { x: number; y: number; z: number; tx: number; tz: number } {
  const pts = lane.points;
  const clamped = Math.max(0, Math.min(lane.length, s));
  for (let i = 1; i < pts.length; i++) {
    if (pts[i].s >= clamped) {
      const a = pts[i - 1];
      const b = pts[i];
      const ds = Math.max(0.001, b.s - a.s);
      const t = (clamped - a.s) / ds;
      const tx = a.tx + (b.tx - a.tx) * t;
      const tz = a.tz + (b.tz - a.tz) * t;
      const len = Math.hypot(tx, tz) || 1;
      return {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        z: a.z + (b.z - a.z) * t,
        tx: tx / len,
        tz: tz / len,
      };
    }
  }
  const last = pts[pts.length - 1];
  return { x: last.x, y: last.y, z: last.z, tx: last.tx, tz: last.tz };
}

export class TrafficSystem {
  public agents: TrafficAgent[] = [];
  public signal: SignalState = { phase: 'NS', timer: 0 };

  constructor(agentCount = 12) {
    const laneList = getAllTrafficLanes();
    // Spread cars across ring highway, bridges, boulevards, and roundabout evenly
    const preferred = laneList.filter(
      (l) =>
        l.segmentId.startsWith('ring_') ||
        l.segmentId.startsWith('bridge_') ||
        l.segmentId.startsWith('tunnel_') ||
        l.segmentId.startsWith('blvd_') ||
        l.segmentId.startsWith('street_'),
    );
    const pool = preferred.length >= agentCount ? preferred : laneList;
    for (let i = 0; i < agentCount; i++) {
      const lane = pool[Math.floor((i / agentCount) * pool.length) % pool.length];
      const s = lane.length * ((i * 0.37) % 0.8 + 0.1);
      const pose = sampleLaneAt(lane, s);
      this.agents.push({
        id: i,
        laneId: lane.id,
        s,
        speed: lane.speedLimit * 0.7,
        maxSpeed: lane.speedLimit * (0.85 + (i % 3) * 0.1),
        x: pose.x,
        y: pose.y,
        z: pose.z,
        yaw: Math.atan2(-pose.tx, -pose.tz),
        stopped: false,
      });
    }
  }

  public update(dt: number, playerX: number, playerZ: number): void {
    // Smooth 14s traffic light cycle at Solaris Roundabout approaches
    this.signal.timer += dt;
    if (this.signal.timer > 14) {
      this.signal.timer = 0;
      this.signal.phase = this.signal.phase === 'NS' ? 'EW' : 'NS';
    }

    for (let i = 0; i < this.agents.length; i++) {
      const a = this.agents[i];
      const lane = LANE_CACHE.lanes.get(a.laneId);
      if (!lane) continue;

      let targetSpeed = Math.min(a.maxSpeed, lane.speedLimit);

      // 1. Traffic signal yield at Solaris Roundabout approaches
      const nearEnd = lane.length - a.s < 8.5;
      if (nearEnd && !lane.isRoundabout) {
        const isNSApproach = lane.toNode === 'rb_n' || lane.toNode === 'rb_s';
        const isEWApproach = lane.toNode === 'rb_e' || lane.toNode === 'rb_w';
        if ((isNSApproach && this.signal.phase !== 'NS') || (isEWApproach && this.signal.phase !== 'EW')) {
          targetSpeed = 0;
        }
      }

      // 2. Yield smoothly for player / player vehicle right ahead
      const fx = -Math.sin(a.yaw);
      const fz = -Math.cos(a.yaw);
      const pdx = playerX - a.x;
      const pdz = playerZ - a.z;
      const pDist = Math.hypot(pdx, pdz);
      if (pDist < 12.5) {
        const dot = (pdx * fx + pdz * fz) / Math.max(0.01, pDist);
        if (dot > 0.55) {
          targetSpeed = Math.min(targetSpeed, pDist < 7.2 ? 0 : targetSpeed * 0.35);
        }
      }

      // 3. Yield for other traffic agents directly ahead (no overlapping cars)
      for (let j = 0; j < this.agents.length; j++) {
        if (i === j) continue;
        const o = this.agents[j];
        const odx = o.x - a.x;
        const odz = o.z - a.z;
        const oDist = Math.hypot(odx, odz);
        if (oDist < 11.0) {
          const dot = (odx * fx + odz * fz) / Math.max(0.01, oDist);
          if (dot > 0.65) {
            targetSpeed = Math.min(targetSpeed, oDist < 6.8 ? 0 : o.speed * 0.65);
          }
        }
      }

      // Smooth acceleration / braking
      const rate = targetSpeed < a.speed ? 12.0 : 5.5;
      if (a.speed < targetSpeed) a.speed = Math.min(targetSpeed, a.speed + rate * dt);
      else a.speed = Math.max(targetSpeed, a.speed - rate * dt);
      a.stopped = a.speed < 0.4;

      a.s += a.speed * dt;

      // Transition cleanly across connected graph lanes without ever leaving pavement
      if (a.s >= lane.length) {
        const nextCandidates = (LANE_CACHE.byFromNode.get(lane.toNode) ?? []).filter(
          // Never make an instant U-turn onto the exact opposite side of the same road segment
          (cand) => cand.segmentId !== lane.segmentId,
        );
        const pool = nextCandidates.length > 0 ? nextCandidates : (LANE_CACHE.byFromNode.get(lane.toNode) ?? []);
        if (pool.length > 0) {
          // Deterministic pleasant route mixing based on agent id & lap count
          const idx = (a.id + Math.floor(a.s + i + this.signal.timer)) % pool.length;
          const next = pool[idx];
          a.laneId = next.id;
          a.s = Math.min(0.6, next.length * 0.05);
        } else {
          a.s = 0;
        }
      }

      const activeLane = LANE_CACHE.lanes.get(a.laneId) ?? lane;
      const pose = sampleLaneAt(activeLane, a.s);
      a.x = pose.x;
      a.y = pose.y;
      a.z = pose.z;
      const targetYaw = Math.atan2(-pose.tx, -pose.tz);
      let dYaw = targetYaw - a.yaw;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      a.yaw += dYaw * Math.min(1, dt * 8.5);
    }
  }

  public getDebugNodeCount(): number {
    return WORLD_NODES.size;
  }
}
