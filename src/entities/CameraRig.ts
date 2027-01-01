import * as THREE from 'three';
import type { CameraViewMode, Vec3, VehicleMode } from '../types';
import type { CollisionWorld } from '../world/CollisionWorld';
import { getInteriorAt, getWalkableHeight } from '../world/TerrainHeight';

export type CameraCinematicPreset = 'seat' | 'performance' | 'fishing' | 'sketch';

interface CinematicPresetConfig {
  yawOffsetRad: number;
  pitch: number;
  distanceDelta: number;
  focusYOffset: number;
  swayYawAmp: number;
  swayYawFreq: number;
  swayPitchAmp: number;
  swayDistAmp: number;
}

const CINEMATIC_PRESETS: Record<CameraCinematicPreset, CinematicPresetConfig> = {
  seat: {
    yawOffsetRad: (32 * Math.PI) / 180,
    pitch: 0.18,
    distanceDelta: 2.6,
    focusYOffset: -0.35,
    swayYawAmp: 0.048,
    swayYawFreq: 0.24,
    swayPitchAmp: 0.014,
    swayDistAmp: 0.18,
  },
  performance: {
    yawOffsetRad: (-24 * Math.PI) / 180,
    pitch: 0.16,
    distanceDelta: 1.8,
    focusYOffset: 0.12,
    swayYawAmp: 0.085,
    swayYawFreq: 0.2,
    swayPitchAmp: 0.018,
    swayDistAmp: 0.22,
  },
  fishing: {
    yawOffsetRad: (38 * Math.PI) / 180,
    pitch: 0.24,
    distanceDelta: 0.8,
    focusYOffset: -0.1,
    swayYawAmp: 0.032,
    swayYawFreq: 0.19,
    swayPitchAmp: 0.01,
    swayDistAmp: 0.12,
  },
  sketch: {
    yawOffsetRad: (-18 * Math.PI) / 180,
    pitch: 0.14,
    distanceDelta: 3.2,
    focusYOffset: 0.35,
    swayYawAmp: 0.028,
    swayYawFreq: 0.16,
    swayPitchAmp: 0.01,
    swayDistAmp: 0.14,
  },
};

const MIN_PITCH = (-58 * Math.PI) / 180;
const MAX_PITCH = 1.08;
const FP_MIN_PITCH = (-65 * Math.PI) / 180;
const FP_MAX_PITCH = (70 * Math.PI) / 180;
const FP_SWITCH_THRESHOLD = 3.8;
const FP_EXIT_DISTANCE = 5.5;
const NORMAL_MIN_DIST = 3.8;
const NORMAL_MAX_DIST = 20.0;
const PHOTO_MIN_DIST = 3.2;
const PHOTO_MAX_DIST = 28.0;
const KEY_ORBIT_SPEED = 1.45;
const DRAG_SENSITIVITY_X = 0.0062;
const DRAG_SENSITIVITY_Y = 0.0048;
const LOCK_SENSITIVITY_X = 0.0028;
const LOCK_SENSITIVITY_Y = 0.0024;
const MAX_LOCK_DELTA = 160;
const WALL_PULL_MARGIN = 0.38;
const CAMERA_GROUND_CLEARANCE = 0.9;
const CAMERA_SKY_LOOK_CLEARANCE = 0.58;
const INTERIOR_CEILING_MARGIN = 0.35;
const IGNORE_RAYCAST_TAGS: ReadonlySet<string> = new Set([
  'low_prop',
  'low_parapet',
  'small_prop',
  'tiny_prop',
  'flower',
  'grass',
  'seat',
  'cushion',
  'mat',
  'npc',
]);

interface VehicleCameraFraming {
  tpDistance: number;
  tpFocusY: number;
  fpEyeY: number;
}

const VEHICLE_CAMERA_FRAMING: Record<VehicleMode, VehicleCameraFraming> = {
  foot: { tpDistance: 9.8, tpFocusY: 1.65, fpEyeY: 1.56 },
  horse: { tpDistance: 10.8, tpFocusY: 2.25, fpEyeY: 2.35 },
  ox_cart: { tpDistance: 12.2, tpFocusY: 2.15, fpEyeY: 2.15 },
  sampan: { tpDistance: 11.0, tpFocusY: 1.5, fpEyeY: 1.45 },
  sailboat: { tpDistance: 14.5, tpFocusY: 2.35, fpEyeY: 2.3 },
};

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

