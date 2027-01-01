import * as THREE from 'three';
import type { Vec3 } from '../types';
import {
  WATER_LEVEL,
  getEffectiveWaterLevel,
  getRiverCenterX,
  getRiverWidth,
  getTerrainHeight,
} from './TerrainHeight';

interface BirdItem {
  group: THREE.Group;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
  centerX: number;
  centerZ: number;
  altitude: number;
  orbitR: number;
  speed: number;
  phase: number;
  flapSpeed: number;
}

interface BuffaloItem {
  group: THREE.Group;
  headGroup: THREE.Group;
  tailMesh: THREE.Mesh;
  x: number;
  z: number;
  yaw: number;
  phase: number;
}

interface ChickenItem {
  group: THREE.Group;
  homeX: number;
  homeZ: number;
  radius: number;
  phase: number;
  hopSpeed: number;
}

interface DuckItem {
  group: THREE.Group;
  wakeMesh: THREE.Mesh;
  wakeMat: THREE.MeshBasicMaterial;
  zBase: number;
  xOffsetRatio: number;
  driftSpeed: number;
  phase: number;
}

interface FishRippleItem {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  x: number;
  z: number;
  timer: number;
  period: number;
  phase: number;
}

function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeGlowTex(innerHex: string, midHex: string): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
    grad.addColorStop(0, innerHex);
    grad.addColorStop(0.35, midHex);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Living Vietnamese Wildlife & Atmospheric Creatures for Thiên Lý Việt Nam:
 * - 24 white storks / swallows soaring in gentle arcs with flapping wings
 * - 8 grazing water buffaloes near rice terraces & delta meadows
 * - 18 pecking village chickens
 * - 16 swimming river ducks with wake ripples
 * - 10 leaping fish ripple rings across rivers & coastal bay
 * - 22 shrine firefly trail motes guiding softly into Miếu Cổ Sương Mù
 * - 1 glowing Night Spirit Boat (Thuyền Hò Đêm Trăng) drifting on the southern river
 */
export class WildlifeManager {
  private readonly scene: THREE.Scene;
  private readonly root = new THREE.Group();
  private readonly disposables: Array<{ dispose(): void }> = [];

  private readonly birds: BirdItem[] = [];
  private readonly buffaloes: BuffaloItem[] = [];
  private readonly chickens: ChickenItem[] = [];
  private readonly ducks: DuckItem[] = [];
  private readonly fishRipples: FishRippleItem[] = [];

  private readonly shrineTrailPoints: THREE.Points;
  private readonly shrineTrailMat: THREE.ShaderMaterial;

  private readonly spiritBoat: THREE.Group;
  private readonly spiritLanternMats: THREE.MeshStandardMaterial[] = [];
  private readonly spiritHalos: THREE.Sprite[] = [];
  private spiritBoatT = 0;

  private currentWaterLevel = WATER_LEVEL;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.root.name = 'wildlife_root';

    this.buildBirds();
    this.buildBuffaloes();
    this.buildChickens();
    this.buildDucks();
    this.buildFishRipples();

    const trail = this.buildShrineFireflyTrail();
    this.shrineTrailPoints = trail.points;
    this.shrineTrailMat = trail.material;
    this.root.add(this.shrineTrailPoints);

    this.spiritBoat = this.buildSpiritBoat();
    this.root.add(this.spiritBoat);

