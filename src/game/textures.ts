import * as THREE from 'three';

function createCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

/**
 * Generates a real tangent-space normal map CanvasTexture from a grayscale height canvas.
 */
function buildNormalFromHeight(heightCanvas: HTMLCanvasElement, strength = 2.0): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d')!;
  const src = srcCtx.getImageData(0, 0, w, h).data;
  const [outC, outCtx] = createCanvas(w);
  const out = outCtx.createImageData(w, h);
  const dst = out.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
      const nz = 1.0;
      const len = Math.hypot(dx, dy, nz) || 1;
      const i = (y * w + x) * 4;
      dst[i] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      dst[i + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
      dst[i + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      dst[i + 3] = 255;
    }
  }
  outCtx.putImageData(out, 0, 0);
  return new THREE.CanvasTexture(outC);
}

export interface ProceduralTextureSet {
  terrainDetail: THREE.CanvasTexture;
  terrainNormal: THREE.CanvasTexture;
  terrainRoughness: THREE.CanvasTexture;
  roadAlbedo: THREE.CanvasTexture;
  roadNormal: THREE.CanvasTexture;
  roadRoughness: THREE.CanvasTexture;
  paverAlbedo: THREE.CanvasTexture;
  paverNormal: THREE.CanvasTexture;
  buildingFacades: THREE.CanvasTexture[];
  buildingNormals: THREE.CanvasTexture[];
  buildingRoughness: THREE.CanvasTexture[];
  buildingEmissive: THREE.CanvasTexture[];
  barkAlbedo: THREE.CanvasTexture;
  barkNormal: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  cloudPuff: THREE.CanvasTexture;
  waterNormal: THREE.CanvasTexture;
  waterfallAlbedo: THREE.CanvasTexture;
  lampGlowDisc: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const created: THREE.Texture[] = [];
  const register = (tex: THREE.CanvasTexture, isColor: boolean, repeatX = 1, repeatY = 1) => {
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
    tex.needsUpdate = true;
    created.push(tex);
    return tex;
  };

  // 1. High-resolution 512px layered organic terrain detail + normal + roughness
  const [tdC, td] = createCanvas(512);
  const [thC, th] = createCanvas(512);
  const [trC, tr] = createCanvas(512);
  td.fillStyle = '#e8ebe4';
  td.fillRect(0, 0, 512, 512);
  th.fillStyle = '#808080';
  th.fillRect(0, 0, 512, 512);
  tr.fillStyle = '#dcdcdc';
  tr.fillRect(0, 0, 512, 512);

  // Broad organic mottling patches
  for (let i = 0; i < 420; i++) {
    const x = (i * 197 + 41) % 512;
    const y = (i * 313 + 73) % 512;
    const r = 14 + (i % 28);
    const v = 212 + ((i * 23) % 40);
    const g = td.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, `rgba(${v},${v + 2},${v - 3},0.35)`);
    g.addColorStop(1, 'rgba(232,235,228,0)');
    td.fillStyle = g;
    td.fillRect(x - r, y - r, r * 2, r * 2);

    const hv = 96 + ((i * 41) % 72);
    const hg = th.createRadialGradient(x, y, 2, x, y, r);
    hg.addColorStop(0, `rgba(${hv},${hv},${hv},0.45)`);
    hg.addColorStop(1, 'rgba(128,128,128,0)');
    th.fillStyle = hg;
    th.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Fine soil pebbles & grass blade striations
  for (let i = 0; i < 14000; i++) {
    const x = (i * 73 + (i % 19) * 11) % 512;
    const y = (i * 151 + Math.floor(i / 512) * 37) % 512;
    const shade = 192 + ((i * 17) % 58);
    td.fillStyle = `rgba(${shade},${shade + 3},${shade - 4},0.52)`;
    td.fillRect(x, y, 1 + (i % 2), 2 + ((i * 5) % 4));

    const hv = 85 + ((i * 29) % 105);
    th.fillStyle = `rgba(${hv},${hv},${hv},0.4)`;
    th.fillRect(x, y, 2, 2);

    const rv = 185 + ((i * 31) % 65);
    tr.fillStyle = `rgb(${rv},${rv},${rv})`;
    tr.fillRect(x, y, 2, 2);
  }
  const terrainDetail = register(new THREE.CanvasTexture(tdC), true, 56, 56);
  const terrainNormal = register(buildNormalFromHeight(thC, 2.4), false, 56, 56);
  const terrainRoughness = register(new THREE.CanvasTexture(trC), false, 56, 56);

