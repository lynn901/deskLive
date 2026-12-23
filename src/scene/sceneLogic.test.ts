import test from 'node:test';
import assert from 'node:assert/strict';
import {
  groundHeightAt,
  groundNormalAt,
  isInsideOpenMeadow,
  isNearHeroSubject,
  isNearPond,
  generateLandscapePlacements,
  computeGenerationSeedDispersal,
  pondRadiusAtAngle,
  pondDistanceInfo,
  pondLocalToWorld,
  pondWaterSurfaceY,
  POND_CENTER,
  HERO_LANDMARKS,
  WALKABLE_BOUNDS,
  WORLD_BOUNDS,
  ANIMAL_ROAM_BOUNDS,
  TERRAIN_PRESETS,
  getActiveTerrainPreset,
  setActiveTerrainPreset,
  getActiveWorldAreaScale,
  setActiveWorldAreaScale,
  terrainRockSlopeFactor,
  type AnimalObstacle,
} from './terrainMath';
import {
  MAX_TERRAIN_VERTICES,
  MAX_TOTAL_FOLIAGE_INSTANCES,
  MAX_WORLD_GPU_MEMORY_MB,
  POWER_PROFILE_PRESETS,
  WORLD_AREA_MAX,
  WORLD_AREA_MIN,
  WORLD_AREA_PRESETS,
  clampCameraExplorePose,
  clampWorldAreaMultiplier,
  computeHorizonSkirtRadius,
  computePowerProfileConfig,
  computeWorldAreaBudget,
  generateDistantForestBeltPlacements,
  mapConcentratedAxis,
  sampleHorizonSkirtPoint,
  sanitizePowerProfile,
} from './worldScaleLogic';
import * as THREE from 'three';
import {
  computeWeatherVolumeFromCamera,
  remapWrappedCoordinate,
  wrapCoordinateAroundCenter,
} from './particleSystem';
import {
  buildShelterBackObstacles,
  computeValleyAnimalShelters,
  createDeerWoodlandBedGroup,
  createFoxDenGroup,
  createHedgehogLeafNestGroup,
  createOwlTreeHollowGroup,
  createRabbitWarrenGroup,
  createSparrowTwigNestGroup,
} from './animalShelters';
import {
  stepSpring,
  computeWindForce,
  computeBounceImpulse,
  classifyCollisionImpact,
  clampToClearing,
  windDirectionVector,
  formatWindDirectionLabel,
  computeTreeWindSwayTarget,
  computeSunLighting,
  computeSunShadowRig,
  computeMoonPhaseAppearance,
  computeWeatherAtmosphere,
  computeWeatherSkyCloudProfile,
  computeUnifiedHorizonMistHex,
  computeHorizonFogRange,
  computeParallelViewportCameraPose,
  computeTopDownCameraPose,
  clampTopDownCameraParams,
  VIEWPOINT_PRESETS,
  TOP_DOWN_PITCH_DEFAULT,
  TOP_DOWN_YAW_DEFAULT,
  TOP_DOWN_ZOOM_DEFAULT,
  stepFallingApplePhysics,
  computeFallenAppleRotState,
  stepSnowAccumulation,
  stepPondHydrology,
  computePondEffectiveExtent,
  clampPrecipitationIntensity,
  formatRainIntensityLabel,
  formatSnowIntensityLabel,
  POND_OVERFLOW_THRESHOLD,
  POND_MAX_WATER_DELTA,
  POND_MIN_WATER_DELTA,
  GRAVITY_VALUES,
  getCameraPresetForTerrain,
} from './physicsLogic';
import {
  BUSH_VARIANT_COUNT,
  CYPRESS_VARIANT_COUNT,
  BARE_TREE_VARIANT_COUNT,
  APPLE_TREE_VARIANT_COUNT,
  WILLOW_TREE_VARIANT_COUNT,
  SAKURA_TREE_VARIANT_COUNT,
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
  createHorizonAtmosphereUniforms,
  HORIZON_SKY_MIST_GLSL,
  UNIFIED_ATMO_FOG_FRAGMENT_CHUNK,
} from './storybookModels';
import {
  FOX_ROAM_BOUNDS,
  computeFoxPose,
  createInitialFoxState,
  isValidFoxPosition,
  pickPondDrinkingSpot,
  stepFoxBehavior,
  triggerFoxInterest,
} from './foxLogic';
import {
  DEER_ROAM_BOUNDS,
  RABBIT_ROAM_BOUNDS,
  computeDeerPose,
  computeRabbitPose,
  createInitialDeerState,
  createInitialRabbitStates,
  isValidDeerPosition,
  isValidRabbitPosition,
  pickDeerDrinkingSpot,
  stepDeerBehavior,
  stepRabbitBehavior,
  triggerDeerInterest,
  triggerRabbitInterest,
} from './woodlandAnimalsLogic';
import {
  DAYS_PER_YEAR,
  INITIAL_WORLD_DAY,
  WINDFALL_ROT_DAYS,
  formatWorldDate,
  computeSeasonalEnvironment,
  computeSeasonalFlowerTintHex,
  evaluateApplePhenology,
  evaluateSakuraPhenology,
  evaluateSeasonalFlowerState,
  evaluateWindfallSlotDecay,
  evaluatePlantState,
  evaluatePondFloraVigor,
  generateForestEcologySpecs,
  type PlantLifecycleSpec,
} from './ecologyLogic';
import {
  computeLeafDecayVisual,
  computeValleyLeafShedRate,
  createDetachedLeafState,
  pickWeightedDeciduousEmitter,
  stepFallenLeaf,
  type DeciduousCanopyEmitter,
  type FallenLeafWorldContext,
} from './fallenLeafLogic';
import {
  STANDARD_DESKLIVE_ENV_KEYS,
  buildDesktopEnvVariables,
  buildLocalEnvironmentConfig,
  computeEcologicalWorldDay,
  computeRealCelestialPosition,
  computeRealLunarPhase,
  escapePosixShellSingleQuoted,
  formatShellEnvExports,
  getLocalWallClockParts,
  mapWmoWeatherToForest,
  recommendTerrainPresetForLocation,
} from './realEnvLogic';
import {
  DESKTOP_SIMULATION_PRESETS,
  computeAnimalIconEscapeTarget,
  computeDesktopAvoidanceLayout,
  computeSafeCompositionZone,
  computeScreenSpaceTreeAvoidance,
  computeTreeAvoidanceTransform,
  computeUiSafeMargins,
  evaluateScreenVisibilityAtNdc,
  evaluateWorldPointIconClearance,
  footprintsToAnimalObstacles,
  getDesktopSimulationPreset,
  ndcToScreenUv,
  pickBestVisibleWorldTarget,
  projectDesktopObstaclesToWorldFootprints,
  sanitizeDesktopObstacles,
  type DesktopObstacleRect,
  type WorldObstacleFootprint,
} from './desktopAvoidanceLogic';
import {
  DEFAULT_DESKTOP_SETTINGS,
  detectDesktopSurface,
  formatSyncTimestamp,
  isMenuBarSurface,
  parseHostToWebMessage,
  sanitizeDesktopSettings,
} from '../desktop/macosBridge';
import {
  computeSoundscapeMix,
  type SoundscapeSceneState,
} from './soundscapeLogic';
import {
  SPARROW_ROAM_BOUNDS,
  computeSparrowPose,
  createInitialSparrowStates,
  isValidSparrowGroundSpot,
  stepSparrowBehavior,
  triggerSparrowInterest,
  type SparrowPerch,
} from './sparrowLogic';
import {
  HEDGEHOG_ROAM_BOUNDS,
  computeHedgehogPose,
  computeOwlPose,
  createInitialHedgehogStates,
  createInitialOwlStates,
  isValidHedgehogPosition,
  stepHedgehogBehavior,
  stepOwlBehavior,
  triggerHedgehogInterest,
  triggerOwlInterest,
  type OwlPerch,
} from './nocturnalLogic';

test('groundHeightAt is finite, continuous, and elevated on the middle sunlit hill and far ridge', () => {
  const fgClearing = groundHeightAt(0, 11);
  const midValley = groundHeightAt(0, -4);
  const midHill = groundHeightAt(3, -29);
  const farRidge = groundHeightAt(14, -66);

  assert.ok(Number.isFinite(fgClearing));
  assert.ok(midValley < fgClearing, 'midground valley should dip below foreground terrace');
  assert.ok(midHill > fgClearing + 2, 'sunlit middle hill should rise above foreground terrace');
  assert.ok(farRidge > midHill, 'distant mountain ridge should rise above middle hill');
});

test('groundNormalAt returns a normalized upward-pointing vector', () => {
  const n = groundNormalAt(2.5, 10.2);
  const len = Math.hypot(n.x, n.y, n.z);
  assert.ok(Math.abs(len - 1) < 1e-6, `normal should have unit length, got ${len}`);
  assert.ok(n.y > 0.75, 'meadow normal should point mostly upward');
});

test('landscape placements keep hero clearing and characters completely unobstructed', () => {
  const { bushes, cypresses, smallTrees, footpathStones } = generateLandscapePlacements(202604);

  assert.ok(bushes.length > 200, 'should generate rich layered bush canopies');
  assert.ok(cypresses.length > 40, 'should generate tall cypress spires');
  assert.ok(smallTrees.length >= 6, 'should place solitary small trees on middle sunlit hill');
  assert.equal(footpathStones.length, 16);

  for (const bush of bushes) {
    assert.equal(
      isNearHeroSubject(bush.x, bush.z, 3.0),
      false,
      `bush at (${bush.x.toFixed(1)}, ${bush.z.toFixed(1)}) overlaps hero clearing`,
    );
  }

  assert.equal(isInsideOpenMeadow(HERO_LANDMARKS.loneTree.x, HERO_LANDMARKS.loneTree.z), true);
  assert.equal(isInsideOpenMeadow(HERO_LANDMARKS.gentlemanStart.x, HERO_LANDMARKS.gentlemanStart.z), true);
});

test('stepSpring converges smoothly toward target without NaN or blowup', () => {
  let state = { value: 0.45, velocity: 0 };
  for (let i = 0; i < 300; i++) {
    state = stepSpring(state, 0, 28, 4.2, 1 / 60);
  }
  assert.ok(Math.abs(state.value) < 0.01, `spring should settle near 0, got ${state.value}`);
  assert.ok(Math.abs(state.velocity) < 0.02);
});

test('computeWindForce applies radial gust boost inside radius and fades after duration', () => {
  const activeGust = {
    id: 1,
    origin: { x: 0, y: 4, z: 10 },
    direction: { x: 1, y: 0, z: 0 },
    strength: 18,
    radius: 10,
    age: 0.25,
    duration: 1.5,
  };
  const inside = computeWindForce({ x: 1, y: 4.5, z: 10 }, 0.5, 1.0, [activeGust]);
  const outside = computeWindForce({ x: 25, y: 4.5, z: 10 }, 0.5, 1.0, [activeGust]);
  const expired = computeWindForce({ x: 1, y: 4.5, z: 10 }, 0.5, 1.0, [
    { ...activeGust, age: 1.6 },
  ]);

  assert.ok(inside.x > outside.x + 5, 'gust should strongly push objects within radius');
  assert.ok(inside.y > expired.y + 1, 'gust should impart gentle upward lift');
  assert.ok(Math.abs(expired.x - outside.x) < 1.5);
});

test('computeBounceImpulse launches nearby objects upward and ignores distant objects', () => {
  const near = computeBounceImpulse({ x: 1, y: 4, z: 10 }, { x: 0, y: 4, z: 10 }, 10, 8);
  const far = computeBounceImpulse({ x: 20, y: 4, z: 10 }, { x: 0, y: 4, z: 10 }, 10, 8);

  assert.ok(near !== null && near.y > 5 && near.x > 0);
  assert.equal(far, null);
});

test('classifyCollisionImpact filters soft rests and scales particle bursts on hard impacts', () => {
  const soft = classifyCollisionImpact(0.5);
  const hard = classifyCollisionImpact(6.5);

  assert.equal(soft.shouldEmit, false);
  assert.equal(soft.count, 0);
  assert.equal(hard.shouldEmit, true);
  assert.ok(hard.count >= 12);
  assert.ok(hard.intensity > 0.6);
});

test('clampToClearing constrains movement within walkable meadow bounds and gravity modes exist', () => {
  const clamped = clampToClearing(-999, 999, WALKABLE_BOUNDS);
  assert.equal(clamped.x, WALKABLE_BOUNDS.minX);
  assert.equal(clamped.z, WALKABLE_BOUNDS.maxZ);
  assert.ok(GRAVITY_VALUES.earth < GRAVITY_VALUES.breeze);
});

test('windDirectionVector maps cardinal angles accurately and reverses ambient wind force', () => {
  const north = windDirectionVector(0);
  const east = windDirectionVector(90);
  const south = windDirectionVector(180);
  const west = windDirectionVector(270);

  assert.ok(Math.abs(north.x) < 1e-6 && Math.abs(north.z + 1) < 1e-6);
  assert.ok(Math.abs(east.x - 1) < 1e-6 && Math.abs(east.z) < 1e-6);
  assert.ok(Math.abs(south.x) < 1e-6 && Math.abs(south.z - 1) < 1e-6);
  assert.ok(Math.abs(west.x + 1) < 1e-6 && Math.abs(west.z) < 1e-6);

  assert.equal(formatWindDirectionLabel(0), '北');
  assert.equal(formatWindDirectionLabel(90), '东');
  assert.equal(formatWindDirectionLabel(225), '西南');

  const eastForce = computeWindForce({ x: 0, y: 4, z: 10 }, 1.2, 0.5, [], 90);
  const westForce = computeWindForce({ x: 0, y: 4, z: 10 }, 1.2, 0.5, [], 270);
  assert.ok(eastForce.x > 0.5, '90° wind should push toward +X');
  assert.ok(westForce.x < -0.5, '270° wind should push toward -X');
});

test('computeSunLighting maps elevation and azimuth to 3D direction, intensity, and phase label', () => {
  const golden = computeSunLighting(18, 215);
  const afternoon = computeSunLighting(48, 318);
  const midday = computeSunLighting(76, 25);

  const dirLen = Math.hypot(afternoon.direction.x, afternoon.direction.y, afternoon.direction.z);
  assert.ok(Math.abs(dirLen - 1) < 1e-6, `sun direction should be unit length, got ${dirLen}`);

  assert.ok(midday.position.y > afternoon.position.y && afternoon.position.y > golden.position.y);
  assert.ok(midday.sunIntensity > golden.sunIntensity);

  assert.equal(golden.phaseLabel, '斜阳');
  assert.equal(afternoon.phaseLabel, '午后');
  assert.equal(midday.phaseLabel, '正午');

  const eastSun = computeSunLighting(35, 90);
  const westSun = computeSunLighting(35, 270);
  assert.ok(eastSun.direction.x > 0.5, '90° azimuth should place sun on +X side');
  assert.ok(westSun.direction.x < -0.5, '270° azimuth should place sun on -X side');
});

test('organic foliage archetypes generate finite multi-lobed non-ellipsoidal silhouettes across all variants', () => {
  const { bushes, cypresses, smallTrees } = generateLandscapePlacements(202604);
  const bushVariants = new Set(bushes.map((b) => b.variant));
  const cypressVariants = new Set(cypresses.map((c) => c.variant));
  const smallTreeVariants = new Set(smallTrees.map((t) => t.variant));

  assert.equal(bushVariants.size, BUSH_VARIANT_COUNT);
  assert.equal(cypressVariants.size, CYPRESS_VARIANT_COUNT);
  assert.ok(smallTreeVariants.size >= 3);

  for (let v = 0; v < BUSH_VARIANT_COUNT; v++) {
    const geo = createPuffyBushGeometry(v);
    const pos = geo.attributes.position;
    const norm = geo.attributes.normal;
    let minR = Infinity;
    let maxR = 0;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z));
      assert.ok(Number.isFinite(norm.getX(i)) && Number.isFinite(norm.getY(i)));
      const r = Math.hypot(x, y - 0.56, z);
      if (r < minR) minR = r;
      if (r > maxR) maxR = r;
    }
    // Multi-lobed silhouettes must exhibit strong radial variance (far from uniform sphere)
    assert.ok(maxR - minR > 0.45, `bush variant ${v} should be multi-lobed, got spread ${maxR - minR}`);
    geo.dispose();
  }

  for (let v = 0; v < CYPRESS_VARIANT_COUNT; v++) {
    const cGeo = createCypressGeometry(v);
    assert.ok(cGeo.attributes.position.count > 100);
    cGeo.dispose();
  }

  for (let v = 0; v <= 3; v++) {
    const tGeo = createOvalCanopyGeometry(v);
    assert.ok(tGeo.attributes.position.count > 100);
    tGeo.dispose();
  }
});

test('computeWeatherAtmosphere differentiates sunny, cloudy, rain, snow, and fog atmosphere profiles', () => {
  const sunny = computeWeatherAtmosphere('sunny', 48, 318);
  const cloudy = computeWeatherAtmosphere('cloudy', 48, 318);
  const rain = computeWeatherAtmosphere('rain', 48, 318);
  const snow = computeWeatherAtmosphere('snow', 48, 318);
  const fog = computeWeatherAtmosphere('fog', 48, 318);

  // Sunlight intensity & sun halo drop under overcast/rainy skies
  assert.ok(sunny.sunIntensity > cloudy.sunIntensity);
  assert.ok(cloudy.sunIntensity > rain.sunIntensity);
  assert.ok(sunny.sunGlowStrength > 0.9 && rain.sunGlowStrength < 0.1);

  // Morning fog brings horizon fog closest; rain closer than clear sunny sky
  assert.ok(fog.fogFar < rain.fogFar && rain.fogFar < sunny.fogFar);
  assert.ok(fog.fogNear < 20);

  // Snow preserves crisp bright ambient bounce
  assert.ok(snow.hemiIntensity > sunny.hemiIntensity);
});

test('organic meadow pond carves shallow basin below water mirror, levels rim, clears hero landmarks, and places lily pads', () => {
  const waterY = pondWaterSurfaceY();
  const bedY = groundHeightAt(POND_CENTER.x, POND_CENTER.z);
  assert.ok(bedY < waterY - 0.3, `pond bed (${bedY}) should be carved well below water surface (${waterY})`);

  // All 8 compass directions around the pond shoreline sit above water surface
  for (let i = 0; i < 8; i++) {
    const theta = (i / 8) * Math.PI * 2;
    const r = pondRadiusAtAngle(theta) * 1.25;
    const bankY = groundHeightAt(POND_CENTER.x + Math.cos(theta) * r, POND_CENTER.z + Math.sin(theta) * r);
    assert.ok(bankY > waterY, `pond shoreline at angle ${theta.toFixed(2)} (${bankY}) should sit above water (${waterY})`);
  }

  // Organic non-circular shoreline varies meaningfully across angles
  const radii = Array.from({ length: 16 }, (_, i) => pondRadiusAtAngle((i / 16) * Math.PI * 2));
  const spread = Math.max(...radii) - Math.min(...radii);
  assert.ok(spread > 1.0, `pond shoreline should be organic/non-circular (spread=${spread})`);

  // Hero subjects stay completely dry on sunlit meadow
  assert.equal(pondDistanceInfo(HERO_LANDMARKS.loneTree.x, HERO_LANDMARKS.loneTree.z).inWater, false);
  assert.equal(pondDistanceInfo(HERO_LANDMARKS.companion.x, HERO_LANDMARKS.companion.z).inWater, false);
  assert.equal(pondDistanceInfo(HERO_LANDMARKS.gentlemanStart.x, HERO_LANDMARKS.gentlemanStart.z).inWater, false);

  const { pondProps } = generateLandscapePlacements(202604);
  assert.ok(pondProps.some((p) => p.kind === 'lilypad'), 'should place floating lily pads on the pond');
  assert.ok(pondProps.some((p) => p.kind === 'blossom'), 'should place cream waterlily blossoms');
  assert.ok(pondProps.some((p) => p.kind === 'stone'), 'should place shoreline mossy stones');
  assert.ok(pondProps.some((p) => p.kind === 'reed'), 'should place shoreline reed tufts');
});

test('night mode activates starry indigo sky, moonlight, fireflies, lantern glow, and weather-aware dimming', () => {
  const dayClear = computeWeatherAtmosphere('sunny', 48, 318, 'day');
  const nightClear = computeWeatherAtmosphere('sunny', 12, 160, 'night');
  const nightRain = computeWeatherAtmosphere('rain', 12, 160, 'night');
  const nightSnow = computeWeatherAtmosphere('snow', 12, 160, 'night');

  assert.equal(dayClear.starVisibility, 0);
  assert.equal(dayClear.fireflyIntensity, 0);
  assert.equal(dayClear.lanternIntensity, 0);

  assert.equal(nightClear.timeOfDay, 'night');
  assert.equal(nightClear.phaseLabel, '低月');
  assert.ok(nightClear.starVisibility > 0.9, 'clear night should reveal twinkling stars');
  assert.ok(nightClear.fireflyIntensity > 0.9, 'clear night should activate meadow fireflies');
  assert.ok(nightClear.lanternIntensity >= 1.0, 'night should illuminate gentleman brass lantern');
  assert.ok(nightClear.sunIntensity < dayClear.sunIntensity, 'moonlight should be softer than daylight');

  assert.equal(nightRain.starVisibility, 0, 'rainy night should obscure stars');
  assert.ok(nightRain.lanternIntensity > nightClear.lanternIntensity, 'rainy night boosts cozy lantern glow');
  assert.ok(nightSnow.hemiIntensity > nightClear.hemiIntensity, 'snowy night reflects brighter moonlit bounce');
});

test('lunar phases compute accurate illumination, Chinese phase labels, and modulate night atmosphere', () => {
  const newMoon = computeMoonPhaseAppearance(0.0);
  const crescent = computeMoonPhaseAppearance(0.18);
  const firstQuarter = computeMoonPhaseAppearance(0.25);
  const waxingGibbous = computeMoonPhaseAppearance(0.38);
  const fullMoon = computeMoonPhaseAppearance(0.5);
  const lastQuarter = computeMoonPhaseAppearance(0.75);
  const waningCrescent = computeMoonPhaseAppearance(0.84);

  assert.equal(newMoon.phaseLabel, '新月');
  assert.equal(crescent.phaseLabel, '蛾眉月');
  assert.equal(firstQuarter.phaseLabel, '上弦月');
  assert.equal(waxingGibbous.phaseLabel, '盈凸月');
  assert.equal(fullMoon.phaseLabel, '满月');
  assert.equal(lastQuarter.phaseLabel, '下弦月');
  assert.equal(waningCrescent.phaseLabel, '残月');

  assert.ok(newMoon.illumination < 0.01);
  assert.ok(Math.abs(firstQuarter.illumination - 0.5) < 0.01);
  assert.ok(Math.abs(fullMoon.illumination - 1.0) < 0.01);
  assert.ok(crescent.illumination > 0.15 && crescent.illumination < 0.4);

  const fullAtmo = computeWeatherAtmosphere('sunny', 12, 160, 'night', 0.5);
  const crescentAtmo = computeWeatherAtmosphere('sunny', 12, 160, 'night', 0.18);
  const newAtmo = computeWeatherAtmosphere('sunny', 12, 160, 'night', 0.0);

  assert.ok(fullAtmo.sunIntensity > crescentAtmo.sunIntensity);
  assert.ok(crescentAtmo.sunIntensity > newAtmo.sunIntensity);
  assert.ok(newAtmo.lanternIntensity > fullAtmo.lanternIntensity, 'darker moon phases amplify lantern warmth');
  assert.ok(newAtmo.starVisibility >= fullAtmo.starVisibility, 'darker moon phases keep stars vivid');
});

test('continuous solar terms, botanical winter contrast (bare deciduous vs evergreen), and non-snow meadow dormancy', () => {
  const springDate = formatWorldDate(98);
  const summerDate = formatWorldDate(175);
  const autumnDate = formatWorldDate(285);
  const winterDate = formatWorldDate(DAYS_PER_YEAR + 15);

  assert.equal(springDate.year, 1);
  assert.equal(springDate.seasonName, '春');
  assert.equal(summerDate.seasonName, '夏');
  assert.equal(autumnDate.seasonName, '秋');
  assert.equal(winterDate.year, 2);
  assert.equal(winterDate.seasonName, '冬');
  assert.ok(winterDate.solarTerm === '小寒' || winterDate.solarTerm === '大寒');

  const summerEnv = computeSeasonalEnvironment(175);
  const winterEnv = computeSeasonalEnvironment(15);
  assert.ok(summerEnv.warmth > 0.88 && winterEnv.warmth < 0.15);
  assert.ok(winterEnv.lilyPadScale < 0.05 && summerEnv.lilyPadScale > 0.9, 'waterlilies die back in winter and unfurl in summer');
  assert.ok(winterEnv.reedHeightScale < summerEnv.reedHeightScale * 0.72, 'winter reeds shorten into dry tan stalks');

  // Verify winter meadow shifts to muted dormant straw-sage/ochre rather than bright white snow
  const wr = (winterEnv.meadowSunlitHex >> 16) & 0xff;
  const wg = (winterEnv.meadowSunlitHex >> 8) & 0xff;
  const wb = winterEnv.meadowSunlitHex & 0xff;
  assert.ok(wb < 0xc0 && wr < 0xd8, `winter meadow should be muted straw-sage, not white snow (#${winterEnv.meadowSunlitHex.toString(16)})`);

  // Deciduous vs Evergreen contrast in deep winter (day 15) vs midsummer (day 175)
  const deciduousSpec: PlantLifecycleSpec = {
    id: 1,
    category: 'smallTree',
    isDeciduous: true,
    birthDay: -600,
    maturityDays: 700,
    lifespanDays: 4000,
    snagDurationDays: 500,
    logDecayDays: 400,
    regenerates: true,
    phenologyOffsetDays: 0,
    autumnColorHex: 0xd98a2b,
    blossomColorHex: 0xf4e4d6,
    summerColorHex: 0x6ea84b,
    winterEvergreenHex: 0x355844,
    fallDirectionRad: 0.4,
    maxGrowthScale: 1.2,
  };
  const evergreenSpec: PlantLifecycleSpec = {
    ...deciduousSpec,
    id: 2,
    category: 'cypress',
    isDeciduous: false,
  };

  const decSummer = evaluatePlantState(deciduousSpec, 175);
  const decWinter = evaluatePlantState(deciduousSpec, DAYS_PER_YEAR + 15);
  const evWinter = evaluatePlantState(evergreenSpec, DAYS_PER_YEAR + 15);

  assert.ok(decSummer.foliageScale > 0.9, 'deciduous tree has full canopy in summer');
  assert.equal(decWinter.foliageScale, 0, 'deciduous tree sheds all leaves in deep winter');
  assert.equal(decWinter.showSkeleton, true, 'deciduous tree exposes bare trunk & branch skeleton in winter');
  assert.ok(evWinter.foliageScale > 0.9, 'evergreen tree retains lush foliage throughout winter');
  assert.equal(evWinter.showSkeleton, false, 'living evergreen stays clothed in needles in winter');
});

test('multi-year plant lifecycle exhibits real growth, natural death into leafless snags, toppling decay, and sapling regeneration', () => {
  const spec: PlantLifecycleSpec = {
    id: 42,
    category: 'smallTree',
    isDeciduous: true,
    birthDay: 20,
    maturityDays: 800,
    lifespanDays: 1400,
    snagDurationDays: 360,
    logDecayDays: 300,
    regenerates: true,
    phenologyOffsetDays: 0,
    autumnColorHex: 0xc96a2a,
    blossomColorHex: 0,
    summerColorHex: 0x6ba647,
    winterEvergreenHex: 0x355844,
    fallDirectionRad: 1.1,
    maxGrowthScale: 1.25,
  };

  const sapling = evaluatePlantState(spec, 160);
  const mature = evaluatePlantState(spec, 900);
  // Day 1635 is Year 5 midsummer (dayOfYear ~ 175), while plant died at day 1420 -> dead snag!
  const deadSnagInSummer = evaluatePlantState(spec, 1635);
  const fallenLog = evaluatePlantState(spec, 1900);
  // After decomposition (20 + 1400 + 360 + 300 = 2080) + 180d -> successor sapling germinates!
  const successorSapling = evaluatePlantState(spec, 2400);

  assert.equal(sapling.stage, 'sapling');
  assert.equal(mature.stage, 'mature');
  assert.ok(mature.trunkScale > sapling.trunkScale * 1.8, 'plant must genuinely grow larger over multi-year time');

  assert.equal(deadSnagInSummer.stage, 'dead_snag');
  assert.equal(deadSnagInSummer.foliageScale, 0, 'dead tree must remain leafless even in peak summer');
  assert.equal(deadSnagInSummer.showSkeleton, true, 'dead tree exposes weathered bare snag skeleton');
  assert.ok(deadSnagInSummer.trunkColorHex !== mature.trunkColorHex, 'deadwood weathers to paler silver-grey tone');

  assert.equal(fallenLog.stage, 'fallen_log');
  assert.ok(fallenLog.tiltRad > 0.3, 'decomposing fallen log leans/topples over time');

  assert.equal(successorSapling.stage, 'sapling');
  assert.ok(successorSapling.generation >= 1 && successorSapling.foliageScale > 0, 'new sapling regenerates after old tree decays');

  // Verify landscape specs include mixed deciduous/evergreen cohorts, saplings, and elders dying within 12 years
  const { bushes, cypresses, smallTrees } = generateLandscapePlacements(202604);
  const specs = generateForestEcologySpecs(bushes, cypresses, smallTrees, 202604);
  assert.ok(specs.bushSpecs.some((s) => s.isDeciduous) && specs.bushSpecs.some((s) => !s.isDeciduous));
  assert.ok(specs.smallTreeSpecs.some((s) => s.isDeciduous) && specs.smallTreeSpecs.some((s) => !s.isDeciduous));
  assert.ok(
    specs.smallTreeSpecs.some((s) => evaluatePlantState(s, 1635).stage === 'dead_snag'),
    'at least one hillside elder tree should stand as a visible dead snag in Year 5 summer',
  );
});

test('bare deciduous skeletons and dead cypress snags build rich multi-tier finite indexed 3D geometries', () => {
  for (let v = 0; v < BARE_TREE_VARIANT_COUNT; v++) {
    const bareGeo = createBareTreeSkeletonGeometry(v);
    // Upgraded 3-tier curved Catmull-Rom trunks, boughs, secondary limbs & pointed twigs have rich botanical detail
    assert.ok(bareGeo.attributes.position.count > 220, `bare tree variant ${v} should have detailed multi-tier geometry`);
    assert.ok(bareGeo.index && bareGeo.index.count > 600);
    for (let i = 0; i < bareGeo.attributes.position.count; i++) {
      assert.ok(Number.isFinite(bareGeo.attributes.position.getX(i)));
      assert.ok(Number.isFinite(bareGeo.attributes.position.getY(i)));
      assert.ok(Number.isFinite(bareGeo.attributes.position.getZ(i)));
    }
    bareGeo.dispose();

    const snagGeo = createDeadCypressSnagGeometry(v);
    assert.ok(snagGeo.attributes.position.count > 100);
    assert.ok(snagGeo.index && snagGeo.index.count > 200);
    snagGeo.dispose();

    const leafGeo = createDeciduousLeafCrownGeometry(v);
    const pos = leafGeo.attributes.position;
    const norm = leafGeo.attributes.normal;
    const corner = leafGeo.attributes.aCorner;
    const meta = leafGeo.attributes.aClusterMeta;
    assert.ok(pos.count >= 100 && pos.count % 4 === 0, `variant ${v} should contain discrete 4-vert leaf-cluster cards`);
    assert.ok(leafGeo.index && leafGeo.index.count === (pos.count / 4) * 6);
    assert.ok(corner && meta, 'leaf crown must include aCorner and aClusterMeta attributes');
    for (let i = 0; i < pos.count; i++) {
      assert.ok(Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i)));
      const nLen = Math.hypot(norm.getX(i), norm.getY(i), norm.getZ(i));
      assert.ok(Math.abs(nLen - 1) < 1e-4, `transferred crown normal should be unit length, got ${nLen}`);
      const thresh = meta.getX(i);
      assert.ok(thresh >= 0.02 && thresh <= 0.98, `cluster drop threshold out of bounds: ${thresh}`);
    }
    leafGeo.dispose();
  }
});

test('pond hydrology, winter shoreline skim-ice, floating autumn leaves, and multi-year aquatic flora stay synced with time', () => {
  const springEnv = computeSeasonalEnvironment(112); // 谷雨
  const summerEnv = computeSeasonalEnvironment(185); // 小暑
  const autumnEnv = computeSeasonalEnvironment(286); // 寒露
  const winterEnv = computeSeasonalEnvironment(16);  // 大寒

  // Water level swells in spring thaw and draws down in dry autumn
  assert.ok(springEnv.pondWaterLevelOffset > autumnEnv.pondWaterLevelOffset + 0.06);
  assert.ok(springEnv.pondWaterExtent > autumnEnv.pondWaterExtent + 0.05);

  // Translucent shoreline skim-ice forms only in deep winter (not summer/autumn)
  assert.ok(winterEnv.pondIceCoverage > 0.65 && winterEnv.pondIceCoverage < 0.85);
  assert.equal(summerEnv.pondIceCoverage, 0);
  assert.equal(autumnEnv.pondIceCoverage, 0);

  // Fallen autumn leaves float on the pond surface in autumn and vanish in midsummer
  assert.ok(autumnEnv.pondFloatingAutumnLeaves > 0.85);
  assert.equal(summerEnv.pondFloatingAutumnLeaves, 0);

  // Distinct seasonal water hues & stone moss tints
  assert.notEqual(springEnv.pondDeepDayHex, autumnEnv.pondDeepDayHex);
  assert.notEqual(summerEnv.pondDeepDayHex, winterEnv.pondDeepDayHex);
  assert.notEqual(summerEnv.pondStoneTintHex, winterEnv.pondStoneTintHex);

  // Multi-year aquatic flora growth & winter reed droop
  const yr1ReedSummer = evaluatePondFloraVigor('reed', 0, 185);
  const yr5ReedSummer = evaluatePondFloraVigor('reed', 0, DAYS_PER_YEAR * 4 + 185);
  const winterReed = evaluatePondFloraVigor('reed', 0, DAYS_PER_YEAR + 16);
  assert.ok(yr5ReedSummer.scaleFactor > yr1ReedSummer.scaleFactor, 'pond reeds grow taller & fuller over years');
  assert.ok(winterReed.winterDroopRad > 0.18 && yr1ReedSummer.winterDroopRad === 0, 'winter reeds droop while summer reeds stand tall');

  const padSummer = evaluatePondFloraVigor('pad', 1, 185);
  const padWinter = evaluatePondFloraVigor('pad', 1, DAYS_PER_YEAR + 16);
  assert.ok(padSummer.scaleFactor > 0.7 && padWinter.scaleFactor === 0, 'lily pads thrive in summer and die back underwater in winter');
});

