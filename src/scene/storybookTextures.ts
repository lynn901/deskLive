import * as THREE from 'three';
import { mulberry32 } from './terrainMath';

export interface StorybookTexturePack {
  toonGradient: THREE.DataTexture;
  smoothToonGradient: THREE.DataTexture;
  meadowMap: THREE.CanvasTexture;
  bushMap: THREE.CanvasTexture;
  leafClusterMap: THREE.CanvasTexture;
  cypressMap: THREE.CanvasTexture;
  paperBumpMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  pollenSpriteMap: THREE.CanvasTexture;
  snowSpriteMap: THREE.CanvasTexture;
  mistSpriteMap: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Generates a soft 5-band watercolor cel-shading ramp for MeshToonMaterial.
 */
function createToonGradientMap(smooth = false): THREE.DataTexture {
  // Smooth painterly tonal bands: deep moss shadow -> cool midtone -> bright sunlit wash
  const stops = [92, 134, 178, 218, 250];
  const data = new Uint8Array(stops.length * 4);
  for (let i = 0; i < stops.length; i++) {
    const v = stops[i];
    data[i * 4 + 0] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, stops.length, 1, THREE.RGBAFormat);
  tex.minFilter = smooth ? THREE.LinearFilter : THREE.NearestFilter;
  tex.magFilter = smooth ? THREE.LinearFilter : THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Neutral-luminance storybook watercolor/gouache meadow texture with delicate ink grass-tuft
 * hatching and subtle paper grain. Kept hue-neutral (like bushMap) so seasonal terrain vertex
 * colors shift faithfully from tender spring green -> lush summer emerald -> golden autumn ochre
 * -> dormant winter dry-straw tan without green color-lock or permanent out-of-season flower dots.
 */
function createMeadowTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(88101);

  // Neutral warm-ivory gouache base so seasonal vertex colors tint with full chromatic fidelity
  ctx.fillStyle = '#F2F2EC';
  ctx.fillRect(0, 0, size, size);

  // Soft mottled tonal watercolor clouds (tiled seamlessly via wrap offsets)
  for (let i = 0; i < 90; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 45 + rand() * 115;
    const bright = rand() > 0.45;
    const color = bright ? 'rgba(255, 255, 250, 0.22)' : 'rgba(186, 184, 172, 0.16)';
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const grad = ctx.createRadialGradient(x + ox, y + oy, 4, x + ox, y + oy, r);
        grad.addColorStop(0, color);
        grad.addColorStop(1, 'rgba(242, 242, 236, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Subtle horizontal ink grass-tuft hatch clusters (neutral umber-charcoal so they harmonize in all 4 seasons)
  ctx.lineCap = 'round';
  for (let i = 0; i < 540; i++) {
    const gx = rand() * size;
    const gy = rand() * size;
    const blades = 3 + Math.floor(rand() * 5);
    const span = 10 + rand() * 18;
    const dark = rand() > 0.38;
    ctx.strokeStyle = dark ? 'rgba(92, 88, 76, 0.30)' : 'rgba(132, 128, 114, 0.28)';
    ctx.lineWidth = 1.15;

    for (let b = 0; b < blades; b++) {
      const bx = gx + (b / blades - 0.5) * span;
      const bh = 4.5 + rand() * 7.5;
      const tilt = (rand() - 0.5) * 4.5;
      ctx.beginPath();
      ctx.moveTo(bx, gy);
      ctx.quadraticCurveTo(bx + tilt * 0.4, gy - bh * 0.55, bx + tilt, gy - bh);
      ctx.stroke();
    }
  }

  // Fine subtle dry-brush gouache specks (pure luminance texture, no permanent off-season flowers)
  for (let i = 0; i < 140; i++) {
    const fx = rand() * size;
    const fy = rand() * size;
    const r = 1.4 + rand() * 2.2;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255, 255, 252, 0.24)' : 'rgba(166, 162, 148, 0.16)';
    ctx.beginPath();
    ctx.ellipse(fx, fy, r * 1.3, r * 0.75, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 9);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Neutral-luminance gouache bush texture with fine ink foliage hatching,
 * designed to be tinted cleanly by per-instance foliage colors.
 */
function createBushFoliageTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(44217);

  // Clean soft off-white gouache base so instance greens stay luminous and crisp
  ctx.fillStyle = '#F3F4EC';
  ctx.fillRect(0, 0, size, size);

  // Gentle top-lit watercolor wash to deep mossy base
  const vGrad = ctx.createLinearGradient(0, 0, 0, size);
  vGrad.addColorStop(0, 'rgba(255, 255, 242, 0.24)');
  vGrad.addColorStop(0.58, 'rgba(232, 238, 224, 0.04)');
  vGrad.addColorStop(1, 'rgba(92, 118, 92, 0.30)');
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, size, size);

  // Very subtle soft painterly color-value clouds (no harsh dark circles)
  for (let i = 0; i < 65; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 24 + rand() * 52;
    const grad = ctx.createRadialGradient(x, y, 2, x, y, r);
    const bright = rand() > 0.48;
    grad.addColorStop(0, bright ? 'rgba(255, 255, 240, 0.14)' : 'rgba(110, 138, 108, 0.10)');
    grad.addColorStop(1, 'rgba(243, 244, 236, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Delicate fine-nib ink pen hatching clustered along foliage ridges & lower skirts
  ctx.lineCap = 'round';
  for (let i = 0; i < 680; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const lowerBias = y / size;
    if (rand() > 0.28 + lowerBias * 0.65) continue;
    const len = 6 + rand() * 14;
    ctx.strokeStyle = `rgba(24, 38, 28, ${0.12 + lowerBias * 0.20})`;
    ctx.lineWidth = 0.85 + rand() * 0.45;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + (rand() - 0.5) * 2.5, y - len * 0.5, x + (rand() - 0.5) * 2.0, y - len);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(2, 1);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Hand-drawn Studio Ghibli / storybook watercolor botanical leaf-cluster sprig texture (transparent PNG).
 * Neutral bright watercolor leaves with delicate fine-nib ink contours and soft internal shade hierarchy,
 * designed to tint cleanly into spring chartreuse/blossom, summer emerald, and autumn gold/amber/russet
 * while shedding cleanly cluster-by-cluster (inspired by ez-tree & ghibli-style-shader leaf cards).
 */
function createLeafClusterTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const cx = size * 0.5;
  const cy = size * 0.5;

  // Curated asymmetrical bouquet of 13 overlapping hand-drawn pointed botanical leaves (back-to-front)
  const leaves: ReadonlyArray<{
    x: number;
    y: number;
    angle: number;
    len: number;
    wid: number;
    tone: 'deep' | 'mid' | 'bright';
  }> = [
    // Back / lower shaded perimeter leaves
    { x: -34, y: 26, angle: 2.38, len: 62, wid: 30, tone: 'deep' },
    { x: 32, y: 28, angle: 0.78, len: 60, wid: 30, tone: 'deep' },
    { x: -2, y: 40, angle: 1.56, len: 56, wid: 28, tone: 'deep' },
    { x: -46, y: -4, angle: 3.04, len: 60, wid: 29, tone: 'deep' },
    { x: 46, y: -6, angle: 0.10, len: 60, wid: 29, tone: 'deep' },
    // Mid-layer lush overlapping leaves
    { x: -32, y: -32, angle: -2.42, len: 62, wid: 31, tone: 'mid' },
    { x: 34, y: -30, angle: -0.72, len: 62, wid: 31, tone: 'mid' },
    { x: -22, y: 12, angle: 2.55, len: 56, wid: 28, tone: 'mid' },
    { x: 22, y: 10, angle: 0.56, len: 56, wid: 28, tone: 'mid' },
    { x: 0, y: -44, angle: -1.56, len: 60, wid: 30, tone: 'mid' },
    // Foreground sunlit upper crown leaves
    { x: -16, y: -16, angle: -2.20, len: 54, wid: 28, tone: 'bright' },
    { x: 18, y: -14, angle: -0.92, len: 52, wid: 27, tone: 'bright' },
    { x: 0, y: -2, angle: -1.48, len: 52, wid: 28, tone: 'bright' },
  ];

  const traceLeafPath = (len: number, wid: number) => {
    const halfL = len * 0.5;
    const halfW = wid * 0.5;
    ctx.beginPath();
    ctx.moveTo(-halfL, 0);
    ctx.bezierCurveTo(-halfL * 0.32, -halfW * 1.12, halfL * 0.42, -halfW * 0.96, halfL, 0);
    ctx.bezierCurveTo(halfL * 0.42, halfW * 0.96, -halfL * 0.32, halfW * 1.12, -halfL, 0);
    ctx.closePath();
  };

  for (const lf of leaves) {
    ctx.save();
    ctx.translate(cx + lf.x, cy + lf.y);
    ctx.rotate(lf.angle);

    // Luminous neutral-bright watercolor gradient along leaf blade so seasonal colors glow softly
    const grad = ctx.createLinearGradient(-lf.len * 0.5, 0, lf.len * 0.5, 0);
    if (lf.tone === 'deep') {
      grad.addColorStop(0, '#D2DBC6');
      grad.addColorStop(0.6, '#E5ECD9');
      grad.addColorStop(1, '#F0F5E6');
    } else if (lf.tone === 'mid') {
      grad.addColorStop(0, '#E2EAD7');
      grad.addColorStop(0.55, '#F2F6E9');
      grad.addColorStop(1, '#FBFDF4');
    } else {
      grad.addColorStop(0, '#EFF4E6');
      grad.addColorStop(0.55, '#F9FBF3');
      grad.addColorStop(1, '#FFFFFF');
    }

    traceLeafPath(lf.len, lf.wid);
    ctx.fillStyle = grad;
    ctx.fill();

    // Subtle central ink midrib vein
    ctx.beginPath();
    ctx.moveTo(-lf.len * 0.38, 0);
    ctx.quadraticCurveTo(0, -lf.wid * 0.06, lf.len * 0.32, 0);
    ctx.strokeStyle = 'rgba(36, 52, 38, 0.22)';
    ctx.lineWidth = 1.1;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Refined fine-nib storybook charcoal ink contour around every leaf
    traceLeafPath(lf.len, lf.wid);
    ctx.strokeStyle = 'rgba(30, 45, 34, 0.78)';
    ctx.lineWidth = 2.15;
    ctx.lineJoin = 'round';
    ctx.stroke();

    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(maxAnisotropy, 4);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Vertical fine-ink cypress texture for tall slender dark conifer spires.
 */
function createCypressTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(99123);

  ctx.fillStyle = '#EAECE5';
  ctx.fillRect(0, 0, size, size);

  const vGrad = ctx.createLinearGradient(0, 0, 0, size);
  vGrad.addColorStop(0, 'rgba(255, 255, 240, 0.22)');
  vGrad.addColorStop(1, 'rgba(42, 62, 46, 0.38)');
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, size, size);

  ctx.lineCap = 'round';
  for (let i = 0; i < 280; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 14 + rand() * 28;
    ctx.strokeStyle =
      rand() > 0.3 ? 'rgba(22, 36, 25, 0.28)' : 'rgba(236, 244, 210, 0.16)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rand() - 0.5) * 2.5, y - len);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Cold-press watercolor paper tooth grayscale bump map (linear space).
 */
function createPaperBumpTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const imgData = ctx.createImageData(size, size);
  const rand = mulberry32(7171);

  for (let i = 0; i < imgData.data.length; i += 4) {
    const v = 112 + Math.floor(rand() * 34);
    imgData.data[i] = v;
    imgData.data[i + 1] = v;
    imgData.data[i + 2] = v;
    imgData.data[i + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Soft radial ground contact shadow disc in cool forest-ink tone.
 */
function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(30, 48, 32, 0.52)');
  grad.addColorStop(0.55, 'rgba(38, 60, 38, 0.24)');
  grad.addColorStop(1, 'rgba(38, 60, 38, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Soft glowing painterly dandelion/pollen sprite texture.
 */
function createPollenSpriteTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 253, 240, 1)');
  grad.addColorStop(0.42, 'rgba(248, 246, 210, 0.85)');
  grad.addColorStop(0.78, 'rgba(220, 232, 150, 0.22)');
  grad.addColorStop(1, 'rgba(220, 232, 150, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Crisp painterly snowflake crystal sprite texture.
 */
function createSnowSpriteTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;

  const grad = ctx.createRadialGradient(half, half, 1, half, half, half);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.38, 'rgba(244, 250, 255, 0.92)');
  grad.addColorStop(0.72, 'rgba(224, 238, 248, 0.32)');
  grad.addColorStop(1, 'rgba(224, 238, 248, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle hand-drawn 6-spoke crystal glint
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI) / 3;
    ctx.beginPath();
    ctx.moveTo(half - Math.cos(a) * 14, half - Math.sin(a) * 14);
    ctx.lineTo(half + Math.cos(a) * 14, half + Math.sin(a) * 14);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Soft feathered watercolor mist / cloud wisp sprite for overcast clouds and valley morning fog.
 */
function createMistSpriteTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const puffs = [
    { x: 64, y: 66, r: 46, a: 0.34 },
    { x: 42, y: 70, r: 34, a: 0.28 },
    { x: 86, y: 68, r: 36, a: 0.28 },
    { x: 58, y: 54, r: 34, a: 0.26 },
    { x: 74, y: 58, r: 30, a: 0.24 },
  ];
  for (const p of puffs) {
    const grad = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, p.r);
    grad.addColorStop(0, `rgba(248, 250, 244, ${p.a})`);
    grad.addColorStop(0.55, `rgba(240, 244, 236, ${p.a * 0.45})`);
    grad.addColorStop(1, 'rgba(240, 244, 236, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createStorybookTextures(maxAnisotropy: number): StorybookTexturePack {
  const toonGradient = createToonGradientMap(false);
  const smoothToonGradient = createToonGradientMap(true);
  const meadowMap = createMeadowTexture(maxAnisotropy);
  const bushMap = createBushFoliageTexture(maxAnisotropy);
  const leafClusterMap = createLeafClusterTexture(maxAnisotropy);
  const cypressMap = createCypressTexture(maxAnisotropy);
  const paperBumpMap = createPaperBumpTexture();
  const contactShadowMap = createContactShadowTexture();
  const pollenSpriteMap = createPollenSpriteTexture();
  const snowSpriteMap = createSnowSpriteTexture();
  const mistSpriteMap = createMistSpriteTexture();

  return {
    toonGradient,
    smoothToonGradient,
    meadowMap,
    bushMap,
    leafClusterMap,
    cypressMap,
    paperBumpMap,
    contactShadowMap,
    pollenSpriteMap,
    snowSpriteMap,
    mistSpriteMap,
    dispose: () => {
      toonGradient.dispose();
      smoothToonGradient.dispose();
      meadowMap.dispose();
      bushMap.dispose();
      leafClusterMap.dispose();
      cypressMap.dispose();
      paperBumpMap.dispose();
      contactShadowMap.dispose();
      pollenSpriteMap.dispose();
      snowSpriteMap.dispose();
      mistSpriteMap.dispose();
    },
  };
}
