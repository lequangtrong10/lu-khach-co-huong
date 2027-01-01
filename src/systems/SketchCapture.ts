import type { LandmarkId } from '../types';

export interface SketchCaptureResult {
  sketchId: string;
  dataUrl: string;
}

const DB_NAME = 'lk_sketches';
const DB_VERSION = 1;
const STORE_NAME = 'sketches';
const TARGET_WIDTH = 640;
const JPEG_QUALITY = 0.82;

interface StoredSketchRecord {
  sketchId: string;
  landmarkId: LandmarkId;
  dataUrl: string;
  createdAt: number;
}

// Graceful in-memory fallback when IndexedDB is blocked/unavailable (private mode, headless restrictions)
const memoryFallback = new Map<string, string>();
let idbPromise: Promise<IDBDatabase | null> | null = null;

function openSketchDb(): Promise<IDBDatabase | null> {
  if (idbPromise) return idbPromise;
  idbPromise = new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'sketchId' });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onclose = () => {
          idbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return idbPromise;
}

function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : n | 0;
}

/** Deterministic PRNG for procedural giấy dó paper grain fibers. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Applies a gentle posterize + warm watercolor wash + subtle Sobel sepia ink edges
 * + giấy dó fiber grain directly on the pixel buffer of the offscreen canvas.
 */
