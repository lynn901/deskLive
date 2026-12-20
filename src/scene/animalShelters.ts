import * as THREE from 'three';
import {
  ANIMAL_ROAM_BOUNDS,
  HERO_LANDMARKS,
  getActiveTerrainPreset,
  groundHeightAt,
  groundNormalAt,
  pondDistanceInfo,
  type AnimalObstacle,
  type TerrainPresetId,
  type Vec2,
} from './terrainMath';
import {
  applySnowCoverToMaterial,
  createContactShadowDisc,
  createInkOutlineMaterial,
  type ForestWindUniforms,
} from './storybookModels';
import type { StorybookTexturePack } from './storybookTextures';

export interface ShelterRestSpot {
  x: number;
  z: number;
  yaw: number;
}

export interface FoxDenSpec {
  x: number;
  z: number;
  yaw: number;
  restSpot: ShelterRestSpot;
}

export interface RabbitWarrenSpec {
  x: number;
  z: number;
  yaw: number;
  restSpots: [ShelterRestSpot, ShelterRestSpot];
}

export interface DeerBedSpec {
  x: number;
  z: number;
  yaw: number;
  restSpot: ShelterRestSpot;
}

export interface HedgehogNestSpec {
  x: number;
  z: number;
  yaw: number;
  restSpot: ShelterRestSpot;
}

export interface ValleyAnimalShelters {
  foxDen: FoxDenSpec;
  rabbitWarren: RabbitWarrenSpec;
  deerBed: DeerBedSpec;
  hedgehogNests: [HedgehogNestSpec, HedgehogNestSpec];
}

/**
 * Checks whether a candidate ground shelter footprint is inside valley roam bounds,
 * dry of the pond (even during rain overflow), and clear of tree trunks / rocks.
 */
function isClearGroundSpot(
  x: number,
  z: number,
  clearance: number,
  obstacles: ReadonlyArray<AnimalObstacle>,
  extraReserved: ReadonlyArray<{ x: number; z: number; r: number }>,
): boolean {
  if (
    x < ANIMAL_ROAM_BOUNDS.minX + 2.5 ||
    x > ANIMAL_ROAM_BOUNDS.maxX - 2.5 ||
    z < ANIMAL_ROAM_BOUNDS.minZ + 2.5 ||
    z > ANIMAL_ROAM_BOUNDS.maxZ - 2.0
  ) {
    return false;
  }

  const pond = pondDistanceInfo(x, z);
  if (pond.normalizedDist < 1.36) return false;

  if (
    Math.hypot(x - HERO_LANDMARKS.loneTree.x, z - HERO_LANDMARKS.loneTree.z) <
    1.65 + clearance * 0.5
  ) {
    return false;
  }

  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    if (Math.hypot(x - o.x, z - o.z) < o.radius + clearance) {
      return false;
    }
  }

  for (let i = 0; i < extraReserved.length; i++) {
    const r = extraReserved[i];
    if (Math.hypot(x - r.x, z - r.z) < r.r + clearance) {
      return false;
    }
  }

  return true;
}

/**
 * Finds the nearest obstacle-free spot to `(prefX, prefZ)` using a deterministic concentric
 * spiral search, optionally also verifying that a front rest apron at `(offsetX, offsetZ)` is clear.
 */
function findSafeShelterSpot(
  prefX: number,
  prefZ: number,
  clearance: number,
  obstacles: ReadonlyArray<AnimalObstacle>,
  extraReserved: ReadonlyArray<{ x: number; z: number; r: number }>,
  apronOffset?: { dx: number; dz: number; clearance: number },
): Vec2 {
  const isCandidateValid = (cx: number, cz: number): boolean => {
    if (!isClearGroundSpot(cx, cz, clearance, obstacles, extraReserved)) {
      return false;
    }
    if (apronOffset) {
      const ax = cx + apronOffset.dx;
      const az = cz + apronOffset.dz;
      if (!isClearGroundSpot(ax, az, apronOffset.clearance, obstacles, [])) {
        return false;
      }
    }
    return true;
  };

  if (isCandidateValid(prefX, prefZ)) {
    return { x: prefX, z: prefZ };
  }
  const radii = [0.5, 1.0, 1.6, 2.3, 3.1, 4.0, 5.0, 6.2];
  for (let ri = 0; ri < radii.length; ri++) {
    const rad = radii[ri];
    const steps = 20;
    for (let si = 0; si < steps; si++) {
      const ang = (si / steps) * Math.PI * 2;
      const cx = prefX + Math.cos(ang) * rad;
      const cz = prefZ + Math.sin(ang) * rad;
      if (isCandidateValid(cx, cz)) {
        return { x: cx, z: cz };
      }
    }
  }
  return { x: prefX, z: prefZ };
}

/**
 * Widely dispersed natural forest habitat anchors for the 5 ground-level woodland shelters,
 * deliberately leaving the central foreground valley meadow open and uncluttered:
 * - Fox Hillside Earth Den: northwest wooded hillside slope
 * - Spotted Deer Moss & Fern Bed: northeast/east quiet woodland grove
 * - Meadow Rabbit Twin-Burrow Warren: western meadow-orchard terrace
 * - Hedgehog Hollow-Log Leaf Nests: opposite deep western & far eastern forest edges
 */
export const FOREST_SHELTER_HABITATS = {
  foxDen: { x: -12.5, z: -18.5, yaw: 0.32 },
  deerBed: { x: 16.5, z: -16.2, yaw: -0.68 },
  rabbitWarren: { x: -14.2, z: 10.2, yaw: 0.68 },
  hedgehogNests: [
    { x: -19.5, z: -2.5, yaw: 0.96 },
    { x: 16.8, z: 6.4, yaw: -1.18 },
  ] as const,
} as const;

export const TERRAIN_SHELTER_HABITATS: Record<
  TerrainPresetId,
  {
    foxDen: { x: number; z: number; yaw: number };
    deerBed: { x: number; z: number; yaw: number };
    rabbitWarren: { x: number; z: number; yaw: number };
    hedgehogNests: readonly [
      { x: number; z: number; yaw: number },
      { x: number; z: number; yaw: number },
    ];
  }
