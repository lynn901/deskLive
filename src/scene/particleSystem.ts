import * as THREE from 'three';
import { groundHeightAt, mulberry32, POND_CENTER, HERO_LANDMARKS } from './terrainMath';
import {
  clampPrecipitationIntensity,
  computeWindForce,
  DEFAULT_PRECIPITATION_INTENSITY,
  PRECIPITATION_INTENSITY_MAX,
  PRECIPITATION_INTENSITY_MIN,
  windDirectionVector,
  type GravityMode,
  type TimeOfDay,
  type WeatherType,
  type WindGust,
} from './physicsLogic';
import {
  computeValleyLeafShedRate,
  createDetachedLeafState,
  pickWeightedDeciduousEmitter,
  stepFallenLeaf,
  type DeciduousCanopyEmitter,
  type FallenLeafState,
  type FallenLeafWorldContext,
} from './fallenLeafLogic';
import type { StorybookTexturePack } from './storybookTextures';

const SUN_MOTE_COUNT = 300;
const FIREFLY_COUNT = 115;
const RAIN_STREAK_COUNT = 1600;
const SNOW_FLAKE_COUNT = 1300;
const MIST_PLUME_COUNT = 96;
const LEAF_POOL_COUNT = 360;
const BURST_POOL_COUNT = 320;
const DEFAULT_LEAF_PALETTE = [0x588b4e, 0x79a653, 0xa8c658, 0x4b7d48, 0xc9b44a];

export interface LeafSimulationEnv {
  gravityMode: GravityMode;
  pondSurfaceY: number;
  pondIceCoverage: number;
  snowDepth: number;
  timeSpeed: number;
  warmth: number;
  autumnLeafDropRate: number;
  emitters: ReadonlyArray<DeciduousCanopyEmitter>;
}

/**
 * Builds an organic, gently cupped botanical leaf lying flat in the XZ plane (+Y normal).
 * Lying flat in XZ ensures grounded leaves hug sloped hills and pond water naturally,
 * while scaling Y upward during drying creates realistic sun-curled leaf edges.
 */
