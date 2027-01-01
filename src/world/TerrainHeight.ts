import type {
  BiomeId,
  BoxCollider,
  CollectibleDef,
  LandmarkDef,
  LandmarkId,
  SeatSpotDef,
  SurfaceType,
  Vec3,
  WorldCollisionCircle,
} from '../types';
import type { CollisionWorld } from './CollisionWorld';

export const WORLD_HALF_SIZE = 400;
export const PLAYABLE_HALF_SIZE = 340;
export const WATER_LEVEL = 0.0;

// ---------------------------------------------------------------------------
// Deterministic noise helpers (pure math, zero external dependencies)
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
// Winding River Spline (Đại Thung Lũng)
// Passes directly through cau_da_reu (52, -62), right west of ben_do_chieu (112, -112),
// and curves into a scenic riverside bend west of cho_phien (165, -20).
// ---------------------------------------------------------------------------

interface XZPoint {
  x: number;
  z: number;
}

const RIVER_CONTROL_POINTS: readonly XZPoint[] = [
  { x: 185, z: -410 },
  { x: 156, z: -290 },
  { x: 118, z: -185 },
  { x: 84, z: -112 }, // Tranquil river bay right west of ben_do_chieu (112, -112)
  { x: 54, z: -78 },
  { x: 52, z: -62 }, // Exact center of cau_da_reu (52, -62)
  { x: 55, z: -48 },
  { x: 92, z: -34 },
  { x: 124, z: -18 }, // Scenic bend right west of cho_phien (165, -20)
  { x: 126, z: 16 },
  { x: 100, z: 62 }, // Valley east of village, west of temple highland
  { x: 76, z: 135 }, // West of chua_co_dinh_may (148, 138)
  { x: 72, z: 225 }, // East of dai_vong_co (-25, 225)
  { x: 84, z: 320 },
  { x: 92, z: 410 },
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
  // Narrower ~14.5m under stone bridge cau_da_reu (-62), wider tranquil bay ~22m at ben_do_chieu (-112),
  // gentle market basin ~19m near cho_phien (-20)
  const bridgePinch = Math.exp(-Math.pow((z + 62) / 22, 2));
  const wharfBay = Math.exp(-Math.pow((z + 112) / 30, 2));
  const marketBend = Math.exp(-Math.pow((z + 18) / 28, 2));
  const wave = Math.sin(z * 0.028) * 1.3;
  return 17.0 - bridgePinch * 2.5 + wharfBay * 5.0 + marketBend * 2.0 + wave;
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
  const start = Math.max(0, lo - 45);
  const end = Math.min(samples.length - 2, lo + 45);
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
// Road Spline Network connecting all 10 landmarks cleanly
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
  {
    id: 'road_village_bridge',
    from: 'lang_an_yen',
    to: 'cau_da_reu',
    width: 4.5,
    points: samplePolyline([
      { x: 0, z: 0 },
      { x: 11, z: -24 },
      { x: 24, z: -52 },
      { x: 37, z: -62 },
      { x: 52, z: -62 },
    ]),
  },
  {
    id: 'road_bridge_wharf',
    from: 'cau_da_reu',
    to: 'ben_do_chieu',
    width: 4.2,
    points: samplePolyline([
      { x: 52, z: -62 },
      { x: 67, z: -62 },
      { x: 86, z: -74 },
      { x: 106, z: -94 },
      { x: 112, z: -112 },
    ]),
  },
  {
    id: 'road_bridge_market',
    from: 'cau_da_reu',
    to: 'cho_phien',
    width: 4.4,
    points: samplePolyline([
      { x: 67, z: -62 },
      { x: 98, z: -58 },
      { x: 132, z: -48 },
      { x: 152, z: -34 },
      { x: 165, z: -20 },
    ]),
  },
  {
    id: 'road_market_temple',
    from: 'cho_phien',
    to: 'chua_co_dinh_may',
    width: 4.2,
    points: samplePolyline([
      { x: 165, z: -20 },
      { x: 164, z: 26 },
      { x: 152, z: 76 },
      { x: 129, z: 122 },
      { x: 134, z: 142 },
      { x: 148, z: 140 },
    ]),
  },
  {
    id: 'road_village_bamboo',
    from: 'lang_an_yen',
    to: 'rung_truc_suong',
    width: 4.0,
    points: samplePolyline([
      { x: 0, z: 0 },
      { x: -38, z: -26 },
      { x: -82, z: -62 },
      { x: -118, z: -92 },
      { x: -145, z: -115 },
    ]),
  },
  {
    id: 'road_bamboo_waterfall',
    from: 'rung_truc_suong',
    to: 'thac_bac',
    width: 3.8,
    points: samplePolyline([
      { x: -145, z: -115 },
      { x: -172, z: -86 },
      { x: -196, z: -52 },
      { x: -210, z: -32 },
      { x: -220, z: -18 },
    ]),
  },
  {
    id: 'road_village_rice',
    from: 'lang_an_yen',
    to: 'doi_lua_vang',
    width: 4.2,
    points: samplePolyline([
      { x: 0, z: 0 },
      { x: -34, z: 18 },
      { x: -72, z: 42 },
      { x: -102, z: 60 },
      { x: -125, z: 72 },
    ]),
  },
  {
    id: 'road_rice_waterfall',
    from: 'doi_lua_vang',
    to: 'thac_bac',
    width: 3.8,
    points: samplePolyline([
      { x: -125, z: 72 },
      { x: -158, z: 48 },
      { x: -188, z: 18 },
      { x: -206, z: -2 },
      { x: -220, z: -18 },
    ]),
  },
  {
    id: 'road_rice_peach',
    from: 'doi_lua_vang',
    to: 'vuon_dao',
    width: 4.0,
    points: samplePolyline([
      { x: -125, z: 72 },
      { x: -144, z: 112 },
      { x: -162, z: 156 },
      { x: -171, z: 192 },
      { x: -185, z: 196 },
    ]),
  },
  {
    id: 'road_village_summit',
    from: 'lang_an_yen',
    to: 'dai_vong_co',
    width: 3.8,
    points: samplePolyline([
      { x: 0, z: 0 },
      { x: -8, z: 54 },
      { x: -18, z: 112 },
      { x: -26, z: 172 },
      { x: -25, z: 225 },
    ]),
  },
  {
    id: 'road_peach_summit',
    from: 'vuon_dao',
    to: 'dai_vong_co',
    width: 3.8,
    points: samplePolyline([
      { x: -185, z: 195 },
      { x: -140, z: 204 },
      { x: -94, z: 214 },
      { x: -54, z: 222 },
      { x: -25, z: 225 },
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
// Stone Bridge (Cầu Đá Rêu), Wooden Wharf Pier (Bến Đò Chiều), Waterfall (Thác Bạc),
// and Walk-In Interior Specs (Chùa Cổ Đỉnh Mây & Thư Các Vườn Đào)
// ---------------------------------------------------------------------------

export interface BridgeSpec {
  center: Vec3;
  yaw: number;
  length: number;
  width: number;
  archHeight: number;
  deckBaseY: number;
}

export interface WharfSpec {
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
}

// Bridge runs East-West across river at (52, -62) from x=37 to x=67
export const BRIDGE_SPEC: BridgeSpec = {
  center: { x: 52, y: 4.3, z: -62 },
  yaw: 0,
  length: 30,
  width: 5.6,
  archHeight: 1.8,
  deckBaseY: 2.5,
};

// Wooden pier extends from dry east bank (107, -112) west out over the river bay to (87, -113)
export const WHARF_SPEC: WharfSpec = {
  basePos: { x: 107, y: 1.6, z: -112 },
  tipPos: { x: 87, y: 1.6, z: -113 },
  yaw: Math.atan2(-1, -20),
  length: Math.hypot(20, 1),
  width: 5.2,
  deckY: 1.6,
};

// Multi-tier waterfall cliff & turquoise plunge pool at Thác Bạc Khe Đá (-220, -18)
export const WATERFALL_SPEC: WaterfallSpec = {
  landmarkId: 'thac_bac',
  cliffCenter: { x: -245, y: 27.5, z: -18 },
  cliffWidth: 28,
  cliffHeight: 24,
  cascadeTop: { x: -241, y: 25.5, z: -18 },
  cascadeMid: { x: -238.5, y: 15.2, z: -18 },
  cascadeBottom: { x: -235.5, y: 4.8, z: -18 },
  poolCenter: { x: -233, y: 4.8, z: -18 },
  poolRadius: 9.0,
  poolLevel: 4.8,
  poolBedY: 3.0,
  facingYaw: Math.PI * 0.5,
};

// Walk-in enterable Chùa Cổ Đỉnh Mây Main Hall (11m x 9m, open south doorway 3.4m wide)
export const TEMPLE_INTERIOR_SPEC: InteriorBuildingSpec = {
  id: 'interior_temple_hall',
  landmarkId: 'chua_co_dinh_may',
  nameVi: 'Chính Điện Chùa Cổ Đỉnh Mây',
  center: { x: 148, y: 25.8, z: 130 },
  floorY: 25.8,
  ceilingY: 30.6,
  halfW: 5.5,
  halfD: 4.5,
  wallThickness: 0.7,
  doorSide: 'south',
  doorWidth: 3.4,
  doorHeight: 3.4,
  rampLength: 3.0,
  rampWidth: 4.2,
  baseGroundY: 25.0,
};

// Walk-in enterable Thư Các (Scholar Pavilion) at Vườn Đào (8.4m x 7.2m, open south doorway 3.0m wide)
export const SCHOLAR_PAVILION_SPEC: InteriorBuildingSpec = {
  id: 'interior_scholar_pavilion',
  landmarkId: 'vuon_dao',
  nameVi: 'Thư Các Vườn Đào',
  center: { x: -185, y: 18.2, z: 188 },
  floorY: 18.2,
  ceilingY: 22.4,
  halfW: 4.2,
  halfD: 3.6,
  wallThickness: 0.6,
  doorSide: 'south',
  doorWidth: 3.0,
  doorHeight: 3.1,
  rampLength: 2.6,
  rampWidth: 3.6,
  baseGroundY: 17.5,
};

export const INTERIOR_BUILDINGS: readonly InteriorBuildingSpec[] = [
  TEMPLE_INTERIOR_SPEC,
  SCHOLAR_PAVILION_SPEC,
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

export function getBridgeDeckHeight(x: number, z: number): number | null {
  const dx = x - BRIDGE_SPEC.center.x;
  const dz = z - BRIDGE_SPEC.center.z;
  const halfLen = BRIDGE_SPEC.length * 0.5;
  const halfW = BRIDGE_SPEC.width * 0.5;
  if (Math.abs(dx) > halfLen || Math.abs(dz) > halfW) return null;
  const u = dx / halfLen;
  const arch = Math.cos(u * Math.PI * 0.5);
  return BRIDGE_SPEC.deckBaseY + arch * arch * BRIDGE_SPEC.archHeight;
}

export function isOnBridge(x: number, z: number): boolean {
  return getBridgeDeckHeight(x, z) !== null;
}

export function getWharfDeckHeight(x: number, z: number): number | null {
  const ax = WHARF_SPEC.basePos.x;
  const az = WHARF_SPEC.basePos.z;
  const bx = WHARF_SPEC.tipPos.x;
  const bz = WHARF_SPEC.tipPos.z;
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  const t = ((x - ax) * abx + (z - az) * abz) / lenSq;
  if (t < -0.04 || t > 1.02) return null;
  const cx = ax + abx * clamp(t, 0, 1);
  const cz = az + abz * clamp(t, 0, 1);
  const perpDist = Math.hypot(x - cx, z - cz);
  if (perpDist > WHARF_SPEC.width * 0.5) return null;
  return WHARF_SPEC.deckY;
}

export function isOnWharf(x: number, z: number): boolean {
  return getWharfDeckHeight(x, z) !== null;
}

export function isInWaterfallPool(x: number, z: number): boolean {
  const d = Math.hypot(x - WATERFALL_SPEC.poolCenter.x, z - WATERFALL_SPEC.poolCenter.z);
  return d <= WATERFALL_SPEC.poolRadius;
}

// ---------------------------------------------------------------------------
// Terrain Height Math (pure, deterministic)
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
  { id: 'lang_an_yen', x: 0, z: 0, height: 4.2, flatRadius: 26, blendRadius: 54 },
  { id: 'ben_do_chieu', x: 112, z: -112, height: 1.8, flatRadius: 13, blendRadius: 32 },
  { id: 'doi_lua_vang', x: -125, z: 72, height: 15.0, flatRadius: 16, blendRadius: 56 },
  { id: 'rung_truc_suong', x: -145, z: -115, height: 8.0, flatRadius: 24, blendRadius: 56 },
  { id: 'chua_co_dinh_may', x: 148, z: 138, height: 25.0, flatRadius: 22, blendRadius: 68 },
  { id: 'dai_vong_co', x: -25, z: 225, height: 38.0, flatRadius: 18, blendRadius: 82 },
  { id: 'cho_phien', x: 165, z: -20, height: 4.0, flatRadius: 22, blendRadius: 48 },
  { id: 'thac_bac', x: -220, z: -18, height: 6.2, flatRadius: 15, blendRadius: 42 },
  { id: 'vuon_dao', x: -185, z: 195, height: 17.5, flatRadius: 22, blendRadius: 56 },
];

export function getTerrainHeight(x: number, z: number): number {
  // Base gentle valley undulations
  const broadHills = fbm2D(x * 0.0068 + 11.3, z * 0.0068 - 7.1, 3) * 9.0;
  const mediumRoll = fbm2D(x * 0.019 - 4.7, z * 0.019 + 19.2, 2) * 2.2;
  let h = 5.2 + broadHills + mediumRoll;

  // Regional elevation shaping across Đại Thung Lũng
  const templeMound = Math.exp(-((x - 148) ** 2 + (z - 138) ** 2) / (76 * 76)) * 19.0;
  const summitMound = Math.exp(-((x + 25) ** 2 + (z - 225) ** 2) / (92 * 92)) * 30.0;
  const riceMound = Math.exp(-((x + 125) ** 2 + (z - 72) ** 2) / (64 * 64)) * 10.5;
  const bambooHollow = Math.exp(-((x + 145) ** 2 + (z + 115) ** 2) / (54 * 54)) * 2.4;
  const peachMound = Math.exp(-((x + 185) ** 2 + (z - 195) ** 2) / (66 * 66)) * 12.5;
  h += templeMound + summitMound + riceMound + bambooHollow + peachMound;

  // Stepped golden rice terraces around Đồi Lúa Vàng (-125, 72)
  const distRice = Math.hypot(x + 125, z - 72);
  if (distRice > 14 && distRice < 60) {
    const terraceBlend =
      smoothstep(14, 22, distRice) * (1 - smoothstep(46, 60, distRice));
    const stepSize = 1.5;
    const stepIndex = Math.floor(h / stepSize);
    const frac = (h - stepIndex * stepSize) / stepSize;
    const terraced = (stepIndex + smoothstep(0.68, 0.96, frac)) * stepSize;
    h = lerp(h, terraced, terraceBlend * 0.78);
  }

  // Smooth C1 valley floor so dry meadows & roads never dip into accidental puddles
  if (h < 2.4) {
    h = 1.6 + 0.8 * Math.exp((h - 2.4) / 0.8);
  }

  // Flatten landmark plateaus smoothly so buildings, NPCs, and waystones rest cleanly
  for (let i = 0; i < PLATEAUS.length; i++) {
    const p = PLATEAUS[i];
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < p.blendRadius) {
      const w = 1 - smoothstep(p.flatRadius, p.blendRadius, d);
      h = lerp(h, p.height, w);
    }
  }

  // Carve turquoise plunge pool & raise sheer cliff back wall at Thác Bạc Khe Đá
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

  // Cliff back wall west of the pool (x < -239, |z + 18| < 24)
  const cliffZDist = Math.abs(z - WATERFALL_SPEC.cliffCenter.z);
  if (x < -237 && cliffZDist < 28) {
    const zWeight = 1 - smoothstep(10, 28, cliffZDist);
    const xRise = smoothstep(-237, -248, x);
    const xFade = 1 - smoothstep(-282, -312, x);
    const cliffNoise = (fbm2D(x * 0.06, z * 0.06, 2) + 1) * 2.0;
    const targetCliffY = WATERFALL_SPEC.cliffCenter.y + cliffNoise;
    h = Math.max(h, lerp(h, targetCliffY, zWeight * xRise * xFade));
  }

  // Gentle bridgehead bank flattening around West (37, -62) and East (67, -62) bridge ends
  const dBridgeW = Math.hypot(x - 36, z + 62);
  if (dBridgeW < 18) {
    h = lerp(h, BRIDGE_SPEC.deckBaseY, 1 - smoothstep(5, 18, dBridgeW));
  }
  const dBridgeE = Math.hypot(x - 68, z + 62);
  if (dBridgeE < 18) {
    h = lerp(h, BRIDGE_SPEC.deckBaseY, 1 - smoothstep(5, 18, dBridgeE));
  }

  // Carve winding river channel below WATER_LEVEL (0.0)
  const riverDist = getRiverDistance(x, z);
  const riverHalfW = getRiverWidth(z) * 0.5;
  const bankOuter = riverHalfW + 6.5;
  if (riverDist < bankOuter) {
    const channelT = 1 - smoothstep(riverHalfW * 0.4, bankOuter, riverDist);
    const bedDepth = -2.6;
    h = lerp(h, bedDepth, channelT);
  }

  // Natural scenic mountain rim walls softly enclosing |x|, |z| > 330
  const edgeDist = Math.max(Math.abs(x), Math.abs(z));
  const radialRim = Math.hypot(x, z);
  const rimMetric = Math.max(edgeDist, radialRim * 0.9);
  if (rimMetric > 330) {
    const rimT = smoothstep(330, WORLD_HALF_SIZE, rimMetric);
    const ridgeNoise = (fbm2D(x * 0.02 + 3.1, z * 0.02 - 2.4, 3) + 1) * 0.5;
    const riverPass = 1 - smoothstep(riverHalfW + 5, riverHalfW + 28, riverDist);
    const rimWall = rimT * rimT * (52 + ridgeNoise * 28) * (1 - riverPass * 0.85);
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

export function getBiomeAt(x: number, z: number): BiomeId {
  const edge = Math.max(Math.abs(x), Math.abs(z));
  if (edge > 342) return 'mountain';

  const riverDist = getRiverDistance(x, z);
  const riverHalfW = getRiverWidth(z) * 0.5;
  if (riverDist < riverHalfW + 4.0) return 'river';

  if (Math.hypot(x, z) < 42) return 'village';
  if (Math.hypot(x - 165, z + 20) < 42) return 'market';
  if (Math.hypot(x + 220, z + 18) < 46) return 'waterfall';
  if (Math.hypot(x + 185, z - 195) < 48) return 'peach_orchard';
  if (Math.hypot(x + 125, z - 72) < 58) return 'rice_terrace';
  if (Math.hypot(x + 145, z + 115) < 60) return 'bamboo';
  if (Math.hypot(x - 148, z - 138) < 54) return 'temple';
  if (Math.hypot(x + 25, z - 225) < 56) return 'summit';

  return 'meadow';
}

export function getSurfaceType(x: number, z: number): SurfaceType {
  if (getInteriorAt(x, z) !== null) return 'wood';
  if (getInteriorFloorHeight(x, z) !== null) return 'stone';
  if (isOnBridge(x, z)) return 'stone';
  if (isOnWharf(x, z)) return 'wood';

  const h = getTerrainHeight(x, z);
  if (h < WATER_LEVEL + 0.18) return 'shallow_water';
  if (isInWaterfallPool(x, z) && h < WATERFALL_SPEC.poolLevel + 0.18) {
    return 'shallow_water';
  }

  // Stone courtyards at Làng An Yên, Chùa Cổ, Đài Vọng Cổ, Chợ Phiên, Thư Các
  if (Math.hypot(x, z) < 13) return 'stone';
  if (Math.hypot(x - 148, z - 138) < 18) return 'stone';
  if (Math.hypot(x + 25, z - 225) < 15) return 'stone';
  if (Math.hypot(x - 165, z + 20) < 15) return 'stone';
  if (Math.hypot(x + 185, z - 195) < 12) return 'stone';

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
// 10 Landmarks (single source of truth for Đại Thung Lũng)
// ---------------------------------------------------------------------------

export const LANDMARKS: readonly LandmarkDef[] = [
  {
    id: 'lang_an_yen',
    nameVi: 'Làng An Yên',
    subtitleVi: 'Xóm nhỏ bên giếng cổ',
    descriptionVi:
      'Ngôi làng yên bình giữa thung lũng, mái ngói rêu phong nép mình dưới tán đa cổ thụ và hương trà sớm.',
    position: getGroundedPos(0, 0),
    radius: 32,
    waystonePos: getGroundedPos(-10, 8),
    accentColor: '#e5a94c',
  },
  {
    id: 'cau_da_reu',
    nameVi: 'Cầu Đá Rêu',
    subtitleVi: 'Nhịp cầu nối đôi bờ sông',
    descriptionVi:
      'Cây cầu vòm đá trăm năm phủ rêu xanh, bắc qua dòng sông uốn lượn mang hơi mát của gió ngàn.',
    position: getGroundedPos(52, -62),
    radius: 24,
    waystonePos: getGroundedPos(33, -56),
    accentColor: '#76b593',
  },
  {
    id: 'ben_do_chieu',
    nameVi: 'Bến Đò Chiều',
    subtitleVi: 'Cầu gỗ đón hoàng hôn',
    descriptionVi:
      'Bến nước lặng sóng nơi những chiếc đèn lồng đỏ soi bóng xuống dòng sông mỗi độ chiều tà.',
    position: getGroundedPos(112, -112),
    radius: 26,
    waystonePos: getGroundedPos(117, -104),
    accentColor: '#e67e51',
  },
  {
    id: 'doi_lua_vang',
    nameVi: 'Đồi Lúa Vàng',
    subtitleVi: 'Ruộng bậc thang mùa gặt',
    descriptionVi:
      'Những triền ruộng bậc thang uốn lượn vàng óng trong nắng chiều, gió thổi qua như sóng lúa rì rào.',
    position: getGroundedPos(-125, 72),
    radius: 36,
    waystonePos: getGroundedPos(-115, 66),
    accentColor: '#eab308',
  },
  {
    id: 'rung_truc_suong',
    nameVi: 'Rừng Trúc Sương',
    subtitleVi: 'Lối nhỏ giữa ngàn trúc xanh',
    descriptionVi:
      'Khu rừng trúc cao vút bảng lảng sương sớm, nơi tiếng chuông gió hòa cùng tiếng lá xào xạc.',
    position: getGroundedPos(-145, -115),
    radius: 36,
    waystonePos: getGroundedPos(-133, -106),
    accentColor: '#4ade80',
  },
  {
    id: 'chua_co_dinh_may',
    nameVi: 'Chùa Cổ Đỉnh Mây',
    subtitleVi: 'Tiếng chuông ngân giữa sườn non',
    descriptionVi:
      'Ngôi chùa cổ tựa lưng vào sườn núi, chính điện mở rộng trầm mặc cùng đại hồng chung vang vọng khắp thung lũng.',
    position: getGroundedPos(148, 138),
    radius: 32,
    waystonePos: getGroundedPos(136, 143),
    accentColor: '#f59e0b',
  },
  {
    id: 'dai_vong_co',
    nameVi: 'Đài Vọng Cổ',
    subtitleVi: 'Đỉnh cao ngắm sao trời',
    descriptionVi:
      'Phế tích đài ngắm sao trên đỉnh núi cao nhất cố hương, mở ra tầm nhìn ôm trọn cả Đại Thung Lũng.',
    position: getGroundedPos(-25, 225),
    radius: 30,
    waystonePos: getGroundedPos(-25, 211),
    accentColor: '#a78bfa',
  },
  {
    id: 'cho_phien',
    nameVi: 'Chợ Phiên Ven Sông',
    subtitleVi: 'Sắc màu rộn rã bên khúc sông uốn',
    descriptionVi:
      'Khu chợ phiên nhộn nhịp bên bờ sông xanh với những sạp hàng rực rỡ, tiếng trống hội và hương bánh quê.',
    position: getGroundedPos(165, -20),
    radius: 30,
    waystonePos: getGroundedPos(155, -28),
    accentColor: '#f97316',
  },
  {
    id: 'thac_bac',
    nameVi: 'Thác Bạc Khe Đá',
    subtitleVi: 'Dải lụa trắng đổ xuống hồ ngọc',
    descriptionVi:
      'Ngọn thác nhiều tầng đổ từ vách đá cao xuống hồ nước xanh ngọc, nơi lưu truyền phiến Đá Nguyện Ước linh thiêng.',
    position: getGroundedPos(-220, -18),
    radius: 30,
    waystonePos: getGroundedPos(-212, -16),
    accentColor: '#38bdf8',
  },
  {
    id: 'vuon_dao',
    nameVi: 'Vườn Đào Thư Các',
    subtitleVi: 'Cánh hoa rơi bên gác sách cổ',
    descriptionVi:
      'Khu vườn đào nở rộ trên triền đồi tĩnh lặng, ôm lấy ngôi Thư Các gỗ trầm hương và bia thơ ngàn năm.',
    position: getGroundedPos(-185, 195),
    radius: 32,
    waystonePos: getGroundedPos(-175, 191),
    accentColor: '#f472b6',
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
// Key Interactive World Positions across all 10 regions
// ---------------------------------------------------------------------------

export const WHARF_LANTERN_POSITIONS: ReadonlyArray<{
  id: string;
  labelVi: string;
  position: Vec3;
}> = [
  { id: 'lantern_wharf_1', labelVi: 'Đèn lồng đầu bến', position: getGroundedPos(105.5, -110.2) },
  { id: 'lantern_wharf_2', labelVi: 'Đèn lồng giữa cầu gỗ', position: getGroundedPos(96.5, -110.7) },
  { id: 'lantern_wharf_3', labelVi: 'Đèn lồng mũi bến', position: getGroundedPos(88.5, -111.1) },
  { id: 'lantern_wharf_4', labelVi: 'Đèn lồng bến thuyền', position: getGroundedPos(110.5, -116) },
];

export const BELL_POSITION: Vec3 = getGroundedPos(158, 141);

export const INCENSE_POSITION: Vec3 = getGroundedPos(148, 128.4);

export const BEACON_POSITION: Vec3 = getGroundedPos(-25, 225);

export const DRUM_POSITION: Vec3 = getGroundedPos(165, -20);

export const WISHING_STONE_POSITION: Vec3 = getGroundedPos(-221, -24);

export const POEM_STELE_POSITION: Vec3 = getGroundedPos(-181, 202);

export const WELL_POSITION: Vec3 = getGroundedPos(-4, -12);

// 14 Seat Spots across all 10 regions (including 2 interior cushions in Chùa Cổ & 1 interior mat in Thư Các)
export const SEAT_SPOTS: readonly SeatSpotDef[] = [
  {
    id: 'seat_village_banyan',
    labelVi: 'Ghế đá gốc đa Làng An Yên',
    subLabelVi: 'Ngồi nghỉ dưới tán đa cổ thụ',
    position: getGroundedPos(9, 7),
    facingYaw: -Math.PI * 0.75,
    landmarkId: 'lang_an_yen',
    seatType: 'bench',
  },
  {
    id: 'seat_village_tea',
    labelVi: 'Chiếu trà quán Bác Năm',
    subLabelVi: 'Thưởng trà ngắm sân làng',
    position: getGroundedPos(12, -6),
    facingYaw: -2.2,
    landmarkId: 'lang_an_yen',
    seatType: 'mat',
  },
  {
    id: 'seat_bridge_view',
    labelVi: 'Ghế đá đầu Cầu Đá Rêu',
    subLabelVi: 'Nghe tiếng nước chảy dưới vòm cầu',
    position: getGroundedPos(34, -57.5),
    facingYaw: 1.1,
    landmarkId: 'cau_da_reu',
    seatType: 'bench',
  },
  {
    id: 'seat_wharf_river',
    labelVi: 'Ghế gỗ ngắm sông Bến Đò Chiều',
    subLabelVi: 'Đón gió sông lúc hoàng hôn',
    position: getGroundedPos(111, -108),
    facingYaw: -Math.PI * 0.5,
    landmarkId: 'ben_do_chieu',
    seatType: 'bench',
  },
  {
    id: 'seat_rice_terrace',
    labelVi: 'Chòi nghỉ Đồi Lúa Vàng',
    subLabelVi: 'Ngắm sóng lúa bậc thang',
    position: getGroundedPos(-118, 76),
    facingYaw: 0.45,
    landmarkId: 'doi_lua_vang',
    seatType: 'bench',
  },
  {
    id: 'seat_bamboo_grove',
    labelVi: 'Ghế trúc Rừng Trúc Sương',
    subLabelVi: 'Lắng nghe tiếng gió luồn rừng trúc',
    position: getGroundedPos(-138, -110),
    facingYaw: 2.2,
    landmarkId: 'rung_truc_suong',
    seatType: 'bench',
  },
  {
    id: 'seat_temple_courtyard',
    labelVi: 'Ghế đá sân Chùa Cổ',
    subLabelVi: 'Ngắm mây trôi ngang mái chùa',
    position: getGroundedPos(141, 142),
    facingYaw: -2.2,
    landmarkId: 'chua_co_dinh_may',
    seatType: 'bench',
  },
  {
    id: 'seat_temple_cushion_left',
    labelVi: 'Bồ đoàn Tĩnh Tâm (Trái)',
    subLabelVi: 'Tọa thiền trong chính điện Chùa Cổ',
    position: getGroundedPos(145.8, 130.6),
    facingYaw: Math.PI,
    landmarkId: 'chua_co_dinh_may',
    interior: true,
    seatType: 'cushion',
  },
  {
    id: 'seat_temple_cushion_right',
    labelVi: 'Bồ đoàn Tĩnh Tâm (Phải)',
    subLabelVi: 'Tọa thiền trong chính điện Chùa Cổ',
    position: getGroundedPos(150.2, 130.6),
    facingYaw: Math.PI,
    landmarkId: 'chua_co_dinh_may',
    interior: true,
    seatType: 'cushion',
  },
  {
    id: 'seat_summit_stars',
    labelVi: 'Bậc đá ngắm sao Đài Vọng Cổ',
    subLabelVi: 'Thu trọn Đại Thung Lũng trong tầm mắt',
    position: getGroundedPos(-17, 220),
    facingYaw: -2.6,
    landmarkId: 'dai_vong_co',
    seatType: 'bench',
  },
  {
    id: 'seat_market_river',
    labelVi: 'Ghế gỗ bờ sông Chợ Phiên',
    subLabelVi: 'Ngắm thuyền qua khúc sông chợ',
    position: getGroundedPos(152, -16),
    facingYaw: -Math.PI * 0.5,
    landmarkId: 'cho_phien',
    seatType: 'bench',
  },
  {
    id: 'seat_waterfall_rock',
    labelVi: 'Phiến đá ngắm Thác Bạc',
    subLabelVi: 'Nghe thác đổ rì rầm bên hồ ngọc',
    position: getGroundedPos(-218, -13),
    facingYaw: -1.75,
    landmarkId: 'thac_bac',
    seatType: 'bench',
  },
  {
    id: 'seat_peach_garden',
    labelVi: 'Ghế đá dưới tán hoa đào',
    subLabelVi: 'Ngắm cánh đào bay giữa đồi xuân',
    position: getGroundedPos(-192, 198),
    facingYaw: 0.75,
    landmarkId: 'vuon_dao',
    seatType: 'bench',
  },
  {
    id: 'seat_pavilion_mat',
    labelVi: 'Chiếu thư pháp Thư Các',
    subLabelVi: 'Ngồi đọc thơ trong gác gỗ cổ',
    position: getGroundedPos(-185, 188.2),
    facingYaw: Math.PI,
    landmarkId: 'vuon_dao',
    interior: true,
    seatType: 'mat',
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
// 24 Deterministic Grounded Collectibles (6 of each kind across all 10 regions)
// ---------------------------------------------------------------------------

export const COLLECTIBLES: readonly CollectibleDef[] = [
  // 6 Hoa sen (Lotus) — riverbanks, wharf, market bend, waterfall bank
  {
    id: 'col_sen_1',
    kind: 'hoa_sen',
    nameVi: 'Đóa Hoa Sen Sớm',
    position: getGroundedPos(33, -51, 0.35),
    landmarkId: 'cau_da_reu',
  },
  {
    id: 'col_sen_2',
    kind: 'hoa_sen',
    nameVi: 'Đóa Hoa Sen Bến Chiều',
    position: getGroundedPos(105, -119, 0.35),
    landmarkId: 'ben_do_chieu',
  },
  {
    id: 'col_sen_3',
    kind: 'hoa_sen',
    nameVi: 'Đóa Hoa Sen Bờ Đông',
    position: getGroundedPos(74, -48, 0.35),
    landmarkId: 'cau_da_reu',
  },
  {
    id: 'col_sen_4',
    kind: 'hoa_sen',
    nameVi: 'Đóa Hoa Sen Bến Chợ',
    position: getGroundedPos(144, -27, 0.35),
    landmarkId: 'cho_phien',
  },
  {
    id: 'col_sen_5',
    kind: 'hoa_sen',
    nameVi: 'Đóa Hoa Sen Khúc Sông Nam',
    position: getGroundedPos(144, 10, 0.35),
    landmarkId: 'cho_phien',
  },
  {
    id: 'col_sen_6',
    kind: 'hoa_sen',
    nameVi: 'Đóa Hoa Sen Hồ Ngọc',
    position: getGroundedPos(-221, -10, 0.35),
    landmarkId: 'thac_bac',
  },

  // 6 Thảo dược (Herbs) — bamboo grove, rice ridge, temple foot, waterfall, peach orchard
  {
    id: 'col_thao_1',
    kind: 'thao_duoc',
    nameVi: 'Nhánh Trà Shan Tuyết',
    position: getGroundedPos(-136, -122, 0.35),
    landmarkId: 'rung_truc_suong',
  },
  {
    id: 'col_thao_2',
    kind: 'thao_duoc',
    nameVi: 'Lá Bạc Hà Rừng Trúc',
    position: getGroundedPos(-156, -106, 0.35),
    landmarkId: 'rung_truc_suong',
  },
  {
    id: 'col_thao_3',
    kind: 'thao_duoc',
    nameVi: 'Cỏ Mật Đồi Lúa',
    position: getGroundedPos(-136, 62, 0.35),
    landmarkId: 'doi_lua_vang',
  },
  {
    id: 'col_thao_4',
    kind: 'thao_duoc',
    nameVi: 'Hoa Cúc Dại Chân Chùa',
    position: getGroundedPos(134, 150, 0.35),
    landmarkId: 'chua_co_dinh_may',
  },
  {
    id: 'col_thao_5',
    kind: 'thao_duoc',
    nameVi: 'Dương Xỉ Suối Bạc',
    position: getGroundedPos(-210, -28, 0.35),
    landmarkId: 'thac_bac',
  },
  {
    id: 'col_thao_6',
    kind: 'thao_duoc',
    nameVi: 'Nụ Đào Tiên Thảo',
    position: getGroundedPos(-172, 206, 0.35),
    landmarkId: 'vuon_dao',
  },

  // 6 Chuông gió (Wind chimes) — bamboo, village, temple, summit, peach garden, market
  {
    id: 'col_chuong_1',
    kind: 'chuong_gio',
    nameVi: 'Chuông Gió Trúc Xanh',
    position: getGroundedPos(-150, -125, 0.45),
    landmarkId: 'rung_truc_suong',
  },
  {
    id: 'col_chuong_2',
    kind: 'chuong_gio',
    nameVi: 'Chuông Gió Mái Hiên',
    position: getGroundedPos(-14, -14, 0.45),
    landmarkId: 'lang_an_yen',
  },
  {
    id: 'col_chuong_3',
    kind: 'chuong_gio',
    nameVi: 'Chuông Gió Hiên Chùa',
    position: getGroundedPos(157, 148, 0.45),
    landmarkId: 'chua_co_dinh_may',
  },
  {
    id: 'col_chuong_4',
    kind: 'chuong_gio',
    nameVi: 'Chuông Gió Đỉnh Mây',
    position: getGroundedPos(-34, 230, 0.45),
    landmarkId: 'dai_vong_co',
  },
  {
    id: 'col_chuong_5',
    kind: 'chuong_gio',
    nameVi: 'Chuông Gió Gác Đào',
    position: getGroundedPos(-195, 190, 0.45),
    landmarkId: 'vuon_dao',
  },
  {
    id: 'col_chuong_6',
    kind: 'chuong_gio',
    nameVi: 'Chuông Gió Chợ Chiều',
    position: getGroundedPos(176, -12, 0.45),
    landmarkId: 'cho_phien',
  },

  // 6 Gỗ khắc (Carved wood charms) — bridge, rice hill, temple, summit, market, waterfall
  {
    id: 'col_go_1',
    kind: 'go_khac',
    nameVi: 'Mảnh Gỗ Khắc Cầu Xưa',
    position: getGroundedPos(72, -69, 0.35),
    landmarkId: 'cau_da_reu',
  },
  {
    id: 'col_go_2',
    kind: 'go_khac',
    nameVi: 'Mảnh Gỗ Khắc Mùa Vàng',
    position: getGroundedPos(-116, 84, 0.35),
    landmarkId: 'doi_lua_vang',
  },
  {
    id: 'col_go_3',
    kind: 'go_khac',
    nameVi: 'Mảnh Gỗ Khắc Thiền Tự',
    position: getGroundedPos(160, 128, 0.35),
    landmarkId: 'chua_co_dinh_may',
  },
  {
    id: 'col_go_4',
    kind: 'go_khac',
    nameVi: 'Mảnh Gỗ Khắc Vọng Tinh',
    position: getGroundedPos(-15, 234, 0.35),
    landmarkId: 'dai_vong_co',
  },
  {
    id: 'col_go_5',
    kind: 'go_khac',
    nameVi: 'Mảnh Gỗ Khắc Chợ Cổ',
    position: getGroundedPos(174, -31, 0.35),
    landmarkId: 'cho_phien',
  },
  {
    id: 'col_go_6',
    kind: 'go_khac',
    nameVi: 'Mảnh Gỗ Khắc Khe Đá',
    position: getGroundedPos(-211, -7, 0.35),
    landmarkId: 'thac_bac',
  },
];

// ---------------------------------------------------------------------------
// Static Colliders (Circles + Oriented Boxes for Walk-in Buildings, Market Stalls, Cliff)
// Carefully offset from roads, doorways, seats, waystones, and collectibles!
// ---------------------------------------------------------------------------

export const STATIC_COLLIDERS: readonly WorldCollisionCircle[] = [
  // Làng An Yên houses, tea pavilion, ancient banyan tree & well
  { id: 'col_village_house_nw', x: -19, z: -2, radius: 4.2, label: 'Nhà cổ Tây Bắc', tag: 'building' },
  { id: 'col_village_house_ne', x: 18, z: -12, radius: 4.2, label: 'Quán trà Bác Năm', tag: 'building' },
  { id: 'col_village_house_sw', x: -16, z: 22, radius: 4.2, label: 'Nhà dệt Cô Mây', tag: 'building' },
  { id: 'col_village_house_se', x: 18, z: 14, radius: 4.2, label: 'Nhà thảo dược Bà Tư', tag: 'building' },
  { id: 'col_village_banyan', x: 12, z: 4, radius: 2.2, label: 'Cây đa cổ thụ', tag: 'tree' },
  { id: 'col_village_well', x: -4, z: -12, radius: 1.35, label: 'Giếng đá cổ', tag: 'prop' },

  // Bến Đò Chiều boatman hut
  { id: 'col_wharf_hut', x: 121, z: -116, radius: 3.4, label: 'Lều Chú Ba', tag: 'building' },

  // Đồi Lúa Vàng wooden granary / watch hut (clear of road_rice_peach shoulder)
  { id: 'col_rice_hut', x: -136, z: 77, radius: 3.2, label: 'Chòi canh lúa', tag: 'building' },

  // Rừng Trúc Sương stone shrine pavilion
  { id: 'col_bamboo_shrine', x: -154, z: -120, radius: 3.0, label: 'Am trúc cổ', tag: 'building' },

  // Chùa Cổ Đỉnh Mây stone stupa & belfry pillars (Main Hall uses walk-in BoxColliders below!)
  { id: 'col_temple_stupa', x: 136, z: 132, radius: 2.4, label: 'Bảo tháp đá', tag: 'prop' },

  // Đài Vọng Cổ ancient stargazing pillars (ring around summit beacon at (-25, 225))
  { id: 'col_summit_pillar_1', x: -35, z: 227, radius: 1.4, label: 'Trụ đá Vọng Cổ 1', tag: 'prop' },
  { id: 'col_summit_pillar_2', x: -15, z: 222, radius: 1.4, label: 'Trụ đá Vọng Cổ 2', tag: 'prop' },
  { id: 'col_summit_pillar_3', x: -32, z: 235, radius: 1.4, label: 'Trụ đá Vọng Cổ 3', tag: 'prop' },
  { id: 'col_summit_pillar_4', x: -18, z: 236, radius: 1.4, label: 'Trụ đá Vọng Cổ 4', tag: 'prop' },

  // Vườn Đào ancient peach tree & stone stele
  { id: 'col_peach_grand_tree', x: -195, z: 202, radius: 2.0, label: 'Cây đào cổ thụ', tag: 'tree' },
  { id: 'col_poem_stele', x: -181, z: 202, radius: 0.9, label: 'Bia thơ cổ', tag: 'prop' },

  // Thác Bạc wishing stone & boulders
  { id: 'col_wishing_stone', x: -221, z: -24, radius: 1.1, label: 'Đá Nguyện Ước', tag: 'prop' },
  { id: 'col_waterfall_boulder_n', x: -227, z: -31, radius: 2.8, label: 'Tảng đá Bắc Thác Bạc', tag: 'rock' },
  { id: 'col_waterfall_boulder_s', x: -227, z: -5, radius: 2.8, label: 'Tảng đá Nam Thác Bạc', tag: 'rock' },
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

  // West wall (-X)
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

  // East wall (+X)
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

  // South wall (+Z) split left & right around open doorway
  const segW = Math.max(0.4, hw - halfDoor);
  const segHalfW = segW * 0.5;
  out.push({
    kind: 'box',
    id: `${spec.id}_wall_sw`,
    x: cx - halfDoor - segHalfW,
    z: cz + hd,
    halfW: segHalfW,
    halfD: halfT,
    yaw: 0,
    tag: 'interior_wall',
  });
  out.push({
    kind: 'box',
    id: `${spec.id}_wall_se`,
    x: cx + halfDoor + segHalfW,
    z: cz + hd,
    halfW: segHalfW,
    halfD: halfT,
    yaw: 0,
    tag: 'interior_wall',
  });

  return out;
}

export const STATIC_BOX_COLLIDERS: readonly BoxCollider[] = [
  // Walk-in Chùa Cổ Đỉnh Mây walls + interior altar
  ...buildInteriorWallColliders(TEMPLE_INTERIOR_SPEC),
  {
    kind: 'box',
    id: 'interior_temple_altar',
    x: TEMPLE_INTERIOR_SPEC.center.x,
    z: TEMPLE_INTERIOR_SPEC.center.z - TEMPLE_INTERIOR_SPEC.halfD + 1.3,
    halfW: 2.6,
    halfD: 0.7,
    yaw: 0,
    tag: 'interior_prop',
  },

  // Walk-in Thư Các Vườn Đào walls + interior calligraphy desk
  ...buildInteriorWallColliders(SCHOLAR_PAVILION_SPEC),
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

  // Chợ Phiên Ven Sông wooden market stalls (framing the drum square at (165, -20))
  {
    kind: 'box',
    id: 'col_market_stall_ne',
    x: 175,
    z: -26,
    halfW: 2.8,
    halfD: 1.6,
    yaw: -0.3,
    tag: 'building',
  },
  {
    kind: 'box',
    id: 'col_market_stall_se',
    x: 176,
    z: -16,
    halfW: 2.8,
    halfD: 1.6,
    yaw: 0.25,
    tag: 'building',
  },
  {
    kind: 'box',
    id: 'col_market_stall_n',
    x: 162,
    z: -33,
    halfW: 3.0,
    halfD: 1.6,
    yaw: 0.08,
    tag: 'building',
  },
  {
    kind: 'box',
    id: 'col_market_stall_s',
    x: 156,
    z: -8,
    halfW: 2.8,
    halfD: 1.5,
    yaw: 0.12,
    tag: 'building',
  },

  // Stone Bridge north & south stone parapets (keep player safely on bridge deck)
  {
    kind: 'box',
    id: 'col_bridge_parapet_n',
    x: BRIDGE_SPEC.center.x,
    z: BRIDGE_SPEC.center.z - BRIDGE_SPEC.width * 0.5 - 0.25,
    halfW: BRIDGE_SPEC.length * 0.5,
    halfD: 0.25,
    yaw: 0,
    tag: 'low_wall',
  },
  {
    kind: 'box',
    id: 'col_bridge_parapet_s',
    x: BRIDGE_SPEC.center.x,
    z: BRIDGE_SPEC.center.z + BRIDGE_SPEC.width * 0.5 + 0.25,
    halfW: BRIDGE_SPEC.length * 0.5,
    halfD: 0.25,
    yaw: 0,
    tag: 'low_wall',
  },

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
 * Populates a CollisionWorld with all static base colliders (circles + walk-in building walls + props).
 * Ensures zero mismatch between terrain specs and runtime physics/camera collision.
 */
export function buildStaticBaseColliders(world: CollisionWorld): void {
  for (let i = 0; i < STATIC_COLLIDERS.length; i++) {
    const c = STATIC_COLLIDERS[i];
    world.addCircle(c.id, c.x, c.z, c.radius, c.tag);
  }
  for (let i = 0; i < STATIC_BOX_COLLIDERS.length; i++) {
    world.addCollider(STATIC_BOX_COLLIDERS[i]);
  }
}