> = {
  valley: FOREST_SHELTER_HABITATS,
  highland: {
    // Fox Den on the sunlit northwest mountain-pass slope overlooking the terraced amphitheater
    foxDen: { x: -10.4, z: -24.2, yaw: 0.36 },
    // Deer Bed in a quiet sunlit clearing on the high eastern bluff woods
    deerBed: { x: 19.2, z: -13.6, yaw: -0.78 },
    // Rabbit Warren tucked into the eastern terraced meadow bluff far from the central footpath
    rabbitWarren: { x: 14.8, z: 10.4, yaw: -0.72 },
    // Two Hedgehog Hollow-Log Nests in deep western lakeside pine woods & shaded northwest hollow
    hedgehogNests: [
      { x: -20.2, z: 2.6, yaw: 1.05 },
      { x: -18.8, z: -14.6, yaw: 0.68 },
    ],
  },
  plains: {
    // Fox Den tucked beneath mossy roots in the deep northwest broadleaf forest
    foxDen: { x: -15.8, z: -14.2, yaw: 0.45 },
    // Deer Moss & Fern Bed in a quiet northeast sakura-oak clearing
    deerBed: { x: 17.4, z: -12.8, yaw: -0.72 },
    // Rabbit Twin-Burrow Warren along the sunlit eastern forest-edge meadow
    rabbitWarren: { x: 13.6, z: 11.2, yaw: -0.88 },
    // Two Hedgehog Hollow-Log Leaf Nests in opposite deep western & eastern flat-forest understories
    hedgehogNests: [
      { x: -18.4, z: 4.8, yaw: 0.92 },
      { x: 19.6, z: 1.4, yaw: -1.15 },
    ],
  },
};

const MIN_SHELTER_DISPERSION_RADIUS = 9.0;

/**
 * Pure layout solver for all ground-level woodland animal shelters dispersed across the forest:
 * 1. Fox Hillside Earth Den (`狐狸土洞`): mossy root-arched burrow tucked into a wooded slope.
 * 2. Spotted Deer Woodland Fern & Moss Bed (`林下草床`): sheltered dry-grass & fern sanctuary in the woods.
 * 3. Rabbit Twin-Burrow Warren (`草坡兔窝`): clover-tufted earthen mound along an outer meadow terrace.
 * 4. Two Hedgehog Hollow-Log Leaf Nests (`落叶枯木窝`): fallen logs heaped with russet leaves
 *    tucked under distant shaded forest edges.
 */
export function computeValleyAnimalShelters(
  obstacles: ReadonlyArray<AnimalObstacle> = [],
): ValleyAnimalShelters {
  const habitats = TERRAIN_SHELTER_HABITATS[getActiveTerrainPreset()];
  const reserved: Array<{ x: number; z: number; r: number }> = [];

  // 1. Fox Hillside Earth Den — wooded hillside slope facing down toward the sunlit valley
  const foxYaw = habitats.foxDen.yaw;
  const foxDenSpot = findSafeShelterSpot(
    habitats.foxDen.x,
    habitats.foxDen.z,
    0.96,
    obstacles,
    reserved,
    { dx: Math.sin(foxYaw) * 0.98, dz: Math.cos(foxYaw) * 0.98, clearance: 0.55 },
  );
  reserved.push({ x: foxDenSpot.x, z: foxDenSpot.z, r: MIN_SHELTER_DISPERSION_RADIUS });
  const foxRestSpot: ShelterRestSpot = {
    x: foxDenSpot.x + Math.sin(foxYaw) * 0.98,
    z: foxDenSpot.z + Math.cos(foxYaw) * 0.98,
    yaw: foxYaw,
  };

  // 2. Spotted Deer Woodland Moss & Fern Bedding Hollow — quiet eastern/northeastern woodland grove
  const deerBedYaw = habitats.deerBed.yaw;
  const deerBedSpot = findSafeShelterSpot(
    habitats.deerBed.x,
    habitats.deerBed.z,
    1.05,
    obstacles,
    reserved,
  );
  reserved.push({ x: deerBedSpot.x, z: deerBedSpot.z, r: MIN_SHELTER_DISPERSION_RADIUS });
  const deerRestSpot: ShelterRestSpot = {
    x: deerBedSpot.x + Math.sin(deerBedYaw) * 0.14,
    z: deerBedSpot.z + Math.cos(deerBedYaw) * 0.14,
    yaw: deerBedYaw,
  };

  // 3. Meadow Rabbit Twin-Burrow Warren — outer orchard/meadow terrace far from the central footpath
  const warrenYaw = habitats.rabbitWarren.yaw;
  const warrenSpot = findSafeShelterSpot(
    habitats.rabbitWarren.x,
    habitats.rabbitWarren.z,
    0.88,
    obstacles,
    reserved,
    { dx: Math.sin(warrenYaw) * 0.84, dz: Math.cos(warrenYaw) * 0.84, clearance: 0.5 },
  );
  reserved.push({ x: warrenSpot.x, z: warrenSpot.z, r: MIN_SHELTER_DISPERSION_RADIUS });
  const cosW = Math.cos(warrenYaw);
  const sinW = Math.sin(warrenYaw);
  // Left & right burrow entrance aprons directly outside each sandy hole
  const rabbitRest0: ShelterRestSpot = {
    x: warrenSpot.x + (-0.48 * cosW + 0.84 * sinW),
    z: warrenSpot.z + (0.48 * sinW + 0.84 * cosW),
    yaw: warrenYaw - 0.28,
  };
  const rabbitRest1: ShelterRestSpot = {
    x: warrenSpot.x + (0.48 * cosW + 0.84 * sinW),
    z: warrenSpot.z + (-0.48 * sinW + 0.84 * cosW),
    yaw: warrenYaw + 0.28,
  };

  // 4. Two Hedgehog Hollow-Log Leaf Nests — separated across opposite shaded forest edges
  const hedgehogNests = habitats.hedgehogNests.map((home) => {
    const yaw = home.yaw;
    const restPos = findSafeShelterSpot(
      home.x,
      home.z,
      0.52,
      obstacles,
      reserved,
      { dx: -Math.sin(yaw) * 0.24, dz: -Math.cos(yaw) * 0.24, clearance: 0.45 },
    );
    // Hollow log roof sits slightly behind the sleeping quill-ball so the front leaf alcove opens outward
    const moundX = restPos.x - Math.sin(yaw) * 0.24;
    const moundZ = restPos.z - Math.cos(yaw) * 0.24;
    reserved.push({ x: moundX, z: moundZ, r: MIN_SHELTER_DISPERSION_RADIUS });
    return {
      x: moundX,
      z: moundZ,
      yaw,
      restSpot: { x: restPos.x, z: restPos.z, yaw },
    };
  }) as [HedgehogNestSpec, HedgehogNestSpec];

  return {
    foxDen: {
      x: foxDenSpot.x,
      z: foxDenSpot.z,
      yaw: foxYaw,
      restSpot: foxRestSpot,
    },
    rabbitWarren: {
      x: warrenSpot.x,
      z: warrenSpot.z,
      yaw: warrenYaw,
      restSpots: [rabbitRest0, rabbitRest1],
    },
    deerBed: {
      x: deerBedSpot.x,
      z: deerBedSpot.z,
      yaw: deerBedYaw,
      restSpot: deerRestSpot,
    },
    hedgehogNests,
  };
}