function createCuppedLeafGeometry(): THREE.BufferGeometry {
  // 5 cross-sections along Z (petiole base -> broad belly -> tapered apex), 3 vertices each (left, midrib, right)
  const sections: Array<[z: number, halfWidth: number, midY: number, edgeY: number]> = [
    [-0.235, 0.011, 0.008, 0.011],
    [-0.115, 0.126, 0.003, 0.032],
    [0.020, 0.160, 0.0, 0.040],
    [0.142, 0.092, 0.004, 0.028],
    [0.248, 0.006, 0.014, 0.017],
  ];

  const positions: number[] = [];
  const indices: number[] = [];

  for (let s = 0; s < sections.length; s++) {
    const [z, hw, midY, edgeY] = sections[s];
    positions.push(-hw, edgeY, z); // left edge
    positions.push(0, midY, z);    // central midrib
    positions.push(hw, edgeY, z);  // right edge
  }

  for (let s = 0; s < sections.length - 1; s++) {
    const rowA = s * 3;
    const rowB = (s + 1) * 3;
    // Left half blade (counter-clockwise when viewed from +Y)
    indices.push(rowA + 0, rowB + 0, rowB + 1);
    indices.push(rowA + 0, rowB + 1, rowA + 1);
    // Right half blade
    indices.push(rowA + 1, rowB + 1, rowB + 2);
    indices.push(rowA + 1, rowB + 2, rowA + 2);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

interface BurstParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
  color: THREE.Color;
}

interface RippleRing {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  duration: number;
  maxScale: number;
}

const _dummy = new THREE.Object3D();
const _tempColor = new THREE.Color();

export class StorybookParticleSystem {
  private readonly group = new THREE.Group();
  private weather: WeatherType = 'sunny';
  private timeOfDay: TimeOfDay = 'day';
  private fireflyIntensity = 0;
  private rainIntensity = DEFAULT_PRECIPITATION_INTENSITY;
  private snowIntensity = DEFAULT_PRECIPITATION_INTENSITY;
  private activeRainCount = 720;
  private activeSnowCount = 560;

  // 1a. Sunny golden pollen / sunlit dust motes
  private readonly sunPoints: THREE.Points;
  private readonly sunPositions: Float32Array;
  private readonly sunSeeds: Float32Array;
  private readonly sunMat: THREE.PointsMaterial;

  // 1a-night. Glowing golden-amber fireflies dancing over meadow, lone tree & pond
  private readonly fireflyPoints: THREE.Points;
  private readonly fireflyPositions: Float32Array;
  private readonly fireflyColors: Float32Array;
  private readonly fireflyBaseColors: Float32Array;
  private readonly fireflySeeds: Float32Array;
  private readonly fireflyMat: THREE.PointsMaterial;

  // 1b. Rain wind-slanted watercolor streaks (LineSegments)
  private readonly rainLines: THREE.LineSegments;
  private readonly rainPositions: Float32Array;
  private readonly rainHeads: Float32Array; // x, y, z, speed per drop
  private readonly rainMat: THREE.LineBasicMaterial;

  // 1c. Snow fluttering crystal flakes
  private readonly snowPoints: THREE.Points;
  private readonly snowPositions: Float32Array;
  private readonly snowSeeds: Float32Array;
  private readonly snowMat: THREE.PointsMaterial;

  // 1d. Overcast drifting cloud wisps & low-lying valley morning mist plumes
  private readonly mistPoints: THREE.Points;
  private readonly mistPositions: Float32Array;
  private readonly mistSeeds: Float32Array;
  private readonly mistMat: THREE.PointsMaterial;

  // 2. Physically simulated fluttering & withering 3D leaves (InstancedMesh)
  private readonly leafMesh: THREE.InstancedMesh;
  private readonly leaves: FallenLeafState[] = [];
  private leafCursor = 0;
  private activeLeafCount = 0;
  private leafShedAccumulator = 0;
  private leafColorDirty = false;
  private leafMatrixDirty = false;

  // 3. Burst pool (impact droplets, wind-ribbon streaks, rain splashes, footstep puffs)
  private readonly burstPoints: THREE.Points;
  private readonly burstPositions: Float32Array;
  private readonly burstColors: Float32Array;
  private readonly burstPool: BurstParticle[] = [];
  private burstCursor = 0;

  // 4. Ground interaction ripple ring
  private readonly ripple: RippleRing;

  private readonly rand = mulberry32(90901);

  constructor(scene: THREE.Scene, textures: StorybookTexturePack) {
    this.group.name = 'storybook-particles';

    // --- 1a. Sunny golden valley motes ---
    const sunGeo = new THREE.BufferGeometry();
    this.sunPositions = new Float32Array(SUN_MOTE_COUNT * 3);
    const sunColors = new Float32Array(SUN_MOTE_COUNT * 3);
    this.sunSeeds = new Float32Array(SUN_MOTE_COUNT);
    const sunPalette = [0xfffce4, 0xf2f4ad, 0xe2ec94, 0xfbf8df];

    for (let i = 0; i < SUN_MOTE_COUNT; i++) {
      const x = (this.rand() - 0.5) * 62;
      const z = -34 + this.rand() * 54;
      const gy = groundHeightAt(x, z);
      const y = gy + 0.6 + this.rand() * 11.5;

      this.sunPositions[i * 3 + 0] = x;
      this.sunPositions[i * 3 + 1] = y;
      this.sunPositions[i * 3 + 2] = z;
      this.sunSeeds[i] = this.rand() * Math.PI * 2;

      _tempColor.setHex(sunPalette[i % sunPalette.length]);
      sunColors[i * 3 + 0] = _tempColor.r;
      sunColors[i * 3 + 1] = _tempColor.g;
      sunColors[i * 3 + 2] = _tempColor.b;
    }

    sunGeo.setAttribute('position', new THREE.BufferAttribute(this.sunPositions, 3));
    sunGeo.setAttribute('color', new THREE.BufferAttribute(sunColors, 3));

    this.sunMat = new THREE.PointsMaterial({
      size: 0.44,
      map: textures.pollenSpriteMap,
      vertexColors: true,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.sunPoints = new THREE.Points(sunGeo, this.sunMat);
    this.sunPoints.frustumCulled = false;
    this.group.add(this.sunPoints);

    // --- 1a-night. Storybook Fireflies dancing over clearing, lone tree & pond ---
    const fireflyGeo = new THREE.BufferGeometry();
    this.fireflyPositions = new Float32Array(FIREFLY_COUNT * 3);
    this.fireflyColors = new Float32Array(FIREFLY_COUNT * 3);
    this.fireflyBaseColors = new Float32Array(FIREFLY_COUNT * 3);
    this.fireflySeeds = new Float32Array(FIREFLY_COUNT);
    const fireflyPalette = [0xffe778, 0xe8f57a, 0xffd166, 0xf8f3a2];

    for (let i = 0; i < FIREFLY_COUNT; i++) {
      let x: number;
      let z: number;
      if (i < 34) {
        // Cozy fireflies hovering over & around the meadow pond
        const ang = this.rand() * Math.PI * 2;
        const rad = this.rand() * 4.8;
        x = POND_CENTER.x + Math.cos(ang) * rad;
        z = POND_CENTER.z + Math.sin(ang) * rad * 0.85;
      } else if (i < 60) {
        // Fireflies near the lone tree & walking characters
        const ang = this.rand() * Math.PI * 2;
        const rad = 0.8 + this.rand() * 5.8;
        x = HERO_LANDMARKS.loneTree.x + Math.cos(ang) * rad;
        z = HERO_LANDMARKS.loneTree.z + Math.sin(ang) * rad * 0.8;
      } else {
        // Drifting across the valley meadow & wooded edge
        x = (this.rand() - 0.5) * 44;
        z = -24 + this.rand() * 42;
      }
      const gy = groundHeightAt(x, z);
      const y = gy + 0.45 + this.rand() * 4.2;

      this.fireflyPositions[i * 3 + 0] = x;
      this.fireflyPositions[i * 3 + 1] = y;
      this.fireflyPositions[i * 3 + 2] = z;
      this.fireflySeeds[i] = this.rand() * Math.PI * 2;

      _tempColor.setHex(fireflyPalette[i % fireflyPalette.length]);
      this.fireflyBaseColors[i * 3 + 0] = _tempColor.r;
      this.fireflyBaseColors[i * 3 + 1] = _tempColor.g;
      this.fireflyBaseColors[i * 3 + 2] = _tempColor.b;
      this.fireflyColors[i * 3 + 0] = _tempColor.r;
      this.fireflyColors[i * 3 + 1] = _tempColor.g;
      this.fireflyColors[i * 3 + 2] = _tempColor.b;
    }

    fireflyGeo.setAttribute('position', new THREE.BufferAttribute(this.fireflyPositions, 3));
    fireflyGeo.setAttribute('color', new THREE.BufferAttribute(this.fireflyColors, 3));
    this.fireflyMat = new THREE.PointsMaterial({
      size: 0.56,
      map: textures.pollenSpriteMap,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.fireflyPoints = new THREE.Points(fireflyGeo, this.fireflyMat);
    this.fireflyPoints.frustumCulled = false;
    this.fireflyPoints.visible = false;
    this.group.add(this.fireflyPoints);

    // --- 1b. Rain wind-slanted watercolor streaks ---
    const rainGeo = new THREE.BufferGeometry();
    this.rainPositions = new Float32Array(RAIN_STREAK_COUNT * 6); // 2 vertices per streak
    this.rainHeads = new Float32Array(RAIN_STREAK_COUNT * 4); // x, y, z, fallSpeed
    for (let i = 0; i < RAIN_STREAK_COUNT; i++) {
      const x = (this.rand() - 0.5) * 58;
      const z = -26 + this.rand() * 52;
      const gy = groundHeightAt(x, z);
      const y = gy + 1.0 + this.rand() * 24;
      const spd = 16.5 + this.rand() * 7.5;
      this.rainHeads[i * 4 + 0] = x;
      this.rainHeads[i * 4 + 1] = y;
      this.rainHeads[i * 4 + 2] = z;
      this.rainHeads[i * 4 + 3] = spd;

      this.rainPositions[i * 6 + 0] = x;
      this.rainPositions[i * 6 + 1] = y;
      this.rainPositions[i * 6 + 2] = z;
      this.rainPositions[i * 6 + 3] = x;
      this.rainPositions[i * 6 + 4] = y + 1.05;
      this.rainPositions[i * 6 + 5] = z;
    }
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    this.rainMat = new THREE.LineBasicMaterial({
      color: 0xe2eef0,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(rainGeo, this.rainMat);
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;
    this.group.add(this.rainLines);

    // --- 1c. Snow fluttering crystal flakes ---
    const snowGeo = new THREE.BufferGeometry();
    this.snowPositions = new Float32Array(SNOW_FLAKE_COUNT * 3);
    this.snowSeeds = new Float32Array(SNOW_FLAKE_COUNT);
    for (let i = 0; i < SNOW_FLAKE_COUNT; i++) {
      const x = (this.rand() - 0.5) * 60;
      const z = -30 + this.rand() * 54;
      const gy = groundHeightAt(x, z);
      const y = gy + 0.5 + this.rand() * 20;
      this.snowPositions[i * 3 + 0] = x;
      this.snowPositions[i * 3 + 1] = y;
      this.snowPositions[i * 3 + 2] = z;
      this.snowSeeds[i] = this.rand() * Math.PI * 2;
    }
    snowGeo.setAttribute('position', new THREE.BufferAttribute(this.snowPositions, 3));
    this.snowMat = new THREE.PointsMaterial({
      size: 0.52,
      map: textures.snowSpriteMap,
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.snowPoints = new THREE.Points(snowGeo, this.snowMat);
    this.snowPoints.frustumCulled = false;
    this.snowPoints.visible = false;
    this.group.add(this.snowPoints);

    // --- 1d. Watercolor mist plumes / overcast drifting cloud wisps ---
    const mistGeo = new THREE.BufferGeometry();
    this.mistPositions = new Float32Array(MIST_PLUME_COUNT * 3);
    this.mistSeeds = new Float32Array(MIST_PLUME_COUNT);
    for (let i = 0; i < MIST_PLUME_COUNT; i++) {
      const x = (this.rand() - 0.5) * 76;
      const z = -44 + this.rand() * 64;
      const gy = groundHeightAt(x, z);
      this.mistPositions[i * 3 + 0] = x;
      this.mistPositions[i * 3 + 1] = gy + 1.8 + this.rand() * 5.2;
      this.mistPositions[i * 3 + 2] = z;
      this.mistSeeds[i] = this.rand() * Math.PI * 2;
    }
    mistGeo.setAttribute('position', new THREE.BufferAttribute(this.mistPositions, 3));
    this.mistMat = new THREE.PointsMaterial({
      size: 16.5,
      map: textures.mistSpriteMap,
      color: 0xf4f7ee,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.mistPoints = new THREE.Points(mistGeo, this.mistMat);
    this.mistPoints.frustumCulled = false;
    this.mistPoints.visible = false;
    this.group.add(this.mistPoints);

    // --- 2. Physically Simulated Cupped 3D Leaves (XZ-aligned for terrain & water resting) ---
    const leafGeo = createCuppedLeafGeometry();
    const leafMat = new THREE.MeshToonMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      gradientMap: textures.toonGradient,
    });

    this.leafMesh = new THREE.InstancedMesh(leafGeo, leafMat, LEAF_POOL_COUNT);
    this.leafMesh.frustumCulled = false;

    for (let i = 0; i < LEAF_POOL_COUNT; i++) {
      const inactive = createDetachedLeafState(
        0,
        -50,
        0,
        DEFAULT_LEAF_PALETTE[i % DEFAULT_LEAF_PALETTE.length],
        0,
        0,
        0,
        this.rand,
      );
      inactive.active = false;
      this.leaves.push(inactive);
      _dummy.position.set(0, -50, 0);
      _dummy.scale.setScalar(0.0001);
      _dummy.updateMatrix();
      this.leafMesh.setMatrixAt(i, _dummy.matrix);
      _tempColor.setHex(inactive.baseColorHex);
      this.leafMesh.setColorAt(i, _tempColor);
    }
    this.leafMesh.instanceMatrix.needsUpdate = true;
    if (this.leafMesh.instanceColor) this.leafMesh.instanceColor.needsUpdate = true;
    this.group.add(this.leafMesh);

    // --- 3. Interactive Burst Pool ---
    const burstGeo = new THREE.BufferGeometry();
    this.burstPositions = new Float32Array(BURST_POOL_COUNT * 3);
    this.burstColors = new Float32Array(BURST_POOL_COUNT * 3);

    for (let i = 0; i < BURST_POOL_COUNT; i++) {
      this.burstPositions[i * 3 + 1] = -80;
      this.burstPool.push({
        active: false,
        x: 0,
        y: -80,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 1,
        size: 1,
        color: new THREE.Color(0xfefce8),
      });
    }
    burstGeo.setAttribute('position', new THREE.BufferAttribute(this.burstPositions, 3));
    burstGeo.setAttribute('color', new THREE.BufferAttribute(this.burstColors, 3));

    const burstMat = new THREE.PointsMaterial({
      size: 0.42,
      map: textures.pollenSpriteMap,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.burstPoints = new THREE.Points(burstGeo, burstMat);
    this.burstPoints.frustumCulled = false;
    this.group.add(this.burstPoints);

    // --- 4. Painted Ripple Ring on Meadow ---
    const ringGeo = new THREE.RingGeometry(0.78, 1.0, 36);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfbf9eb,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.visible = false;
    ringMesh.renderOrder = 3;
    this.group.add(ringMesh);
    this.ripple = {
      mesh: ringMesh,
      mat: ringMat,
      active: false,
      age: 0,
      duration: 0.9,
      maxScale: 5.5,
    };

    scene.add(this.group);
    this.setWeather('sunny');
  }

  public setTimeOfDay(timeOfDay: TimeOfDay, fireflyIntensity: number): void {
    this.timeOfDay = timeOfDay;
    this.fireflyIntensity = fireflyIntensity;
    this.syncWeatherAndTimeVisuals();
  }

  public setPrecipitationIntensity(rainIntensity: number, snowIntensity: number): void {
    this.rainIntensity = clampPrecipitationIntensity(rainIntensity);
    this.snowIntensity = clampPrecipitationIntensity(snowIntensity);
    this.syncWeatherAndTimeVisuals();
  }

  public setWeather(weather: WeatherType): void {
    this.weather = weather;
    this.syncWeatherAndTimeVisuals();

    if (weather === 'cloudy') {
      // High drifting overcast watercolor cloud wisps across the upper sky & ridges
      for (let i = 0; i < MIST_PLUME_COUNT; i++) {
        const x = this.mistPositions[i * 3 + 0];
        const z = -54 + (i / MIST_PLUME_COUNT) * 66;
        const gy = groundHeightAt(x, z);
        this.mistPositions[i * 3 + 2] = z;
        this.mistPositions[i * 3 + 1] = Math.max(gy + 11.5, 19.5) + (this.mistSeeds[i] % 6.5);
      }
      this.mistPoints.geometry.attributes.position.needsUpdate = true;
    } else if (weather === 'fog') {
      // Thick poetic valley morning/night mist hugging the hollow & hillside
      for (let i = 0; i < MIST_PLUME_COUNT; i++) {
        const x = this.mistPositions[i * 3 + 0];
        const z = -42 + (i / MIST_PLUME_COUNT) * 62;
        const gy = groundHeightAt(x, z);
        this.mistPositions[i * 3 + 2] = z;
        this.mistPositions[i * 3 + 1] = gy + 0.8 + (this.mistSeeds[i] % 5.8);
      }
      this.mistPoints.geometry.attributes.position.needsUpdate = true;
    } else if (weather === 'rain') {
      // Soft rain-veil low cloud haze paired with slanted rain streaks
      for (let i = 0; i < MIST_PLUME_COUNT; i++) {
        const x = this.mistPositions[i * 3 + 0];
        const z = -50 + (i / MIST_PLUME_COUNT) * 62;
        const gy = groundHeightAt(x, z);
        this.mistPositions[i * 3 + 2] = z;
        this.mistPositions[i * 3 + 1] = Math.max(gy + 9.0, 16.5) + (this.mistSeeds[i] % 5.0);
      }
      this.mistPoints.geometry.attributes.position.needsUpdate = true;
    }
  }

  private syncWeatherAndTimeVisuals(): void {
    const isNight = this.timeOfDay === 'night';
    const intensitySpan = Math.max(0.01, PRECIPITATION_INTENSITY_MAX - PRECIPITATION_INTENSITY_MIN);
    const rainNorm = Math.max(0, Math.min(1, (this.rainIntensity - PRECIPITATION_INTENSITY_MIN) / intensitySpan));
    const snowNorm = Math.max(0, Math.min(1, (this.snowIntensity - PRECIPITATION_INTENSITY_MIN) / intensitySpan));

    this.sunPoints.visible = !isNight && this.weather === 'sunny';
    this.fireflyPoints.visible = isNight && this.fireflyIntensity > 0.05;
    this.fireflyMat.opacity = Math.min(1, this.fireflyIntensity * 0.96);

    this.activeRainCount = Math.max(
      140,
      Math.min(RAIN_STREAK_COUNT, Math.round(160 + rainNorm * (RAIN_STREAK_COUNT - 160))),
    );
    this.rainLines.geometry.setDrawRange(0, this.activeRainCount * 2);
    this.rainLines.visible = this.weather === 'rain';
    this.rainMat.color.setHex(isNight ? 0x9ec0d4 : 0xe2eef0);
    this.rainMat.opacity = (isNight ? 0.34 : 0.42) + rainNorm * (isNight ? 0.32 : 0.36);

    this.activeSnowCount = Math.max(
      120,
      Math.min(SNOW_FLAKE_COUNT, Math.round(130 + snowNorm * (SNOW_FLAKE_COUNT - 130))),
    );
    this.snowPoints.geometry.setDrawRange(0, this.activeSnowCount);
    this.snowPoints.visible = this.weather === 'snow';
    this.snowMat.color.setHex(isNight ? 0xdbe9fa : 0xffffff);
    this.snowMat.size = 0.38 + snowNorm * 0.34;
    this.snowMat.opacity = 0.74 + snowNorm * 0.24;

    this.mistPoints.visible =
      this.weather === 'cloudy' || this.weather === 'fog' || this.weather === 'rain';
    if (this.weather === 'cloudy') {
      this.mistMat.size = 24.0;
      this.mistMat.opacity = isNight ? 0.24 : 0.44;
      this.mistMat.color.setHex(isNight ? 0x2f4358 : 0xe0e7e4);
    } else if (this.weather === 'fog') {
      this.mistMat.size = 18.5;
      this.mistMat.opacity = isNight ? 0.36 : 0.56;
      this.mistMat.color.setHex(isNight ? 0x456372 : 0xf3f6ec);
    } else if (this.weather === 'rain') {
      this.mistMat.size = 19.5 + rainNorm * 7.0;
      this.mistMat.opacity = (isNight ? 0.14 : 0.19) + rainNorm * (isNight ? 0.18 : 0.24);
      this.mistMat.color.setHex(isNight ? 0x2b404e : 0xc8d8da);
    }
  }

  public getActiveLeafCount(): number {
    return this.activeLeafCount;
  }

  private allocateLeafSlot(): number {
    for (let step = 0; step < LEAF_POOL_COUNT; step++) {
      const idx = (this.leafCursor + step) % LEAF_POOL_COUNT;
      if (!this.leaves[idx].active) {
        this.leafCursor = (idx + 1) % LEAF_POOL_COUNT;
        return idx;
      }
    }
    // Pool full: recycle the most withered / oldest leaf so fresh airborne leaves remain intact
    let bestIdx = this.leafCursor;
    let bestScore = -1;
    for (let i = 0; i < LEAF_POOL_COUNT; i++) {
      const l = this.leaves[i];
      const score = l.decayProgress + (l.phaseState === 'grounded' ? 0.35 : 0);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    this.leafCursor = (bestIdx + 1) % LEAF_POOL_COUNT;
    return bestIdx;
  }

  public spawnLeaf(
    x: number,
    y: number,
    z: number,
    vx = 0,
    vy = 0,
    vz = 0,
    colorHex?: number,
    alreadyGrounded = false,
  ): void {
    const slot = this.allocateLeafSlot();
    const wasActive = this.leaves[slot].active;
    const resolvedHex =
      colorHex ?? DEFAULT_LEAF_PALETTE[slot % DEFAULT_LEAF_PALETTE.length];
    const nextState = createDetachedLeafState(
      x,
      y,
      z,
      resolvedHex,
      vx,
      vy,
      vz,
      this.rand,
      alreadyGrounded,
    );
    this.leaves[slot] = nextState;
    if (!wasActive) {
      this.activeLeafCount++;
    }

    _dummy.position.set(nextState.x, nextState.y, nextState.z);
    _dummy.rotation.set(nextState.rx, nextState.ry, nextState.rz);
    _dummy.scale.set(
      Math.max(0.001, nextState.renderScaleX),
      Math.max(0.001, nextState.renderScaleY),
      Math.max(0.001, nextState.renderScaleZ),
    );
    _dummy.updateMatrix();
    this.leafMesh.setMatrixAt(slot, _dummy.matrix);
    _tempColor.setHex(nextState.renderColorHex);
    this.leafMesh.setColorAt(slot, _tempColor);
    this.leafMatrixDirty = true;
    this.leafColorDirty = true;
  }

  public emitTreeLeafShower(
    cx: number,
    cy: number,
    cz: number,
    count = 26,
    colorHex?: number,
    canopyRadius = 1.6,
    canopyHalfHeight = 1.1,
  ): void {
    for (let i = 0; i < count; i++) {
      const a = this.rand() * Math.PI * 2;
      const r = canopyRadius * (0.22 + this.rand() * 0.78);
      const h = (this.rand() - 0.35) * canopyHalfHeight * 1.7;
      this.spawnLeaf(
        cx + Math.cos(a) * r,
        cy + h,
        cz + Math.sin(a) * r,
        Math.cos(a) * (0.8 + this.rand() * 1.4),
        0.35 + this.rand() * 1.35,
        Math.sin(a) * (0.8 + this.rand() * 1.4),
        colorHex,
      );
    }
    this.emitImpactBurst(cx, cy + 0.2, cz, 18, 2.8, 0xfaf7dc);
  }

  /**
   * Shakes leaves loose from EVERY leafy deciduous tree touched by a wind gust,
   * matching each individual tree's live seasonal canopy pigment.
   */
  public emitGustLeavesFromEmitters(
    origin: { x: number; y: number; z: number },
    dirX: number,
    dirZ: number,
    gustRadius: number,
    emitters: ReadonlyArray<DeciduousCanopyEmitter>,
    autumnLeafDropRate: number,
  ): void {
    if (emitters.length === 0) return;
    const candidates: Array<{ emitter: DeciduousCanopyEmitter; dist: number; falloff: number }> = [];

    for (let i = 0; i < emitters.length; i++) {
      const e = emitters[i];
      if (e.foliageDensity <= 0.025) continue;

      // Check proximity to the gust core and its downwind sweep corridor
      const dx = e.x - origin.x;
      const dz = e.z - origin.z;
      const along = dx * dirX + dz * dirZ;
      const clampedAlong = Math.max(-2.5, Math.min(gustRadius * 1.2, along));
      const nearestX = origin.x + dirX * clampedAlong;
      const nearestZ = origin.z + dirZ * clampedAlong;
      const dist = Math.hypot(e.x - nearestX, e.z - nearestZ);
      const reach = gustRadius + e.canopyRadius;
      if (dist > reach) continue;

      candidates.push({ emitter: e, dist, falloff: 1 - dist / reach });
    }

    if (candidates.length === 0) return;
    candidates.sort((a, b) => a.dist - b.dist);

    let totalSpawned = 0;
    const maxPerGust = 56;
    for (let i = 0; i < candidates.length && totalSpawned < maxPerGust; i++) {
      const { emitter: e, falloff } = candidates[i];
      const count = Math.min(
        maxPerGust - totalSpawned,
        Math.max(
          1,
          Math.round((2.2 + autumnLeafDropRate * 4.5) * falloff * (0.45 + e.foliageDensity * 0.75)),
        ),
      );

      for (let k = 0; k < count; k++) {
        const ang = this.rand() * Math.PI * 2;
        const rad = e.canopyRadius * (0.28 + 0.72 * Math.sqrt(this.rand()));
        const lx = e.x + Math.cos(ang) * rad;
        const ly = e.canopyY + (this.rand() - 0.45) * e.canopyHalfHeight * 1.65;
        const lz = e.z + Math.sin(ang) * rad;
        const spd = 2.8 + falloff * 3.4 + this.rand() * 1.6;
        this.spawnLeaf(
          lx,
          ly,
          lz,
          dirX * spd + (this.rand() - 0.5) * 1.2,
          0.45 + this.rand() * 1.45,
          dirZ * spd + (this.rand() - 0.5) * 1.2,
          e.foliageColorHex,
        );
        totalSpawned++;
      }
    }
  }

  /**
   * Seeds natural initial airborne & gradually withering fallen leaf litter beneath
   * leafy deciduous trees across the valley on initial scene load or reset.
   */
  public seedInitialValleyLeaves(emitters: ReadonlyArray<DeciduousCanopyEmitter>): void {
    if (emitters.length === 0) return;

    // 18 gently fluttering airborne leaves detached from valley deciduous crowns
    for (let i = 0; i < 18; i++) {
      const e = pickWeightedDeciduousEmitter(emitters, this.rand());
      if (!e) break;
      const ang = this.rand() * Math.PI * 2;
      const rad = e.canopyRadius * (0.25 + 0.75 * Math.sqrt(this.rand()));
      const lx = e.x + Math.cos(ang) * rad;
      const lz = e.z + Math.sin(ang) * rad;
      const gy = groundHeightAt(lx, lz);
      const ly = Math.max(gy + 0.9, e.canopyY - this.rand() * Math.max(1.2, e.canopyY - gy - 0.8));
      this.spawnLeaf(lx, ly, lz, 0.35, -0.35, -0.12, e.foliageColorHex, false);
    }

    // 36 resting fallen leaves beneath deciduous trees at varied organic decay stages
    for (let i = 0; i < 36; i++) {
      const e = pickWeightedDeciduousEmitter(emitters, this.rand());
      if (!e) break;
      const ang = this.rand() * Math.PI * 2;
      const rad = e.canopyRadius * (0.35 + 1.25 * Math.sqrt(this.rand()));
      const lx = e.x + Math.cos(ang) * rad;
      const lz = e.z + Math.sin(ang) * rad;
      this.spawnLeaf(lx, groundHeightAt(lx, lz) + 0.03, lz, 0, 0, 0, e.foliageColorHex, true);
    }
  }

  public clearLeaves(): void {
    this.leafShedAccumulator = 0;
    this.activeLeafCount = 0;
    for (let i = 0; i < LEAF_POOL_COUNT; i++) {
      this.leaves[i].active = false;
      _dummy.position.set(0, -50, 0);
      _dummy.scale.setScalar(0.0001);
      _dummy.updateMatrix();
      this.leafMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.leafMesh.instanceMatrix.needsUpdate = true;
    this.leafMatrixDirty = false;
  }

  public emitImpactBurst(
    x: number,
    y: number,
    z: number,
    count: number,
    spreadSpeed: number,
    hexColor = 0xfaf8e2,
  ): void {
    for (let i = 0; i < count; i++) {
      const p = this.burstPool[this.burstCursor];
      this.burstCursor = (this.burstCursor + 1) % BURST_POOL_COUNT;

      const angle = this.rand() * Math.PI * 2;
      const spd = (0.35 + this.rand() * 0.85) * spreadSpeed;
      p.active = true;
      p.x = x + (this.rand() - 0.5) * 0.25;
      p.y = y + 0.08;
      p.z = z + (this.rand() - 0.5) * 0.25;
      p.vx = Math.cos(angle) * spd;
      p.vy = 1.2 + this.rand() * spreadSpeed * 0.85;
      p.vz = Math.sin(angle) * spd;
      p.age = 0;
      p.life = 0.55 + this.rand() * 0.65;
      p.color.setHex(i % 3 === 0 ? 0xb8d65e : hexColor);
    }
  }

  public emitWindStream(
    ox: number,
    oy: number,
    oz: number,
    dirX: number,
    dirZ: number,
  ): void {
    for (let i = 0; i < 28; i++) {
      const p = this.burstPool[this.burstCursor];
      this.burstCursor = (this.burstCursor + 1) % BURST_POOL_COUNT;

      const spread = (this.rand() - 0.5) * 4.5;
      p.active = true;
      p.x = ox - dirX * (this.rand() * 2.5) + -dirZ * spread;
      p.y = oy + 0.3 + this.rand() * 2.4;
      p.z = oz - dirZ * (this.rand() * 2.5) + dirX * spread;
      const spd = 6.0 + this.rand() * 6.0;
      p.vx = dirX * spd + (this.rand() - 0.5) * 1.2;
      p.vy = 0.6 + this.rand() * 1.4;
      p.vz = dirZ * spd + (this.rand() - 0.5) * 1.2;
      p.age = 0;
      p.life = 0.75 + this.rand() * 0.65;
      p.color.setHex(i % 2 === 0 ? 0xfcfbe8 : 0xd5e696);
    }
  }

  public triggerRipple(x: number, z: number, colorHex = 0xfaf7e4, maxScale = 4.6): void {
    const gy = groundHeightAt(x, z);
    this.ripple.mesh.position.set(x, gy + 0.08, z);
    this.ripple.mesh.scale.setScalar(0.35);
    this.ripple.mesh.visible = true;
    this.ripple.mat.color.setHex(colorHex);
    this.ripple.mat.opacity = 0.85;
    this.ripple.active = true;
    this.ripple.age = 0;
    this.ripple.duration = 0.85;
    this.ripple.maxScale = maxScale;
  }

  public update(
    dt: number,
    elapsed: number,
    windStrength: number,
    gusts: readonly WindGust[],
    windDirectionDeg = 75,
    leafEnv?: LeafSimulationEnv,
  ): void {
    const safeDt = Math.min(dt, 0.05);
    const windDir = windDirectionVector(windDirectionDeg);

    const hasGusts = gusts.length > 0;
    const baseWindX = windDir.x * windStrength;
    const baseWindZ = windDir.z * windStrength;

    // 1a. Update Sunny warm sunlit motes
    if (this.sunPoints.visible) {
      const posArr = this.sunPositions;
      for (let i = 0; i < SUN_MOTE_COUNT; i++) {
        const idx = i * 3;
        const seed = this.sunSeeds[i];
        let x = posArr[idx];
        let y = posArr[idx + 1];
        let z = posArr[idx + 2];

        let wx = baseWindX;
        let wy = 0;
        let wz = baseWindZ;
        if (hasGusts) {
          const wf = computeWindForce({ x, y, z }, windStrength, elapsed, gusts, windDirectionDeg);
          wx = wf.x;
          wy = wf.y;
          wz = wf.z;
        }
        x += (wx * 0.32 + Math.sin(elapsed * 0.7 + seed) * 0.28) * safeDt;
        z += (wz * 0.32 + Math.cos(elapsed * 0.6 + seed * 1.3) * 0.25) * safeDt;
        y += (Math.sin(elapsed * 1.15 + seed) * 0.34 + wy * 0.28) * safeDt;

        if (x > 32) x = -32;
        if (x < -32) x = 32;
        if (z > 22) z = -34;
        if (z < -36) z = 20;

        if (y < 14.5 || y > 24) {
          const gy = groundHeightAt(x, z);
          if (y < gy + 0.35) y = gy + 7.5 + (seed % 4);
          if (y > gy + 15) y = gy + 1.2;
        }

        posArr[idx] = x;
        posArr[idx + 1] = y;
        posArr[idx + 2] = z;
      }
      this.sunPoints.geometry.attributes.position.needsUpdate = true;
    }

    // 1a-night. Update softly pulsing golden fireflies over clearing & pond
    if (this.fireflyPoints.visible) {
      const posArr = this.fireflyPositions;
      const colArr = this.fireflyColors;
      const baseArr = this.fireflyBaseColors;
      for (let i = 0; i < FIREFLY_COUNT; i++) {
        const idx = i * 3;
        const seed = this.fireflySeeds[i];
        let x = posArr[idx];
        let y = posArr[idx + 1];
        let z = posArr[idx + 2];

        x += (Math.sin(elapsed * 0.65 + seed) * 0.36 + baseWindX * 0.14) * safeDt;
        z += (Math.cos(elapsed * 0.58 + seed * 1.4) * 0.34 + baseWindZ * 0.14) * safeDt;
        y += Math.sin(elapsed * 1.35 + seed * 1.9) * 0.26 * safeDt;

        if (x > 24) x = -24;
        if (x < -24) x = 24;
        if (z > 19) z = -22;
        if (z < -26) z = 17;

        if (y < 12.5 || y > 16.5) {
          const gy = groundHeightAt(x, z);
          if (y < gy + 0.32) y = gy + 0.65;
          if (y > gy + 5.2) y = gy + 4.4;
        }

        posArr[idx] = x;
        posArr[idx + 1] = y;
        posArr[idx + 2] = z;

        // Soft organic firefly breathing pulse
        const pulse = 0.32 + 0.68 * (0.5 + 0.5 * Math.sin(elapsed * 2.1 + seed * 2.7));
        colArr[idx + 0] = baseArr[idx + 0] * pulse;
        colArr[idx + 1] = baseArr[idx + 1] * pulse;
        colArr[idx + 2] = baseArr[idx + 2] * pulse;
      }
      this.fireflyPoints.geometry.attributes.position.needsUpdate = true;
      this.fireflyPoints.geometry.attributes.color.needsUpdate = true;
    }

    // 1b. Update Wind-Slanted Rain Streaks + gentle foreground splashes
    if (this.rainLines.visible) {
      const slantX = windDir.x * (0.9 + windStrength * 3.4);
      const slantZ = windDir.z * (0.9 + windStrength * 3.4);
      const rainSpeedScale = 0.74 + 0.30 * this.rainIntensity;
      const streakLen = 0.050 + 0.024 * this.rainIntensity;
      const splashChance = 0.012 + 0.036 * this.rainIntensity;

      for (let i = 0; i < this.activeRainCount; i++) {
        const hi = i * 4;
        let x = this.rainHeads[hi + 0];
        let y = this.rainHeads[hi + 1];
        let z = this.rainHeads[hi + 2];
        const fallSpeed = this.rainHeads[hi + 3] * rainSpeedScale;

        x += slantX * safeDt;
        y -= fallSpeed * safeDt;
        z += slantZ * safeDt;

        if (x > 30) x -= 60;
        if (x < -30) x += 60;
        if (z > 26) z -= 52;
        if (z < -26) z += 52;

        if (y < 16.5) {
          const gy = groundHeightAt(x, z);
          if (y < gy + 0.05) {
            // Occasional soft raindrop splash on the sunlit foreground clearing
            if (z > 6 && z < 17 && Math.abs(x) < 13 && this.rand() < splashChance) {
              this.emitImpactBurst(x, gy + 0.04, z, 2, 0.9, 0xe4f1f3);
            }
            x = (this.rand() - 0.5) * 58;
            z = -26 + this.rand() * 52;
            y = groundHeightAt(x, z) + 18 + this.rand() * 9;
          }
        }

        this.rainHeads[hi + 0] = x;
        this.rainHeads[hi + 1] = y;
        this.rainHeads[hi + 2] = z;

        const pi = i * 6;
        this.rainPositions[pi + 0] = x;
        this.rainPositions[pi + 1] = y;
        this.rainPositions[pi + 2] = z;
        this.rainPositions[pi + 3] = x - slantX * streakLen;
        this.rainPositions[pi + 4] = y + fallSpeed * streakLen;
        this.rainPositions[pi + 5] = z - slantZ * streakLen;
      }
      this.rainLines.geometry.attributes.position.needsUpdate = true;
    }

    // 1c. Update Fluttering Snowflakes
    if (this.snowPoints.visible) {
      const posArr = this.snowPositions;
      const snowSpeedScale = 0.74 + 0.30 * this.snowIntensity;
      for (let i = 0; i < this.activeSnowCount; i++) {
        const idx = i * 3;
        const seed = this.snowSeeds[i];
        let x = posArr[idx];
        let y = posArr[idx + 1];
        let z = posArr[idx + 2];

        let wx = baseWindX;
        let wy = 0;
        let wz = baseWindZ;
        if (hasGusts) {
          const wf = computeWindForce({ x, y, z }, windStrength, elapsed, gusts, windDirectionDeg);
          wx = wf.x;
          wy = wf.y;
          wz = wf.z;
        }
        const flutterX = Math.sin(elapsed * 1.45 + seed) * 0.72 + Math.cos(elapsed * 0.65 + seed * 1.7) * 0.35;
        const flutterZ = Math.cos(elapsed * 1.25 + seed * 1.2) * 0.65;
        const fallSpeed = (1.65 + (seed % 1.25)) * snowSpeedScale;

        x += (wx * 0.75 + flutterX) * safeDt;
        z += (wz * 0.75 + flutterZ) * safeDt;
        y += (-fallSpeed + wy * 0.45) * safeDt;

        if (x > 31) x = -31;
        if (x < -31) x = 31;
        if (z > 24) z = -30;
        if (z < -30) z = 24;

        if (y < 16.5) {
          const gy = groundHeightAt(x, z);
          if (y < gy + 0.08) {
            x = (this.rand() - 0.5) * 60;
            z = -30 + this.rand() * 54;
            y = groundHeightAt(x, z) + 15 + this.rand() * 7;
          }
        }

        posArr[idx] = x;
        posArr[idx + 1] = y;
        posArr[idx + 2] = z;
      }
      this.snowPoints.geometry.attributes.position.needsUpdate = true;
    }

    // 1d. Update Drifting Cloud Wisps (cloudy/rain) & Low Valley Mist Plumes (fog)
    if (this.mistPoints.visible) {
      const posArr = this.mistPositions;
      const driftSpeed = this.weather === 'fog' ? 0.55 + windStrength * 0.85 : 0.9 + windStrength * 1.2;
      for (let i = 0; i < MIST_PLUME_COUNT; i++) {
        const idx = i * 3;
        const seed = this.mistSeeds[i];
        let x = posArr[idx];
        let y = posArr[idx + 1];
        let z = posArr[idx + 2];

        x += (windDir.x * driftSpeed + Math.sin(elapsed * 0.25 + seed) * 0.18) * safeDt;
        z += (windDir.z * driftSpeed + Math.cos(elapsed * 0.22 + seed) * 0.14) * safeDt;

        if (x > 38) x = -38;
        if (x < -38) x = 38;
        if (z > 22) z = -48;
        if (z < -50) z = 20;

        if (this.weather === 'fog') {
          const gy = groundHeightAt(x, z);
          const targetY = gy + 0.9 + (seed % 5.6) + Math.sin(elapsed * 0.4 + seed) * 0.35;
          y += (targetY - y) * Math.min(1, safeDt * 1.8);
        }

        posArr[idx] = x;
        posArr[idx + 1] = y;
        posArr[idx + 2] = z;
      }
      this.mistPoints.geometry.attributes.position.needsUpdate = true;
    }

    // 2a. Valley-wide natural deciduous leaf shedding from ALL living leafy deciduous trees
    const emitters = leafEnv?.emitters;
    if (emitters && emitters.length > 0) {
      let activeEmitterCount = 0;
      let densitySum = 0;
      for (let i = 0; i < emitters.length; i++) {
        const d = emitters[i].foliageDensity;
        if (d > 0.025) {
          activeEmitterCount++;
          densitySum += d;
        }
      }
      const averageFoliageDensity =
        activeEmitterCount > 0 ? densitySum / activeEmitterCount : 0;

      const shedRate = computeValleyLeafShedRate({
        activeEmitterCount,
        averageFoliageDensity,
        autumnLeafDropRate: leafEnv.autumnLeafDropRate,
        windStrength,
        weather: this.weather,
        rainIntensity: this.rainIntensity,
      });

      if (shedRate > 0) {
        this.leafShedAccumulator = Math.min(8, this.leafShedAccumulator + shedRate * safeDt);
        while (this.leafShedAccumulator >= 1) {
          this.leafShedAccumulator -= 1;
          const emitter = pickWeightedDeciduousEmitter(emitters, this.rand());
          if (!emitter) break;
          const ang = this.rand() * Math.PI * 2;
          const rad = emitter.canopyRadius * (0.28 + 0.72 * Math.sqrt(this.rand()));
          const lx = emitter.x + Math.cos(ang) * rad;
          const ly =
            emitter.canopyY + (this.rand() - 0.45) * emitter.canopyHalfHeight * 1.65;
          const lz = emitter.z + Math.sin(ang) * rad;
          this.spawnLeaf(
            lx,
            ly,
            lz,
            windDir.x * windStrength * 0.75,
            -0.12 + this.rand() * 0.35,
            windDir.z * windStrength * 0.75,
            emitter.foliageColorHex,
            false,
          );
        }
      }
    }

    // 2b. Step all active fallen leaves (aerodynamics, wind skitter/re-lift, pond floating, & gradual withering)
    const leafCtx: FallenLeafWorldContext = {
      elapsed,
      windStrength,
      windDirectionDeg,
      gusts,
      gravityMode: leafEnv?.gravityMode ?? 'earth',
      weather: this.weather,
      rainIntensity: this.rainIntensity,
      snowDepth: leafEnv?.snowDepth ?? 0,
      pondSurfaceY: leafEnv?.pondSurfaceY ?? groundHeightAt(POND_CENTER.x, POND_CENTER.z) + 0.14,
      pondIceCoverage: leafEnv?.pondIceCoverage ?? 0,
      timeSpeed: leafEnv?.timeSpeed ?? 1,
      warmth: leafEnv?.warmth ?? 0.65,
    };

    let leafDirty = this.leafMatrixDirty;
    let colorDirty = this.leafColorDirty;
    let liveCount = 0;

    for (let i = 0; i < LEAF_POOL_COUNT; i++) {
      const leaf = this.leaves[i];
      if (!leaf.active) continue;

      stepFallenLeaf(leaf, safeDt, leafCtx);
      leafDirty = true;

      if (!leaf.active) {
        _dummy.position.set(0, -50, 0);
        _dummy.scale.setScalar(0.0001);
        _dummy.updateMatrix();
        this.leafMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }

      liveCount++;
      _dummy.position.set(leaf.x, leaf.y, leaf.z);
      _dummy.rotation.set(leaf.rx, leaf.ry, leaf.rz);
      _dummy.scale.set(
        Math.max(0.001, leaf.renderScaleX),
        Math.max(0.001, leaf.renderScaleY),
        Math.max(0.001, leaf.renderScaleZ),
      );
      _dummy.updateMatrix();
      this.leafMesh.setMatrixAt(i, _dummy.matrix);

      _tempColor.setHex(leaf.renderColorHex);
      this.leafMesh.setColorAt(i, _tempColor);
      colorDirty = true;
    }

    this.activeLeafCount = liveCount;
    this.leafMatrixDirty = false;
    this.leafColorDirty = false;
    if (leafDirty) {
      this.leafMesh.instanceMatrix.needsUpdate = true;
    }
    if (colorDirty && this.leafMesh.instanceColor) {
      this.leafMesh.instanceColor.needsUpdate = true;
    }

    // 3. Update burst pool
    let burstDirty = false;
    for (let i = 0; i < BURST_POOL_COUNT; i++) {
      const p = this.burstPool[i];
      if (!p.active) continue;
      burstDirty = true;

      p.age += safeDt;
      if (p.age >= p.life) {
        p.active = false;
        this.burstPositions[i * 3 + 1] = -80;
        continue;
      }

      p.vy -= 4.2 * safeDt;
      p.vx *= Math.max(0, 1 - 1.4 * safeDt);
      p.vz *= Math.max(0, 1 - 1.4 * safeDt);
      p.x += p.vx * safeDt;
      p.y += p.vy * safeDt;
      p.z += p.vz * safeDt;

      const fade = 1 - p.age / p.life;
      this.burstPositions[i * 3 + 0] = p.x;
      this.burstPositions[i * 3 + 1] = p.y;
      this.burstPositions[i * 3 + 2] = p.z;
      this.burstColors[i * 3 + 0] = p.color.r * fade + 0.76 * (1 - fade);
      this.burstColors[i * 3 + 1] = p.color.g * fade + 0.85 * (1 - fade);
      this.burstColors[i * 3 + 2] = p.color.b * fade + 0.42 * (1 - fade);
    }
    if (burstDirty) {
      this.burstPoints.geometry.attributes.position.needsUpdate = true;
      this.burstPoints.geometry.attributes.color.needsUpdate = true;
    }

    // 4. Update painted interaction ripple
    if (this.ripple.active) {
      this.ripple.age += safeDt;
      const t = Math.min(1, this.ripple.age / this.ripple.duration);
      const eased = 1 - Math.pow(1 - t, 3);
      this.ripple.mesh.scale.setScalar(0.35 + eased * this.ripple.maxScale);
      this.ripple.mat.opacity = (1 - t) * 0.78;
      if (t >= 1) {
        this.ripple.active = false;
        this.ripple.mesh.visible = false;
      }
    }
  }

  public dispose(): void {
    this.sunPoints.geometry.dispose();
    this.sunMat.dispose();
    this.fireflyPoints.geometry.dispose();
    this.fireflyMat.dispose();
    this.rainLines.geometry.dispose();
    this.rainMat.dispose();
    this.snowPoints.geometry.dispose();
    this.snowMat.dispose();
    this.mistPoints.geometry.dispose();
    this.mistMat.dispose();
    this.leafMesh.geometry.dispose();
    (this.leafMesh.material as THREE.Material).dispose();
    this.burstPoints.geometry.dispose();
    (this.burstPoints.material as THREE.Material).dispose();
    this.ripple.mesh.geometry.dispose();
    this.ripple.mat.dispose();
  }
}