test('deciduous canopies thin via foliageDensity without balloon shrinking, and multi-decade forests grow steadily denser', () => {
  const { bushes, cypresses, smallTrees } = generateLandscapePlacements(202604);
  const specs = generateForestEcologySpecs(bushes, cypresses, smallTrees, 202612);

  // 1. Hero lone tree thins gradually in autumn via foliageDensity while holding broad botanical crown spread (foliageScale >= 0.88)
  const summerHero = evaluatePlantState(specs.loneTreeSpec, 175); // 夏至
  const midAutumnHero = evaluatePlantState(specs.loneTreeSpec, 292); // 霜降
  const lateAutumnHero = evaluatePlantState(specs.loneTreeSpec, 308); // 立冬前
  const winterHero = evaluatePlantState(specs.loneTreeSpec, DAYS_PER_YEAR + 18); // 大寒

  assert.ok(summerHero.foliageDensity > 0.95, 'summer canopy should be dense');
  assert.ok(
    midAutumnHero.foliageDensity < summerHero.foliageDensity - 0.3 && midAutumnHero.foliageDensity > 0.2,
    `mid-autumn foliageDensity should thin organically, got ${midAutumnHero.foliageDensity}`,
  );
  assert.ok(
    lateAutumnHero.foliageDensity < midAutumnHero.foliageDensity - 0.12 && lateAutumnHero.foliageDensity > 0.04,
    `late-autumn foliageDensity should continue thinning, got ${lateAutumnHero.foliageDensity}`,
  );
  assert.ok(
    midAutumnHero.foliageScale >= 0.88 && lateAutumnHero.foliageScale >= 0.88,
    `autumn canopy spread must stay broad instead of shrinking like a balloon (got ${midAutumnHero.foliageScale}, ${lateAutumnHero.foliageScale})`,
  );
  assert.equal(winterHero.foliageDensity, 0, 'winter deciduous tree sheds all leaves');
  assert.equal(winterHero.foliageScale, 0);

  // 2. Long lifespans + progressive forest recruitment: Year 22 forest has substantially more living trees & taller stature than Year 1
  const countLivingAt = (day: number) => {
    const allSpecs = [...specs.bushSpecs, ...specs.cypressSpecs, ...specs.smallTreeSpecs, specs.loneTreeSpec];
    let living = 0;
    let dead = 0;
    let totalStature = 0;
    for (const s of allSpecs) {
      const st = evaluatePlantState(s, day);
      if (st.stage === 'sapling' || st.stage === 'growing' || st.stage === 'mature' || st.stage === 'senescent') {
        living++;
        totalStature += st.trunkScale;
      } else if (st.stage === 'dead_snag' || st.stage === 'fallen_log') {
        dead++;
      }
    }
    return { living, dead, totalStature };
  };

  const yr1Summer = countLivingAt(175);
  const yr10Summer = countLivingAt(DAYS_PER_YEAR * 9 + 175);
  const yr22Summer = countLivingAt(DAYS_PER_YEAR * 21 + 175);

  assert.ok(
    yr10Summer.living > yr1Summer.living + 30,
    `Year 10 forest (${yr10Summer.living}) should have noticeably more living trees than Year 1 (${yr1Summer.living})`,
  );
  assert.ok(
    yr22Summer.living > yr1Summer.living + 80,
    `Year 22 forest (${yr22Summer.living}) should have substantially more living trees than Year 1 (${yr1Summer.living})`,
  );
  assert.ok(
    yr22Summer.totalStature > yr1Summer.totalStature * 1.45,
    'cumulative forest canopy biomass/stature should grow dramatically denser over decades',
  );
  assert.ok(
    yr22Summer.dead < yr22Summer.living * 0.12,
    `natural elder mortality should stay modest (${yr22Summer.dead} snags vs ${yr22Summer.living} living)`,
  );
});

test('tree wind sway target stays still at zero wind, scales with wind strength, and reverses with wind direction', () => {
  const calm = computeTreeWindSwayTarget(0, 90, 2.5);
  assert.equal(calm.targetX, 0);
  assert.equal(calm.targetZ, 0);

  // East wind (90° -> +X) leans tree toward +X (rotZ < 0); West wind (270° -> -X) leans toward -X (rotZ > 0)
  const eastGentle = computeTreeWindSwayTarget(0.7, 90, 1.0);
  const eastStrong = computeTreeWindSwayTarget(2.4, 90, 1.0);
  const westStrong = computeTreeWindSwayTarget(2.4, 270, 1.0);
  assert.ok(eastGentle.targetZ < -0.02, `east breeze should lean tree toward +X (rotZ < 0), got ${eastGentle.targetZ}`);
  assert.ok(
    Math.abs(eastStrong.targetZ) > Math.abs(eastGentle.targetZ) * 2.5,
    'strong wind should produce substantially larger tree lean than gentle breeze',
  );
  assert.ok(westStrong.targetZ > 0.08, `west gale should lean tree toward -X (rotZ > 0), got ${westStrong.targetZ}`);

  // North wind (0° -> -Z) leans toward -Z (rotX < 0); South wind (180° -> +Z) leans toward +Z (rotX > 0)
  const northStrong = computeTreeWindSwayTarget(2.0, 0, 0.5);
  const southStrong = computeTreeWindSwayTarget(2.0, 180, 0.5);
  assert.ok(northStrong.targetX < -0.08, `north wind should tilt tree toward -Z, got ${northStrong.targetX}`);
  assert.ok(southStrong.targetX > 0.08, `south wind should tilt tree toward +Z, got ${southStrong.targetX}`);
});

test('directional shadow rig covers all visible valley trees across afternoon, noon, and low-sun angles', () => {
  const { bushes, cypresses, smallTrees } = generateLandscapePlacements(202604);
  const visibleTrees = [...bushes, ...cypresses, ...smallTrees].filter(
    (p) => Math.abs(p.x) <= 50 && p.z >= -60 && p.z <= 23,
  );
  assert.ok(visibleTrees.length > 500, 'should test the full visible woodland');

  const angles: Array<[number, number]> = [
    [48, 318], // default afternoon
    [72, 180], // high noon
    [15, 110], // low golden sunrise
  ];

  for (const [elev, azim] of angles) {
    const sun = computeSunLighting(elev, azim);
    const rig = computeSunShadowRig(sun.direction);
    // Construct orthonormal light-camera basis (forward from position to target)
    const fx = rig.target.x - rig.position.x;
    const fy = rig.target.y - rig.position.y;
    const fz = rig.target.z - rig.position.z;
    const fLen = Math.hypot(fx, fy, fz);
    const fwd = { x: fx / fLen, y: fy / fLen, z: fz / fLen };
    // right = normalize(cross(fwd, up))
    const rx0 = -fwd.z;
    const rz0 = fwd.x;
    const rLen = Math.hypot(rx0, rz0) || 1;
    const right = { x: rx0 / rLen, y: 0, z: rz0 / rLen };
    // up = cross(right, fwd)
    const up = {
      x: right.y * fwd.z - right.z * fwd.y,
      y: right.z * fwd.x - right.x * fwd.z,
      z: right.x * fwd.y - right.y * fwd.x,
    };

    let insideCount = 0;
    for (const p of visibleTrees) {
      const y = groundHeightAt(p.x, p.z);
      const dx = p.x - rig.position.x;
      const dy = y - rig.position.y;
      const dz = p.z - rig.position.z;
      const depth = dx * fwd.x + dy * fwd.y + dz * fwd.z;
      const u = dx * right.x + dy * right.y + dz * right.z;
      const v = dx * up.x + dy * up.y + dz * up.z;
      if (
        depth >= rig.near &&
        depth <= rig.far &&
        Math.abs(u) <= rig.halfExtent &&
        Math.abs(v) <= rig.halfExtent
      ) {
        insideCount++;
      }
    }
    const coverage = insideCount / visibleTrees.length;
    assert.ok(
      coverage >= 0.99,
      `shadow frustum at elev=${elev} azim=${azim} should cover >=99% of visible valley trees, got ${(coverage * 100).toFixed(1)}%`,
    );
  }
});

test('newly growing recruitment trees randomize across seeds while preserving clearances, and regenerated trees disperse from dead stumps', () => {
  const runA = generateLandscapePlacements(202604, 11111);
  const runB = generateLandscapePlacements(202604, 99999);

  // 1. Newly sprouting woodland bushes, cypresses, and sunlit hillside saplings differ cleanly across sessions
  const recruitsBushA = runA.bushes.filter((b) => b.isRecruitment);
  const recruitsBushB = runB.bushes.filter((b) => b.isRecruitment);
  const recruitsHillA = runA.smallTrees.filter((t) => t.isRecruitment);
  const recruitsHillB = runB.smallTrees.filter((t) => t.isRecruitment);
  const recruitsCypA = runA.cypresses.filter((c) => c.isRecruitment);
  const recruitsCypB = runB.cypresses.filter((c) => c.isRecruitment);

  assert.ok(recruitsBushA.length > 150 && recruitsBushB.length > 150, 'should generate abundant woodland recruits');
  assert.ok(recruitsHillA.length >= 8 && recruitsHillB.length >= 8, 'should generate randomized hillside recruits');
  assert.ok(recruitsCypA.length >= 20 && recruitsCypB.length >= 20, 'should generate randomized cypress recruits');

  // Verify hillside newly sprouting tree positions actually change between runs
  let movedHillCount = 0;
  for (let i = 0; i < Math.min(recruitsHillA.length, recruitsHillB.length); i++) {
    if (Math.hypot(recruitsHillA[i].x - recruitsHillB[i].x, recruitsHillA[i].z - recruitsHillB[i].z) > 1.0) {
      movedHillCount++;
    }
  }
  assert.ok(
    movedHillCount >= Math.min(recruitsHillA.length, recruitsHillB.length) - 1,
    `hillside recruitment trees should spawn in different positions across sessions (${movedHillCount} moved)`,
  );

  // Verify woodland newly sprouting trees stay out of clearings, pond, and hero subjects
  for (const b of [...recruitsBushA, ...recruitsBushB]) {
    assert.equal(isInsideOpenMeadow(b.x, b.z), false, 'recruitment woodland tree must not block open meadow');
    assert.equal(isNearHeroSubject(b.x, b.z, 4.4), false, 'recruitment woodland tree must stay clear of hero subjects');
    assert.equal(isNearPond(b.x, b.z, 3.5), false, 'recruitment woodland tree must stay clear of pond');
  }

  // 2. Generational seed dispersal shifts next-generation saplings away from dead stumps and keeps them grounded
  const gen0 = computeGenerationSeedDispersal(1.4, -22.8, 2.1, 42, 0, 'smallTree', 11111);
  assert.equal(gen0.x, 1.4);
  assert.equal(gen0.z, -22.8);

  const gen1 = computeGenerationSeedDispersal(1.4, -22.8, 2.1, 42, 1, 'smallTree', 11111);
  const gen2 = computeGenerationSeedDispersal(1.4, -22.8, 2.1, 42, 2, 'smallTree', 11111);
  const gen1Repeat = computeGenerationSeedDispersal(1.4, -22.8, 2.1, 42, 1, 'smallTree', 11111);

  assert.ok(Math.hypot(gen1.x - 1.4, gen1.z - -22.8) >= 1.7, 'gen1 sapling should disperse away from dead parent stump');
  assert.ok(Math.hypot(gen2.x - gen1.x, gen2.z - gen1.z) > 0.5, 'gen2 sapling should disperse to another spot');
  assert.equal(gen1.x, gen1Repeat.x, 'same (seed, id, generation) must stay stable during timeline scrubbing');
  assert.equal(gen1.groundY, groundHeightAt(gen1.x, gen1.z), 'dispersed sapling must sit flush on terrain');
  assert.equal(isNearHeroSubject(gen1.x, gen1.z, 4.4), false);
  assert.equal(isNearPond(gen1.x, gen1.z, 3.5), false);
});

test('initial Year-1 trees across woodland, cypresses, hillside, and hero tree visibly grow over decades instead of freezing', () => {
  const { bushes, cypresses, smallTrees } = generateLandscapePlacements(202604, 54321);
  const { bushSpecs, cypressSpecs, smallTreeSpecs, loneTreeSpec } = generateForestEcologySpecs(
    bushes,
    cypresses,
    smallTrees,
    54321,
  );

  const dayYr1 = INITIAL_WORLD_DAY;
  const dayYr15 = INITIAL_WORLD_DAY + DAYS_PER_YEAR * 14;
  const dayYr28 = INITIAL_WORLD_DAY + DAYS_PER_YEAR * 27;

  // Check every initial living tree that survives cleanly to Year 28 (excludes unborn recruits & dying elders)
  const checkCategory = (label: string, specs: PlantLifecycleSpec[]) => {
    let survivedInitial = 0;
    let strongGrowers = 0;
    let continuedAdultGrowers = 0;
    let sumYr1 = 0;

    for (const spec of specs) {
      const s1 = evaluatePlantState(spec, dayYr1);
      const s15 = evaluatePlantState(spec, dayYr15);
      const s28 = evaluatePlantState(spec, dayYr28);
      const aliveAll =
        s1.generation === 0 &&
        s28.generation === 0 &&
        s1.trunkScale > 0.1 &&
        (s28.stage === 'growing' || s28.stage === 'mature' || s28.stage === 'senescent');
      if (!aliveAll) continue;

      survivedInitial++;
      sumYr1 += s1.trunkScale;
      if (s15.trunkScale >= s1.trunkScale * 1.25) {
        strongGrowers++;
      }
      if (s28.trunkScale > s15.trunkScale * 1.03) {
        continuedAdultGrowers++;
      }
    }

    assert.ok(survivedInitial > 0, `${label} should have surviving initial Year-1 trees`);
    const growRatio = strongGrowers / survivedInitial;
    const adultGrowRatio = continuedAdultGrowers / survivedInitial;
    const meanYr1 = sumYr1 / survivedInitial;

    assert.ok(
      growRatio >= 0.95,
      `${label}: at least 95% of surviving initial trees must visibly grow >=25% by Year 15 (got ${(growRatio * 100).toFixed(1)}%)`,
    );
    assert.ok(
      adultGrowRatio >= 0.90,
      `${label}: at least 90% of surviving initial trees must keep expanding from Year 15 to Year 28 (got ${(adultGrowRatio * 100).toFixed(1)}%)`,
    );
    assert.ok(
      meanYr1 >= 0.55 && meanYr1 <= 0.98,
      `${label}: Year-1 opening stature should stay lush and balanced (got mean ${meanYr1.toFixed(2)})`,
    );
  };

  checkCategory('woodland bushes/broadleafs', bushSpecs);
  checkCategory('foreground shrubs', bushSpecs.slice(0, 8));
  checkCategory('cypress spires', cypressSpecs);
  checkCategory('sunlit hillside trees', smallTreeSpecs);
  checkCategory('hero lone tree', [loneTreeSpec]);

  // Specifically verify signature cypress (index 0) and sunlit hillside trees 0, 2, 3, 4, 6, 7 all visibly grow!
  const sigCyp1 = evaluatePlantState(cypressSpecs[0], dayYr1).trunkScale;
  const sigCyp28 = evaluatePlantState(cypressSpecs[0], dayYr28).trunkScale;
  assert.ok(
    sigCyp28 >= sigCyp1 * 1.45,
    `signature cypress should grow noticeably from Year 1 (${sigCyp1.toFixed(2)}) to Year 28 (${sigCyp28.toFixed(2)})`,
  );

  for (const idx of [0, 2, 3, 4, 6, 7]) {
    const t1 = evaluatePlantState(smallTreeSpecs[idx], dayYr1).trunkScale;
    const t28 = evaluatePlantState(smallTreeSpecs[idx], dayYr28).trunkScale;
    assert.ok(
      t28 >= t1 * 1.4,
      `initial hillside tree #${idx} should visibly grow from Year 1 (${t1.toFixed(2)}) to Year 28 (${t28.toFixed(2)})`,
    );
  }
});

test('apple trees blossom in spring, grow green-to-red apples through summer and autumn, drop in late autumn, and rest bare in winter', () => {
  const layoutA = generateLandscapePlacements(202604, 1001);
  const layoutB = generateLandscapePlacements(202604, 9009);
  assert.ok(layoutA.appleTrees.length >= 10, 'should place curated Year-1 plus recruitment apple trees');

  // Every apple tree stays clear of pond & lone tree
  for (const at of layoutA.appleTrees) {
    assert.equal(isNearPond(at.x, at.z, 2.2), false, `apple tree (${at.x},${at.z}) must stay clear of pond`);
    assert.ok(
      Math.hypot(at.x - HERO_LANDMARKS.loneTree.x, at.z - HERO_LANDMARKS.loneTree.z) >= 3.5,
      'apple trees must stay well clear of the hero lone tree',
    );
  }

  // Recruitment apple saplings randomize positions across different session seeds
  const recruitsA = layoutA.appleTrees.filter((t) => t.isRecruitment);
  const recruitsB = layoutB.appleTrees.filter((t) => t.isRecruitment);
  assert.ok(recruitsA.length >= 4 && recruitsB.length >= 4);
  assert.ok(
    recruitsA.some((a, i) => Math.hypot(a.x - recruitsB[i].x, a.z - recruitsB[i].z) > 1.0),
    'recruitment apple trees should sprout in randomized positions across seeds',
  );

  // Validate ecological specs & annual phenological journey on a bearing apple tree
  const { appleTreeSpecs } = generateForestEcologySpecs(
    layoutA.bushes,
    layoutA.cypresses,
    layoutA.smallTrees,
    202612,
    layoutA.appleTrees,
  );
  assert.equal(appleTreeSpecs.length, layoutA.appleTrees.length);

  const heroApple = appleTreeSpecs[0];
  const yr2 = DAYS_PER_YEAR;
  const winterSt = evaluatePlantState(heroApple, yr2 + 18); // 大寒
  const springSt = evaluatePlantState(heroApple, yr2 + 98); // 清明
  const summerSt = evaluatePlantState(heroApple, yr2 + 172); // 夏至
  const autumnSt = evaluatePlantState(heroApple, yr2 + 278); // 寒露
  const lateAutumnSt = evaluatePlantState(heroApple, yr2 + 332); // 小雪后

  const winterP = evaluateApplePhenology(heroApple, yr2 + 18, winterSt);
  const springP = evaluateApplePhenology(heroApple, yr2 + 98, springSt);
  const summerP = evaluateApplePhenology(heroApple, yr2 + 172, summerSt);
  const autumnP = evaluateApplePhenology(heroApple, yr2 + 278, autumnSt);
  const lateAutumnP = evaluateApplePhenology(heroApple, yr2 + 332, lateAutumnSt);

  // Winter dormancy: completely bare, zero blossoms, zero fruit
  assert.equal(winterSt.foliageDensity, 0, 'apple tree drops all leaves in winter');
  assert.equal(winterP.blossomScale, 0);
  assert.equal(winterP.fruitScale, 0);

  // Spring blossom flush (清明): lush blossoms, zero fruit yet
  assert.ok(springP.blossomScale > 0.7 && springP.blossomDensity > 0.7, 'apple tree blooms richly in spring');
  assert.equal(springP.fruitScale, 0, 'apples should not appear before spring blossoms finish');

  // Early-to-mid summer (夏至): blossoms gone, small young green apples growing
  assert.equal(summerP.blossomScale, 0, 'spring blossoms should fade cleanly by summer');
  assert.ok(summerP.fruitScale > 0.45 && summerP.fruitDensity > 0.7, 'young green apples form in summer');
  assert.ok(summerP.fruitRipeness < 0.25, 'midsummer apples should still be green/unripe');

  // Autumn harvest (寒露): plump crimson-red ripe apples!
  assert.ok(autumnP.fruitScale > summerP.fruitScale, 'autumn apples swell larger than early summer fruit');
  assert.ok(autumnP.fruitRipeness > 0.9, 'autumn apples ripen fully');
  const redR = (autumnP.fruitColorHex >> 16) & 0xff;
  const redG = (autumnP.fruitColorHex >> 8) & 0xff;
  const greenR = (summerP.fruitColorHex >> 16) & 0xff;
  const greenG = (summerP.fruitColorHex >> 8) & 0xff;
  assert.ok(greenG > greenR, 'summer apples must be visibly green');
  assert.ok(redR > redG * 2.0, 'ripe autumn apples must be vividly crimson red');

  // Late autumn / early winter: apples drop cleanly off branches
  assert.equal(lateAutumnP.fruitScale, 0);
  assert.equal(lateAutumnP.fruitDensity, 0);

  // Maturity gating: young Year-1 apple sapling (index 2) does not bloom or bear fruit until older
  const youngSaplingSpec = appleTreeSpecs[2];
  const saplingYr1Spring = evaluatePlantState(youngSaplingSpec, 98);
  assert.equal(saplingYr1Spring.stage, 'sapling');
  assert.equal(evaluateApplePhenology(youngSaplingSpec, 98, saplingYr1Spring).blossomScale, 0);
  const matureYr6Autumn = evaluatePlantState(youngSaplingSpec, DAYS_PER_YEAR * 5 + 278);
  assert.ok(
    evaluateApplePhenology(youngSaplingSpec, DAYS_PER_YEAR * 5 + 278, matureYr6Autumn).fruitScale > 0.7,
    'young apple sapling matures and bears ripe apples in later years',
  );

  // Validate all 3D apple tree geometries (skeleton, leaf crown, 5-petal blossoms, hanging apples)
  for (let v = 0; v < APPLE_TREE_VARIANT_COUNT; v++) {
    const skel = createAppleTreeSkeletonGeometry(v);
    const leaf = createAppleLeafCrownGeometry(v);
    const blossom = createAppleBlossomGeometry(v);
    const fruit = createAppleFruitGeometry(v);

    assert.ok(skel.attributes.position.count > 220);
    assert.ok(leaf.attributes.position.count >= 100 && leaf.attributes.aClusterMeta);
    assert.ok(blossom.attributes.position.count > 600);
    assert.ok(blossom.attributes.aPivot && blossom.attributes.aOrganMeta && blossom.attributes.color);
    assert.ok(fruit.attributes.position.count > 600);
    assert.ok(fruit.attributes.aPivot && fruit.attributes.aOrganMeta && fruit.attributes.color);

    for (const geo of [skel, leaf, blossom, fruit]) {
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        assert.ok(Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i)));
      }
      geo.dispose();
    }
  }

  // Verify generational seed dispersal keeps regenerating apple trees in valid sunlit orchard zones
  const dispersed = computeGenerationSeedDispersal(-6.1, 9.0, 0.45, heroApple.id, 1, 'appleTree', 202612);
  assert.ok(Number.isFinite(dispersed.groundY));
  assert.equal(isNearPond(dispersed.x, dispersed.z, 2.2), false);
});

test('ripe apples naturally detach after ripening, fall and bounce onto sloped grass, accumulate as windfall, and fade before winter', () => {
  const layout = generateLandscapePlacements(202604, 202612);
  const { appleTreeSpecs } = generateForestEcologySpecs(
    layout.bushes,
    layout.cypresses,
    layout.smallTrees,
    202612,
    layout.appleTrees,
  );
  const heroApple = appleTreeSpecs[0];
  const yr2 = DAYS_PER_YEAR;

  const evalDay = (d: number) => {
    const st = evaluatePlantState(heroApple, d);
    return evaluateApplePhenology(heroApple, d, st);
  };

  const summer = evalDay(yr2 + 172); // 夏至 (young green apples)
  const equinox = evalDay(yr2 + 258); // 秋分 (just ripening)
  const coldDew = evalDay(yr2 + 278); // 寒露 (actively dropping ripe apples)
  const frostFall = evalDay(yr2 + 296); // 霜降 (heavy windfall on grass, thinning canopy)
  const startWinter = evalDay(yr2 + 314); // 立冬 (almost all fruit dropped onto turf)
  const deepWinter = evalDay(yr2 + 365 + 18); // 大寒 (clean bare winter soil)

  assert.equal(summer.fruitDropProgress, 0, 'unripe summer apples must not detach');
  assert.equal(summer.fallenGroundDensity, 0, 'no fallen apples on summer grass');

  assert.ok(
    coldDew.fruitDropProgress > equinox.fruitDropProgress &&
      frostFall.fruitDropProgress > coldDew.fruitDropProgress &&
      startWinter.fruitDropProgress > frostFall.fruitDropProgress,
    'fruitDropProgress must advance monotonically after ripening',
  );
  assert.ok(
    frostFall.fruitDensity < equinox.fruitDensity - 0.35,
    'canopy apple density must thin as ripe apples detach',
  );
  assert.ok(
    frostFall.fallenGroundDensity > 0.72,
    `frost-fall windfall apples should clearly populate the turf, got ${frostFall.fallenGroundDensity}`,
  );
  assert.equal(deepWinter.fruitDensity, 0, 'no hanging apples in deep winter');
  assert.equal(deepWinter.fallenGroundDensity, 0, 'fallen apples return cleanly to soil before deep winter');

  // Verify ballistic fall, soft meadow bounce, downhill roll, and settled rest height
  const body = {
    x: 0,
    y: 7.4,
    z: 0,
    vx: 0.2,
    vy: -0.1,
    vz: 0,
    rotX: 0,
    rotY: 0,
    rotZ: 0,
    radius: 0.15,
    grounded: false,
  };
  const groundY = 4.5;
  const slopedNormal = { x: 0.14, y: 0.99, z: 0.04 };
  let sawBounce = false;
  let sawSettled = false;

  for (let step = 0; step < 300; step++) {
    const res = stepFallingApplePhysics(
      body,
      1 / 60,
      GRAVITY_VALUES.earth,
      0.6,
      -0.2,
      groundY,
      slopedNormal,
    );
    if (res.bounced) sawBounce = true;
    if (res.settled) {
      sawSettled = true;
      break;
    }
  }

  assert.equal(sawBounce, true, 'falling apple should bounce softly upon hitting the meadow');
  assert.ok(body.x > 0.35, `apple should drift and roll downhill along positive slope normal, got x=${body.x}`);
  assert.ok(
    Math.abs(body.y - (groundY + body.radius * 0.84)) < 0.02,
    `apple should rest flush on grass at groundY + r*0.84, got y=${body.y}`,
  );
  // On a steep slope it may keep gently rolling slowly; on flat turf it settles completely
  const flatBody = {
    x: 0,
    y: 6.2,
    z: 0,
    vx: 0.15,
    vy: 0,
    vz: 0,
    rotX: 0,
    rotY: 0,
    rotZ: 0,
    radius: 0.15,
    grounded: false,
  };
  for (let step = 0; step < 360; step++) {
    const res = stepFallingApplePhysics(
      flatBody,
      1 / 60,
      GRAVITY_VALUES.earth,
      0,
      0,
      groundY,
      { x: 0, y: 1, z: 0 },
    );
    if (res.settled) {
      sawSettled = true;
      break;
    }
  }
  assert.equal(sawSettled, true, 'apple should settle to rest on flat meadow grass');
  assert.ok(Math.abs(flatBody.y - (groundY + flatBody.radius * 0.84)) < 1e-4);

  // Verify shared branch anchors and standalone sculpted apple mesh
  for (let v = 0; v < APPLE_TREE_VARIANT_COUNT; v++) {
    const anchors = getAppleFruitLocalAnchors(v);
    assert.ok(anchors.length >= 16, `variant ${v} should provide deterministic hanging apple anchors`);
    for (const a of anchors) {
      assert.ok(Number.isFinite(a.pivot.x) && Number.isFinite(a.pivot.y) && Number.isFinite(a.pivot.z));
      assert.ok(a.dropThreshold >= 0.04 && a.dropThreshold <= 0.96);
    }
  }

  const singleGeo = createSingleAppleMeshGeometry(1.0);
  assert.ok(singleGeo.attributes.position.count > 120);
  assert.ok(singleGeo.attributes.normal && singleGeo.attributes.color);
  for (let i = 0; i < singleGeo.attributes.position.count; i++) {
    assert.ok(Number.isFinite(singleGeo.attributes.position.getX(i)));
    assert.ok(Number.isFinite(singleGeo.attributes.position.getY(i)));
    assert.ok(Number.isFinite(singleGeo.attributes.position.getZ(i)));
  }
  singleGeo.dispose();
});

test('fallen apples visibly rot brown, flatten/shrivel, and disappear shortly after dropping', () => {
  const freshRed = 0xd93a2e;
  const duration = 4.5;

  const landed = computeFallenAppleRotState(0, duration, freshRed);
  const midRot = computeFallenAppleRotState(duration * 0.52, duration, freshRed);
  const lateShrivel = computeFallenAppleRotState(duration * 0.85, duration, freshRed);
  const gone = computeFallenAppleRotState(duration, duration, freshRed);

  // Immediately on landing: intact full size, fresh crimson red
  assert.equal(landed.disappeared, false);
  assert.equal(landed.scaleX, 1);
  assert.equal(landed.scaleY, 1);
  assert.equal(landed.colorHex, freshRed);

  // Mid-rot: visibly darkened from bright red into soft rotting brown and vertically flattened
  const landedR = (landed.colorHex >> 16) & 0xff;
  const midR = (midRot.colorHex >> 16) & 0xff;
  assert.equal(midRot.disappeared, false);
  assert.ok(midR < landedR - 60, `mid-rot red channel should darken into brown (fresh=${landedR}, mid=${midR})`);
  assert.ok(midRot.scaleY < 0.82, `rotting apple should soften & flatten vertically, got scaleY=${midRot.scaleY}`);

  // Late shrivel: shrinking rapidly toward soil before vanishing
  assert.equal(lateShrivel.disappeared, false);
  assert.ok(lateShrivel.scaleX < 0.45 && lateShrivel.scaleY < 0.32);

  // Fully decomposed & gone right after the short rot duration
  assert.equal(gone.disappeared, true);
  assert.equal(gone.scaleX, 0);
  assert.equal(gone.scaleY, 0);

  // Per-slot ecological windfall window: stays visible only briefly (WINDFALL_ROT_DAYS) after dropping
  const slotRatio = 0.5; // drops at day 254 + 31 = 285
  const beforeDrop = evaluateWindfallSlotDecay(282, slotRatio, WINDFALL_ROT_DAYS);
  const freshOnTurf = evaluateWindfallSlotDecay(286, slotRatio, WINDFALL_ROT_DAYS);
  const rottingOnTurf = evaluateWindfallSlotDecay(285 + WINDFALL_ROT_DAYS * 0.65, slotRatio, WINDFALL_ROT_DAYS);
  const rottedAway = evaluateWindfallSlotDecay(285 + WINDFALL_ROT_DAYS + 0.5, slotRatio, WINDFALL_ROT_DAYS);

  assert.equal(beforeDrop.active, false);
  assert.equal(freshOnTurf.active, true);
  assert.ok(freshOnTurf.rotProgress < 0.2);
  assert.equal(rottingOnTurf.active, true);
  assert.ok(rottingOnTurf.rotProgress > 0.6);
  assert.equal(rottedAway.active, false, 'windfall apple must disappear shortly after dropping instead of lingering all autumn');
});

test('snow accumulates during snowfall and melts after stopping at a rate driven by temperature and sunlight', () => {
  // 1. Snow piles up steadily during snowfall (faster in cold winter air than warm summer air)
  let winterDepth = 0;
  let summerDepth = 0;
  for (let i = 0; i < 60; i++) {
    winterDepth = stepSnowAccumulation(winterDepth, 0.1, {
      weather: 'snow',
      timeOfDay: 'day',
      sunElevationDeg: 28,
      seasonalWarmth: 0.1,
    }).snowDepth;
    summerDepth = stepSnowAccumulation(summerDepth, 0.1, {
      weather: 'snow',
      timeOfDay: 'day',
      sunElevationDeg: 58,
      seasonalWarmth: 0.9,
    }).snowDepth;
  }
  assert.ok(winterDepth > 0.6 && winterDepth <= 1, `cold snowfall should build deep snow, got ${winterDepth}`);
  assert.ok(winterDepth > summerDepth, 'colder temperatures should accumulate snow faster than warm air');

  // 2. After snowfall stops, warm bright high sun melts much faster than cold winter sun or cloudy/night skies
  const meltUnder = (
    weather: 'sunny' | 'cloudy' | 'rain',
    timeOfDay: 'day' | 'night',
    sunElevationDeg: number,
    seasonalWarmth: number,
  ) => {
    let depth = 0.85;
    let maxMeltRate = 0;
    for (let i = 0; i < 40; i++) {
      const res = stepSnowAccumulation(depth, 0.1, {
        weather,
        timeOfDay,
        sunElevationDeg,
        seasonalWarmth,
      });
      depth = res.snowDepth;
      maxMeltRate = Math.max(maxMeltRate, res.meltRate);
    }
    return { depth, maxMeltRate };
  };

  const warmNoonSun = meltUnder('sunny', 'day', 72, 0.92);
  const warmLowSun = meltUnder('sunny', 'day', 16, 0.92);
  const coldWinterSun = meltUnder('sunny', 'day', 30, 0.08);
  const coldCloudy = meltUnder('cloudy', 'day', 30, 0.08);
  const coldNight = meltUnder('sunny', 'night', 30, 0.08);

  assert.ok(warmNoonSun.maxMeltRate > 0.08, 'warm bright sunshine should produce active snowmelt');
  assert.ok(
    warmNoonSun.depth < warmLowSun.depth - 0.15,
    'higher sunlight elevation must melt snow faster than low weak sun',
  );
  assert.ok(
    warmNoonSun.depth < coldWinterSun.depth - 0.2,
    'warm temperatures must melt snow faster than cold winter air',
  );
  assert.ok(
    coldWinterSun.depth < coldCloudy.depth && coldCloudy.depth < coldNight.depth,
    'direct sun should melt faster than overcast sky, and night should preserve snow longest',
  );
  assert.ok(coldNight.depth > 0.80, 'freezing night should barely melt accumulated snow');

  // Eventually melts cleanly back to 0 without going negative
  let cleared = 0.85;
  for (let i = 0; i < 200; i++) {
    cleared = stepSnowAccumulation(cleared, 0.1, {
      weather: 'sunny',
      timeOfDay: 'day',
      sunElevationDeg: 68,
      seasonalWarmth: 0.9,
    }).snowDepth;
  }
  assert.equal(cleared, 0);
});

test('pond water rises and overflows onto meadow grass during rain, recedes after rain, and drops during prolonged drought', () => {
  // 1. Rainfall raises pond level past overflow threshold and drives meadow overflow runoff
  let state = { waterDelta: 0, drySeconds: 0, overflowExtent: 0 };
  for (let i = 0; i < 90; i++) {
    state = stepPondHydrology(state, 0.1, {
      weather: 'rain',
      timeOfDay: 'day',
      sunElevationDeg: 45,
      seasonalWarmth: 0.7,
      snowMeltRate: 0,
    });
  }
  assert.ok(
    state.waterDelta > POND_OVERFLOW_THRESHOLD + 0.08 && state.waterDelta <= POND_MAX_WATER_DELTA,
    `sustained rain should raise pond well above overflow lip, got ${state.waterDelta}`,
  );
  assert.ok(state.overflowExtent > 0.85, `overflow runoff should spill broadly onto meadow grass, got ${state.overflowExtent}`);
  assert.ok(
    computePondEffectiveExtent(1.0, state.waterDelta) > 1.15,
    'rain-swollen pond extent should expand over shoreline stones',
  );

  // 2. After rain stops, excess overflow recedes smoothly off the meadow back into the pond
  for (let i = 0; i < 100; i++) {
    state = stepPondHydrology(state, 0.1, {
      weather: 'sunny',
      timeOfDay: 'day',
      sunElevationDeg: 55,
      seasonalWarmth: 0.75,
      snowMeltRate: 0,
    });
  }
  assert.ok(state.waterDelta < POND_OVERFLOW_THRESHOLD, 'post-rain pond should recede below overflow lip');
  assert.ok(state.overflowExtent < 0.08, `overflow sheet should recede cleanly off grass, got ${state.overflowExtent}`);

  // 3. Prolonged dry weather steadily drops pond water level and shrinks its effective extent
  let hotSunnyDrought = { waterDelta: 0, drySeconds: 0, overflowExtent: 0 };
  let coolCloudyDrought = { waterDelta: 0, drySeconds: 0, overflowExtent: 0 };
  for (let i = 0; i < 120; i++) {
    hotSunnyDrought = stepPondHydrology(hotSunnyDrought, 0.1, {
      weather: 'sunny',
      timeOfDay: 'day',
      sunElevationDeg: 70,
      seasonalWarmth: 0.92,
      snowMeltRate: 0,
    });
    coolCloudyDrought = stepPondHydrology(coolCloudyDrought, 0.1, {
      weather: 'cloudy',
      timeOfDay: 'night',
      sunElevationDeg: 20,
      seasonalWarmth: 0.12,
      snowMeltRate: 0,
    });
  }
  assert.ok(
    hotSunnyDrought.waterDelta < coolCloudyDrought.waterDelta - 0.10,
    `warm sunny drought (${hotSunnyDrought.waterDelta.toFixed(3)}) should evaporate pond noticeably faster than cool cloudy night (${coolCloudyDrought.waterDelta.toFixed(3)})`,
  );
  for (let i = 0; i < 40; i++) {
    hotSunnyDrought = stepPondHydrology(hotSunnyDrought, 0.1, {
      weather: 'sunny',
      timeOfDay: 'day',
      sunElevationDeg: 70,
      seasonalWarmth: 0.92,
      snowMeltRate: 0,
    });
  }
  assert.ok(
    hotSunnyDrought.waterDelta < -0.20 && hotSunnyDrought.waterDelta >= POND_MIN_WATER_DELTA,
    `prolonged dry sunny spell should visibly drop pond water level, got ${hotSunnyDrought.waterDelta}`,
  );
  assert.ok(
    computePondEffectiveExtent(1.0, hotSunnyDrought.waterDelta) < 0.72,
    'drought pond extent should visibly shrink inward into the basin',
  );
});