/**
 * Generates gentle collision obstacles for the solid earthen roofs/back-walls of burrows & logs
 * while keeping every front rest apron completely unobstructed so each animal can enter its home.
 */
export function buildShelterBackObstacles(shelters: ValleyAnimalShelters): AnimalObstacle[] {
  const list: AnimalObstacle[] = [];

  // Fox den back mound (shifted behind the entrance so the dug-earth apron stays walkable)
  list.push({
    x: shelters.foxDen.x - Math.sin(shelters.foxDen.yaw) * 0.35,
    z: shelters.foxDen.z - Math.cos(shelters.foxDen.yaw) * 0.35,
    radius: 0.72,
  });

  // Rabbit warren back bank
  list.push({
    x: shelters.rabbitWarren.x - Math.sin(shelters.rabbitWarren.yaw) * 0.28,
    z: shelters.rabbitWarren.z - Math.cos(shelters.rabbitWarren.yaw) * 0.28,
    radius: 0.62,
  });

  // Hedgehog hollow logs (small back discs so passing animals steer cleanly around the logs)
  for (const nest of shelters.hedgehogNests) {
    list.push({
      x: nest.x - Math.sin(nest.yaw) * 0.22,
      z: nest.z - Math.cos(nest.yaw) * 0.22,
      radius: 0.34,
    });
  }

  return list;
}

const _shelterUp = new THREE.Vector3(0, 1, 0);
const _shelterNormal = new THREE.Vector3();
const _shelterSlopeQuat = new THREE.Quaternion();
const _shelterYawQuat = new THREE.Quaternion();

/**
 * Grounds a 3D shelter group cleanly onto the valley terrain with gentle slope matching
 * and a slight downward embed so earthen mounds, hollow logs, and moss beds never float on hillsides.
 */
export function groundShelterToTerrain(
  group: THREE.Object3D,
  x: number,
  z: number,
  yaw: number,
  options?: { slopeFollow?: number; sinkOffset?: number },
): void {
  const gy = groundHeightAt(x, z);
  const nrm = groundNormalAt(x, z);
  const slopeFollow = options?.slopeFollow ?? 0.55;
  const sinkOffset = options?.sinkOffset ?? 0.03;

  _shelterNormal.set(nrm.x * slopeFollow, 1.0, nrm.z * slopeFollow).normalize();
  _shelterSlopeQuat.setFromUnitVectors(_shelterUp, _shelterNormal);
  _shelterYawQuat.setFromAxisAngle(_shelterUp, yaw);
  group.position.set(x, gy - sinkOffset, z);
  group.quaternion.copy(_shelterSlopeQuat).multiply(_shelterYawQuat);
}

function addHull(mesh: THREE.Mesh, outlineMat: THREE.Material): void {
  const hull = new THREE.Mesh(mesh.geometry, outlineMat);
  hull.castShadow = false;
  hull.receiveShadow = false;
  hull.raycast = () => {};
  mesh.add(hull);
}

function makeToonMat(
  colorHex: number,
  textures: StorybookTexturePack,
  windUniforms?: ForestWindUniforms,
  snowConfig?: { slopeMin?: number; slopeMax?: number; maxBlend?: number },
): THREE.MeshToonMaterial {
  const mat = new THREE.MeshToonMaterial({
    color: colorHex,
    gradientMap: textures.toonGradient,
  });
  if (windUniforms && snowConfig) {
    applySnowCoverToMaterial(mat, windUniforms.uSnowAmount, snowConfig);
  }
  return mat;
}

function buildOrganicMoundGeometry(
  rx: number,
  ry: number,
  rz: number,
  seed: number,
  frontIndentZ = 0,
): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1.0, 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const n1 = Math.sin(x * 3.1 + seed) * Math.cos(z * 2.7 - seed * 0.7) * 0.11;
    const n2 = Math.cos(y * 4.2 + x * 2.4 + seed * 1.3) * 0.06;

    // Flatten the underside slightly below terrain so mounds embed cleanly on hills
    if (y < 0) {
      y = y * 0.26 - 0.12;
    } else {
      y = Math.pow(y, 0.86) * (1 + n1 + n2);
    }

    // Optional gentle front alcove flatten where a burrow arch opens (+Z)
    if (frontIndentZ > 0 && z > 0.35 && y > -0.05) {
      const frontMask = Math.max(0, 1 - Math.abs(x) * 1.25) * Math.max(0, 1 - y * 1.05);
      z -= frontMask * frontIndentZ;
    }

    pos.setXYZ(i, x * rx * (1 + n1 * 0.7), y * ry, z * rz * (1 + n2 * 0.8));
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * 1. Fox Hillside Earth Den (`狐狸土洞`):
 * Mossy earthen burrow mound, gnarled arching tree roots framing a dark recessed burrow mouth,
 * warm dug-earth apron, mossy flanking stones, and woodland grass/fern tufts.
 */
