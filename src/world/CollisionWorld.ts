import type { BoxCollider, CircleCollider, ColliderDef } from '../types';

export interface CircleMoveResult {
  x: number;
  z: number;
  collided: boolean;
  hitIds: string[];
}

export interface RaycastHitResult {
  hit: boolean;
  t: number;
  x: number;
  z: number;
  id?: string;
}

export interface ColliderHeightOptions {
  jumpable?: boolean;
  maxY?: number;
}

interface InternalEntry {
  order: number;
  collider: ColliderDef;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  cMinX: number;
  cMaxX: number;
  cMinZ: number;
  cMaxZ: number;
  cosYaw: number;
  sinYaw: number;
  cellKeys: string[];
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function cellKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

/**
 * Pure 2D (XZ-plane) Spatial Hash Collision World supporting circles and oriented boxes (OBB),
 * optional jumpable/maxY metadata, and per-call ignoreTags filtering.
 * Zero Three.js imports so Vitest and Node tooling can execute it directly.
 *
 * Orientation convention matches Three.js Y-up right-handed rotation.y = yaw:
 *   world -> local: lx =  dx * cos(yaw) - dz * sin(yaw)
 *                   lz =  dx * sin(yaw) + dz * cos(yaw)
 *   local -> world: dx =  lx * cos(yaw) + lz * sin(yaw)
 *                   dz = -lx * sin(yaw) + lz * cos(yaw)
 */
export class CollisionWorld {
  private readonly cellSize: number;
  private readonly invCellSize: number;
  private readonly entries = new Map<string, InternalEntry>();
  private readonly grid = new Map<string, Set<InternalEntry>>();
  private nextOrder = 0;

  constructor(cellSize = 8) {
    this.cellSize = cellSize > 0 ? cellSize : 8;
    this.invCellSize = 1 / this.cellSize;
  }

  addCircle(
    id: string,
    x: number,
    z: number,
    radius: number,
    tag?: string,
    opts?: ColliderHeightOptions,
  ): void {
    const collider: CircleCollider = {
      kind: 'circle',
      id,
      x,
      z,
      radius: Math.max(0.01, radius),
      tag,
      jumpable: opts?.jumpable,
      maxY: opts?.maxY,
    };
    this.addCollider(collider);
  }

  addBox(
    id: string,
    x: number,
    z: number,
    halfW: number,
    halfD: number,
    yaw = 0,
    tag?: string,
    opts?: ColliderHeightOptions,
  ): void {
    const collider: BoxCollider = {
      kind: 'box',
      id,
      x,
      z,
      halfW: Math.max(0.01, halfW),
      halfD: Math.max(0.01, halfD),
      yaw,
      tag,
      jumpable: opts?.jumpable,
      maxY: opts?.maxY,
    };
    this.addCollider(collider);
  }

  addCollider(c: ColliderDef): void {
    if (this.entries.has(c.id)) {
      this.removeById(c.id);
    }

    let minX: number;
    let maxX: number;
    let minZ: number;
    let maxZ: number;
    let cosYaw = 1;
    let sinYaw = 0;
    let stored: ColliderDef;

    if (c.kind === 'circle') {
      const r = Math.max(0.01, c.radius);
      stored = { ...c, radius: r };
      minX = c.x - r;
      maxX = c.x + r;
      minZ = c.z - r;
      maxZ = c.z + r;
    } else {
      const hw = Math.max(0.01, c.halfW);
      const hd = Math.max(0.01, c.halfD);
      const yaw = c.yaw ?? 0;
      stored = { ...c, halfW: hw, halfD: hd, yaw };
      cosYaw = Math.cos(yaw);
      sinYaw = Math.sin(yaw);
      const ex = Math.abs(cosYaw) * hw + Math.abs(sinYaw) * hd;
      const ez = Math.abs(sinYaw) * hw + Math.abs(cosYaw) * hd;
      minX = c.x - ex;
      maxX = c.x + ex;
      minZ = c.z - ez;
      maxZ = c.z + ez;
    }

    const cMinX = Math.floor(minX * this.invCellSize);
    const cMaxX = Math.floor(maxX * this.invCellSize);
    const cMinZ = Math.floor(minZ * this.invCellSize);
    const cMaxZ = Math.floor(maxZ * this.invCellSize);

    const cellKeys: string[] = [];
    const entry: InternalEntry = {
      order: this.nextOrder++,
      collider: stored,
      minX,
      maxX,
      minZ,
      maxZ,
      cMinX,
      cMaxX,
      cMinZ,
      cMaxZ,
      cosYaw,
      sinYaw,
      cellKeys,
    };

    for (let cx = cMinX; cx <= cMaxX; cx++) {
      for (let cz = cMinZ; cz <= cMaxZ; cz++) {
        const key = cellKey(cx, cz);
        cellKeys.push(key);
        let bucket = this.grid.get(key);
        if (!bucket) {
          bucket = new Set();
          this.grid.set(key, bucket);
        }
        bucket.add(entry);
      }
    }

    this.entries.set(stored.id, entry);
  }