test('adjustable snowfall and rainfall intensities label all four grades and scale accumulation, rain-wash melt, and pond overflow speed', () => {
  // 1. Clamping & 4-tier Simplified Chinese intensity labels
  assert.equal(clampPrecipitationIntensity(-1), 0.2);
  assert.equal(clampPrecipitationIntensity(9.5), 2.0);
  assert.equal(formatRainIntensityLabel(0.3), '小雨');
  assert.equal(formatRainIntensityLabel(1.0), '中雨');
  assert.equal(formatRainIntensityLabel(1.4), '大雨');
  assert.equal(formatRainIntensityLabel(1.9), '暴雨');
  assert.equal(formatSnowIntensityLabel(0.3), '小雪');
  assert.equal(formatSnowIntensityLabel(1.0), '中雪');
  assert.equal(formatSnowIntensityLabel(1.4), '大雪');
  assert.equal(formatSnowIntensityLabel(1.9), '暴雪');

  // 2. Heavy snow piles up much faster than light flurries
  let lightSnow = 0;
  let heavySnow = 0;
  for (let i = 0; i < 35; i++) {
    lightSnow = stepSnowAccumulation(lightSnow, 0.1, {
      weather: 'snow',
      timeOfDay: 'day',
      sunElevationDeg: 30,
      seasonalWarmth: 0.15,
      snowIntensity: 0.3,
    }).snowDepth;
    heavySnow = stepSnowAccumulation(heavySnow, 0.1, {
      weather: 'snow',
      timeOfDay: 'day',
      sunElevationDeg: 30,
      seasonalWarmth: 0.15,
      snowIntensity: 2.0,
    }).snowDepth;
  }
  assert.ok(
    heavySnow > lightSnow * 2.5,
    `blizzard (${heavySnow.toFixed(3)}) should accumulate far faster than light snow (${lightSnow.toFixed(3)})`,
  );

  // 3. Heavy rain washes away existing snow faster than light drizzle
  let afterLightRainWash = 0.8;
  let afterHeavyRainWash = 0.8;
  for (let i = 0; i < 30; i++) {
    afterLightRainWash = stepSnowAccumulation(afterLightRainWash, 0.1, {
      weather: 'rain',
      timeOfDay: 'night',
      sunElevationDeg: 20,
      seasonalWarmth: 0.25,
      rainIntensity: 0.3,
    }).snowDepth;
    afterHeavyRainWash = stepSnowAccumulation(afterHeavyRainWash, 0.1, {
      weather: 'rain',
      timeOfDay: 'night',
      sunElevationDeg: 20,
      seasonalWarmth: 0.25,
      rainIntensity: 2.0,
    }).snowDepth;
  }
  assert.ok(
    afterHeavyRainWash < afterLightRainWash - 0.12,
    `downpour should wash snow faster than drizzle (light=${afterLightRainWash.toFixed(3)}, heavy=${afterHeavyRainWash.toFixed(3)})`,
  );

  // 4. Heavy rain swells the pond and triggers meadow overflow far faster than light rain
  let lightRainPond = { waterDelta: 0, drySeconds: 0, overflowExtent: 0 };
  let heavyRainPond = { waterDelta: 0, drySeconds: 0, overflowExtent: 0 };
  for (let i = 0; i < 30; i++) {
    lightRainPond = stepPondHydrology(lightRainPond, 0.1, {
      weather: 'rain',
      timeOfDay: 'day',
      sunElevationDeg: 45,
      seasonalWarmth: 0.65,
      snowMeltRate: 0,
      rainIntensity: 0.3,
    });
    heavyRainPond = stepPondHydrology(heavyRainPond, 0.1, {
      weather: 'rain',
      timeOfDay: 'day',
      sunElevationDeg: 45,
      seasonalWarmth: 0.65,
      snowMeltRate: 0,
      rainIntensity: 2.0,
    });
  }
  assert.ok(
    heavyRainPond.waterDelta > lightRainPond.waterDelta * 2.4,
    `downpour (${heavyRainPond.waterDelta.toFixed(3)}) should raise pond much faster than drizzle (${lightRainPond.waterDelta.toFixed(3)})`,
  );
  assert.ok(
    heavyRainPond.overflowExtent > 0.65 && lightRainPond.overflowExtent === 0,
    `downpour should already be overflowing (${heavyRainPond.overflowExtent.toFixed(2)}) while light drizzle stays inside bank (${lightRainPond.overflowExtent.toFixed(2)})`,
  );
});

test('little fox roams safely around meadow and pond bank, responds to clicks with playful hop, and drives quadruped gait + wave tail', () => {
  const initial = createInitialFoxState(2026);
  assert.equal(
    isValidFoxPosition(initial.x, initial.z, 1.0),
    true,
    'fox should spawn in a valid dry clearing position',
  );
  assert.equal(pondDistanceInfo(initial.x, initial.z).inWater, false);

  // 1. Simulate 40 seconds of autonomous valley life: verify roaming, activity variety, and zero pond-dunking
  let state = initial;
  const seenActivities = new Set<string>([state.activity]);
  let maxDisplacement = 0;

  for (let i = 0; i < 400; i++) {
    state = stepFoxBehavior(state, 0.1, {
      weather: 'sunny',
      windStrength: 0.7,
      pondExtent: 1.0,
      appleSpots: [{ x: -5.8, z: 9.6 }],
    });
    seenActivities.add(state.activity);
    maxDisplacement = Math.max(maxDisplacement, Math.hypot(state.x - initial.x, state.z - initial.z));

    assert.ok(
      state.x >= FOX_ROAM_BOUNDS.minX - 0.01 &&
        state.x <= FOX_ROAM_BOUNDS.maxX + 0.01 &&
        state.z >= FOX_ROAM_BOUNDS.minZ - 0.01 &&
        state.z <= FOX_ROAM_BOUNDS.maxZ + 0.01,
      `fox must stay inside valley meadow bounds, got (${state.x.toFixed(2)}, ${state.z.toFixed(2)})`,
    );
    assert.ok(
      pondDistanceInfo(state.x, state.z).normalizedDist >= 1.12,
      `fox must never step into pond water (normalizedDist=${pondDistanceInfo(state.x, state.z).normalizedDist.toFixed(2)})`,
    );
  }
  assert.ok(seenActivities.size >= 3, `fox should cycle through multiple lifelike behaviors, saw ${[...seenActivities].join(', ')}`);
  assert.ok(maxDisplacement > 2.0, `fox should visibly explore the clearing, maxDisplacement=${maxDisplacement.toFixed(2)}`);

  // Pond drinking spot always lands cleanly on the dry shoreline outside the pond
  const drinkPt = pickPondDrinkingSpot(0.5, 1.15);
  assert.equal(pondDistanceInfo(drinkPt.x, drinkPt.z).inWater, false);

  // 2. Direct click triggers an immediate playful hop; nearby click invites curious movement
  const hopped = triggerFoxInterest(initial, initial.x, initial.z, true, 1.0);
  assert.equal(hopped.activity, 'hop');
  let midHop = hopped;
  for (let i = 0; i < 4; i++) {
    midHop = stepFoxBehavior(midHop, 0.09, {
      weather: 'sunny',
      windStrength: 0.5,
      pondExtent: 1.0,
    });
  }
  assert.ok(midHop.hopOffset > 0.50, `direct click hop should lift fox smoothly off ground, got ${midHop.hopOffset}`);

  const curious = triggerFoxInterest(initial, initial.x + 5.0, initial.z + 1.0, false, 1.0);
  assert.ok(curious.activity === 'walk' || curious.activity === 'trot');

  // 3. Procedural quadruped pose: diagonal trot pairs (FL+BR vs FR+BL) & 3-segment phase-lagged tail wave
  const trotState = { ...initial, activity: 'trot' as const, speed: 2.5, gaitPhase: 0.85, sitBlend: 0, headDownBlend: 0 };
  const trotPose = computeFoxPose(trotState, 1.2, 0.7);
  assert.ok(
    Math.abs(trotPose.frontLeftUpperX - trotPose.backRightUpperX) < 0.02,
    'during trot, front-left and back-right diagonal pair should swing in phase',
  );
  assert.ok(
    trotPose.frontLeftUpperX * trotPose.frontRightUpperX < 0,
    'front-left and front-right legs should swing in opposition during trot',
  );
  assert.ok(
    trotPose.tailSeg1PitchX > 0.25,
    'trotting fox should carry its bushy tail jauntily lifted (+X pitch lifts -Z tail)',
  );
  assert.notEqual(
    trotPose.tailSeg1YawY,
    trotPose.tailSeg3YawY,
    '3-segment tail should exhibit phase-lagged travelling sine wave',
  );

  // Sitting pose tucks hind legs cleanly and tilts spine upward
  const sitPose = computeFoxPose({ ...initial, activity: 'sit', speed: 0, sitBlend: 1 }, 2.0, 0.4);
  assert.ok(sitPose.bodyPitchX < -0.35 && sitPose.backLeftUpperX < -0.7 && sitPose.backLeftLowerX > 1.2);
});

test('little spotted deer and meadow rabbits roam safely outside pond, respond to clicks with graceful leap/binky, and drive species-specific gaits', () => {
  // 1. Little Spotted Deer (小鹿)
  const initialDeer = createInitialDeerState(2026);
  assert.equal(
    isValidDeerPosition(initialDeer.x, initialDeer.z, 1.0),
    true,
    'deer should spawn in a valid dry sunlit meadow position',
  );
  assert.equal(pondDistanceInfo(initialDeer.x, initialDeer.z).inWater, false);

  let deer = initialDeer;
  const deerActivities = new Set<string>([deer.activity]);
  let deerMaxDisp = 0;

  for (let i = 0; i < 400; i++) {
    deer = stepDeerBehavior(deer, 0.1, {
      weather: 'sunny',
      windStrength: 0.65,
      pondExtent: 1.0,
      appleSpots: [{ x: 5.2, z: 7.1 }],
    });
    deerActivities.add(deer.activity);
    deerMaxDisp = Math.max(deerMaxDisp, Math.hypot(deer.x - initialDeer.x, deer.z - initialDeer.z));

    assert.ok(
      deer.x >= DEER_ROAM_BOUNDS.minX - 0.01 &&
        deer.x <= DEER_ROAM_BOUNDS.maxX + 0.01 &&
        deer.z >= DEER_ROAM_BOUNDS.minZ - 0.01 &&
        deer.z <= DEER_ROAM_BOUNDS.maxZ + 0.01,
      `deer must stay inside valley meadow bounds, got (${deer.x.toFixed(2)}, ${deer.z.toFixed(2)})`,
    );
    assert.ok(
      pondDistanceInfo(deer.x, deer.z).normalizedDist >= 1.14,
      `deer must never wade into pond water (normalizedDist=${pondDistanceInfo(deer.x, deer.z).normalizedDist.toFixed(2)})`,
    );
  }
  assert.ok(
    deerActivities.size >= 3,
    `deer should exhibit multiple natural behaviors, saw ${[...deerActivities].join(', ')}`,
  );
  assert.ok(
    deerMaxDisp > 1.8,
    `deer should roam visibly across the meadow, maxDisp=${deerMaxDisp.toFixed(2)}`,
  );

  // Drinking spot stays cleanly on the dry shoreline outside an expanded pond
  const deerDrinkPt = pickDeerDrinkingSpot(0.45, 1.16);
  assert.equal(pondDistanceInfo(deerDrinkPt.x, deerDrinkPt.z).inWater, false);

  // Direct click triggers graceful deer leap
  const leapingDeer = triggerDeerInterest(initialDeer, initialDeer.x, initialDeer.z, true, 1.0);
  assert.equal(leapingDeer.activity, 'leap');
  let midLeap = leapingDeer;
  let maxLeapHeight = 0;
  for (let i = 0; i < 6; i++) {
    midLeap = stepDeerBehavior(midLeap, 0.09, {
      weather: 'sunny',
      windStrength: 0.5,
      pondExtent: 1.0,
    });
    maxLeapHeight = Math.max(maxLeapHeight, midLeap.leapOffset);
  }
  assert.ok(
    maxLeapHeight > 0.7,
    `direct click deer leap should arc gracefully off ground, maxLeapHeight=${maxLeapHeight.toFixed(2)}`,
  );

  // Procedural deer poses: grazing lowers slender neck, leaping raises white bobtail
  const grazePose = computeDeerPose(
    { ...initialDeer, activity: 'graze', speed: 0, grazeBlend: 1, alertness: 0 },
    1.5,
    0.4,
  );
  assert.ok(
    grazePose.neckPitchX > 1.0,
    `grazing deer should dip neck smoothly down to grass, got neckPitchX=${grazePose.neckPitchX.toFixed(2)}`,
  );
  const leapPose = computeDeerPose(
    { ...initialDeer, activity: 'leap', leapOffset: 0.9, leapProgress: 0.45, grazeBlend: 0, alertness: 1 },
    2.0,
    0.4,
  );
  assert.ok(
    leapPose.tailPitchX > 0.8,
    `leaping deer should flash white-underside bobtail upward, got tailPitchX=${leapPose.tailPitchX.toFixed(2)}`,
  );

  // 2. Fluffy Meadow Rabbits (兔子 pair: white & fawn)
  const initialRabbits = createInitialRabbitStates(2026);
  assert.equal(initialRabbits.length, 2, 'should spawn a pair of meadow rabbits');
  assert.equal(initialRabbits[0].variant, 'white');
  assert.equal(initialRabbits[1].variant, 'fawn');

  for (const r of initialRabbits) {
    assert.equal(isValidRabbitPosition(r.x, r.z, 1.0), true, 'rabbit should spawn in valid dry clearing');
    assert.equal(pondDistanceInfo(r.x, r.z).inWater, false);
  }

  let rabbits = initialRabbits;
  const rabbitActivities = new Set<string>(rabbits.map((r) => r.activity));
  let sawAirborneHop = false;

  for (let i = 0; i < 400; i++) {
    const nextRabbits = rabbits.map((r, idx) =>
      stepRabbitBehavior(r, 0.1, {
        weather: 'sunny',
        windStrength: 0.6,
        pondExtent: 1.0,
        appleSpots: [{ x: -4.8, z: 10.2 }],
        peerPositions: rabbits.filter((_, j) => j !== idx).map((p) => ({ x: p.x, z: p.z })),
      }),
    );
    rabbits = nextRabbits;
    for (const r of rabbits) {
      rabbitActivities.add(r.activity);
      if (r.activity === 'hop' && r.hopOffset > 0.08) sawAirborneHop = true;
      assert.ok(
        r.x >= RABBIT_ROAM_BOUNDS.minX - 0.01 &&
          r.x <= RABBIT_ROAM_BOUNDS.maxX + 0.01 &&
          r.z >= RABBIT_ROAM_BOUNDS.minZ - 0.01 &&
          r.z <= RABBIT_ROAM_BOUNDS.maxZ + 0.01,
        `rabbit must stay inside clearing bounds, got (${r.x.toFixed(2)}, ${r.z.toFixed(2)})`,
      );
      assert.ok(
        pondDistanceInfo(r.x, r.z).normalizedDist >= 1.12,
        `rabbit must never hop into pond water (normalizedDist=${pondDistanceInfo(r.x, r.z).normalizedDist.toFixed(2)})`,
      );
    }
  }
  assert.ok(
    rabbitActivities.size >= 3,
    `rabbits should cycle through natural behaviors, saw ${[...rabbitActivities].join(', ')}`,
  );
  assert.equal(sawAirborneHop, true, 'rabbits should visibly lift off the ground during rhythmic hopping');

  // Direct click triggers playful rabbit startle binky hop
  const binkyRabbit = triggerRabbitInterest(initialRabbits[0], initialRabbits[0].x, initialRabbits[0].z, true, 1.0);
  assert.equal(binkyRabbit.activity, 'startle');
  let midBinky = binkyRabbit;
  let maxBinkyHeight = 0;
  for (let i = 0; i < 5; i++) {
    midBinky = stepRabbitBehavior(midBinky, 0.08, {
      weather: 'sunny',
      windStrength: 0.4,
      pondExtent: 1.0,
    });
    maxBinkyHeight = Math.max(maxBinkyHeight, midBinky.hopOffset);
  }
  assert.ok(
    maxBinkyHeight > 0.48,
    `direct click rabbit binky should leap happily upward, maxBinkyHeight=${maxBinkyHeight.toFixed(2)}`,
  );

  // Procedural rabbit poses: upright periscope tilts body up & counter-pitches head; airborne hop stretches hind legs back
  const periscopePose = computeRabbitPose(
    { ...initialRabbits[0], activity: 'periscope', periscopeBlend: 1, forageBlend: 0, hopOffset: 0 },
    1.2,
    0.5,
  );
  assert.ok(
    periscopePose.bodyPitchX < -0.55 && periscopePose.headPitchX > 0.4,
    `periscoping rabbit should sit upright with level head, got bodyPitchX=${periscopePose.bodyPitchX.toFixed(2)}, headPitchX=${periscopePose.headPitchX.toFixed(2)}`,
  );
  const hopPose = computeRabbitPose(
    { ...initialRabbits[0], activity: 'hop', hopPhase: 0.36, hopOffset: 0.34, periscopeBlend: 0, forageBlend: 0 },
    1.4,
    0.5,
  );
  assert.ok(
    hopPose.backLegX > 0.5,
    `airborne hopping rabbit should extend hind legs backward, got backLegX=${hopPose.backLegX.toFixed(2)}`,
  );
});

test('all woodland animals can roam across the entire landscaped valley region while avoiding forest obstacles and pond water', () => {
  // 1. All species share the full valley roam bounds (far beyond the old foreground clearing)
  assert.deepEqual(FOX_ROAM_BOUNDS, ANIMAL_ROAM_BOUNDS);
  assert.deepEqual(DEER_ROAM_BOUNDS, ANIMAL_ROAM_BOUNDS);
  assert.deepEqual(RABBIT_ROAM_BOUNDS, ANIMAL_ROAM_BOUNDS);
  assert.ok(
    ANIMAL_ROAM_BOUNDS.maxX - ANIMAL_ROAM_BOUNDS.minX >= 100 &&
      ANIMAL_ROAM_BOUNDS.maxZ - ANIMAL_ROAM_BOUNDS.minZ >= 85,
    `roam bounds should span entire valley, got width=${ANIMAL_ROAM_BOUNDS.maxX - ANIMAL_ROAM_BOUNDS.minX}, depth=${ANIMAL_ROAM_BOUNDS.maxZ - ANIMAL_ROAM_BOUNDS.minZ}`,
  );

  // Build real valley obstacle list matching StorybookWorld.buildForestAndProps()
  const { bushes, cypresses, smallTrees, appleTrees } = generateLandscapePlacements(202604, 101);
  const obstacles: AnimalObstacle[] = [
    { x: HERO_LANDMARKS.loneTree.x, z: HERO_LANDMARKS.loneTree.z, radius: 1.55 },
  ];
  for (const a of appleTrees) {
    if (!a.isRecruitment) obstacles.push({ x: a.x, z: a.z, radius: 1.15 });
  }
  for (const t of smallTrees) {
    if (!t.isRecruitment) obstacles.push({ x: t.x, z: t.z, radius: 0.95 });
  }
  for (const c of cypresses) {
    if (!c.isRecruitment) {
      obstacles.push({ x: c.x, z: c.z, radius: Math.max(0.85, Math.min(1.45, c.radius * 0.85)) });
    }
  }
  for (const b of bushes) {
    if (!b.isRecruitment) {
      obstacles.push({ x: b.x, z: b.z, radius: Math.min(1.35, Math.max(0.68, b.scaleX * 0.36)) });
    }
  }

  // 2. Distant valley click targets (middle sunlit hill, wooded flanks, far slope) are accepted without clamping back to foreground
  const foxFar = triggerFoxInterest(createInitialFoxState(7), -26, -28, false, 1.0, obstacles);
  assert.ok(
    foxFar.targetZ < -15 && foxFar.targetX < -15,
    `fox should accept distant valley target, got (${foxFar.targetX.toFixed(1)}, ${foxFar.targetZ.toFixed(1)})`,
  );
  const deerFar = triggerDeerInterest(createInitialDeerState(7), 28, -42, false, 1.0, obstacles);
  assert.ok(
    deerFar.targetZ < -25 && deerFar.targetX > 15,
    `deer should accept distant mountain-slope target, got (${deerFar.targetX.toFixed(1)}, ${deerFar.targetZ.toFixed(1)})`,
  );
  const rabbitFar = triggerRabbitInterest(
    createInitialRabbitStates(7)[0],
    18,
    -24,
    false,
    1.0,
    obstacles,
  );
  assert.ok(
    rabbitFar.targetZ < -12 && rabbitFar.targetX > 10,
    `rabbit should accept middle-hill target, got (${rabbitFar.targetX.toFixed(1)}, ${rabbitFar.targetZ.toFixed(1)})`,
  );

  // 3. Autonomous valley-wide simulation (180s): all species venture well beyond the old foreground clearing (z ∈ [4.2, 13.8], x ∈ [-9.8, 12.6])
  let fox = createInitialFoxState(2026);
  let deer = createInitialDeerState(2026);
  let rabbits = createInitialRabbitStates(2026);

  let foxMinZ = fox.z;
  let foxMaxAbsX = Math.abs(fox.x);
  let deerMinZ = deer.z;
  let deerMaxAbsX = Math.abs(deer.x);
  let rabbitMinZ = Math.min(rabbits[0].z, rabbits[1].z);
  let rabbitMaxAbsX = Math.max(Math.abs(rabbits[0].x), Math.abs(rabbits[1].x));

  for (let i = 0; i < 1800; i++) {
    fox = stepFoxBehavior(fox, 0.1, {
      weather: 'sunny',
      windStrength: 0.6,
      pondExtent: 1.0,
      obstacles,
    });
    deer = stepDeerBehavior(deer, 0.1, {
      weather: 'sunny',
      windStrength: 0.6,
      pondExtent: 1.0,
      obstacles,
    });
    rabbits = rabbits.map((r, idx) =>
      stepRabbitBehavior(r, 0.1, {
        weather: 'sunny',
        windStrength: 0.6,
        pondExtent: 1.0,
        peerPositions: rabbits.filter((_, j) => j !== idx).map((p) => ({ x: p.x, z: p.z })),
        obstacles,
      }),
    );

    foxMinZ = Math.min(foxMinZ, fox.z);
    foxMaxAbsX = Math.max(foxMaxAbsX, Math.abs(fox.x));
    deerMinZ = Math.min(deerMinZ, deer.z);
    deerMaxAbsX = Math.max(deerMaxAbsX, Math.abs(deer.x));
    for (const r of rabbits) {
      rabbitMinZ = Math.min(rabbitMinZ, r.z);
      rabbitMaxAbsX = Math.max(rabbitMaxAbsX, Math.abs(r.x));
      assert.ok(
        r.x >= ANIMAL_ROAM_BOUNDS.minX - 0.05 &&
          r.x <= ANIMAL_ROAM_BOUNDS.maxX + 0.05 &&
          r.z >= ANIMAL_ROAM_BOUNDS.minZ - 0.05 &&
          r.z <= ANIMAL_ROAM_BOUNDS.maxZ + 0.05,
        `rabbit stayed within valley bounds, got (${r.x.toFixed(1)}, ${r.z.toFixed(1)})`,
      );
      assert.equal(pondDistanceInfo(r.x, r.z).inWater, false, 'rabbit must never enter pond water');
    }

    assert.ok(
      fox.x >= ANIMAL_ROAM_BOUNDS.minX - 0.05 &&
        fox.x <= ANIMAL_ROAM_BOUNDS.maxX + 0.05 &&
        fox.z >= ANIMAL_ROAM_BOUNDS.minZ - 0.05 &&
        fox.z <= ANIMAL_ROAM_BOUNDS.maxZ + 0.05,
      `fox stayed within valley bounds, got (${fox.x.toFixed(1)}, ${fox.z.toFixed(1)})`,
    );
    assert.equal(pondDistanceInfo(fox.x, fox.z).inWater, false, 'fox must never enter pond water');

    assert.ok(
      deer.x >= ANIMAL_ROAM_BOUNDS.minX - 0.05 &&
        deer.x <= ANIMAL_ROAM_BOUNDS.maxX + 0.05 &&
        deer.z >= ANIMAL_ROAM_BOUNDS.minZ - 0.05 &&
        deer.z <= ANIMAL_ROAM_BOUNDS.maxZ + 0.05,
      `deer stayed within valley bounds, got (${deer.x.toFixed(1)}, ${deer.z.toFixed(1)})`,
    );
    assert.equal(pondDistanceInfo(deer.x, deer.z).inWater, false, 'deer must never enter pond water');
  }

  assert.ok(
    foxMinZ < 2.0 || foxMaxAbsX > 14.0,
    `fox should roam beyond old foreground clearing, got minZ=${foxMinZ.toFixed(1)}, maxAbsX=${foxMaxAbsX.toFixed(1)}`,
  );
  assert.ok(
    deerMinZ < 2.0 || deerMaxAbsX > 14.0,
    `deer should roam beyond old foreground clearing, got minZ=${deerMinZ.toFixed(1)}, maxAbsX=${deerMaxAbsX.toFixed(1)}`,
  );
  assert.ok(
    rabbitMinZ < 2.0 || rabbitMaxAbsX > 14.0,
    `rabbits should roam beyond old foreground clearing, got minZ=${rabbitMinZ.toFixed(1)}, maxAbsX=${rabbitMaxAbsX.toFixed(1)}`,
  );
});

test('background white-noise soundscape adapts accurately to weather, precipitation intensity, day/night, winter snow/ice, wind gusts, and pond proximity', () => {
  const baseDay: SoundscapeSceneState = {
    weather: 'sunny',
    timeOfDay: 'day',
    windStrength: 0.7,
    rainIntensity: 0.9,
    snowIntensity: 0.9,
    snowDepth: 0,
    pondIceCoverage: 0,
    seasonalWarmth: 0.85,
    cameraAltitude: 5,
    pondDistance: 10,
    activeGustStrength: 0,
  };

  // 1. Sunny warm daytime valley: birds active, no crickets/rain/snow/fog, pond lapping audible near pond
  const sunny = computeSoundscapeMix(baseDay);
  assert.ok(sunny.birdRate > 0.1, `sunny warm daytime should include distant birds, got ${sunny.birdRate}`);
  assert.equal(sunny.cricketRate, 0);
  assert.equal(sunny.rainSheetGain, 0);
  assert.equal(sunny.snowDriftGain, 0);
  assert.equal(sunny.fogHumGain, 0);
  assert.ok(sunny.pondLapGain > 0.04, `pond lapping should be audible near unfrozen pond, got ${sunny.pondLapGain}`);

  // 2. Warm night transitions cleanly from daytime birds to evening crickets
  const warmNight = computeSoundscapeMix({ ...baseDay, timeOfDay: 'night' });
  assert.equal(warmNight.birdRate, 0);
  assert.ok(warmNight.cricketRate > 0.2, `warm clear night should include crickets, got ${warmNight.cricketRate}`);
  assert.equal(warmNight.profileLabel, '夏夜虫鸣');

  // 3. Rain scales smoothly from gentle drizzle to heavy rainstorm with distant thunder
  const drizzle = computeSoundscapeMix({ ...baseDay, weather: 'rain', rainIntensity: 0.35 });
  const downpour = computeSoundscapeMix({ ...baseDay, weather: 'rain', rainIntensity: 1.65 });
  assert.ok(
    downpour.rainSheetGain > drizzle.rainSheetGain * 2.0 &&
      downpour.rainBodyGain > drizzle.rainBodyGain * 2.0 &&
      downpour.rainDropRate > drizzle.rainDropRate * 2.0,
    `downpour should strongly boost rain curtain, body, and droplets`,
  );
  assert.equal(drizzle.thunderRate, 0);
  assert.ok(downpour.thunderRate > 0.03, 'heavy downpour should unlock distant muffled thunder');
  assert.equal(drizzle.birdRate, 0);
  assert.equal(drizzle.profileLabel, '林间细雨');
  assert.equal(downpour.profileLabel, '倾盆暴雨');

  // 4. Snowfall & frozen winter hush: snow drift rises, acoustic damping softens highs, frozen pond falls quiet
  const winterSnow = computeSoundscapeMix({
    ...baseDay,
    weather: 'snow',
    snowIntensity: 1.2,
    snowDepth: 0.85,
    pondIceCoverage: 0.95,
    seasonalWarmth: 0.05,
  });
  assert.ok(winterSnow.snowDriftGain > 0.06, `snowfall should drive crystalline drift layer, got ${winterSnow.snowDriftGain}`);
  assert.ok(
    winterSnow.acousticDamping > 0.3 && winterSnow.bedLowpassHz < sunny.bedLowpassHz * 0.6,
    'deep snow should acoustically muffle valley ambience',
  );
  assert.equal(winterSnow.pondLapGain, 0, 'frozen winter pond should hush shoreline lapping');
  assert.equal(winterSnow.birdRate, 0);

  // 5. Fog activates velvety lowpass valley mist cushion
  const fog = computeSoundscapeMix({ ...baseDay, weather: 'fog' });
  assert.ok(fog.fogHumGain > 0.06 && fog.bedLowpassHz < 420);
  assert.equal(fog.profileLabel, '山谷晨雾');

  // 6. Stronger wind + gust surge + high overlook altitude amplify wind and reduce distant pond lapping
  const windyOverlook = computeSoundscapeMix({
    ...baseDay,
    windStrength: 2.1,
    activeGustStrength: 0.8,
    cameraAltitude: 22,
    pondDistance: 36,
  });
  assert.ok(
    windyOverlook.windBaseGain > sunny.windBaseGain * 2.0 &&
      windyOverlook.windFilterHz > sunny.windFilterHz * 1.4,
    'strong wind & gusts should noticeably swell valley wind white noise',
  );
  assert.ok(
    windyOverlook.pondLapGain < sunny.pondLapGain * 0.45,
    'distant overlook vantage should quiet shoreline pond lapping',
  );
});

test('Eurasian tree sparrow flock hops, pecks, perches on trees, and flies across the entire valley while responding to clicks and weather', () => {
  assert.deepEqual(SPARROW_ROAM_BOUNDS, ANIMAL_ROAM_BOUNDS);
  const initial = createInitialSparrowStates(2026);
  assert.equal(initial.length, 4, 'should spawn a lively flock of 4 sparrows');

  for (const sp of initial) {
    if (sp.activity !== 'fly') {
      assert.equal(
        isValidSparrowGroundSpot(sp.x, sp.z, 1.0),
        true,
        `grounded sparrow should spawn in dry meadow, got (${sp.x.toFixed(1)}, ${sp.z.toFixed(1)})`,
      );
    }
  }

  const perches: SparrowPerch[] = [
    { x: HERO_LANDMARKS.loneTree.x, y: groundHeightAt(HERO_LANDMARKS.loneTree.x, HERO_LANDMARKS.loneTree.z) + 3.5, z: HERO_LANDMARKS.loneTree.z },
    { x: -12, y: groundHeightAt(-12, -16) + 2.8, z: -16 },
    { x: 18, y: groundHeightAt(18, -24) + 3.0, z: -24 },
  ];

  let flock = initial;
  const seenActivities = new Set<string>(flock.map((s) => s.activity));
  let maxAltitude = 0;
  let minZ = Math.min(...flock.map((s) => s.z));

  for (let i = 0; i < 1200; i++) {
    flock = flock.map((sp, idx) =>
      stepSparrowBehavior(sp, 0.1, {
        weather: 'sunny',
        timeOfDay: 'day',
        windStrength: 0.7,
        pondExtent: 1.0,
        perches,
        peerPositions: flock.filter((_, j) => j !== idx).map((p) => ({ x: p.x, y: p.y, z: p.z })),
      }),
    );

    for (const sp of flock) {
      seenActivities.add(sp.activity);
      const gy = groundHeightAt(sp.x, sp.z);
      maxAltitude = Math.max(maxAltitude, sp.y - gy);
      minZ = Math.min(minZ, sp.z);

      assert.ok(
        sp.x >= SPARROW_ROAM_BOUNDS.minX - 0.1 &&
          sp.x <= SPARROW_ROAM_BOUNDS.maxX + 0.1 &&
          sp.z >= SPARROW_ROAM_BOUNDS.minZ - 0.1 &&
          sp.z <= SPARROW_ROAM_BOUNDS.maxZ + 0.1,
        `sparrow stayed inside valley roam bounds, got (${sp.x.toFixed(1)}, ${sp.z.toFixed(1)})`,
      );
      if (sp.activity !== 'fly' && sp.activity !== 'flutter' && sp.activity !== 'perch') {
        assert.equal(pondDistanceInfo(sp.x, sp.z).inWater, false, 'sparrow must never land in pond water');
      }
      assert.ok(sp.y >= gy - 0.02, `sparrow must never clip below terrain (y=${sp.y.toFixed(2)}, gy=${gy.toFixed(2)})`);
    }
  }

  assert.ok(
    seenActivities.has('fly') && seenActivities.has('perch') && (seenActivities.has('peck') || seenActivities.has('hop')),
    `sparrow flock should exhibit flight, perching, and meadow foraging, saw ${[...seenActivities].join(', ')}`,
  );
  assert.ok(maxAltitude > 2.2, `flying sparrows should climb gracefully above the valley, maxAltitude=${maxAltitude.toFixed(2)}`);
  assert.ok(minZ < -10, `sparrow flock should roam deeply across the valley, minZ=${minZ.toFixed(1)}`);

  // Direct click triggers joyful flutter burst; distant terrain click initiates flight across valley
  const fluttered = triggerSparrowInterest(initial[0], initial[0].x, initial[0].z, true, 1.0);
  assert.equal(fluttered.activity, 'flutter');
  const farInvite = triggerSparrowInterest(initial[0], -24, -30, false, 1.0);
  assert.equal(farInvite.activity, 'fly');
  assert.ok(farInvite.targetZ < -20, 'sparrow should fly to invited distant valley spot');

  // Pose checks: wings folded & legs extended at rest; wings spread & legs tucked in flight; head dips when pecking
  const restPose = computeSparrowPose({ ...initial[0], activity: 'look', hopOffset: 0 }, 1.0, 0.5);
  assert.equal(restPose.wingSpread, 0);
  assert.equal(restPose.legTuck, 0);

  const flyPose = computeSparrowPose(
    { ...initial[0], activity: 'fly', wingPhase: 1.2, flightProgress: 0.4, pitchAngle: -0.1, bankAngle: 0.2 },
    1.0,
    0.5,
  );
  assert.ok(flyPose.wingSpread >= 0.6 && flyPose.legTuck === 1.0, 'flying sparrow should spread wings and tuck legs');

  const peckPose = computeSparrowPose(
    { ...initial[0], activity: 'peck', peckPhase: Math.PI * 0.5 },
    1.0,
    0.5,
  );
  assert.ok(peckPose.bodyPitchX > 0.7 && peckPose.headPitchX > 0.6, 'pecking sparrow should dip body and head forward');
});

