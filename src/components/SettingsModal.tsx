import { X } from 'lucide-react';
import type { GameSettings, GraphicsPreset, WeatherType } from '../game/types';

interface SettingsModalProps {
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  onResetSave: () => void;
  onClose: () => void;
  debugOverlayEnabled?: boolean;
  onToggleDebugOverlay?: () => void;
}

const PRESETS: GraphicsPreset[] = ['low', 'medium', 'high', 'ultra'];
const WEATHERS: WeatherType[] = ['sunny', 'rainy', 'foggy'];

export function SettingsModal({
  settings,
  onChange,
  onResetSave,
  onClose,
  debugOverlayEnabled,
  onToggleDebugOverlay,
}: SettingsModalProps) {
  const update = (patch: Partial<GameSettings>) => {
    onChange({ ...settings, ...patch });
  };
  const updateGfx = (patch: Partial<GameSettings['graphics']>) => {
    onChange({ ...settings, graphics: { ...settings.graphics, ...patch } });
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/72 p-4">
      <div className="hud-panel-solid rounded-lg w-full max-w-xl max-h-[88vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/12">
          <h2 className="text-lg font-semibold text-white" style={{ fontFamily: 'var(--font-display)' }}>
            Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-2 text-slate-300 hover:text-white rounded hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-sm">
          {/* Graphics Quality */}
          <div>
            <div className="text-xs uppercase tracking-wider text-slate-400 font-semibold mb-2">
              Graphics Quality
            </div>
            <div className="grid grid-cols-4 gap-2">
              {PRESETS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => updateGfx({ preset: p })}
                  className={`py-2 px-3 rounded text-xs font-semibold capitalize border transition-colors cursor-pointer ${
                    settings.graphics.preset === p
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-white/5 text-slate-200 border-white/12 hover:bg-white/10'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-200">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.graphics.bloom}
                  onChange={(e) => updateGfx({ bloom: e.target.checked })}
                  className="accent-amber-500"
                />
                <span>Bloom Glow</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.graphics.motionBlur}
                  onChange={(e) => updateGfx({ motionBlur: e.target.checked })}
                  className="accent-amber-500"
                />
                <span>Speed FOV Effect</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.graphics.showFps}
                  onChange={(e) => updateGfx({ showFps: e.target.checked })}
                  className="accent-amber-500"
                />
                <span>Show FPS Counter</span>
              </label>
              {onToggleDebugOverlay && (
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(debugOverlayEnabled)}
                    onChange={() => onToggleDebugOverlay()}
                    className="accent-cyan-400"
                  />
                  <span>Infrastructure Debug (F3)</span>
                </label>
              )}
            </div>
          </div>

          {/* World Simulation */}
          <div className="pt-3 border-t border-white/10">
            <div className="text-xs uppercase tracking-wider text-slate-400 font-semibold mb-2">
              Weather & Time
            </div>
            <div className="grid grid-cols-3 gap-2 mb-3">
              {WEATHERS.map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => update({ weather: w })}
                  className={`py-2 px-3 rounded text-xs font-semibold capitalize border transition-colors cursor-pointer ${
                    settings.weather === w
                      ? 'bg-sky-500 text-slate-950 border-sky-400'
                      : 'bg-white/5 text-slate-200 border-white/12 hover:bg-white/10'
                  }`}
                >
                  {w}
                </button>
              ))}
            </div>

            <div className="space-y-2">
              <div className="flex justify-between text-xs text-slate-300">
                <label htmlFor="time-slider">Time of Day</label>
                <span className="font-mono tabular-nums text-amber-300">
                  {String(Math.floor(settings.timeOfDay) % 24).padStart(2, '0')}:
                  {String(Math.floor((settings.timeOfDay % 1) * 60)).padStart(2, '0')}
                </span>
              </div>
              <input
                id="time-slider"
                type="range"
                min={0}
                max={23.9}
                step={0.1}
                value={settings.timeOfDay}
                onChange={(e) => update({ timeOfDay: Number(e.target.value) })}
                className="w-full tv-slider"
              />
              <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.autoCycleTime}
                  onChange={(e) => update({ autoCycleTime: e.target.checked })}
                  className="accent-amber-500"
                />
                <span>Dynamic Day / Night Cycle</span>
              </label>
            </div>
          </div>

          {/* Controls & Audio */}
          <div className="pt-3 border-t border-white/10 space-y-3">
            <div className="text-xs uppercase tracking-wider text-slate-400 font-semibold">
              Camera & Audio
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(['third', 'first'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => update({ cameraMode: m })}
                  className={`py-2 px-3 rounded text-xs font-semibold border transition-colors cursor-pointer ${
                    settings.cameraMode === m
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-white/5 text-slate-200 border-white/12 hover:bg-white/10'
                  }`}
                >
                  {m === 'third' ? 'Third-Person' : 'First-Person'}
                </button>
              ))}
            </div>

            <div>
              <div className="flex justify-between text-xs text-slate-300 mb-1">
                <label htmlFor="sens-slider">Mouse Sensitivity</label>
                <span className="font-mono tabular-nums">{settings.mouseSensitivity.toFixed(1)}x</span>
              </div>
              <input
                id="sens-slider"
                type="range"
                min={0.4}
                max={2.0}
                step={0.1}
                value={settings.mouseSensitivity}
                onChange={(e) => update({ mouseSensitivity: Number(e.target.value) })}
                className="w-full tv-slider"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs text-slate-300 mb-1">
                <label htmlFor="vol-slider">Master Volume</label>
                <span className="font-mono tabular-nums">
                  {settings.muted ? 'Muted' : `${Math.round(settings.masterVolume * 100)}%`}
                </span>
              </div>
              <input
                id="vol-slider"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.masterVolume}
                onChange={(e) => update({ masterVolume: Number(e.target.value), muted: false })}
                className="w-full tv-slider"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={onResetSave}
              className="px-3.5 py-2 text-xs font-medium text-rose-300 border border-rose-400/35 rounded hover:bg-rose-500/15 cursor-pointer"
            >
              Reset Saved Progress
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
