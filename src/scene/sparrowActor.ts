import * as THREE from 'three';
import type { Vec3 } from './terrainMath';
import type { SparrowPoseAngles, SparrowState } from './sparrowLogic';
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
  scaleFactor = 1.09,
): THREE.Mesh {
  const outline = new THREE.Mesh(geometry, outlineMat);
  outline.scale.setScalar(scaleFactor);
  outline.castShadow = false;
  outline.receiveShadow = false;
  parent.add(outline);
  return outline;
}

function createSoftShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(48, 48, 6, 48, 48, 44);
    grad.addColorStop(0, 'rgba(22, 34, 26, 0.44)');
    grad.addColorStop(0.55, 'rgba(22, 34, 26, 0.20)');
    grad.addColorStop(1, 'rgba(22, 34, 26, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 96, 96);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSparrowTorsoGeometry(): THREE.BufferGeometry {
  // Plump teardrop songbird silhouette oriented along +Z (tail at -Z, puffed chest at +Z)
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -0.175), // tail root
    new THREE.Vector2(0.055, -0.145),
    new THREE.Vector2(0.105, -0.075),
    new THREE.Vector2(0.128, 0.015), // round puffed sparrow belly
    new THREE.Vector2(0.118, 0.095), // chest
    new THREE.Vector2(0.082, 0.145), // neck base
    new THREE.Vector2(0.001, 0.168),
  ];
  const geo = new THREE.LatheGeometry(pts, 16);
  geo.rotateX(Math.PI / 2);
  geo.scale(0.92, 0.96, 1.04);
  geo.computeVertexNormals();
  return geo;
}

function createSparrowWingGeometry(side: -1 | 1): THREE.BufferGeometry {
  // Tapered feathered songbird wing silhouette extending outward along +X (side=1) or -X (side=-1)
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.055);
  shape.quadraticCurveTo(side * 0.11, 0.068, side * 0.24, 0.028);
  shape.quadraticCurveTo(side * 0.295, -0.004, side * 0.265, -0.038);
  shape.quadraticCurveTo(side * 0.17, -0.082, side * 0.06, -0.078);
  shape.lineTo(0, -0.052);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.005,
    bevelSegments: 2,
    curveSegments: 8,
  });
  // Lay flat in XZ plane with dorsal face pointing +Y
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -0.009, 0);
  geo.computeVertexNormals();
  return geo;
}

function createSparrowTailGeometry(): THREE.BufferGeometry {
  // Slightly notched/forked passerine tail extending backward along -Z
  const shape = new THREE.Shape();
  shape.moveTo(-0.022, 0);
  shape.lineTo(-0.058, -0.175);
  shape.lineTo(-0.012, -0.158);
  shape.lineTo(0, -0.145);
  shape.lineTo(0.012, -0.158);
  shape.lineTo(0.058, -0.175);
  shape.lineTo(0.022, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.012,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.003,
    bevelSegments: 1,
  });
  geo.rotateX(Math.PI / 2);
  geo.translate(0, 0.006, 0);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Hand-drawn watercolor + ink-outline Eurasian Tree Sparrow (`麻雀`, Passer montanus)
 * with chestnut crown, white cheeks + signature dark cheek spots, black throat bib,
 * articulated folding/flapping wings, forked bobbing tail, and altitude-aware contact shadow.
 */
export class StorybookSparrow {
  public readonly root = new THREE.Group();
  public readonly hitProxy: THREE.Mesh;

  private readonly actorGroup = new THREE.Group();
  private readonly bodyPivot = new THREE.Group();
  private readonly headPivot = new THREE.Group();
  private readonly wingLeftPivot = new THREE.Group();
  private readonly wingRightPivot = new THREE.Group();
  private readonly tailPivot = new THREE.Group();
  private readonly legsPivot = new THREE.Group();
  private readonly eyeLeftMesh: THREE.Mesh;
  private readonly eyeRightMesh: THREE.Mesh;