export function createFoxDenGroup(
  textures: StorybookTexturePack,
  windUniforms?: ForestWindUniforms,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'shelter-fox-den';

  const outlineMed = createInkOutlineMaterial(0.017, 0x1c261d);
  const outlineFine = createInkOutlineMaterial(0.011, 0x1c261d);

  const turfMat = makeToonMat(0x5f854b, textures, windUniforms, {
    slopeMin: 0.24,
    slopeMax: 0.78,
    maxBlend: 0.90,
  });
  const soilMat = makeToonMat(0x7c5b3e, textures, windUniforms, {
    slopeMin: 0.36,
    slopeMax: 0.86,
    maxBlend: 0.65,
  });
  const darkTunnelMat = new THREE.MeshBasicMaterial({ color: 0x191410 });
  const rootMat = makeToonMat(0x5a4432, textures, windUniforms, {
    slopeMin: 0.32,
    slopeMax: 0.82,
    maxBlend: 0.78,
  });
  const stoneMat = makeToonMat(0x798872, textures, windUniforms, {
    slopeMin: 0.28,
    slopeMax: 0.80,
    maxBlend: 0.86,
  });
  const fernMat = makeToonMat(0x47733f, textures, windUniforms, {
    slopeMin: 0.32,
    slopeMax: 0.82,
    maxBlend: 0.70,
  });

  // Main grassy/mossy hillside bank mound (carved flat-concave on front +Z face so dark tunnel never clips turf)
  const moundGeo = buildOrganicMoundGeometry(1.14, 0.72, 0.88, 1.7, 0.42);
  const mound = new THREE.Mesh(moundGeo, turfMat);
  mound.position.z = -0.14;
  mound.castShadow = true;
  mound.receiveShadow = true;
  addHull(mound, outlineMed);
  group.add(mound);

  // Secondary shoulder hump on the left for natural hand-drawn storybook silhouette
  const humpGeo = buildOrganicMoundGeometry(0.66, 0.44, 0.58, 4.3, 0);
  const hump = new THREE.Mesh(humpGeo, turfMat);
  hump.position.set(-0.78, -0.02, -0.24);
  hump.castShadow = true;
  hump.receiveShadow = true;
  addHull(hump, outlineMed);
  group.add(hump);

  // Recessed shadowed earth-den tunnel vestibule & arch collar cleanly in front of the carved mound face (+Z)
  const collarGeo = new THREE.TorusGeometry(0.36, 0.135, 8, 18, Math.PI * 1.08);
  const collar = new THREE.Mesh(collarGeo, soilMat);
  collar.position.set(0, 0.06, 0.68);
  collar.rotation.z = -0.04;
  collar.scale.set(1.08, 1.04, 1.48);
  collar.castShadow = true;
  collar.receiveShadow = true;
  addHull(collar, outlineFine);
  group.add(collar);

  // Solid dark arched cave mouth sitting cleanly inside the collar opening (zero green turf bleed!)
  const caveShape = new THREE.Shape();
  caveShape.moveTo(-0.35, -0.02);
  caveShape.lineTo(-0.35, 0.12);
  caveShape.absarc(0, 0.12, 0.35, Math.PI, 0, true);
  caveShape.lineTo(0.35, -0.02);
  caveShape.closePath();
  const caveGeo = new THREE.ShapeGeometry(caveShape, 18);
  const cavity = new THREE.Mesh(caveGeo, darkTunnelMat);
  cavity.position.set(0, 0.04, 0.69);
  group.add(cavity);

  // Shadowed inner earthen arch rim lining just behind the opening for depth at oblique angles
  const vestibuleGeo = new THREE.CylinderGeometry(0.355, 0.34, 0.36, 14, 1, false, 0, Math.PI);
  vestibuleGeo.rotateZ(Math.PI / 2);
  vestibuleGeo.rotateY(Math.PI / 2);
  const vestibule = new THREE.Mesh(vestibuleGeo, soilMat);
  vestibule.position.set(0, 0.12, 0.48);
  vestibule.scale.set(1.16, 1.12, 1.0);
  vestibule.castShadow = true;
  vestibule.receiveShadow = true;
  group.add(vestibule);

  // Gnarled wooden root arch draping organically over the den brow
  const rootCurves: THREE.Vector3[][] = [
    [
      new THREE.Vector3(-0.68, -0.04, 0.64),
      new THREE.Vector3(-0.44, 0.34, 0.74),
      new THREE.Vector3(-0.08, 0.56, 0.68),
      new THREE.Vector3(0.36, 0.44, 0.50),
      new THREE.Vector3(0.72, 0.02, 0.32),
    ],
    [
      new THREE.Vector3(0.56, -0.05, 0.74),
      new THREE.Vector3(0.42, 0.32, 0.78),
      new THREE.Vector3(0.08, 0.52, 0.72),
      new THREE.Vector3(-0.34, 0.42, 0.36),
    ],
  ];
  for (let i = 0; i < rootCurves.length; i++) {
    const curve = new THREE.CatmullRomCurve3(rootCurves[i]);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, i === 0 ? 0.062 : 0.048, 6, false), rootMat);
    tube.castShadow = true;
    tube.receiveShadow = true;
    addHull(tube, outlineFine);
    group.add(tube);
  }

  // Warm dug-earth entrance apron extending gently forward (+Z) where the fox curls up
  const apronGeo = new THREE.CylinderGeometry(0.62, 0.76, 0.075, 14);
  apronGeo.scale(1.16, 1, 0.92);
  const apron = new THREE.Mesh(apronGeo, soilMat);
  apron.position.set(0.0, 0.012, 0.94);
  apron.receiveShadow = true;
  group.add(apron);

  // Flanking mossy stones
  const stoneSpecs = [
    { x: -0.66, y: 0.07, z: 0.76, sx: 0.25, sy: 0.16, sz: 0.21, ry: 0.4 },
    { x: 0.68, y: 0.08, z: 0.72, sx: 0.28, sy: 0.19, sz: 0.23, ry: 1.2 },
    { x: 0.88, y: 0.05, z: 0.52, sx: 0.17, sy: 0.12, sz: 0.15, ry: 2.3 },
  ];
  const stoneGeo = new THREE.IcosahedronGeometry(1.0, 1);
  for (const s of stoneSpecs) {
    const st = new THREE.Mesh(stoneGeo, stoneMat);
    st.position.set(s.x, s.y, s.z);
    st.scale.set(s.sx, s.sy, s.sz);
    st.rotation.y = s.ry;
    st.castShadow = true;
    st.receiveShadow = true;
    addHull(st, outlineFine);
    group.add(st);
  }

  // Arching grass / fern blades crowning the mossy roof
  const bladeGeo = new THREE.ConeGeometry(0.052, 0.34, 4);
  bladeGeo.translate(0, 0.17, 0);
  const tuftAnchors = [
    { x: -0.26, y: 0.64, z: 0.14 },
    { x: 0.22, y: 0.62, z: -0.08 },
    { x: -0.74, y: 0.38, z: 0.06 },
    { x: 0.64, y: 0.44, z: 0.18 },
  ];
  for (let t = 0; t < tuftAnchors.length; t++) {
    const a = tuftAnchors[t];
    for (let b = 0; b < 3; b++) {
      const blade = new THREE.Mesh(bladeGeo, fernMat);
      blade.position.set(a.x + (b - 1) * 0.05, a.y, a.z + ((b % 2) - 0.5) * 0.04);
      blade.rotation.set(0.26 + b * 0.08, t * 1.4 + b * 2.1, (b - 1) * 0.32);
      blade.scale.setScalar(0.85 + (b % 2) * 0.24);
      group.add(blade);
    }
  }

  const shadow = createContactShadowDisc(1.55, textures.contactShadowMap, 0.38);
  shadow.position.set(0, 0.01, 0.18);
  group.add(shadow);

  group.traverse((obj) => {
    obj.raycast = () => {};
  });
  return group;
}

