interface PauseModalProps {
  onResume: () => void;
  onRespawn: () => void;
  onOpenSettings: () => void;
  onReturnTitle: () => void;
}

export function PauseModal({
  onResume,
  onRespawn,
  onOpenSettings,
  onReturnTitle,
}: PauseModalProps) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/68 p-4">
      <div className="hud-panel-solid rounded-lg w-full max-w-sm p-6 flex flex-col gap-3 text-center">
        <h2
          className="text-2xl font-bold text-white tracking-wide"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          Paused
        </h2>
        <p className="text-xs text-slate-400 mb-2">Progress is automatically saved to your browser.</p>

        <button
          type="button"
          onClick={onResume}
          className="w-full py-2.5 px-4 text-sm font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded transition-colors cursor-pointer"
        >
          Resume
        </button>
        <button
          type="button"
          onClick={onRespawn}
          className="w-full py-2.5 px-4 text-sm font-medium bg-white/8 hover:bg-white/14 text-slate-100 rounded border border-white/12 transition-colors cursor-pointer"
        >
          Respawn at City Plaza
        </button>
        <button
          type="button"
          onClick={onOpenSettings}
          className="w-full py-2.5 px-4 text-sm font-medium bg-white/8 hover:bg-white/14 text-slate-100 rounded border border-white/12 transition-colors cursor-pointer"
        >
          Settings
        </button>
        <button
          type="button"
          onClick={onReturnTitle}
          className="w-full py-2.5 px-4 text-sm font-medium text-slate-300 hover:text-white hover:bg-white/8 rounded transition-colors cursor-pointer"
        >
          Save & Return to Title
        </button>
      </div>
    </div>
  );
}
