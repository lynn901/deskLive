import * as THREE from 'three';
import type { Vec3 } from './terrainMath';
import type {
  DeerPoseAngles,
  DeerState,
  RabbitCoatVariant,
  RabbitPoseAngles,
  RabbitState,
} from './woodlandAnimalsLogic';
import type { StorybookTexturePack } from './storybookTextures';

// Pre-allocated scratch helpers (zero per-frame heap allocation)
const _up = new THREE.Vector3(0, 1, 0);
const _normal = new THREE.Vector3(0, 1, 0);
const _slopeQuat = new THREE.Quaternion();
const _yawQuat = new THREE.Quaternion();
const _targetQuat = new THREE.Quaternion();

interface LegRig {
  upperPivot: THREE.Group;
  lowerPivot: THREE.Group;
}

function addInkOutline(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  outlineMat: THREE.MeshBasicMaterial,
  scaleFactor = 1.075,
): THREE.Mesh {
  const outline = new THREE.Mesh(geometry, outlineMat);
  outline.scale.setScalar(scaleFactor);
  outline.castShadow = false;
  outline.receiveShadow = false;
  parent.add(outline);
  return outline;
}

function createSoftContactShadowTexture(alphaCore = 0.46): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
    grad.addColorStop(0, `rgba(22, 34, 26, ${alphaCore})`);
    grad.addColorStop(0.55, `rgba(22, 34, 26, ${(alphaCore * 0.48).toFixed(2)})`);
    grad.addColorStop(1, 'rgba(22, 34, 26, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createLimbSegmentGeometry(
  length: number,
  topRadius: number,
  bottomRadius: number,
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(topRadius, bottomRadius, length, 8, 1);
  geo.translate(0, -length * 0.5, 0);
  return geo;
}

// ============================================================================
// 1. STORYBOOK SPOTTED FAWN / LITTLE DEER (小鹿)
// ============================================================================

function createDeerTorsoGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -0.56), // rounded rump
    new THREE.Vector2(0.19, -0.50),  // haunches
    new THREE.Vector2(0.245, -0.32), // pelvis
    new THREE.Vector2(0.215, -0.05), // slender deer barrel
    new THREE.Vector2(0.255, 0.22),  // deep chest / withers
    new THREE.Vector2(0.23, 0.42),   // shoulders
    new THREE.Vector2(0.145, 0.54),  // neck base
    new THREE.Vector2(0.001, 0.59),  // chest cap
  ];
  const geo = new THREE.LatheGeometry(pts, 18);
  geo.rotateX(Math.PI / 2);
  geo.scale(0.84, 1.08, 1.0);
  geo.computeVertexNormals();
  return geo;
}

function createDeerNeckGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -0.04),
    new THREE.Vector2(0.135, 0.02),
    new THREE.Vector2(0.118, 0.22),
    new THREE.Vector2(0.095, 0.46),
    new THREE.Vector2(0.082, 0.62),
    new THREE.Vector2(0.001, 0.67),
  ];
  const geo = new THREE.LatheGeometry(pts, 14);
  geo.scale(0.88, 1.0, 1.04);
  geo.computeVertexNormals();
  return geo;
}

function createDeerHeadGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -0.18), // back of skull
    new THREE.Vector2(0.132, -0.12),
    new THREE.Vector2(0.148, 0.02),  // brow & eyes
    new THREE.Vector2(0.112, 0.14),  // bridge of nose
    new THREE.Vector2(0.078, 0.26),  // delicate tapered deer snout
    new THREE.Vector2(0.052, 0.35),
    new THREE.Vector2(0.001, 0.38),
  ];
  const geo = new THREE.LatheGeometry(pts, 14);
  geo.rotateX(Math.PI / 2);
  geo.scale(0.92, 0.94, 1.0);
  geo.computeVertexNormals();
  return geo;
}

function createDeerLeafEarGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, 0.0),
    new THREE.Vector2(0.046, 0.05),
    new THREE.Vector2(0.082, 0.15),
    new THREE.Vector2(0.068, 0.25),
    new THREE.Vector2(0.032, 0.33),
    new THREE.Vector2(0.001, 0.37),
  ];
  const geo = new THREE.LatheGeometry(pts, 8);
  geo.scale(1.0, 1.0, 0.42);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Hand-drawn watercolor + fine-ink Little Spotted Sika Fawn (`小鹿`).
 */
export class StorybookDeer {
  public readonly root = new THREE.Group();
  public readonly hitProxy: THREE.Mesh;

  private readonly bodyTiltGroup = new THREE.Group();
  private readonly bodyPivot = new THREE.Group();
  private readonly neckPivot = new THREE.Group();
  private readonly headPivot = new THREE.Group();
  private readonly earLeftPivot = new THREE.Group();
  private readonly earRightPivot = new THREE.Group();
  private readonly eyeLeftMesh: THREE.Mesh;
  private readonly eyeRightMesh: THREE.Mesh;
  private readonly tailPivot = new THREE.Group();