/**
 * 2. Meadow Rabbit Twin-Burrow Warren (`草坡兔窝`):
 * Gentle clover-covered earthen bank with two cozy sandy-rimmed oval rabbit holes side by side,
 * scattered pebbles, and soft grass tufts.
 */
export function createRabbitWarrenGroup(
  textures: StorybookTexturePack,
  windUniforms?: ForestWindUniforms,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'shelter-rabbit-warren';

  const outlineMed = createInkOutlineMaterial(0.015, 0x1d281f);
  const outlineFine = createInkOutlineMaterial(0.01, 0x1d281f);

  const cloverBankMat = makeToonMat(0x6b934f, textures, windUniforms, {
    slopeMin: 0.25,
    slopeMax: 0.78,
    maxBlend: 0.90,
  });
  const sandyRimMat = makeToonMat(0xa5845d, textures, windUniforms, {
    slopeMin: 0.36,
    slopeMax: 0.86,
    maxBlend: 0.65,
  });
  const holeDarkMat = new THREE.MeshBasicMaterial({ color: 0x1b1612 });
  const pebbleMat = makeToonMat(0x8a9581, textures, windUniforms, {
    slopeMin: 0.30,
    slopeMax: 0.82,
    maxBlend: 0.84,
  });
  const cloverLeafMat = makeToonMat(0x4f7f3e, textures, windUniforms, {
    slopeMin: 0.30,
    slopeMax: 0.82,
    maxBlend: 0.72,
  });

  // Wide gentle grassy warren bank shifted cleanly behind the twin sandy burrow arches
  const bankGeo = buildOrganicMoundGeometry(1.04, 0.44, 0.62, 7.1, 0.28);
  const bank = new THREE.Mesh(bankGeo, cloverBankMat);
  bank.position.z = -0.10;
  bank.castShadow = true;
  bank.receiveShadow = true;
  addHull(bank, outlineMed);
  group.add(bank);

  // Twin sandy-rimmed rabbit burrows at x = -0.44 and x = +0.44 with crisp unobstructed dark holes
  const holeX = [-0.44, 0.44];
  const rimGeo = new THREE.TorusGeometry(0.19, 0.072, 7, 14, Math.PI * 1.06);
  const holeShape = new THREE.Shape();
  holeShape.moveTo(-0.185, -0.02);
  holeShape.lineTo(-0.185, 0.05);
  holeShape.absarc(0, 0.05, 0.185, Math.PI, 0, true);
  holeShape.lineTo(0.185, -0.02);
  holeShape.closePath();
  const discGeo = new THREE.ShapeGeometry(holeShape, 14);
  const apronGeo = new THREE.CylinderGeometry(0.28, 0.36, 0.05, 12);

  for (let i = 0; i < holeX.length; i++) {
    const hx = holeX[i];
    const yawOff = i === 0 ? -0.16 : 0.16;

    const rim = new THREE.Mesh(rimGeo, sandyRimMat);
    rim.position.set(hx, 0.04, 0.50);
    rim.rotation.y = yawOff;
    rim.scale.set(1.08, 0.98, 1.38);
    rim.castShadow = true;
    rim.receiveShadow = true;
    addHull(rim, outlineFine);
    group.add(rim);

    const hole = new THREE.Mesh(discGeo, holeDarkMat);
    hole.position.set(hx, 0.025, 0.515);
    hole.rotation.y = yawOff;
    hole.scale.set(1.06, 0.96, 1);
    group.add(hole);

    const apron = new THREE.Mesh(apronGeo, sandyRimMat);
    apron.position.set(hx + (i === 0 ? -0.05 : 0.05), 0.01, 0.72);
    apron.scale.set(1.1, 1, 0.9);
    apron.receiveShadow = true;
    group.add(apron);
  }

  // Smooth little meadow pebbles & clover tufts on top of the warren
  const pebbleGeo = new THREE.IcosahedronGeometry(1, 0);
  const pebbles = [
    { x: 0.02, y: 0.04, z: 0.62, s: 0.11 },
    { x: -0.84, y: 0.04, z: 0.44, s: 0.13 },
    { x: 0.86, y: 0.04, z: 0.42, s: 0.10 },
  ];
  for (const p of pebbles) {
    const m = new THREE.Mesh(pebbleGeo, pebbleMat);
    m.position.set(p.x, p.y, p.z);
    m.scale.set(p.s * 1.2, p.s * 0.7, p.s);
    m.receiveShadow = true;
    addHull(m, outlineFine);
    group.add(m);
  }

  const tuftGeo = new THREE.ConeGeometry(0.04, 0.24, 4);
  tuftGeo.translate(0, 0.12, 0);
  const tufts = [
    { x: -0.18, y: 0.41, z: 0.04 },
    { x: 0.24, y: 0.39, z: -0.06 },
    { x: -0.62, y: 0.29, z: 0.02 },
    { x: 0.62, y: 0.28, z: 0.04 },
  ];
  for (let i = 0; i < tufts.length; i++) {
    const t = tufts[i];
    for (let b = 0; b < 3; b++) {
      const blade = new THREE.Mesh(tuftGeo, cloverLeafMat);
      blade.position.set(t.x + (b - 1) * 0.035, t.y, t.z);
      blade.rotation.set(0.22, i * 1.7 + b * 2.0, (b - 1) * 0.36);
      group.add(blade);
    }
  }

  const shadow = createContactShadowDisc(1.28, textures.contactShadowMap, 0.34);
  shadow.position.set(0, 0.01, 0.12);
  group.add(shadow);

  group.traverse((obj) => {
    obj.raycast = () => {};
  });
  return group;
}

/**
 * 3. Hedgehog Hollow-Log Leaf Nest (`落叶枯木窝`):
 * Mossy fallen hollow log arch heaped with warm russet autumn leaves & twigs,
 * opening forward into a soft dry-leaf bedding alcove where a hedgehog curls up by day!
 */