test('smart animal detour strategy navigates around U-shaped bush traps, pond crossings, walled-off targets, and dense valley forests without getting stuck', () => {
  // 1. Pond-crossing detour: place Fox & Deer on the west bank with target directly across the pond on the east bank
  const pondTargetX = 14.5;
  const pondTargetZ = 10.5;
  let foxPond: ReturnType<typeof createInitialFoxState> = {
    ...createInitialFoxState(303),
    x: 2.4,
    z: 10.5,
    yaw: Math.PI * 0.5,
    activity: 'trot',
    targetX: pondTargetX,
    targetZ: pondTargetZ,
    stateTimer: 0,
    stateDuration: 24,
    navAnchorX: 2.4,
    navAnchorZ: 10.5,
    navProgressTimer: 0,
    stuckRecoveries: 0,
  };
  let foxCrossedPond = false;
  for (let i = 0; i < 240; i++) {
    foxPond = stepFoxBehavior(foxPond, 0.08, {
      weather: 'sunny',
      windStrength: 0.4,
      pondExtent: 1.0,
      obstacles: [],
    });
    assert.equal(pondDistanceInfo(foxPond.x, foxPond.z).inWater, false, 'fox must stay dry while detouring around pond');
    if (Math.hypot(foxPond.x - pondTargetX, foxPond.z - pondTargetZ) < 1.2) {
      foxCrossedPond = true;
      break;
    }
  }
  assert.equal(
    foxCrossedPond,
    true,
    `fox should cleanly detour around pond to east bank, ended at (${foxPond.x.toFixed(2)}, ${foxPond.z.toFixed(2)})`,
  );

  // 2. Concave U-shaped bush trap: horseshoe of 5 overlapping obstacles directly between animal and target
  const uTrap: AnimalObstacle[] = [
    { x: 0.0, z: -3.0, radius: 1.35 },
    { x: -1.6, z: -2.4, radius: 1.25 },
    { x: 1.6, z: -2.4, radius: 1.25 },
    { x: -2.4, z: -0.9, radius: 1.15 },
    { x: 2.4, z: -0.9, radius: 1.15 },
  ];

  // Fox starts inside the horseshoe facing directly into the back wall toward (0, -9)
  let foxTrap: ReturnType<typeof createInitialFoxState> = {
    ...createInitialFoxState(404),
    x: 0.0,
    z: -0.9,
    yaw: Math.PI, // facing -Z directly into the concave trap wall
    activity: 'trot',
    targetX: 0.0,
    targetZ: -9.5,
    stateTimer: 0,
    stateDuration: 25,
    navAnchorX: 0.0,
    navAnchorZ: -0.9,
    navProgressTimer: 0,
    stuckRecoveries: 0,
  };
  let foxEscapedTrap = false;
  for (let i = 0; i < 200; i++) {
    foxTrap = stepFoxBehavior(foxTrap, 0.08, {
      weather: 'sunny',
      windStrength: 0.3,
      pondExtent: 1.0,
      obstacles: uTrap,
    });
    if (Math.hypot(foxTrap.x - 0, foxTrap.z - -0.9) > 3.6) {
      foxEscapedTrap = true;
      break;
    }
  }
  assert.equal(
    foxEscapedTrap,
    true,
    `fox should turn out of concave U-trap instead of stalling, ended at (${foxTrap.x.toFixed(2)}, ${foxTrap.z.toFixed(2)})`,
  );

  // Hopping sparrow facing an obstacle wall naturally detours or takes flight over it
  let sparrowTrap: ReturnType<typeof createInitialSparrowStates>[number] = {
    ...createInitialSparrowStates(505)[0],
    x: 0.0,
    z: -0.8,
    y: groundHeightAt(0.0, -0.8),
    yaw: Math.PI,
    activity: 'hop',
    targetX: 0.0,
    targetY: groundHeightAt(0.0, -7.0),
    targetZ: -7.0,
    stateTimer: 0,
    stateDuration: 12,
    navAnchorX: 0.0,
    navAnchorZ: -0.8,
    navProgressTimer: 0,
    stuckRecoveries: 0,
  };
  let sparrowEscapedOrFlew = false;
  for (let i = 0; i < 120; i++) {
    sparrowTrap = stepSparrowBehavior(sparrowTrap, 0.05, {
      weather: 'sunny',
      timeOfDay: 'day',
      windStrength: 0.4,
      pondExtent: 1.0,
      obstacles: uTrap,
    });
    if (sparrowTrap.activity === 'fly' || Math.hypot(sparrowTrap.x, sparrowTrap.z - -0.8) > 2.4) {
      sparrowEscapedOrFlew = true;
      break;
    }
  }
  assert.equal(
    sparrowEscapedOrFlew,
    true,
    `hopping sparrow blocked by U-trap should detour or take flight, state=${sparrowTrap.activity} at (${sparrowTrap.x.toFixed(2)}, ${sparrowTrap.z.toFixed(2)})`,
  );

  // 3. Completely walled-off unreachable target: deer must re-route cleanly instead of pacing forever
  const sealedRing: AnimalObstacle[] = [];
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    sealedRing.push({ x: -12 + Math.cos(a) * 1.9, z: -12 + Math.sin(a) * 1.9, radius: 1.25 });
  }
  let deerWalled: ReturnType<typeof createInitialDeerState> = {
    ...createInitialDeerState(606),
    x: -12,
    z: -7.5,
    yaw: Math.PI,
    activity: 'walk',
    targetX: -12,
    targetZ: -12,
    stateTimer: 0,
    stateDuration: 30,
    navAnchorX: -12,
    navAnchorZ: -7.5,
    navProgressTimer: 0,
    stuckRecoveries: 0,
  };
  let deerRerouted = false;
  for (let i = 0; i < 180; i++) {
    deerWalled = stepDeerBehavior(deerWalled, 0.08, {
      weather: 'sunny',
      windStrength: 0.3,
      pondExtent: 1.0,
      obstacles: sealedRing,
    });
    if (Math.hypot(deerWalled.targetX - -12, deerWalled.targetZ - -12) > 2.5) {
      deerRerouted = true;
      break;
    }
  }
  assert.equal(
    deerRerouted,
    true,
    `deer targeting a sealed obstacle ring should re-route to an open waypoint instead of pacing forever`,
  );

  // 4. Dense full-valley forest stress test (240 seconds): verify NO animal stalls in one place while locomoting
  const { bushes, cypresses, smallTrees, appleTrees } = generateLandscapePlacements(202604, 101);
  const forestObstacles: AnimalObstacle[] = [
    { x: HERO_LANDMARKS.loneTree.x, z: HERO_LANDMARKS.loneTree.z, radius: 1.55 },
  ];
  for (const a of appleTrees) if (!a.isRecruitment) forestObstacles.push({ x: a.x, z: a.z, radius: 1.15 });
  for (const t of smallTrees) if (!t.isRecruitment) forestObstacles.push({ x: t.x, z: t.z, radius: 0.95 });
  for (const c of cypresses) {
    if (!c.isRecruitment) {
      forestObstacles.push({ x: c.x, z: c.z, radius: Math.max(0.85, Math.min(1.45, c.radius * 0.85)) });
    }
  }
  for (const b of bushes) {
    if (!b.isRecruitment) {
      forestObstacles.push({ x: b.x, z: b.z, radius: Math.min(1.35, Math.max(0.68, b.scaleX * 0.36)) });
    }
  }

  let fox = createInitialFoxState(9911);
  let deer = createInitialDeerState(9922);
  let rabbits = createInitialRabbitStates(9933);

  interface StallMonitor {
    anchorX: number;
    anchorZ: number;
    stalledSec: number;
    maxStalledSec: number;
  }
  const makeMon = (x: number, z: number): StallMonitor => ({
    anchorX: x,
    anchorZ: z,
    stalledSec: 0,
    maxStalledSec: 0,
  });
  const foxMon = makeMon(fox.x, fox.z);
  const deerMon = makeMon(deer.x, deer.z);
  const rabbitMons = rabbits.map((r) => makeMon(r.x, r.z));

  const checkMon = (m: StallMonitor, x: number, z: number, moving: boolean, dt: number) => {
    if (!moving) {
      m.anchorX = x;
      m.anchorZ = z;
      m.stalledSec = 0;
      return;
    }
    if (Math.hypot(x - m.anchorX, z - m.anchorZ) >= 0.65) {
      m.anchorX = x;
      m.anchorZ = z;
      m.stalledSec = 0;
    } else {
      m.stalledSec += dt;
      if (m.stalledSec > m.maxStalledSec) m.maxStalledSec = m.stalledSec;
    }
  };

  const dt = 0.08;
  for (let step = 0; step < 3000; step++) {
    fox = stepFoxBehavior(fox, dt, {
      weather: 'sunny',
      windStrength: 0.5,
      pondExtent: 1.0,
      obstacles: forestObstacles,
    });
    deer = stepDeerBehavior(deer, dt, {
      weather: 'sunny',
      windStrength: 0.5,
      pondExtent: 1.0,
      obstacles: forestObstacles,
    });
    rabbits = rabbits.map((r, idx) =>
      stepRabbitBehavior(r, dt, {
        weather: 'sunny',
        windStrength: 0.5,
        pondExtent: 1.0,
        obstacles: forestObstacles,
        peerPositions: rabbits.filter((_, j) => j !== idx).map((p) => ({ x: p.x, z: p.z })),
      }),
    );

    checkMon(foxMon, fox.x, fox.z, fox.activity === 'walk' || fox.activity === 'trot', dt);
    checkMon(deerMon, deer.x, deer.z, deer.activity === 'walk' || deer.activity === 'canter', dt);
    rabbits.forEach((r, idx) => checkMon(rabbitMons[idx], r.x, r.z, r.activity === 'hop', dt));
  }

  assert.ok(
    foxMon.maxStalledSec < 4.5,
    `fox should never stall while roaming dense valley forest (maxStalledSec=${foxMon.maxStalledSec.toFixed(2)}s)`,
  );
  assert.ok(
    deerMon.maxStalledSec < 4.5,
    `deer should never stall while roaming dense valley forest (maxStalledSec=${deerMon.maxStalledSec.toFixed(2)}s)`,
  );
  for (let i = 0; i < rabbitMons.length; i++) {
    assert.ok(
      rabbitMons[i].maxStalledSec < 4.8,
      `rabbit[${i}] should never stall while hopping across dense valley forest (maxStalledSec=${rabbitMons[i].maxStalledSec.toFixed(2)}s)`,
    );
  }
});

test('all deciduous tree categories shed leaves with realistic wind physics, gust re-lift, pond floating, and gradual decay', () => {
  // 1. All 4 deciduous tree categories participate in weighted shedding; bare winter trees produce 0 shed rate
  const emitters: DeciduousCanopyEmitter[] = [
    {
      x: HERO_LANDMARKS.loneTree.x,
      canopyY: 8.5,
      z: HERO_LANDMARKS.loneTree.z,
      canopyRadius: 1.6,
      canopyHalfHeight: 1.1,
      foliageDensity: 0.92,
      foliageColorHex: 0x5c8f4b,
      category: 'loneTree',
      weight: 3.4,
    },
    {
      x: -14,
      canopyY: 11.2,
      z: -8,
      canopyRadius: 1.8,
      canopyHalfHeight: 1.2,
      foliageDensity: 0.88,
      foliageColorHex: 0xc9963a,
      category: 'deciduousWoodland',
      weight: 1.5,
    },
    {
      x: 9,
      canopyY: 10.4,
      z: -4,
      canopyRadius: 1.2,
      canopyHalfHeight: 0.85,
      foliageDensity: 0.85,
      foliageColorHex: 0xd98336,
      category: 'smallDeciduous',
      weight: 1.5,
    },
    {
      x: 6.2,
      canopyY: 9.8,
      z: 6.5,
      canopyRadius: 1.5,
      canopyHalfHeight: 0.95,
      foliageDensity: 0.9,
      foliageColorHex: 0x6ea149,
      category: 'appleTree',
      weight: 2.1,
    },
    {
      x: -20,
      canopyY: 12,
      z: -12,
      canopyRadius: 1.4,
      canopyHalfHeight: 0.9,
      foliageDensity: 0.0, // bare winter tree must never be selected
      foliageColorHex: 0x444444,
      category: 'deciduousWoodland',
      weight: 10.0,
    },
  ];

  const pickedCategories = new Set<string>();
  for (let i = 0; i < 100; i++) {
    const picked = pickWeightedDeciduousEmitter(emitters, (i + 0.5) / 100);
    assert.ok(picked && picked.foliageDensity > 0.025, 'bare deciduous tree must not be picked');
    pickedCategories.add(picked.category);
  }
  assert.equal(pickedCategories.has('loneTree'), true);
  assert.equal(pickedCategories.has('deciduousWoodland'), true);
  assert.equal(pickedCategories.has('smallDeciduous'), true);
  assert.equal(pickedCategories.has('appleTree'), true);

  const winterBareRate = computeValleyLeafShedRate({
    activeEmitterCount: 4,
    averageFoliageDensity: 0.01,
    autumnLeafDropRate: 0,
    windStrength: 1.8,
    weather: 'snow',
    rainIntensity: 1,
  });
  const summerCalmRate = computeValleyLeafShedRate({
    activeEmitterCount: 4,
    averageFoliageDensity: 0.92,
    autumnLeafDropRate: 0.0,
    windStrength: 0.5,
    weather: 'sunny',
    rainIntensity: 1,
  });
  const autumnBreezyRate = computeValleyLeafShedRate({
    activeEmitterCount: 4,
    averageFoliageDensity: 0.82,
    autumnLeafDropRate: 0.85,
    windStrength: 1.2,
    weather: 'sunny',
    rainIntensity: 1,
  });
  const autumnRainyRate = computeValleyLeafShedRate({
    activeEmitterCount: 4,
    averageFoliageDensity: 0.82,
    autumnLeafDropRate: 0.85,
    windStrength: 1.2,
    weather: 'rain',
    rainIntensity: 1.6,
  });
  assert.equal(winterBareRate, 0, 'bare winter deciduous trees must not shed leaves');
  assert.ok(summerCalmRate > 0.3 && summerCalmRate < 2.0, `gentle summer shedding expected, got ${summerCalmRate}`);
  assert.ok(autumnBreezyRate > summerCalmRate * 8, 'autumn abscission must dramatically increase shedding rate');
  assert.ok(autumnRainyRate > autumnBreezyRate, 'rainfall impact should dislodge extra leaves');

  // 2. Airborne aerodynamics: realistic low terminal velocity, downwind transport, and gravity mode response
  const fixedRand = () => 0.5;
  const startY = groundHeightAt(0, 11) + 7.5;
  const eastLeaf = createDetachedLeafState(0, startY, 11, 0x5c8f4b, 0, 0, 0, fixedRand);
  const westLeaf = createDetachedLeafState(0, startY, 11, 0x5c8f4b, 0, 0, 0, fixedRand);
  const breezeLeaf = createDetachedLeafState(0, startY, 11, 0x5c8f4b, 0, 0, 0, fixedRand);

  const baseCtx: FallenLeafWorldContext = {
    elapsed: 0,
    windStrength: 1.2,
    windDirectionDeg: 90, // blowing toward +X
    gusts: [],
    gravityMode: 'earth',
    weather: 'sunny',
    rainIntensity: 1.0,
    snowDepth: 0,
    pondSurfaceY: pondWaterSurfaceY(),
    pondIceCoverage: 0,
    timeSpeed: 1,
    warmth: 0.65,
  };

  for (let i = 0; i < 120; i++) {
    const t = i * (1 / 60);
    stepFallenLeaf(eastLeaf, 1 / 60, { ...baseCtx, elapsed: t, windDirectionDeg: 90 });
    stepFallenLeaf(westLeaf, 1 / 60, { ...baseCtx, elapsed: t, windDirectionDeg: 270 });
    stepFallenLeaf(breezeLeaf, 1 / 60, { ...baseCtx, elapsed: t, gravityMode: 'breeze' });
  }
  assert.ok(eastLeaf.x > 0.7, `eastward wind should drift airborne leaf toward +X, got x=${eastLeaf.x}`);
  assert.ok(westLeaf.x < -0.7, `westward wind should drift airborne leaf toward -X, got x=${westLeaf.x}`);
  assert.ok(
    eastLeaf.vy > -1.45 && eastLeaf.vy < -0.25,
    `airborne leaf should fall at gentle aerodynamic terminal speed, got vy=${eastLeaf.vy}`,
  );
  assert.ok(
    breezeLeaf.y > eastLeaf.y + 0.5,
    `breeze gravity mode should keep falling leaf loftier than earth gravity (breezeY=${breezeLeaf.y}, earthY=${eastLeaf.y})`,
  );

  // 3. Grounded leaf: skitters downwind in brisk wind, lifts back into air on a WindGust, and clings tighter in rain
  const dryGrounded = createDetachedLeafState(0, 0, 12, 0xc9963a, 0, 0, 0, fixedRand, true);
  dryGrounded.groundedAge = 0;
  dryGrounded.decayProgress = 0.05;
  const startGroundX = dryGrounded.x;
  for (let i = 0; i < 90; i++) {
    stepFallenLeaf(dryGrounded, 1 / 60, {
      ...baseCtx,
      elapsed: i / 60,
      windStrength: 1.55,
      windDirectionDeg: 90,
    });
  }
  assert.ok(
    dryGrounded.x > startGroundX + 0.15,
    `brisk wind should skitter dry fallen leaf downwind, got dx=${dryGrounded.x - startGroundX}`,
  );

  const gustLeaf = createDetachedLeafState(0, 0, 12, 0xc9963a, 0, 0, 0, fixedRand, true);
  gustLeaf.groundedAge = 2;
  gustLeaf.decayProgress = 0.1;
  const activeGust = [
    {
      id: 1,
      origin: { x: -1.5, y: groundHeightAt(0, 12) + 0.6, z: 12 },
      direction: { x: 1, y: 0, z: 0 },
      strength: 26,
      radius: 14,
      age: 0.35,
      duration: 1.65,
    },
  ];
  stepFallenLeaf(gustLeaf, 1 / 60, { ...baseCtx, elapsed: 1.0, gusts: activeGust });
  assert.equal(gustLeaf.phaseState, 'airborne', 'strong interactive wind gust must scoop dry grounded leaf back into air');
  assert.ok(gustLeaf.vy > 0.6, `re-lifted leaf should have upward launch velocity, got vy=${gustLeaf.vy}`);

  // Wet rain-soaked leaf clings much more strongly than a dry leaf under moderate-high wind
  const wetGrounded = createDetachedLeafState(0, 0, 12, 0x5c8f4b, 0, 0, 0, fixedRand, true);
  wetGrounded.groundedAge = 1;
  wetGrounded.decayProgress = 0.05;
  const wetStartX = wetGrounded.x;
  for (let i = 0; i < 60; i++) {
    stepFallenLeaf(wetGrounded, 1 / 60, {
      ...baseCtx,
      elapsed: i / 60,
      windStrength: 1.55,
      weather: 'rain',
      rainIntensity: 1.8,
    });
  }
  assert.equal(wetGrounded.phaseState, 'grounded', 'rain-soaked leaf should stay adhered to wet grass in steady wind');
  assert.ok(
    Math.abs(wetGrounded.x - wetStartX) < dryGrounded.x - startGroundX,
    'wet leaf should resist sliding much more than a dry leaf',
  );

  // 4. Pond floating: leaf falling onto pond transitions to floating and drifts smoothly
  const pondY = pondWaterSurfaceY();
  const pondLeaf = createDetachedLeafState(POND_CENTER.x, pondY + 0.5, POND_CENTER.z, 0xd98336, 0, -0.8, 0, fixedRand);
  for (let i = 0; i < 90; i++) {
    stepFallenLeaf(pondLeaf, 1 / 60, { ...baseCtx, elapsed: i / 60, pondSurfaceY: pondY });
  }
  assert.equal(pondLeaf.phaseState, 'floating', 'leaf landing on pond must float on the water surface');
  assert.ok(Math.abs(pondLeaf.y - (pondY + 0.024)) < 0.03, `floating leaf should sit on pond surface, got y=${pondLeaf.y}`);
  assert.ok(pondLeaf.x > POND_CENTER.x + 0.08, 'floating leaf should drift downwind across pond');

  // 5. Gradual botanical withering, browning, curling, and full disappearance into soil
  const freshGreen = 0x5c8f4b;
  const vFresh = computeLeafDecayVisual(0.05, freshGreen);
  const vMid = computeLeafDecayVisual(0.45, freshGreen);
  const vWithered = computeLeafDecayVisual(0.78, freshGreen);
  const vGone = computeLeafDecayVisual(1.0, freshGreen);

  const gFresh = (vFresh.colorHex >> 8) & 0xff;
  const gWithered = (vWithered.colorHex >> 8) & 0xff;
  assert.equal(vFresh.disappeared, false);
  assert.ok(gWithered < gFresh - 45, `withering leaf green channel must darken to earthy brown (freshG=${gFresh}, witheredG=${gWithered})`);
  assert.ok(vWithered.scaleX < vFresh.scaleX * 0.72, 'withered leaf must visibly curl/shrink horizontally');
  assert.ok(vMid.scaleY > vFresh.scaleY * 1.1, 'drying leaf should subtly curl upward along Y');
  assert.equal(vGone.disappeared, true);
  assert.equal(vGone.scaleX, 0);

  // Simulate a grounded leaf all the way until natural decomposition deactivates it cleanly
  const decayLeaf = createDetachedLeafState(2, 0, 12, freshGreen, 0, 0, 0, fixedRand, true);
  decayLeaf.groundedAge = 0;
  decayLeaf.decayDuration = 30;
  decayLeaf.decayProgress = 0;
  for (let i = 0; i < 1000 && decayLeaf.active; i++) {
    stepFallenLeaf(decayLeaf, 0.05, { ...baseCtx, elapsed: i * 0.05, windStrength: 0.3, timeSpeed: 1 });
  }
  assert.equal(decayLeaf.active, false, 'fallen leaf must gradually wither and fully disappear into soil');
});

test('weeping willows, mountain sakura trees, and four seasonal wildflower waves have valid placements, phenology, and 3D geometries', () => {
  const layout = generateLandscapePlacements(202604, 1337);
  const { willowTrees, sakuraTrees, seasonalFlowers } = layout;

  assert.ok(willowTrees.length >= 6, `expected >= 6 weeping willows (curated + recruitment), got ${willowTrees.length}`);
  assert.ok(sakuraTrees.length >= 7, `expected >= 7 mountain sakura trees (curated + recruitment), got ${sakuraTrees.length}`);
  assert.ok(seasonalFlowers.length >= 160, `expected >= 160 seasonal wildflower tufts, got ${seasonalFlowers.length}`);

  // All willow trees, sakura trees, and seasonal flowers must stay dry (outside pond water)
  for (const w of willowTrees) {
    assert.equal(pondDistanceInfo(w.x, w.z).inWater, false, `willow at (${w.x}, ${w.z}) must stay outside pond water`);
  }
  for (const k of sakuraTrees) {
    assert.equal(pondDistanceInfo(k.x, k.z).inWater, false, `sakura at (${k.x}, ${k.z}) must stay outside pond water`);
  }
  const speciesCounts = {
    springRapeseed: 0,
    summerDaisyBell: 0,
    autumnCosmos: 0,
    winterSnowdrop: 0,
  };
  for (const f of seasonalFlowers) {
    speciesCounts[f.species]++;
    assert.equal(pondDistanceInfo(f.x, f.z).inWater, false, `flower ${f.species} at (${f.x}, ${f.z}) must stay outside pond water`);
    const dLone = Math.hypot(f.x - HERO_LANDMARKS.loneTree.x, f.z - HERO_LANDMARKS.loneTree.z);
    assert.ok(dLone >= 0.85, `flower should not clip inside lone tree trunk, dist=${dLone.toFixed(2)}`);
  }
  assert.ok(speciesCounts.springRapeseed >= 30, 'spring rapeseed flowers must be populated');
  assert.ok(speciesCounts.summerDaisyBell >= 30, 'summer daisy/bellflower tufts must be populated');
  assert.ok(speciesCounts.autumnCosmos >= 30, 'autumn cosmos tufts must be populated');
  assert.ok(speciesCounts.winterSnowdrop >= 24, 'winter snowdrop tufts must be populated');

  // Ecology specs & phenology: willow & sakura are deciduous, sakura blossoms peak in spring (春分–清明)
  const specs = generateForestEcologySpecs(
    layout.bushes,
    layout.cypresses,
    layout.smallTrees,
    1337,
    layout.appleTrees,
    willowTrees,
    sakuraTrees,
  );
  assert.equal(specs.willowTreeSpecs.length, willowTrees.length);
  assert.equal(specs.sakuraTreeSpecs.length, sakuraTrees.length);

  const willowSpec = specs.willowTreeSpecs[0];
  const willowSummer = evaluatePlantState(willowSpec, 175);
  const willowWinter = evaluatePlantState(willowSpec, 15);
  assert.ok(willowSummer.foliageDensity > 0.85, 'weeping willow must carry lush summer curtains');
  assert.ok(willowWinter.foliageDensity < 0.05, 'weeping willow must shed curtains bare in winter');

  const sakuraSpec = specs.sakuraTreeSpecs[0];
  const sakuraSpringVital = evaluatePlantState(sakuraSpec, 88);
  const sakuraPeak = evaluateSakuraPhenology(sakuraSpec, 88, sakuraSpringVital);
  const sakuraSummer = evaluateSakuraPhenology(sakuraSpec, 190, evaluatePlantState(sakuraSpec, 190));
  const sakuraWinter = evaluateSakuraPhenology(sakuraSpec, 15, evaluatePlantState(sakuraSpec, 15));
  assert.ok(sakuraPeak.blossomDensity > 0.8, `sakura must peak in lush bloom around day 88, got ${sakuraPeak.blossomDensity}`);
  assert.ok(sakuraPeak.blossomScale > 0.8, `sakura blossom scale should be full at peak, got ${sakuraPeak.blossomScale}`);
  assert.equal(sakuraSummer.blossomDensity, 0, 'sakura blossoms must vanish by summer');
  assert.equal(sakuraWinter.blossomDensity, 0, 'sakura must have no blossoms in deep winter');

  // Four seasonal wildflower waves bloom strictly in their intended seasons (with winter Jan-1 wrap)
  assert.ok(evaluateSeasonalFlowerState('springRapeseed', 95, 0).scale > 0.8, 'spring rapeseed blooms in mid-spring');
  assert.equal(evaluateSeasonalFlowerState('springRapeseed', 240, 0).scale, 0, 'spring rapeseed dormant in autumn');
  assert.ok(evaluateSeasonalFlowerState('summerDaisyBell', INITIAL_WORLD_DAY, 0).scale > 0.25, 'summer daisies/bellflowers already emerging at initial day 128');
  assert.ok(evaluateSeasonalFlowerState('summerDaisyBell', 180, 0).scale > 0.85, 'summer daisies peak in summer');
  assert.equal(evaluateSeasonalFlowerState('summerDaisyBell', 20, 0).scale, 0, 'summer daisies dormant in winter');
  assert.ok(evaluateSeasonalFlowerState('autumnCosmos', 270, 0).scale > 0.85, 'autumn cosmos peaks in mid-autumn');
  assert.equal(evaluateSeasonalFlowerState('autumnCosmos', 110, 0).scale, 0, 'autumn cosmos dormant in spring');
  assert.ok(evaluateSeasonalFlowerState('winterSnowdrop', 10, 0).scale > 0.7, 'winter snowdrops bloom in January');
  assert.ok(evaluateSeasonalFlowerState('winterSnowdrop', 355, 0).scale > 0.7, 'winter snowdrops wrap cleanly across late December');
  assert.equal(evaluateSeasonalFlowerState('winterSnowdrop', 180, 0).scale, 0, 'winter snowdrops dormant in summer');

  // Verify all new 3D geometries have non-empty finite vertices & normals and dispose cleanly
  const checkGeo = (
    label: string,
    g: { attributes: Record<string, { count: number; array: ArrayLike<number> }>; dispose: () => void },
    extraAttrs: string[] = [],
  ) => {
    const pos = g.attributes.position;
    assert.ok(pos && pos.count > 24, `${label} must have >24 vertices, got ${pos?.count}`);
    for (let i = 0; i < pos.array.length; i++) {
      assert.ok(Number.isFinite(pos.array[i]), `${label} position[${i}] must be finite`);
    }
    for (const attr of extraAttrs) {
      assert.ok(g.attributes[attr] && g.attributes[attr].count === pos.count, `${label} missing matching attribute ${attr}`);
    }
    g.dispose();
  };

  for (let v = 0; v < WILLOW_TREE_VARIANT_COUNT; v++) {
    checkGeo(`willowSkel_${v}`, createWillowSkeletonGeometry(v));
    checkGeo(`willowCurtain_${v}`, createWillowCurtainGeometry(v), ['normal', 'color', 'aPivot', 'aOrganMeta']);
  }
  for (let v = 0; v < SAKURA_TREE_VARIANT_COUNT; v++) {
    checkGeo(`sakuraSkel_${v}`, createSakuraSkeletonGeometry(v));
    checkGeo(`sakuraLeaf_${v}`, createSakuraLeafCrownGeometry(v), ['normal', 'aCorner', 'aClusterMeta']);
    checkGeo(`sakuraBlossom_${v}`, createSakuraBlossomGeometry(v), ['normal', 'color', 'aPivot', 'aOrganMeta']);
  }
  for (const sp of ['springRapeseed', 'summerDaisyBell', 'autumnCosmos', 'winterSnowdrop'] as const) {
    checkGeo(`flower_${sp}`, createSeasonalFlowerClusterGeometry(sp), ['normal', 'color']);
  }
});

test('real-world location environment mapping accurately converts local time, hemisphere seasons, astronomical sun/moon, and WMO weather', () => {
  // 1. Local wall-clock & hemisphere-aware season mapping:
  // 2026-12-14 12:09 UTC -> San Francisco (UTC-8, 37.77°N) is Dec 14 04:09 (deep winter 大雪)
  // while Sydney (UTC+11, -33.87°S) is Dec 14 23:09 (southern hemisphere summer 芒种/夏至)
  const instant = new Date('2026-12-14T12:09:00Z');
  const sfClock = getLocalWallClockParts(instant, -8 * 3600);
  assert.equal(sfClock.month, 12);
  assert.equal(sfClock.day, 14);
  assert.equal(sfClock.hour, 4);
  assert.equal(sfClock.minute, 9);

  const sfSeason = computeEcologicalWorldDay(instant, 37.7749, -8 * 3600, 0);
  assert.equal(sfSeason.isSouthernHemisphere, false);
  assert.equal(formatWorldDate(sfSeason.worldDay).seasonName, '冬');

  const sydSeason = computeEcologicalWorldDay(instant, -33.8688, 11 * 3600, 0);
  assert.equal(sydSeason.isSouthernHemisphere, true);
  assert.equal(formatWorldDate(sydSeason.worldDay).seasonName, '夏');

  // 2. Real astronomical solar geometry & lunar phase
  // Summer solstice noon in Beijing (39.9°N, 116.4°E -> solar noon around 04:15 UTC)
  const bjNoon = computeRealCelestialPosition(
    new Date('2026-06-21T04:15:00Z'),
    39.9042,
    116.4074,
    8 * 3600,
  );
  assert.equal(bjNoon.timeOfDay, 'day');
  assert.ok(
    bjNoon.solarAltitudeDeg > 70 && bjNoon.sunElevationDeg >= 70,
    `Beijing summer solstice noon should have high sun altitude, got ${bjNoon.solarAltitudeDeg.toFixed(1)}`,
  );

  // Midnight in Beijing (16:15 UTC) -> night with moon placed gracefully above visible ridge
  const bjMidnight = computeRealCelestialPosition(
    new Date('2026-06-21T16:15:00Z'),
    39.9042,
    116.4074,
    8 * 3600,
  );
  assert.equal(bjMidnight.timeOfDay, 'night');
  assert.ok(bjMidnight.sunElevationDeg >= 30 && bjMidnight.sunElevationDeg <= 46);
  assert.ok(bjMidnight.sunAzimuthDeg >= 150 && bjMidnight.sunAzimuthDeg <= 210);

  // Real lunar phase advances smoothly across half a synodic month (~14.765 days = +0.5 phase)
  const p0 = computeRealLunarPhase(new Date('2026-06-01T00:00:00Z'));
  const pHalf = computeRealLunarPhase(new Date(Date.UTC(2026, 5, 1) + 14.7653 * 86_400_000));
  const phaseDelta = Math.abs(((pHalf - p0 + 1) % 1) - 0.5);
  assert.ok(phaseDelta < 0.02, `half synodic month should advance phase by ~0.5, delta=${phaseDelta}`);

  // 3. WMO weather code, precipitation intensity, wind speed & FROM->TO direction mapping
  const sunny = mapWmoWeatherToForest({
    weatherCode: 0,
    temperatureC: 24,
    cloudCoverPct: 8,
    precipitationMm: 0,
    rainMm: 0,
    snowfallCm: 0,
    windSpeedKmh: 9,
    windDirectionFromDeg: 0, // North wind -> blows South (180°)
  });
  assert.equal(sunny.weather, 'sunny');
  assert.equal(sunny.windDirectionDeg, 180);
  assert.ok(sunny.windStrength >= 0.4 && sunny.windStrength <= 0.7);

  const storm = mapWmoWeatherToForest({
    weatherCode: 95,
    temperatureC: 19,
    cloudCoverPct: 98,
    precipitationMm: 18,
    rainMm: 18,
    snowfallCm: 0,
    windSpeedKmh: 48,
    windDirectionFromDeg: 90, // East wind -> blows West (270°)
  });
  assert.equal(storm.weather, 'rain');
  assert.equal(storm.weatherLabel, '雷阵雨');
  assert.ok(storm.rainIntensity >= 1.45);
  assert.equal(storm.windDirectionDeg, 270);
  assert.ok(storm.windStrength >= 1.9);

  const heavySnow = mapWmoWeatherToForest({
    weatherCode: 75,
    temperatureC: -4,
    cloudCoverPct: 100,
    precipitationMm: 3,
    rainMm: 0,
    snowfallCm: 2.5,
    windSpeedKmh: 22,
    windDirectionFromDeg: 315, // NW wind -> blows SE (135°)
  });
  assert.equal(heavySnow.weather, 'snow');
  assert.equal(heavySnow.weatherLabel, '大雪');
  assert.ok(heavySnow.snowIntensity >= 1.15);
  assert.equal(heavySnow.windDirectionDeg, 135);

  const fog = mapWmoWeatherToForest({
    weatherCode: 45,
    temperatureC: 10,
    cloudCoverPct: 90,
    precipitationMm: 0,
    rainMm: 0,
    snowfallCm: 0,
    windSpeedKmh: 2,
    windDirectionFromDeg: 180,
  });
  assert.equal(fog.weather, 'fog');

  // 4. End-to-end buildLocalEnvironmentConfig snapshot
  const cfg = buildLocalEnvironmentConfig(
    {
      locationName: '北京',
      regionLabel: '中国',
      latitude: 39.9042,
      longitude: 116.4074,
      utcOffsetSeconds: 8 * 3600,
      observedAt: new Date('2026-12-14T06:30:00Z'), // 14:30 Beijing time
      source: 'gps',
      weather: {
        weatherCode: 73,
        temperatureC: -2.4,
        cloudCoverPct: 95,
        precipitationMm: 1.4,
        rainMm: 0,
        snowfallCm: 1.1,
        windSpeedKmh: 16,
        windDirectionFromDeg: 0,
        isDay: true,
      },
    },
    128,
  );
  assert.equal(cfg.locationName, '北京');
  assert.equal(cfg.localTimeLabel, '14:30');
  assert.equal(cfg.localDateLabel, '12月14日');
  assert.equal(cfg.timeOfDay, 'day');
  assert.equal(cfg.seasonLabel, '冬季');
  assert.equal(cfg.weather, 'snow');
  assert.equal(cfg.temperatureC, -2);
  assert.equal(cfg.windDirectionLabel, '北');
  assert.equal(cfg.windDirectionDeg, 180);
});

