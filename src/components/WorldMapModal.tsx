import { useEffect, useMemo, useRef, useState } from 'react';
import { X, Navigation, ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import type { HudSnapshot, SaveData } from '../game/types';
import {
  BUILDING_ZONES,
  COLLECTIBLES,
  LANDMARKS,
  RACE_COURSES,
  ROUNDABOUT_INNER_R,
  ROUNDABOUT_OUTER_R,
  TERRAIN_EXTENT,
  WATER_LEVEL,
  WORLD_DISTRICTS,
  WORLD_SEGMENTS,
  findRoadRoute,
  getBiome,
  getRawTerrainHeight,
} from '../game/worldMath';

interface WorldMapModalProps {
  save: SaveData;
  hud: HudSnapshot;
  onClose: () => void;
  onSetWaypoint: (pt: { x: number; z: number } | null) => void;
  onFastTravel: (x: number, z: number, label: string) => void;
}

const BASE_EXTENT = 350;

export function WorldMapModal({
  save,
  hud,
  onClose,
  onSetWaypoint,
  onFastTravel,
}: WorldMapModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [zoom, setZoom] = useState(1.0);
  const [pan, setPan] = useState({ x: 0, z: 0 });
  const dragRef = useRef<{ active: boolean; moved: boolean; startX: number; startY: number; panX: number; panZ: number }>({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    panX: 0,
    panZ: 0,
  });

  const gpsRoute = useMemo(() => {
    if (!hud.waypoint) return null;
    return findRoadRoute(hud.x, hud.z, hud.waypoint.x, hud.waypoint.z);
  }, [hud.x, hud.z, hud.waypoint]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const halfSpan = BASE_EXTENT / zoom;
    const toScreen = (wx: number, wz: number): [number, number] => [
      ((wx - pan.x + halfSpan) / (halfSpan * 2)) * w,
      ((wz - pan.z + halfSpan) / (halfSpan * 2)) * h,
    ];

    // Terrain raster
    const cell = 5;
    for (let sx = 0; sx < w; sx += cell) {
      for (let sy = 0; sy < h; sy += cell) {
        const wx = (sx / w) * (halfSpan * 2) - halfSpan + pan.x;
        const wz = (sy / h) * (halfSpan * 2) - halfSpan + pan.z;
        const elev = getRawTerrainHeight(wx, wz);
        if (elev < WATER_LEVEL) {
          ctx.fillStyle = elev < -5 ? '#0b2538' : '#13405c';
        } else {
          const b = getBiome(wx, wz);
          if (b === 'city') ctx.fillStyle = '#475569';
          else if (b === 'beach') ctx.fillStyle = '#c8b080';
          else if (b === 'snow') ctx.fillStyle = '#dde5ee';
          else if (b === 'mountain') ctx.fillStyle = '#6f7572';
          else if (b === 'forest') ctx.fillStyle = '#2d5733';
          else ctx.fillStyle = '#49733d';
        }
        ctx.fillRect(sx, sy, cell + 0.5, cell + 0.5);
      }
    }

    // Zoned building footprints
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = 'rgba(148,163,184,0.45)';
    ctx.lineWidth = 1;
    const pxPerM = w / (halfSpan * 2);
    for (const b of BUILDING_ZONES) {
      const [bx, by] = toScreen(b.x - b.w * 0.5, b.z - b.d * 0.5);
      const bw = Math.max(2, b.w * pxPerM);
      const bd = Math.max(2, b.d * pxPerM);
      ctx.fillRect(bx, by, bw, bd);
      ctx.strokeRect(bx, by, bw, bd);
    }

    // Authoritative road network segments
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const seg of WORLD_SEGMENTS) {
      const widthPx = Math.max(1.8, seg.width * pxPerM * 0.72);
      ctx.strokeStyle = seg.bridgeId ? '#f59e0b' : seg.tunnelId ? '#a78bfa' : seg.kind === 'highway' ? '#e2e8f0' : '#cbd5e1';
      ctx.lineWidth = seg.bridgeId ? widthPx + 1.2 : widthPx;
      ctx.beginPath();
      seg.samples.forEach((p, idx) => {
        const [sx, sy] = toScreen(p.x, p.z);
        if (idx === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.stroke();

      if (seg.bridgeId) {
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = Math.max(1, widthPx * 0.35);
        ctx.stroke();
      }
    }

    // Solaris Roundabout ring
    const [rbX, rbY] = toScreen(0, 0);
    const rbR = ((ROUNDABOUT_INNER_R + ROUNDABOUT_OUTER_R) * 0.5) * pxPerM;
    const rbW = Math.max(2.5, (ROUNDABOUT_OUTER_R - ROUNDABOUT_INNER_R) * pxPerM * 0.8);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = rbW;
    ctx.beginPath();
    ctx.arc(rbX, rbY, rbR, 0, Math.PI * 2);
    ctx.stroke();

    // Central island marker
    ctx.fillStyle = '#2d6a4f';
    ctx.beginPath();
    ctx.arc(rbX, rbY, Math.max(3, ROUNDABOUT_INNER_R * pxPerM * 0.88), 0, Math.PI * 2);
    ctx.fill();

    // District watermarks
    ctx.font = '600 10px Plus Jakarta Sans, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(226, 232, 240, 0.5)';
    for (const d of WORLD_DISTRICTS) {
      if (d.id === 'solaris_core') continue;
      const [dx, dy] = toScreen(d.x, d.z);
      ctx.fillText(d.name.toUpperCase(), dx, dy);
    }

    // Active A* GPS route polyline over road graph
    if (gpsRoute && gpsRoute.points.length > 1) {
      ctx.strokeStyle = '#0891b2';
      ctx.lineWidth = 5;
      ctx.beginPath();
      gpsRoute.points.forEach((p, idx) => {
        const [sx, sy] = toScreen(p.x, p.z);
        if (idx === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.stroke();

      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2.6;
      ctx.setLineDash([7, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Race course starts
    for (const r of RACE_COURSES) {
      const [rx, ry] = toScreen(r.startX, r.startZ);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(rx, ry, 7, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Collectibles
    for (const col of COLLECTIBLES) {
      if (save.collectedIds.includes(col.id)) continue;
      const [mx, my] = toScreen(col.x, col.z);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(mx - 3, my - 3, 6, 6);
    }

    // Landmarks with high-contrast dark stroke
    const labelOffsets: Record<string, [number, number]> = {
      solaris_plaza: [0, -14],
      grand_river_bridge: [6, -15],
      alpine_observatory: [0, -13],
      ridge_tunnel: [-14, -13],
      cape_lighthouse: [0, 19],
      sunken_ruins: [0, -13],
      emerald_basin: [0, -13],
    };
    ctx.font = '600 11px Plus Jakarta Sans, sans-serif';
    ctx.textAlign = 'center';
    for (const lm of LANDMARKS) {
      const [mx, my] = toScreen(lm.x, lm.z);
      const found = save.discoveredLandmarks.includes(lm.id);
      ctx.fillStyle = found ? '#38bdf8' : '#f59e0b';
      ctx.beginPath();
      ctx.arc(mx, my, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0b1117';
      ctx.lineWidth = 2;
      ctx.stroke();

      const [ox, oy] = labelOffsets[lm.id] ?? [0, -13];
      ctx.strokeStyle = 'rgba(8, 14, 22, 0.92)';
      ctx.lineWidth = 3.8;
      ctx.strokeText(lm.name, mx + ox, my + oy);
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(lm.name, mx + ox, my + oy);
    }

    // Waypoint
    if (hud.waypoint) {
      const [wx, wy] = toScreen(hud.waypoint.x, hud.waypoint.z);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(wx, wy, 10, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Player chevron
    const [px, py] = toScreen(hud.x, hud.z);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-hud.yaw);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0b1117';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(7, 7);
    ctx.lineTo(0, 3);
    ctx.lineTo(-7, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [hud.x, hud.z, hud.yaw, hud.waypoint, gpsRoute, save.collectedIds, save.discoveredLandmarks, zoom, pan]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      panX: pan.x,
      panZ: pan.z,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.hypot(dx, dy) > 4) dragRef.current.moved = true;
    const rect = e.currentTarget.getBoundingClientRect();
    const worldPerPx = (BASE_EXTENT * 2) / zoom / rect.width;
    setPan({
      x: Math.max(-220, Math.min(220, dragRef.current.panX - dx * worldPerPx)),
      z: Math.max(-220, Math.min(220, dragRef.current.panZ - dy * worldPerPx)),
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wasDrag = dragRef.current.moved;
    dragRef.current.active = false;
    if (wasDrag) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const halfSpan = BASE_EXTENT / zoom;
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    const wx = nx * (halfSpan * 2) - halfSpan + pan.x;
    const wz = ny * (halfSpan * 2) - halfSpan + pan.z;
    if (Math.hypot(wx, wz) > TERRAIN_EXTENT) return;
    onSetWaypoint({ x: Math.round(wx), z: Math.round(wz) });
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    setZoom((z) => Math.max(0.8, Math.min(4.0, z * (e.deltaY < 0 ? 1.18 : 0.85))));
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/72 p-4 md:p-8">
      <div className="hud-panel-solid rounded-lg w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/12">
          <div>
            <h2 className="text-lg font-semibold text-white" style={{ fontFamily: 'var(--font-display)' }}>
              TerraVerse World Map
            </h2>
            <p className="text-xs text-slate-300">
              Drag to pan, scroll to zoom, click anywhere for A* GPS road routing.
              {gpsRoute && (
                <span className="ml-2 text-cyan-300 font-semibold tabular-nums">
                  Route: {gpsRoute.distance}m
                </span>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(4.0, z * 1.25))}
              aria-label="Zoom in"
              className="p-1.5 text-slate-200 border border-white/15 rounded hover:bg-white/10 cursor-pointer"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.8, z / 1.25))}
              aria-label="Zoom out"
              className="p-1.5 text-slate-200 border border-white/15 rounded hover:bg-white/10 cursor-pointer"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1.0);
                setPan({ x: 0, z: 0 });
              }}
              aria-label="Reset map view"
              className="p-1.5 text-slate-200 border border-white/15 rounded hover:bg-white/10 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            {hud.waypoint && (
              <button
                type="button"
                onClick={() => onSetWaypoint(null)}
                className="px-3 py-1.5 text-xs font-medium text-amber-300 border border-amber-400/40 rounded hover:bg-amber-400/15 cursor-pointer"
              >
                Clear Route
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close world map"
              className="p-2 text-slate-300 hover:text-white rounded hover:bg-white/10 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 grid grid-cols-1 lg:grid-cols-[1fr_280px] overflow-hidden">
          <div className="p-4 flex items-center justify-center bg-[#09121a] overflow-hidden">
            <canvas
              ref={canvasRef}
              width={640}
              height={640}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onWheel={handleWheel}
              className="w-full max-w-[540px] aspect-square rounded border border-white/15 cursor-grab active:cursor-grabbing"
            />
          </div>

          <aside className="border-t lg:border-t-0 lg:border-l border-white/12 p-4 overflow-y-auto flex flex-col gap-4">
            <div>
              <h3 className="text-xs uppercase tracking-wider text-slate-400 font-semibold mb-2">Legend</h3>
              <div className="space-y-1.5 text-xs text-slate-200">
                <div className="flex items-center gap-2"><span className="w-3 h-1 bg-amber-500 rounded" /> Engineered Bridge</div>
                <div className="flex items-center gap-2"><span className="w-3 h-1 bg-violet-400 rounded" /> Northridge Tunnel</div>
                <div className="flex items-center gap-2"><span className="w-3 h-1 bg-cyan-400 rounded" /> Active GPS Route</div>
                <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Undiscovered Landmark</div>
                <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-sky-400" /> Discovered Landmark</div>
                <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 bg-sky-400" /> Hidden Collectible</div>
              </div>
            </div>

            <div>
              <h3 className="text-xs uppercase tracking-wider text-slate-400 font-semibold mb-2">Landmarks</h3>
              <div className="space-y-1.5">
                {LANDMARKS.map((lm) => {
                  const found = save.discoveredLandmarks.includes(lm.id);
                  return (
                    <div
                      key={lm.id}
                      className="flex items-center justify-between gap-2 py-1.5 border-b border-white/8 text-xs"
                    >
                      <div className="min-w-0">
                        <div className={found ? 'text-white font-medium truncate' : 'text-slate-300 truncate'}>
                          {lm.name}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {found ? 'Discovered' : 'Unexplored'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (found) {
                            onFastTravel(lm.x, lm.z, lm.name);
                          } else {
                            onSetWaypoint({ x: lm.x, z: lm.z });
                          }
                        }}
                        className="shrink-0 inline-flex items-center gap-1 px-2 py-1 text-[10px] font-medium rounded border border-white/15 hover:border-amber-400 text-slate-100 cursor-pointer"
                      >
                        <Navigation className="w-3 h-3" />
                        {found ? 'Travel' : 'Route'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
