import * as THREE from 'three';
import { pickChatterScript, type SelectedChatter } from '../data/npcChatter';
import { NPCS, NPC_MAP } from '../data/npcs';
import { QUESTS } from '../data/quests';
import type { GameStateStore } from '../state/GameState';
import { isNpcHealed } from '../systems/LifestyleSystems';
import type { QuestSystem } from '../systems/QuestSystem';
import type {
  FestivalKind,
  InteractableKind,
  LandmarkId,
  NpcBehaviorState,
  NpcBubbleEvent,
  NpcDef,
  NpcId,
  NpcRuntimeSnapshot,
  TimeOfDayPhase,
  TimeOfDayState,
  Vec3,
  WeatherKind,
  WorldCollisionCircle,
} from '../types';
import { CollisionWorld } from '../world/CollisionWorld';
import {
  MARKET_MERCHANT_POS,
  ROADS,
  STATIC_COLLIDERS,
  buildStaticBaseColliders,
  clampToPlayableWorld,
  getInteriorBounds,
  getNightHomeForLandmark,
  getShelterForLandmark,
  getWalkableHeight,
} from '../world/TerrainHeight';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const SOCIAL_RADIUS = 8.5;
const SPATIAL_CELL_SIZE = 14.0;
const CHAT_STAND_DIST = 2.3;
const PLAYER_WITNESS_DIST = 18.0;
const PAIR_COOLDOWN_MIN = 28.0;
const PAIR_COOLDOWN_MAX = 40.0;
const SELF_COOLDOWN_MIN = 6.0;
const SELF_COOLDOWN_MAX = 11.0;
const SEEK_CHAT_TIMEOUT = 9.0;
const WAVE_DURATION = 1.6;
const OPENING_CHAT_DELAY = 3.5;
const NPC_RADIUS = 0.52;
const BUBBLE_HEIGHT_ADULT = 2.25;
const BUBBLE_HEIGHT_CHILD = 1.85;

// Performance & Legibility LOD constants for 105 NPCs
const VIS_CULL_DIST = 165.0;
const VIS_CULL_DIST_SQ = VIS_CULL_DIST * VIS_CULL_DIST;
const SHADOW_LOD_DIST = 45.0;
const SHADOW_LOD_DIST_SQ = SHADOW_LOD_DIST * SHADOW_LOD_DIST;
const ANIM_LOD_DIST = 85.0;
const ANIM_LOD_DIST_SQ = ANIM_LOD_DIST * ANIM_LOD_DIST;
const BUBBLE_MAX_DIST = 38.0;
const BUBBLE_MAX_DIST_SQ = BUBBLE_MAX_DIST * BUBBLE_MAX_DIST;
const BUBBLE_MAX_ACTIVE = 4;

// ---------------------------------------------------------------------------
// Pure angle, math & ROAD_SPLINES route-building helpers
// ---------------------------------------------------------------------------

function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function lerpAngle(current: number, target: number, t: number): number {
  const diff = normalizeAngle(target - current);
  return current + diff * Math.min(1, t);
}

function pairKey(a: NpcId, b: NpcId): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function cellKey2D(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

function distSqXZ(ax: number, az: number, bx: number, bz: number): number {
  const dx = ax - bx;
  const dz = az - bz;
  return dx * dx + dz * dz;
}

interface RoadEdge {
  to: LandmarkId;
  points: ReadonlyArray<{ x: number; z: number }>;
}

let cachedRoadAdj: Map<LandmarkId, RoadEdge[]> | null = null;

function getRoadAdjacency(): Map<LandmarkId, RoadEdge[]> {
  if (cachedRoadAdj) return cachedRoadAdj;
  const adj = new Map<LandmarkId, RoadEdge[]>();
  const add = (from: LandmarkId, to: LandmarkId, pts: ReadonlyArray<{ x: number; z: number }>) => {
    let list = adj.get(from);
    if (!list) {
      list = [];
      adj.set(from, list);
    }
    list.push({ to, points: pts });
  };
  for (let i = 0; i < ROADS.length; i++) {
    const r = ROADS[i];
    add(r.from, r.to, r.points);
    add(r.to, r.from, [...r.points].reverse());
  }
  cachedRoadAdj = adj;
  return adj;
}

function findRoadSegmentPoints(
  from: LandmarkId,
  to: LandmarkId,
): Array<{ x: number; z: number }> {
  if (from === to) return [];
  const adj = getRoadAdjacency();
  const queue: Array<{ node: LandmarkId; path: RoadEdge[] }> = [{ node: from, path: [] }];
  const visited = new Set<LandmarkId>([from]);

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur.node === to) {
      const pts: Array<{ x: number; z: number }> = [];
      for (const edge of cur.path) {
        for (const p of edge.points) {
          pts.push({ x: p.x, z: p.z });
        }
      }
      return pts;
    }
    const edges = adj.get(cur.node) ?? [];
    for (const edge of edges) {
      if (!visited.has(edge.to)) {
        visited.add(edge.to);
        queue.push({ node: edge.to, path: [...cur.path, edge] });
      }
    }
  }
  return [];
}

/**
 * Expands a landmark-level `travelRoute` into grounded XZ waypoints following
 * the real `ROAD_SPLINES` network so travelers naturally cross bridges and fords!
 */