test('nocturnal woodland owls roost asleep during daytime, wake with glowing golden eyes to scan, hoot, and silently glide at night', () => {
  const loneGy = groundHeightAt(HERO_LANDMARKS.loneTree.x, HERO_LANDMARKS.loneTree.z);
  const perches: OwlPerch[] = [
    { x: HERO_LANDMARKS.loneTree.x + 0.32, y: loneGy + 3.62, z: HERO_LANDMARKS.loneTree.z + 0.58 },
    { x: -10.5, y: groundHeightAt(-10.5, -14.0) + 4.4, z: -14.0 },
    { x: 14.5, y: groundHeightAt(14.5, -20.0) + 4.6, z: -20.0 },
  ];

  const initialOwls = createInitialOwlStates(perches, 2026);
  assert.equal(initialOwls.length, 2, 'should spawn a pair of woodland owls');

  // 1. Daytime: owls stay tucked asleep on their perches with closed eyes and zero eye glow
  let dayOwls = initialOwls;
  for (let i = 0; i < 60; i++) {
    dayOwls = dayOwls.map((owl) =>
      stepOwlBehavior(owl, 0.1, {
        weather: 'sunny',
        timeOfDay: 'day',
        windStrength: 0.6,
        perches,
      }),
    );
  }
  for (const owl of dayOwls) {
    assert.equal(owl.activity, 'sleep', 'owls should sleep perched during daytime');
    assert.ok(owl.sleepBlend > 0.94, `daytime owl sleepBlend should settle near 1, got ${owl.sleepBlend}`);
    const sleepPose = computeOwlPose(owl, 1.0, 0.5);
    assert.ok(sleepPose.eyeScaleY <= 0.12, `sleeping owl eyes should be closed, got ${sleepPose.eyeScaleY}`);
    assert.ok(sleepPose.eyeGlow < 0.05, `sleeping owl should not emit eye glow, got ${sleepPose.eyeGlow}`);
  }

  // Direct click on a sleeping daytime owl wakes it briefly to hoot/look, then it returns to sleep
  let poked = triggerOwlInterest(dayOwls[0], dayOwls[0].x, dayOwls[0].z, true, perches);
  assert.ok(poked.wakeTimer > 0 && poked.activity !== 'sleep', 'clicking a sleeping owl should wake it briefly');
  for (let i = 0; i < 80; i++) {
    poked = stepOwlBehavior(poked, 0.1, {
      weather: 'sunny',
      timeOfDay: 'day',
      windStrength: 0.5,
      perches,
    });
  }
  assert.equal(poked.activity, 'sleep', 'daytime owl should drift back to sleep once wakeTimer expires');

  // 2. Nighttime: owls wake with luminous golden-amber eyes and cycle across scanning, hooting, and gliding/swooping
  let nightOwls = dayOwls;
  const seenNightActivities = new Set<string>();
  let sawGlowingEyes = false;
  let maxAltitude = 0;

  for (let i = 0; i < 600; i++) {
    nightOwls = nightOwls.map((owl) =>
      stepOwlBehavior(owl, 0.1, {
        weather: 'sunny',
        timeOfDay: 'night',
        windStrength: 0.7,
        perches,
      }),
    );
    for (const owl of nightOwls) {
      seenNightActivities.add(owl.activity);
      const gy = groundHeightAt(owl.x, owl.z);
      maxAltitude = Math.max(maxAltitude, owl.y - gy);
      assert.ok(owl.y >= gy + 0.5, `owl must stay cleanly above terrain (y=${owl.y.toFixed(2)}, gy=${gy.toFixed(2)})`);
      assert.ok(
        owl.x >= ANIMAL_ROAM_BOUNDS.minX - 0.5 &&
          owl.x <= ANIMAL_ROAM_BOUNDS.maxX + 0.5 &&
          owl.z >= ANIMAL_ROAM_BOUNDS.minZ - 0.5 &&
          owl.z <= ANIMAL_ROAM_BOUNDS.maxZ + 0.5,
        `owl stayed inside valley bounds, got (${owl.x.toFixed(1)}, ${owl.z.toFixed(1)})`,
      );
      if (i > 25) {
        const pose = computeOwlPose(owl, 1.0, 0.5);
        if (pose.eyeGlow > 0.75) sawGlowingEyes = true;
      }
    }
  }

  assert.equal(sawGlowingEyes, true, 'awake nighttime owls should shine luminous golden-amber eyes');
  assert.ok(
    seenNightActivities.has('glide') || seenNightActivities.has('swoop'),
    `nocturnal owls should fly across valley at night, saw ${[...seenNightActivities].join(', ')}`,
  );
  assert.ok(
    seenNightActivities.has('scan') || seenNightActivities.has('hoot'),
    `nocturnal owls should scan/hoot from perches, saw ${[...seenNightActivities].join(', ')}`,
  );
  assert.ok(maxAltitude > 3.8, `gliding owls should soar gracefully above trees, maxAltitude=${maxAltitude.toFixed(2)}`);
});

test('nocturnal woodland hedgehogs sleep curled into spiky quill-balls by day and uncurl to forage safely across the valley at night', () => {
  const initialHedgehogs = createInitialHedgehogStates(2026);
  assert.equal(initialHedgehogs.length, 2, 'should spawn a pair of woodland hedgehogs');

  for (const h of initialHedgehogs) {
    assert.equal(isValidHedgehogPosition(h.x, h.z, 1.0), true, 'hedgehog should spawn in dry safe meadow');
    assert.equal(pondDistanceInfo(h.x, h.z).inWater, false);
  }

  // 1. Daytime: hedgehogs sleep curled tightly into quill-balls
  let dayHedgehogs = initialHedgehogs;
  for (let i = 0; i < 60; i++) {
    dayHedgehogs = dayHedgehogs.map((h) =>
      stepHedgehogBehavior(h, 0.1, {
        weather: 'sunny',
        timeOfDay: 'day',
        windStrength: 0.5,
        pondExtent: 1.0,
      }),
    );
  }
  for (const h of dayHedgehogs) {
    assert.equal(h.activity, 'sleep');
    assert.ok(h.curlBlend > 0.94, `sleeping daytime hedgehog should curl tightly, got curlBlend=${h.curlBlend}`);
    const pose = computeHedgehogPose(h, 1.0, 0.5);
    assert.ok(pose.curlBlend > 0.94 && pose.eyeScaleY <= 0.14);
  }

  // 2. Nighttime: hedgehogs uncurl and actively roam, sniff, and forage while staying outside pond & bounds
  let nightHedgehogs = dayHedgehogs;
  const seenActivities = new Set<string>();
  let maxDisp = 0;

  for (let i = 0; i < 500; i++) {
    nightHedgehogs = nightHedgehogs.map((h, idx) =>
      stepHedgehogBehavior(h, 0.1, {
        weather: 'sunny',
        timeOfDay: 'night',
        windStrength: 0.5,
        pondExtent: 1.0,
        appleSpots: [{ x: -5.4, z: 9.2 }],
        peerPositions: nightHedgehogs.filter((_, j) => j !== idx).map((p) => ({ x: p.x, z: p.z })),
      }),
    );
    for (let idx = 0; idx < nightHedgehogs.length; idx++) {
      const h = nightHedgehogs[idx];
      seenActivities.add(h.activity);
      maxDisp = Math.max(maxDisp, Math.hypot(h.x - initialHedgehogs[idx].x, h.z - initialHedgehogs[idx].z));
      assert.equal(pondDistanceInfo(h.x, h.z).inWater, false, 'hedgehog must never enter pond water');
      assert.ok(
        h.x >= HEDGEHOG_ROAM_BOUNDS.minX - 0.05 &&
          h.x <= HEDGEHOG_ROAM_BOUNDS.maxX + 0.05 &&
          h.z >= HEDGEHOG_ROAM_BOUNDS.minZ - 0.05 &&
          h.z <= HEDGEHOG_ROAM_BOUNDS.maxZ + 0.05,
        `hedgehog stayed inside valley roam bounds, got (${h.x.toFixed(1)}, ${h.z.toFixed(1)})`,
      );
    }
  }
  assert.ok(
    seenActivities.has('waddle') && (seenActivities.has('sniff') || seenActivities.has('forage')),
    `nocturnal hedgehogs should waddle and sniff/forage at night, saw ${[...seenActivities].join(', ')}`,
  );
  assert.ok(maxDisp > 1.8, `nocturnal hedgehogs should visibly explore the valley, maxDisp=${maxDisp.toFixed(2)}`);

  const awakePose = computeHedgehogPose(nightHedgehogs[0], 1.0, 0.5);
  assert.ok(awakePose.curlBlend < 0.1, `awake nocturnal hedgehog should be uncurled, got ${awakePose.curlBlend}`);

  // Direct click at night triggers brief defensive curl-ball tuck
  const curled = triggerHedgehogInterest(nightHedgehogs[0], nightHedgehogs[0].x, nightHedgehogs[0].z, true, 1.0);
  assert.equal(curled.activity, 'curl', 'clicking an awake hedgehog should trigger brief defensive curl');
});

test('all woodland animals follow natural circadian rest habits: deer, rabbits, and sparrows sleep at night while fox naps at bright midday', () => {
  // 1. Diurnal Deer (小鹿): beds down asleep at night, wakes up during day
  let deer = createInitialDeerState(2026);
  for (let i = 0; i < 80; i++) {
    deer = stepDeerBehavior(deer, 0.1, {
      weather: 'sunny',
      timeOfDay: 'night',
      windStrength: 0.4,
      pondExtent: 1.0,
    });
  }
  assert.equal(deer.activity, 'sleep', 'diurnal deer should bed down asleep at night');
  assert.ok((deer.sleepBlend ?? 0) > 0.9, `sleeping deer sleepBlend should approach 1, got ${deer.sleepBlend}`);
  const deerSleepPose = computeDeerPose(deer, 1.0, 0.4);
  assert.ok(deerSleepPose.bodyBobY < -0.35, `bedded deer torso should lower onto grass, got ${deerSleepPose.bodyBobY}`);
  assert.ok(deerSleepPose.eyeScaleY <= 0.14, `sleeping deer eyes should close, got ${deerSleepPose.eyeScaleY}`);

  for (let i = 0; i < 40; i++) {
    deer = stepDeerBehavior(deer, 0.1, {
      weather: 'sunny',
      timeOfDay: 'day',
      windStrength: 0.4,
      pondExtent: 1.0,
    });
  }
  assert.notEqual(deer.activity, 'sleep', 'deer should wake back up when daytime returns');

  // 2. Diurnal Rabbits (兔子): settle into sleeping bunny-loaves with folded ears at night
  let rabbits = createInitialRabbitStates(2026);
  for (let i = 0; i < 80; i++) {
    rabbits = rabbits.map((r) =>
      stepRabbitBehavior(r, 0.1, {
        weather: 'sunny',
        timeOfDay: 'night',
        windStrength: 0.4,
        pondExtent: 1.0,
      }),
    );
  }
  for (const r of rabbits) {
    assert.equal(r.activity, 'sleep', 'diurnal rabbits should sleep at night');
    assert.ok((r.sleepBlend ?? 0) > 0.9);
    const pose = computeRabbitPose(r, 1.0, 0.4);
    assert.ok(pose.earLeftPitchX < -0.9, `sleeping rabbit ears should fold back, got ${pose.earLeftPitchX}`);
    assert.ok(pose.eyeScaleY <= 0.14, `sleeping rabbit eyes should close, got ${pose.eyeScaleY}`);
  }

  // 3. Diurnal Sparrows (麻雀): fly up to tree perches and tuck asleep at night
  const sparrowPerches: SparrowPerch[] = [
    { x: HERO_LANDMARKS.loneTree.x, y: groundHeightAt(HERO_LANDMARKS.loneTree.x, HERO_LANDMARKS.loneTree.z) + 3.4, z: HERO_LANDMARKS.loneTree.z },
    { x: -8.0, y: groundHeightAt(-8.0, -10.0) + 3.2, z: -10.0 },
  ];
  let sparrows = createInitialSparrowStates(2026);
  for (let i = 0; i < 240; i++) {
    sparrows = sparrows.map((sp) =>
      stepSparrowBehavior(sp, 0.05, {
        weather: 'sunny',
        timeOfDay: 'night',
        windStrength: 0.4,
        pondExtent: 1.0,
        perches: sparrowPerches,
      }),
    );
  }
  for (const sp of sparrows) {
    assert.equal(sp.activity, 'sleep', 'diurnal sparrows should roost asleep on branches at night');
    assert.ok((sp.sleepBlend ?? 0) > 0.9);
    const pose = computeSparrowPose(sp, 1.0, 0.4);
    assert.ok(pose.blinkScaleY <= 0.15, `sleeping sparrow eyes should close, got ${pose.blinkScaleY}`);
  }

  // 4. Crepuscular / Nocturnal-leaning Fox (小狐狸): active at night & afternoon, curls into midday nap at high noon (76°)
  let fox = createInitialFoxState(2026);
  for (let i = 0; i < 80; i++) {
    fox = stepFoxBehavior(fox, 0.1, {
      weather: 'sunny',
      timeOfDay: 'night',
      sunElevationDeg: 20,
      windStrength: 0.5,
      pondExtent: 1.0,
    });
  }
  assert.notEqual(fox.activity, 'sleep', 'fox should stay lively and awake at night');

  for (let i = 0; i < 80; i++) {
    fox = stepFoxBehavior(fox, 0.1, {
      weather: 'sunny',
      timeOfDay: 'day',
      sunElevationDeg: 76,
      windStrength: 0.5,
      pondExtent: 1.0,
    });
  }
  assert.equal(fox.activity, 'sleep', 'fox should curl into a midday nap under bright high noon sun');
  assert.ok((fox.sleepBlend ?? 0) > 0.9);
  const foxNapPose = computeFoxPose(fox, 1.0, 0.4);
  assert.ok(foxNapPose.tailSeg1YawY < -0.7, `napping fox should wrap fluffy tail around body, got ${foxNapPose.tailSeg1YawY}`);
  assert.ok(foxNapPose.eyeScaleY <= 0.14, `napping fox eyes should close, got ${foxNapPose.eyeScaleY}`);

  // Clicking a napping fox wakes it into a playful hop
  const wokenFox = triggerFoxInterest(fox, fox.x, fox.z, true, 1.0);
  assert.equal(wokenFox.activity, 'hop');
  assert.ok((wokenFox.wakeTimer ?? 0) > 0);
});

test('owl perches derive from real 3D tree bough geometry and perched owls stay locked to moving/growing branch coordinates', () => {
  // 1. Every apple, willow, and sakura variant exposes a finite, elevated wooden bough perch point
  for (let v = 0; v < APPLE_TREE_VARIANT_COUNT; v++) {
    const p = getAppleTreePerchLocal(v);
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z));
    assert.ok(p.y > 0.4 && p.y < 1.8, `apple variant ${v} bough perch should sit on upper primary limb, got y=${p.y.toFixed(3)}`);
    assert.ok(Math.hypot(p.x, p.z) > 0.08, `apple variant ${v} perch should rest out on a branch`);
  }
  for (let v = 0; v < WILLOW_TREE_VARIANT_COUNT; v++) {
    const p = getWillowTreePerchLocal(v);
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z));
    assert.ok(p.y > 0.4 && p.y < 1.8, `willow variant ${v} bough perch should sit on upper primary limb, got y=${p.y.toFixed(3)}`);
    assert.ok(Math.hypot(p.x, p.z) > 0.08, `willow variant ${v} perch should rest out on a branch`);
  }
  for (let v = 0; v < SAKURA_TREE_VARIANT_COUNT; v++) {
    const p = getSakuraTreePerchLocal(v);
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z));
    assert.ok(p.y > 0.4 && p.y < 1.8, `sakura variant ${v} bough perch should sit on upper primary limb, got y=${p.y.toFixed(3)}`);
    assert.ok(Math.hypot(p.x, p.z) > 0.08, `sakura variant ${v} perch should rest out on a branch`);
  }

  // 2. Hero owl 0 locks onto 'loneTree' and tracks live branch movement (growth + wind sway) without floating
  const livePerches = [
    { id: 'loneTree', x: 5.5, y: 2.15, z: -2.0 },
    { id: 'apple-0-0', x: -7.5, y: 2.45, z: -7.2 },
  ];
  const owls = createInitialOwlStates(livePerches, 2026);
  assert.equal(owls[0].perchId, 'loneTree', 'hero owl 0 should start anchored on the lone tree roost limb');
  assert.equal(owls[1].perchId, 'apple-0-0', 'second owl should anchor on a distinct tree branch');

  // Simulate the lone tree growing taller and swaying gently in a breeze
  livePerches[0] = { id: 'loneTree', x: 5.64, y: 2.68, z: -1.91 };
  const stepped = stepOwlBehavior(owls[0], 0.1, {
    weather: 'sunny',
    timeOfDay: 'day',
    windStrength: 1.2,
    perches: livePerches,
  });
  assert.equal(stepped.activity, 'sleep');
  assert.equal(stepped.perchId, 'loneTree');
  assert.ok(Math.abs(stepped.x - 5.64) < 1e-6 && Math.abs(stepped.y - 2.68) < 1e-6 && Math.abs(stepped.z - -1.91) < 1e-6,
    'perched owl must track exact live branch coordinates through tree growth and wind sway');

  // 3. If a host tree disappears (dies/falls), a perched owl smoothly glides to a surviving tree branch
  const survivingPerches = [{ id: 'apple-0-0', x: -7.5, y: 2.45, z: -7.2 }];
  const relocated = stepOwlBehavior(stepped, 0.1, {
    weather: 'sunny',
    timeOfDay: 'day',
    windStrength: 0.6,
    perches: survivingPerches,
  });
  assert.equal(relocated.activity, 'glide', 'owl whose host tree disappeared should fly to a living branch');
  assert.equal(relocated.targetPerchId, 'apple-0-0');
});

test('hillside grass palette and hillside wildflower waves correspond distinctly to Spring, Summer, Autumn, and Winter', () => {
  const rgb = (hex: number) => ({
    r: (hex >> 16) & 0xff,
    g: (hex >> 8) & 0xff,
    b: hex & 0xff,
  });

  const spring = computeSeasonalEnvironment(94); // 清明
  const summer = computeSeasonalEnvironment(178); // 夏至–小暑
  const autumn = computeSeasonalEnvironment(276); // 秋分–寒露
  const winter = computeSeasonalEnvironment(16); // 大寒

  const sp = rgb(spring.meadowSunlitHex);
  const su = rgb(summer.meadowSunlitHex);
  const au = rgb(autumn.meadowSunlitHex);
  const wi = rgb(winter.meadowSunlitHex);

  // 1. Spring & Summer sunlit meadows are green-dominant (G > R > B), with Summer deeper/richer than bright tender Spring
  assert.ok(sp.g > sp.r && sp.r > sp.b, `spring grass must be fresh bright green, got #${spring.meadowSunlitHex.toString(16)}`);
  assert.ok(su.g > su.r && su.r > su.b, `summer grass must be lush emerald-green, got #${summer.meadowSunlitHex.toString(16)}`);
  assert.ok(sp.g > su.g + 10, `spring grass (#${spring.meadowSunlitHex.toString(16)}) should be brighter/tenderer than deep summer (#${summer.meadowSunlitHex.toString(16)})`);

  // 2. Autumn hillside grass shifts unmistakably to warm golden-amber (R clearly > G > B)
  assert.ok(au.r > au.g + 18 && au.g > au.b + 45, `autumn grass must be warm golden-amber, got #${autumn.meadowSunlitHex.toString(16)}`);

  // 3. Winter hillside grass shifts to muted frost-cured straw-tan (R > G > B, cooler/less saturated than autumn, not white snow)
  assert.ok(wi.r > wi.g && wi.g > wi.b, `winter grass must be dry straw-tan, got #${winter.meadowSunlitHex.toString(16)}`);
  assert.ok(wi.r - wi.b < au.r - au.b - 25, `winter grass should be notably more muted/desaturated than golden autumn`);
  assert.ok(wi.b < 0xc0 && wi.r < 0xd8, 'winter grass must remain dormant dry earth/straw, not fake snow');

  // 4. All 4 seasonal wildflower waves populate sweeping hillside drifts (z < -12) as well as foreground meadow
  const layout = generateLandscapePlacements(202604, 2026);
  for (const spName of ['springRapeseed', 'summerDaisyBell', 'autumnCosmos', 'winterSnowdrop'] as const) {
    const hillCount = layout.seasonalFlowers.filter((f) => f.species === spName && f.z < -12).length;
    assert.ok(hillCount >= 30, `${spName} should populate abundant hillside flowers (z < -12), got ${hillCount}`);
    // Verify seasonal tint helper returns valid distinct 24-bit colors across variants & senescence
    const t0 = computeSeasonalFlowerTintHex(spName, 0, 0);
    const t1 = computeSeasonalFlowerTintHex(spName, 0, 1);
    const t2 = computeSeasonalFlowerTintHex(spName, 0, 2);
    const tFade = computeSeasonalFlowerTintHex(spName, 1, 0);
    assert.ok(t0 !== t1 || t1 !== t2, `${spName} should exhibit subtle multi-hue floral tint variation`);
    assert.notEqual(t0, tFade, `${spName} should shift tint gently during late-season senescence`);
  }

  // 5. Peak of each season displays ONLY its corresponding seasonal flowers (zero opposite-season leakage)
  assert.ok(evaluateSeasonalFlowerState('springRapeseed', 94, 0).visible);
  assert.equal(evaluateSeasonalFlowerState('summerDaisyBell', 94, 0).visible, false);
  assert.equal(evaluateSeasonalFlowerState('autumnCosmos', 94, 0).visible, false);
  assert.equal(evaluateSeasonalFlowerState('winterSnowdrop', 94, 0).visible, false);

  assert.ok(evaluateSeasonalFlowerState('summerDaisyBell', 178, 0).visible);
  assert.equal(evaluateSeasonalFlowerState('springRapeseed', 178, 0).visible, false);
  assert.equal(evaluateSeasonalFlowerState('autumnCosmos', 178, 0).visible, false);
  assert.equal(evaluateSeasonalFlowerState('winterSnowdrop', 178, 0).visible, false);

  assert.ok(evaluateSeasonalFlowerState('autumnCosmos', 276, 0).visible);
  assert.equal(evaluateSeasonalFlowerState('springRapeseed', 276, 0).visible, false);
  assert.equal(evaluateSeasonalFlowerState('summerDaisyBell', 276, 0).visible, false);
  assert.equal(evaluateSeasonalFlowerState('winterSnowdrop', 276, 0).visible, false);

  assert.ok(evaluateSeasonalFlowerState('winterSnowdrop', 16, 0).visible);
  assert.equal(evaluateSeasonalFlowerState('springRapeseed', 16, 0).visible, false);
  assert.equal(evaluateSeasonalFlowerState('summerDaisyBell', 16, 0).visible, false);
  assert.equal(evaluateSeasonalFlowerState('autumnCosmos', 16, 0).visible, false);
});

test('sparrows perch strictly on real 3D wooden branches across bare leafless trees and never float in midair', () => {
  // 1. Every deciduous tree archetype exposes a real wooden bough perch point for sparrows
  for (let v = 0; v < BARE_TREE_VARIANT_COUNT; v++) {
    const p = getBareTreePerchLocal(v);
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z));
    assert.ok(p.y > 0.35 && p.y < 1.8, `bare tree variant ${v} perch must lie on upper wooden bough, got y=${p.y.toFixed(3)}`);
    assert.ok(Math.hypot(p.x, p.z) > 0.06, `bare tree variant ${v} perch must rest out on a branch`);
  }
  for (let v = 0; v < APPLE_TREE_VARIANT_COUNT; v++) {
    const sp = getAppleTreeSparrowPerchLocal(v);
    const owl = getAppleTreePerchLocal(v);
    assert.ok(sp.y > 0.35 && sp.y < 1.8 && Math.hypot(sp.x, sp.z) > 0.06);
    assert.ok(sp.distanceTo(owl) > 0.15, `apple variant ${v} sparrow perch should sit on a distinct bough from the owl roost`);
  }
  for (let v = 0; v < WILLOW_TREE_VARIANT_COUNT; v++) {
    const sp = getWillowTreeSparrowPerchLocal(v);
    const owl = getWillowTreePerchLocal(v);
    assert.ok(sp.y > 0.35 && sp.y < 1.8 && Math.hypot(sp.x, sp.z) > 0.06);
    assert.ok(sp.distanceTo(owl) > 0.15, `willow variant ${v} sparrow perch should sit on a distinct bough from the owl roost`);
  }
  for (let v = 0; v < SAKURA_TREE_VARIANT_COUNT; v++) {
    const sp = getSakuraTreeSparrowPerchLocal(v);
    const owl = getSakuraTreePerchLocal(v);
    assert.ok(sp.y > 0.35 && sp.y < 1.8 && Math.hypot(sp.x, sp.z) > 0.06);
    assert.ok(sp.distanceTo(owl) > 0.15, `sakura variant ${v} sparrow perch should sit on a distinct bough from the owl roost`);
  }

  // 2. At night, a grounded sparrow flies to a real branch ID, locks to live branch motion, and keeps feet planted (legTuck === 0)
  const livePerches = [
    { id: 'loneTree-sparrow-0', x: 5.2, y: 2.85, z: -2.1 },
    { id: 'apple-sparrow-0-0', x: -7.1, y: 2.40, z: -7.0 },
  ];
  let sparrow = createInitialSparrowStates(2026)[0];
  for (let step = 0; step < 300; step++) {
    sparrow = stepSparrowBehavior(sparrow, 0.05, {
      weather: 'sunny',
      timeOfDay: 'night',
      windStrength: 0.5,
      pondExtent: 1.0,
      perches: livePerches,
    });
    if (sparrow.activity === 'sleep') break;
  }
  assert.equal(sparrow.activity, 'sleep', 'sparrow should reach a branch and sleep at night');
  assert.ok(sparrow.perchId === 'loneTree-sparrow-0' || sparrow.perchId === 'apple-sparrow-0-0', 'sleeping sparrow must bind to a real branch ID');
  const sleepingPose = computeSparrowPose({ ...sparrow, sleepBlend: 1 }, 4.2, 0.4);
  assert.equal(sleepingPose.legTuck, 0, 'sleeping sparrow must keep legTuck === 0 so toes stay firmly planted on branch wood');

  // 3. When the host branch moves (tree growth + wind sway), the sparrow stays glued to the exact live branch coordinate
  const boundIdx = livePerches.findIndex((p) => p.id === sparrow.perchId);
  livePerches[boundIdx] = {
    ...livePerches[boundIdx],
    x: livePerches[boundIdx].x + 0.18,
    y: livePerches[boundIdx].y + 0.42,
    z: livePerches[boundIdx].z - 0.11,
  };
  const tracked = stepSparrowBehavior(sparrow, 0.05, {
    weather: 'sunny',
    timeOfDay: 'night',
    windStrength: 1.1,
    pondExtent: 1.0,
    perches: livePerches,
  });
  assert.ok(
    Math.abs(tracked.x - livePerches[boundIdx].x) < 1e-6 &&
      Math.abs(tracked.y - livePerches[boundIdx].y) < 1e-6 &&
      Math.abs(tracked.z - livePerches[boundIdx].z) < 1e-6,
    'perched/sleeping sparrow must follow exact live branch coordinates without floating',
  );

  // 4. If the host tree dies/disappears, the sparrow immediately takes flight to a surviving branch
  const surviving = livePerches.filter((p) => p.id !== tracked.perchId);
  const relocated = stepSparrowBehavior(tracked, 0.05, {
    weather: 'sunny',
    timeOfDay: 'night',
    windStrength: 0.5,
    pondExtent: 1.0,
    perches: surviving,
  });
  assert.equal(relocated.activity, 'fly', 'sparrow whose host branch disappeared must take flight instead of floating');
  assert.equal(relocated.targetPerchId, surviving[0].id);

  // 5. An elevated sparrow that is NOT perched (e.g. high ground/air state without perchId) must NOT fall asleep in midair
  const midairLook = {
    ...createInitialSparrowStates(2026)[0],
    activity: 'look' as const,
    y: groundHeightAt(2.3, 11.4) + 2.5,
    perchId: undefined,
  };
  const nightResponse = stepSparrowBehavior(midairLook, 0.05, {
    weather: 'sunny',
    timeOfDay: 'night',
    windStrength: 0.3,
    pondExtent: 1.0,
    perches: livePerches,
  });
  assert.equal(nightResponse.activity, 'fly', 'unperched elevated sparrow must fly to a real branch instead of sleeping in midair');
  assert.ok(nightResponse.targetPerchId, 'night roost flight must target a live wooden branch ID');
});

