import * as THREE from 'three';
import type { Vec3 } from './terrainMath';
import type {
  HedgehogPoseAngles,
  HedgehogState,
  OwlPoseAngles,
  OwlState,
} from './nocturnalLogic';
import type { StorybookTexturePack } from './storybookTextures';

// Pre-allocated scratch helpers (zero per-frame heap allocation)
const _up = new THREE.Vector3(0, 1, 0);
const _normal = new THREE.Vector3(0, 1, 0);
const _slopeQuat = new THREE.Quaternion();
const _yawQuat = new THREE.Quaternion();
const _targetQuat = new THREE.Quaternion();

function addInkOutline(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  outlineMat: THREE.MeshBasicMaterial,
  scaleFactor = 1.08,
): THREE.Mesh {
  const outline = new THREE.Mesh(geometry, outlineMat);
  outline.scale.setScalar(scaleFactor);
  outline.castShadow = false;
  outline.receiveShadow = false;
  parent.add(outline);
  return outline;
}

function createSoftShadowTexture(alphaCore = 0.44): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(48, 48, 6, 48, 48, 44);
    grad.addColorStop(0, `rgba(22, 34, 26, ${alphaCore})`);
    grad.addColorStop(0.55, `rgba(22, 34, 26, ${(alphaCore * 0.46).toFixed(2)})`);
    grad.addColorStop(1, 'rgba(22, 34, 26, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 96, 96);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ============================================================================
// 1. STORYBOOK WOODLAND OWL (森林猫头鹰)
// ============================================================================

function createOwlTorsoGeometry(): THREE.BufferGeometry {
  // Upright plump storybook owl torso centered vertically along Y
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -0.24),
    new THREE.Vector2(0.105, -0.20),
    new THREE.Vector2(0.168, -0.08),
    new THREE.Vector2(0.184, 0.04),
    new THREE.Vector2(0.162, 0.16),
    new THREE.Vector2(0.115, 0.24),
    new THREE.Vector2(0.001, 0.27),
  ];
  const geo = new THREE.LatheGeometry(pts, 18);
  geo.scale(1.04, 1.0, 0.94);
  geo.computeVertexNormals();
  return geo;
}

function createOwlWingGeometry(side: -1 | 1): THREE.BufferGeometry {
  // Broad, rounded silent-gliding owl wing extending along +X (side=1) or -X (side=-1)
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.11);
  shape.quadraticCurveTo(side * 0.22, 0.145, side * 0.46, 0.075);
  shape.quadraticCurveTo(side * 0.56, 0.02, side * 0.51, -0.075);
  shape.quadraticCurveTo(side * 0.34, -0.155, side * 0.14, -0.145);
  shape.lineTo(0, -0.10);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.032,
    bevelEnabled: true,
    bevelThickness: 0.010,
    bevelSize: 0.008,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -0.016, 0);
  geo.computeVertexNormals();
  return geo;
}

function createOwlTailGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.055, 0);
  shape.lineTo(-0.105, -0.24);
  shape.quadraticCurveTo(0, -0.28, 0.105, -0.24);
  shape.lineTo(0.055, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.005,
    bevelSegments: 1,
  });
  geo.rotateX(Math.PI / 2);
  geo.translate(0, 0.011, 0);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Hand-drawn watercolor + ink-outline Woodland Owl (`森林猫头鹰`):
 * - Sleeps perched on a sheltered valley branch during daytime with closed eyes & puffed feathers.
 * - Wakes at night with luminous golden-amber eyes, wide scanning head swivels, hoots,
 *   and silent broad-winged glides across the moonlit valley.
 */
export class StorybookOwl {
  public readonly root = new THREE.Group();
  public readonly hitProxy: THREE.Mesh;

  private readonly actorGroup = new THREE.Group();
  private readonly bodyPivot = new THREE.Group();
  private readonly headPivot = new THREE.Group();
  private readonly earTuftLeftPivot = new THREE.Group();
  private readonly earTuftRightPivot = new THREE.Group();
  private readonly eyeLeftGroup = new THREE.Group();
  private readonly eyeRightGroup = new THREE.Group();
  private readonly eyeIrisMat: THREE.MeshStandardMaterial;
  private readonly wingLeftPivot = new THREE.Group();
  private readonly wingRightPivot = new THREE.Group();
  private readonly tailPivot = new THREE.Group();
  private readonly legsPivot = new THREE.Group();

