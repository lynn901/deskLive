import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import * as CANNON from 'cannon-es';
import {
  groundHeightAt,
  groundNormalAt,
  generateLandscapePlacements,
  computeGenerationSeedDispersal,
  pondRadiusAtAngle,
  pondLocalToWorld,
  pondDistanceInfo,
  pondWaterSurfaceY,
  POND_CENTER,
  HERO_LANDMARKS,
  WORLD_BOUNDS,
  ANIMAL_ROAM_BOUNDS,
  isInsideOpenMeadow,
  isNearPond,
  setActiveTerrainPreset,
  setActiveWorldAreaScale,
  terrainRockSlopeFactor,
  type AnimalObstacle,
  type AppleTreePlacement,
  type CypressPlacement,
  type FoliagePlacement,
  type PondPropPlacement,
  type SakuraTreePlacement,
  type SeasonalFlowerPlacement,
  type SeasonalFlowerSpecies,
  type SmallTreePlacement,
  type TerrainPresetId,
  type Vec3,
  type WillowTreePlacement,
} from './terrainMath';
import {
  clampCameraExplorePose,
  clampWorldAreaMultiplier,
  computeHorizonSkirtRadius,
  computePowerProfileConfig,
  computeWorldAreaBudget,
  generateDistantForestBeltPlacements,
  mapConcentratedAxis,
  sampleHorizonSkirtPoint,
  type DistantForestGrovePlacement,
  type PowerProfile,
  type PowerProfileRuntimeConfig,
  type WorldAreaBudget,
} from './worldScaleLogic';
import {
  INITIAL_WORLD_DAY,
  MAX_TIMELINE_DAYS,
  WINDFALL_ROT_DAYS,
  computeSeasonalEnvironment,
  computeSeasonalFlowerTintHex,
  evaluateApplePhenology,
  evaluateSakuraPhenology,
  evaluateSeasonalFlowerState,
  evaluateWindfallSlotDecay,
  evaluatePlantState,
  evaluatePondFloraVigor,
  generateForestEcologySpecs,
  lerpHex,
  type PlantLifecycleSpec,
} from './ecologyLogic';
import {
  getCameraPresetForTerrain,
  computeParallelViewportCameraPose,
  computeTopDownCameraPose,
  clampTopDownCameraParams,
  clampViewpointOffset,
  TOP_DOWN_PITCH_DEFAULT,
  TOP_DOWN_YAW_DEFAULT,
  TOP_DOWN_ZOOM_DEFAULT,
  DEFAULT_PRECIPITATION_INTENSITY,
  GRAVITY_VALUES,
  clampPrecipitationIntensity,
  stepSpring,
  computeWindForce,
  classifyCollisionImpact,
  windDirectionVector,
  computeTreeWindSwayTarget,
  computeSunShadowRig,
  computeMoonPhaseAppearance,
  computeWeatherAtmosphere,
  computeWeatherSkyCloudProfile,
  computeUnifiedHorizonMistHex,
  computeHorizonFogRange,
  stepFallingApplePhysics,
  computeFallenAppleRotState,
  stepSnowAccumulation,
  stepPondHydrology,
  computePondEffectiveExtent,
  type CameraPresetId,
  type FallingApplePhysicsState,
  type GravityMode,
  type PondHydrologyState,
  type TimeOfDay,
  type WeatherType,
  type PropKind,
  type SpringState,
  type WindGust,
} from './physicsLogic';
import { createStorybookTextures, type StorybookTexturePack } from './storybookTextures';
import {
  BUSH_VARIANT_COUNT,
  CYPRESS_VARIANT_COUNT,
  SMALL_TREE_VARIANT_COUNT,
  BARE_TREE_VARIANT_COUNT,
  APPLE_TREE_VARIANT_COUNT,
  WILLOW_TREE_VARIANT_COUNT,
  SAKURA_TREE_VARIANT_COUNT,
  createForestWindUniforms,
  createHorizonAtmosphereUniforms,
  HORIZON_SKY_MIST_GLSL,
  UNIFIED_ATMO_FOG_UNIFORM_DECLS,
  UNIFIED_ATMO_FOG_FRAGMENT_CHUNK,
  computeStorybookWindOffsetCpu,
  applyForestWindToMaterial,
  applySnowCoverToMaterial,
  createForestWindDepthMaterial,
  createInkOutlineMaterial,
  createLeafClusterCrownMaterial,
  createAppleOrganMaterial,
  createAppleOrganOutlineMaterial,
  createAppleOrganDepthMaterial,
  createPuffyBushGeometry,
  createCypressGeometry,
  createOvalCanopyGeometry,
  createBareTreeSkeletonGeometry,
  getBareTreePerchLocal,
  createDeciduousLeafCrownGeometry,
  createAppleTreeSkeletonGeometry,
  createAppleLeafCrownGeometry,
  createAppleBlossomGeometry,
  createAppleFruitGeometry,
  getAppleFruitLocalAnchors,
  getAppleTreePerchLocal,
  getAppleTreeSparrowPerchLocal,
  createSingleAppleMeshGeometry,
  createDeadCypressSnagGeometry,
  createWillowSkeletonGeometry,
  createWillowCurtainGeometry,
  getWillowTreePerchLocal,
  getWillowTreeSparrowPerchLocal,
  createSakuraSkeletonGeometry,
  createSakuraLeafCrownGeometry,
  createSakuraBlossomGeometry,
  getSakuraTreePerchLocal,
  getSakuraTreeSparrowPerchLocal,
  createSeasonalFlowerClusterGeometry,
  CLOUD_VARIANT_COUNT,
  createStorybookCloudGeometry,
  DISTANT_GROVE_VARIANT_COUNT,
  createDistantForestGroveGeometry,
  createLoneOvalTree,
  createPhysicsPropMesh,
  type AppleFruitAnchor,
  type ForestWindUniforms,
  type HorizonAtmosphereUniforms,
  type LoneTreeRig,
} from './storybookModels';
import {
  computeWeatherVolumeFromCamera,
  StorybookParticleSystem,
} from './particleSystem';
import type { DeciduousCanopyEmitter } from './fallenLeafLogic';
import { WoodlandAudio } from './woodlandAudio';
import { StorybookFox } from './foxActor';
import {
  computeFoxPose,
  createInitialFoxState,
  isValidFoxPosition,
  stepFoxBehavior,
  triggerFoxInterest,
  type FoxActivity,
  type FoxState,
} from './foxLogic';
import { StorybookDeer, StorybookRabbit } from './woodlandAnimalsActor';
import {
  computeDeerPose,
  computeRabbitPose,
  createInitialDeerState,
  createInitialRabbitStates,
  isValidDeerPosition,
  isValidRabbitPosition,
  stepDeerBehavior,
  stepRabbitBehavior,
  triggerDeerInterest,
  triggerRabbitInterest,
  type DeerActivity,
  type DeerState,
  type RabbitActivity,
  type RabbitState,
} from './woodlandAnimalsLogic';
import { StorybookSparrow } from './sparrowActor';
import {
  computeSparrowPose,
  createInitialSparrowStates,
  isValidSparrowGroundSpot,
  stepSparrowBehavior,
  triggerSparrowInterest,
  type SparrowActivity,
  type SparrowPerch,
  type SparrowState,
} from './sparrowLogic';
import { StorybookHedgehog, StorybookOwl } from './nocturnalActors';
import {
  computeHedgehogPose,
  computeOwlPose,
  createInitialHedgehogStates,
  createInitialOwlStates,
  isValidHedgehogPosition,
  stepHedgehogBehavior,
  stepOwlBehavior,
  triggerHedgehogInterest,
  triggerOwlInterest,
  type HedgehogActivity,
  type HedgehogState,
  type OwlActivity,
  type OwlPerch,
  type OwlState,
} from './nocturnalLogic';
import {
  type DesktopAvoidanceLayout,
  type DesktopObstacleRect,
  type ProjectedNdcPoint,
  type WorldObstacleFootprint,
  computeDesktopAvoidanceLayout,
  computeAnimalIconEscapeTarget,
  computeScreenSpaceTreeAvoidance,
  evaluateScreenVisibilityAtNdc,
  evaluateWorldPointIconClearance,
  footprintsToAnimalObstacles,
  ndcToScreenUv,
  pickBestVisibleWorldTarget,
  projectDesktopObstaclesToWorldFootprints,
} from './desktopAvoidanceLogic';
import type {
  CameraViewMode,
  DesktopViewportSlicePayload,
  EcosystemSyncSnapshot,
  SyncedAnimalPose,
} from '../desktop/macosBridge';
import {
  buildShelterBackObstacles,
  computeValleyAnimalShelters,
  createDeerWoodlandBedGroup,
  createFoxDenGroup,
  createHedgehogLeafNestGroup,
  createOwlTreeHollowGroup,
  createRabbitWarrenGroup,
  createSparrowTwigNestGroup,
  groundShelterToTerrain,
  type ValleyAnimalShelters,
} from './animalShelters';

export interface WorldHudSnapshot {
  propCount: number;
  activeGusts: number;
  cameraPreset: CameraPresetId;
  worldDay: number;
  livingTreeCount: number;
  saplingCount: number;
  deadSnagCount: number;
  foxActivity: FoxActivity;
  foxX: number;
  foxZ: number;
  deerActivity: DeerActivity;
  deerX: number;
  deerZ: number;
  rabbitActivity: RabbitActivity;
  rabbitX: number;
  rabbitZ: number;
  sparrowActivity: SparrowActivity;
  sparrowX: number;
  sparrowY: number;
  sparrowZ: number;
  owlActivity: OwlActivity;
  owlX: number;
  owlY: number;
  owlZ: number;
  hedgehogActivity: HedgehogActivity;
  hedgehogX: number;
  hedgehogZ: number;
  cameraTargetX: number;
  cameraTargetZ: number;
  soundscapeLabel: string;
  avoidedTreeCount: number;
  hiddenTreeCount: number;
  worldFootprintCount: number;
}

interface DynamicProp {
  id: number;
  kind: PropKind;
  radius: number;
  mesh: THREE.Group;
  body: CANNON.Body;
}

const MAX_PROPS = 44;
const MAX_FALLING_APPLES = 48;
const WINDFALL_SLOTS_PER_TREE = 14;
const PROP_KINDS: PropKind[] = ['leaf', 'leaf', 'dandelion', 'leaf'];

const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _quatTilt = new THREE.Quaternion();
const _tiltAxis = new THREE.Vector3();
const _vec3 = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();
const _colorA = new THREE.Color();
const _colorB = new THREE.Color();
const _colorC = new THREE.Color();
const _colorD = new THREE.Color();
const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();
const _euler = new THREE.Euler();
const _perchVec = new THREE.Vector3();
const _cannonForce = new CANNON.Vec3();

interface DispersalCache {
  cachedGen: number;
  curX: number;
  curZ: number;
  curGroundY: number;
  curYaw: number;
  avoidOffsetX: number;
  avoidOffsetZ: number;
  avoidScale: number;
  targetAvoidOffsetX: number;
  targetAvoidOffsetZ: number;
  targetAvoidScale: number;
}

interface EvergreenBushBatch {
  fill: THREE.InstancedMesh;
  outline: THREE.InstancedMesh;
  snagFill: THREE.InstancedMesh;
  snagOutline: THREE.InstancedMesh;
  items: Array<
    DispersalCache & {
      placement: FoliagePlacement;
      spec: PlantLifecycleSpec;
      groundY: number;
      tintShift: number;
    }
  >;
}

interface DeciduousWoodlandBatch {
  variant: number;
  skelFill: THREE.InstancedMesh;
  skelOutline: THREE.InstancedMesh;
  leafFill: THREE.InstancedMesh;
  densityAttr: THREE.InstancedBufferAttribute;
  items: Array<
    DispersalCache & {
      placement: FoliagePlacement;
      spec: PlantLifecycleSpec;
      groundY: number;
      tintShift: number;
    }
  >;
}

interface CypressBatch {
  fill: THREE.InstancedMesh;
  outline: THREE.InstancedMesh;
  snagFill: THREE.InstancedMesh;
  snagOutline: THREE.InstancedMesh;
  items: Array<
    DispersalCache & {
      placement: CypressPlacement;
      spec: PlantLifecycleSpec;
      groundY: number;
      yaw: number;
    }
  >;
}

interface SmallEvergreenBatch {
  variant: number;
  trunkFill: THREE.InstancedMesh;
  trunkOutline: THREE.InstancedMesh;
  canopyFill: THREE.InstancedMesh;
  canopyOutline: THREE.InstancedMesh;
  items: Array<
    DispersalCache & {
      placement: SmallTreePlacement;
      spec: PlantLifecycleSpec;
      groundY: number;
    }
  >;
}

interface SmallDeciduousBatch {
  variant: number;
  skelFill: THREE.InstancedMesh;
  skelOutline: THREE.InstancedMesh;
  leafFill: THREE.InstancedMesh;
  densityAttr: THREE.InstancedBufferAttribute;
  items: Array<
    DispersalCache & {
      placement: SmallTreePlacement;
      spec: PlantLifecycleSpec;
      groundY: number;
    }
  >;
}

interface AppleWindfallSlot {
  angle: number;
  distFactor: number;
  radiusFactor: number;
  threshold: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  shadeShift: number;
}

interface ActiveFallingApple {
  phys: FallingApplePhysicsState;
  colorHex: number;
  age: number;
  groundedAge: number;
  rotDuration: number;
  maxAge: number;
  bounceCount: number;
  inPond: boolean;
}

interface AppleTreeBatch {
  variant: number;
  skelFill: THREE.InstancedMesh;
  skelOutline: THREE.InstancedMesh;
  leafFill: THREE.InstancedMesh;
  densityAttr: THREE.InstancedBufferAttribute;
  blossomFill: THREE.InstancedMesh;
  blossomOutline: THREE.InstancedMesh;
  blossomStateAttr: THREE.InstancedBufferAttribute;
  fruitFill: THREE.InstancedMesh;
  fruitOutline: THREE.InstancedMesh;
  fruitStateAttr: THREE.InstancedBufferAttribute;
  items: Array<
    DispersalCache & {
      placement: AppleTreePlacement;
      spec: PlantLifecycleSpec;
      groundY: number;
      prevFruitDensity: number;
      dropCursor: number;
      windfallSlots: AppleWindfallSlot[];
    }
  >;
}

interface WillowTreeBatch {
  variant: number;
  skelFill: THREE.InstancedMesh;
  skelOutline: THREE.InstancedMesh;
  curtainFill: THREE.InstancedMesh;
  curtainStateAttr: THREE.InstancedBufferAttribute;
  items: Array<
    DispersalCache & {
      placement: WillowTreePlacement;
      spec: PlantLifecycleSpec;
      groundY: number;
    }
  >;
}

interface SakuraTreeBatch {
  variant: number;
  skelFill: THREE.InstancedMesh;
  skelOutline: THREE.InstancedMesh;
  leafFill: THREE.InstancedMesh;
  densityAttr: THREE.InstancedBufferAttribute;
  blossomFill: THREE.InstancedMesh;
  blossomOutline: THREE.InstancedMesh;
  blossomStateAttr: THREE.InstancedBufferAttribute;
  items: Array<
    DispersalCache & {
      placement: SakuraTreePlacement;
      spec: PlantLifecycleSpec;
      groundY: number;
    }
  >;
}

interface SeasonalFlowerBatch {
  species: SeasonalFlowerSpecies;
  mesh: THREE.InstancedMesh;
  items: Array<{
    placement: SeasonalFlowerPlacement;
    groundY: number;
    tiltQuat: THREE.Quaternion;
  }>;
}

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class StorybookWorld {
  private readonly container: HTMLElement;
  private readonly isSoftwareGl: boolean;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly fullSpanCamera: THREE.PerspectiveCamera;
  private viewportSlice: DesktopViewportSlicePayload | null = null;
  private isFollowerViewport = false;
  private currentTopDownFov = 44;
  private obstaclesByScreen: Record<string, DesktopObstacleRect[]> = {};
  private parallelPeerCameras: Array<{
    screenKey: string;
    camera: THREE.PerspectiveCamera;
    obstacles: DesktopObstacleRect[];
  }> = [];
  private onEcosystemSyncEmit?: (snapshot: EcosystemSyncSnapshot) => void;
  private ecosystemSyncAccum = 0;
  private readonly isWallpaperMode: boolean;
  private readonly forceShadowsFlag: boolean;
  private powerConfig: PowerProfileRuntimeConfig;
  private renderPaused = false;
  private cloudUpdateAccum = 0;
  private tickTimeoutId: number | null = null;
  private readonly controls: OrbitControls;
  private readonly textures: StorybookTexturePack;
  private readonly particles: StorybookParticleSystem;
  private readonly audio: WoodlandAudio;
  private readonly physicsWorld: CANNON.World;
  private readonly propMaterial: CANNON.Material;
  private readonly groundMaterial: CANNON.Material;

  private readonly loneTree: LoneTreeRig;
  private readonly terrainMesh: THREE.Mesh;
  private horizonSkirtMesh: THREE.Mesh | null = null;
  private horizonSkirtWeights: {
    valley: Float32Array;
    far: Float32Array;
    patch: Float32Array;
    rock: Float32Array;
  } | null = null;
  private distantForestBatches: Array<{
    mesh: THREE.InstancedMesh;
    items: DistantForestGrovePlacement[];
  }> = [];
  private readonly horizonAtmoUniforms: HorizonAtmosphereUniforms =
    createHorizonAtmosphereUniforms();
  private lastFogSyncCamDist = -1;
  private lastFogSyncPitchDeg = -1;
  private skyDomeMesh: THREE.Mesh | null = null;
  private readonly interactables: THREE.Object3D[] = [];
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private skyUniforms: {
    uTopColor: { value: THREE.Color };
    uMidSkyColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uWarmGlowColor: { value: THREE.Color };
    uWarmGlowStrength: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uSunGlowStrength: { value: number };
    uIsNight: { value: number };
    uMoonIllumination: { value: number };
    uCloudCoverage: { value: number };
    uCloudOpacity: { value: number };
    uCloudLightColor: { value: THREE.Color };
    uCloudShadowColor: { value: THREE.Color };
    uCloudRimColor: { value: THREE.Color };
    uCloudSoftness: { value: number };
    uCloudOffset: { value: THREE.Vector2 };
  } | null = null;
  private cloudCoverPct: number | null = null;
  private cloudSpeedScale = 1.0;
  private cloudAltitudeScale = 1.0;
  private cloudPuffScaleXZ = 1.0;
  private cloudPuffScaleY = 1.0;
  private activeCloudPuffCount = 11;
  private cloudUniforms: {
    uSunDir: { value: THREE.Vector3 };
    uLightColor: { value: THREE.Color };
    uShadowColor: { value: THREE.Color };
    uRimColor: { value: THREE.Color };
    uOpacity: { value: number };
    uFogColor: { value: THREE.Color };
    uWarmGlowColor: { value: THREE.Color };
    uWarmGlowStrength: { value: number };
    uFogNear: { value: number };
    uFogFar: { value: number };
  } | null = null;
  private cloudBatches: Array<{
    mesh: THREE.InstancedMesh;
    items: Array<{
      globalIndex: number;
      baseX: number;
      baseY: number;
      baseZ: number;
      scaleX: number;
      scaleY: number;
      scaleZ: number;
      yaw: number;
      speedFactor: number;
      bobPhase: number;
    }>;
  }> = [];
  private moonDiscMesh: THREE.Mesh | null = null;
  private moonUniforms: {
    uMoonPhase: { value: number };
    uIllumination: { value: number };
    uVisibility: { value: number };
    uSkyTopColor: { value: THREE.Color };
    uSkyMidColor: { value: THREE.Color };
    uSkyHorizonColor: { value: THREE.Color };
  } | null = null;
  private starField: THREE.Points | null = null;
  private starMat: THREE.PointsMaterial | null = null;
  private starBaseOpacity = 0;
  private pondUniforms: {
    uTime: { value: number };
    uDeepColor: { value: THREE.Color };
    uShallowColor: { value: THREE.Color };
    uSkyReflectColor: { value: THREE.Color };
    uFoamColor: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uSunIntensity: { value: number };
    uFogColor: { value: THREE.Color };
    uFogNear: { value: number };
    uFogFar: { value: number };
    uRainIntensity: { value: number };
    uIceCoverage: { value: number };
    uIceColor: { value: THREE.Color };
    uWaterExtent: { value: number };
  } | null = null;
  private pondMesh: THREE.Mesh | null = null;
  private pondOverflowMesh: THREE.Mesh | null = null;
  private pondOverflowUniforms: {
    uTime: { value: number };
    uOverflowExtent: { value: number };
    uWaterSurfaceY: { value: number };
    uDeepColor: { value: THREE.Color };
    uShallowColor: { value: THREE.Color };
    uSkyReflectColor: { value: THREE.Color };
    uFoamColor: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uSunIntensity: { value: number };
    uFogColor: { value: THREE.Color };
    uFogNear: { value: number };
    uFogFar: { value: number };
    uRainIntensity: { value: number };
  } | null = null;
  private pondStoneMat: THREE.MeshToonMaterial | null = null;
  private pondFloraGroup: THREE.Group | null = null;
  private pondFloatingLeafFill: THREE.InstancedMesh | null = null;
  private pondFloatingLeafOutline: THREE.InstancedMesh | null = null;
  private pondFloatingLeafSpecs: Array<{
    x: number;
    z: number;
    baseYaw: number;
    scale: number;
    phase: number;
    colorHex: number;
    threshold: number;
  }> = [];
  private currentPondWaterOffset = 0;
  private currentPondIceCoverage = 0;
  private snowDepth = 0;
  private pondHydrology: PondHydrologyState = {
    waterDelta: 0,
    drySeconds: 0,
    overflowExtent: 0,
  };
  private terrainVertexWeights: {
    valley: Float32Array;
    bank: Float32Array;
    bed: Float32Array;
    far: Float32Array;
    patch: Float32Array;
    rock: Float32Array;
  } | null = null;
  private readonly terrainPreset: TerrainPresetId;
  private readonly worldAreaScale: number;
  private readonly areaBudget: WorldAreaBudget;
  private explorePanMode = false;
  private readonly pressedNavKeys = new Set<string>();
  private lastFlowerCullCamX = Number.NaN;
  private lastFlowerCullCamZ = Number.NaN;
  private lastShadowFocusX = 0;
  private lastShadowFocusZ = -20;

  // Dynamic living ecology batches & shared valley wind shader uniforms
  private readonly forestRandomSeed: number;
  private readonly forestWindUniforms: ForestWindUniforms = createForestWindUniforms();
  private smoothWindStrength = 0.7;
  private smoothWindAngleRad = (75 * Math.PI) / 180;
  private windPhase = 0;
  private lastShadowTreeRotX = 0;
  private lastShadowTreeRotZ = 0;
  private evergreenBushBatches: EvergreenBushBatch[] = [];
  private deciduousWoodlandBatches: DeciduousWoodlandBatch[] = [];
  private cypressBatches: CypressBatch[] = [];
  private smallEvergreenBatches: SmallEvergreenBatch[] = [];
  private smallDeciduousBatches: SmallDeciduousBatch[] = [];
  private appleTreeBatches: AppleTreeBatch[] = [];
  private willowTreeBatches: WillowTreeBatch[] = [];
  private sakuraTreeBatches: SakuraTreeBatch[] = [];
  private seasonalFlowerBatches: SeasonalFlowerBatch[] = [];
  private appleFruitAnchors: AppleFruitAnchor[][] = [];
  private appleWindfallFill: THREE.InstancedMesh | null = null;
  private appleWindfallOutline: THREE.InstancedMesh | null = null;
  private fallingAppleFill: THREE.InstancedMesh | null = null;
  private fallingAppleOutline: THREE.InstancedMesh | null = null;
  private readonly fallingApples: ActiveFallingApple[] = [];
  private appleAmbientDropCooldown = 1.4;
  private appleAmbientTreeCursor = 0;
  private loneTreeSpec: PlantLifecycleSpec | null = null;
  private pondReedFill: THREE.InstancedMesh | null = null;
  private pondReedOutline: THREE.InstancedMesh | null = null;
  private pondReedMat: THREE.MeshToonMaterial | null = null;
  private pondReedSpecs: Array<{
    x: number;
    y: number;
    z: number;
    rotX: number;
    rotY: number;
    rotZ: number;
    scale: number;
    heightFactor: number;
  }> = [];
  private pondPadFill: THREE.InstancedMesh | null = null;
  private pondPadOutline: THREE.InstancedMesh | null = null;
  private pondPadSpecs: Array<{ placement: PondPropPlacement; zStretch: number; tintOffset: number }> = [];
  private pondBlossomGroups: Array<{ group: THREE.Group; baseScale: number }> = [];

  private readonly props: DynamicProp[] = [];
  private nextPropId = 1;
  private propKindCursor = 0;

  // Interactive & Ecological Time state
  private windSweepEnabled = false;
  private windStrength = 0.7;
  private windDirectionDeg = 75;
  private sunElevationDeg = 48;
  private sunAzimuthDeg = 318;
  private timeOfDay: TimeOfDay = 'day';
  private moonPhase = 0.18;
  private weather: WeatherType = 'sunny';
  private rainIntensity = DEFAULT_PRECIPITATION_INTENSITY;
  private snowIntensity = DEFAULT_PRECIPITATION_INTENSITY;
  private gravityMode: GravityMode = 'earth';
  private worldDay = INITIAL_WORLD_DAY;
  private timeSpeed = 3.0; // days per second (gentle continuous flow by default)
  private lastEcologySyncDay = -999;
  private lastTerrainSeasonDay = -999;
  private readonly deciduousCanopyEmitters: DeciduousCanopyEmitter[] = [];
  private hasSeededValleyLeaves = false;
  private lastAutumnLeafDropRate = 0;
  private loneTreeFoliageColorHex = 0x5c8f4b;
  private loneTreeFoliageDensity = 1;
  private livingTreeCount = 0;
  private saplingCount = 0;
  private deadSnagCount = 0;
  private gusts: WindGust[] = [];
  private nextGustId = 1;

  // Spring states for lone tree sway
  private treeSwayX: SpringState = { value: 0, velocity: 0 };
  private treeSwayZ: SpringState = { value: 0, velocity: 0 };

  // Smooth top-down camera control & optional woodland animal focus follow
  private cameraPreset: CameraPresetId = 'overlook';
  private topDownPitchDeg = TOP_DOWN_PITCH_DEFAULT;
  private topDownYawDeg = TOP_DOWN_YAW_DEFAULT;
  private topDownZoom = TOP_DOWN_ZOOM_DEFAULT;
  private cameraViewMode: CameraViewMode = 'parallel';
  private viewpointX = 0;
  private viewpointZ = 0;
  private cameraTransitionActive = false;
  private animalFollowTarget: 'fox' | 'deer' | 'rabbit' | 'sparrow' | 'owl' | 'hedgehog' | null = null;

  // Woodland animals: diurnal (deer, rabbits, sparrows), crepuscular (fox) & nocturnal (owls, hedgehogs)
  private readonly fox: StorybookFox;
  private foxState: FoxState;
  private readonly foxAppleSpotScratch: Array<{ x: number; z: number }> = [];
  private readonly deer: StorybookDeer;
  private deerState: DeerState;
  private readonly rabbits: StorybookRabbit[] = [];
  private rabbitStates: RabbitState[] = [];
  private readonly rabbitPeerScratch: Array<{ x: number; z: number }> = [];
  private readonly sparrows: StorybookSparrow[] = [];
  private sparrowStates: SparrowState[] = [];
  private readonly sparrowPeerScratch: Array<{ x: number; y: number; z: number }> = [];
  private readonly sparrowPerches: SparrowPerch[] = [];
  private readonly owls: StorybookOwl[] = [];
  private owlStates: OwlState[] = [];
  private readonly owlPerches: OwlPerch[] = [];
  private readonly applePerchLocals: THREE.Vector3[] = Array.from(
    { length: APPLE_TREE_VARIANT_COUNT },
    (_, v) => getAppleTreePerchLocal(v),
  );
  private readonly willowPerchLocals: THREE.Vector3[] = Array.from(
    { length: WILLOW_TREE_VARIANT_COUNT },
    (_, v) => getWillowTreePerchLocal(v),
  );
  private readonly sakuraPerchLocals: THREE.Vector3[] = Array.from(
    { length: SAKURA_TREE_VARIANT_COUNT },
    (_, v) => getSakuraTreePerchLocal(v),
  );
  private readonly barePerchLocals: THREE.Vector3[] = Array.from(
    { length: BARE_TREE_VARIANT_COUNT },
    (_, v) => getBareTreePerchLocal(v),
  );
  private readonly appleSparrowPerchLocals: THREE.Vector3[] = Array.from(
    { length: APPLE_TREE_VARIANT_COUNT },
    (_, v) => getAppleTreeSparrowPerchLocal(v),
  );
  private readonly willowSparrowPerchLocals: THREE.Vector3[] = Array.from(
    { length: WILLOW_TREE_VARIANT_COUNT },
    (_, v) => getWillowTreeSparrowPerchLocal(v),
  );
  private readonly sakuraSparrowPerchLocals: THREE.Vector3[] = Array.from(
    { length: SAKURA_TREE_VARIANT_COUNT },
    (_, v) => getSakuraTreeSparrowPerchLocal(v),
  );
  private readonly instancedPerchWindAnchors: Array<{
    target: { x: number; y: number; z: number };
    baseX: number;
    baseY: number;
    baseZ: number;
    origX: number;
    origY: number;
    origZ: number;
    localY: number;
    baseScaleY: number;
  }> = [];
  private readonly perchWindOffsetScratch = new THREE.Vector3();
  private valleyShelters: ValleyAnimalShelters = computeValleyAnimalShelters();
  private readonly instancedSparrowNests: THREE.Group[] = [];
  private readonly secondaryOwlHollows: THREE.Group[] = [];
  private readonly instancedShelterWindAnchors: Array<{
    mesh: THREE.Object3D;
    baseX: number;
    baseY: number;
    baseZ: number;
    origX: number;
    origY: number;
    origZ: number;
    localY: number;
    baseScaleY: number;
  }> = [];
  private readonly hedgehogs: StorybookHedgehog[] = [];
  private hedgehogStates: HedgehogState[] = [];
  private readonly hedgehogPeerScratch: Array<{ x: number; z: number }> = [];
  private readonly animalObstacles: AnimalObstacle[] = [];
  private shelterBackObstacles: AnimalObstacle[] = [];
  private loneTreeAvoid = {
    offsetX: 0,
    offsetZ: 0,
    scale: 1,
    targetOffsetX: 0,
    targetOffsetZ: 0,
    targetScale: 1,
  };

  // Pointer interaction state
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private pointerDownPos = { x: 0, y: 0 };
  private isDraggingWind = false;
  private lastWindDragPoint: THREE.Vector3 | null = null;
  private lastWindDragTime = 0;

  // Desktop obstacle avoidance state (world-space ground footprint projection + tree/animal avoidance)
  private desktopObstacles: DesktopObstacleRect[] = [];
  private desktopContentObstacles: DesktopObstacleRect[] = [];
  private globalContentObstacles: DesktopObstacleRect[] = [];
  private desktopAvoidanceEnabled = false;
  private worldObstacleFootprints: WorldObstacleFootprint[] = [];
  private avoidedTreeCount = 0;
  private hiddenTreeCount = 0;
  private treeAvoidanceAnimating = false;
  private treeAvoidanceSyncAccum = 0;
  private lastFootprintCamSignature = '';
  private animalAvoidanceTimer = 0;
  private visibleSparrowPerches: SparrowPerch[] = [];
  private visibleOwlPerches: OwlPerch[] = [];
  private readonly projScratch = new THREE.Vector3();
  private readonly avoidRayNdc = new THREE.Vector2();

  // Loop & lifecycle
  private frameId = 0;
  private disposed = false;
  private lastFrameMs = 0;
  private elapsed = 0;
  private hudEmitTimer = 0;
  private shadowDirty = true;
  private shadowCooldown = 0;
  private shadowWindElapsed = 0;
  private readonly onHudChange: (snapshot: WorldHudSnapshot) => void;
  private readonly onContextLost?: () => void;

  // Bound listeners for clean unmount
  private readonly boundResize: () => void;
  private readonly boundPointerDown: (e: PointerEvent) => void;
  private readonly boundPointerMove: (e: PointerEvent) => void;
  private readonly boundPointerUp: (e: PointerEvent) => void;
  private readonly boundDoubleClick: (e: MouseEvent) => void;
  private readonly boundContextMenu: (e: MouseEvent) => void;
  private readonly boundKeyDown: (e: KeyboardEvent) => void;
  private readonly boundKeyUp: (e: KeyboardEvent) => void;
  private readonly boundContextLost: (e: Event) => void;
  private readonly boundContextRestored: () => void;

  constructor(
    container: HTMLElement,
    onHudChange: (snapshot: WorldHudSnapshot) => void,
    onContextLost?: () => void,
    terrainPreset: TerrainPresetId = 'valley',
    worldAreaScale = 1.0,
  ) {
    this.terrainPreset = terrainPreset;
    this.worldAreaScale = clampWorldAreaMultiplier(worldAreaScale);
    setActiveTerrainPreset(terrainPreset);
    setActiveWorldAreaScale(this.worldAreaScale);
    this.container = container;
    this.onHudChange = onHudChange;
    this.onContextLost = onContextLost;
    this.isSoftwareGl = detectSoftwareWebGL();
    const initialSearchParams =
      typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    this.isWallpaperMode = initialSearchParams?.get('surface') === 'wallpaper';
    this.forceShadowsFlag = initialSearchParams?.get('forceShadows') === '1';
    this.powerConfig = computePowerProfileConfig('balanced', {
      isWallpaperMode: this.isWallpaperMode,
      isSoftwareGl: this.isSoftwareGl,
    });
    this.areaBudget = computeWorldAreaBudget(this.worldAreaScale, {
      isHighland: terrainPreset === 'highland',
      isSoftwareGl: this.isSoftwareGl,
    });
    const urlSeed = initialSearchParams ? Number(initialSearchParams.get('seed')) : NaN;
    this.forestRandomSeed =
      Number.isFinite(urlSeed) && urlSeed > 0
        ? Math.floor(urlSeed) >>> 0
        : ((Math.floor(Math.random() * 0x7fffffff) ^ (Date.now() & 0x7fffffff)) >>> 0) || 1337;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);

    // 1. Renderer setup (power-aware for always-on desktop wallpaper + software-WebGL safeguards)
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: this.isWallpaperMode ? 'low-power' : 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, this.powerConfig.maxPixelRatio),
    );
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    const enableShadows = this.powerConfig.shadowsEnabled || this.forceShadowsFlag;
    this.renderer.shadowMap.enabled = enableShadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.domElement.dataset.testid = 'storybook-canvas';
    container.appendChild(this.renderer.domElement);

    // 2. Scene, Antique Paper Sky & Horizon-Matched Fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#FAF8EC');
    this.scene.fog = new THREE.Fog(
      '#F6F6E8',
      56 * this.areaBudget.fogNearScale,
      152 * this.areaBudget.fogFarScale,
    );

    // 3. Controllable top-down aerial camera centered on the active storybook forest
    this.camera = new THREE.PerspectiveCamera(44, width / height, 0.25, this.areaBudget.cameraFar);
    this.fullSpanCamera = new THREE.PerspectiveCamera(
      44,
      width / height,
      0.25,
      this.areaBudget.cameraFar,
    );
    const initialTopDown = computeTopDownCameraPose(
      this.topDownPitchDeg,
      this.topDownYawDeg,
      this.topDownZoom,
      this.terrainPreset,
      this.worldAreaScale,
      width / height,
    );
    this.currentTopDownFov = initialTopDown.fov;
    this.camera.fov = initialTopDown.fov;
    this.camera.position.set(...initialTopDown.position);
    this.camera.updateProjectionMatrix();
    this.syncFullSpanCamera();

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(...initialTopDown.target);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.enablePan = true;
    this.controls.screenSpacePanning = false;
    this.controls.minDistance = 8.0;
    this.controls.maxDistance = Math.max(this.areaBudget.controlsMaxDistance, 320);
    this.controls.minPolarAngle = 0.05;
    this.controls.maxPolarAngle = Math.PI * 0.44;
    this.controls.panSpeed = 0.95 + (this.areaBudget.linearScale - 1.0) * 0.32;
    this.controls.rotateSpeed = 0.78;
    this.controls.zoomSpeed = 1.15;
    this.controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.PAN,
      RIGHT: THREE.MOUSE.PAN,
    };
    this.controls.addEventListener('start', () => {
      this.cameraTransitionActive = false;
      this.animalFollowTarget = null;
    });
    this.controls.addEventListener('end', () => {
      this.emitHud();
    });
    this.controls.update();

    // 4. Warm/Cool Storybook 3-Point Lighting Rig (dynamically driven by sun elevation & azimuth)
    this.hemiLight = new THREE.HemisphereLight(0xfffef2, 0x355c3c, 1.05);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff6dc, 1.55);
    this.sunLight.castShadow = enableShadows;
    const shadowRes = this.isSoftwareGl || this.isWallpaperMode ? 1024 : 2048;
    this.sunLight.shadow.mapSize.set(shadowRes, shadowRes);
    const initShadowRig = computeSunShadowRig({ x: -0.45, y: 0.74, z: 0.5 });
    this.sunLight.shadow.camera.near = initShadowRig.near;
    this.sunLight.shadow.camera.far = initShadowRig.far;
    const d = initShadowRig.halfExtent;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00045;
    this.sunLight.shadow.normalBias = 0.05;
    this.sunLight.shadow.radius = 2.0;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);
    this.sunLight.target.position.set(
      initShadowRig.target.x,
      initShadowRig.target.y,
      initShadowRig.target.z,
    );

    this.rimLight = new THREE.DirectionalLight(0xeef5d2, 0.42);
    this.scene.add(this.rimLight);

    // 5. Textures & Audio
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createStorybookTextures(maxAniso);
    this.audio = new WoodlandAudio();

    // 6. Build Terrain, Seamless Horizon Skirt, Sky Wash, Watercolor Pond, Instanced Forest, Footpath & Hero Subjects
    this.forestWindUniforms.atmo = this.horizonAtmoUniforms;
    this.terrainMesh = this.buildTerrainMesh();
    this.scene.add(this.terrainMesh);
    this.interactables.push(this.terrainMesh);

    this.horizonSkirtMesh = this.buildHorizonTerrainSkirt();
    this.scene.add(this.horizonSkirtMesh);
    this.buildDistantForestBelt();

    this.buildSkyBackdrop();
    this.buildStorybookClouds();
    this.buildPondMesh();
    this.setSunAngle(48, 318);
    this.buildForestAndProps();

    // Hero Lone Oval Tree (with twig-anchored Ghibli leaf-cluster crown & wind-reactive foliage)
    this.loneTree = createLoneOvalTree(this.textures, this.forestWindUniforms);
    const treeY = groundHeightAt(HERO_LANDMARKS.loneTree.x, HERO_LANDMARKS.loneTree.z);
    this.loneTree.root.position.set(
      HERO_LANDMARKS.loneTree.x,
      treeY - 0.06,
      HERO_LANDMARKS.loneTree.z,
    );
    // Sculpted bark-knot owl tree hollow centered flush on the Hero Lone Tree trunk axis beside the roost limb
    const heroOwlHollow = createOwlTreeHollowGroup(this.textures, this.forestWindUniforms);
    heroOwlHollow.position.set(0.078, 1.48, 0.028);
    heroOwlHollow.rotation.y = 0.42;
    heroOwlHollow.scale.setScalar(1.0);
    this.loneTree.swayPivot.add(heroOwlHollow);

    // One woven twig & straw sparrow cup nest mounted onto the Hero Lone Tree's primary bough
    // (other nests are dispersed across woodland trees throughout the forest)
    if (this.loneTree.sparrowPerchLocals.length > 0) {
      const boughLocal = this.loneTree.sparrowPerchLocals[0];
      const nestGroup = createSparrowTwigNestGroup(this.textures, this.forestWindUniforms);
      nestGroup.position.set(boughLocal.x, boughLocal.y - 0.025, boughLocal.z);
      nestGroup.rotation.y = 0.65;
      this.loneTree.swayPivot.add(nestGroup);
      // Lift perch point slightly so sparrows sit snugly inside the soft cream-lined woven nest cup
      boughLocal.y += 0.068;
    }
    this.scene.add(this.loneTree.root);

    // 6a. Realistic species-specific ground shelters dispersed across distinct forest zones
    //     (this.valleyShelters was already computed cleanly in buildForestAndProps before wildflowers)
    const shelterObstacles = buildShelterBackObstacles(this.valleyShelters);
    this.shelterBackObstacles = shelterObstacles;
    for (let i = 0; i < shelterObstacles.length; i++) {
      this.animalObstacles.push(shelterObstacles[i]);
    }

    const foxDenMesh = createFoxDenGroup(this.textures, this.forestWindUniforms);
    groundShelterToTerrain(
      foxDenMesh,
      this.valleyShelters.foxDen.x,
      this.valleyShelters.foxDen.z,
      this.valleyShelters.foxDen.yaw,
      { slopeFollow: 0.72, sinkOffset: 0.1 },
    );
    this.scene.add(foxDenMesh);

    const rabbitWarrenMesh = createRabbitWarrenGroup(this.textures, this.forestWindUniforms);
    groundShelterToTerrain(
      rabbitWarrenMesh,
      this.valleyShelters.rabbitWarren.x,
      this.valleyShelters.rabbitWarren.z,
      this.valleyShelters.rabbitWarren.yaw,
      { slopeFollow: 0.68, sinkOffset: 0.08 },
    );
    this.scene.add(rabbitWarrenMesh);

    const deerBedMesh = createDeerWoodlandBedGroup(this.textures, this.forestWindUniforms);
    groundShelterToTerrain(
      deerBedMesh,
      this.valleyShelters.deerBed.x,
      this.valleyShelters.deerBed.z,
      this.valleyShelters.deerBed.yaw,
      { slopeFollow: 0.84, sinkOffset: 0.05 },
    );
    this.scene.add(deerBedMesh);

    for (let i = 0; i < this.valleyShelters.hedgehogNests.length; i++) {
      const hNest = this.valleyShelters.hedgehogNests[i];
      const hNestMesh = createHedgehogLeafNestGroup(this.textures, this.forestWindUniforms);
      groundShelterToTerrain(hNestMesh, hNest.x, hNest.z, hNest.yaw, {
        slopeFollow: 0.7,
        sinkOffset: 0.045,
      });
      this.scene.add(hNestMesh);
    }

    // Pool of 6 dynamic wind-synced woven twig sparrow nests + 3 forest owl tree hollows dispersed across the woods
    for (let i = 0; i < 6; i++) {
      const nest = createSparrowTwigNestGroup(this.textures, this.forestWindUniforms);
      nest.visible = false;
      this.instancedSparrowNests.push(nest);
      this.scene.add(nest);
    }
    for (let i = 0; i < 3; i++) {
      const hollow = createOwlTreeHollowGroup(this.textures, this.forestWindUniforms);
      hollow.visible = false;
      this.secondaryOwlHollows.push(hollow);
      this.scene.add(hollow);
    }

    // 6b. Woodland Animals: Little Fox, Spotted Fawn/Deer & Fluffy Meadow Rabbits
    this.fox = new StorybookFox(this.textures);
    this.foxState = createInitialFoxState(this.forestRandomSeed ^ 0x5f07);
    const initialFoxPose = computeFoxPose(this.foxState, 0, this.windStrength);
    this.fox.update(
      this.foxState,
      initialFoxPose,
      groundHeightAt(this.foxState.x, this.foxState.z),
      groundNormalAt(this.foxState.x, this.foxState.z),
      0.016,
    );
    this.scene.add(this.fox.root);
    this.interactables.push(this.fox.hitProxy);

    this.deer = new StorybookDeer(this.textures);
    this.deerState = createInitialDeerState(this.forestRandomSeed ^ 0x3d19);
    const initialDeerPose = computeDeerPose(this.deerState, 0, this.windStrength);
    this.deer.update(
      this.deerState,
      initialDeerPose,
      groundHeightAt(this.deerState.x, this.deerState.z),
      groundNormalAt(this.deerState.x, this.deerState.z),
      0.016,
    );
    this.scene.add(this.deer.root);
    this.interactables.push(this.deer.hitProxy);

    this.rabbitStates = createInitialRabbitStates(this.forestRandomSeed ^ 0x7b41);
    for (let i = 0; i < this.rabbitStates.length; i++) {
      const rState = this.rabbitStates[i];
      const rabbit = new StorybookRabbit(this.textures, rState.variant, i);
      const initialRabbitPose = computeRabbitPose(rState, 0, this.windStrength);
      rabbit.update(
        rState,
        initialRabbitPose,
        groundHeightAt(rState.x, rState.z),
        groundNormalAt(rState.x, rState.z),
        0.016,
      );
      this.rabbits.push(rabbit);
      this.scene.add(rabbit.root);
      this.interactables.push(rabbit.hitProxy);
    }

    // 6D. Flock of 4 Eurasian Tree Sparrows (麻雀) roaming meadow, orchard & valley sky
    this.sparrowStates = createInitialSparrowStates(this.forestRandomSeed ^ 0x4c93);
    for (let i = 0; i < this.sparrowStates.length; i++) {
      const sState = this.sparrowStates[i];
      const sparrow = new StorybookSparrow(this.textures, i, sState.scaleFactor);
      const initialSparrowPose = computeSparrowPose(sState, 0, this.windStrength);
      sparrow.update(
        sState,
        initialSparrowPose,
        groundHeightAt(sState.x, sState.z),
        groundNormalAt(sState.x, sState.z),
        0.016,
      );
      this.sparrows.push(sparrow);
      this.scene.add(sparrow.root);
      this.interactables.push(sparrow.hitProxy);
    }

    // 6E. Nocturnal Woodland Owls (猫头鹰) & Woodland Hedgehogs (刺猬)
    this.owlStates = createInitialOwlStates(this.owlPerches, this.forestRandomSeed ^ 0x6a2d);
    for (let i = 0; i < this.owlStates.length; i++) {
      const oState = this.owlStates[i];
      const owl = new StorybookOwl(this.textures, i, oState.scaleFactor);
      const initialOwlPose = computeOwlPose(oState, 0, this.windStrength);
      owl.update(oState, initialOwlPose, groundHeightAt(oState.x, oState.z), 0.016);
      this.owls.push(owl);
      this.scene.add(owl.root);
      this.interactables.push(owl.hitProxy);
    }

    this.hedgehogStates = createInitialHedgehogStates(
      this.forestRandomSeed ^ 0x8e55,
      this.animalObstacles,
    );
    for (let i = 0; i < this.hedgehogStates.length; i++) {
      const hState = this.hedgehogStates[i];
      const nestHome = this.valleyShelters.hedgehogNests[i];
      if (nestHome) {
        hState.x = nestHome.restSpot.x;
        hState.z = nestHome.restSpot.z;
        hState.yaw = nestHome.restSpot.yaw;
        hState.navAnchorX = nestHome.restSpot.x;
        hState.navAnchorZ = nestHome.restSpot.z;
      }
      const hedgehog = new StorybookHedgehog(this.textures, i, hState.scaleFactor);
      const initialHedgehogPose = computeHedgehogPose(hState, 0, this.windStrength);
      hedgehog.update(
        hState,
        initialHedgehogPose,
        groundHeightAt(hState.x, hState.z),
        groundNormalAt(hState.x, hState.z),
        0.016,
      );
      this.hedgehogs.push(hedgehog);
      this.scene.add(hedgehog.root);
      this.interactables.push(hedgehog.hitProxy);
    }

    // 7. Particle System
    this.particles = new StorybookParticleSystem(this.scene, this.textures);

    // 8. Cannon-es Real-Time Physics Engine
    this.physicsWorld = new CANNON.World();
    this.physicsWorld.gravity.set(0, GRAVITY_VALUES.earth, 0);
    this.physicsWorld.broadphase = new CANNON.SAPBroadphase(this.physicsWorld);
    this.physicsWorld.allowSleep = false;

    this.groundMaterial = new CANNON.Material('meadowGround');
    this.propMaterial = new CANNON.Material('woodlandProp');

    this.physicsWorld.addContactMaterial(
      new CANNON.ContactMaterial(this.groundMaterial, this.propMaterial, {
        friction: 0.36,
        restitution: 0.44,
      }),
    );
    this.physicsWorld.addContactMaterial(
      new CANNON.ContactMaterial(this.propMaterial, this.propMaterial, {
        friction: 0.25,
        restitution: 0.56,
      }),
    );

    this.buildTerrainPhysicsHeightfield();
    this.buildHeroPhysicsColliders();

    // Seed initial charming woodland physics objects gently into the foreground clearing
    this.seedInitialProps();
    // Apply initial continuous ecological growth & seasonal state
    this.updateEcologyVisuals(true);

    // Anchor nocturnal owls onto the live, matrix-transformed Year-1 wooden tree boughs on Frame 0
    this.owlStates = createInitialOwlStates(this.owlPerches, this.forestRandomSeed ^ 0x6a2d);
    for (let i = 0; i < this.owlStates.length && i < this.owls.length; i++) {
      const oState = this.owlStates[i];
      const syncedPose = computeOwlPose(oState, 0, this.windStrength);
      this.owls[i].update(oState, syncedPose, groundHeightAt(oState.x, oState.z), 0.016);
    }

    // Pre-warm shaders on GPU
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // 9. Bind DOM Listeners
    this.boundResize = this.handleResize.bind(this);
    this.boundPointerDown = this.handlePointerDown.bind(this);
    this.boundPointerMove = this.handlePointerMove.bind(this);
    this.boundPointerUp = this.handlePointerUp.bind(this);
    this.boundDoubleClick = this.handleDoubleClick.bind(this);
    this.boundContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };
    this.boundKeyDown = this.handleKeyDown.bind(this);
    this.boundKeyUp = this.handleKeyUp.bind(this);
    this.boundContextLost = (e: Event) => {
      e.preventDefault();
      this.onContextLost?.();
    };
    this.boundContextRestored = () => {
      this.handleResize();
    };

    window.addEventListener('resize', this.boundResize);
    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    this.renderer.domElement.addEventListener('pointerdown', this.boundPointerDown);
    this.renderer.domElement.addEventListener('pointermove', this.boundPointerMove);
    this.renderer.domElement.addEventListener('pointerup', this.boundPointerUp);
    this.renderer.domElement.addEventListener('dblclick', this.boundDoubleClick);
    this.renderer.domElement.addEventListener('contextmenu', this.boundContextMenu);
    this.renderer.domElement.addEventListener('webglcontextlost', this.boundContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.boundContextRestored);

    this.emitHud();
    this.lastFrameMs = performance.now();
    this.tick();
  }

  private buildSkyBackdrop(): void {
    // 3-stop watercolor sky dome synced with weather, real cloud cover, sun/moon angle & drifting FBM cloud veil
    const skyGeo = new THREE.SphereGeometry(this.areaBudget.skyRadius, 36, 24);
    this.skyUniforms = {
      uTopColor: { value: new THREE.Color('#63A6D6') },
      uMidSkyColor: { value: new THREE.Color('#9ECBE4') },
      uHorizonColor: { value: new THREE.Color('#E6F0E6') },
      uWarmGlowColor: { value: new THREE.Color('#FFF4D4') },
      uWarmGlowStrength: { value: 0.28 },
      uSunDir: { value: new THREE.Vector3(-0.45, 0.74, 0.5).normalize() },
      uSunColor: { value: new THREE.Color('#FFF6DC') },
      uSunGlowStrength: { value: 1.0 },
      uIsNight: { value: 0.0 },
      uMoonIllumination: { value: 0.29 },
      uCloudCoverage: { value: 0.30 },
      uCloudOpacity: { value: 0.78 },
      uCloudLightColor: { value: new THREE.Color('#FFFDF6') },
      uCloudShadowColor: { value: new THREE.Color('#B6CFE0') },
      uCloudRimColor: { value: new THREE.Color('#FFFAF0') },
      uCloudSoftness: { value: 0.44 },
      uCloudOffset: { value: new THREE.Vector2(0, 0) },
    };
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: this.skyUniforms,
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uMidSkyColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uWarmGlowColor;
        uniform float uWarmGlowStrength;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uSunGlowStrength;
        uniform float uIsNight;
        uniform float uMoonIllumination;
        uniform float uCloudCoverage;
        uniform float uCloudOpacity;
        uniform vec3 uCloudLightColor;
        uniform vec3 uCloudShadowColor;
        uniform vec3 uCloudRimColor;
        uniform float uCloudSoftness;
        uniform vec2 uCloudOffset;
        varying vec3 vWorldPos;

        float hash21(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.23);
          return fract(p.x * p.y);
        }

        float valueNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
        }

        float fbm(vec2 p) {
          float v = 0.0;
          float amp = 0.52;
          mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
          for (int i = 0; i < 4; i++) {
            v += amp * valueNoise(p);
            p = rot * p * 2.03 + vec2(13.7, 9.2);
            amp *= 0.48;
          }
          return v;
        }

        ${HORIZON_SKY_MIST_GLSL}

        void main() {
          vec3 dir = normalize(vWorldPos - cameraPosition);
          vec3 sunNorm = normalize(uSunDir);

          // Exact directional + elevation sky base (100% shared with terrain, forest, skirt & distant canopy belt)
          vec3 horizonMist = computeHorizonSkyMist(
            dir,
            uHorizonColor,
            uWarmGlowColor,
            uWarmGlowStrength,
            sunNorm,
            1.0
          );
          vec3 col = computeAtmosphericSkyBase(
            dir,
            uHorizonColor,
            uMidSkyColor,
            uTopColor,
            uWarmGlowColor,
            uWarmGlowStrength,
            sunNorm
          );

          float sunDot = max(dot(dir, sunNorm), 0.0);
          float skyHorizonClear = smoothstep(0.012, 0.14, dir.y);
          if (uIsNight > 0.5) {
            // Phase-scaled watercolor moonbeam aura (fades softly into horizon mist so skirt rim stays 100% invisible)
            float phaseBoost = 0.22 + 0.78 * uMoonIllumination;
            float moonHalo = pow(sunDot, 12.0) * 0.30 * uSunGlowStrength * phaseBoost * skyHorizonClear;
            float innerGlow = pow(sunDot, 76.0) * 0.34 * uSunGlowStrength * phaseBoost * skyHorizonClear;
            vec3 moonColor = vec3(0.98, 0.92, 0.74);
            col = mix(col, vec3(0.28, 0.44, 0.66), clamp(moonHalo, 0.0, 0.40));
            col = mix(col, moonColor, clamp(innerGlow, 0.0, 0.42));
          } else {
            float softHalo = pow(sunDot, 12.0) * 0.24 * uSunGlowStrength * skyHorizonClear;
            float sunDisc = smoothstep(0.9965, 0.9992, sunDot) * 0.40 * uSunGlowStrength * smoothstep(0.008, 0.055, dir.y);
            col = mix(col, uSunColor, clamp(softHalo + sunDisc, 0.0, 0.62));
          }

          // Procedural high-altitude watercolor FBM cloud veil dissolving smoothly into horizon mist
          if (dir.y > 0.024) {
            vec2 skyPlaneUv = dir.xz / (dir.y + 0.24);
            vec2 cloudUv = skyPlaneUv * 2.35 + uCloudOffset;
            float n1 = fbm(cloudUv);
            float n2 = fbm(cloudUv * 2.15 - uCloudOffset * 0.35 + vec2(4.1, -2.7));
            float densityField = mix(n1, n2, 0.34);

            float threshold = mix(0.68, 0.26, clamp(uCloudCoverage, 0.0, 1.0));
            float feather = mix(0.08, 0.28, clamp(uCloudSoftness, 0.0, 1.0));
            float cloudAlpha = smoothstep(threshold - feather * 0.5, threshold + feather, densityField);
            float horizonFade = smoothstep(0.024, 0.18, dir.y);
            cloudAlpha *= horizonFade * clamp(uCloudOpacity, 0.0, 1.0);

            if (cloudAlpha > 0.005) {
              // Directional cloud underside shading by sampling slightly toward the sun/moon
              vec2 sunStep = normalize(sunNorm.xz + vec2(0.0001)) * 0.16;
              float towardSun = fbm(cloudUv + sunStep);
              float litFactor = clamp((densityField - towardSun) * 2.2 + 0.58, 0.0, 1.0);
              vec3 cloudCol = mix(uCloudShadowColor, uCloudLightColor, litFactor);

              // Luminous silver/golden cloud rim near sun/moon
              float rim = pow(sunDot, 5.0) * (1.0 - smoothstep(0.45, 0.92, cloudAlpha)) * (uIsNight > 0.5 ? 0.52 * uMoonIllumination : 0.72);
              cloudCol = mix(cloudCol, uCloudRimColor, clamp(rim, 0.0, 0.75));
              // Softly veil low clouds toward horizon mist so cloud decks melt naturally into the sky base
              cloudCol = mix(horizonMist, cloudCol, smoothstep(0.024, 0.16, dir.y));
              col = mix(col, cloudCol, clamp(cloudAlpha, 0.0, 0.95));
            }
          }

          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }
      `,
    });
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    skyDome.renderOrder = -3;
    skyDome.raycast = () => {};
    this.skyDomeMesh = skyDome;
    this.scene.add(skyDome);

    // Hand-painted twinkling storybook starfield dome (shown during night skies)
    const starCount = 340;
    const starPositions = new Float32Array(starCount * 3);
    const starColors = new Float32Array(starCount * 3);
    const starPalette = [0xfff9e2, 0xe8f1ff, 0xffe8b0, 0xf4f7ff];
    let s = 48271;
    const nextRand = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
    const radius = this.areaBudget.starRadius;
    for (let i = 0; i < starCount; i++) {
      const u = nextRand();
      const v = nextRand();
      const theta = u * Math.PI * 2;
      // Concentrate stars gracefully above the mountain horizon right down to the ridge silhouettes
      const elevRad = 0.05 + Math.pow(v, 0.9) * (Math.PI * 0.48);
      starPositions[i * 3 + 0] = Math.cos(elevRad) * Math.sin(theta) * radius;
      starPositions[i * 3 + 1] = Math.sin(elevRad) * radius;
      starPositions[i * 3 + 2] = Math.cos(elevRad) * Math.cos(theta) * radius;

      _color.setHex(starPalette[i % starPalette.length]);
      const brightness = 0.65 + nextRand() * 0.35;
      starColors[i * 3 + 0] = _color.r * brightness;
      starColors[i * 3 + 1] = _color.g * brightness;
      starColors[i * 3 + 2] = _color.b * brightness;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
    this.starMat = new THREE.PointsMaterial({
      size: 2.4 * (radius / 162),
      map: this.textures.pollenSpriteMap,
      vertexColors: true,
      transparent: true,
      opacity: 0,
      fog: false,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.starField = new THREE.Points(starGeo, this.starMat);
    this.starField.visible = false;
    this.starField.renderOrder = -2;
    this.starField.raycast = () => {};
    this.scene.add(this.starField);

    // 3D spherical storybook moon disc with continuous lunar phases, watercolor maria & earthshine
    // Rendered after starField (-2) so the unlit crescent shadow naturally occludes stars,
    // and before all terrain/cypress silhouettes (0) so distant trees frame the moon cleanly.
    this.moonUniforms = {
      uMoonPhase: { value: this.moonPhase },
      uIllumination: { value: computeMoonPhaseAppearance(this.moonPhase).illumination },
      uVisibility: { value: 1.0 },
      uSkyTopColor: { value: new THREE.Color('#0F1B2F') },
      uSkyMidColor: { value: new THREE.Color('#182B44') },
      uSkyHorizonColor: { value: new THREE.Color('#253A54') },
    };
    const moonSize = 24 * (this.areaBudget.moonDistance / 150);
    const moonGeo = new THREE.PlaneGeometry(moonSize, moonSize);
    const moonMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: this.moonUniforms,
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uMoonPhase;
        uniform float uIllumination;
        uniform float uVisibility;
        uniform vec3 uSkyTopColor;
        uniform vec3 uSkyMidColor;
        uniform vec3 uSkyHorizonColor;
        varying vec2 vUv;
        varying vec3 vWorldPos;

        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float R = 0.78;
          float r = length(p);
          float discAlpha = smoothstep(R + 0.028, R - 0.014, r);
          if (discAlpha < 0.004) discard;

          vec2 mUV = p / R;
          // Gentle storybook tilt (~15 deg) so crescents cradle gracefully above the cypress ridge
          float tilt = -0.26;
          float ct = cos(tilt);
          float st = sin(tilt);
          vec2 tUV = vec2(mUV.x * ct - mUV.y * st, mUV.x * st + mUV.y * ct);

          float z2 = max(0.0, 1.0 - dot(tUV, tUV));
          vec3 sphereN = vec3(tUV.x, tUV.y, sqrt(z2));

          // Sun-to-moon direction from continuous lunar phase [0..1)
          float phaseAngle = uMoonPhase * 6.2831853;
          vec3 sunOnMoon = normalize(vec3(sin(phaseAngle), 0.08, -cos(phaseAngle)));
          float ndl = dot(sphereN, sunOnMoon);

          // Crisp yet painterly spherical terminator
          float lit = smoothstep(-0.045, 0.135, ndl);

          // Delicate hand-painted watercolor lunar maria & warm cream glow
          float maria1 = sin(tUV.x * 4.4 + 0.8) * cos(tUV.y * 3.9 - 0.5);
          float maria2 = sin((tUV.x - tUV.y) * 6.2 + 1.2) * cos((tUV.x + tUV.y) * 5.0 - 0.3);
          float mariaPatch = smoothstep(0.16, 0.84, 0.5 + 0.34 * maria1 + 0.18 * maria2);
          vec3 creamMoon = vec3(0.98, 0.92, 0.74);
          vec3 ochreMaria = vec3(0.68, 0.62, 0.46);
          vec3 litCol = mix(creamMoon, ochreMaria, mariaPatch * 0.38);
          litCol *= mix(0.88, 1.03, smoothstep(0.0, 0.55, sphereN.z));

          // Seamless sky-matched dark side + delicate airy earthshine so unlit moon occludes stars naturally
          vec3 dir = normalize(vWorldPos - cameraPosition);
          float up = clamp(dir.y, 0.0, 1.0);
          vec3 skyBg = mix(uSkyHorizonColor, uSkyMidColor, smoothstep(0.010, 0.24, up));
          skyBg = mix(skyBg, uSkyTopColor, smoothstep(0.18, 0.72, up));
          float haloLift = 0.24 * uVisibility * (0.22 + 0.78 * uIllumination);
          vec3 localSky = mix(skyBg, vec3(0.26, 0.40, 0.60), clamp(haloLift, 0.0, 0.38));
          vec3 earthshine = mix(localSky, vec3(0.06, 0.11, 0.20), 0.22);
          float darkRim = smoothstep(0.80, 0.99, length(tUV)) * (1.0 - lit) * 0.14 * (0.4 + 0.6 * (1.0 - uIllumination));
          vec3 darkCol = earthshine + vec3(0.18, 0.28, 0.44) * darkRim;

          vec3 moonCol = mix(darkCol, litCol, lit);
          vec3 finalCol = mix(localSky, moonCol, clamp(uVisibility, 0.16, 1.0));
          float cloudFade = smoothstep(0.0, 0.22, uVisibility + 0.10);

          gl_FragColor = vec4(finalCol, discAlpha * cloudFade);
          #include <colorspace_fragment>
        }
      `,
    });
    this.moonDiscMesh = new THREE.Mesh(moonGeo, moonMat);
    this.moonDiscMesh.visible = false;
    this.moonDiscMesh.renderOrder = -1;
    this.moonDiscMesh.raycast = () => {};
    this.scene.add(this.moonDiscMesh);
  }

  private buildStorybookClouds(): void {
    // 28 fluffy volumetric 3D storybook cumulus clouds distributed across mid-far sky rings (3 draw calls total)
    const totalClouds = 28;
    const perVariant = Array.from({ length: CLOUD_VARIANT_COUNT }, () => [] as Array<{
      globalIndex: number;
      baseX: number;
      baseY: number;
      baseZ: number;
      scaleX: number;
      scaleY: number;
      scaleZ: number;
      yaw: number;
      speedFactor: number;
      bobPhase: number;
    }>);

    this.cloudUniforms = {
      uSunDir: { value: new THREE.Vector3(-0.45, 0.74, 0.5).normalize() },
      uLightColor: { value: new THREE.Color('#FFFDF6') },
      uShadowColor: { value: new THREE.Color('#B6CFE0') },
      uRimColor: { value: new THREE.Color('#FFFAF0') },
      uOpacity: { value: 0.78 },
      uFogColor: { value: new THREE.Color('#E6F0E6') },
      uWarmGlowColor: { value: new THREE.Color('#FFF4D4') },
      uWarmGlowStrength: { value: 0.28 },
      uFogNear: { value: 180 },
      uFogFar: { value: 720 },
    };

    const cloudMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: this.cloudUniforms,
      vertexShader: `
        attribute float aCloudHeight;
        varying float vCloudHeight;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        void main() {
          vCloudHeight = aCloudHeight;
          mat4 instModel = modelMatrix * instanceMatrix;
          vec4 wp = instModel * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(instModel) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDir;
        uniform vec3 uLightColor;
        uniform vec3 uShadowColor;
        uniform vec3 uRimColor;
        uniform float uOpacity;
        uniform vec3 uFogColor;
        uniform vec3 uWarmGlowColor;
        uniform float uWarmGlowStrength;
        uniform float uFogNear;
        uniform float uFogFar;
        varying float vCloudHeight;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;

        ${HORIZON_SKY_MIST_GLSL}

        void main() {
          vec3 n = normalize(vWorldNormal);
          vec3 sunNorm = normalize(uSunDir);
          vec3 toCam = normalize(cameraPosition - vWorldPos);
          vec3 viewRay = -toCam;

          float ndl = clamp(dot(n, sunNorm) * 0.5 + 0.5, 0.0, 1.0);
          float litT = clamp(mix(vCloudHeight, ndl, 0.52), 0.0, 1.0);
          // Soft stepped watercolor shading
          float paintedLit = mix(litT, smoothstep(0.18, 0.85, litT), 0.65);
          vec3 col = mix(uShadowColor, uLightColor, paintedLit);

          float fresnel = pow(1.0 - max(dot(n, toCam), 0.0), 2.4);
          float sunSide = pow(max(dot(viewRay, sunNorm), 0.0), 3.0);
          float rim = fresnel * (0.28 + 0.72 * sunSide);
          col = mix(col, uRimColor, clamp(rim * 0.68, 0.0, 0.75));

          // Softly blend distant & low-elevation clouds into exact directional sky horizon mist
          vec3 horizonMist = computeHorizonSkyMist(
            viewRay,
            uFogColor,
            uWarmGlowColor,
            uWarmGlowStrength,
            sunNorm,
            1.0
          );
          float dist = length(vWorldPos - cameraPosition);
          float fogT = smoothstep(uFogNear * 1.15, uFogFar * 1.80, dist);
          float elevFade = smoothstep(0.025, 0.17, viewRay.y);
          float mistBlend = clamp(max(fogT * 0.82, (1.0 - elevFade) * 0.85), 0.0, 0.94);
          col = mix(col, horizonMist, mistBlend);

          // Softly fade clouds when looking straight down from high top-down angles so desktop icons stay crisp
          float downLook = smoothstep(-0.92, -0.58, -abs(toCam.y));
          float alpha = uOpacity * mix(0.32, 0.94, vCloudHeight * 0.55 + 0.45) * (1.0 - fogT * 0.58) * mix(0.28, 1.0, downLook) * mix(0.15, 1.0, elevFade);
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col, alpha);
          #include <colorspace_fragment>
        }
      `,
    });

    // Deterministic pseudo-random cloud ring distribution across the expansive horizon
    let seed = 918273;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const cloudSpan = Math.round(Math.max(760, this.areaBudget.skyRadius * 0.65));
    for (let i = 0; i < totalClouds; i++) {
      const variant = i % CLOUD_VARIANT_COUNT;
      const goldenAngle = i * 2.3999632 + rand() * 0.35;
      const radius = 210 + (i / totalClouds) * (cloudSpan * 0.85) + (rand() - 0.5) * 55;
      const baseX = Math.cos(goldenAngle) * radius;
      const baseZ = -20 + Math.sin(goldenAngle) * radius;
      const baseY = 135 + rand() * 85;
      const scaleBase = 4.0 + rand() * 4.4;
      perVariant[variant].push({
        globalIndex: i,
        baseX,
        baseY,
        baseZ,
        scaleX: scaleBase * (0.90 + rand() * 0.30),
        scaleY: scaleBase * (0.66 + rand() * 0.24),
        scaleZ: scaleBase * (0.82 + rand() * 0.26),
        yaw: rand() * Math.PI * 2,
        speedFactor: 0.72 + rand() * 0.56,
        bobPhase: rand() * Math.PI * 2,
      });
    }

    this.cloudBatches = [];
    for (let v = 0; v < CLOUD_VARIANT_COUNT; v++) {
      const items = perVariant[v];
      if (items.length === 0) continue;
      const geo = createStorybookCloudGeometry(v);
      const mesh = new THREE.InstancedMesh(geo, cloudMat, items.length);
      mesh.name = `storybook-clouds-${v}`;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 2;
      mesh.raycast = () => {};
      this.scene.add(mesh);
      this.cloudBatches.push({ mesh, items });
    }
    this.updateStorybookClouds(0);
  }

  private updateStorybookClouds(elapsed: number): void {
    const dir = windDirectionVector(this.windDirectionDeg);
    const speed = (1.6 + this.smoothWindStrength * 4.2) * this.cloudSpeedScale;
    const span = Math.round(Math.max(760, this.areaBudget.skyRadius * 0.65));
    const wrap = (val: number) => {
      const shifted = ((val + span) % (span * 2) + span * 2) % (span * 2);
      return shifted - span;
    };

    if (this.skyUniforms) {
      this.skyUniforms.uCloudOffset.value.set(
        dir.x * elapsed * 0.0085 * speed * 0.35,
        dir.z * elapsed * 0.0085 * speed * 0.35,
      );
    }

    const activeLimit = this.activeCloudPuffCount;
    for (const batch of this.cloudBatches) {
      let count = 0;
      for (let i = 0; i < batch.items.length; i++) {
        const it = batch.items[i];
        if (it.globalIndex >= activeLimit) continue;
        const drift = elapsed * speed * it.speedFactor;
        const x = wrap(it.baseX + dir.x * drift);
        const z = wrap(it.baseZ + dir.z * drift + 20) - 20;
        const y = it.baseY * this.cloudAltitudeScale + Math.sin(elapsed * 0.25 + it.bobPhase) * 1.4;

        _vec3.set(x, y, z);
        _quat.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, it.yaw);
        _scale.set(
          it.scaleX * this.cloudPuffScaleXZ,
          it.scaleY * this.cloudPuffScaleY,
          it.scaleZ * this.cloudPuffScaleXZ,
        );
        _mat4.compose(_vec3, _quat, _scale);
        batch.mesh.setMatrixAt(count, _mat4);
        count++;
      }
      batch.mesh.count = count;
      if (count > 0) {
        batch.mesh.instanceMatrix.needsUpdate = true;
      }
    }
  }

  private buildPondMesh(): void {
    const radialSegs = 18;
    const angularSegs = 96;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const wy = pondWaterSurfaceY();

    // Center vertex (index 0)
    positions.push(POND_CENTER.x, wy, POND_CENTER.z);
    uvs.push(0, 0);

    // Concentric organic rings conforming to pondRadiusAtAngle, extending past rim for rain overflow swelling
    for (let ir = 1; ir <= radialSegs; ir++) {
      const rNorm = (ir / radialSegs) * 1.34;
      for (let ia = 0; ia <= angularSegs; ia++) {
        const theta = (ia / angularSegs) * Math.PI * 2;
        const r = pondRadiusAtAngle(theta) * rNorm;
        const pt = pondLocalToWorld(Math.cos(theta) * r, Math.sin(theta) * r);
        positions.push(pt.x, wy, pt.z);
        uvs.push(rNorm, theta);
      }
    }

    const ringStride = angularSegs + 1;
    // Inner fan triangles (winding counter-clockwise looking from +Y)
    for (let ia = 0; ia < angularSegs; ia++) {
      indices.push(0, 1 + ia + 1, 1 + ia);
    }
    // Outer ring quads
    for (let ir = 1; ir < radialSegs; ir++) {
      const innerStart = 1 + (ir - 1) * ringStride;
      const outerStart = 1 + ir * ringStride;
      for (let ia = 0; ia < angularSegs; ia++) {
        const a = innerStart + ia;
        const b = a + 1;
        const c = outerStart + ia;
        const d = c + 1;
        indices.push(a, b, c);
        indices.push(b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const isHighland = this.terrainPreset === 'highland';
    const isPlains = this.terrainPreset === 'plains';
    this.pondUniforms = {
      uTime: { value: 0 },
      uDeepColor: { value: new THREE.Color(isHighland ? '#3E7A7F' : isPlains ? '#4B836E' : '#56887D') },
      uShallowColor: { value: new THREE.Color(isHighland ? '#8FC6BC' : isPlains ? '#9DC8A7' : '#A7C9B4') },
      uSkyReflectColor: { value: new THREE.Color('#F1F4E2') },
      uFoamColor: { value: new THREE.Color('#F6F8EA') },
      uSunColor: { value: new THREE.Color('#FFF6DC') },
      uSunIntensity: { value: 1.55 },
      uFogColor: { value: new THREE.Color('#F6F6E8') },
      uFogNear: { value: 56 },
      uFogFar: { value: 152 },
      uRainIntensity: { value: 0 },
      uIceCoverage: { value: 0 },
      uIceColor: { value: new THREE.Color('#D3E5EB') },
      uWaterExtent: { value: 1.0 },
    };

    const pondMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: this.pondUniforms,
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform vec3 uSkyReflectColor;
        uniform vec3 uFoamColor;
        uniform vec3 uSunColor;
        uniform float uSunIntensity;
        uniform vec3 uFogColor;
        uniform float uFogNear;
        uniform float uFogFar;
        uniform float uRainIntensity;
        uniform float uIceCoverage;
        uniform vec3 uIceColor;
        uniform float uWaterExtent;
        varying vec2 vUv;
        varying vec3 vWorldPos;

        float hash21(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.23);
          return fract(p.x * p.y);
        }

        void main() {
          // Hydrological seasonal + live rainfall/drought shoreline expansion & contraction
          float rNorm = vUv.x / max(0.48, uWaterExtent);
          float theta = vUv.y;

          // Subtle hand-drawn organic shoreline wobble (stills as ice freezes the rim)
          float liquidFactor = 1.0 - smoothstep(0.15, 0.72, uIceCoverage);
          float wobble = (sin(theta * 7.0 + uTime * 0.42 * liquidFactor) * 0.011 + cos(theta * 13.0 - uTime * 0.28 * liquidFactor) * 0.005);
          float d = rNorm + wobble;
          if (d > 1.04) discard;

          // Soft mottled watercolor pigment wash (painterly depth -> shallows)
          float wash = sin(vWorldPos.x * 1.15 + vWorldPos.z * 0.85) * 0.5 + 0.5;
          float grain = sin(vWorldPos.x * 4.7 - vWorldPos.z * 3.9) * 0.04;
          float depthT = smoothstep(0.18, 0.94, d);
          vec3 col = mix(uDeepColor, uShallowColor, clamp(depthT + wash * 0.14 + grain, 0.0, 1.0));

          // Soft storybook sky-paper reflection shimmer pooled calmly near the center mirror
          float skyMask = (1.0 - smoothstep(0.12, 0.82, d)) * (0.55 + 0.45 * sin(vWorldPos.x * 0.7 - vWorldPos.z * 0.65 + uTime * 0.3 * liquidFactor));
          col = mix(col, uSkyReflectColor, skyMask * 0.26);

          // Organic translucent shoreline skim-ice creeping inward from the cold banks in deep winter
          // Leaves an authentic dark icy mirror in the middle & soft hand-drawn frosted rim (never opaque white!)
          float iceMask = 0.0;
          if (uIceCoverage > 0.02) {
            float jagged = sin(theta * 3.0 + 0.7) * 0.085 + cos(theta * 7.0 - 0.5) * 0.045 + sin(vWorldPos.x * 1.45 - vWorldPos.z * 1.35) * 0.055;
            float iceInnerEdge = clamp(1.04 - uIceCoverage * 0.68 + jagged, 0.24, 1.04);
            iceMask = smoothstep(iceInnerEdge - 0.085, iceInnerEdge + 0.055, d) * smoothstep(0.02, 0.28, uIceCoverage);

            // Soft mottled watercolor frost wash in Cartesian world coordinates (no geometric polar stripes!)
            float frostWash1 = sin(vWorldPos.x * 2.1 + vWorldPos.z * 1.7 + sin(vWorldPos.z * 1.3)) * 0.5 + 0.5;
            float frostWash2 = cos(vWorldPos.x * 3.4 - vWorldPos.z * 2.9) * 0.5 + 0.5;
            float frostMottle = frostWash1 * 0.6 + frostWash2 * 0.4;
            vec3 frostedIce = mix(uIceColor, uSkyReflectColor, 0.20 + frostMottle * 0.24);
            // Thicker frost near outer bank, glassier & more translucent near the inner thawing shelf
            float iceThickness = smoothstep(iceInnerEdge - 0.04, 0.96, d);
            col = mix(col, frostedIce, iceMask * mix(0.36, 0.62, iceThickness));

            // Delicate hand-drawn pale frost rim along the irregular thawing ice edge
            float shelfRim = smoothstep(0.055, 0.0, abs(d - iceInnerEdge)) * smoothstep(0.08, 0.32, uIceCoverage);
            col = mix(col, uFoamColor, shelfRim * 0.42);
            // Subtle crisp fine-ink inner ice edge matching the storybook linework
            float shelfInk = smoothstep(0.022, 0.0, abs(d - (iceInnerEdge - 0.015))) * smoothstep(0.15, 0.45, uIceCoverage);
            col = mix(col, vec3(0.14, 0.22, 0.26), shelfInk * 0.26);
          }

          // Delicate hand-drawn concentric still-water ripple arcs (only on liquid open water)
          float openWater = 1.0 - iceMask * 0.92;
          float rippleSpeed = 0.25 + 0.75 * liquidFactor;
          float arcPhase1 = sin(d * 20.0 - uTime * 0.85 * rippleSpeed + sin(theta * 3.0 + 0.6) * 1.1) * 0.5 + 0.5;
          float arcMask1 = smoothstep(0.32, 0.86, sin(theta * 5.0 + uTime * 0.18 * rippleSpeed) * 0.5 + 0.5);
          float ripple1 = smoothstep(0.89, 0.97, arcPhase1) * arcMask1 * smoothstep(0.15, 0.45, d) * (1.0 - smoothstep(0.84, 0.96, d));

          float arcPhase2 = sin(d * 31.0 - uTime * 0.62 * rippleSpeed - cos(theta * 4.0) * 0.9) * 0.5 + 0.5;
          float arcMask2 = smoothstep(0.45, 0.9, cos(theta * 6.0 - uTime * 0.14 * rippleSpeed) * 0.5 + 0.5);
          float ripple2 = smoothstep(0.91, 0.985, arcPhase2) * arcMask2 * smoothstep(0.25, 0.6, d) * (1.0 - smoothstep(0.86, 0.97, d));

          col = mix(col, uFoamColor, (ripple1 * 0.30 + ripple2 * 0.22) * openWater);

          // Gentle sunlit / moonlit water & ice glints
          float sparkle = smoothstep(0.92, 0.995, sin(vWorldPos.x * 3.8 + uTime * 1.2 * rippleSpeed + sin(vWorldPos.z * 4.6)) * 0.5 + 0.5)
                        * smoothstep(0.88, 0.99, cos(vWorldPos.z * 5.2 - uTime * 0.9 * rippleSpeed) * 0.5 + 0.5);
          col = mix(col, uSunColor, sparkle * clamp(uSunIntensity * 0.34, 0.06, 0.56) * (1.0 - depthT * 0.35 + iceMask * 0.25));

          // Expanding concentric watercolor raindrop ripples during rainy weather (suppressed on ice)
          if (uRainIntensity > 0.05 && openWater > 0.05) {
            vec2 grid = vWorldPos.xz * 0.85;
            vec2 cell = floor(grid);
            vec2 local = fract(grid) - 0.5;
            float rnd = hash21(cell);
            float phase = fract(uTime * (0.64 + 0.18 * uRainIntensity) + rnd);
            float ringDist = abs(length(local) - phase * 0.45);
            float ring = smoothstep(0.052, 0.01, ringDist) * (1.0 - phase) * uRainIntensity * openWater * (1.0 - smoothstep(0.82, 0.98, d));
            col = mix(col, uFoamColor, clamp(ring * 0.58, 0.0, 0.90));
          }

          // Pale cream-mint shoreline water edge highlight + crisp fine-ink contour matching bushes & trees
          float shoreLight = smoothstep(0.82, 0.92, d) * (1.0 - smoothstep(0.93, 0.99, d));
          col = mix(col, uFoamColor, shoreLight * (0.42 + iceMask * 0.22));

          float inkContour = smoothstep(0.93, 0.975, d) * (1.0 - smoothstep(0.99, 1.03, d));
          col = mix(col, vec3(0.12, 0.19, 0.15), inkContour * 0.72);

          // Seamless horizon fog blend
          float camDist = length(vWorldPos - cameraPosition);
          float fogFactor = smoothstep(uFogNear, uFogFar, camDist);
          col = mix(col, uFogColor, fogFactor);

          float alpha = (1.0 - smoothstep(0.985, 1.035, d)) * mix(0.90, 0.82 + iceMask * 0.12, depthT);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    const pondMesh = new THREE.Mesh(geo, pondMat);
    pondMesh.name = 'storybook-pond';
    pondMesh.renderOrder = 1;
    pondMesh.raycast = () => {};
    this.pondMesh = pondMesh;
    this.scene.add(pondMesh);
    this.buildPondOverflowMesh();
  }

  /**
   * Builds a terrain-hugging watercolor overflow runoff fan & rivulet sheet spilling over the pond's
   * natural lowest front-left grassy bank (theta = 1.72..3.96) directly onto the sunlit foreground meadow
   * whenever heavy rain raises the pond past its rim.
   */
  private buildPondOverflowMesh(): void {
    const angularSegs = 44;
    const radialSegs = 30;
    const thetaStart = 1.65;
    const thetaEnd = 4.05;
    const wy = pondWaterSurfaceY();

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    // Sample the exact rendered terrainMesh triangle height at each overflow vertex so the sheet
    // hugs the coarse terrain facets seamlessly without ever dipping beneath concave bank triangles
    this.terrainMesh.updateMatrixWorld(true);
    const downRay = new THREE.Raycaster();
    const downOrigin = new THREE.Vector3();
    const downDir = new THREE.Vector3(0, -1, 0);

    for (let ir = 0; ir <= radialSegs; ir++) {
      const s = ir / radialSegs; // 0 at pond lip -> 1 far down sunlit meadow grass
      for (let ia = 0; ia <= angularSegs; ia++) {
        const u = ia / angularSegs;
        const theta = thetaStart + u * (thetaEnd - thetaStart);
        const edgeEnv = Math.pow(Math.sin(u * Math.PI), 0.70);

        // Two natural topographic spillover lobes matching the lowest front-left meadow drainage slopes
        const mainLobe = Math.exp(-Math.pow((theta - 3.04) / 0.58, 2));
        const sideLobe = 0.78 * Math.exp(-Math.pow((theta - 2.38) / 0.46, 2));
        const maxReach = (1.95 + 5.15 * mainLobe + 2.65 * sideLobe) * (0.28 + 0.72 * edgeEnv);

        const baseR = pondRadiusAtAngle(theta) * 0.90;
        const curR = baseR + s * maxReach;
        // Organic hand-drawn meander bend as water trickles across the grassy slope
        const meander = Math.sin(s * Math.PI * 1.4 + theta * 2.1) * 0.36 * s * edgeEnv;
        const lx = Math.cos(theta) * curR - Math.sin(theta) * meander;
        const lz = Math.sin(theta) * curR + Math.cos(theta) * meander;
        const pt = pondLocalToWorld(lx, lz);
        const gy = groundHeightAt(pt.x, pt.z);
        downOrigin.set(pt.x, 30, pt.z);
        downRay.set(downOrigin, downDir);
        const hits = downRay.intersectObject(this.terrainMesh, false);
        const meshY = hits.length > 0 ? hits[0].point.y : gy;
        const surfaceY = Math.max(meshY, gy);

        positions.push(pt.x, surfaceY + 0.042, pt.z);
        uvs.push(s, u);
      }
    }

    const rowStride = angularSegs + 1;
    for (let ir = 0; ir < radialSegs; ir++) {
      for (let ia = 0; ia < angularSegs; ia++) {
        const a = ir * rowStride + ia;
        const b = a + 1;
        const c = (ir + 1) * rowStride + ia;
        const d = c + 1;
        indices.push(a, b, c);
        indices.push(b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    this.pondOverflowUniforms = {
      uTime: { value: 0 },
      uOverflowExtent: { value: 0 },
      uWaterSurfaceY: { value: wy + 0.10 },
      uDeepColor: { value: new THREE.Color('#476e6c') },
      uShallowColor: { value: new THREE.Color('#8bb2a4') },
      uSkyReflectColor: { value: new THREE.Color('#d2e0df') },
      uFoamColor: { value: new THREE.Color('#f4f8ee') },
      uSunColor: { value: new THREE.Color('#d8e6e8') },
      uSunIntensity: { value: 0.65 },
      uFogColor: { value: new THREE.Color('#b6c7c8') },
      uFogNear: { value: 26 },
      uFogFar: { value: 96 },
      uRainIntensity: { value: 0 },
    };

    const overflowMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      side: THREE.DoubleSide,
      uniforms: this.pondOverflowUniforms,
      vertexShader: `
        uniform float uWaterSurfaceY;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec3 p = position;
          // Seamlessly join the swollen pond mirror at the inner lip (uv.x < 0.24), then drape flush over grass
          float lipT = smoothstep(0.0, 0.24, uv.x);
          float lipY = mix(uWaterSurfaceY - 0.004, p.y, lipT);
          p.y = max(p.y, lipY);
          vec4 wp = modelMatrix * vec4(p, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uOverflowExtent;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform vec3 uSkyReflectColor;
        uniform vec3 uFoamColor;
        uniform vec3 uSunColor;
        uniform float uSunIntensity;
        uniform vec3 uFogColor;
        uniform float uFogNear;
        uniform float uFogFar;
        uniform float uRainIntensity;
        varying vec2 vUv;
        varying vec3 vWorldPos;

        float hash21(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.23);
          return fract(p.x * p.y);
        }

        void main() {
          if (uOverflowExtent <= 0.004) discard;
          float s = vUv.x;
          float u = vUv.y;

          // Organic scalloped advancing water front trickling out onto the meadow grass
          float lobeWave = sin(u * 18.85 + 0.6) * 0.085 + cos(u * 31.4 - 0.4) * 0.045;
          float flowPerturb = sin(vWorldPos.x * 1.45 - vWorldPos.z * 1.25 - uTime * 0.55) * 0.04;
          float lateralEnv = smoothstep(0.0, 0.14, u) * smoothstep(1.0, 0.86, u);
          float maxFront = clamp(uOverflowExtent * (0.98 + lobeWave + flowPerturb) * (0.35 + 0.65 * lateralEnv), 0.0, 1.0);
          if (s > maxFront + 0.03) discard;

          float frontDist = maxFront - s;
          float frontFade = smoothstep(-0.02, 0.06, frontDist);
          // Smooth seam fade into the main pond mirror at s = 0
          float innerBlend = smoothstep(0.0, 0.12, s);
          float sideFade = smoothstep(0.0, 0.10, u) * smoothstep(1.0, 0.90, u);

          // Painterly watercolor shallow wash getting lighter & clearer near the spreading grass tip
          float wash = sin(vWorldPos.x * 1.3 + vWorldPos.z * 1.1) * 0.5 + 0.5;
          float depthT = clamp(s / max(0.08, maxFront), 0.0, 1.0);
          vec3 col = mix(uDeepColor, uShallowColor, clamp(0.24 + depthT * 0.68 + wash * 0.12, 0.0, 1.0));
          col = mix(col, uSkyReflectColor, (1.0 - depthT * 0.55) * 0.28);

          // Animated outward-flowing watercolor current ripples streaming down the meadow slope
          float flowRip1 = sin(s * 24.0 - uTime * 2.15 + sin(u * 12.56) * 1.1) * 0.5 + 0.5;
          float flowRip2 = sin(s * 38.0 - uTime * 2.95 - cos(u * 18.85) * 0.8) * 0.5 + 0.5;
          float ripMask = smoothstep(0.84, 0.97, flowRip1) * 0.28 + smoothstep(0.88, 0.985, flowRip2) * 0.18;
          col = mix(col, uFoamColor, ripMask * sideFade);

          // Raindrop rings splashing on the meadow overflow puddle
          if (uRainIntensity > 0.05) {
            vec2 grid = vWorldPos.xz * 0.95;
            vec2 cell = floor(grid);
            vec2 local = fract(grid) - 0.5;
            float rnd = hash21(cell);
            float phase = fract(uTime * (0.68 + 0.18 * uRainIntensity) + rnd);
            float ringDist = abs(length(local) - phase * 0.44);
            float ring = smoothstep(0.052, 0.01, ringDist) * (1.0 - phase) * uRainIntensity;
            col = mix(col, uFoamColor, clamp(ring * 0.52, 0.0, 0.88));
          }

          // Pale foam shimmer + crisp fine-ink edge along the spreading wet grass contour
          float edgeFoam = smoothstep(0.11, 0.018, frontDist) * smoothstep(-0.01, 0.015, frontDist);
          col = mix(col, uFoamColor, edgeFoam * 0.48);
          float inkEdge = smoothstep(0.032, 0.0, abs(frontDist - 0.01));
          col = mix(col, vec3(0.12, 0.19, 0.15), inkEdge * 0.58 * sideFade);

          // Soft sunlit/sky reflection glint
          float glint = smoothstep(0.91, 0.99, sin(vWorldPos.x * 4.2 - uTime * 1.4 + vWorldPos.z * 3.6) * 0.5 + 0.5);
          col = mix(col, uSunColor, glint * clamp(uSunIntensity * 0.26, 0.05, 0.42));

          // Horizon fog blend
          float camDist = length(vWorldPos - cameraPosition);
          float fogFactor = smoothstep(uFogNear, uFogFar, camDist);
          col = mix(col, uFogColor, fogFactor);

          float alpha = frontFade * sideFade * mix(0.55, 0.90, innerBlend) * mix(0.90, 0.78, depthT);
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    const overflowMesh = new THREE.Mesh(geo, overflowMat);
    overflowMesh.name = 'storybook-pond-overflow';
    overflowMesh.renderOrder = 1;
    overflowMesh.visible = false;
    overflowMesh.raycast = () => {};
    this.pondOverflowMesh = overflowMesh;
    this.scene.add(overflowMesh);
  }

  private buildTerrainMesh(): THREE.Mesh {
    const isHighland = this.terrainPreset === 'highland';
    const isPlains = this.terrainPreset === 'plains';
    const {
      terrainWidth: width,
      terrainDepth: depth,
      segX,
      segZ,
      terrainCenterZ: centerZ,
      radialConcentration,
      linearScale,
    } = this.areaBudget;
    const halfW = width * 0.5;
    const halfD = depth * 0.5;
    const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
    geo.rotateX(-Math.PI / 2);

    // Shift terrain center toward -Z so distant hills stretch deep into the horizon
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const valleyW = new Float32Array(pos.count);
    const bankW = new Float32Array(pos.count);
    const bedW = new Float32Array(pos.count);
    const farW = new Float32Array(pos.count);
    const patchW = new Float32Array(pos.count);
    const rockW = new Float32Array(pos.count);
    const snowSuppress = new Float32Array(pos.count);
    const farStartZ = -42 * (0.76 + 0.24 * linearScale);
    const farSpan = 36 * linearScale;

    for (let i = 0; i < pos.count; i++) {
      const rawX = pos.getX(i);
      const rawZ = pos.getZ(i);
      const x =
        radialConcentration > 1.001
          ? mapConcentratedAxis(rawX / halfW, radialConcentration) * halfW
          : rawX;
      const z =
        (radialConcentration > 1.001
          ? mapConcentratedAxis(rawZ / halfD, radialConcentration) * halfD
          : rawZ) + centerZ;
      const y = groundHeightAt(x, z);
      pos.setXYZ(i, x, y, z);

      if (isPlains) {
        // Dappled sunlit glade vs. cool mossy canopy-floor shade across the flat woodland plain
        const gladeSun = isInsideOpenMeadow(x, z) ? 0.86 : 0.42;
        const dapple =
          Math.sin(x * 0.17 - z * 0.13) * 0.12 + Math.cos(x * 0.09 + z * 0.14) * 0.08;
        valleyW[i] = THREE.MathUtils.clamp(gladeSun + dapple, 0.24, 0.96);
      } else {
        valleyW[i] =
          THREE.MathUtils.clamp((y - 2.0) / (isHighland ? 13.5 : 7.5), 0, 1) * 0.75 + 0.25;
      }
      // Gentle multi-frequency organic watercolor meadow variation across slopes
      patchW[i] =
        (Math.sin(x * 0.14 + z * 0.11) * 0.5 + Math.cos(x * 0.08 - z * 0.15 + 1.3) * 0.5) *
        (isPlains ? 0.18 : 0.14);
      rockW[i] = isHighland ? terrainRockSlopeFactor(x, z) : 0;

      const pInfo = pondDistanceInfo(x, z);
      if (pInfo.normalizedDist < 1.65) {
        bankW[i] = (1 - THREE.MathUtils.smoothstep(pInfo.normalizedDist, 0.9, 1.65)) * 0.58;
        if (pInfo.normalizedDist < 1.05) {
          bedW[i] = (1 - THREE.MathUtils.smoothstep(pInfo.normalizedDist, 0.2, 1.05)) * 0.68;
          snowSuppress[i] = 1 - THREE.MathUtils.smoothstep(pInfo.normalizedDist, 0.76, 1.05);
        }
      }
      let farVal = 0;
      if (z < farStartZ) {
        farVal = THREE.MathUtils.clamp((farStartZ - z) / farSpan, 0, 1) * 0.55;
      }
      // Smoothly feather all 4 terrain edges into the distant wooded horizon skirt
      const edgeNorm = Math.max(Math.abs(x) / halfW, Math.abs(z - centerZ) / halfD);
      const edgeFar = THREE.MathUtils.smoothstep(edgeNorm, 0.74, 1.0) * 0.42;
      farW[i] = Math.max(farVal, edgeFar);
    }

    this.terrainVertexWeights = {
      valley: valleyW,
      bank: bankW,
      bed: bedW,
      far: farW,
      patch: patchW,
      rock: rockW,
    };

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSnowSuppress', new THREE.BufferAttribute(snowSuppress, 1));
    geo.computeVertexNormals();

    const mat = applySnowCoverToMaterial(
      new THREE.MeshToonMaterial({
        color: 0xffffff,
        vertexColors: true,
        map: this.textures.meadowMap,
        gradientMap: this.textures.toonGradient,
        bumpMap: this.textures.paperBumpMap,
        bumpScale: 0.04,
      }),
      this.forestWindUniforms.uSnowAmount,
      {
        slopeMin: 0.20,
        slopeMax: 0.85,
        maxBlend: 0.94,
        useTerrainSuppress: true,
      },
      this.horizonAtmoUniforms,
    );

    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.name = 'storybook-terrain';
    mesh.userData.interactType = 'terrain';
    this.updateTerrainSeasonalColors(geo, INITIAL_WORLD_DAY);
    return mesh;
  }

  private updateTerrainSeasonalColors(geo: THREE.BufferGeometry, day: number): void {
    const weights = this.terrainVertexWeights;
    const colorAttr = geo.attributes.color as THREE.BufferAttribute | undefined;
    if (!weights || !colorAttr) return;

    const env = computeSeasonalEnvironment(day);
    _colorA.setHex(env.meadowValleyHex);
    _colorB.setHex(env.meadowSunlitHex);
    _colorC.setHex(env.meadowFarHex);
    _colorD.setHex(env.meadowBankHex);
    const bedColorR = 0x5f / 255;
    const bedColorG = 0x82 / 255;
    const bedColorB = 0x6c / 255;
    // Warm sunlit limestone strata in warm seasons -> cool alpine slate in winter frost
    const winterBlend = THREE.MathUtils.clamp(1 - env.warmth * 1.35, 0, 1);
    const rockR = THREE.MathUtils.lerp(0xa4 / 255, 0x92 / 255, winterBlend);
    const rockG = THREE.MathUtils.lerp(0xa4 / 255, 0x9c / 255, winterBlend);
    const rockB = THREE.MathUtils.lerp(0x90 / 255, 0xa2 / 255, winterBlend);

    const arr = colorAttr.array as Float32Array;
    const count = colorAttr.count;
    const { valley, bank, bed, far, patch, rock } = weights;

    for (let i = 0; i < count; i++) {
      const vt = THREE.MathUtils.clamp(valley[i] + patch[i], 0, 1);
      let r = _colorA.r + (_colorB.r - _colorA.r) * vt;
      let g = _colorA.g + (_colorB.g - _colorA.g) * vt;
      let b = _colorA.b + (_colorB.b - _colorA.b) * vt;

      const rt = rock[i];
      if (rt > 0.005) {
        r += (rockR - r) * rt;
        g += (rockG - g) * rt;
        b += (rockB - b) * rt;
      }

      const bt = bank[i];
      if (bt > 0) {
        r += (_colorD.r - r) * bt;
        g += (_colorD.g - g) * bt;
        b += (_colorD.b - b) * bt;
        const dt = bed[i];
        if (dt > 0) {
          r += (bedColorR - r) * dt;
          g += (bedColorG - g) * dt;
          b += (bedColorB - b) * dt;
        }
      }

      const ft = far[i];
      if (ft > 0) {
        r += (_colorC.r - r) * ft;
        g += (_colorC.g - g) * ft;
        b += (_colorC.b - b) * ft;
      }

      arr[i * 3 + 0] = r;
      arr[i * 3 + 1] = g;
      arr[i * 3 + 2] = b;
    }
    colorAttr.needsUpdate = true;
  }

  private buildHorizonTerrainSkirt(): THREE.Mesh {
    const {
      terrainWidth: width,
      terrainDepth: depth,
      terrainCenterZ: centerZ,
      skyRadius,
    } = this.areaBudget;
    const halfW = width * 0.5;
    const halfD = depth * 0.5;
    const outerRadius = computeHorizonSkirtRadius(skyRadius);

    const segAround = 160;
    const segRadial = 18;
    const cols = segAround + 1;
    const rows = segRadial + 1;
    const vertCount = cols * rows;

    const positions = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const colors = new Float32Array(vertCount * 3);
    const radialTAttr = new Float32Array(vertCount);
    const ridgeFactorAttr = new Float32Array(vertCount);
    const valleyW = new Float32Array(vertCount);
    const farW = new Float32Array(vertCount);
    const patchW = new Float32Array(vertCount);
    const rockW = new Float32Array(vertCount);
    const isHighland = this.terrainPreset === 'highland';
    const isPlains = this.terrainPreset === 'plains';
    const farStartZ = -42 * (0.76 + 0.24 * this.areaBudget.linearScale);
    const farSpan = 36 * this.areaBudget.linearScale;

    for (let r = 0; r < rows; r++) {
      const t = r / segRadial;
      for (let c = 0; c < cols; c++) {
        const s = c / segAround;
        const idx = r * cols + c;
        const pt = sampleHorizonSkirtPoint(
          s,
          t,
          halfW,
          halfD,
          centerZ,
          outerRadius,
          this.terrainPreset,
          groundHeightAt,
        );

        positions[idx * 3 + 0] = pt.x;
        positions[idx * 3 + 1] = pt.y;
        positions[idx * 3 + 2] = pt.z;
        // 1:1 UV scale parity with PlaneGeometry(width, depth) across the perimeter seam
        uvs[idx * 2 + 0] = pt.x / width + 0.5;
        uvs[idx * 2 + 1] = (pt.z - centerZ) / depth + 0.5;
        radialTAttr[idx] = t;
        ridgeFactorAttr[idx] = pt.ridgeFactor;

        // Match exact terrainMesh weights at t = 0, then smoothly blend into rolling distant ridges
        const seamBlend = THREE.MathUtils.smoothstep(t, 0.0, 0.16);
        const seamValley = isPlains
          ? THREE.MathUtils.clamp(
              0.42 + Math.sin(pt.x * 0.17 - pt.z * 0.13) * 0.12 + Math.cos(pt.x * 0.09 + pt.z * 0.14) * 0.08,
              0.24,
              0.96,
            )
          : THREE.MathUtils.clamp((pt.y - 2.0) / (isHighland ? 13.5 : 7.5), 0, 1) * 0.75 + 0.25;
        const ridgeValley = pt.ridgeFactor * 0.62 + 0.24;
        valleyW[idx] = THREE.MathUtils.lerp(seamValley, ridgeValley, seamBlend);

        const seamFarZ =
          pt.z < farStartZ ? THREE.MathUtils.clamp((farStartZ - pt.z) / farSpan, 0, 1) * 0.55 : 0;
        const seamFar = Math.max(seamFarZ, 0.42);
        farW[idx] = Math.min(0.95, THREE.MathUtils.lerp(seamFar, 0.34 + pt.farBlend * 0.62, seamBlend));

        const seamPatch =
          (Math.sin(pt.x * 0.14 + pt.z * 0.11) * 0.5 +
            Math.cos(pt.x * 0.08 - pt.z * 0.15 + 1.3) * 0.5) *
          (isPlains ? 0.18 : 0.14);
        const distantPatch = Math.sin(pt.x * 0.055 + pt.z * 0.045) * 0.08;
        patchW[idx] = THREE.MathUtils.lerp(seamPatch, distantPatch, seamBlend);

        const seamRock = isHighland ? terrainRockSlopeFactor(pt.x, pt.z) : 0;
        const ridgeRock = isHighland ? Math.max(0, (pt.ridgeFactor - 0.62) * 0.60) * pt.farBlend : 0;
        rockW[idx] = THREE.MathUtils.lerp(seamRock, ridgeRock, seamBlend);
      }
    }

    const indices: number[] = [];
    for (let r = 0; r < segRadial; r++) {
      for (let c = 0; c < segAround; c++) {
        const a = r * cols + c;
        const b = a + 1;
        const d = (r + 1) * cols + c;
        const e = d + 1;
        // Outward-facing upward (+Y) winding so vertex normals point cleanly skyward for lighting & snow
        indices.push(a, d, b);
        indices.push(b, d, e);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aRadialT', new THREE.BufferAttribute(radialTAttr, 1));
    geo.setAttribute('aRidgeFactor', new THREE.BufferAttribute(ridgeFactorAttr, 1));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    this.horizonSkirtWeights = {
      valley: valleyW,
      far: farW,
      patch: patchW,
      rock: rockW,
    };

    // Smooth LinearFilter toon ramp matches main terrain luminance 1:1 across all sun angles with zero harsh banding
    const mat = new THREE.MeshToonMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: this.textures.meadowMap,
      gradientMap: this.textures.smoothToonGradient,
      side: THREE.FrontSide,
      fog: true,
    });
    const atmoU = this.horizonAtmoUniforms;
    const snowU = this.forestWindUniforms.uSnowAmount;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uSnowAmount = snowU;
      shader.uniforms.uAtmoHorizonColor = atmoU.uHorizonColor;
      shader.uniforms.uAtmoMidSkyColor = atmoU.uMidSkyColor;
      shader.uniforms.uAtmoTopColor = atmoU.uTopColor;
      shader.uniforms.uAtmoWarmGlowColor = atmoU.uWarmGlowColor;
      shader.uniforms.uAtmoWarmGlowStrength = atmoU.uWarmGlowStrength;
      shader.uniforms.uAtmoSunDir = atmoU.uSunDir;
      shader.uniforms.uAtmoIsNight = atmoU.uIsNight;
      shader.uniforms.uValleyMistBaseY = atmoU.uValleyMistBaseY;
      shader.uniforms.uValleyMistStrength = atmoU.uValleyMistStrength;
      shader.uniforms.uDistantForestDark = atmoU.uDistantForestDark;
      shader.uniforms.uDistantForestLight = atmoU.uDistantForestLight;

      shader.vertexShader =
        `attribute float aRadialT;\n` +
        `attribute float aRidgeFactor;\n` +
        `varying float vRadialT;\n` +
        `varying float vRidgeFactor;\n` +
        `varying vec3 vAtmoWorldPos;\n` +
        `varying float vHorizonUp;\n` +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          `#include <project_vertex>
          vec4 horizonWP = modelMatrix * vec4( transformed, 1.0 );
          vAtmoWorldPos = horizonWP.xyz;
          vHorizonUp = normalize( mat3( modelMatrix ) * objectNormal ).y;
          vRadialT = aRadialT;
          vRidgeFactor = aRidgeFactor;`,
        );

      shader.fragmentShader =
        `uniform float uSnowAmount;\n` +
        `uniform float uValleyMistBaseY;\n` +
        `uniform float uValleyMistStrength;\n` +
        `uniform vec3 uDistantForestDark;\n` +
        `uniform vec3 uDistantForestLight;\n` +
        `varying float vRadialT;\n` +
        `varying float vRidgeFactor;\n` +
        `varying float vHorizonUp;\n` +
        UNIFIED_ATMO_FOG_UNIFORM_DECLS +
        shader.fragmentShader
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
            // Organically weave distant woodland canopy over rolling horizon hills (feathered past the seam to avoid any rectangular edge)
            float edgeWave = sin(vAtmoWorldPos.x * 0.021 + 0.5) * 0.024 + cos(vAtmoWorldPos.z * 0.019 - 0.8) * 0.024;
            float canopyIntro = smoothstep(0.065 + edgeWave, 0.30 + edgeWave, vRadialT) * (1.0 - smoothstep(0.62, 0.90, vRadialT));
            if (canopyIntro > 0.002) {
              vec2 fp = vAtmoWorldPos.xz;
              float c1 = sin(fp.x * 0.085 + sin(fp.y * 0.072) * 1.65) * 0.5 + 0.5;
              float c2 = cos(fp.x * 0.19 - fp.y * 0.16 + sin(fp.x * 0.045) * 1.4) * 0.5 + 0.5;
              float c3 = sin(fp.x * 0.031 - fp.y * 0.027 + 0.8) * 0.5 + 0.5;
              float canopyPatch = clamp(c1 * 0.48 + c2 * 0.34 + c3 * 0.18, 0.0, 1.0);
              vec3 woodedCol = mix(uDistantForestDark, uDistantForestLight, smoothstep(0.20, 0.84, canopyPatch * 0.72 + vRidgeFactor * 0.36));
              diffuseColor.rgb = mix(diffuseColor.rgb, woodedCol, canopyIntro * (0.34 + 0.34 * canopyPatch));
            }
            if (uSnowAmount > 0.004) {
              float sp1 = sin(vAtmoWorldPos.x * 0.14 + sin(vAtmoWorldPos.z * 0.11) * 1.45) * 0.5 + 0.5;
              float sp2 = cos(vAtmoWorldPos.x * 0.42 - vAtmoWorldPos.z * 0.36) * 0.5 + 0.5;
              float snowNoise = sp1 * 0.62 + sp2 * 0.38;
              float upScore = smoothstep(0.20, 0.85, vHorizonUp);
              float snowThresh = mix(0.96, -0.14, uSnowAmount);
              float snowMask = smoothstep(snowThresh, snowThresh + 0.32, upScore * 0.86 + snowNoise * 0.38)
                             * smoothstep(0.0, 0.12, uSnowAmount);
              vec3 snowColor = mix(vec3(0.84, 0.90, 0.96), vec3(0.97, 0.985, 1.0), clamp(vHorizonUp * 0.55 + 0.45, 0.0, 1.0));
              diffuseColor.rgb = mix(diffuseColor.rgb, snowColor, snowMask * 0.94);
            }`,
          )
          .replace(
            '#include <fog_fragment>',
            `#ifdef USE_FOG
              vec3 atmoDelta = vAtmoWorldPos - cameraPosition;
              float atmoDist = length(atmoDelta);
              vec3 atmoViewDir = atmoDist > 0.0001 ? (atmoDelta / atmoDist) : vec3(0.0, 0.0, -1.0);
              vec3 atmoSunNorm = normalize(uAtmoSunDir);
              // Strict monotonic distance fog (100% identical to main terrain & forest, zero depth inversion!)
              float distFog = smoothstep(fogNear, fogFar, atmoDist);
              // Guaranteed outer rim dissolution strictly beyond the 3D distant forest belt (vRadialT > 0.50)
              float rimDissolve = smoothstep(0.50, 0.88, vRadialT);

              vec3 atmoSkyLinear = computeAtmosphericSkyBase(
                atmoViewDir,
                uAtmoHorizonColor,
                uAtmoMidSkyColor,
                uAtmoTopColor,
                uAtmoWarmGlowColor,
                uAtmoWarmGlowStrength,
                atmoSunNorm
              );
              vec3 atmoAerialLinear = mix(atmoSkyLinear, uAtmoMidSkyColor, uAtmoIsNight > 0.5 ? 0.30 : 0.22);
              vec3 atmoAerialOut = linearToOutputTexel(vec4(atmoAerialLinear, 1.0)).rgb;
              vec3 atmoSkyOut = linearToOutputTexel(vec4(atmoSkyLinear, 1.0)).rgb;

              // Stage 1: Subtle mid-far aerial haze matching main terrain & distant forest belt
              float baseMist = max(distFog, rimDissolve);
              float aerialMask = smoothstep(fogNear * 0.68, fogFar * 0.84, atmoDist) * (1.0 - baseMist) * (uAtmoIsNight > 0.5 ? 0.24 : 0.26);
              gl_FragColor.rgb = mix(gl_FragColor.rgb, atmoAerialOut, clamp(aerialMask, 0.0, 0.32));

              // Stage 2: Gentle low-valley mist pooling softly in distant troughs past the 3D belt
              float valleyDepth = exp(-max(0.0, vAtmoWorldPos.y - uValleyMistBaseY) * 0.115);
              float valleyMist = valleyDepth * smoothstep(0.24, 0.52, vRadialT) * uValleyMistStrength * 0.55;

              // Stage 3: Exact 100.0% sky-dome fusion along the exact same camera ray
              float totalMist = clamp(max(baseMist, valleyMist), 0.0, 1.0);
              gl_FragColor.rgb = mix(gl_FragColor.rgb, atmoSkyOut, totalMist);
            #endif`,
          );
    };
    mat.customProgramCacheKey = () => 'storybook_horizon_skirt_atmo_v2';

    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'storybook-horizon-skirt';
    mesh.receiveShadow = false;
    mesh.castShadow = false;
    mesh.raycast = () => {};
    this.horizonSkirtMesh = mesh;
    this.updateHorizonSkirtSeasonalColors(INITIAL_WORLD_DAY);
    return mesh;
  }

  private buildDistantForestBelt(): void {
    const {
      terrainWidth: width,
      terrainDepth: depth,
      terrainCenterZ: centerZ,
      skyRadius,
      linearScale,
    } = this.areaBudget;
    const outerRadius = computeHorizonSkirtRadius(skyRadius);
    const placements = generateDistantForestBeltPlacements({
      halfW: width * 0.5,
      halfD: depth * 0.5,
      centerZ,
      outerRadius,
      terrainPreset: this.terrainPreset,
      linearScale,
      sampleBaseHeight: groundHeightAt,
      seed: this.forestRandomSeed ^ 0x51a3f,
      isSoftwareGl: this.isSoftwareGl,
    });

    // Smooth LinearFilter toon ramp matches main trees & horizon skirt lighting seamlessly at all sun elevations
    const mat = new THREE.MeshToonMaterial({
      color: 0xffffff,
      gradientMap: this.textures.smoothToonGradient,
      fog: true,
    });
    const atmoU = this.horizonAtmoUniforms;
    const snowU = this.forestWindUniforms.uSnowAmount;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uSnowAmount = snowU;
      shader.uniforms.uAtmoHorizonColor = atmoU.uHorizonColor;
      shader.uniforms.uAtmoMidSkyColor = atmoU.uMidSkyColor;
      shader.uniforms.uAtmoTopColor = atmoU.uTopColor;
      shader.uniforms.uAtmoWarmGlowColor = atmoU.uWarmGlowColor;
      shader.uniforms.uAtmoWarmGlowStrength = atmoU.uWarmGlowStrength;
      shader.uniforms.uAtmoSunDir = atmoU.uSunDir;
      shader.uniforms.uAtmoIsNight = atmoU.uIsNight;

      shader.vertexShader =
        `attribute float aCanopyHeight;\n` +
        `varying float vCanopyHeight;\n` +
        `varying vec3 vAtmoWorldPos;\n` +
        `varying float vHorizonUp;\n` +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          `#include <project_vertex>
          #ifdef USE_INSTANCING
            vec4 horizonWP = modelMatrix * instanceMatrix * vec4( transformed, 1.0 );
            vec3 horizonWN = normalize( mat3( modelMatrix ) * mat3( instanceMatrix ) * objectNormal );
          #else
            vec4 horizonWP = modelMatrix * vec4( transformed, 1.0 );
            vec3 horizonWN = normalize( mat3( modelMatrix ) * objectNormal );
          #endif
          vAtmoWorldPos = horizonWP.xyz;
          vHorizonUp = horizonWN.y;
          vCanopyHeight = aCanopyHeight;`,
        );

      shader.fragmentShader =
        `uniform float uSnowAmount;\n` +
        `varying float vCanopyHeight;\n` +
        `varying float vHorizonUp;\n` +
        UNIFIED_ATMO_FOG_UNIFORM_DECLS +
        shader.fragmentShader
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
            // Soft storybook crown shading: deeper mossy base -> sunlit painterly treetop crowns
            float crownShade = mix(0.76, 1.12, smoothstep(0.06, 0.92, vCanopyHeight));
            diffuseColor.rgb *= crownShade;
            if (uSnowAmount > 0.004) {
              float snowCap = smoothstep(0.28, 0.86, vCanopyHeight) * smoothstep(0.18, 0.72, vHorizonUp) * smoothstep(0.0, 0.14, uSnowAmount);
              vec3 snowColor = mix(vec3(0.84, 0.90, 0.96), vec3(0.97, 0.985, 1.0), clamp(vCanopyHeight * 0.55 + 0.45, 0.0, 1.0));
              diffuseColor.rgb = mix(diffuseColor.rgb, snowColor, snowCap * uSnowAmount * 0.92);
            }`,
          )
          .replace('#include <fog_fragment>', UNIFIED_ATMO_FOG_FRAGMENT_CHUNK);
    };
    mat.customProgramCacheKey = () => 'storybook_distant_forest_belt_v2';

    this.distantForestBatches = [];
    for (let v = 0; v < DISTANT_GROVE_VARIANT_COUNT; v++) {
      const items = placements.filter((p) => p.variant === v);
      if (items.length === 0) continue;

      const geo = createDistantForestGroveGeometry(v);
      const radialArr = new Float32Array(items.length);
      for (let i = 0; i < items.length; i++) {
        radialArr[i] = items[i].radialT;
      }
      geo.setAttribute('aRadialT', new THREE.InstancedBufferAttribute(radialArr, 1));

      const mesh = new THREE.InstancedMesh(geo, mat, items.length);
      mesh.name = `storybook-distant-forest-${v}`;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;
      mesh.raycast = () => {};

      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        _vec3.set(it.x, it.y, it.z);
        _quat.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, it.yaw);
        _scale.set(it.scaleX, it.scaleY, it.scaleZ);
        _mat4.compose(_vec3, _quat, _scale);
        mesh.setMatrixAt(i, _mat4);
      }
      mesh.instanceMatrix.needsUpdate = true;
      this.scene.add(mesh);
      this.distantForestBatches.push({ mesh, items });
    }
    this.updateDistantForestBeltSeasonalColors(INITIAL_WORLD_DAY);
  }

  private updateDistantForestBeltSeasonalColors(day: number): void {
    const env = computeSeasonalEnvironment(day);
    // Deep pine evergreen + seasonal broadleaf woodland palette harmonized with seasonal meadow hues
    let evergreenHex = 0x345c44;
    let broadleafHex = 0x5c8c50;
    evergreenHex = lerpHex(evergreenHex, 0x3b6748, env.springProgress * 0.45);
    evergreenHex = lerpHex(evergreenHex, 0x4b5c48, env.autumnProgress * 0.34);
    evergreenHex = lerpHex(evergreenHex, 0x2d4e3d, env.winterProgress * 0.50);
    broadleafHex = lerpHex(broadleafHex, 0x7ab05d, env.springProgress * 0.72);
    broadleafHex = lerpHex(broadleafHex, 0xc48b48, env.autumnProgress * 0.86);
    broadleafHex = lerpHex(broadleafHex, 0x7c7664, env.winterProgress * 0.76);

    // Harmonize horizon skirt painted canopy carpet softly with seasonal meadowFarHex so seam stays seamless
    this.horizonAtmoUniforms.uDistantForestDark.value.setHex(
      lerpHex(evergreenHex, env.meadowFarHex, 0.26),
    );
    this.horizonAtmoUniforms.uDistantForestLight.value.setHex(
      lerpHex(broadleafHex, env.meadowFarHex, 0.28),
    );

    if (this.distantForestBatches.length === 0) return;

    const accentHex =
      env.autumnProgress > 0.25
        ? lerpHex(broadleafHex, 0xc9763c, env.autumnProgress * 0.75)
        : env.springProgress > 0.25
          ? lerpHex(broadleafHex, 0x9ac46c, env.springProgress * 0.55)
          : lerpHex(evergreenHex, broadleafHex, 0.52);

    for (const batch of this.distantForestBatches) {
      for (let i = 0; i < batch.items.length; i++) {
        const it = batch.items[i];
        const baseHex = lerpHex(broadleafHex, evergreenHex, it.evergreenMix);
        const variedHex =
          it.colorVariant > 0.72
            ? lerpHex(baseHex, accentHex, (it.colorVariant - 0.72) * 1.9)
            : lerpHex(baseHex, evergreenHex, (0.5 - it.colorVariant) * 0.35);
        _color.setHex(variedHex);
        batch.mesh.setColorAt(i, _color);
      }
      if (batch.mesh.instanceColor) {
        batch.mesh.instanceColor.needsUpdate = true;
      }
    }
  }

  private updateHorizonSkirtSeasonalColors(day: number): void {
    this.updateDistantForestBeltSeasonalColors(day);
    const weights = this.horizonSkirtWeights;
    const mesh = this.horizonSkirtMesh;
    if (!weights || !mesh) return;
    const colorAttr = mesh.geometry.attributes.color as THREE.BufferAttribute | undefined;
    if (!colorAttr) return;

    const env = computeSeasonalEnvironment(day);
    _colorA.setHex(env.meadowValleyHex);
    _colorB.setHex(env.meadowSunlitHex);
    _colorC.setHex(env.meadowFarHex);
    const winterBlend = THREE.MathUtils.clamp(1 - env.warmth * 1.35, 0, 1);
    const rockR = THREE.MathUtils.lerp(0xa4 / 255, 0x92 / 255, winterBlend);
    const rockG = THREE.MathUtils.lerp(0xa4 / 255, 0x9c / 255, winterBlend);
    const rockB = THREE.MathUtils.lerp(0x90 / 255, 0xa2 / 255, winterBlend);

    const arr = colorAttr.array as Float32Array;
    const { valley, far, patch, rock } = weights;
    for (let i = 0; i < colorAttr.count; i++) {
      const vt = THREE.MathUtils.clamp(valley[i] + patch[i], 0, 1);
      let r = _colorA.r + (_colorB.r - _colorA.r) * vt;
      let g = _colorA.g + (_colorB.g - _colorA.g) * vt;
      let b = _colorA.b + (_colorB.b - _colorA.b) * vt;

      const rt = rock[i];
      if (rt > 0.005) {
        r += (rockR - r) * rt;
        g += (rockG - g) * rt;
        b += (rockB - b) * rt;
      }

      const ft = far[i];
      r += (_colorC.r - r) * ft;
      g += (_colorC.g - g) * ft;
      b += (_colorC.b - b) * ft;

      arr[i * 3 + 0] = r;
      arr[i * 3 + 1] = g;
      arr[i * 3 + 2] = b;
    }
    colorAttr.needsUpdate = true;
  }

  private buildForestAndProps(): void {
    const {
      bushes,
      cypresses,
      smallTrees,
      appleTrees,
      willowTrees,
      sakuraTrees,
      seasonalFlowers,
      footpathStones,
      pondProps,
    } = generateLandscapePlacements(202604, this.forestRandomSeed, {
      isSoftwareGl: this.isSoftwareGl,
    });
    const {
      bushSpecs,
      cypressSpecs,
      smallTreeSpecs,
      appleTreeSpecs,
      willowTreeSpecs,
      sakuraTreeSpecs,
      loneTreeSpec,
    } = generateForestEcologySpecs(
      bushes,
      cypresses,
      smallTrees,
      this.forestRandomSeed,
      appleTrees,
      willowTrees,
      sakuraTrees,
    );
    this.loneTreeSpec = loneTreeSpec;

    // Collect valley-wide tree & bush obstacles + treetop perches for roaming woodland animals, sparrows & owls
    // Strictly cap obstacle array size & filter to animal roam reach so expanded 4x worlds never bloat collision checks.
    this.animalObstacles.length = 0;
    this.sparrowPerches.length = 0;
    this.owlPerches.length = 0;
    const maxObstacles = this.areaBudget.maxObstacles;
    const pushObstacle = (x: number, z: number, radius: number) => {
      if (this.animalObstacles.length >= maxObstacles) return;
      if (
        x < ANIMAL_ROAM_BOUNDS.minX - 6 ||
        x > ANIMAL_ROAM_BOUNDS.maxX + 6 ||
        z < ANIMAL_ROAM_BOUNDS.minZ - 6 ||
        z > ANIMAL_ROAM_BOUNDS.maxZ + 6
      ) {
        return;
      }
      this.animalObstacles.push({ x, z, radius });
    };
    pushObstacle(HERO_LANDMARKS.loneTree.x, HERO_LANDMARKS.loneTree.z, 1.55);
    for (let i = 0; i < appleTrees.length; i++) {
      const a = appleTrees[i];
      if (!a.isRecruitment) {
        pushObstacle(a.x, a.z, 1.15);
      }
    }
    for (let i = 0; i < willowTrees.length; i++) {
      const w = willowTrees[i];
      if (!w.isRecruitment) {
        pushObstacle(w.x, w.z, 1.18);
      }
    }
    for (let i = 0; i < sakuraTrees.length; i++) {
      const k = sakuraTrees[i];
      if (!k.isRecruitment) {
        pushObstacle(k.x, k.z, 1.15);
      }
    }
    for (let i = 0; i < smallTrees.length; i++) {
      const t = smallTrees[i];
      if (!t.isRecruitment) {
        pushObstacle(t.x, t.z, 0.95);
      }
    }
    for (let i = 0; i < cypresses.length; i++) {
      const c = cypresses[i];
      if (!c.isRecruitment) {
        pushObstacle(c.x, c.z, Math.max(0.85, Math.min(1.45, c.radius * 0.85)));
      }
    }
    for (let i = 0; i < bushes.length; i++) {
      const b = bushes[i];
      if (!b.isRecruitment) {
        pushObstacle(b.x, b.z, Math.min(1.35, Math.max(0.68, b.scaleX * 0.36)));
      }
    }

    // Shared wind-animated bark, dead snag & twig-anchored Ghibli leaf-cluster materials
    const deciduousWindCfg = { heightRef: 1.25, flex: 0.92 };
    const deadBushSnagWindCfg = { heightRef: 1.25, flex: 0.24 };
    const evergreenBushWindCfg = { heightRef: 1.45, flex: 0.48 };
    const cypressWindCfg = { heightRef: 1.0, flex: 1.05 };
    const cypressSnagWindCfg = { heightRef: 1.0, flex: 0.22 };
    const smallEvTrunkWindCfg = { heightRef: 1.25, flex: 0.72 };
    const smallEvCanopyWindCfg = { heightRef: 1.55, flex: 0.72, baseOffset: 0.42 };

    const skeletonBarkMat = applyForestWindToMaterial(
      new THREE.MeshToonMaterial({
        color: 0xffffff,
        gradientMap: this.textures.toonGradient,
      }),
      this.forestWindUniforms,
      deciduousWindCfg,
      { slopeMin: 0.24, slopeMax: 0.78, maxBlend: 0.88 },
    );
    const skeletonOutlineMat = createInkOutlineMaterial(0.0065, 0x1a261e, {
      uniforms: this.forestWindUniforms,
      config: deciduousWindCfg,
    });
    const skeletonDepthMat = createForestWindDepthMaterial(
      this.forestWindUniforms,
      deciduousWindCfg,
    );
    const deadBushSnagMat = applyForestWindToMaterial(
      new THREE.MeshToonMaterial({
        color: 0xffffff,
        gradientMap: this.textures.toonGradient,
      }),
      this.forestWindUniforms,
      deadBushSnagWindCfg,
    );
    const deadBushSnagOutlineMat = createInkOutlineMaterial(0.0065, 0x1a261e, {
      uniforms: this.forestWindUniforms,
      config: deadBushSnagWindCfg,
    });
    const deadBushSnagDepthMat = createForestWindDepthMaterial(
      this.forestWindUniforms,
      deadBushSnagWindCfg,
    );
    const { material: leafClusterMat, depthMaterial: leafClusterDepthMat } =
      createLeafClusterCrownMaterial(this.textures, {
        instanced: true,
        windUniforms: this.forestWindUniforms,
        windConfig: deciduousWindCfg,
      });

    // 1A. Lush Sculpted Evergreen Woodland Bushes (retain dense scalloped silhouettes year-round & billow in wind!)
    const evergreenFillMat = applyForestWindToMaterial(
      new THREE.MeshToonMaterial({
        color: 0xffffff,
        map: this.textures.bushMap,
        gradientMap: this.textures.toonGradient,
      }),
      this.forestWindUniforms,
      evergreenBushWindCfg,
    );
    const evergreenOutlineMat = createInkOutlineMaterial(0.032, 0x1d2c21, {
      uniforms: this.forestWindUniforms,
      config: evergreenBushWindCfg,
    });
    const evergreenDepthMat = createForestWindDepthMaterial(
      this.forestWindUniforms,
      evergreenBushWindCfg,
    );

    this.evergreenBushBatches = [];
    for (let v = 0; v < BUSH_VARIANT_COUNT; v++) {
      const items: EvergreenBushBatch['items'] = [];
      for (let i = 0; i < bushes.length; i++) {
        if (!bushSpecs[i].isDeciduous && bushes[i].variant === v) {
          const gy = groundHeightAt(bushes[i].x, bushes[i].z);
          items.push({
            placement: bushes[i],
            spec: bushSpecs[i],
            groundY: gy,
            tintShift: ((items.length * 19 + v * 7) % 11) * 0.006 - 0.03,
            cachedGen: 0,
            curX: bushes[i].x,
            curZ: bushes[i].z,
            curGroundY: gy,
            curYaw: bushes[i].rotationY,
            avoidOffsetX: 0,
            avoidOffsetZ: 0,
            avoidScale: 1,
            targetAvoidOffsetX: 0,
            targetAvoidOffsetZ: 0,
            targetAvoidScale: 1,
          });
        }
      }
      if (items.length === 0) continue;

      const geo = createPuffyBushGeometry(v);
      const snagGeo = createBareTreeSkeletonGeometry(v % BARE_TREE_VARIANT_COUNT);
      const fillInst = new THREE.InstancedMesh(geo, evergreenFillMat, items.length);
      const outlineInst = new THREE.InstancedMesh(geo, evergreenOutlineMat, items.length);
      const snagFill = new THREE.InstancedMesh(snagGeo, deadBushSnagMat, items.length);
      const snagOutline = new THREE.InstancedMesh(snagGeo, deadBushSnagOutlineMat, items.length);
      for (const m of [fillInst, outlineInst, snagFill, snagOutline]) {
        m.frustumCulled = false;
        m.raycast = () => {};
      }
      fillInst.castShadow = true;
      fillInst.receiveShadow = true;
      fillInst.customDepthMaterial = evergreenDepthMat;
      snagFill.castShadow = true;
      snagFill.receiveShadow = true;
      snagFill.customDepthMaterial = deadBushSnagDepthMat;
      this.scene.add(fillInst, outlineInst, snagFill, snagOutline);
      this.evergreenBushBatches.push({
        fill: fillInst,
        outline: outlineInst,
        snagFill,
        snagOutline,
        items,
      });
    }

    // 1B. Deciduous Woodland Broadleaf Trees: 3-tier calligraphic branch skeletons paired 1:1 with
    //     discrete twig-anchored watercolor leaf-cluster crowns (intact whole-cluster seasonal thinning!)
    this.deciduousWoodlandBatches = [];
    for (let sv = 0; sv < BARE_TREE_VARIANT_COUNT; sv++) {
      const items: DeciduousWoodlandBatch['items'] = [];
      for (let i = 0; i < bushes.length; i++) {
        if (bushSpecs[i].isDeciduous && i % BARE_TREE_VARIANT_COUNT === sv) {
          const gy = groundHeightAt(bushes[i].x, bushes[i].z);
          items.push({
            placement: bushes[i],
            spec: bushSpecs[i],
            groundY: gy,
            tintShift: ((items.length * 17 + sv * 11) % 11) * 0.006 - 0.03,
            cachedGen: 0,
            curX: bushes[i].x,
            curZ: bushes[i].z,
            curGroundY: gy,
            curYaw: bushes[i].rotationY,
            avoidOffsetX: 0,
            avoidOffsetZ: 0,
            avoidScale: 1,
            targetAvoidOffsetX: 0,
            targetAvoidOffsetZ: 0,
            targetAvoidScale: 1,
          });
        }
      }
      if (items.length === 0) continue;

      const skelGeo = createBareTreeSkeletonGeometry(sv);
      const leafGeo = createDeciduousLeafCrownGeometry(sv);
      const densityAttr = new THREE.InstancedBufferAttribute(
        new Float32Array(items.length).fill(1.0),
        1,
      );
      leafGeo.setAttribute('aLeafDensity', densityAttr);

      const skelFill = new THREE.InstancedMesh(skelGeo, skeletonBarkMat, items.length);
      const skelOutline = new THREE.InstancedMesh(skelGeo, skeletonOutlineMat, items.length);
      const leafFill = new THREE.InstancedMesh(leafGeo, leafClusterMat, items.length);
      for (const m of [skelFill, skelOutline, leafFill]) {
        m.frustumCulled = false;
        m.raycast = () => {};
      }
      skelFill.castShadow = true;
      skelFill.receiveShadow = true;
      skelFill.customDepthMaterial = skeletonDepthMat;
      leafFill.castShadow = true;
      leafFill.receiveShadow = true;
      leafFill.customDepthMaterial = leafClusterDepthMat;
      this.scene.add(skelFill, skelOutline, leafFill);
      this.deciduousWoodlandBatches.push({
        variant: sv,
        skelFill,
        skelOutline,
        leafFill,
        densityAttr,
        items,
      });
    }

    // 2. Tall Slender Organic Evergreen Cypress Spires + Graceful Dead Needle-Stripped Snags (3 variants)
    const cypressFillMat = applyForestWindToMaterial(
      new THREE.MeshToonMaterial({
        color: 0xffffff,
        map: this.textures.cypressMap,
        gradientMap: this.textures.toonGradient,
      }),
      this.forestWindUniforms,
      cypressWindCfg,
    );
    const cypressOutlineMat = createInkOutlineMaterial(0.034, 0x18261c, {
      uniforms: this.forestWindUniforms,
      config: cypressWindCfg,
    });
    const deadSnagMat = applyForestWindToMaterial(
      new THREE.MeshToonMaterial({
        color: 0xffffff,
        gradientMap: this.textures.toonGradient,
      }),
      this.forestWindUniforms,
      cypressSnagWindCfg,
    );
    const deadSnagOutlineMat = createInkOutlineMaterial(0.011, 0x1e2822, {
      uniforms: this.forestWindUniforms,
      config: cypressSnagWindCfg,
    });
    const cypressDepthMat = createForestWindDepthMaterial(this.forestWindUniforms, cypressWindCfg);
    const deadSnagDepthMat = createForestWindDepthMaterial(
      this.forestWindUniforms,
      cypressSnagWindCfg,
    );

    this.cypressBatches = [];
    for (let v = 0; v < CYPRESS_VARIANT_COUNT; v++) {
      const items: CypressBatch['items'] = [];
      for (let i = 0; i < cypresses.length; i++) {
        if (cypresses[i].variant === v) {
          const gy = groundHeightAt(cypresses[i].x, cypresses[i].z);
          const baseYaw = (items.length * 1.3 + v * 2.1) % (Math.PI * 2);
          items.push({
            placement: cypresses[i],
            spec: cypressSpecs[i],
            groundY: gy,
            yaw: baseYaw,
            cachedGen: 0,
            curX: cypresses[i].x,
            curZ: cypresses[i].z,
            curGroundY: gy,
            curYaw: baseYaw,
            avoidOffsetX: 0,
            avoidOffsetZ: 0,
            avoidScale: 1,
            targetAvoidOffsetX: 0,
            targetAvoidOffsetZ: 0,
            targetAvoidScale: 1,
          });
        }
      }
      if (items.length === 0) continue;

      const cypressGeo = createCypressGeometry(v);
      const snagGeo = createDeadCypressSnagGeometry(v);
      const cypressFill = new THREE.InstancedMesh(cypressGeo, cypressFillMat, items.length);
      const cypressOutline = new THREE.InstancedMesh(cypressGeo, cypressOutlineMat, items.length);
      const snagFill = new THREE.InstancedMesh(snagGeo, deadSnagMat, items.length);
      const snagOutline = new THREE.InstancedMesh(snagGeo, deadSnagOutlineMat, items.length);

      for (const m of [cypressFill, cypressOutline, snagFill, snagOutline]) {
        m.frustumCulled = false;
        m.raycast = () => {};
      }
      cypressFill.castShadow = true;
      cypressFill.receiveShadow = true;
      cypressFill.customDepthMaterial = cypressDepthMat;
      snagFill.castShadow = true;
      snagFill.receiveShadow = true;
      snagFill.customDepthMaterial = deadSnagDepthMat;

      this.scene.add(cypressFill, cypressOutline, snagFill, snagOutline);
      this.cypressBatches.push({
        fill: cypressFill,
        outline: cypressOutline,
        snagFill,
        snagOutline,
        items,
      });
    }

    // 3A. Charming Small Evergreen Solitary Trees on the Sunlit Middle Hill
    const smallEvergreenTrunkMat = applyForestWindToMaterial(
      new THREE.MeshToonMaterial({
        color: 0xffffff,
        gradientMap: this.textures.toonGradient,
      }),
      this.forestWindUniforms,
      smallEvTrunkWindCfg,
    );
    const smallEvergreenTrunkOutlineMat = createInkOutlineMaterial(0.0065, 0x1a261e, {
      uniforms: this.forestWindUniforms,
      config: smallEvTrunkWindCfg,
    });
    const smallEvergreenCanopyMat = applyForestWindToMaterial(
      new THREE.MeshToonMaterial({
        color: 0xffffff,
        map: this.textures.bushMap,
        gradientMap: this.textures.toonGradient,
      }),
      this.forestWindUniforms,
      smallEvCanopyWindCfg,
    );
    const smallEvergreenOutlineMat = createInkOutlineMaterial(0.028, 0x1e2c22, {
      uniforms: this.forestWindUniforms,
      config: smallEvCanopyWindCfg,
    });
    const smallEvTrunkDepthMat = createForestWindDepthMaterial(
      this.forestWindUniforms,
      smallEvTrunkWindCfg,
    );
    const smallEvCanopyDepthMat = createForestWindDepthMaterial(
      this.forestWindUniforms,
      smallEvCanopyWindCfg,
    );

    this.smallEvergreenBatches = [];
    for (let v = 1; v <= SMALL_TREE_VARIANT_COUNT; v++) {
      const items: SmallEvergreenBatch['items'] = [];
      for (let i = 0; i < smallTrees.length; i++) {
        if (!smallTreeSpecs[i].isDeciduous && smallTrees[i].variant === v) {
          const gy = groundHeightAt(smallTrees[i].x, smallTrees[i].z);
          items.push({
            placement: smallTrees[i],
            spec: smallTreeSpecs[i],
            groundY: gy,
            cachedGen: 0,
            curX: smallTrees[i].x,
            curZ: smallTrees[i].z,
            curGroundY: gy,
            curYaw: smallTrees[i].rotationY,
            avoidOffsetX: 0,
            avoidOffsetZ: 0,
            avoidScale: 1,
            targetAvoidOffsetX: 0,
            targetAvoidOffsetZ: 0,
            targetAvoidScale: 1,
          });
        }
      }
      if (items.length === 0) continue;

      const trunkGeo = createBareTreeSkeletonGeometry(v % BARE_TREE_VARIANT_COUNT);
      const canopyGeo = createOvalCanopyGeometry(v);
      const trunkFill = new THREE.InstancedMesh(trunkGeo, smallEvergreenTrunkMat, items.length);
      const trunkOutline = new THREE.InstancedMesh(trunkGeo, smallEvergreenTrunkOutlineMat, items.length);
      const canopyFill = new THREE.InstancedMesh(canopyGeo, smallEvergreenCanopyMat, items.length);
      const canopyOutline = new THREE.InstancedMesh(
        canopyGeo,
        smallEvergreenOutlineMat,
        items.length,
      );
      for (const m of [trunkFill, trunkOutline, canopyFill, canopyOutline]) {
        m.frustumCulled = false;
        m.raycast = () => {};
      }
      trunkFill.castShadow = true;
      trunkFill.receiveShadow = true;
      trunkFill.customDepthMaterial = smallEvTrunkDepthMat;
      canopyFill.castShadow = true;
      canopyFill.receiveShadow = true;
      canopyFill.customDepthMaterial = smallEvCanopyDepthMat;
      this.scene.add(trunkFill, trunkOutline, canopyFill, canopyOutline);
      this.smallEvergreenBatches.push({
        variant: v,
        trunkFill,
        trunkOutline,
        canopyFill,
        canopyOutline,
        items,
      });
    }

    // 3B. Small Deciduous Solitary Trees on the Sunlit Middle Hill (paired 3-tier skeletons + twig-anchored leaf bouquets!)
    this.smallDeciduousBatches = [];
    for (let sv = 0; sv < BARE_TREE_VARIANT_COUNT; sv++) {
      const items: SmallDeciduousBatch['items'] = [];
      for (let i = 0; i < smallTrees.length; i++) {
        if (smallTreeSpecs[i].isDeciduous && i % BARE_TREE_VARIANT_COUNT === sv) {
          const gy = groundHeightAt(smallTrees[i].x, smallTrees[i].z);
          items.push({
            placement: smallTrees[i],
            spec: smallTreeSpecs[i],
            groundY: gy,
            cachedGen: 0,
            curX: smallTrees[i].x,
            curZ: smallTrees[i].z,
            curGroundY: gy,
            curYaw: smallTrees[i].rotationY,
            avoidOffsetX: 0,
            avoidOffsetZ: 0,
            avoidScale: 1,
            targetAvoidOffsetX: 0,
            targetAvoidOffsetZ: 0,
            targetAvoidScale: 1,
          });
        }
      }
      if (items.length === 0) continue;

      const skelGeo = createBareTreeSkeletonGeometry(sv);
      const leafGeo = createDeciduousLeafCrownGeometry(sv);
      const densityAttr = new THREE.InstancedBufferAttribute(
        new Float32Array(items.length).fill(1.0),
        1,
      );
      leafGeo.setAttribute('aLeafDensity', densityAttr);

      const skelFill = new THREE.InstancedMesh(skelGeo, skeletonBarkMat, items.length);
      const skelOutline = new THREE.InstancedMesh(skelGeo, skeletonOutlineMat, items.length);
      const leafFill = new THREE.InstancedMesh(leafGeo, leafClusterMat, items.length);
      for (const m of [skelFill, skelOutline, leafFill]) {
        m.frustumCulled = false;
        m.raycast = () => {};
      }
      skelFill.castShadow = true;
      skelFill.receiveShadow = true;
      skelFill.customDepthMaterial = skeletonDepthMat;
      leafFill.castShadow = true;
      leafFill.receiveShadow = true;
      leafFill.customDepthMaterial = leafClusterDepthMat;
      this.scene.add(skelFill, skelOutline, leafFill);
      this.smallDeciduousBatches.push({
        variant: sv,
        skelFill,
        skelOutline,
        leafFill,
        densityAttr,
        items,
      });
    }

    // 3C. Storybook Orchard Apple Trees (blossoming in spring with 3D 5-petal pink-white flowers,
    //     bearing green-to-crimson 3D hanging apples in summer & autumn, and standing bare in winter!)
    const appleBlossomMat = createAppleOrganMaterial(
      this.textures,
      this.forestWindUniforms,
      deciduousWindCfg,
      { side: THREE.DoubleSide },
    );
    const appleBlossomOutlineMat = createAppleOrganOutlineMaterial(
      0.0052,
      0x6b4752,
      this.forestWindUniforms,
      deciduousWindCfg,
    );
    const appleFruitMat = createAppleOrganMaterial(
      this.textures,
      this.forestWindUniforms,
      deciduousWindCfg,
    );
    const appleFruitOutlineMat = createAppleOrganOutlineMaterial(
      0.0085,
      0x1e2c22,
      this.forestWindUniforms,
      deciduousWindCfg,
    );
    const appleOrganDepthMat = createAppleOrganDepthMaterial(
      this.forestWindUniforms,
      deciduousWindCfg,
    );

    this.appleTreeBatches = [];
    this.appleFruitAnchors = [];
    for (let av = 0; av < APPLE_TREE_VARIANT_COUNT; av++) {
      this.appleFruitAnchors.push(getAppleFruitLocalAnchors(av));
      const items: AppleTreeBatch['items'] = [];
      for (let i = 0; i < appleTrees.length; i++) {
        if (appleTrees[i].variant % APPLE_TREE_VARIANT_COUNT === av) {
          const gy = groundHeightAt(appleTrees[i].x, appleTrees[i].z);
          // Precompute deterministic windfall resting spots around each apple tree's canopy drip-line
          const windfallSlots: AppleWindfallSlot[] = [];
          let wfRng = (appleTreeSpecs[i].id * 2654435761 + av * 971 + 137) >>> 0;
          const nextWfRand = () => {
            wfRng = (Math.imul(wfRng, 1664525) + 1013904223) >>> 0;
            return wfRng / 4294967296;
          };
          for (let sIdx = 0; sIdx < WINDFALL_SLOTS_PER_TREE; sIdx++) {
            const baseAngle = ((sIdx + 0.5) / WINDFALL_SLOTS_PER_TREE) * Math.PI * 2;
            windfallSlots.push({
              angle: baseAngle + (nextWfRand() - 0.5) * 0.52,
              distFactor: 0.18 + nextWfRand() * 0.82,
              radiusFactor: 0.90 + nextWfRand() * 0.24,
              threshold: Math.min(0.92, Math.max(0.06, ((sIdx * 0.61803398875 + nextWfRand() * 0.18) % 1))),
              rotX: 1.05 + nextWfRand() * 0.62,
              rotY: nextWfRand() * Math.PI * 2,
              rotZ: (nextWfRand() - 0.5) * 0.75,
              shadeShift: (nextWfRand() - 0.5) * 0.14,
            });
          }

          items.push({
            placement: appleTrees[i],
            spec: appleTreeSpecs[i],
            groundY: gy,
            cachedGen: 0,
            curX: appleTrees[i].x,
            curZ: appleTrees[i].z,
            curGroundY: gy,
            curYaw: appleTrees[i].rotationY,
            avoidOffsetX: 0,
            avoidOffsetZ: 0,
            avoidScale: 1,
            targetAvoidOffsetX: 0,
            targetAvoidOffsetZ: 0,
            targetAvoidScale: 1,
            prevFruitDensity: -1,
            dropCursor: i % Math.max(1, this.appleFruitAnchors[av].length),
            windfallSlots,
          });
        }
      }
      if (items.length === 0) continue;

      const skelGeo = createAppleTreeSkeletonGeometry(av);
      const leafGeo = createAppleLeafCrownGeometry(av);
      const blossomGeo = createAppleBlossomGeometry(av);
      const fruitGeo = createAppleFruitGeometry(av);

      const densityAttr = new THREE.InstancedBufferAttribute(
        new Float32Array(items.length).fill(1.0),
        1,
      );
      leafGeo.setAttribute('aLeafDensity', densityAttr);

      const blossomStateAttr = new THREE.InstancedBufferAttribute(
        new Float32Array(items.length * 2),
        2,
      );
      blossomGeo.setAttribute('aOrganState', blossomStateAttr);

      const fruitStateAttr = new THREE.InstancedBufferAttribute(
        new Float32Array(items.length * 2),
        2,
      );
      fruitGeo.setAttribute('aOrganState', fruitStateAttr);

      const skelFill = new THREE.InstancedMesh(skelGeo, skeletonBarkMat, items.length);
      const skelOutline = new THREE.InstancedMesh(skelGeo, skeletonOutlineMat, items.length);
      const leafFill = new THREE.InstancedMesh(leafGeo, leafClusterMat, items.length);
      const blossomFill = new THREE.InstancedMesh(blossomGeo, appleBlossomMat, items.length);
      const blossomOutline = new THREE.InstancedMesh(blossomGeo, appleBlossomOutlineMat, items.length);
      const fruitFill = new THREE.InstancedMesh(fruitGeo, appleFruitMat, items.length);
      const fruitOutline = new THREE.InstancedMesh(fruitGeo, appleFruitOutlineMat, items.length);

      // Ensure instanceColor buffers are allocated from frame 0 even if initial day has 0 blossoms/fruits
      _color.setHex(0xffffff);
      skelFill.setColorAt(0, _color);
      leafFill.setColorAt(0, _color);
      blossomFill.setColorAt(0, _color);
      fruitFill.setColorAt(0, _color);

      for (const m of [skelFill, skelOutline, leafFill, blossomFill, blossomOutline, fruitFill, fruitOutline]) {
        m.frustumCulled = false;
        m.raycast = () => {};
      }
      skelFill.castShadow = true;
      skelFill.receiveShadow = true;
      skelFill.customDepthMaterial = skeletonDepthMat;
      leafFill.castShadow = true;
      leafFill.receiveShadow = true;
      leafFill.customDepthMaterial = leafClusterDepthMat;
      blossomFill.castShadow = true;
      blossomFill.receiveShadow = true;
      blossomFill.customDepthMaterial = appleOrganDepthMat;
      fruitFill.castShadow = true;
      fruitFill.receiveShadow = true;
      fruitFill.customDepthMaterial = appleOrganDepthMat;

      this.scene.add(
        skelFill,
        skelOutline,
        leafFill,
        blossomFill,
        blossomOutline,
        fruitFill,
        fruitOutline,
      );
      this.appleTreeBatches.push({
        variant: av,
        skelFill,
        skelOutline,
        leafFill,
        densityAttr,
        blossomFill,
        blossomOutline,
        blossomStateAttr,
        fruitFill,
        fruitOutline,
        fruitStateAttr,
        items,
      });
    }

    // 3D. Ground-Resting Windfall Apples & Live Falling/Bouncing Apples (hand-drawn watercolor + ink outline)
    const singleAppleGeo = createSingleAppleMeshGeometry(1.0);
    const singleAppleMat = new THREE.MeshToonMaterial({
      color: 0xffffff,
      vertexColors: true,
      gradientMap: this.textures.toonGradient,
    });
    // Unit-radius apple scaled by ~0.15m -> local outline 0.072 produces crisp ~0.011m ink line matching hanging fruit
    const singleAppleOutlineMat = createInkOutlineMaterial(0.072, 0x1e2c22);

    const windfallCap = Math.max(1, appleTrees.length * WINDFALL_SLOTS_PER_TREE);
    this.appleWindfallFill = new THREE.InstancedMesh(singleAppleGeo, singleAppleMat, windfallCap);
    this.appleWindfallOutline = new THREE.InstancedMesh(singleAppleGeo, singleAppleOutlineMat, windfallCap);
    this.fallingAppleFill = new THREE.InstancedMesh(singleAppleGeo, singleAppleMat, MAX_FALLING_APPLES);
    this.fallingAppleOutline = new THREE.InstancedMesh(singleAppleGeo, singleAppleOutlineMat, MAX_FALLING_APPLES);

    _color.setHex(0xffffff);
    this.appleWindfallFill.setColorAt(0, _color);
    this.fallingAppleFill.setColorAt(0, _color);

    for (const m of [
      this.appleWindfallFill,
      this.appleWindfallOutline,
      this.fallingAppleFill,
      this.fallingAppleOutline,
    ]) {
      m.count = 0;
      m.frustumCulled = false;
      m.raycast = () => {};
    }
    this.appleWindfallFill.castShadow = true;
    this.appleWindfallFill.receiveShadow = true;
    this.fallingAppleFill.castShadow = true;
    this.fallingAppleFill.receiveShadow = true;
    this.scene.add(
      this.appleWindfallFill,
      this.appleWindfallOutline,
      this.fallingAppleFill,
      this.fallingAppleOutline,
    );

    // 3E. Weeping Willows (垂柳) framing the pond shoreline & damp valley swales with slender drooping leafy shoots
    const willowCurtainMat = createAppleOrganMaterial(
      this.textures,
      this.forestWindUniforms,
      deciduousWindCfg,
      { side: THREE.DoubleSide, pendulous: true },
    );
    const willowCurtainDepthMat = createAppleOrganDepthMaterial(
      this.forestWindUniforms,
      deciduousWindCfg,
      { pendulous: true },
    );

    this.willowTreeBatches = [];
    for (let wv = 0; wv < WILLOW_TREE_VARIANT_COUNT; wv++) {
      const items: WillowTreeBatch['items'] = [];
      for (let i = 0; i < willowTrees.length; i++) {
        if (willowTrees[i].variant % WILLOW_TREE_VARIANT_COUNT === wv) {
          const gy = groundHeightAt(willowTrees[i].x, willowTrees[i].z);
          items.push({
            placement: willowTrees[i],
            spec: willowTreeSpecs[i],
            groundY: gy,
            cachedGen: 0,
            curX: willowTrees[i].x,
            curZ: willowTrees[i].z,
            curGroundY: gy,
            curYaw: willowTrees[i].rotationY,
            avoidOffsetX: 0,
            avoidOffsetZ: 0,
            avoidScale: 1,
            targetAvoidOffsetX: 0,
            targetAvoidOffsetZ: 0,
            targetAvoidScale: 1,
          });
        }
      }
      if (items.length === 0) continue;

      const skelGeo = createWillowSkeletonGeometry(wv);
      const curtainGeo = createWillowCurtainGeometry(wv);
      const curtainStateAttr = new THREE.InstancedBufferAttribute(
        new Float32Array(items.length * 2),
        2,
      );
      curtainGeo.setAttribute('aOrganState', curtainStateAttr);

      const skelFill = new THREE.InstancedMesh(skelGeo, skeletonBarkMat, items.length);
      const skelOutline = new THREE.InstancedMesh(skelGeo, skeletonOutlineMat, items.length);
      const curtainFill = new THREE.InstancedMesh(curtainGeo, willowCurtainMat, items.length);

      _color.setHex(0xffffff);
      skelFill.setColorAt(0, _color);
      curtainFill.setColorAt(0, _color);

      for (const m of [skelFill, skelOutline, curtainFill]) {
        m.frustumCulled = false;
        m.raycast = () => {};
      }
      skelFill.castShadow = true;
      skelFill.receiveShadow = true;
      skelFill.customDepthMaterial = skeletonDepthMat;
      curtainFill.castShadow = true;
      curtainFill.receiveShadow = true;
      curtainFill.customDepthMaterial = willowCurtainDepthMat;

      this.scene.add(skelFill, skelOutline, curtainFill);
      this.willowTreeBatches.push({
        variant: wv,
        skelFill,
        skelOutline,
        curtainFill,
        curtainStateAttr,
        items,
      });
    }

    // 3F. Mountain Sakura / Cherry Blossom Trees (山樱树 — lush pink spring blossom clouds, summer emerald, crimson autumn)
    this.sakuraTreeBatches = [];
    for (let kv = 0; kv < SAKURA_TREE_VARIANT_COUNT; kv++) {
      const items: SakuraTreeBatch['items'] = [];
      for (let i = 0; i < sakuraTrees.length; i++) {
        if (sakuraTrees[i].variant % SAKURA_TREE_VARIANT_COUNT === kv) {
          const gy = groundHeightAt(sakuraTrees[i].x, sakuraTrees[i].z);
          items.push({
            placement: sakuraTrees[i],
            spec: sakuraTreeSpecs[i],
            groundY: gy,
            cachedGen: 0,
            curX: sakuraTrees[i].x,
            curZ: sakuraTrees[i].z,
            curGroundY: gy,
            curYaw: sakuraTrees[i].rotationY,
            avoidOffsetX: 0,
            avoidOffsetZ: 0,
            avoidScale: 1,
            targetAvoidOffsetX: 0,
            targetAvoidOffsetZ: 0,
            targetAvoidScale: 1,
          });
        }
      }
      if (items.length === 0) continue;

      const skelGeo = createSakuraSkeletonGeometry(kv);
      const leafGeo = createSakuraLeafCrownGeometry(kv);
      const blossomGeo = createSakuraBlossomGeometry(kv);

      const densityAttr = new THREE.InstancedBufferAttribute(
        new Float32Array(items.length).fill(1.0),
        1,
      );
      leafGeo.setAttribute('aLeafDensity', densityAttr);

      const blossomStateAttr = new THREE.InstancedBufferAttribute(
        new Float32Array(items.length * 2),
        2,
      );
      blossomGeo.setAttribute('aOrganState', blossomStateAttr);

      const skelFill = new THREE.InstancedMesh(skelGeo, skeletonBarkMat, items.length);
      const skelOutline = new THREE.InstancedMesh(skelGeo, skeletonOutlineMat, items.length);
      const leafFill = new THREE.InstancedMesh(leafGeo, leafClusterMat, items.length);
      const blossomFill = new THREE.InstancedMesh(blossomGeo, appleBlossomMat, items.length);
      const blossomOutline = new THREE.InstancedMesh(blossomGeo, appleBlossomOutlineMat, items.length);

      _color.setHex(0xffffff);
      skelFill.setColorAt(0, _color);
      leafFill.setColorAt(0, _color);
      blossomFill.setColorAt(0, _color);

      for (const m of [skelFill, skelOutline, leafFill, blossomFill, blossomOutline]) {
        m.frustumCulled = false;
        m.raycast = () => {};
      }
      skelFill.castShadow = true;
      skelFill.receiveShadow = true;
      skelFill.customDepthMaterial = skeletonDepthMat;
      leafFill.castShadow = true;
      leafFill.receiveShadow = true;
      leafFill.customDepthMaterial = leafClusterDepthMat;
      blossomFill.castShadow = true;
      blossomFill.receiveShadow = true;
      blossomFill.customDepthMaterial = appleOrganDepthMat;

      this.scene.add(skelFill, skelOutline, leafFill, blossomFill, blossomOutline);
      this.sakuraTreeBatches.push({
        variant: kv,
        skelFill,
        skelOutline,
        leafFill,
        densityAttr,
        blossomFill,
        blossomOutline,
        blossomStateAttr,
        items,
      });
    }

    // 3G. Four Seasonal Meadow Wildflower Waves (春油菜报春 / 夏雏菊风铃 / 秋波斯菊 / 冬雪滴花蜡梅)
    const flowerWindCfg = { heightRef: 0.48, flex: 1.42 };
    const flowerMat = applyForestWindToMaterial(
      new THREE.MeshToonMaterial({
        color: 0xffffff,
        vertexColors: true,
        gradientMap: this.textures.toonGradient,
        side: THREE.DoubleSide,
      }),
      this.forestWindUniforms,
      flowerWindCfg,
      { slopeMin: 0.28, slopeMax: 0.85, maxBlend: 0.72 },
    );

    const flowerSpeciesOrder: SeasonalFlowerSpecies[] = [
      'springRapeseed',
      'summerDaisyBell',
      'autumnCosmos',
      'winterSnowdrop',
    ];
    const upRef = new THREE.Vector3(0, 1, 0);
    const slopeBlend = new THREE.Vector3();

    // Compute shelter footprints before scattering meadow wildflowers so blossoms never poke through burrow entrances
    this.valleyShelters = computeValleyAnimalShelters(this.animalObstacles);
    const shelterFlowerClearZones = [
      { x: this.valleyShelters.foxDen.x, z: this.valleyShelters.foxDen.z, r: 1.45 },
      { x: this.valleyShelters.foxDen.restSpot.x, z: this.valleyShelters.foxDen.restSpot.z, r: 0.95 },
      { x: this.valleyShelters.rabbitWarren.x, z: this.valleyShelters.rabbitWarren.z, r: 1.35 },
      { x: this.valleyShelters.deerBed.x, z: this.valleyShelters.deerBed.z, r: 1.35 },
      ...this.valleyShelters.hedgehogNests.map((h) => ({ x: h.x, z: h.z, r: 0.85 })),
    ];

    this.seasonalFlowerBatches = [];
    for (const species of flowerSpeciesOrder) {
      const grouped = seasonalFlowers.filter((f) => {
        if (f.species !== species) return false;
        for (let ci = 0; ci < shelterFlowerClearZones.length; ci++) {
          const cz = shelterFlowerClearZones[ci];
          if (Math.hypot(f.x - cz.x, f.z - cz.z) < cz.r) return false;
        }
        return true;
      });
      if (grouped.length === 0) continue;

      const geo = createSeasonalFlowerClusterGeometry(species);
      const mesh = new THREE.InstancedMesh(geo, flowerMat, grouped.length);
      _color.setHex(0xffffff);
      mesh.setColorAt(0, _color);
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.raycast = () => {};
      this.scene.add(mesh);

      const items = grouped.map((placement) => {
        const gy = groundHeightAt(placement.x, placement.z);
        const nrm = groundNormalAt(placement.x, placement.z);
        slopeBlend.set(nrm.x * 0.42, 1.0, nrm.z * 0.42).normalize();
        const tiltQuat = new THREE.Quaternion().setFromUnitVectors(upRef, slopeBlend);
        const yawQuat = new THREE.Quaternion().setFromAxisAngle(upRef, placement.rotationY);
        tiltQuat.multiply(yawQuat);
        return { placement, groundY: gy, tiltQuat };
      });

      this.seasonalFlowerBatches.push({ species, mesh, items });
    }

    // 4. Dotted Storybook Footpath Stones across the sunlit foreground meadow
    const stoneGeo = new THREE.CylinderGeometry(0.18, 0.21, 0.05, 8);
    const stoneMat = applySnowCoverToMaterial(
      new THREE.MeshToonMaterial({
        color: 0x5c7344,
        gradientMap: this.textures.toonGradient,
      }),
      this.forestWindUniforms.uSnowAmount,
      { slopeMin: 0.30, slopeMax: 0.82, maxBlend: 0.90 },
    );
    const pathInst = new THREE.InstancedMesh(stoneGeo, stoneMat, footpathStones.length);
    pathInst.frustumCulled = false;
    pathInst.raycast = () => {};
    for (let i = 0; i < footpathStones.length; i++) {
      const p = footpathStones[i];
      const gy = groundHeightAt(p.x, p.z);
      _vec3.set(p.x, gy + 0.025, p.z);
      _quat.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, i * 0.7);
      _scale.set(0.75 + (i % 3) * 0.2, 1, 0.55 + ((i + 1) % 2) * 0.25);
      _mat4.compose(_vec3, _quat, _scale);
      pathInst.setMatrixAt(i, _mat4);
    }
    pathInst.instanceMatrix.needsUpdate = true;
    this.scene.add(pathInst);

    // 5. Storybook Pond Shoreline Mossy Stones, Seasonal Reeds, Floating Notched Lily Pads & Blossoms
    const bankStones = pondProps.filter((p) => p.kind === 'stone');
    const bankReeds = pondProps.filter((p) => p.kind === 'reed');
    const lilyPads = pondProps.filter((p) => p.kind === 'lilypad');
    const blossoms = pondProps.filter((p) => p.kind === 'blossom');

    if (bankStones.length > 0) {
      const boulderGeo = new THREE.IcosahedronGeometry(0.36, 1);
      const boulderMat = applySnowCoverToMaterial(
        new THREE.MeshToonMaterial({
          color: 0xffffff,
          gradientMap: this.textures.toonGradient,
        }),
        this.forestWindUniforms.uSnowAmount,
        { slopeMin: 0.30, slopeMax: 0.82, maxBlend: 0.90 },
      );
      this.pondStoneMat = boulderMat;
      const boulderOutlineMat = createInkOutlineMaterial(0.02, 0x1c2b20);
      const stoneFill = new THREE.InstancedMesh(boulderGeo, boulderMat, bankStones.length);
      const stoneOutline = new THREE.InstancedMesh(boulderGeo, boulderOutlineMat, bankStones.length);
      stoneFill.frustumCulled = false;
      stoneOutline.frustumCulled = false;
      stoneFill.raycast = () => {};
      stoneOutline.raycast = () => {};
      const stonePalette = [0x7e8e74, 0x6a7d66, 0x8d9a7f, 0x5c725d];

      for (let i = 0; i < bankStones.length; i++) {
        const s = bankStones[i];
        const dx = POND_CENTER.x - s.x;
        const dz = POND_CENTER.z - s.z;
        const dLen = Math.hypot(dx, dz) || 1;
        const gyCenter = groundHeightAt(s.x, s.z);
        const gyLower = groundHeightAt(
          s.x + (dx / dLen) * 0.28 * s.scale,
          s.z + (dz / dLen) * 0.28 * s.scale,
        );
        const embeddedY = Math.min(gyCenter, gyLower) + 0.04 * s.scale;
        _vec3.set(s.x, embeddedY, s.z);
        _quat.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, s.rotationY);
        _scale.set(s.scale * 1.12, s.scale * 0.62, s.scale * 0.88);
        _mat4.compose(_vec3, _quat, _scale);
        stoneFill.setMatrixAt(i, _mat4);
        stoneOutline.setMatrixAt(i, _mat4);
        _color.setHex(stonePalette[i % stonePalette.length]);
        stoneFill.setColorAt(i, _color);
      }
      stoneFill.instanceMatrix.needsUpdate = true;
      stoneOutline.instanceMatrix.needsUpdate = true;
      if (stoneFill.instanceColor) stoneFill.instanceColor.needsUpdate = true;
      this.scene.add(stoneFill, stoneOutline);
    }

    if (bankReeds.length > 0) {
      const reedWindCfg = { heightRef: 1.0, flex: 1.35 };
      const stalkGeo = new THREE.ConeGeometry(0.042, 1.08, 5);
      stalkGeo.translate(0, 0.54, 0);
      const stalkMat = applyForestWindToMaterial(
        new THREE.MeshToonMaterial({
          color: 0x35643c,
          gradientMap: this.textures.toonGradient,
        }),
        this.forestWindUniforms,
        reedWindCfg,
      );
      const stalkOutlineMat = createInkOutlineMaterial(0.014, 0x1a281e, {
        uniforms: this.forestWindUniforms,
        config: reedWindCfg,
      });
      const reedDepthMat = createForestWindDepthMaterial(this.forestWindUniforms, reedWindCfg);
      const reedCount = bankReeds.length * 4;
      const reedInst = new THREE.InstancedMesh(stalkGeo, stalkMat, reedCount);
      const reedOutlineInst = new THREE.InstancedMesh(stalkGeo, stalkOutlineMat, reedCount);
      reedInst.castShadow = true;
      reedInst.receiveShadow = true;
      reedInst.customDepthMaterial = reedDepthMat;
      reedInst.frustumCulled = false;
      reedOutlineInst.frustumCulled = false;
      reedInst.raycast = () => {};
      reedOutlineInst.raycast = () => {};

      this.pondReedSpecs = [];
      for (const r of bankReeds) {
        const gy = groundHeightAt(r.x, r.z);
        for (let b = 0; b < 4; b++) {
          const ang = r.rotationY + b * 1.55;
          const ox = Math.cos(ang) * 0.14 * r.scale;
          const oz = Math.sin(ang) * 0.14 * r.scale;
          this.pondReedSpecs.push({
            x: r.x + ox,
            y: gy - 0.06,
            z: r.z + oz,
            rotX: (b - 1.5) * 0.14,
            rotY: ang,
            rotZ: (b % 2 === 0 ? 1 : -1) * 0.15,
            scale: r.scale,
            heightFactor: 0.72 + b * 0.16,
          });
        }
      }
      this.pondReedFill = reedInst;
      this.pondReedOutline = reedOutlineInst;
      this.pondReedMat = stalkMat;
      this.scene.add(reedInst, reedOutlineInst);
    }

    // Floating hand-drawn notched watercolor lily pads & cream blossoms (respond seasonally!)
    if (lilyPads.length > 0) {
      const pondWaterY = pondWaterSurfaceY();
      const floraGroup = new THREE.Group();
      floraGroup.name = 'storybook-pond-flora';
      floraGroup.position.y = pondWaterY + 0.022;

      const padShape = new THREE.Shape();
      const padRadius = 0.34;
      const notchAngle = 0.26;
      padShape.moveTo(0, 0);
      padShape.absarc(0, 0, padRadius, notchAngle, Math.PI * 2 - notchAngle, false);
      padShape.lineTo(0, 0);

      const padGeo = new THREE.ExtrudeGeometry(padShape, {
        depth: 0.022,
        bevelEnabled: true,
        bevelThickness: 0.008,
        bevelSize: 0.008,
        bevelSegments: 1,
        curveSegments: 18,
      });
      padGeo.rotateX(-Math.PI / 2);

      const padMat = new THREE.MeshToonMaterial({
        color: 0xffffff,
        gradientMap: this.textures.toonGradient,
      });
      const padOutlineMat = createInkOutlineMaterial(0.015, 0x1c2b20);
      const padFill = new THREE.InstancedMesh(padGeo, padMat, lilyPads.length);
      const padOutline = new THREE.InstancedMesh(padGeo, padOutlineMat, lilyPads.length);
      padFill.renderOrder = 2;
      padOutline.renderOrder = 2;
      padFill.frustumCulled = false;
      padOutline.frustumCulled = false;
      padFill.raycast = () => {};
      padOutline.raycast = () => {};

      this.pondPadSpecs = lilyPads.map((lp, i) => ({
        placement: lp,
        zStretch: 0.9 + (i % 3) * 0.06,
        tintOffset: ((i % 4) - 1.5) * 0.03,
      }));
      this.pondPadFill = padFill;
      this.pondPadOutline = padOutline;
      floraGroup.add(padFill, padOutline);

      this.pondBlossomGroups = [];
      if (blossoms.length > 0) {
        const outerPetalGeo = new THREE.SphereGeometry(0.085, 7, 5);
        outerPetalGeo.scale(0.55, 0.35, 1.35);
        const petalMat = new THREE.MeshToonMaterial({
          color: 0xfbf7e4,
          gradientMap: this.textures.toonGradient,
        });
        const petalOutlineMat = createInkOutlineMaterial(0.008, 0x263529);
        const centerGeo = new THREE.SphereGeometry(0.048, 7, 5);
        const centerMat = new THREE.MeshToonMaterial({
          color: 0xeac858,
          gradientMap: this.textures.toonGradient,
        });

        for (const bl of blossoms) {
          const flower = new THREE.Group();
          flower.position.set(bl.x, 0.04, bl.z);
          flower.rotation.y = bl.rotationY;
          flower.scale.setScalar(bl.scale);
          for (let p = 0; p < 6; p++) {
            const ang = (p / 6) * Math.PI * 2;
            const petal = new THREE.Mesh(outerPetalGeo, petalMat);
            const petalOut = new THREE.Mesh(outerPetalGeo, petalOutlineMat);
            petal.position.set(Math.cos(ang) * 0.075, 0.015, Math.sin(ang) * 0.075);
            petal.rotation.y = -ang + Math.PI / 2;
            petal.rotation.x = 0.28;
            petalOut.position.copy(petal.position);
            petalOut.rotation.copy(petal.rotation);
            petal.renderOrder = 3;
            petalOut.renderOrder = 3;
            petal.raycast = () => {};
            petalOut.raycast = () => {};
            flower.add(petal, petalOut);
          }
          const stamen = new THREE.Mesh(centerGeo, centerMat);
          stamen.position.y = 0.032;
          stamen.scale.set(1, 0.65, 1);
          stamen.renderOrder = 3;
          stamen.raycast = () => {};
          flower.add(stamen);
          floraGroup.add(flower);
          this.pondBlossomGroups.push({ group: flower, baseScale: bl.scale });
        }
      }

      // Delicate autumn fallen leaves floating across the pond surface in 寒露–立冬
      const floatLeafShape = new THREE.Shape();
      floatLeafShape.moveTo(0, -0.15);
      floatLeafShape.quadraticCurveTo(0.11, -0.02, 0, 0.16);
      floatLeafShape.quadraticCurveTo(-0.11, -0.02, 0, -0.15);
      const floatLeafGeo = new THREE.ExtrudeGeometry(floatLeafShape, {
        depth: 0.012,
        bevelEnabled: false,
        curveSegments: 8,
      });
      floatLeafGeo.rotateX(-Math.PI / 2);

      const floatLeafMat = new THREE.MeshToonMaterial({
        color: 0xffffff,
        gradientMap: this.textures.toonGradient,
      });
      const floatLeafOutlineMat = createInkOutlineMaterial(0.01, 0x242d22);
      const leafCount = 18;
      const leafFill = new THREE.InstancedMesh(floatLeafGeo, floatLeafMat, leafCount);
      const leafOutline = new THREE.InstancedMesh(floatLeafGeo, floatLeafOutlineMat, leafCount);
      leafFill.renderOrder = 3;
      leafOutline.renderOrder = 3;
      leafFill.frustumCulled = false;
      leafOutline.frustumCulled = false;
      leafFill.raycast = () => {};
      leafOutline.raycast = () => {};

      const autumnWaterPalette = [0xdba63f, 0xc77e35, 0xb85832, 0xe2bc52, 0xa86432];
      this.pondFloatingLeafSpecs = [];
      for (let i = 0; i < leafCount; i++) {
        const theta = (i / leafCount) * Math.PI * 2 + (i % 3) * 0.24;
        const rFrac = 0.22 + ((i * 29) % 100) / 160; // 0.22..0.84 inside pond mirror
        const r = pondRadiusAtAngle(theta) * rFrac;
        const pt = pondLocalToWorld(Math.cos(theta) * r, Math.sin(theta) * r);
        this.pondFloatingLeafSpecs.push({
          x: pt.x,
          z: pt.z,
          baseYaw: i * 1.73,
          scale: 0.72 + (i % 4) * 0.18,
          phase: i * 0.85,
          colorHex: autumnWaterPalette[i % autumnWaterPalette.length],
          threshold: (i / leafCount) * 0.72,
        });
      }
      this.pondFloatingLeafFill = leafFill;
      this.pondFloatingLeafOutline = leafOutline;
      floraGroup.add(leafFill, leafOutline);

      this.pondFloraGroup = floraGroup;
      this.scene.add(floraGroup);
    }
  }

  private resolvePlantSpot(
    item: DispersalCache & { spec: PlantLifecycleSpec; groundY: number },
    baseX: number,
    baseZ: number,
    baseYaw: number,
    category: 'bush' | 'cypress' | 'smallTree' | 'appleTree' | 'willowTree' | 'sakuraTree',
    generation: number,
  ): void {
    if (item.cachedGen === generation) return;
    item.cachedGen = generation;
    if (generation <= 0) {
      item.curX = baseX;
      item.curZ = baseZ;
      item.curGroundY = item.groundY;
      item.curYaw = baseYaw;
      return;
    }
    const dispersed = computeGenerationSeedDispersal(
      baseX,
      baseZ,
      baseYaw,
      item.spec.id,
      generation,
      category,
      this.forestRandomSeed,
    );
    item.curX = dispersed.x;
    item.curZ = dispersed.z;
    item.curGroundY = dispersed.groundY;
    item.curYaw = dispersed.rotationY;
  }

  /**
   * Synchronizes every tree perch's world-space coordinate with live ecological scale AND exact
   * real-time wind sway (Hero Lone Tree CPU spring sway + instanced deciduous GPU shader sway)
   * so perched sparrows & owls stay 1:1 locked to bare wooden branches even in gusting wind.
   */
  private syncAllTreePerches(): void {
    if (this.loneTree) {
      const scale = this.loneTree.root.scale.x;
      const rot = this.loneTree.swayPivot.rotation;
      const pos = this.loneTree.root.position;

      const owlSlot = this.owlPerches[0];
      if (owlSlot && owlSlot.id === 'loneTree') {
        _perchVec
          .copy(this.loneTree.owlPerchLocal)
          .applyEuler(rot)
          .multiplyScalar(scale)
          .add(pos);
        owlSlot.x = _perchVec.x;
        owlSlot.y = _perchVec.y;
        owlSlot.z = _perchVec.z;
      }

      for (let k = 0; k < this.loneTree.sparrowPerchLocals.length; k++) {
        const spSlot = this.sparrowPerches[k];
        if (!spSlot || spSlot.id !== `loneTree-sparrow-${k}`) continue;
        _perchVec
          .copy(this.loneTree.sparrowPerchLocals[k])
          .applyEuler(rot)
          .multiplyScalar(scale)
          .add(pos);
        spSlot.x = _perchVec.x;
        spSlot.y = _perchVec.y;
        spSlot.z = _perchVec.z;
      }
    }

    const windCfg = { heightRef: 1.25, flex: 0.92 };
    for (let i = 0; i < this.instancedPerchWindAnchors.length; i++) {
      const a = this.instancedPerchWindAnchors[i];
      const off = computeStorybookWindOffsetCpu(
        a.baseX,
        a.baseY,
        a.baseZ,
        a.origY,
        a.localY,
        a.baseScaleY,
        this.forestWindUniforms,
        windCfg,
        this.perchWindOffsetScratch,
      );
      a.target.x = a.origX + off.x;
      a.target.y = a.origY + off.y;
      a.target.z = a.origZ + off.z;
    }

    for (let i = 0; i < this.instancedShelterWindAnchors.length; i++) {
      const a = this.instancedShelterWindAnchors[i];
      const off = computeStorybookWindOffsetCpu(
        a.baseX,
        a.baseY,
        a.baseZ,
        a.origY,
        a.localY,
        a.baseScaleY,
        this.forestWindUniforms,
        windCfg,
        this.perchWindOffsetScratch,
      );
      a.mesh.position.set(a.origX + off.x, a.origY + off.y, a.origZ + off.z);
    }
  }

  /**
   * Synchronizes every living & dead plant's growth, seasonal leaf-out/abscission, bare winter branches,
   * evergreen persistence, weathered snags, fallen logs, pond flora, and meadow terrain tones with `worldDay`.
   */
  private updateEcologyVisuals(force = false): void {
    if (!force && Math.abs(this.worldDay - this.lastEcologySyncDay) < 0.9) {
      return;
    }
    const prevSyncDay = this.lastEcologySyncDay;
    this.lastEcologySyncDay = this.worldDay;
    this.shadowDirty = true;
    const day = this.worldDay;
    const deltaDay = prevSyncDay < -500 ? 0 : day - prevSyncDay;
    const canSpawnNaturalDrops = !force && deltaDay > 0 && deltaDay < 18;
    const env = computeSeasonalEnvironment(day);
    this.lastAutumnLeafDropRate = env.autumnLeafDropRate;
    this.deciduousCanopyEmitters.length = 0;
    this.owlPerches.length = 0;
    this.sparrowPerches.length = 0;
    this.instancedPerchWindAnchors.length = 0;
    this.instancedShelterWindAnchors.length = 0;
    for (let i = 0; i < this.instancedSparrowNests.length; i++) {
      this.instancedSparrowNests[i].visible = false;
    }
    for (let i = 0; i < this.secondaryOwlHollows.length; i++) {
      this.secondaryOwlHollows[i].visible = false;
    }
    let assignedInstancedNests = 0;
    let assignedSmallDecidNests = 0;
    let assignedOwlHollows = 0;
    const placedOwlHollows: Array<{ x: number; z: number }> = [
      { x: HERO_LANDMARKS.loneTree.x, z: HERO_LANDMARKS.loneTree.z },
    ];
    const placedSparrowNests: Array<{ x: number; z: number }> = [
      { x: HERO_LANDMARKS.loneTree.x, z: HERO_LANDMARKS.loneTree.z },
    ];

    const loneBaseY = groundHeightAt(HERO_LANDMARKS.loneTree.x, HERO_LANDMARKS.loneTree.z);
    // Reserve index 0 for the Hero Lone Tree's exposed wooden owl roost limb beside its sculpted tree hollow
    this.owlPerches.push({
      id: 'loneTree',
      x: HERO_LANDMARKS.loneTree.x,
      y: loneBaseY + 1.5,
      z: HERO_LANDMARKS.loneTree.z,
      isHollow: true,
    });
    // Reserve indices 0..1 for Hero Lone Tree perches (index 0 holds a woven twig nest; index 1 is a bare bough)
    for (let k = 0; k < this.loneTree.sparrowPerchLocals.length; k++) {
      this.sparrowPerches.push({
        id: `loneTree-sparrow-${k}`,
        x: HERO_LANDMARKS.loneTree.x,
        y: loneBaseY + 2.2,
        z: HERO_LANDMARKS.loneTree.z,
        isNest: k === 0 ? true : undefined,
      });
    }

    const registerInstancedWindPerch = (
      target: { x: number; y: number; z: number },
      localY: number,
    ) => {
      const m = _mat4.elements;
      const baseScaleY = Math.hypot(m[4], m[5], m[6]);
      this.instancedPerchWindAnchors.push({
        target,
        baseX: m[12],
        baseY: m[13],
        baseZ: m[14],
        origX: target.x,
        origY: target.y,
        origZ: target.z,
        localY,
        baseScaleY,
      });
    };

    const registerInstancedShelterMesh = (
      mesh: THREE.Object3D,
      worldX: number,
      worldY: number,
      worldZ: number,
      localY: number,
    ) => {
      const m = _mat4.elements;
      const baseScaleY = Math.hypot(m[4], m[5], m[6]);
      mesh.position.set(worldX, worldY, worldZ);
      this.instancedShelterWindAnchors.push({
        mesh,
        baseX: m[12],
        baseY: m[13],
        baseZ: m[14],
        origX: worldX,
        origY: worldY,
        origZ: worldZ,
        localY,
        baseScaleY,
      });
    };

    const pushOwlBranchPerch = (id: string, localPerch: THREE.Vector3 | undefined) => {
      if (!localPerch) return;
      _perchVec.copy(localPerch).applyMatrix4(_mat4);
      const m = _mat4.elements;
      const trunkX = m[12];
      const trunkZ = m[14];
      const isCentralValleyClearing = Math.abs(trunkX) < 7.2 && trunkZ > 2.0;
      const inForestHollowBand =
        !isCentralValleyClearing &&
        trunkX >= -34 &&
        trunkX <= 34 &&
        trunkZ >= -36 &&
        trunkZ <= 15 &&
        (id.startsWith('apple-') || id.startsWith('sakura-') || id.startsWith('willow-'));
      let farFromExistingHollows = true;
      if (inForestHollowBand && assignedOwlHollows < this.secondaryOwlHollows.length) {
        for (let hi = 0; hi < placedOwlHollows.length; hi++) {
          if (Math.hypot(trunkX - placedOwlHollows[hi].x, trunkZ - placedOwlHollows[hi].z) < 13.5) {
            farFromExistingHollows = false;
            break;
          }
        }
      }
      const shouldMountHollow =
        assignedOwlHollows < this.secondaryOwlHollows.length &&
        inForestHollowBand &&
        farFromExistingHollows;

      const entry: OwlPerch = {
        id,
        x: _perchVec.x,
        y: _perchVec.y,
        z: _perchVec.z,
        isHollow: shouldMountHollow || undefined,
      };
      this.owlPerches.push(entry);
      registerInstancedWindPerch(entry, localPerch.y);

      if (shouldMountHollow) {
        const hollowMesh = this.secondaryOwlHollows[assignedOwlHollows];
        const baseScaleY = Math.hypot(m[4], m[5], m[6]);
        // Center sculpted bark-knot tree hollow directly on the host trunk axis facing camera-forward
        const hollowLocalY = Math.min(0.62, Math.max(0.42, localPerch.y * 0.52));
        const trunkY = m[13] + hollowLocalY * baseScaleY;
        hollowMesh.visible = true;
        hollowMesh.rotation.set(0, Math.atan2(-trunkX * 0.25, 16.0 - trunkZ), 0);
        hollowMesh.scale.setScalar(THREE.MathUtils.clamp(baseScaleY * 0.36, 0.82, 1.12));
        registerInstancedShelterMesh(hollowMesh, trunkX, trunkY, trunkZ, hollowLocalY);
        placedOwlHollows.push({ x: trunkX, z: trunkZ });
        assignedOwlHollows++;
      }
    };

    const pushSparrowBranchPerch = (id: string, localPerch: THREE.Vector3 | undefined) => {
      if (!localPerch) return;
      _perchVec.copy(localPerch).applyMatrix4(_mat4);
      if (
        _perchVec.x >= ANIMAL_ROAM_BOUNDS.minX &&
        _perchVec.x <= ANIMAL_ROAM_BOUNDS.maxX &&
        _perchVec.z >= ANIMAL_ROAM_BOUNDS.minZ &&
        _perchVec.z <= ANIMAL_ROAM_BOUNDS.maxZ
      ) {
        const isSmallDecid = id.startsWith('smallDecid-sparrow-');
        const isAllowedSpecies =
          (isSmallDecid && assignedSmallDecidNests < 3) ||
          id.startsWith('apple-sparrow-') ||
          id.startsWith('willow-sparrow-') ||
          id.startsWith('sakura-sparrow-');
        const isCentralValleyClearing = Math.abs(_perchVec.x) < 7.2 && _perchVec.z > 3.5;
        const inForestNestBand =
          isAllowedSpecies &&
          !isCentralValleyClearing &&
          _perchVec.x >= -36 &&
          _perchVec.x <= 36 &&
          _perchVec.z >= -38 &&
          _perchVec.z <= 16;

        let farFromExistingNests = true;
        if (inForestNestBand && assignedInstancedNests < this.instancedSparrowNests.length) {
          for (let ni = 0; ni < placedSparrowNests.length; ni++) {
            if (
              Math.hypot(
                _perchVec.x - placedSparrowNests[ni].x,
                _perchVec.z - placedSparrowNests[ni].z,
              ) < 12.5
            ) {
              farFromExistingNests = false;
              break;
            }
          }
        }

        const shouldMountNest =
          assignedInstancedNests < this.instancedSparrowNests.length &&
          inForestNestBand &&
          farFromExistingNests;

        const entry: SparrowPerch = {
          id,
          x: _perchVec.x,
          y: _perchVec.y + (shouldMountNest ? 0.068 : 0),
          z: _perchVec.z,
          isNest: shouldMountNest || undefined,
        };
        this.sparrowPerches.push(entry);
        registerInstancedWindPerch(entry, localPerch.y);

        if (shouldMountNest) {
          const nestMesh = this.instancedSparrowNests[assignedInstancedNests];
          nestMesh.visible = true;
          nestMesh.rotation.set(0, assignedInstancedNests * 1.9 + 0.4, 0);
          nestMesh.scale.setScalar(1.0);
          registerInstancedShelterMesh(
            nestMesh,
            _perchVec.x,
            _perchVec.y - 0.024,
            _perchVec.z,
            localPerch.y,
          );
          placedSparrowNests.push({ x: _perchVec.x, z: _perchVec.z });
          if (isSmallDecid) assignedSmallDecidNests++;
          assignedInstancedNests++;
        }
      }
    };

    let livingTrees = 0;
    let saplings = 0;
    let deadSnags = 0;
    const isLivingStage = (stage: string) =>
      stage === 'sapling' || stage === 'growing' || stage === 'mature' || stage === 'senescent';

    // Helper to compose a tilted base-anchored matrix for aging/dead/fallen trees
    const composeTilted = (
      x: number,
      y: number,
      z: number,
      yaw: number,
      sx: number,
      sy: number,
      sz: number,
      tiltRad: number,
      tiltYawRad: number,
    ) => {
      const liftY = tiltRad > 0.35 ? Math.sin(tiltRad) * 0.22 * sy : 0;
      _vec3.set(x, y + liftY, z);
      _quat.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
      if (tiltRad > 0.002) {
        _tiltAxis.set(Math.sin(tiltYawRad), 0, -Math.cos(tiltYawRad));
        _quatTilt.setFromAxisAngle(_tiltAxis, tiltRad);
        _quat.premultiply(_quatTilt);
      }
      _scale.set(sx, sy, sz);
      _mat4.compose(_vec3, _quat, _scale);
    };

    // 1A. Lush Sculpted Evergreen Woodland Bushes (dynamic compaction + generational seed dispersal + desktop icon avoidance!)
    for (const batch of this.evergreenBushBatches) {
      const { fill, outline, snagFill, snagOutline, items } = batch;
      let activeLive = 0;
      let activeSnag = 0;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const b = item.placement;
        const st = evaluatePlantState(item.spec, day);
        this.resolvePlantSpot(item, b.x, b.z, b.rotationY, 'bush', st.generation);
        if (isLivingStage(st.stage)) livingTrees++;
        if (st.stage === 'sapling') saplings++;
        const isDead = st.stage === 'dead_snag' || st.stage === 'fallen_log';
        if (isDead) deadSnags++;

        const avoidScale = item.avoidScale;
        if (avoidScale <= 0.025) continue;
        const hasShift = Math.abs(item.avoidOffsetX) + Math.abs(item.avoidOffsetZ) > 0.008;
        const rx = item.curX + item.avoidOffsetX;
        const rz = item.curZ + item.avoidOffsetZ;
        const rGroundY = hasShift ? groundHeightAt(rx, rz) : item.curGroundY;

        if (isDead && st.trunkScale > 0.04) {
          const widthScale = Math.min(b.scaleX, b.scaleZ) * 0.88 * st.trunkScale * avoidScale;
          const heightScale = b.scaleY * 1.04 * st.trunkScale * avoidScale;
          composeTilted(
            rx,
            rGroundY - 0.12,
            rz,
            item.curYaw,
            widthScale,
            heightScale,
            widthScale,
            st.tiltRad,
            st.tiltYawRad,
          );
          snagFill.setMatrixAt(activeSnag, _mat4);
          snagOutline.setMatrixAt(activeSnag, _mat4);
          _color.setHex(st.trunkColorHex);
          snagFill.setColorAt(activeSnag, _color);
          activeSnag++;
        } else if (st.trunkScale > 0.025 && st.foliageScale > 0.025) {
          const leafMult = st.trunkScale * st.foliageScale * avoidScale;
          const sx = b.scaleX * leafMult;
          const sy = b.scaleY * leafMult;
          const sz = b.scaleZ * leafMult;
          const yOffset = rGroundY - sy * 0.22;
          composeTilted(rx, yOffset, rz, item.curYaw, sx, sy, sz, st.tiltRad, st.tiltYawRad);
          fill.setMatrixAt(activeLive, _mat4);
          outline.setMatrixAt(activeLive, _mat4);

          _color.setHex(st.foliageColorHex);
          _color.offsetHSL(item.tintShift * 0.35, item.tintShift * 0.18, item.tintShift);
          fill.setColorAt(activeLive, _color);
          activeLive++;
        }
      }
      fill.count = activeLive;
      outline.count = activeLive;
      snagFill.count = activeSnag;
      snagOutline.count = activeSnag;
      if (activeLive > 0) {
        fill.instanceMatrix.needsUpdate = true;
        outline.instanceMatrix.needsUpdate = true;
        if (fill.instanceColor) fill.instanceColor.needsUpdate = true;
      }
      if (activeSnag > 0) {
        snagFill.instanceMatrix.needsUpdate = true;
        snagOutline.instanceMatrix.needsUpdate = true;
        if (snagFill.instanceColor) snagFill.instanceColor.needsUpdate = true;
      }
    }

    // 1B. Deciduous Woodland Broadleaf Trees (dynamic compaction + foreground/midground outlines + seed dispersal + icon avoidance!)
    for (const batch of this.deciduousWoodlandBatches) {
      const { skelFill, skelOutline, leafFill, densityAttr, items } = batch;
      let activeSkel = 0;
      let activeOutline = 0;
      let activeLeaf = 0;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const b = item.placement;
        const st = evaluatePlantState(item.spec, day);
        this.resolvePlantSpot(item, b.x, b.z, b.rotationY, 'bush', st.generation);
        if (isLivingStage(st.stage)) livingTrees++;
        if (st.stage === 'sapling') saplings++;
        const isDead = st.stage === 'dead_snag' || st.stage === 'fallen_log';
        if (isDead) deadSnags++;

        const avoidScale = item.avoidScale;
        if (avoidScale <= 0.025) continue;
        const hasShift = Math.abs(item.avoidOffsetX) + Math.abs(item.avoidOffsetZ) > 0.008;
        const rx = item.curX + item.avoidOffsetX;
        const rz = item.curZ + item.avoidOffsetZ;
        const rGroundY = hasShift ? groundHeightAt(rx, rz) : item.curGroundY;

        if (st.trunkScale > 0.03) {
          const widthScale = Math.min(b.scaleX, b.scaleZ) * 0.98 * st.trunkScale * avoidScale;
          const heightScale = b.scaleY * 1.14 * st.trunkScale * avoidScale;
          composeTilted(
            rx,
            rGroundY - 0.12,
            rz,
            item.curYaw,
            widthScale,
            heightScale,
            widthScale,
            st.tiltRad,
            st.tiltYawRad,
          );
          skelFill.setMatrixAt(activeSkel, _mat4);
          _color.setHex(st.trunkColorHex);
          skelFill.setColorAt(activeSkel, _color);
          activeSkel++;

          // Only render thin 0.0065 branch outlines on foreground/midground trees (sub-pixel on far ridge)
          if (rz > -30) {
            skelOutline.setMatrixAt(activeOutline, _mat4);
            activeOutline++;
            if (!isDead && st.trunkScale > 0.38 && avoidScale >= 0.72 && i % 2 === 0 && Math.abs(rx) < 34) {
              pushSparrowBranchPerch(
                `woodland-sparrow-${batch.variant}-${i}`,
                this.barePerchLocals[batch.variant],
              );
            }
          }

          if (!isDead && st.foliageDensity > 0.02) {
            densityAttr.setX(activeLeaf, st.foliageDensity);
            // Share exact skeleton transform matrix so every leaf bouquet sits locked on its 3D twig!
            leafFill.setMatrixAt(activeLeaf, _mat4);
            _color.setHex(st.foliageColorHex);
            _color.offsetHSL(item.tintShift * 0.35, item.tintShift * 0.18, item.tintShift);
            leafFill.setColorAt(activeLeaf, _color);
            activeLeaf++;

            if (st.foliageDensity > 0.025) {
              const nearCamera = rz > -28 && Math.abs(rx) < 38;
              this.deciduousCanopyEmitters.push({
                x: rx,
                canopyY: rGroundY + heightScale * 1.05,
                z: rz,
                canopyRadius: Math.max(0.65, widthScale * 0.85),
                canopyHalfHeight: Math.max(0.4, heightScale * 0.42),
                foliageDensity: st.foliageDensity,
                foliageColorHex: _color.getHex(),
                category: 'deciduousWoodland',
                weight: (nearCamera ? 1.15 : 0.36) * Math.max(0.45, widthScale),
              });
            }
          }
        }
      }
      skelFill.count = activeSkel;
      skelOutline.count = activeOutline;
      leafFill.count = activeLeaf;
      if (activeSkel > 0) {
        skelFill.instanceMatrix.needsUpdate = true;
        if (skelFill.instanceColor) skelFill.instanceColor.needsUpdate = true;
      }
      if (activeOutline > 0) {
        skelOutline.instanceMatrix.needsUpdate = true;
      }
      if (activeLeaf > 0) {
        leafFill.instanceMatrix.needsUpdate = true;
        densityAttr.needsUpdate = true;
        if (leafFill.instanceColor) leafFill.instanceColor.needsUpdate = true;
      }
    }

    // 2. Tall Evergreen Cypress Spires & Needle-Stripped Dead Cypress Snags (compacted + seed dispersal + icon avoidance!)
    for (const batch of this.cypressBatches) {
      const { fill, outline, snagFill, snagOutline, items } = batch;
      let activeLive = 0;
      let activeSnag = 0;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const c = item.placement;
        const st = evaluatePlantState(item.spec, day);
        this.resolvePlantSpot(item, c.x, c.z, item.yaw, 'cypress', st.generation);
        if (isLivingStage(st.stage)) livingTrees++;
        if (st.stage === 'sapling') saplings++;
        const isDead = st.stage === 'dead_snag' || st.stage === 'fallen_log';
        if (isDead) deadSnags++;

        const avoidScale = item.avoidScale;
        if (avoidScale <= 0.025) continue;
        const hasShift = Math.abs(item.avoidOffsetX) + Math.abs(item.avoidOffsetZ) > 0.008;
        const rx = item.curX + item.avoidOffsetX;
        const rz = item.curZ + item.avoidOffsetZ;
        const rGroundY = hasShift ? groundHeightAt(rx, rz) : item.curGroundY;

        if (isDead && st.trunkScale > 0.04) {
          const sr = c.radius * st.trunkScale * avoidScale;
          const sh = c.height * st.trunkScale * avoidScale;
          composeTilted(
            rx,
            rGroundY - 0.22,
            rz,
            item.curYaw,
            sr,
            sh,
            sr,
            st.tiltRad,
            st.tiltYawRad,
          );
          snagFill.setMatrixAt(activeSnag, _mat4);
          snagOutline.setMatrixAt(activeSnag, _mat4);
          _color.setHex(st.trunkColorHex);
          snagFill.setColorAt(activeSnag, _color);
          activeSnag++;
        } else if (st.trunkScale > 0.04 && st.foliageScale > 0.04) {
          const scaleMul = st.trunkScale * st.foliageScale * avoidScale;
          _vec3.set(rx, rGroundY - 0.35 * st.trunkScale * avoidScale, rz);
          _euler.set(c.leanX, item.curYaw, c.leanZ);
          _quat.setFromEuler(_euler);
          if (st.tiltRad > 0.002) {
            _tiltAxis.set(Math.sin(st.tiltYawRad), 0, -Math.cos(st.tiltYawRad));
            _quatTilt.setFromAxisAngle(_tiltAxis, st.tiltRad);
            _quat.premultiply(_quatTilt);
          }
          _scale.set(c.radius * scaleMul, c.height * scaleMul, c.radius * scaleMul);
          _mat4.compose(_vec3, _quat, _scale);
          fill.setMatrixAt(activeLive, _mat4);
          outline.setMatrixAt(activeLive, _mat4);

          _color.setHex(st.foliageColorHex);
          fill.setColorAt(activeLive, _color);
          activeLive++;
        }
      }
      fill.count = activeLive;
      outline.count = activeLive;
      snagFill.count = activeSnag;
      snagOutline.count = activeSnag;
      if (activeLive > 0) {
        fill.instanceMatrix.needsUpdate = true;
        outline.instanceMatrix.needsUpdate = true;
        if (fill.instanceColor) fill.instanceColor.needsUpdate = true;
      }
      if (activeSnag > 0) {
        snagFill.instanceMatrix.needsUpdate = true;
        snagOutline.instanceMatrix.needsUpdate = true;
        if (snagFill.instanceColor) snagFill.instanceColor.needsUpdate = true;
      }
    }

    // 3A. Sunlit Middle-Hill Evergreen Solitary Trees (compacted + seed dispersal + icon avoidance!)
    for (const batch of this.smallEvergreenBatches) {
      const { variant, trunkFill, trunkOutline, canopyFill, canopyOutline, items } = batch;
      const yStretch = variant === 2 ? 1.56 : variant === 3 ? 1.32 : 1.44;
      const xzStretch = variant === 3 ? 1.24 : 1.14;
      let activeTrunk = 0;
      let activeCanopy = 0;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const t = item.placement;
        const st = evaluatePlantState(item.spec, day);
        this.resolvePlantSpot(item, t.x, t.z, t.rotationY, 'smallTree', st.generation);
        if (isLivingStage(st.stage)) livingTrees++;
        if (st.stage === 'sapling') saplings++;
        const isDead = st.stage === 'dead_snag' || st.stage === 'fallen_log';
        if (isDead) deadSnags++;

        const avoidScale = item.avoidScale;
        if (avoidScale <= 0.025) continue;
        const hasShift = Math.abs(item.avoidOffsetX) + Math.abs(item.avoidOffsetZ) > 0.008;
        const rx = item.curX + item.avoidOffsetX;
        const rz = item.curZ + item.avoidOffsetZ;
        const rGroundY = hasShift ? groundHeightAt(rx, rz) : item.curGroundY;

        if (st.trunkScale > 0.04) {
          const s = t.scale * st.trunkScale * 2.02 * avoidScale;
          composeTilted(
            rx,
            rGroundY - 0.08,
            rz,
            item.curYaw,
            s * 0.74,
            s,
            s * 0.74,
            st.tiltRad,
            st.tiltYawRad,
          );
          trunkFill.setMatrixAt(activeTrunk, _mat4);
          trunkOutline.setMatrixAt(activeTrunk, _mat4);
          _color.setHex(st.trunkColorHex);
          trunkFill.setColorAt(activeTrunk, _color);
          activeTrunk++;

          const leafScale = t.scale * st.trunkScale * st.foliageScale * avoidScale;
          if (!isDead && leafScale > 0.03) {
            composeTilted(
              rx,
              rGroundY + 0.88 * t.scale * st.trunkScale * avoidScale,
              rz,
              item.curYaw,
              leafScale * xzStretch,
              leafScale * yStretch,
              leafScale * xzStretch,
              st.tiltRad,
              st.tiltYawRad,
            );
            canopyFill.setMatrixAt(activeCanopy, _mat4);
            canopyOutline.setMatrixAt(activeCanopy, _mat4);
            _color.setHex(st.foliageColorHex);
            canopyFill.setColorAt(activeCanopy, _color);
            activeCanopy++;
          }
        }
      }
      trunkFill.count = activeTrunk;
      trunkOutline.count = activeTrunk;
      canopyFill.count = activeCanopy;
      canopyOutline.count = activeCanopy;
      if (activeTrunk > 0) {
        trunkFill.instanceMatrix.needsUpdate = true;
        trunkOutline.instanceMatrix.needsUpdate = true;
        if (trunkFill.instanceColor) trunkFill.instanceColor.needsUpdate = true;
      }
      if (activeCanopy > 0) {
        canopyFill.instanceMatrix.needsUpdate = true;
        canopyOutline.instanceMatrix.needsUpdate = true;
        if (canopyFill.instanceColor) canopyFill.instanceColor.needsUpdate = true;
      }
    }

    // 3B. Sunlit Middle-Hill Deciduous Solitary Trees (compacted + seed dispersal + icon avoidance!)
    for (const batch of this.smallDeciduousBatches) {
      const { skelFill, skelOutline, leafFill, densityAttr, items } = batch;
      let activeSkel = 0;
      let activeLeaf = 0;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const t = item.placement;
        const st = evaluatePlantState(item.spec, day);
        this.resolvePlantSpot(item, t.x, t.z, t.rotationY, 'smallTree', st.generation);
        if (isLivingStage(st.stage)) livingTrees++;
        if (st.stage === 'sapling') saplings++;
        const isDead = st.stage === 'dead_snag' || st.stage === 'fallen_log';
        if (isDead) deadSnags++;

        const avoidScale = item.avoidScale;
        if (avoidScale <= 0.025) continue;
        const hasShift = Math.abs(item.avoidOffsetX) + Math.abs(item.avoidOffsetZ) > 0.008;
        const rx = item.curX + item.avoidOffsetX;
        const rz = item.curZ + item.avoidOffsetZ;
        const rGroundY = hasShift ? groundHeightAt(rx, rz) : item.curGroundY;

        if (st.trunkScale > 0.04) {
          const s = t.scale * st.trunkScale * 2.12 * avoidScale;
          composeTilted(
            rx,
            rGroundY - 0.08,
            rz,
            item.curYaw,
            s * 0.80,
            s,
            s * 0.80,
            st.tiltRad,
            st.tiltYawRad,
          );
          skelFill.setMatrixAt(activeSkel, _mat4);
          skelOutline.setMatrixAt(activeSkel, _mat4);
          _color.setHex(st.trunkColorHex);
          skelFill.setColorAt(activeSkel, _color);
          activeSkel++;

          if (!isDead && st.trunkScale > 0.35 && avoidScale >= 0.72) {
            pushSparrowBranchPerch(
              `smallDecid-sparrow-${batch.variant}-${i}`,
              this.barePerchLocals[batch.variant],
            );
          }

          if (!isDead && st.foliageDensity > 0.02) {
            densityAttr.setX(activeLeaf, st.foliageDensity);
            leafFill.setMatrixAt(activeLeaf, _mat4);
            _color.setHex(st.foliageColorHex);
            leafFill.setColorAt(activeLeaf, _color);
            activeLeaf++;

            if (st.foliageDensity > 0.025) {
              const nearCamera = rz > -26 && Math.abs(rx) < 36;
              this.deciduousCanopyEmitters.push({
                x: rx,
                canopyY: rGroundY + s * 1.02,
                z: rz,
                canopyRadius: Math.max(0.55, s * 0.68),
                canopyHalfHeight: Math.max(0.35, s * 0.42),
                foliageDensity: st.foliageDensity,
                foliageColorHex: st.foliageColorHex,
                category: 'smallDeciduous',
                weight: nearCamera ? 1.55 : 0.62,
              });
            }
          }
        }
      }
      skelFill.count = activeSkel;
      skelOutline.count = activeSkel;
      leafFill.count = activeLeaf;
      if (activeSkel > 0) {
        skelFill.instanceMatrix.needsUpdate = true;
        skelOutline.instanceMatrix.needsUpdate = true;
        if (skelFill.instanceColor) skelFill.instanceColor.needsUpdate = true;
      }
      if (activeLeaf > 0) {
        leafFill.instanceMatrix.needsUpdate = true;
        densityAttr.needsUpdate = true;
        if (leafFill.instanceColor) leafFill.instanceColor.needsUpdate = true;
      }
    }

    // 3C. Storybook Orchard Apple Trees (growth, leaves, spring 3D blossoms, green->red hanging apples,
    //     natural ripe apple detachment & ground-resting windfall apples!)
    let activeWindfall = 0;
    const windfallCap = this.appleWindfallFill ? this.appleWindfallFill.instanceMatrix.count : 0;

    for (const batch of this.appleTreeBatches) {
      const {
        variant,
        skelFill,
        skelOutline,
        leafFill,
        densityAttr,
        blossomFill,
        blossomOutline,
        blossomStateAttr,
        fruitFill,
        fruitOutline,
        fruitStateAttr,
        items,
      } = batch;
      const anchors = this.appleFruitAnchors[variant] ?? [];
      let activeSkel = 0;
      let activeLeaf = 0;
      let activeBlossom = 0;
      let activeFruit = 0;

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const t = item.placement;
        const st = evaluatePlantState(item.spec, day);
        this.resolvePlantSpot(item, t.x, t.z, t.rotationY, 'appleTree', st.generation);
        if (isLivingStage(st.stage)) livingTrees++;
        if (st.stage === 'sapling') saplings++;
        const isDead = st.stage === 'dead_snag' || st.stage === 'fallen_log';
        if (isDead) deadSnags++;

        const avoidScale = item.avoidScale;
        if (avoidScale <= 0.025) {
          item.prevFruitDensity = 0;
          continue;
        }
        const hasShift = Math.abs(item.avoidOffsetX) + Math.abs(item.avoidOffsetZ) > 0.008;
        const rx = item.curX + item.avoidOffsetX;
        const rz = item.curZ + item.avoidOffsetZ;
        const rGroundY = hasShift ? groundHeightAt(rx, rz) : item.curGroundY;

        if (st.trunkScale > 0.04) {
          const s = t.scale * st.trunkScale * 2.52 * avoidScale;
          composeTilted(
            rx,
            rGroundY - 0.08,
            rz,
            item.curYaw,
            s * 0.94,
            s,
            s * 0.94,
            st.tiltRad,
            st.tiltYawRad,
          );
          skelFill.setMatrixAt(activeSkel, _mat4);
          skelOutline.setMatrixAt(activeSkel, _mat4);
          _color.setHex(st.trunkColorHex);
          skelFill.setColorAt(activeSkel, _color);
          activeSkel++;

          if (!isDead && st.trunkScale > 0.38 && avoidScale >= 0.72) {
            pushOwlBranchPerch(`apple-${variant}-${i}`, this.applePerchLocals[variant]);
            pushSparrowBranchPerch(
              `apple-sparrow-${variant}-${i}`,
              this.appleSparrowPerchLocals[variant],
            );
          }

          if (!isDead && st.foliageDensity > 0.02) {
            densityAttr.setX(activeLeaf, st.foliageDensity);
            leafFill.setMatrixAt(activeLeaf, _mat4);
            _color.setHex(st.foliageColorHex);
            leafFill.setColorAt(activeLeaf, _color);
            activeLeaf++;

            if (st.foliageDensity > 0.025) {
              const nearCamera = rz > -22 && Math.abs(rx) < 32;
              this.deciduousCanopyEmitters.push({
                x: rx,
                canopyY: rGroundY + s * 0.98,
                z: rz,
                canopyRadius: Math.max(0.75, s * 0.78),
                canopyHalfHeight: Math.max(0.4, s * 0.44),
                foliageDensity: st.foliageDensity,
                foliageColorHex: st.foliageColorHex,
                category: 'appleTree',
                weight: nearCamera ? 2.1 : 0.85,
              });
            }
          }

          if (!isDead) {
            const applePheno = evaluateApplePhenology(item.spec, day, st);
            if (applePheno.blossomScale > 0.02 && applePheno.blossomDensity > 0.02) {
              blossomStateAttr.setXY(activeBlossom, applePheno.blossomScale, applePheno.blossomDensity);
              blossomFill.setMatrixAt(activeBlossom, _mat4);
              blossomOutline.setMatrixAt(activeBlossom, _mat4);
              _color.setHex(applePheno.blossomColorHex);
              blossomFill.setColorAt(activeBlossom, _color);
              activeBlossom++;
            }
            if (applePheno.fruitScale > 0.02 && applePheno.fruitDensity > 0.02) {
              fruitStateAttr.setXY(activeFruit, applePheno.fruitScale, applePheno.fruitDensity);
              fruitFill.setMatrixAt(activeFruit, _mat4);
              fruitOutline.setMatrixAt(activeFruit, _mat4);
              _color.setHex(applePheno.fruitColorHex);
              fruitFill.setColorAt(activeFruit, _color);
              activeFruit++;
            }

            // Trigger live falling apples from exact branch anchors whenever ripe fruit naturally detaches
            if (
              canSpawnNaturalDrops &&
              item.prevFruitDensity >= 0 &&
              item.prevFruitDensity - applePheno.fruitDensity > 0.012 &&
              applePheno.fruitRipeness > 0.62 &&
              anchors.length > 0
            ) {
              let spawnedForTree = 0;
              for (let aIdx = 0; aIdx < anchors.length && spawnedForTree < 2; aIdx++) {
                const anchor = anchors[aIdx];
                if (
                  anchor.dropThreshold > applePheno.fruitDensity &&
                  anchor.dropThreshold <= item.prevFruitDensity
                ) {
                  this.spawnFallingAppleFromMatrix(
                    _mat4,
                    anchor,
                    s,
                    Math.max(0.72, applePheno.fruitScale),
                    applePheno.fruitColorHex,
                  );
                  spawnedForTree++;
                }
              }
            }
            item.prevFruitDensity = applePheno.fruitDensity;

            // Ground-resting windfall apples: each dropped apple sits briefly, visibly rots brown & shrivels, then disappears
            if (
              applePheno.fallenGroundDensity > 0.015 &&
              this.appleWindfallFill &&
              this.appleWindfallOutline
            ) {
              for (let slotIdx = 0; slotIdx < item.windfallSlots.length; slotIdx++) {
                if (activeWindfall >= windfallCap) break;
                const slot = item.windfallSlots[slotIdx];
                const decay = evaluateWindfallSlotDecay(
                  applePheno.phenoDay,
                  slot.threshold,
                  WINDFALL_ROT_DAYS,
                );
                if (!decay.active) continue;

                const rot = computeFallenAppleRotState(
                  decay.ageDays,
                  WINDFALL_ROT_DAYS,
                  applePheno.fruitColorHex,
                );
                if (rot.disappeared) continue;

                const dist = s * (0.38 + slot.distFactor * 0.72);
                let wx = rx + Math.cos(slot.angle + item.curYaw * 0.35) * dist;
                let wz = rz + Math.sin(slot.angle + item.curYaw * 0.35) * dist;
                // Subtle downhill drift along meadow slope so fallen apples look naturally rolled
                const nrm = groundNormalAt(wx, wz);
                wx += nrm.x * dist * 0.32;
                wz += nrm.z * dist * 0.32;

                // Keep ground windfall clear of the pond basin
                if (pondDistanceInfo(wx, wz).normalizedDist < 1.08) continue;

                const baseR = Math.max(0.11, Math.min(0.20, 0.064 * s * slot.radiusFactor));
                const gy = groundHeightAt(wx, wz);
                _vec3.set(wx, gy + baseR * rot.scaleY * 0.78, wz);
                _euler.set(slot.rotX, slot.rotY, slot.rotZ);
                _quat.setFromEuler(_euler);
                _scale.set(baseR * rot.scaleX, baseR * rot.scaleY, baseR * rot.scaleZ);
                _mat4.compose(_vec3, _quat, _scale);

                this.appleWindfallFill.setMatrixAt(activeWindfall, _mat4);
                this.appleWindfallOutline.setMatrixAt(activeWindfall, _mat4);
                _color.setHex(rot.colorHex);
                _color.offsetHSL(slot.shadeShift * 0.06, 0, slot.shadeShift * 0.16);
                this.appleWindfallFill.setColorAt(activeWindfall, _color);
                activeWindfall++;
              }
            }
          } else {
            item.prevFruitDensity = 0;
          }
        } else {
          item.prevFruitDensity = 0;
        }
      }

      skelFill.count = activeSkel;
      skelOutline.count = activeSkel;
      leafFill.count = activeLeaf;
      blossomFill.count = activeBlossom;
      blossomOutline.count = activeBlossom;
      fruitFill.count = activeFruit;
      fruitOutline.count = activeFruit;

      if (activeSkel > 0) {
        skelFill.instanceMatrix.needsUpdate = true;
        skelOutline.instanceMatrix.needsUpdate = true;
        if (skelFill.instanceColor) skelFill.instanceColor.needsUpdate = true;
      }
      if (activeLeaf > 0) {
        leafFill.instanceMatrix.needsUpdate = true;
        densityAttr.needsUpdate = true;
        if (leafFill.instanceColor) leafFill.instanceColor.needsUpdate = true;
      }
      if (activeBlossom > 0) {
        blossomFill.instanceMatrix.needsUpdate = true;
        blossomOutline.instanceMatrix.needsUpdate = true;
        blossomStateAttr.needsUpdate = true;
        if (blossomFill.instanceColor) blossomFill.instanceColor.needsUpdate = true;
      }
      if (activeFruit > 0) {
        fruitFill.instanceMatrix.needsUpdate = true;
        fruitOutline.instanceMatrix.needsUpdate = true;
        fruitStateAttr.needsUpdate = true;
        if (fruitFill.instanceColor) fruitFill.instanceColor.needsUpdate = true;
      }
    }

    if (this.appleWindfallFill && this.appleWindfallOutline) {
      this.appleWindfallFill.count = activeWindfall;
      this.appleWindfallOutline.count = activeWindfall;
      if (activeWindfall > 0) {
        this.appleWindfallFill.instanceMatrix.needsUpdate = true;
        this.appleWindfallOutline.instanceMatrix.needsUpdate = true;
        if (this.appleWindfallFill.instanceColor) {
          this.appleWindfallFill.instanceColor.needsUpdate = true;
        }
      }
    }

    // 3E. Weeping Willows (垂柳 — early chartreuse spring buds, emerald summer curtains, luminous golden autumn drapes, bare winter boughs)
    for (const batch of this.willowTreeBatches) {
      const { skelFill, skelOutline, curtainFill, curtainStateAttr, items } = batch;
      let activeSkel = 0;
      let activeCurtain = 0;

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const t = item.placement;
        const st = evaluatePlantState(item.spec, day);
        this.resolvePlantSpot(item, t.x, t.z, t.rotationY, 'willowTree', st.generation);
        if (isLivingStage(st.stage)) livingTrees++;
        if (st.stage === 'sapling') saplings++;
        const isDead = st.stage === 'dead_snag' || st.stage === 'fallen_log';
        if (isDead) deadSnags++;

        const avoidScale = item.avoidScale;
        if (avoidScale <= 0.025) continue;
        const hasShift = Math.abs(item.avoidOffsetX) + Math.abs(item.avoidOffsetZ) > 0.008;
        const rx = item.curX + item.avoidOffsetX;
        const rz = item.curZ + item.avoidOffsetZ;
        const rGroundY = hasShift ? groundHeightAt(rx, rz) : item.curGroundY;

        if (st.trunkScale > 0.04) {
          const s = t.scale * st.trunkScale * 2.68 * avoidScale;
          composeTilted(
            rx,
            rGroundY - 0.09,
            rz,
            item.curYaw,
            s * 0.96,
            s,
            s * 0.96,
            st.tiltRad,
            st.tiltYawRad,
          );
          skelFill.setMatrixAt(activeSkel, _mat4);
          skelOutline.setMatrixAt(activeSkel, _mat4);
          _color.setHex(st.trunkColorHex);
          if (!isDead) {
            _color.r += (0.431 - _color.r) * 0.34;
            _color.g += (0.400 - _color.g) * 0.34;
            _color.b += (0.314 - _color.b) * 0.34;
          }
          skelFill.setColorAt(activeSkel, _color);
          activeSkel++;

          if (!isDead && st.trunkScale > 0.38 && avoidScale >= 0.72) {
            pushOwlBranchPerch(`willow-${batch.variant}-${i}`, this.willowPerchLocals[batch.variant]);
            pushSparrowBranchPerch(
              `willow-sparrow-${batch.variant}-${i}`,
              this.willowSparrowPerchLocals[batch.variant],
            );
          }

          if (!isDead && st.foliageDensity > 0.02) {
            curtainStateAttr.setXY(activeCurtain, 0.84 + 0.16 * st.foliageDensity, st.foliageDensity);
            curtainFill.setMatrixAt(activeCurtain, _mat4);
            _color.setHex(st.foliageColorHex);
            curtainFill.setColorAt(activeCurtain, _color);
            activeCurtain++;

            if (st.foliageDensity > 0.025) {
              const nearCamera = rz > -22 && Math.abs(rx) < 32;
              this.deciduousCanopyEmitters.push({
                x: rx,
                canopyY: rGroundY + s * 0.88,
                z: rz,
                canopyRadius: Math.max(0.85, s * 0.84),
                canopyHalfHeight: Math.max(0.55, s * 0.56),
                foliageDensity: st.foliageDensity,
                foliageColorHex: st.foliageColorHex,
                category: 'willowTree',
                weight: nearCamera ? 2.4 : 0.95,
              });
            }
          }
        }
      }

      skelFill.count = activeSkel;
      skelOutline.count = activeSkel;
      curtainFill.count = activeCurtain;

      if (activeSkel > 0) {
        skelFill.instanceMatrix.needsUpdate = true;
        skelOutline.instanceMatrix.needsUpdate = true;
        if (skelFill.instanceColor) skelFill.instanceColor.needsUpdate = true;
      }
      if (activeCurtain > 0) {
        curtainFill.instanceMatrix.needsUpdate = true;
        curtainStateAttr.needsUpdate = true;
        if (curtainFill.instanceColor) curtainFill.instanceColor.needsUpdate = true;
      }
    }

    // 3F. Mountain Sakura Trees (山樱树 — lush pink cherry-blossom clouds & drifting spring petals, emerald summer, crimson-amber autumn)
    for (const batch of this.sakuraTreeBatches) {
      const {
        skelFill,
        skelOutline,
        leafFill,
        densityAttr,
        blossomFill,
        blossomOutline,
        blossomStateAttr,
        items,
      } = batch;
      let activeSkel = 0;
      let activeLeaf = 0;
      let activeBlossom = 0;

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const t = item.placement;
        const st = evaluatePlantState(item.spec, day);
        this.resolvePlantSpot(item, t.x, t.z, t.rotationY, 'sakuraTree', st.generation);
        if (isLivingStage(st.stage)) livingTrees++;
        if (st.stage === 'sapling') saplings++;
        const isDead = st.stage === 'dead_snag' || st.stage === 'fallen_log';
        if (isDead) deadSnags++;

        const avoidScale = item.avoidScale;
        if (avoidScale <= 0.025) continue;
        const hasShift = Math.abs(item.avoidOffsetX) + Math.abs(item.avoidOffsetZ) > 0.008;
        const rx = item.curX + item.avoidOffsetX;
        const rz = item.curZ + item.avoidOffsetZ;
        const rGroundY = hasShift ? groundHeightAt(rx, rz) : item.curGroundY;

        if (st.trunkScale > 0.04) {
          const s = t.scale * st.trunkScale * 2.64 * avoidScale;
          composeTilted(
            rx,
            rGroundY - 0.08,
            rz,
            item.curYaw,
            s * 0.96,
            s,
            s * 0.96,
            st.tiltRad,
            st.tiltYawRad,
          );
          skelFill.setMatrixAt(activeSkel, _mat4);
          skelOutline.setMatrixAt(activeSkel, _mat4);
          const barkHex = isDead ? st.trunkColorHex : lerpHex(st.trunkColorHex, 0x3a2a28, 0.42);
          _color.setHex(barkHex);
          skelFill.setColorAt(activeSkel, _color);
          activeSkel++;

          if (!isDead && st.trunkScale > 0.38 && avoidScale >= 0.72) {
            pushOwlBranchPerch(`sakura-${batch.variant}-${i}`, this.sakuraPerchLocals[batch.variant]);
            pushSparrowBranchPerch(
              `sakura-sparrow-${batch.variant}-${i}`,
              this.sakuraSparrowPerchLocals[batch.variant],
            );
          }

          if (!isDead) {
            const sakuraPheno = evaluateSakuraPhenology(item.spec, day, st);
            // Hold back spring leaf emergence slightly during peak cherry bloom so pure pink clouds glow!
            const leafDensityAdjusted =
              st.foliageDensity * (1 - Math.min(0.62, sakuraPheno.blossomDensity * 0.62));

            if (leafDensityAdjusted > 0.025) {
              densityAttr.setX(activeLeaf, leafDensityAdjusted);
              leafFill.setMatrixAt(activeLeaf, _mat4);
              _color.setHex(st.foliageColorHex);
              leafFill.setColorAt(activeLeaf, _color);
              activeLeaf++;

              const nearCamera = rz > -22 && Math.abs(rx) < 32;
              this.deciduousCanopyEmitters.push({
                x: rx,
                canopyY: rGroundY + s * 0.96,
                z: rz,
                canopyRadius: Math.max(0.8, s * 0.84),
                canopyHalfHeight: Math.max(0.42, s * 0.46),
                foliageDensity: leafDensityAdjusted,
                foliageColorHex: st.foliageColorHex,
                category: 'sakuraTree',
                weight: nearCamera ? 2.2 : 0.9,
              });
            }

            if (sakuraPheno.blossomScale > 0.02 && sakuraPheno.blossomDensity > 0.02) {
              blossomStateAttr.setXY(
                activeBlossom,
                sakuraPheno.blossomScale,
                sakuraPheno.blossomDensity,
              );
              blossomFill.setMatrixAt(activeBlossom, _mat4);
              blossomOutline.setMatrixAt(activeBlossom, _mat4);
              _color.setHex(sakuraPheno.blossomColorHex);
              blossomFill.setColorAt(activeBlossom, _color);
              activeBlossom++;

              // Spring sakura petal drift (樱吹雪): emit soft pink petals during petal-fall phase!
              if (sakuraPheno.petalDropRate > 0.08) {
                const nearCamera = rz > -22 && Math.abs(rx) < 32;
                this.deciduousCanopyEmitters.push({
                  x: rx,
                  canopyY: rGroundY + s * 0.98,
                  z: rz,
                  canopyRadius: Math.max(0.85, s * 0.88),
                  canopyHalfHeight: Math.max(0.45, s * 0.48),
                  foliageDensity: Math.max(0.6, sakuraPheno.blossomDensity),
                  foliageColorHex: sakuraPheno.blossomColorHex,
                  category: 'sakuraTree',
                  weight: (nearCamera ? 3.6 : 1.3) * (0.45 + sakuraPheno.petalDropRate * 1.4),
                });
              }
            }
          }
        }
      }

      skelFill.count = activeSkel;
      skelOutline.count = activeSkel;
      leafFill.count = activeLeaf;
      blossomFill.count = activeBlossom;
      blossomOutline.count = activeBlossom;

      if (activeSkel > 0) {
        skelFill.instanceMatrix.needsUpdate = true;
        skelOutline.instanceMatrix.needsUpdate = true;
        if (skelFill.instanceColor) skelFill.instanceColor.needsUpdate = true;
      }
      if (activeLeaf > 0) {
        leafFill.instanceMatrix.needsUpdate = true;
        densityAttr.needsUpdate = true;
        if (leafFill.instanceColor) leafFill.instanceColor.needsUpdate = true;
      }
      if (activeBlossom > 0) {
        blossomFill.instanceMatrix.needsUpdate = true;
        blossomOutline.instanceMatrix.needsUpdate = true;
        blossomStateAttr.needsUpdate = true;
        if (blossomFill.instanceColor) blossomFill.instanceColor.needsUpdate = true;
      }
    }

    // 3G. Seasonal Meadow Wildflowers (4 natural seasonal bloom waves across the valley + distance culling across 4x forest)
    const cullFlowers = true;
    const flowerCullDistSq = this.areaBudget.flowerCullRadius * this.areaBudget.flowerCullRadius;
    const camX = this.camera.position.x;
    const camZ = this.camera.position.z;
    this.lastFlowerCullCamX = camX;
    this.lastFlowerCullCamZ = camZ;

    for (const batch of this.seasonalFlowerBatches) {
      const { species, mesh, items } = batch;
      let active = 0;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const p = item.placement;
        if (cullFlowers) {
          const dx = p.x - camX;
          const dz = p.z - camZ;
          if (dx * dx + dz * dz > flowerCullDistSq) continue;
        }
        const fst = evaluateSeasonalFlowerState(species, day, p.phenologyOffsetDays);
        if (!fst.visible || fst.scale <= 0.04) continue;

        const sc = p.scale * fst.scale * 1.18;
        _vec3.set(p.x, item.groundY - 0.012, p.z);
        _scale.set(sc, sc, sc);
        _mat4.compose(_vec3, item.tiltQuat, _scale);
        mesh.setMatrixAt(active, _mat4);

        // Season- and species-faithful per-cluster floral hue variation + gentle late-bloom senescence
        const tintHex = computeSeasonalFlowerTintHex(species, fst.senescence, p.colorVariant);
        _color.setHex(tintHex);
        mesh.setColorAt(active, _color);
        active++;
      }

      mesh.count = active;
      mesh.visible = active > 0;
      if (active > 0) {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    }

    // 4. Hero Lone Tree in Foreground Clearing (grows across decades + yields gracefully to desktop icons!)
    if (this.loneTreeSpec) {
      const loneState = evaluatePlantState(this.loneTreeSpec, day);
      if (isLivingStage(loneState.stage)) livingTrees++;
      const lx = HERO_LANDMARKS.loneTree.x + this.loneTreeAvoid.offsetX;
      const lz = HERO_LANDMARKS.loneTree.z + this.loneTreeAvoid.offsetZ;
      const ly = groundHeightAt(lx, lz);
      const effectiveLoneScale = loneState.trunkScale * this.loneTreeAvoid.scale;
      this.loneTree.root.position.set(lx, ly - 0.06, lz);
      this.loneTree.root.scale.setScalar(Math.max(0.001, effectiveLoneScale));
      this.loneTree.root.visible = this.loneTreeAvoid.scale > 0.03;
      this.syncAllTreePerches();
      this.loneTree.trunkMat.color.setHex(loneState.trunkColorHex);
      this.loneTree.canopyDensityHandle.uLeafDensity.value = loneState.foliageDensity;

      this.loneTreeFoliageDensity = loneState.foliageDensity;
      this.loneTreeFoliageColorHex = loneState.foliageColorHex;
      if (loneState.foliageDensity <= 0.02 || this.loneTreeAvoid.scale <= 0.03) {
        this.loneTree.canopyMesh.visible = false;
      } else {
        this.loneTree.canopyMesh.visible = true;
        this.loneTree.canopyMat.color.setHex(loneState.foliageColorHex);
        if (loneState.foliageDensity > 0.025) {
          this.deciduousCanopyEmitters.push({
            x: lx,
            canopyY: ly + 3.05 * effectiveLoneScale,
            z: lz,
            canopyRadius: Math.max(0.75, 1.65 * effectiveLoneScale),
            canopyHalfHeight: Math.max(0.5, 1.15 * effectiveLoneScale),
            foliageDensity: loneState.foliageDensity,
            foliageColorHex: loneState.foliageColorHex,
            category: 'loneTree',
            weight: 3.4,
          });
        }
      }
      const shadowMat = this.loneTree.contactShadow.material as THREE.MeshBasicMaterial;
      shadowMat.opacity = 0.22 + 0.30 * loneState.foliageDensity;
    }

    if (!this.hasSeededValleyLeaves && this.deciduousCanopyEmitters.length > 0) {
      this.hasSeededValleyLeaves = true;
      this.particles.seedInitialValleyLeaves(this.deciduousCanopyEmitters);
    }

    // 6. Seasonal & Dynamic Pond Hydrology, Ice, Mossy Stones, Reeds, Lily Pads, Blossoms & Autumn Leaves
    const effectiveWaterOffset = env.pondWaterLevelOffset + this.pondHydrology.waterDelta;
    this.currentPondWaterOffset = effectiveWaterOffset;
    this.currentPondIceCoverage = env.pondIceCoverage;
    if (this.pondMesh) {
      this.pondMesh.position.y = effectiveWaterOffset;
    }
    if (this.pondStoneMat) {
      this.pondStoneMat.color.setHex(env.pondStoneTintHex);
    }
    this.applyPondSeasonalUniforms();

    if (this.pondReedFill && this.pondReedOutline && this.pondReedMat) {
      // Base reed material stays white so per-stalk seasonal & staggered colors tint cleanly
      this.pondReedMat.color.setHex(0xffffff);
      for (let i = 0; i < this.pondReedSpecs.length; i++) {
        const rs = this.pondReedSpecs[i];
        const clumpIdx = Math.floor(i / 4);
        const vigor = evaluatePondFloraVigor('reed', clumpIdx, day);
        const droop = vigor.winterDroopRad;
        _vec3.set(rs.x, rs.y, rs.z);
        _euler.set(
          rs.rotX + droop * (i % 2 === 0 ? 1 : -0.7),
          rs.rotY,
          rs.rotZ + droop * (i % 2 === 0 ? 0.65 : -1),
        );
        _quat.setFromEuler(_euler);
        _scale.set(rs.scale, rs.scale * rs.heightFactor * vigor.scaleFactor, rs.scale);
        _mat4.compose(_vec3, _quat, _scale);
        this.pondReedFill.setMatrixAt(i, _mat4);
        this.pondReedOutline.setMatrixAt(i, _mat4);
        const reedHex = lerpHex(env.reedColorHex, 0x8f7a4d, vigor.senescence * 0.45);
        _color.setHex(reedHex);
        this.pondReedFill.setColorAt(i, _color);
      }
      this.pondReedFill.instanceMatrix.needsUpdate = true;
      this.pondReedOutline.instanceMatrix.needsUpdate = true;
      if (this.pondReedFill.instanceColor) this.pondReedFill.instanceColor.needsUpdate = true;
    }

    if (this.pondPadFill && this.pondPadOutline) {
      let activePad = 0;
      for (let i = 0; i < this.pondPadSpecs.length; i++) {
        const ps = this.pondPadSpecs[i];
        const vigor = evaluatePondFloraVigor('pad', i, day);
        const s = ps.placement.scale * vigor.scaleFactor;
        if (s > 0.03) {
          _vec3.set(ps.placement.x, 0, ps.placement.z);
          _quat.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, ps.placement.rotationY);
          _scale.set(s, 1, s * ps.zStretch);
          _mat4.compose(_vec3, _quat, _scale);
          const padHex = lerpHex(env.lilyPadColorHex, 0xa28b42, vigor.senescence * 0.65);
          _color.setHex(padHex);
          _color.offsetHSL(ps.tintOffset * 0.25, 0, ps.tintOffset);
          this.pondPadFill.setColorAt(activePad, _color);
          this.pondPadFill.setMatrixAt(activePad, _mat4);
          this.pondPadOutline.setMatrixAt(activePad, _mat4);
          activePad++;
        }
      }
      this.pondPadFill.count = activePad;
      this.pondPadOutline.count = activePad;
      if (activePad > 0) {
        this.pondPadFill.instanceMatrix.needsUpdate = true;
        this.pondPadOutline.instanceMatrix.needsUpdate = true;
        if (this.pondPadFill.instanceColor) this.pondPadFill.instanceColor.needsUpdate = true;
      }
    }

    for (let i = 0; i < this.pondBlossomGroups.length; i++) {
      const bl = this.pondBlossomGroups[i];
      const vigor = evaluatePondFloraVigor('blossom', i, day);
      const s = bl.baseScale * vigor.scaleFactor;
      bl.group.visible = s > 0.04;
      if (bl.group.visible) {
        bl.group.scale.setScalar(s);
      }
    }

    if (this.pondFloatingLeafFill && this.pondFloatingLeafOutline) {
      const density = env.pondFloatingAutumnLeaves;
      let activeFloat = 0;
      for (let i = 0; i < this.pondFloatingLeafSpecs.length; i++) {
        const lf = this.pondFloatingLeafSpecs[i];
        const presence = THREE.MathUtils.clamp((density - lf.threshold) / 0.28, 0, 1);
        if (presence > 0.03) {
          const s = lf.scale * (0.45 + 0.55 * presence);
          _vec3.set(lf.x, 0.012, lf.z);
          _quat.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, lf.baseYaw + day * 0.04);
          _scale.set(s, 1, s);
          _mat4.compose(_vec3, _quat, _scale);
          _color.setHex(lf.colorHex);
          this.pondFloatingLeafFill.setColorAt(activeFloat, _color);
          this.pondFloatingLeafFill.setMatrixAt(activeFloat, _mat4);
          this.pondFloatingLeafOutline.setMatrixAt(activeFloat, _mat4);
          activeFloat++;
        }
      }
      this.pondFloatingLeafFill.count = activeFloat;
      this.pondFloatingLeafOutline.count = activeFloat;
      if (activeFloat > 0) {
        this.pondFloatingLeafFill.instanceMatrix.needsUpdate = true;
        this.pondFloatingLeafOutline.instanceMatrix.needsUpdate = true;
        if (this.pondFloatingLeafFill.instanceColor) {
          this.pondFloatingLeafFill.instanceColor.needsUpdate = true;
        }
      }
    }

    // 7. Seasonal Meadow Terrain Grass Palette (responsive 1.5-day cadence for smooth seasonal hillside shifts)
    if (force || Math.abs(day - this.lastTerrainSeasonDay) >= 1.5) {
      this.lastTerrainSeasonDay = day;
      this.updateTerrainSeasonalColors(this.terrainMesh.geometry, day);
      this.updateHorizonSkirtSeasonalColors(day);
    }

    this.livingTreeCount = livingTrees;
    this.saplingCount = saplings;
    this.deadSnagCount = deadSnags;
  }

  private buildTerrainPhysicsHeightfield(): void {
    // Active valley physics heightfield: x in [-40, 40], z in [-44, 28], step = 2.0m
    const step = 2.0;
    const cols = 41; // X samples
    const rows = 37; // Z samples
    const startX = -40;
    const endZ = 28; // Heightfield local +Y maps to world -Z after -PI/2 X rotation

    const matrix: number[][] = [];
    for (let xi = 0; xi < cols; xi++) {
      const col: number[] = [];
      const wx = startX + xi * step;
      for (let zi = 0; zi < rows; zi++) {
        const wz = endZ - zi * step;
        col.push(groundHeightAt(wx, wz));
      }
      matrix.push(col);
    }

    const hfShape = new CANNON.Heightfield(matrix, { elementSize: step });
    const hfBody = new CANNON.Body({
      mass: 0,
      material: this.groundMaterial,
    });
    hfBody.addShape(hfShape);
    hfBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    hfBody.position.set(startX, 0, endZ);
    this.physicsWorld.addBody(hfBody);
  }

  private buildHeroPhysicsColliders(): void {
    // Lone tree trunk & lower canopy static collider
    const ty = groundHeightAt(HERO_LANDMARKS.loneTree.x, HERO_LANDMARKS.loneTree.z);
    const treeBody = new CANNON.Body({
      mass: 0,
      material: this.groundMaterial,
    });
    treeBody.addShape(new CANNON.Cylinder(0.28, 0.34, 2.4, 8), new CANNON.Vec3(0, 1.2, 0));
    treeBody.addShape(new CANNON.Sphere(1.05), new CANNON.Vec3(0, 2.85, 0));
    treeBody.position.set(HERO_LANDMARKS.loneTree.x, ty, HERO_LANDMARKS.loneTree.z);
    treeBody.addEventListener('collide', (e: { contact: CANNON.ContactEquation }) => {
      const speed = Math.abs(e.contact.getImpactVelocityAlongNormal());
      if (speed > 1.8) {
        this.treeSwayX.velocity += (Math.random() - 0.5) * speed * 0.45;
        this.treeSwayZ.velocity += (Math.random() - 0.5) * speed * 0.45;
        if (this.loneTreeFoliageDensity > 0.025) {
          this.particles.emitTreeLeafShower(
            HERO_LANDMARKS.loneTree.x,
            ty + 3.0,
            HERO_LANDMARKS.loneTree.z,
            10,
            this.loneTreeFoliageColorHex,
            1.6,
            1.1,
          );
        }
      }
    });
    this.physicsWorld.addBody(treeBody);
  }

  private seedInitialProps(): void {
    // Seed a handful of delicate leaves & dandelion fluff drifting softly over the meadow
    const seeds: Array<{ x: number; z: number; yOffset: number; kind: PropKind }> = [
      { x: 3.6, z: 10.8, yOffset: 3.1, kind: 'leaf' },
      { x: 1.9, z: 11.4, yOffset: 2.6, kind: 'dandelion' },
      { x: -0.9, z: 11.2, yOffset: 3.6, kind: 'leaf' },
      { x: -3.2, z: 10.6, yOffset: 2.9, kind: 'dandelion' },
      { x: 4.5, z: 9.8, yOffset: 3.4, kind: 'leaf' },
      { x: 0.4, z: 12.1, yOffset: 2.2, kind: 'leaf' },
    ];
    for (const s of seeds) {
      const gy = groundHeightAt(s.x, s.z);
      this.spawnPhysicsProp(s.x, gy + s.yOffset, s.z, s.kind, {
        x: 0.5 + (Math.random() - 0.5) * 0.6,
        y: 0.3,
        z: (Math.random() - 0.5) * 0.5,
      });
    }
  }

  public spawnPhysicsProp(
    x: number,
    y: number,
    z: number,
    forcedKind?: PropKind,
    initialVelocity?: Vec3,
  ): void {
    // Smoothly recycle oldest leaf/fluff when reaching cap
    if (this.props.length >= MAX_PROPS) {
      const oldest = this.props.shift();
      if (oldest) {
        this.scene.remove(oldest.mesh);
        this.physicsWorld.removeBody(oldest.body);
      }
    }

    const variant = this.propKindCursor++;
    const kind = forcedKind ?? PROP_KINDS[variant % PROP_KINDS.length];
    const radius = kind === 'dandelion' ? 0.19 : 0.22;
    const mass = kind === 'dandelion' ? 0.14 : 0.26;

    const mesh = createPhysicsPropMesh(kind, radius, this.textures, variant);
    mesh.position.set(x, y, z);
    this.scene.add(mesh);

    const body = new CANNON.Body({
      mass,
      shape: new CANNON.Sphere(radius),
      material: this.propMaterial,
      linearDamping: kind === 'dandelion' ? 0.62 : 0.42,
      angularDamping: 0.26,
    });
    body.position.set(x, y, z);
    if (initialVelocity) {
      body.velocity.set(initialVelocity.x, initialVelocity.y, initialVelocity.z);
    }
    body.angularVelocity.set(
      (Math.random() - 0.5) * 5.5,
      (Math.random() - 0.5) * 4.5,
      (Math.random() - 0.5) * 5.5,
    );

    body.addEventListener('collide', (e: { contact: CANNON.ContactEquation }) => {
      const impact = Math.abs(e.contact.getImpactVelocityAlongNormal());
      const burst = classifyCollisionImpact(impact);
      if (burst.shouldEmit) {
        const tint = kind === 'dandelion' ? 0xfdfce8 : 0xd6e684;
        this.particles.emitImpactBurst(
          body.position.x,
          body.position.y - radius * 0.3,
          body.position.z,
          Math.max(4, Math.round(burst.count * 0.6)),
          burst.spreadSpeed * 0.75,
          tint,
        );
        this.audio.playBounce(burst.intensity * 0.7);
      }
    });

    this.physicsWorld.addBody(body);
    this.props.push({
      id: this.nextPropId++,
      kind,
      radius,
      mesh,
      body,
    });
    this.emitHud();
  }

  public triggerWindGustAt(origin: Vec3, dirX = 1, dirZ = -0.35): void {
    const len = Math.hypot(dirX, dirZ) || 1;
    const nx = dirX / len;
    const nz = dirZ / len;

    this.gusts.push({
      id: this.nextGustId++,
      origin,
      direction: { x: nx, y: 0, z: nz },
      strength: 26,
      radius: 14,
      age: 0,
      duration: 1.65,
    });
    if (this.gusts.length > 6) {
      this.gusts.shift();
    }

    // Sway the lone tree if gust passes nearby
    const distTree = Math.hypot(
      origin.x - HERO_LANDMARKS.loneTree.x,
      origin.z - HERO_LANDMARKS.loneTree.z,
    );
    if (distTree < 18) {
      const factor = 1 - distTree / 18;
      this.treeSwayZ.velocity -= nx * 2.2 * factor;
      this.treeSwayX.velocity += nz * 1.8 * factor;
    }

    // Shake loose ripe apples from nearby bearing orchard apple trees when a gust sweeps past
    this.shakeRipeAppleTreesNear(origin, nx, nz);

    // Shake loose leaves from EVERY leafy deciduous tree touched by the gust using each tree's live color
    this.particles.emitGustLeavesFromEmitters(
      origin,
      nx,
      nz,
      15.5,
      this.deciduousCanopyEmitters,
      this.lastAutumnLeafDropRate,
    );

    this.particles.emitWindStream(origin.x, origin.y, origin.z, nx, nz);
    this.particles.triggerRipple(origin.x, origin.z, 0xf8f9e4, 5.2);
    this.audio.playWindGust();
    this.emitHud();
  }

  public clearAndResetProps(): void {
    for (const p of this.props) {
      this.scene.remove(p.mesh);
      this.physicsWorld.removeBody(p.body);
    }
    this.props.length = 0;
    this.clearFallingApples();
    this.particles.clearLeaves();
    this.snowDepth = 0;
    this.forestWindUniforms.uSnowAmount.value = 0;
    this.pondHydrology = { waterDelta: 0, drySeconds: 0, overflowExtent: 0 };
    if (this.pondOverflowMesh) {
      this.pondOverflowMesh.visible = false;
    }
    if (this.pondOverflowUniforms) {
      this.pondOverflowUniforms.uOverflowExtent.value = 0;
    }
    const env = computeSeasonalEnvironment(this.worldDay);
    this.currentPondWaterOffset = env.pondWaterLevelOffset;
    if (this.pondMesh) {
      this.pondMesh.position.y = env.pondWaterLevelOffset;
    }
    this.applyPondSeasonalUniforms();
    this.seedInitialProps();
    this.particles.seedInitialValleyLeaves(this.deciduousCanopyEmitters);
    this.emitHud();
  }

  private clearFallingApples(): void {
    this.fallingApples.length = 0;
    if (this.fallingAppleFill && this.fallingAppleOutline) {
      this.fallingAppleFill.count = 0;
      this.fallingAppleOutline.count = 0;
    }
    for (const batch of this.appleTreeBatches) {
      for (const item of batch.items) {
        item.prevFruitDensity = -1;
      }
    }
  }

  private spawnFallingAppleFromMatrix(
    treeMatrix: THREE.Matrix4,
    anchor: AppleFruitAnchor,
    treeScale: number,
    fruitScale: number,
    colorHex: number,
    extraVx = 0,
    extraVz = 0,
  ): void {
    // Match the exact apple body center offset from `buildSingleAppleFruitParts`
    _vec3.set(anchor.pivot.x, anchor.pivot.y - anchor.radius * 1.36, anchor.pivot.z);
    _vec3.applyMatrix4(treeMatrix);

    const worldR = Math.max(0.095, Math.min(0.22, anchor.radius * treeScale * fruitScale));
    const windDir = windDirectionVector(this.windDirectionDeg);
    const windNudge = 0.25 + this.windStrength * 0.45;
    const vx = windDir.x * windNudge + (Math.random() - 0.5) * 0.65 + extraVx;
    const vz = windDir.z * windNudge + (Math.random() - 0.5) * 0.65 + extraVz;

    const apple: ActiveFallingApple = {
      phys: {
        x: _vec3.x,
        y: Math.max(_vec3.y, groundHeightAt(_vec3.x, _vec3.z) + worldR * 1.6),
        z: _vec3.z,
        vx,
        vy: -0.18 - Math.random() * 0.22,
        vz,
        rotX: anchor.tiltX + (Math.random() - 0.5) * 0.4,
        rotY: Math.random() * Math.PI * 2,
        rotZ: anchor.tiltZ + (Math.random() - 0.5) * 0.4,
        radius: worldR,
        grounded: false,
      },
      colorHex,
      age: 0,
      groundedAge: 0,
      rotDuration: 3.8 + Math.random() * 1.8,
      maxAge: 10.5,
      bounceCount: 0,
      inPond: false,
    };

    if (this.fallingApples.length >= MAX_FALLING_APPLES) {
      // Recycle the oldest settled apple first so airborne falling apples are never cut short
      let replaceIdx = this.fallingApples.findIndex((a) => a.phys.grounded);
      if (replaceIdx < 0) replaceIdx = 0;
      this.fallingApples[replaceIdx] = apple;
    } else {
      this.fallingApples.push(apple);
    }
    this.shadowDirty = true;
  }

  private composeAppleTreeWorldMatrix(
    item: AppleTreeBatch['items'][number],
    st: ReturnType<typeof evaluatePlantState>,
  ): number {
    const s = item.placement.scale * st.trunkScale * 2.52;
    const liftY = st.tiltRad > 0.35 ? Math.sin(st.tiltRad) * 0.22 * s : 0;
    _vec3.set(item.curX, item.curGroundY - 0.08 + liftY, item.curZ);
    _quat.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, item.curYaw);
    if (st.tiltRad > 0.002) {
      _tiltAxis.set(Math.sin(st.tiltYawRad), 0, -Math.cos(st.tiltYawRad));
      _quatTilt.setFromAxisAngle(_tiltAxis, st.tiltRad);
      _quat.premultiply(_quatTilt);
    }
    _scale.set(s * 0.94, s, s * 0.94);
    _mat4.compose(_vec3, _quat, _scale);
    return s;
  }

  private shakeRipeAppleTreesNear(origin: Vec3, gustDirX: number, gustDirZ: number): void {
    const day = this.worldDay;
    for (const batch of this.appleTreeBatches) {
      const anchors = this.appleFruitAnchors[batch.variant];
      if (!anchors || anchors.length === 0) continue;
      for (const item of batch.items) {
        const dist = Math.hypot(item.curX - origin.x, item.curZ - origin.z);
        if (dist > 15.5) continue;
        const st = evaluatePlantState(item.spec, day);
        if (st.stage === 'dead_snag' || st.stage === 'fallen_log' || st.trunkScale <= 0.04) continue;
        const applePheno = evaluateApplePhenology(item.spec, day, st);
        if (applePheno.fruitRipeness < 0.62 || applePheno.fruitDensity < 0.04) continue;

        const treeScale = this.composeAppleTreeWorldMatrix(item, st);
        const dropCount = dist < 8.5 ? 2 : 1;
        const gustBoost = (1 - dist / 15.5) * 1.85;
        for (let d = 0; d < dropCount; d++) {
          // Pick an anchor currently still attached on the bough (dropThreshold <= fruitDensity)
          let chosen: AppleFruitAnchor | null = null;
          for (let tries = 0; tries < anchors.length; tries++) {
            const idx = (item.dropCursor + tries) % anchors.length;
            if (anchors[idx].dropThreshold <= applePheno.fruitDensity) {
              chosen = anchors[idx];
              item.dropCursor = (idx + 1) % anchors.length;
              break;
            }
          }
          if (!chosen) chosen = anchors[item.dropCursor++ % anchors.length];
          this.spawnFallingAppleFromMatrix(
            _mat4,
            chosen,
            treeScale,
            Math.max(0.76, applePheno.fruitScale),
            applePheno.fruitColorHex,
            gustDirX * gustBoost,
            gustDirZ * gustBoost,
          );
        }
      }
    }
  }

  private stepFallingApples(safeDt: number, pondSurfaceY: number, liquidMobility: number): void {
    const day = this.worldDay;

    // Gentle continuous natural detachment when watching ripe autumn orchard trees in real time
    this.appleAmbientDropCooldown -= safeDt * (0.45 + this.windStrength * 0.9);
    if (this.appleAmbientDropCooldown <= 0) {
      const ripeCandidates: Array<{
        batch: AppleTreeBatch;
        item: AppleTreeBatch['items'][number];
        st: ReturnType<typeof evaluatePlantState>;
        pheno: ReturnType<typeof evaluateApplePhenology>;
      }> = [];
      for (const batch of this.appleTreeBatches) {
        for (const item of batch.items) {
          const st = evaluatePlantState(item.spec, day);
          if (st.stage === 'dead_snag' || st.stage === 'fallen_log' || st.trunkScale <= 0.04) continue;
          const pheno = evaluateApplePhenology(item.spec, day, st);
          if (pheno.fruitRipeness > 0.72 && pheno.fruitDropProgress > 0.02 && pheno.fruitDensity > 0.04) {
            ripeCandidates.push({ batch, item, st, pheno });
          }
        }
      }
      if (ripeCandidates.length > 0) {
        const pick = ripeCandidates[this.appleAmbientTreeCursor++ % ripeCandidates.length];
        const anchors = this.appleFruitAnchors[pick.batch.variant];
        if (anchors && anchors.length > 0) {
          const treeScale = this.composeAppleTreeWorldMatrix(pick.item, pick.st);
          let chosen: AppleFruitAnchor | null = null;
          for (let tries = 0; tries < anchors.length; tries++) {
            const idx = (pick.item.dropCursor + tries) % anchors.length;
            if (anchors[idx].dropThreshold <= pick.pheno.fruitDensity) {
              chosen = anchors[idx];
              pick.item.dropCursor = (idx + 1) % anchors.length;
              break;
            }
          }
          if (!chosen) chosen = anchors[pick.item.dropCursor++ % anchors.length];
          this.spawnFallingAppleFromMatrix(
            _mat4,
            chosen,
            treeScale,
            Math.max(0.78, pick.pheno.fruitScale),
            pick.pheno.fruitColorHex,
          );
        }
        this.appleAmbientDropCooldown = 1.6 + Math.random() * 1.4;
      } else {
        this.appleAmbientDropCooldown = 1.8;
      }
    }

    if (!this.fallingAppleFill || !this.fallingAppleOutline) return;
    if (this.fallingApples.length === 0) {
      if (this.fallingAppleFill.count !== 0) {
        this.fallingAppleFill.count = 0;
        this.fallingAppleOutline.count = 0;
      }
      return;
    }

    const gravityY = GRAVITY_VALUES[this.gravityMode];
    const ambientWindDir = windDirectionVector(this.windDirectionDeg);
    let anyMoving = false;
    let activeCount = 0;

    for (let i = this.fallingApples.length - 1; i >= 0; i--) {
      const a = this.fallingApples[i];
      a.age += safeDt;
      if (a.age >= a.maxAge) {
        this.fallingApples.splice(i, 1);
        continue;
      }

      const pond = pondDistanceInfo(a.phys.x, a.phys.z);
      const gy = groundHeightAt(a.phys.x, a.phys.z);
      const gNorm = groundNormalAt(a.phys.x, a.phys.z);

      if (pond.inWater && a.phys.y <= pondSurfaceY + a.phys.radius * 0.45) {
        // Gentle buoyant floating if a ripe apple rolls or blows into the pond
        if (!a.inPond) {
          a.inPond = true;
          this.particles.triggerRipple(a.phys.x, a.phys.z, 0xe8f4ee, 2.2);
          this.audio.playBounce(0.28);
        }
        const bob = Math.sin(this.elapsed * 2.4 + i * 1.7) * 0.012 * liquidMobility;
        a.phys.y = pondSurfaceY + a.phys.radius * 0.28 + bob;
        a.phys.vy = 0;
        const driftX = (ambientWindDir.x * 0.18 * this.windStrength + pond.swirlX * 0.12) * liquidMobility;
        const driftZ = (ambientWindDir.z * 0.18 * this.windStrength + pond.swirlZ * 0.12) * liquidMobility;
        a.phys.vx += (driftX - a.phys.vx) * safeDt * 2.4;
        a.phys.vz += (driftZ - a.phys.vz) * safeDt * 2.4;
        a.phys.x += a.phys.vx * safeDt;
        a.phys.z += a.phys.vz * safeDt;
        a.phys.rotY += 0.35 * safeDt * liquidMobility;
        a.phys.grounded = true;
        anyMoving = true;
      } else {
        const wf = computeWindForce(
          { x: a.phys.x, y: a.phys.y, z: a.phys.z },
          this.windStrength,
          this.elapsed,
          this.gusts,
          this.windDirectionDeg,
        );
        const stepRes = stepFallingApplePhysics(
          a.phys,
          safeDt,
          gravityY,
          wf.x,
          wf.z,
          gy,
          gNorm,
        );
        if (!stepRes.settled) anyMoving = true;
        if (stepRes.bounced) {
          a.bounceCount++;
          if (a.bounceCount <= 2 && stepRes.impactSpeed > 1.2) {
            this.particles.emitImpactBurst(
              a.phys.x,
              gy + 0.06,
              a.phys.z,
              4,
              1.35,
              0x92a858,
            );
            this.audio.playBounce(Math.min(0.42, stepRes.impactSpeed * 0.075));
          }
        }
      }

      // Begin short post-landing rot countdown once the fallen apple touches down on grass or water
      if (a.phys.grounded || a.inPond) {
        a.groundedAge += safeDt;
        anyMoving = true;
      }

      const rot = computeFallenAppleRotState(a.groundedAge, a.rotDuration, a.colorHex);
      if (rot.disappeared) {
        this.fallingApples.splice(i, 1);
        continue;
      }

      // Keep rotting & softening apples nestled flush into the grass as they flatten and shrivel away
      const renderY =
        a.phys.grounded && !a.inPond
          ? gy + a.phys.radius * rot.scaleY * 0.78
          : a.phys.y;

      _vec3.set(a.phys.x, renderY, a.phys.z);
      _euler.set(a.phys.rotX, a.phys.rotY, a.phys.rotZ);
      _quat.setFromEuler(_euler);
      _scale.set(
        a.phys.radius * rot.scaleX,
        a.phys.radius * rot.scaleY,
        a.phys.radius * rot.scaleZ,
      );
      _mat4.compose(_vec3, _quat, _scale);

      this.fallingAppleFill.setMatrixAt(activeCount, _mat4);
      this.fallingAppleOutline.setMatrixAt(activeCount, _mat4);
      _color.setHex(rot.colorHex);
      this.fallingAppleFill.setColorAt(activeCount, _color);
      activeCount++;
    }

    this.fallingAppleFill.count = activeCount;
    this.fallingAppleOutline.count = activeCount;
    if (activeCount > 0) {
      this.fallingAppleFill.instanceMatrix.needsUpdate = true;
      this.fallingAppleOutline.instanceMatrix.needsUpdate = true;
      if (this.fallingAppleFill.instanceColor) {
        this.fallingAppleFill.instanceColor.needsUpdate = true;
      }
    }
    if (anyMoving) {
      this.shadowDirty = true;
    }
  }

  public setWindSweepEnabled(enabled: boolean): void {
    this.windSweepEnabled = enabled;
    if (!enabled && this.isDraggingWind) {
      this.isDraggingWind = false;
      this.controls.enabled = true;
      this.lastWindDragPoint = null;
    }
    this.renderer.domElement.style.cursor = enabled
      ? 'crosshair'
      : this.explorePanMode
        ? 'grab'
        : '';
  }

  public setExplorePanMode(enabled: boolean): void {
    this.explorePanMode = enabled;
    this.controls.mouseButtons = enabled
      ? {
          LEFT: THREE.MOUSE.PAN,
          MIDDLE: THREE.MOUSE.DOLLY,
          RIGHT: THREE.MOUSE.ROTATE,
        }
      : {
          LEFT: THREE.MOUSE.ROTATE,
          MIDDLE: THREE.MOUSE.PAN,
          RIGHT: THREE.MOUSE.PAN,
        };
    this.renderer.domElement.style.cursor = this.windSweepEnabled
      ? 'crosshair'
      : enabled
        ? 'grab'
        : '';
  }

  public setWindStrength(strength: number): void {
    const prev = this.windStrength;
    this.windStrength = strength;
    const delta = strength - prev;
    if (Math.abs(delta) > 0.05) {
      const dir = windDirectionVector(this.windDirectionDeg);
      this.treeSwayZ.velocity -= dir.x * delta * 0.35;
      this.treeSwayX.velocity += dir.z * delta * 0.35;
      this.shadowDirty = true;
    }
  }

  public setWindDirection(angleDeg: number): void {
    this.windDirectionDeg = ((angleDeg % 360) + 360) % 360;
    // Gently nudge tree spring along new wind direction so feedback is immediately visible
    const dir = windDirectionVector(this.windDirectionDeg);
    this.treeSwayZ.velocity -= dir.x * (0.45 + this.windStrength * 0.35);
    this.treeSwayX.velocity += dir.z * (0.45 + this.windStrength * 0.35);
    this.shadowDirty = true;
  }

  private getLiveCameraPitchDeg(): number {
    const dx = this.camera.position.x - this.controls.target.x;
    const dy = this.camera.position.y - this.controls.target.y;
    const dz = this.camera.position.z - this.controls.target.z;
    const horiz = Math.hypot(dx, dz);
    const pitchRad = Math.atan2(Math.max(0.01, dy), Math.max(0.01, horiz));
    return (pitchRad * 180) / Math.PI;
  }

  private syncDynamicHorizonFog(force = false): void {
    if (!(this.scene.fog instanceof THREE.Fog)) return;
    const camDist = this.camera.position.distanceTo(this.controls.target);
    const pitchDeg = this.getLiveCameraPitchDeg();
    if (
      !force &&
      Math.abs(camDist - this.lastFogSyncCamDist) < 0.15 &&
      Math.abs(pitchDeg - this.lastFogSyncPitchDeg) < 0.15
    ) {
      return;
    }
    this.lastFogSyncCamDist = camDist;
    this.lastFogSyncPitchDeg = pitchDeg;

    const atmo = computeWeatherAtmosphere(
      this.weather,
      this.sunElevationDeg,
      this.sunAzimuthDeg,
      this.timeOfDay,
      this.moonPhase,
    );
    const { fogNear, fogFar } = computeHorizonFogRange({
      weather: this.weather,
      baseFogNear: atmo.fogNear,
      baseFogFar: atmo.fogFar,
      fogNearScale: this.areaBudget.fogNearScale,
      fogFarScale: this.areaBudget.fogFarScale,
      rainIntensity: this.rainIntensity,
      snowIntensity: this.snowIntensity,
      cameraDistance: camDist,
      cameraPitchDeg: pitchDeg,
      skyRadius: this.areaBudget.skyRadius,
    });
    this.scene.fog.near = fogNear;
    this.scene.fog.far = fogFar;
    this.horizonAtmoUniforms.uFogRange.value.set(fogNear, fogFar);
    if (this.cloudUniforms) {
      this.cloudUniforms.uFogNear.value = fogNear;
      this.cloudUniforms.uFogFar.value = fogFar;
    }
    if (this.pondUniforms) {
      this.pondUniforms.uFogNear.value = fogNear;
      this.pondUniforms.uFogFar.value = fogFar;
    }
    if (this.pondOverflowUniforms) {
      this.pondOverflowUniforms.uFogNear.value = fogNear;
      this.pondOverflowUniforms.uFogFar.value = fogFar;
    }
  }

  private applyAtmosphere(): void {
    const atmo = computeWeatherAtmosphere(
      this.weather,
      this.sunElevationDeg,
      this.sunAzimuthDeg,
      this.timeOfDay,
      this.moonPhase,
    );
    const lunar = computeMoonPhaseAppearance(this.moonPhase);
    const isNight = this.timeOfDay === 'night';

    const camDist = this.camera.position.distanceTo(this.controls.target);
    const pitchDeg = this.getLiveCameraPitchDeg();
    this.lastFogSyncCamDist = camDist;
    this.lastFogSyncPitchDeg = pitchDeg;
    const shadowFocus = {
      x: this.controls.target.x,
      y: Math.max(4, groundHeightAt(this.controls.target.x, this.controls.target.z) + 3),
      z: this.controls.target.z,
    };
    const shadowHalfExtent = Math.max(
      72,
      Math.min(110, Math.round(camDist * 1.48)),
    );
    const shadowRig = computeSunShadowRig(atmo.direction, shadowFocus, shadowHalfExtent);
    this.lastShadowFocusX = shadowRig.target.x;
    this.lastShadowFocusZ = shadowRig.target.z;
    this.sunLight.target.position.set(
      shadowRig.target.x,
      shadowRig.target.y,
      shadowRig.target.z,
    );
    this.sunLight.target.updateMatrixWorld();
    this.sunLight.position.set(
      shadowRig.position.x,
      shadowRig.position.y,
      shadowRig.position.z,
    );
    const rainDelta = this.weather === 'rain' ? this.rainIntensity - 1.0 : 0;
    const snowDelta = this.weather === 'snow' ? this.snowIntensity - 1.0 : 0;
    const precipDim = Math.max(0, rainDelta) * 0.16 + Math.max(0, snowDelta) * 0.10;
    const { fogNear: effectiveFogNear, fogFar: effectiveFogFar } = computeHorizonFogRange({
      weather: this.weather,
      baseFogNear: atmo.fogNear,
      baseFogFar: atmo.fogFar,
      fogNearScale: this.areaBudget.fogNearScale,
      fogFarScale: this.areaBudget.fogFarScale,
      rainIntensity: this.rainIntensity,
      snowIntensity: this.snowIntensity,
      cameraDistance: camDist,
      cameraPitchDeg: pitchDeg,
      skyRadius: this.areaBudget.skyRadius,
    });

    this.sunLight.color.setHex(atmo.sunColorHex);
    this.sunLight.intensity = atmo.sunIntensity * (1 - precipDim);
    this.sunLight.shadow.camera.near = shadowRig.near;
    this.sunLight.shadow.camera.far = shadowRig.far;
    this.sunLight.shadow.camera.left = -shadowRig.halfExtent;
    this.sunLight.shadow.camera.right = shadowRig.halfExtent;
    this.sunLight.shadow.camera.top = shadowRig.halfExtent;
    this.sunLight.shadow.camera.bottom = -shadowRig.halfExtent;
    this.sunLight.shadow.camera.updateProjectionMatrix();

    this.rimLight.position.set(atmo.rimPosition.x, atmo.rimPosition.y, atmo.rimPosition.z);
    this.rimLight.color.setHex(atmo.rimColorHex);
    this.rimLight.intensity = atmo.rimIntensity;

    this.hemiLight.color.setHex(atmo.hemiSkyHex);
    this.hemiLight.groundColor.setHex(atmo.hemiGroundHex);
    this.hemiLight.intensity = atmo.hemiIntensity;

    this.renderer.toneMappingExposure = isNight ? 1.12 : 1.04;

    const skyCloud = computeWeatherSkyCloudProfile({
      weather: this.weather,
      timeOfDay: this.timeOfDay,
      sunElevationDeg: this.sunElevationDeg,
      rainIntensity: this.rainIntensity,
      snowIntensity: this.snowIntensity,
      cloudCoverPct: this.cloudCoverPct,
      moonPhase: this.moonPhase,
    });
    const unifiedHorizon = computeUnifiedHorizonMistHex(atmo, skyCloud);
    this.cloudSpeedScale = skyCloud.cloudSpeedScale;
    this.cloudAltitudeScale = skyCloud.cloudAltitudeScale;
    this.cloudPuffScaleXZ = skyCloud.puffScaleXZ;
    this.cloudPuffScaleY = skyCloud.puffScaleY;
    this.activeCloudPuffCount = skyCloud.activePuffCount;

    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.setHex(skyCloud.zenithColorHex);
    }
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.setHex(unifiedHorizon.ambientFogHex);
      this.scene.fog.near = effectiveFogNear;
      this.scene.fog.far = effectiveFogFar;
    }

    // Keep distant horizon skirt & 3D distant forest canopy belt locked 1:1 to sky dome horizon mist
    const valleyMistBaseY =
      this.terrainPreset === 'highland' ? 8.5 : this.terrainPreset === 'plains' ? 3.2 : 4.6;
    const valleyMistStrength =
      this.weather === 'fog'
        ? 0.72
        : this.weather === 'rain'
          ? 0.56
          : this.weather === 'snow'
            ? 0.48
            : this.weather === 'cloudy'
              ? 0.42
              : isNight
                ? 0.36
                : 0.34;
    this.horizonAtmoUniforms.uHorizonColor.value.setHex(unifiedHorizon.horizonBaseHex);
    this.horizonAtmoUniforms.uMidSkyColor.value.setHex(skyCloud.midSkyColorHex);
    this.horizonAtmoUniforms.uTopColor.value.setHex(skyCloud.zenithColorHex);
    this.horizonAtmoUniforms.uWarmGlowColor.value.setHex(skyCloud.warmGlowHex);
    this.horizonAtmoUniforms.uWarmGlowStrength.value = skyCloud.warmGlowStrength;
    this.horizonAtmoUniforms.uSunDir.value.set(atmo.direction.x, atmo.direction.y, atmo.direction.z);
    this.horizonAtmoUniforms.uIsNight.value = isNight ? 1.0 : 0.0;
    this.horizonAtmoUniforms.uFogRange.value.set(effectiveFogNear, effectiveFogFar);
    this.horizonAtmoUniforms.uValleyMistBaseY.value = valleyMistBaseY;
    this.horizonAtmoUniforms.uValleyMistStrength.value = valleyMistStrength;

    if (this.skyUniforms) {
      this.skyUniforms.uTopColor.value.setHex(skyCloud.zenithColorHex);
      this.skyUniforms.uMidSkyColor.value.setHex(skyCloud.midSkyColorHex);
      this.skyUniforms.uHorizonColor.value.setHex(unifiedHorizon.horizonBaseHex);
      this.skyUniforms.uWarmGlowColor.value.setHex(skyCloud.warmGlowHex);
      this.skyUniforms.uWarmGlowStrength.value = skyCloud.warmGlowStrength;
      this.skyUniforms.uSunDir.value.set(atmo.direction.x, atmo.direction.y, atmo.direction.z);
      this.skyUniforms.uSunColor.value.setHex(atmo.sunColorHex);
      this.skyUniforms.uSunGlowStrength.value = atmo.sunGlowStrength;
      this.skyUniforms.uIsNight.value = isNight ? 1.0 : 0.0;
      this.skyUniforms.uMoonIllumination.value = lunar.illumination;
      this.skyUniforms.uCloudCoverage.value = skyCloud.cloudCoverage;
      this.skyUniforms.uCloudOpacity.value = skyCloud.cloudOpacity;
      this.skyUniforms.uCloudLightColor.value.setHex(skyCloud.cloudLightHex);
      this.skyUniforms.uCloudShadowColor.value.setHex(skyCloud.cloudShadowHex);
      this.skyUniforms.uCloudRimColor.value.setHex(skyCloud.cloudRimHex);
      this.skyUniforms.uCloudSoftness.value = skyCloud.cloudSoftness;
    }
    if (this.cloudUniforms) {
      this.cloudUniforms.uSunDir.value.set(atmo.direction.x, atmo.direction.y, atmo.direction.z);
      this.cloudUniforms.uLightColor.value.setHex(skyCloud.cloudLightHex);
      this.cloudUniforms.uShadowColor.value.setHex(skyCloud.cloudShadowHex);
      this.cloudUniforms.uRimColor.value.setHex(skyCloud.cloudRimHex);
      this.cloudUniforms.uOpacity.value = skyCloud.cloudOpacity;
      this.cloudUniforms.uFogColor.value.setHex(unifiedHorizon.horizonBaseHex);
      this.cloudUniforms.uWarmGlowColor.value.setHex(skyCloud.warmGlowHex);
      this.cloudUniforms.uWarmGlowStrength.value = skyCloud.warmGlowStrength;
      this.cloudUniforms.uFogNear.value = effectiveFogNear;
      this.cloudUniforms.uFogFar.value = effectiveFogFar;
    }
    if (this.cloudBatches.length > 0) {
      this.updateStorybookClouds(this.elapsed);
    }
    if (this.moonDiscMesh && this.moonUniforms) {
      this.moonDiscMesh.visible = isNight;
      if (isNight) {
        const moonDist = this.areaBudget.moonDistance;
        this.moonDiscMesh.position.set(
          this.camera.position.x + atmo.direction.x * moonDist,
          atmo.direction.y * moonDist,
          this.camera.position.z + atmo.direction.z * moonDist,
        );
        this.moonDiscMesh.lookAt(this.camera.position);
        this.moonUniforms.uMoonPhase.value = lunar.phase;
        this.moonUniforms.uIllumination.value = lunar.illumination;
        this.moonUniforms.uVisibility.value = atmo.sunGlowStrength;
        this.moonUniforms.uSkyTopColor.value.setHex(skyCloud.zenithColorHex);
        this.moonUniforms.uSkyMidColor.value.setHex(skyCloud.midSkyColorHex);
        this.moonUniforms.uSkyHorizonColor.value.setHex(unifiedHorizon.horizonBaseHex);
      }
    }
    if (this.starField && this.starMat) {
      this.starBaseOpacity = Math.min(1, atmo.starVisibility * 0.9);
      this.starField.visible = atmo.starVisibility > 0.04;
      this.starMat.opacity = this.starBaseOpacity;
    }
    if (this.particles) {
      this.particles.setTimeOfDay(this.timeOfDay, atmo.fireflyIntensity);
    }
    this.applyPondSeasonalUniforms();
    this.shadowDirty = true;
  }

  /**
   * Blends seasonal water pigments, winter shoreline skim-ice, and hydrological extent
   * with the active weather & day/night lighting so the pond responds seamlessly to both.
   */
  private applyPondSeasonalUniforms(): void {
    if (!this.pondUniforms) return;
    const isNight = this.timeOfDay === 'night';
    const atmo = computeWeatherAtmosphere(
      this.weather,
      this.sunElevationDeg,
      this.sunAzimuthDeg,
      this.timeOfDay,
      this.moonPhase,
    );
    const env = computeSeasonalEnvironment(this.worldDay);

    const deepWeatherDay: Record<WeatherType, number> = {
      sunny: env.pondDeepDayHex,
      cloudy: lerpHex(env.pondDeepDayHex, 0x4d6b68, 0.45),
      rain: lerpHex(env.pondDeepDayHex, 0x3b585c, 0.55),
      snow: lerpHex(env.pondDeepDayHex, 0x5c7c8a, 0.48),
      fog: lerpHex(env.pondDeepDayHex, 0x6a8a85, 0.42),
    };
    const shallowWeatherDay: Record<WeatherType, number> = {
      sunny: env.pondShallowDayHex,
      cloudy: lerpHex(env.pondShallowDayHex, 0x8ea79d, 0.42),
      rain: lerpHex(env.pondShallowDayHex, 0x768f8c, 0.52),
      snow: lerpHex(env.pondShallowDayHex, 0xa2bcc2, 0.45),
      fog: lerpHex(env.pondShallowDayHex, 0xacc4b8, 0.42),
    };
    const deepWeatherNight: Record<WeatherType, number> = {
      sunny: env.pondDeepNightHex,
      cloudy: lerpHex(env.pondDeepNightHex, 0x1a2e3b, 0.45),
      rain: lerpHex(env.pondDeepNightHex, 0x13242f, 0.55),
      snow: lerpHex(env.pondDeepNightHex, 0x243e52, 0.45),
      fog: lerpHex(env.pondDeepNightHex, 0x243d48, 0.42),
    };
    const shallowWeatherNight: Record<WeatherType, number> = {
      sunny: env.pondShallowNightHex,
      cloudy: lerpHex(env.pondShallowNightHex, 0x34505c, 0.42),
      rain: lerpHex(env.pondShallowNightHex, 0x28424d, 0.52),
      snow: lerpHex(env.pondShallowNightHex, 0x4a6b7d, 0.45),
      fog: lerpHex(env.pondShallowNightHex, 0x446670, 0.42),
    };

    this.pondUniforms.uDeepColor.value.setHex(
      isNight ? deepWeatherNight[this.weather] : deepWeatherDay[this.weather],
    );
    this.pondUniforms.uShallowColor.value.setHex(
      isNight ? shallowWeatherNight[this.weather] : shallowWeatherDay[this.weather],
    );
    this.pondUniforms.uSkyReflectColor.value.setHex(atmo.skyHorizonHex);
    this.pondUniforms.uFoamColor.value.setHex(isNight ? 0xcadff0 : 0xf6f8ea);
    this.pondUniforms.uSunColor.value.setHex(atmo.sunColorHex);
    this.pondUniforms.uSunIntensity.value = isNight ? atmo.sunIntensity * 1.45 : atmo.sunIntensity;
    const sceneFog = this.scene.fog instanceof THREE.Fog ? this.scene.fog : null;
    this.pondUniforms.uFogColor.value.copy(
      sceneFog ? sceneFog.color : this.horizonAtmoUniforms.uHorizonColor.value,
    );
    this.pondUniforms.uFogNear.value = sceneFog ? sceneFog.near : atmo.fogNear;
    this.pondUniforms.uFogFar.value = sceneFog ? sceneFog.far : atmo.fogFar;
    this.pondUniforms.uRainIntensity.value =
      this.weather === 'rain' ? Math.min(1.85, 0.28 + 0.72 * this.rainIntensity) : 0.0;

    // Snow weather subtly nudges shore skim-ice slightly higher during cold spells without painting snow over warm summer ponds
    const coldWeatherIceBoost = this.weather === 'snow' && env.warmth < 0.45 ? 0.14 : 0;
    this.pondUniforms.uIceCoverage.value = Math.min(0.84, env.pondIceCoverage + coldWeatherIceBoost);
    this.pondUniforms.uIceColor.value.setHex(isNight ? 0x7ea5bf : 0xd3e6ec);
    this.pondUniforms.uWaterExtent.value = computePondEffectiveExtent(
      env.pondWaterExtent,
      this.pondHydrology.waterDelta,
    );

    if (this.pondOverflowUniforms) {
      this.pondOverflowUniforms.uDeepColor.value.copy(this.pondUniforms.uDeepColor.value);
      this.pondOverflowUniforms.uShallowColor.value.copy(this.pondUniforms.uShallowColor.value);
      this.pondOverflowUniforms.uSkyReflectColor.value.copy(this.pondUniforms.uSkyReflectColor.value);
      this.pondOverflowUniforms.uFoamColor.value.copy(this.pondUniforms.uFoamColor.value);
      this.pondOverflowUniforms.uSunColor.value.copy(this.pondUniforms.uSunColor.value);
      this.pondOverflowUniforms.uSunIntensity.value = this.pondUniforms.uSunIntensity.value;
      this.pondOverflowUniforms.uFogColor.value.copy(this.pondUniforms.uFogColor.value);
      this.pondOverflowUniforms.uFogNear.value = this.pondUniforms.uFogNear.value;
      this.pondOverflowUniforms.uFogFar.value = this.pondUniforms.uFogFar.value;
      this.pondOverflowUniforms.uRainIntensity.value = this.pondUniforms.uRainIntensity.value;
    }
  }

  public setTimeOfDay(timeOfDay: TimeOfDay): void {
    this.timeOfDay = timeOfDay;
    this.applyAtmosphere();
    this.audio.updateScene(0, this.buildSoundscapeState(0));
    this.emitHud();
  }

  public setMoonPhase(moonPhase: number): void {
    this.moonPhase = ((moonPhase % 1) + 1) % 1;
    this.applyAtmosphere();
  }

  public setWorldDay(day: number): void {
    const nextDay = Math.max(0, Math.min(MAX_TIMELINE_DAYS, day));
    if (Math.abs(nextDay - this.worldDay) > 20) {
      this.clearFallingApples();
    }
    this.worldDay = nextDay;
    this.updateEcologyVisuals(true);
    this.audio.updateScene(0, this.buildSoundscapeState(0));
    this.emitHud();
  }

  public setTimeSpeed(daysPerSec: number): void {
    this.timeSpeed = Math.max(0, daysPerSec);
  }

  public setSunAngle(elevationDeg: number, azimuthDeg: number): void {
    this.sunElevationDeg = elevationDeg;
    this.sunAzimuthDeg = azimuthDeg;
    this.applyAtmosphere();
  }

  public setGravityMode(mode: GravityMode): void {
    this.gravityMode = mode;
    this.physicsWorld.gravity.set(0, GRAVITY_VALUES[mode], 0);
    // Gently nudge resting props when switching to buoyant breeze gravity
    if (mode === 'breeze') {
      for (const p of this.props) {
        p.body.velocity.y += 1.4 + Math.random() * 1.2;
      }
    }
  }

  public setWeather(weather: WeatherType): void {
    this.weather = weather;
    this.applyAtmosphere();
    this.particles.setWeather(weather);
    this.audio.updateScene(0, this.buildSoundscapeState(0));
    this.emitHud();
  }

  public setCloudCover(cloudCoverPct: number | null): void {
    this.cloudCoverPct =
      typeof cloudCoverPct === 'number' && Number.isFinite(cloudCoverPct)
        ? Math.max(0, Math.min(100, cloudCoverPct))
        : null;
    this.applyAtmosphere();
  }

  public setRainIntensity(intensity: number): void {
    this.rainIntensity = clampPrecipitationIntensity(intensity);
    this.particles.setPrecipitationIntensity(this.rainIntensity, this.snowIntensity);
    if (this.weather === 'rain') {
      this.applyAtmosphere();
    }
    this.audio.updateScene(0, this.buildSoundscapeState(0));
    this.emitHud();
  }

  public setSnowIntensity(intensity: number): void {
    this.snowIntensity = clampPrecipitationIntensity(intensity);
    this.particles.setPrecipitationIntensity(this.rainIntensity, this.snowIntensity);
    if (this.weather === 'snow') {
      this.applyAtmosphere();
    }
    this.audio.updateScene(0, this.buildSoundscapeState(0));
    this.emitHud();
  }

  private setSafeAnimalFollowTargetPos(
    ax: number,
    az: number,
    groundY: number,
    offsetX: number,
    offsetY: number,
    offsetZ: number,
    out: THREE.Vector3,
  ): void {
    const camX = ax + offsetX;
    const camZ = az + offsetZ;
    const camGroundY = groundHeightAt(camX, camZ);
    const safeY = Math.max(groundY + offsetY, camGroundY + 1.05);
    out.set(camX, safeY, camZ);
  }

  private isParallelMultiScreen(): boolean {
    return (
      this.cameraViewMode === 'parallel' &&
      Boolean(this.viewportSlice && this.viewportSlice.screenCount > 1)
    );
  }

  private getSpanAspect(): number {
    if (!this.isParallelMultiScreen() && this.viewportSlice && this.viewportSlice.screenCount > 1) {
      return Math.max(0.2, this.viewportSlice.fullWidth / Math.max(1, this.viewportSlice.fullHeight));
    }
    if (this.viewportSlice) {
      return Math.max(0.2, this.viewportSlice.width / Math.max(1, this.viewportSlice.height));
    }
    const width = Math.max(this.container.clientWidth, 320);
    const height = Math.max(this.container.clientHeight, 320);
    return width / height;
  }

  private computeParallelBasePose() {
    const vpOffset = { x: this.viewpointX, z: this.viewpointZ };
    // Always use canonical 16:9 aspect in parallel mode so every screen—regardless of its
    // individual aspect ratio (16:10 MacBook vs 21:9 ultrawide)—shares identical fov & distance.
    const basePose = computeTopDownCameraPose(
      this.topDownPitchDeg,
      this.topDownYawDeg,
      this.topDownZoom,
      this.terrainPreset,
      this.worldAreaScale,
      16 / 9,
      vpOffset,
      groundHeightAt,
    );

    const slice = this.viewportSlice;
    if (!slice) return basePose;

    const screens =
      slice.allScreens && slice.allScreens.length > 0
        ? slice.allScreens
        : [
            {
              screenKey: slice.screenKey,
              isPrimary: slice.isPrimary,
              offsetX: slice.offsetX,
              offsetY: slice.offsetY,
              width: slice.width,
              height: slice.height,
            },
          ];

    // Compute one shared terrain clearance lift across all screens so low-pitch views never
    // clip hillsides while every monitor stays at the exact same altitude and horizon plane.
    let sharedLiftY = 0;
    for (let i = 0; i < screens.length; i++) {
      const p = computeParallelViewportCameraPose(
        basePose,
        screens[i],
        slice.fullWidth,
        slice.fullHeight,
      );
      const minCamY = groundHeightAt(p.position[0], p.position[2]) + 2.8;
      if (minCamY > p.position[1]) {
        sharedLiftY = Math.max(sharedLiftY, minCamY - p.position[1]);
      }
    }

    if (sharedLiftY > 0.001) {
      return {
        ...basePose,
        position: [
          basePose.position[0],
          basePose.position[1] + sharedLiftY,
          basePose.position[2],
        ] as [number, number, number],
        target: [
          basePose.target[0],
          basePose.target[1] + sharedLiftY,
          basePose.target[2],
        ] as [number, number, number],
      };
    }
    return basePose;
  }

  private computeActiveCameraPose() {
    if (this.isParallelMultiScreen() && this.viewportSlice) {
      const basePose = this.computeParallelBasePose();
      return computeParallelViewportCameraPose(
        basePose,
        this.viewportSlice,
        this.viewportSlice.fullWidth,
        this.viewportSlice.fullHeight,
      );
    }
    const vpOffset = { x: this.viewpointX, z: this.viewpointZ };
    return computeTopDownCameraPose(
      this.topDownPitchDeg,
      this.topDownYawDeg,
      this.topDownZoom,
      this.terrainPreset,
      this.worldAreaScale,
      this.getSpanAspect(),
      vpOffset,
      groundHeightAt,
    );
  }

  private syncParallelPeerCameras(): void {
    const slice = this.viewportSlice;
    if (!this.isParallelMultiScreen() || !slice) {
      this.parallelPeerCameras = [];
      return;
    }

    const screens =
      slice.allScreens && slice.allScreens.length > 0
        ? slice.allScreens
        : [
            {
              screenKey: slice.screenKey,
              isPrimary: slice.isPrimary,
              offsetX: slice.offsetX,
              offsetY: slice.offsetY,
              width: slice.width,
              height: slice.height,
            },
          ];

    const sharedBasePose = this.computeParallelBasePose();
    const peers: Array<{
      screenKey: string;
      camera: THREE.PerspectiveCamera;
      obstacles: DesktopObstacleRect[];
    }> = [];

    for (let i = 0; i < screens.length; i++) {
      const s = screens[i];
      const screenAspect = Math.max(0.2, s.width / Math.max(1, s.height));
      const peerPose = computeParallelViewportCameraPose(
        sharedBasePose,
        s,
        slice.fullWidth,
        slice.fullHeight,
      );
      const existing = this.parallelPeerCameras.find((p) => p.screenKey === s.screenKey);
      const peerCam =
        existing?.camera ??
        new THREE.PerspectiveCamera(peerPose.fov, screenAspect, 0.25, this.camera.far);
      peerCam.fov = peerPose.fov;
      peerCam.aspect = screenAspect;
      peerCam.near = 0.25;
      peerCam.far = this.camera.far;
      peerCam.clearViewOffset();
      peerCam.position.set(...peerPose.position);
      peerCam.lookAt(...peerPose.target);
      peerCam.updateProjectionMatrix();
      peerCam.updateMatrixWorld();

      const rawObs = this.obstaclesByScreen[s.screenKey] ?? [];
      const contentObs = rawObs.filter((obs) => obs.kind !== 'menubar' && obs.kind !== 'dock');
      peers.push({ screenKey: s.screenKey, camera: peerCam, obstacles: contentObs });
    }

    this.parallelPeerCameras = peers;
  }

  private getActiveProjectionCamera(): THREE.PerspectiveCamera {
    if (!this.isParallelMultiScreen() && this.viewportSlice && this.viewportSlice.screenCount > 1) {
      return this.fullSpanCamera;
    }
    return this.camera;
  }

  private syncFullSpanCamera(): void {
    this.fullSpanCamera.position.copy(this.camera.position);
    this.fullSpanCamera.quaternion.copy(this.camera.quaternion);
    this.fullSpanCamera.updateMatrixWorld();
  }

  private updateCameraProjectionAndOffset(): void {
    const width = Math.max(this.container.clientWidth, 320);
    const height = Math.max(this.container.clientHeight, 320);
    const slice = this.viewportSlice;

    if (!this.isParallelMultiScreen() && slice && slice.screenCount > 1) {
      const fullAspect = Math.max(0.2, slice.fullWidth / Math.max(1, slice.fullHeight));
      this.camera.fov = this.currentTopDownFov;
      this.camera.aspect = fullAspect;
      this.camera.setViewOffset(
        slice.fullWidth,
        slice.fullHeight,
        slice.offsetX,
        slice.offsetY,
        slice.width,
        slice.height,
      );
      this.camera.updateProjectionMatrix();

      this.fullSpanCamera.fov = this.currentTopDownFov;
      this.fullSpanCamera.aspect = fullAspect;
      this.fullSpanCamera.clearViewOffset();
      this.fullSpanCamera.updateProjectionMatrix();
    } else {
      const localAspect =
        slice && slice.height > 0 ? Math.max(0.2, slice.width / slice.height) : width / height;
      this.camera.fov = this.currentTopDownFov;
      this.camera.aspect = this.isParallelMultiScreen() ? localAspect : width / height;
      this.camera.clearViewOffset();
      this.camera.updateProjectionMatrix();

      this.fullSpanCamera.fov = this.currentTopDownFov;
      this.fullSpanCamera.aspect = this.camera.aspect;
      this.fullSpanCamera.clearViewOffset();
      this.fullSpanCamera.updateProjectionMatrix();
    }
    this.syncFullSpanCamera();
    this.syncParallelPeerCameras();
  }

  public setEcosystemSyncEmitter(cb?: (snapshot: EcosystemSyncSnapshot) => void): void {
    this.onEcosystemSyncEmit = cb;
  }

  public setViewportSlice(slice: DesktopViewportSlicePayload | null): void {
    this.viewportSlice = slice;
    this.isFollowerViewport = Boolean(slice && slice.screenCount > 1 && !slice.isPrimary);
    if (this.isFollowerViewport) {
      // Only the primary display emits ambient audio to prevent doubled echo across screens
      this.audio.setEnabled(false);
    }

    const pose = this.computeActiveCameraPose();
    this.currentTopDownFov = pose.fov;
    const neededFar = Math.max(this.areaBudget.cameraFar, Math.round(pose.distance * 2.8 + 200));
    this.camera.far = neededFar;
    this.fullSpanCamera.far = neededFar;
    _targetPos.set(...pose.position);
    _targetLook.set(...pose.target);
    this.camera.position.copy(_targetPos);
    this.controls.target.copy(_targetLook);
    this.cameraTransitionActive = false;
    this.controls.update();
    this.updateCameraProjectionAndOffset();
    this.applyAtmosphere();
    this.recomputeWorldFootprintsAndTreeAvoidance(true);
    this.emitHud();
  }

  public exportEcosystemSyncSnapshot(): EcosystemSyncSnapshot {
    return {
      elapsed: this.elapsed,
      worldDay: this.worldDay,
      windPhase: this.windPhase,
      snowDepth: this.snowDepth,
      pondWaterDelta: this.pondHydrology.waterDelta,
      pondOverflow: this.pondHydrology.overflowExtent,
      fox: {
        x: this.foxState.x,
        z: this.foxState.z,
        yaw: this.foxState.yaw,
        activity: this.foxState.activity,
        gaitPhase: this.foxState.gaitPhase,
        targetX: this.foxState.targetX,
        targetZ: this.foxState.targetZ,
      },
      deer: {
        x: this.deerState.x,
        z: this.deerState.z,
        yaw: this.deerState.yaw,
        activity: this.deerState.activity,
        gaitPhase: this.deerState.gaitPhase,
        targetX: this.deerState.targetX,
        targetZ: this.deerState.targetZ,
      },
      rabbits: this.rabbitStates.map((r) => ({
        x: r.x,
        z: r.z,
        yaw: r.yaw,
        activity: r.activity,
        gaitPhase: r.hopPhase,
        targetX: r.targetX,
        targetZ: r.targetZ,
      })),
      sparrows: this.sparrowStates.map((s) => ({
        x: s.x,
        y: s.y,
        z: s.z,
        yaw: s.yaw,
        activity: s.activity,
        gaitPhase: s.wingPhase,
        targetX: s.targetX,
        targetY: s.targetY,
        targetZ: s.targetZ,
        perchId: s.perchId ?? null,
      })),
      owls: this.owlStates.map((o) => ({
        x: o.x,
        y: o.y,
        z: o.z,
        yaw: o.yaw,
        activity: o.activity,
        gaitPhase: o.wingPhase,
        targetX: o.targetX,
        targetY: o.targetY,
        targetZ: o.targetZ,
        perchId: o.perchId ?? null,
      })),
      hedgehogs: this.hedgehogStates.map((h) => ({
        x: h.x,
        z: h.z,
        yaw: h.yaw,
        activity: h.activity,
        gaitPhase: h.gaitPhase,
        targetX: h.targetX,
        targetZ: h.targetZ,
      })),
    };
  }

  public applyEcosystemSyncSnapshot(snapshot: EcosystemSyncSnapshot): void {
    if (!this.isFollowerViewport) return;

    const blend = (cur: number, target: number, snapDist = 2.2): number => {
      if (!Number.isFinite(target)) return cur;
      if (Math.abs(target - cur) > snapDist) return target;
      return cur + (target - cur) * 0.45;
    };
    const blendAngle = (cur: number, target: number): number => {
      if (!Number.isFinite(target)) return cur;
      let diff = target - cur;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      return Math.abs(diff) > 1.2 ? target : cur + diff * 0.45;
    };

    if (Number.isFinite(snapshot.worldDay) && Math.abs(snapshot.worldDay - this.worldDay) > 0.05) {
      this.worldDay = snapshot.worldDay;
      this.updateEcologyVisuals(true);
    }
    if (Number.isFinite(snapshot.elapsed)) {
      this.elapsed = snapshot.elapsed;
    }
    if (Number.isFinite(snapshot.windPhase)) {
      this.windPhase = snapshot.windPhase;
      this.forestWindUniforms.uWindPhase.value = snapshot.windPhase;
    }
    if (Number.isFinite(snapshot.snowDepth)) {
      this.snowDepth = snapshot.snowDepth;
    }
    if (Number.isFinite(snapshot.pondWaterDelta) && Number.isFinite(snapshot.pondOverflow)) {
      this.pondHydrology = {
        ...this.pondHydrology,
        waterDelta: snapshot.pondWaterDelta,
        overflowExtent: snapshot.pondOverflow,
      };
    }

    const syncGround = (
      state: { x: number; z: number; yaw: number; activity: string; targetX?: number; targetZ?: number },
      pose: SyncedAnimalPose,
    ) => {
      const dist = Math.hypot(pose.x - state.x, pose.z - state.z);
      if (dist > 2.2) {
        state.x = pose.x;
        state.z = pose.z;
      } else {
        state.x = blend(state.x, pose.x);
        state.z = blend(state.z, pose.z);
      }
      state.yaw = blendAngle(state.yaw, pose.yaw);
      state.activity = pose.activity;
      if (typeof pose.targetX === 'number' && Number.isFinite(pose.targetX)) {
        state.targetX = pose.targetX;
      }
      if (typeof pose.targetZ === 'number' && Number.isFinite(pose.targetZ)) {
        state.targetZ = pose.targetZ;
      }
    };

    syncGround(this.foxState, snapshot.fox);
    this.foxState.gaitPhase = snapshot.fox.gaitPhase;

    syncGround(this.deerState, snapshot.deer);
    this.deerState.gaitPhase = snapshot.deer.gaitPhase;

    for (let i = 0; i < Math.min(this.rabbitStates.length, snapshot.rabbits.length); i++) {
      syncGround(this.rabbitStates[i], snapshot.rabbits[i]);
      this.rabbitStates[i].hopPhase = snapshot.rabbits[i].gaitPhase;
    }

    for (let i = 0; i < Math.min(this.sparrowStates.length, snapshot.sparrows.length); i++) {
      const st = this.sparrowStates[i];
      const sp = snapshot.sparrows[i];
      syncGround(st, sp);
      if (typeof sp.y === 'number' && Number.isFinite(sp.y)) {
        st.y = blend(st.y, sp.y, 1.8);
      }
      if (typeof sp.targetY === 'number' && Number.isFinite(sp.targetY)) {
        st.targetY = sp.targetY;
      }
      st.wingPhase = sp.gaitPhase;
      st.perchId = sp.perchId ?? undefined;
    }

    for (let i = 0; i < Math.min(this.owlStates.length, snapshot.owls.length); i++) {
      const st = this.owlStates[i];
      const op = snapshot.owls[i];
      syncGround(st, op);
      if (typeof op.y === 'number' && Number.isFinite(op.y)) {
        st.y = blend(st.y, op.y, 1.8);
      }
      if (typeof op.targetY === 'number' && Number.isFinite(op.targetY)) {
        st.targetY = op.targetY;
      }
      st.wingPhase = op.gaitPhase;
      st.perchId = op.perchId ?? undefined;
    }

    for (let i = 0; i < Math.min(this.hedgehogStates.length, snapshot.hedgehogs.length); i++) {
      syncGround(this.hedgehogStates[i], snapshot.hedgehogs[i]);
      this.hedgehogStates[i].gaitPhase = snapshot.hedgehogs[i].gaitPhase;
    }
  }

  public setTopDownCameraAngle(
    pitchDeg: number,
    yawDeg: number,
    zoom: number,
    immediate = false,
    viewMode?: CameraViewMode,
    viewpointX?: number,
    viewpointZ?: number,
  ): void {
    const clamped = clampTopDownCameraParams(pitchDeg, yawDeg, zoom);
    this.topDownPitchDeg = clamped.pitchDeg;
    this.topDownYawDeg = clamped.yawDeg;
    this.topDownZoom = clamped.zoom;
    if (viewMode === 'parallel' || viewMode === 'single') {
      this.cameraViewMode = viewMode;
    }
    if (typeof viewpointX === 'number' || typeof viewpointZ === 'number') {
      const vp = clampViewpointOffset(
        viewpointX ?? this.viewpointX,
        viewpointZ ?? this.viewpointZ,
      );
      this.viewpointX = vp.x;
      this.viewpointZ = vp.z;
    }
    this.animalFollowTarget = null;
    this.cameraPreset = 'overlook';

    const pose = this.computeActiveCameraPose();
    this.currentTopDownFov = pose.fov;
    const neededFar = Math.max(this.areaBudget.cameraFar, Math.round(pose.distance * 2.8 + 200));
    this.camera.far = neededFar;
    this.fullSpanCamera.far = neededFar;
    this.updateCameraProjectionAndOffset();
    _targetPos.set(...pose.position);
    _targetLook.set(...pose.target);

    if (immediate) {
      this.camera.position.copy(_targetPos);
      this.controls.target.copy(_targetLook);
      this.cameraTransitionActive = false;
      this.controls.update();
      this.syncFullSpanCamera();
      this.syncParallelPeerCameras();
      if (this.particles) {
        this.particles.setWeatherVolume(
          computeWeatherVolumeFromCamera(
            this.camera,
            this.controls.target,
            groundHeightAt(this.controls.target.x, this.controls.target.z),
          ),
        );
      }
      this.applyAtmosphere();
      this.recomputeWorldFootprintsAndTreeAvoidance(true);
    } else {
      this.cameraTransitionActive = true;
    }
    this.emitHud();
  }

  public setCameraPreset(presetId: CameraPresetId): void {
    this.cameraPreset = presetId;
    if (presetId === 'fox') {
      const fx = this.foxState.x;
      const fz = this.foxState.z;
      const fy = groundHeightAt(fx, fz);
      _targetLook.set(fx, fy + 0.44, fz);
      this.setSafeAnimalFollowTargetPos(fx, fz, fy, 1.95, 1.48, 2.95, _targetPos);
      this.animalFollowTarget = 'fox';
      this.cameraTransitionActive = true;
      this.emitHud();
      return;
    }
    if (presetId === 'deer') {
      const dx = this.deerState.x;
      const dz = this.deerState.z;
      const dy = groundHeightAt(dx, dz);
      _targetLook.set(dx, dy + 0.88, dz);
      this.setSafeAnimalFollowTargetPos(dx, dz, dy, -2.65, 1.88, 3.95, _targetPos);
      this.animalFollowTarget = 'deer';
      this.cameraTransitionActive = true;
      this.emitHud();
      return;
    }
    if (presetId === 'rabbit' && this.rabbitStates.length > 0) {
      const r0 = this.rabbitStates[0];
      const ry = groundHeightAt(r0.x, r0.z);
      _targetLook.set(r0.x, ry + 0.28, r0.z);
      this.setSafeAnimalFollowTargetPos(r0.x, r0.z, ry, 1.45, 1.25, 2.95, _targetPos);
      this.animalFollowTarget = 'rabbit';
      this.cameraTransitionActive = true;
      this.emitHud();
      return;
    }
    if (presetId === 'sparrow' && this.sparrowStates.length > 0) {
      const s0 = this.sparrowStates[0];
      _targetLook.set(s0.x, s0.y + 0.22, s0.z);
      this.setSafeAnimalFollowTargetPos(s0.x, s0.z, s0.y, 1.15, 0.88, 2.05, _targetPos);
      this.animalFollowTarget = 'sparrow';
      this.cameraTransitionActive = true;
      this.emitHud();
      return;
    }
    if (presetId === 'owl' && this.owlStates.length > 0) {
      const o0 = this.owlStates[0];
      _targetLook.set(o0.x, o0.y + 0.28, o0.z);
      this.setSafeAnimalFollowTargetPos(o0.x, o0.z, o0.y, 1.12, 0.36, 2.25, _targetPos);
      this.animalFollowTarget = 'owl';
      this.cameraTransitionActive = true;
      this.emitHud();
      return;
    }
    if (presetId === 'hedgehog' && this.hedgehogStates.length > 0) {
      const h0 = this.hedgehogStates[0];
      const hy = groundHeightAt(h0.x, h0.z);
      _targetLook.set(h0.x, hy + 0.22, h0.z);
      this.setSafeAnimalFollowTargetPos(h0.x, h0.z, hy, 1.25, 0.96, 2.35, _targetPos);
      this.animalFollowTarget = 'hedgehog';
      this.cameraTransitionActive = true;
      this.emitHud();
      return;
    }
    this.animalFollowTarget = null;
    const preset = getCameraPresetForTerrain(presetId, this.terrainPreset, this.worldAreaScale);
    _targetPos.set(...preset.position);
    _targetLook.set(...preset.target);
    this.cameraTransitionActive = true;
    this.emitHud();
  }

  private buildSoundscapeState(activeGustStrength: number) {
    const camX = this.camera.position.x;
    const camZ = this.camera.position.z;
    const camGroundY = groundHeightAt(camX, camZ);
    const liveEnv = computeSeasonalEnvironment(this.worldDay);
    return {
      weather: this.weather,
      timeOfDay: this.timeOfDay,
      windStrength: this.smoothWindStrength,
      rainIntensity: this.rainIntensity,
      snowIntensity: this.snowIntensity,
      snowDepth: this.snowDepth,
      pondIceCoverage: this.currentPondIceCoverage,
      seasonalWarmth: liveEnv.warmth,
      cameraAltitude: Math.max(0, this.camera.position.y - camGroundY),
      pondDistance: Math.hypot(camX - POND_CENTER.x, camZ - POND_CENTER.z),
      activeGustStrength,
    };
  }

  public setAudioEnabled(enabled: boolean): void {
    if (this.isFollowerViewport) {
      this.audio.setEnabled(false);
      this.emitHud();
      return;
    }
    this.audio.updateScene(0, this.buildSoundscapeState(0));
    this.audio.setEnabled(enabled);
    this.emitHud();
  }

  public setAudioVolume(volume: number): void {
    this.audio.setVolume(volume);
  }

  private raycastInteractables(clientX: number, clientY: number): THREE.Intersection | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.interactables, false);
    return hits.length > 0 ? hits[0] : null;
  }

  private handleDoubleClick(e: MouseEvent): void {
    if (this.windSweepEnabled) return;
    const hit = this.raycastInteractables(e.clientX, e.clientY);
    if (!hit) return;

    const pt = hit.point;
    const groundY = groundHeightAt(pt.x, pt.z);
    // Glide camera & orbit focus smoothly to the double-clicked region while keeping current viewing direction
    const offsetX = this.camera.position.x - this.controls.target.x;
    const offsetY = this.camera.position.y - this.controls.target.y;
    const offsetZ = this.camera.position.z - this.controls.target.z;
    const currentDist = Math.hypot(offsetX, offsetY, offsetZ) || 26;
    const desiredDist = THREE.MathUtils.clamp(currentDist, 16, 38);
    const scale = desiredDist / currentDist;

    const rawTargetX = pt.x;
    const rawTargetY = groundY + 1.2;
    const rawTargetZ = pt.z;
    const rawCamX = rawTargetX + offsetX * scale;
    const rawCamY = Math.max(rawTargetY + 6.5, rawTargetY + offsetY * scale);
    const rawCamZ = rawTargetZ + offsetZ * scale;

    const exploreMargin = Math.round(34 + (this.areaBudget.linearScale - 1.0) * 26);
    const clamped = clampCameraExplorePose(
      rawTargetX,
      rawTargetY,
      rawTargetZ,
      rawCamX,
      rawCamY,
      rawCamZ,
      WORLD_BOUNDS,
      groundHeightAt,
      exploreMargin,
    );

    this.animalFollowTarget = null;
    _targetLook.set(clamped.targetX, clamped.targetY, clamped.targetZ);
    _targetPos.set(clamped.camX, clamped.camY, clamped.camZ);
    this.cameraTransitionActive = true;
    this.particles.triggerRipple(clamped.targetX, clamped.targetZ, 0xf2f0d4, 2.4);
  }

  private handleKeyDown(e: KeyboardEvent): void {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (
      e.code === 'KeyW' ||
      e.code === 'KeyA' ||
      e.code === 'KeyS' ||
      e.code === 'KeyD' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight'
    ) {
      this.pressedNavKeys.add(e.code);
      this.cameraTransitionActive = false;
      this.animalFollowTarget = null;
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.pressedNavKeys.delete(e.code);
  }

  private handlePointerDown(e: PointerEvent): void {
    if (e.button !== 0) return;
    this.pointerDownPos = { x: e.clientX, y: e.clientY };

    if (this.windSweepEnabled) {
      const hit = this.raycastInteractables(e.clientX, e.clientY);
      if (hit) {
        this.isDraggingWind = true;
        this.controls.enabled = false;
        this.lastWindDragPoint = hit.point.clone();
        this.lastWindDragTime = performance.now();
      }
    }
  }

  private handlePointerMove(e: PointerEvent): void {
    if (!this.isDraggingWind || !this.windSweepEnabled) return;
    const now = performance.now();
    if (now - this.lastWindDragTime < 140) return;

    const hit = this.raycastInteractables(e.clientX, e.clientY);
    if (hit && this.lastWindDragPoint) {
      const dx = hit.point.x - this.lastWindDragPoint.x;
      const dz = hit.point.z - this.lastWindDragPoint.z;
      if (Math.hypot(dx, dz) > 0.65) {
        this.triggerWindGustAt(
          { x: hit.point.x, y: hit.point.y + 0.6, z: hit.point.z },
          dx,
          dz,
        );
        this.lastWindDragPoint.copy(hit.point);
        this.lastWindDragTime = now;
      }
    }
  }

  private handlePointerUp(e: PointerEvent): void {
    if (this.isDraggingWind) {
      this.isDraggingWind = false;
      this.controls.enabled = true;
      this.lastWindDragPoint = null;
    }

    if (e.button !== 0) return;
    const dragDist = Math.hypot(
      e.clientX - this.pointerDownPos.x,
      e.clientY - this.pointerDownPos.y,
    );
    // Distinguish clean click/tap from camera orbit drag
    if (dragDist > 8) return;

    const hit = this.raycastInteractables(e.clientX, e.clientY);
    if (!hit) return;

    const pt = hit.point;
    const currentPondExtent = this.pondUniforms ? this.pondUniforms.uWaterExtent.value : 1.0;
    if (hit.object.userData?.isFox) {
      this.foxState = triggerFoxInterest(
        this.foxState,
        this.foxState.x,
        this.foxState.z,
        true,
        currentPondExtent,
        this.animalObstacles,
      );
      const fy = groundHeightAt(this.foxState.x, this.foxState.z);
      this.particles.emitImpactBurst(this.foxState.x, fy + 0.85, this.foxState.z, 12, 2.2, 0xffe4a3);
      this.particles.triggerRipple(this.foxState.x, this.foxState.z, 0xfae6b8, 2.2);
      this.emitHud();
      return;
    }

    if (hit.object.userData?.animalKind === 'deer') {
      this.deerState = triggerDeerInterest(
        this.deerState,
        this.deerState.x,
        this.deerState.z,
        true,
        currentPondExtent,
        this.animalObstacles,
      );
      const dy = groundHeightAt(this.deerState.x, this.deerState.z);
      this.particles.emitImpactBurst(this.deerState.x, dy + 1.15, this.deerState.z, 14, 2.4, 0xffe8ad);
      this.particles.triggerRipple(this.deerState.x, this.deerState.z, 0xf8eab8, 2.6);
      this.emitHud();
      return;
    }

    if (hit.object.userData?.animalKind === 'rabbit') {
      const idx = typeof hit.object.userData.rabbitIndex === 'number' ? hit.object.userData.rabbitIndex : 0;
      const targetRabbit = this.rabbitStates[idx];
      if (targetRabbit) {
        this.rabbitStates[idx] = triggerRabbitInterest(
          targetRabbit,
          targetRabbit.x,
          targetRabbit.z,
          true,
          currentPondExtent,
          this.animalObstacles,
        );
        const ry = groundHeightAt(targetRabbit.x, targetRabbit.z);
        this.particles.emitImpactBurst(targetRabbit.x, ry + 0.45, targetRabbit.z, 10, 1.9, 0xfff2e6);
        this.particles.triggerRipple(targetRabbit.x, targetRabbit.z, 0xfaf3e4, 1.7);
        this.emitHud();
        return;
      }
    }

    if (hit.object.userData?.animalKind === 'sparrow') {
      const idx = typeof hit.object.userData.sparrowIndex === 'number' ? hit.object.userData.sparrowIndex : 0;
      const targetSparrow = this.sparrowStates[idx];
      if (targetSparrow) {
        this.sparrowStates[idx] = triggerSparrowInterest(
          targetSparrow,
          targetSparrow.x,
          targetSparrow.z,
          true,
          currentPondExtent,
          this.animalObstacles,
        );
        this.particles.emitImpactBurst(
          targetSparrow.x,
          targetSparrow.y + 0.3,
          targetSparrow.z,
          10,
          2.0,
          0xfae4b8,
        );
        this.particles.triggerRipple(targetSparrow.x, targetSparrow.z, 0xf6e6be, 1.5);
        this.audio.playSparrowChirp(0.95 + idx * 0.05);
        this.emitHud();
        return;
      }
    }

    if (hit.object.userData?.animalKind === 'owl') {
      const idx = typeof hit.object.userData.owlIndex === 'number' ? hit.object.userData.owlIndex : 0;
      const targetOwl = this.owlStates[idx];
      if (targetOwl) {
        this.owlStates[idx] = triggerOwlInterest(
          targetOwl,
          targetOwl.x,
          targetOwl.z,
          true,
          this.owlPerches,
        );
        this.particles.emitImpactBurst(
          targetOwl.x,
          targetOwl.y + 0.45,
          targetOwl.z,
          12,
          2.1,
          0xf8dc8d,
        );
        this.emitHud();
        return;
      }
    }

    if (hit.object.userData?.animalKind === 'hedgehog') {
      const idx =
        typeof hit.object.userData.hedgehogIndex === 'number'
          ? hit.object.userData.hedgehogIndex
          : 0;
      const targetHedgehog = this.hedgehogStates[idx];
      if (targetHedgehog) {
        this.hedgehogStates[idx] = triggerHedgehogInterest(
          targetHedgehog,
          targetHedgehog.x,
          targetHedgehog.z,
          true,
          currentPondExtent,
          this.animalObstacles,
        );
        const hy = groundHeightAt(targetHedgehog.x, targetHedgehog.z);
        this.particles.emitImpactBurst(
          targetHedgehog.x,
          hy + 0.35,
          targetHedgehog.z,
          10,
          1.8,
          0xe9d4b0,
        );
        this.particles.triggerRipple(targetHedgehog.x, targetHedgehog.z, 0xe8d5b3, 1.6);
        this.emitHud();
        return;
      }
    }

    const dir = windDirectionVector(this.windDirectionDeg);
    this.triggerWindGustAt({ x: pt.x, y: pt.y + 0.6, z: pt.z }, dir.x, dir.z);

    // Nearby (or actively followed) awake woodland animals perk up & travel curiously toward clicked valley spots
    if (
      this.animalFollowTarget === 'fox' ||
      Math.hypot(pt.x - this.foxState.x, pt.z - this.foxState.z) < 18
    ) {
      this.foxState = triggerFoxInterest(
        this.foxState,
        pt.x,
        pt.z,
        false,
        currentPondExtent,
        this.animalObstacles,
      );
    }
    if (
      this.animalFollowTarget === 'deer' ||
      Math.hypot(pt.x - this.deerState.x, pt.z - this.deerState.z) < 20
    ) {
      this.deerState = triggerDeerInterest(
        this.deerState,
        pt.x,
        pt.z,
        false,
        currentPondExtent,
        this.animalObstacles,
      );
    }
    for (let i = 0; i < this.rabbitStates.length; i++) {
      const r = this.rabbitStates[i];
      if (
        this.animalFollowTarget === 'rabbit' ||
        Math.hypot(pt.x - r.x, pt.z - r.z) < 15
      ) {
        this.rabbitStates[i] = triggerRabbitInterest(
          r,
          pt.x,
          pt.z,
          false,
          currentPondExtent,
          this.animalObstacles,
        );
      }
    }
    for (let i = 0; i < this.sparrowStates.length; i++) {
      const sp = this.sparrowStates[i];
      if (
        (this.animalFollowTarget === 'sparrow' && i === 0) ||
        Math.hypot(pt.x - sp.x, pt.z - sp.z) < 14
      ) {
        this.sparrowStates[i] = triggerSparrowInterest(
          sp,
          pt.x + (i - 1.5) * 0.55,
          pt.z + (i % 2 === 0 ? 0.35 : -0.35),
          false,
          currentPondExtent,
          this.animalObstacles,
        );
      }
    }
    for (let i = 0; i < this.owlStates.length; i++) {
      const ow = this.owlStates[i];
      if (
        (this.animalFollowTarget === 'owl' && i === 0) ||
        Math.hypot(pt.x - ow.x, pt.z - ow.z) < 18
      ) {
        this.owlStates[i] = triggerOwlInterest(ow, pt.x, pt.z, false, this.owlPerches);
      }
    }
    for (let i = 0; i < this.hedgehogStates.length; i++) {
      const hh = this.hedgehogStates[i];
      if (
        (this.animalFollowTarget === 'hedgehog' && i === 0) ||
        Math.hypot(pt.x - hh.x, pt.z - hh.z) < 14
      ) {
        this.hedgehogStates[i] = triggerHedgehogInterest(
          hh,
          pt.x,
          pt.z,
          false,
          currentPondExtent,
          this.animalObstacles,
        );
      }
    }
  }

  public setDesktopAvoidance(
    obstacles: ReadonlyArray<DesktopObstacleRect>,
    enabled: boolean,
    globalObstacles?: ReadonlyArray<DesktopObstacleRect>,
    obstaclesByScreen?: Record<string, DesktopObstacleRect[]>,
  ): DesktopAvoidanceLayout {
    const layout = computeDesktopAvoidanceLayout(obstacles, enabled);
    this.desktopObstacles = layout.obstacles;
    this.desktopContentObstacles = layout.obstacles.filter(
      (obs) => obs.kind !== 'menubar' && obs.kind !== 'dock',
    );
    if (obstaclesByScreen) {
      this.obstaclesByScreen = obstaclesByScreen;
    }
    const isMultiScreen = Boolean(this.viewportSlice && this.viewportSlice.screenCount > 1);
    const sourceGlobal =
      isMultiScreen && globalObstacles && globalObstacles.length > 0
        ? globalObstacles
        : this.desktopContentObstacles;
    this.globalContentObstacles = sourceGlobal.filter(
      (obs) => obs.kind !== 'menubar' && obs.kind !== 'dock',
    );
    this.desktopAvoidanceEnabled = layout.enabled;
    // Top-down wallpaper fills the entire desktop span seamlessly;
    // trees and woodland animals actively clear space beneath desktop icons in world/screen space.
    this.updateCameraProjectionAndOffset();
    this.recomputeWorldFootprintsAndTreeAvoidance(true);
    if (
      this.desktopAvoidanceEnabled &&
      (this.globalContentObstacles.length > 0 || Object.keys(this.obstaclesByScreen).length > 0)
    ) {
      this.animalAvoidanceTimer = 0.65;
    }
    this.emitHud();
    return layout;
  }

  private getCameraFootprintSignature(): string {
    const cam = this.getActiveProjectionCamera();
    const p = cam.position;
    const t = this.controls.target;
    return (
      `${this.cameraViewMode}:${Math.round(this.viewpointX * 10)}:${Math.round(this.viewpointZ * 10)}|` +
      `${Math.round(p.x * 10)}:${Math.round(p.y * 10)}:${Math.round(p.z * 10)}|` +
      `${Math.round(t.x * 10)}:${Math.round(t.y * 10)}:${Math.round(t.z * 10)}|` +
      `${Math.round(cam.fov * 10)}:${Math.round(cam.aspect * 1000)}`
    );
  }

  private projectWorldToUvWithCamera(
    x: number,
    y: number,
    z: number,
    cam: THREE.PerspectiveCamera,
  ): { u: number; v: number; inFront: boolean } {
    this.projScratch.set(x, y, z).project(cam);
    const inFront =
      Number.isFinite(this.projScratch.x) &&
      Number.isFinite(this.projScratch.y) &&
      Number.isFinite(this.projScratch.z) &&
      this.projScratch.z >= -1 &&
      this.projScratch.z <= 1;
    const { u, v } = ndcToScreenUv(this.projScratch.x, this.projScratch.y);
    return { u, v, inFront };
  }

  private projectScreenUvToGroundWithCamera(
    screenU: number,
    screenV: number,
    cam: THREE.PerspectiveCamera,
  ): { x: number; z: number } | null {
    const ndcX = screenU * 2 - 1;
    const ndcY = 1 - screenV * 2;
    this.avoidRayNdc.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.avoidRayNdc, cam);
    const { origin, direction } = this.raycaster.ray;
    if (!Number.isFinite(direction.y) || direction.y >= -0.015) {
      return null;
    }

    const refY = this.controls.target.y;
    const maxRayDist = Math.max(1200, this.areaBudget.cameraFar * 0.65);
    let t = (refY - origin.y) / direction.y;
    if (!Number.isFinite(t) || t <= 0.5 || t > maxRayDist) {
      return null;
    }

    // Two lightweight terrain-height refinement passes so hill slopes project accurately
    let hitX = origin.x + direction.x * t;
    let hitZ = origin.z + direction.z * t;
    for (let iter = 0; iter < 2; iter++) {
      const gy = groundHeightAt(hitX, hitZ);
      const nextT = (gy - origin.y) / direction.y;
      if (!Number.isFinite(nextT) || nextT <= 0.5 || nextT > maxRayDist) break;
      t = nextT;
      hitX = origin.x + direction.x * t;
      hitZ = origin.z + direction.z * t;
    }

    if (
      hitX < WORLD_BOUNDS.minX - 18 ||
      hitX > WORLD_BOUNDS.maxX + 18 ||
      hitZ < WORLD_BOUNDS.minZ - 18 ||
      hitZ > WORLD_BOUNDS.maxZ + 18
    ) {
      return null;
    }

    return { x: hitX, z: hitZ };
  }

  private recomputeWorldFootprintsAndTreeAvoidance(force = false): void {
    this.syncFullSpanCamera();
    this.syncParallelPeerCameras();
    this.camera.updateMatrixWorld();
    const sig = this.getCameraFootprintSignature();
    if (!force && sig === this.lastFootprintCamSignature) {
      return;
    }
    this.lastFootprintCamSignature = sig;

    const useParallelPeers = this.isParallelMultiScreen() && this.parallelPeerCameras.length > 1;
    const activeObstacles =
      !this.isParallelMultiScreen() && this.viewportSlice && this.viewportSlice.screenCount > 1
        ? this.globalContentObstacles
        : this.desktopContentObstacles;

    const hasAnyObstacles = useParallelPeers
      ? this.parallelPeerCameras.some((peer) => peer.obstacles.length > 0)
      : activeObstacles.length > 0;

    if (!this.desktopAvoidanceEnabled || !hasAnyObstacles) {
      this.worldObstacleFootprints = [];
      this.resetAllTreeAvoidanceTargets();
      this.refreshVisibleBirdPerches();
      this.rebuildAnimalObstacles();
      return;
    }

    if (useParallelPeers) {
      const combinedFootprints: WorldObstacleFootprint[] = [];
      for (const peer of this.parallelPeerCameras) {
        if (peer.obstacles.length === 0) continue;
        const fps = projectDesktopObstaclesToWorldFootprints(
          peer.obstacles,
          (u, v) => this.projectScreenUvToGroundWithCamera(u, v, peer.camera),
          { includeDock: false, maxHalfExtent: 15.5, minHalfExtent: 0.9 },
        );
        combinedFootprints.push(...fps);
      }
      this.worldObstacleFootprints = combinedFootprints;
    } else {
      const cam = this.getActiveProjectionCamera();
      this.worldObstacleFootprints = projectDesktopObstaclesToWorldFootprints(
        activeObstacles,
        (u, v) => this.projectScreenUvToGroundWithCamera(u, v, cam),
        { includeDock: false, maxHalfExtent: 15.5, minHalfExtent: 0.9 },
      );
    }

    const isBlockedGround = (x: number, z: number) =>
      isNearPond(x, z, 1.55) ||
      x < WORLD_BOUNDS.minX + 6 ||
      x > WORLD_BOUNDS.maxX - 6 ||
      z < WORLD_BOUNDS.minZ + 6 ||
      z > WORLD_BOUNDS.maxZ - 6;

    const evalTreeAvoidance = (
      baseX: number,
      baseY: number,
      baseZ: number,
      treeHeight: number,
      canopyRadius: number,
    ) => {
      // In parallel multi-viewpoint mode, each display runs its own WebView/camera and should
      // ONLY clear trees beneath obstacles on THAT display. Applying a peer display's widgets/icons
      // onto this display would carve unexplained bald spots onto empty areas of this screen.
      const treeObstacles = useParallelPeers ? this.desktopContentObstacles : activeObstacles;
      if (treeObstacles.length === 0) {
        return {
          offsetX: 0,
          offsetZ: 0,
          scaleFactor: 1,
          affected: false,
          hidden: false,
        };
      }

      const cam = useParallelPeers ? this.camera : this.getActiveProjectionCamera();
      return computeScreenSpaceTreeAvoidance({
        baseX,
        baseY,
        baseZ,
        treeHeight,
        canopyRadius,
        obstacles: treeObstacles,
        projectWorldToUv: (x, y, z) => this.projectWorldToUvWithCamera(x, y, z, cam),
        unprojectUvToGround: (u, v) => this.projectScreenUvToGroundWithCamera(u, v, cam),
        groundHeightAt,
        isBlockedGround,
      });
    };

    let affectedCount = 0;
    let hiddenCount = 0;

    const applyToBatch = <T extends DispersalCache>(
      items: T[],
      getDims: (item: T) => { treeHeight: number; canopyRadius: number },
    ) => {
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const { treeHeight, canopyRadius } = getDims(item);
        const res = evalTreeAvoidance(
          item.curX,
          groundHeightAt(item.curX, item.curZ),
          item.curZ,
          treeHeight,
          canopyRadius,
        );
        item.targetAvoidOffsetX = res.offsetX;
        item.targetAvoidOffsetZ = res.offsetZ;
        item.targetAvoidScale = res.scaleFactor;
        if (res.affected) affectedCount++;
        if (res.hidden) hiddenCount++;
      }
    };

    for (const batch of this.evergreenBushBatches) {
      applyToBatch(batch.items, (it) => ({
        treeHeight: Math.max(1.2, it.placement.scaleY * 1.45),
        canopyRadius: Math.max(0.55, Math.max(it.placement.scaleX, it.placement.scaleZ) * 0.45),
      }));
    }
    for (const batch of this.deciduousWoodlandBatches) {
      applyToBatch(batch.items, (it) => ({
        treeHeight: Math.max(2.6, it.placement.scaleY * 2.2),
        canopyRadius: Math.max(0.75, Math.max(it.placement.scaleX, it.placement.scaleZ) * 0.52),
      }));
    }
    for (const batch of this.cypressBatches) {
      applyToBatch(batch.items, (it) => ({
        treeHeight: Math.max(3.5, it.placement.height * 1.02),
        canopyRadius: Math.max(0.65, it.placement.radius * 0.95),
      }));
    }
    for (const batch of this.smallEvergreenBatches) {
      applyToBatch(batch.items, (it) => ({
        treeHeight: Math.max(2.8, it.placement.scale * 3.4),
        canopyRadius: Math.max(0.75, it.placement.scale * 0.95),
      }));
    }
    for (const batch of this.smallDeciduousBatches) {
      applyToBatch(batch.items, (it) => ({
        treeHeight: Math.max(2.8, it.placement.scale * 3.4),
        canopyRadius: Math.max(0.75, it.placement.scale * 0.95),
      }));
    }
    for (const batch of this.appleTreeBatches) {
      applyToBatch(batch.items, (it) => ({
        treeHeight: Math.max(3.4, it.placement.scale * 4.1),
        canopyRadius: Math.max(0.95, it.placement.scale * 1.2),
      }));
    }
    for (const batch of this.willowTreeBatches) {
      applyToBatch(batch.items, (it) => ({
        treeHeight: Math.max(3.8, it.placement.scale * 4.5),
        canopyRadius: Math.max(1.05, it.placement.scale * 1.3),
      }));
    }
    for (const batch of this.sakuraTreeBatches) {
      applyToBatch(batch.items, (it) => ({
        treeHeight: Math.max(3.4, it.placement.scale * 4.1),
        canopyRadius: Math.max(0.95, it.placement.scale * 1.2),
      }));
    }

    const loneRes = evalTreeAvoidance(
      HERO_LANDMARKS.loneTree.x,
      groundHeightAt(HERO_LANDMARKS.loneTree.x, HERO_LANDMARKS.loneTree.z),
      HERO_LANDMARKS.loneTree.z,
      6.2,
      1.85,
    );
    this.loneTreeAvoid.targetOffsetX = loneRes.offsetX;
    this.loneTreeAvoid.targetOffsetZ = loneRes.offsetZ;
    this.loneTreeAvoid.targetScale = loneRes.scaleFactor;
    if (loneRes.affected) affectedCount++;
    if (loneRes.hidden) hiddenCount++;

    this.avoidedTreeCount = affectedCount;
    this.hiddenTreeCount = hiddenCount;
    this.treeAvoidanceAnimating = true;
    this.treeAvoidanceSyncAccum = 0.032;
    this.refreshVisibleBirdPerches();
    this.rebuildAnimalObstacles();
  }

  private resetAllTreeAvoidanceTargets(): void {
    const resetItems = (items: DispersalCache[]) => {
      for (let i = 0; i < items.length; i++) {
        items[i].targetAvoidOffsetX = 0;
        items[i].targetAvoidOffsetZ = 0;
        items[i].targetAvoidScale = 1;
      }
    };
    for (const batch of this.evergreenBushBatches) resetItems(batch.items);
    for (const batch of this.deciduousWoodlandBatches) resetItems(batch.items);
    for (const batch of this.cypressBatches) resetItems(batch.items);
    for (const batch of this.smallEvergreenBatches) resetItems(batch.items);
    for (const batch of this.smallDeciduousBatches) resetItems(batch.items);
    for (const batch of this.appleTreeBatches) resetItems(batch.items);
    for (const batch of this.willowTreeBatches) resetItems(batch.items);
    for (const batch of this.sakuraTreeBatches) resetItems(batch.items);
    this.loneTreeAvoid.targetOffsetX = 0;
    this.loneTreeAvoid.targetOffsetZ = 0;
    this.loneTreeAvoid.targetScale = 1;
    this.avoidedTreeCount = 0;
    this.hiddenTreeCount = 0;
    this.treeAvoidanceAnimating = true;
  }

  private stepTreeAvoidanceAnimation(dt: number): void {
    if (!this.treeAvoidanceAnimating) return;

    const lambda = 6.5;
    let maxDiff = 0;

    const dampItems = (items: DispersalCache[]) => {
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const nextOx = THREE.MathUtils.damp(it.avoidOffsetX, it.targetAvoidOffsetX, lambda, dt);
        const nextOz = THREE.MathUtils.damp(it.avoidOffsetZ, it.targetAvoidOffsetZ, lambda, dt);
        const nextSc = THREE.MathUtils.damp(it.avoidScale, it.targetAvoidScale, lambda, dt);
        const diff =
          Math.abs(nextOx - it.targetAvoidOffsetX) +
          Math.abs(nextOz - it.targetAvoidOffsetZ) +
          Math.abs(nextSc - it.targetAvoidScale);
        if (diff > maxDiff) maxDiff = diff;
        if (diff < 0.0025) {
          it.avoidOffsetX = it.targetAvoidOffsetX;
          it.avoidOffsetZ = it.targetAvoidOffsetZ;
          it.avoidScale = it.targetAvoidScale;
        } else {
          it.avoidOffsetX = nextOx;
          it.avoidOffsetZ = nextOz;
          it.avoidScale = nextSc;
        }
      }
    };

    for (const batch of this.evergreenBushBatches) dampItems(batch.items);
    for (const batch of this.deciduousWoodlandBatches) dampItems(batch.items);
    for (const batch of this.cypressBatches) dampItems(batch.items);
    for (const batch of this.smallEvergreenBatches) dampItems(batch.items);
    for (const batch of this.smallDeciduousBatches) dampItems(batch.items);
    for (const batch of this.appleTreeBatches) dampItems(batch.items);
    for (const batch of this.willowTreeBatches) dampItems(batch.items);
    for (const batch of this.sakuraTreeBatches) dampItems(batch.items);

    const la = this.loneTreeAvoid;
    const nextLox = THREE.MathUtils.damp(la.offsetX, la.targetOffsetX, lambda, dt);
    const nextLoz = THREE.MathUtils.damp(la.offsetZ, la.targetOffsetZ, lambda, dt);
    const nextLsc = THREE.MathUtils.damp(la.scale, la.targetScale, lambda, dt);
    const loneDiff =
      Math.abs(nextLox - la.targetOffsetX) +
      Math.abs(nextLoz - la.targetOffsetZ) +
      Math.abs(nextLsc - la.targetScale);
    if (loneDiff > maxDiff) maxDiff = loneDiff;
    if (loneDiff < 0.0025) {
      la.offsetX = la.targetOffsetX;
      la.offsetZ = la.targetOffsetZ;
      la.scale = la.targetScale;
    } else {
      la.offsetX = nextLox;
      la.offsetZ = nextLoz;
      la.scale = nextLsc;
    }

    const settled = maxDiff < 0.0025;
    this.treeAvoidanceSyncAccum += dt;
    if (settled || this.treeAvoidanceSyncAccum >= 0.032) {
      this.treeAvoidanceSyncAccum = 0;
      this.updateEcologyVisuals(true);
      this.refreshVisibleBirdPerches();
      this.rebuildAnimalObstacles();
    }
    if (settled) {
      this.treeAvoidanceAnimating = false;
    }
  }

  private rebuildAnimalObstacles(): void {
    this.animalObstacles.length = 0;
    const maxObstacles = this.areaBudget.maxObstacles;

    const pushObs = (x: number, z: number, radius: number) => {
      if (this.animalObstacles.length >= maxObstacles) return;
      if (
        x < ANIMAL_ROAM_BOUNDS.minX - 6 ||
        x > ANIMAL_ROAM_BOUNDS.maxX + 6 ||
        z < ANIMAL_ROAM_BOUNDS.minZ - 6 ||
        z > ANIMAL_ROAM_BOUNDS.maxZ + 6
      ) {
        return;
      }
      this.animalObstacles.push({ x, z, radius });
    };

    // 1. Ground shelter back-walls
    for (let i = 0; i < this.shelterBackObstacles.length; i++) {
      const so = this.shelterBackObstacles[i];
      pushObs(so.x, so.z, so.radius);
    }

    // 2. Desktop icon ground-projection avoidance circles so roaming animals naturally curve around icons
    if (this.desktopAvoidanceEnabled && this.worldObstacleFootprints.length > 0) {
      const iconCircles = footprintsToAnimalObstacles(this.worldObstacleFootprints, 4.2);
      for (let i = 0; i < iconCircles.length; i++) {
        pushObs(iconCircles[i].x, iconCircles[i].z, iconCircles[i].radius);
      }
    }

    // 3. Hero lone tree (at its live shifted position when visible)
    if (this.loneTreeAvoid.scale > 0.35) {
      pushObs(
        HERO_LANDMARKS.loneTree.x + this.loneTreeAvoid.offsetX,
        HERO_LANDMARKS.loneTree.z + this.loneTreeAvoid.offsetZ,
        1.55 * this.loneTreeAvoid.scale,
      );
    }

    // 4. Active trees & bushes at their live avoided coordinates
    for (const batch of this.appleTreeBatches) {
      for (let i = 0; i < batch.items.length; i++) {
        const it = batch.items[i];
        if (!it.placement.isRecruitment && it.avoidScale > 0.35) {
          pushObs(it.curX + it.avoidOffsetX, it.curZ + it.avoidOffsetZ, 1.15 * it.avoidScale);
        }
      }
    }
    for (const batch of this.willowTreeBatches) {
      for (let i = 0; i < batch.items.length; i++) {
        const it = batch.items[i];
        if (!it.placement.isRecruitment && it.avoidScale > 0.35) {
          pushObs(it.curX + it.avoidOffsetX, it.curZ + it.avoidOffsetZ, 1.18 * it.avoidScale);
        }
      }
    }
    for (const batch of this.sakuraTreeBatches) {
      for (let i = 0; i < batch.items.length; i++) {
        const it = batch.items[i];
        if (!it.placement.isRecruitment && it.avoidScale > 0.35) {
          pushObs(it.curX + it.avoidOffsetX, it.curZ + it.avoidOffsetZ, 1.15 * it.avoidScale);
        }
      }
    }
    for (const batch of this.smallEvergreenBatches) {
      for (let i = 0; i < batch.items.length; i++) {
        const it = batch.items[i];
        if (!it.placement.isRecruitment && it.avoidScale > 0.35) {
          pushObs(it.curX + it.avoidOffsetX, it.curZ + it.avoidOffsetZ, 0.95 * it.avoidScale);
        }
      }
    }
    for (const batch of this.smallDeciduousBatches) {
      for (let i = 0; i < batch.items.length; i++) {
        const it = batch.items[i];
        if (!it.placement.isRecruitment && it.avoidScale > 0.35) {
          pushObs(it.curX + it.avoidOffsetX, it.curZ + it.avoidOffsetZ, 0.95 * it.avoidScale);
        }
      }
    }
    for (const batch of this.cypressBatches) {
      for (let i = 0; i < batch.items.length; i++) {
        const it = batch.items[i];
        if (!it.placement.isRecruitment && it.avoidScale > 0.35) {
          pushObs(
            it.curX + it.avoidOffsetX,
            it.curZ + it.avoidOffsetZ,
            Math.max(0.85, Math.min(1.45, it.placement.radius * 0.85)) * it.avoidScale,
          );
        }
      }
    }
    for (const batch of this.evergreenBushBatches) {
      for (let i = 0; i < batch.items.length; i++) {
        const it = batch.items[i];
        if (!it.placement.isRecruitment && it.avoidScale > 0.35) {
          pushObs(
            it.curX + it.avoidOffsetX,
            it.curZ + it.avoidOffsetZ,
            Math.min(1.35, Math.max(0.68, it.placement.scaleX * 0.36)) * it.avoidScale,
          );
        }
      }
    }
    for (const batch of this.deciduousWoodlandBatches) {
      for (let i = 0; i < batch.items.length; i++) {
        const it = batch.items[i];
        if (!it.placement.isRecruitment && it.avoidScale > 0.35) {
          pushObs(
            it.curX + it.avoidOffsetX,
            it.curZ + it.avoidOffsetZ,
            Math.min(1.35, Math.max(0.68, it.placement.scaleX * 0.36)) * it.avoidScale,
          );
        }
      }
    }
  }

  private projectWorldToNdc(x: number, y: number, z: number): ProjectedNdcPoint {
    this.projScratch.set(x, y, z).project(this.getActiveProjectionCamera());
    const inFront =
      Number.isFinite(this.projScratch.x) &&
      Number.isFinite(this.projScratch.y) &&
      Number.isFinite(this.projScratch.z) &&
      this.projScratch.z >= -1 &&
      this.projScratch.z <= 1;
    return {
      ndcX: this.projScratch.x,
      ndcY: this.projScratch.y,
      inFront,
    };
  }

  private refreshVisibleBirdPerches(): void {
    if (!this.desktopAvoidanceEnabled || this.desktopObstacles.length === 0) {
      this.visibleSparrowPerches = [];
      this.visibleOwlPerches = [];
      return;
    }

    const footprints = this.worldObstacleFootprints;
    const loneHidden = this.loneTreeAvoid.scale < 0.72;

    const filterPerches = <T extends { id?: string; x: number; y: number; z: number }>(
      source: ReadonlyArray<T>,
    ): T[] => {
      if (source.length <= 2) return [];
      const clear: T[] = [];
      for (let i = 0; i < source.length; i++) {
        const p = source[i];
        if (loneHidden && p.id?.startsWith('loneTree')) continue;
        if (
          footprints.length > 0 &&
          !evaluateWorldPointIconClearance(p.x, p.z, footprints, 0.45).clear
        ) {
          continue;
        }
        const proj = this.projectWorldToNdc(p.x, p.y, p.z);
        if (!proj.inFront) continue;
        const vis = evaluateScreenVisibilityAtNdc(
          proj.ndcX,
          proj.ndcY,
          this.desktopContentObstacles,
          true,
        );
        if (vis.visible && !vis.occluded && vis.visibilityScore >= 0.42) {
          clear.push(p);
        }
      }
      return clear.length >= 2 ? clear : [];
    };

    this.visibleSparrowPerches = filterPerches(this.sparrowPerches);
    this.visibleOwlPerches = filterPerches(this.owlPerches);
  }

  private pickClearGroundSpotForAnimal(
    originX: number,
    originZ: number,
    validator: (x: number, z: number) => boolean,
    seedOffset: number,
  ): { x: number; z: number } | null {
    const curatedSpots: Array<{ x: number; z: number }> = [
      { x: -11.5, z: 11.2 },
      { x: -6.8, z: 12.6 },
      { x: -2.2, z: 11.5 },
      { x: 2.6, z: 12.2 },
      { x: 7.4, z: 10.6 },
      { x: 11.8, z: 8.8 },
      { x: -9.5, z: 4.2 },
      { x: -3.5, z: 4.5 },
      { x: 4.2, z: 3.8 },
      { x: 9.6, z: 2.4 },
      { x: -7.2, z: -3.6 },
      { x: 0.4, z: -4.8 },
      { x: 6.8, z: -3.2 },
      { x: -14.2, z: 7.6 },
      { x: 14.0, z: 5.2 },
      { x: 0.8, z: 14.2 },
    ];
    const phase = (this.elapsed * 0.37 + seedOffset * 1.13) % (Math.PI * 2);

    // 1. Prefer world-space footprint escape target (exact geometric ground clearance around desktop icons)
    if (this.worldObstacleFootprints.length > 0) {
      const escape = computeAnimalIconEscapeTarget(
        originX,
        originZ,
        this.worldObstacleFootprints,
        (cx, cz) => {
          if (!validator(cx, cz)) return false;
          const proj = this.projectWorldToNdc(cx, groundHeightAt(cx, cz) + 0.45, cz);
          if (!proj.inFront) return false;
          const vis = evaluateScreenVisibilityAtNdc(
            proj.ndcX,
            proj.ndcY,
            this.desktopContentObstacles,
            true,
          );
          return !vis.occluded;
        },
        {
          extraMargin: 0.7,
          extraCandidates: curatedSpots,
          phaseOffset: phase,
        },
      );
      if (escape) return escape;
    }

    // 2. Screen-space visibility fallback
    const candidates: Array<{ x: number; z: number }> = [];
    for (let i = 0; i < curatedSpots.length; i++) {
      const pt = curatedSpots[i];
      if (validator(pt.x, pt.z)) {
        candidates.push(pt);
      }
    }
    for (let i = 0; i < 6; i++) {
      const ang = phase + (i / 6) * Math.PI * 2;
      const dist = 4.5 + (i % 3) * 2.8;
      const cx = originX + Math.cos(ang) * dist;
      const cz = originZ + Math.sin(ang) * dist;
      if (validator(cx, cz)) {
        candidates.push({ x: cx, z: cz });
      }
    }
    if (candidates.length === 0) return null;

    const picked = pickBestVisibleWorldTarget(
      candidates,
      (pt) => this.projectWorldToNdc(pt.x, groundHeightAt(pt.x, pt.z) + 0.45, pt.z),
      this.desktopContentObstacles,
      true,
    );
    if (!picked || picked.evaluation.occluded || picked.evaluation.visibilityScore < 0.5) {
      return null;
    }
    return picked.target;
  }

  private guideAnimalsAwayFromDesktopObstacles(pondExtent: number): void {
    if (
      !this.desktopAvoidanceEnabled ||
      this.desktopContentObstacles.length === 0 ||
      this.animalFollowTarget !== null
    ) {
      return;
    }

    this.refreshVisibleBirdPerches();
    const footprints = this.worldObstacleFootprints;

    const isPointBlockedByIcon = (x: number, y: number, z: number): boolean => {
      if (
        footprints.length > 0 &&
        evaluateWorldPointIconClearance(x, z, footprints, 0.45).insideFootprint
      ) {
        return true;
      }
      const proj = this.projectWorldToNdc(x, y, z);
      if (!proj.inFront) return false;
      const vis = evaluateScreenVisibilityAtNdc(
        proj.ndcX,
        proj.ndcY,
        this.desktopContentObstacles,
        true,
      );
      return vis.occluded;
    };

    // 1. Little Fox
    if (this.foxState.activity !== 'sleep') {
      const posOccluded = isPointBlockedByIcon(
        this.foxState.x,
        groundHeightAt(this.foxState.x, this.foxState.z) + 0.45,
        this.foxState.z,
      );
      const targetOccluded = isPointBlockedByIcon(
        this.foxState.targetX,
        groundHeightAt(this.foxState.targetX, this.foxState.targetZ) + 0.45,
        this.foxState.targetZ,
      );
      const foxStationary =
        this.foxState.activity === 'survey' ||
        this.foxState.activity === 'sit' ||
        this.foxState.activity === 'sniff';
      if (posOccluded || targetOccluded) {
        const spot = this.pickClearGroundSpotForAnimal(
          this.foxState.x,
          this.foxState.z,
          (cx, cz) => isValidFoxPosition(cx, cz, pondExtent, this.animalObstacles),
          1,
        );
        if (spot) {
          this.foxState = {
            ...this.foxState,
            activity: foxStationary ? 'walk' : this.foxState.activity,
            targetX: spot.x,
            targetZ: spot.z,
            lookAtX: spot.x,
            lookAtZ: spot.z,
            stateTimer: foxStationary ? 0 : this.foxState.stateTimer,
            stateDuration: foxStationary ? 7.5 : this.foxState.stateDuration,
          };
        }
      }
    }

    // 2. Little Spotted Deer
    if (this.deerState.activity !== 'sleep') {
      const posOccluded = isPointBlockedByIcon(
        this.deerState.x,
        groundHeightAt(this.deerState.x, this.deerState.z) + 0.75,
        this.deerState.z,
      );
      const targetOccluded = isPointBlockedByIcon(
        this.deerState.targetX,
        groundHeightAt(this.deerState.targetX, this.deerState.targetZ) + 0.75,
        this.deerState.targetZ,
      );
      const deerStationary =
        this.deerState.activity === 'idle' ||
        this.deerState.activity === 'graze' ||
        this.deerState.activity === 'alert';
      if (posOccluded || targetOccluded) {
        const spot = this.pickClearGroundSpotForAnimal(
          this.deerState.x,
          this.deerState.z,
          (cx, cz) => isValidDeerPosition(cx, cz, pondExtent, this.animalObstacles),
          2,
        );
        if (spot) {
          this.deerState = {
            ...this.deerState,
            activity: deerStationary ? 'walk' : this.deerState.activity,
            targetX: spot.x,
            targetZ: spot.z,
            stateTimer: deerStationary ? 0 : this.deerState.stateTimer,
            stateDuration: deerStationary ? 8.0 : this.deerState.stateDuration,
          };
        }
      }
    }

    // 3. Meadow Rabbits
    for (let i = 0; i < this.rabbitStates.length; i++) {
      const r = this.rabbitStates[i];
      if (r.activity === 'sleep') continue;
      const posOccluded = isPointBlockedByIcon(r.x, groundHeightAt(r.x, r.z) + 0.3, r.z);
      const targetOccluded = isPointBlockedByIcon(
        r.targetX,
        groundHeightAt(r.targetX, r.targetZ) + 0.3,
        r.targetZ,
      );
      const stationary =
        r.activity === 'idle' || r.activity === 'forage' || r.activity === 'periscope';
      if (posOccluded || targetOccluded) {
        const spot = this.pickClearGroundSpotForAnimal(
          r.x,
          r.z,
          (cx, cz) => isValidRabbitPosition(cx, cz, pondExtent, this.animalObstacles),
          10 + i,
        );
        if (spot) {
          this.rabbitStates[i] = {
            ...r,
            activity: stationary ? 'hop' : r.activity,
            targetX: spot.x,
            targetZ: spot.z,
            stateTimer: stationary ? 0 : r.stateTimer,
            stateDuration: stationary ? 6.0 : r.stateDuration,
          };
        }
      }
    }

    // 4. Eurasian Tree Sparrows (redirect occluded perched/ground birds to visible spot)
    for (let i = 0; i < this.sparrowStates.length; i++) {
      const s = this.sparrowStates[i];
      if (s.activity === 'sleep' || s.activity === 'fly' || s.activity === 'flutter') continue;
      if (isPointBlockedByIcon(s.x, s.y + 0.2, s.z)) {
        const spot = this.pickClearGroundSpotForAnimal(
          s.x,
          s.z,
          (cx, cz) => isValidSparrowGroundSpot(cx, cz, pondExtent, this.animalObstacles),
          20 + i,
        );
        if (spot) {
          this.sparrowStates[i] = triggerSparrowInterest(
            s,
            spot.x,
            spot.z,
            false,
            pondExtent,
            this.animalObstacles,
          );
        }
      }
    }

    // 5. Nocturnal Owls (when awake at night and perched behind a widget/icon, glide to a clear branch)
    if (this.timeOfDay === 'night' && this.visibleOwlPerches.length > 0) {
      for (let i = 0; i < this.owlStates.length; i++) {
        const o = this.owlStates[i];
        if (o.activity === 'sleep' || o.activity === 'glide' || o.activity === 'swoop') continue;
        if (isPointBlockedByIcon(o.x, o.y + 0.25, o.z)) {
          const picked = pickBestVisibleWorldTarget(
            this.visibleOwlPerches,
            (p) => this.projectWorldToNdc(p.x, p.y, p.z),
            this.desktopContentObstacles,
            true,
          );
          if (picked && !picked.evaluation.occluded) {
            this.owlStates[i] = triggerOwlInterest(
              o,
              picked.target.x,
              picked.target.z,
              false,
              this.visibleOwlPerches,
            );
          }
        }
      }
    }

    // 6. Nocturnal Hedgehogs
    for (let i = 0; i < this.hedgehogStates.length; i++) {
      const h = this.hedgehogStates[i];
      if (h.activity === 'sleep') continue;
      const posOccluded = isPointBlockedByIcon(h.x, groundHeightAt(h.x, h.z) + 0.25, h.z);
      const targetOccluded = isPointBlockedByIcon(
        h.targetX,
        groundHeightAt(h.targetX, h.targetZ) + 0.25,
        h.targetZ,
      );
      const stationary = h.activity === 'forage' || h.activity === 'sniff';
      if (posOccluded || targetOccluded) {
        const spot = this.pickClearGroundSpotForAnimal(
          h.x,
          h.z,
          (cx, cz) => isValidHedgehogPosition(cx, cz, pondExtent, this.animalObstacles),
          30 + i,
        );
        if (spot) {
          this.hedgehogStates[i] = {
            ...h,
            activity: stationary ? 'waddle' : h.activity,
            targetX: spot.x,
            targetZ: spot.z,
            stateTimer: stationary ? 0 : h.stateTimer,
            stateDuration: stationary ? 7.2 : h.stateDuration,
          };
        }
      }
    }
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(this.container.clientWidth, 320);
    const height = Math.max(this.container.clientHeight, 320);
    this.updateCameraProjectionAndOffset();
    this.renderer.setSize(width, height);
    if (this.desktopAvoidanceEnabled && this.globalContentObstacles.length > 0) {
      this.recomputeWorldFootprintsAndTreeAvoidance(true);
    }
  }

  private updatePhysicsAndScene(dt: number, envDt = dt): void {
    const safeDt = Math.min(dt, 0.05);
    const safeEnvDt = Math.min(Math.max(envDt, 0), 1.5);
    this.elapsed += safeDt;

    // Advance continuous ecological time (seasons, multi-year growth, mortality & regeneration)
    if (this.timeSpeed > 0) {
      this.worldDay += this.timeSpeed * safeDt;
      if (this.worldDay > MAX_TIMELINE_DAYS) {
        this.worldDay = this.worldDay % MAX_TIMELINE_DAYS;
      }
      this.updateEcologyVisuals(false);
    } else if (this.seasonalFlowerBatches.length > 0) {
      const cdx = this.camera.position.x - this.lastFlowerCullCamX;
      const cdz = this.camera.position.z - this.lastFlowerCullCamZ;
      if (Number.isNaN(cdx) || cdx * cdx + cdz * cdz > 196) {
        this.updateEcologyVisuals(true);
      }
    }

    // Advance & prune wind gusts
    for (let i = this.gusts.length - 1; i >= 0; i--) {
      this.gusts[i].age += safeDt;
      if (this.gusts[i].age >= this.gusts[i].duration) {
        this.gusts.splice(i, 1);
      }
    }

    // Apply aerodynamic wind & step Cannon-es physics only on the authoritative/standalone display
    if (!this.isFollowerViewport) {
      for (const p of this.props) {
        const wf = computeWindForce(
          { x: p.body.position.x, y: p.body.position.y, z: p.body.position.z },
          this.windStrength,
          this.elapsed,
          this.gusts,
          this.windDirectionDeg,
        );
        const isDandelion = p.kind === 'dandelion';
        const windFactor = isDandelion ? 0.55 : 0.48;
        // Gentle buoyant updraft + organic flutter so leaves & dandelion tufts glide gracefully
        const buoyancy = isDandelion ? p.body.mass * 7.2 : p.body.mass * 4.8;
        const flutter = Math.sin(this.elapsed * 3.8 + p.id * 1.7) * 0.35;
        _cannonForce.set(
          (wf.x + flutter) * windFactor,
          buoyancy + wf.y * windFactor,
          (wf.z + Math.cos(this.elapsed * 3.1 + p.id) * 0.25) * windFactor,
        );
        p.body.applyForce(_cannonForce);
      }

      // Step Cannon-es physics world cleanly
      this.physicsWorld.step(1 / 60, safeDt, 3);
    }

    // Advance smoothly damped valley wind uniforms (strength, shortest-arc direction, phase, & strongest active gust)
    this.smoothWindStrength = THREE.MathUtils.damp(
      this.smoothWindStrength,
      this.windStrength,
      8.0,
      safeDt,
    );
    const targetWindAngleRad = (this.windDirectionDeg * Math.PI) / 180;
    let angleDiff = targetWindAngleRad - this.smoothWindAngleRad;
    while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
    while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
    this.smoothWindAngleRad += angleDiff * (1 - Math.exp(-8.0 * safeDt));
    const smoothDirX = Math.sin(this.smoothWindAngleRad);
    const smoothDirZ = -Math.cos(this.smoothWindAngleRad);
    this.windPhase += safeDt * (1.15 + this.smoothWindStrength * 1.15);

    this.forestWindUniforms.uWindTime.value = this.elapsed;
    this.forestWindUniforms.uWindPhase.value = this.windPhase;
    this.forestWindUniforms.uWindDir.value.set(smoothDirX, smoothDirZ);
    this.forestWindUniforms.uWindStrength.value = this.smoothWindStrength;

    // Feed strongest active interactive wind gust into GPU forest shaders so swept gusts visibly bend nearby trees!
    let bestGustStrength = 0;
    let bestGust: WindGust | null = null;
    for (const g of this.gusts) {
      if (g.age < 0 || g.age >= g.duration) continue;
      const t = g.age / g.duration;
      const env = Math.sin(Math.min(1, t * 4) * (Math.PI / 2)) * (1 - t) * (1 - t);
      if (env > bestGustStrength) {
        bestGustStrength = env;
        bestGust = g;
      }
    }
    if (bestGust && bestGustStrength > 0.01) {
      this.forestWindUniforms.uGustOrigin.value.set(
        bestGust.origin.x,
        bestGust.origin.z,
        bestGust.radius,
        bestGustStrength,
      );
      this.forestWindUniforms.uGustDir.value.set(bestGust.direction.x, bestGust.direction.z);
    } else {
      this.forestWindUniforms.uGustOrigin.value.set(0, 0, 0, 0);
    }

    // Live snow accumulation on trees/grass & temperature/sunlight-driven melt + dynamic pond hydrology
    const liveEnv = computeSeasonalEnvironment(this.worldDay);
    const snowRes = stepSnowAccumulation(this.snowDepth, safeEnvDt, {
      weather: this.weather,
      timeOfDay: this.timeOfDay,
      sunElevationDeg: this.sunElevationDeg,
      seasonalWarmth: liveEnv.warmth,
      snowIntensity: this.snowIntensity,
      rainIntensity: this.rainIntensity,
    });
    this.snowDepth = snowRes.snowDepth;
    this.forestWindUniforms.uSnowAmount.value = this.snowDepth;

    this.pondHydrology = stepPondHydrology(this.pondHydrology, safeEnvDt, {
      weather: this.weather,
      timeOfDay: this.timeOfDay,
      sunElevationDeg: this.sunElevationDeg,
      seasonalWarmth: liveEnv.warmth,
      snowMeltRate: snowRes.meltRate,
      rainIntensity: this.rainIntensity,
    });

    const effectiveWaterOffset = liveEnv.pondWaterLevelOffset + this.pondHydrology.waterDelta;
    this.currentPondWaterOffset = effectiveWaterOffset;
    const pondSurfaceY = pondWaterSurfaceY() + effectiveWaterOffset;
    const liquidMobility = Math.max(0.08, 1 - this.currentPondIceCoverage * 1.15);
    if (this.pondMesh) {
      this.pondMesh.position.y = effectiveWaterOffset;
    }
    if (this.pondUniforms) {
      this.pondUniforms.uTime.value = this.elapsed;
      this.pondUniforms.uWaterExtent.value = computePondEffectiveExtent(
        liveEnv.pondWaterExtent,
        this.pondHydrology.waterDelta,
      );
    }
    if (this.pondOverflowMesh && this.pondOverflowUniforms) {
      const ov = this.pondHydrology.overflowExtent;
      this.pondOverflowMesh.visible = ov > 0.004;
      this.pondOverflowUniforms.uTime.value = this.elapsed;
      this.pondOverflowUniforms.uOverflowExtent.value = ov;
      this.pondOverflowUniforms.uWaterSurfaceY.value = pondSurfaceY;
    }
    if (this.pondFloraGroup) {
      this.pondFloraGroup.position.y =
        pondSurfaceY + 0.022 + Math.sin(this.elapsed * 1.35) * 0.007 * liquidMobility;
    }
    if (this.timeOfDay === 'night') {
      if (this.starMat && this.starField?.visible) {
        this.starMat.opacity = this.starBaseOpacity * (0.88 + 0.12 * Math.sin(this.elapsed * 1.6));
      }
    }

    const ambientWindDir = windDirectionVector(this.windDirectionDeg);

    // Sync Three.js prop meshes + exact analytical ground & calm pond buoyancy drift (stills gently on winter shore ice)
    for (const p of this.props) {
      const bx = p.body.position.x;
      const bz = p.body.position.z;
      const pond = pondDistanceInfo(bx, bz);
      const onShoreIce = pond.inWater && this.currentPondIceCoverage > 0.25 && pond.normalizedDist > 1.0 - this.currentPondIceCoverage * 0.78;
      const waterY = pond.inWater
        ? pondSurfaceY + 0.035 + (onShoreIce ? 0 : Math.sin(this.elapsed * 1.6 + p.id) * 0.008 * liquidMobility)
        : -999;
      const floorY = Math.max(groundHeightAt(bx, bz) + p.radius, waterY);

      if (pond.inWater && p.body.position.y <= waterY + 0.22) {
        p.body.position.y = Math.max(p.body.position.y, waterY);
        if (p.body.velocity.y < 0) p.body.velocity.y *= 0.2;
        if (onShoreIce) {
          // Rests gently on winter shore skim-ice without liquid swirl
          p.body.velocity.x *= Math.max(0, 1 - safeDt * 3.5);
          p.body.velocity.z *= Math.max(0, 1 - safeDt * 3.5);
        } else {
          // Float gently on the calm pond mirror, drifting slowly with breeze + soft surface swirl
          const breezeDrift = 0.22 * this.windStrength * liquidMobility;
          const targetVx = ambientWindDir.x * breezeDrift + pond.swirlX * 0.14 * liquidMobility;
          const targetVz = ambientWindDir.z * breezeDrift + pond.swirlZ * 0.14 * liquidMobility;
          p.body.velocity.x += (targetVx - p.body.velocity.x) * safeDt * 2.2;
          p.body.velocity.z += (targetVz - p.body.velocity.z) * safeDt * 2.2;
        }
      } else if (p.body.position.y < floorY - 0.02) {
        p.body.position.y = floorY;
        if (p.body.velocity.y < -0.5) {
          p.body.velocity.y *= -0.35;
        } else if (p.body.velocity.y < 0) {
          p.body.velocity.y = 0;
        }
      }

      // Gently return any runaway prop that rolled far outside the valley
      if (Math.abs(bx) > 38 || bz < -42 || bz > 26 || p.body.position.y < -15) {
        const rx = (Math.random() - 0.5) * 10;
        const rz = 9.5 + Math.random() * 4.5;
        p.body.position.set(rx, groundHeightAt(rx, rz) + 4.5, rz);
        p.body.velocity.set(0, 0, 0);
      }

      p.mesh.position.set(p.body.position.x, p.body.position.y, p.body.position.z);
      p.mesh.quaternion.set(
        p.body.quaternion.x,
        p.body.quaternion.y,
        p.body.quaternion.z,
        p.body.quaternion.w,
      );
    }

    // Step ripe falling, bouncing & rolling orchard apples
    this.stepFallingApples(safeDt, pondSurfaceY, liquidMobility);

    // Update Hero Lone Tree spring sway (expressive downwind lean + wind-wave oscillation + interactive gusts)
    const smoothDirDeg = ((((this.smoothWindAngleRad * 180) / Math.PI) % 360) + 360) % 360;
    const { targetX: breezeTargetX, targetZ: breezeTargetZ } = computeTreeWindSwayTarget(
      this.smoothWindStrength,
      smoothDirDeg,
      this.windPhase,
    );
    this.treeSwayX = stepSpring(this.treeSwayX, breezeTargetX, 22, 3.0, safeDt);
    this.treeSwayZ = stepSpring(this.treeSwayZ, breezeTargetZ, 22, 3.0, safeDt);
    const nextTreeRotX = THREE.MathUtils.clamp(this.treeSwayX.value, -0.38, 0.38);
    const nextTreeRotZ = THREE.MathUtils.clamp(this.treeSwayZ.value, -0.38, 0.38);
    this.loneTree.swayPivot.rotation.set(nextTreeRotX, 0, nextTreeRotZ);
    this.syncAllTreePerches();
    const shadowRotThreshold = this.powerConfig.shadowRotThreshold;
    if (
      Math.abs(nextTreeRotX - this.lastShadowTreeRotX) +
        Math.abs(nextTreeRotZ - this.lastShadowTreeRotZ) >
      shadowRotThreshold
    ) {
      this.lastShadowTreeRotX = nextTreeRotX;
      this.lastShadowTreeRotZ = nextTreeRotZ;
      this.shadowDirty = true;
    }
    if (this.smoothWindStrength > 0.04 || bestGustStrength > 0.01) {
      this.shadowWindElapsed += safeDt;
      if (this.shadowWindElapsed >= this.powerConfig.shadowWindInterval) {
        this.shadowWindElapsed = 0;
        this.shadowDirty = true;
      }
    } else {
      this.shadowWindElapsed = 0;
    }

    // Update Woodland Animals: Little Fox, Spotted Fawn/Deer & Meadow Rabbits
    this.foxAppleSpotScratch.length = 0;
    for (let i = 0; i < this.fallingApples.length && this.foxAppleSpotScratch.length < 6; i++) {
      const a = this.fallingApples[i];
      if (a.phys.grounded && !a.inPond && a.groundedAge < a.rotDuration * 0.5) {
        this.foxAppleSpotScratch.push({ x: a.phys.x, z: a.phys.z });
      }
    }
    const effectivePondExtent = this.pondUniforms ? this.pondUniforms.uWaterExtent.value : 1.0;

    const animalSubsteps =
      this.isSoftwareGl || safeEnvDt > 0.055
        ? Math.max(1, Math.min(this.isSoftwareGl ? 12 : 4, Math.ceil(safeEnvDt / 0.045)))
        : 1;
    const animalStepDt =
      animalSubsteps > 1
        ? Math.min(safeEnvDt / animalSubsteps, 0.05)
        : safeDt;
    const animalActorDt = Math.min(safeEnvDt, 0.45);

    // 1. Little Fox (crepuscular/nocturnal: active by night & morning/afternoon, midday curled-tail nap at den)
    for (let sub = 0; sub < animalSubsteps; sub++) {
      this.foxState = stepFoxBehavior(this.foxState, animalStepDt, {
        weather: this.weather,
        timeOfDay: this.timeOfDay,
        sunElevationDeg: this.sunElevationDeg,
        windStrength: this.smoothWindStrength,
        pondExtent: effectivePondExtent,
        appleSpots: this.foxAppleSpotScratch,
        obstacles: this.animalObstacles,
        denRestSpot: this.valleyShelters.foxDen.restSpot,
      });
    }
    const foxPose = computeFoxPose(this.foxState, this.elapsed, this.smoothWindStrength);
    const foxGroundY = groundHeightAt(this.foxState.x, this.foxState.z);
    const foxGroundNormal = groundNormalAt(this.foxState.x, this.foxState.z);
    this.fox.update(this.foxState, foxPose, foxGroundY, foxGroundNormal, animalActorDt);

    // 2. Little Spotted Deer (diurnal: active by day, bedded down asleep in its woodland moss & fern bed at night)
    for (let sub = 0; sub < animalSubsteps; sub++) {
      this.deerState = stepDeerBehavior(this.deerState, animalStepDt, {
        weather: this.weather,
        timeOfDay: this.timeOfDay,
        windStrength: this.smoothWindStrength,
        pondExtent: effectivePondExtent,
        appleSpots: this.foxAppleSpotScratch,
        obstacles: this.animalObstacles,
        bedSpot: this.valleyShelters.deerBed.restSpot,
      });
    }
    const deerPose = computeDeerPose(this.deerState, this.elapsed, this.smoothWindStrength);
    const deerGroundY = groundHeightAt(this.deerState.x, this.deerState.z);
    const deerGroundNormal = groundNormalAt(this.deerState.x, this.deerState.z);
    this.deer.update(this.deerState, deerPose, deerGroundY, deerGroundNormal, animalActorDt);

    // 3. Fluffy Meadow Rabbits (diurnal: hopping & foraging by day, sleeping at their twin-burrow warren at night)
    let rabbit0GroundY = foxGroundY;
    for (let i = 0; i < this.rabbitStates.length; i++) {
      this.rabbitPeerScratch.length = 0;
      for (let j = 0; j < this.rabbitStates.length; j++) {
        if (i !== j) {
          this.rabbitPeerScratch.push({ x: this.rabbitStates[j].x, z: this.rabbitStates[j].z });
        }
      }
      const rabbitWarrenSpot =
        this.valleyShelters.rabbitWarren.restSpots[i % this.valleyShelters.rabbitWarren.restSpots.length];
      for (let sub = 0; sub < animalSubsteps; sub++) {
        this.rabbitStates[i] = stepRabbitBehavior(this.rabbitStates[i], animalStepDt, {
          weather: this.weather,
          timeOfDay: this.timeOfDay,
          windStrength: this.smoothWindStrength,
          pondExtent: effectivePondExtent,
          appleSpots: this.foxAppleSpotScratch,
          peerPositions: this.rabbitPeerScratch,
          obstacles: this.animalObstacles,
          warrenSpot: rabbitWarrenSpot,
        });
      }
      const rState = this.rabbitStates[i];
      const rPose = computeRabbitPose(rState, this.elapsed, this.smoothWindStrength);
      const rGroundY = groundHeightAt(rState.x, rState.z);
      const rGroundNormal = groundNormalAt(rState.x, rState.z);
      if (i === 0) rabbit0GroundY = rGroundY;
      this.rabbits[i].update(rState, rPose, rGroundY, rGroundNormal, animalActorDt);
    }

    // 4. Flock of Eurasian Tree Sparrows (diurnal: active by day, tucked into woven twig tree nests at night)
    for (let i = 0; i < this.sparrowStates.length; i++) {
      this.sparrowPeerScratch.length = 0;
      for (let j = 0; j < this.sparrowStates.length; j++) {
        if (i !== j) {
          this.sparrowPeerScratch.push({
            x: this.sparrowStates[j].x,
            y: this.sparrowStates[j].y,
            z: this.sparrowStates[j].z,
          });
        }
      }
      const activeSparrowPerches =
        this.desktopAvoidanceEnabled &&
        this.timeOfDay === 'day' &&
        this.visibleSparrowPerches.length >= 2
          ? this.visibleSparrowPerches
          : this.sparrowPerches;
      for (let sub = 0; sub < animalSubsteps; sub++) {
        this.sparrowStates[i] = stepSparrowBehavior(this.sparrowStates[i], animalStepDt, {
          weather: this.weather,
          timeOfDay: this.timeOfDay,
          windStrength: this.smoothWindStrength,
          pondExtent: effectivePondExtent,
          appleSpots: this.foxAppleSpotScratch,
          peerPositions: this.sparrowPeerScratch,
          perches: activeSparrowPerches,
          obstacles: this.animalObstacles,
        });
      }
      const sState = this.sparrowStates[i];
      const sPose = computeSparrowPose(sState, this.elapsed, this.smoothWindStrength);
      const sGroundY = groundHeightAt(sState.x, sState.z);
      const sGroundNormal = groundNormalAt(sState.x, sState.z);
      this.sparrows[i].update(sState, sPose, sGroundY, sGroundNormal, animalActorDt);
    }

    // 5. Nocturnal Woodland Owls (sleep perched by their tree hollows in daytime, glide silently at night)
    const activeOwlPerches =
      this.desktopAvoidanceEnabled &&
      this.timeOfDay === 'night' &&
      this.visibleOwlPerches.length >= 2
        ? this.visibleOwlPerches
        : this.owlPerches;
    for (let i = 0; i < this.owlStates.length; i++) {
      for (let sub = 0; sub < animalSubsteps; sub++) {
        this.owlStates[i] = stepOwlBehavior(this.owlStates[i], animalStepDt, {
          weather: this.weather,
          timeOfDay: this.timeOfDay,
          windStrength: this.smoothWindStrength,
          perches: activeOwlPerches,
        });
      }
      const oState = this.owlStates[i];
      const oPose = computeOwlPose(oState, this.elapsed, this.smoothWindStrength);
      const oGroundY = groundHeightAt(oState.x, oState.z);
      this.owls[i].update(oState, oPose, oGroundY, animalActorDt);
    }

    // 6. Nocturnal Woodland Hedgehogs (curled inside their hollow-log dry-leaf nests by day, foraging at night)
    let hedgehog0GroundY = foxGroundY;
    for (let i = 0; i < this.hedgehogStates.length; i++) {
      this.hedgehogPeerScratch.length = 0;
      for (let j = 0; j < this.hedgehogStates.length; j++) {
        if (i !== j) {
          this.hedgehogPeerScratch.push({
            x: this.hedgehogStates[j].x,
            z: this.hedgehogStates[j].z,
          });
        }
      }
      const hNestSpot =
        this.valleyShelters.hedgehogNests[i % this.valleyShelters.hedgehogNests.length].restSpot;
      for (let sub = 0; sub < animalSubsteps; sub++) {
        this.hedgehogStates[i] = stepHedgehogBehavior(this.hedgehogStates[i], animalStepDt, {
          weather: this.weather,
          timeOfDay: this.timeOfDay,
          windStrength: this.smoothWindStrength,
          pondExtent: effectivePondExtent,
          appleSpots: this.foxAppleSpotScratch,
          peerPositions: this.hedgehogPeerScratch,
          obstacles: this.animalObstacles,
          nestSpot: hNestSpot,
        });
      }
      const hState = this.hedgehogStates[i];
      const hPose = computeHedgehogPose(hState, this.elapsed, this.smoothWindStrength);
      const hGroundY = groundHeightAt(hState.x, hState.z);
      const hGroundNormal = groundNormalAt(hState.x, hState.z);
      if (i === 0) hedgehog0GroundY = hGroundY;
      this.hedgehogs[i].update(hState, hPose, hGroundY, hGroundNormal, animalActorDt);
    }

    // Smoothly track the active woodland animal camera preset (terrain-safe across valley hills)
    const cameraDt = this.isSoftwareGl ? Math.min(safeEnvDt, 0.9) : Math.min(safeEnvDt, 0.25);
    if (this.animalFollowTarget === 'fox') {
      _targetLook.set(this.foxState.x, foxGroundY + 0.44, this.foxState.z);
      this.setSafeAnimalFollowTargetPos(
        this.foxState.x,
        this.foxState.z,
        foxGroundY,
        1.95,
        1.48,
        2.95,
        _targetPos,
      );
      const followAlpha = 1 - Math.exp(-6.8 * cameraDt);
      this.camera.position.lerp(_targetPos, followAlpha);
      this.controls.target.lerp(_targetLook, followAlpha);
    } else if (this.animalFollowTarget === 'deer') {
      _targetLook.set(this.deerState.x, deerGroundY + 0.88, this.deerState.z);
      this.setSafeAnimalFollowTargetPos(
        this.deerState.x,
        this.deerState.z,
        deerGroundY,
        -2.65,
        1.88,
        3.95,
        _targetPos,
      );
      const followAlpha = 1 - Math.exp(-6.8 * cameraDt);
      this.camera.position.lerp(_targetPos, followAlpha);
      this.controls.target.lerp(_targetLook, followAlpha);
    } else if (this.animalFollowTarget === 'rabbit' && this.rabbitStates.length > 0) {
      const r0 = this.rabbitStates[0];
      _targetLook.set(r0.x, rabbit0GroundY + 0.28, r0.z);
      this.setSafeAnimalFollowTargetPos(
        r0.x,
        r0.z,
        rabbit0GroundY,
        1.45,
        1.25,
        2.95,
        _targetPos,
      );
      const followAlpha = 1 - Math.exp(-6.8 * cameraDt);
      this.camera.position.lerp(_targetPos, followAlpha);
      this.controls.target.lerp(_targetLook, followAlpha);
    } else if (this.animalFollowTarget === 'sparrow' && this.sparrowStates.length > 0) {
      const s0 = this.sparrowStates[0];
      _targetLook.set(s0.x, s0.y + 0.22, s0.z);
      this.setSafeAnimalFollowTargetPos(
        s0.x,
        s0.z,
        s0.y,
        1.15,
        0.88,
        2.05,
        _targetPos,
      );
      const followAlpha = 1 - Math.exp(-7.2 * cameraDt);
      this.camera.position.lerp(_targetPos, followAlpha);
      this.controls.target.lerp(_targetLook, followAlpha);
    } else if (this.animalFollowTarget === 'owl' && this.owlStates.length > 0) {
      const o0 = this.owlStates[0];
      _targetLook.set(o0.x, o0.y + 0.28, o0.z);
      this.setSafeAnimalFollowTargetPos(
        o0.x,
        o0.z,
        o0.y,
        1.12,
        0.36,
        2.25,
        _targetPos,
      );
      const followAlpha = 1 - Math.exp(-7.0 * cameraDt);
      this.camera.position.lerp(_targetPos, followAlpha);
      this.controls.target.lerp(_targetLook, followAlpha);
    } else if (this.animalFollowTarget === 'hedgehog' && this.hedgehogStates.length > 0) {
      const h0 = this.hedgehogStates[0];
      _targetLook.set(h0.x, hedgehog0GroundY + 0.22, h0.z);
      this.setSafeAnimalFollowTargetPos(
        h0.x,
        h0.z,
        hedgehog0GroundY,
        1.25,
        0.96,
        2.35,
        _targetPos,
      );
      const followAlpha = 1 - Math.exp(-6.8 * cameraDt);
      this.camera.position.lerp(_targetPos, followAlpha);
      this.controls.target.lerp(_targetLook, followAlpha);
    } else if (this.cameraTransitionActive) {
      // Smoothly damp scripted camera preset transitions
      const alpha = 1 - Math.exp(-5.5 * cameraDt);
      this.camera.position.lerp(_targetPos, alpha);
      this.controls.target.lerp(_targetLook, alpha);
      if (
        this.camera.position.distanceToSquared(_targetPos) < 0.01 &&
        this.controls.target.distanceToSquared(_targetLook) < 0.01
      ) {
        this.camera.position.copy(_targetPos);
        this.controls.target.copy(_targetLook);
        this.cameraTransitionActive = false;
        this.applyAtmosphere();
      }
    }
    // Smooth horizontal keyboard exploration (WASD / Arrow keys) across the full terrain
    if (this.pressedNavKeys.size > 0) {
      const forwardX = this.controls.target.x - this.camera.position.x;
      const forwardZ = this.controls.target.z - this.camera.position.z;
      const fLen = Math.hypot(forwardX, forwardZ) || 1;
      const fx = forwardX / fLen;
      const fz = forwardZ / fLen;
      const rx = -fz;
      const rz = fx;
      let moveF = 0;
      let moveR = 0;
      if (this.pressedNavKeys.has('KeyW') || this.pressedNavKeys.has('ArrowUp')) moveF += 1;
      if (this.pressedNavKeys.has('KeyS') || this.pressedNavKeys.has('ArrowDown')) moveF -= 1;
      if (this.pressedNavKeys.has('KeyD') || this.pressedNavKeys.has('ArrowRight')) moveR += 1;
      if (this.pressedNavKeys.has('KeyA') || this.pressedNavKeys.has('ArrowLeft')) moveR -= 1;
      if (moveF !== 0 || moveR !== 0) {
        const mLen = Math.hypot(moveF, moveR);
        const camDist = this.camera.position.distanceTo(this.controls.target);
        const speed = Math.max(18, Math.min(68, camDist * 0.92)) * cameraDt;
        const stepX = ((fx * moveF + rx * moveR) / mLen) * speed;
        const stepZ = ((fz * moveF + rz * moveR) / mLen) * speed;
        this.camera.position.x += stepX;
        this.camera.position.z += stepZ;
        this.controls.target.x += stepX;
        this.controls.target.z += stepZ;
      }
    }

    if (!this.isWallpaperMode || this.cameraTransitionActive || this.pressedNavKeys.size > 0 || this.animalFollowTarget !== null) {
      this.controls.update();
    }
    this.syncFullSpanCamera();

    // Reproject desktop obstacle footprints whenever the top-down camera angle or zoom shifts
    if (this.desktopAvoidanceEnabled && this.globalContentObstacles.length > 0) {
      this.recomputeWorldFootprintsAndTreeAvoidance(false);
    }

    // Smoothly animate woodland trees & lone tree yielding around / regrowing from desktop icons
    this.stepTreeAvoidanceAnimation(safeDt);

    // Periodically nudge active animals out from beneath desktop icons/widgets (authoritative display only)
    if (!this.isFollowerViewport && this.desktopAvoidanceEnabled && this.desktopObstacles.length > 0) {
      this.animalAvoidanceTimer += safeDt;
      if (this.animalAvoidanceTimer >= 0.85) {
        this.animalAvoidanceTimer = 0;
        this.guideAnimalsAwayFromDesktopObstacles(effectivePondExtent);
      }
    } else {
      this.animalAvoidanceTimer = 0;
    }

    // Keep mouse-panned camera & orbit focus cleanly inside world bounds and hugging local terrain height.
    // Skip in locked macOS wallpaper mode (when not WASD-panning) so multi-display cameras never drift
    // or tilt independently out of alignment across screens.
    if (!this.animalFollowTarget && !this.cameraTransitionActive && !(this.viewportSlice !== null && this.pressedNavKeys.size === 0)) {
      if (this.topDownZoom > 1.65 && this.pressedNavKeys.size === 0) {
        const minCamY = groundHeightAt(this.camera.position.x, this.camera.position.z) + 2.2;
        if (this.camera.position.y < minCamY) {
          this.camera.position.y = minCamY;
        }
      } else {
        const exploreMargin = Math.round(34 + (this.areaBudget.linearScale - 1.0) * 26);
        const clamped = clampCameraExplorePose(
          this.controls.target.x,
          this.controls.target.y,
          this.controls.target.z,
          this.camera.position.x,
          this.camera.position.y,
          this.camera.position.z,
          WORLD_BOUNDS,
          groundHeightAt,
          exploreMargin,
        );
        this.controls.target.set(clamped.targetX, clamped.targetY, clamped.targetZ);
        this.camera.position.set(clamped.camX, clamped.camY, clamped.camZ);
      }
    }

    // Update Particles AFTER final camera settle so rain/snow/mist/pollen/fireflies seamlessly span 100% of the active viewport
    const activeWeatherVolume = computeWeatherVolumeFromCamera(
      this.camera,
      this.controls.target,
      groundHeightAt(this.controls.target.x, this.controls.target.z),
    );
    this.particles.update(
      safeDt,
      this.elapsed,
      this.windStrength,
      this.gusts,
      this.windDirectionDeg,
      {
        gravityMode: this.gravityMode,
        pondSurfaceY,
        pondIceCoverage: this.currentPondIceCoverage,
        snowDepth: this.snowDepth,
        timeSpeed: this.timeSpeed,
        warmth: liveEnv.warmth,
        autumnLeafDropRate: liveEnv.autumnLeafDropRate,
        emitters: this.deciduousCanopyEmitters,
      },
      activeWeatherVolume,
    );

    // Recenter directional shadow frustum when exploring distant regions of the 4x-enlarged forest (0 extra GPU memory)
    if (this.sunLight.castShadow) {
      const sdx = this.controls.target.x - this.lastShadowFocusX;
      const sdz = this.controls.target.z - this.lastShadowFocusZ;
      if (sdx * sdx + sdz * sdz > 324) {
        const atmo = computeWeatherAtmosphere(
          this.weather,
          this.sunElevationDeg,
          this.sunAzimuthDeg,
          this.timeOfDay,
          this.moonPhase,
        );
        const shadowRig = computeSunShadowRig(atmo.direction, {
          x: this.controls.target.x,
          y: Math.max(4, groundHeightAt(this.controls.target.x, this.controls.target.z) + 3),
          z: this.controls.target.z,
        });
        this.lastShadowFocusX = shadowRig.target.x;
        this.lastShadowFocusZ = shadowRig.target.z;
        this.sunLight.target.position.set(shadowRig.target.x, shadowRig.target.y, shadowRig.target.z);
        this.sunLight.target.updateMatrixWorld();
        this.sunLight.position.set(shadowRig.position.x, shadowRig.position.y, shadowRig.position.z);
        this.shadowDirty = true;
      }
    }

    if (this.skyDomeMesh) {
      this.skyDomeMesh.position.set(
        this.camera.position.x,
        this.camera.position.y,
        this.camera.position.z,
      );
    }
    if (this.starField) {
      this.starField.position.set(this.camera.position.x, 0, this.camera.position.z);
    }
    if (this.moonDiscMesh && this.moonDiscMesh.visible) {
      const moonDist = this.areaBudget.moonDistance;
      const sunDir = this.horizonAtmoUniforms.uSunDir.value;
      this.moonDiscMesh.position.set(
        this.camera.position.x + sunDir.x * moonDist,
        sunDir.y * moonDist,
        this.camera.position.z + sunDir.z * moonDist,
      );
      this.moonDiscMesh.lookAt(this.camera.position);
    }
    this.syncDynamicHorizonFog(false);

    // Drift procedural watercolor sky veil & volumetric 3D storybook clouds (paced by active power profile)
    if (this.cloudBatches.length > 0 || this.skyUniforms) {
      this.cloudUpdateAccum += safeDt;
      if (this.cloudUpdateAccum >= this.powerConfig.cloudUpdateInterval) {
        this.cloudUpdateAccum = 0;
        this.updateStorybookClouds(this.elapsed);
      }
    }

    // Keep continuous weather- & scene-synced background white noise updated smoothly
    this.audio.updateScene(safeDt, this.buildSoundscapeState(bestGustStrength));

    // Broadcast authoritative ecosystem state from primary display to all follower displays
    if (
      this.viewportSlice &&
      this.viewportSlice.screenCount > 1 &&
      this.viewportSlice.isPrimary &&
      this.onEcosystemSyncEmit
    ) {
      this.ecosystemSyncAccum += safeDt;
      if (this.ecosystemSyncAccum >= this.powerConfig.ecosystemSyncInterval) {
        this.ecosystemSyncAccum = 0;
        this.onEcosystemSyncEmit(this.exportEcosystemSyncSnapshot());
      }
    }

    // Throttled HUD update (<= 4Hz in interactive mode, 0.5Hz in headless wallpaper mode)
    this.hudEmitTimer += safeDt;
    const hudInterval = this.isWallpaperMode ? 2.0 : 0.25;
    if (this.hudEmitTimer >= hudInterval) {
      this.hudEmitTimer = 0;
      this.emitHud();
    }
  }

  private emitHud(): void {
    const r0 = this.rabbitStates[0];
    const s0 = this.sparrowStates[0];
    const o0 = this.owlStates[0];
    const h0 = this.hedgehogStates[0];
    this.onHudChange({
      propCount: this.props.length + this.particles.getActiveLeafCount(),
      activeGusts: this.gusts.length,
      cameraPreset: this.cameraPreset,
      worldDay: this.worldDay,
      livingTreeCount: this.livingTreeCount,
      saplingCount: this.saplingCount,
      deadSnagCount: this.deadSnagCount,
      foxActivity: this.foxState.activity,
      foxX: this.foxState.x,
      foxZ: this.foxState.z,
      deerActivity: this.deerState.activity,
      deerX: this.deerState.x,
      deerZ: this.deerState.z,
      rabbitActivity: r0?.activity ?? 'idle',
      rabbitX: r0?.x ?? 1.8,
      rabbitZ: r0?.z ?? 12.0,
      sparrowActivity: s0?.activity ?? 'look',
      sparrowX: s0?.x ?? 2.3,
      sparrowY: s0?.y ?? 5.0,
      sparrowZ: s0?.z ?? 11.4,
      owlActivity: o0?.activity ?? 'sleep',
      owlX: o0?.x ?? 3.2,
      owlY: o0?.y ?? 8.1,
      owlZ: o0?.z ?? 10.7,
      hedgehogActivity: h0?.activity ?? 'sleep',
      hedgehogX: h0?.x ?? -5.2,
      hedgehogZ: h0?.z ?? 8.6,
      cameraTargetX: this.controls.target.x,
      cameraTargetZ: this.controls.target.z,
      soundscapeLabel: this.audio.getProfileLabel(),
      avoidedTreeCount: this.avoidedTreeCount,
      hiddenTreeCount: this.hiddenTreeCount,
      worldFootprintCount: this.worldObstacleFootprints.length,
    });
  }

  /**
   * Software-WebGL paced frame scheduler per threejs skill:
   * waits for CPU GL draw completion via fenceSync + 80ms breathing room.
   */
  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 95);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  public setPowerProfile(profile: PowerProfile): void {
    const nextConfig = computePowerProfileConfig(profile, {
      isWallpaperMode: this.isWallpaperMode,
      isSoftwareGl: this.isSoftwareGl,
    });
    const prevShadows = this.renderer.shadowMap.enabled;
    this.powerConfig = nextConfig;

    const targetRatio = Math.min(window.devicePixelRatio || 1, nextConfig.maxPixelRatio);
    if (Math.abs(this.renderer.getPixelRatio() - targetRatio) > 0.01) {
      this.renderer.setPixelRatio(targetRatio);
      const width = Math.max(this.container.clientWidth, 320);
      const height = Math.max(this.container.clientHeight, 320);
      this.renderer.setSize(width, height, false);
    }

    const nextShadows = nextConfig.shadowsEnabled || this.forceShadowsFlag;
    if (prevShadows !== nextShadows) {
      this.renderer.shadowMap.enabled = nextShadows;
      this.sunLight.castShadow = nextShadows;
      if (nextShadows) {
        this.shadowDirty = true;
        this.shadowCooldown = 0;
        this.renderer.shadowMap.needsUpdate = true;
      } else {
        // Trigger one empty shadow render pass so disabled shadow maps clear cleanly
        this.renderer.shadowMap.needsUpdate = true;
      }
      this.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.material) return;
        if (Array.isArray(mesh.material)) {
          for (const m of mesh.material) m.needsUpdate = true;
        } else {
          mesh.material.needsUpdate = true;
        }
      });
    }
  }

  public setRenderPaused(paused: boolean): void {
    const next = Boolean(paused);
    if (this.renderPaused === next) return;
    this.renderPaused = next;
    if (next) {
      window.cancelAnimationFrame(this.frameId);
      if (this.tickTimeoutId !== null) {
        window.clearTimeout(this.tickTimeoutId);
        this.tickTimeoutId = null;
      }
      this.audio.setEnabled(false);
    } else if (!this.disposed) {
      this.lastFrameMs = performance.now();
      this.frameId = window.requestAnimationFrame(this.tick);
    }
  }

  private readonly tick = (): void => {
    if (this.disposed || this.renderPaused) return;

    if (document.hidden) {
      this.lastFrameMs = performance.now();
      this.tickTimeoutId = window.setTimeout(() => {
        this.tickTimeoutId = null;
        if (!this.disposed && !this.renderPaused) {
          this.frameId = window.requestAnimationFrame(this.tick);
        }
      }, 250);
      return;
    }

    const now = performance.now();
    const rawDt = Math.max(0, (now - this.lastFrameMs) / 1000);
    const dt = Math.min(rawDt, 0.05);
    const envDt = Math.min(rawDt, 1.5);
    this.lastFrameMs = now;

    this.updatePhysicsAndScene(dt, envDt);

    if (this.renderer.shadowMap.enabled) {
      this.shadowCooldown = Math.max(0, this.shadowCooldown - dt);
      if (this.shadowDirty && this.shadowCooldown <= 0) {
        this.renderer.shadowMap.needsUpdate = true;
        this.shadowDirty = false;
        this.shadowCooldown = this.powerConfig.shadowCooldown;
      }
    }

    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else if (this.powerConfig.steadyFrameMs > 0) {
      // Adaptive power-efficient frame pacing driven by active PowerProfile.
      // Using timer + rAF eliminates idle 60/120Hz VSync wakeups while staying tear-free.
      const targetMs =
        this.cameraTransitionActive || this.treeAvoidanceAnimating
          ? this.powerConfig.transitionFrameMs
          : this.powerConfig.steadyFrameMs;
      const elapsedMs = performance.now() - now;
      const waitMs = Math.max(0, targetMs - elapsedMs - 2);
      if (waitMs >= 4) {
        this.tickTimeoutId = window.setTimeout(() => {
          this.tickTimeoutId = null;
          if (!this.disposed && !this.renderPaused) {
            this.frameId = window.requestAnimationFrame(this.tick);
          }
        }, waitMs);
      } else {
        this.frameId = window.requestAnimationFrame(this.tick);
      }
    } else {
      this.frameId = window.requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    window.cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    if (this.tickTimeoutId !== null) {
      window.clearTimeout(this.tickTimeoutId);
      this.tickTimeoutId = null;
    }

    window.removeEventListener('resize', this.boundResize);
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    this.renderer.domElement.removeEventListener('pointerdown', this.boundPointerDown);
    this.renderer.domElement.removeEventListener('pointermove', this.boundPointerMove);
    this.renderer.domElement.removeEventListener('pointerup', this.boundPointerUp);
    this.renderer.domElement.removeEventListener('dblclick', this.boundDoubleClick);
    this.renderer.domElement.removeEventListener('contextmenu', this.boundContextMenu);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.boundContextLost);
    this.renderer.domElement.removeEventListener(
      'webglcontextrestored',
      this.boundContextRestored,
    );
    this.pressedNavKeys.clear();

    this.controls.dispose();
    this.fox.dispose();
    this.deer.dispose();
    for (const rabbit of this.rabbits) {
      rabbit.dispose();
    }
    for (const sparrow of this.sparrows) {
      sparrow.dispose();
    }
    for (const owl of this.owls) {
      owl.dispose();
    }
    for (const hedgehog of this.hedgehogs) {
      hedgehog.dispose();
    }
    this.particles.dispose();
    this.textures.dispose();
    this.audio.dispose();

    const disposedGeometries = new Set<THREE.BufferGeometry>();
    const disposedMaterials = new Set<THREE.Material>();
    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry && !disposedGeometries.has(mesh.geometry)) {
        disposedGeometries.add(mesh.geometry);
        mesh.geometry.dispose();
      }
      if (mesh.material) {
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => {
            if (!disposedMaterials.has(m)) {
              disposedMaterials.add(m);
              m.dispose();
            }
          });
        } else if (!disposedMaterials.has(mesh.material)) {
          disposedMaterials.add(mesh.material);
          mesh.material.dispose();
        }
      }
      if (mesh.customDepthMaterial && !disposedMaterials.has(mesh.customDepthMaterial)) {
        disposedMaterials.add(mesh.customDepthMaterial);
        mesh.customDepthMaterial.dispose();
      }
    });

    // Release large typed arrays, batch arrays, and Cannon-es physics bodies so repeated area/terrain rebuilds never leak RAM
    this.terrainVertexWeights = null;
    this.horizonSkirtWeights = null;
    this.distantForestBatches.length = 0;
    this.skyDomeMesh = null;
    this.evergreenBushBatches.length = 0;
    this.deciduousWoodlandBatches.length = 0;
    this.cypressBatches.length = 0;
    this.smallEvergreenBatches.length = 0;
    this.smallDeciduousBatches.length = 0;
    this.appleTreeBatches.length = 0;
    this.willowTreeBatches.length = 0;
    this.sakuraTreeBatches.length = 0;
    this.seasonalFlowerBatches.length = 0;
    this.animalObstacles.length = 0;
    while (this.physicsWorld.bodies.length > 0) {
      this.physicsWorld.removeBody(this.physicsWorld.bodies[0]);
    }

    if (this.scene.environment) {
      this.scene.environment.dispose();
    }
    this.renderer.renderLists.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
