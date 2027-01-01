import type {
  BiomeId,
  BoxCollider,
  CollectibleDef,
  FishingSpotDef,
  LandmarkDef,
  LandmarkId,
  PerformanceStageDef,
  RegionZone,
  SeatSpotDef,
  ShelterPointDef,
  SurfaceType,
  Vec3,
  WorldCollisionCircle,
} from '../types';
import type { CollisionWorld } from './CollisionWorld';

export const WORLD_HALF_SIZE = 600;
export const PLAYABLE_HALF_SIZE = 540;
export const WATER_LEVEL = 0.0;
export const FLOOD_WATER_RISE = 1.45;
export const COAST_START_Z = 390;

export function getEffectiveWaterLevel(floodActive: boolean): number {
  return floodActive ? WATER_LEVEL + FLOOD_WATER_RISE : WATER_LEVEL;
}

// ---------------------------------------------------------------------------
// Deterministic noise helpers (pure math, zero Three.js or external deps)
// ---------------------------------------------------------------------------

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function hash2D(ix: number, iz: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function valueNoise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;

  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);

  const a = hash2D(ix, iz);
  const b = hash2D(ix + 1, iz);
  const c = hash2D(ix, iz + 1);
  const d = hash2D(ix + 1, iz + 1);

  return lerp(lerp(a, b, ux), lerp(c, d, ux), uz);
}

function fbm2D(x: number, z: number, octaves = 3): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    value += amp * (valueNoise2D(x * freq, z * freq) * 2 - 1);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return value / norm;
}

// ---------------------------------------------------------------------------
// Winding Main River Spline (Thiên Lý Việt Nam: North -> Central -> South -> Bay)
// Passes directly under Bridge 1 cau_da_reu (62, -255), west of ben_do_chieu (115, -315)
// and cho_phien (150, -190), east of song_huong_ben_thuyen (48, 85), directly under
// Bridge 2 chua_cau_hoi_an (115, 110), directly under Bridge 3 cau_go_mien_tay (65, 240),
// past cho_noi_mien_tay (75, 290), and into the open coastal bay vinh_bien_ngoc (z > 390).
// ---------------------------------------------------------------------------

interface XZPoint {
  x: number;
  z: number;
}

const RIVER_CONTROL_POINTS: readonly XZPoint[] = [
  { x: 132, z: -615 },
  { x: 108, z: -475 },
  { x: 86, z: -365 },
  { x: 78, z: -315 }, // Wide wharf bay right west of ben_do_chieu (115, -315)
  { x: 62, z: -263 },
  { x: 62, z: -255 }, // Exact center of Bridge 1: cau_da_reu (62, -255)
  { x: 62, z: -247 },
  { x: 94, z: -190 }, // Scenic river bend west of cho_phien (150, -190)
  { x: 102, z: -140 }, // Ford 1: Bãi Đá Bước Bắc – Trung
  { x: 98, z: -85 }, // West of chua_co_dinh_may (190, -100)
  { x: 90, z: -20 }, // East of dai_vong_co (-65, -45)
  { x: 84, z: 45 },
  { x: 82, z: 85 }, // East of song_huong_ben_thuyen (48, 85)
  { x: 115, z: 102 },
  { x: 115, z: 110 }, // Exact center of Bridge 2: chua_cau_hoi_an (115, 110)
  { x: 115, z: 118 },
  { x: 104, z: 170 }, // Ford 2: Bãi Đá Bước Trung – Nam
  { x: 65, z: 232 },
  { x: 65, z: 240 }, // Exact center of Bridge 3: Cầu Gỗ Miền Tây (65, 240)
  { x: 65, z: 248 },
  { x: 34, z: 290 }, // Wide floating market basin west of cho_noi_mien_tay (75, 290)
  { x: 36, z: 345 },
  { x: 40, z: 405 }, // Widens seamlessly into southern bay vinh_bien_ngoc
  { x: 40, z: 615 },
];

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

const RIVER_SAMPLES: readonly XZPoint[] = (() => {
  const pts: XZPoint[] = [];
  const n = RIVER_CONTROL_POINTS.length;
  const stepsPerSeg = 16;
  for (let i = 0; i < n - 1; i++) {
    const p0 = RIVER_CONTROL_POINTS[Math.max(0, i - 1)];
    const p1 = RIVER_CONTROL_POINTS[i];
    const p2 = RIVER_CONTROL_POINTS[i + 1];
    const p3 = RIVER_CONTROL_POINTS[Math.min(n - 1, i + 2)];
    for (let s = 0; s < stepsPerSeg; s++) {
      const t = s / stepsPerSeg;
      pts.push({
        x: catmullRom(p0.x, p1.x, p2.x, p3.x, t),
        z: catmullRom(p0.z, p1.z, p2.z, p3.z, t),
      });
    }
  }
  pts.push(RIVER_CONTROL_POINTS[n - 1]);
  return pts;
})();

export function getRiverCenterX(z: number): number {
  const samples = RIVER_SAMPLES;
  if (z <= samples[0].z) return samples[0].x;
  const last = samples[samples.length - 1];
  if (z >= last.z) return last.x;

  let lo = 0;
  let hi = samples.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].z <= z) lo = mid;
    else hi = mid;
  }
  const a = samples[lo];
  const b = samples[hi];
  const denom = b.z - a.z;
  const t = denom > 1e-6 ? (z - a.z) / denom : 0;
  return lerp(a.x, b.x, t);
}

export function getRiverTangent(z: number): { x: number; z: number } {
  const eps = 1.5;
  const x0 = getRiverCenterX(z - eps);
  const x1 = getRiverCenterX(z + eps);
  const dx = x1 - x0;
  const dz = 2 * eps;
  const len = Math.hypot(dx, dz) || 1;
  return { x: dx / len, z: dz / len };
}

export function getRiverWidth(z: number): number {
  // Pinch neatly under all 3 bridges, widen at Bến Đò, Sông Hương, Chợ Nổi, and mouth
  const bridge1Pinch = Math.exp(-Math.pow((z + 255) / 20, 2));
  const bridge2Pinch = Math.exp(-Math.pow((z - 110) / 20, 2));
  const bridge3Pinch = Math.exp(-Math.pow((z - 240) / 20, 2));
  const wharfBay = Math.exp(-Math.pow((z + 315) / 28, 2));
  const huongBay = Math.exp(-Math.pow((z - 85) / 26, 2));
  const floatingBasin = Math.exp(-Math.pow((z - 290) / 30, 2));
  const estuaryFlare = smoothstep(335, 405, z) * 34.0;
  const wave = Math.sin(z * 0.022) * 1.1;
  return (
    18.0 -
    bridge1Pinch * 3.0 -
    bridge2Pinch * 2.4 -
    bridge3Pinch * 2.0 +
    wharfBay * 6.0 +
    huongBay * 3.5 +
    floatingBasin * 8.5 +
    estuaryFlare +
    wave
  );
}

function distToSegmentSq(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const apx = px - ax;
  const apz = pz - az;
  const abLenSq = abx * abx + abz * abz;
  const t = abLenSq > 1e-8 ? clamp((apx * abx + apz * abz) / abLenSq, 0, 1) : 0;
  const cx = ax + abx * t;
  const cz = az + abz * t;
  const dx = px - cx;
  const dz = pz - cz;
  return dx * dx + dz * dz;
}

export function getRiverDistance(x: number, z: number): number {
  const samples = RIVER_SAMPLES;
  let lo = 0;
  let hi = samples.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].z <= z) lo = mid;
    else hi = mid;
  }
  const start = Math.max(0, lo - 50);
  const end = Math.min(samples.length - 2, lo + 50);
  let minSq = Infinity;
  for (let i = start; i <= end; i++) {
    const a = samples[i];
    const b = samples[i + 1];
    const dSq = distToSegmentSq(x, z, a.x, a.z, b.x, b.z);
    if (dSq < minSq) minSq = dSq;
  }
  return Math.sqrt(minSq);
}

// ---------------------------------------------------------------------------
// 3 Walkable Bridges (with +3.5m flared aprons & jumpable 'low_parapet' curbs)
// & 2 Shallow Stepping-Stone Fords
// ---------------------------------------------------------------------------

export interface BridgeSpec {
  id: string;
  nameVi: string;
  landmarkId: LandmarkId;
  center: Vec3;
  yaw: number;
  length: number;
  width: number;
  archHeight: number;
  deckBaseY: number;
  apronLength: number;
  apronFlare: number;
}

export interface FordSpec {
  id: string;
  nameVi: string;
  x: number;
  z: number;
  radius: number;
}

export interface WharfSpec {
  id: string;
  landmarkId: LandmarkId;
  basePos: Vec3;
  tipPos: Vec3;
  yaw: number;
  length: number;
  width: number;
  deckY: number;
}

export interface WaterfallSpec {
  landmarkId: 'thac_bac';
  cliffCenter: Vec3;
  cliffWidth: number;
  cliffHeight: number;
  cascadeTop: Vec3;
  cascadeMid: Vec3;
  cascadeBottom: Vec3;
  poolCenter: Vec3;
  poolRadius: number;
  poolLevel: number;
  poolBedY: number;
  facingYaw: number;
}

export interface InteriorBuildingSpec {
  id: string;
  landmarkId: LandmarkId;
  nameVi: string;
  center: Vec3;
  floorY: number;
  ceilingY: number;
  halfW: number;
  halfD: number;
  wallThickness: number;
  doorSide: 'south' | 'north' | 'east' | 'west';
  doorWidth: number;
  doorHeight: number;
  rampLength: number;
  rampWidth: number;
  baseGroundY: number;
  floorSurface: 'wood' | 'stone';
}

export const BRIDGES: readonly BridgeSpec[] = [
  {
    id: 'bridge_cau_da_reu',
    nameVi: 'Cầu Đá Rêu',
    landmarkId: 'cau_da_reu',
    center: { x: 62, y: 4.5, z: -255 },
    yaw: 0,
    length: 32,
    width: 5.8,
    archHeight: 1.9,
    deckBaseY: 2.6,
    apronLength: 3.5,
    apronFlare: 2.8,
  },
  {
    id: 'bridge_chua_cau_hoi_an',
    nameVi: 'Chùa Cầu Hội An',
    landmarkId: 'chua_cau_hoi_an',
    center: { x: 115, y: 4.8, z: 110 },
    yaw: 0,
    length: 34,
    width: 6.0,
    archHeight: 2.0,
    deckBaseY: 2.8,
    apronLength: 3.5,
    apronFlare: 2.8,
  },
  {
    id: 'bridge_cau_go_mien_tay',
    nameVi: 'Cầu Gỗ Miền Tây',
    landmarkId: 'cho_noi_mien_tay',
    center: { x: 65, y: 4.1, z: 240 },
    yaw: 0,
    length: 34,
    width: 5.6,
    archHeight: 1.5,
    deckBaseY: 2.6,
    apronLength: 3.5,
    apronFlare: 2.8,
  },
];

/** Backward-compatible alias pointing to the North stone bridge (Cầu Đá Rêu). */
export const BRIDGE_SPEC: BridgeSpec = BRIDGES[0];

/** 2 shallow stepping-stone fords where riverbed rises smoothly near WATER_LEVEL - 0.15. */
export const FORDS: readonly FordSpec[] = [
  {
    id: 'ford_bac_trung',
    nameVi: 'Bãi Đá Bước Bắc – Trung',
    x: 102,
    z: -140,
    radius: 14,
  },
  {
    id: 'ford_trung_nam',
    nameVi: 'Bãi Đá Bước Trung – Nam',
    x: 104,
    z: 170,
    radius: 14,
  },
];

// North Wharf (Bến Đò Chiều): dry east bank (108, -315) out west over river bay to (86, -316)
export const WHARF_SPEC: WharfSpec = {
  id: 'wharf_ben_do_chieu',
  landmarkId: 'ben_do_chieu',
  basePos: { x: 108, y: 2.0, z: -315 },
  tipPos: { x: 86, y: 2.0, z: -316 },
  yaw: Math.atan2(-1, -22),
  length: Math.hypot(22, 1),
  width: 5.2,
  deckY: 2.0,
};

// Central Wharf (Sông Hương Bến Thuyền): dry west bank (60, 85) out east over Sông Hương to (76, 85)
export const HUONG_WHARF_SPEC: WharfSpec = {
  id: 'wharf_song_huong',
  landmarkId: 'song_huong_ben_thuyen',
  basePos: { x: 60, y: 2.0, z: 85 },
  tipPos: { x: 76, y: 2.0, z: 85 },
  yaw: 0,
  length: 16,
  width: 4.8,
  deckY: 2.0,
};

// Southern Coastal Sailboat Pier (Vịnh Biển Ngọc): sandy shore (40, 386) south out into coastal bay (40, 434)
export const COAST_PIER_SPEC: WharfSpec = {
  id: 'wharf_vinh_bien_ngoc',
  landmarkId: 'vinh_bien_ngoc',
  basePos: { x: 40, y: 2.2, z: 386 },
  tipPos: { x: 40, y: 2.2, z: 434 },
  yaw: Math.PI * 0.5,
  length: 48,
  width: 5.6,
  deckY: 2.2,
};

export const WHARVES: readonly WharfSpec[] = [
  WHARF_SPEC,
  HUONG_WHARF_SPEC,
  COAST_PIER_SPEC,
];

// Multi-tier waterfall cliff & turquoise plunge pool at Thác Bạc Khe Đá (-280, -170)
export const WATERFALL_SPEC: WaterfallSpec = {
  landmarkId: 'thac_bac',
  cliffCenter: { x: -305, y: 28.0, z: -170 },
  cliffWidth: 28,
  cliffHeight: 24,
  cascadeTop: { x: -301, y: 26.0, z: -170 },
  cascadeMid: { x: -298.5, y: 15.6, z: -170 },
  cascadeBottom: { x: -295.5, y: 5.2, z: -170 },
  poolCenter: { x: -293, y: 5.2, z: -170 },
  poolRadius: 9.0,
  poolLevel: 5.2,
  poolBedY: 3.4,
  facingYaw: Math.PI * 0.5,
};

// ---------------------------------------------------------------------------
// 8 Walk-In Enterable Landmark Interiors (all doorways >= 3.4m wide!)
// ---------------------------------------------------------------------------

// 1. Chùa Cổ Đỉnh Mây
export const TEMPLE_INTERIOR_SPEC: InteriorBuildingSpec = {
  id: 'interior_temple_hall',
  landmarkId: 'chua_co_dinh_may',
  nameVi: 'Chính Điện Chùa Cổ Đỉnh Mây',
  center: { x: 190, y: 25.7, z: -109 },
  floorY: 25.7,
  ceilingY: 30.8,
  halfW: 5.8,
  halfD: 4.6,
  wallThickness: 0.7,
  doorSide: 'south',
  doorWidth: 3.6,
  doorHeight: 3.5,
  rampLength: 3.2,
  rampWidth: 4.4,
  baseGroundY: 25.0,
  floorSurface: 'wood',
};

// 2. Thư Các Vườn Đào
export const SCHOLAR_PAVILION_SPEC: InteriorBuildingSpec = {
  id: 'interior_scholar_pavilion',
  landmarkId: 'vuon_dao',
  nameVi: 'Thư Các Vườn Đào',
  center: { x: -200, y: 18.2, z: -23 },
  floorY: 18.2,
  ceilingY: 22.6,
  halfW: 4.6,
  halfD: 3.8,
  wallThickness: 0.6,
  doorSide: 'south',
  doorWidth: 3.4,
  doorHeight: 3.2,
  rampLength: 2.8,
  rampWidth: 4.2,
  baseGroundY: 17.5,
  floorSurface: 'wood',
};

// 3. Quán Trà Bác Năm (Làng An Yên)
export const TEA_HOUSE_INTERIOR_SPEC: InteriorBuildingSpec = {
  id: 'interior_tea_house',
  landmarkId: 'lang_an_yen',
  nameVi: 'Quán Trà Bác Năm',
  center: { x: 16, y: 4.85, z: -248 },
  floorY: 4.85,
  ceilingY: 9.0,
  halfW: 4.6,
  halfD: 3.8,
  wallThickness: 0.6,
  doorSide: 'south',
  doorWidth: 3.4,
  doorHeight: 3.2,
  rampLength: 2.8,
  rampWidth: 4.2,
  baseGroundY: 4.2,
  floorSurface: 'wood',
};

// 4. Đình Làng Cổ Bắc Bộ (Xin Xăm + ancestral altar)
export const DINH_LANG_INTERIOR_SPEC: InteriorBuildingSpec = {
  id: 'interior_dinh_lang',
  landmarkId: 'dinh_lang_co',
  nameVi: 'Đình Làng Cổ Bắc Bộ',
  center: { x: -55, y: 5.5, z: -274 },
  floorY: 5.5,
  ceilingY: 10.4,
  halfW: 6.2,
  halfD: 4.8,
  wallThickness: 0.7,
  doorSide: 'south',
  doorWidth: 4.0,
  doorHeight: 3.6,
  rampLength: 3.2,
  rampWidth: 4.8,
  baseGroundY: 4.8,
  floorSurface: 'wood',
};