  /**
   * Fast, leak-free update for dynamic circle colliders (e.g. roaming buffaloes).
   * Only re-indexes spatial-hash buckets when the collider crosses cell boundaries.
   */
  updateCircle(
    id: string,
    x: number,
    z: number,
    radius: number,
    tag?: string,
    opts?: ColliderHeightOptions,
  ): void {
    const entry = this.entries.get(id);
    if (!entry || entry.collider.kind !== 'circle') {
      this.addCircle(id, x, z, radius, tag, opts);
      return;
    }

    const r = Math.max(0.01, radius);
    const c = entry.collider;
    const tagUnchanged = tag === undefined || c.tag === tag;
    const optsUnchanged =
      opts === undefined ||
      (c.jumpable === opts.jumpable && c.maxY === opts.maxY);

    if (
      Math.abs(c.x - x) < 1e-4 &&
      Math.abs(c.z - z) < 1e-4 &&
      Math.abs(c.radius - r) < 1e-4 &&
      tagUnchanged &&
      optsUnchanged
    ) {
      return;
    }

    c.x = x;
    c.z = z;
    c.radius = r;
    if (tag !== undefined) c.tag = tag;
    if (opts !== undefined) {
      c.jumpable = opts.jumpable;
      c.maxY = opts.maxY;
    }

    const minX = x - r;
    const maxX = x + r;
    const minZ = z - r;
    const maxZ = z + r;
    entry.minX = minX;
    entry.maxX = maxX;
    entry.minZ = minZ;
    entry.maxZ = maxZ;

    const cMinX = Math.floor(minX * this.invCellSize);
    const cMaxX = Math.floor(maxX * this.invCellSize);
    const cMinZ = Math.floor(minZ * this.invCellSize);
    const cMaxZ = Math.floor(maxZ * this.invCellSize);

    if (
      cMinX === entry.cMinX &&
      cMaxX === entry.cMaxX &&
      cMinZ === entry.cMinZ &&
      cMaxZ === entry.cMaxZ
    ) {
      return;
    }

    for (let i = 0; i < entry.cellKeys.length; i++) {
      const key = entry.cellKeys[i];
      const bucket = this.grid.get(key);
      if (bucket) {
        bucket.delete(entry);
        if (bucket.size === 0) {
          this.grid.delete(key);
        }
      }
    }

    entry.cellKeys.length = 0;
    entry.cMinX = cMinX;
    entry.cMaxX = cMaxX;
    entry.cMinZ = cMinZ;
    entry.cMaxZ = cMaxZ;

    for (let cx = cMinX; cx <= cMaxX; cx++) {
      for (let cz = cMinZ; cz <= cMaxZ; cz++) {
        const key = cellKey(cx, cz);
        entry.cellKeys.push(key);
        let bucket = this.grid.get(key);
        if (!bucket) {
          bucket = new Set();
          this.grid.set(key, bucket);
        }
        bucket.add(entry);
      }
    }
  }

  getColliderById(id: string): ColliderDef | undefined {
    return this.entries.get(id)?.collider;
  }

  getGridBucketCount(): number {
    return this.grid.size;
  }

  removeById(id: string): void {
    const entry = this.entries.get(id);
    if (!entry) return;
    for (let i = 0; i < entry.cellKeys.length; i++) {
      const key = entry.cellKeys[i];
      const bucket = this.grid.get(key);
      if (bucket) {
        bucket.delete(entry);
        if (bucket.size === 0) {
          this.grid.delete(key);
        }
      }
    }
    this.entries.delete(id);
  }

  clear(): void {
    this.entries.clear();
    this.grid.clear();
    this.nextOrder = 0;
  }

  getCount(): number {
    return this.entries.size;
  }

  private queryEntriesInAABB(
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
  ): InternalEntry[] {
    const cMinX = Math.floor(minX * this.invCellSize);
    const cMaxX = Math.floor(maxX * this.invCellSize);
    const cMinZ = Math.floor(minZ * this.invCellSize);
    const cMaxZ = Math.floor(maxZ * this.invCellSize);

    const seen = new Set<InternalEntry>();
    for (let cx = cMinX; cx <= cMaxX; cx++) {
      for (let cz = cMinZ; cz <= cMaxZ; cz++) {
        const bucket = this.grid.get(cellKey(cx, cz));
        if (!bucket) continue;
        for (const entry of bucket) {
          if (
            entry.maxX < minX ||
            entry.minX > maxX ||
            entry.maxZ < minZ ||
            entry.minZ > maxZ
          ) {
            continue;
          }
          seen.add(entry);
        }
      }
    }

    const result = Array.from(seen);
    result.sort((a, b) => a.order - b.order);
    return result;
  }