export class CameraRig {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly domElement: HTMLElement;

  private yaw = 0.35;
  private targetYaw = 0.35;
  private pitch = 0.28;
  private targetPitch = 0.28;
  private fpPitch = -0.04;
  private targetFpPitch = -0.04;
  private distance = 9.8;
  private targetDistance = 9.8;

  private viewMode: CameraViewMode = 'third_person';
  private vehicleMode: VehicleMode = 'foot';
  private currentTpFocusY = VEHICLE_CAMERA_FRAMING.foot.tpFocusY;
  private currentFpEyeY = VEHICLE_CAMERA_FRAMING.foot.fpEyeY;
  private collisionWorld: CollisionWorld | null = null;
  private onViewModeChange: ((mode: CameraViewMode) => void) | null = null;

  private titleMode = true;
  private photoMode = false;
  private inputEnabled = true;

  // Cinematic seat / performance / fishing / sketch framing state
  private cinematicActive = false;
  private cinematicPreset: CameraCinematicPreset | null = null;
  private autoSeatCinematic = false;
  private wasResting = false;
  private cinematicYielded = false;
  private cinematicBaseYaw = 0;
  private savedNormalYaw = 0;
  private savedNormalPitch = 0.28;
  private savedNormalDistance = 9.8;
  private currentFocusYOffset = 0;

  private smoothedTarget = new THREE.Vector3(0, 5.5, 11);
  private smoothedCamPos = new THREE.Vector3(4, 9.5, 22);
  private hasSnapped = false;
  private lastTargetPos = new THREE.Vector3();
  private hasLastTargetPos = false;
  private bobPhase = 0;
  private bobBlend = 0;
  private readonly lookAtTemp = new THREE.Vector3();

  private isDragging = false;
  private dragPointerId: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private pointerLocked = false;
  private readonly keys = new Set<string>();

  private readonly boundPointerDown = (e: PointerEvent): void => this.onPointerDown(e);
  private readonly boundPointerMove = (e: PointerEvent): void => this.onPointerMove(e);
  private readonly boundPointerUp = (e: PointerEvent): void => this.onPointerUp(e);
  private readonly boundMouseMove = (e: MouseEvent): void => this.onLockedMouseMove(e);
  private readonly boundPointerLockChange = (): void => this.onPointerLockChange();
  private readonly boundWheel = (e: WheelEvent): void => this.onWheel(e);
  private readonly boundContextMenu = (e: MouseEvent): void => {
    if (this.inputEnabled) e.preventDefault();
  };
  private readonly boundKeyDown = (e: KeyboardEvent): void => this.onKeyDown(e);
  private readonly boundKeyUp = (e: KeyboardEvent): void => this.onKeyUp(e);
  private readonly boundBlur = (): void => {
    this.keys.clear();
    this.isDragging = false;
    this.dragPointerId = null;
    this.exitPointerLock();
  };

  constructor(camera: THREE.PerspectiveCamera, domElement: HTMLElement) {
    this.camera = camera;
    this.domElement = domElement;

    this.domElement.addEventListener('pointerdown', this.boundPointerDown);
    window.addEventListener('pointermove', this.boundPointerMove);
    window.addEventListener('pointerup', this.boundPointerUp);
    window.addEventListener('pointercancel', this.boundPointerUp);
    window.addEventListener('mousemove', this.boundMouseMove);
    document.addEventListener('pointerlockchange', this.boundPointerLockChange);
    this.domElement.addEventListener('wheel', this.boundWheel, { passive: false });
    this.domElement.addEventListener('contextmenu', this.boundContextMenu);
    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('blur', this.boundBlur);
  }

  getYaw(): number {
    return this.yaw;
  }

  getPitch(): number {
    return this.viewMode === 'first_person' ? this.fpPitch : this.pitch;
  }

  getDistance(): number {
    return this.viewMode === 'first_person' ? 0 : this.distance;
  }