export function createHedgehogLeafNestGroup(
  textures: StorybookTexturePack,
  windUniforms?: ForestWindUniforms,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'shelter-hedgehog-leaf-nest';

  const outlineFine = createInkOutlineMaterial(0.011, 0x1e251c);

  const barkMat = makeToonMat(0x5b4634, textures, windUniforms, {
    slopeMin: 0.28,
    slopeMax: 0.80,
    maxBlend: 0.84,
  });
  const mossMat = makeToonMat(0x567f44, textures, windUniforms, {
    slopeMin: 0.26,
    slopeMax: 0.78,
    maxBlend: 0.88,
  });
  const leafPalette = [0xb96a35, 0xcf8c3d, 0x9c4e2d, 0xd8a64c];
  const leafMats = leafPalette.map((hex) =>
    makeToonMat(hex, textures, windUniforms, {
      slopeMin: 0.32,
      slopeMax: 0.84,
      maxBlend: 0.78,
    }),
  );
  const darkRecessMat = new THREE.MeshBasicMaterial({ color: 0x201812 });

  // Curved hollow fallen log canopy sheltering the back & top of the leaf nest
  const logArchGeo = new THREE.CylinderGeometry(0.28, 0.31, 0.68, 12, 1, true, -Math.PI * 0.12, Math.PI * 1.24);
  logArchGeo.rotateZ(Math.PI / 2);
  logArchGeo.rotateY(Math.PI / 2);
  const logArch = new THREE.Mesh(logArchGeo, barkMat);
  logArch.position.set(0, 0.04, -0.04);
  logArch.scale.set(1.12, 0.96, 1.0);
  logArch.castShadow = true;
  logArch.receiveShadow = true;
  addHull(logArch, outlineFine);
  group.add(logArch);

  // Back cap closing the rear of the hollow log so light never leaks straight through
  const backCapGeo = new THREE.SphereGeometry(0.27, 10, 8);
  backCapGeo.scale(1.12, 0.92, 0.62);
  const backCap = new THREE.Mesh(backCapGeo, barkMat);
  backCap.position.set(0, 0.09, -0.34);
  backCap.castShadow = true;
  backCap.receiveShadow = true;
  addHull(backCap, outlineFine);
  group.add(backCap);

  // Soft mossy cushion draped over the hollow log spine
  const mossGeo = buildOrganicMoundGeometry(0.32, 0.14, 0.34, 9.2, 0);
  const mossCap = new THREE.Mesh(mossGeo, mossMat);
  mossCap.position.set(-0.04, 0.24, -0.06);
  mossCap.castShadow = true;
  mossCap.receiveShadow = true;
  group.add(mossCap);

  // Cozy dark shadowed interior behind the leaf bedding
  const innerShadow = new THREE.Mesh(new THREE.CircleGeometry(0.24, 12), darkRecessMat);
  innerShadow.position.set(0, 0.11, -0.10);
  group.add(innerShadow);

  // Soft dry-leaf bedding pad right under the sleeping hedgehog (`z = +0.20`)
  const bedGeo = new THREE.CylinderGeometry(0.32, 0.38, 0.055, 12);
  bedGeo.scale(1.12, 1, 1.04);
  const bed = new THREE.Mesh(bedGeo, leafMats[1]);
  bed.position.set(0, 0.018, 0.18);
  bed.receiveShadow = true;
  group.add(bed);

  // Heaped dry russet/golden woodland leaves tucked around the rim, sides & cradle
  const leafGeo = new THREE.SphereGeometry(0.09, 6, 4);
  leafGeo.scale(1.25, 0.22, 0.78);
  const leafSpots = [
    { x: -0.28, y: 0.07, z: 0.24, ry: 0.4, rx: 0.18, m: 0 },
    { x: 0.29, y: 0.07, z: 0.22, ry: -0.5, rx: 0.14, m: 2 },
    { x: -0.22, y: 0.12, z: 0.05, ry: 0.9, rx: 0.35, m: 1 },
    { x: 0.24, y: 0.13, z: 0.04, ry: -0.8, rx: 0.32, m: 3 },
    { x: -0.12, y: 0.045, z: 0.36, ry: 0.2, rx: 0.08, m: 3 },
    { x: 0.14, y: 0.045, z: 0.35, ry: -0.3, rx: 0.08, m: 0 },
    { x: 0.0, y: 0.04, z: 0.42, ry: 1.1, rx: 0.06, m: 2 },
    { x: -0.18, y: 0.28, z: -0.14, ry: 0.6, rx: 0.22, m: 0 },
    { x: 0.16, y: 0.29, z: -0.10, ry: -0.7, rx: 0.26, m: 1 },
    { x: 0.04, y: 0.32, z: 0.04, ry: 0.15, rx: 0.16, m: 2 },
    { x: -0.32, y: 0.06, z: -0.06, ry: 1.4, rx: 0.28, m: 1 },
    { x: 0.33, y: 0.06, z: -0.08, ry: -1.3, rx: 0.26, m: 0 },
  ];
  for (const lf of leafSpots) {
    const mesh = new THREE.Mesh(leafGeo, leafMats[lf.m]);
    mesh.position.set(lf.x, lf.y, lf.z);
    mesh.rotation.set(lf.rx, lf.ry, 0);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  // Slender fallen twigs leaning across the leaf pile
  const twigGeo = new THREE.CylinderGeometry(0.012, 0.016, 0.46, 5);
  const twigs = [
    { x: -0.22, y: 0.18, z: 0.04, rx: 0.55, ry: 0.3, rz: 0.72 },
    { x: 0.24, y: 0.17, z: 0.06, rx: 0.48, ry: -0.4, rz: -0.68 },
    { x: 0.04, y: 0.31, z: -0.02, rx: 0.12, ry: 0.65, rz: 1.42 },
  ];
  for (const tw of twigs) {
    const stick = new THREE.Mesh(twigGeo, barkMat);
    stick.position.set(tw.x, tw.y, tw.z);
    stick.rotation.set(tw.rx, tw.ry, tw.rz);
    stick.castShadow = true;
    group.add(stick);
  }

  const shadow = createContactShadowDisc(0.72, textures.contactShadowMap, 0.36);
  shadow.position.set(0, 0.008, 0.06);
  group.add(shadow);

  group.traverse((obj) => {
    obj.raycast = () => {};
  });
  return group;
}

/**
 * 4. Spotted Deer Woodland Fern & Moss Bedding Hollow (`林下草床`):
 * Authentic woodland deer bedding "form": flattened golden dry-grass & plush moss oval bed,
 * cradled along the back by two curving mossy fallen logs and arching woodland fern fronds.
 */
export function createDeerWoodlandBedGroup(
  textures: StorybookTexturePack,
  windUniforms?: ForestWindUniforms,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'shelter-deer-woodland-bed';

  const outlineFine = createInkOutlineMaterial(0.013, 0x1d271e);

  const dryGrassMat = makeToonMat(0x9a9356, textures, windUniforms, {
    slopeMin: 0.30,
    slopeMax: 0.82,
    maxBlend: 0.82,
  });
  const mossRimMat = makeToonMat(0x527a43, textures, windUniforms, {
    slopeMin: 0.26,
    slopeMax: 0.78,
    maxBlend: 0.88,
  });
  const logMat = makeToonMat(0x5b4634, textures, windUniforms, {
    slopeMin: 0.28,
    slopeMax: 0.80,
    maxBlend: 0.85,
  });
  const fernMat = makeToonMat(0x3a6738, textures, windUniforms, {
    slopeMin: 0.30,
    slopeMax: 0.82,
    maxBlend: 0.76,
  });

  // Irregular organic mossy woodland clearing hollow (never a uniform geometric pancake!)
  const makeOrganicPadGeo = (rx: number, rz: number, h: number, seed: number) => {
    const geo = new THREE.CylinderGeometry(1.0, 1.14, h, 20, 1);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      const ang = Math.atan2(pz, px);
      const rWave = 1 + Math.sin(ang * 3 + seed) * 0.12 + Math.cos(ang * 5 - seed * 0.6) * 0.07;
      pos.setXYZ(i, px * rx * rWave, py, pz * rz * rWave);
    }
    geo.computeVertexNormals();
    return geo;
  };

  const outerPad = new THREE.Mesh(makeOrganicPadGeo(1.04, 0.86, 0.075, 2.1), mossRimMat);
  outerPad.position.set(0, 0.015, 0);
  outerPad.receiveShadow = true;
  group.add(outerPad);

  // Softly flattened woodland straw & dry-moss center where the spotted deer folds its legs at night
  const innerBed = new THREE.Mesh(makeOrganicPadGeo(0.72, 0.56, 0.06, 5.4), dryGrassMat);
  innerBed.position.set(0, 0.032, 0.05);
  innerBed.receiveShadow = true;
  group.add(innerBed);

  // Natural woven dry-grass & moss pillow tufts softening the entire edge contour
  const strawGeo = new THREE.SphereGeometry(0.15, 6, 4);
  strawGeo.scale(1.45, 0.28, 0.82);
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2;
    const radJitter = 0.72 + (i % 3) * 0.07;
    const tuft = new THREE.Mesh(strawGeo, i % 3 === 0 ? mossRimMat : dryGrassMat);
    tuft.position.set(Math.cos(ang) * radJitter * 1.04, 0.055, Math.sin(ang) * radJitter * 0.80 + 0.03);
    tuft.rotation.y = -ang + Math.PI / 2;
    tuft.receiveShadow = true;
    group.add(tuft);
  }

  // Two substantial curved mossy fallen woodland limbs framing the back & side windbreak (-Z & +/-X)
  const backLogCurve1 = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.08, 0.07, 0.24),
    new THREE.Vector3(-0.82, 0.16, -0.52),
    new THREE.Vector3(-0.14, 0.18, -0.84),
    new THREE.Vector3(0.42, 0.12, -0.80),
  ]);
  const backLog1 = new THREE.Mesh(new THREE.TubeGeometry(backLogCurve1, 14, 0.14, 7, false), logMat);
  backLog1.castShadow = true;
  backLog1.receiveShadow = true;
  addHull(backLog1, outlineFine);
  group.add(backLog1);

  const backLogCurve2 = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.24, 0.10, -0.84),
    new THREE.Vector3(0.86, 0.15, -0.52),
    new THREE.Vector3(1.12, 0.06, 0.16),
  ]);
  const backLog2 = new THREE.Mesh(new THREE.TubeGeometry(backLogCurve2, 10, 0.12, 7, false), logMat);
  backLog2.castShadow = true;
  backLog2.receiveShadow = true;
  addHull(backLog2, outlineFine);
  group.add(backLog2);

  // Lush arching woodland fern clusters & soft moss cushions sheltering the back crescent
  const frondGeo = new THREE.ConeGeometry(0.13, 0.74, 4);
  frondGeo.scale(1.0, 1.0, 0.28);
  frondGeo.translate(0, 0.37, 0);
  const fernAnchors = [
    { x: -1.04, z: -0.14, baseYaw: 0.85 },
    { x: -0.74, z: -0.66, baseYaw: 0.45 },
    { x: -0.22, z: -0.92, baseYaw: 0.10 },
    { x: 0.34, z: -0.90, baseYaw: -0.22 },
    { x: 0.86, z: -0.56, baseYaw: -0.58 },
    { x: 1.04, z: -0.06, baseYaw: -0.92 },
  ];
  for (const fa of fernAnchors) {
    for (let f = 0; f < 5; f++) {
      const frond = new THREE.Mesh(frondGeo, fernMat);
      const fanAng = fa.baseYaw + (f - 2) * 0.48;
      frond.position.set(fa.x, 0.07, fa.z);
      frond.rotation.order = 'YXZ';
      frond.rotation.y = fanAng;
      frond.rotation.x = 0.56 + (f % 2) * 0.22;
      frond.scale.setScalar(0.82 + (f % 3) * 0.18);
      frond.castShadow = true;
      frond.receiveShadow = true;
      group.add(frond);
    }
  }

  const shadow = createContactShadowDisc(1.38, textures.contactShadowMap, 0.26);
  shadow.position.set(0, 0.008, -0.06);
  group.add(shadow);

  group.traverse((obj) => {
    obj.raycast = () => {};
  });
  return group;
}