  private intersectsCircle(
    entry: InternalEntry,
    x: number,
    z: number,
    radius: number,
  ): boolean {
    const c = entry.collider;
    if (c.kind === 'circle') {
      const dx = x - c.x;
      const dz = z - c.z;
      const sumR = radius + c.radius;
      return dx * dx + dz * dz < sumR * sumR;
    }

    const dx = x - c.x;
    const dz = z - c.z;
    const lx = dx * entry.cosYaw - dz * entry.sinYaw;
    const lz = dx * entry.sinYaw + dz * entry.cosYaw;
    const clx = clamp(lx, -c.halfW, c.halfW);
    const clz = clamp(lz, -c.halfD, c.halfD);
    const dlx = lx - clx;
    const dlz = lz - clz;
    return dlx * dlx + dlz * dlz < radius * radius;
  }

  getCollidersInRadius(
    x: number,
    z: number,
    radius: number,
    ignoreTags?: ReadonlySet<string>,
  ): ColliderDef[] {
    const r = Math.max(0, radius);
    const candidates = this.queryEntriesInAABB(x - r, x + r, z - r, z + r);
    const out: ColliderDef[] = [];
    for (let i = 0; i < candidates.length; i++) {
      const entry = candidates[i];
      const c = entry.collider;
      if (ignoreTags && c.tag !== undefined && ignoreTags.has(c.tag)) {
        continue;
      }
      if (this.intersectsCircle(entry, x, z, r)) {
        out.push(c);
      }
    }
    return out;
  }

  resolveCircleMove(
    x: number,
    z: number,
    radius: number,
    iterations = 4,
    ignoreTags?: ReadonlySet<string>,
  ): CircleMoveResult {
    let px = x;
    let pz = z;
    const r = Math.max(0.01, radius);
    const maxIter = Math.max(1, Math.floor(iterations));
    const hitIdSet = new Set<string>();

    for (let iter = 0; iter < maxIter; iter++) {
      const candidates = this.queryEntriesInAABB(px - r, px + r, pz - r, pz + r);
      let anyHitThisIter = false;

      for (let i = 0; i < candidates.length; i++) {
        const entry = candidates[i];
        const c = entry.collider;
        if (ignoreTags && c.tag !== undefined && ignoreTags.has(c.tag)) {
          continue;
        }

        if (c.kind === 'circle') {
          const dx = px - c.x;
          const dz = pz - c.z;
          const minDist = r + c.radius;
          const distSq = dx * dx + dz * dz;
          if (distSq < minDist * minDist) {
            if (distSq > 1e-12) {
              const dist = Math.sqrt(distSq);
              const pen = minDist - dist;
              px += (dx / dist) * pen;
              pz += (dz / dist) * pen;
            } else {
              px += minDist;
            }
            hitIdSet.add(c.id);
            anyHitThisIter = true;
          }
        } else {
          const dx = px - c.x;
          const dz = pz - c.z;
          const lx = dx * entry.cosYaw - dz * entry.sinYaw;
          const lz = dx * entry.sinYaw + dz * entry.cosYaw;

          const clx = clamp(lx, -c.halfW, c.halfW);
          const clz = clamp(lz, -c.halfD, c.halfD);
          const dlx = lx - clx;
          const dlz = lz - clz;
          const distSq = dlx * dlx + dlz * dlz;

          if (distSq < r * r) {
            let pushLx = 0;
            let pushLz = 0;

            if (distSq > 1e-12) {
              const dist = Math.sqrt(distSq);
              const pen = r - dist;
              pushLx = (dlx / dist) * pen;
              pushLz = (dlz / dist) * pen;
            } else {
              // Circle center is inside or on the surface of the OBB; push out via nearest face.
              const penX = c.halfW - Math.abs(lx);
              const penZ = c.halfD - Math.abs(lz);
              if (penX <= penZ) {
                const signX = lx >= 0 ? 1 : -1;
                pushLx = signX * (penX + r);
              } else {
                const signZ = lz >= 0 ? 1 : -1;
                pushLz = signZ * (penZ + r);
              }
            }

            px += pushLx * entry.cosYaw + pushLz * entry.sinYaw;
            pz += -pushLx * entry.sinYaw + pushLz * entry.cosYaw;
            hitIdSet.add(c.id);
            anyHitThisIter = true;
          }
        }
      }

      if (!anyHitThisIter) {
        break;
      }
    }

    return {
      x: px,
      z: pz,
      collided: hitIdSet.size > 0,
      hitIds: Array.from(hitIdSet),
    };
  }

