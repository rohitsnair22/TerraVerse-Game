import { useEffect, useRef } from 'react';
import {
  Compass,
  Map as MapIcon,
  Backpack,
  Settings,
  Pause,
  CloudRain,
  CloudFog,
  Sun,
  Moon,
  Volume2,
  VolumeX,
  Camera,
} from 'lucide-react';
import type { HudNotification, HudSnapshot } from '../game/types';

interface HudProps {
  hud: HudSnapshot;
  showFps: boolean;
  muted: boolean;
  notifications: HudNotification[];
  drawMinimap: (ctx: CanvasRenderingContext2D, size: number) => void;
  onOpenMap: () => void;
  onOpenInventory: () => void;
  onOpenSettings: () => void;
  onPause: () => void;
  onToggleMute: () => void;
  onToggleCamera: () => void;
}

function formatTime(hour: number): string {
  const h = Math.floor(hour) % 24;
  const m = Math.floor((hour - Math.floor(hour)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function formatBiome(biome: string): string {
  return biome.charAt(0).toUpperCase() + biome.slice(1);
}

function formatRaceTime(sec: number): string {
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${mins}:${rem.toFixed(1).padStart(4, '0')}`;
}

export function Hud({
  hud,
  showFps,
  muted,
  notifications,
  drawMinimap,
  onOpenMap,
  onOpenInventory,
  onOpenSettings,
  onPause,
  onToggleMute,
  onToggleCamera,
}: HudProps) {
  const mapCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = mapCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawMinimap(ctx, canvas.width);
  }, [hud.x, hud.z, hud.yaw, hud.discoveredCount, hud.collectedCount, hud.waypoint, hud.activeRace, drawMinimap]);

  const isNight = hud.timeOfDay < 6 || hud.timeOfDay >= 19.5;
  const weatherIcon =
    hud.weather === 'rainy' ? (
      <CloudRain className="w-3.5 h-3.5 text-sky-300" />
    ) : hud.weather === 'foggy' ? (
      <CloudFog className="w-3.5 h-3.5 text-slate-300" />
    ) : isNight ? (
      <Moon className="w-3.5 h-3.5 text-indigo-200" />
    ) : (
      <Sun className="w-3.5 h-3.5 text-amber-300" />
    );

  const headingDeg = Math.round((((-hud.yaw * 180) / Math.PI) % 360 + 360) % 360);
  const cardinal =
    headingDeg < 23 || headingDeg >= 338
      ? 'N'
      : headingDeg < 68
        ? 'NE'
        : headingDeg < 113
          ? 'E'
          : headingDeg < 158
            ? 'SE'
            : headingDeg < 203
              ? 'S'
              : headingDeg < 248
                ? 'SW'
                : headingDeg < 293
                  ? 'W'
                  : 'NW';

  const xpPercent = Math.min(100, Math.round((hud.xp / Math.max(1, hud.xpForNext)) * 100));

  return (
    <div className="fixed inset-0 z-10 pointer-events-none">
      {/* Top-Left Cluster: Minimap + Mission Tracker */}
      <div className="absolute top-4 left-4 flex flex-col gap-3 max-w-[300px]">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenMap();
            }}
            aria-label="Open full world map"
            className="pointer-events-auto relative rounded-full p-0.5 bg-[#0b1117]/90 border border-white/25 shadow-lg hover:border-amber-400 transition-colors cursor-pointer shrink-0"
          >
            <canvas ref={mapCanvasRef} width={116} height={116} className="block rounded-full w-[108px] h-[108px]" />
            <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 px-1.5 py-0.2 bg-[#0b1117] border border-white/20 rounded text-[10px] font-mono tabular-nums text-amber-400">
              {cardinal}
            </span>
          </button>

          <div className="hud-panel rounded-md px-3 py-2 flex flex-col gap-1 text-xs">
            <div className="flex items-center gap-1.5 text-slate-100 font-semibold">
              <Compass className="w-3.5 h-3.5 text-amber-400" />
              <span>{formatBiome(hud.biome)}</span>
            </div>
            <div className="flex items-center gap-1.5 text-slate-200 font-mono tabular-nums whitespace-nowrap">
              {weatherIcon}
              <span>{formatTime(hud.timeOfDay)}</span>
              <span aria-hidden="true" className="text-slate-400">·</span>
              <span className="capitalize font-sans text-slate-300">{hud.weather}</span>
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-300">
              {hud.x}, {hud.z}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-200 mt-0.5 whitespace-nowrap">
              {hud.discoveredCount}/{hud.totalLandmarks} Sites · {hud.collectedCount}/{hud.totalCollectibles} Relics
            </div>
          </div>
        </div>

        {/* Active Mission Tracker */}
        {hud.activeMission && (
          <div className="hud-panel rounded-md px-3 py-2 text-xs">
            <div className="text-[10px] uppercase tracking-wider text-amber-400 font-semibold">
              Active Mission
            </div>
            <div className="text-slate-100 font-semibold mt-0.5">{hud.activeMission.title}</div>
            <div className="text-slate-300 text-[11px] leading-snug mt-0.5">
              {hud.activeMission.description}
            </div>
            <div className="mt-2 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-200">
              <span>
                {hud.activeMission.progress} / {hud.activeMission.target}
              </span>
              <span className="text-amber-300">+{hud.activeMission.rewardCoins} cr</span>
            </div>
            <div className="mt-1 h-1 w-full bg-white/15 rounded-full overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-transform origin-left"
                style={{
                  transform: `scaleX(${Math.min(1, hud.activeMission.progress / Math.max(1, hud.activeMission.target))})`,
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Top-Center: Active Race Telemetry & Notifications */}
      <div className="absolute top-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 pointer-events-none">
        {hud.activeRace && (
          <div className="hud-panel rounded-md px-5 py-2.5 flex items-center gap-5 text-sm">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-cyan-300 font-semibold">
                {hud.activeRace.courseName}
              </div>
              <div className="font-mono tabular-nums text-xl font-bold text-white leading-none mt-0.5">
                {formatRaceTime(hud.activeRace.elapsed)}
              </div>
            </div>
            <div className="text-right font-mono tabular-nums">
              <div className="text-[10px] uppercase tracking-wider text-slate-300">Gate</div>
              <div className="text-lg font-semibold text-amber-400 leading-none mt-0.5">
                {hud.activeRace.checkpointIndex + 1}/{hud.activeRace.totalCheckpoints}
              </div>
            </div>
          </div>
        )}

        {hud.raceFinish && !hud.activeRace && (
          <div className="hud-panel rounded-md px-6 py-3 text-center">
            <div className="text-[10px] uppercase tracking-wider text-amber-400 font-semibold">
              {hud.raceFinish.isNewBest ? 'New Best Time' : 'Race Complete'}
            </div>
            <div className="text-base font-semibold text-white mt-0.5">{hud.raceFinish.courseName}</div>
            <div className="text-xs font-mono tabular-nums text-slate-200 mt-1">
              {formatRaceTime(hud.raceFinish.time)} · +{hud.raceFinish.rewardCoins} cr · +{hud.raceFinish.rewardXp} XP
            </div>
          </div>
        )}

        {notifications.map((note) => (
          <div
            key={note.id}
            className="hud-panel rounded-md px-4 py-2 text-center border-amber-400/35"
          >
            <div className="text-xs font-semibold text-amber-300">{note.title}</div>
            <div className="text-[11px] text-slate-200">{note.subtitle}</div>
          </div>
        ))}
      </div>

      {/* Top-Right Cluster: Credits/Level + Utility Buttons */}
      <div className="absolute top-4 right-4 flex flex-col items-end gap-2">
        <div className="hud-panel rounded-md px-3.5 py-2 flex items-center gap-4 text-xs">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-300">Credits</div>
            <div className="font-mono tabular-nums text-sm font-bold text-amber-400">{hud.coins}</div>
          </div>
          <div className="w-24">
            <div className="flex justify-between text-[10px] font-mono tabular-nums text-slate-200">
              <span>Lv {hud.level}</span>
              <span>{xpPercent}%</span>
            </div>
            <div className="mt-1 h-1.5 w-full bg-white/15 rounded-full overflow-hidden">
              <div
                className="h-full bg-sky-400 origin-left"
                style={{ transform: `scaleX(${xpPercent / 100})` }}
              />
            </div>
          </div>
          {showFps && (
            <div className="font-mono tabular-nums text-[11px] text-emerald-300 pl-2 border-l border-white/15">
              {hud.fps} FPS
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 pointer-events-auto">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => { e.currentTarget.blur(); onOpenMap(); }}
            aria-label="Open world map"
            title="World Map (M)"
            className="w-9 h-9 hud-panel rounded-md flex items-center justify-center text-slate-100 hover:border-amber-400 hover:text-amber-300 transition-colors cursor-pointer"
          >
            <MapIcon className="w-4 h-4" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => { e.currentTarget.blur(); onOpenInventory(); }}
            aria-label="Open inventory and garage"
            title="Inventory & Garage (I)"
            className="w-9 h-9 hud-panel rounded-md flex items-center justify-center text-slate-100 hover:border-amber-400 hover:text-amber-300 transition-colors cursor-pointer"
          >
            <Backpack className="w-4 h-4" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => { e.currentTarget.blur(); onToggleCamera(); }}
            aria-label="Switch camera view"
            title="Camera Mode (C)"
            className="w-9 h-9 hud-panel rounded-md flex items-center justify-center text-slate-100 hover:border-amber-400 hover:text-amber-300 transition-colors cursor-pointer"
          >
            <Camera className="w-4 h-4" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => { e.currentTarget.blur(); onToggleMute(); }}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            title="Toggle Mute"
            className="w-9 h-9 hud-panel rounded-md flex items-center justify-center text-slate-100 hover:border-amber-400 hover:text-amber-300 transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => { e.currentTarget.blur(); onOpenSettings(); }}
            aria-label="Open settings"
            title="Settings"
            className="w-9 h-9 hud-panel rounded-md flex items-center justify-center text-slate-100 hover:border-amber-400 hover:text-amber-300 transition-colors cursor-pointer"
          >
            <Settings className="w-4 h-4" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => { e.currentTarget.blur(); onPause(); }}
            aria-label="Pause game"
            title="Pause (Esc)"
            className="w-9 h-9 hud-panel rounded-md flex items-center justify-center text-slate-100 hover:border-amber-400 hover:text-amber-300 transition-colors cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Bottom-Center Contextual Prompt */}
      {hud.prompt && (
        <div className="absolute bottom-20 left-1/2 -translate-x-1/2 hud-panel rounded-md px-4 py-2 flex items-center gap-3">
          <span className="inline-flex items-center justify-center w-6 h-6 rounded bg-amber-500 text-slate-950 font-mono text-xs font-bold">
            {hud.prompt.key}
          </span>
          <div className="text-left">
            <div className="text-xs font-semibold text-white">{hud.prompt.label}</div>
            {hud.prompt.sublabel && <div className="text-[10px] text-slate-300">{hud.prompt.sublabel}</div>}
          </div>
        </div>
      )}

      {/* Subtle Bottom-Left Controls Reminder */}
      <div className="absolute bottom-4 left-4 text-[11px] text-slate-200/80 hud-text-shadow">
        {hud.inVehicle
          ? 'W/S Drive · A/D Steer · Space Handbrake · Shift Boost · H Horn · E Exit · R Reset'
          : hud.isSwimming
            ? 'Swimming · WASD Move · Space Surface'
            : 'WASD Move · Shift Sprint · Space Jump · Drag Mouse Look · C Camera'}
      </div>

      {/* Bottom-Right Vehicle Speedometer */}
      {hud.inVehicle && (
        <div
          className="absolute bottom-4 right-4 hud-panel rounded-md px-5 py-3 min-w-[205px]"
          data-testid="speedometer"
        >
          <div className="flex items-end justify-between gap-4">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-300">{hud.vehicleName}</div>
              <div
                className="font-bold text-white leading-none font-mono tabular-nums mt-0.5"
                style={{ fontSize: '40px', fontFamily: 'var(--font-display)' }}
              >
                {hud.speedKmh}
              </div>
              <div className="text-[10px] uppercase tracking-wider text-amber-400 font-semibold">KM/H</div>
            </div>
            <div className="text-right">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Gear</div>
              <div className="text-2xl font-bold font-mono text-cyan-300 leading-none mt-1">
                {hud.gear < 0 ? 'R' : hud.gear === 0 ? 'N' : hud.gear}
              </div>
            </div>
          </div>
          {/* RPM Strip */}
          <div className="mt-2.5 h-1.5 w-full bg-white/15 rounded-full overflow-hidden">
            <div
              className={`h-full origin-left ${hud.rpmRatio > 0.85 ? 'bg-rose-500' : 'bg-amber-400'}`}
              style={{ transform: `scaleX(${hud.rpmRatio})` }}
            />
          </div>
          {/* Boost Strip */}
          <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-300">
            <span>Boost</span>
            <span className="font-mono tabular-nums">{Math.round(hud.boost * 100)}%</span>
          </div>
          <div className="mt-0.5 h-1 w-full bg-white/15 rounded-full overflow-hidden">
            <div
              className={`h-full origin-left ${hud.isBoosting ? 'bg-orange-400' : 'bg-sky-400'}`}
              style={{ transform: `scaleX(${hud.boost})` }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
