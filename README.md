# TerraVerse

A browser-based 3D open-world exploration and driving game built with **Three.js**, **React**, **TypeScript**, **Tailwind CSS**, and **cannon-es**. Progress saves locally in `localStorage` with no external APIs or backend required.

## Features

- **Authoritative World Master Plan (`src/game/worldPlan.ts`)** — A single deterministic data structure powers terrain grading, spline-based roads, intersections, **Solaris Roundabout**, three engineered river bridges (**Arcadia Suspension Bridge**, NE & SE viaducts), **Northridge Tunnel**, zoned building footprints, solid colliders, minimap, full world map, AI traffic, and A\* GPS routing.
- **Coastal Archipelago Environment** — Graded mountains, alpine snow peaks, forests, Emerald Lake, river channels, beaches, dynamic clouds, atmospheric fog, moving water shaders, and HDRI environment lighting.
- **Player & Vehicles** — Third-person and first-person camera modes, walking/sprinting/jumping, vehicle entry/exit, sports cars & SUVs with headlights, brake lights, rotating wheels, boost, speedometer, and water recovery (`R`).
- **World Simulation** — Dynamic day/night cycle, sunny/rainy/foggy weather, environmental Web Audio effects, sidewalk pedestrians, and lane-based right-hand-drive AI traffic obeying the roundabout and traffic signals.
- **Progression & Gameplay** — Exploration missions, discoverable landmarks, hidden collectibles, resource nodes, race courses/time trials, achievements, credits/XP leveling, inventory/garage vehicle unlocks, and fast travel.
- **Interactive UI** — Cinematic title screen, HUD with live minimap and GPS route, pan/zoom full-screen world map (`M`), inventory & garage (`I`), graphics/audio/gameplay settings (including the `F3` infrastructure debug overlay), and pause menu (`Esc`).

## Controls

| Key | Action |
| --- | --- |
| `W` `A` `S` `D` | Move / Drive |
| `Shift` | Sprint / Vehicle boost |
| `Space` | Jump / Brake |
| `E` | Enter or exit vehicle / Interact |
| `R` | Recover upright to nearest road node (e.g., from deep water) |
| `C` | Switch camera view (third-person / first-person) |
| `M` | Toggle full-screen world map & A\* GPS routing |
| `I` | Open inventory & garage |
| `F3` | Toggle infrastructure debug overlay |
| `Esc` | Pause menu |
| Mouse / Drag | Camera look |

## Tech Stack

- **Rendering & 3D**: [Three.js](https://threejs.org/) (`WebGL`, PBR materials, GLTF/GLB assets, HDRI lighting)
- **Physics**: [cannon-es](https://pmndrs.github.io/cannon-es/)
- **UI**: React 19, TypeScript, Tailwind CSS v4, Lucide Icons
- **Build & Tooling**: Vite 8, `tsx`, Node built-in test runner (`node:test`)

## Project Structure

```text
├── public/
│   └── assets/
│       ├── hdri/          # Bundled HDR environment lighting
│       └── models/        # Bundled GLB models (vehicles, buildings, nature, props)
├── src/
│   ├── components/        # HUD, TitleScreen, WorldMapModal, InventoryModal, SettingsModal, PauseModal
│   ├── game/
│   │   ├── assets.ts      # GLB/HDRI loader and material setup
│   │   ├── audio.ts       # Procedural Web Audio synthesizer
│   │   ├── engine.ts      # Main Three.js game loop, physics, cameras, minimap, F3 debug overlay
│   │   ├── models.ts      # Procedural bridges, curved tunnel, and fallback geometry
│   │   ├── noise.ts       # Deterministic procedural noise helpers
│   │   ├── progression.ts # XP, leveling, missions, achievements, vehicle unlocks
│   │   ├── textures.ts    # Procedural PBR texture generation
│   │   ├── traffic.ts     # Lane-based AI traffic and roundabout/signal simulation
│   │   ├── types.ts       # Shared game state and HUD snapshot types
│   │   ├── worldMath.ts   # Terrain/road queries, landmarks, collectibles, race courses
│   │   ├── worldPlan.ts   # Authoritative road graph, grading, bridges, zoning, A* routing & validator
│   │   └── *.test.ts      # Automated unit tests for progression and world infrastructure
│   ├── App.tsx
│   ├── index.css
│   └── main.tsx
├── index.html
├── metadata.json
├── package.json
└── vite.config.ts
```

## Getting Started

Install dependencies and start the development server on port `3000`:

```bash
npm install
npm run dev
```

### Useful Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite dev server on `http://localhost:3000` |
| `npm run build` | Build the production bundle into `dist/` |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | Type-check the project with `tsc --noEmit` |
| `npx tsx --test src/game/worldMath.test.ts src/game/progression.test.ts` | Run unit tests for world geometry, routing, AI traffic, and progression |

## Windows Desktop Release (`.exe`)

This repository includes an Electron wrapper (`electron/main.cjs`, `electron/builder.json`) and a GitHub Actions workflow (`.github/workflows/release-windows.yml`) that builds a standalone portable Windows x64 executable (`TerraVerse-<version>-win-x64.exe`) and uploads it to **GitHub Releases**.

To publish a release on GitHub:

1. Push this project to your GitHub repository.
2. Either push a version tag (e.g., `git tag v1.0.0 && git push origin v1.0.0`), **or** go to **Actions → Build & Release Windows .exe → Run workflow** and enter a tag such as `v1.0.0`.
3. When the workflow finishes, download the `.exe` from your repository's **Releases** page.

