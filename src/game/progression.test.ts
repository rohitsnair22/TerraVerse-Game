import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACHIEVEMENTS,
  MISSIONS,
  VEHICLES,
  addXp,
  createDefaultSave,
  evaluateMissionsAndAchievements,
  getActiveMission,
  purchaseVehicle,
  xpForLevel,
} from './progression';

test('XP leveling carries overflow correctly across multiple levels', () => {
  const base = createDefaultSave();
  const req1 = xpForLevel(1);
  const res = addXp(base, req1 + 40);
  assert.equal(res.save.level, 2);
  assert.equal(res.save.xp, 40);
  assert.equal(res.leveledUp, true);
});

test('mission and achievement evaluation grants rewards once', () => {
  const base = createDefaultSave();
  base.discoveredLandmarks = ['solaris_plaza', 'grand_river_bridge'];
  const first = evaluateMissionsAndAchievements(base);
  assert.ok(first.newlyCompletedMissions.some((m) => m.id === 'm_discover_first'));
  assert.ok(first.newlyUnlockedAchievements.some((a) => a.id === 'a_first_landmark'));
  const coinsAfter = first.save.coins;
  assert.ok(coinsAfter > base.coins);

  // Re-evaluating must not double-grant rewards
  const second = evaluateMissionsAndAchievements(first.save);
  assert.equal(second.newlyCompletedMissions.length, 0);
  assert.equal(second.newlyUnlockedAchievements.length, 0);
  assert.equal(second.save.coins, coinsAfter);
});

test('vehicle purchasing validates credits and unlocks Garage Builder achievement', () => {
  const base = createDefaultSave();
  const fail = purchaseVehicle(base, 'solstice_ev');
  assert.equal(fail.ok, false);
  assert.equal(fail.save.ownedVehicles.length, 1);

  base.coins = VEHICLES.vanguard_suv.price + 50;
  const ok = purchaseVehicle(base, 'vanguard_suv');
  assert.equal(ok.ok, true);
  assert.ok(ok.save.ownedVehicles.includes('vanguard_suv'));
  assert.equal(ok.save.activeVehicle, 'vanguard_suv');
  assert.equal(ok.save.coins, 50);
  assert.ok(ok.save.unlockedAchievements.includes('a_collector'));
});

test('active mission advances cleanly when earlier missions are completed', () => {
  const base = createDefaultSave();
  const m0 = getActiveMission(base);
  assert.equal(m0?.def.id, MISSIONS[0].id);

  base.completedMissions.push(MISSIONS[0].id);
  const m1 = getActiveMission(base);
  assert.equal(m1?.def.id, MISSIONS[1].id);
  assert.ok(ACHIEVEMENTS.length >= 6);
});