  raycastSegment(
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    ignoreTags?: ReadonlySet<string>,
  ): RaycastHitResult {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const segLenSq = dx * dx + dz * dz;
    if (segLenSq < 1e-12) {
      return { hit: false, t: 1, x: x1, z: z1 };
    }

    const minX = Math.min(x0, x1);
    const maxX = Math.max(x0, x1);
    const minZ = Math.min(z0, z1);
    const maxZ = Math.max(z0, z1);
    const candidates = this.queryEntriesInAABB(minX, maxX, minZ, maxZ);

    let bestT = Infinity;
    let bestId: string | undefined;

    for (let i = 0; i < candidates.length; i++) {
      const entry = candidates[i];
      const c = entry.collider;
      if (ignoreTags && c.tag !== undefined && ignoreTags.has(c.tag)) {
        continue;
      }

      if (c.kind === 'circle') {
        const fx = x0 - c.x;
        const fz = z0 - c.z;
        const cCoeff = fx * fx + fz * fz - c.radius * c.radius;
        if (cCoeff <= 0) {
          if (0 < bestT) {
            bestT = 0;
            bestId = c.id;
          }
          continue;
        }
        const bCoeff = 2 * (fx * dx + fz * dz);
        const disc = bCoeff * bCoeff - 4 * segLenSq * cCoeff;
        if (disc < 0) continue;
        const t = (-bCoeff - Math.sqrt(disc)) / (2 * segLenSq);
        if (t >= 0 && t <= 1 && t < bestT) {
          bestT = t;
          bestId = c.id;
        }
      } else {
        // Transform ray origin & direction into OBB local space
        const rx = x0 - c.x;
        const rz = z0 - c.z;
        const ox = rx * entry.cosYaw - rz * entry.sinYaw;
        const oz = rx * entry.sinYaw + rz * entry.cosYaw;
        const rdx = dx * entry.cosYaw - dz * entry.sinYaw;
        const rdz = dx * entry.sinYaw + dz * entry.cosYaw;

        let tMin = 0;
        let tMax = 1;
        let missed = false;

        if (Math.abs(rdx) < 1e-10) {
          if (ox < -c.halfW || ox > c.halfW) {
            missed = true;
          }
        } else {
          const invX = 1 / rdx;
          let tx1 = (-c.halfW - ox) * invX;
          let tx2 = (c.halfW - ox) * invX;
          if (tx1 > tx2) {
            const tmp = tx1;
            tx1 = tx2;
            tx2 = tmp;
          }
          if (tx1 > tMin) tMin = tx1;
          if (tx2 < tMax) tMax = tx2;
          if (tMin > tMax) missed = true;
        }

        if (!missed) {
          if (Math.abs(rdz) < 1e-10) {
            if (oz < -c.halfD || oz > c.halfD) {
              missed = true;
            }
          } else {
            const invZ = 1 / rdz;
            let tz1 = (-c.halfD - oz) * invZ;
            let tz2 = (c.halfD - oz) * invZ;
            if (tz1 > tz2) {
              const tmp = tz1;
              tz1 = tz2;
              tz2 = tmp;
            }
            if (tz1 > tMin) tMin = tz1;
            if (tz2 < tMax) tMax = tz2;
            if (tMin > tMax) missed = true;
          }
        }

        if (!missed && tMin >= 0 && tMin <= 1 && tMin < bestT) {
          bestT = tMin;
          bestId = c.id;
        }
      }
    }

    if (bestId !== undefined && bestT <= 1) {
      return {
        hit: true,
        t: bestT,
        x: x0 + dx * bestT,
        z: z0 + dz * bestT,
        id: bestId,
      };
    }

    return { hit: false, t: 1, x: x1, z: z1 };
  }

  isPointBlocked(
    x: number,
    z: number,
    margin = 0.2,
    ignoreTags?: ReadonlySet<string>,
  ): boolean {
    const r = Math.max(0.01, margin);
    const candidates = this.queryEntriesInAABB(x - r, x + r, z - r, z + r);
    for (let i = 0; i < candidates.length; i++) {
      const entry = candidates[i];
      const c = entry.collider;
      if (ignoreTags && c.tag !== undefined && ignoreTags.has(c.tag)) {
        continue;
      }
      if (this.intersectsCircle(entry, x, z, r)) {
        return true;
      }
    }
    return false;
  }
}