  // 2. High-res weathered asphalt road with realistic lane markings, cracks & tire wear tracks
  const [raC, ra] = createCanvas(512);
  const [rhC, rh] = createCanvas(512);
  const [rrC, rr] = createCanvas(512);
  ra.fillStyle = '#252a32';
  ra.fillRect(0, 0, 512, 512);
  rh.fillStyle = '#808080';
  rh.fillRect(0, 0, 512, 512);
  rr.fillStyle = '#d4d4d4';
  rr.fillRect(0, 0, 512, 512);

  // Aggregate mineral speckle
  for (let i = 0; i < 16000; i++) {
    const x = (i * 59 + (i % 13) * 7) % 512;
    const y = (i * 137 + (i % 29) * 5) % 512;
    const v = 30 + ((i * 19) % 30);
    ra.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ra.fillRect(x, y, 2, 2);

    const hv = 95 + ((i * 37) % 70);
    rh.fillStyle = `rgb(${hv},${hv},${hv})`;
    rh.fillRect(x, y, 2, 2);
  }

  // Polished darker tire tracks (lower roughness so sunlight glints slightly)
  [128, 178, 334, 384].forEach((tx) => {
    const grad = ra.createLinearGradient(tx - 24, 0, tx + 24, 0);
    grad.addColorStop(0, 'rgba(18,22,28,0)');
    grad.addColorStop(0.5, 'rgba(15,18,23,0.42)');
    grad.addColorStop(1, 'rgba(18,22,28,0)');
    ra.fillStyle = grad;
    ra.fillRect(tx - 24, 0, 48, 512);

    const rGrad = rr.createLinearGradient(tx - 24, 0, tx + 24, 0);
    rGrad.addColorStop(0, 'rgba(155,155,155,0)');
    rGrad.addColorStop(0.5, 'rgba(128,128,128,0.65)');
    rGrad.addColorStop(1, 'rgba(155,155,155,0)');
    rr.fillStyle = rGrad;
    rr.fillRect(tx - 24, 0, 48, 512);
  });

  // Subtle shoulder concrete curbs
  ra.fillStyle = '#4c545f';
  ra.fillRect(0, 0, 22, 512);
  ra.fillRect(490, 0, 22, 512);
  ra.fillStyle = '#dce1e8';
  ra.fillRect(28, 0, 9, 512);
  ra.fillRect(475, 0, 9, 512);

  // Realistic double-yellow center divider + crisp dashed edge accents
  ra.fillStyle = '#e5b23c';
  ra.fillRect(243, 0, 8, 512);
  ra.fillRect(261, 0, 8, 512);
  // Subtle paint wear scuffs on stripes
  for (let i = 0; i < 60; i++) {
    ra.fillStyle = 'rgba(37,42,50,0.38)';
    ra.fillRect(242 + (i % 28), (i * 47) % 512, 3, 6);
  }
  // Raised paint bump
  rh.fillStyle = '#9c9c9c';
  rh.fillRect(28, 0, 9, 512);
  rh.fillRect(475, 0, 9, 512);
  rh.fillRect(243, 0, 8, 512);
  rh.fillRect(261, 0, 8, 512);

  const roadAlbedo = register(new THREE.CanvasTexture(raC), true, 1, 1);
  const roadNormal = register(buildNormalFromHeight(rhC, 1.8), false, 1, 1);
  const roadRoughness = register(new THREE.CanvasTexture(rrC), false, 1, 1);

