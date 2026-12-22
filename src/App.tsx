import { useCallback, useEffect, useRef, useState } from 'react';
import { TerraVerseEngine } from './game/engine';
import {
  clearSaveData,
  createDefaultSave,
  hasSavedGame,
  loadSaveData,
} from './game/progression';
import type {
  GameScreenState,
  GameSettings,
  HudNotification,
  HudSnapshot,
  SaveData,
  VehicleId,
} from './game/types';
import { TitleScreen } from './components/TitleScreen';
import { Hud } from './components/Hud';
import { WorldMapModal } from './components/WorldMapModal';
import { InventoryModal } from './components/InventoryModal';
import { SettingsModal } from './components/SettingsModal';
import { PauseModal } from './components/PauseModal';

type ActiveModal = 'map' | 'inventory' | 'settings' | 'pause' | null;

const INITIAL_HUD: HudSnapshot = {
  screen: 'title',
  fps: 60,
  x: 0,
  y: 5,
  z: 76,
  yaw: Math.PI,
  biome: 'city',
  inVehicle: false,
  vehicleName: 'Apex GT',
  vehicleId: 'apex_gt',
  speedKmh: 0,
  rpmRatio: 0,
  gear: 0,
  boost: 1,
  isBoosting: false,
  cameraMode: 'third',
  timeOfDay: 10.2,
  weather: 'sunny',
  coins: 200,
  xp: 0,
  xpForNext: 150,
  level: 1,
  discoveredCount: 0,
  totalLandmarks: 7,
  collectedCount: 0,
  totalCollectibles: 10,
  activeMission: null,
  prompt: null,
  activeRace: null,
  raceFinish: null,
  waypoint: null,
  isPointerLocked: false,
  isSwimming: false,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<TerraVerseEngine | null>(null);

  const [screen, setScreen] = useState<GameScreenState>('title');
  const [modal, setModal] = useState<ActiveModal>(null);
  const [save, setSave] = useState<SaveData>(() => loadSaveData() ?? createDefaultSave());
  const [saveExists, setSaveExists] = useState<boolean>(() => hasSavedGame());
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [notifications, setNotifications] = useState<HudNotification[]>([]);
  const [contextLost, setContextLost] = useState(false);
  const [debugOverlayEnabled, setDebugOverlayEnabled] = useState(false);
  const [assetProgress, setAssetProgress] = useState<{ loaded: number; total: number; done: boolean }>({
    loaded: 0,
    total: 1,
    done: false,
  });

  const pushNotification = useCallback((note: HudNotification) => {
    setNotifications((prev) => [...prev.slice(-2), note]);
    window.setTimeout(() => {
      setNotifications((prev) => prev.filter((item) => item.id !== note.id));
    }, 3800);
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const initialSave = loadSaveData() ?? createDefaultSave();
    const engine = new TerraVerseEngine(container, initialSave, {
      onHudUpdate: (snap) => setHud(snap),
      onSaveChange: (updated) => {
        setSave(updated);
        setSaveExists(true);
      },
      onNotification: pushNotification,
      onScreenChange: (next) => setScreen(next),
      onToggleModal: (target) => {
        setModal((curr) => {
          const next = curr === target && target !== 'pause' ? null : target;
          engine.setModalOpen(next !== null && next !== 'pause');
          return next;
        });
      },
      onContextLost: (lost) => setContextLost(lost),
      onAssetProgress: (p) => setAssetProgress({ loaded: p.loaded, total: p.total, done: p.done }),
    });
    engineRef.current = engine;

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      engine.setScreen('playing');
    } else {
      document.body.dataset.state = 'title';
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [pushNotification]);

  const openModal = useCallback((next: ActiveModal) => {
    setModal(next);
    engineRef.current?.setModalOpen(next !== null);
  }, []);

  const drawMinimap = useCallback((ctx: CanvasRenderingContext2D, size: number) => {
    engineRef.current?.drawMinimap(ctx, size);
  }, []);

  const handleNewGame = () => {
    const fresh = createDefaultSave(save.settings);
    setSave(fresh);
    setSaveExists(true);
    setModal(null);
    engineRef.current?.startNewGame(fresh);
  };

  const handleContinue = () => {
    setModal(null);
    engineRef.current?.continueGame();
  };

  const handleSettingsChange = (next: GameSettings) => {
    setSave((prev) => ({ ...prev, settings: next }));
    engineRef.current?.applySettings(next);
  };

  const handleResetSave = () => {
    clearSaveData();
    const fresh = createDefaultSave();
    setSave(fresh);
    setSaveExists(false);
    setModal(null);
    engineRef.current?.startNewGame(fresh);
  };

  const handleVehicleAction = (vehicleId: VehicleId, updatedSave: SaveData) => {
    setSave(updatedSave);
    engineRef.current?.selectOrSpawnVehicle(vehicleId, updatedSave);
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0b1117]">
      {/* Isolated WebGL canvas host */}
      <div
        ref={mountRef}
        data-testid="game-viewport"
        className="w-full h-full"
        aria-label="TerraVerse 3D open-world viewport"
      />

      {contextLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b1117]/95 text-center p-6">
          <div className="hud-panel-solid rounded-lg p-6 max-w-md">
            <h2 className="text-lg font-semibold text-white">Graphics Context Interrupted</h2>
            <p className="text-xs text-slate-300 mt-2">
              WebGL paused temporarily. Reload the page or wait a moment for the renderer to restore.
            </p>
          </div>
        </div>
      )}

      {screen === 'title' && (
        <TitleScreen
          hasSave={saveExists}
          assetProgress={assetProgress}
          onNewGame={handleNewGame}
          onContinueGame={handleContinue}
          onOpenSettings={() => openModal('settings')}
        />
      )}

      {screen !== 'title' && (
        <Hud
          hud={hud}
          showFps={save.settings.graphics.showFps}
          muted={save.settings.muted}
          notifications={notifications}
          drawMinimap={drawMinimap}
          onOpenMap={() => openModal('map')}
          onOpenInventory={() => openModal('inventory')}
          onOpenSettings={() => openModal('settings')}
          onPause={() => {
            openModal('pause');
            engineRef.current?.setScreen('paused');
          }}
          onToggleMute={() =>
            handleSettingsChange({ ...save.settings, muted: !save.settings.muted })
          }
          onToggleCamera={() =>
            handleSettingsChange({
              ...save.settings,
              cameraMode: save.settings.cameraMode === 'third' ? 'first' : 'third',
            })
          }
        />
      )}

      {modal === 'map' && (
        <WorldMapModal
          save={save}
          hud={hud}
          onClose={() => openModal(null)}
          onSetWaypoint={(pt) => engineRef.current?.setWaypoint(pt)}
          onFastTravel={(x, z, label) => {
            engineRef.current?.fastTravelTo(x, z);
            openModal(null);
            pushNotification({
              id: Date.now(),
              title: `Fast Travel: ${label}`,
              subtitle: 'Arrived at destination',
              kind: 'landmark',
            });
          }}
        />
      )}

      {modal === 'inventory' && (
        <InventoryModal
          save={save}
          onClose={() => openModal(null)}
          onVehicleAction={handleVehicleAction}
        />
      )}

      {modal === 'pause' && (
        <PauseModal
          onResume={() => {
            openModal(null);
            engineRef.current?.setScreen('playing');
          }}
          onRespawn={() => {
            engineRef.current?.respawnAtCity();
            openModal(null);
            engineRef.current?.setScreen('playing');
          }}
          onOpenSettings={() => openModal('settings')}
          onReturnTitle={() => {
            engineRef.current?.saveNow();
            openModal(null);
            engineRef.current?.setScreen('title');
          }}
        />
      )}

      {modal === 'settings' && (
        <SettingsModal
          settings={save.settings}
          onChange={handleSettingsChange}
          onResetSave={handleResetSave}
          debugOverlayEnabled={debugOverlayEnabled}
          onToggleDebugOverlay={() => {
            if (engineRef.current) {
              setDebugOverlayEnabled(engineRef.current.toggleDebugOverlay());
            }
          }}
          onClose={() => {
            if (screen === 'paused') openModal('pause');
            else openModal(null);
          }}
        />
      )}
    </div>
  );
}