  private readonly contactShadow: THREE.Mesh;
  private readonly contactShadowMat: THREE.MeshBasicMaterial;
  private readonly shadowTex: THREE.CanvasTexture;

  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];

  private readonly baseBodyHeight = 0.305;
  private readonly currentQuat = new THREE.Quaternion();
  private hasAlignedOnce = false;

  constructor(textures: StorybookTexturePack, owlIndex: number, scaleFactor = 1.0) {
    this.root.name = `storybook-owl-${owlIndex}`;
    const modelScale = 1.15 * scaleFactor;
    this.actorGroup.scale.setScalar(modelScale);
    this.root.add(this.actorGroup);

    const plumageWarmMat = new THREE.MeshToonMaterial({
      color: 0x7c583e, // warm tawny-umber owl plumage
      gradientMap: textures.toonGradient,
    });
    const plumageDarkMat = new THREE.MeshToonMaterial({
      color: 0x4c3626, // rich chestnut wing bars, tail & ear tufts
      gradientMap: textures.toonGradient,
    });
    const bellyCreamMat = new THREE.MeshToonMaterial({
      color: 0xf1e5cf, // warm ivory-buff breast & facial disc
      gradientMap: textures.toonGradient,
    });
    const facialRimMat = new THREE.MeshToonMaterial({
      color: 0x5c422f, // expressive owl facial disc rim & breast speckles
      gradientMap: textures.toonGradient,
    });
    const beakMat = new THREE.MeshToonMaterial({
      color: 0xc99c44, // curved amber-horn beak
      gradientMap: textures.toonGradient,
    });
    const talonMat = new THREE.MeshToonMaterial({
      color: 0x6d5c49, // feathered legs & gripping talons
      gradientMap: textures.toonGradient,
    });
    // Luminous golden-amber owl iris that glows softly at night and dims when asleep
    this.eyeIrisMat = new THREE.MeshStandardMaterial({
      color: 0xf2b53b,
      emissive: 0xffb328,
      emissiveIntensity: 0.0,
      roughness: 0.22,
      metalness: 0.05,
    });
    const pupilMat = new THREE.MeshStandardMaterial({
      color: 0x151210,
      roughness: 0.12,
      metalness: 0.1,
    });
    const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const eyelidMat = new THREE.MeshToonMaterial({
      color: 0x4a3424,
      gradientMap: textures.toonGradient,
    });
    const outlineMat = new THREE.MeshBasicMaterial({
      color: 0x1c251f,
      side: THREE.BackSide,
    });

    this.ownedMaterials.push(
      plumageWarmMat,
      plumageDarkMat,
      bellyCreamMat,
      facialRimMat,
      beakMat,
      talonMat,
      this.eyeIrisMat,
      pupilMat,
      glintMat,
      eyelidMat,
      outlineMat,
    );

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.ownedGeometries.push(g);
      return g;
    };

    // Altitude-aware ground contact shadow
    this.shadowTex = createSoftShadowTexture(0.42);
    const shadowGeo = trackGeo(new THREE.CircleGeometry(0.42 * modelScale, 20));
    shadowGeo.rotateX(-Math.PI / 2);
    this.contactShadowMat = new THREE.MeshBasicMaterial({
      map: this.shadowTex,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.ownedMaterials.push(this.contactShadowMat);
    this.contactShadow = new THREE.Mesh(shadowGeo, this.contactShadowMat);
    this.contactShadow.renderOrder = 2;
    this.root.add(this.contactShadow);

    // 1. Plump Upright Owl Body + Mottled Cream Breast
    this.bodyPivot.position.set(0, this.baseBodyHeight, 0);
    this.actorGroup.add(this.bodyPivot);

    const torsoGeo = trackGeo(createOwlTorsoGeometry());
    const torsoMesh = new THREE.Mesh(torsoGeo, plumageWarmMat);
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = true;
    this.bodyPivot.add(torsoMesh);
    addInkOutline(torsoMesh, torsoGeo, outlineMat, 1.075);

    const breastGeo = trackGeo(new THREE.SphereGeometry(0.155, 14, 12));
    breastGeo.scale(0.95, 1.28, 0.72);
    const breastMesh = new THREE.Mesh(breastGeo, bellyCreamMat);
    breastMesh.position.set(0, -0.01, 0.072);
    this.bodyPivot.add(breastMesh);

    // Decorative hand-painted mottled chevron speckles across the cream breast
    const speckGeo = trackGeo(new THREE.SphereGeometry(0.022, 7, 6));
    speckGeo.scale(1.35, 0.55, 0.45);
    const speckCoords: ReadonlyArray<[number, number, number]> = [
      [-0.068, 0.08, 0.162],
      [0.0, 0.095, 0.174],
      [0.068, 0.08, 0.162],
      [-0.085, 0.005, 0.165],
      [-0.028, -0.005, 0.180],
      [0.028, -0.005, 0.180],
      [0.085, 0.005, 0.165],
      [-0.056, -0.08, 0.162],
      [0.0, -0.09, 0.172],
      [0.056, -0.08, 0.162],
    ];
    for (const [sx, sy, sz] of speckCoords) {
      const speck = new THREE.Mesh(speckGeo, facialRimMat);
      speck.position.set(sx, sy, sz);
      this.bodyPivot.add(speck);
    }

    // 2. Round Expressive Owl Head, Heart-Shaped Facial Disc, Ear Tufts & Glowing Amber Eyes
    this.headPivot.position.set(0, 0.255, 0.015);
    this.bodyPivot.add(this.headPivot);

    const headGeo = trackGeo(new THREE.SphereGeometry(0.162, 16, 14));
    headGeo.scale(1.08, 0.94, 0.96);
    const headMesh = new THREE.Mesh(headGeo, plumageWarmMat);
    headMesh.castShadow = true;
    headMesh.receiveShadow = true;
    this.headPivot.add(headMesh);
    addInkOutline(headMesh, headGeo, outlineMat, 1.075);

    // Twin overlapping cream facial discs creating the iconic owl heart-face
    const discGeo = trackGeo(new THREE.SphereGeometry(0.092, 12, 10));
    discGeo.scale(1.02, 1.04, 0.36);
    const discRimGeo = trackGeo(new THREE.TorusGeometry(0.086, 0.011, 7, 16));

    for (const side of [-1, 1] as const) {
      const disc = new THREE.Mesh(discGeo, bellyCreamMat);
      disc.position.set(side * 0.066, 0.004, 0.132);
      disc.rotation.y = side * 0.18;
      this.headPivot.add(disc);

      const rim = new THREE.Mesh(discRimGeo, facialRimMat);
      rim.position.set(side * 0.066, 0.004, 0.148);
      rim.rotation.y = side * 0.18;
      this.headPivot.add(rim);
    }

    // Prominent golden-amber owl eyes (iris + dark pupil + crisp specular glint)
    const irisGeo = trackGeo(new THREE.SphereGeometry(0.044, 12, 10));
    irisGeo.scale(1.0, 1.0, 0.62);
    const pupilGeo = trackGeo(new THREE.SphereGeometry(0.025, 10, 8));
    pupilGeo.scale(1.0, 1.0, 0.55);
    const glintGeo = trackGeo(new THREE.SphereGeometry(0.009, 6, 6));
    const lidLineGeo = trackGeo(new THREE.BoxGeometry(0.072, 0.011, 0.016));

    const buildOwlEye = (group: THREE.Group, side: -1 | 1) => {
      group.position.set(side * 0.068, 0.016, 0.146);
      group.rotation.y = side * 0.18;

      const iris = new THREE.Mesh(irisGeo, this.eyeIrisMat);
      group.add(iris);

      const pupil = new THREE.Mesh(pupilGeo, pupilMat);
      pupil.position.set(0, 0, 0.020);
      group.add(pupil);

      const glint = new THREE.Mesh(glintGeo, glintMat);
      glint.position.set(side * 0.010, 0.012, 0.032);
      group.add(glint);

      this.headPivot.add(group);

      // Subtle closed-eyelid feather crease sitting right across the eye center
      const lid = new THREE.Mesh(lidLineGeo, eyelidMat);
      lid.position.set(side * 0.068, 0.015, 0.156);
      lid.rotation.y = side * 0.18;
      lid.rotation.z = -side * 0.08;
      this.headPivot.add(lid);
    };
    buildOwlEye(this.eyeLeftGroup, -1);
    buildOwlEye(this.eyeRightGroup, 1);

    // Curved hooked amber beak nestled between the facial discs
    const beakGeo = trackGeo(new THREE.ConeGeometry(0.030, 0.088, 7));
    beakGeo.rotateX(Math.PI * 0.68);
    const beakMesh = new THREE.Mesh(beakGeo, beakMat);
    beakMesh.position.set(0, -0.026, 0.172);
    this.headPivot.add(beakMesh);
    addInkOutline(beakMesh, beakGeo, outlineMat, 1.13);

    // Expressive feathered ear tufts (horned woodland owl silhouette!)
    const tuftGeo = trackGeo(new THREE.ConeGeometry(0.036, 0.135, 6));
    tuftGeo.scale(0.85, 1.0, 0.55);
    tuftGeo.translate(0, 0.062, 0);

    const buildTuft = (pivot: THREE.Group, side: -1 | 1) => {
      pivot.position.set(side * 0.115, 0.105, 0.025);
      pivot.rotation.set(0.08, side * 0.15, -side * 0.42);
      const mesh = new THREE.Mesh(tuftGeo, plumageDarkMat);
      mesh.castShadow = true;
      pivot.add(mesh);
      addInkOutline(mesh, tuftGeo, outlineMat, 1.11);
      this.headPivot.add(pivot);
    };
    buildTuft(this.earTuftLeftPivot, -1);
    buildTuft(this.earTuftRightPivot, 1);

    // 3. Broad Articulated Silent-Gliding Wings ('XZY' fold order matching StorybookSparrow)
    const wingCovertGeo = trackGeo(new THREE.SphereGeometry(0.125, 10, 8));
    wingCovertGeo.scale(1.35, 0.34, 0.92);

    const buildWing = (side: -1 | 1, pivot: THREE.Group) => {
      pivot.rotation.order = 'XZY';
      pivot.position.set(side * 0.168, 0.085, -0.01);
      this.bodyPivot.add(pivot);

      const bladeGeo = trackGeo(createOwlWingGeometry(side));
      const blade = new THREE.Mesh(bladeGeo, plumageDarkMat);
      blade.castShadow = true;
      pivot.add(blade);
      addInkOutline(blade, bladeGeo, outlineMat, 1.08);

      const covert = new THREE.Mesh(wingCovertGeo, plumageWarmMat);
      covert.position.set(side * 0.13, 0.022, 0.015);
      pivot.add(covert);
    };
    buildWing(-1, this.wingLeftPivot);
    buildWing(1, this.wingRightPivot);

    // 4. Broad Rounded Barred Owl Tail
    this.tailPivot.position.set(0, -0.14, -0.135);
    this.bodyPivot.add(this.tailPivot);
    const tailGeo = trackGeo(createOwlTailGeometry());
    const tailMesh = new THREE.Mesh(tailGeo, plumageDarkMat);
    tailMesh.castShadow = true;
    this.tailPivot.add(tailMesh);
    addInkOutline(tailMesh, tailGeo, outlineMat, 1.09);

    // 5. Feathered Legs & Curved Branch-Grasping Talons (3 front toes + 1 rear opposing hallux)
    this.legsPivot.position.set(0, -0.20, 0.01);
    this.bodyPivot.add(this.legsPivot);

    const drumstickGeo = trackGeo(new THREE.CylinderGeometry(0.036, 0.024, 0.11, 8));
    drumstickGeo.translate(0, -0.055, 0);
    const frontToeGeo = trackGeo(new THREE.CylinderGeometry(0.0095, 0.0055, 0.082, 5));
    frontToeGeo.rotateX(Math.PI / 2 + 0.38);
    frontToeGeo.translate(0, -0.014, 0.032);
    const rearToeGeo = trackGeo(new THREE.CylinderGeometry(0.009, 0.0055, 0.068, 5));
    rearToeGeo.rotateX(Math.PI / 2 - 0.42);
    rearToeGeo.translate(0, -0.012, -0.028);

    for (const side of [-1, 1] as const) {
      const leg = new THREE.Mesh(drumstickGeo, bellyCreamMat);
      leg.position.set(side * 0.068, 0, 0);
      this.legsPivot.add(leg);

      for (const ang of [-0.40, 0, 0.40]) {
        const toe = new THREE.Mesh(frontToeGeo, talonMat);
        toe.position.set(side * 0.068, -0.105, 0.010);
        toe.rotation.y = ang;
        this.legsPivot.add(toe);
      }
      const hallux = new THREE.Mesh(rearToeGeo, talonMat);
      hallux.position.set(side * 0.068, -0.105, -0.006);
      this.legsPivot.add(hallux);
    }

    // 6. Generous Invisible Click Proxy
    const hitGeo = trackGeo(new THREE.SphereGeometry(0.55, 8, 8));
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    this.ownedMaterials.push(hitMat);
    this.hitProxy = new THREE.Mesh(hitGeo, hitMat);
    this.hitProxy.position.set(0, 0.38, 0);
    this.hitProxy.userData = {
      interactType: 'owl',
      animalKind: 'owl',
      owlIndex,
    };
    this.actorGroup.add(this.hitProxy);
  }

  public update(
    state: OwlState,
    pose: OwlPoseAngles,
    groundY: number,
    dt: number,
  ): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.05);
    const altitude = Math.max(0, state.y - groundY);

    this.root.position.set(state.x, groundY, state.z);
    this.actorGroup.position.set(0, altitude, 0);

    _yawQuat.setFromAxisAngle(_up, state.yaw);
    if (!this.hasAlignedOnce) {
      this.currentQuat.copy(_yawQuat);
      this.hasAlignedOnce = true;
    } else {
      this.currentQuat.slerp(_yawQuat, 1 - Math.exp(-9.0 * safeDt));
    }
    this.actorGroup.quaternion.copy(this.currentQuat);

    // Body pitch, banking roll, puff & breathing bob
    this.bodyPivot.position.y = this.baseBodyHeight + pose.bodyBobY;
    this.bodyPivot.rotation.set(pose.bodyPitchX, 0, pose.bodyRollZ);
    this.bodyPivot.scale.set(pose.puffScale, 1.0, pose.puffScale);

    // Head swivel, tilt & ear tufts
    this.headPivot.rotation.set(pose.headPitchX, pose.headYawY, pose.headRollZ);
    this.earTuftLeftPivot.rotation.x = 0.08 + pose.earTuftPitchX;
    this.earTuftRightPivot.rotation.x = 0.08 + pose.earTuftPitchX;

    // Closing eyes vs luminous golden nocturnal eyes
    this.eyeLeftGroup.scale.set(1, pose.eyeScaleY, 1);
    this.eyeRightGroup.scale.set(1, pose.eyeScaleY, 1);
    const owlEyeOpen = pose.eyeScaleY > 0.25;
    if (this.eyeLeftGroup.children[2]) this.eyeLeftGroup.children[2].visible = owlEyeOpen;
    if (this.eyeRightGroup.children[2]) this.eyeRightGroup.children[2].visible = owlEyeOpen;
    this.eyeIrisMat.emissiveIntensity = pose.eyeGlow * 1.45;

    // Broad silent wings: fold sleekly against torso when perched, spread wide when gliding
    const spread = pose.wingSpread;
    const wingLen = 0.54 + spread * 0.56;
    this.wingLeftPivot.scale.set(wingLen, 1, 0.78 + spread * 0.24);
    this.wingRightPivot.scale.set(wingLen, 1, 0.78 + spread * 0.24);

    this.wingLeftPivot.rotation.set(
      0.16 * (1 - spread),
      -1.36 * (1 - spread) - pose.wingSweepY * spread,
      1.38 * (1 - spread) - pose.wingFlapZ * spread,
    );
    this.wingRightPivot.rotation.set(
      0.16 * (1 - spread),
      1.36 * (1 - spread) + pose.wingSweepY * spread,
      -1.38 * (1 - spread) + pose.wingFlapZ * spread,
    );

    this.tailPivot.rotation.x = pose.tailPitchX;
    this.legsPivot.rotation.x = pose.legTuck * 1.15;
    this.legsPivot.position.y = -0.20 + pose.legTuck * 0.06;

    // Altitude-aware ground shadow
    const shadowScale = Math.min(2.1, 1.0 + altitude * 0.10);
    const shadowAlpha = Math.max(0.05, 0.58 * Math.exp(-altitude * 0.18));
    this.contactShadow.position.set(0, 0.025, 0);
    this.contactShadow.scale.setScalar(shadowScale);
    this.contactShadowMat.opacity = shadowAlpha;
  }

  public dispose(): void {
    this.shadowTex.dispose();
    for (const g of this.ownedGeometries) g.dispose();
    for (const m of this.ownedMaterials) m.dispose();
  }
}