// 5. Miếu Cổ Sương Mù (Ông Địa shrine)
export const MIEU_CO_INTERIOR_SPEC: InteriorBuildingSpec = {
  id: 'interior_mieu_co',
  landmarkId: 'mieu_co_suong_mu',
  nameVi: 'Miếu Cổ Sương Mù',
  center: { x: -255, y: 11.15, z: -288 },
  floorY: 11.15,
  ceilingY: 15.6,
  halfW: 4.6,
  halfD: 4.0,
  wallThickness: 0.65,
  doorSide: 'south',
  doorWidth: 3.4,
  doorHeight: 3.2,
  rampLength: 2.8,
  rampWidth: 4.2,
  baseGroundY: 10.5,
  floorSurface: 'stone',
};

// 6. Nhà Rường Cố Đô (lute & tea sanctuary)
export const NHA_RUONG_INTERIOR_SPEC: InteriorBuildingSpec = {
  id: 'interior_nha_ruong',
  landmarkId: 'nha_ruong_co',
  nameVi: 'Nhà Rường Cố Đô',
  center: { x: -95, y: 7.5, z: 61 },
  floorY: 7.5,
  ceilingY: 12.2,
  halfW: 5.6,
  halfD: 4.4,
  wallThickness: 0.65,
  doorSide: 'south',
  doorWidth: 3.6,
  doorHeight: 3.4,
  rampLength: 3.0,
  rampWidth: 4.4,
  baseGroundY: 6.8,
  floorSurface: 'wood',
};

// 7. Quán Trọ Đêm Mưa (hearth/cooking + dice table + rain shelter)
export const INN_INTERIOR_SPEC: InteriorBuildingSpec = {
  id: 'interior_inn',
  landmarkId: 'quan_tro_dem_mua',
  nameVi: 'Quán Trọ Đêm Mưa',
  center: { x: -25, y: 6.15, z: 146 },
  floorY: 6.15,
  ceilingY: 10.8,
  halfW: 6.0,
  halfD: 4.8,
  wallThickness: 0.65,
  doorSide: 'south',
  doorWidth: 3.8,
  doorHeight: 3.4,
  rampLength: 3.0,
  rampWidth: 4.6,
  baseGroundY: 5.5,
  floorSurface: 'wood',
};

// 8. Tháp Cổ Chăm Pa (inner relic pedestal)
export const CHAM_TOWER_INTERIOR_SPEC: InteriorBuildingSpec = {
  id: 'interior_cham_tower',
  landmarkId: 'thap_co_cham_pa',
  nameVi: 'Tháp Cổ Chăm Pa',
  center: { x: 250, y: 14.7, z: 211 },
  floorY: 14.7,
  ceilingY: 21.5,
  halfW: 4.8,
  halfD: 4.8,
  wallThickness: 0.85,
  doorSide: 'south',
  doorWidth: 3.4,
  doorHeight: 3.8,
  rampLength: 3.0,
  rampWidth: 4.2,
  baseGroundY: 14.0,
  floorSurface: 'stone',
};

export const INTERIOR_BUILDINGS: readonly InteriorBuildingSpec[] = [
  TEMPLE_INTERIOR_SPEC,
  SCHOLAR_PAVILION_SPEC,
  TEA_HOUSE_INTERIOR_SPEC,
  DINH_LANG_INTERIOR_SPEC,
  MIEU_CO_INTERIOR_SPEC,
  NHA_RUONG_INTERIOR_SPEC,
  INN_INTERIOR_SPEC,
  CHAM_TOWER_INTERIOR_SPEC,
];

export function getInteriorBounds(): readonly InteriorBuildingSpec[] {
  return INTERIOR_BUILDINGS;
}

export function getInteriorAt(x: number, z: number): InteriorBuildingSpec | null {
  for (let i = 0; i < INTERIOR_BUILDINGS.length; i++) {
    const b = INTERIOR_BUILDINGS[i];
    if (
      Math.abs(x - b.center.x) <= b.halfW &&
      Math.abs(z - b.center.z) <= b.halfD
    ) {
      return b;
    }
  }
  return null;
}

export function getInteriorFloorHeight(x: number, z: number): number | null {
  for (let i = 0; i < INTERIOR_BUILDINGS.length; i++) {
    const b = INTERIOR_BUILDINGS[i];
    const dx = x - b.center.x;
    const dz = z - b.center.z;

    if (Math.abs(dx) <= b.halfW && Math.abs(dz) <= b.halfD) {
      return b.floorY;
    }

    const halfRampW = b.rampWidth * 0.5;
    if (b.doorSide === 'south') {
      if (dz > b.halfD && dz <= b.halfD + b.rampLength && Math.abs(dx) <= halfRampW) {
        const t = (dz - b.halfD) / b.rampLength;
        return lerp(b.floorY, b.baseGroundY, t);
      }
    } else if (b.doorSide === 'north') {
      if (dz < -b.halfD && dz >= -(b.halfD + b.rampLength) && Math.abs(dx) <= halfRampW) {
        const t = (-b.halfD - dz) / b.rampLength;
        return lerp(b.floorY, b.baseGroundY, t);
      }
    } else if (b.doorSide === 'east') {
      if (dx > b.halfW && dx <= b.halfW + b.rampLength && Math.abs(dz) <= halfRampW) {
        const t = (dx - b.halfW) / b.rampLength;
        return lerp(b.floorY, b.baseGroundY, t);
      }
    } else if (b.doorSide === 'west') {
      if (dx < -b.halfW && dx >= -(b.halfW + b.rampLength) && Math.abs(dz) <= halfRampW) {
        const t = (-b.halfW - dx) / b.rampLength;
        return lerp(b.floorY, b.baseGroundY, t);
      }
    }
  }
  return null;
}

function getSingleBridgeDeckHeight(bridge: BridgeSpec, x: number, z: number): number | null {
  const dx = x - bridge.center.x;
  const dz = z - bridge.center.z;
  const cosY = Math.cos(bridge.yaw);
  const sinY = Math.sin(bridge.yaw);
  const lx = dx * cosY - dz * sinY;
  const lz = dx * sinY + dz * cosY;

  const halfLen = bridge.length * 0.5;
  const halfW = bridge.width * 0.5;
  const absLx = Math.abs(lx);
  const absLz = Math.abs(lz);

  if (absLx <= halfLen) {
    // Slightly generous side edge (+0.3m) so jumping over low curbs onto the deck catches cleanly
    if (absLz > halfW + 0.3) return null;
    const u = lx / halfLen;
    const arch = Math.cos(u * Math.PI * 0.5);
    return bridge.deckBaseY + arch * arch * bridge.archHeight;
  }

  // Flared +3.5m approach aprons smoothly bridging both banks with zero step/lip
  if (absLx <= halfLen + bridge.apronLength) {
    const t = (absLx - halfLen) / bridge.apronLength;
    const allowedHalfW = halfW + 0.3 + bridge.apronFlare * 0.5 * t;
    if (absLz > allowedHalfW) return null;
    return lerp(bridge.deckBaseY, bridge.deckBaseY - 0.08, t);
  }

  return null;
}

export function getBridgeAt(x: number, z: number): BridgeSpec | null {
  for (let i = 0; i < BRIDGES.length; i++) {
    if (getSingleBridgeDeckHeight(BRIDGES[i], x, z) !== null) {
      return BRIDGES[i];
    }
  }
  return null;
}

export function getBridgeDeckHeight(x: number, z: number): number | null {
  let best: number | null = null;
  for (let i = 0; i < BRIDGES.length; i++) {
    const h = getSingleBridgeDeckHeight(BRIDGES[i], x, z);
    if (h !== null && (best === null || h > best)) {
      best = h;
    }
  }
  return best;
}

export function isOnBridge(x: number, z: number): boolean {
  return getBridgeDeckHeight(x, z) !== null;
}

function getSingleWharfDeckHeight(wharf: WharfSpec, x: number, z: number): number | null {
  const ax = wharf.basePos.x;
  const az = wharf.basePos.z;
  const bx = wharf.tipPos.x;
  const bz = wharf.tipPos.z;
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  const t = ((x - ax) * abx + (z - az) * abz) / lenSq;
  if (t < -0.04 || t > 1.02) return null;
  const cx = ax + abx * clamp(t, 0, 1);
  const cz = az + abz * clamp(t, 0, 1);
  const perpDist = Math.hypot(x - cx, z - cz);
  if (perpDist > wharf.width * 0.5) return null;
  return wharf.deckY;
}

export function getWharfDeckHeight(x: number, z: number): number | null {
  let best: number | null = null;
  for (let i = 0; i < WHARVES.length; i++) {
    const h = getSingleWharfDeckHeight(WHARVES[i], x, z);
    if (h !== null && (best === null || h > best)) {
      best = h;
    }
  }
  return best;
}

export function isOnWharf(x: number, z: number): boolean {
  return getWharfDeckHeight(x, z) !== null;
}

export function isInWaterfallPool(x: number, z: number): boolean {
  const d = Math.hypot(x - WATERFALL_SPEC.poolCenter.x, z - WATERFALL_SPEC.poolCenter.z);
  return d <= WATERFALL_SPEC.poolRadius;
}