  // 3. Interlocking stone sidewalk/plaza pavers
  const [paC, pa] = createCanvas(256);
  const [phC, ph] = createCanvas(256);
  pa.fillStyle = '#b4bcc4';
  pa.fillRect(0, 0, 256, 256);
  ph.fillStyle = '#404040';
  ph.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 8; r++) {
    const offset = (r % 2) * 32;
    for (let c = -1; c < 5; c++) {
      const x = c * 64 + offset;
      const y = r * 32;
      const shade = 168 + (((r * 17 + c * 31) * 19) % 28);
      pa.fillStyle = `rgb(${shade},${shade + 2},${shade + 5})`;
      pa.fillRect(x + 2, y + 2, 60, 28);
      ph.fillStyle = '#c8c8c8';
      ph.fillRect(x + 2, y + 2, 60, 28);
    }
  }
  const paverAlbedo = register(new THREE.CanvasTexture(paC), true, 8, 8);
  const paverNormal = register(buildNormalFromHeight(phC, 2.2), false, 8, 8);

  // 4. Four rich architectural facade themes with mullions, sky reflections, normal & roughness maps
  const facadeThemes = [
    { wall: '#c7cfd9', trim: '#8a96a6', mullion: '#2b3644', glassTop: '#6c98bf', glassBot: '#182b3f', lit: '#ffe1a6', brick: false },
    { wall: '#d6c8b6', trim: '#a89986', mullion: '#4f463d', glassTop: '#5e88a6', glassBot: '#1c2f3d', lit: '#ffd894', brick: true },
    { wall: '#374252', trim: '#232c38', mullion: '#141a22', glassTop: '#4e84a8', glassBot: '#0f2233', lit: '#ffd080', brick: false },
    { wall: '#e1e5e9', trim: '#adb6bf', mullion: '#3a4654', glassTop: '#7aa5c9', glassBot: '#21384d', lit: '#e0f2fe', brick: false },
  ];
  const buildingFacades: THREE.CanvasTexture[] = [];
  const buildingNormals: THREE.CanvasTexture[] = [];
  const buildingRoughness: THREE.CanvasTexture[] = [];
  const buildingEmissive: THREE.CanvasTexture[] = [];

  facadeThemes.forEach((theme, tIdx) => {
    const [fc, fctx] = createCanvas(512);
    const [hc, hctx] = createCanvas(512);
    const [rc, rctx] = createCanvas(512);
    const [ec, ectx] = createCanvas(512);

    fctx.fillStyle = theme.wall;
    fctx.fillRect(0, 0, 512, 512);
    hctx.fillStyle = '#cfcfcf';
    hctx.fillRect(0, 0, 512, 512);
    rctx.fillStyle = '#d4d4d4'; // Matte concrete/stone wall
    rctx.fillRect(0, 0, 512, 512);
    ectx.fillStyle = '#000000';
    ectx.fillRect(0, 0, 512, 512);

    // Subtle limestone/masonry course lines on residential style
    if (theme.brick) {
      fctx.fillStyle = 'rgba(0,0,0,0.06)';
      for (let y = 0; y < 512; y += 16) fctx.fillRect(0, y, 512, 1);
    }

    const rows = 8;
    const cols = 6;
    const cellW = 512 / cols;
    const cellH = 512 / rows;

    for (let r = 0; r < rows; r++) {
      // Architectural horizontal slab belt course + shadow overhang
      fctx.fillStyle = theme.trim;
      fctx.fillRect(0, r * cellH, 512, 9);
      fctx.fillStyle = 'rgba(0,0,0,0.18)';
      fctx.fillRect(0, r * cellH + 9, 512, 3);
      hctx.fillStyle = '#efefef';
      hctx.fillRect(0, r * cellH, 512, 9);

      for (let c = 0; c < cols; c++) {
        const wx = c * cellW + 9;
        const wy = r * cellH + 16;
        const ww = cellW - 18;
        const wh = cellH - 24;

        // Recessed window depth shadow frame
        fctx.fillStyle = theme.mullion;
        fctx.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);
        hctx.fillStyle = '#383838'; // Deep window recess for normal relief
        hctx.fillRect(wx, wy, ww, wh);
        rctx.fillStyle = '#181818'; // Glossy reflective glass
        rctx.fillRect(wx, wy, ww, wh);

        // Reflective vertical glass gradient + subtle interior curtains
        const g = fctx.createLinearGradient(0, wy, 0, wy + wh);
        g.addColorStop(0, theme.glassTop);
        g.addColorStop(0.5, theme.glassBot);
        g.addColorStop(1, '#0e1924');
        fctx.fillStyle = g;
        fctx.fillRect(wx, wy, ww, wh);

        // Diagonal specular sky glint strip across pane
        fctx.fillStyle = 'rgba(255,255,255,0.14)';
        fctx.beginPath();
        fctx.moveTo(wx + 4, wy + wh);
        fctx.lineTo(wx + ww * 0.45, wy);
        fctx.lineTo(wx + ww * 0.65, wy);
        fctx.lineTo(wx + ww * 0.2, wy + wh);
        fctx.closePath();
        fctx.fill();

        // Crisp center mullion bar
        fctx.fillStyle = theme.mullion;
        fctx.fillRect(wx + ww / 2 - 1.5, wy, 3, wh);
        fctx.fillRect(wx, wy + wh * 0.62, ww, 2);

        // Interior room silhouette & night warm lights
        const litHash = ((r * 37 + c * 17 + tIdx * 53) * 29) % 100;
        if (litHash > 48) {
          const eg = ectx.createLinearGradient(0, wy, 0, wy + wh);
          eg.addColorStop(0, litHash > 82 ? '#ffc870' : theme.lit);
          eg.addColorStop(1, '#a06f36');
          ectx.fillStyle = eg;
          ectx.fillRect(wx + 2, wy + 2, ww / 2 - 3, wh - 4);
          if (litHash > 62) {
            ectx.fillRect(wx + ww / 2 + 1, wy + 2, ww / 2 - 3, wh - 4);
          }
        }
      }
    }

    buildingFacades.push(register(new THREE.CanvasTexture(fc), true, 1, 1));
    buildingNormals.push(register(buildNormalFromHeight(hc, 2.8), false, 1, 1));
    buildingRoughness.push(register(new THREE.CanvasTexture(rc), false, 1, 1));
    buildingEmissive.push(register(new THREE.CanvasTexture(ec), true, 1, 1));
  });

  // 5. Realistic furrowed tree bark
  const [bkC, bk] = createCanvas(128);
  const [bkhC, bkh] = createCanvas(128);
  bk.fillStyle = '#4f3a28';
  bk.fillRect(0, 0, 128, 128);
  bkh.fillStyle = '#808080';
  bkh.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 650; i++) {
    const x = (i * 23) % 128;
    const y = (i * 53) % 128;
    const h = 14 + (i % 24);
    const dark = i % 2 === 0;
    bk.fillStyle = dark ? '#362619' : '#654b34';
    bk.fillRect(x, y, 2 + (i % 3), h);
    bkh.fillStyle = dark ? '#3a3a3a' : '#c8c8c8';
    bkh.fillRect(x, y, 2 + (i % 3), h);
  }
  const barkAlbedo = register(new THREE.CanvasTexture(bkC), true, 1, 2);
  const barkNormal = register(buildNormalFromHeight(bkhC, 2.6), false, 1, 2);

  // 6. Soft radial contact shadow disc
  const [csC, cs] = createCanvas(128);
  const csGrad = cs.createRadialGradient(64, 64, 6, 64, 64, 60);
  csGrad.addColorStop(0, 'rgba(0,0,0,0.72)');
  csGrad.addColorStop(0.55, 'rgba(0,0,0,0.32)');
  csGrad.addColorStop(1, 'rgba(0,0,0,0)');
  cs.fillStyle = csGrad;
  cs.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(csC);
  contactShadow.colorSpace = THREE.SRGBColorSpace;
  created.push(contactShadow);

  // 7. Soft layered volumetric cloud puff
  const [clC, cl] = createCanvas(256);
  const puffs = [
    [128, 128, 90], [82, 140, 62], [174, 138, 66], [108, 98, 56], [156, 102, 54],
  ];
  for (const [px, py, pr] of puffs) {
    const cg = cl.createRadialGradient(px, py, 8, px, py, pr);
    cg.addColorStop(0, 'rgba(255,255,255,0.65)');
    cg.addColorStop(0.55, 'rgba(242,247,255,0.28)');
    cg.addColorStop(1, 'rgba(255,255,255,0)');
    cl.fillStyle = cg;
    cl.beginPath();
    cl.arc(px, py, pr, 0, Math.PI * 2);
    cl.fill();
  }
  const cloudPuff = new THREE.CanvasTexture(clC);
  cloudPuff.colorSpace = THREE.SRGBColorSpace;
  created.push(cloudPuff);

  // 8. Rich multi-octave water normal map
  const [whC, wh] = createCanvas(256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const wave =
        Math.sin(x * 0.14 + y * 0.06) * 32 +
        Math.cos(x * 0.08 - y * 0.16) * 28 +
        Math.sin((x - y) * 0.24) * 18 +
        Math.cos((x + y * 1.3) * 0.31) * 12;
      const v = Math.max(0, Math.min(255, Math.round(128 + wave)));
      wh.fillStyle = `rgb(${v},${v},${v})`;
      wh.fillRect(x, y, 1, 1);
    }
  }
  const waterNormal = register(buildNormalFromHeight(whC, 2.2), false, 24, 24);

  // 9. Animated foaming waterfall curtain texture
  const [wfC, wf] = createCanvas(128);
  const wfg = wf.createLinearGradient(0, 0, 128, 0);
  wfg.addColorStop(0, 'rgba(190,232,248,0.18)');
  wfg.addColorStop(0.2, 'rgba(215,245,255,0.85)');
  wfg.addColorStop(0.5, 'rgba(245,252,255,0.92)');
  wfg.addColorStop(0.8, 'rgba(215,245,255,0.82)');
  wfg.addColorStop(1, 'rgba(190,232,248,0.18)');
  wf.fillStyle = wfg;
  wf.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 160; i++) {
    const sx = (i * 19) % 128;
    const sy = (i * 37) % 128;
    wf.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.75)' : 'rgba(110,195,225,0.5)';
    wf.fillRect(sx, sy, 3, 20 + (i % 26));
  }
  const waterfallAlbedo = register(new THREE.CanvasTexture(wfC), true, 1, 2);

  // 10. Warm streetlight ground glow disc
  const [lgC, lg] = createCanvas(128);
  const lgGrad = lg.createRadialGradient(64, 64, 4, 64, 64, 60);
  lgGrad.addColorStop(0, 'rgba(255,232,175,0.52)');
  lgGrad.addColorStop(0.5, 'rgba(255,205,120,0.18)');
  lgGrad.addColorStop(1, 'rgba(255,190,90,0)');
  lg.fillStyle = lgGrad;
  lg.fillRect(0, 0, 128, 128);
  const lampGlowDisc = new THREE.CanvasTexture(lgC);
  lampGlowDisc.colorSpace = THREE.SRGBColorSpace;
  created.push(lampGlowDisc);

  return {
    terrainDetail,
    terrainNormal,
    terrainRoughness,
    roadAlbedo,
    roadNormal,
    roadRoughness,
    paverAlbedo,
    paverNormal,
    buildingFacades,
    buildingNormals,
    buildingRoughness,
    buildingEmissive,
    barkAlbedo,
    barkNormal,
    contactShadow,
    cloudPuff,
    waterNormal,
    waterfallAlbedo,
    lampGlowDisc,
    dispose: () => {
      for (const t of created) t.dispose();
    },
  };
}