function applyWatercolorAndInkPass(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  seed: number,
): void {
  const img = ctx.getImageData(0, 0, w, h);
  const src = new Uint8ClampedArray(img.data);
  const out = img.data;

  // Luminance buffer for fast Sobel edge detection
  const luma = new Float32Array(w * h);
  for (let i = 0, p = 0; i < luma.length; i++, p += 4) {
    luma[i] = 0.299 * src[p] + 0.587 * src[p + 1] + 0.114 * src[p + 2];
  }

  // Sepia ink target color: #3b2a1e
  const inkR = 59;
  const inkG = 42;
  const inkB = 30;
  // Warm giấy dó parchment tint target
  const paperR = 244;
  const paperG = 232;
  const paperB = 204;

  const rand = mulberry32(seed);
  const posterStep = 26; // Gentle watercolor pigment pooling

  for (let y = 0; y < h; y++) {
    const isBorder = y === 0 || y === h - 1;
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const p = idx * 4;

      let r = src[p];
      let g = src[p + 1];
      let b = src[p + 2];

      // 1. Gentle soft posterization blended with original for smooth watercolor wash
      const pr = Math.round(r / posterStep) * posterStep;
      const pg = Math.round(g / posterStep) * posterStep;
      const pb = Math.round(b / posterStep) * posterStep;
      r = r * 0.54 + pr * 0.46;
      g = g * 0.54 + pg * 0.46;
      b = b * 0.54 + pb * 0.46;

      // 2. Soft desaturation + warm aged parchment glaze
      const lum = luma[idx];
      r = r * 0.8 + lum * 0.2;
      g = g * 0.8 + lum * 0.2;
      b = b * 0.8 + lum * 0.2;

      r = r * 0.78 + paperR * 0.22;
      g = g * 0.79 + paperG * 0.21;
      b = b * 0.76 + paperB * 0.24;

      // 3. Subtle giấy dó speckle grain
      const grain = (rand() - 0.5) * 14;
      r += grain;
      g += grain * 0.92;
      b += grain * 0.78;

      // 4. Sobel ink edge detection in dark sepia ink (#3b2a1e)
      if (!isBorder && x > 0 && x < w - 1) {
        const tl = luma[idx - w - 1];
        const tc = luma[idx - w];
        const tr = luma[idx - w + 1];
        const ml = luma[idx - 1];
        const mr = luma[idx + 1];
        const bl = luma[idx + w - 1];
        const bc = luma[idx + w];
        const br = luma[idx + w + 1];

        const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
        const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
        const mag = Math.sqrt(gx * gx + gy * gy);

        // Soft ink threshold so sky/water stay clean and roofs/trees gain hand-drawn lines
        const edge = Math.min(1, Math.max(0, (mag - 34) / 115));
        const inkMix = edge * edge * 0.62;
        if (inkMix > 0.01) {
          r = r * (1 - inkMix) + inkR * inkMix;
          g = g * (1 - inkMix) + inkG * inkMix;
          b = b * (1 - inkMix) + inkB * inkMix;
        }
      }

      out[p] = clampByte(r);
      out[p + 1] = clampByte(g);
      out[p + 2] = clampByte(b);
      out[p + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);

  // Subtle horizontal & diagonal paper fibers
  ctx.save();
  ctx.lineWidth = 0.7;
  const fiberCount = Math.min(240, Math.floor((w * h) / 950));
  for (let i = 0; i < fiberCount; i++) {
    const fx = rand() * w;
    const fy = rand() * h;
    const len = 6 + rand() * 18;
    const angle = (rand() - 0.5) * 0.9;
    ctx.strokeStyle =
      i % 3 === 0 ? 'rgba(130, 102, 70, 0.08)' : 'rgba(255, 250, 236, 0.14)';
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx + Math.cos(angle) * len, fy + Math.sin(angle) * len);
    ctx.stroke();
  }
  ctx.restore();

  // Soft watercolor pooling radial vignette
  const vig = ctx.createRadialGradient(
    w * 0.5,
    h * 0.48,
    Math.min(w, h) * 0.3,
    w * 0.5,
    h * 0.5,
    Math.hypot(w, h) * 0.56,
  );
  vig.addColorStop(0, 'rgba(59, 42, 30, 0)');
  vig.addColorStop(0.75, 'rgba(92, 66, 42, 0.08)');
  vig.addColorStop(1, 'rgba(59, 42, 30, 0.34)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);
}

/**
 * Draws a vermilion red seal stamp ("triện đỏ") styled after traditional Vietnamese ink seals.
 */
function drawVermilionSeal(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  charText: string,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.04);

  // Subtle ink bleed halo
  ctx.fillStyle = 'rgba(166, 42, 28, 0.9)';
  ctx.beginPath();
  ctx.roundRect(-size * 0.5, -size * 0.5, size, size, 4);
  ctx.fill();

  // Inner carved border
  ctx.strokeStyle = 'rgba(248, 239, 218, 0.85)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(-size * 0.5 + 3, -size * 0.5 + 3, size - 6, size - 6, 2);
  ctx.stroke();

  // Carved seal glyph
  ctx.fillStyle = '#fbf2e0';
  ctx.font = `700 ${Math.round(size * 0.48)}px "Palatino Linotype", Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(charText, 0, 1);

  ctx.restore();
}

function renderWatercolorCanvas(
  sourceCanvas: HTMLCanvasElement,
  landmarkNameVi: string,
  subtitleVi: string,
  lunarLabel: string,
): HTMLCanvasElement {
  const srcW = Math.max(1, sourceCanvas.width || TARGET_WIDTH);
  const srcH = Math.max(1, sourceCanvas.height || 360);
  const aspect = Math.max(0.55, Math.min(2.2, srcW / srcH));

  const padX = 22;
  const padTop = 20;
  const captionH = 68;
  const artW = TARGET_WIDTH - padX * 2;
  const artH = Math.max(220, Math.min(440, Math.round(artW / aspect)));
  const totalW = TARGET_WIDTH;
  const totalH = padTop + artH + captionH;

  const out = document.createElement('canvas');
  out.width = totalW;
  out.height = totalH;
  const ctx = out.getContext('2d');
  if (!ctx) return out;

  // Base aged giấy dó mount
  const bg = ctx.createLinearGradient(0, 0, 0, totalH);
  bg.addColorStop(0, '#f4ebd4');
  bg.addColorStop(0.5, '#ede0c0');
  bg.addColorStop(1, '#e3d1a8');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, totalW, totalH);

  // Subtle mount grain specks
  const seed = Array.from(landmarkNameVi).reduce(
    (acc, ch) => (acc * 31 + ch.charCodeAt(0)) | 0,
    1337,
  );
  const rand = mulberry32(seed);
  ctx.fillStyle = 'rgba(110, 82, 52, 0.05)';
  for (let i = 0; i < 420; i++) {
    ctx.fillRect(rand() * totalW, rand() * totalH, 1.5, 1.2);
  }

  // Render source frame into an inner painting canvas and apply watercolor + sepia Sobel edges
  const art = document.createElement('canvas');
  art.width = artW;
  art.height = artH;
  const actx = art.getContext('2d', { willReadFrequently: true });
  if (actx) {
    try {
      actx.drawImage(sourceCanvas, 0, 0, artW, artH);
      applyWatercolorAndInkPass(actx, artW, artH, seed);
    } catch {
      // Fallback soft watercolor landscape wash if canvas readback is tainted
      const sky = actx.createLinearGradient(0, 0, 0, artH);
      sky.addColorStop(0, '#e8dcc0');
      sky.addColorStop(0.6, '#c5d4c2');
      sky.addColorStop(1, '#8ea48b');
      actx.fillStyle = sky;
      actx.fillRect(0, 0, artW, artH);
    }
    ctx.drawImage(art, padX, padTop);
  }

  // Double sepia ink border framing the painting
  ctx.strokeStyle = 'rgba(59, 42, 30, 0.72)';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(padX, padTop, artW, artH);
  ctx.strokeStyle = 'rgba(148, 108, 48, 0.42)';
  ctx.lineWidth = 1;
  ctx.strokeRect(padX - 5, padTop - 5, artW + 10, artH + 10);

  // Outer parchment border
  ctx.strokeStyle = 'rgba(84, 62, 38, 0.35)';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(6, 6, totalW - 12, totalH - 12);

  // Caption area (Vietnamese calligraphy title + subtitle & lunar date)
  const capTop = padTop + artH + 16;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  ctx.fillStyle = '#3b2a1e';
  ctx.font = '700 italic 21px "Palatino Linotype", "Book Antiqua", Georgia, serif';
  ctx.fillText(landmarkNameVi, padX + 2, capTop);

  const subParts = [subtitleVi.trim(), lunarLabel.trim()].filter(Boolean);
  ctx.fillStyle = '#5c4632';
  ctx.font = '500 12.5px "Segoe UI", "Helvetica Neue", Arial, sans-serif';
  ctx.fillText(subParts.join(' · '), padX + 2, capTop + 26, artW - 60);

  // Vermilion red seal stamp ("triện đỏ") in bottom-right caption margin
  drawVermilionSeal(ctx, totalW - padX - 20, capTop + 20, 34, 'Ký');

  return out;
}

function makeSketchId(landmarkId: LandmarkId): string {
  return `sketch_${landmarkId}_${Date.now()}`;
}

export async function captureAndSaveSketch(
  sourceCanvas: HTMLCanvasElement,
  landmarkId: LandmarkId,
  landmarkNameVi: string,
  subtitleVi: string,
  lunarLabel: string,
): Promise<SketchCaptureResult> {
  const sketchId = makeSketchId(landmarkId);
  const painted = renderWatercolorCanvas(sourceCanvas, landmarkNameVi, subtitleVi, lunarLabel);

  let dataUrl = '';
  try {
    dataUrl = painted.toDataURL('image/jpeg', JPEG_QUALITY);
  } catch {
    dataUrl = '';
  }

  if (dataUrl) {
    memoryFallback.set(sketchId, dataUrl);
  }

  const db = await openSketchDb();
  if (db && dataUrl) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const rec: StoredSketchRecord = {
          sketchId,
          landmarkId,
          dataUrl,
          createdAt: Date.now(),
        };
        store.put(rec);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  return { sketchId, dataUrl };
}

export async function getSketchImage(sketchId: string): Promise<string | null> {
  if (!sketchId) return null;
  const cached = memoryFallback.get(sketchId);
  if (cached) return cached;

  const db = await openSketchDb();
  if (!db) return null;

  return new Promise<string | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(sketchId);
      req.onsuccess = () => {
        const rec = req.result as StoredSketchRecord | undefined;
        if (rec?.dataUrl) {
          memoryFallback.set(sketchId, rec.dataUrl);
          resolve(rec.dataUrl);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function getAllSketchIds(): Promise<string[]> {
  const ids = new Set<string>(memoryFallback.keys());
  const db = await openSketchDb();
  if (!db) return Array.from(ids);

  return new Promise<string[]>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAllKeys();
      req.onsuccess = () => {
        const keys = Array.isArray(req.result) ? req.result : [];
        for (const k of keys) {
          if (typeof k === 'string') ids.add(k);
        }
        resolve(Array.from(ids));
      };
      req.onerror = () => resolve(Array.from(ids));
    } catch {
      resolve(Array.from(ids));
    }
  });
}

export async function deleteAllSketches(): Promise<void> {
  memoryFallback.clear();
  const db = await openSketchDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}