export function buildTravelRouteWaypoints(route: readonly LandmarkId[]): Vec3[] {
  if (route.length < 2) return [];
  const rawPts: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < route.length; i++) {
    const from = route[i];
    const to = route[(i + 1) % route.length];
    const seg = findRoadSegmentPoints(from, to);
    for (let k = 0; k < seg.length; k++) {
      rawPts.push(seg[k]);
    }
  }
  if (rawPts.length === 0) return [];

  // Thin consecutive waypoints to >= 3.2m apart for crisp smooth walking
  const out: Vec3[] = [];
  const minStepSq = 3.2 * 3.2;
  for (let i = 0; i < rawPts.length; i++) {
    const p = rawPts[i];
    if (out.length === 0) {
      out.push({ x: p.x, y: getWalkableHeight(p.x, p.z), z: p.z });
      continue;
    }
    const prev = out[out.length - 1];
    if (distSqXZ(prev.x, prev.z, p.x, p.z) >= minStepSq) {
      out.push({ x: p.x, y: getWalkableHeight(p.x, p.z), z: p.z });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Pure Testable Autonomous NPC Social Engine (zero Three.js usage)
// Uses 2D Spatial Hash Grid (cellSize = 14m) for O(n) neighbor pairing.
// ---------------------------------------------------------------------------

export interface ActiveConversationInfo {
  pairId: string;
  a: NpcId;
  b: NpcId;
  speaker: NpcId;
  text: string;
  worldPos: Vec3;
  speakerName: string;
  remaining: number;
  turnIndex: number;
  totalTurns: number;
}

export interface SocialEnvContext {
  festival?: FestivalKind;
  weather?: WeatherKind;
  hour?: number;
}

export type NpcShelterMode = 'normal' | 'shelter' | 'night_home';

function hashNpcId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

function computeSpreadTarget(base: Vec3, npcId: string): { x: number; z: number } {
  const angle = hashNpcId(npcId) * Math.PI * 2;
  const radius = 0.85 + (hashNpcId(`${npcId}_r`) * 1.15);
  return {
    x: base.x + Math.cos(angle) * radius,
    z: base.z + Math.sin(angle) * radius,
  };
}

function getDoorExitPoint(spec: {
  center: Vec3;
  halfW: number;
  halfD: number;
  doorSide: 'south' | 'north' | 'east' | 'west';
}): { x: number; z: number } {
  const m = 2.0;
  if (spec.doorSide === 'south') return { x: spec.center.x, z: spec.center.z + spec.halfD + m };
  if (spec.doorSide === 'north') return { x: spec.center.x, z: spec.center.z - spec.halfD - m };
  if (spec.doorSide === 'east') return { x: spec.center.x + spec.halfW + m, z: spec.center.z };
  return { x: spec.center.x - spec.halfW - m, z: spec.center.z };
}

function getShelterDoorWaypoint(
  interiorId: string | undefined,
  agentPos: Vec3,
  finalTarget: { x: number; z: number },
): { x: number; z: number } {
  const interiors = getInteriorBounds();

  // First, if currently inside (or still inside the doorway threshold of) a DIFFERENT
  // interior building, finish exiting straight out through its doorway before turning!
  for (let i = 0; i < interiors.length; i++) {
    const spec = interiors[i];
    if (spec.id === interiorId) continue;
    const padX = spec.doorSide === 'east' || spec.doorSide === 'west' ? 1.5 : 0.4;
    const padZ = spec.doorSide === 'south' || spec.doorSide === 'north' ? 1.5 : 0.4;
    if (
      Math.abs(agentPos.x - spec.center.x) <= spec.halfW + padX &&
      Math.abs(agentPos.z - spec.center.z) <= spec.halfD + padZ
    ) {
      return getDoorExitPoint(spec);
    }
  }

  if (!interiorId) return finalTarget;
  const spec = interiors.find((b) => b.id === interiorId);
  if (!spec) return finalTarget;

  // Already inside the building footprint — walk straight to interior spot.
  const insideX = Math.abs(agentPos.x - spec.center.x) <= spec.halfW - 0.5;
  const insideZ = Math.abs(agentPos.z - spec.center.z) <= spec.halfD - 0.5;
  if (insideX && insideZ) return finalTarget;

  const doorMargin = 2.0;
  const cornerMargin = 1.6;
  const halfLane = spec.doorWidth * 0.34;
  const sideX =
    agentPos.x < spec.center.x
      ? spec.center.x - spec.halfW - cornerMargin
      : spec.center.x + spec.halfW + cornerMargin;
  const sideZ =
    agentPos.z < spec.center.z
      ? spec.center.z - spec.halfD - cornerMargin
      : spec.center.z + spec.halfD + cornerMargin;

  if (spec.doorSide === 'south') {
    const frontZ = spec.center.z + spec.halfD + doorMargin;
    if (agentPos.z < spec.center.z + spec.halfD + 0.8 && Math.abs(agentPos.x - spec.center.x) > halfLane) {
      return { x: sideX, z: frontZ };
    }
    if (Math.abs(agentPos.x - spec.center.x) > halfLane) {
      return { x: spec.center.x, z: frontZ };
    }
    return finalTarget;
  }
  if (spec.doorSide === 'north') {
    const frontZ = spec.center.z - spec.halfD - doorMargin;
    if (agentPos.z > spec.center.z - spec.halfD - 0.8 && Math.abs(agentPos.x - spec.center.x) > halfLane) {
      return { x: sideX, z: frontZ };
    }
    if (Math.abs(agentPos.x - spec.center.x) > halfLane) {
      return { x: spec.center.x, z: frontZ };
    }
    return finalTarget;
  }
  if (spec.doorSide === 'east') {
    const frontX = spec.center.x + spec.halfW + doorMargin;
    if (agentPos.x < spec.center.x + spec.halfW + 0.8 && Math.abs(agentPos.z - spec.center.z) > halfLane) {
      return { x: frontX, z: sideZ };
    }
    if (Math.abs(agentPos.z - spec.center.z) > halfLane) {
      return { x: frontX, z: spec.center.z };
    }
    return finalTarget;
  }
  const frontX = spec.center.x - spec.halfW - doorMargin;
  if (agentPos.x > spec.center.x - spec.halfW - 0.8 && Math.abs(agentPos.z - spec.center.z) > halfLane) {
    return { x: frontX, z: sideZ };
  }
  if (Math.abs(agentPos.z - spec.center.z) > halfLane) {
    return { x: frontX, z: spec.center.z };
  }
  return finalTarget;
}

interface InternalNpcAgent {
  def: NpcDef;
  waypoints: Vec3[];
  position: Vec3;
  yaw: number;
  targetYaw: number;
  state: NpcBehaviorState;
  shelterMode: NpcShelterMode;
  shelterTarget: { x: number; z: number } | null;
  shelterInteriorId: string | undefined;
  patrolIndex: number;
  idleTimer: number;
  waveTimer: number;
  selfCooldown: number;
  chatPartnerId: NpcId | null;
  pairId: string | null;
  currentBubbleText: string | null;
  walkPhase: number;
  isMoving: boolean;
}

interface ActiveConversationState {
  pairId: string;
  a: NpcId;
  b: NpcId;
  script: SelectedChatter;
  turnIndex: number;
  turnElapsed: number;
  phase: 'approaching' | 'chatting';
  approachElapsed: number;
  activeSpeaker: NpcId | null;
  witnessedCounted: boolean;
}

export interface NpcSocialCallbacks {
  onBubbleShow?: (event: NpcBubbleEvent) => void;
  onBubbleHide?: (npcId: NpcId) => void;
  onChatWitnessed?: (pairId: string, a: NpcId, b: NpcId) => void;
}

export class NpcSocialBrain {
  private readonly defs: readonly NpcDef[];
  private readonly agents = new Map<NpcId, InternalNpcAgent>();
  private readonly conversations = new Map<string, ActiveConversationState>();
  private readonly pairCooldowns = new Map<string, number>();
  private readonly recentScriptIds = new Set<string>();
  private readonly spatialGrid = new Map<string, InternalNpcAgent[]>();
  private readonly visibleBubbleSpeakers = new Set<NpcId>();
  private readonly defaultCollisionWorld: CollisionWorld;
  private readonly rng: () => number;
  private readonly callbacks: NpcSocialCallbacks;

  private convSeq = 0;
  private openingChatTriggered = false;
  private elapsedClock = 0;
  private lastPlayerPos: Vec3 = { x: 0, y: 4.2, z: -229 };

  constructor(
    defs: readonly NpcDef[] = NPCS,
    callbacks: NpcSocialCallbacks = {},
    rng: () => number = Math.random,
    collisionWorld?: CollisionWorld,
  ) {
    this.defs = defs;
    this.callbacks = callbacks;
    this.rng = rng;
    if (collisionWorld) {
      this.defaultCollisionWorld = collisionWorld;
    } else {
      this.defaultCollisionWorld = new CollisionWorld(8);
      buildStaticBaseColliders(this.defaultCollisionWorld);
    }
    this.initAgents();
  }

  private initAgents(): void {
    this.agents.clear();
    this.conversations.clear();
    this.pairCooldowns.clear();
    this.recentScriptIds.clear();
    this.spatialGrid.clear();
    this.visibleBubbleSpeakers.clear();
    this.openingChatTriggered = false;
    this.elapsedClock = 0;

    const bacNamDef = this.defs.find((d) => d.id === 'bac_nam');
    const coMayDef = this.defs.find((d) => d.id === 'co_may');

    for (const def of this.defs) {
      const roadWaypoints =
        def.isTraveler && def.travelRoute && def.travelRoute.length >= 2
          ? buildTravelRouteWaypoints(def.travelRoute)
          : [];
      const waypoints =
        roadWaypoints.length >= 2 ? roadWaypoints : def.patrolPoints;

      let patrolIndex = 0;
      if (roadWaypoints.length >= 2) {
        let bestDist = Infinity;
        for (let i = 0; i < roadWaypoints.length; i++) {
          const dSq = distSqXZ(
            def.homePos.x,
            def.homePos.z,
            roadWaypoints[i].x,
            roadWaypoints[i].z,
          );
          if (dSq < bestDist) {
            bestDist = dSq;
            patrolIndex = i;
          }
        }
      }

      const startPos: Vec3 = {
        x: def.homePos.x,
        y: getWalkableHeight(def.homePos.x, def.homePos.z),
        z: def.homePos.z,
      };

      let faceYaw = Math.atan2(0 - startPos.x, -229 - startPos.z);
      if (def.id === 'bac_nam' && coMayDef) {
        faceYaw = Math.atan2(
          coMayDef.homePos.x - startPos.x,
          coMayDef.homePos.z - startPos.z,
        );
      } else if (def.id === 'co_may' && bacNamDef) {
        faceYaw = Math.atan2(
          bacNamDef.homePos.x - startPos.x,
          bacNamDef.homePos.z - startPos.z,
        );
      } else if (waypoints.length > 1) {
        const nextIdx = (patrolIndex + 1) % waypoints.length;
        faceYaw = Math.atan2(
          waypoints[nextIdx].x - startPos.x,
          waypoints[nextIdx].z - startPos.z,
        );
      }

      this.agents.set(def.id, {
        def,
        waypoints,
        position: startPos,
        yaw: faceYaw,
        targetYaw: faceYaw,
        state: def.isTraveler && waypoints.length > 1 ? 'patrol' : 'idle',
        shelterMode: 'normal',
        shelterTarget: null,
        shelterInteriorId: undefined,
        patrolIndex,
        idleTimer:
          def.id === 'bac_nam' || def.id === 'co_may'
            ? 8.0
            : def.isTraveler
              ? 0.2
              : 2.0 + this.rng() * 5.0,
        waveTimer: 0,
        selfCooldown:
          def.id === 'bac_nam' || def.id === 'co_may'
            ? 5.0
            : def.homeLandmark === 'lang_an_yen'
              ? 10.0 + this.rng() * 6.0
              : 4.0 + this.rng() * 9.0,
        chatPartnerId: null,
        pairId: null,
        currentBubbleText: null,
        walkPhase: this.rng() * Math.PI * 2,
        isMoving: false,
      });
    }
  }

  reset(): void {
    this.initAgents();
  }

  private bubbleHeight(role: NpcDef['role']): number {
    return role === 'child' ? BUBBLE_HEIGHT_CHILD : BUBBLE_HEIGHT_ADULT;
  }

  private getHeadPos(agent: InternalNpcAgent): Vec3 {
    return {
      x: agent.position.x,
      y: agent.position.y + this.bubbleHeight(agent.def.role),
      z: agent.position.z,
    };
  }

  step(
    dt: number,
    _elapsedSec: number,
    playerPos: Vec3,
    phase: TimeOfDayPhase,
    collisionOrExtras?: CollisionWorld | WorldCollisionCircle[],
    envContext?: SocialEnvContext,
  ): void {
    const safeDt = Math.max(0, Math.min(0.1, dt));
    if (safeDt === 0) return;

    this.lastPlayerPos = playerPos;
    this.elapsedClock += safeDt;

    const collisionWorld =
      collisionOrExtras instanceof CollisionWorld
        ? collisionOrExtras
        : this.defaultCollisionWorld;
    const extraColliders = Array.isArray(collisionOrExtras)
      ? collisionOrExtras
      : undefined;

    for (const [key, val] of this.pairCooldowns.entries()) {
      const next = val - safeDt;
      if (next <= 0) this.pairCooldowns.delete(key);
      else this.pairCooldowns.set(key, next);
    }

    for (const agent of this.agents.values()) {
      if (agent.selfCooldown > 0) {
        agent.selfCooldown = Math.max(0, agent.selfCooldown - safeDt);
      }
      agent.isMoving = false;
    }

    // Trigger organic opening neighbor conversation between Bác Năm and Cô Mây (~3.5s after start)
    if (!this.openingChatTriggered && this.elapsedClock >= OPENING_CHAT_DELAY) {
      this.openingChatTriggered = true;
      this.forceStartConversation('bac_nam', 'co_may', phase, envContext);
    }

    // Update active conversations
    const toFinish: Array<{ pairId: string; wave: boolean }> = [];
    for (const conv of this.conversations.values()) {
      const a = this.agents.get(conv.a);
      const b = this.agents.get(conv.b);
      if (!a || !b) {
        toFinish.push({ pairId: conv.pairId, wave: false });
        continue;
      }

      if (conv.phase === 'approaching') {
        conv.approachElapsed += safeDt;
        const dx = b.position.x - a.position.x;
        const dz = b.position.z - a.position.z;
        const dist = Math.hypot(dx, dz) || 0.001;

        if (dist <= CHAT_STAND_DIST + 0.35 || conv.approachElapsed >= SEEK_CHAT_TIMEOUT) {
          conv.phase = 'chatting';
          conv.turnIndex = 0;
          conv.turnElapsed = 0;
          a.state = 'talking';
          b.state = 'talking';
          a.targetYaw = Math.atan2(dx, dz);
          b.targetYaw = Math.atan2(-dx, -dz);
          this.advanceConversationSpeaker(conv, a, b);
        } else {
          const midX = (a.position.x + b.position.x) * 0.5;
          const midZ = (a.position.z + b.position.z) * 0.5;
          const nx = dx / dist;
          const nz = dz / dist;
          const halfGap = CHAT_STAND_DIST * 0.4;
          this.moveAgentToward(
            a,
            midX - nx * halfGap,
            midZ - nz * halfGap,
            safeDt,
            collisionWorld,
            extraColliders,
            1.0,
          );
          this.moveAgentToward(
            b,
            midX + nx * halfGap,
            midZ + nz * halfGap,
            safeDt,
            collisionWorld,
            extraColliders,
            1.0,
          );
        }
      } else {
        const dx = b.position.x - a.position.x;
        const dz = b.position.z - a.position.z;
        a.targetYaw = Math.atan2(dx, dz);
        b.targetYaw = Math.atan2(-dx, -dz);

        if (!conv.witnessedCounted) {
          const midX = (a.position.x + b.position.x) * 0.5;
          const midZ = (a.position.z + b.position.z) * 0.5;
          if (
            distSqXZ(playerPos.x, playerPos.z, midX, midZ) <=
            PLAYER_WITNESS_DIST * PLAYER_WITNESS_DIST
          ) {
            conv.witnessedCounted = true;
            this.callbacks.onChatWitnessed?.(conv.pairId, conv.a, conv.b);
          }
        }

        const line = conv.script.lines[conv.turnIndex];
        if (!line) {
          toFinish.push({ pairId: conv.pairId, wave: true });
          continue;
        }

        conv.turnElapsed += safeDt;
        if (conv.turnElapsed >= line.duration) {
          const prevSpeaker = conv.activeSpeaker;
          if (prevSpeaker) {
            const prevAgent = this.agents.get(prevSpeaker);
            if (prevAgent) prevAgent.currentBubbleText = null;
            this.hideBubbleIfVisible(prevSpeaker);
          }
          conv.turnIndex += 1;
          conv.turnElapsed = 0;

          if (conv.turnIndex >= conv.script.lines.length) {
            toFinish.push({ pairId: conv.pairId, wave: true });
          } else {
            this.advanceConversationSpeaker(conv, a, b);
          }
        }
      }
    }

    for (const item of toFinish) {
      this.endConversation(item.pairId, item.wave);
    }

    // O(n) neighbor pairing using 2D Spatial Hash Grid (cellSize = 14m)
    this.tryPairNearbyNpcs(phase, envContext);

    const isRainOrFlood = envContext?.weather === 'rain' || envContext?.weather === 'flood';
    const hour = envContext?.hour;
    const isLateNight =
      hour !== undefined ? hour >= 22 || hour < 5 : phase === 'night' && false;

    // Update individual NPC locomotion, rain shelter, night home & idle timers
    for (const agent of this.agents.values()) {
      const canSeekShelter = !agent.def.isStoryNpc && !agent.def.isTraveler;
      const desiredShelter: NpcShelterMode = !canSeekShelter
        ? 'normal'
        : isRainOrFlood
          ? 'shelter'
          : isLateNight
            ? 'night_home'
            : 'normal';

      if (desiredShelter !== agent.shelterMode) {
        agent.shelterMode = desiredShelter;
        if (desiredShelter === 'shelter') {
          const shelter = getShelterForLandmark(agent.def.homeLandmark);
          agent.shelterTarget = computeSpreadTarget(shelter.position, agent.def.id);
          agent.shelterInteriorId = shelter.interiorId;
        } else if (desiredShelter === 'night_home') {
          const nightHome = getNightHomeForLandmark(agent.def.homeLandmark);
          agent.shelterTarget = computeSpreadTarget(nightHome.position, agent.def.id);
          agent.shelterInteriorId = nightHome.interiorId;
        } else {
          agent.shelterTarget = null;
          agent.shelterInteriorId = undefined;
        }
      }

      if (
        agent.shelterMode !== 'normal' &&
        agent.shelterTarget &&
        agent.state !== 'talking_player' &&
        agent.state !== 'talking' &&
        agent.state !== 'seek_chat'
      ) {
        const steerTarget = getShelterDoorWaypoint(
          agent.shelterInteriorId,
          agent.position,
          agent.shelterTarget,
        );
        const arrived = this.moveAgentToward(
          agent,
          steerTarget.x,
          steerTarget.z,
          safeDt,
          collisionWorld,
          extraColliders,
          1.15,
        );
        const atFinal =
          arrived && steerTarget.x === agent.shelterTarget.x && steerTarget.z === agent.shelterTarget.z;
        agent.state = atFinal ? 'idle' : 'patrol';
        agent.yaw = lerpAngle(agent.yaw, agent.targetYaw, safeDt * 6.5);
        agent.position.y = getWalkableHeight(agent.position.x, agent.position.z);
        continue;
      }

      switch (agent.state) {
        case 'idle': {
          agent.idleTimer -= safeDt;
          if (agent.idleTimer <= 0 && agent.waypoints.length > 1) {
            agent.patrolIndex = (agent.patrolIndex + 1) % agent.waypoints.length;
            agent.state = 'patrol';
          }
          break;
        }
        case 'patrol': {
          const target = agent.waypoints[agent.patrolIndex];
          if (!target) {
            agent.state = 'idle';
            agent.idleTimer = 3.0;
            break;
          }
          const arrived = this.moveAgentToward(
            agent,
            target.x,
            target.z,
            safeDt,
            collisionWorld,
            extraColliders,
            1.0,
          );
          if (arrived) {
            if (agent.def.isTraveler) {
              // Travelers walk smoothly from road waypoint to road waypoint!
              agent.patrolIndex = (agent.patrolIndex + 1) % agent.waypoints.length;
              // Tiny pause only at major turns / route wraps
              if (agent.patrolIndex === 0) {
                agent.state = 'idle';
                agent.idleTimer = 1.8 + this.rng() * 2.2;
              }
            } else {
              agent.state = 'idle';
              agent.idleTimer = 3.2 + this.rng() * 5.0;
            }
          }
          break;
        }
        case 'wave': {
          agent.waveTimer -= safeDt;
          if (agent.waveTimer <= 0) {
            if (agent.def.isTraveler && agent.waypoints.length > 1) {
              agent.state = 'patrol';
            } else {
              agent.state = 'idle';
              agent.idleTimer = 2.0 + this.rng() * 3.5;
            }
          }
          break;
        }
        case 'talking_player': {
          const dx = playerPos.x - agent.position.x;
          const dz = playerPos.z - agent.position.z;
          agent.targetYaw = Math.atan2(dx, dz);
          break;
        }
        case 'seek_chat':
        case 'talking':
          break;
      }

      agent.yaw = lerpAngle(agent.yaw, agent.targetYaw, safeDt * 6.5);
      agent.position.y = getWalkableHeight(agent.position.x, agent.position.z);
    }

    // Enforce bubble cap: keep at most 4 closest active chats within 38m visible
    this.syncVisibleBubbles(playerPos);
  }

  private advanceConversationSpeaker(
    conv: ActiveConversationState,
    a: InternalNpcAgent,
    b: InternalNpcAgent,
  ): void {
    const line = conv.script.lines[conv.turnIndex];
    if (!line) return;
    const speakerAgent = line.speaker === 'a' ? a : b;
    conv.activeSpeaker = speakerAgent.def.id;
    speakerAgent.currentBubbleText = line.text;
  }

  private hideBubbleIfVisible(npcId: NpcId): void {
    if (this.visibleBubbleSpeakers.delete(npcId)) {
      this.callbacks.onBubbleHide?.(npcId);
    }
  }

  private syncVisibleBubbles(playerPos: Vec3): void {
    const candidates: Array<{
      distSq: number;
      event: NpcBubbleEvent;
    }> = [];

    for (const conv of this.conversations.values()) {
      if (conv.phase !== 'chatting' || !conv.activeSpeaker) continue;
      const line = conv.script.lines[conv.turnIndex];
      const speakerAgent = this.agents.get(conv.activeSpeaker);
      if (!line || !speakerAgent) continue;

      const dSq = distSqXZ(
        playerPos.x,
        playerPos.z,
        speakerAgent.position.x,
        speakerAgent.position.z,
      );
      if (dSq > BUBBLE_MAX_DIST_SQ) continue;

      candidates.push({
        distSq: dSq,
        event: {
          npcId: speakerAgent.def.id,
          speakerName: speakerAgent.def.nameVi,
          text: line.text,
          worldPos: this.getHeadPos(speakerAgent),
          duration: line.duration,
          remaining: Math.max(0, line.duration - conv.turnElapsed),
          pairId: conv.pairId,
          turnIndex: conv.turnIndex,
          totalTurns: conv.script.lines.length,
        },
      });
    }

    candidates.sort((a, b) => a.distSq - b.distSq);
    const desired = candidates.slice(0, BUBBLE_MAX_ACTIVE);
    const desiredIds = new Set<NpcId>(desired.map((d) => d.event.npcId));

    for (const oldId of Array.from(this.visibleBubbleSpeakers)) {
      if (!desiredIds.has(oldId)) {
        this.visibleBubbleSpeakers.delete(oldId);
        this.callbacks.onBubbleHide?.(oldId);
      }
    }

    for (let i = 0; i < desired.length; i++) {
      const ev = desired[i].event;
      this.visibleBubbleSpeakers.add(ev.npcId);
      this.callbacks.onBubbleShow?.(ev);
    }
  }

  private tryPairNearbyNpcs(phase: TimeOfDayPhase, envContext?: SocialEnvContext): void {
    this.spatialGrid.clear();
    const invCell = 1 / SPATIAL_CELL_SIZE;
    const free: InternalNpcAgent[] = [];

    for (const agent of this.agents.values()) {
      if (
        (agent.state === 'idle' || agent.state === 'patrol') &&
        agent.shelterMode === 'normal' &&
        agent.selfCooldown <= 0
      ) {
        free.push(agent);
        const cx = Math.floor(agent.position.x * invCell);
        const cz = Math.floor(agent.position.z * invCell);
        const key = cellKey2D(cx, cz);
        let bucket = this.spatialGrid.get(key);
        if (!bucket) {
          bucket = [];
          this.spatialGrid.set(key, bucket);
        }
        bucket.push(agent);
      }
    }

    const socialRadiusSq = SOCIAL_RADIUS * SOCIAL_RADIUS;

    for (let i = 0; i < free.length; i++) {
      const a = free[i];
      if (a.state !== 'idle' && a.state !== 'patrol') continue;

      const cx = Math.floor(a.position.x * invCell);
      const cz = Math.floor(a.position.z * invCell);

      let bestPartner: InternalNpcAgent | null = null;
      let bestScore = Infinity;

      for (let ox = -1; ox <= 1; ox++) {
        for (let oz = -1; oz <= 1; oz++) {
          const bucket = this.spatialGrid.get(cellKey2D(cx + ox, cz + oz));
          if (!bucket) continue;

          for (let k = 0; k < bucket.length; k++) {
            const b = bucket[k];
            if (b === a) continue;
            if (b.state !== 'idle' && b.state !== 'patrol') continue;
            if (this.pairCooldowns.has(pairKey(a.def.id, b.def.id))) continue;

            const dSq = distSqXZ(
              a.position.x,
              a.position.z,
              b.position.x,
              b.position.z,
            );
            if (dSq > socialRadiusSq) continue;

            const dist = Math.sqrt(dSq);
            const affinityBonus =
              a.def.socialAffinity.includes(b.def.id) ||
              b.def.socialAffinity.includes(a.def.id)
                ? -2.0
                : 0;
            const score = dist + affinityBonus;
            if (score < bestScore) {
              bestScore = score;
              bestPartner = b;
            }
          }
        }
      }

      if (bestPartner) {
        this.startConversation(a, bestPartner, phase, envContext);
      }
    }
  }

  forceStartConversation(
    aId: NpcId,
    bId: NpcId,
    phase: TimeOfDayPhase,
    envContext?: SocialEnvContext,
  ): boolean {
    const a = this.agents.get(aId);
    const b = this.agents.get(bId);
    if (!a || !b) return false;
    if (a.state === 'talking_player' || b.state === 'talking_player') return false;
    if (a.pairId) this.endConversation(a.pairId, false);
    if (b.pairId) this.endConversation(b.pairId, false);
    this.startConversation(a, b, phase, envContext);
    return true;
  }

  private startConversation(
    a: InternalNpcAgent,
    b: InternalNpcAgent,
    phase: TimeOfDayPhase,
    envContext?: SocialEnvContext,
  ): void {
    const region = a.def.homeLandmark;
    const isTraveler = Boolean(a.def.isTraveler || b.def.isTraveler);

    const script = pickChatterScript(
      a.def.id,
      b.def.id,
      phase,
      this.rng,
      this.recentScriptIds,
      {
        region,
        roleA: a.def.role,
        roleB: b.def.role,
        festival: envContext?.festival,
        weather: envContext?.weather,
        isTraveler,
      },
    );
    this.recentScriptIds.add(script.id);
    if (this.recentScriptIds.size > 20) {
      const first = this.recentScriptIds.values().next().value;
      if (first) this.recentScriptIds.delete(first);
    }

    this.convSeq += 1;
    const pairId = `conv_${this.convSeq}_${a.def.id}_${b.def.id}`;

    a.state = 'seek_chat';
    b.state = 'seek_chat';
    a.chatPartnerId = b.def.id;
    b.chatPartnerId = a.def.id;
    a.pairId = pairId;
    b.pairId = pairId;
    a.currentBubbleText = null;
    b.currentBubbleText = null;

    this.conversations.set(pairId, {
      pairId,
      a: a.def.id,
      b: b.def.id,
      script,
      turnIndex: 0,
      turnElapsed: 0,
      phase: 'approaching',
      approachElapsed: 0,
      activeSpeaker: null,
      witnessedCounted: false,
    });
  }

  private endConversation(pairId: string, withWave: boolean): void {
    const conv = this.conversations.get(pairId);
    if (!conv) return;
    this.conversations.delete(pairId);

    const a = this.agents.get(conv.a);
    const b = this.agents.get(conv.b);
    const cooldown =
      PAIR_COOLDOWN_MIN + this.rng() * (PAIR_COOLDOWN_MAX - PAIR_COOLDOWN_MIN);
    this.pairCooldowns.set(pairKey(conv.a, conv.b), cooldown);

    if (conv.activeSpeaker) {
      this.hideBubbleIfVisible(conv.activeSpeaker);
    }

    for (const agent of [a, b]) {
      if (!agent) continue;
      agent.chatPartnerId = null;
      agent.pairId = null;
      agent.currentBubbleText = null;
      agent.selfCooldown =
        SELF_COOLDOWN_MIN + this.rng() * (SELF_COOLDOWN_MAX - SELF_COOLDOWN_MIN);
      if (agent.state !== 'talking_player') {
        if (withWave) {
          agent.state = 'wave';
          agent.waveTimer = WAVE_DURATION;
        } else if (agent.def.isTraveler && agent.waypoints.length > 1) {
          agent.state = 'patrol';
        } else {
          agent.state = 'idle';
          agent.idleTimer = 1.8 + this.rng() * 2.5;
        }
      }
    }
  }

  beginPlayerInteraction(npcId: NpcId, playerPos: Vec3): void {
    const agent = this.agents.get(npcId);
    if (!agent) return;
    if (agent.pairId) {
      this.endConversation(agent.pairId, false);
    }
    if (agent.currentBubbleText) {
      agent.currentBubbleText = null;
      this.hideBubbleIfVisible(npcId);
    }
    agent.state = 'talking_player';
    agent.targetYaw = Math.atan2(
      playerPos.x - agent.position.x,
      playerPos.z - agent.position.z,
    );
  }

  endPlayerInteraction(npcId: NpcId): void {
    const agent = this.agents.get(npcId);
    if (!agent) return;
    if (agent.state === 'talking_player') {
      if (agent.def.isTraveler && agent.waypoints.length > 1) {
        agent.state = 'patrol';
      } else {
        agent.state = 'idle';
        agent.idleTimer = 2.6 + this.rng() * 2.4;
      }
      agent.selfCooldown = Math.max(agent.selfCooldown, 4.5);
    }
  }

  private moveAgentToward(
    agent: InternalNpcAgent,
    tx: number,
    tz: number,
    dt: number,
    collisionWorld: CollisionWorld,
    extraColliders: WorldCollisionCircle[] | undefined,
    speedMult: number,
  ): boolean {
    const dx = tx - agent.position.x;
    const dz = tz - agent.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < (agent.def.isTraveler ? 0.9 : 0.35)) return true;

    const speed = agent.def.walkSpeed * speedMult;
    const stepLen = Math.min(dist, speed * dt);
    let nx = agent.position.x + (dx / dist) * stepLen;
    let nz = agent.position.z + (dz / dist) * stepLen;

    const resolved = collisionWorld.resolveCircleMove(nx, nz, NPC_RADIUS, 3);
    nx = resolved.x;
    nz = resolved.z;

    if (extraColliders && extraColliders.length > 0) {
      for (let i = 0; i < extraColliders.length; i++) {
        const c = extraColliders[i];
        const rx = nx - c.x;
        const rz = nz - c.z;
        const minD = c.radius + NPC_RADIUS;
        const d = Math.hypot(rx, rz);
        if (d < minD) {
          const push = minD - d;
          if (d > 1e-4) {
            nx += (rx / d) * push;
            nz += (rz / d) * push;
          } else {
            nx += push;
          }
        }
      }
    }

    if (!collisionWorld.getCount()) {
      for (let i = 0; i < STATIC_COLLIDERS.length; i++) {
        const c = STATIC_COLLIDERS[i];
        const rx = nx - c.x;
        const rz = nz - c.z;
        const minD = c.radius + NPC_RADIUS;
        const d = Math.hypot(rx, rz);
        if (d < minD) {
          const push = minD - d;
          if (d > 1e-4) {
            nx += (rx / d) * push;
            nz += (rz / d) * push;
          } else {
            nx += push;
          }
        }
      }
    }

    const clamped = clampToPlayableWorld(nx, nz);
    agent.position.x = clamped.x;
    agent.position.z = clamped.z;
    agent.position.y = getWalkableHeight(clamped.x, clamped.z);
    agent.targetYaw = Math.atan2(dx, dz);
    agent.walkPhase += dt * (4.2 + speed * 1.4);
    agent.isMoving = true;
    return false;
  }

  getNpcPosition(id: NpcId): Vec3 | null {
    const a = this.agents.get(id);
    return a ? { ...a.position } : null;
  }

  getNpcState(id: NpcId): NpcBehaviorState | null {
    return this.agents.get(id)?.state ?? null;
  }

  getNpcShelterMode(id: NpcId): NpcShelterMode {
    return this.agents.get(id)?.shelterMode ?? 'normal';
  }

  getNpcWalkMetrics(id: NpcId): { walkPhase: number; isMoving: boolean } {
    const a = this.agents.get(id);
    return a
      ? { walkPhase: a.walkPhase, isMoving: a.isMoving }
      : { walkPhase: 0, isMoving: false };
  }

  getNpcYaw(id: NpcId): number {
    return this.agents.get(id)?.yaw ?? 0;
  }

  getSnapshots(): NpcRuntimeSnapshot[] {
    const out: NpcRuntimeSnapshot[] = [];
    for (const agent of this.agents.values()) {
      out.push({
        id: agent.def.id,
        nameVi: agent.def.nameVi,
        titleVi: agent.def.titleVi,
        state: agent.state,
        position: { ...agent.position },
        yaw: agent.yaw,
        chatPartnerId: agent.chatPartnerId,
        currentBubbleText: agent.currentBubbleText,
      });
    }
    return out;
  }

  getActiveConversations(playerPos: Vec3 = this.lastPlayerPos): ActiveConversationInfo[] {
    const items: Array<{ distSq: number; info: ActiveConversationInfo }> = [];
    for (const conv of this.conversations.values()) {
      if (conv.phase !== 'chatting' || !conv.activeSpeaker) continue;
      const line = conv.script.lines[conv.turnIndex];
      const speakerAgent = this.agents.get(conv.activeSpeaker);
      if (!line || !speakerAgent) continue;

      const dSq = distSqXZ(
        playerPos.x,
        playerPos.z,
        speakerAgent.position.x,
        speakerAgent.position.z,
      );
      if (dSq > BUBBLE_MAX_DIST_SQ) continue;

      items.push({
        distSq: dSq,
        info: {
          pairId: conv.pairId,
          a: conv.a,
          b: conv.b,
          speaker: conv.activeSpeaker,
          text: line.text,
          worldPos: this.getHeadPos(speakerAgent),
          speakerName: speakerAgent.def.nameVi,
          remaining: Math.max(0, line.duration - conv.turnElapsed),
          turnIndex: conv.turnIndex,
          totalTurns: conv.script.lines.length,
        },
      });
    }
    items.sort((a, b) => a.distSq - b.distSq);
    return items.slice(0, BUBBLE_MAX_ACTIVE).map((x) => x.info);
  }

  getTotalConversationCount(): number {
    return this.conversations.size;
  }
}

// ---------------------------------------------------------------------------
// Canvas badge sprite helper (100% offline, crisp Vietnamese indicator icons)
// ---------------------------------------------------------------------------

function createBadgeTexture(
  symbol: string,
  bgColor: string,
  textColor: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 128);
    const grad = ctx.createRadialGradient(64, 64, 18, 64, 64, 58);
    grad.addColorStop(0, bgColor);
    grad.addColorStop(0.62, bgColor);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(64, 64, 58, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = bgColor;
    ctx.strokeStyle = '#fff9eb';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(64, 64, 38, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = textColor;
    ctx.font = 'bold 54px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(symbol, 64, 68);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

interface NpcVisualRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  shadowMeshes: THREE.Mesh[];
  castShadowEnabled: boolean;
  pinwheel?: THREE.Group;
  indicatorSprite: THREE.Sprite;
  indicatorBaseY: number;
  currentBadge: 'none' | 'available' | 'ready' | 'chat' | 'sick';
}

export const MARKET_MERCHANT_ID = 'thuong_nhan_bi_an';

// ---------------------------------------------------------------------------
// 3D Stylized Vietnamese NPC Manager (105 NPCs + market-day merchant, full LODs)
// ---------------------------------------------------------------------------

export class NpcManager {
  private readonly scene: THREE.Scene;
  private readonly store: GameStateStore;
  private readonly questSystem: QuestSystem;
  private readonly brain: NpcSocialBrain;
  private readonly rigs = new Map<NpcId, NpcVisualRig>();
  private readonly geoPool = new Map<string, THREE.BufferGeometry>();
  private readonly matPool = new Map<string, THREE.Material>();
  private readonly badgeTextures: Record<
    'available' | 'ready' | 'chat' | 'sick' | 'merchant',
    THREE.CanvasTexture
  >;
  private readonly unsubs: Array<() => void> = [];
  private animFrameCounter = 0;
  private merchantRoot: THREE.Group | null = null;
  private merchantBadgeSprite: THREE.Sprite | null = null;
  private merchantVisible = false;

  constructor(
    scene: THREE.Scene,
    store: GameStateStore,
    questSystem: QuestSystem,
    collisionWorld?: CollisionWorld,
  ) {
    this.scene = scene;
    this.store = store;
    this.questSystem = questSystem;

    this.badgeTextures = {
      available: createBadgeTexture('!', '#e8a838', '#2a1a06'),
      ready: createBadgeTexture('?', '#38a87e', '#f7fff8'),
      chat: createBadgeTexture('···', '#fff1d6', '#5a4326'),
      sick: createBadgeTexture('✚', '#f7efe1', '#c85a44'),
      merchant: createBadgeTexture('★', '#e8b84a', '#2a1a06'),
    };

    const bus = this.store.getEventBus();
    this.brain = new NpcSocialBrain(
      NPCS,
      {
        onBubbleShow: (ev) => bus.emit('npc:bubble:show', ev),
        onBubbleHide: (npcId) => bus.emit('npc:bubble:hide', { npcId }),
        onChatWitnessed: () => {
          this.store.incrementNpcChatsWitnessed();
        },
      },
      Math.random,
      collisionWorld,
    );

    this.buildAllNpcMeshes();
    this.buildMarketMerchant();
    this.setMarketMerchantVisible(this.store.getSnapshot().isMarketMerchantActive);
    this.syncFromState();

    this.unsubs.push(
      bus.on('quest:updated', () => this.refreshIndicators()),
      bus.on('calendar:changed', () => {
        this.setMarketMerchantVisible(this.store.getSnapshot().isMarketMerchantActive);
      }),
    );
  }

  private getGeo<T extends THREE.BufferGeometry>(key: string, create: () => T): T {
    const existing = this.geoPool.get(key);
    if (existing) return existing as T;
    const g = create();
    this.geoPool.set(key, g);
    return g;
  }

  private getStdMat(
    color: string,
    roughness = 0.82,
    metalness = 0,
    doubleSide = false,
    emissive?: string,
    emissiveIntensity = 0,
  ): THREE.MeshStandardMaterial {
    const key = `std|${color}|${roughness}|${metalness}|${doubleSide ? 1 : 0}|${emissive ?? ''}|${emissiveIntensity}`;
    const existing = this.matPool.get(key);
    if (existing) return existing as THREE.MeshStandardMaterial;
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
      ...(emissive ? { emissive, emissiveIntensity } : {}),
    });
    this.matPool.set(key, mat);
    return mat;
  }

  private buildAllNpcMeshes(): void {
    const skinMat = this.getStdMat('#e9c4a6', 0.78, 0);
    const hairMat = this.getStdMat('#2b2420', 0.85, 0);
    const nonLaMat = this.getStdMat('#d9b97e', 0.86, 0, true);
    const woodMat = this.getStdMat('#7a5230', 0.82, 0);
    const scrollPaperMat = this.getStdMat('#f3ead3', 0.78, 0);
    const celadonMat = this.getStdMat('#8bb8a8', 0.35, 0.08);
    const teapotMat = this.getStdMat('#9c5439', 0.45, 0);
    const teacupMat = this.getStdMat('#f2ead8', 0.35, 0);
    const herbLeafMat = this.getStdMat('#4d9c5a', 0.9, 0);
    const lanternGlowMat = this.getStdMat('#ffbe66', 0.55, 0, false, '#f59e0b', 0.85);
    const bladeMatA = this.getStdMat('#e85d5d', 0.6, 0);
    const bladeMatB = this.getStdMat('#5fa365', 0.6, 0);

    const shadowMat = new THREE.MeshBasicMaterial({
      color: '#1b2416',
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    this.matPool.set('basic|shadow', shadowMat);

    const eyeMat = new THREE.MeshBasicMaterial({ color: '#1c1816' });
    this.matPool.set('basic|eye', eyeMat);

    const shadowGeo = this.getGeo('shadow', () => new THREE.CircleGeometry(0.56, 12));
    const headGeo = this.getGeo('head', () => new THREE.SphereGeometry(0.24, 12, 10));
    const eyeGeo = this.getGeo('eye', () => new THREE.SphereGeometry(0.025, 6, 5));
    const armGeo = this.getGeo('arm', () => new THREE.CylinderGeometry(0.075, 0.065, 0.56, 7));
    const handGeo = this.getGeo('hand', () => new THREE.SphereGeometry(0.062, 7, 6));
    const skirtGeo = this.getGeo('skirt', () => new THREE.CylinderGeometry(0.24, 0.37, 0.92, 10));
    const torsoGeo = this.getGeo('torso', () => new THREE.CylinderGeometry(0.22, 0.26, 0.54, 10));
    const sashGeo = this.getGeo('sash', () => new THREE.TorusGeometry(0.245, 0.042, 6, 14));
    const collarGeo = this.getGeo('collar', () => new THREE.TorusGeometry(0.16, 0.032, 5, 10));
    const nonLaGeo = this.getGeo('non_la', () => new THREE.ConeGeometry(0.46, 0.28, 14, 1, true));
    const khanCapGeo = this.getGeo('khan_cap', () => new THREE.CylinderGeometry(0.21, 0.23, 0.14, 12));
    const khanBandGeo = this.getGeo('khan_band', () => new THREE.TorusGeometry(0.22, 0.048, 6, 14));
    const beretGeo = this.getGeo('beret', () => new THREE.CylinderGeometry(0.24, 0.20, 0.09, 12));
    const hairCapGeo = this.getGeo(
      'hair_cap',
      () => new THREE.SphereGeometry(0.248, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58),
    );
    const bunGeo = this.getGeo('bun', () => new THREE.SphereGeometry(0.095, 8, 6));
    const pinGeo = this.getGeo('pin', () => new THREE.CylinderGeometry(0.012, 0.012, 0.26, 5));

    const basketGeo = this.getGeo('basket', () => new THREE.CylinderGeometry(0.16, 0.12, 0.18, 9));
    const herbsGeo = this.getGeo('herbs', () => new THREE.SphereGeometry(0.14, 7, 5));
    const scrollGeo = this.getGeo('scroll', () => new THREE.CylinderGeometry(0.075, 0.075, 0.72, 8));
    const smallScrollGeo = this.getGeo('small_scroll', () => new THREE.CylinderGeometry(0.038, 0.038, 0.42, 7));
    const trayGeo = this.getGeo('tray', () => new THREE.CylinderGeometry(0.22, 0.20, 0.03, 10));
    const potGeo = this.getGeo('pot', () => new THREE.SphereGeometry(0.075, 8, 7));
    const cupGeo = this.getGeo('cup', () => new THREE.CylinderGeometry(0.035, 0.025, 0.05, 7));
    const silkBoltGeo = this.getGeo('silk_bolt', () => new THREE.CylinderGeometry(0.09, 0.09, 0.42, 10));
    const stickGeo = this.getGeo('stick', () => new THREE.CylinderGeometry(0.014, 0.014, 0.36, 5));
    const lanternGeo = this.getGeo('lantern', () => new THREE.SphereGeometry(0.11, 8, 7));
    const longStickGeo = this.getGeo('long_stick', () => new THREE.CylinderGeometry(0.014, 0.014, 0.55, 5));
    const bladeGeo = this.getGeo('pinwheel_blade', () => new THREE.BoxGeometry(0.24, 0.055, 0.015));
    const oarShaftGeo = this.getGeo('oar_shaft', () => new THREE.CylinderGeometry(0.025, 0.028, 1.85, 6));
    const oarBladeGeo = this.getGeo('oar_blade', () => new THREE.BoxGeometry(0.16, 0.48, 0.035));
    const beadsGeo = this.getGeo('beads', () => new THREE.TorusGeometry(0.18, 0.026, 6, 12));
    const vaseGeo = this.getGeo('vase', () => new THREE.CylinderGeometry(0.06, 0.095, 0.26, 9));
    const fluteGeo = this.getGeo('flute', () => new THREE.CylinderGeometry(0.018, 0.018, 0.52, 6));
    const fanGeo = this.getGeo('fan', () => new THREE.BoxGeometry(0.26, 0.16, 0.018));
    const packGeo = this.getGeo('pack', () => new THREE.BoxGeometry(0.32, 0.36, 0.16));

    for (const def of NPCS) {
      const root = new THREE.Group();
      root.name = `npc_${def.id}`;
      const scale = def.role === 'child' ? 0.78 : def.id === 'ong_dia' ? 1.06 : 1.0;
      const shadowMeshes: THREE.Mesh[] = [];

      const shadow = new THREE.Mesh(shadowGeo, shadowMat);
      shadow.rotation.x = -Math.PI * 0.5;
      shadow.position.y = 0.03;
      root.add(shadow);

      const bodyPivot = new THREE.Group();
      bodyPivot.scale.setScalar(scale);
      root.add(bodyPivot);

      const primaryMat = this.getStdMat(def.primaryColor, 0.82, 0);
      const secondaryMat = this.getStdMat(def.secondaryColor, 0.76, 0);

      const skirt = new THREE.Mesh(skirtGeo, primaryMat);
      skirt.position.y = 0.46;
      skirt.receiveShadow = true;
      shadowMeshes.push(skirt);
      bodyPivot.add(skirt);

      const torso = new THREE.Mesh(torsoGeo, primaryMat);
      torso.position.y = 1.08;
      torso.receiveShadow = true;
      shadowMeshes.push(torso);
      bodyPivot.add(torso);

      const sash = new THREE.Mesh(sashGeo, secondaryMat);
      sash.rotation.x = Math.PI * 0.5;
      sash.position.y = 0.88;
      bodyPivot.add(sash);

      const collar = new THREE.Mesh(collarGeo, secondaryMat);
      collar.rotation.x = Math.PI * 0.5;
      collar.position.y = 1.33;
      bodyPivot.add(collar);

      const leftArm = new THREE.Group();
      leftArm.position.set(-0.27, 1.28, 0);
      const lSleeve = new THREE.Mesh(armGeo, primaryMat);
      lSleeve.position.y = -0.24;
      shadowMeshes.push(lSleeve);
      leftArm.add(lSleeve);
      const lHand = new THREE.Mesh(handGeo, skinMat);
      lHand.position.y = -0.52;
      leftArm.add(lHand);
      bodyPivot.add(leftArm);

      const rightArm = new THREE.Group();
      rightArm.position.set(0.27, 1.28, 0);
      const rSleeve = new THREE.Mesh(armGeo, primaryMat);
      rSleeve.position.y = -0.24;
      shadowMeshes.push(rSleeve);
      rightArm.add(rSleeve);
      const rHand = new THREE.Mesh(handGeo, skinMat);
      rHand.position.y = -0.52;
      rightArm.add(rHand);
      bodyPivot.add(rightArm);

      const headGroup = new THREE.Group();
      headGroup.position.y = 1.56;
      const head = new THREE.Mesh(headGeo, skinMat);
      shadowMeshes.push(head);
      headGroup.add(head);

      const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
      eyeL.position.set(-0.075, 0.02, 0.21);
      headGroup.add(eyeL);
      const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
      eyeR.position.set(0.075, 0.02, 0.21);
      headGroup.add(eyeR);

      if (def.hatStyle === 'non_la') {
        const cone = new THREE.Mesh(nonLaGeo, nonLaMat);
        cone.position.y = 0.21;
        shadowMeshes.push(cone);
        headGroup.add(cone);
      } else if (def.hatStyle === 'khan_dong') {
        const cap = new THREE.Mesh(khanCapGeo, secondaryMat);
        cap.position.y = 0.14;
        headGroup.add(cap);
        const band = new THREE.Mesh(khanBandGeo, primaryMat);
        band.rotation.x = Math.PI * 0.5;
        band.position.y = 0.11;
        headGroup.add(band);
      } else if (def.hatStyle === 'beret') {
        const beret = new THREE.Mesh(beretGeo, secondaryMat);
        beret.position.set(0.03, 0.19, -0.02);
        beret.rotation.z = -0.22;
        shadowMeshes.push(beret);
        headGroup.add(beret);
      } else if (def.hatStyle === 'none') {
        const hairCap = new THREE.Mesh(hairCapGeo, hairMat);
        hairCap.position.y = 0.02;
        headGroup.add(hairCap);
        const bun = new THREE.Mesh(bunGeo, hairMat);
        bun.position.set(0, 0.12, -0.22);
        headGroup.add(bun);
        if (def.id === 'co_may') {
          const pin = new THREE.Mesh(pinGeo, secondaryMat);
          pin.rotation.z = 1.1;
          pin.position.set(0.02, 0.13, -0.24);
          headGroup.add(pin);
        }
      }
      bodyPivot.add(headGroup);

      // Role / Story Props (100% shared pooled geometries & materials)
      let pinwheel: THREE.Group | undefined;
      switch (def.id) {
        case 'bac_nam': {
          const tray = new THREE.Mesh(trayGeo, woodMat);
          tray.position.set(0, -0.45, 0.26);
          rightArm.add(tray);
          const pot = new THREE.Mesh(potGeo, teapotMat);
          pot.position.set(-0.04, -0.37, 0.26);
          rightArm.add(pot);
          const cup = new THREE.Mesh(cupGeo, teacupMat);
          cup.position.set(0.09, -0.40, 0.27);
          rightArm.add(cup);
          break;
        }
        case 'co_may': {
          const bolt = new THREE.Mesh(silkBoltGeo, secondaryMat);
          bolt.rotation.x = Math.PI * 0.5;
          bolt.position.set(0, -0.42, 0.12);
          leftArm.add(bolt);
          break;
        }
        case 'chu_ba':
        case 'ba_chu_tro': {
          const handle = new THREE.Mesh(stickGeo, woodMat);
          handle.rotation.x = 0.85;
          handle.position.set(0, -0.44, 0.18);
          rightArm.add(handle);
          const lantern = new THREE.Mesh(lanternGeo, lanternGlowMat);
          lantern.scale.set(0.85, 1.15, 0.85);
          lantern.position.set(0, -0.58, 0.32);
          rightArm.add(lantern);
          break;
        }
        case 'be_lua': {
          const stick = new THREE.Mesh(longStickGeo, woodMat);
          stick.position.set(0, -0.25, 0.14);
          stick.rotation.x = 0.45;
          rightArm.add(stick);
          pinwheel = new THREE.Group();
          pinwheel.position.set(0, -0.02, 0.29);
          const b1 = new THREE.Mesh(bladeGeo, bladeMatA);
          const b2 = new THREE.Mesh(bladeGeo, bladeMatB);
          b2.rotation.z = Math.PI * 0.5;
          pinwheel.add(b1, b2);
          rightArm.add(pinwheel);
          break;
        }
        case 'ong_hai': {
          const shaft = new THREE.Mesh(oarShaftGeo, woodMat);
          shaft.position.set(0.08, -0.1, 0.05);
          shaft.rotation.z = -0.22;
          shadowMeshes.push(shaft);
          rightArm.add(shaft);
          const blade = new THREE.Mesh(oarBladeGeo, secondaryMat);
          blade.position.set(-0.08, -0.95, 0.05);
          blade.rotation.z = -0.22;
          rightArm.add(blade);
          break;
        }
        case 'ba_tu': {
          const basket = new THREE.Mesh(basketGeo, secondaryMat);
          basket.position.set(-0.03, -0.48, 0.16);
          leftArm.add(basket);
          const herbs = new THREE.Mesh(herbsGeo, herbLeafMat);
          herbs.scale.set(1, 0.55, 1);
          herbs.position.set(-0.03, -0.37, 0.16);
          leftArm.add(herbs);
          break;
        }
        case 'tieu_su': {
          const beads = new THREE.Mesh(beadsGeo, secondaryMat);
          beads.rotation.x = Math.PI * 0.35;
          beads.position.set(0, 1.18, 0.16);
          bodyPivot.add(beads);
          break;
        }
        case 'minh_khoi': {
          const scroll = new THREE.Mesh(scrollGeo, scrollPaperMat);
          scroll.position.set(0, 1.12, -0.28);
          scroll.rotation.z = 0.65;
          shadowMeshes.push(scroll);
          bodyPivot.add(scroll);
          const brush = new THREE.Mesh(stickGeo, woodMat);
          brush.rotation.x = 0.9;
          brush.position.set(0, -0.45, 0.18);
          rightArm.add(brush);
          break;
        }
        case 'co_dao': {
          const vase = new THREE.Mesh(vaseGeo, celadonMat);
          vase.position.set(0, -0.43, 0.18);
          leftArm.add(vase);
          break;
        }
        case 'cu_do':
        case 'ong_dia': {
          const fan = new THREE.Mesh(fanGeo, secondaryMat);
          fan.position.set(0, -0.46, 0.22);
          fan.rotation.x = -0.35;
          rightArm.add(fan);
          if (def.id === 'cu_do') {
            const scroll = new THREE.Mesh(smallScrollGeo, scrollPaperMat);
            scroll.rotation.z = Math.PI * 0.5;
            scroll.position.set(0, -0.48, 0.16);
            leftArm.add(scroll);
          } else {
            const gourd = new THREE.Mesh(potGeo, secondaryMat);
            gourd.position.set(0, -0.44, 0.18);
            leftArm.add(gourd);
          }
          break;
        }
        case 'thuong_nhan_ha': {
          const bolt = new THREE.Mesh(silkBoltGeo, secondaryMat);
          bolt.rotation.x = Math.PI * 0.5;
          bolt.position.set(0, -0.42, 0.14);
          leftArm.add(bolt);
          const vase = new THREE.Mesh(vaseGeo, celadonMat);
          vase.scale.setScalar(0.8);
          vase.position.set(0, -0.46, 0.16);
          rightArm.add(vase);
          break;
        }
        case 'tram_truong': {
          const tube = new THREE.Mesh(smallScrollGeo, scrollPaperMat);
          tube.position.set(0, 1.08, -0.25);
          tube.rotation.z = 0.55;
          bodyPivot.add(tube);
          const pack = new THREE.Mesh(packGeo, secondaryMat);
          pack.position.set(0, 1.02, -0.26);
          bodyPivot.add(pack);
          break;
        }
        default: {
          if (def.isTraveler) {
            const pack = new THREE.Mesh(packGeo, secondaryMat);
            pack.position.set(0, 1.04, -0.25);
            bodyPivot.add(pack);
          }
          if (def.role === 'herbalist' || def.role === 'farmer') {
            const basket = new THREE.Mesh(basketGeo, secondaryMat);
            basket.position.set(-0.03, -0.48, 0.16);
            leftArm.add(basket);
          } else if (def.role === 'monk_novice') {
            const beads = new THREE.Mesh(beadsGeo, secondaryMat);
            beads.rotation.x = Math.PI * 0.35;
            beads.position.set(0, 1.18, 0.16);
            bodyPivot.add(beads);
          } else if (def.role === 'fisher') {
            const rod = new THREE.Mesh(oarShaftGeo, woodMat);
            rod.scale.set(0.55, 0.85, 0.55);
            rod.position.set(0.06, -0.05, 0.05);
            rod.rotation.z = -0.26;
            rightArm.add(rod);
          } else if (def.role === 'musician') {
            const flute = new THREE.Mesh(fluteGeo, woodMat);
            flute.rotation.z = Math.PI * 0.42;
            flute.position.set(0, -0.46, 0.18);
            rightArm.add(flute);
          } else if (def.role === 'scholar') {
            const scroll = new THREE.Mesh(smallScrollGeo, scrollPaperMat);
            scroll.rotation.z = Math.PI * 0.5;
            scroll.position.set(0, -0.48, 0.16);
            leftArm.add(scroll);
          } else if (def.role === 'merchant' || def.role === 'potter' || def.role === 'trader') {
            const vase = new THREE.Mesh(vaseGeo, def.role === 'potter' ? celadonMat : secondaryMat);
            vase.scale.setScalar(0.8);
            vase.position.set(0, -0.44, 0.16);
            leftArm.add(vase);
          }
          break;
        }
      }

      const indicatorMat = new THREE.SpriteMaterial({
        map: this.badgeTextures.available,
        transparent: true,
        depthTest: false,
      });
      const indicatorSprite = new THREE.Sprite(indicatorMat);
      const indicatorBaseY = (def.role === 'child' ? 1.85 : 2.25) + 0.25;
      indicatorSprite.position.set(0, indicatorBaseY, 0);
      indicatorSprite.scale.set(0.55, 0.55, 1);
      indicatorSprite.visible = false;
      root.add(indicatorSprite);

      for (let i = 0; i < shadowMeshes.length; i++) {
        shadowMeshes[i].castShadow = false;
      }

      root.position.set(def.homePos.x, def.homePos.y, def.homePos.z);
      this.scene.add(root);

      this.rigs.set(def.id, {
        root,
        bodyPivot,
        headGroup,
        leftArm,
        rightArm,
        shadowMeshes,
        castShadowEnabled: false,
        pinwheel,
        indicatorSprite,
        indicatorBaseY,
        currentBadge: 'none',
      });
    }
  }

  private buildMarketMerchant(): void {
    const root = new THREE.Group();
    root.name = `npc_${MARKET_MERCHANT_ID}`;

    const cloakMat = this.getStdMat('#2b2f5c', 0.72, 0.08);
    const trimMat = this.getStdMat('#e0b354', 0.55, 0.25);
    const skinMat = this.getStdMat('#e6c0a2', 0.78, 0);
    const hatMat = this.getStdMat('#2b4a42', 0.68, 0.08, true);
    const lanternMat = this.getStdMat('#7ef2c8', 0.4, 0, false, '#2dd4bf', 1.1);
    const woodMat = this.getStdMat('#6b4423', 0.82, 0);

    const skirt = new THREE.Mesh(
      this.getGeo('skirt', () => new THREE.CylinderGeometry(0.24, 0.37, 0.92, 10)),
      cloakMat,
    );
    skirt.position.y = 0.46;
    root.add(skirt);

    const torso = new THREE.Mesh(
      this.getGeo('torso', () => new THREE.CylinderGeometry(0.22, 0.26, 0.54, 10)),
      cloakMat,
    );
    torso.position.y = 1.08;
    root.add(torso);

    const sash = new THREE.Mesh(
      this.getGeo('sash', () => new THREE.TorusGeometry(0.245, 0.042, 6, 14)),
      trimMat,
    );
    sash.rotation.x = Math.PI * 0.5;
    sash.position.y = 0.88;
    root.add(sash);

    const head = new THREE.Mesh(
      this.getGeo('head', () => new THREE.SphereGeometry(0.24, 12, 10)),
      skinMat,
    );
    head.position.y = 1.56;
    root.add(head);

    const hat = new THREE.Mesh(
      this.getGeo('non_la', () => new THREE.ConeGeometry(0.46, 0.28, 14, 1, true)),
      hatMat,
    );
    hat.position.y = 1.79;
    root.add(hat);

    const pole = new THREE.Mesh(
      this.getGeo('long_stick', () => new THREE.CylinderGeometry(0.014, 0.014, 0.55, 5)),
      woodMat,
    );
    pole.position.set(0.32, 1.32, 0.24);
    pole.rotation.x = 0.65;
    root.add(pole);

    const jadeLantern = new THREE.Mesh(
      this.getGeo('lantern', () => new THREE.SphereGeometry(0.11, 8, 7)),
      lanternMat,
    );
    jadeLantern.position.set(0.32, 1.15, 0.44);
    root.add(jadeLantern);

    const badgeMat = new THREE.SpriteMaterial({
      map: this.badgeTextures.merchant,
      transparent: true,
      depthTest: false,
    });
    const badge = new THREE.Sprite(badgeMat);
    badge.position.set(0, 2.48, 0);
    badge.scale.set(0.56, 0.56, 1);
    root.add(badge);

    root.position.set(
      MARKET_MERCHANT_POS.x,
      MARKET_MERCHANT_POS.y,
      MARKET_MERCHANT_POS.z,
    );
    root.rotation.y = -0.65;
    root.visible = false;
    this.scene.add(root);

    this.merchantRoot = root;
    this.merchantBadgeSprite = badge;
  }

  /** Shows or hides the mysterious rare-goods merchant at `MARKET_MERCHANT_POS`. */
  setMarketMerchantVisible(visible: boolean): void {
    this.merchantVisible = visible;
    if (this.merchantRoot) {
      this.merchantRoot.visible = visible;
    }
  }

  isMarketMerchantVisible(): boolean {
    return this.merchantVisible;
  }

  private refreshIndicators(): void {
    const snap = this.store.getSnapshot();

    for (const def of NPCS) {
      const rig = this.rigs.get(def.id);
      if (!rig) continue;

      const npcState = this.brain.getNpcState(def.id);
      let badge: 'none' | 'available' | 'ready' | 'chat' | 'sick' = 'none';

      const hasReady = QUESTS.some(
        (q) => q.giverNpcId === def.id && snap.quests[q.id]?.status === 'ready',
      );
      if (hasReady) {
        badge = 'ready';
      } else {
        const hasAvail = QUESTS.some(
          (q) =>
            q.id !== 'q_conquer' &&
            q.giverNpcId === def.id &&
            snap.quests[q.id]?.status === 'available',
        );
        if (hasAvail) {
          badge = 'available';
        } else if (def.isSick && !isNpcHealed(this.store, def.id)) {
          badge = 'sick';
        } else if (npcState === 'talking') {
          badge = 'chat';
        }
      }

      if (badge !== rig.currentBadge) {
        rig.currentBadge = badge;
        if (badge === 'none') {
          rig.indicatorSprite.visible = false;
        } else {
          rig.indicatorSprite.visible = true;
          const mat = rig.indicatorSprite.material as THREE.SpriteMaterial;
          mat.map = this.badgeTextures[badge];
          mat.needsUpdate = true;
        }
      }
    }
  }

  update(
    dt: number,
    elapsedSec: number,
    playerPos: Vec3,
    timeState: TimeOfDayState,
    collisionOrExtras?: CollisionWorld | WorldCollisionCircle[],
  ): void {
    this.animFrameCounter = (this.animFrameCounter + 1) & 0x3fffffff;
    const cal = this.store.getCalendarWeatherState();
    this.brain.step(dt, elapsedSec, playerPos, timeState.phase, collisionOrExtras, {
      festival: cal.festival,
      weather: cal.weather,
      hour: timeState.hour,
    });
    this.refreshIndicators();

    if (this.merchantRoot && this.merchantVisible && this.merchantBadgeSprite) {
      this.merchantBadgeSprite.position.y = 2.48 + Math.sin(elapsedSec * 2.6) * 0.08;
    }

    for (let i = 0; i < NPCS.length; i++) {
      const def = NPCS[i];
      const rig = this.rigs.get(def.id);
      const pos = this.brain.getNpcPosition(def.id);
      if (!rig || !pos) continue;

      const dSq = distSqXZ(playerPos.x, playerPos.z, pos.x, pos.z);

      // Visibility culling: hide distant NPCs beyond 165m
      const isVisible = dSq <= VIS_CULL_DIST_SQ;
      rig.root.visible = isVisible;
      if (!isVisible) continue;

      const yaw = this.brain.getNpcYaw(def.id);
      rig.root.position.set(pos.x, pos.y, pos.z);
      rig.root.rotation.y = yaw;

      // Shadow LOD: castShadow ONLY within 45m of player
      const shouldCastShadow = dSq <= SHADOW_LOD_DIST_SQ;
      if (shouldCastShadow !== rig.castShadowEnabled) {
        rig.castShadowEnabled = shouldCastShadow;
        const meshes = rig.shadowMeshes;
        for (let m = 0; m < meshes.length; m++) {
          meshes[m].castShadow = shouldCastShadow;
        }
      }

      // Animation LOD: throttle limb/bob updates beyond 85m of player
      if (dSq > ANIM_LOD_DIST_SQ && (this.animFrameCounter + i) % 6 !== 0) {
        continue;
      }

      const state = this.brain.getNpcState(def.id) ?? 'idle';
      const { walkPhase, isMoving } = this.brain.getNpcWalkMetrics(def.id);

      if (isMoving) {
        const bob = Math.abs(Math.sin(walkPhase)) * 0.055;
        rig.bodyPivot.position.y = bob;
        rig.leftArm.rotation.x = Math.sin(walkPhase) * 0.42;
        rig.rightArm.rotation.x = -Math.sin(walkPhase) * 0.35;
        rig.headGroup.rotation.x = 0;
        rig.rightArm.rotation.z = 0;
      } else if (state === 'talking' || state === 'talking_player') {
        const breath = Math.sin(elapsedSec * 2.2 + def.homePos.x) * 0.018;
        rig.bodyPivot.position.y = breath;
        rig.headGroup.rotation.x = Math.sin(elapsedSec * 4.5 + def.homePos.z) * 0.08;
        rig.leftArm.rotation.x = -0.25 + Math.sin(elapsedSec * 3.8) * 0.14;
        rig.rightArm.rotation.x = -0.18 + Math.cos(elapsedSec * 3.4) * 0.12;
        rig.rightArm.rotation.z = 0;
      } else if (state === 'wave') {
        rig.bodyPivot.position.y = Math.sin(elapsedSec * 2.6) * 0.02;
        rig.headGroup.rotation.x = -0.04;
        rig.leftArm.rotation.x = 0;
        rig.rightArm.rotation.x = -2.35;
        rig.rightArm.rotation.z = Math.sin(elapsedSec * 10.0) * 0.32;
      } else {
        const phaseOff = def.homePos.x * 0.5 + def.homePos.z * 0.3;
        const shelterMode = this.brain.getNpcShelterMode(def.id);
        const pose = shelterMode === 'normal' ? def.workPose : undefined;

        if (pose === 'row') {
          rig.bodyPivot.position.y = Math.sin(elapsedSec * 1.9 + phaseOff) * 0.025;
          rig.bodyPivot.rotation.x = Math.sin(elapsedSec * 1.9 + phaseOff) * 0.08;
          rig.leftArm.rotation.x = -0.55 + Math.sin(elapsedSec * 1.9 + phaseOff) * 0.48;
          rig.rightArm.rotation.x = -0.55 + Math.sin(elapsedSec * 1.9 + phaseOff) * 0.48;
          rig.rightArm.rotation.z = 0;
          rig.headGroup.rotation.x = 0.04;
        } else if (pose === 'sell') {
          rig.bodyPivot.position.y = Math.sin(elapsedSec * 1.8 + phaseOff) * 0.016;
          rig.bodyPivot.rotation.x = 0;
          rig.leftArm.rotation.x = -0.25 + Math.sin(elapsedSec * 2.4 + phaseOff) * 0.16;
          rig.rightArm.rotation.x = -0.45 + Math.cos(elapsedSec * 2.2 + phaseOff) * 0.24;
          rig.rightArm.rotation.z = Math.sin(elapsedSec * 1.6 + phaseOff) * 0.14;
          rig.headGroup.rotation.x = Math.sin(elapsedSec * 1.2 + phaseOff) * 0.04;
        } else if (pose === 'pound') {
          const strike = Math.sin(elapsedSec * 3.2 + phaseOff);
          rig.bodyPivot.position.y = Math.max(0, strike) * 0.025;
          rig.bodyPivot.rotation.x = Math.max(0, -strike) * 0.06;
          rig.leftArm.rotation.x = -0.35 + strike * 0.28;
          rig.rightArm.rotation.x = -0.65 - strike * 0.35;
          rig.rightArm.rotation.z = 0;
          rig.headGroup.rotation.x = 0.1;
        } else if (pose === 'sweep') {
          const sway = Math.sin(elapsedSec * 1.65 + phaseOff);
          rig.bodyPivot.position.y = Math.abs(sway) * 0.018;
          rig.bodyPivot.rotation.x = 0.08;
          rig.leftArm.rotation.x = -0.38;
          rig.rightArm.rotation.x = -0.45;
          rig.rightArm.rotation.z = sway * 0.32;
          rig.headGroup.rotation.x = 0.12;
        } else if (pose === 'pray') {
          rig.bodyPivot.position.y = Math.sin(elapsedSec * 1.2 + phaseOff) * 0.012;
          rig.bodyPivot.rotation.x = 0.06 + Math.sin(elapsedSec * 1.2 + phaseOff) * 0.05;
          rig.leftArm.rotation.x = -0.88;
          rig.rightArm.rotation.x = -0.88;
          rig.rightArm.rotation.z = -0.22;
          rig.headGroup.rotation.x = 0.14;
        } else if (pose === 'tea') {
          const pour = Math.sin(elapsedSec * 1.4 + phaseOff);
          rig.bodyPivot.position.y = Math.sin(elapsedSec * 1.5 + phaseOff) * 0.014;
          rig.bodyPivot.rotation.x = 0;
          rig.leftArm.rotation.x = -0.22;
          rig.rightArm.rotation.x = -0.62 + pour * 0.12;
          rig.rightArm.rotation.z = -0.14 + pour * 0.08;
          rig.headGroup.rotation.x = 0.05;
        } else {
          rig.bodyPivot.rotation.x = 0;
          const breath = Math.sin(elapsedSec * 1.6 + def.homePos.x * 0.5) * 0.014;
          rig.bodyPivot.position.y = breath;
          rig.leftArm.rotation.x = Math.sin(elapsedSec * 0.9) * 0.04;
          rig.rightArm.rotation.x = -0.12;
          rig.rightArm.rotation.z = 0;
          rig.headGroup.rotation.x = Math.sin(elapsedSec * 0.8 + def.homePos.z) * 0.03;
        }
      }

      if (rig.pinwheel) {
        rig.pinwheel.rotation.z += dt * (isMoving ? 9.5 : 4.2);
      }

      if (rig.indicatorSprite.visible) {
        const bobOffset = Math.sin(elapsedSec * 3.0 + def.homePos.x) * 0.08;
        rig.indicatorSprite.position.y = rig.indicatorBaseY + bobOffset;
        const baseScale = rig.currentBadge === 'chat' ? 0.44 : 0.54;
        rig.indicatorSprite.scale.set(baseScale, baseScale, 1);
      }
    }
  }

  getInteractableAnchors(): Array<{
    id: string;
    kind: InteractableKind;
    labelVi: string;
    subLabelVi?: string;
    position: Vec3;
    maxDist: number;
    available: boolean;
  }> {
    const out: Array<{
      id: string;
      kind: InteractableKind;
      labelVi: string;
      subLabelVi?: string;
      position: Vec3;
      maxDist: number;
      available: boolean;
    }> = [];

    for (const def of NPCS) {
      const pos = this.brain.getNpcPosition(def.id);
      if (!pos) continue;
      const needsRemedy = Boolean(def.isSick && !isNpcHealed(this.store, def.id));
      out.push({
        id: def.id,
        kind: 'npc',
        labelVi: def.nameVi,
        subLabelVi: needsRemedy
          ? 'Ho / mệt nhẹ · [E] Bốc thuốc (1 thảo dược)'
          : def.titleVi,
        position: { x: pos.x, y: pos.y + 1.2, z: pos.z },
        maxDist: 4.2,
        available: true,
      });
    }

    if (this.merchantVisible) {
      out.push({
        id: MARKET_MERCHANT_ID,
        kind: 'trade',
        labelVi: 'Thương Nhân Bí Ẩn',
        subLabelVi: 'Kỳ vật phiên chợ & đêm Rằm',
        position: {
          x: MARKET_MERCHANT_POS.x,
          y: MARKET_MERCHANT_POS.y + 1.2,
          z: MARKET_MERCHANT_POS.z,
        },
        maxDist: 4.6,
        available: true,
      });
    }
    return out;
  }

  getNpcSnapshots(): NpcRuntimeSnapshot[] {
    return this.brain.getSnapshots();
  }

  getNpcPosition(id: NpcId): Vec3 | null {
    return this.brain.getNpcPosition(id);
  }

  getNpcDef(id: NpcId): NpcDef {
    return NPC_MAP[id] ?? NPCS[0];
  }

  getActiveConversations(playerPos?: Vec3): ActiveConversationInfo[] {
    return this.brain.getActiveConversations(playerPos);
  }

  getSharedResourceStats(): { geometries: number; materials: number; npcs: number } {
    return {
      geometries: this.geoPool.size,
      materials: this.matPool.size,
      npcs: this.rigs.size,
    };
  }

  beginPlayerInteraction(npcId: NpcId, playerPos: Vec3): void {
    this.brain.beginPlayerInteraction(npcId, playerPos);
    this.questSystem.notifyNpcTalked(npcId);
    this.refreshIndicators();
  }

  endPlayerInteraction(npcId: NpcId): void {
    this.brain.endPlayerInteraction(npcId);
    this.refreshIndicators();
  }

  syncFromState(): void {
    this.questSystem.syncAllFromState();
    this.refreshIndicators();
  }

  dispose(): void {
    for (const unsub of this.unsubs) {
      unsub();
    }
    this.unsubs.length = 0;

    for (const rig of this.rigs.values()) {
      rig.indicatorSprite.material.dispose();
      this.scene.remove(rig.root);
    }
    this.rigs.clear();

    for (const g of this.geoPool.values()) g.dispose();
    this.geoPool.clear();

    for (const m of this.matPool.values()) m.dispose();
    this.matPool.clear();

    if (this.merchantRoot) {
      this.merchantBadgeSprite?.material.dispose();
      this.scene.remove(this.merchantRoot);
      this.merchantRoot = null;
      this.merchantBadgeSprite = null;
    }

    this.badgeTextures.available.dispose();
    this.badgeTextures.ready.dispose();
    this.badgeTextures.chat.dispose();
    this.badgeTextures.sick.dispose();
    this.badgeTextures.merchant.dispose();
  }
}