  private readonly contactShadow: THREE.Mesh;
  private readonly contactShadowMat: THREE.MeshBasicMaterial;
  private readonly shadowTex: THREE.CanvasTexture;

  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];

  private readonly baseBodyHeight = 0.195;
  private readonly currentQuat = new THREE.Quaternion();
  private hasAlignedOnce = false;

  constructor(textures: StorybookTexturePack, sparrowIndex: number, scaleFactor = 0.94) {
    this.root.name = `storybook-sparrow-${sparrowIndex}`;
    const modelScale = 1.12 * scaleFactor;
    this.actorGroup.scale.setScalar(modelScale);
    this.root.add(this.actorGroup);

    // Authentic Eurasian tree sparrow watercolor palette
    const crownChestnutMat = new THREE.MeshToonMaterial({
      color: 0x824a25, // rich chestnut cap
      gradientMap: textures.toonGradient,
    });
    const mantleBrownMat = new THREE.MeshToonMaterial({
      color: 0xa16a3f, // warm russet-brown back & shoulders
      gradientMap: textures.toonGradient,
    });
    const wingDarkMat = new THREE.MeshToonMaterial({
      color: 0x5c3a21, // barred flight primaries & tail
      gradientMap: textures.toonGradient,
    });
    const breastCreamMat = new THREE.MeshToonMaterial({
      color: 0xefe7d6, // soft buff-cream underbelly
      gradientMap: textures.toonGradient,
    });
    const cheekWhiteMat = new THREE.MeshToonMaterial({
      color: 0xf8f3e8, // crisp white cheeks & wingbar
      gradientMap: textures.toonGradient,
    });
    const darkInkFeatherMat = new THREE.MeshToonMaterial({
      color: 0x26201c, // signature black cheek spot, throat bib & lores
      gradientMap: textures.toonGradient,
    });
    const beakMat = new THREE.MeshToonMaterial({
      color: 0x423830, // warm dark horn conical beak
      gradientMap: textures.toonGradient,
    });
    const legMat = new THREE.MeshToonMaterial({
      color: 0xc59a74, // delicate pinkish-tan sparrow legs
      gradientMap: textures.toonGradient,
    });
    const glossyEyeMat = new THREE.MeshStandardMaterial({
      color: 0x151312,
      roughness: 0.14,
      metalness: 0.08,
    });
    const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const outlineMat = new THREE.MeshBasicMaterial({
      color: 0x1c251f,
      side: THREE.BackSide,
    });

    this.ownedMaterials.push(
      crownChestnutMat,
      mantleBrownMat,
      wingDarkMat,
      breastCreamMat,
      cheekWhiteMat,
      darkInkFeatherMat,
      beakMat,
      legMat,
      glossyEyeMat,
      glintMat,
      outlineMat,
    );

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.ownedGeometries.push(g);
      return g;
    };

    // Altitude-aware ground contact shadow (lives on root so it stays planted on the meadow below)
    this.shadowTex = createSoftShadowTexture();
    const shadowGeo = trackGeo(new THREE.CircleGeometry(0.24 * modelScale, 18));
    shadowGeo.rotateX(-Math.PI / 2);
    this.contactShadowMat = new THREE.MeshBasicMaterial({
      map: this.shadowTex,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.ownedMaterials.push(this.contactShadowMat);
    this.contactShadow = new THREE.Mesh(shadowGeo, this.contactShadowMat);
    this.contactShadow.renderOrder = 2;
    this.root.add(this.contactShadow);

    // 1. Plump Teardrop Body (Mantle + Puffed Cream Breast)
    this.bodyPivot.position.set(0, this.baseBodyHeight, 0);
    this.actorGroup.add(this.bodyPivot);

    const torsoGeo = trackGeo(createSparrowTorsoGeometry());
    const torsoMesh = new THREE.Mesh(torsoGeo, mantleBrownMat);
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = true;
    this.bodyPivot.add(torsoMesh);
    addInkOutline(torsoMesh, torsoGeo, outlineMat, 1.09);

    // Creamy-buff puffed breast & underbelly shell
    const breastGeo = trackGeo(new THREE.SphereGeometry(0.112, 12, 10));
    breastGeo.scale(0.94, 0.84, 1.24);
    const breastMesh = new THREE.Mesh(breastGeo, breastCreamMat);
    breastMesh.position.set(0, -0.036, 0.022);
    this.bodyPivot.add(breastMesh);

    // Subtle dark mantle streak markings across the back
    const streakGeo = trackGeo(new THREE.BoxGeometry(0.022, 0.012, 0.12));
    for (const sx of [-0.042, 0, 0.042]) {
      const streak = new THREE.Mesh(streakGeo, wingDarkMat);
      streak.position.set(sx, 0.095, -0.025);
      streak.rotation.x = -0.18;
      this.bodyPivot.add(streak);
    }

    // 2. Round Head with Chestnut Cap, White Cheeks, Dark Ear-Spot, Black Bib & Conical Beak
    this.headPivot.position.set(0, 0.072, 0.135);
    this.bodyPivot.add(this.headPivot);

    const headGeo = trackGeo(new THREE.SphereGeometry(0.088, 14, 12));
    headGeo.scale(0.96, 0.94, 1.04);
    const headMesh = new THREE.Mesh(headGeo, cheekWhiteMat);
    headMesh.castShadow = true;
    this.headPivot.add(headMesh);
    addInkOutline(headMesh, headGeo, outlineMat, 1.095);

    // Chestnut crown cap covering top & nape of head
    const capGeo = trackGeo(
      new THREE.SphereGeometry(0.091, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
    );
    capGeo.scale(0.97, 0.96, 1.05);
    const capMesh = new THREE.Mesh(capGeo, crownChestnutMat);
    capMesh.position.set(0, 0.005, -0.004);
    capMesh.rotation.x = -0.18;
    this.headPivot.add(capMesh);

    // Iconic Eurasian tree sparrow dark cheek ear-spots (left & right)
    const cheekSpotGeo = trackGeo(new THREE.SphereGeometry(0.024, 8, 8));
    cheekSpotGeo.scale(0.55, 0.85, 1.05);
    for (const side of [-1, 1] as const) {
      const spot = new THREE.Mesh(cheekSpotGeo, darkInkFeatherMat);
      spot.position.set(side * 0.078, -0.012, -0.004);
      this.headPivot.add(spot);
    }

    // Black chin & throat bib under the beak
    const bibGeo = trackGeo(new THREE.SphereGeometry(0.044, 10, 8));
    bibGeo.scale(0.88, 0.82, 0.72);
    const bibMesh = new THREE.Mesh(bibGeo, darkInkFeatherMat);
    bibMesh.position.set(0, -0.052, 0.062);
    this.headPivot.add(bibMesh);

    // Short conical seed-eater beak pointing forward (+Z)
    const beakGeo = trackGeo(new THREE.ConeGeometry(0.028, 0.082, 8));
    beakGeo.rotateX(Math.PI / 2);
    beakGeo.scale(0.86, 0.92, 1.0);
    const beakMesh = new THREE.Mesh(beakGeo, beakMat);
    beakMesh.position.set(0, -0.006, 0.116);
    beakMesh.rotation.x = 0.08;
    this.headPivot.add(beakMesh);
    addInkOutline(beakMesh, beakGeo, outlineMat, 1.14);

    // Glossy dark bead eyes + white specular catchlights
    const eyeGeo = trackGeo(new THREE.SphereGeometry(0.020, 10, 8));
    const glintGeo = trackGeo(new THREE.SphereGeometry(0.0065, 6, 6));

    this.eyeLeftMesh = new THREE.Mesh(eyeGeo, glossyEyeMat);
    this.eyeLeftMesh.position.set(-0.068, 0.016, 0.052);
    const glintL = new THREE.Mesh(glintGeo, glintMat);
    glintL.position.set(-0.006, 0.008, 0.014);
    this.eyeLeftMesh.add(glintL);
    this.headPivot.add(this.eyeLeftMesh);

    this.eyeRightMesh = new THREE.Mesh(eyeGeo, glossyEyeMat);
    this.eyeRightMesh.position.set(0.068, 0.016, 0.052);
    const glintR = new THREE.Mesh(glintGeo, glintMat);
    glintR.position.set(0.006, 0.008, 0.014);
    this.eyeRightMesh.add(glintR);
    this.headPivot.add(this.eyeRightMesh);

    // 3. Articulated Left & Right Feathered Wings (with chestnut covert + white wingbar + dark primaries)
    const wingCovertGeo = trackGeo(new THREE.SphereGeometry(0.072, 10, 8));
    wingCovertGeo.scale(1.2, 0.34, 0.86);
    const wingBarGeo = trackGeo(new THREE.BoxGeometry(0.115, 0.016, 0.024));

    const buildWing = (side: -1 | 1, pivot: THREE.Group) => {
      // 'XZY' applies Y sweep FIRST (folding wing sleekly back along -Z), then Z roll/flap, then X pitch
      pivot.rotation.order = 'XZY';
      pivot.position.set(side * 0.098, 0.028, 0.028);
      this.bodyPivot.add(pivot);

      const bladeGeo = trackGeo(createSparrowWingGeometry(side));
      const bladeMesh = new THREE.Mesh(bladeGeo, wingDarkMat);
      bladeMesh.castShadow = true;
      pivot.add(bladeMesh);
      addInkOutline(bladeMesh, bladeGeo, outlineMat, 1.09);

      const covertMesh = new THREE.Mesh(wingCovertGeo, mantleBrownMat);
      covertMesh.position.set(side * 0.068, 0.011, 0.014);
      pivot.add(covertMesh);

      const barMesh = new THREE.Mesh(wingBarGeo, cheekWhiteMat);
      barMesh.position.set(side * 0.105, 0.014, 0.004);
      barMesh.rotation.y = side * -0.18;
      pivot.add(barMesh);
    };

    buildWing(-1, this.wingLeftPivot);
    buildWing(1, this.wingRightPivot);

    // 4. Notched Forked Tail Fan
    this.tailPivot.position.set(0, 0.014, -0.155);
    this.bodyPivot.add(this.tailPivot);

    const tailGeo = trackGeo(createSparrowTailGeometry());
    const tailMesh = new THREE.Mesh(tailGeo, wingDarkMat);
    tailMesh.castShadow = true;
    this.tailPivot.add(tailMesh);
    addInkOutline(tailMesh, tailGeo, outlineMat, 1.1);

    // 5. Slender Twig Legs & Tiny Three-Toed Feet (anchored flush at y = 0)
    this.legsPivot.position.set(0, -0.072, -0.006);
    this.bodyPivot.add(this.legsPivot);

    const legGeo = trackGeo(new THREE.CylinderGeometry(0.0085, 0.0068, 0.125, 6));
    legGeo.translate(0, -0.0625, 0);
    const toeGeo = trackGeo(new THREE.CylinderGeometry(0.0055, 0.0038, 0.056, 5));
    toeGeo.rotateX(Math.PI / 2);
    toeGeo.translate(0, 0, 0.022);
    const halluxGeo = trackGeo(new THREE.CylinderGeometry(0.0052, 0.0035, 0.044, 5));
    halluxGeo.rotateX(Math.PI / 2);
    halluxGeo.translate(0, 0, -0.018);

    for (const side of [-1, 1] as const) {
      const leg = new THREE.Mesh(legGeo, legMat);
      leg.position.set(side * 0.044, 0, 0);
      leg.rotation.x = -0.08;
      this.legsPivot.add(leg);

      for (const toeAngle of [-0.38, 0, 0.38]) {
        const toe = new THREE.Mesh(toeGeo, legMat);
        toe.position.set(side * 0.044, -0.121, 0.008);
        toe.rotation.y = toeAngle;
        toe.rotation.x = 0.10;
        this.legsPivot.add(toe);
      }

      // Opposing rear hallux toe so perched sparrows visibly clasp bare wooden branches
      const hallux = new THREE.Mesh(halluxGeo, legMat);
      hallux.position.set(side * 0.044, -0.121, 0.002);
      hallux.rotation.x = -0.14;
      this.legsPivot.add(hallux);
    }

    // 6. Generous invisible click proxy so sparrows are easy & fun to click
    const hitGeo = trackGeo(new THREE.SphereGeometry(0.42, 8, 8));
    const hitMat = new THREE.MeshBasicMaterial({
      visible: false,
      transparent: true,
      opacity: 0,
    });
    this.ownedMaterials.push(hitMat);
    this.hitProxy = new THREE.Mesh(hitGeo, hitMat);
    this.hitProxy.position.set(0, 0.18, 0);
    this.hitProxy.userData = {
      interactType: 'sparrow',
      animalKind: 'sparrow',
      sparrowIndex,
    };
    this.actorGroup.add(this.hitProxy);
  }

  public update(
    state: SparrowState,
    pose: SparrowPoseAngles,
    groundY: number,
    groundNormal: Vec3,
    dt: number,
  ): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.05);
    const altitude = Math.max(0, state.y - groundY);

    // Anchor root at (x, groundY, z) so contact shadow stays flush on grass while actor lifts smoothly
    this.root.position.set(state.x, groundY, state.z);
    this.actorGroup.position.set(0, altitude + pose.hopOffset, 0);

    // Align smoothly with terrain slope when grounded, or upright world-up when perched/sleeping/flying
    if (altitude > 0.15 || state.activity === 'perch' || state.activity === 'sleep') {
      _normal.set(0, 1, 0);
    } else {
      _normal.set(groundNormal.x * 0.45, Math.max(0.7, groundNormal.y), groundNormal.z * 0.45).normalize();
    }
    _slopeQuat.setFromUnitVectors(_up, _normal);
    _yawQuat.setFromAxisAngle(_up, state.yaw);
    _targetQuat.multiplyQuaternions(_slopeQuat, _yawQuat);

    if (!this.hasAlignedOnce) {
      this.currentQuat.copy(_targetQuat);
      this.hasAlignedOnce = true;
    } else {
      this.currentQuat.slerp(_targetQuat, 1 - Math.exp(-12.0 * safeDt));
    }
    this.actorGroup.quaternion.copy(this.currentQuat);

    // Body pitch, banking roll & breathing bob
    this.bodyPivot.position.y = this.baseBodyHeight + pose.bodyBobY;
    this.bodyPivot.rotation.set(pose.bodyPitchX, 0, pose.bodyRollZ);

    // Curious head pitch, yaw & tilt + blink
    this.headPivot.rotation.set(pose.headPitchX, pose.headYawY, pose.headRollZ);
    this.eyeLeftMesh.scale.y = pose.blinkScaleY;
    this.eyeRightMesh.scale.y = pose.blinkScaleY;

    // Articulated wings ('XZY' order: Y sweep folds cleanly backward along -Z FIRST, then Z rolls vertically against flank)
    const spread = pose.wingSpread;
    const wingLenScale = 0.66 + spread * 0.42;
    this.wingLeftPivot.scale.set(wingLenScale, 1, 0.82 + spread * 0.18);
    this.wingRightPivot.scale.set(wingLenScale, 1, 0.82 + spread * 0.18);

    this.wingLeftPivot.rotation.set(
      -0.14 * (1 - spread),
      -1.44 * (1 - spread) - pose.wingSweepY * spread,
      1.12 * (1 - spread) - pose.wingFlapZ * spread,
    );

    this.wingRightPivot.rotation.set(
      -0.14 * (1 - spread),
      1.44 * (1 - spread) + pose.wingSweepY * spread,
      -1.12 * (1 - spread) + pose.wingFlapZ * spread,
    );

    // Forked tail pitch bobbing
    this.tailPivot.rotation.x = pose.tailPitchX;

    // Legs stay planted flush on meadow/branch wood when grounded/perched/sleeping and tuck smoothly in flight
    const planted = Math.max(0, 1 - pose.legTuck);
    this.legsPivot.rotation.x = -pose.bodyPitchX * planted + pose.legTuck * 1.18;
    this.legsPivot.position.y = -0.072 - pose.bodyBobY * planted + pose.legTuck * 0.052;

    // Altitude-aware ground contact shadow (shrinks/softens as bird climbs high)
    const heightForShadow = altitude + pose.hopOffset;
    const shadowScale = Math.min(1.9, 1.0 + heightForShadow * 0.12);
    const shadowAlpha = Math.max(0.06, 0.78 * Math.exp(-heightForShadow * 0.24));
    this.contactShadow.position.set(0, 0.025, 0);
    this.contactShadow.scale.setScalar(shadowScale);
    this.contactShadowMat.opacity = shadowAlpha;
  }

  public dispose(): void {
    this.shadowTex.dispose();
    for (const geo of this.ownedGeometries) {
      geo.dispose();
    }
    for (const mat of this.ownedMaterials) {
      mat.dispose();
    }
  }
}
