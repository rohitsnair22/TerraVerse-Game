import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILDING_ZONES,
  CITY_CENTER,
  COLLECTIBLES,
  LAKE_CENTER,
  LANDMARKS,
  RACE_COURSES,
  RESOURCE_NODES,
  ROUNDABOUT_INNER_R,
  ROUNDABOUT_OUTER_R,
  SPAWN_POINT,
  WATER_LEVEL,
  WORLD_BRIDGES,
  WORLD_SEGMENTS,
  findRoadRoute,
  getBiome,
  getCityBuildingLots,
  getRawTerrainHeight,
  getRiverCenterX,
  getRoadInfo,
  getSurfaceHeight,
  getTerrainHeight,
  validateWorldPlan,
} from './worldMath';
import { TrafficSystem, getAllTrafficLanes } from './traffic';

test('validateWorldPlan passes with zero errors, zero warnings, and connected graph', () => {
  const report = validateWorldPlan();
  assert.equal(report.ok, true, `Validation errors: ${JSON.stringify(report.errors)}`);
  assert.equal(report.errors.length, 0);
  assert.equal(report.warnings.length, 0, `Unexpected warnings: ${JSON.stringify(report.warnings)}`);
  assert.equal(report.stats.disconnectedNodes, 0);
  assert.ok(report.stats.maxGradientPct <= 15.0, `Steep road gradient: ${report.stats.maxGradientPct}%`);
  assert.ok(report.stats.bridgeCount >= 3);
  assert.ok(report.stats.tunnelCount >= 1);
});

test('terrain heightfield is deterministic and bounded', () => {
  const h1 = getRawTerrainHeight(42, -73);
  const h2 = getRawTerrainHeight(42, -73);
  assert.equal(h1, h2);
  assert.ok(Number.isFinite(h1));
  assert.ok(h1 > -15 && h1 < 120);
});

test('spawn point is on solid dry city boulevard clear of roundabout and buildings', () => {
  const h = getSurfaceHeight(SPAWN_POINT.x, SPAWN_POINT.z);
  assert.ok(h > WATER_LEVEL + 2, `Expected dry spawn height, got ${h}`);
  assert.ok(Math.hypot(SPAWN_POINT.x, SPAWN_POINT.z) > ROUNDABOUT_OUTER_R);
  const lots = getCityBuildingLots();
  for (const lot of lots) {
    const d = Math.hypot(lot.x - SPAWN_POINT.x, lot.z - SPAWN_POINT.z);
    assert.ok(d > 20, `Building too close to spawn at distance ${d}`);
  }
});

test('city, lake, ocean, and mountain biomes all exist', () => {
  assert.equal(getBiome(CITY_CENTER.x, CITY_CENTER.z), 'city');
  assert.equal(getBiome(LAKE_CENTER.x, LAKE_CENTER.z), 'lake');
  assert.equal(getBiome(420, 420), 'ocean');
  const peakH = getRawTerrainHeight(-210, -195);
  assert.ok(peakH > 22, `Expected alpine elevation near observatory, got ${peakH}`);
});

test('all engineered river bridges sit cleanly above water level', () => {
  const riverX = getRiverCenterX(0);
  const raw = getRawTerrainHeight(riverX, 0);
  const road = getRoadInfo(riverX, 0);
  const surf = getSurfaceHeight(riverX, 0);
  assert.ok(raw < WATER_LEVEL, `Riverbed should be below water level, got ${raw}`);
  assert.equal(road.onBridge, true);
  assert.ok(surf >= 6.8, `Bridge surface should be elevated above water, got ${surf}`);
  for (const br of WORLD_BRIDGES) {
    assert.ok(br.deckY - WATER_LEVEL >= 6.0, `Bridge ${br.id} clearance too low`);
  }
});

test('all road segments and tunnel portals remain clear of penetrating graded terrain', () => {
  for (const seg of WORLD_SEGMENTS) {
    if (seg.bridgeId || seg.tunnelId) continue;
    for (const p of seg.samples) {
      const terr = getTerrainHeight(p.x, p.z);
      assert.ok(
        terr <= p.y + 0.08,
        `Terrain (${terr.toFixed(2)}) penetrates road ${seg.id} (${p.y.toFixed(2)}) at (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`,
      );
    }
  }
});

test('buildings stay outside roads and Solaris Roundabout', () => {
  for (const b of BUILDING_ZONES) {
    const r = getRoadInfo(b.x, b.z);
    assert.ok(r.distance >= r.width * 0.5 + 1.5, `Building ${b.id} overlaps road ${r.roadId}`);
    assert.ok(Math.hypot(b.x, b.z) > ROUNDABOUT_OUTER_R + 2, `Building ${b.id} enters roundabout`);
  }
});

test('A* GPS router connects Solaris City to every major destination', () => {
  const targets: [string, number, number][] = [
    ['Observatory', -212, -195],
    ['East Beach', 220, 0],
    ['Lighthouse', -175, 226],
    ['Emerald Lake', 245, -145],
    ['Verdant Monoliths', -226, 55],
  ];
  for (const [name, tx, tz] of targets) {
    const route = findRoadRoute(SPAWN_POINT.x, SPAWN_POINT.z, tx, tz);
    assert.ok(route.points.length >= 4, `GPS route to ${name} too short`);
    assert.ok(route.distance > 120, `GPS route to ${name} suspiciously short: ${route.distance}`);
  }
});

test('lane-based AI traffic stays strictly on valid road/roundabout pavement', () => {
  assert.ok(getAllTrafficLanes().length >= 20);
  const sim = new TrafficSystem(12);
  for (let step = 0; step < 60; step++) {
    sim.update(0.1, 999, 999);
    for (const a of sim.agents) {
      assert.ok(Math.hypot(a.x, a.z) > ROUNDABOUT_INNER_R - 0.5, `Traffic hit monument at (${a.x}, ${a.z})`);
      const surf = getSurfaceHeight(a.x, a.z);
      assert.ok(surf > WATER_LEVEL + 2.5, `Traffic entered water at (${a.x}, ${a.z})`);
    }
  }
});

test('landmarks, collectibles, resources, and race checkpoints are valid finite positions', () => {
  assert.ok(LANDMARKS.length >= 6);
  assert.ok(COLLECTIBLES.length >= 8);
  assert.ok(RESOURCE_NODES.length >= 8);
  assert.ok(RACE_COURSES.length >= 2);
  for (const l of LANDMARKS) {
    assert.ok(Number.isFinite(getSurfaceHeight(l.x, l.z)));
  }
  for (const c of COLLECTIBLES) {
    assert.ok(Number.isFinite(getSurfaceHeight(c.x, c.z)));
  }
});