test('species-specific animal shelters stay clear of trees/pond, guide circadian resting home, and construct valid 3D geometry', () => {
  // 1. Validate shelter placements against the real valley forest obstacles
  const { bushes, appleTrees, willowTrees, sakuraTrees } = generateLandscapePlacements(202604, 2026);
  const valleyObstacles: AnimalObstacle[] = [
    { x: HERO_LANDMARKS.loneTree.x, z: HERO_LANDMARKS.loneTree.z, radius: 1.55 },
  ];
  for (const a of appleTrees) if (!a.isRecruitment) valleyObstacles.push({ x: a.x, z: a.z, radius: 1.05 });
  for (const w of willowTrees) if (!w.isRecruitment) valleyObstacles.push({ x: w.x, z: w.z, radius: 1.05 });
  for (const sk of sakuraTrees) if (!sk.isRecruitment) valleyObstacles.push({ x: sk.x, z: sk.z, radius: 1.05 });
  for (const b of bushes) {
    if (!b.isRecruitment && b.z > 2 && b.z < 16) {
      valleyObstacles.push({ x: b.x, z: b.z, radius: Math.min(1.25, Math.max(0.65, b.scaleX * 0.35)) });
    }
  }

  const shelters = computeValleyAnimalShelters(valleyObstacles);
  const backObstacles = buildShelterBackObstacles(shelters);

  const allShelterCenters = [
    { name: 'foxDen', x: shelters.foxDen.x, z: shelters.foxDen.z },
    { name: 'rabbitWarren', x: shelters.rabbitWarren.x, z: shelters.rabbitWarren.z },
    { name: 'deerBed', x: shelters.deerBed.x, z: shelters.deerBed.z },
    { name: 'hedgehogNest0', x: shelters.hedgehogNests[0].x, z: shelters.hedgehogNests[0].z },
    { name: 'hedgehogNest1', x: shelters.hedgehogNests[1].x, z: shelters.hedgehogNests[1].z },
  ];
  for (const s of allShelterCenters) {
    assert.ok(Number.isFinite(groundHeightAt(s.x, s.z)), `${s.name} must have finite ground height`);
    assert.ok(
      s.x >= ANIMAL_ROAM_BOUNDS.minX &&
        s.x <= ANIMAL_ROAM_BOUNDS.maxX &&
        s.z >= ANIMAL_ROAM_BOUNDS.minZ &&
        s.z <= ANIMAL_ROAM_BOUNDS.maxZ,
      `${s.name} must lie within valley roam bounds`,
    );
    assert.ok(
      pondDistanceInfo(s.x, s.z).normalizedDist > 1.25,
      `${s.name} must sit dry outside the meadow pond`,
    );
    assert.ok(
      !(Math.abs(s.x) < 8.0 && s.z > 4.0),
      `${s.name} at (${s.x.toFixed(1)}, ${s.z.toFixed(1)}) must be dispersed outside the central foreground valley clearing`,
    );
  }

  // Verify wide forest-wide dispersion: every pair of ground shelters must be >= 9.0m apart
  for (let i = 0; i < allShelterCenters.length; i++) {
    for (let j = i + 1; j < allShelterCenters.length; j++) {
      const a = allShelterCenters[i];
      const b = allShelterCenters[j];
      const pairDist = Math.hypot(a.x - b.x, a.z - b.z);
      assert.ok(
        pairDist >= 9.0,
        `${a.name} and ${b.name} must be well dispersed across the forest (dist=${pairDist.toFixed(2)}m)`,
      );
    }
  }
  assert.ok(
    allShelterCenters.some((s) => s.x < -10) && allShelterCenters.some((s) => s.x > 10),
    'ground shelters must span both western and eastern wings of the forest',
  );
  assert.ok(
    allShelterCenters.filter((s) => s.z < -10).length >= 2,
    'at least two ground shelters must be tucked into the midground/hillside forest slopes',
  );

  // Every front rest apron must be unobstructed by its own shelter's back-mound collision obstacle
  const restChecks = [
    { name: 'foxRest', spot: shelters.foxDen.restSpot, obs: backObstacles[0] },
    { name: 'rabbitRest0', spot: shelters.rabbitWarren.restSpots[0], obs: backObstacles[1] },
    { name: 'rabbitRest1', spot: shelters.rabbitWarren.restSpots[1], obs: backObstacles[1] },
    { name: 'hedgehogRest0', spot: shelters.hedgehogNests[0].restSpot, obs: backObstacles[2] },
    { name: 'hedgehogRest1', spot: shelters.hedgehogNests[1].restSpot, obs: backObstacles[3] },
  ];
  for (const rc of restChecks) {
    const d = Math.hypot(rc.spot.x - rc.obs.x, rc.spot.z - rc.obs.z);
    assert.ok(
      d > rc.obs.radius * 0.72,
      `${rc.name} must sit clear of its back-mound obstacle (dist=${d.toFixed(2)}, r=${rc.obs.radius})`,
    );
  }

  // 2. Fox trots back to its hillside earth den at midday and curls up to nap at the entrance apron
  let fox: ReturnType<typeof createInitialFoxState> = {
    ...createInitialFoxState(101),
    x: shelters.foxDen.restSpot.x + 3.2,
    z: shelters.foxDen.restSpot.z + 1.8,
    activity: 'survey',
  };
  for (let i = 0; i < 240; i++) {
    fox = stepFoxBehavior(fox, 0.08, {
      weather: 'sunny',
      timeOfDay: 'day',
      sunElevationDeg: 70,
      windStrength: 0.3,
      pondExtent: 1.0,
      obstacles: valleyObstacles,
      denRestSpot: shelters.foxDen.restSpot,
    });
    if (fox.activity === 'sleep') break;
  }
  assert.equal(fox.activity, 'sleep', 'fox should trot home and sleep at its hillside den at midday');
  assert.ok(
    Math.hypot(fox.x - shelters.foxDen.restSpot.x, fox.z - shelters.foxDen.restSpot.z) < 1.15,
    'fox should sleep right on its earth den entrance apron',
  );

  // 3. Spotted deer walks back to its woodland moss & fern bed at night and beds down inside it
  let deer: ReturnType<typeof createInitialDeerState> = {
    ...createInitialDeerState(202),
    x: shelters.deerBed.restSpot.x - 3.0,
    z: shelters.deerBed.restSpot.z + 1.6,
    activity: 'idle',
  };
  for (let i = 0; i < 240; i++) {
    deer = stepDeerBehavior(deer, 0.08, {
      weather: 'sunny',
      timeOfDay: 'night',
      windStrength: 0.25,
      pondExtent: 1.0,
      obstacles: valleyObstacles,
      bedSpot: shelters.deerBed.restSpot,
    });
    if (deer.activity === 'sleep') break;
  }
  assert.equal(deer.activity, 'sleep', 'deer should walk home to its woodland fern bed at night');
  assert.ok(
    Math.hypot(deer.x - shelters.deerBed.restSpot.x, deer.z - shelters.deerBed.restSpot.z) < 1.25,
    'deer should sleep inside its woodland moss & fern bedding hollow',
  );

  // 4. Both meadow rabbits hop home to their twin-burrow warren entrances at night
  const rabbits: ReturnType<typeof createInitialRabbitStates> = createInitialRabbitStates(303).map((r, idx) => ({
    ...r,
    x: shelters.rabbitWarren.restSpots[idx].x + (idx === 0 ? -2.4 : 2.4),
    z: shelters.rabbitWarren.restSpots[idx].z + 1.4,
    activity: 'idle',
  }));
  for (let idx = 0; idx < rabbits.length; idx++) {
    let rb = rabbits[idx];
    const targetSpot = shelters.rabbitWarren.restSpots[idx];
    for (let i = 0; i < 240; i++) {
      rb = stepRabbitBehavior(rb, 0.08, {
        weather: 'sunny',
        timeOfDay: 'night',
        windStrength: 0.2,
        pondExtent: 1.0,
        obstacles: valleyObstacles,
        warrenSpot: targetSpot,
      });
      if (rb.activity === 'sleep') break;
    }
    assert.equal(rb.activity, 'sleep', `rabbit ${idx} should hop home to warren entrance and sleep at night`);
    assert.ok(
      Math.hypot(rb.x - targetSpot.x, rb.z - targetSpot.z) < 1.1,
      `rabbit ${idx} should sleep beside its burrow entrance`,
    );
  }

  // 5. Nocturnal hedgehog waddles back to its hollow-log leaf nest at dawn and curls up inside
  let hh: ReturnType<typeof createInitialHedgehogStates>[number] = {
    ...createInitialHedgehogStates(404)[0],
    x: shelters.hedgehogNests[0].restSpot.x + 2.2,
    z: shelters.hedgehogNests[0].restSpot.z + 1.2,
    activity: 'waddle',
    sleepBlend: 0,
    curlBlend: 0,
  };
  for (let i = 0; i < 260; i++) {
    hh = stepHedgehogBehavior(hh, 0.08, {
      weather: 'sunny',
      timeOfDay: 'day',
      windStrength: 0.2,
      pondExtent: 1.0,
      obstacles: valleyObstacles,
      nestSpot: shelters.hedgehogNests[0].restSpot,
    });
    if (hh.activity === 'sleep') break;
  }
  assert.equal(hh.activity, 'sleep', 'hedgehog should waddle home to its hollow-log leaf nest at dawn');
  assert.ok(
    Math.hypot(hh.x - shelters.hedgehogNests[0].restSpot.x, hh.z - shelters.hedgehogNests[0].restSpot.z) < 0.95,
    'hedgehog should curl up inside its hollow-log dry-leaf alcove',
  );

  // 6. Sparrows prioritize woven twig nests (`isNest: true`) over bare branches at night
  const mixedSparrowPerches = [
    { id: 'bare-branch-near', x: 0.5, y: 2.8, z: 11.0, isNest: false },
    { id: 'loneTree-sparrow-0', x: 3.1, y: 3.1, z: 10.2, isNest: true },
    { id: 'apple-sparrow-0-0', x: -5.8, y: 2.9, z: 9.1, isNest: true },
  ];
  let sp = createInitialSparrowStates(505)[0];
  for (let i = 0; i < 240; i++) {
    sp = stepSparrowBehavior(sp, 0.05, {
      weather: 'sunny',
      timeOfDay: 'night',
      windStrength: 0.3,
      pondExtent: 1.0,
      perches: mixedSparrowPerches,
    });
    if (sp.activity === 'sleep') break;
  }
  assert.equal(sp.activity, 'sleep', 'sparrow should fly into a woven twig nest and sleep at night');
  assert.ok(
    sp.perchId === 'loneTree-sparrow-0' || sp.perchId === 'apple-sparrow-0-0',
    `sparrow should prioritize woven nest perches at night (got ${sp.perchId})`,
  );

  // 7. Owls prioritize sculpted tree-hollow perches (`isHollow: true`) for daytime sleep
  const mixedOwlPerches = [
    { id: 'loneTree', x: 3.5, y: 3.0, z: 10.4, isHollow: true },
    { id: 'apple-0-0', x: -6.0, y: 2.9, z: 9.0, isHollow: true },
    { id: 'distant-branch', x: -12.0, y: 4.0, z: -15.0, isHollow: false },
  ];
  let owl: ReturnType<typeof createInitialOwlStates>[number] = {
    ...createInitialOwlStates(mixedOwlPerches, 606)[0],
    activity: 'scan',
    perchId: 'distant-branch',
    x: -12.0,
    y: 4.0,
    z: -15.0,
    sleepBlend: 0,
  };
  for (let i = 0; i < 240; i++) {
    owl = stepOwlBehavior(owl, 0.08, {
      weather: 'sunny',
      timeOfDay: 'day',
      windStrength: 0.3,
      perches: mixedOwlPerches,
    });
    if (owl.activity === 'sleep') break;
  }
  assert.equal(owl.activity, 'sleep', 'owl should glide home to a tree hollow to sleep in daytime');
  assert.ok(
    owl.perchId === 'loneTree' || owl.perchId === 'apple-0-0',
    `owl should sleep beside a tree hollow (got ${owl.perchId})`,
  );

  // 8. Verify all 6 3D shelter geometry builders construct valid non-empty Three.js groups cleanly
  const dummyTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  const stubPack = {
    toonGradient: dummyTex,
    contactShadowMap: dummyTex,
  } as unknown as Parameters<typeof createFoxDenGroup>[0];

  const builtShelters = [
    createFoxDenGroup(stubPack),
    createRabbitWarrenGroup(stubPack),
    createHedgehogLeafNestGroup(stubPack),
    createDeerWoodlandBedGroup(stubPack),
    createSparrowTwigNestGroup(stubPack),
    createOwlTreeHollowGroup(stubPack),
  ];
  for (const g of builtShelters) {
    let meshCount = 0;
    g.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) meshCount++;
    });
    assert.ok(meshCount >= 4, `${g.name} should construct a rich multi-part 3D shelter (meshes=${meshCount})`);
  }
});

test('highland terraced terrain preset transforms relief, alpine lake, rock strata, dry placements, dispersed shelters, and camera presets cleanly', () => {
  assert.equal(getActiveTerrainPreset(), 'valley', 'default active terrain preset should be valley');
  assert.ok(TERRAIN_PRESETS.valley && TERRAIN_PRESETS.highland, 'both valley and highland presets should be registered');
  assert.equal(terrainRockSlopeFactor(26, -12), 0, 'classic valley terrain should keep pure pastoral meadow coloring');

  try {
    setActiveTerrainPreset('highland');
    assert.equal(getActiveTerrainPreset(), 'highland');

    // 1. Alpine mirror lake shifts to the left-center cove and Hero Lone Tree frames the sunlit lakeside promontory
    assert.ok(POND_CENTER.x < -5.0, `highland alpine lake should sit in left-center cove, got x=${POND_CENTER.x}`);
    assert.ok(
      HERO_LANDMARKS.loneTree.x < 0,
      `highland Hero Lone Tree should anchor the lakeside promontory, got x=${HERO_LANDMARKS.loneTree.x}`,
    );

    // 2. Twin alpine peaks tower well above the dramatic central mountain pass saddle
    const westPeakH = groundHeightAt(-26.5, -63);
    const eastPeakH = groundHeightAt(24.5, -65);
    const centralPassH = groundHeightAt(-1.0, -65);
    assert.ok(
      westPeakH > 22 && eastPeakH > 22,
      `highland twin skyline peaks should rise above 22m (west=${westPeakH.toFixed(1)}, east=${eastPeakH.toFixed(1)})`,
    );
    assert.ok(
      westPeakH - centralPassH >= 8.0 && eastPeakH - centralPassH >= 8.0,
      `central V-shaped mountain pass should dip dramatically below twin peaks (west=${westPeakH.toFixed(1)}, east=${eastPeakH.toFixed(1)}, pass=${centralPassH.toFixed(1)})`,
    );

    // 3. Steep highland terrace risers, bluffs, and alpine crags expose painterly rock strata
    let maxRockSlope = 0;
    for (let x = -34; x <= 34; x += 4) {
      for (let z = -66; z <= 12; z += 4) {
        maxRockSlope = Math.max(maxRockSlope, terrainRockSlopeFactor(x, z));
      }
    }
    assert.ok(
      maxRockSlope > 0.35,
      `highland cliffs & terrace risers should produce prominent limestone/alpine rock strata (max=${maxRockSlope.toFixed(2)})`,
    );

    // 4. Alpine lake basin is smoothly recessed below its surrounding shoreline banks
    const waterY = pondWaterSurfaceY();
    const bedY = groundHeightAt(POND_CENTER.x, POND_CENTER.z);
    assert.ok(
      bedY < waterY - 0.55,
      `highland alpine lake bed (${bedY.toFixed(2)}) must sit well below water surface (${waterY.toFixed(2)})`,
    );
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const r = pondRadiusAtAngle(a) * 1.24;
      const pt = pondLocalToWorld(Math.cos(a) * r, Math.sin(a) * r);
      assert.ok(
        groundHeightAt(pt.x, pt.z) > waterY + 0.02,
        `highland lake shoreline bank should rise above water level at angle ${a.toFixed(2)}`,
      );
    }

    // 5. All highland trees, flowers, and footpath stones stay dry and clear of the Hero Lone Tree trunk
    const placements = generateLandscapePlacements(202604, 1337);
    assert.ok(placements.willowTrees.length >= 3, 'highland should include lakeside weeping willows');
    assert.ok(placements.appleTrees.length >= 6, 'highland should populate terraced orchard apple trees');
    assert.ok(placements.sakuraTrees.length >= 4, 'highland should populate upper-terrace sakura groves');
    assert.ok(placements.seasonalFlowers.length >= 80, 'highland should scatter seasonal wildflowers across terraces');
    assert.ok(placements.footpathStones.length >= 16, 'highland should wind a pebble footpath along the promontory');

    for (const w of placements.willowTrees) {
      assert.ok(
        pondDistanceInfo(w.x, w.z).normalizedDist >= 1.12,
        `highland willow (${w.x.toFixed(1)}, ${w.z.toFixed(1)}) must stand dry on lake shoreline`,
      );
    }
    for (const a of placements.appleTrees) {
      assert.equal(pondDistanceInfo(a.x, a.z).inWater, false, 'highland apple tree must stay dry');
      assert.ok(
        Math.hypot(a.x - HERO_LANDMARKS.loneTree.x, a.z - HERO_LANDMARKS.loneTree.z) >= 3.2,
        'highland apple tree must stay clear of Hero Lone Tree',
      );
    }
    for (const s of placements.sakuraTrees) {
      assert.equal(pondDistanceInfo(s.x, s.z).inWater, false, 'highland sakura tree must stay dry');
    }
    for (const f of placements.seasonalFlowers) {
      assert.equal(pondDistanceInfo(f.x, f.z).inWater, false, 'highland wildflower must stay dry');
    }
    for (const p of placements.footpathStones) {
      assert.equal(pondDistanceInfo(p.x, p.z).inWater, false, 'highland footpath stone must stay dry');
    }

    // 6. Highland animal shelters stay dry, dispersed across the forest, and animals spawn cleanly
    const shelters = computeValleyAnimalShelters();
    const groundShelters: Array<{ label: string; x: number; z: number }> = [
      { label: 'foxDen', x: shelters.foxDen.x, z: shelters.foxDen.z },
      { label: 'deerBed', x: shelters.deerBed.x, z: shelters.deerBed.z },
      { label: 'rabbitWarren', x: shelters.rabbitWarren.x, z: shelters.rabbitWarren.z },
      ...shelters.hedgehogNests.map((n, idx) => ({ label: `hedgehogNest-${idx}`, x: n.x, z: n.z })),
    ];
    for (const sh of groundShelters) {
      assert.equal(pondDistanceInfo(sh.x, sh.z).inWater, false, `highland shelter ${sh.label} must stay dry`);
      assert.ok(
        !isNearPond(sh.x, sh.z, 1.35),
        `highland shelter ${sh.label} must stay well clear of alpine lake`,
      );
    }
    for (let i = 0; i < groundShelters.length; i++) {
      for (let j = i + 1; j < groundShelters.length; j++) {
        const d = Math.hypot(groundShelters[i].x - groundShelters[j].x, groundShelters[i].z - groundShelters[j].z);
        assert.ok(
          d >= 9.0,
          `highland shelters ${groundShelters[i].label} & ${groundShelters[j].label} should be well dispersed (dist=${d.toFixed(1)}m)`,
        );
      }
    }

    const fox = createInitialFoxState(2026);
    const rabbits = createInitialRabbitStates(7731);
    assert.equal(pondDistanceInfo(fox.x, fox.z).inWater, false, 'highland initial fox must be dry');
    assert.ok(
      Math.hypot(fox.x - HERO_LANDMARKS.loneTree.x, fox.z - HERO_LANDMARKS.loneTree.z) >= 1.6,
      'highland initial fox must stand clear of Hero Lone Tree trunk',
    );
    for (const r of rabbits) {
      assert.equal(pondDistanceInfo(r.x, r.z).inWater, false, 'highland initial rabbit must be dry');
      assert.ok(
        Math.hypot(r.x - HERO_LANDMARKS.loneTree.x, r.z - HERO_LANDMARKS.loneTree.z) >= 1.6,
        'highland initial rabbit must stand clear of Hero Lone Tree trunk',
      );
    }

    // 7. Tailored highland camera framing differs meaningfully from valley
    const valleyCam = getCameraPresetForTerrain('storybook', 'valley');
    const highlandCam = getCameraPresetForTerrain('storybook', 'highland');
    assert.ok(
      Math.hypot(
        valleyCam.position[0] - highlandCam.position[0],
        valleyCam.position[1] - highlandCam.position[1],
      ) > 2.0,
      'highland storybook camera preset should frame the terraced highland composition distinctly',
    );
  } finally {
    setActiveTerrainPreset('valley');
  }

  // 8. Switching back restores classic valley coordinates accurately
  assert.equal(getActiveTerrainPreset(), 'valley');
  assert.equal(POND_CENTER.x, 8.6);
});

test('plains woodland terrain preset delivers flat alluvial relief, dense broadleaf forest, central mirror pool, dry placements, dispersed shelters, and low-horizon camera framing', () => {
  assert.ok(TERRAIN_PRESETS.plains, 'plains terrain preset should be registered in TERRAIN_PRESETS');

  try {
    setActiveTerrainPreset('plains');
    assert.equal(getActiveTerrainPreset(), 'plains');
    assert.equal(terrainRockSlopeFactor(10, -20), 0, 'flat plains forest should have zero alpine rock strata');

    // 1. Genuinely flat woodland relief across the entire playable forest (excluding recessed pool bed)
    let minLandY = Infinity;
    let maxLandY = -Infinity;
    for (let x = -44; x <= 44; x += 4) {
      for (let z = -56; z <= 18; z += 4) {
        if (pondDistanceInfo(x, z).normalizedDist < 1.35) continue;
        const y = groundHeightAt(x, z);
        if (y < minLandY) minLandY = y;
        if (y > maxLandY) maxLandY = y;
      }
    }
    const reliefSpan = maxLandY - minLandY;
    assert.ok(
      reliefSpan < 3.2 && maxLandY < 6.8,
      `plains forest floor must stay genuinely flat (minY=${minLandY.toFixed(2)}, maxY=${maxLandY.toFixed(2)}, span=${reliefSpan.toFixed(2)}m)`,
    );

    // 2. Central elongated woodland brook-pool sits smoothly recessed below its surrounding flat grassy banks
    const waterY = pondWaterSurfaceY();
    const bedY = groundHeightAt(POND_CENTER.x, POND_CENTER.z);
    assert.ok(
      bedY < waterY - 0.55,
      `plains forest pool bed (${bedY.toFixed(2)}) must sit below water surface (${waterY.toFixed(2)})`,
    );
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const r = pondRadiusAtAngle(a) * 1.24;
      const pt = pondLocalToWorld(Math.cos(a) * r, Math.sin(a) * r);
      assert.ok(
        groundHeightAt(pt.x, pt.z) > waterY + 0.02,
        `plains forest pool shoreline bank should rise above water level at angle ${a.toFixed(2)}`,
      );
    }

    // 3. Rich dense multi-layered broadleaf forest groves, lakeside willows, apple groves, sakura & wildflowers — all dry
    const placements = generateLandscapePlacements(202604, 1337);
    assert.ok(
      placements.smallTrees.length >= 50,
      `plains forest should feature a dense broadleaf woodland canopy (smallTrees=${placements.smallTrees.length})`,
    );
    assert.ok(placements.appleTrees.length >= 10, 'plains forest should include wild apple groves');
    assert.ok(placements.willowTrees.length >= 5, 'plains forest should ring its central pool with weeping willows');
    assert.ok(placements.sakuraTrees.length >= 6, 'plains forest should scatter flowering sakura glades');
    assert.ok(placements.seasonalFlowers.length >= 80, 'plains forest should carpet sunlit glades with wildflowers');
    assert.ok(placements.footpathStones.length >= 16, 'plains forest should wind a stepping-stone woodland path');

    for (const st of placements.smallTrees) {
      assert.equal(pondDistanceInfo(st.x, st.z).inWater, false, 'plains broadleaf tree must stay dry');
    }
    for (const w of placements.willowTrees) {
      assert.ok(
        pondDistanceInfo(w.x, w.z).normalizedDist >= 1.12,
        `plains willow (${w.x.toFixed(1)}, ${w.z.toFixed(1)}) must stand dry on pool bank`,
      );
    }
    for (const a of placements.appleTrees) {
      assert.equal(pondDistanceInfo(a.x, a.z).inWater, false, 'plains apple tree must stay dry');
      assert.ok(
        Math.hypot(a.x - HERO_LANDMARKS.loneTree.x, a.z - HERO_LANDMARKS.loneTree.z) >= 3.2,
        'plains apple tree must stay clear of Hero Lone Tree',
      );
    }
    for (const s of placements.sakuraTrees) {
      assert.equal(pondDistanceInfo(s.x, s.z).inWater, false, 'plains sakura tree must stay dry');
    }
    for (const f of placements.seasonalFlowers) {
      assert.equal(pondDistanceInfo(f.x, f.z).inWater, false, 'plains wildflower must stay dry');
    }
    for (const p of placements.footpathStones) {
      assert.equal(pondDistanceInfo(p.x, p.z).inWater, false, 'plains footpath stone must stay dry');
    }

    // 4. Plains animal shelters stay dry, dispersed >= 9m apart, and initial animals spawn cleanly
    const shelters = computeValleyAnimalShelters();
    const groundShelters: Array<{ label: string; x: number; z: number }> = [
      { label: 'foxDen', x: shelters.foxDen.x, z: shelters.foxDen.z },
      { label: 'deerBed', x: shelters.deerBed.x, z: shelters.deerBed.z },
      { label: 'rabbitWarren', x: shelters.rabbitWarren.x, z: shelters.rabbitWarren.z },
      ...shelters.hedgehogNests.map((n, idx) => ({ label: `hedgehogNest-${idx}`, x: n.x, z: n.z })),
    ];
    for (const sh of groundShelters) {
      assert.equal(pondDistanceInfo(sh.x, sh.z).inWater, false, `plains shelter ${sh.label} must stay dry`);
      assert.ok(
        !isNearPond(sh.x, sh.z, 1.35),
        `plains shelter ${sh.label} must stay well clear of central forest pool`,
      );
    }
    for (let i = 0; i < groundShelters.length; i++) {
      for (let j = i + 1; j < groundShelters.length; j++) {
        const d = Math.hypot(groundShelters[i].x - groundShelters[j].x, groundShelters[i].z - groundShelters[j].z);
        assert.ok(
          d >= 9.0,
          `plains shelters ${groundShelters[i].label} & ${groundShelters[j].label} must stay dispersed (dist=${d.toFixed(1)}m)`,
        );
      }
    }

    const fox = createInitialFoxState(2026);
    const deer = createInitialDeerState(4088);
    const rabbits = createInitialRabbitStates(7731);
    for (const pt of [fox, deer, ...rabbits]) {
      assert.equal(pondDistanceInfo(pt.x, pt.z).inWater, false, 'plains initial woodland animal must be dry');
      assert.ok(
        Math.hypot(pt.x - HERO_LANDMARKS.loneTree.x, pt.z - HERO_LANDMARKS.loneTree.z) >= 1.6,
        'plains initial woodland animal must stand clear of Hero Lone Tree trunk',
      );
    }

    // 5. Lower woodland-horizon camera preset differs distinctly from valley and highland
    const valleyCam = getCameraPresetForTerrain('storybook', 'valley');
    const plainsCam = getCameraPresetForTerrain('storybook', 'plains');
    assert.ok(
      plainsCam.position[1] < valleyCam.position[1] - 2.0,
      'plains storybook camera should sit closer to the flat woodland canopy horizon than valley',
    );
  } finally {
    setActiveTerrainPreset('valley');
  }

  assert.equal(getActiveTerrainPreset(), 'valley');
  assert.equal(POND_CENTER.x, 8.6);
});

test('world area scaling (1x–4x) expands terrain & outer forest vistas across all 3 terrains while strictly enforcing OOM-safe vertex, instance, and GPU memory ceilings', () => {
  // 1. Clamping & budget ceilings across standard -> vast (and extreme out-of-range inputs)
  assert.equal(clampWorldAreaMultiplier(0.1), WORLD_AREA_MIN);
  assert.equal(clampWorldAreaMultiplier(99), WORLD_AREA_MAX);
  assert.equal(clampWorldAreaMultiplier(Number.NaN), WORLD_AREA_MIN);
  assert.equal(WORLD_AREA_PRESETS.length, 4);

  const b1 = computeWorldAreaBudget(1.0);
  const b4 = computeWorldAreaBudget(4.0, { isHighland: true });
  const b4Soft = computeWorldAreaBudget(4.0, { isHighland: true, isSoftwareGl: true });

  assert.equal(b1.terrainWidth, 392);
  assert.equal(b1.terrainDepth, 332);
  assert.equal(b4.terrainWidth, 784);
  assert.equal(b4.terrainDepth, 664);
  assert.ok(b4.areaHectares >= b1.areaHectares * 3.8, '4x world area should cover ~4x hectares');

  for (const area of [1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0]) {
    const budget = computeWorldAreaBudget(area, { isHighland: true });
    assert.ok(
      budget.vertexCount <= MAX_TERRAIN_VERTICES,
      `area ${area}x vertexCount ${budget.vertexCount} must stay <= ${MAX_TERRAIN_VERTICES}`,
    );
    const maxCombinedInstances =
      budget.maxBushes +
      budget.maxCypresses +
      budget.maxSmallTrees +
      budget.maxAppleTrees +
      budget.maxWillowTrees +
      budget.maxSakuraTrees +
      budget.maxFlowers;
    assert.ok(
      maxCombinedInstances <= MAX_TOTAL_FOLIAGE_INSTANCES,
      `area ${area}x combined instance cap ${maxCombinedInstances} must stay <= ${MAX_TOTAL_FOLIAGE_INSTANCES}`,
    );
    assert.ok(
      budget.estimatedGpuMemoryMB <= MAX_WORLD_GPU_MEMORY_MB,
      `area ${area}x estimated GPU memory ${budget.estimatedGpuMemoryMB}MB must stay <= ${MAX_WORLD_GPU_MEMORY_MB}MB`,
    );
    assert.ok(budget.cameraFar > budget.skyRadius, 'camera far plane must comfortably clear sky dome radius');
  }
  assert.ok(
    b4Soft.vertexCount <= b4.vertexCount && b4Soft.maxBushes < b4.maxBushes,
    'software WebGL budget should stay even tighter to prevent memory spikes',
  );

  // Radial concentration maps [-1, 1] monotonically to [-1, 1] with denser center spacing
  assert.equal(mapConcentratedAxis(0, b4.radialConcentration), 0);
  assert.ok(Math.abs(mapConcentratedAxis(1, b4.radialConcentration) - 1) < 1e-6);
  assert.ok(Math.abs(mapConcentratedAxis(-1, b4.radialConcentration) + 1) < 1e-6);
  assert.ok(
    mapConcentratedAxis(0.25, b4.radialConcentration) < 0.25,
    'radial concentration should pack more terrain vertices near the foreground center',
  );

  // Overlook camera pulls back gracefully at 4x to showcase the expanded world
  const overlook1 = getCameraPresetForTerrain('overlook', 'valley', 1.0);
  const overlook4 = getCameraPresetForTerrain('overlook', 'valley', 4.0);
  assert.ok(
    Math.hypot(overlook4.position[0], overlook4.position[1], overlook4.position[2]) >
      Math.hypot(overlook1.position[0], overlook1.position[1], overlook1.position[2]) * 1.3,
    'overlook camera should pull back proportionally at 4x area',
  );

  // 2. Expanded 1x (4x baseline) and 4x terrain bounds & outer-ring population across all 3 terrain presets
  try {
    setActiveWorldAreaScale(1.0);
    assert.equal(WORLD_BOUNDS.maxX, 193);
    assert.equal(ANIMAL_ROAM_BOUNDS.maxX, 108);
    for (const preset of ['valley', 'highland', 'plains'] as const) {
      setActiveTerrainPreset(preset);
      const layout1 = generateLandscapePlacements(202604, 1337);
      const outerTrees1 =
        layout1.cypresses.filter((c) => Math.abs(c.x) > 58 || c.z < -70).length +
        layout1.smallTrees.filter((t) => Math.abs(t.x) > 58 || t.z < -70).length +
        layout1.bushes.filter((b) => Math.abs(b.x) > 58 || b.z < -70).length;
      assert.ok(
        outerTrees1 >= 900,
        `${preset} at 1x should already populate dense outer forests across 392x332 footprint, got ${outerTrees1}`,
      );
    }

    setActiveWorldAreaScale(4.0);
    assert.equal(getActiveWorldAreaScale(), 4.0);
    assert.ok(WORLD_BOUNDS.maxX >= 380, `4x WORLD_BOUNDS.maxX should expand, got ${WORLD_BOUNDS.maxX}`);
    assert.ok(ANIMAL_ROAM_BOUNDS.maxX >= 180, `4x ANIMAL_ROAM_BOUNDS.maxX should expand, got ${ANIMAL_ROAM_BOUNDS.maxX}`);

    for (const preset of ['valley', 'highland', 'plains'] as const) {
      setActiveTerrainPreset(preset);
      const budget = computeWorldAreaBudget(4.0, { isHighland: preset === 'highland' });
      const layout = generateLandscapePlacements(202604, 1337);

      // Every foliage category strictly respects hard OOM caps
      assert.ok(layout.bushes.length <= budget.maxBushes, `${preset} bushes <= ${budget.maxBushes}`);
      assert.ok(layout.cypresses.length <= budget.maxCypresses, `${preset} cypresses <= ${budget.maxCypresses}`);
      assert.ok(layout.smallTrees.length <= budget.maxSmallTrees, `${preset} smallTrees <= ${budget.maxSmallTrees}`);
      assert.ok(layout.appleTrees.length <= budget.maxAppleTrees, `${preset} appleTrees <= ${budget.maxAppleTrees}`);
      assert.ok(layout.willowTrees.length <= budget.maxWillowTrees, `${preset} willowTrees <= ${budget.maxWillowTrees}`);
      assert.ok(layout.sakuraTrees.length <= budget.maxSakuraTrees, `${preset} sakuraTrees <= ${budget.maxSakuraTrees}`);
      assert.ok(layout.seasonalFlowers.length <= budget.maxFlowers, `${preset} flowers <= ${budget.maxFlowers}`);

      // Outer ring beyond standard 1x perimeter is lushly populated with multi-layered woodland groves
      const outerTrees =
        layout.cypresses.filter((c) => Math.abs(c.x) > 58 || c.z < -70).length +
        layout.smallTrees.filter((t) => Math.abs(t.x) > 58 || t.z < -70).length +
        layout.bushes.filter((b) => Math.abs(b.x) > 58 || b.z < -70).length;
      assert.ok(
        outerTrees >= 450,
        `${preset} at 4x should populate lush dense outer forests beyond 1x perimeter, got ${outerTrees}`,
      );

      // Finite elevation across far expanded corners and dry outer placements
      for (const [cx, cz] of [
        [-340, -340],
        [340, -340],
        [-340, 220],
        [340, 220],
      ]) {
        const y = groundHeightAt(cx, cz);
        assert.ok(Number.isFinite(y), `${preset} outer corner (${cx}, ${cz}) height must be finite`);
      }
      for (const b of layout.bushes) {
        assert.equal(pondDistanceInfo(b.x, b.z).inWater, false, `${preset} bush must stay dry`);
      }
    }

    // 3. Camera exploration clamping keeps mouse-panned view inside 4x world bounds and above hills
    const clampedOutOfBounds = clampCameraExplorePose(
      999,
      -20,
      -999,
      1020,
      -15,
      -970,
      WORLD_BOUNDS,
      groundHeightAt,
    );
    assert.ok(
      clampedOutOfBounds.targetX <= WORLD_BOUNDS.maxX - 13.9 &&
        clampedOutOfBounds.targetZ >= WORLD_BOUNDS.minZ + 13.9,
      'panned camera target must clamp cleanly inside expanded world bounds',
    );
    const localGround = groundHeightAt(clampedOutOfBounds.camX, clampedOutOfBounds.camZ);
    assert.ok(
      clampedOutOfBounds.camY >= localGround + 1.5,
      'panned camera must stay safely above outer hillside terrain',
    );

    // 4. Dynamic shadow rig recenters onto explored far regions
    const farShadow = computeSunShadowRig(
      { x: 0.4, y: 0.7, z: 0.5 },
      { x: 110, y: 12, z: -95 },
    );
    assert.equal(farShadow.target.x, 110);
    assert.equal(farShadow.target.z, -95);
  } finally {
    setActiveWorldAreaScale(1.0);
    setActiveTerrainPreset('valley');
  }

  // Restoring 1.0x returns exact 4x-enlarged standard world bounds
  assert.equal(getActiveWorldAreaScale(), 1.0);
  assert.equal(WORLD_BOUNDS.maxX, 193);
  assert.equal(ANIMAL_ROAM_BOUNDS.maxX, 108);
});

test('desktop obstacle sanitization, safe composition zone solver, and Three.js setViewOffset framing work without NaN or out-of-bounds', () => {
  // 1. Sanitization drops invalid/degenerate obstacles and clamps out-of-range edges to [0..1]
  const dirty: DesktopObstacleRect[] = [
    { id: 'nan-rect', kind: 'file', x: Number.NaN, y: 0.1, width: 0.1, height: 0.1 },
    { id: 'zero-rect', kind: 'folder', x: 0.2, y: 0.2, width: 0, height: 0.1 },
    { id: 'neg-rect', kind: 'widget', x: 0.2, y: 0.2, width: 0.1, height: -0.05 },
    { id: 'overflow', kind: 'widget', x: -0.1, y: 0.85, width: 0.35, height: 0.3 },
  ];
  const clean = sanitizeDesktopObstacles(dirty);
  assert.equal(clean.length, 1);
  assert.equal(clean[0].id, 'overflow');
  assert.equal(clean[0].x, 0);
  assert.ok(Math.abs(clean[0].width - 0.25) < 1e-6);
  assert.ok(Math.abs(clean[0].y - 0.85) < 1e-6);
  assert.ok(Math.abs(clean[0].height - 0.15) < 1e-6);

  // 2. Empty desktop stays perfectly centered with zero camera offset
  const emptyLayout = computeDesktopAvoidanceLayout([], true);
  assert.equal(emptyLayout.cameraOffsetX, 0);
  assert.equal(emptyLayout.cameraOffsetY, 0);
  assert.equal(emptyLayout.safeZone.centerX, 0.5);
  assert.equal(emptyLayout.safeZone.centerY, 0.5);

  // 3. Heavy right-side icons/widgets shift safe composition zone LEFT and produce positive Three.js viewOffsetX
  const rightHeavy: DesktopObstacleRect[] = [
    { id: 'r1', kind: 'widget', x: 0.62, y: 0.05, width: 0.36, height: 0.85 },
  ];
  const rightLayout = computeDesktopAvoidanceLayout(rightHeavy, true);
  assert.ok(
    rightLayout.safeZone.centerX < 0.42,
    `right-side widget should push safeZone left, got centerX=${rightLayout.safeZone.centerX}`,
  );
  assert.ok(
    rightLayout.cameraOffsetX > 0.05,
    `positive Three.js setViewOffset X shifts rendered subject left, got ${rightLayout.cameraOffsetX}`,
  );

  // Verify with real Three.js PerspectiveCamera that setViewOffset actually shifts world origin LEFT on screen
  const cam = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 200);
  cam.position.set(0, 0, 10);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld();
  const baseProj = new THREE.Vector3(0, 0, 0).project(cam);
  cam.setViewOffset(
    1440,
    900,
    rightLayout.cameraOffsetX * 1440,
    rightLayout.cameraOffsetY * 900,
    1440,
    900,
  );
  const shiftedProj = new THREE.Vector3(0, 0, 0).project(cam);
  const baseUv = ndcToScreenUv(baseProj.x, baseProj.y);
  const shiftedUv = ndcToScreenUv(shiftedProj.x, shiftedProj.y);
  assert.ok(
    shiftedUv.u < baseUv.u - 0.05,
    `rendered subject should shift left into clear zone (${shiftedUv.u} < ${baseUv.u})`,
  );

  // 4. Heavy left-side widgets shift safe zone RIGHT and produce negative Three.js viewOffsetX
  const leftHeavy: DesktopObstacleRect[] = [
    { id: 'l1', kind: 'widget', x: 0.02, y: 0.05, width: 0.38, height: 0.85 },
  ];
  const leftLayout = computeDesktopAvoidanceLayout(leftHeavy, true);
  assert.ok(leftLayout.safeZone.centerX > 0.58);
  assert.ok(leftLayout.cameraOffsetX < -0.05);

  // 5. Disabling avoidance zeroes out camera offsets while keeping finite safeZone
  const disabledLayout = computeDesktopAvoidanceLayout(rightHeavy, false);
  assert.equal(disabledLayout.cameraOffsetX, 0);
  assert.equal(disabledLayout.cameraOffsetY, 0);

  // 6. Extreme degenerate 100%-covered desktop falls back cleanly with finite bounded values
  const fullCover: DesktopObstacleRect[] = [
    { id: 'all', kind: 'window', x: 0, y: 0, width: 1, height: 1 },
  ];
  const fallbackZone = computeSafeCompositionZone(fullCover);
  assert.ok(Number.isFinite(fallbackZone.centerX) && fallbackZone.centerX >= 0 && fallbackZone.centerX <= 1);
  assert.ok(Number.isFinite(fallbackZone.centerY) && fallbackZone.centerY >= 0 && fallbackZone.centerY <= 1);
  assert.ok(fallbackZone.width > 0 && fallbackZone.height > 0);
  assert.equal(fallbackZone.coverageRatio, 1);

  // 7. Browser simulation presets are well-formed and produce valid layouts
  assert.ok(DESKTOP_SIMULATION_PRESETS.length >= 4);
  const classicPreset = getDesktopSimulationPreset('right-icons-left-widget');
  assert.ok(classicPreset.obstacles.length >= 6);
  const classicLayout = computeDesktopAvoidanceLayout(classicPreset.obstacles, true);
  assert.ok(classicLayout.safeZone.area > 0.25 && classicLayout.safeZone.area < 0.95);
});

