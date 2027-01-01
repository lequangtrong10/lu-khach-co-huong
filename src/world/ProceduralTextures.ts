import * as THREE from 'three';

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

function makeCanvas(size: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context for procedural texture.');
  }
  return { canvas, ctx };
}

function configureTexture(
  canvas: HTMLCanvasElement,
  options: {
    srgb: boolean;
    repeatX?: number;
    repeatY?: number;
    wrap?: THREE.Wrapping;
  },
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = options.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  const wrap = options.wrap ?? THREE.RepeatWrapping;
  tex.wrapS = wrap;
  tex.wrapT = wrap;
  tex.repeat.set(options.repeatX ?? 1, options.repeatY ?? 1);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export class ProceduralTextures {
  readonly grassDetail: THREE.CanvasTexture;
  readonly roofTileColor: THREE.CanvasTexture;
  readonly roofTileBump: THREE.CanvasTexture;
  readonly plasterWallColor: THREE.CanvasTexture;
  readonly woodColor: THREE.CanvasTexture;
  readonly woodBump: THREE.CanvasTexture;
  readonly stoneColor: THREE.CanvasTexture;
  readonly stoneBump: THREE.CanvasTexture;
  readonly bambooColor: THREE.CanvasTexture;
  readonly silkColor: THREE.CanvasTexture;
  readonly glowSprite: THREE.CanvasTexture;
  readonly smokeSprite: THREE.CanvasTexture;
  readonly waterNormal: THREE.CanvasTexture;
  readonly runeSprite: THREE.CanvasTexture;
  readonly awningRed: THREE.CanvasTexture;
  readonly awningIndigo: THREE.CanvasTexture;
  readonly awningSaffron: THREE.CanvasTexture;
  readonly awningJade: THREE.CanvasTexture;
  readonly waterfallTex: THREE.CanvasTexture;
  readonly mistSprite: THREE.CanvasTexture;
  readonly petalSprite: THREE.CanvasTexture;
  readonly scrollTex: THREE.CanvasTexture;
  readonly chamBrickColor: THREE.CanvasTexture;
  readonly hoiAnWallColor: THREE.CanvasTexture;
  readonly cobaltCeramicColor: THREE.CanvasTexture;

  private readonly allTextures: THREE.CanvasTexture[] = [];

  constructor() {
    this.grassDetail = this.register(this.createGrassDetail());
    this.roofTileColor = this.register(this.createRoofTileColor());
    this.roofTileBump = this.register(this.createRoofTileBump());
    this.plasterWallColor = this.register(this.createPlasterWall());
    this.woodColor = this.register(this.createWoodColor());
    this.woodBump = this.register(this.createWoodBump());
    this.stoneColor = this.register(this.createStoneColor());
    this.stoneBump = this.register(this.createStoneBump());
    this.bambooColor = this.register(this.createBambooColor());
    this.silkColor = this.register(this.createSilkColor());
    this.glowSprite = this.register(this.createGlowSprite());
    this.smokeSprite = this.register(this.createSmokeSprite());
    this.waterNormal = this.register(this.createWaterNormal());
    this.runeSprite = this.register(this.createRuneSprite());
    this.awningRed = this.register(this.createAwningStripe('#b8382f', '#f4ead2', 710));
    this.awningIndigo = this.register(this.createAwningStripe('#2f4c7a', '#f2ead6', 711));
    this.awningSaffron = this.register(this.createAwningStripe('#d68f28', '#faf1d8', 712));
    this.awningJade = this.register(this.createAwningStripe('#2d7c64', '#f2eedc', 713));
    this.waterfallTex = this.register(this.createWaterfallTex());
    this.mistSprite = this.register(this.createMistSprite());
    this.petalSprite = this.register(this.createPetalSprite());
    this.scrollTex = this.register(this.createScrollTex());
    this.chamBrickColor = this.register(this.createChamBrickColor());
    this.hoiAnWallColor = this.register(this.createHoiAnWallColor());
    this.cobaltCeramicColor = this.register(this.createCobaltCeramicColor());
  }

  private register(tex: THREE.CanvasTexture): THREE.CanvasTexture {
    this.allTextures.push(tex);
    return tex;
  }

  // Neutral-bright painterly brush detail multiplied gently with terrain vertex colors
  private createGrassDetail(): THREE.CanvasTexture {
    const size = 256;
    const { canvas, ctx } = makeCanvas(size);
    const rng = mulberry32(101);

    ctx.fillStyle = '#efefef';
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 620; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const r = 4 + rng() * 14;
      const shade = Math.floor(215 + rng() * 38);
      const warmShift = Math.floor(rng() * 8 - 4);
      ctx.fillStyle = `rgba(${Math.min(255, shade + warmShift)}, ${shade}, ${Math.max(195, shade - 6)}, 0.14)`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Fine painted grain flecks (tileable wrap edges)
    for (let i = 0; i < 900; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const h = 3 + rng() * 8;
      const lean = (rng() - 0.5) * 4;
      const dark = rng() > 0.45;
      ctx.strokeStyle = dark ? 'rgba(155, 152, 138, 0.18)' : 'rgba(255, 252, 238, 0.22)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + lean, y - h);
      ctx.stroke();
    }

    return configureTexture(canvas, { srgb: true, repeatX: 28, repeatY: 28 });
  }

  // Traditional Vietnamese yin-yang clay roof tiles (ngói âm dương) with gentle moss
  private createRoofTileColor(): THREE.CanvasTexture {
    const size = 256;
    const { canvas, ctx } = makeCanvas(size);
    const rng = mulberry32(202);

    ctx.fillStyle = '#8b412d';
    ctx.fillRect(0, 0, size, size);

    const cols = 12;
    const rows = 10;
    const cw = size / cols;
    const rh = size / rows;

    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const x = col * cw;
        const y = row * rh;
        const v = rng();
        const r = Math.floor(148 + v * 32);
        const g = Math.floor(68 + v * 22);
        const b = Math.floor(46 + v * 16);
        const grad = ctx.createLinearGradient(x, y, x + cw, y);
        grad.addColorStop(0, `rgb(${r - 36}, ${g - 20}, ${b - 14})`);
        grad.addColorStop(0.5, `rgb(${r + 14}, ${g + 8}, ${b + 5})`);
        grad.addColorStop(1, `rgb(${r - 32}, ${g - 18}, ${b - 12})`);
        ctx.fillStyle = grad;
        ctx.fillRect(x, y, cw + 0.5, rh);

        // Curved tile lip shadow
        ctx.fillStyle = 'rgba(42, 18, 12, 0.42)';
        ctx.beginPath();
        ctx.arc(x + cw * 0.5, y + rh, cw * 0.52, Math.PI, 0, false);
        ctx.fill();

        // Warm sun-baked edge highlight
        ctx.strokeStyle = 'rgba(224, 152, 114, 0.28)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(x + cw * 0.5, y + rh - 2, cw * 0.46, Math.PI + 0.2, -0.2, false);
        ctx.stroke();

        // Subtle moss patch on aged tiles
        if (rng() > 0.72) {
          ctx.fillStyle = `rgba(98, 118, 66, ${0.18 + rng() * 0.24})`;
          ctx.beginPath();
          ctx.arc(x + rng() * cw, y + rng() * rh, 3 + rng() * 6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    return configureTexture(canvas, { srgb: true, repeatX: 2.5, repeatY: 1.5 });
  }

  private createRoofTileBump(): THREE.CanvasTexture {
    const size = 256;
    const { canvas, ctx } = makeCanvas(size);
    ctx.fillStyle = '#404040';
    ctx.fillRect(0, 0, size, size);

    const cols = 12;
    const rows = 10;
    const cw = size / cols;
    const rh = size / rows;

    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const x = col * cw;
        const y = row * rh;
        const grad = ctx.createLinearGradient(x, y, x + cw, y);
        grad.addColorStop(0, '#323232');
        grad.addColorStop(0.5, '#eaeaea');
        grad.addColorStop(1, '#323232');
        ctx.fillStyle = grad;
        ctx.fillRect(x, y, cw, rh - 2);
        ctx.fillStyle = '#181818';
        ctx.fillRect(x, y + rh - 3, cw, 3);
      }
    }

    return configureTexture(canvas, { srgb: false, repeatX: 2.5, repeatY: 1.5 });
  }

  // Aged warm Vietnamese lime-ochre plaster wall (tường vôi vàng cố hương)
  private createPlasterWall(): THREE.CanvasTexture {
    const size = 256;
    const { canvas, ctx } = makeCanvas(size);
    const rng = mulberry32(303);

    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, '#ead8b2');
    grad.addColorStop(0.68, '#dfC898');
    grad.addColorStop(1, '#b6a37a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 420; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const r = 6 + rng() * 20;
      const warm = rng() > 0.45;
      ctx.fillStyle = warm
        ? `rgba(248, 234, 198, ${0.06 + rng() * 0.08})`
        : `rgba(148, 128, 92, ${0.05 + rng() * 0.09})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle rain streaks near bottom
    for (let i = 0; i < 45; i++) {
      const x = rng() * size;
      const h = 28 + rng() * 68;
      ctx.fillStyle = 'rgba(104, 108, 76, 0.09)';
      ctx.fillRect(x, size - h, 2 + rng() * 5, h);
    }

    return configureTexture(canvas, { srgb: true, repeatX: 1, repeatY: 1 });
  }

  // Weathered dark Vietnamese teak / gỗ lim
  private createWoodColor(): THREE.CanvasTexture {
    const size = 256;
    const { canvas, ctx } = makeCanvas(size);
    const rng = mulberry32(404);

    ctx.fillStyle = '#6f4b32';
    ctx.fillRect(0, 0, size, size);

    const planks = 6;
    const ph = size / planks;
    for (let p = 0; p < planks; p++) {
      const y = p * ph;
      const tone = rng() * 26 - 13;
      ctx.fillStyle = `rgb(${Math.floor(114 + tone)}, ${Math.floor(76 + tone * 0.7)}, ${Math.floor(50 + tone * 0.5)})`;
      ctx.fillRect(0, y, size, ph - 1.5);

      // Wood grain fibers
      for (let g = 0; g < 26; g++) {
        const gy = y + rng() * (ph - 2);
        ctx.strokeStyle =
          rng() > 0.5 ? 'rgba(62, 36, 20, 0.25)' : 'rgba(164, 120, 82, 0.16)';
        ctx.lineWidth = 0.8 + rng() * 1.4;
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.bezierCurveTo(
          size * 0.33,
          gy + (rng() - 0.5) * 6,
          size * 0.66,
          gy + (rng() - 0.5) * 6,
          size,
          gy,
        );
        ctx.stroke();
      }

      // Plank seam
      ctx.fillStyle = 'rgba(38, 22, 12, 0.62)';
      ctx.fillRect(0, y + ph - 2, size, 2);
    }

    return configureTexture(canvas, { srgb: true, repeatX: 1, repeatY: 1 });
  }

  private createWoodBump(): THREE.CanvasTexture {
    const size = 256;
    const { canvas, ctx } = makeCanvas(size);
    const rng = mulberry32(405);

    ctx.fillStyle = '#909090';
    ctx.fillRect(0, 0, size, size);

    const planks = 6;
    const ph = size / planks;
    for (let p = 0; p < planks; p++) {
      const y = p * ph;
      for (let g = 0; g < 24; g++) {
        const gy = y + rng() * (ph - 2);
        ctx.strokeStyle = rng() > 0.5 ? 'rgba(40,40,40,0.3)' : 'rgba(210,210,210,0.22)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(size, gy);
        ctx.stroke();
      }
      ctx.fillStyle = '#181818';
      ctx.fillRect(0, y + ph - 2, size, 2);
    }

    return configureTexture(canvas, { srgb: false, repeatX: 1, repeatY: 1 });
  }

  // Mossy carved stone blocks (bridges, temple steps, waystones, stargazing ruins)
  private createStoneColor(): THREE.CanvasTexture {
    const size = 256;
    const { canvas, ctx } = makeCanvas(size);
    const rng = mulberry32(505);

    ctx.fillStyle = '#8b8a80';
    ctx.fillRect(0, 0, size, size);

    const rows = 4;
    const cols = 4;
    const rh = size / rows;
    const cw = size / cols;

    for (let r = 0; r < rows; r++) {
      const offset = r % 2 === 1 ? cw * 0.5 : 0;
      for (let c = -1; c <= cols; c++) {
        const x = c * cw + offset;
        const y = r * rh;
        const v = rng();
        const base = Math.floor(126 + v * 36);
        ctx.fillStyle = `rgb(${base + 4}, ${base + 2}, ${base - 6})`;
        ctx.fillRect(x + 2, y + 2, cw - 4, rh - 4);

        // Soft speckles
        for (let s = 0; s < 16; s++) {
          ctx.fillStyle =
            rng() > 0.5 ? 'rgba(70,70,64,0.22)' : 'rgba(220,216,204,0.16)';
          ctx.beginPath();
          ctx.arc(
            x + 4 + rng() * (cw - 8),
            y + 4 + rng() * (rh - 8),
            1.5 + rng() * 3.5,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }

        // Moss tucked into mortar crevices
        if (rng() > 0.35) {
          ctx.fillStyle = `rgba(90, 122, 74, ${0.22 + rng() * 0.28})`;
          ctx.beginPath();
          ctx.arc(x + rng() * cw, y + (rng() > 0.5 ? 2 : rh - 2), 6 + rng() * 10, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    return configureTexture(canvas, { srgb: true, repeatX: 2, repeatY: 2 });
  }

  private createStoneBump(): THREE.CanvasTexture {
    const size = 256;
    const { canvas, ctx } = makeCanvas(size);
    ctx.fillStyle = '#202020';
    ctx.fillRect(0, 0, size, size);

    const rows = 4;
    const cols = 4;
    const rh = size / rows;
    const cw = size / cols;
    for (let r = 0; r < rows; r++) {
      const offset = r % 2 === 1 ? cw * 0.5 : 0;
      for (let c = -1; c <= cols; c++) {
        ctx.fillStyle = '#c8c8c8';
        ctx.fillRect(c * cw + offset + 3, r * rh + 3, cw - 6, rh - 6);
      }
    }
    return configureTexture(canvas, { srgb: false, repeatX: 2, repeatY: 2 });
  }

  // Segmented jade-olive bamboo culm texture
  private createBambooColor(): THREE.CanvasTexture {
    const size = 128;
    const { canvas, ctx } = makeCanvas(size);
    const rng = mulberry32(606);

    const grad = ctx.createLinearGradient(0, 0, size, 0);
    grad.addColorStop(0, '#4f6e3a');
    grad.addColorStop(0.5, '#7c9f58');
    grad.addColorStop(1, '#4d6b37');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Subtle vertical fibers
    for (let i = 0; i < 40; i++) {
      const x = rng() * size;
      ctx.strokeStyle =
        rng() > 0.5 ? 'rgba(205, 224, 152, 0.14)' : 'rgba(42, 62, 28, 0.14)';
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, size);
      ctx.stroke();
    }

    // Horizontal bamboo node rings
    for (const ny of [32, 96]) {
      ctx.fillStyle = 'rgba(44, 58, 28, 0.55)';
      ctx.fillRect(0, ny - 2, size, 4);
      ctx.fillStyle = 'rgba(218, 232, 178, 0.5)';
      ctx.fillRect(0, ny + 2, size, 2.5);
    }

    return configureTexture(canvas, { srgb: true, repeatX: 1, repeatY: 4 });
  }

  // Hand-woven Vietnamese silk bolt texture
  private createSilkColor(): THREE.CanvasTexture {
    const size = 128;
    const { canvas, ctx } = makeCanvas(size);
    ctx.fillStyle = '#f2ede4';
    ctx.fillRect(0, 0, size, size);

    for (let y = 0; y < size; y += 4) {
      ctx.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.28)' : 'rgba(180,155,120,0.12)';
      ctx.fillRect(0, y, size, 2);
    }
    for (let x = 0; x < size; x += 6) {
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      ctx.fillRect(x, 0, 1, size);
    }
    // Delicate golden border motif
    ctx.fillStyle = 'rgba(222, 182, 86, 0.55)';
    ctx.fillRect(0, 12, size, 4);
    ctx.fillRect(0, size - 16, size, 4);

    return configureTexture(canvas, { srgb: true, repeatX: 1, repeatY: 1 });
  }

  // Soft radial warm glow sprite for lanterns, fireflies, sky lanterns, sparkles
  private createGlowSprite(): THREE.CanvasTexture {
    const size = 128;
    const { canvas, ctx } = makeCanvas(size);
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 2, half, half, half);
    grad.addColorStop(0, 'rgba(255, 248, 224, 1)');
    grad.addColorStop(0.22, 'rgba(255, 214, 132, 0.78)');
    grad.addColorStop(0.55, 'rgba(255, 162, 68, 0.25)');
    grad.addColorStop(1, 'rgba(255, 130, 42, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    return configureTexture(canvas, {
      srgb: true,
      wrap: THREE.ClampToEdgeWrapping,
    });
  }

  // Soft organic puff sprite for temple incense smoke and wisps
  private createSmokeSprite(): THREE.CanvasTexture {
    const size = 128;
    const { canvas, ctx } = makeCanvas(size);
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 4, half, half, half);
    grad.addColorStop(0, 'rgba(245, 242, 232, 0.85)');
    grad.addColorStop(0.45, 'rgba(232, 228, 220, 0.42)');
    grad.addColorStop(1, 'rgba(220, 218, 212, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    return configureTexture(canvas, {
      srgb: true,
      wrap: THREE.ClampToEdgeWrapping,
    });
  }

  // Seamless stylized ripple normal map for water shimmer (LINEAR data map)
  private createWaterNormal(): THREE.CanvasTexture {
    const size = 128;
    const { canvas, ctx } = makeCanvas(size);
    const img = ctx.createImageData(size, size);
    const data = img.data;

    const sampleH = (u: number, v: number): number => {
      const tau = Math.PI * 2;
      return (
        Math.sin(u * tau * 3 + v * tau * 2) * 0.35 +
        Math.cos(u * tau * 5 - v * tau * 4) * 0.25 +
        Math.sin(u * tau * 2 + v * tau * 6) * 0.2 +
        Math.cos(u * tau * 7 + v * tau * 3) * 0.15
      );
    };

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const v = y / size;
        const eps = 1 / size;
        const dx = (sampleH(u + eps, v) - sampleH(u - eps, v)) * 1.4;
        const dy = (sampleH(u, v + eps) - sampleH(u, v - eps)) * 1.4;
        const nx = -dx;
        const ny = -dy;
        const nz = 1.0;
        const len = Math.hypot(nx, ny, nz) || 1;
        const idx = (y * size + x) * 4;
        data[idx] = Math.floor(((nx / len) * 0.5 + 0.5) * 255);
        data[idx + 1] = Math.floor(((ny / len) * 0.5 + 0.5) * 255);
        data[idx + 2] = Math.floor(((nz / len) * 0.5 + 0.5) * 255);
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    return configureTexture(canvas, { srgb: false, repeatX: 6, repeatY: 16 });
  }

  // Đông Sơn-inspired glowing sunburst rune for ancient Waystones
  private createRuneSprite(): THREE.CanvasTexture {
    const size = 128;
    const { canvas, ctx } = makeCanvas(size);
    const c = size * 0.5;
    ctx.clearRect(0, 0, size, size);

    ctx.strokeStyle = 'rgba(255, 240, 185, 0.95)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(c, c, 42, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(c, c, 28, 0, Math.PI * 2);
    ctx.stroke();

    // 12-point star motif
    ctx.fillStyle = 'rgba(255, 248, 212, 0.95)';
    ctx.beginPath();
    for (let i = 0; i < 24; i++) {
      const angle = (i / 24) * Math.PI * 2;
      const r = i % 2 === 0 ? 25 : 10;
      const px = c + Math.cos(angle) * r;
      const py = c + Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    return configureTexture(canvas, {
      srgb: true,
      wrap: THREE.ClampToEdgeWrapping,
    });
  }

  // Festive woven striped market canopy cloth (Chợ Phiên Ven Sông)
  private createAwningStripe(
    primaryHex: string,
    creamHex: string,
    seed: number,
  ): THREE.CanvasTexture {
    const size = 256;
    const { canvas, ctx } = makeCanvas(size);
    const rng = mulberry32(seed);
    const stripes = 8;
    const sw = size / stripes;

    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? primaryHex : creamHex;
      ctx.fillRect(i * sw, 0, sw + 0.5, size);
    }

    // Fine woven cloth grain
    for (let y = 0; y < size; y += 3) {
      ctx.fillStyle = y % 6 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(20,16,10,0.07)';
      ctx.fillRect(0, y, size, 1.5);
    }
    for (let i = 0; i < 180; i++) {
      ctx.fillStyle = 'rgba(255,248,225,0.08)';
      ctx.fillRect(rng() * size, rng() * size, 3 + rng() * 6, 1.5);
    }

    // Subtle dark border trim along top and bottom edge
    ctx.fillStyle = 'rgba(40, 24, 14, 0.22)';
    ctx.fillRect(0, 0, size, 10);
    ctx.fillRect(0, size - 14, size, 14);

    return configureTexture(canvas, { srgb: true, repeatX: 1, repeatY: 1 });
  }

  // Seamless cascading waterfall streak texture (Thác Bạc Khe Đá)
  private createWaterfallTex(): THREE.CanvasTexture {
    const size = 256;
    const { canvas, ctx } = makeCanvas(size);
    const rng = mulberry32(820);

    const baseGrad = ctx.createLinearGradient(0, 0, size, 0);
    baseGrad.addColorStop(0, '#5cc2c8');
    baseGrad.addColorStop(0.5, '#a7e6e8');
    baseGrad.addColorStop(1, '#58bec4');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, size, size);

    // Vertically wrapping foam streaks
    for (let i = 0; i < 120; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const w = 2 + rng() * 8;
      const h = 36 + rng() * 90;
      const bright = rng() > 0.35;
      ctx.fillStyle = bright
        ? `rgba(242, 253, 255, ${0.22 + rng() * 0.48})`
        : `rgba(74, 168, 178, ${0.2 + rng() * 0.3})`;
      ctx.fillRect(x, y, w, h);
      if (y + h > size) {
        ctx.fillRect(x, y - size, w, h);
      }
    }

    return configureTexture(canvas, { srgb: true, repeatX: 1.5, repeatY: 1.5 });
  }

  // Ultra-soft aqua-white mist cloud sprite for waterfall plunge pool
  private createMistSprite(): THREE.CanvasTexture {
    const size = 128;
    const { canvas, ctx } = makeCanvas(size);
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 4, half, half, half);
    grad.addColorStop(0, 'rgba(235, 252, 252, 0.72)');
    grad.addColorStop(0.42, 'rgba(196, 238, 240, 0.32)');
    grad.addColorStop(1, 'rgba(176, 226, 230, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    return configureTexture(canvas, {
      srgb: true,
      wrap: THREE.ClampToEdgeWrapping,
    });
  }

  // Delicate pink peach blossom petal sprite (Vườn Đào Thư Các)
  private createPetalSprite(): THREE.CanvasTexture {
    const size = 64;
    const { canvas, ctx } = makeCanvas(size);
    ctx.clearRect(0, 0, size, size);

    ctx.translate(size * 0.5, size * 0.5);
    ctx.rotate(-0.4);
    const grad = ctx.createRadialGradient(0, -4, 2, 0, 0, 24);
    grad.addColorStop(0, 'rgba(255, 238, 244, 1)');
    grad.addColorStop(0.55, 'rgba(250, 174, 200, 0.96)');
    grad.addColorStop(1, 'rgba(238, 128, 166, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, -22);
    ctx.bezierCurveTo(20, -14, 18, 16, 0, 22);
    ctx.bezierCurveTo(-18, 16, -20, -14, 0, -22);
    ctx.closePath();
    ctx.fill();

    return configureTexture(canvas, {
      srgb: true,
      wrap: THREE.ClampToEdgeWrapping,
    });
  }

  // Calligraphy parchment scroll texture for Thư Các desk & Bia Thơ Cổ
  private createScrollTex(): THREE.CanvasTexture {
    const size = 256;
    const { canvas, ctx } = makeCanvas(size);
    const rng = mulberry32(940);

    ctx.fillStyle = '#efe2c0';
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 180; i++) {
      ctx.fillStyle =
        rng() > 0.5 ? 'rgba(204, 176, 124, 0.12)' : 'rgba(255, 250, 234, 0.16)';
      ctx.beginPath();
      ctx.arc(rng() * size, rng() * size, 4 + rng() * 14, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle red scholar frame border
    ctx.strokeStyle = 'rgba(156, 52, 42, 0.55)';
    ctx.lineWidth = 5;
    ctx.strokeRect(14, 14, size - 28, size - 28);

    // Stylized vertical poetic brush strokes
    ctx.fillStyle = 'rgba(42, 34, 28, 0.78)';
    for (let col = 0; col < 5; col++) {
      const cx = size - 48 - col * 38;
      const glyphs = 4 + Math.floor(rng() * 3);
      for (let row = 0; row < glyphs; row++) {
        const cy = 42 + row * 28;
        ctx.fillRect(cx - 8, cy, 14 + rng() * 5, 3);
        ctx.fillRect(cx - 2, cy - 4, 3, 15 + rng() * 5);
        if (rng() > 0.35) ctx.fillRect(cx - 10, cy + 8, 18, 2.5);
      }
    }

    // Red vermilion seal stamp (triện đỏ)
    ctx.fillStyle = 'rgba(176, 46, 38, 0.85)';
    ctx.fillRect(30, size - 62, 24, 24);

    return configureTexture(canvas, {
      srgb: true,
      wrap: THREE.ClampToEdgeWrapping,
    });
  }

  // Carved weathered terracotta red brick for Tháp Cổ Chăm Pa
  private createChamBrickColor(): THREE.CanvasTexture {
    const size = 256;
    const { canvas, ctx } = makeCanvas(size);
    const rng = mulberry32(1108);

    ctx.fillStyle = '#9c4128';
    ctx.fillRect(0, 0, size, size);

    const rows = 12;
    const cols = 6;
    const rh = size / rows;
    const cw = size / cols;
    for (let r = 0; r < rows; r++) {
      const off = r % 2 === 1 ? cw * 0.5 : 0;
      for (let c = -1; c <= cols; c++) {
        const x = c * cw + off;
        const y = r * rh;
        const v = rng();
        const rr = Math.floor(156 + v * 40);
        const gg = Math.floor(62 + v * 26);
        const bb = Math.floor(38 + v * 18);
        ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
        ctx.fillRect(x + 1.5, y + 1.5, cw - 3, rh - 3);

        if (rng() > 0.72) {
          ctx.fillStyle = `rgba(82, 92, 58, ${0.14 + rng() * 0.16})`;
          ctx.beginPath();
          ctx.arc(x + rng() * cw, y + rng() * rh, 3 + rng() * 7, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Subtle carved sandstone relief bands
    ctx.fillStyle = 'rgba(218, 174, 128, 0.22)';
    ctx.fillRect(0, size * 0.24, size, 8);
    ctx.fillRect(0, size * 0.74, size, 8);

    return configureTexture(canvas, { srgb: true, repeatX: 2, repeatY: 2 });
  }

  // Iconic warm saffron-yellow weathered plaster for Thương Cảng Hội An
  private createHoiAnWallColor(): THREE.CanvasTexture {
    const size = 256;
    const { canvas, ctx } = makeCanvas(size);
    const rng = mulberry32(1209);

    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, '#efc156');
    grad.addColorStop(0.65, '#e2ac42');
    grad.addColorStop(1, '#b88c3b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 360; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const r = 5 + rng() * 18;
      ctx.fillStyle =
        rng() > 0.45
          ? `rgba(255, 226, 138, ${0.06 + rng() * 0.08})`
          : `rgba(148, 108, 42, ${0.06 + rng() * 0.08})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    for (let i = 0; i < 38; i++) {
      const x = rng() * size;
      const h = 24 + rng() * 64;
      ctx.fillStyle = 'rgba(112, 96, 54, 0.1)';
      ctx.fillRect(x, size - h, 2 + rng() * 4, h);
    }

    return configureTexture(canvas, { srgb: true, repeatX: 1, repeatY: 1 });
  }

  // Traditional Bát Tràng white & cobalt blue floral ceramic glaze
  private createCobaltCeramicColor(): THREE.CanvasTexture {
    const size = 128;
    const { canvas, ctx } = makeCanvas(size);

    ctx.fillStyle = '#ece9df';
    ctx.fillRect(0, 0, size, size);

    ctx.fillStyle = '#25508f';
    ctx.fillRect(0, 8, size, 8);
    ctx.fillRect(0, size - 16, size, 8);
    ctx.fillStyle = '#3c6db4';
    ctx.fillRect(0, 20, size, 3);
    ctx.fillRect(0, size - 23, size, 3);

    // Repeating lotus motif around belly
    for (let i = 0; i < 4; i++) {
      const cx = 16 + i * 32;
      const cy = size * 0.5;
      ctx.fillStyle = '#2d5ca0';
      ctx.beginPath();
      ctx.ellipse(cx, cy, 8, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ece9df';
      ctx.beginPath();
      ctx.ellipse(cx, cy, 4, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4e7dc2';
      ctx.beginPath();
      ctx.arc(cx, cy, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    return configureTexture(canvas, { srgb: true, repeatX: 2, repeatY: 1 });
  }

  dispose(): void {
    for (const tex of this.allTextures) {
      tex.dispose();
    }
    this.allTextures.length = 0;
  }
}