  private readonly frontLeft: LegRig;
  private readonly frontRight: LegRig;
  private readonly backLeft: LegRig;
  private readonly backRight: LegRig;

  private readonly contactShadow: THREE.Mesh;
  private readonly shadowTex: THREE.CanvasTexture;
  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];

  private readonly baseBodyHeight = 0.80;
  private readonly currentQuat = new THREE.Quaternion();
  private hasAlignedOnce = false;

  constructor(textures: StorybookTexturePack) {
    this.root.name = 'storybook-little-deer';
    const modelScale = 1.18;
    this.bodyTiltGroup.scale.setScalar(modelScale);
    this.root.add(this.bodyTiltGroup);

    const coatWarmMat = new THREE.MeshToonMaterial({
      color: 0xc98444, // warm golden-chestnut sika fawn coat
      gradientMap: textures.toonGradient,
    });
    const coatLightMat = new THREE.MeshToonMaterial({
      color: 0xdca060, // sunlit honey-fawn head & neck
      gradientMap: textures.toonGradient,
    });
    const creamMat = new THREE.MeshToonMaterial({
      color: 0xf9f1de, // cream belly, throat, sika spots & tail underside
      gradientMap: textures.toonGradient,
    });
    const earInnerMat = new THREE.MeshToonMaterial({
      color: 0xf1ccba,
      gradientMap: textures.toonGradient,
    });
    const hoofMat = new THREE.MeshToonMaterial({
      color: 0x2b2320,
      gradientMap: textures.toonGradient,
    });
    const antlerMat = new THREE.MeshToonMaterial({
      color: 0x6c513c,
      gradientMap: textures.toonGradient,
    });
    const glossyEyeMat = new THREE.MeshStandardMaterial({
      color: 0x161414,
      roughness: 0.14,
      metalness: 0.08,
    });
    const highlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const outlineMat = new THREE.MeshBasicMaterial({
      color: 0x1c251f,
      side: THREE.BackSide,
    });

    this.ownedMaterials.push(
      coatWarmMat,
      coatLightMat,
      creamMat,
      earInnerMat,
      hoofMat,
      antlerMat,
      glossyEyeMat,
      highlightMat,
      outlineMat,
    );

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.ownedGeometries.push(g);
      return g;
    };

    // Contact shadow anchored flush beneath hooves
    this.shadowTex = createSoftContactShadowTexture(0.46);
    const shadowGeo = trackGeo(new THREE.CircleGeometry(0.76, 24));
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.shadowTex,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.ownedMaterials.push(shadowMat);
    this.contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.contactShadow.position.y = 0.025;
    this.contactShadow.renderOrder = 2;
    this.bodyTiltGroup.add(this.contactShadow);

    // 1. Torso, Cream Underbelly, White Rump Patch & Iconic Sika Fawn Spots
    this.bodyPivot.position.set(0, this.baseBodyHeight, 0);
    this.bodyTiltGroup.add(this.bodyPivot);

    const torsoGeo = trackGeo(createDeerTorsoGeometry());
    const torsoMesh = new THREE.Mesh(torsoGeo, coatWarmMat);
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = true;
    this.bodyPivot.add(torsoMesh);
    addInkOutline(torsoMesh, torsoGeo, outlineMat, 1.065);

    const bellyGeo = trackGeo(new THREE.SphereGeometry(0.18, 10, 8));
    bellyGeo.scale(0.84, 0.54, 2.35);
    const bellyMesh = new THREE.Mesh(bellyGeo, creamMat);
    bellyMesh.position.set(0, -0.145, 0.02);
    this.bodyPivot.add(bellyMesh);

    const rumpGeo = trackGeo(new THREE.SphereGeometry(0.155, 8, 8));
    rumpGeo.scale(0.95, 1.05, 0.65);
    const rumpMesh = new THREE.Mesh(rumpGeo, creamMat);
    rumpMesh.position.set(0, 0.02, -0.49);
    this.bodyPivot.add(rumpMesh);

    // Hand-placed ivory sika spots nestled gently along upper back & flanks
    const spotGeo = trackGeo(new THREE.SphereGeometry(0.044, 7, 6));
    spotGeo.scale(1.0, 0.45, 1.18);
    const spotCoords: ReadonlyArray<[number, number, number, number]> = [
      [0.145, 0.17, 0.14, 0.95],
      [-0.145, 0.17, 0.12, 0.95],
      [0.178, 0.11, -0.02, 1.05],
      [-0.178, 0.11, -0.04, 1.05],
      [0.132, 0.185, -0.16, 0.92],
      [-0.132, 0.185, -0.18, 0.92],
      [0.182, 0.10, -0.26, 0.98],
      [-0.182, 0.10, -0.28, 0.98],
      [0.125, 0.17, -0.37, 0.85],
      [-0.125, 0.17, -0.39, 0.85],
      [0.105, 0.21, 0.02, 0.78],
      [-0.105, 0.21, 0.0, 0.78],
    ];
    for (const [sx, sy, sz, sc] of spotCoords) {
      const spot = new THREE.Mesh(spotGeo, creamMat);
      spot.position.set(sx, sy, sz);
      spot.scale.setScalar(sc);
      spot.rotation.z = sx > 0 ? -0.62 : 0.62;
      this.bodyPivot.add(spot);
    }

    // 2. Long Slender Arched Neck, Expressive Head, Leaf Ears & Young Velvety Antlers
    this.neckPivot.position.set(0, 0.12, 0.43);
    this.bodyPivot.add(this.neckPivot);

    const neckGeo = trackGeo(createDeerNeckGeometry());
    const neckMesh = new THREE.Mesh(neckGeo, coatLightMat);
    neckMesh.rotation.x = 0.22;
    neckMesh.castShadow = true;
    this.neckPivot.add(neckMesh);
    addInkOutline(neckMesh, neckGeo, outlineMat, 1.075);

    // Cream throat stripe running down front of neck
    const throatGeo = trackGeo(new THREE.SphereGeometry(0.085, 8, 6));
    throatGeo.scale(0.86, 2.55, 0.65);
    const throatMesh = new THREE.Mesh(throatGeo, creamMat);
    throatMesh.position.set(0, 0.24, 0.125);
    throatMesh.rotation.x = 0.22;
    this.neckPivot.add(throatMesh);

    this.headPivot.position.set(0, 0.59, 0.14);
    this.neckPivot.add(this.headPivot);

    const headGeo = trackGeo(createDeerHeadGeometry());
    const headMesh = new THREE.Mesh(headGeo, coatLightMat);
    headMesh.castShadow = true;
    headMesh.receiveShadow = true;
    this.headPivot.add(headMesh);
    addInkOutline(headMesh, headGeo, outlineMat, 1.075);

    // Pale cream chin & nose bridge highlight
    const chinGeo = trackGeo(new THREE.SphereGeometry(0.068, 8, 6));
    chinGeo.scale(0.92, 0.48, 1.95);
    const chinMesh = new THREE.Mesh(chinGeo, creamMat);
    chinMesh.position.set(0, -0.068, 0.20);
    this.headPivot.add(chinMesh);

    const noseGeo = trackGeo(new THREE.SphereGeometry(0.040, 10, 8));
    noseGeo.scale(1.08, 0.84, 0.88);
    const noseMesh = new THREE.Mesh(noseGeo, glossyEyeMat);
    noseMesh.position.set(0, -0.015, 0.375);
    this.headPivot.add(noseMesh);

    // Soulful dark deer eyes nestled softly into the brow with crisp white catchlights
    const eyeGeo = trackGeo(new THREE.SphereGeometry(0.039, 12, 10));
    eyeGeo.scale(0.76, 1.0, 0.94);
    const catchGeo = trackGeo(new THREE.SphereGeometry(0.013, 8, 6));

    this.eyeLeftMesh = new THREE.Mesh(eyeGeo, glossyEyeMat);
    this.eyeLeftMesh.position.set(0.098, 0.032, 0.105);
    this.headPivot.add(this.eyeLeftMesh);
    const catchL = new THREE.Mesh(catchGeo, highlightMat);
    catchL.position.set(0.012, 0.014, 0.028);
    this.eyeLeftMesh.add(catchL);

    this.eyeRightMesh = new THREE.Mesh(eyeGeo, glossyEyeMat);
    this.eyeRightMesh.position.set(-0.098, 0.032, 0.105);
    this.headPivot.add(this.eyeRightMesh);
    const catchR = new THREE.Mesh(catchGeo, highlightMat);
    catchR.position.set(-0.012, 0.014, 0.028);
    this.eyeRightMesh.add(catchR);

    // Delicate young fawn forked velvet antlers (iconic storybook deer silhouette!)
    const antlerStemGeo = trackGeo(new THREE.CylinderGeometry(0.012, 0.020, 0.26, 6));
    antlerStemGeo.translate(0, 0.13, 0);
    const antlerTineGeo = trackGeo(new THREE.CylinderGeometry(0.008, 0.014, 0.13, 5));
    antlerTineGeo.translate(0, 0.065, 0);

    for (const side of [1, -1] as const) {
      const antlerGroup = new THREE.Group();
      antlerGroup.position.set(side * 0.058, 0.115, -0.035);
      antlerGroup.rotation.set(-0.22, 0, -side * 0.24);
      const stem = new THREE.Mesh(antlerStemGeo, antlerMat);
      stem.castShadow = true;
      antlerGroup.add(stem);
      addInkOutline(stem, antlerStemGeo, outlineMat, 1.18);

      const tine = new THREE.Mesh(antlerTineGeo, antlerMat);
      tine.position.set(0, 0.13, 0.008);
      tine.rotation.set(0.55, 0, -side * 0.22);
      antlerGroup.add(tine);
      addInkOutline(tine, antlerTineGeo, outlineMat, 1.20);
      this.headPivot.add(antlerGroup);
    }

    // Large expressive leaf-shaped deer ears
    const earOuterGeo = trackGeo(createDeerLeafEarGeometry());
    const earInnerGeo = trackGeo(createDeerLeafEarGeometry());
    earInnerGeo.scale(0.68, 0.78, 0.45);
    earInnerGeo.translate(0, 0.035, 0.022);

    const buildDeerEar = (pivot: THREE.Group, side: 1 | -1) => {
      pivot.position.set(side * 0.105, 0.088, -0.095);
      const outer = new THREE.Mesh(earOuterGeo, coatLightMat);
      outer.castShadow = true;
      pivot.add(outer);
      addInkOutline(outer, earOuterGeo, outlineMat, 1.09);

      const inner = new THREE.Mesh(earInnerGeo, earInnerMat);
      pivot.add(inner);
      this.headPivot.add(pivot);
    };
    buildDeerEar(this.earLeftPivot, 1);
    buildDeerEar(this.earRightPivot, -1);

    // 3. Four Long Nimble 2-Segment Deer Legs with Dark Hooves
    const frontUpperGeo = trackGeo(createLimbSegmentGeometry(0.36, 0.064, 0.044));
    const frontLowerGeo = trackGeo(createLimbSegmentGeometry(0.38, 0.038, 0.028));
    const backUpperGeo = trackGeo(createLimbSegmentGeometry(0.38, 0.088, 0.050));
    const backLowerGeo = trackGeo(createLimbSegmentGeometry(0.38, 0.040, 0.028));
    const hoofGeo = trackGeo(new THREE.CylinderGeometry(0.029, 0.036, 0.068, 7));

    const buildDeerLeg = (x: number, y: number, z: number, isBack: boolean): LegRig => {
      const upperPivot = new THREE.Group();
      upperPivot.position.set(x, y, z);
      this.bodyPivot.add(upperPivot);

      const uGeo = isBack ? backUpperGeo : frontUpperGeo;
      const uLen = isBack ? 0.38 : 0.36;
      const upperMesh = new THREE.Mesh(uGeo, coatWarmMat);
      upperMesh.castShadow = true;
      upperPivot.add(upperMesh);
      addInkOutline(upperMesh, uGeo, outlineMat, 1.12);

      const lowerPivot = new THREE.Group();
      lowerPivot.position.set(0, -uLen + 0.02, 0);
      upperPivot.add(lowerPivot);

      const lGeo = isBack ? backLowerGeo : frontLowerGeo;
      const lowerMesh = new THREE.Mesh(lGeo, coatLightMat);
      lowerMesh.castShadow = true;
      lowerPivot.add(lowerMesh);
      addInkOutline(lowerMesh, lGeo, outlineMat, 1.13);

      const hoofMesh = new THREE.Mesh(hoofGeo, hoofMat);
      hoofMesh.position.set(0, -0.37, 0.008);
      lowerPivot.add(hoofMesh);

      return { upperPivot, lowerPivot };
    };

    this.frontLeft = buildDeerLeg(0.115, -0.09, 0.35, false);
    this.frontRight = buildDeerLeg(-0.115, -0.09, 0.35, false);
    this.backLeft = buildDeerLeg(0.125, -0.07, -0.36, true);
    this.backRight = buildDeerLeg(-0.125, -0.07, -0.36, true);

    // 4. Short Fluffy White-Flag Bobtail
    this.tailPivot.position.set(0, 0.11, -0.52);
    this.bodyPivot.add(this.tailPivot);

    const tailOuterGeo = trackGeo(new THREE.ConeGeometry(0.076, 0.24, 7));
    tailOuterGeo.rotateX(-Math.PI * 0.72);
    tailOuterGeo.translate(0, -0.06, -0.09);
    const tailOuter = new THREE.Mesh(tailOuterGeo, coatWarmMat);
    tailOuter.castShadow = true;
    this.tailPivot.add(tailOuter);
    addInkOutline(tailOuter, tailOuterGeo, outlineMat, 1.09);

    const tailUnderGeo = trackGeo(new THREE.SphereGeometry(0.068, 7, 6));
    tailUnderGeo.scale(0.95, 1.25, 0.85);
    const tailUnder = new THREE.Mesh(tailUnderGeo, creamMat);
    tailUnder.position.set(0, -0.06, -0.065);
    this.tailPivot.add(tailUnder);

    // 5. Dedicated Invisible Raycast Hit Proxy
    const proxyGeo = trackGeo(new THREE.SphereGeometry(0.96, 8, 8));
    const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
    this.ownedMaterials.push(proxyMat);
    this.hitProxy = new THREE.Mesh(proxyGeo, proxyMat);
    this.hitProxy.position.set(0, 0.92, 0.08);
    this.hitProxy.userData = { animalKind: 'deer' };
    this.bodyTiltGroup.add(this.hitProxy);
  }

  public update(
    state: DeerState,
    pose: DeerPoseAngles,
    groundY: number,
    groundNormal: Vec3,
    dt: number,
  ): void {
    this.root.position.set(state.x, groundY, state.z);

    _normal.set(groundNormal.x * 0.6, groundNormal.y * 0.6 + 0.4, groundNormal.z * 0.6).normalize();
    _slopeQuat.setFromUnitVectors(_up, _normal);
    _yawQuat.setFromAxisAngle(_up, state.yaw);
    _targetQuat.multiplyQuaternions(_slopeQuat, _yawQuat);

    if (!this.hasAlignedOnce) {
      this.currentQuat.copy(_targetQuat);
      this.hasAlignedOnce = true;
    } else {
      const alpha = 1 - Math.exp(-8.5 * Math.min(dt, 0.05));
      this.currentQuat.slerp(_targetQuat, alpha);
    }
    this.bodyTiltGroup.quaternion.copy(this.currentQuat);

    const leapAtten = Math.max(0.42, 1 - state.leapOffset * 0.62);
    this.contactShadow.scale.setScalar(leapAtten);
    (this.contactShadow.material as THREE.MeshBasicMaterial).opacity = 0.82 * leapAtten;

    this.bodyPivot.position.y = this.baseBodyHeight + pose.bodyBobY;
    this.bodyPivot.rotation.set(pose.bodyPitchX, 0, pose.bodyRollZ);

    this.neckPivot.rotation.set(pose.neckPitchX, pose.neckYawY, 0);
    this.headPivot.rotation.set(pose.headPitchX, pose.headYawY, pose.headRollZ);

    this.earLeftPivot.rotation.set(-0.18 + pose.earLeftPitchX, 0.25, -pose.earLeftRollZ);
    this.earRightPivot.rotation.set(-0.18 + pose.earRightPitchX, -0.25, -pose.earRightRollZ);

    this.eyeLeftMesh.scale.y = pose.eyeScaleY;
    this.eyeRightMesh.scale.y = pose.eyeScaleY;
    const deerEyeOpen = pose.eyeScaleY > 0.25;
    if (this.eyeLeftMesh.children[0]) this.eyeLeftMesh.children[0].visible = deerEyeOpen;
    if (this.eyeRightMesh.children[0]) this.eyeRightMesh.children[0].visible = deerEyeOpen;

    this.frontLeft.upperPivot.rotation.x = pose.frontLeftUpperX;
    this.frontLeft.lowerPivot.rotation.x = pose.frontLeftLowerX;
    this.frontRight.upperPivot.rotation.x = pose.frontRightUpperX;
    this.frontRight.lowerPivot.rotation.x = pose.frontRightLowerX;
    this.backLeft.upperPivot.rotation.x = pose.backLeftUpperX;
    this.backLeft.lowerPivot.rotation.x = pose.backLeftLowerX;
    this.backRight.upperPivot.rotation.x = pose.backRightUpperX;
    this.backRight.lowerPivot.rotation.x = pose.backRightLowerX;

    this.tailPivot.rotation.set(pose.tailPitchX, pose.tailYawY, 0);
  }

  public dispose(): void {
    for (const g of this.ownedGeometries) g.dispose();
    for (const m of this.ownedMaterials) m.dispose();
    this.shadowTex.dispose();
  }
}