export function isOnFord(x: number, z: number): boolean {
  for (let i = 0; i < FORDS.length; i++) {
    const f = FORDS[i];
    if (Math.hypot(x - f.x, z - f.z) <= f.radius * 0.85) {
      return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// Road Spline Network connecting ALL 24 Landmarks cleanly (North -> Central -> South)
// ---------------------------------------------------------------------------

export interface RoadSpline {
  id: string;
  from: LandmarkId;
  to: LandmarkId;
  width: number;
  points: readonly XZPoint[];
}

function samplePolyline(control: readonly XZPoint[], subdiv = 8): readonly XZPoint[] {
  if (control.length <= 2) return control;
  const out: XZPoint[] = [];
  const n = control.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = control[Math.max(0, i - 1)];
    const p1 = control[i];
    const p2 = control[i + 1];
    const p3 = control[Math.min(n - 1, i + 2)];
    for (let s = 0; s < subdiv; s++) {
      const t = s / subdiv;
      out.push({
        x: catmullRom(p0.x, p1.x, p2.x, p3.x, t),
        z: catmullRom(p0.z, p1.z, p2.z, p3.z, t),
      });
    }
  }
  out.push(control[n - 1]);
  return out;
}

export const ROADS: readonly RoadSpline[] = [
  // Miền Bắc core hub
  {
    id: 'road_village_dinh',
    from: 'lang_an_yen',
    to: 'dinh_lang_co',
    width: 4.2,
    points: samplePolyline([
      { x: 0, z: -240 },
      { x: -18, z: -246 },
      { x: -38, z: -256 },
      { x: -55, z: -265 },
    ]),
  },
  {
    id: 'road_village_bridge1',
    from: 'lang_an_yen',
    to: 'cau_da_reu',
    width: 4.6,
    points: samplePolyline([
      { x: 0, z: -240 },
      { x: 18, z: -244 },
      { x: 34, z: -253 },
      { x: 46, z: -255 },
      { x: 62, z: -255 },
    ]),
  },
  {
    id: 'road_bridge1_wharf',
    from: 'cau_da_reu',
    to: 'ben_do_chieu',
    width: 4.2,
    points: samplePolyline([
      { x: 62, z: -255 },
      { x: 78, z: -255 },
      { x: 96, z: -272 },
      { x: 112, z: -294 },
      { x: 115, z: -315 },
    ]),
  },
  {
    id: 'road_bridge1_market',
    from: 'cau_da_reu',
    to: 'cho_phien',
    width: 4.4,
    points: samplePolyline([
      { x: 78, z: -255 },
      { x: 105, z: -240 },
      { x: 132, z: -214 },
      { x: 150, z: -190 },
    ]),
  },
  {
    id: 'road_market_kiln',
    from: 'cho_phien',
    to: 'lang_gom_bat_trang',
    width: 4.2,
    points: samplePolyline([
      { x: 150, z: -190 },
      { x: 184, z: -210 },
      { x: 215, z: -232 },
      { x: 240, z: -250 },
    ]),
  },
  {
    id: 'road_market_temple',
    from: 'cho_phien',
    to: 'chua_co_dinh_may',
    width: 4.2,
    points: samplePolyline([
      { x: 150, z: -190 },
      { x: 162, z: -158 },
      { x: 174, z: -124 },
      { x: 186, z: -102 },
      { x: 190, z: -100 },
    ]),
  },
  {
    id: 'road_dinh_bamboo',
    from: 'dinh_lang_co',
    to: 'rung_truc_suong',
    width: 4.0,
    points: samplePolyline([
      { x: -55, z: -265 },
      { x: -95, z: -278 },
      { x: -138, z: -292 },
      { x: -180, z: -305 },
    ]),
  },
  {
    id: 'road_bamboo_mieu',
    from: 'rung_truc_suong',
    to: 'mieu_co_suong_mu',
    width: 3.8,
    points: samplePolyline([
      { x: -180, z: -305 },
      { x: -208, z: -298 },
      { x: -234, z: -288 },
      { x: -255, z: -280 },
    ]),
  },
  {
    id: 'road_mieu_waterfall',
    from: 'mieu_co_suong_mu',
    to: 'thac_bac',
    width: 3.8,
    points: samplePolyline([
      { x: -255, z: -280 },
      { x: -265, z: -242 },
      { x: -273, z: -205 },
      { x: -280, z: -170 },
    ]),
  },
  {
    id: 'road_village_rice',
    from: 'lang_an_yen',
    to: 'doi_lua_vang',
    width: 4.2,
    points: samplePolyline([
      { x: 0, z: -240 },
      { x: -45, z: -224 },
      { x: -95, z: -204 },
      { x: -140, z: -185 },
    ]),
  },
  {
    id: 'road_rice_waterfall',
    from: 'doi_lua_vang',
    to: 'thac_bac',
    width: 3.8,
    points: samplePolyline([
      { x: -140, z: -185 },
      { x: -185, z: -182 },
      { x: -235, z: -176 },
      { x: -280, z: -170 },
    ]),
  },
  {
    id: 'road_rice_summit',
    from: 'doi_lua_vang',
    to: 'dai_vong_co',
    width: 4.0,
    points: samplePolyline([
      { x: -140, z: -185 },
      { x: -115, z: -140 },
      { x: -88, z: -92 },
      { x: -65, z: -45 },
    ]),
  },
  // Ford 1 crossing: Thiên Lý Bắc – Trung shortcut
  {
    id: 'road_village_ford1_temple',
    from: 'lang_an_yen',
    to: 'chua_co_dinh_may',
    width: 4.0,
    points: samplePolyline([
      { x: 0, z: -240 },
      { x: 26, z: -195 },
      { x: 64, z: -158 },
      { x: 102, z: -140 }, // Ford 1
      { x: 146, z: -120 },
      { x: 190, z: -100 },
    ]),
  },

  // Miền Bắc -> Miền Trung corridor
  {
    id: 'road_summit_peach',
    from: 'dai_vong_co',
    to: 'vuon_dao',
    width: 4.0,
    points: samplePolyline([
      { x: -65, z: -45 },
      { x: -110, z: -34 },
      { x: -158, z: -24 },
      { x: -200, z: -15 },
    ]),
  },
  {
    id: 'road_summit_nha_ruong',
    from: 'dai_vong_co',
    to: 'nha_ruong_co',
    width: 4.2,
    points: samplePolyline([
      { x: -65, z: -45 },
      { x: -75, z: -5 },
      { x: -86, z: 34 },
      { x: -95, z: 70 },
    ]),
  },
  {
    id: 'road_peach_nha_ruong',
    from: 'vuon_dao',
    to: 'nha_ruong_co',
    width: 4.0,
    points: samplePolyline([
      { x: -200, z: -15 },
      { x: -165, z: 16 },
      { x: -130, z: 45 },
      { x: -95, z: 70 },
    ]),
  },
  {
    id: 'road_nha_ruong_huong',
    from: 'nha_ruong_co',
    to: 'song_huong_ben_thuyen',
    width: 4.2,
    points: samplePolyline([
      { x: -95, z: 70 },
      { x: -45, z: 74 },
      { x: 5, z: 80 },
      { x: 48, z: 85 },
    ]),
  },
  {
    id: 'road_huong_chua_cau',
    from: 'song_huong_ben_thuyen',
    to: 'chua_cau_hoi_an',
    width: 4.4,
    points: samplePolyline([
      { x: 48, z: 85 },
      { x: 74, z: 98 },
      { x: 96, z: 110 },
      { x: 115, z: 110 },
    ]),
  },
  {
    id: 'road_chua_cau_port',
    from: 'chua_cau_hoi_an',
    to: 'thuong_cang_hoi_an',
    width: 4.6,
    points: samplePolyline([
      { x: 115, z: 110 },
      { x: 134, z: 110 },
      { x: 168, z: 115 },
      { x: 205, z: 120 },
    ]),
  },
  {
    id: 'road_temple_port',
    from: 'chua_co_dinh_may',
    to: 'thuong_cang_hoi_an',
    width: 4.0,
    points: samplePolyline([
      { x: 190, z: -100 },
      { x: 195, z: -25 },
      { x: 200, z: 48 },
      { x: 205, z: 120 },
    ]),
  },
  {
    id: 'road_nha_ruong_inn',
    from: 'nha_ruong_co',
    to: 'quan_tro_dem_mua',
    width: 4.2,
    points: samplePolyline([
      { x: -95, z: 70 },
      { x: -72, z: 102 },
      { x: -48, z: 132 },
      { x: -25, z: 155 },
    ]),
  },
  {
    id: 'road_huong_inn',
    from: 'song_huong_ben_thuyen',
    to: 'quan_tro_dem_mua',
    width: 4.0,
    points: samplePolyline([
      { x: 48, z: 85 },
      { x: 22, z: 112 },
      { x: -2, z: 138 },
      { x: -25, z: 155 },
    ]),
  },
  {
    id: 'road_peach_hai_van',
    from: 'vuon_dao',
    to: 'deo_may_hai_van',
    width: 4.0,
    points: samplePolyline([
      { x: -200, z: -15 },
      { x: -214, z: 40 },
      { x: -224, z: 95 },
      { x: -230, z: 145 },
    ]),
  },
  {
    id: 'road_inn_hai_van',
    from: 'quan_tro_dem_mua',
    to: 'deo_may_hai_van',
    width: 4.0,
    points: samplePolyline([
      { x: -25, z: 155 },
      { x: -92, z: 154 },
      { x: -162, z: 150 },
      { x: -230, z: 145 },
    ]),
  },
  {
    id: 'road_port_cham',
    from: 'thuong_cang_hoi_an',
    to: 'thap_co_cham_pa',
    width: 4.2,
    points: samplePolyline([
      { x: 205, z: 120 },
      { x: 222, z: 156 },
      { x: 238, z: 190 },
      { x: 250, z: 220 },
    ]),
  },
  // Ford 2 crossing linking Quán Trọ Đêm Mưa & Tháp Cổ Chăm Pa
  {
    id: 'road_inn_ford2_cham',
    from: 'quan_tro_dem_mua',
    to: 'thap_co_cham_pa',
    width: 3.8,
    points: samplePolyline([
      { x: -25, z: 155 },
      { x: 42, z: 164 },
      { x: 104, z: 170 }, // Ford 2
      { x: 176, z: 194 },
      { x: 250, z: 220 },
    ]),
  },

  // Miền Trung -> Miền Nam & Duyên Hải
  {
    id: 'road_inn_bridge3_floating',
    from: 'quan_tro_dem_mua',
    to: 'cho_noi_mien_tay',
    width: 4.4,
    points: samplePolyline([
      { x: -25, z: 155 },
      { x: 8, z: 204 },
      { x: 42, z: 238 },
      { x: 65, z: 240 }, // Bridge 3: Cầu Gỗ Miền Tây
      { x: 84, z: 242 },
      { x: 82, z: 268 },
      { x: 75, z: 290 },
    ]),
  },
  {
    id: 'road_inn_nha_la',
    from: 'quan_tro_dem_mua',
    to: 'lang_nha_la',
    width: 4.2,
    points: samplePolyline([
      { x: -25, z: 155 },
      { x: -50, z: 202 },
      { x: -74, z: 246 },
      { x: -95, z: 285 },
    ]),
  },
  {
    id: 'road_hai_van_tram_dich',
    from: 'deo_may_hai_van',
    to: 'tram_dich_nam_bo',
    width: 4.0,
    points: samplePolyline([
      { x: -230, z: 145 },
      { x: -218, z: 208 },
      { x: -200, z: 270 },
      { x: -180, z: 325 },
    ]),
  },
  {
    id: 'road_nha_la_tram_dich',
    from: 'lang_nha_la',
    to: 'tram_dich_nam_bo',
    width: 4.2,
    points: samplePolyline([
      { x: -95, z: 285 },
      { x: -126, z: 300 },
      { x: -155, z: 314 },
      { x: -180, z: 325 },
    ]),
  },
  {
    id: 'road_floating_coast',
    from: 'cho_noi_mien_tay',
    to: 'vinh_bien_ngoc',
    width: 4.4,
    points: samplePolyline([
      { x: 75, z: 290 },
      { x: 68, z: 332 },
      { x: 52, z: 368 },
      { x: 40, z: 386 },
      { x: 40, z: 425 },
    ]),
  },
  {
    id: 'road_cham_floating',
    from: 'thap_co_cham_pa',
    to: 'cho_noi_mien_tay',
    width: 4.0,
    points: samplePolyline([
      { x: 250, z: 220 },
      { x: 192, z: 246 },
      { x: 132, z: 270 },
      { x: 75, z: 290 },
    ]),
  },
];

export const ROAD_SPLINES: readonly RoadSpline[] = ROADS;

export function getRoadDistance(x: number, z: number): number {
  let minSq = Infinity;
  for (let r = 0; r < ROADS.length; r++) {
    const pts = ROADS[r].points;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dSq = distToSegmentSq(x, z, a.x, a.z, b.x, b.z);
      if (dSq < minSq) minSq = dSq;
    }
  }
  return Math.sqrt(minSq);
}

export function isOnRoad(x: number, z: number): boolean {
  for (let r = 0; r < ROADS.length; r++) {
    const road = ROADS[r];
    const halfW = road.width * 0.5;
    const halfWSq = halfW * halfW;
    const pts = road.points;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if (distToSegmentSq(x, z, a.x, a.z, b.x, b.z) <= halfWSq) {
        return true;
      }
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// Terrain Height Math (pure, deterministic, 1200m x 1200m Thiên Lý Việt Nam)
// ---------------------------------------------------------------------------

interface PlateauSpec {
  id: LandmarkId;
  x: number;
  z: number;
  height: number;
  flatRadius: number;
  blendRadius: number;
}

const PLATEAUS: readonly PlateauSpec[] = [
  // Miền Bắc
  { id: 'lang_an_yen', x: 0, z: -240, height: 4.2, flatRadius: 26, blendRadius: 50 },
  { id: 'dinh_lang_co', x: -55, z: -265, height: 4.8, flatRadius: 20, blendRadius: 42 },
  { id: 'ben_do_chieu', x: 115, z: -315, height: 2.2, flatRadius: 15, blendRadius: 34 },
  { id: 'cho_phien', x: 150, z: -190, height: 4.2, flatRadius: 22, blendRadius: 44 },
  { id: 'doi_lua_vang', x: -140, z: -185, height: 14.5, flatRadius: 18, blendRadius: 52 },
  { id: 'rung_truc_suong', x: -180, z: -305, height: 8.2, flatRadius: 24, blendRadius: 48 },
  { id: 'mieu_co_suong_mu', x: -255, z: -280, height: 10.5, flatRadius: 18, blendRadius: 40 },
  { id: 'thac_bac', x: -280, z: -170, height: 6.8, flatRadius: 16, blendRadius: 40 },
  { id: 'chua_co_dinh_may', x: 190, z: -100, height: 25.0, flatRadius: 22, blendRadius: 58 },
  { id: 'dai_vong_co', x: -65, z: -45, height: 34.0, flatRadius: 18, blendRadius: 62 },
  { id: 'lang_gom_bat_trang', x: 240, z: -250, height: 4.6, flatRadius: 22, blendRadius: 44 },

  // Miền Trung
  { id: 'vuon_dao', x: -200, z: -15, height: 17.5, flatRadius: 22, blendRadius: 50 },
  { id: 'nha_ruong_co', x: -95, z: 70, height: 6.8, flatRadius: 22, blendRadius: 46 },
  { id: 'song_huong_ben_thuyen', x: 48, z: 85, height: 2.4, flatRadius: 16, blendRadius: 34 },
  { id: 'thuong_cang_hoi_an', x: 205, z: 120, height: 3.8, flatRadius: 24, blendRadius: 48 },
  { id: 'quan_tro_dem_mua', x: -25, z: 155, height: 5.5, flatRadius: 20, blendRadius: 42 },
  { id: 'deo_may_hai_van', x: -230, z: 145, height: 30.0, flatRadius: 18, blendRadius: 62 },
  { id: 'thap_co_cham_pa', x: 250, z: 220, height: 14.0, flatRadius: 20, blendRadius: 48 },

  // Miền Nam
  { id: 'cho_noi_mien_tay', x: 75, z: 290, height: 2.4, flatRadius: 16, blendRadius: 34 },
  { id: 'lang_nha_la', x: -95, z: 285, height: 3.0, flatRadius: 22, blendRadius: 44 },
  { id: 'tram_dich_nam_bo', x: -180, z: 325, height: 3.8, flatRadius: 20, blendRadius: 42 },
];

export function getTerrainHeight(x: number, z: number): number {
  // Base gentle regional elevation: higher in northern/central highlands, flat lush delta in south
  const northCentralWeight = 1 - smoothstep(180, 340, z);
  const broadHills =
    fbm2D(x * 0.0055 + 11.3, z * 0.0055 - 7.1, 3) * (3.5 + 5.5 * northCentralWeight);
  const mediumRoll = fbm2D(x * 0.018 - 4.7, z * 0.018 + 19.2, 2) * (1.2 + 1.0 * northCentralWeight);
  let h = 3.2 + 2.0 * northCentralWeight + broadHills + mediumRoll;

  // Regional elevation mounds shaping Thiên Lý Việt Nam
  const templeMound = Math.exp(-((x - 190) ** 2 + (z + 100) ** 2) / (74 * 74)) * 19.5;
  const summitMound = Math.exp(-((x + 65) ** 2 + (z + 45) ** 2) / (84 * 84)) * 28.0;
  const haiVanMound = Math.exp(-((x + 230) ** 2 + (z - 145) ** 2) / (78 * 78)) * 24.5;
  const riceMound = Math.exp(-((x + 140) ** 2 + (z + 185) ** 2) / (60 * 60)) * 10.0;
  const bambooMound = Math.exp(-((x + 180) ** 2 + (z + 305) ** 2) / (56 * 56)) * 3.0;
  const mieuMound = Math.exp(-((x + 255) ** 2 + (z + 280) ** 2) / (52 * 52)) * 5.2;
  const peachMound = Math.exp(-((x + 200) ** 2 + (z + 15) ** 2) / (62 * 62)) * 12.2;
  const chamMound = Math.exp(-((x - 250) ** 2 + (z - 220) ** 2) / (58 * 58)) * 9.5;

  h +=
    templeMound +
    summitMound +
    haiVanMound +
    riceMound +
    bambooMound +
    mieuMound +
    peachMound +
    chamMound;

  // Stepped golden rice terraces around Đồi Lúa Vàng (-140, -185)
  const distRice = Math.hypot(x + 140, z + 185);
  if (distRice > 16 && distRice < 58) {
    const terraceBlend =
      smoothstep(16, 24, distRice) * (1 - smoothstep(44, 58, distRice));
    const stepSize = 1.45;
    const stepIndex = Math.floor(h / stepSize);
    const frac = (h - stepIndex * stepSize) / stepSize;
    const terraced = (stepIndex + smoothstep(0.68, 0.96, frac)) * stepSize;
    h = lerp(h, terraced, terraceBlend * 0.78);
  }

  // Smooth C1 valley floor so dry meadows & roads never dip into accidental puddles (inland)
  if (z < COAST_START_Z - 12 && h < 2.3) {
    h = 1.7 + 0.6 * Math.exp((h - 2.3) / 0.75);
  }

  // Flatten landmark plateaus smoothly so buildings, interiors, NPCs & waystones rest cleanly
  for (let i = 0; i < PLATEAUS.length; i++) {
    const p = PLATEAUS[i];
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < p.blendRadius) {
      const w = 1 - smoothstep(p.flatRadius, p.blendRadius, d);
      h = lerp(h, p.height, w);
    }
  }

  // Carve turquoise plunge pool & raise sheer cliff back wall at Thác Bạc Khe Đá (-280, -170)
  const poolDist = Math.hypot(
    x - WATERFALL_SPEC.poolCenter.x,
    z - WATERFALL_SPEC.poolCenter.z,
  );
  if (poolDist < WATERFALL_SPEC.poolRadius + 4.5) {
    const poolT =
      1 -
      smoothstep(
        WATERFALL_SPEC.poolRadius * 0.55,
        WATERFALL_SPEC.poolRadius + 4.2,
        poolDist,
      );
    h = lerp(h, WATERFALL_SPEC.poolBedY, poolT);
  }

  const cliffZDist = Math.abs(z - WATERFALL_SPEC.cliffCenter.z);
  if (x < -297 && cliffZDist < 28) {
    const zWeight = 1 - smoothstep(10, 28, cliffZDist);
    const xRise = smoothstep(-297, -308, x);
    const xFade = 1 - smoothstep(-342, -372, x);
    const cliffNoise = (fbm2D(x * 0.06, z * 0.06, 2) + 1) * 2.0;
    const targetCliffY = WATERFALL_SPEC.cliffCenter.y + cliffNoise;
    h = Math.max(h, lerp(h, targetCliffY, zWeight * xRise * xFade));
  }

  // Flatten both bridgehead banks around all 3 bridges to match bridge deckBaseY seamlessly
  for (let i = 0; i < BRIDGES.length; i++) {
    const b = BRIDGES[i];
    const endOffset = b.length * 0.5 + b.apronLength * 0.65;
    const dW = Math.hypot(x - (b.center.x - endOffset), z - b.center.z);
    if (dW < 18) {
      h = lerp(h, b.deckBaseY - 0.05, 1 - smoothstep(6, 18, dW));
    }
    const dE = Math.hypot(x - (b.center.x + endOffset), z - b.center.z);
    if (dE < 18) {
      h = lerp(h, b.deckBaseY - 0.05, 1 - smoothstep(6, 18, dE));
    }
  }

  // Carve winding river channel below WATER_LEVEL (0.0)
  const riverDist = getRiverDistance(x, z);
  const riverHalfW = getRiverWidth(z) * 0.5;
  const bankOuter = riverHalfW + 6.5;
  if (riverDist < bankOuter) {
    const channelT = 1 - smoothstep(riverHalfW * 0.42, bankOuter, riverDist);
    const bedDepth = -2.6;
    h = lerp(h, bedDepth, channelT);
  }

  // Raise riverbed smoothly near WATER_LEVEL - 0.15 at the 2 shallow stepping-stone fords
  for (let i = 0; i < FORDS.length; i++) {
    const f = FORDS[i];
    const fd = Math.hypot(x - f.x, z - f.z);
    if (fd < f.radius + 5.0) {
      const fordW = 1 - smoothstep(f.radius * 0.45, f.radius + 5.0, fd);
      const fordBed = WATER_LEVEL - 0.15;
      if (h < fordBed) {
        h = lerp(h, fordBed, fordW);
      }
    }
  }

  // Southern sandy coastline & open coastal bay Vịnh Biển Ngọc (z > COAST_START_Z = 390)
  const coastWave = Math.sin(x * 0.014) * 8.0 + Math.cos(x * 0.031) * 3.5;
  const localCoastZ = COAST_START_Z + coastWave;
  if (z > localCoastZ - 26) {
    const beachT = smoothstep(localCoastZ - 26, localCoastZ + 18, z);
    const seaDepth = -3.4;
    h = lerp(h, seaDepth, beachT);
  }

  // Natural scenic mountain rim walls softly enclosing North, West & East borders (|x|, -z > 520),
  // while leaving the southern coastal bay horizon open for sailing!
  const northRim = -z > 515 ? smoothstep(515, WORLD_HALF_SIZE, -z) : 0;
  const eastWestRim = Math.abs(x) > 515 ? smoothstep(515, WORLD_HALF_SIZE, Math.abs(x)) : 0;
  const rimT = Math.max(northRim, eastWestRim);
  if (rimT > 0) {
    const ridgeNoise = (fbm2D(x * 0.018 + 3.1, z * 0.018 - 2.4, 3) + 1) * 0.5;
    const riverPass =
      z < 360 ? 1 - smoothstep(riverHalfW + 5, riverHalfW + 28, riverDist) : 0;
    const coastFade = 1 - smoothstep(375, 440, z);
    const rimWall = rimT * rimT * (54 + ridgeNoise * 26) * (1 - riverPass * 0.85) * coastFade;
    h += rimWall;
  }

  return h;
}

export function getWalkableHeight(x: number, z: number): number {
  let y = getTerrainHeight(x, z);
  const bridgeY = getBridgeDeckHeight(x, z);
  if (bridgeY !== null && bridgeY > y) {
    y = bridgeY;
  }
  const wharfY = getWharfDeckHeight(x, z);
  if (wharfY !== null && wharfY > y) {
    y = wharfY;
  }
  const interiorY = getInteriorFloorHeight(x, z);
  if (interiorY !== null && interiorY > y) {
    y = interiorY;
  }
  return y;
}

export function getTerrainNormal(x: number, z: number): Vec3 {
  const eps = 0.5;
  const hL = getTerrainHeight(x - eps, z);
  const hR = getTerrainHeight(x + eps, z);
  const hD = getTerrainHeight(x, z - eps);
  const hU = getTerrainHeight(x, z + eps);
  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return { x: nx / len, y: ny / len, z: nz / len };
}

export function getRegionZone(x: number, z: number): RegionZone {
  // Highland / mountain landmarks & high ridges
  if (
    Math.hypot(x + 280, z + 170) < 55 ||
    Math.hypot(x - 190, z + 100) < 58 ||
    Math.hypot(x + 65, z + 45) < 58 ||
    Math.hypot(x + 230, z - 145) < 62 ||
    getTerrainHeight(x, z) >= 21.0
  ) {
    return 'mountain';
  }
  if (z < -40) return 'north';
  if (z <= 225) return 'central';
  return 'south';
}

export function getBiomeAt(x: number, z: number): BiomeId {
  if (z > COAST_START_Z + 12) return 'coastal_bay';
  if (z > COAST_START_Z - 22) return 'beach';

  if (Math.abs(x) > 520 || z < -520) return 'mountain';

  const riverDist = getRiverDistance(x, z);
  const riverHalfW = getRiverWidth(z) * 0.5;
  if (riverDist < riverHalfW + 4.0) return 'river';

  // Miền Bắc biomes
  if (Math.hypot(x, z + 240) < 38) return 'village';
  if (Math.hypot(x + 55, z + 265) < 34) return 'communal';
  if (Math.hypot(x - 150, z + 190) < 38) return 'market';
  if (Math.hypot(x - 240, z + 250) < 38) return 'kiln';
  if (Math.hypot(x + 140, z + 185) < 52) return 'rice_terrace';
  if (Math.hypot(x + 180, z + 305) < 48) return 'bamboo';
  if (Math.hypot(x + 255, z + 280) < 36) return 'misty_shrine';
  if (Math.hypot(x + 280, z + 170) < 44) return 'waterfall';
  if (Math.hypot(x - 190, z + 100) < 50) return 'temple';
  if (Math.hypot(x + 65, z + 45) < 48) return 'summit';

  // Miền Trung biomes
  if (Math.hypot(x + 200, z + 15) < 46) return 'peach_orchard';
  if (Math.hypot(x + 95, z - 70) < 40) return 'heritage';
  if (Math.hypot(x - 205, z - 120) < 46) return 'lantern_port';
  if (Math.hypot(x + 25, z - 155) < 38) return 'inn';
  if (Math.hypot(x + 230, z - 145) < 54) return 'mountain_pass';
  if (Math.hypot(x - 250, z - 220) < 42) return 'cham_ruin';

  // Miền Nam biomes
  if (Math.hypot(x - 75, z - 290) < 42) return 'floating_market';
  if (Math.hypot(x + 95, z - 285) < 44) return 'delta_palm';
  if (Math.hypot(x + 180, z - 325) < 40) return 'post_station';

  return 'meadow';
}

export function getSurfaceType(x: number, z: number): SurfaceType {
  const inside = getInteriorAt(x, z);
  if (inside !== null) return inside.floorSurface;
  if (getInteriorFloorHeight(x, z) !== null) return 'stone';
  if (isOnBridge(x, z)) return 'stone';
  if (isOnWharf(x, z)) return 'wood';

  const h = getTerrainHeight(x, z);
  if (h < WATER_LEVEL + 0.18) return 'shallow_water';
  if (isInWaterfallPool(x, z) && h < WATERFALL_SPEC.poolLevel + 0.18) {
    return 'shallow_water';
  }

  // Stone courtyards at major plazas
  if (Math.hypot(x, z + 240) < 13) return 'stone';
  if (Math.hypot(x + 55, z + 265) < 14) return 'stone';
  if (Math.hypot(x - 150, z + 190) < 15) return 'stone';
  if (Math.hypot(x - 190, z + 100) < 18) return 'stone';
  if (Math.hypot(x + 65, z + 45) < 15) return 'stone';
  if (Math.hypot(x + 200, z + 15) < 12) return 'stone';
  if (Math.hypot(x - 205, z - 120) < 18) return 'stone';
  if (Math.hypot(x - 250, z - 220) < 15) return 'stone';

  if (isOnRoad(x, z)) return 'dirt';
  return 'grass';
}

export function getGroundedPos(x: number, z: number, yOffset = 0): Vec3 {
  return {
    x,
    y: getWalkableHeight(x, z) + yOffset,
    z,
  };
}

export function clampToPlayableWorld(x: number, z: number): { x: number; z: number } {
  return {
    x: clamp(x, -PLAYABLE_HALF_SIZE, PLAYABLE_HALF_SIZE),
    z: clamp(z, -PLAYABLE_HALF_SIZE, PLAYABLE_HALF_SIZE),
  };
}

// ---------------------------------------------------------------------------
// 24 Landmarks (single source of truth for Thiên Lý Việt Nam)
// ---------------------------------------------------------------------------

export const LANDMARKS: readonly LandmarkDef[] = [
  // ---- Miền Bắc (12) ----
  {
    id: 'lang_an_yen',
    region: 'north',
    nameVi: 'Làng An Yên',
    subtitleVi: 'Xóm nhỏ bên giếng cổ & quán trà Bác Năm',
    descriptionVi:
      'Ngôi làng yên bình giữa thung lũng Bắc Bộ, mái ngói rêu phong nép mình dưới tán đa cổ thụ và hương trà sớm.',
    position: getGroundedPos(0, -240),
    radius: 34,
    waystonePos: getGroundedPos(-10, -232),
    accentColor: '#e5a94c',
  },
  {
    id: 'dinh_lang_co',
    region: 'north',
    nameVi: 'Đình Làng Cổ',
    subtitleVi: 'Sân đình Bắc Bộ & bàn thờ Thành Hoàng',
    descriptionVi:
      'Ngôi đình gỗ lim mái đao cong vút, nơi dân làng tụ hội đánh đu ngày hội và xin xăm cầu an đầu năm.',
    position: getGroundedPos(-55, -265),
    radius: 28,
    waystonePos: getGroundedPos(-46, -256),
    accentColor: '#dc2626',
  },
  {
    id: 'cau_da_reu',
    region: 'north',
    nameVi: 'Cầu Đá Rêu',
    subtitleVi: 'Nhịp cầu đá cổ nối đôi bờ sông Bắc',
    descriptionVi:
      'Cây cầu vòm đá trăm năm phủ rêu xanh, bắc qua dòng sông uốn lượn mang hơi mát của gió ngàn.',
    position: getGroundedPos(62, -255),
    radius: 24,
    waystonePos: getGroundedPos(41, -249),
    accentColor: '#76b593',
  },
  {
    id: 'ben_do_chieu',
    region: 'north',
    nameVi: 'Bến Đò Chiều',
    subtitleVi: 'Cầu gỗ đón hoàng hôn & thuyền tam bản',
    descriptionVi:
      'Bến nước lặng sóng nơi những chiếc đèn lồng đỏ soi bóng xuống dòng sông mỗi độ chiều tà.',
    position: getGroundedPos(115, -315),
    radius: 26,
    waystonePos: getGroundedPos(119, -307),
    accentColor: '#e67e51',
  },
  {
    id: 'cho_phien',
    region: 'north',
    nameVi: 'Chợ Phiên Ven Sông',
    subtitleVi: 'Sắc màu rộn rã bên khúc sông uốn',
    descriptionVi:
      'Khu chợ phiên nhộn nhịp bên bờ sông xanh với những sạp hàng rực rỡ, tiếng trống hội và hương bánh quê.',
    position: getGroundedPos(150, -190),
    radius: 30,
    waystonePos: getGroundedPos(140, -198),
    accentColor: '#f97316',
  },
  {
    id: 'doi_lua_vang',
    region: 'north',
    nameVi: 'Đồi Lúa Vàng',
    subtitleVi: 'Ruộng bậc thang mùa gặt chín rộ',
    descriptionVi:
      'Những triền ruộng bậc thang uốn lượn vàng óng trong nắng chiều, gió thổi qua như sóng lúa rì rào.',
    position: getGroundedPos(-140, -185),
    radius: 36,
    waystonePos: getGroundedPos(-130, -191),
    accentColor: '#eab308',
  },
  {
    id: 'rung_truc_suong',
    region: 'north',
    nameVi: 'Rừng Trúc Sương',
    subtitleVi: 'Lối nhỏ giữa ngàn trúc xanh bảng lảng',
    descriptionVi:
      'Khu rừng trúc cao vút bảng lảng sương sớm, nơi tiếng chuông gió hòa cùng tiếng lá xào xạc.',
    position: getGroundedPos(-180, -305),
    radius: 36,
    waystonePos: getGroundedPos(-168, -296),
    accentColor: '#4ade80',
  },
  {
    id: 'mieu_co_suong_mu',
    region: 'north',
    nameVi: 'Miếu Cổ Sương Mù',
    subtitleVi: 'Đền thờ Ông Địa ẩn giữa màn sương',
    descriptionVi:
      'Ngôi miếu đá cổ kính ẩn mình sau rừng trúc, nơi lữ khách dừng chân thắp hương và nghe Ông Địa kể chuyện xưa.',
    position: getGroundedPos(-255, -280),
    radius: 26,
    waystonePos: getGroundedPos(-245, -273),
    accentColor: '#14b8a6',
  },
  {
    id: 'thac_bac',
    region: 'mountain',
    nameVi: 'Thác Bạc Khe Đá',
    subtitleVi: 'Dải lụa trắng đổ xuống hồ ngọc',
    descriptionVi:
      'Ngọn thác nhiều tầng đổ từ vách đá cao xuống hồ nước xanh ngọc, nơi lưu truyền phiến Đá Nguyện Ước linh thiêng.',
    position: getGroundedPos(-280, -170),
    radius: 30,
    waystonePos: getGroundedPos(-272, -166),
    accentColor: '#38bdf8',
  },
  {
    id: 'chua_co_dinh_may',
    region: 'mountain',
    nameVi: 'Chùa Cổ Đỉnh Mây',
    subtitleVi: 'Tiếng chuông ngân giữa sườn non',
    descriptionVi:
      'Ngôi chùa cổ tựa lưng vào sườn núi, chính điện mở rộng trầm mặc cùng đại hồng chung vang vọng khắp miền Bắc.',
    position: getGroundedPos(190, -100),
    radius: 32,
    waystonePos: getGroundedPos(178, -94),
    accentColor: '#f59e0b',
  },
  {
    id: 'dai_vong_co',
    region: 'mountain',
    nameVi: 'Đài Vọng Cổ',
    subtitleVi: 'Đỉnh cao ngắm sao trời & dải đất Thiên Lý',
    descriptionVi:
      'Phế tích đài ngắm sao trên đỉnh núi cao nhất, mở ra tầm nhìn bao quát từ làng Bắc tới sông Trung.',
    position: getGroundedPos(-65, -45),
    radius: 30,
    waystonePos: getGroundedPos(-65, -59),
    accentColor: '#a78bfa',
  },
  {
    id: 'lang_gom_bat_trang',
    region: 'north',
    nameVi: 'Làng Gốm Bát Tràng',
    subtitleVi: 'Lò gốm đỏ lửa & men lam cổ truyền',
    descriptionVi:
      'Xóm nghề gốm cổ lâu đời với bàn xoay đất sét, lò bầu nghi ngút khói và những chum vại men lam bóng đẹp.',
    position: getGroundedPos(240, -250),
    radius: 30,
    waystonePos: getGroundedPos(230, -242),
    accentColor: '#0ea5e9',
  },

  // ---- Miền Trung (8) ----
  {
    id: 'vuon_dao',
    region: 'central',
    nameVi: 'Vườn Đào Thư Các',
    subtitleVi: 'Cánh hoa rơi bên gác sách cổ',
    descriptionVi:
      'Khu vườn đào nở rộ trên triền đồi tĩnh lặng, ôm lấy ngôi Thư Các gỗ trầm hương và bia thơ ngàn năm.',
    position: getGroundedPos(-200, -15),
    radius: 32,
    waystonePos: getGroundedPos(-190, -19),
    accentColor: '#f472b6',
  },
  {
    id: 'nha_ruong_co',
    region: 'central',
    nameVi: 'Nhà Rường Cố Đô',
    subtitleVi: 'Gỗ mít chạm trổ & tiếng đàn nguyệt cố đô',
    descriptionVi:
      'Ngôi nhà rường truyền thống xứ Huế với vườn chè xanh, phản gỗ lim và tiếng đàn nguyệt réo rắt mỗi chiều.',
    position: getGroundedPos(-95, 70),
    radius: 30,
    waystonePos: getGroundedPos(-85, 77),
    accentColor: '#c084fc',
  },
  {
    id: 'song_huong_ben_thuyen',
    region: 'central',
    nameVi: 'Bến Thuyền Sông Hương',
    subtitleVi: 'Bến hoa đăng thơ mộng giữa miền Trung',
    descriptionVi:
      'Bờ sông êm đềm soi bóng hàng liễu rủ, nơi lữ khách thả hoa đăng cầu bình an theo dòng nước hiền hòa.',
    position: getGroundedPos(48, 85),
    radius: 28,
    waystonePos: getGroundedPos(42, 76),
    accentColor: '#818cf8',
  },
  {
    id: 'chua_cau_hoi_an',
    region: 'central',
    nameVi: 'Chùa Cầu Hội An',
    subtitleVi: 'Nhịp cầu mái ngói âm dương trăm năm',
    descriptionVi:
      'Cây cầu gỗ có mái che biểu tượng của phố cổ, nối đôi bờ thương cảng rực rỡ ánh đèn lồng.',
    position: getGroundedPos(115, 110),
    radius: 24,
    waystonePos: getGroundedPos(94, 115),
    accentColor: '#fb7185',
  },
  {
    id: 'thuong_cang_hoi_an',
    region: 'central',
    nameVi: 'Thương Cảng Hội An',
    subtitleVi: 'Phố đèn lồng & bến giao thương sầm uất',
    descriptionVi:
      'Khu phố cổ tường vàng mái ngói rực sáng đèn lồng, nơi hội tụ lụa là, trầm hương và thương nhân muôn phương.',
    position: getGroundedPos(205, 120),
    radius: 32,
    waystonePos: getGroundedPos(195, 128),
    accentColor: '#f59e0b',
  },
  {
    id: 'quan_tro_dem_mua',
    region: 'central',
    nameVi: 'Quán Trọ Đêm Mưa',
    subtitleVi: 'Bếp lửa ấm áp & chốn trú mưa lữ khách',
    descriptionVi:
      'Quán trọ ven đường thiên lý luôn đỏ lửa bếp than, thơm mùi cá kho tộ và rộn tiếng gieo bầu cua mỗi đêm mưa.',
    position: getGroundedPos(-25, 155),
    radius: 28,
    waystonePos: getGroundedPos(-16, 162),
    accentColor: '#fb923c',
  },
  {
    id: 'deo_may_hai_van',
    region: 'mountain',
    nameVi: 'Đèo Mây Hải Vân',
    subtitleVi: 'Thiên hạ đệ nhất hùng quan giữa mây trời',
    descriptionVi:
      'Con đèo cao quanh co vắt qua sườn núi mây phủ, nhìn xuống đồng bằng và vịnh biển xanh ngút ngàn phía Nam.',
    position: getGroundedPos(-230, 145),
    radius: 32,
    waystonePos: getGroundedPos(-220, 152),
    accentColor: '#60a5fa',
  },
  {
    id: 'thap_co_cham_pa',
    region: 'central',
    nameVi: 'Tháp Cổ Chăm Pa',
    subtitleVi: 'Tháp gạch đỏ rêu phong & cổ vật Chăm',
    descriptionVi:
      'Ngọn tháp gạch nung đỏ thẫm chạm khắc tinh xảo, ẩn chứa bệ thờ cổ vật linh thiêng giữa gian điện sâu.',
    position: getGroundedPos(250, 220),
    radius: 30,
    waystonePos: getGroundedPos(240, 228),
    accentColor: '#ea580c',
  },

  // ---- Miền Nam & Duyên Hải (4) ----
  {
    id: 'cho_noi_mien_tay',
    region: 'south',
    nameVi: 'Chợ Nổi Miền Tây',
    subtitleVi: 'Ghe xuồng tấp nập & hương trái cây sông nước',
    descriptionVi:
      'Bến chợ nổi rộn ràng trên khúc sông rộng phương Nam, nơi ghe hàng đầy ắp hoa quả, mắm ngon và tiếng đờn ca tài tử.',
    position: getGroundedPos(75, 290),
    radius: 32,
    waystonePos: getGroundedPos(84, 282),
    accentColor: '#22c55e',
  },
  {
    id: 'lang_nha_la',
    region: 'south',
    nameVi: 'Làng Nhà Lá',
    subtitleVi: 'Xóm dừa nước mát rượi miền Tây Nam Bộ',
    descriptionVi:
      'Những nếp nhà lá dừa mộc mạc nép dưới rặng dừa nghiêng bóng, thơm nồng chè hạt sen và gió sông hiền hòa.',
    position: getGroundedPos(-95, 285),
    radius: 30,
    waystonePos: getGroundedPos(-86, 294),
    accentColor: '#84cc16',
  },
  {
    id: 'tram_dich_nam_bo',
    region: 'south',
    nameVi: 'Trạm Dịch Nam Bộ',
    subtitleVi: 'Trạm chuyển thư thiên lý & bến xe bò',
    descriptionVi:
      'Trạm dịch cổ cuối tuyến thiên lý nơi ngựa trạm nghỉ chân, nhận thư công văn và trao đổi đặc sản ba miền.',
    position: getGroundedPos(-180, 325),
    radius: 28,
    waystonePos: getGroundedPos(-170, 318),
    accentColor: '#eab308',
  },
  {
    id: 'vinh_bien_ngoc',
    region: 'south',
    nameVi: 'Vịnh Biển Ngọc',
    subtitleVi: 'Bãi cát trắng & bến thuyền buồm ra khơi',
    descriptionVi:
      'Vịnh biển xanh biếc mở ra chân trời phương Nam, nơi cầu tàu gỗ đón những cánh buồm no gió vượt sóng.',
    position: getGroundedPos(40, 425),
    radius: 36,
    waystonePos: getGroundedPos(40, 389),
    accentColor: '#06b6d4',
  },
];

export function getLandmarkById(id: LandmarkId): LandmarkDef {
  const found = LANDMARKS.find((l) => l.id === id);
  if (!found) {
    return LANDMARKS[0];
  }
  return found;
}

export function getNearestLandmark(
  x: number,
  z: number,
): { landmark: LandmarkDef; distance: number } {
  let best = LANDMARKS[0];
  let bestDist = Infinity;
  for (let i = 0; i < LANDMARKS.length; i++) {
    const lm = LANDMARKS[i];
    const d = Math.hypot(x - lm.position.x, z - lm.position.z);
    if (d < bestDist) {
      bestDist = d;
      best = lm;
    }
  }
  return { landmark: best, distance: bestDist };
}

// ---------------------------------------------------------------------------
// Key Interactive World Positions across all 24 Landmarks
// ---------------------------------------------------------------------------

export const WHARF_LANTERN_POSITIONS: ReadonlyArray<{
  id: string;
  labelVi: string;
  position: Vec3;
}> = [
  { id: 'lantern_wharf_1', labelVi: 'Đèn lồng đầu bến', position: getGroundedPos(106.5, -313.4) },
  { id: 'lantern_wharf_2', labelVi: 'Đèn lồng giữa cầu gỗ', position: getGroundedPos(97.0, -313.8) },
  { id: 'lantern_wharf_3', labelVi: 'Đèn lồng mũi bến', position: getGroundedPos(88.0, -314.2) },
  { id: 'lantern_wharf_4', labelVi: 'Đèn lồng bến thuyền', position: getGroundedPos(111.5, -319.5) },
];

export const BELL_POSITION: Vec3 = getGroundedPos(200, -98);

export const INCENSE_POSITION: Vec3 = getGroundedPos(190, -110.8);

export const BEACON_POSITION: Vec3 = getGroundedPos(-65, -45);

export const DRUM_POSITION: Vec3 = getGroundedPos(150, -190);

export const WISHING_STONE_POSITION: Vec3 = getGroundedPos(-282, -163);

export const POEM_STELE_POSITION: Vec3 = getGroundedPos(-191, -12);

export const WELL_POSITION: Vec3 = getGroundedPos(-6, -248);

/** Ancient Cham relic pedestal inside interior_cham_tower (Tháp Cổ Chăm Pa). */
export const RELIC_POSITION: Vec3 = getGroundedPos(250, 209.4);

/** Ông Địa altar shrine inside interior_mieu_co (Miếu Cổ Sương Mù). */
export const ONG_DIA_SHRINE_POS: Vec3 = getGroundedPos(-255, -289.8);

/** 24 scenic sketch vantage points — one at every landmark. */
export const SKETCH_SPOTS: ReadonlyArray<{
  id: string;
  landmarkId: LandmarkId;
  labelVi: string;
  position: Vec3;
}> = LANDMARKS.map((lm, idx) => {
  // Deterministic offset outside doorway/colliders, keeping bridges & coastal pier on their walkable deck
  if (lm.id === 'cau_da_reu') {
    return {
      id: `sketch_${lm.id}`,
      landmarkId: lm.id,
      labelVi: `Ký họa ${lm.nameVi}`,
      position: getGroundedPos(43.5, -251.5),
    };
  }
  if (lm.id === 'chua_cau_hoi_an') {
    return {
      id: `sketch_${lm.id}`,
      landmarkId: lm.id,
      labelVi: `Ký họa ${lm.nameVi}`,
      position: getGroundedPos(95.5, 113.5),
    };
  }
  if (lm.id === 'vinh_bien_ngoc') {
    return {
      id: `sketch_${lm.id}`,
      landmarkId: lm.id,
      labelVi: `Ký họa ${lm.nameVi}`,
      position: getGroundedPos(40, 418),
    };
  }
  const angle = (idx * 1.15) % (Math.PI * 2);
  const ox = Math.cos(angle) * 7.5;
  const oz = Math.sin(angle) * 7.5;
  // Keep sketch spots strictly south/front of interior buildings so they never sit on walls
  const sx = lm.position.x + ox;
  const sz = lm.position.z + Math.abs(oz) * 0.45 + 3.5;
  return {
    id: `sketch_${lm.id}`,
    landmarkId: lm.id,
    labelVi: `Ký họa ${lm.nameVi}`,
    position: getGroundedPos(sx, sz),
  };
});

/** 3 Xin Xăm fortune-telling altars (Đình Làng Cổ, Chùa Cổ Đỉnh Mây, Miếu Cổ Sương Mù). */
export const FORTUNE_POSITIONS: ReadonlyArray<{
  id: string;
  landmarkId: LandmarkId;
  labelVi: string;
  position: Vec3;
}> = [
  {
    id: 'fortune_dinh_lang',
    landmarkId: 'dinh_lang_co',
    labelVi: 'Ống Xăm Đình Làng Cổ',
    position: getGroundedPos(-55, -275.4),
  },
  {
    id: 'fortune_chua_co',
    landmarkId: 'chua_co_dinh_may',
    labelVi: 'Ống Xăm Chùa Cổ Đỉnh Mây',
    position: getGroundedPos(183, -98),
  },
  {
    id: 'fortune_mieu_co',
    landmarkId: 'mieu_co_suong_mu',
    labelVi: 'Ống Xăm Miếu Cổ Ông Địa',
    position: getGroundedPos(-253.0, -288.2),
  },
];

/** 4 Cooking hearths (Quán Trọ Đêm Mưa, Quán Trà Bác Năm, Chợ Nổi dock, Làng Nhà Lá). */
export const COOK_POSITIONS: ReadonlyArray<{
  id: string;
  landmarkId: LandmarkId;
  labelVi: string;
  position: Vec3;
}> = [
  {
    id: 'cook_quan_tro',
    landmarkId: 'quan_tro_dem_mua',
    labelVi: 'Bếp Lửa Quán Trọ Đêm Mưa',
    position: getGroundedPos(-28.4, 144.4),
  },
  {
    id: 'cook_lang_an_yen',
    landmarkId: 'lang_an_yen',
    labelVi: 'Bếp Trà Quán Bác Năm',
    position: getGroundedPos(18.2, -249.4),
  },
  {
    id: 'cook_cho_noi',
    landmarkId: 'cho_noi_mien_tay',
    labelVi: 'Bếp Ghe Bến Chợ Nổi',
    position: getGroundedPos(66, 286),
  },
  {
    id: 'cook_lang_nha_la',
    landmarkId: 'lang_nha_la',
    labelVi: 'Bếp Lá Làng Nhà Lá',
    position: getGroundedPos(-90, 279),
  },
];

/** 5 Regional Trade Stalls across North, Central, and South. */
export const TRADE_POSITIONS: ReadonlyArray<{
  id: string;
  landmarkId: LandmarkId;
  labelVi: string;
  region: RegionZone;
  position: Vec3;
}> = [
  {
    id: 'trade_cho_phien',
    landmarkId: 'cho_phien',
    labelVi: 'Sạp Thương Mại Chợ Phiên',
    region: 'north',
    position: getGroundedPos(155, -184),
  },
  {
    id: 'trade_lang_gom',
    landmarkId: 'lang_gom_bat_trang',
    labelVi: 'Phiên Gốm Bát Tràng',
    region: 'north',
    position: getGroundedPos(236, -246),
  },
  {
    id: 'trade_hoi_an',
    landmarkId: 'thuong_cang_hoi_an',
    labelVi: 'Thương Quán Phố Cổ Hội An',
    region: 'central',
    position: getGroundedPos(202, 114),
  },
  {
    id: 'trade_cho_noi',
    landmarkId: 'cho_noi_mien_tay',
    labelVi: 'Sạp Ghe Chợ Nổi Miền Tây',
    region: 'south',
    position: getGroundedPos(72, 294),
  },
  {
    id: 'trade_tram_dich',
    landmarkId: 'tram_dich_nam_bo',
    labelVi: 'Kho Thương Mại Trạm Dịch',
    region: 'south',
    position: getGroundedPos(-176, 321),
  },
];

/** 6 Folk Minigame Spots (Bầu Cua dice, Đánh Đu swing, Thả Hoa Đăng lantern). */
export const MINIGAME_POSITIONS: ReadonlyArray<{
  id: string;
  kind: 'dice' | 'swing' | 'lantern';
  landmarkId: LandmarkId;
  labelVi: string;
  position: Vec3;
}> = [
  {
    id: 'minigame_dice_inn',
    kind: 'dice',
    landmarkId: 'quan_tro_dem_mua',
    labelVi: 'Bàn Bầu Cua Quán Trọ',
    position: getGroundedPos(-21.6, 146.5),
  },
  {
    id: 'minigame_dice_village',
    kind: 'dice',
    landmarkId: 'lang_an_yen',
    labelVi: 'Sới Bầu Cua Sân Làng',
    position: getGroundedPos(7, -234),
  },
  {
    id: 'minigame_swing_dinh',
    kind: 'swing',
    landmarkId: 'dinh_lang_co',
    labelVi: 'Cây Đu Sân Đình',
    position: getGroundedPos(-44, -261),
  },
  {
    id: 'minigame_lantern_wharf',
    kind: 'lantern',
    landmarkId: 'ben_do_chieu',
    labelVi: 'Thả Hoa Đăng Bến Đò Chiều',
    position: getGroundedPos(94, -315.4),
  },
  {
    id: 'minigame_lantern_huong',
    kind: 'lantern',
    landmarkId: 'song_huong_ben_thuyen',
    labelVi: 'Thả Hoa Đăng Sông Hương',
    position: getGroundedPos(68, 85),
  },
  {
    id: 'minigame_lantern_hoi_an',
    kind: 'lantern',
    landmarkId: 'thuong_cang_hoi_an',
    labelVi: 'Thả Hoa Đăng Phố Cổ Hội An',
    position: getGroundedPos(192, 117),
  },
];

/** Boat & Sailboat launch docks across rivers and southern coastal bay. */
export const DOCK_POSITIONS: ReadonlyArray<{
  id: string;
  landmarkId: LandmarkId;
  labelVi: string;
  position: Vec3;
  boatSpawnPos: Vec3;
  allowedModes: ReadonlyArray<'sampan' | 'sailboat'>;
}> = [
  {
    id: 'dock_ben_do_chieu',
    landmarkId: 'ben_do_chieu',
    labelVi: 'Bến Thuyền Tam Bản Bến Đò Chiều',
    position: getGroundedPos(90, -315.8),
    boatSpawnPos: { x: 80, y: WATER_LEVEL, z: -315 },
    allowedModes: ['sampan'],
  },
  {
    id: 'dock_song_huong',
    landmarkId: 'song_huong_ben_thuyen',
    labelVi: 'Bến Thuyền Sông Hương',
    position: getGroundedPos(73, 85),
    boatSpawnPos: { x: 82, y: WATER_LEVEL, z: 85 },
    allowedModes: ['sampan'],
  },
  {
    id: 'dock_cho_noi',
    landmarkId: 'cho_noi_mien_tay',
    labelVi: 'Bến Ghe Chợ Nổi Miền Tây',
    position: getGroundedPos(63, 290),
    boatSpawnPos: { x: 42, y: WATER_LEVEL, z: 290 },
    allowedModes: ['sampan', 'sailboat'],
  },
  {
    id: 'dock_vinh_bien_ngoc',
    landmarkId: 'vinh_bien_ngoc',
    labelVi: 'Cầu Tàu Thuyền Buồm Vịnh Biển Ngọc',
    position: getGroundedPos(40, 431),
    boatSpawnPos: { x: 40, y: WATER_LEVEL, z: 444 },
    allowedModes: ['sampan', 'sailboat'],
  },
];

// ---------------------------------------------------------------------------
// Expansion 3.5: Thổi Hồn Grounded World Points
// (Fishing Spots, Folk Performance Stages, Rain Shelters, Night Homes,
//  Mysterious Market Merchant Spot, Firefly Hidden Shrine Trail Targets)
// ---------------------------------------------------------------------------

/** 6 scenic fishing spots along rivers, wharves, Chợ Nổi & Vịnh Biển Ngọc. */
export const FISHING_SPOTS: readonly FishingSpotDef[] = [
  {
    id: 'fish_ben_do_chieu',
    landmarkId: 'ben_do_chieu',
    labelVi: 'Mũi Cầu Gỗ Bến Đò Chiều',
    position: getGroundedPos(87.2, -316.8),
    waterTargetPos: { x: 78, y: WATER_LEVEL, z: -316 },
    facingYaw: -Math.PI * 0.5,
    region: 'north',
  },
  {
    id: 'fish_cau_da_reu',
    landmarkId: 'cau_da_reu',
    labelVi: 'Bờ Sông Nam Cầu Đá Rêu',
    position: getGroundedPos(48, -242),
    waterTargetPos: { x: 66, y: WATER_LEVEL, z: -242 },
    facingYaw: Math.PI * 0.5,
    region: 'north',
  },
  {
    id: 'fish_cho_phien',
    landmarkId: 'cho_phien',
    labelVi: 'Bãi Câu Ven Sông Chợ Phiên',
    position: getGroundedPos(114, -190),
    waterTargetPos: { x: 96, y: WATER_LEVEL, z: -190 },
    facingYaw: -Math.PI * 0.5,
    region: 'north',
  },
  {
    id: 'fish_song_huong',
    landmarkId: 'song_huong_ben_thuyen',
    labelVi: 'Bến Câu Sông Hương',
    position: getGroundedPos(75.2, 86.4),
    waterTargetPos: { x: 84, y: WATER_LEVEL, z: 86 },
    facingYaw: Math.PI * 0.5,
    region: 'central',
  },
  {
    id: 'fish_cho_noi',
    landmarkId: 'cho_noi_mien_tay',
    labelVi: 'Bờ Kè Câu Cá Chợ Nổi',
    position: getGroundedPos(61, 296),
    waterTargetPos: { x: 40, y: WATER_LEVEL, z: 296 },
    facingYaw: -Math.PI * 0.5,
    region: 'south',
  },
  {
    id: 'fish_vinh_bien_ngoc',
    landmarkId: 'vinh_bien_ngoc',
    labelVi: 'Cầu Tàu Câu Biển Vịnh Ngọc',
    position: getGroundedPos(41.8, 427),
    waterTargetPos: { x: 52, y: WATER_LEVEL, z: 427 },
    facingYaw: Math.PI * 0.5,
    region: 'south',
  },
];

/** 3 cultural folk performance stages across North, Central & South. */
export const PERFORMANCE_STAGES: readonly PerformanceStageDef[] = [
  {
    id: 'stage_nha_ruong_dan_nguyet',
    landmarkId: 'nha_ruong_co',
    labelVi: 'Chiếu Đàn Nguyệt Nhà Rường',
    instrumentVi: 'Đàn Nguyệt Cố Đô',
    musicStyle: 'dan_nguyet_hue',
    position: getGroundedPos(-101, 71),
    facingYaw: 0.35,
    region: 'central',
  },
  {
    id: 'stage_cho_noi_don_ca',
    landmarkId: 'cho_noi_mien_tay',
    labelVi: 'Ghe Đờn Ca Tài Tử Chợ Nổi',
    instrumentVi: 'Đờn Ca Tài Tử',
    musicStyle: 'don_ca_nam',
    position: getGroundedPos(80, 292),
    facingYaw: -0.6,
    region: 'south',
  },
  {
    id: 'stage_dinh_lang_hat_cheo',
    landmarkId: 'dinh_lang_co',
    labelVi: 'Chiếu Hát Chèo Sân Đình',
    instrumentVi: 'Hát Chèo Bắc Bộ',
    musicStyle: 'dan_tranh_bac',
    position: getGroundedPos(-55, -260),
    facingYaw: 0,
    region: 'north',
  },
];

/** 24 sheltered eave/interior spots (one for EVERY landmark) for NPC rain/flood refuge. */
export const SHELTER_POINTS: readonly ShelterPointDef[] = [
  // Miền Bắc (12)
  {
    id: 'shelter_lang_an_yen',
    landmarkId: 'lang_an_yen',
    region: 'north',
    labelVi: 'Quán Trà Bác Năm',
    position: getGroundedPos(16.0, -247.2),
    interiorId: 'interior_tea_house',
  },
  {
    id: 'shelter_dinh_lang_co',
    landmarkId: 'dinh_lang_co',
    region: 'north',
    labelVi: 'Gian Giữa Đình Làng Cổ',
    position: getGroundedPos(-55.0, -273.0),
    interiorId: 'interior_dinh_lang',
  },
  {
    id: 'shelter_cau_da_reu',
    landmarkId: 'cau_da_reu',
    region: 'north',
    labelVi: 'Mái Hiên Đầu Cầu Đá Rêu',
    position: getGroundedPos(41.0, -252.5),
  },
  {
    id: 'shelter_ben_do_chieu',
    landmarkId: 'ben_do_chieu',
    region: 'north',
    labelVi: 'Hiên Lều Bến Đò Chiều',
    position: getGroundedPos(119.5, -318.0),
  },
  {
    id: 'shelter_cho_phien',
    landmarkId: 'cho_phien',
    region: 'north',
    labelVi: 'Mái Sạp Chợ Phiên',
    position: getGroundedPos(155.5, -199.0),
  },
  {
    id: 'shelter_doi_lua_vang',
    landmarkId: 'doi_lua_vang',
    region: 'north',
    labelVi: 'Hiên Chòi Canh Lúa',
    position: getGroundedPos(-147.0, -179.5),
  },
  {
    id: 'shelter_rung_truc_suong',
    landmarkId: 'rung_truc_suong',
    region: 'north',
    labelVi: 'Mái Am Trúc Cổ',
    position: getGroundedPos(-187.5, -310.0),
  },
  {
    id: 'shelter_mieu_co_suong_mu',
    landmarkId: 'mieu_co_suong_mu',
    region: 'north',
    labelVi: 'Gian Thờ Miếu Cổ Sương Mù',
    position: getGroundedPos(-254.5, -287.2),
    interiorId: 'interior_mieu_co',
  },
  {
    id: 'shelter_thac_bac',
    landmarkId: 'thac_bac',
    region: 'mountain',
    labelVi: 'Hốc Đá Trú Mưa Thác Bạc',
    position: getGroundedPos(-276.0, -174.0),
  },
  {
    id: 'shelter_chua_co_dinh_may',
    landmarkId: 'chua_co_dinh_may',
    region: 'mountain',
    labelVi: 'Chính Điện Chùa Cổ Đỉnh Mây',
    position: getGroundedPos(190.0, -108.0),
    interiorId: 'interior_temple_hall',
  },
  {
    id: 'shelter_dai_vong_co',
    landmarkId: 'dai_vong_co',
    region: 'mountain',
    labelVi: 'Hành Lang Đá Đài Vọng Cổ',
    position: getGroundedPos(-68.0, -49.0),
  },
  {
    id: 'shelter_lang_gom_bat_trang',
    landmarkId: 'lang_gom_bat_trang',
    region: 'north',
    labelVi: 'Mái Xưởng Lò Gốm Bát Tràng',
    position: getGroundedPos(246.0, -247.5),
  },

  // Miền Trung (8)
  {
    id: 'shelter_vuon_dao',
    landmarkId: 'vuon_dao',
    region: 'central',
    labelVi: 'Thư Các Vườn Đào',
    position: getGroundedPos(-200.0, -22.0),
    interiorId: 'interior_scholar_pavilion',
  },
  {
    id: 'shelter_nha_ruong_co',
    landmarkId: 'nha_ruong_co',
    region: 'central',
    labelVi: 'Nhà Rường Cố Đô',
    position: getGroundedPos(-95.0, 62.0),
    interiorId: 'interior_nha_ruong',
  },
  {
    id: 'shelter_song_huong_ben_thuyen',
    landmarkId: 'song_huong_ben_thuyen',
    region: 'central',
    labelVi: 'Thủy Tạ Bến Thuyền Sông Hương',
    position: getGroundedPos(44.0, 84.0),
  },
  {
    id: 'shelter_chua_cau_hoi_an',
    landmarkId: 'chua_cau_hoi_an',
    region: 'central',
    labelVi: 'Mái Che Chùa Cầu Hội An',
    position: getGroundedPos(115.0, 110.0),
  },
  {
    id: 'shelter_thuong_cang_hoi_an',
    landmarkId: 'thuong_cang_hoi_an',
    region: 'central',
    labelVi: 'Hiên Phố Cổ Hội An',
    position: getGroundedPos(208.5, 112.0),
  },
  {
    id: 'shelter_quan_tro_dem_mua',
    landmarkId: 'quan_tro_dem_mua',
    region: 'central',
    labelVi: 'Quán Trọ Đêm Mưa',
    position: getGroundedPos(-25.0, 147.0),
    interiorId: 'interior_inn',
  },
  {
    id: 'shelter_deo_may_hai_van',
    landmarkId: 'deo_may_hai_van',
    region: 'mountain',
    labelVi: 'Vòm Cổng Hải Vân Quan',
    position: getGroundedPos(-234.0, 142.0),
  },
  {
    id: 'shelter_thap_co_cham_pa',
    landmarkId: 'thap_co_cham_pa',
    region: 'central',
    labelVi: 'Điện Trong Tháp Cổ Chăm Pa',
    position: getGroundedPos(250.0, 212.5),
    interiorId: 'interior_cham_tower',
  },

  // Miền Nam & Duyên Hải (4)
  {
    id: 'shelter_cho_noi_mien_tay',
    landmarkId: 'cho_noi_mien_tay',
    region: 'south',
    labelVi: 'Mái Lá Bến Chợ Nổi',
    position: getGroundedPos(79.0, 286.0),
  },
  {
    id: 'shelter_lang_nha_la',
    landmarkId: 'lang_nha_la',
    region: 'south',
    labelVi: 'Hiên Nhà Lá Phương Nam',
    position: getGroundedPos(-101.5, 278.5),
  },
  {
    id: 'shelter_tram_dich_nam_bo',
    landmarkId: 'tram_dich_nam_bo',
    region: 'south',
    labelVi: 'Hiên Trạm Dịch Nam Bộ',
    position: getGroundedPos(-186.5, 328.5),
  },
  {
    id: 'shelter_vinh_bien_ngoc',
    landmarkId: 'vinh_bien_ngoc',
    region: 'south',
    labelVi: 'Chòi Neo Thuyền Vịnh Biển Ngọc',
    position: getGroundedPos(40.0, 392.0),
  },
];

/** Per-landmark quiet resting/home spots for NPCs between 22:00 and 05:00. */
export const NIGHT_HOME_POINTS: readonly ShelterPointDef[] = [
  // Miền Bắc (12)
  {
    id: 'night_lang_an_yen',
    landmarkId: 'lang_an_yen',
    region: 'north',
    labelVi: 'Hiên Nhà Cổ Làng An Yên',
    position: getGroundedPos(-14.0, -246.0),
  },
  {
    id: 'night_dinh_lang_co',
    landmarkId: 'dinh_lang_co',
    region: 'north',
    labelVi: 'Gian Đông Đình Làng Cổ',
    position: getGroundedPos(-52.2, -273.2),
    interiorId: 'interior_dinh_lang',
  },
  {
    id: 'night_cau_da_reu',
    landmarkId: 'cau_da_reu',
    region: 'north',
    labelVi: 'Trạm Nghỉ Đầu Cầu Đá Rêu',
    position: getGroundedPos(39.5, -257.5),
  },
  {
    id: 'night_ben_do_chieu',
    landmarkId: 'ben_do_chieu',
    region: 'north',
    labelVi: 'Lều Nghỉ Bến Đò Chiều',
    position: getGroundedPos(119.0, -315.5),
  },
  {
    id: 'night_cho_phien',
    landmarkId: 'cho_phien',
    region: 'north',
    labelVi: 'Góc Nghỉ Phố Chợ Phiên',
    position: getGroundedPos(147.0, -198.5),
  },
  {
    id: 'night_doi_lua_vang',
    landmarkId: 'doi_lua_vang',
    region: 'north',
    labelVi: 'Chòi Nghỉ Đồi Lúa Vàng',
    position: getGroundedPos(-146.5, -182.5),
  },
  {
    id: 'night_rung_truc_suong',
    landmarkId: 'rung_truc_suong',
    region: 'north',
    labelVi: 'Am Nghỉ Rừng Trúc Sương',
    position: getGroundedPos(-186.5, -307.0),
  },
  {
    id: 'night_mieu_co_suong_mu',
    landmarkId: 'mieu_co_suong_mu',
    region: 'north',
    labelVi: 'Án Nghỉ Miếu Cổ Sương Mù',
    position: getGroundedPos(-253.2, -286.8),
    interiorId: 'interior_mieu_co',
  },
  {
    id: 'night_thac_bac',
    landmarkId: 'thac_bac',
    region: 'mountain',
    labelVi: 'Lều Nghỉ Bên Thác Bạc',
    position: getGroundedPos(-274.0, -172.0),
  },
  {
    id: 'night_chua_co_dinh_may',
    landmarkId: 'chua_co_dinh_may',
    region: 'mountain',
    labelVi: 'Thiền Đường Chùa Cổ Đỉnh Mây',
    position: getGroundedPos(188.5, -106.8),
    interiorId: 'interior_temple_hall',
  },
  {
    id: 'night_dai_vong_co',
    landmarkId: 'dai_vong_co',
    region: 'mountain',
    labelVi: 'Bậc Nghỉ Đài Vọng Cổ',
    position: getGroundedPos(-62.0, -51.0),
  },
  {
    id: 'night_lang_gom_bat_trang',
    landmarkId: 'lang_gom_bat_trang',
    region: 'north',
    labelVi: 'Nhà Thợ Gốm Bát Tràng',
    position: getGroundedPos(245.5, -251.5),
  },

  // Miền Trung (8)
  {
    id: 'night_vuon_dao',
    landmarkId: 'vuon_dao',
    region: 'central',
    labelVi: 'Gác Nghỉ Thư Các Vườn Đào',
    position: getGroundedPos(-198.2, -22.0),
    interiorId: 'interior_scholar_pavilion',
  },
  {
    id: 'night_nha_ruong_co',
    landmarkId: 'nha_ruong_co',
    region: 'central',
    labelVi: 'Gian Nghỉ Nhà Rường Cố Đô',
    position: getGroundedPos(-92.8, 62.0),
    interiorId: 'interior_nha_ruong',
  },
  {
    id: 'night_song_huong_ben_thuyen',
    landmarkId: 'song_huong_ben_thuyen',
    region: 'central',
    labelVi: 'Hiên Nghỉ Bờ Sông Hương',
    position: getGroundedPos(44.0, 88.5),
  },
  {
    id: 'night_chua_cau_hoi_an',
    landmarkId: 'chua_cau_hoi_an',
    region: 'central',
    labelVi: 'Nhà Cổ Đầu Chùa Cầu',
    position: getGroundedPos(95.0, 108.0),
  },
  {
    id: 'night_thuong_cang_hoi_an',
    landmarkId: 'thuong_cang_hoi_an',
    region: 'central',
    labelVi: 'Thương Xá Phố Cổ Hội An',
    position: getGroundedPos(208.5, 129.0),
  },
  {
    id: 'night_quan_tro_dem_mua',
    landmarkId: 'quan_tro_dem_mua',
    region: 'central',
    labelVi: 'Gian Ấm Quán Trọ Đêm Mưa',
    position: getGroundedPos(-22.5, 148.0),
    interiorId: 'interior_inn',
  },
  {
    id: 'night_deo_may_hai_van',
    landmarkId: 'deo_may_hai_van',
    region: 'mountain',
    labelVi: 'Trạm Canh Đèo Mây Hải Vân',
    position: getGroundedPos(-232.0, 148.0),
  },
  {
    id: 'night_thap_co_cham_pa',
    landmarkId: 'thap_co_cham_pa',
    region: 'central',
    labelVi: 'Hành Lang Trong Tháp Cổ Chăm Pa',
    position: getGroundedPos(252.0, 212.5),
    interiorId: 'interior_cham_tower',
  },

  // Miền Nam & Duyên Hải (4)
  {
    id: 'night_cho_noi_mien_tay',
    landmarkId: 'cho_noi_mien_tay',
    region: 'south',
    labelVi: 'Chòi Bờ Bến Chợ Nổi',
    position: getGroundedPos(81.0, 288.0),
  },
  {
    id: 'night_lang_nha_la',
    landmarkId: 'lang_nha_la',
    region: 'south',
    labelVi: 'Chòi Dừa Làng Nhà Lá',
    position: getGroundedPos(-87.5, 293.0),
  },
  {
    id: 'night_tram_dich_nam_bo',
    landmarkId: 'tram_dich_nam_bo',
    region: 'south',
    labelVi: 'Nhà Trạm Dịch Nam Bộ',
    position: getGroundedPos(-185.0, 324.0),
  },
  {
    id: 'night_vinh_bien_ngoc',
    landmarkId: 'vinh_bien_ngoc',
    region: 'south',
    labelVi: 'Lều Chài Vịnh Biển Ngọc',
    position: getGroundedPos(68.0, 374.0),
  },
];

export function getShelterForLandmark(landmarkId: LandmarkId): ShelterPointDef {
  return (
    SHELTER_POINTS.find((s) => s.landmarkId === landmarkId) ?? SHELTER_POINTS[0]
  );
}

export function getNightHomeForLandmark(landmarkId: LandmarkId): ShelterPointDef {
  return (
    NIGHT_HOME_POINTS.find((s) => s.landmarkId === landmarkId) ?? NIGHT_HOME_POINTS[0]
  );
}

/** Spot at Chợ Phiên where the mysterious rare-goods merchant appears on Market Days / Rằm. */
export const MARKET_MERCHANT_POS: Vec3 = getGroundedPos(156, -194);

/** Hidden shrine trail targets for night firefly road events. */
export const HIDDEN_SHRINE_TRAIL_TARGETS: ReadonlyArray<{
  id: string;
  landmarkId: LandmarkId;
  labelVi: string;
  position: Vec3;
}> = [
  {
    id: 'shrine_trail_mieu_co',
    landmarkId: 'mieu_co_suong_mu',
    labelVi: 'Miếu Cổ Sương Mù',
    position: getGroundedPos(-250, -278),
  },
  {
    id: 'shrine_trail_dai_vong_co',
    landmarkId: 'dai_vong_co',
    labelVi: 'Đài Vọng Cổ',
    position: getGroundedPos(-62, -48),
  },
  {
    id: 'shrine_trail_thap_cham',
    landmarkId: 'thap_co_cham_pa',
    labelVi: 'Tháp Cổ Chăm Pa',
    position: getGroundedPos(246, 222),
  },
];

// ---------------------------------------------------------------------------
// 26 Seat Spots (including interior seats across ALL 8 enterable interiors!)
// ---------------------------------------------------------------------------

export const SEAT_SPOTS: readonly SeatSpotDef[] = [
  // ---- 9 Interior Seats across ALL 8 Walk-in Buildings ----
  {
    id: 'seat_temple_cushion_left',
    labelVi: 'Bồ đoàn Tĩnh Tâm (Trái)',
    subLabelVi: 'Tọa thiền trong chính điện Chùa Cổ',
    position: getGroundedPos(187.8, -108.4),
    facingYaw: Math.PI,
    landmarkId: 'chua_co_dinh_may',
    interior: true,
    seatType: 'cushion',
  },
  {
    id: 'seat_temple_cushion_right',
    labelVi: 'Bồ đoàn Tĩnh Tâm (Phải)',
    subLabelVi: 'Tọa thiền trong chính điện Chùa Cổ',
    position: getGroundedPos(192.2, -108.4),
    facingYaw: Math.PI,
    landmarkId: 'chua_co_dinh_may',
    interior: true,
    seatType: 'cushion',
  },
  {
    id: 'seat_pavilion_mat',
    labelVi: 'Chiếu thư pháp Thư Các',
    subLabelVi: 'Ngồi đọc thơ trong gác gỗ cổ',
    position: getGroundedPos(-200, -22.6),
    facingYaw: Math.PI,
    landmarkId: 'vuon_dao',
    interior: true,
    seatType: 'mat',
  },
  {
    id: 'seat_teahouse_mat',
    labelVi: 'Chiếu trà trong Quán Bác Năm',
    subLabelVi: 'Thưởng chén trà sen ấm áp',
    position: getGroundedPos(14.0, -248.2),
    facingYaw: Math.PI * 0.5,
    landmarkId: 'lang_an_yen',
    interior: true,
    seatType: 'mat',
  },
  {
    id: 'seat_dinh_lang_mat',
    labelVi: 'Chiếu hoa gian giữa Đình Làng',
    subLabelVi: 'Ngồi hóng gió dưới mái đình cổ',
    position: getGroundedPos(-58.2, -273.5),
    facingYaw: Math.PI * 0.5,
    landmarkId: 'dinh_lang_co',
    interior: true,
    seatType: 'mat',
  },
  {
    id: 'seat_mieu_co_cushion',
    labelVi: 'Bồ đoàn Miếu Cổ Ông Địa',
    subLabelVi: 'Tịnh tâm giữa làn khói hương sương sớm',
    position: getGroundedPos(-256.8, -287.6),
    facingYaw: Math.PI,
    landmarkId: 'mieu_co_suong_mu',
    interior: true,
    seatType: 'cushion',
  },
  {
    id: 'seat_nha_ruong_mat',
    labelVi: 'Phản gỗ lim Nhà Rường Cố Đô',
    subLabelVi: 'Lắng nghe tiếng đàn nguyệt trầm bổng',
    position: getGroundedPos(-97.8, 61.2),
    facingYaw: Math.PI * 0.5,
    landmarkId: 'nha_ruong_co',
    interior: true,
    seatType: 'mat',
  },
  {
    id: 'seat_inn_hearth_bench',
    labelVi: 'Ghế gỗ bên bếp lửa Quán Trọ',
    subLabelVi: 'Trú mưa nghe tí tách bên bếp than hồng',
    position: getGroundedPos(-27.8, 146.8),
    facingYaw: Math.PI * 0.5,
    landmarkId: 'quan_tro_dem_mua',
    interior: true,
    seatType: 'bench',
  },
  {
    id: 'seat_cham_tower_stone',
    labelVi: 'Bệ đá thiền Tháp Cổ Chăm Pa',
    subLabelVi: 'Chiêm ngưỡng kiến trúc gạch đỏ cổ xưa',
    position: getGroundedPos(247.5, 211.5),
    facingYaw: Math.PI * 0.5,
    landmarkId: 'thap_co_cham_pa',
    interior: true,
    seatType: 'cushion',
  },

  // ---- 17 Scenic Exterior Seats across North, Central, South & Mountains ----
  {
    id: 'seat_village_banyan',
    labelVi: 'Ghế đá gốc đa Làng An Yên',
    subLabelVi: 'Ngồi nghỉ dưới tán đa cổ thụ',
    position: getGroundedPos(9, -233),
    facingYaw: -Math.PI * 0.75,
    landmarkId: 'lang_an_yen',
    seatType: 'bench',
  },
  {
    id: 'seat_dinh_courtyard',
    labelVi: 'Bậc đá sân Đình Làng Cổ',
    subLabelVi: 'Ngắm sân đình rợp cờ hội',
    position: getGroundedPos(-62, -261),
    facingYaw: 0.4,
    landmarkId: 'dinh_lang_co',
    seatType: 'bench',
  },
  {
    id: 'seat_bridge_view',
    labelVi: 'Ghế đá đầu Cầu Đá Rêu',
    subLabelVi: 'Nghe tiếng nước chảy dưới vòm cầu',
    position: getGroundedPos(42, -250.5),
    facingYaw: 1.1,
    landmarkId: 'cau_da_reu',
    seatType: 'bench',
  },
  {
    id: 'seat_wharf_river',
    labelVi: 'Ghế gỗ ngắm sông Bến Đò Chiều',
    subLabelVi: 'Đón gió sông lúc hoàng hôn',
    position: getGroundedPos(112, -310),
    facingYaw: -Math.PI * 0.5,
    landmarkId: 'ben_do_chieu',
    seatType: 'bench',
  },
  {
    id: 'seat_market_river',
    labelVi: 'Ghế gỗ bờ sông Chợ Phiên',
    subLabelVi: 'Ngắm thuyền qua khúc sông chợ',
    position: getGroundedPos(137, -186),
    facingYaw: -Math.PI * 0.5,
    landmarkId: 'cho_phien',
    seatType: 'bench',
  },
  {
    id: 'seat_kiln_yard',
    labelVi: 'Ghế gốm sân Làng Bát Tràng',
    subLabelVi: 'Ngắm người thợ xoay bàn gốm',
    position: getGroundedPos(232, -254),
    facingYaw: 0.8,
    landmarkId: 'lang_gom_bat_trang',
    seatType: 'bench',
  },
  {
    id: 'seat_rice_terrace',
    labelVi: 'Chòi nghỉ Đồi Lúa Vàng',
    subLabelVi: 'Ngắm sóng lúa bậc thang',
    position: getGroundedPos(-132, -180),
    facingYaw: 0.45,
    landmarkId: 'doi_lua_vang',
    seatType: 'bench',
  },
  {
    id: 'seat_bamboo_grove',
    labelVi: 'Ghế trúc Rừng Trúc Sương',
    subLabelVi: 'Lắng nghe tiếng gió luồn rừng trúc',
    position: getGroundedPos(-172, -300),
    facingYaw: 2.2,
    landmarkId: 'rung_truc_suong',
    seatType: 'bench',
  },
  {
    id: 'seat_waterfall_rock',
    labelVi: 'Phiến đá ngắm Thác Bạc',
    subLabelVi: 'Nghe thác đổ rì rầm bên hồ ngọc',
    position: getGroundedPos(-278, -165),
    facingYaw: -1.75,
    landmarkId: 'thac_bac',
    seatType: 'bench',
  },
  {
    id: 'seat_temple_courtyard',
    labelVi: 'Ghế đá sân Chùa Cổ',
    subLabelVi: 'Ngắm mây trôi ngang mái chùa',
    position: getGroundedPos(183, -95),
    facingYaw: -2.2,
    landmarkId: 'chua_co_dinh_may',
    seatType: 'bench',
  },
  {
    id: 'seat_summit_stars',
    labelVi: 'Bậc đá ngắm sao Đài Vọng Cổ',
    subLabelVi: 'Thu trọn non sông Thiên Lý trong tầm mắt',
    position: getGroundedPos(-57, -50),
    facingYaw: -2.6,
    landmarkId: 'dai_vong_co',
    seatType: 'bench',
  },
  {
    id: 'seat_peach_garden',
    labelVi: 'Ghế đá dưới tán hoa đào',
    subLabelVi: 'Ngắm cánh đào bay giữa đồi xuân',
    position: getGroundedPos(-207, -12),
    facingYaw: 0.75,
    landmarkId: 'vuon_dao',
    seatType: 'bench',
  },
  {
    id: 'seat_huong_bank',
    labelVi: 'Ghế đá bờ Sông Hương',
    subLabelVi: 'Ngắm hoa đăng trôi xuôi dòng sông êm',
    position: getGroundedPos(54, 91),
    facingYaw: 1.5,
    landmarkId: 'song_huong_ben_thuyen',
    seatType: 'bench',
  },
  {
    id: 'seat_hoi_an_lantern',
    labelVi: 'Ghế gỗ phố đèn lồng Hội An',
    subLabelVi: 'Ngắm ánh đèn rực rỡ dọc thương cảng',
    position: getGroundedPos(198, 124),
    facingYaw: 0.4,
    landmarkId: 'thuong_cang_hoi_an',
    seatType: 'bench',
  },
  {
    id: 'seat_hai_van_pass',
    labelVi: 'Phiến đá Đèo Mây Hải Vân',
    subLabelVi: 'Đón gió biển từ đỉnh đèo mây phủ',
    position: getGroundedPos(-224, 140),
    facingYaw: 1.9,
    landmarkId: 'deo_may_hai_van',
    seatType: 'bench',
  },
  {
    id: 'seat_nha_la_palm',
    labelVi: 'Chõng tre Làng Nhà Lá',
    subLabelVi: 'Hóng gió mát dưới rặng dừa xanh',
    position: getGroundedPos(-101, 290),
    facingYaw: 0.8,
    landmarkId: 'lang_nha_la',
    seatType: 'bench',
  },
  {
    id: 'seat_coast_pier',
    labelVi: 'Ghế gỗ mũi cầu tàu Vịnh Biển Ngọc',
    subLabelVi: 'Ngắm sóng biển vỗ và cánh buồm xa khơi',
    position: getGroundedPos(40, 421),
    facingYaw: 0,
    landmarkId: 'vinh_bien_ngoc',
    seatType: 'bench',
  },
];

// Backward-compatible alias derived directly from SEAT_SPOTS
export const REST_BENCH_POSITIONS: ReadonlyArray<{
  id: string;
  labelVi: string;
  landmarkId: LandmarkId;
  position: Vec3;
  yaw: number;
}> = SEAT_SPOTS.map((seat) => ({
  id: seat.id,
  labelVi: seat.labelVi,
  landmarkId: seat.landmarkId,
  position: seat.position,
  yaw: seat.facingYaw,
}));

// ---------------------------------------------------------------------------
// 36 Deterministic Grounded Collectibles (9 of each kind across all regions)
// ---------------------------------------------------------------------------

export const COLLECTIBLES: readonly CollectibleDef[] = [
  // ---- 9 Hoa sen (Lotus) ----
  {
    id: 'col_sen_1',
    kind: 'hoa_sen',
    nameVi: 'Đóa Hoa Sen Sớm',
    position: getGroundedPos(42, -244, 0.35),
    landmarkId: 'cau_da_reu',
  },
  {
    id: 'col_sen_2',
    kind: 'hoa_sen',
    nameVi: 'Đóa Hoa Sen Bến Chiều',
    position: getGroundedPos(106, -322, 0.35),
    landmarkId: 'ben_do_chieu',
  },
  {
    id: 'col_sen_3',
    kind: 'hoa_sen',
    nameVi: 'Đóa Hoa Sen Bờ Đông',
    position: getGroundedPos(84, -246, 0.35),
    landmarkId: 'cau_da_reu',
  },
  {
    id: 'col_sen_4',
    kind: 'hoa_sen',
    nameVi: 'Đóa Hoa Sen Bến Chợ',
    position: getGroundedPos(134, -196, 0.35),
    landmarkId: 'cho_phien',
  },
  {
    id: 'col_sen_5',
    kind: 'hoa_sen',
    nameVi: 'Đóa Hoa Sen Hồ Ngọc',
    position: getGroundedPos(-274, -159, 0.35),
    landmarkId: 'thac_bac',
  },
  {
    id: 'col_sen_6',
    kind: 'hoa_sen',
    nameVi: 'Đóa Hoa Sen Sông Hương',
    position: getGroundedPos(55, 76, 0.35),
    landmarkId: 'song_huong_ben_thuyen',
  },
  {
    id: 'col_sen_7',
    kind: 'hoa_sen',
    nameVi: 'Đóa Hoa Sen Phố Hội',
    position: getGroundedPos(186, 108, 0.35),
    landmarkId: 'thuong_cang_hoi_an',
  },
  {
    id: 'col_sen_8',
    kind: 'hoa_sen',
    nameVi: 'Đóa Hoa Sen Chợ Nổi',
    position: getGroundedPos(68, 300, 0.35),
    landmarkId: 'cho_noi_mien_tay',
  },
  {
    id: 'col_sen_9',
    kind: 'hoa_sen',
    nameVi: 'Đóa Hoa Sen Miền Dừa',
    position: getGroundedPos(-84, 278, 0.35),
    landmarkId: 'lang_nha_la',
  },

  // ---- 9 Thảo dược (Herbs) ----
  {
    id: 'col_thao_1',
    kind: 'thao_duoc',
    nameVi: 'Nhánh Trà Shan Tuyết',
    position: getGroundedPos(-170, -312, 0.35),
    landmarkId: 'rung_truc_suong',
  },
  {
    id: 'col_thao_2',
    kind: 'thao_duoc',
    nameVi: 'Lá Bạc Hà Rừng Trúc',
    position: getGroundedPos(-190, -298, 0.35),
    landmarkId: 'rung_truc_suong',
  },
  {
    id: 'col_thao_3',
    kind: 'thao_duoc',
    nameVi: 'Cỏ Mật Đồi Lúa',
    position: getGroundedPos(-150, -195, 0.35),
    landmarkId: 'doi_lua_vang',
  },
  {
    id: 'col_thao_4',
    kind: 'thao_duoc',
    nameVi: 'Hoa Cúc Dại Chân Chùa',
    position: getGroundedPos(176, -88, 0.35),
    landmarkId: 'chua_co_dinh_may',
  },
  {
    id: 'col_thao_5',
    kind: 'thao_duoc',
    nameVi: 'Dương Xỉ Suối Bạc',
    position: getGroundedPos(-270, -180, 0.35),
    landmarkId: 'thac_bac',
  },
  {
    id: 'col_thao_6',
    kind: 'thao_duoc',
    nameVi: 'Nụ Đào Tiên Thảo',
    position: getGroundedPos(-188, -4, 0.35),
    landmarkId: 'vuon_dao',
  },
  {
    id: 'col_thao_7',
    kind: 'thao_duoc',
    nameVi: 'Sâm Rừng Miếu Cổ',
    position: getGroundedPos(-244, -286, 0.35),
    landmarkId: 'mieu_co_suong_mu',
  },
  {
    id: 'col_thao_8',
    kind: 'thao_duoc',
    nameVi: 'Quế Rừng Đèo Hải Vân',
    position: getGroundedPos(-238, 152, 0.35),
    landmarkId: 'deo_may_hai_van',
  },
  {
    id: 'col_thao_9',
    kind: 'thao_duoc',
    nameVi: 'Lá Vối Trạm Dịch',
    position: getGroundedPos(-188, 316, 0.35),
    landmarkId: 'tram_dich_nam_bo',
  },

  // ---- 9 Chuông gió (Wind chimes) ----
  {
    id: 'col_chuong_1',
    kind: 'chuong_gio',
    nameVi: 'Chuông Gió Trúc Xanh',
    position: getGroundedPos(-185, -315, 0.45),
    landmarkId: 'rung_truc_suong',
  },
  {
    id: 'col_chuong_2',
    kind: 'chuong_gio',
    nameVi: 'Chuông Gió Mái Hiên',
    position: getGroundedPos(-12, -252, 0.45),
    landmarkId: 'lang_an_yen',
  },
  {
    id: 'col_chuong_3',
    kind: 'chuong_gio',
    nameVi: 'Chuông Gió Hiên Chùa',
    position: getGroundedPos(199, -90, 0.45),
    landmarkId: 'chua_co_dinh_may',
  },
  {
    id: 'col_chuong_4',
    kind: 'chuong_gio',
    nameVi: 'Chuông Gió Đỉnh Mây',
    position: getGroundedPos(-74, -40, 0.45),
    landmarkId: 'dai_vong_co',
  },
  {
    id: 'col_chuong_5',
    kind: 'chuong_gio',
    nameVi: 'Chuông Gió Gác Đào',
    position: getGroundedPos(-210, -20, 0.45),
    landmarkId: 'vuon_dao',
  },
  {
    id: 'col_chuong_6',
    kind: 'chuong_gio',
    nameVi: 'Chuông Gió Đình Cổ',
    position: getGroundedPos(-66, -269, 0.45),
    landmarkId: 'dinh_lang_co',
  },
  {
    id: 'col_chuong_7',
    kind: 'chuong_gio',
    nameVi: 'Chuông Gió Nhà Rường',
    position: getGroundedPos(-85, 64, 0.45),
    landmarkId: 'nha_ruong_co',
  },
  {
    id: 'col_chuong_8',
    kind: 'chuong_gio',
    nameVi: 'Chuông Gió Quán Trọ',
    position: getGroundedPos(-14, 150, 0.45),
    landmarkId: 'quan_tro_dem_mua',
  },
  {
    id: 'col_chuong_9',
    kind: 'chuong_gio',
    nameVi: 'Chuông Gió Biển Ngọc',
    position: getGroundedPos(74, 372, 0.45),
    landmarkId: 'vinh_bien_ngoc',
  },

  // ---- 9 Gỗ khắc (Carved wood charms) ----
  {
    id: 'col_go_1',
    kind: 'go_khac',
    nameVi: 'Mảnh Gỗ Khắc Cầu Xưa',
    position: getGroundedPos(84, -264, 0.35),
    landmarkId: 'cau_da_reu',
  },
  {
    id: 'col_go_2',
    kind: 'go_khac',
    nameVi: 'Mảnh Gỗ Khắc Mùa Vàng',
    position: getGroundedPos(-132, -173, 0.35),
    landmarkId: 'doi_lua_vang',
  },
  {
    id: 'col_go_3',
    kind: 'go_khac',
    nameVi: 'Mảnh Gỗ Khắc Thiền Tự',
    position: getGroundedPos(202, -110, 0.35),
    landmarkId: 'chua_co_dinh_may',
  },
  {
    id: 'col_go_4',
    kind: 'go_khac',
    nameVi: 'Mảnh Gỗ Khắc Vọng Tinh',
    position: getGroundedPos(-55, -36, 0.35),
    landmarkId: 'dai_vong_co',
  },
  {
    id: 'col_go_5',
    kind: 'go_khac',
    nameVi: 'Mảnh Gỗ Khắc Chợ Cổ',
    position: getGroundedPos(160, -201, 0.35),
    landmarkId: 'cho_phien',
  },
  {
    id: 'col_go_6',
    kind: 'go_khac',
    nameVi: 'Mảnh Gỗ Khắc Lò Gốm',
    position: getGroundedPos(248, -256, 0.35),
    landmarkId: 'lang_gom_bat_trang',
  },
  {
    id: 'col_go_7',
    kind: 'go_khac',
    nameVi: 'Mảnh Gỗ Khắc Chùa Cầu',
    position: getGroundedPos(138, 103, 0.35),
    landmarkId: 'chua_cau_hoi_an',
  },
  {
    id: 'col_go_8',
    kind: 'go_khac',
    nameVi: 'Mảnh Gỗ Khắc Tháp Chăm',
    position: getGroundedPos(258, 224, 0.35),
    landmarkId: 'thap_co_cham_pa',
  },
  {
    id: 'col_go_9',
    kind: 'go_khac',
    nameVi: 'Mảnh Gỗ Khắc Xóm Dừa',
    position: getGroundedPos(-106, 279, 0.35),
    landmarkId: 'lang_nha_la',
  },
];

// ---------------------------------------------------------------------------
// Static Colliders (Circles + Oriented Boxes for ALL 8 Walk-in Buildings,
// 3 Bridges with jumpable 'low_parapet' curbs, Market Stalls, Kilns, Cliff)
// Carefully offset from roads, doorways, seats, waystones, and collectibles!
// ---------------------------------------------------------------------------

export const STATIC_COLLIDERS: readonly WorldCollisionCircle[] = [
  // Làng An Yên (Quán Trà Bác Năm uses walk-in interior BoxColliders below!)
  { id: 'col_village_house_nw', x: -19, z: -252, radius: 3.8, label: 'Nhà cổ Tây Bắc', tag: 'building' },
  { id: 'col_village_house_sw', x: -17, z: -222, radius: 3.8, label: 'Nhà dệt Cô Mây', tag: 'building' },
  { id: 'col_village_house_se', x: 18, z: -226, radius: 3.8, label: 'Nhà thảo dược Bà Tư', tag: 'building' },
  { id: 'col_village_banyan', x: 11, z: -237, radius: 2.0, label: 'Cây đa cổ thụ', tag: 'tree' },
  { id: 'col_village_well', x: -6, z: -248, radius: 1.3, label: 'Giếng đá cổ', tag: 'prop' },

  // Đình Làng Cổ courtyard pillars (main hall uses walk-in BoxColliders!)
  { id: 'col_dinh_banyan', x: -68, z: -257, radius: 2.2, label: 'Cây đa sân đình', tag: 'tree' },

  // Bến Đò Chiều boatman hut
  { id: 'col_wharf_hut', x: 124, z: -319, radius: 3.2, label: 'Lều Chú Ba', tag: 'building' },

  // Làng Gốm Bát Tràng brick kiln
  { id: 'col_bat_trang_kiln', x: 252, z: -246, radius: 3.6, label: 'Lò gốm Bát Tràng', tag: 'building' },

  // Đồi Lúa Vàng wooden granary
  { id: 'col_rice_hut', x: -152, z: -178, radius: 3.0, label: 'Chòi canh lúa', tag: 'building' },

  // Rừng Trúc Sương stone shrine pavilion
  { id: 'col_bamboo_shrine', x: -192, z: -312, radius: 2.8, label: 'Am trúc cổ', tag: 'building' },

  // Chùa Cổ Đỉnh Mây stone stupa (Main Hall uses walk-in BoxColliders!)
  { id: 'col_temple_stupa', x: 175, z: -112, radius: 2.2, label: 'Bảo tháp đá', tag: 'prop' },

  // Đài Vọng Cổ ancient stargazing pillars (ring around summit beacon at (-65, -45))
  { id: 'col_summit_pillar_1', x: -76, z: -48, radius: 1.3, label: 'Trụ đá Vọng Cổ 1', tag: 'prop' },
  { id: 'col_summit_pillar_2', x: -54, z: -43, radius: 1.3, label: 'Trụ đá Vọng Cổ 2', tag: 'prop' },
  { id: 'col_summit_pillar_3', x: -72, z: -34, radius: 1.3, label: 'Trụ đá Vọng Cổ 3', tag: 'prop' },
  { id: 'col_summit_pillar_4', x: -58, z: -32, radius: 1.3, label: 'Trụ đá Vọng Cổ 4', tag: 'prop' },

  // Vườn Đào ancient peach tree & stone stele (Thư Các uses walk-in BoxColliders!)
  { id: 'col_peach_grand_tree', x: -211, z: -8, radius: 2.0, label: 'Cây đào cổ thụ', tag: 'tree' },
  { id: 'col_poem_stele', x: -191, z: -12, radius: 0.9, label: 'Bia thơ cổ', tag: 'prop' },

  // Thác Bạc wishing stone & boulders
  { id: 'col_wishing_stone', x: -282, z: -163, radius: 1.1, label: 'Đá Nguyện Ước', tag: 'prop' },
  { id: 'col_waterfall_boulder_n', x: -287, z: -183, radius: 2.6, label: 'Tảng đá Bắc Thác Bạc', tag: 'rock' },
  { id: 'col_waterfall_boulder_s', x: -287, z: -157, radius: 2.6, label: 'Tảng đá Nam Thác Bạc', tag: 'rock' },

  // Đèo Mây Hải Vân old watch gate pillar
  { id: 'col_hai_van_pillar', x: -239, z: 138, radius: 2.2, label: 'Trụ cổng Hải Vân Quan', tag: 'prop' },

  // Làng Nhà Lá palm huts
  { id: 'col_nha_la_hut_w', x: -107, z: 274, radius: 3.4, label: 'Nhà lá phương Nam', tag: 'building' },
  { id: 'col_nha_la_hut_e', x: -82, z: 296, radius: 3.2, label: 'Chòi dừa nước', tag: 'building' },

  // Trạm Dịch Nam Bộ stable post
  { id: 'col_tram_dich_stable', x: -192, z: 332, radius: 3.5, label: 'Chuồng ngựa Trạm Dịch', tag: 'building' },
];

function buildInteriorWallColliders(spec: InteriorBuildingSpec): BoxCollider[] {
  const cx = spec.center.x;
  const cz = spec.center.z;
  const hw = spec.halfW;
  const hd = spec.halfD;
  const halfT = spec.wallThickness * 0.5;
  const halfDoor = spec.doorWidth * 0.5;
  const out: BoxCollider[] = [];

  // North wall (-Z)
  if (spec.doorSide === 'north') {
    const segHalfW = Math.max(0.25, (hw - halfDoor) * 0.5);
    out.push(
      {
        kind: 'box',
        id: `${spec.id}_wall_nw`,
        x: cx - halfDoor - segHalfW,
        z: cz - hd,
        halfW: segHalfW,
        halfD: halfT,
        yaw: 0,
        tag: 'interior_wall',
      },
      {
        kind: 'box',
        id: `${spec.id}_wall_ne`,
        x: cx + halfDoor + segHalfW,
        z: cz - hd,
        halfW: segHalfW,
        halfD: halfT,
        yaw: 0,
        tag: 'interior_wall',
      },
    );
  } else {
    out.push({
      kind: 'box',
      id: `${spec.id}_wall_n`,
      x: cx,
      z: cz - hd,
      halfW: hw,
      halfD: halfT,
      yaw: 0,
      tag: 'interior_wall',
    });
  }

  // South wall (+Z)
  if (spec.doorSide === 'south') {
    const segHalfW = Math.max(0.25, (hw - halfDoor) * 0.5);
    out.push(
      {
        kind: 'box',
        id: `${spec.id}_wall_sw`,
        x: cx - halfDoor - segHalfW,
        z: cz + hd,
        halfW: segHalfW,
        halfD: halfT,
        yaw: 0,
        tag: 'interior_wall',
      },
      {
        kind: 'box',
        id: `${spec.id}_wall_se`,
        x: cx + halfDoor + segHalfW,
        z: cz + hd,
        halfW: segHalfW,
        halfD: halfT,
        yaw: 0,
        tag: 'interior_wall',
      },
    );
  } else {
    out.push({
      kind: 'box',
      id: `${spec.id}_wall_s`,
      x: cx,
      z: cz + hd,
      halfW: hw,
      halfD: halfT,
      yaw: 0,
      tag: 'interior_wall',
    });
  }

  // West wall (-X)
  if (spec.doorSide === 'west') {
    const segHalfD = Math.max(0.25, (hd - halfDoor) * 0.5);
    out.push(
      {
        kind: 'box',
        id: `${spec.id}_wall_wn`,
        x: cx - hw,
        z: cz - halfDoor - segHalfD,
        halfW: halfT,
        halfD: segHalfD,
        yaw: 0,
        tag: 'interior_wall',
      },
      {
        kind: 'box',
        id: `${spec.id}_wall_ws`,
        x: cx - hw,
        z: cz + halfDoor + segHalfD,
        halfW: halfT,
        halfD: segHalfD,
        yaw: 0,
        tag: 'interior_wall',
      },
    );
  } else {
    out.push({
      kind: 'box',
      id: `${spec.id}_wall_w`,
      x: cx - hw,
      z: cz,
      halfW: halfT,
      halfD: hd,
      yaw: 0,
      tag: 'interior_wall',
    });
  }

  // East wall (+X)
  if (spec.doorSide === 'east') {
    const segHalfD = Math.max(0.25, (hd - halfDoor) * 0.5);
    out.push(
      {
        kind: 'box',
        id: `${spec.id}_wall_en`,
        x: cx + hw,
        z: cz - halfDoor - segHalfD,
        halfW: halfT,
        halfD: segHalfD,
        yaw: 0,
        tag: 'interior_wall',
      },
      {
        kind: 'box',
        id: `${spec.id}_wall_es`,
        x: cx + hw,
        z: cz + halfDoor + segHalfD,
        halfW: halfT,
        halfD: segHalfD,
        yaw: 0,
        tag: 'interior_wall',
      },
    );
  } else {
    out.push({
      kind: 'box',
      id: `${spec.id}_wall_e`,
      x: cx + hw,
      z: cz,
      halfW: halfT,
      halfD: hd,
      yaw: 0,
      tag: 'interior_wall',
    });
  }

  return out;
}

function buildBridgeParapetColliders(): BoxCollider[] {
  const out: BoxCollider[] = [];
  for (let i = 0; i < BRIDGES.length; i++) {
    const b = BRIDGES[i];
    const halfLen = Math.max(2.0, b.length * 0.5 - 0.8);
    const offsetZ = b.width * 0.5 + 0.22;
    const maxY = b.deckBaseY + b.archHeight + 0.85;
    out.push(
      {
        kind: 'box',
        id: `col_${b.id}_parapet_n`,
        x: b.center.x,
        z: b.center.z - offsetZ,
        halfW: halfLen,
        halfD: 0.22,
        yaw: b.yaw,
        tag: 'low_parapet',
        jumpable: true,
        maxY,
      },
      {
        kind: 'box',
        id: `col_${b.id}_parapet_s`,
        x: b.center.x,
        z: b.center.z + offsetZ,
        halfW: halfLen,
        halfD: 0.22,
        yaw: b.yaw,
        tag: 'low_parapet',
        jumpable: true,
        maxY,
      },
    );
  }
  return out;
}

export const STATIC_BOX_COLLIDERS: readonly BoxCollider[] = [
  // All 8 walk-in landmark interior perimeter walls (wide open doorways!)
  ...INTERIOR_BUILDINGS.flatMap((spec) => buildInteriorWallColliders(spec)),

  // Interior altars / desks / hearths tucked neatly against back walls (clear of center & doorway)
  {
    kind: 'box',
    id: 'interior_temple_altar',
    x: TEMPLE_INTERIOR_SPEC.center.x,
    z: TEMPLE_INTERIOR_SPEC.center.z - TEMPLE_INTERIOR_SPEC.halfD + 1.2,
    halfW: 2.6,
    halfD: 0.65,
    yaw: 0,
    tag: 'interior_prop',
  },
  {
    kind: 'box',
    id: 'interior_pavilion_desk',
    x: SCHOLAR_PAVILION_SPEC.center.x,
    z: SCHOLAR_PAVILION_SPEC.center.z - SCHOLAR_PAVILION_SPEC.halfD + 1.1,
    halfW: 1.7,
    halfD: 0.55,
    yaw: 0,
    tag: 'interior_prop',
  },
  {
    kind: 'box',
    id: 'interior_teahouse_counter',
    x: TEA_HOUSE_INTERIOR_SPEC.center.x,
    z: TEA_HOUSE_INTERIOR_SPEC.center.z - TEA_HOUSE_INTERIOR_SPEC.halfD + 1.0,
    halfW: 2.2,
    halfD: 0.55,
    yaw: 0,
    tag: 'interior_prop',
  },
  {
    kind: 'box',
    id: 'interior_dinh_altar',
    x: DINH_LANG_INTERIOR_SPEC.center.x,
    z: DINH_LANG_INTERIOR_SPEC.center.z - DINH_LANG_INTERIOR_SPEC.halfD + 1.2,
    halfW: 2.8,
    halfD: 0.65,
    yaw: 0,
    tag: 'interior_prop',
  },
  {
    kind: 'box',
    id: 'interior_mieu_altar',
    x: MIEU_CO_INTERIOR_SPEC.center.x,
    z: MIEU_CO_INTERIOR_SPEC.center.z - MIEU_CO_INTERIOR_SPEC.halfD + 1.05,
    halfW: 1.8,
    halfD: 0.55,
    yaw: 0,
    tag: 'interior_prop',
  },
  {
    kind: 'box',
    id: 'interior_nha_ruong_altar',
    x: NHA_RUONG_INTERIOR_SPEC.center.x,
    z: NHA_RUONG_INTERIOR_SPEC.center.z - NHA_RUONG_INTERIOR_SPEC.halfD + 1.15,
    halfW: 2.4,
    halfD: 0.6,
    yaw: 0,
    tag: 'interior_prop',
  },
  {
    kind: 'box',
    id: 'interior_inn_counter',
    x: INN_INTERIOR_SPEC.center.x,
    z: INN_INTERIOR_SPEC.center.z - INN_INTERIOR_SPEC.halfD + 1.1,
    halfW: 2.6,
    halfD: 0.6,
    yaw: 0,
    tag: 'interior_prop',
  },
  {
    kind: 'box',
    id: 'interior_cham_pedestal',
    x: CHAM_TOWER_INTERIOR_SPEC.center.x,
    z: CHAM_TOWER_INTERIOR_SPEC.center.z - CHAM_TOWER_INTERIOR_SPEC.halfD + 1.65,
    halfW: 1.0,
    halfD: 0.75,
    yaw: 0,
    tag: 'interior_prop',
  },

  // Chợ Phiên Ven Sông wooden market stalls
  {
    kind: 'box',
    id: 'col_market_stall_ne',
    x: 161,
    z: -197,
    halfW: 2.6,
    halfD: 1.5,
    yaw: -0.3,
    tag: 'building',
  },
  {
    kind: 'box',
    id: 'col_market_stall_se',
    x: 162,
    z: -185,
    halfW: 2.6,
    halfD: 1.5,
    yaw: 0.25,
    tag: 'building',
  },
  {
    kind: 'box',
    id: 'col_market_stall_n',
    x: 147,
    z: -203,
    halfW: 2.8,
    halfD: 1.5,
    yaw: 0.08,
    tag: 'building',
  },
  {
    kind: 'box',
    id: 'col_market_stall_s',
    x: 141,
    z: -178,
    halfW: 2.6,
    halfD: 1.4,
    yaw: 0.12,
    tag: 'building',
  },

  // Thương Cảng Hội An lantern shophouses
  {
    kind: 'box',
    id: 'col_hoi_an_shop_n',
    x: 214,
    z: 109,
    halfW: 3.4,
    halfD: 2.0,
    yaw: 0.08,
    tag: 'building',
  },
  {
    kind: 'box',
    id: 'col_hoi_an_shop_s',
    x: 214,
    z: 132,
    halfW: 3.4,
    halfD: 2.0,
    yaw: -0.06,
    tag: 'building',
  },

  // All 3 bridges' jumpable 'low_parapet' curbs (can be leaped over from EITHER side!)
  ...buildBridgeParapetColliders(),

  // Waterfall cliff face blocker behind plunge pool
  {
    kind: 'box',
    id: 'col_waterfall_cliff',
    x: WATERFALL_SPEC.cliffCenter.x,
    z: WATERFALL_SPEC.cliffCenter.z,
    halfW: 3.5,
    halfD: WATERFALL_SPEC.cliffWidth * 0.5,
    yaw: 0,
    tag: 'cliff',
  },
];

/**
 * Populates a CollisionWorld with all static base colliders (circles + 8 walk-in building walls
 * + 3 jumpable bridge parapets + props).
 */
export function buildStaticBaseColliders(world: CollisionWorld): void {
  for (let i = 0; i < STATIC_COLLIDERS.length; i++) {
    const c = STATIC_COLLIDERS[i];
    world.addCircle(c.id, c.x, c.z, c.radius, c.tag, {
      jumpable: c.jumpable,
      maxY: c.maxY,
    });
  }
  for (let i = 0; i < STATIC_BOX_COLLIDERS.length; i++) {
    world.addCollider(STATIC_BOX_COLLIDERS[i]);
  }
}