test('animal screen visibility evaluation and UI safe margins steer clear of desktop icons, widgets, MenuBar, and Dock', () => {
  const obstacles: DesktopObstacleRect[] = [
    { id: 'menubar', kind: 'menubar', x: 0, y: 0, width: 1, height: 0.035 },
    { id: 'dock', kind: 'dock', x: 0.25, y: 0.91, width: 0.5, height: 0.09 },
    { id: 'widget-tl', kind: 'widget', x: 0.02, y: 0.06, width: 0.22, height: 0.24 },
    { id: 'icon-r', kind: 'file', x: 0.85, y: 0.25, width: 0.12, height: 0.18 },
  ];

  // Center of icon-r is at screen UV (0.91, 0.34) => NDC (0.82, 0.32)
  const occludedEval = evaluateScreenVisibilityAtNdc(0.82, 0.32, obstacles, true);
  assert.equal(occludedEval.occluded, true);
  assert.equal(occludedEval.visible, false);
  assert.equal(occludedEval.visibilityScore, 0);
  assert.equal(occludedEval.blockingObstacleId, 'icon-r');

  // Clear center meadow at NDC (0.0, 0.0) => screen UV (0.5, 0.5)
  const clearEval = evaluateScreenVisibilityAtNdc(0.0, 0.0, obstacles, true);
  assert.equal(clearEval.occluded, false);
  assert.equal(clearEval.visible, true);
  assert.ok(clearEval.visibilityScore > 0.75);

  // pickBestVisibleWorldTarget chooses the unoccluded meadow target over occluded and behind-camera targets
  const candidates = [
    { name: 'behind-camera', ndcX: 0, ndcY: 0, inFront: false },
    { name: 'behind-icon', ndcX: 0.82, ndcY: 0.32, inFront: true },
    { name: 'clear-meadow', ndcX: 0.05, ndcY: -0.1, inFront: true },
  ];
  const best = pickBestVisibleWorldTarget(
    candidates,
    (c) => ({ ndcX: c.ndcX, ndcY: c.ndcY, inFront: c.inFront }),
    obstacles,
    true,
  );
  assert.ok(best !== null);
  assert.equal(best.target.name, 'clear-meadow');
  assert.equal(best.evaluation.occluded, false);

  // UI safe margins clear MenuBar, top-left widget, and bottom Dock
  const defaultMargins = computeUiSafeMargins(obstacles, 1440, 900, false);
  const safeMargins = computeUiSafeMargins(obstacles, 1440, 900, true);
  assert.ok(
    safeMargins.dockBottomPx > defaultMargins.dockBottomPx + 40,
    `dockBottomPx should clear bottom Dock (${safeMargins.dockBottomPx} vs ${defaultMargins.dockBottomPx})`,
  );
  assert.ok(
    safeMargins.headerTopPx > defaultMargins.headerTopPx ||
      safeMargins.headerLeftPx > defaultMargins.headerLeftPx + 100,
    'header should shift clear of MenuBar and top-left widget',
  );

  // Left-side Dock shifts dockLeftPx and headerLeftPx cleanly
  const leftDockObs: DesktopObstacleRect[] = [
    { id: 'dock-l', kind: 'dock', x: 0, y: 0.15, width: 0.07, height: 0.7 },
  ];
  const leftDockMargins = computeUiSafeMargins(leftDockObs, 1440, 900, true);
  assert.ok(leftDockMargins.dockLeftPx >= 100);
  assert.ok(leftDockMargins.headerLeftPx >= 100);
});

test('DESKLIVE_* environment variables, terrain recommendation, POSIX shell escaping, and bridge message parser conform to Contract v2', () => {
  // 1. Terrain recommendation by elevation
  assert.equal(
    recommendTerrainPresetForLocation({ elevationM: 1850, latitude: 25.04, longitude: 102.71 }),
    'highland',
  );
  assert.equal(
    recommendTerrainPresetForLocation({ elevationM: 12, latitude: 31.23, longitude: 121.47 }),
    'plains',
  );
  assert.equal(
    recommendTerrainPresetForLocation({ elevationM: 320, latitude: 39.9, longitude: 116.4 }),
    'valley',
  );

  // 2. All 17 standard DESKLIVE_* variables are generated accurately (including Southern Hemisphere season flip)
  const snapshot = {
    locationName: "O'Connor Valley",
    regionLabel: 'Australia; $(rm -rf /)',
    latitude: -33.8688,
    longitude: 151.2093,
    elevationM: 42.4,
    utcOffsetSeconds: 36000,
    timezone: 'Australia/Sydney',
    observedAt: new Date('2025-07-15T04:00:00Z'), // Mid-July in Sydney = Southern Hemisphere winter, local 14:00
    source: 'gps' as const,
    weather: {
      weatherCode: 63,
      temperatureC: 14.3,
      cloudCoverPct: 86,
      precipitationMm: 3.45,
      rainMm: 3.45,
      snowfallCm: 0,
      windSpeedKmh: 19.6,
      windDirectionFromDeg: 225,
      isDay: true,
    },
  };

  const envVars = buildDesktopEnvVariables(snapshot);
  assert.equal(STANDARD_DESKLIVE_ENV_KEYS.length, 17);
  for (const key of STANDARD_DESKLIVE_ENV_KEYS) {
    assert.ok(
      Object.prototype.hasOwnProperty.call(envVars, key),
      `missing standard contract key ${key}`,
    );
    assert.equal(typeof envVars[key], 'string');
  }
  assert.equal(envVars.DESKLIVE_LOCATION, "O'Connor Valley");
  assert.equal(envVars.DESKLIVE_ELEVATION_M, '42');
  assert.equal(envVars.DESKLIVE_TIMEZONE, 'Australia/Sydney');
  assert.equal(envVars.DESKLIVE_WEATHER, 'rain');
  assert.equal(envVars.DESKLIVE_WEATHER_CODE, '63');
  assert.equal(envVars.DESKLIVE_TEMP_C, '14.3');
  assert.equal(envVars.DESKLIVE_IS_DAY, '1');
  assert.equal(envVars.DESKLIVE_SEASON, 'winter');
  assert.equal(envVars.DESKLIVE_TERRAIN_PRESET, 'plains');

  const fullCfg = buildLocalEnvironmentConfig(snapshot, 0);
  assert.equal(fullCfg.elevationM, 42);
  assert.equal(fullCfg.recommendedTerrainPreset, 'plains');
  assert.equal(fullCfg.seasonKey, 'winter');
  assert.equal(fullCfg.envVars.DESKLIVE_WEATHER, 'rain');

  // 3. POSIX shell export escaping neutralizes quotes, command substitution, newlines, and invalid keys
  assert.equal(escapePosixShellSingleQuoted("O'Connor\n`id`$(whoami)"), "'O'\\''Connor `id`$(whoami)'");
  const script = formatShellEnvExports({
    ...envVars,
    'BAD;KEY': 'pwned',
    DESKLIVE_CUSTOM_NOTE: "line1\nline2; $(touch /tmp/x) 'quoted'",
  });
  assert.ok(script.includes("export DESKLIVE_LOCATION='O'\\''Connor Valley'"));
  assert.ok(script.includes("export DESKLIVE_REGION='Australia; $(rm -rf /)'"));
  assert.ok(!script.includes('BAD;KEY'), 'invalid shell variable key must be rejected');
  // Every export line must stay on a single line (no unescaped newline injection)
  const exportLines = script.split('\n').filter((line) => !line.startsWith('#'));
  assert.equal(exportLines.length, 18);
  for (const line of exportLines) {
    assert.match(line, /^export [A-Z_][A-Z0-9_]*='.*'$/);
  }

  // 4. Bridge message parser accepts Contract v2 envelopes (object or JSON string) and drops invalid input
  const parsedSettings = parseHostToWebMessage(
    JSON.stringify({
      type: 'desktop-settings',
      payload: {
        cameraPitchDeg: 72,
        cameraYawDeg: 45,
        cameraZoom: 1.25,
        terrainPreset: 'highland',
        autoTerrainPreset: false,
        worldAreaScale: 2.0,
        avoidanceEnabled: true,
        debugOverlay: true,
        audioEnabled: true,
        audioVolume: 0.6,
      },
    }),
  );
  assert.ok(parsedSettings !== null && parsedSettings.type === 'desktop-settings');
  assert.equal(parsedSettings.payload.cameraPitchDeg, 72);
  assert.equal(parsedSettings.payload.cameraYawDeg, 45);
  assert.equal(parsedSettings.payload.cameraZoom, 1.25);
  assert.equal(parsedSettings.payload.terrainPreset, 'highland');
  assert.equal(parsedSettings.payload.autoTerrainPreset, false);
  assert.equal(parsedSettings.payload.worldAreaScale, 2.0);
  assert.equal(parsedSettings.payload.avoidanceEnabled, true);
  assert.equal(parsedSettings.payload.debugOverlay, true);
  assert.equal(parsedSettings.payload.audioEnabled, true);
  assert.equal(parsedSettings.payload.audioVolume, 0.6);
  // Deprecated v1 desktop-mode and unknown types are rejected cleanly
  assert.equal(
    parseHostToWebMessage({
      type: 'desktop-mode',
      payload: { mode: 'wallpaper', avoidanceEnabled: true, debugOverlay: false },
    }),
    null,
  );
  assert.equal(parseHostToWebMessage({ type: 'unknown-msg', payload: {} }), null);
  assert.equal(parseHostToWebMessage('not-json'), null);

  // 5. Sync timestamp formatter handles macOS Int64 Unix ms, Unix seconds, ISO strings, and invalid values
  const fromMs = formatSyncTimestamp(1766201880000);
  assert.ok(fromMs !== null);
  assert.match(fromMs, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  assert.equal(formatSyncTimestamp('1766201880000'), fromMs);
  assert.equal(formatSyncTimestamp(1766201880), fromMs);
  const fromIso = formatSyncTimestamp('2026-12-20T03:38:00Z');
  assert.ok(fromIso !== null);
  assert.match(fromIso, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  assert.equal(formatSyncTimestamp('刚刚'), '刚刚');
  assert.equal(formatSyncTimestamp(undefined), null);
  assert.equal(formatSyncTimestamp(Number.NaN), null);
  assert.equal(formatSyncTimestamp('   '), null);
});

test('Controllable top-down aerial camera computes valid spherical poses across pitch, yaw, zoom, and terrains', () => {
  const def = computeTopDownCameraPose();
  assert.equal(def.pitchDeg, TOP_DOWN_PITCH_DEFAULT);
  assert.equal(def.yawDeg, TOP_DOWN_YAW_DEFAULT);
  assert.equal(def.zoom, TOP_DOWN_ZOOM_DEFAULT);
  assert.ok(def.position[1] > def.target[1] + 24, 'default 62 deg pose must look steeply downward');
  assert.ok(def.position[2] > def.target[2], 'yaw 0 deg should position camera south (+Z) looking north');

  // Higher pitch increases elevation and shrinks horizontal radius monotonically
  const lowPitch = computeTopDownCameraPose(35, 0, 1.0, 'valley', 1.0);
  const midPitch = computeTopDownCameraPose(62, 0, 1.0, 'valley', 1.0);
  const highPitch = computeTopDownCameraPose(85, 0, 1.0, 'valley', 1.0);
  assert.ok(highPitch.position[1] > midPitch.position[1] && midPitch.position[1] > lowPitch.position[1]);
  const rLow = Math.hypot(lowPitch.position[0] - lowPitch.target[0], lowPitch.position[2] - lowPitch.target[2]);
  const rHigh = Math.hypot(highPitch.position[0] - highPitch.target[0], highPitch.position[2] - highPitch.target[2]);
  assert.ok(rLow > rHigh * 5, '85 deg pitch should be nearly overhead');

  // Horizontal yaw orbits cleanly at constant distance around target
  const yaw0 = computeTopDownCameraPose(62, 0, 1.0, 'valley', 1.0);
  const yaw90 = computeTopDownCameraPose(62, 90, 1.0, 'valley', 1.0);
  const yaw180 = computeTopDownCameraPose(62, 180, 1.0, 'valley', 1.0);
  const yaw270 = computeTopDownCameraPose(62, 270, 1.0, 'valley', 1.0);
  assert.ok(Math.abs(yaw0.position[1] - yaw90.position[1]) < 1e-6);
  assert.ok(yaw90.position[0] > yaw90.target[0] + 10);
  assert.ok(yaw180.position[2] < yaw180.target[2] - 10);
  assert.ok(yaw270.position[0] < yaw270.target[0] - 10);

  // Zoom scales viewing distance monotonically and clamps extreme/NaN inputs safely
  const closeZoom = computeTopDownCameraPose(62, 0, 0.65, 'plains', 1.0);
  const wideZoom = computeTopDownCameraPose(62, 0, 4.0, 'plains', 1.0);
  assert.ok(wideZoom.distance > closeZoom.distance * 5.5);

  const low15 = computeTopDownCameraPose(15, 0, 1.0, 'valley', 1.0);
  assert.equal(low15.pitchDeg, 15);
  assert.ok(low15.position[1] < lowPitch.position[1]);

  const clamped = clampTopDownCameraParams(120, -45, 9.9);
  assert.equal(clamped.pitchDeg, 85);
  assert.equal(clamped.yawDeg, 315);
  assert.equal(clamped.zoom, 4.0);

  const clampedLow = clampTopDownCameraParams(10, Number.NaN, 0.1);
  assert.equal(clampedLow.pitchDeg, 15);
  assert.equal(clampedLow.yawDeg, TOP_DOWN_YAW_DEFAULT);
  assert.equal(clampedLow.zoom, 0.65);

  // Larger worldAreaScale gently increases aerial viewing distance
  const area1 = computeTopDownCameraPose(62, 0, 1.0, 'highland', 1.0);
  const area4 = computeTopDownCameraPose(62, 0, 1.0, 'highland', 4.0);
  assert.ok(area4.distance > area1.distance * 1.3);
});

test('Desktop obstacle world footprints, tree avoidance (edge push vs deep tuck, never pond), and animal escape', () => {
  // Linear top-down screen UV -> world ground mapping: u in [0..1] -> x in [-30..30], v in [0..1] -> z in [-24..24]
  const linearProjector = (u: number, v: number) => ({
    x: (u - 0.5) * 60,
    z: (v - 0.5) * 48,
  });

  const obstacles: DesktopObstacleRect[] = [
    { id: 'bar', kind: 'menubar', x: 0, y: 0, width: 1, height: 0.032 },
    { id: 'dock', kind: 'dock', x: 0.25, y: 0.92, width: 0.5, height: 0.08 },
    { id: 'file-1', kind: 'file', label: 'note.md', x: 0.72, y: 0.35, width: 0.08, height: 0.1 },
    { id: 'widget-1', kind: 'widget', label: 'Calendar', x: 0.1, y: 0.15, width: 0.24, height: 0.28 },
  ];

  // 1. Projection keeps file/folder/widget/window and filters menubar (and dock by default)
  const footprints = projectDesktopObstaclesToWorldFootprints(obstacles, linearProjector);
  assert.equal(footprints.length, 2);
  assert.equal(footprints[0].id, 'file-1');
  assert.equal(footprints[1].id, 'widget-1');
  // file-1 center UV = (0.76, 0.40) -> world (15.6, -4.8)
  assert.ok(Math.abs(footprints[0].x - 15.6) < 0.05);
  assert.ok(Math.abs(footprints[0].z - -4.8) < 0.05);
  assert.ok(footprints[1].radiusX > footprints[0].radiusX);
  assert.ok(footprints[1].radiusZ > footprints[0].radiusZ);

  // Handles null ray hits without NaN
  const nullFootprints = projectDesktopObstaclesToWorldFootprints(obstacles, () => null);
  assert.equal(nullFootprints.length, 0);

  // 2. Tree far outside all footprints stays completely untouched
  const clearTree = computeTreeAvoidanceTransform(0, 12, 1.0, footprints);
  assert.equal(clearTree.affected, false);
  assert.equal(clearTree.hidden, false);
  assert.equal(clearTree.offsetX, 0);
  assert.equal(clearTree.offsetZ, 0);
  assert.equal(clearTree.scaleFactor, 1);

  // 3. Tree near the perimeter of a small file icon pushes smoothly outside without hiding
  const fileFp = footprints[0];
  const edgeTreeX = fileFp.x + (fileFp.radiusX + fileFp.margin) * 0.85;
  const edgeTreeZ = fileFp.z;
  const edgeRes = computeTreeAvoidanceTransform(edgeTreeX, edgeTreeZ, 0.9, footprints);
  assert.equal(edgeRes.affected, true);
  assert.equal(edgeRes.hidden, false);
  assert.equal(edgeRes.scaleFactor, 1);
  assert.ok(edgeRes.offsetX > 0.2, 'tree on +X rim should push outward in +X direction');
  const pushedClearance = evaluateWorldPointIconClearance(
    edgeTreeX + edgeRes.offsetX,
    edgeTreeZ + edgeRes.offsetZ,
    footprints,
    0,
  );
  assert.equal(pushedClearance.clear, true, 'pushed tree must land outside icon footprint');

  // 4. Tree near pond must NEVER be pushed into the pond
  setActiveTerrainPreset('valley');
  setActiveWorldAreaScale(1.0);
  const pondSideFp: WorldObstacleFootprint = {
    id: 'near-pond-icon',
    kind: 'folder',
    x: POND_CENTER.x - 4.2,
    z: POND_CENTER.z,
    radiusX: 1.6,
    radiusZ: 1.6,
    margin: 1.15,
    boundingRadius: 2.75,
  };
  const treeBetweenIconAndPondX = POND_CENTER.x - 2.3;
  const treeBetweenIconAndPondZ = POND_CENTER.z;
  const pondSafeRes = computeTreeAvoidanceTransform(
    treeBetweenIconAndPondX,
    treeBetweenIconAndPondZ,
    0.9,
    [pondSideFp],
    { isBlockedGround: (x, z) => isNearPond(x, z, 1.5) },
  );
  assert.equal(pondSafeRes.affected, true);
  if (!pondSafeRes.hidden) {
    const destX = treeBetweenIconAndPondX + pondSafeRes.offsetX;
    const destZ = treeBetweenIconAndPondZ + pondSafeRes.offsetZ;
    assert.equal(
      isNearPond(destX, destZ, 1.5),
      false,
      'avoiding tree must never be pushed into the pond',
    );
  }

  // 5. Tree deeply centered inside a large widget smoothly tucks away (scaleFactor -> 0)
  const widgetFp = footprints[1];
  const deepRes = computeTreeAvoidanceTransform(widgetFp.x, widgetFp.z, 1.0, footprints);
  assert.equal(deepRes.affected, true);
  assert.equal(deepRes.hidden, true);
  assert.equal(deepRes.scaleFactor, 0);
  assert.equal(deepRes.offsetX, 0);
  assert.equal(deepRes.offsetZ, 0);

  // 6. Animal footprint clearance evaluation & escape target selection
  const insideEval = evaluateWorldPointIconClearance(widgetFp.x + 0.5, widgetFp.z - 0.5, footprints);
  assert.equal(insideEval.clear, false);
  assert.equal(insideEval.insideFootprint, true);
  assert.equal(insideEval.blockingFootprintId, 'widget-1');

  const outsideEval = evaluateWorldPointIconClearance(0, 14, footprints);
  assert.equal(outsideEval.clear, true);
  assert.equal(outsideEval.insideFootprint, false);
  assert.equal(outsideEval.blockingFootprintId, null);

  const escapeTarget = computeAnimalIconEscapeTarget(
    fileFp.x,
    fileFp.z,
    footprints,
    (cx, cz) => !isNearPond(cx, cz, 1.6) && Math.abs(cx) < 40 && Math.abs(cz) < 40,
  );
  assert.ok(escapeTarget !== null, 'animal beneath icon must find a clear escape spot');
  assert.equal(
    evaluateWorldPointIconClearance(escapeTarget.x, escapeTarget.z, footprints, 0.5).clear,
    true,
    'escape target must lie cleanly outside all desktop icon footprints',
  );
  assert.equal(isNearPond(escapeTarget.x, escapeTarget.z, 1.6), false);

  const navCircles = footprintsToAnimalObstacles(footprints);
  assert.equal(navCircles.length, 2);
  for (const c of navCircles) {
    assert.ok(Number.isFinite(c.x) && Number.isFinite(c.z) && c.radius >= 0.85 && c.radius <= 6.2);
  }
});

test('Bridge Contract v2 settings sanitization and surface=menubar/wallpaper/browser detection', () => {
  // 1. Default settings match Contract v2 exact schema and bounds
  assert.equal(DEFAULT_DESKTOP_SETTINGS.cameraPitchDeg, 62);
  assert.equal(DEFAULT_DESKTOP_SETTINGS.cameraYawDeg, 0);
  assert.equal(DEFAULT_DESKTOP_SETTINGS.cameraZoom, 1.0);
  assert.equal(DEFAULT_DESKTOP_SETTINGS.terrainPreset, 'valley');
  assert.equal(DEFAULT_DESKTOP_SETTINGS.autoTerrainPreset, true);
  assert.equal(DEFAULT_DESKTOP_SETTINGS.worldAreaScale, 1.0);
  assert.equal(DEFAULT_DESKTOP_SETTINGS.avoidanceEnabled, true);
  assert.equal(DEFAULT_DESKTOP_SETTINGS.debugOverlay, false);
  assert.equal(DEFAULT_DESKTOP_SETTINGS.audioEnabled, false);
  assert.equal(DEFAULT_DESKTOP_SETTINGS.audioVolume, 0.72);

  // 2. Out-of-range & invalid values are safely clamped/sanitized
  const sanitized = sanitizeDesktopSettings({
    cameraPitchDeg: 10,
    cameraYawDeg: 725,
    cameraZoom: 5.0,
    terrainPreset: 'mars' as unknown as 'valley',
    autoTerrainPreset: false,
    worldAreaScale: 9.5,
    avoidanceEnabled: false,
    debugOverlay: true,
    audioEnabled: true,
    audioVolume: -0.4,
  });
  assert.equal(sanitized.cameraPitchDeg, 15);
  assert.equal(sanitized.cameraYawDeg, 5);
  assert.equal(sanitized.cameraZoom, 4.0);
  assert.equal(sanitized.terrainPreset, 'valley');
  assert.equal(sanitized.autoTerrainPreset, false);
  assert.equal(sanitized.worldAreaScale, 4.0);
  assert.equal(sanitized.avoidanceEnabled, false);
  assert.equal(sanitized.debugOverlay, true);
  assert.equal(sanitized.audioEnabled, true);
  assert.equal(sanitized.audioVolume, 0);

  const nanFallback = sanitizeDesktopSettings({
    cameraPitchDeg: Number.NaN,
    cameraYawDeg: Number.POSITIVE_INFINITY,
    cameraZoom: Number.NaN,
    worldAreaScale: Number.NaN,
    audioVolume: Number.NaN,
  });
  assert.deepEqual(nanFallback, DEFAULT_DESKTOP_SETTINGS);

  // 3. Surface detection covers URL query and window.__DESKLIVE_MACOS__.surface
  assert.equal(detectDesktopSurface('?surface=menubar', null), 'menubar');
  assert.equal(isMenuBarSurface('?surface=menubar', null), true);
  assert.equal(detectDesktopSurface('?surface=wallpaper', null), 'wallpaper');
  assert.equal(isMenuBarSurface('?surface=wallpaper', null), false);
  assert.equal(
    detectDesktopSurface('', { platform: 'macos', version: '2.0.0', surface: 'menubar' }),
    'menubar',
  );
  assert.equal(
    isMenuBarSurface('', { platform: 'macos', version: '2.0.0', surface: 'menubar' }),
    true,
  );
  assert.equal(
    detectDesktopSurface('', { platform: 'macos', version: '2.0.0', surface: 'wallpaper' }),
    'wallpaper',
  );
  assert.equal(detectDesktopSurface('', { platform: 'macos', version: '2.0.0' }), 'wallpaper');
  assert.equal(detectDesktopSurface('', null), 'browser');
  assert.equal(isMenuBarSurface('', null), false);
});

test('Screen-space tree avoidance resolves oblique pitch canopy parallax and rotated footprint quad accuracy', async () => {
  const THREE = await import('three');
  const flatGround = () => 0;

  // 1. Oblique top-down pitch = 45 deg: tall tree (8m) whose root is BELOW the icon rect
  //    while its canopy projects INTO the icon rect.
  const cam45 = new THREE.PerspectiveCamera(42, 16 / 9, 0.5, 250);
  const target = new THREE.Vector3(0, 0, 0);
  const dist = 42;
  const pitchRad = (45 * Math.PI) / 180;
  cam45.position.set(0, Math.sin(pitchRad) * dist, Math.cos(pitchRad) * dist);
  cam45.lookAt(target);
  cam45.updateMatrixWorld(true);
  cam45.updateProjectionMatrix();

  const projUv = (cam: InstanceType<typeof THREE.PerspectiveCamera>) => (x: number, y: number, z: number) => {
    const v = new THREE.Vector3(x, y, z).project(cam);
    const { u, v: sv } = ndcToScreenUv(v.x, v.y);
    return { u, v: sv, inFront: v.z >= -1 && v.z <= 1 };
  };
  const unprojGround = (cam: InstanceType<typeof THREE.PerspectiveCamera>) => (u: number, v: number) => {
    const ndc = new THREE.Vector3(u * 2 - 1, 1 - v * 2, 0.5);
    ndc.unproject(cam);
    const dir = ndc.sub(cam.position).normalize();
    if (dir.y >= -0.02) return null;
    const t = -cam.position.y / dir.y;
    if (t <= 0 || !Number.isFinite(t)) return null;
    return { x: cam.position.x + dir.x * t, z: cam.position.z + dir.z * t };
  };

  const p45 = projUv(cam45);
  const u45 = unprojGround(cam45);

  const treeX = 0;
  const treeZ = 0;
  const treeHeight = 8.0;
  const canopyRadius = 1.4;
  const rootUv = p45(treeX, 0, treeZ);
  const topUv = p45(treeX, treeHeight * 0.85, treeZ);

  // Place icon box strictly covering the canopy apex, well ABOVE the trunk root on screen
  const iconRect: DesktopObstacleRect = {
    id: 'oblique-widget',
    kind: 'widget',
    x: topUv.u - 0.04,
    y: topUv.v - 0.04,
    width: 0.08,
    height: Math.max(0.05, Math.min(0.09, (rootUv.v - topUv.v) * 0.65)),
  };
  assert.ok(rootUv.v > iconRect.y + iconRect.height, 'test setup: root must sit below icon box');

  const avoidRes = computeScreenSpaceTreeAvoidance({
    baseX: treeX,
    baseY: 0,
    baseZ: treeZ,
    treeHeight,
    canopyRadius,
    obstacles: [iconRect],
    projectWorldToUv: p45,
    unprojectUvToGround: u45,
    groundHeightAt: flatGround,
    maxPushDistance: 12,
  });

  assert.equal(avoidRes.affected, true, 'tall tree canopy parallax inside icon must trigger avoidance');
  if (!avoidRes.hidden && avoidRes.scaleFactor > 0.5) {
    const nx = treeX + avoidRes.offsetX;
    const nz = treeZ + avoidRes.offsetZ;
    const movedTop = p45(nx, treeHeight * 0.96, nz);
    const movedRoot = p45(nx, 0, nz);
    const insideIcon = (pt: { u: number; v: number }) =>
      pt.u > iconRect.x &&
      pt.u < iconRect.x + iconRect.width &&
      pt.v > iconRect.y &&
      pt.v < iconRect.y + iconRect.height;
    assert.equal(insideIcon(movedTop), false, 'moved canopy apex must be completely outside icon rect');
    assert.equal(insideIcon(movedRoot), false, 'moved trunk root must be completely outside icon rect');
  }

  // 2. Rotated yaw = 45 deg: projected footprint produces a 4-vertex quad,
  //    and AABB diagonal corner outside the rotated quad is NOT falsely flagged as occluded.
  const camYaw45 = new THREE.PerspectiveCamera(42, 16 / 9, 0.5, 250);
  const yawRad = (45 * Math.PI) / 180;
  const pitchRad62 = (62 * Math.PI) / 180;
  const horiz = Math.cos(pitchRad62) * 38;
  camYaw45.position.set(Math.sin(yawRad) * horiz, Math.sin(pitchRad62) * 38, Math.cos(yawRad) * horiz);
  camYaw45.lookAt(0, 0, 0);
  camYaw45.updateMatrixWorld(true);
  camYaw45.updateProjectionMatrix();

  const uYaw45 = unprojGround(camYaw45);
  const wideWidget: DesktopObstacleRect = {
    id: 'rotated-widget',
    kind: 'widget',
    x: 0.36,
    y: 0.44,
    width: 0.28,
    height: 0.08,
  };
  const fps = projectDesktopObstaclesToWorldFootprints([wideWidget], uYaw45);
  assert.equal(fps.length, 1);
  const fp = fps[0];
  assert.ok(fp.quad && fp.quad.length === 4, 'rotated projection must store 4-vertex ground quad');

  // Center of footprint must be inside
  assert.equal(evaluateWorldPointIconClearance(fp.x, fp.z, fps, 0.35).insideFootprint, true);

  // One of the AABB corners (minX, minZ) or (maxX, minZ) lies well outside the slender rotated quad
  const xs = fp.quad!.map((p) => p.x);
  const zs = fp.quad!.map((p) => p.z);
  const aabbCorners = [
    { x: Math.min(...xs), z: Math.min(...zs) },
    { x: Math.max(...xs), z: Math.min(...zs) },
    { x: Math.max(...xs), z: Math.max(...zs) },
    { x: Math.min(...xs), z: Math.max(...zs) },
  ];
  const clearCorners = aabbCorners.filter(
    (pt) => !evaluateWorldPointIconClearance(pt.x, pt.z, fps, 0.35).insideFootprint,
  );
  assert.ok(
    clearCorners.length >= 2,
    `rotated quad should not falsely block AABB diagonal corners (clear=${clearCorners.length})`,
  );
});

test('Multi-screen setViewOffset panoramic stitching and ecosystem-sync bridge messages', async () => {
  const THREE = await import('three');

  // 1. Dual 1920x1080 side-by-side stitched panoramic cameras
  const fullW = 3840;
  const fullH = 1080;
  const aspect = fullW / fullH;
  const camLeft = new THREE.PerspectiveCamera(34, aspect, 0.5, 300);
  const camRight = new THREE.PerspectiveCamera(34, aspect, 0.5, 300);
  camLeft.position.set(0, 32, 22);
  camLeft.lookAt(0, 0, 0);
  camRight.position.copy(camLeft.position);
  camRight.quaternion.copy(camLeft.quaternion);

  camLeft.setViewOffset(fullW, fullH, 0, 0, 1920, 1080);
  camRight.setViewOffset(fullW, fullH, 1920, 0, 1920, 1080);
  camLeft.updateMatrixWorld(true);
  camRight.updateMatrixWorld(true);

  const hitGround = (cam: InstanceType<typeof THREE.PerspectiveCamera>, ndcX: number, ndcY: number) => {
    const pt = new THREE.Vector3(ndcX, ndcY, 0.5).unproject(cam);
    const dir = pt.sub(cam.position).normalize();
    const t = -cam.position.y / dir.y;
    return {
      x: cam.position.x + dir.x * t,
      z: cam.position.z + dir.z * t,
    };
  };

  // Right edge of left screen (ndcX = +1) must meet left edge of right screen (ndcX = -1) seamlessly
  const leftSeam = hitGround(camLeft, 1.0, 0.0);
  const rightSeam = hitGround(camRight, -1.0, 0.0);
  assert.ok(
    Math.hypot(leftSeam.x - rightSeam.x, leftSeam.z - rightSeam.z) < 1e-4,
    `dual-display seam mismatch: left=(${leftSeam.x}, ${leftSeam.z}) right=(${rightSeam.x}, ${rightSeam.z})`,
  );

  // 2. parseHostToWebMessage supports desktop-viewport and ecosystem-sync
  const vpMsg = parseHostToWebMessage({
    type: 'desktop-viewport',
    payload: {
      screenKey: 'display-2',
      isPrimary: false,
      screenCount: 2,
      fullWidth: 3840,
      fullHeight: 1320,
      offsetX: 1920,
      offsetY: 240,
      width: 1920,
      height: 1080,
    },
  });
  assert.ok(vpMsg !== null && vpMsg.type === 'desktop-viewport');
  assert.equal(vpMsg.payload.screenCount, 2);
  assert.equal(vpMsg.payload.offsetX, 1920);
  assert.equal(vpMsg.payload.offsetY, 240);

  const pose = { x: 2.0, z: -1.5, yaw: 0.4, activity: 'walk', gaitPhase: 1.2 };
  const ecoMsg = parseHostToWebMessage({
    type: 'ecosystem-sync',
    payload: {
      elapsed: 10.5,
      worldDay: 354.0,
      windPhase: 3.1,
      snowDepth: 0.05,
      pondWaterDelta: 0.01,
      pondOverflow: 0.0,
      fox: pose,
      deer: pose,
      rabbits: [pose],
      sparrows: [{ ...pose, y: 7.5 }],
      owls: [{ ...pose, y: 9.0 }],
      hedgehogs: [pose],
    },
  });
  assert.ok(ecoMsg !== null && ecoMsg.type === 'ecosystem-sync');
  assert.equal(ecoMsg.payload.worldDay, 354.0);
  assert.equal(ecoMsg.payload.sparrows[0].y, 7.5);
});

test('Seamless horizon skirt and sky dome cover 4x zoom at 15-degree low pitch without exposing map edges', () => {
  for (const area of [1.0, 2.0, 4.0]) {
    const budget = computeWorldAreaBudget(area, { isHighland: area === 4.0 });
    assert.ok(budget.skyRadius >= 920, `area ${area}x skyRadius should be >= 920`);
    assert.ok(budget.cameraFar > budget.skyRadius, `area ${area}x cameraFar must clear sky dome`);
    assert.ok(
      budget.estimatedGpuMemoryMB <= MAX_WORLD_GPU_MEMORY_MB,
      `area ${area}x memory ${budget.estimatedGpuMemoryMB}MB must remain <= ${MAX_WORLD_GPU_MEMORY_MB}MB`,
    );

    const outerRadius = computeHorizonSkirtRadius(budget.skyRadius);
    const pose4x15 = computeTopDownCameraPose(15, 0, 4.0, 'valley', area, 3840 / 1080);
    // Skirt radius must comfortably exceed 4x low-pitch camera distance across dual displays
    assert.ok(
      outerRadius > pose4x15.distance * 2.2,
      `skirt outerRadius (${outerRadius}) must far exceed 4x/15deg camera distance (${pose4x15.distance})`,
    );

    const innerSample = sampleHorizonSkirtPoint(
      0.25,
      0.0,
      budget.terrainWidth * 0.5,
      budget.terrainDepth * 0.5,
      budget.terrainCenterZ,
      outerRadius,
      'valley',
      () => 4.2,
    );
    const outerSample = sampleHorizonSkirtPoint(
      0.25,
      1.0,
      budget.terrainWidth * 0.5,
      budget.terrainDepth * 0.5,
      budget.terrainCenterZ,
      outerRadius,
      'valley',
      () => 4.2,
    );

    assert.ok(Number.isFinite(innerSample.x) && Number.isFinite(innerSample.y) && Number.isFinite(innerSample.z));
    assert.ok(Number.isFinite(outerSample.x) && Number.isFinite(outerSample.y) && Number.isFinite(outerSample.z));
    const outerDist = Math.hypot(outerSample.x, outerSample.z - budget.terrainCenterZ);
    assert.ok(Math.abs(outerDist - outerRadius) < 1e-4, 'outer skirt ring must be circular at outerRadius');
  }
});

test('Weather-synced sky and cloud profiles plus 3D storybook cloud geometries', () => {
  const sunny = computeWeatherSkyCloudProfile({ weather: 'sunny', timeOfDay: 'day', sunElevationDeg: 48, cloudCoverPct: 12 });
  const sunnyCloudy = computeWeatherSkyCloudProfile({ weather: 'sunny', timeOfDay: 'day', sunElevationDeg: 48, cloudCoverPct: 80 });
  const cloudy = computeWeatherSkyCloudProfile({ weather: 'cloudy', timeOfDay: 'day', sunElevationDeg: 48 });
  const rain = computeWeatherSkyCloudProfile({ weather: 'rain', timeOfDay: 'day', sunElevationDeg: 48, rainIntensity: 1.5 });
  const snow = computeWeatherSkyCloudProfile({ weather: 'snow', timeOfDay: 'day', sunElevationDeg: 48, snowIntensity: 1.2 });
  const fog = computeWeatherSkyCloudProfile({ weather: 'fog', timeOfDay: 'day', sunElevationDeg: 48 });
  const nightClear = computeWeatherSkyCloudProfile({ weather: 'sunny', timeOfDay: 'night', sunElevationDeg: 25, moonPhase: 0.5 });
  const nightRain = computeWeatherSkyCloudProfile({ weather: 'rain', timeOfDay: 'night', sunElevationDeg: 25, rainIntensity: 1.4 });

  // Cloud coverage & active puff density match weather severity
  assert.ok(rain.cloudCoverage > cloudy.cloudCoverage);
  assert.ok(cloudy.cloudCoverage > sunny.cloudCoverage);
  assert.ok(sunnyCloudy.cloudCoverage > sunny.cloudCoverage, 'real cloudCoverPct must enrich sunny skies');
  assert.ok(rain.activePuffCount > cloudy.activePuffCount && cloudy.activePuffCount > sunny.activePuffCount);
  assert.ok(snow.activePuffCount >= cloudy.activePuffCount);
  assert.ok(rain.cloudAltitudeScale < sunny.cloudAltitudeScale, 'rain clouds sit lower than fair-weather cumulus');
  assert.ok(fog.cloudAltitudeScale < sunny.cloudAltitudeScale, 'fog layers sit low');
  assert.ok(fog.cloudSoftness > sunny.cloudSoftness, 'fog clouds render softer than sunny cumulus');
  assert.ok(nightClear.cloudCoverage < nightRain.cloudCoverage);
  assert.ok(nightClear.activePuffCount < nightRain.activePuffCount);

  // Cloud puff scales stay well-proportioned across all weather & day/night profiles
  for (const profile of [sunny, sunnyCloudy, cloudy, rain, snow, fog, nightClear, nightRain]) {
    assert.ok(
      profile.puffScaleXZ <= 1.25 && profile.puffScaleY <= 1.0,
      `cloud puff scales must remain balanced, got XZ=${profile.puffScaleXZ}, Y=${profile.puffScaleY}`,
    );
  }

  // All 3 procedural 3D storybook cloud variants produce valid indexed geometries with aCloudHeight
  assert.equal(CLOUD_VARIANT_COUNT, 3);
  for (let v = 0; v < CLOUD_VARIANT_COUNT; v++) {
    const geo = createStorybookCloudGeometry(v);
    const pos = geo.attributes.position;
    const norm = geo.attributes.normal;
    const height = geo.attributes.aCloudHeight;
    assert.ok(pos && pos.count >= 120, `cloud variant ${v} should have detailed vertices`);
    assert.ok(norm && norm.count === pos.count);
    assert.ok(height && height.count === pos.count, `cloud variant ${v} must expose aCloudHeight`);
    for (let i = 0; i < pos.count; i++) {
      assert.ok(Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i)));
      assert.ok(height.getX(i) >= 0 && height.getX(i) <= 1);
    }
    geo.dispose();
  }
});