    scene.add(this.root);
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.disposables.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.disposables.push(m);
    return m;
  }

  private buildBirds(): void {
    const rng = seeded(8011);
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, 0);
    wingShape.quadraticCurveTo(0.45, 0.28, 1.15, 0.08);
    wingShape.quadraticCurveTo(0.65, -0.22, 0, -0.14);
    wingShape.closePath();

    const wingGeo = this.trackGeo(new THREE.ShapeGeometry(wingShape, 5));
    wingGeo.rotateX(-Math.PI / 2);
    const bodyGeo = this.trackGeo(new THREE.ConeGeometry(0.14, 0.72, 5));
    bodyGeo.rotateX(Math.PI / 2);

    const storkMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: '#f7f5ee', side: THREE.DoubleSide }),
    );
    const swallowMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: '#2b394a', side: THREE.DoubleSide }),
    );

    const flocks = [
      { cx: -120, cz: -180, alt: 34, r: 44, isStork: true, count: 8 }, // Đồi Lúa Vàng storks
      { cx: 65, cz: 70, alt: 28, r: 38, isStork: true, count: 8 }, // Sông Hương / Hội An storks
      { cx: 35, cz: 410, alt: 24, r: 52, isStork: false, count: 8 }, // Vịnh Biển Ngọc swallows
    ];

    for (const flock of flocks) {
      const mat = flock.isStork ? storkMat : swallowMat;
      const scaleBase = flock.isStork ? 1.05 : 0.72;
      for (let i = 0; i < flock.count; i++) {
        const group = new THREE.Group();
        const body = new THREE.Mesh(bodyGeo, mat);
        const leftWing = new THREE.Mesh(wingGeo, mat);
        const rightWing = new THREE.Mesh(wingGeo, mat);
        rightWing.scale.x = -1;
        group.add(body, leftWing, rightWing);
        group.scale.setScalar(scaleBase * (0.85 + rng() * 0.35));
        this.root.add(group);

        this.birds.push({
          group,
          leftWing,
          rightWing,
          centerX: flock.cx + (rng() - 0.5) * 20,
          centerZ: flock.cz + (rng() - 0.5) * 20,
          altitude: flock.alt + rng() * 14,
          orbitR: flock.r + (rng() - 0.5) * 14,
          speed: (flock.isStork ? 0.16 : 0.32) + rng() * 0.08,
          phase: (i / flock.count) * Math.PI * 2 + rng() * 0.4,
          flapSpeed: (flock.isStork ? 4.2 : 8.5) + rng() * 1.6,
        });
      }
    }
  }

  private buildBuffaloes(): void {
    const bodyGeo = this.trackGeo(new THREE.BoxGeometry(1.15, 0.92, 2.05));
    const legGeo = this.trackGeo(new THREE.BoxGeometry(0.24, 0.78, 0.24));
    const headGeo = this.trackGeo(new THREE.BoxGeometry(0.68, 0.58, 0.78));
    const hornGeo = this.trackGeo(new THREE.TorusGeometry(0.42, 0.065, 5, 10, Math.PI * 0.88));
    const tailGeo = this.trackGeo(new THREE.CylinderGeometry(0.03, 0.05, 0.75, 5));

    const hideMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#47454a', roughness: 0.92 }),
    );
    const hornMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#c4bca9', roughness: 0.75 }),
    );

    const spots: Array<[number, number, number]> = [
      [-115, -165, 0.6],
      [-111, -160, 2.1],
      [-160, -198, -0.8],
      [-32, -210, 1.4],
      [-26, -206, 0.2],
      [-126, 292, 2.5],
      [-118, 299, -1.2],
      [-158, 310, 0.9],
    ];

    spots.forEach(([x, z, yaw], i) => {
      const group = new THREE.Group();
      const body = new THREE.Mesh(bodyGeo, hideMat);
      body.position.y = 1.05;
      body.castShadow = false;
      body.receiveShadow = true;
      group.add(body);

      for (const sx of [-0.36, 0.36]) {
        for (const sz of [-0.66, 0.66]) {
          const leg = new THREE.Mesh(legGeo, hideMat);
          leg.position.set(sx, 0.39, sz);
          group.add(leg);
        }
      }

      const headGroup = new THREE.Group();
      headGroup.position.set(0, 1.24, 1.05);
      const head = new THREE.Mesh(headGeo, hideMat);
      head.position.set(0, 0, 0.32);
      const horns = new THREE.Mesh(hornGeo, hornMat);
      horns.rotation.set(Math.PI * 0.32, 0, Math.PI * 0.06);
      horns.position.set(0, 0.32, 0.16);
      headGroup.add(head, horns);
      group.add(headGroup);

      const tailMesh = new THREE.Mesh(tailGeo, hideMat);
      tailMesh.position.set(0, 0.85, -1.08);
      tailMesh.rotation.x = 0.25;
      group.add(tailMesh);

      const y = getTerrainHeight(x, z);
      group.position.set(x, y, z);
      group.rotation.y = yaw;
      this.root.add(group);

      this.buffaloes.push({
        group,
        headGroup,
        tailMesh,
        x,
        z,
        yaw,
        phase: i * 1.17,
      });
    });
  }

  private buildChickens(): void {
    const rng = seeded(8045);
    const bodyGeo = this.trackGeo(new THREE.SphereGeometry(0.22, 7, 6));
    bodyGeo.scale(0.88, 0.82, 1.2);
    const headGeo = this.trackGeo(new THREE.SphereGeometry(0.11, 6, 5));
    const beakGeo = this.trackGeo(new THREE.ConeGeometry(0.045, 0.1, 4));
    beakGeo.rotateX(Math.PI / 2);
    const combGeo = this.trackGeo(new THREE.BoxGeometry(0.04, 0.09, 0.12));

    const whiteMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#f2ecdc', roughness: 0.9 }));
    const brownMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#b8683a', roughness: 0.9 }));
    const goldMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#d89b44', roughness: 0.88 }));
    const redMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#c4322b', roughness: 0.7 }));
    const beakMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#e6a82e', roughness: 0.6 }));

    const mats = [whiteMat, brownMat, goldMat];
    const hubs: Array<[number, number]> = [
      [-4, -234], // lang_an_yen
      [8, -242], // lang_an_yen
      [-52, -258], // dinh_lang_co
      [146, -184], // cho_phien
      [-92, 282], // lang_nha_la
      [-176, 328], // tram_dich_nam_bo
    ];

    for (let i = 0; i < 18; i++) {
      const [hx, hz] = hubs[i % hubs.length];
      const group = new THREE.Group();
      const featherMat = mats[i % mats.length];
      const body = new THREE.Mesh(bodyGeo, featherMat);
      body.position.y = 0.24;
      const head = new THREE.Mesh(headGeo, featherMat);
      head.position.set(0, 0.42, 0.16);
      const beak = new THREE.Mesh(beakGeo, beakMat);
      beak.position.set(0, 0.41, 0.28);
      const comb = new THREE.Mesh(combGeo, redMat);
      comb.position.set(0, 0.52, 0.16);
      group.add(body, head, beak, comb);
      this.root.add(group);

      this.chickens.push({
        group,
        homeX: hx + (rng() - 0.5) * 6,
        homeZ: hz + (rng() - 0.5) * 6,
        radius: 1.8 + rng() * 2.4,
        phase: rng() * Math.PI * 2,
        hopSpeed: 3.5 + rng() * 2.8,
      });
    }
  }

  private buildDucks(): void {
    const rng = seeded(8089);
    const bodyGeo = this.trackGeo(new THREE.SphereGeometry(0.24, 7, 6));
    bodyGeo.scale(0.85, 0.68, 1.35);
    const headGeo = this.trackGeo(new THREE.SphereGeometry(0.12, 6, 5));
    const billGeo = this.trackGeo(new THREE.BoxGeometry(0.09, 0.04, 0.14));
    const wakeGeo = this.trackGeo(new THREE.RingGeometry(0.24, 0.42, 16));
    wakeGeo.rotateX(-Math.PI / 2);

    const whiteMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#f6f3ea', roughness: 0.85 }));
    const jadeMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#3b6b5c', roughness: 0.8 }));
    const billMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#e69d2c', roughness: 0.6 }));

    const clusters = [-312, -238, 92, 276]; // near ben_do_chieu, south of bridge 1, song_huong, cho_noi
    for (let i = 0; i < 16; i++) {
      const group = new THREE.Group();
      const body = new THREE.Mesh(bodyGeo, whiteMat);
      body.position.y = 0.08;
      const head = new THREE.Mesh(headGeo, i % 3 === 0 ? jadeMat : whiteMat);
      head.position.set(0, 0.28, 0.2);
      const bill = new THREE.Mesh(billGeo, billMat);
      bill.position.set(0, 0.26, 0.34);

      const wakeMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: '#e8f7f7',
          transparent: true,
          opacity: 0.38,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      const wakeMesh = new THREE.Mesh(wakeGeo, wakeMat);
      wakeMesh.position.y = 0.02;
      group.add(body, head, bill, wakeMesh);
      this.root.add(group);

      this.ducks.push({
        group,
        wakeMesh,
        wakeMat,
        zBase: clusters[i % clusters.length] + (rng() - 0.5) * 18,
        xOffsetRatio: (rng() - 0.5) * 0.58,
        driftSpeed: 0.45 + rng() * 0.4,
        phase: rng() * Math.PI * 2,
      });
    }
  }

  private buildFishRipples(): void {
    const rng = seeded(8111);
    const geo = this.trackGeo(new THREE.RingGeometry(0.18, 0.34, 18));
    geo.rotateX(-Math.PI / 2);

    const zSpots = [-340, -285, -210, -110, -15, 65, 130, 220, 310, 445];
    for (let i = 0; i < zSpots.length; i++) {
      const z = zSpots[i];
      const cx = z > 395 ? 40 + (rng() - 0.5) * 90 : getRiverCenterX(z) + (rng() - 0.5) * 6;
      const mat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: '#e4f8fa',
          transparent: true,
          opacity: 0.0,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(cx, WATER_LEVEL + 0.05, z);
      this.root.add(mesh);

      this.fishRipples.push({
        mesh,
        mat,
        x: cx,
        z,
        timer: rng() * 4.5,
        period: 3.4 + rng() * 2.8,
        phase: rng() * Math.PI * 2,
      });
    }
  }

  private buildShrineFireflyTrail(): { points: THREE.Points; material: THREE.ShaderMaterial } {
    const count = 22;
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count);

    // Gentle glowing jade/amber trail leading from Bamboo road into Miếu Cổ Sương Mù (-255, -280)
    const startX = -224;
    const startZ = -292;
    const endX = -255;
    const endZ = -284;

    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const px = startX + (endX - startX) * t + Math.sin(t * Math.PI * 3) * 1.4;
      const pz = startZ + (endZ - startZ) * t + Math.cos(t * Math.PI * 2) * 1.1;
      const py = getTerrainHeight(px, pz) + 0.85 + (i % 3) * 0.42;
      positions[i * 3] = px;
      positions[i * 3 + 1] = py;
      positions[i * 3 + 2] = pz;
      seeds[i] = i * 1.7;
    }

    const geo = this.trackGeo(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

    const material = this.trackMat(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uOpacity: { value: 0.45 },
        },
        vertexShader: /* glsl */ `
          attribute float aSeed;
          uniform float uTime;
          varying float vGlow;
          void main() {
            vec3 p = position;
            p.x += sin(uTime * 0.9 + aSeed) * 0.35;
            p.y += sin(uTime * 1.4 + aSeed * 1.2) * 0.3;
            p.z += cos(uTime * 0.8 + aSeed) * 0.35;
            vGlow = 0.55 + 0.45 * sin(uTime * 2.8 + aSeed);
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_PointSize = clamp(180.0 / max(-mv.z, 3.0), 4.0, 18.0);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uOpacity;
          varying float vGlow;
          void main() {
            float d = length(gl_PointCoord - 0.5);
            if (d > 0.5) discard;
            float g = smoothstep(0.5, 0.0, d);
            g = g * g;
            vec3 col = mix(vec3(0.28, 0.95, 0.78), vec3(1.0, 0.88, 0.45), g);
            gl_FragColor = vec4(col, g * vGlow * uOpacity);
          }
        `,
      }),
    );

    const points = new THREE.Points(geo, material);
    points.name = 'mieu_co_firefly_trail';
    points.frustumCulled = false;
    return { points, material };
  }

  private buildSpiritBoat(): THREE.Group {
    const boat = new THREE.Group();
    boat.name = 'thuyen_ho_dem_trang';

    const hullMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#34242a',
        roughness: 0.72,
      }),
    );
    const goldMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#e5b84f',
        emissive: '#a8741e',
        emissiveIntensity: 0.55,
        roughness: 0.35,
        metalness: 0.7,
      }),
    );

    const hullGeo = this.trackGeo(new THREE.CylinderGeometry(0.95, 0.62, 6.4, 8, 1, false, 0, Math.PI));
    hullGeo.rotateZ(Math.PI / 2);
    hullGeo.rotateX(Math.PI);
    const hull = new THREE.Mesh(hullGeo, hullMat);
    hull.scale.set(1.0, 0.58, 1.0);
    hull.position.y = 0.28;
    boat.add(hull);

    // Ornate carved canopy roof
    const canopyGeo = this.trackGeo(new THREE.BoxGeometry(3.2, 0.14, 1.65));
    const canopy = new THREE.Mesh(canopyGeo, goldMat);
    canopy.position.set(0, 1.62, 0);
    boat.add(canopy);
    for (const sx of [-1.4, 1.4]) {
      for (const sz of [-0.68, 0.68]) {
        const post = new THREE.Mesh(
          this.trackGeo(new THREE.CylinderGeometry(0.055, 0.065, 1.35, 6)),
          goldMat,
        );
        post.position.set(sx, 0.94, sz);
        boat.add(post);
      }
    }

    // Glowing royal purple & warm amber lanterns
    const glowTex = makeGlowTex('rgba(255,244,210,1)', 'rgba(205,130,255,0.62)');
    this.disposables.push(glowTex);

    const lanternSpots: Array<[number, number, number, string]> = [
      [2.8, 1.15, 0, '#ffbd52'],
      [-2.8, 1.05, 0, '#c084fc'],
      [1.3, 1.3, 0.72, '#d8b4fe'],
      [-1.3, 1.3, -0.72, '#ffcf6b'],
    ];
    for (const [lx, ly, lz, hex] of lanternSpots) {
      const lMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: hex,
          emissive: hex,
          emissiveIntensity: 1.8,
          roughness: 0.4,
        }),
      );
      this.spiritLanternMats.push(lMat);
      const bulb = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.24, 9, 7)), lMat);
      bulb.scale.set(0.88, 1.2, 0.88);
      bulb.position.set(lx, ly, lz);
      boat.add(bulb);

      const halo = new THREE.Sprite(
        this.trackMat(
          new THREE.SpriteMaterial({
            map: glowTex,
            color: hex,
            transparent: true,
            opacity: 0.55,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        ),
      );
      halo.position.set(lx, ly, lz);
      halo.scale.setScalar(3.4);
      boat.add(halo);
      this.spiritHalos.push(halo);
    }

    boat.visible = false;
    return boat;
  }

  update(
    dt: number,
    elapsedSec: number,
    _playerPos: Vec3,
    nightFactor: number,
    floodActive: boolean,
  ): void {
    const targetWater = getEffectiveWaterLevel(floodActive);
    this.currentWaterLevel += (targetWater - this.currentWaterLevel) * Math.min(1, dt * 1.8);

    // 1. Soaring white storks & swallows
    for (const b of this.birds) {
      const ang = elapsedSec * b.speed + b.phase;
      const nx = b.centerX + Math.cos(ang) * b.orbitR;
      const nz = b.centerZ + Math.sin(ang * 0.92) * (b.orbitR * 0.78);
      const ny = b.altitude + Math.sin(elapsedSec * 0.55 + b.phase) * 2.4;
      b.group.rotation.y = Math.atan2(nx - b.group.position.x, nz - b.group.position.z);
      b.group.position.set(nx, ny, nz);

      const flap = Math.sin(elapsedSec * b.flapSpeed + b.phase) * 0.55;
      b.leftWing.rotation.z = flap;
      b.rightWing.rotation.z = -flap;
    }

    // 2. Grazing water buffaloes (subtle head-bob + tail swish)
    for (const bf of this.buffaloes) {
      const bob = Math.sin(elapsedSec * 0.75 + bf.phase) * 0.5 + 0.5;
      bf.headGroup.rotation.x = 0.25 + bob * 0.55;
      bf.headGroup.rotation.y = Math.sin(elapsedSec * 0.4 + bf.phase) * 0.16;
      bf.tailMesh.rotation.z = Math.sin(elapsedSec * 1.9 + bf.phase) * 0.24;
    }

    // 3. Village chickens (pecking/hopping around hub)
    for (const ch of this.chickens) {
      const ang = elapsedSec * 0.35 + ch.phase;
      const cx = ch.homeX + Math.cos(ang) * ch.radius;
      const cz = ch.homeZ + Math.sin(ang * 1.15) * (ch.radius * 0.85);
      const cy = getTerrainHeight(cx, cz);
      const hop = Math.max(0, Math.sin(elapsedSec * ch.hopSpeed + ch.phase)) * 0.09;
      ch.group.rotation.y = Math.atan2(cx - ch.group.position.x, cz - ch.group.position.z);
      ch.group.position.set(cx, cy + hop, cz);
      const peck = Math.max(0, Math.sin(elapsedSec * 2.1 + ch.phase * 1.7)) * 0.45;
      ch.group.rotation.x = peck;
    }

    // 4. Swimming river ducks with gentle wake rings
    for (const dk of this.ducks) {
      const dz = dk.zBase + Math.sin(elapsedSec * dk.driftSpeed + dk.phase) * 9.5;
      const cx = getRiverCenterX(dz);
      const hw = getRiverWidth(dz) * 0.5;
      const dx = cx + dk.xOffsetRatio * hw;
      dk.group.rotation.y = Math.atan2(dx - dk.group.position.x, dz - dk.group.position.z);
      dk.group.position.set(
        dx,
        this.currentWaterLevel + Math.sin(elapsedSec * 2.2 + dk.phase) * 0.04,
        dz,
      );
      const wp = (elapsedSec * 0.85 + dk.phase) % 1.0;
      dk.wakeMesh.scale.setScalar(0.85 + wp * 1.65);
      dk.wakeMat.opacity = (1 - wp) * 0.36;
    }

    // 5. Periodic leaping fish ripple rings
    for (const fr of this.fishRipples) {
      fr.timer += dt;
      if (fr.timer >= fr.period) fr.timer -= fr.period;
      if (fr.timer < 1.35) {
        const p = fr.timer / 1.35;
        fr.mesh.visible = true;
        fr.mesh.position.set(fr.x, this.currentWaterLevel + 0.05, fr.z);
        fr.mesh.scale.setScalar(0.7 + p * 4.2);
        fr.mat.opacity = (1 - p) * 0.58;
      } else {
        fr.mesh.visible = false;
      }
    }

    // 6. Shrine firefly trail guiding softly into Miếu Cổ Sương Mù
    this.shrineTrailMat.uniforms.uTime.value = elapsedSec;
    this.shrineTrailMat.uniforms.uOpacity.value = 0.36 + nightFactor * 0.58;

    // 7. Glowing Night Spirit Boat (Thuyền Hò Đêm Trăng) on southern river (song_huong -> cho_noi)
    const spiritAlpha = Math.max(0, Math.min(1, (nightFactor - 0.12) / 0.45));
    this.spiritBoat.visible = spiritAlpha > 0.02;
    if (this.spiritBoat.visible) {
      this.spiritBoatT = (this.spiritBoatT + dt * 0.014) % 1.0;
      const z = 82 + this.spiritBoatT * 212; // song_huong_ben_thuyen -> cho_noi_mien_tay
      const x = getRiverCenterX(z);
      const nextZ = z + 2.0;
      const nextX = getRiverCenterX(nextZ);
      this.spiritBoat.position.set(
        x,
        this.currentWaterLevel + 0.1 + Math.sin(elapsedSec * 1.1) * 0.08,
        z,
      );
      this.spiritBoat.rotation.y = Math.atan2(nextX - x, nextZ - z) + Math.PI * 0.5;
      this.spiritBoat.rotation.z = Math.sin(elapsedSec * 0.85) * 0.03;

      for (const m of this.spiritLanternMats) {
        m.emissiveIntensity = (1.1 + Math.sin(elapsedSec * 2.5) * 0.25) * spiritAlpha * 1.6;
      }
      for (const h of this.spiritHalos) {
        (h.material as THREE.SpriteMaterial).opacity = 0.56 * spiritAlpha;
      }
    }
  }

  getWildlifeCount(): number {
    return (
      this.birds.length +
      this.buffaloes.length +
      this.chickens.length +
      this.ducks.length +
      this.fishRipples.length +
      1 // Night Spirit Boat
    );
  }

  dispose(): void {
    this.scene.remove(this.root);
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables.length = 0;
  }
}