// ============================================================================
// 2. STORYBOOK FLUFFY MEADOW RABBIT (兔子)
// ============================================================================

function createRabbitBodyGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -0.34), // plump round rear
    new THREE.Vector2(0.18, -0.29),  // cozy haunches
    new THREE.Vector2(0.245, -0.14), // widest pear-shaped belly
    new THREE.Vector2(0.228, 0.06),
    new THREE.Vector2(0.182, 0.22),  // soft shoulders
    new THREE.Vector2(0.115, 0.31),
    new THREE.Vector2(0.001, 0.34),
  ];
  const geo = new THREE.LatheGeometry(pts, 18);
  geo.rotateX(Math.PI / 2);
  geo.scale(0.98, 1.02, 1.0);
  geo.computeVertexNormals();
  return geo;
}

function createRabbitEarGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, 0.0),
    new THREE.Vector2(0.044, 0.06),
    new THREE.Vector2(0.064, 0.22),
    new THREE.Vector2(0.056, 0.38),
    new THREE.Vector2(0.032, 0.48),
    new THREE.Vector2(0.001, 0.52),
  ];
  const geo = new THREE.LatheGeometry(pts, 10);
  geo.scale(1.0, 1.0, 0.46);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Hand-drawn watercolor + fine-ink Fluffy Meadow Rabbit (`兔子`).
 */