/**
 * 5. Sparrow Woven Twig & Straw Cup Nest (`枝丫编织雀巢`):
 * Authentic woven bowl of crisscrossing brown twigs, golden dry grass, moss flecks,
 * and a soft pale-cream downy lining. Bottom sits cleanly at `y = 0` to rest directly
 * on a wooden branch fork; sparrows perch snugly inside the rim at `y = +0.048`.
 */
export function createSparrowTwigNestGroup(
  textures: StorybookTexturePack,
  windUniforms?: ForestWindUniforms,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'shelter-sparrow-twig-nest';

  const outlineFine = createInkOutlineMaterial(0.009, 0x221c15);

  const twigMat = makeToonMat(0x6e5138, textures, windUniforms, {
    slopeMin: 0.34,
    slopeMax: 0.84,
    maxBlend: 0.72,
  });
  const strawMat = makeToonMat(0xb69454, textures, windUniforms, {
    slopeMin: 0.34,
    slopeMax: 0.84,
    maxBlend: 0.72,
  });
  const liningMat = makeToonMat(0xdac8a0, textures);
  const mossFleckMat = makeToonMat(0x5b8248, textures, windUniforms, {
    slopeMin: 0.34,
    slopeMax: 0.84,
    maxBlend: 0.72,
  });

  // Deep cozy woven songbird cup hemisphere seated cleanly on the wooden branch at y = 0
  const bowlGeo = new THREE.SphereGeometry(0.152, 12, 8, 0, Math.PI * 2, Math.PI * 0.42, Math.PI * 0.58);
  bowlGeo.scale(1.04, 0.94, 1.0);
  const bowl = new THREE.Mesh(bowlGeo, twigMat);
  bowl.position.y = 0.14;
  bowl.castShadow = true;
  bowl.receiveShadow = true;
  addHull(bowl, outlineFine);
  group.add(bowl);

  // Woven straw rim ring giving a crisp cup silhouette from below and side angles
  const rimGeo = new THREE.TorusGeometry(0.142, 0.036, 6, 14);
  rimGeo.rotateX(Math.PI / 2);
  rimGeo.scale(1.04, 0.92, 1.0);
  const rim = new THREE.Mesh(rimGeo, strawMat);
  rim.position.y = 0.145;
  rim.castShadow = true;
  rim.receiveShadow = true;
  addHull(rim, outlineFine);
  group.add(rim);

  // Soft downy interior hollow disc (where the sparrow tucks in)
  const liningGeo = new THREE.CircleGeometry(0.122, 12);
  liningGeo.rotateX(-Math.PI / 2);
  const lining = new THREE.Mesh(liningGeo, liningMat);
  lining.position.y = 0.105;
  group.add(lining);

  // Intertwined crisscrossing outer twigs hugging the cup belly & rim
  const stickGeo = new THREE.CylinderGeometry(0.007, 0.010, 0.19, 4);
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2 + (i % 2) * 0.18;
    const stick = new THREE.Mesh(stickGeo, i % 3 === 0 ? strawMat : twigMat);
    const r = 0.138 + (i % 3) * 0.01;
    stick.position.set(Math.cos(ang) * r, 0.08 + (i % 3) * 0.025, Math.sin(ang) * r);
    stick.rotation.order = 'YXZ';
    stick.rotation.y = -ang;
    stick.rotation.z = Math.PI / 2 + ((i % 2 === 0 ? 1 : -1) * 0.24);
    stick.rotation.x = 0.18 * (i % 2 === 0 ? 1 : -1);
    group.add(stick);
  }

  // Tiny moss flecks woven into the twigs for hand-painted woodland charm
  const mossGeo = new THREE.IcosahedronGeometry(0.03, 0);
  for (let i = 0; i < 4; i++) {
    const ang = i * 1.62 + 0.4;
    const m = new THREE.Mesh(mossGeo, mossFleckMat);
    m.position.set(Math.cos(ang) * 0.15, 0.08 + (i % 2) * 0.028, Math.sin(ang) * 0.145);
    m.scale.set(1.2, 0.65, 0.9);
    group.add(m);
  }

  group.traverse((obj) => {
    obj.raycast = () => {};
  });
  return group;
}