// ============================================================================
// 2. STORYBOOK WOODLAND HEDGEHOG (林间小刺猬)
// ============================================================================

/**
 * Hand-drawn watercolor + ink-outline Woodland Hedgehog (`林间小刺猬`):
 * - Daytime: curls into a cozy, compact spiky chestnut-and-cream quill ball sleeping in the grass.
 * - Nighttime: uncurls smoothly, twitches its little dark nose, and waddles on tiny pattering paws
 *   across the moonlit valley to sniff fallen apples and sip from the pond.
 */
export class StorybookHedgehog {
  public readonly root = new THREE.Group();
  public readonly hitProxy: THREE.Mesh;

  private readonly bodyTiltGroup = new THREE.Group();
  private readonly bodyPivot = new THREE.Group();
  private readonly quillShellGroup = new THREE.Group();
  private readonly headPivot = new THREE.Group();
  private readonly noseMesh: THREE.Mesh;
  private readonly eyeLeftMesh: THREE.Mesh;
  private readonly eyeRightMesh: THREE.Mesh;
  private readonly legFL: THREE.Group;
  private readonly legFR: THREE.Group;
  private readonly legBL: THREE.Group;
  private readonly legBR: THREE.Group;

  private readonly contactShadow: THREE.Mesh;
  private readonly shadowTex: THREE.CanvasTexture;
  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];

  private readonly baseBodyHeight = 0.21;
  private readonly baseNoseY = -0.012;
  private readonly currentQuat = new THREE.Quaternion();
  private hasAlignedOnce = false;

  constructor(textures: StorybookTexturePack, hedgehogIndex: number, scaleFactor = 1.0) {
    this.root.name = `storybook-hedgehog-${hedgehogIndex}`;
    const modelScale = 1.16 * scaleFactor;
    this.bodyTiltGroup.scale.setScalar(modelScale);
    this.root.add(this.bodyTiltGroup);

    const quillBaseMat = new THREE.MeshToonMaterial({
      color: 0x5c422f, // warm bark-chestnut carapace
      gradientMap: textures.toonGradient,
    });
    const quillSpineMat = new THREE.MeshToonMaterial({
      color: 0xffffff, // tinted per-instance between chestnut, hazel, and cream-tipped quills!
      gradientMap: textures.toonGradient,
    });
    const faceCreamMat = new THREE.MeshToonMaterial({
      color: 0xefd9bc, // soft warm oatmeal-cream snout, cheeks & belly
      gradientMap: textures.toonGradient,
    });
    const earPawMat = new THREE.MeshToonMaterial({
      color: 0x9b795e, // warm cocoa-taupe ears & tiny paws
      gradientMap: textures.toonGradient,
    });
    const noseMat = new THREE.MeshStandardMaterial({
      color: 0x1a1513,
      roughness: 0.16,
      metalness: 0.08,
    });
    const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const outlineMat = new THREE.MeshBasicMaterial({
      color: 0x1c251f,
      side: THREE.BackSide,
    });

    this.ownedMaterials.push(
      quillBaseMat,
      quillSpineMat,
      faceCreamMat,
      earPawMat,
      noseMat,
      glintMat,
      outlineMat,
    );

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.ownedGeometries.push(g);
      return g;
    };

    // Soft contact shadow disc
    this.shadowTex = createSoftShadowTexture(0.46);
    const shadowGeo = trackGeo(new THREE.CircleGeometry(0.38, 20));
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.shadowTex,
      transparent: true,
      opacity: 0.80,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.ownedMaterials.push(shadowMat);
    this.contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.contactShadow.position.y = 0.02;
    this.contactShadow.renderOrder = 2;
    this.bodyTiltGroup.add(this.contactShadow);

    // 1. Main Body Pivot + Spiky Chestnut & Cream Quill Carapace (morphs into round ball when curled!)
    this.bodyPivot.position.set(0, this.baseBodyHeight, 0);
    this.bodyTiltGroup.add(this.bodyPivot);

    this.bodyPivot.add(this.quillShellGroup);

    const shellGeo = trackGeo(new THREE.SphereGeometry(0.215, 16, 14));
    const shellMesh = new THREE.Mesh(shellGeo, quillBaseMat);
    shellMesh.castShadow = true;
    shellMesh.receiveShadow = true;
    this.quillShellGroup.add(shellMesh);
    addInkOutline(shellMesh, shellGeo, outlineMat, 1.07);

    // Soft cream underbelly cushion tucked beneath the quill mantle
    const bellyGeo = trackGeo(new THREE.SphereGeometry(0.165, 12, 10));
    bellyGeo.scale(0.92, 0.54, 1.06);
    const bellyMesh = new THREE.Mesh(bellyGeo, faceCreamMat);
    bellyMesh.position.set(0, -0.105, 0.03);
    this.quillShellGroup.add(bellyMesh);

    // Instanced layered storybook quills (58 banded chestnut/hazel/cream-tipped spines in 1 draw call!)
    const spineGeo = trackGeo(new THREE.ConeGeometry(0.026, 0.115, 5));
    spineGeo.translate(0, 0.052, 0);

    const quillPositions: Array<{
      pos: THREE.Vector3;
      dir: THREE.Vector3;
      scale: number;
      colorHex: number;
    }> = [];
    const palette = [0x4a3323, 0x6f5038, 0x8a6849, 0xd8c3a3, 0x573d2b];

    // Golden-angle hemisphere/dome distribution covering crown, flanks & rear (leaving front face opening)
    const totalSamples = 74;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < totalSamples; i++) {
      const yNorm = 1 - (i / (totalSamples - 1)) * 1.38; // from top (+1) down to lower flanks (-0.38)
      const rRing = Math.sqrt(Math.max(0, 1 - yNorm * yNorm));
      const theta = goldenAngle * i;
      const nx = Math.cos(theta) * rRing;
      const nz = Math.sin(theta) * rRing;
      // Leave clean opening around lower-front face (+Z, low Y) so snout peeks out cleanly when awake
      if (nz > 0.62 && yNorm < 0.42) continue;

      const surfacePos = new THREE.Vector3(nx * 0.195, yNorm * 0.195, nz * 0.195);
      // Quills sweep slightly backward (-Z) along the back like a real hedgehog
      const dir = new THREE.Vector3(nx * 0.85, yNorm * 0.85 + 0.12, nz * 0.65 - 0.52).normalize();
      quillPositions.push({
        pos: surfacePos,
        dir,
        scale: 0.86 + ((i * 37) % 10) * 0.034,
        colorHex: palette[i % palette.length],
      });
    }

    const quillInst = new THREE.InstancedMesh(spineGeo, quillSpineMat, quillPositions.length);
    quillInst.castShadow = true;
    const dummy = new THREE.Object3D();
    const qRot = new THREE.Quaternion();
    const col = new THREE.Color();
    for (let i = 0; i < quillPositions.length; i++) {
      const q = quillPositions[i];
      dummy.position.copy(q.pos);
      qRot.setFromUnitVectors(_up, q.dir);
      dummy.quaternion.copy(qRot);
      dummy.scale.setScalar(q.scale);
      dummy.updateMatrix();
      quillInst.setMatrixAt(i, dummy.matrix);
      col.setHex(q.colorHex);
      quillInst.setColorAt(i, col);
    }
    quillInst.instanceMatrix.needsUpdate = true;
    if (quillInst.instanceColor) quillInst.instanceColor.needsUpdate = true;
    this.quillShellGroup.add(quillInst);

    // 2. Cute Pointed Oatmeal-Cream Snout, Rounded Ears, Dark Bead Eyes & Button Nose
    this.headPivot.position.set(0, -0.025, 0.205);
    this.bodyPivot.add(this.headPivot);

    const headGeo = trackGeo(new THREE.ConeGeometry(0.132, 0.24, 12));
    headGeo.rotateX(Math.PI / 2);
    headGeo.scale(1.0, 0.86, 1.0);
    const headMesh = new THREE.Mesh(headGeo, faceCreamMat);
    headMesh.position.set(0, 0, 0.055);
    headMesh.castShadow = true;
    this.headPivot.add(headMesh);
    addInkOutline(headMesh, headGeo, outlineMat, 1.08);

    // Soft cheeks blending head seamlessly into the quill mantle
    const cheekGeo = trackGeo(new THREE.SphereGeometry(0.105, 10, 8));
    cheekGeo.scale(1.12, 0.85, 0.92);
    const cheekMesh = new THREE.Mesh(cheekGeo, faceCreamMat);
    cheekMesh.position.set(0, -0.01, -0.025);
    this.headPivot.add(cheekMesh);

    // Glossy little black button nose at the tip of the snout
    const noseGeo = trackGeo(new THREE.SphereGeometry(0.032, 10, 8));
    noseGeo.scale(1.08, 0.92, 0.92);
    this.noseMesh = new THREE.Mesh(noseGeo, noseMat);
    this.noseMesh.position.set(0, this.baseNoseY, 0.175);
    this.headPivot.add(this.noseMesh);

    // Bright glossy dark bead eyes + catchlight dots
    const eyeGeo = trackGeo(new THREE.SphereGeometry(0.028, 10, 8));
    const glintGeo = trackGeo(new THREE.SphereGeometry(0.009, 6, 6));

    this.eyeLeftMesh = new THREE.Mesh(eyeGeo, noseMat);
    this.eyeLeftMesh.position.set(0.082, 0.030, 0.048);
    const gL = new THREE.Mesh(glintGeo, glintMat);
    gL.position.set(0.008, 0.010, 0.021);
    this.eyeLeftMesh.add(gL);
    this.headPivot.add(this.eyeLeftMesh);

    this.eyeRightMesh = new THREE.Mesh(eyeGeo, noseMat);
    this.eyeRightMesh.position.set(-0.082, 0.030, 0.048);
    const gR = new THREE.Mesh(glintGeo, glintMat);
    gR.position.set(-0.008, 0.010, 0.021);
    this.eyeRightMesh.add(gR);
    this.headPivot.add(this.eyeRightMesh);

    // Small rounded hedgehog ears nestled at the front rim of the quills
    const earGeo = trackGeo(new THREE.SphereGeometry(0.044, 10, 8));
    earGeo.scale(0.82, 1.05, 0.42);
    for (const side of [-1, 1] as const) {
      const ear = new THREE.Mesh(earGeo, earPawMat);
      ear.position.set(side * 0.108, 0.072, -0.028);
      ear.rotation.set(0.12, side * 0.35, -side * 0.25);
      this.headPivot.add(ear);
      addInkOutline(ear, earGeo, outlineMat, 1.12);
    }

    // 3. Four Tiny Pattering Hedgehog Paws
    const legGeo = trackGeo(new THREE.CylinderGeometry(0.028, 0.024, 0.095, 7));
    legGeo.translate(0, -0.047, 0);
    const pawGeo = trackGeo(new THREE.SphereGeometry(0.030, 7, 6));
    pawGeo.scale(0.95, 0.56, 1.38);

    const buildPaw = (x: number, z: number): THREE.Group => {
      const pivot = new THREE.Group();
      pivot.position.set(x, -0.11, z);
      const leg = new THREE.Mesh(legGeo, earPawMat);
      leg.castShadow = true;
      pivot.add(leg);
      const paw = new THREE.Mesh(pawGeo, earPawMat);
      paw.position.set(0, -0.092, 0.014);
      pivot.add(paw);
      this.bodyPivot.add(pivot);
      return pivot;
    };

    this.legFL = buildPaw(0.095, 0.125);
    this.legFR = buildPaw(-0.095, 0.125);
    this.legBL = buildPaw(0.105, -0.115);
    this.legBR = buildPaw(-0.105, -0.115);

    // 4. Generous Invisible Click Proxy
    const hitGeo = trackGeo(new THREE.SphereGeometry(0.48, 8, 8));
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    this.ownedMaterials.push(hitMat);
    this.hitProxy = new THREE.Mesh(hitGeo, hitMat);
    this.hitProxy.position.set(0, 0.24, 0);
    this.hitProxy.userData = {
      interactType: 'hedgehog',
      animalKind: 'hedgehog',
      hedgehogIndex,
    };
    this.bodyTiltGroup.add(this.hitProxy);
  }

  public update(
    state: HedgehogState,
    pose: HedgehogPoseAngles,
    groundY: number,
    groundNormal: Vec3,
    dt: number,
  ): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.05);
    this.root.position.set(state.x, groundY, state.z);

    _normal.set(groundNormal.x * 0.55, groundNormal.y * 0.55 + 0.45, groundNormal.z * 0.55).normalize();
    _slopeQuat.setFromUnitVectors(_up, _normal);
    _yawQuat.setFromAxisAngle(_up, state.yaw);
    _targetQuat.multiplyQuaternions(_slopeQuat, _yawQuat);

    if (!this.hasAlignedOnce) {
      this.currentQuat.copy(_targetQuat);
      this.hasAlignedOnce = true;
    } else {
      this.currentQuat.slerp(_targetQuat, 1 - Math.exp(-9.5 * safeDt));
    }
    this.bodyTiltGroup.quaternion.copy(this.currentQuat);

    const curl = pose.curlBlend;
    const puff = pose.quillPuff;

    // Body height, adorable waddle roll & subtle sniff pitch
    this.bodyPivot.position.y = this.baseBodyHeight + pose.bodyBobY;
    this.bodyPivot.rotation.set(pose.bodyPitchX, 0, pose.bodyRollZ);

    // Morph quill carapace smoothly from elongated waddling oval -> round cozy spiky sleeping ball!
    const shellSX = 0.98 + curl * 0.14 + puff;
    const shellSY = 0.92 + curl * 0.18 + puff;
    const shellSZ = 1.22 - curl * 0.14 + puff * 0.6;
    this.quillShellGroup.scale.set(shellSX, shellSY, shellSZ);
    this.quillShellGroup.position.set(0, curl * 0.025, -0.025 + curl * 0.035);

    // Tuck snout & head cozily inside the curled quill ball when resting/defending
    this.headPivot.position.set(0, -0.025 - curl * 0.038, 0.205 - curl * 0.135);
    const headScale = 1.0 - curl * 0.24;
    this.headPivot.scale.setScalar(headScale);
    this.headPivot.rotation.set(pose.headPitchX, pose.headYawY, 0);
    this.noseMesh.position.y = this.baseNoseY + pose.noseTwitchY;

    this.eyeLeftMesh.scale.y = pose.eyeScaleY;
    this.eyeRightMesh.scale.y = pose.eyeScaleY;
    const hhEyeOpen = pose.eyeScaleY > 0.25;
    if (this.eyeLeftMesh.children[0]) this.eyeLeftMesh.children[0].visible = hhEyeOpen;
    if (this.eyeRightMesh.children[0]) this.eyeRightMesh.children[0].visible = hhEyeOpen;

    // Tiny pattering paws (retract cleanly beneath the belly when curled into a ball)
    const pawVisScale = Math.max(0.08, 1 - curl * 0.92);
    const swing = Math.sin(pose.legPhase) * 0.55 * pose.legAmp;
    this.legFL.scale.setScalar(pawVisScale);
    this.legFR.scale.setScalar(pawVisScale);
    this.legBL.scale.setScalar(pawVisScale);
    this.legBR.scale.setScalar(pawVisScale);

    this.legFL.rotation.x = swing;
    this.legBR.rotation.x = swing;
    this.legFR.rotation.x = -swing;
    this.legBL.rotation.x = -swing;

    // Contact shadow softens slightly wider when curled round
    this.contactShadow.scale.setScalar(1.0 + curl * 0.08);
  }

  public dispose(): void {
    this.shadowTex.dispose();
    for (const g of this.ownedGeometries) g.dispose();
    for (const m of this.ownedMaterials) m.dispose();
  }
}