test('Parallel multi-viewpoint camera keeps viewing rays strictly parallel and shifts with custom viewpoint offsets', () => {
  assert.ok(VIEWPOINT_PRESETS.length >= 4);

  const basePose = computeTopDownCameraPose(58, 30, 1.2, 'valley', 1.0, 16 / 9, { x: 18, z: -12 });
  const baseOriginPose = computeTopDownCameraPose(58, 30, 1.2, 'valley', 1.0, 16 / 9, { x: 0, z: 0 });
  assert.ok(Math.abs(basePose.target[0] - (baseOriginPose.target[0] + 18)) < 1e-4);
  assert.ok(Math.abs(basePose.target[2] - (baseOriginPose.target[2] - 12)) < 1e-4);

  const leftPose = computeParallelViewportCameraPose(
    basePose,
    { offsetX: 0, offsetY: 0, width: 1920, height: 1080 },
    3840,
    1080,
  );
  const rightPose = computeParallelViewportCameraPose(
    basePose,
    { offsetX: 1920, offsetY: 0, width: 1920, height: 1080 },
    3840,
    1080,
  );

  // Viewing ray vectors (target - position) must match strictly (zero perspective convergence / distortion)
  const leftDir = [
    leftPose.target[0] - leftPose.position[0],
    leftPose.target[1] - leftPose.position[1],
    leftPose.target[2] - leftPose.position[2],
  ];
  const rightDir = [
    rightPose.target[0] - rightPose.position[0],
    rightPose.target[1] - rightPose.position[1],
    rightPose.target[2] - rightPose.position[2],
  ];
  for (let i = 0; i < 3; i++) {
    assert.ok(Math.abs(leftDir[i] - rightDir[i]) < 1e-6, 'parallel viewpoints must share identical viewing ray');
  }

  // Right screen must sit horizontally separated from left screen in camera-right direction
  const sep = Math.hypot(rightPose.target[0] - leftPose.target[0], rightPose.target[2] - leftPose.target[2]);
  assert.ok(sep > 20, `expected generous horizontal separation between dual parallel viewpoints, got ${sep}`);

  // Heterogenous side-by-side monitors (e.g. 1512x982 MacBook bottom-aligned + 3440x1440 ultrawide)
  // must keep identical altitude, fov, distance, pitch, yaw, and Z-depth plane even over steep hills
  const steepHill = (x: number) => 4.0 + Math.max(0, x) * 0.4;
  const heteroBase = computeTopDownCameraPose(22, 0, 1.5, 'valley', 1.0, 16 / 9);
  const macbookPose = computeParallelViewportCameraPose(
    heteroBase,
    { offsetX: 0, offsetY: 458, width: 1512, height: 982 },
    4952,
    1440,
    steepHill,
  );
  const ultrawidePose = computeParallelViewportCameraPose(
    heteroBase,
    { offsetX: 1512, offsetY: 0, width: 3440, height: 1440 },
    4952,
    1440,
    steepHill,
  );
  assert.equal(macbookPose.fov, ultrawidePose.fov);
  assert.equal(macbookPose.distance, ultrawidePose.distance);
  assert.equal(macbookPose.pitchDeg, ultrawidePose.pitchDeg);
  assert.equal(macbookPose.yawDeg, ultrawidePose.yawDeg);
  assert.ok(Math.abs(macbookPose.position[1] - ultrawidePose.position[1]) < 1e-6, 'camera altitude must match across screens');
  assert.ok(Math.abs(macbookPose.target[1] - ultrawidePose.target[1]) < 1e-6, 'target altitude must match across screens');
  assert.ok(Math.abs(macbookPose.target[2] - ultrawidePose.target[2]) < 1e-6, 'side-by-side monitors of different heights must stay on the same Z depth line');

  // Verify zero horizontal viewpoint overlap even on upper-mid oblique terrain (1.8x distance)
  // for offset heterogeneous screens (e.g. 1920x1080 + 1600x1000 shifted vertically by 240px)
  const obliqueBase = computeTopDownCameraPose(32, 0, 3.05, 'plains', 4.0, 16 / 9);
  const pPrimary = computeParallelViewportCameraPose(
    obliqueBase,
    { offsetX: 0, offsetY: 0, width: 1920, height: 1080 },
    3520,
    1240,
  );
  const pSecondary = computeParallelViewportCameraPose(
    obliqueBase,
    { offsetX: 1920, offsetY: 240, width: 1600, height: 1000 },
    3520,
    1240,
  );
  const farCheckDist = obliqueBase.distance * 1.8;
  const halfHAtFar = farCheckDist * Math.tan((obliqueBase.fov * Math.PI) / 360);
  const primaryRightEdge = pPrimary.target[0] + halfHAtFar * (1920 / 1080);
  const secondaryLeftEdge = pSecondary.target[0] - halfHAtFar * (1600 / 1000);
  assert.ok(
    primaryRightEdge < secondaryLeftEdge,
    `parallel oblique frustums should not overlap at 1.8x distance (${primaryRightEdge.toFixed(1)} >= ${secondaryLeftEdge.toFixed(1)})`,
  );

  // Truly vertically-stacked monitors still shift along depth axis
  const topStack = computeParallelViewportCameraPose(
    heteroBase,
    { offsetX: 0, offsetY: 0, width: 1920, height: 1080 },
    1920,
    2160,
  );
  const bottomStack = computeParallelViewportCameraPose(
    heteroBase,
    { offsetX: 0, offsetY: 1080, width: 1920, height: 1080 },
    1920,
    2160,
  );
  assert.ok(
    Math.abs(bottomStack.target[2] - topStack.target[2]) > 20,
    'vertically stacked displays should separate along camera-down depth axis',
  );

  // Settings sanitization handles cameraViewMode and clamps viewpointX/Z
  const s = sanitizeDesktopSettings({
    cameraViewMode: 'single',
    viewpointX: -220,
    viewpointZ: 199,
  });
  assert.equal(s.cameraViewMode, 'single');
  assert.equal(s.viewpointX, -140);
  assert.equal(s.viewpointZ, 140);

  const fallback = sanitizeDesktopSettings({
    cameraViewMode: 'invalid' as unknown as 'parallel',
    viewpointX: Number.NaN,
    viewpointZ: Number.POSITIVE_INFINITY,
  });
  assert.equal(fallback.cameraViewMode, 'parallel');
  assert.equal(fallback.viewpointX, 0);
  assert.equal(fallback.viewpointZ, 0);
});

test('plant distribution avoids over-clustering with balanced quadrants and minimum tree/bush spacing across 1x and 4x', () => {
  try {
    for (const area of [1.0, 4.0] as const) {
      setActiveWorldAreaScale(area);
      const minTreeDistReq = area === 1.0 ? 5.0 : 7.0;

      for (const preset of ['valley', 'highland', 'plains'] as const) {
        setActiveTerrainPreset(preset);
        const budget = computeWorldAreaBudget(area, { isHighland: preset === 'highland' });
        const layout = generateLandscapePlacements(202604, 1337);

        const isOuter = (x: number, z: number) => Math.abs(x) > 62 || z < -76;
        const outerTrees = [
          ...layout.cypresses.filter((p) => isOuter(p.x, p.z)),
          ...layout.smallTrees.filter((p) => isOuter(p.x, p.z)),
          ...layout.appleTrees.filter((p) => isOuter(p.x, p.z)),
          ...layout.sakuraTrees.filter((p) => isOuter(p.x, p.z)),
        ];
        const outerBushes = layout.bushes.filter((p) => isOuter(p.x, p.z));

        // 1. Minimum outer canopy tree spacing
        let minTreeDist = Infinity;
        for (let i = 0; i < outerTrees.length; i++) {
          const a = outerTrees[i];
          for (let j = i + 1; j < outerTrees.length; j++) {
            const b = outerTrees[j];
            const d = Math.hypot(a.x - b.x, a.z - b.z);
            if (d < minTreeDist) minTreeDist = d;
          }
        }
        assert.ok(
          minTreeDist >= minTreeDistReq,
          `${preset} ${area}x outer canopy trees too close: minDist=${minTreeDist.toFixed(2)} < ${minTreeDistReq}`,
        );

        // 2. Minimum outer bush spacing at 1x
        if (area === 1.0) {
          let minBushDist = Infinity;
          for (let i = 0; i < outerBushes.length; i++) {
            const a = outerBushes[i];
            for (let j = i + 1; j < outerBushes.length; j++) {
              const b = outerBushes[j];
              const d = Math.hypot(a.x - b.x, a.z - b.z);
              if (d < minBushDist) minBushDist = d;
            }
          }
          assert.ok(
            minBushDist >= 5.0,
            `${preset} 1x outer bushes too close: minDist=${minBushDist.toFixed(2)} < 5.0`,
          );
        }

        // 3. Balanced 4 quadrants around (0, terrainCenterZ)
        const allOuter = [...outerTrees, ...outerBushes];
        const q = [0, 0, 0, 0];
        for (const p of allOuter) {
          const qx = p.x >= 0 ? 1 : 0;
          const qz = p.z >= budget.terrainCenterZ ? 2 : 0;
          q[qx + qz]++;
        }
        const qMin = Math.min(...q);
        const qMax = Math.max(...q);
        assert.ok(
          qMin > 0 && qMax / qMin <= 1.65,
          `${preset} ${area}x quadrants imbalanced: ${JSON.stringify(q)} (ratio=${(qMax / Math.max(1, qMin)).toFixed(2)})`,
        );

        // 4. Anti-clumping cell peak cap at 1x (40m x 40m buckets)
        if (area === 1.0) {
          const buckets = new Map<string, number>();
          for (const p of allOuter) {
            const key = `${Math.floor(p.x / 40)},${Math.floor(p.z / 40)}`;
            buckets.set(key, (buckets.get(key) ?? 0) + 1);
          }
          let maxBucket = 0;
          for (const count of buckets.values()) {
            if (count > maxBucket) maxBucket = count;
          }
          assert.ok(
            maxBucket <= 46,
            `${preset} 1x 40x40m bucket peak too dense: ${maxBucket} > 46`,
          );
        }

        // 5. Core non-hero cypresses never stack on top of each other (no dist < 1.5m)
        const coreCypresses = layout.cypresses.filter((p) => !isOuter(p.x, p.z));
        let minCoreCypDist = Infinity;
        for (let i = 0; i < coreCypresses.length; i++) {
          for (let j = i + 1; j < coreCypresses.length; j++) {
            const d = Math.hypot(
              coreCypresses[i].x - coreCypresses[j].x,
              coreCypresses[i].z - coreCypresses[j].z,
            );
            if (d < minCoreCypDist) minCoreCypDist = d;
          }
        }
        assert.ok(
          minCoreCypDist >= 1.5,
          `${preset} ${area}x core cypresses stacked too closely: minDist=${minCoreCypDist.toFixed(2)}`,
        );
      }
    }
  } finally {
    setActiveWorldAreaScale(1.0);
    setActiveTerrainPreset('valley');
  }
});

test('Unified horizon mist, pitch-aware aerial fog, smooth skirt rim taper, and 3D distant forest belt seamlessly fuse forest into sky', () => {
  const rgbDist = (a: number, b: number) => {
    const dr = ((a >> 16) & 255) - ((b >> 16) & 255);
    const dg = ((a >> 8) & 255) - ((b >> 8) & 255);
    const db = (a & 255) - (b & 255);
    return Math.hypot(dr, dg, db);
  };
  const luma = (hex: number) =>
    (((hex >> 16) & 255) * 0.299 + ((hex >> 8) & 255) * 0.587 + (hex & 255) * 0.114) / 255;

  // 1. Unified horizon mist keeps sky horizon & scene fog tightly locked across all weather/day/night modes
  const weathers = ['sunny', 'cloudy', 'rain', 'snow', 'fog'] as const;
  for (const weather of weathers) {
    for (const timeOfDay of ['day', 'night'] as const) {
      for (const sunElev of [16, 48]) {
        const atmo = computeWeatherAtmosphere(weather, sunElev, 318, timeOfDay, 0.5);
        const skyCloud = computeWeatherSkyCloudProfile({
          weather,
          timeOfDay,
          sunElevationDeg: sunElev,
          moonPhase: 0.5,
        });
        const unified = computeUnifiedHorizonMistHex(atmo, skyCloud);
        assert.ok(
          Number.isInteger(unified.horizonBaseHex) &&
            unified.horizonBaseHex >= 0 &&
            unified.horizonBaseHex <= 0xffffff,
        );
        assert.ok(
          Number.isInteger(unified.ambientFogHex) &&
            unified.ambientFogHex >= 0 &&
            unified.ambientFogHex <= 0xffffff,
        );
        // Horizon sky base and ambient fog stay tightly aligned with zero harsh hue/luma discontinuity
        const delta = rgbDist(unified.horizonBaseHex, unified.ambientFogHex);
        assert.ok(
          delta <= 26,
          `${weather}/${timeOfDay}/elev${sunElev} horizon-to-fog delta too large: ${delta.toFixed(1)}`,
        );
      }
    }
    const dayMist = computeUnifiedHorizonMistHex(
      computeWeatherAtmosphere(weather, 48, 318, 'day', 0.5),
      computeWeatherSkyCloudProfile({ weather, timeOfDay: 'day', sunElevationDeg: 48 }),
    );
    const nightMist = computeUnifiedHorizonMistHex(
      computeWeatherAtmosphere(weather, 25, 318, 'night', 0.5),
      computeWeatherSkyCloudProfile({ weather, timeOfDay: 'night', sunElevationDeg: 25 }),
    );
    assert.ok(
      luma(nightMist.horizonBaseHex) < luma(dayMist.horizonBaseHex) * 0.55,
      `${weather} night horizon mist must remain much darker than daytime`,
    );
  }

  // 2. Pitch-aware & weather-aware fog range keeps top-down views crisp while melting low-pitch horizons inside skirt
  const budget1x = computeWorldAreaBudget(1.0);
  const outer1x = computeHorizonSkirtRadius(budget1x.skyRadius);
  const sunnyAtmo = computeWeatherAtmosphere('sunny', 48, 318, 'day');
  const rainAtmo = computeWeatherAtmosphere('rain', 48, 318, 'day');
  const fogAtmo = computeWeatherAtmosphere('fog', 48, 318, 'day');

  const topDown4x = computeHorizonFogRange({
    weather: 'sunny',
    baseFogNear: sunnyAtmo.fogNear,
    baseFogFar: sunnyAtmo.fogFar,
    fogNearScale: budget1x.fogNearScale,
    fogFarScale: budget1x.fogFarScale,
    rainIntensity: 1.0,
    snowIntensity: 1.0,
    cameraDistance: 114,
    cameraPitchDeg: 75,
    skyRadius: budget1x.skyRadius,
  });
  assert.ok(
    topDown4x.fogNear > 114,
    `steep 75deg top-down fogNear (${topDown4x.fogNear}) must stay past camera distance (114) for crisp foliage`,
  );

  const lowPitchSunny = computeHorizonFogRange({
    weather: 'sunny',
    baseFogNear: sunnyAtmo.fogNear,
    baseFogFar: sunnyAtmo.fogFar,
    fogNearScale: budget1x.fogNearScale,
    fogFarScale: budget1x.fogFarScale,
    rainIntensity: 1.0,
    snowIntensity: 1.0,
    cameraDistance: 28.5,
    cameraPitchDeg: 15,
    skyRadius: budget1x.skyRadius,
  });
  const lowPitchRain = computeHorizonFogRange({
    weather: 'rain',
    baseFogNear: rainAtmo.fogNear,
    baseFogFar: rainAtmo.fogFar,
    fogNearScale: budget1x.fogNearScale,
    fogFarScale: budget1x.fogFarScale,
    rainIntensity: 1.2,
    snowIntensity: 1.0,
    cameraDistance: 28.5,
    cameraPitchDeg: 15,
    skyRadius: budget1x.skyRadius,
  });
  const lowPitchFog = computeHorizonFogRange({
    weather: 'fog',
    baseFogNear: fogAtmo.fogNear,
    baseFogFar: fogAtmo.fogFar,
    fogNearScale: budget1x.fogNearScale,
    fogFarScale: budget1x.fogFarScale,
    rainIntensity: 1.0,
    snowIntensity: 1.0,
    cameraDistance: 28.5,
    cameraPitchDeg: 15,
    skyRadius: budget1x.skyRadius,
  });
  assert.ok(lowPitchSunny.fogFar - lowPitchSunny.fogNear >= 180, 'sunny oblique view needs deep layered aerial span');
  assert.ok(lowPitchSunny.fogFar <= outer1x * 0.62, 'sunny oblique fogFar must dissolve well inside skirt rim');
  assert.ok(lowPitchFog.fogFar < lowPitchRain.fogFar && lowPitchRain.fogFar < lowPitchSunny.fogFar);

  // Edge case: non-finite inputs remain safe and bounded
  const nanFog = computeHorizonFogRange({
    weather: 'sunny',
    baseFogNear: 56,
    baseFogFar: 152,
    fogNearScale: 1.25,
    fogFarScale: 1.45,
    rainIntensity: Number.NaN,
    snowIntensity: Number.NaN,
    cameraDistance: Number.NaN,
    cameraPitchDeg: Number.NaN,
    skyRadius: Number.NaN,
  });
  assert.ok(Number.isFinite(nanFog.fogNear) && Number.isFinite(nanFog.fogFar));
  assert.ok(nanFog.fogNear >= 14 && nanFog.fogFar >= nanFog.fogNear + 48);

  // 3. Horizon skirt outer rim (t = 1.0) tapers smoothly to a flat horizon plane (zero spiky rim artifacts)
  for (const preset of ['valley', 'highland', 'plains'] as const) {
    let minOuterY = Infinity;
    let maxOuterY = -Infinity;
    for (let i = 0; i < 32; i++) {
      const s = i / 32;
      const pt = sampleHorizonSkirtPoint(
        s,
        1.0,
        budget1x.terrainWidth * 0.5,
        budget1x.terrainDepth * 0.5,
        budget1x.terrainCenterZ,
        outer1x,
        preset,
        () => 5.0,
      );
      minOuterY = Math.min(minOuterY, pt.y);
      maxOuterY = Math.max(maxOuterY, pt.y);
    }
    assert.ok(
      maxOuterY - minOuterY < 0.05,
      `${preset} outer horizon skirt rim should flatten smoothly into horizon plane, got delta ${(maxOuterY - minOuterY).toFixed(3)}`,
    );
  }

  // 4. 3D Distant forest canopy belt covers all 4 horizon sectors organically & builds valid low-poly geometry
  for (const preset of ['valley', 'highland', 'plains'] as const) {
    const belt = generateDistantForestBeltPlacements({
      halfW: budget1x.terrainWidth * 0.5,
      halfD: budget1x.terrainDepth * 0.5,
      centerZ: budget1x.terrainCenterZ,
      outerRadius: outer1x,
      terrainPreset: preset,
      linearScale: budget1x.linearScale,
      sampleBaseHeight: () => 5.0,
      seed: 202607,
    });
    const beltSoft = generateDistantForestBeltPlacements({
      halfW: budget1x.terrainWidth * 0.5,
      halfD: budget1x.terrainDepth * 0.5,
      centerZ: budget1x.terrainCenterZ,
      outerRadius: outer1x,
      terrainPreset: preset,
      linearScale: budget1x.linearScale,
      sampleBaseHeight: () => 5.0,
      seed: 202607,
      isSoftwareGl: true,
    });
    assert.ok(belt.length >= 450 && belt.length <= 950, `${preset} distant forest belt count unexpected: ${belt.length}`);
    assert.ok(beltSoft.length < belt.length, 'software WebGL distant belt should use lighter instance count');

    const sectors = [0, 0, 0, 0];
    let minT = Infinity;
    let maxT = -Infinity;
    for (const g of belt) {
      assert.ok(Number.isFinite(g.x) && Number.isFinite(g.y) && Number.isFinite(g.z));
      assert.ok(g.scaleX > 2 && g.scaleY > 2 && g.scaleZ > 2);
      assert.ok(g.radialT > 0 && g.radialT < 0.40);
      minT = Math.min(minT, g.radialT);
      maxT = Math.max(maxT, g.radialT);
      const sx = g.x >= 0 ? 1 : 0;
      const sz = g.z >= budget1x.terrainCenterZ ? 2 : 0;
      sectors[sx + sz]++;
    }
    assert.ok(Math.min(...sectors) >= 60, `${preset} distant forest belt must cover all 4 horizon sectors: ${JSON.stringify(sectors)}`);
    assert.ok(maxT - minT > 0.16, 'distant forest belt must span a deep organic transition band');
  }

  assert.equal(DISTANT_GROVE_VARIANT_COUNT, 2);
  for (let v = 0; v < DISTANT_GROVE_VARIANT_COUNT; v++) {
    const geo = createDistantForestGroveGeometry(v);
    const pos = geo.attributes.position;
    const norm = geo.attributes.normal;
    const ch = geo.attributes.aCanopyHeight;
    assert.ok(pos && pos.count >= 100 && pos.count <= 400, `grove variant ${v} vertex count should be lightweight`);
    assert.ok(norm && norm.count === pos.count);
    assert.ok(ch && ch.count === pos.count);
    for (let i = 0; i < pos.count; i++) {
      assert.ok(Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i)));
      assert.ok(ch.getX(i) >= 0 && ch.getX(i) <= 1);
      assert.ok(norm.getY(i) >= -0.25, 'distant canopy normals should be softly upward-biased');
    }
    geo.dispose();
  }

  // 5. Verify upward (+Y) outward winding on all 4 edges of the horizon skirt mesh & unified monotonic sky-fog uniforms
  const halfW = budget1x.terrainWidth * 0.5;
  const halfD = budget1x.terrainDepth * 0.5;
  const centerZ = budget1x.terrainCenterZ;
  for (const s of [0.125, 0.375, 0.625, 0.875]) {
    const pA = sampleHorizonSkirtPoint(s, 0.25, halfW, halfD, centerZ, outer1x, 'plains', () => 5.0);
    const pB = sampleHorizonSkirtPoint(s + 0.01, 0.25, halfW, halfD, centerZ, outer1x, 'plains', () => 5.0);
    const pD = sampleHorizonSkirtPoint(s, 0.35, halfW, halfD, centerZ, outer1x, 'plains', () => 5.0);
    // Triangle (a, d, b) cross product: (d - a) x (b - a) must point upward (+Y)
    const adx = pD.x - pA.x;
    const ady = pD.y - pA.y;
    const adz = pD.z - pA.z;
    const abx = pB.x - pA.x;
    const aby = pB.y - pA.y;
    const abz = pB.z - pA.z;
    const ny = adz * abx - adx * abz;
    assert.ok(ny > 0, `horizon skirt triangle (a,d,b) at s=${s} must have upward +Y normal, got ny=${ny}`);
    assert.ok(Number.isFinite(ady) && Number.isFinite(aby));
  }

  const atmoU = createHorizonAtmosphereUniforms();
  assert.ok(atmoU.uTopColor.value && atmoU.uMidSkyColor.value && atmoU.uHorizonColor.value);
  assert.ok(atmoU.uFogRange.value.x > 0 && atmoU.uFogRange.value.y > atmoU.uFogRange.value.x);
  assert.ok(HORIZON_SKY_MIST_GLSL.includes('computeAtmosphericSkyBase'));
  assert.ok(UNIFIED_ATMO_FOG_FRAGMENT_CHUNK.includes('smoothstep(fogNear, fogFar, atmoDist)'));
  assert.ok(!UNIFIED_ATMO_FOG_FRAGMENT_CHUNK.includes('0.985'));
});

test('power profiles (balanced, eco, ultraEco) monotonically reduce render load and sanitize cleanly', () => {
  assert.equal(POWER_PROFILE_PRESETS.length, 3);
  assert.equal(sanitizePowerProfile('eco'), 'eco');
  assert.equal(sanitizePowerProfile('ultraEco'), 'ultraEco');
  assert.equal(sanitizePowerProfile('unknown', 'balanced'), 'balanced');

  const balanced = computePowerProfileConfig('balanced', { isWallpaperMode: true });
  const eco = computePowerProfileConfig('eco', { isWallpaperMode: true });
  const ultra = computePowerProfileConfig('ultraEco', { isWallpaperMode: true });

  // Frame intervals increase (lower FPS) monotonically from balanced -> eco -> ultraEco
  assert.ok(balanced.steadyFrameMs < eco.steadyFrameMs && eco.steadyFrameMs < ultra.steadyFrameMs);
  assert.ok(balanced.maxPixelRatio > eco.maxPixelRatio && eco.maxPixelRatio > ultra.maxPixelRatio);
  assert.ok(balanced.ecosystemSyncInterval < eco.ecosystemSyncInterval && eco.ecosystemSyncInterval < ultra.ecosystemSyncInterval);
  assert.equal(balanced.shadowsEnabled, true);
  assert.equal(eco.shadowsEnabled, true);
  assert.equal(ultra.shadowsEnabled, false);
  assert.equal(balanced.pauseWhenOccluded, true);
  assert.equal(eco.pauseWhenOccluded, true);
  assert.equal(ultra.pauseWhenOccluded, true);

  // Settings sanitization round-trips valid profiles and falls back on invalid ones
  const sEco = sanitizeDesktopSettings({ powerProfile: 'eco' });
  assert.equal(sEco.powerProfile, 'eco');
  const sUltra = sanitizeDesktopSettings({ powerProfile: 'ultraEco' });
  assert.equal(sUltra.powerProfile, 'ultraEco');
  const sFallback = sanitizeDesktopSettings({ powerProfile: 'invalid' as unknown as 'balanced' });
  assert.equal(sFallback.powerProfile, 'balanced');
});

test('camera-anchored weather volume spans full viewport across 4x zoom, 15-deg pitch, parallel displays, and setViewOffset', () => {
  // 1. Standard 1x zoom vs 4x zoom: volume must expand far beyond legacy 60x52 box
  const cam1x = new THREE.PerspectiveCamera(42, 16 / 9, 0.2, 600);
  const pose1x = computeTopDownCameraPose(42, 0, 1.0, 'plains');
  cam1x.position.set(...pose1x.position);
  cam1x.lookAt(...pose1x.target);
  cam1x.updateProjectionMatrix();
  cam1x.updateMatrixWorld(true);
  const vol1x = computeWeatherVolumeFromCamera(
    cam1x,
    { x: pose1x.target[0], y: pose1x.target[1], z: pose1x.target[2] },
    4,
  );

  const cam4x = new THREE.PerspectiveCamera(42, 16 / 9, 0.2, 800);
  const pose4x = computeTopDownCameraPose(32, 86, 4.0, 'plains');
  cam4x.position.set(...pose4x.position);
  cam4x.lookAt(...pose4x.target);
  cam4x.updateProjectionMatrix();
  cam4x.updateMatrixWorld(true);
  const vol4x = computeWeatherVolumeFromCamera(
    cam4x,
    { x: pose4x.target[0], y: pose4x.target[1], z: pose4x.target[2] },
    4,
  );

  assert.ok(vol4x.spanX > 160 && vol4x.spanZ > 160, `4x zoom rain volume must span globally, got ${vol4x.spanX}x${vol4x.spanZ}`);
  assert.ok(vol4x.spanX > vol1x.spanX * 1.8 && vol4x.spanZ > vol1x.spanZ * 1.8);
  assert.ok(vol4x.ceilingHeight > vol1x.ceilingHeight * 1.6);
  assert.ok(vol4x.viewScale > 2.5);

  // 2. Parallel secondary display shifted far from origin (x = 120, z = -40): volume must follow secondary viewpoint
  const camSecondary = new THREE.PerspectiveCamera(42, 16 / 10, 0.2, 800);
  const secTarget = { x: 120, y: 4, z: -40 };
  camSecondary.position.set(120 + 90, 62, -40 + 6);
  camSecondary.lookAt(secTarget.x, secTarget.y, secTarget.z);
  camSecondary.updateProjectionMatrix();
  camSecondary.updateMatrixWorld(true);
  const volSec = computeWeatherVolumeFromCamera(camSecondary, secTarget, 4);
  assert.ok(volSec.minX < secTarget.x && volSec.maxX > secTarget.x + 40, 'secondary display volume must enclose secondary X focus and foreground');
  assert.ok(volSec.minZ < secTarget.z && volSec.maxZ > secTarget.z, 'secondary display volume must enclose secondary Z focus');
  assert.ok(Math.abs(volSec.centerX - secTarget.x) < volSec.spanX * 0.45);
  assert.ok(volSec.centerX > 60 && volSec.maxX > 160, `secondary rain volume should center on secondary display well past legacy origin box (centerX=${volSec.centerX}, maxX=${volSec.maxX})`);

  // 3. Extreme low 15-degree pitch (top rays point into sky): finite, valid, wide volume
  const camLow = new THREE.PerspectiveCamera(44, 16 / 9, 0.2, 900);
  const poseLow = computeTopDownCameraPose(15, 0, 3.5, 'valley');
  camLow.position.set(...poseLow.position);
  camLow.lookAt(...poseLow.target);
  camLow.updateProjectionMatrix();
  camLow.updateMatrixWorld(true);
  const volLow = computeWeatherVolumeFromCamera(
    camLow,
    { x: poseLow.target[0], y: poseLow.target[1], z: poseLow.target[2] },
    4,
  );
  for (const v of [volLow.centerX, volLow.centerZ, volLow.spanX, volLow.spanZ, volLow.ceilingHeight, volLow.viewScale]) {
    assert.ok(Number.isFinite(v), `low-pitch volume metric must be finite, got ${v}`);
  }
  assert.ok(volLow.spanX >= 150 && volLow.spanZ >= 150);

  // 4. Single panoramic mode setViewOffset: left vs right display slices get distinct shifted centers
  const camLeft = new THREE.PerspectiveCamera(42, 16 / 9, 0.2, 800);
  camLeft.position.set(0, 58, 92);
  camLeft.lookAt(0, 4, 0);
  camLeft.setViewOffset(3840, 1080, 0, 0, 1920, 1080);
  camLeft.updateMatrixWorld(true);
  const volLeft = computeWeatherVolumeFromCamera(camLeft, { x: 0, y: 4, z: 0 }, 4);

  const camRight = new THREE.PerspectiveCamera(42, 16 / 9, 0.2, 800);
  camRight.position.set(0, 58, 92);
  camRight.lookAt(0, 4, 0);
  camRight.setViewOffset(3840, 1080, 1920, 0, 1920, 1080);
  camRight.updateMatrixWorld(true);
  const volRight = computeWeatherVolumeFromCamera(camRight, { x: 0, y: 4, z: 0 }, 4);
  assert.ok(volLeft.centerX < volRight.centerX - 30, `setViewOffset left/right centers must diverge: ${volLeft.centerX} vs ${volRight.centerX}`);

  // 5. Coordinate wrapping & zoom-stretch remapping preserve even coverage
  const wrapped = wrapCoordinateAroundCenter(185, 100, 60);
  assert.ok(wrapped >= 70 && wrapped < 130);
  const remapped = remapWrappedCoordinate(20, 0, 60, 120, 240);
  assert.ok(Math.abs(remapped - 200) < 1e-6, `expected 200 after 4x stretch + recenter, got ${remapped}`);
});