/**
 * 6. Owl Natural Tree-Trunk Hollow (`树洞巢穴`):
 * Sculpted gnarled trunk burl/swelling seamlessly thickening the host trunk around a recessed
 * dark oval tree cavity with mossy upper brow and worn wooden threshold sill.
 * Origin `(0, 0, 0)` sits directly on the host trunk centerline so the hollow never sticks out wider than the tree!
 */
export function createOwlTreeHollowGroup(
  textures: StorybookTexturePack,
  windUniforms?: ForestWindUniforms,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'shelter-owl-tree-hollow';

  const outlineFine = createInkOutlineMaterial(0.0075, 0x1c1914);

  const barkKnotMat = makeToonMat(0x524233, textures, windUniforms, {
    slopeMin: 0.30,
    slopeMax: 0.80,
    maxBlend: 0.84,
  });
  const wornWoodSillMat = makeToonMat(0x886c4d, textures, windUniforms, {
    slopeMin: 0.32,
    slopeMax: 0.82,
    maxBlend: 0.72,
  });
  const mossCollarMat = makeToonMat(0x4d7740, textures, windUniforms, {
    slopeMin: 0.28,
    slopeMax: 0.78,
    maxBlend: 0.86,
  });
  const darkHollowMat = new THREE.MeshBasicMaterial({ color: 0x120e0b });

  // Gnarled organic trunk swelling/knot centered on the trunk axis so the cavity is physically inside thick bark
  const knotGeo = new THREE.SphereGeometry(0.165, 12, 10);
  knotGeo.scale(0.92, 1.95, 0.96);
  const knotPos = knotGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < knotPos.count; i++) {
    const x = knotPos.getX(i);
    const y = knotPos.getY(i);
    const z = knotPos.getZ(i);
    const gnarl = 1 + Math.sin(y * 12.0 + x * 8.0) * 0.06;
    // Gently flatten the front face (+Z) right where the oval hollow opens
    const frontFlat = z > 0.09 ? 0.09 + (z - 0.09) * 0.45 : z;
    knotPos.setXYZ(i, x * gnarl, y, frontFlat);
  }
  knotGeo.computeVertexNormals();
  const knot = new THREE.Mesh(knotGeo, barkKnotMat);
  knot.castShadow = true;
  knot.receiveShadow = true;
  addHull(knot, outlineFine);
  group.add(knot);

  // Subtle raised bark lip ringing the recessed oval cavity on the front face (+Z)
  const burlGeo = new THREE.TorusGeometry(0.088, 0.026, 7, 16);
  burlGeo.scale(0.84, 1.24, 0.78);
  const burl = new THREE.Mesh(burlGeo, barkKnotMat);
  burl.position.set(0, 0.01, 0.125);
  burl.castShadow = true;
  burl.receiveShadow = true;
  addHull(burl, outlineFine);
  group.add(burl);

  // Deep dark oval tree cavity recess inside the bark lip
  const recessGeo = new THREE.CircleGeometry(0.084, 16);
  recessGeo.scale(0.84, 1.24, 1);
  const recess = new THREE.Mesh(recessGeo, darkHollowMat);
  recess.position.set(0, 0.01, 0.138);
  group.add(recess);

  // Subtle warm worn-wood sill along the lower lip of the hollow
  const sillGeo = new THREE.CylinderGeometry(0.072, 0.056, 0.032, 10);
  sillGeo.scale(1.12, 1, 0.78);
  const sill = new THREE.Mesh(sillGeo, wornWoodSillMat);
  sill.position.set(0, -0.105, 0.142);
  sill.castShadow = true;
  sill.receiveShadow = true;
  group.add(sill);

  // Soft woodland moss tuft crowning the upper bark knot brow
  const mossGeo = new THREE.SphereGeometry(0.062, 7, 5);
  mossGeo.scale(1.38, 0.48, 0.84);
  const moss = new THREE.Mesh(mossGeo, mossCollarMat);
  moss.position.set(-0.01, 0.145, 0.118);
  moss.castShadow = true;
  moss.receiveShadow = true;
  group.add(moss);

  group.traverse((obj) => {
    obj.raycast = () => {};
  });
  return group;
}