export class StorybookRabbit {
  public readonly root = new THREE.Group();
  public readonly hitProxy: THREE.Mesh;

  private readonly bodyTiltGroup = new THREE.Group();
  private readonly bodyPivot = new THREE.Group();
  private readonly headPivot = new THREE.Group();
  private readonly noseMesh: THREE.Mesh;
  private readonly earLeftPivot = new THREE.Group();
  private readonly earRightPivot = new THREE.Group();
  private readonly eyeLeftMesh: THREE.Mesh;
  private readonly eyeRightMesh: THREE.Mesh;
  private readonly frontLegsPivot = new THREE.Group();
  private readonly backLegsPivot = new THREE.Group();
  private readonly tailPivot = new THREE.Group();

  private readonly contactShadow: THREE.Mesh;
  private readonly shadowTex: THREE.CanvasTexture;
  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];

  private readonly baseBodyHeight = 0.29;
  private readonly baseNoseY = -0.025;
  private readonly currentQuat = new THREE.Quaternion();
  private hasAlignedOnce = false;

  constructor(textures: StorybookTexturePack, variant: RabbitCoatVariant, rabbitIndex: number) {
    this.root.name = `storybook-rabbit-${rabbitIndex}`;
    const modelScale = variant === 'white' ? 0.96 : 0.90;
    this.bodyTiltGroup.scale.setScalar(modelScale);
    this.root.add(this.bodyTiltGroup);

    const coatColor = variant === 'white' ? 0xfaf6eb : 0xdcb486;
    const headColor = variant === 'white' ? 0xfffcf4 : 0xe6c297;
    const creamColor = 0xfefaf0;
    const pinkInnerColor = variant === 'white' ? 0xf3beb5 : 0xeeb2a4;
    const noseColor = variant === 'white' ? 0xee9a94 : 0xd88880;

    const coatMat = new THREE.MeshToonMaterial({
      color: coatColor,
      gradientMap: textures.toonGradient,
    });
    const headMat = new THREE.MeshToonMaterial({
      color: headColor,
      gradientMap: textures.toonGradient,
    });
    const creamMat = new THREE.MeshToonMaterial({
      color: creamColor,
      gradientMap: textures.toonGradient,
    });
    const earInnerMat = new THREE.MeshToonMaterial({
      color: pinkInnerColor,
      gradientMap: textures.toonGradient,
    });
    const noseMat = new THREE.MeshToonMaterial({
      color: noseColor,
      gradientMap: textures.toonGradient,
    });
    const glossyEyeMat = new THREE.MeshStandardMaterial({
      color: 0x1a1616,
      roughness: 0.12,
      metalness: 0.08,
    });
    const highlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const outlineMat = new THREE.MeshBasicMaterial({
      color: 0x1c251f,
      side: THREE.BackSide,
    });

    this.ownedMaterials.push(
      coatMat,
      headMat,
      creamMat,
      earInnerMat,
      noseMat,
      glossyEyeMat,
      highlightMat,
      outlineMat,
    );

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.ownedGeometries.push(g);
      return g;
    };

    // Soft contact shadow disc
    this.shadowTex = createSoftContactShadowTexture(0.42);
    const shadowGeo = trackGeo(new THREE.CircleGeometry(0.46, 20));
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

    // 1. Plump Cozy Pear-Shaped Torso + Fluffy Chest Puff
    this.bodyPivot.position.set(0, this.baseBodyHeight, 0);
    this.bodyTiltGroup.add(this.bodyPivot);

    const bodyGeo = trackGeo(createRabbitBodyGeometry());
    const bodyMesh = new THREE.Mesh(bodyGeo, coatMat);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    this.bodyPivot.add(bodyMesh);
    addInkOutline(bodyMesh, bodyGeo, outlineMat, 1.075);

    const chestGeo = trackGeo(new THREE.SphereGeometry(0.165, 16, 12));
    chestGeo.scale(1.02, 0.92, 0.85);
    const chestMesh = new THREE.Mesh(chestGeo, creamMat);
    chestMesh.position.set(0, -0.02, 0.21);
    this.bodyPivot.add(chestMesh);

    // 2. Round Expressive Bunny Head, Chubby Cheeks, Twitching Pink Nose & Tall Long Ears
    this.headPivot.position.set(0, 0.16, 0.25);
    this.bodyPivot.add(this.headPivot);

    const headGeo = trackGeo(new THREE.SphereGeometry(0.19, 16, 12));
    headGeo.scale(0.96, 0.92, 1.12);
    const headMesh = new THREE.Mesh(headGeo, headMat);
    headMesh.castShadow = true;
    headMesh.receiveShadow = true;
    this.headPivot.add(headMesh);
    addInkOutline(headMesh, headGeo, outlineMat, 1.075);

    const cheekGeo = trackGeo(new THREE.SphereGeometry(0.095, 8, 6));
    const leftCheek = new THREE.Mesh(cheekGeo, creamMat);
    leftCheek.position.set(0.105, -0.055, 0.095);
    this.headPivot.add(leftCheek);
    const rightCheek = new THREE.Mesh(cheekGeo, creamMat);
    rightCheek.position.set(-0.105, -0.055, 0.095);
    this.headPivot.add(rightCheek);

    const noseGeo = trackGeo(new THREE.SphereGeometry(0.034, 8, 6));
    noseGeo.scale(1.18, 0.85, 0.85);
    this.noseMesh = new THREE.Mesh(noseGeo, noseMat);
    this.noseMesh.position.set(0, this.baseNoseY, 0.212);
    this.headPivot.add(this.noseMesh);

    const eyeGeo = trackGeo(new THREE.SphereGeometry(0.038, 10, 8));
    const catchGeo = trackGeo(new THREE.SphereGeometry(0.013, 6, 6));

    this.eyeLeftMesh = new THREE.Mesh(eyeGeo, glossyEyeMat);
    this.eyeLeftMesh.position.set(0.125, 0.036, 0.125);
    this.headPivot.add(this.eyeLeftMesh);
    const catchL = new THREE.Mesh(catchGeo, highlightMat);
    catchL.position.set(0.014, 0.014, 0.028);
    this.eyeLeftMesh.add(catchL);

    this.eyeRightMesh = new THREE.Mesh(eyeGeo, glossyEyeMat);
    this.eyeRightMesh.position.set(-0.125, 0.036, 0.125);
    this.headPivot.add(this.eyeRightMesh);
    const catchR = new THREE.Mesh(catchGeo, highlightMat);
    catchR.position.set(-0.014, 0.014, 0.028);
    this.eyeRightMesh.add(catchR);

    // Signature tall long bunny ears
    const earOuterGeo = trackGeo(createRabbitEarGeometry());
    const earInnerGeo = trackGeo(createRabbitEarGeometry());
    earInnerGeo.scale(0.62, 0.80, 0.42);
    earInnerGeo.translate(0, 0.04, 0.022);

    const buildRabbitEar = (pivot: THREE.Group, side: 1 | -1) => {
      pivot.position.set(side * 0.072, 0.135, -0.03);
      const outer = new THREE.Mesh(earOuterGeo, headMat);
      outer.castShadow = true;
      pivot.add(outer);
      addInkOutline(outer, earOuterGeo, outlineMat, 1.09);

      const inner = new THREE.Mesh(earInnerGeo, earInnerMat);
      pivot.add(inner);
      this.headPivot.add(pivot);
    };
    buildRabbitEar(this.earLeftPivot, 1);
    buildRabbitEar(this.earRightPivot, -1);

    // 3. Dainty Front Paws & Muscular Tucked Hind Haunches + Long Hopping Feet
    this.frontLegsPivot.position.set(0, -0.10, 0.19);
    this.bodyPivot.add(this.frontLegsPivot);

    const frontLegGeo = trackGeo(createLimbSegmentGeometry(0.17, 0.048, 0.038));
    const frontPawGeo = trackGeo(new THREE.SphereGeometry(0.044, 7, 6));
    frontPawGeo.scale(0.95, 0.62, 1.38);

    for (const side of [1, -1] as const) {
      const leg = new THREE.Mesh(frontLegGeo, creamMat);
      leg.position.set(side * 0.092, 0, 0);
      leg.castShadow = true;
      this.frontLegsPivot.add(leg);
      addInkOutline(leg, frontLegGeo, outlineMat, 1.13);

      const paw = new THREE.Mesh(frontPawGeo, creamMat);
      paw.position.set(side * 0.092, -0.165, 0.032);
      this.frontLegsPivot.add(paw);
    }

    this.backLegsPivot.position.set(0, -0.06, -0.14);
    this.bodyPivot.add(this.backLegsPivot);

    const haunchGeo = trackGeo(new THREE.SphereGeometry(0.145, 9, 8));
    haunchGeo.scale(0.74, 1.05, 1.18);
    const hindFootGeo = trackGeo(new THREE.SphereGeometry(0.056, 8, 6));
    hindFootGeo.scale(0.85, 0.55, 2.25);

    for (const side of [1, -1] as const) {
      const haunch = new THREE.Mesh(haunchGeo, coatMat);
      haunch.position.set(side * 0.145, -0.04, -0.02);
      haunch.castShadow = true;
      this.backLegsPivot.add(haunch);
      addInkOutline(haunch, haunchGeo, outlineMat, 1.09);

      const foot = new THREE.Mesh(hindFootGeo, creamMat);
      foot.position.set(side * 0.145, -0.185, 0.075);
      foot.castShadow = true;
      this.backLegsPivot.add(foot);
      addInkOutline(foot, hindFootGeo, outlineMat, 1.11);
    }

    // 4. Big Plump Fluffy White Cotton-Ball Tail!
    this.tailPivot.position.set(0, 0.01, -0.32);
    this.bodyPivot.add(this.tailPivot);

    const tailGeo = trackGeo(new THREE.SphereGeometry(0.115, 10, 8));
    tailGeo.scale(1.04, 1.08, 1.02);
    const tailMesh = new THREE.Mesh(tailGeo, creamMat);
    tailMesh.position.set(0, 0.02, -0.045);
    tailMesh.castShadow = true;
    this.tailPivot.add(tailMesh);
    addInkOutline(tailMesh, tailGeo, outlineMat, 1.09);

    // 5. Dedicated Invisible Raycast Hit Proxy
    const proxyGeo = trackGeo(new THREE.SphereGeometry(0.62, 8, 8));
    const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
    this.ownedMaterials.push(proxyMat);
    this.hitProxy = new THREE.Mesh(proxyGeo, proxyMat);
    this.hitProxy.position.set(0, 0.42, 0.02);
    this.hitProxy.userData = { animalKind: 'rabbit', rabbitIndex };
    this.bodyTiltGroup.add(this.hitProxy);
  }

  public update(
    state: RabbitState,
    pose: RabbitPoseAngles,
    groundY: number,
    groundNormal: Vec3,
    dt: number,
  ): void {
    this.root.position.set(state.x, groundY, state.z);

    _normal.set(groundNormal.x * 0.55, groundNormal.y * 0.55 + 0.45, groundNormal.z * 0.55).normalize();
    _slopeQuat.setFromUnitVectors(_up, _normal);
    _yawQuat.setFromAxisAngle(_up, state.yaw);
    _targetQuat.multiplyQuaternions(_slopeQuat, _yawQuat);

    if (!this.hasAlignedOnce) {
      this.currentQuat.copy(_targetQuat);
      this.hasAlignedOnce = true;
    } else {
      const alpha = 1 - Math.exp(-10.5 * Math.min(dt, 0.05));
      this.currentQuat.slerp(_targetQuat, alpha);
    }
    this.bodyTiltGroup.quaternion.copy(this.currentQuat);

    const hopAtten = Math.max(0.45, 1 - state.hopOffset * 0.9);
    this.contactShadow.scale.setScalar(hopAtten);
    (this.contactShadow.material as THREE.MeshBasicMaterial).opacity = 0.78 * hopAtten;

    this.bodyPivot.position.y = this.baseBodyHeight + pose.bodyBobY;
    this.bodyPivot.rotation.set(pose.bodyPitchX, 0, 0);

    this.headPivot.rotation.set(pose.headPitchX, pose.headYawY, pose.headRollZ);
    this.noseMesh.position.y = this.baseNoseY + pose.noseTwitchY;

    this.earLeftPivot.rotation.set(pose.earLeftPitchX, 0.14, -pose.earLeftRollZ);
    this.earRightPivot.rotation.set(pose.earRightPitchX, -0.14, -pose.earRightRollZ);

    this.eyeLeftMesh.scale.y = pose.eyeScaleY;
    this.eyeRightMesh.scale.y = pose.eyeScaleY;
    const rabbitEyeOpen = pose.eyeScaleY > 0.25;
    if (this.eyeLeftMesh.children[0]) this.eyeLeftMesh.children[0].visible = rabbitEyeOpen;
    if (this.eyeRightMesh.children[0]) this.eyeRightMesh.children[0].visible = rabbitEyeOpen;

    this.frontLegsPivot.rotation.x = pose.frontLegX;
    this.backLegsPivot.rotation.x = pose.backLegX;
    this.tailPivot.rotation.x = pose.tailBobX;
  }

  public dispose(): void {
    for (const g of this.ownedGeometries) g.dispose();
    for (const m of this.ownedMaterials) m.dispose();
    this.shadowTex.dispose();
  }
}