  getViewMode(): CameraViewMode {
    return this.viewMode;
  }

  getVehicleMode(): VehicleMode {
    return this.vehicleMode;
  }

  setVehicleMode(mode: VehicleMode): void {
    if (this.vehicleMode === mode) return;
    this.vehicleMode = mode;
    const framing = VEHICLE_CAMERA_FRAMING[mode];
    if (!this.titleMode && !this.photoMode && this.viewMode === 'third_person') {
      this.targetDistance = Math.max(NORMAL_MIN_DIST, Math.min(NORMAL_MAX_DIST, framing.tpDistance));
    }
  }

  setViewMode(mode: CameraViewMode): void {
    if (this.viewMode === mode) return;
    this.viewMode = mode;

    if (mode === 'first_person') {
      const mapped = Math.max(FP_MIN_PITCH, Math.min(FP_MAX_PITCH, -this.pitch * 0.5));
      this.targetFpPitch = mapped;
      this.fpPitch = mapped;
      this.bobBlend = 0;
      this.hasLastTargetPos = false;
    } else {
      const framing = VEHICLE_CAMERA_FRAMING[this.vehicleMode];
      const exitDist = Math.max(FP_EXIT_DISTANCE, framing.tpDistance * 0.72);
      this.targetDistance = exitDist;
      this.distance = Math.max(exitDist, this.distance);
      this.targetPitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, 0.26));
    }

    this.onViewModeChange?.(mode);
  }

  toggleViewMode(): CameraViewMode {
    const next: CameraViewMode =
      this.viewMode === 'third_person' ? 'first_person' : 'third_person';
    this.setViewMode(next);
    return next;
  }

  setCollisionWorld(world: CollisionWorld | null): void {
    this.collisionWorld = world;
  }

  setOnViewModeChange(cb: ((mode: CameraViewMode) => void) | null): void {
    this.onViewModeChange = cb;
  }

  isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  requestPointerLock(): void {
    if (!this.inputEnabled || this.titleMode) return;
    if (document.pointerLockElement === this.domElement) {
      this.pointerLocked = true;
      return;
    }
    try {
      const result = this.domElement.requestPointerLock?.() as unknown as Promise<void> | undefined;
      if (result && typeof result.catch === 'function') {
        result.catch(() => {
          // Ignore browser gesture/lock rejection silently
        });
      }
    } catch {
      // Ignore if pointer lock is unsupported in environment
    }
  }

  exitPointerLock(): void {
    if (document.pointerLockElement === this.domElement) {
      try {
        document.exitPointerLock?.();
      } catch {
        // Ignore
      }
    }
    this.pointerLocked = false;
  }

  togglePointerLock(): boolean {
    if (this.pointerLocked || document.pointerLockElement === this.domElement) {
      this.exitPointerLock();
      return false;
    }
    this.requestPointerLock();
    return true;
  }

  setTitleMode(active: boolean): void {
    this.titleMode = active;
    if (active) {
      this.exitPointerLock();
      this.targetPitch = 0.25;
      this.targetDistance = 13.8;
    } else {
      this.targetPitch = 0.29;
      this.targetDistance = VEHICLE_CAMERA_FRAMING[this.vehicleMode].tpDistance;
    }
  }

  setPhotoMode(active: boolean): void {
    this.photoMode = active;
    if (!active && this.viewMode === 'third_person') {
      this.targetDistance = Math.max(NORMAL_MIN_DIST, Math.min(NORMAL_MAX_DIST, this.targetDistance));
    }
  }

  setCinematic(active: boolean, preset: CameraCinematicPreset = 'seat'): void {
    if (active) {
      const enteringNew = !this.cinematicActive || this.cinematicPreset !== preset;
      if (!this.cinematicActive && !this.autoSeatCinematic) {
        this.savedNormalYaw = this.targetYaw;
        this.savedNormalPitch = this.targetPitch;
        this.savedNormalDistance = this.targetDistance;
      }
      if (enteringNew) {
        this.cinematicBaseYaw = this.autoSeatCinematic ? this.savedNormalYaw : this.targetYaw;
        this.cinematicYielded = false;
      }
      this.cinematicActive = true;
      this.cinematicPreset = preset;
      return;
    }

    if (this.cinematicActive) {
      this.cinematicActive = false;
      this.cinematicPreset = null;
      if (!this.autoSeatCinematic && !this.cinematicYielded) {
        this.targetPitch = this.savedNormalPitch;
        this.targetDistance = this.savedNormalDistance;
      }
      this.cinematicYielded = false;
    }
  }

  isCinematicActive(): boolean {
    return this.cinematicActive || this.autoSeatCinematic;
  }

  getCinematicPreset(): CameraCinematicPreset | null {
    if (this.cinematicActive && this.cinematicPreset) return this.cinematicPreset;
    if (this.autoSeatCinematic) return 'seat';
    return null;
  }

  setInputEnabled(enabled: boolean): void {
    this.inputEnabled = enabled;
    if (!enabled) {
      this.isDragging = false;
      this.dragPointerId = null;
      this.keys.clear();
      this.exitPointerLock();
    }
  }

  snapBehind(target: Vec3, yaw: number): void {
    const framing = VEHICLE_CAMERA_FRAMING[this.vehicleMode];
    this.yaw = yaw + Math.PI;
    this.targetYaw = this.yaw;
    this.pitch = this.titleMode ? 0.25 : 0.29;
    this.targetPitch = this.pitch;
    this.fpPitch = 0;
    this.targetFpPitch = 0;
    this.distance = this.titleMode ? 13.8 : framing.tpDistance;
    this.targetDistance = this.distance;
    this.currentTpFocusY = framing.tpFocusY;
    this.currentFpEyeY = framing.fpEyeY;
    this.lastTargetPos.set(target.x, target.y, target.z);
    this.hasLastTargetPos = true;

    if (!this.titleMode && this.viewMode === 'first_person') {
      const eyeY = target.y + framing.fpEyeY;
      this.smoothedTarget.set(target.x, eyeY, target.z);
      this.smoothedCamPos.set(target.x, eyeY, target.z);
      const dirX = -Math.sin(this.yaw);
      const dirZ = -Math.cos(this.yaw);
      this.lookAtTemp.set(target.x + dirX * 10, eyeY, target.z + dirZ * 10);
      this.camera.position.copy(this.smoothedCamPos);
      this.camera.lookAt(this.lookAtTemp);
      this.hasSnapped = true;
      return;
    }

    const focusY = target.y + framing.tpFocusY;
    this.smoothedTarget.set(target.x, focusY, target.z);

    const cosP = Math.cos(this.pitch);
    let camX = target.x + Math.sin(this.yaw) * cosP * this.distance;
    let camZ = target.z + Math.cos(this.yaw) * cosP * this.distance;
    let effDist = this.distance;
    if (this.collisionWorld && !this.titleMode) {
      const hit = this.collisionWorld.raycastSegment(
        target.x,
        target.z,
        camX,
        camZ,
        IGNORE_RAYCAST_TAGS,
      );
      if (hit.hit) {
        effDist = Math.max(1.1, this.distance * hit.t - WALL_PULL_MARGIN);
        camX = target.x + Math.sin(this.yaw) * cosP * effDist;
        camZ = target.z + Math.cos(this.yaw) * cosP * effDist;
      }
    }
    let camY = focusY + Math.sin(this.pitch) * effDist;
    camY = this.clampCameraY(camX, camZ, target.x, target.z, camY);
    this.smoothedCamPos.set(camX, camY, camZ);

    this.camera.position.copy(this.smoothedCamPos);
    this.camera.lookAt(this.smoothedTarget);
    this.hasSnapped = true;
  }

  private clampCameraY(
    camX: number,
    camZ: number,
    targetX: number,
    targetZ: number,
    rawCamY: number,
    clearance = CAMERA_GROUND_CLEARANCE,
  ): number {
    let camY = rawCamY;
    const minGroundY = getWalkableHeight(camX, camZ) + clearance;
    if (camY < minGroundY) {
      camY = minGroundY;
    }
    const interior = getInteriorAt(camX, camZ) ?? getInteriorAt(targetX, targetZ);
    if (interior) {
      camY = Math.min(camY, interior.ceilingY - INTERIOR_CEILING_MARGIN);
      camY = Math.max(camY, interior.floorY + clearance);
    }
    return camY;
  }

  update(dt: number, elapsedSec: number, target: Vec3, isResting: boolean): void {
    const clampedDt = Math.min(Math.max(dt, 0), 0.05);
    const framing = VEHICLE_CAMERA_FRAMING[this.vehicleMode];
    const framingAlpha = 1 - Math.exp(-7.5 * clampedDt);
    this.currentTpFocusY += (framing.tpFocusY - this.currentTpFocusY) * framingAlpha;
    this.currentFpEyeY += (framing.fpEyeY - this.currentFpEyeY) * framingAlpha;

    if (this.titleMode) {
      this.targetYaw = 0.28 + Math.sin(elapsedSec * 0.14) * 0.58 + elapsedSec * 0.055;
      this.targetPitch = 0.24 + Math.sin(elapsedSec * 0.2) * 0.035;
      this.targetDistance = 13.8;
    } else if (this.inputEnabled) {
      const orbitScale = this.photoMode ? 0.72 : 1.0;
      if (this.keys.has('KeyQ')) {
        this.cinematicYielded = true;
        this.targetYaw += KEY_ORBIT_SPEED * orbitScale * clampedDt;
      }
      if (this.keys.has('KeyZ')) {
        this.cinematicYielded = true;
        this.targetYaw -= KEY_ORBIT_SPEED * orbitScale * clampedDt;
      }
    }

    // Track automatic serene side-framing when sitting/resting
    if (isResting !== this.wasResting) {
      this.wasResting = isResting;
      if (isResting && !this.titleMode && !this.photoMode && this.viewMode === 'third_person') {
        if (!this.cinematicActive) {
          this.savedNormalYaw = this.targetYaw;
          this.savedNormalPitch = this.targetPitch;
          this.savedNormalDistance = this.targetDistance;
          this.cinematicBaseYaw = this.targetYaw;
        }
        this.autoSeatCinematic = true;
        this.cinematicYielded = false;
      } else if (!isResting && this.autoSeatCinematic) {
        this.autoSeatCinematic = false;
        if (!this.cinematicActive && !this.cinematicYielded) {
          this.targetPitch = this.savedNormalPitch;
          this.targetDistance = this.savedNormalDistance;
          this.targetYaw = this.savedNormalYaw;
        }
        this.cinematicYielded = false;
      }
    }

    const activePreset: CameraCinematicPreset | null =
      !this.titleMode &&
      !this.photoMode &&
      this.viewMode === 'third_person' &&
      !this.isDragging &&
      !this.pointerLocked &&
      !this.cinematicYielded
        ? this.cinematicActive && this.cinematicPreset
          ? this.cinematicPreset
          : this.autoSeatCinematic
            ? 'seat'
            : null
        : null;

    let desiredFocusYOffset = 0;
    if (activePreset) {
      const cfg = CINEMATIC_PRESETS[activePreset];
      const baseDist =
        this.savedNormalDistance > 0
          ? this.savedNormalDistance
          : VEHICLE_CAMERA_FRAMING[this.vehicleMode].tpDistance;
      this.targetYaw =
        this.cinematicBaseYaw +
        cfg.yawOffsetRad +
        Math.sin(elapsedSec * cfg.swayYawFreq) * cfg.swayYawAmp;
      this.targetPitch = cfg.pitch + Math.sin(elapsedSec * (cfg.swayYawFreq * 0.85)) * cfg.swayPitchAmp;
      this.targetDistance = Math.min(
        NORMAL_MAX_DIST,
        baseDist + cfg.distanceDelta + Math.sin(elapsedSec * (cfg.swayYawFreq * 0.72)) * cfg.swayDistAmp,
      );
      desiredFocusYOffset = cfg.focusYOffset;
    }

    this.currentFocusYOffset += (desiredFocusYOffset - this.currentFocusYOffset) * (1 - Math.exp(-3.8 * clampedDt));

    if (!this.titleMode && this.viewMode === 'first_person') {
      this.updateFirstPerson(clampedDt, target, isResting);
      return;
    }

    const minD = this.photoMode ? PHOTO_MIN_DIST : NORMAL_MIN_DIST;
    const maxD = this.photoMode ? PHOTO_MAX_DIST : NORMAL_MAX_DIST;
    this.targetDistance = Math.max(minD, Math.min(maxD, this.targetDistance));
    this.targetPitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, this.targetPitch));

    const inCinematicEase = activePreset !== null;
    const rotDamp = this.photoMode ? 7.5 : inCinematicEase ? 2.6 : 10.5;
    const alphaRot = 1 - Math.exp(-rotDamp * clampedDt);
    const alphaDist = 1 - Math.exp(-(inCinematicEase ? 2.8 : 8.5) * clampedDt);
    const alphaTarget = 1 - Math.exp(-(this.titleMode ? 4.0 : 8.5) * clampedDt);

    this.yaw += (this.targetYaw - this.yaw) * alphaRot;
    this.pitch += (this.targetPitch - this.pitch) * alphaRot;
    this.distance += (this.targetDistance - this.distance) * alphaDist;

    const targetYOffset = this.titleMode
      ? 2.15
      : (isResting && this.vehicleMode === 'foot' ? 1.2 : this.currentTpFocusY) +
        (isResting && activePreset === 'seat' ? 0 : this.currentFocusYOffset);
    const desiredTarget = new THREE.Vector3(target.x, target.y + targetYOffset, target.z);
    if (this.titleMode) {
      desiredTarget.z -= 2.2;
    }

    if (!this.hasSnapped) {
      this.smoothedTarget.copy(desiredTarget);
    } else {
      this.smoothedTarget.lerp(desiredTarget, alphaTarget);
    }

    const cosP = Math.cos(this.pitch);
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    // Gently tighten arm distance & clearance when tilting upward to gaze at the sky
    const skyBlend = this.pitch < 0 ? Math.min(1, -this.pitch / Math.abs(MIN_PITCH)) : 0;
    let desiredDist = this.distance * (1 - skyBlend * 0.34);
    let camX = this.smoothedTarget.x + sinY * cosP * desiredDist;
    let camZ = this.smoothedTarget.z + cosY * cosP * desiredDist;

    let hitWall = false;
    if (this.collisionWorld && !this.titleMode) {
      const hit = this.collisionWorld.raycastSegment(
        this.smoothedTarget.x,
        this.smoothedTarget.z,
        camX,
        camZ,
        IGNORE_RAYCAST_TAGS,
      );
      if (hit.hit) {
        hitWall = true;
        desiredDist = Math.max(1.1, desiredDist * hit.t - WALL_PULL_MARGIN);
        camX = this.smoothedTarget.x + sinY * cosP * desiredDist;
        camZ = this.smoothedTarget.z + cosY * cosP * desiredDist;
      }
    }

    const groundClearance =
      CAMERA_GROUND_CLEARANCE +
      (CAMERA_SKY_LOOK_CLEARANCE - CAMERA_GROUND_CLEARANCE) * skyBlend;
    const rawCamY = this.smoothedTarget.y + Math.sin(this.pitch) * desiredDist;
    let camY = rawCamY;

    const midGround =
      getWalkableHeight(
        (this.smoothedTarget.x + camX) * 0.5,
        (this.smoothedTarget.z + camZ) * 0.5,
      ) + groundClearance;
    camY = Math.max(camY, midGround);
    camY = this.clampCameraY(
      camX,
      camZ,
      this.smoothedTarget.x,
      this.smoothedTarget.z,
      camY,
      groundClearance,
    );

    const desiredPos = new THREE.Vector3(camX, camY, camZ);
    if (!this.hasSnapped) {
      this.smoothedCamPos.copy(desiredPos);
      this.hasSnapped = true;
    } else {
      const dampPos = this.titleMode ? 4.5 : hitWall ? 22.0 : 12.0;
      const alphaPos = 1 - Math.exp(-dampPos * clampedDt);
      this.smoothedCamPos.lerp(desiredPos, alphaPos);
      this.smoothedCamPos.y = this.clampCameraY(
        this.smoothedCamPos.x,
        this.smoothedCamPos.z,
        this.smoothedTarget.x,
        this.smoothedTarget.z,
        this.smoothedCamPos.y,
        groundClearance,
      );
    }

    this.lastTargetPos.set(target.x, target.y, target.z);
    this.hasLastTargetPos = true;

    this.camera.position.copy(this.smoothedCamPos);
    if (this.pitch < 0) {
      // Preserve upward sky-look pitch angle even when camY stays clamped above ground
      const clampLift = Math.max(0, this.smoothedCamPos.y - rawCamY);
      this.lookAtTemp.set(
        this.smoothedTarget.x,
        this.smoothedTarget.y + clampLift,
        this.smoothedTarget.z,
      );
      this.camera.lookAt(this.lookAtTemp);
    } else {
      this.camera.lookAt(this.smoothedTarget);
    }
  }

  private updateFirstPerson(clampedDt: number, target: Vec3, isResting: boolean): void {
    this.targetFpPitch = Math.max(FP_MIN_PITCH, Math.min(FP_MAX_PITCH, this.targetFpPitch));

    const alphaRot = 1 - Math.exp(-18.0 * clampedDt);
    this.yaw += (this.targetYaw - this.yaw) * alphaRot;
    this.fpPitch += (this.targetFpPitch - this.fpPitch) * alphaRot;

    let horizSpeed = 0;
    if (this.hasLastTargetPos && clampedDt > 1e-4) {
      const dx = target.x - this.lastTargetPos.x;
      const dz = target.z - this.lastTargetPos.z;
      horizSpeed = Math.hypot(dx, dz) / clampedDt;
    }
    this.lastTargetPos.set(target.x, target.y, target.z);
    this.hasLastTargetPos = true;

    const groundY = getWalkableHeight(target.x, target.z);
    const grounded = target.y <= groundY + 0.14;
    const isBoat = this.vehicleMode === 'sampan' || this.vehicleMode === 'sailboat';
    const shouldBob = !isResting && (grounded || isBoat) && horizSpeed > 0.45;
    const targetBob = shouldBob ? Math.min(1, horizSpeed / 5.4) : 0;
    this.bobBlend += (targetBob - this.bobBlend) * (1 - Math.exp(-9.0 * clampedDt));

    if (this.bobBlend > 0.005) {
      const freq = this.vehicleMode === 'horse' ? 11.4 : isBoat ? 2.6 : horizSpeed > 7.2 ? 10.2 : 7.0;
      this.bobPhase += clampedDt * freq;
    }

    const bobScale = isBoat ? 0.55 : this.vehicleMode === 'horse' ? 1.15 : 1.0;
    const bobY = Math.sin(this.bobPhase * 2) * 0.035 * bobScale * this.bobBlend;
    const sway = Math.cos(this.bobPhase) * 0.016 * bobScale * this.bobBlend;

    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);
    const eyeBaseY =
      target.y + (isResting && this.vehicleMode === 'foot' ? 1.05 : this.currentFpEyeY);

    const camX = target.x + rightX * sway;
    const camZ = target.z + rightZ * sway;
    let camY = eyeBaseY + bobY;

    const interior = getInteriorAt(camX, camZ);
    if (interior) {
      camY = Math.min(camY, interior.ceilingY - INTERIOR_CEILING_MARGIN);
    }
    camY = Math.max(camY, groundY + 0.85);

    const cosP = Math.cos(this.fpPitch);
    const dirX = -Math.sin(this.yaw) * cosP;
    const dirY = Math.sin(this.fpPitch);
    const dirZ = -Math.cos(this.yaw) * cosP;

    this.smoothedTarget.set(camX, eyeBaseY, camZ);
    this.smoothedCamPos.set(camX, camY, camZ);
    this.hasSnapped = true;

    this.lookAtTemp.set(camX + dirX * 10, camY + dirY * 10, camZ + dirZ * 10);
    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(this.lookAtTemp);
  }

  private onPointerLockChange(): void {
    this.pointerLocked = document.pointerLockElement === this.domElement;
    if (this.pointerLocked) {
      this.isDragging = false;
      this.dragPointerId = null;
      this.cinematicYielded = true;
    }
  }

  private onLockedMouseMove(e: MouseEvent): void {
    if (!this.pointerLocked || !this.inputEnabled || this.titleMode) return;
    const dx = Math.max(-MAX_LOCK_DELTA, Math.min(MAX_LOCK_DELTA, e.movementX || 0));
    const dy = Math.max(-MAX_LOCK_DELTA, Math.min(MAX_LOCK_DELTA, e.movementY || 0));
    if (dx === 0 && dy === 0) return;

    const sensScale = this.photoMode ? 0.72 : 1.0;
    this.targetYaw -= dx * LOCK_SENSITIVITY_X * sensScale;
    if (this.viewMode === 'first_person') {
      this.targetFpPitch -= dy * LOCK_SENSITIVITY_Y * sensScale;
      this.targetFpPitch = Math.max(FP_MIN_PITCH, Math.min(FP_MAX_PITCH, this.targetFpPitch));
    } else {
      this.targetPitch += dy * LOCK_SENSITIVITY_Y * sensScale;
      this.targetPitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, this.targetPitch));
    }
  }

  private onPointerDown(e: PointerEvent): void {
    if (!this.inputEnabled || this.titleMode || this.pointerLocked) return;
    if (e.button !== 0 && e.button !== 2) return;
    this.isDragging = true;
    this.dragPointerId = e.pointerId;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.cinematicYielded = true;
  }

  private onPointerMove(e: PointerEvent): void {
    if (this.pointerLocked || !this.isDragging || !this.inputEnabled || this.titleMode) return;
    if (this.dragPointerId !== null && e.pointerId !== this.dragPointerId) return;

    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    const sensScale = this.photoMode ? 0.72 : 1.0;
    this.targetYaw -= dx * DRAG_SENSITIVITY_X * sensScale;
    if (this.viewMode === 'first_person') {
      this.targetFpPitch -= dy * DRAG_SENSITIVITY_Y * sensScale;
      this.targetFpPitch = Math.max(FP_MIN_PITCH, Math.min(FP_MAX_PITCH, this.targetFpPitch));
    } else {
      this.targetPitch += dy * DRAG_SENSITIVITY_Y * sensScale;
      this.targetPitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, this.targetPitch));
    }
  }

  private onPointerUp(e: PointerEvent): void {
    if (this.dragPointerId !== null && e.pointerId !== this.dragPointerId) return;
    this.isDragging = false;
    this.dragPointerId = null;
  }

  private onWheel(e: WheelEvent): void {
    if (!this.inputEnabled || this.titleMode) return;
    e.preventDefault();
    this.cinematicYielded = true;

    if (this.viewMode === 'first_person') {
      if (e.deltaY > 0) {
        this.setViewMode('third_person');
      }
      return;
    }

    const minD = this.photoMode ? PHOTO_MIN_DIST : NORMAL_MIN_DIST;
    const maxD = this.photoMode ? PHOTO_MAX_DIST : NORMAL_MAX_DIST;
    const step = Math.sign(e.deltaY) * Math.min(2.2, Math.abs(e.deltaY) * 0.012);
    const nextDist = this.targetDistance + step;

    if (!this.photoMode && e.deltaY < 0 && nextDist < FP_SWITCH_THRESHOLD) {
      this.setViewMode('first_person');
      return;
    }

    this.targetDistance = Math.max(minD, Math.min(maxD, nextDist));
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (isEditableElement(e.target)) return;
    this.keys.add(e.code);
  }

  private onKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  dispose(): void {
    this.exitPointerLock();
    this.domElement.removeEventListener('pointerdown', this.boundPointerDown);
    window.removeEventListener('pointermove', this.boundPointerMove);
    window.removeEventListener('pointerup', this.boundPointerUp);
    window.removeEventListener('pointercancel', this.boundPointerUp);
    window.removeEventListener('mousemove', this.boundMouseMove);
    document.removeEventListener('pointerlockchange', this.boundPointerLockChange);
    this.domElement.removeEventListener('wheel', this.boundWheel);
    this.domElement.removeEventListener('contextmenu', this.boundContextMenu);
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('blur', this.boundBlur);
  }
}
