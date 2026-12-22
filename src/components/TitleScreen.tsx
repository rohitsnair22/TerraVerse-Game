interface TitleScreenProps {
  hasSave: boolean;
  assetProgress?: { loaded: number; total: number; done: boolean };
  onNewGame: () => void;
  onContinueGame: () => void;
  onOpenSettings: () => void;
}

export function TitleScreen({
  hasSave,
  assetProgress,
  onNewGame,
  onContinueGame,
  onOpenSettings,
}: TitleScreenProps) {
  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-8 md:p-14 pointer-events-none">
      {/* Subtle directional gradient scrim for crisp legibility over bright sky/horizon */}
      <div
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            'linear-gradient(120deg, rgba(8,14,22,0.72) 0%, rgba(8,14,22,0.34) 46%, rgba(8,14,22,0.12) 100%)',
        }}
      />

      {/* Upper-left Title Lockup & Actions */}
      <div className="max-w-lg pointer-events-auto">
        <div className="mb-6">
          <svg
            viewBox="0 0 380 78"
            className="w-72 md:w-96 h-auto drop-shadow-[0_6px_24px_rgba(0,0,0,0.55)]"
            role="img"
            aria-label="TerraVerse"
          >
            <g>
              <polygon
                points="22,12 40,22 40,46 22,56 4,46 4,22"
                fill="#0b1117"
                fillOpacity="0.82"
                stroke="#f59e0b"
                strokeWidth="2.5"
              />
              <path
                d="M11 40 L22 21 L33 40 Z"
                fill="none"
                stroke="#f8fafc"
                strokeWidth="2.2"
                strokeLinejoin="round"
              />
              <line x1="16" y1="36" x2="28" y2="36" stroke="#38bdf8" strokeWidth="2.2" />
              <text
                x="54"
                y="46"
                fill="#f8fafc"
                fontFamily="Oxanium, Plus Jakarta Sans, sans-serif"
                fontWeight="700"
                fontSize="44"
                letterSpacing="2"
              >
                TERRA
              </text>
              <text
                x="198"
                y="46"
                fill="#f59e0b"
                fontFamily="Oxanium, Plus Jakarta Sans, sans-serif"
                fontWeight="600"
                fontSize="44"
                letterSpacing="2"
              >
                VERSE
              </text>
              <line x1="54" y1="58" x2="342" y2="58" stroke="rgba(255,255,255,0.28)" strokeWidth="1.5" />
            </g>
          </svg>
          <p className="mt-2 text-sm text-slate-200/90 hud-text-shadow max-w-sm leading-relaxed">
            Explore an open coastal archipelago of alpine peaks, city skylines, bridges, hidden relics, and highway races.
          </p>
        </div>

        <div className="flex flex-col gap-3 w-60">
          <button
            type="button"
            data-start="true"
            onClick={onNewGame}
            className="w-full py-3 px-6 text-sm font-semibold tracking-wide bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-md transition-colors cursor-pointer text-left flex items-center justify-between shadow-lg"
          >
            <span>New Game</span>
            <span aria-hidden="true">→</span>
          </button>

          {hasSave && (
            <button
              type="button"
              onClick={onContinueGame}
              className="w-full py-3 px-6 text-sm font-semibold tracking-wide bg-[#0d151f]/90 hover:bg-[#172434] text-slate-100 border border-white/20 rounded-md transition-colors cursor-pointer text-left flex items-center justify-between"
            >
              <span>Continue Game</span>
              <span aria-hidden="true">→</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            className="w-full py-2.5 px-6 text-sm font-medium text-slate-200 bg-[#0d151f]/70 hover:bg-[#172434]/90 border border-white/12 rounded-md transition-colors cursor-pointer text-left"
          >
            Settings
          </button>
        </div>
      </div>

      {/* Bottom single-line flat control hint */}
      <div
        className="flex flex-wrap items-center justify-between gap-4 text-xs text-slate-100/95 hud-text-shadow -mx-8 -mb-8 md:-mx-14 md:-mb-14 px-8 pb-6 pt-10 md:px-14"
        style={{ background: 'linear-gradient(to top, rgba(8,14,22,0.72) 0%, rgba(8,14,22,0) 100%)' }}
      >
        <div>
          WASD Move · Shift Sprint / Boost · Space Jump / Brake · E Enter Vehicle / Interact · C Camera · M Map · I Garage · Esc Pause
        </div>
        {assetProgress && !assetProgress.done && assetProgress.total > 1 && (
          <div className="flex items-center gap-2.5 text-[11px] text-amber-200/90 shrink-0">
            <div className="w-24 h-1 rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-all duration-150"
                style={{ width: `${Math.min(100, Math.round((assetProgress.loaded / assetProgress.total) * 100))}%` }}
              />
            </div>
            <span>{Math.min(100, Math.round((assetProgress.loaded / assetProgress.total) * 100))}%</span>
          </div>
        )}
      </div>
    </div>
  );
}
