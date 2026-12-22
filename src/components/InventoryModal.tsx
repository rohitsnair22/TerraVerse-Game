import { useState } from 'react';
import { X, Check, Lock } from 'lucide-react';
import type { ResourceKind, SaveData, VehicleId } from '../game/types';
import {
  ACHIEVEMENTS,
  MISSIONS,
  RESOURCE_META,
  VEHICLES,
  getMissionProgress,
  purchaseVehicle,
} from '../game/progression';

interface InventoryModalProps {
  save: SaveData;
  onClose: () => void;
  onVehicleAction: (vehicleId: VehicleId, updatedSave: SaveData) => void;
}

type TabId = 'garage' | 'inventory' | 'missions' | 'achievements';

export function InventoryModal({ save, onClose, onVehicleAction }: InventoryModalProps) {
  const [tab, setTab] = useState<TabId>('garage');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleVehicleClick = (id: VehicleId) => {
    setErrorMsg(null);
    const result = purchaseVehicle(save, id);
    if (!result.ok) {
      setErrorMsg(result.reason ?? 'Cannot unlock vehicle.');
      return;
    }
    onVehicleAction(id, result.save);
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/72 p-4 md:p-8">
      <div className="hud-panel-solid rounded-lg w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/12">
          <div className="flex items-center gap-6">
            <h2 className="text-lg font-semibold text-white" style={{ fontFamily: 'var(--font-display)' }}>
              Explorer Hub
            </h2>
            <div className="text-xs font-mono tabular-nums text-amber-400">
              {save.coins} cr · Level {save.level}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close explorer hub"
            className="p-2 text-slate-300 hover:text-white rounded hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Segmented tabs */}
        <div className="flex items-center gap-1 px-5 py-2.5 border-b border-white/10 bg-black/20">
          {(
            [
              ['garage', 'Garage'],
              ['inventory', 'Inventory'],
              ['missions', 'Missions'],
              ['achievements', 'Achievements'],
            ] as [TabId, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id);
                setErrorMsg(null);
              }}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                tab === id
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white hover:bg-white/8'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {errorMsg && (
            <div className="mb-4 px-3.5 py-2 text-xs rounded border border-rose-400/40 bg-rose-500/15 text-rose-200">
              {errorMsg}
            </div>
          )}

          {tab === 'garage' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {(Object.keys(VEHICLES) as VehicleId[]).map((vid) => {
                const v = VEHICLES[vid];
                const owned = save.ownedVehicles.includes(vid);
                const active = save.activeVehicle === vid;
                return (
                  <div
                    key={vid}
                    className={`rounded-md border p-4 flex flex-col justify-between gap-4 ${
                      active ? 'border-amber-400 bg-white/6' : 'border-white/12 bg-white/3'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-400">{v.category}</span>
                        <span
                          className="w-4 h-4 rounded-sm border border-white/25"
                          style={{ backgroundColor: `#${v.color.toString(16).padStart(6, '0')}` }}
                          aria-hidden="true"
                        />
                      </div>
                      <h3 className="text-base font-semibold text-white mt-1">{v.name}</h3>
                      <p className="text-xs text-slate-300 mt-1 leading-relaxed">{v.description}</p>

                      <div className="mt-4 space-y-2 text-[11px]">
                        {[
                          ['Top Speed', v.topSpeed / 56],
                          ['Acceleration', v.acceleration / 36],
                          ['Handling', v.handling / 2.8],
                          ['Off-Road Grip', v.offroadGrip],
                        ].map(([label, val]) => (
                          <div key={label as string}>
                            <div className="flex justify-between text-slate-300 mb-0.5">
                              <span>{label}</span>
                              <span className="font-mono tabular-nums">{Math.round((val as number) * 100)}</span>
                            </div>
                            <div className="h-1 bg-white/12 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-amber-400"
                                style={{ width: `${Math.min(100, Math.round((val as number) * 100))}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleVehicleClick(vid)}
                      className={`w-full py-2 px-3 text-xs font-semibold rounded cursor-pointer transition-colors ${
                        active
                          ? 'bg-sky-500 text-slate-950 hover:bg-sky-400'
                          : owned
                            ? 'bg-white/12 text-white hover:bg-white/20'
                            : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                      }`}
                    >
                      {active ? 'Spawn Nearby' : owned ? 'Select & Spawn' : `Unlock · ${v.price} cr`}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'inventory' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {(Object.keys(RESOURCE_META) as ResourceKind[]).map((kind) => {
                const count = save.inventory[kind] ?? 0;
                const meta = RESOURCE_META[kind];
                return (
                  <div
                    key={kind}
                    className="rounded-md border border-white/12 bg-white/3 p-4 flex items-center justify-between"
                  >
                    <div>
                      <div className="text-sm font-semibold text-white">{meta.name}</div>
                      <div className="text-xs text-slate-400 mt-0.5">Value: {meta.unitValue} cr each</div>
                    </div>
                    <div className="text-2xl font-mono font-bold tabular-nums text-amber-400">{count}</div>
                  </div>
                );
              })}
              <div className="rounded-md border border-white/12 bg-white/3 p-4 flex items-center justify-between">
                <div>
                  <div className="text-sm font-semibold text-white">Distance Walked</div>
                  <div className="text-xs text-slate-400 mt-0.5">On-foot exploration</div>
                </div>
                <div className="text-xl font-mono font-bold tabular-nums text-sky-300">
                  {Math.round(save.stats.distanceWalked)} m
                </div>
              </div>
              <div className="rounded-md border border-white/12 bg-white/3 p-4 flex items-center justify-between">
                <div>
                  <div className="text-sm font-semibold text-white">Distance Driven</div>
                  <div className="text-xs text-slate-400 mt-0.5">Total vehicle mileage</div>
                </div>
                <div className="text-xl font-mono font-bold tabular-nums text-emerald-300">
                  {Math.round(save.stats.distanceDriven)} m
                </div>
              </div>
            </div>
          )}

          {tab === 'missions' && (
            <div className="space-y-3">
              {MISSIONS.map((m) => {
                const done = save.completedMissions.includes(m.id);
                const prog = Math.min(m.target, getMissionProgress(save, m));
                return (
                  <div
                    key={m.id}
                    className="rounded-md border border-white/12 bg-white/3 p-4 flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        {done && <Check className="w-4 h-4 text-emerald-400 shrink-0" />}
                        <span className="text-sm font-semibold text-white">{m.title}</span>
                      </div>
                      <p className="text-xs text-slate-300 mt-0.5">{m.description}</p>
                      <div className="mt-2 h-1 w-full max-w-sm bg-white/12 rounded-full overflow-hidden">
                        <div
                          className={`h-full ${done ? 'bg-emerald-400' : 'bg-amber-400'}`}
                          style={{ width: `${Math.min(100, (prog / m.target) * 100)}%` }}
                        />
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums text-xs shrink-0">
                      <div className={done ? 'text-emerald-300 font-semibold' : 'text-slate-200'}>
                        {done ? 'Completed' : `${prog}/${m.target}`}
                      </div>
                      <div className="text-amber-400 mt-0.5">+{m.rewardCoins} cr</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'achievements' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {ACHIEVEMENTS.map((a) => {
                const unlocked = save.unlockedAchievements.includes(a.id);
                return (
                  <div
                    key={a.id}
                    className={`rounded-md border p-4 flex items-start gap-3 ${
                      unlocked ? 'border-amber-400/50 bg-amber-400/8' : 'border-white/10 bg-white/2 opacity-75'
                    }`}
                  >
                    <div className="mt-0.5">
                      {unlocked ? (
                        <Check className="w-4 h-4 text-amber-400" />
                      ) : (
                        <Lock className="w-4 h-4 text-slate-400" />
                      )}
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-white">{a.title}</div>
                      <div className="text-xs text-slate-300 mt-0.5">{a.description}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
