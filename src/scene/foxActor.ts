import * as THREE from 'three';
import type { Vec3 } from './terrainMath';
import type { FoxPoseAngles, FoxState } from './foxLogic';
import type { StorybookTexturePack } from './storybookTextures';

// Pre-allocated scratch helpers (zero per-frame GC allocation)
const _up = new THREE.Vector3(0, 1, 0);
const _normal = new THREE.Vector3(0, 1, 0);
const _slopeQuat = new THREE.Quaternion();
const _yawQuat = new THREE.Quaternion();
const _targetQuat = new THREE.Quaternion();

interface LegRig {
  upperPivot: THREE.Group;
  lowerPivot: THREE.Group;
}

/**
 * Adds a crisp hand-drawn fine-ink BackSide silhouette outline matching the valley's
 * storybook watercolor & ink aesthetic.
 */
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

/**
 * Builds a sculpted organic fuselage/torso profile via LatheGeometry (aligned along +Z forward).
 */
function createFoxTorsoGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -0.46), // rump cap
    new THREE.Vector2(0.145, -0.42), // haunches
    new THREE.Vector2(0.205, -0.26), // pelvis
    new THREE.Vector2(0.175, -0.06), // nimble fox waist
    new THREE.Vector2(0.228, 0.16),  // fuller ribcage / chest
    new THREE.Vector2(0.215, 0.34),  // shoulders
    new THREE.Vector2(0.135, 0.45),  // neck transition
    new THREE.Vector2(0.001, 0.49),  // front chest cap
  ];
  const geo = new THREE.LatheGeometry(pts, 12);
  // Lathe revolves around Y; rotate +90deg around X so profile runs from -Z (rump) to +Z (chest)
  geo.rotateX(Math.PI / 2);
  // Gently ovalize vertically so the torso has sleek woodland-fox proportions
  geo.scale(0.92, 1.06, 1.0);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a soft sculpted fluffy chest mane ruff sitting beneath the fox's throat.
 */
function createChestRuffGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -0.24),
    new THREE.Vector2(0.15, -0.14),
    new THREE.Vector2(0.205, 0.02),
    new THREE.Vector2(0.175, 0.14),
    new THREE.Vector2(0.08, 0.22),
    new THREE.Vector2(0.001, 0.25),
  ];
  const geo = new THREE.LatheGeometry(pts, 10);
  geo.scale(1.06, 1.0, 0.78);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a faceted-storybook fox cranium (broad wedge cheeks tapering neatly toward snout).
 */
function createFoxCraniumGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -0.20),
    new THREE.Vector2(0.155, -0.15),
    new THREE.Vector2(0.225, -0.02), // wide iconic fox cheekbones
    new THREE.Vector2(0.185, 0.11),
    new THREE.Vector2(0.115, 0.21),
    new THREE.Vector2(0.001, 0.25),
  ];
  const geo = new THREE.LatheGeometry(pts, 8);
  geo.rotateX(Math.PI / 2);
  geo.scale(1.12, 0.88, 1.0);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a sleek tapered fox muzzle extending forward (+Z).
 */
function createFoxSnoutGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, 0.0),
    new THREE.Vector2(0.125, 0.02),
    new THREE.Vector2(0.105, 0.11),
    new THREE.Vector2(0.068, 0.22),
    new THREE.Vector2(0.044, 0.29),
    new THREE.Vector2(0.001, 0.31),
  ];
  const geo = new THREE.LatheGeometry(pts, 8);
  geo.rotateX(Math.PI / 2);
  geo.scale(0.96, 0.82, 1.0);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a fluffy tapered tail segment extending toward -Z from its local pivot origin,
 * with an optional rounded forward overlap so articulated segments blend into one
 * lush continuous fox brush without visible bead seams.
 */
function createTailSegmentGeometry(
  length: number,
  radiusStart: number,
  radiusMid: number,
  radiusEnd: number,
  overlapForward = 0.04,
  pointedTip = false,
): THREE.BufferGeometry {
  const cleanPts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -overlapForward),
    new THREE.Vector2(radiusStart * 0.84, -overlapForward * 0.35),
    new THREE.Vector2(radiusStart, length * 0.14),
    new THREE.Vector2(radiusMid, length * 0.52),
    pointedTip
      ? new THREE.Vector2(Math.max(0.012, radiusMid * 0.56), length * 0.80)
      : new THREE.Vector2(Math.max(0.02, radiusEnd), length * 0.88),
    new THREE.Vector2(0.001, length),
  ];
  const out = new THREE.LatheGeometry(cleanPts, 12);
  out.rotateX(-Math.PI / 2); // y -> -z, so pivot at z=0 and segment extends along -Z to z=-length
  out.scale(0.96, 1.06, 1.0);
  out.computeVertexNormals();
  return out;
}

/**
 * Builds a tapered organic limb segment extending downward (-Y) from its local joint pivot.
 */
function createLimbSegmentGeometry(
  length: number,
  topRadius: number,
  bottomRadius: number,
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(topRadius, bottomRadius, length, 8, 1);
  geo.translate(0, -length * 0.5, 0);
  return geo;
}

/**
 * Creates a soft radial contact shadow texture for grounding the little fox on grass or snow.
 */
function createFoxShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
    grad.addColorStop(0, 'rgba(22, 34, 26, 0.50)');
    grad.addColorStop(0.55, 'rgba(22, 34, 26, 0.24)');
    grad.addColorStop(1, 'rgba(22, 34, 26, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Articulated procedural storybook little fox (`小狐狸`).
 * Synthesizes Khronos Fox iconic faceted silhouette + procedural quadruped joint hierarchy
 * (2-segment legs, 3-segment wave tail, independent ears, blinking eyes) in our valley's
 * hand-drawn watercolor toon + fine-ink outline aesthetic.
 */
export class StorybookFox {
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

  private readonly frontLeft: LegRig;
  private readonly frontRight: LegRig;
  private readonly backLeft: LegRig;
  private readonly backRight: LegRig;

  private readonly tailSeg1Pivot = new THREE.Group();
  private readonly tailSeg2Pivot = new THREE.Group();
  private readonly tailSeg3Pivot = new THREE.Group();

  private readonly contactShadow: THREE.Mesh;
  private readonly shadowTex: THREE.CanvasTexture;
  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];

  private readonly baseBodyHeight = 0.56;
  private readonly currentQuat = new THREE.Quaternion();
  private hasAlignedOnce = false;

  constructor(textures: StorybookTexturePack) {
    this.root.name = 'storybook-little-fox';
    // Slightly generous storybook scale so the little fox reads unmistakably from both
    // the full valley vista (`绘本构图`) and intimate meadow close-up (`小狐狸` / `草坪近景`)
    const modelScale = 1.24;
    this.bodyTiltGroup.scale.setScalar(modelScale);
    this.root.add(this.bodyTiltGroup);

    // --- Hand-drawn Storybook Toon Materials (matching valley watercolor & fine ink palette) ---
    const furOrangeMat = new THREE.MeshToonMaterial({
      color: 0xdc6b2f, // warm autumn-russet fox coat
      gradientMap: textures.toonGradient,
    });
    const furBrightMat = new THREE.MeshToonMaterial({
      color: 0xe88342, // sunlit russet-amber head & ears
      gradientMap: textures.toonGradient,
    });
    const furCreamMat = new THREE.MeshToonMaterial({
      color: 0xfbf4e2, // warm ivory chest ruff, cheek tufts & fluffy tail tip
      gradientMap: textures.toonGradient,
    });
    const earInnerMat = new THREE.MeshToonMaterial({
      color: 0xf2cfb8, // soft peach-cream inner ear
      gradientMap: textures.toonGradient,
    });
    const darkSockMat = new THREE.MeshToonMaterial({
      color: 0x2b2421, // charcoal-espresso fox socks, ear tips & paws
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
      furOrangeMat,
      furBrightMat,
      furCreamMat,
      earInnerMat,
      darkSockMat,
      glossyEyeMat,
      highlightMat,
      outlineMat,
    );

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.ownedGeometries.push(g);
      return g;
    };

    // --- Contact Shadow Disc (anchored flush to ground beneath fox) ---
    this.shadowTex = createFoxShadowTexture();
    const shadowGeo = trackGeo(new THREE.CircleGeometry(0.68, 24));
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

    // --- 1. Primary Silhouette: Sculpted Torso, Belly & Fluffy Chest Ruff ---
    this.bodyPivot.position.set(0, this.baseBodyHeight, 0);
    this.bodyTiltGroup.add(this.bodyPivot);

    const torsoGeo = trackGeo(createFoxTorsoGeometry());
    const torsoMesh = new THREE.Mesh(torsoGeo, furOrangeMat);
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = true;
    this.bodyPivot.add(torsoMesh);
    addInkOutline(torsoMesh, torsoGeo, outlineMat, 1.075);

    // Cream underbelly accent tucked beneath ribcage
    const bellyGeo = trackGeo(new THREE.SphereGeometry(0.165, 10, 8));
    bellyGeo.scale(0.84, 0.56, 2.05);
    const bellyMesh = new THREE.Mesh(bellyGeo, furCreamMat);
    bellyMesh.position.set(0, -0.115, 0.02);
    this.bodyPivot.add(bellyMesh);

    // Fluffy ivory chest mane ruff
    const ruffGeo = trackGeo(createChestRuffGeometry());
    const ruffMesh = new THREE.Mesh(ruffGeo, furCreamMat);
    ruffMesh.position.set(0, -0.02, 0.36);
    ruffMesh.rotation.x = 0.38;
    ruffMesh.castShadow = true;
    this.bodyPivot.add(ruffMesh);
    addInkOutline(ruffMesh, ruffGeo, outlineMat, 1.08);

    // --- 2. Secondary Read: Articulated Neck, Wedge Head, Cheek Fluff, Snout, Nose, Eyes & Twin Ears ---
    this.neckPivot.position.set(0, 0.12, 0.36);
    this.bodyPivot.add(this.neckPivot);

    const neckGeo = trackGeo(new THREE.CylinderGeometry(0.115, 0.155, 0.24, 9));
    const neckMesh = new THREE.Mesh(neckGeo, furOrangeMat);
    neckMesh.position.set(0, 0.09, 0.05);
    neckMesh.rotation.x = 0.42;
    neckMesh.castShadow = true;
    this.neckPivot.add(neckMesh);
    addInkOutline(neckMesh, neckGeo, outlineMat, 1.08);

    this.headPivot.position.set(0, 0.21, 0.13);
    this.neckPivot.add(this.headPivot);

    const craniumGeo = trackGeo(createFoxCraniumGeometry());
    const craniumMesh = new THREE.Mesh(craniumGeo, furBrightMat);
    craniumMesh.castShadow = true;
    craniumMesh.receiveShadow = true;
    this.headPivot.add(craniumMesh);
    addInkOutline(craniumMesh, craniumGeo, outlineMat, 1.075);

    // Iconic fluffy white fox cheek tufts (left & right lower jaw flare)
    const cheekGeo = trackGeo(new THREE.ConeGeometry(0.118, 0.22, 6));
    const leftCheek = new THREE.Mesh(cheekGeo, furCreamMat);
    leftCheek.position.set(0.165, -0.048, 0.045);
    leftCheek.rotation.set(0.24, 0.18, -1.24);
    this.headPivot.add(leftCheek);
    addInkOutline(leftCheek, cheekGeo, outlineMat, 1.08);

    const rightCheek = new THREE.Mesh(cheekGeo, furCreamMat);
    rightCheek.position.set(-0.165, -0.048, 0.045);
    rightCheek.rotation.set(0.24, -0.18, 1.24);
    this.headPivot.add(rightCheek);
    addInkOutline(rightCheek, cheekGeo, outlineMat, 1.08);

    // Tapered fox muzzle + white lower chin + glossy button nose
    const snoutGeo = trackGeo(createFoxSnoutGeometry());
    const snoutMesh = new THREE.Mesh(snoutGeo, furBrightMat);
    snoutMesh.position.set(0, -0.04, 0.13);
    snoutMesh.rotation.x = 0.08;
    snoutMesh.castShadow = true;
    this.headPivot.add(snoutMesh);
    addInkOutline(snoutMesh, snoutGeo, outlineMat, 1.085);

    const chinGeo = trackGeo(new THREE.SphereGeometry(0.082, 8, 6));
    chinGeo.scale(1.05, 0.52, 1.85);
    const chinMesh = new THREE.Mesh(chinGeo, furCreamMat);
    chinMesh.position.set(0, -0.105, 0.21);
    this.headPivot.add(chinMesh);

    const noseGeo = trackGeo(new THREE.SphereGeometry(0.044, 10, 8));
    noseGeo.scale(1.12, 0.85, 0.92);
    const noseMesh = new THREE.Mesh(noseGeo, glossyEyeMat);
    noseMesh.position.set(0, -0.045, 0.435);
    this.headPivot.add(noseMesh);

    // Expressive dark eyes with crisp white catchlights
    const eyeGeo = trackGeo(new THREE.SphereGeometry(0.040, 10, 8));
    const catchGeo = trackGeo(new THREE.SphereGeometry(0.013, 6, 6));

    this.eyeLeftMesh = new THREE.Mesh(eyeGeo, glossyEyeMat);
    this.eyeLeftMesh.position.set(0.115, 0.032, 0.165);
    this.headPivot.add(this.eyeLeftMesh);
    const catchL = new THREE.Mesh(catchGeo, highlightMat);
    catchL.position.set(0.012, 0.016, 0.030);
    this.eyeLeftMesh.add(catchL);

    this.eyeRightMesh = new THREE.Mesh(eyeGeo, glossyEyeMat);
    this.eyeRightMesh.position.set(-0.115, 0.032, 0.165);
    this.headPivot.add(this.eyeRightMesh);
    const catchR = new THREE.Mesh(catchGeo, highlightMat);
    catchR.position.set(-0.012, 0.016, 0.030);
    this.eyeRightMesh.add(catchR);

    // Twin large upright triangular fox ears (russet outer + charcoal tip + warm peach inner)
    const earOuterGeo = trackGeo(new THREE.ConeGeometry(0.116, 0.31, 6));
    earOuterGeo.scale(0.95, 1.0, 0.62);
    earOuterGeo.translate(0, 0.145, 0);

    const earTipGeo = trackGeo(new THREE.ConeGeometry(0.056, 0.115, 6));
    earTipGeo.scale(0.95, 1.0, 0.64);
    earTipGeo.translate(0, 0.252, 0);

    const earInnerGeo = trackGeo(new THREE.ConeGeometry(0.072, 0.21, 6));
    earInnerGeo.scale(0.88, 1.0, 0.32);
    earInnerGeo.translate(0, 0.125, 0.036);

    const buildEar = (pivot: THREE.Group, side: 1 | -1) => {
      pivot.position.set(side * 0.125, 0.115, -0.02);
      pivot.rotation.set(-0.08, side * 0.18, -side * 0.16);
      const outer = new THREE.Mesh(earOuterGeo, furBrightMat);
      outer.castShadow = true;
      pivot.add(outer);
      addInkOutline(outer, earOuterGeo, outlineMat, 1.085);

      const tip = new THREE.Mesh(earTipGeo, darkSockMat);
      pivot.add(tip);

      const inner = new THREE.Mesh(earInnerGeo, earInnerMat);
      pivot.add(inner);
      this.headPivot.add(pivot);
    };
    buildEar(this.earLeftPivot, 1);
    buildEar(this.earRightPivot, -1);

    // --- 3. Four Articulated Two-Segment Quadruped Legs with Charcoal Socks & Paws ---
    const frontUpperGeo = trackGeo(createLimbSegmentGeometry(0.24, 0.068, 0.052));
    const frontLowerGeo = trackGeo(createLimbSegmentGeometry(0.24, 0.048, 0.038));
    const backUpperGeo = trackGeo(createLimbSegmentGeometry(0.26, 0.084, 0.056));
    const backLowerGeo = trackGeo(createLimbSegmentGeometry(0.24, 0.048, 0.038));
    const pawGeo = trackGeo(new THREE.SphereGeometry(0.050, 8, 6));
    pawGeo.scale(0.95, 0.58, 1.32);

    const buildLeg = (
      x: number,
      y: number,
      z: number,
      isBack: boolean,
    ): LegRig => {
      const upperPivot = new THREE.Group();
      upperPivot.position.set(x, y, z);
      this.bodyPivot.add(upperPivot);

      const uGeo = isBack ? backUpperGeo : frontUpperGeo;
      const uLen = isBack ? 0.26 : 0.24;
      const upperMesh = new THREE.Mesh(uGeo, furOrangeMat);
      upperMesh.castShadow = true;
      upperPivot.add(upperMesh);
      addInkOutline(upperMesh, uGeo, outlineMat, 1.11);

      const lowerPivot = new THREE.Group();
      lowerPivot.position.set(0, -uLen + 0.02, 0);
      upperPivot.add(lowerPivot);

      const lGeo = isBack ? backLowerGeo : frontLowerGeo;
      const lowerMesh = new THREE.Mesh(lGeo, darkSockMat);
      lowerMesh.castShadow = true;
      lowerPivot.add(lowerMesh);
      addInkOutline(lowerMesh, lGeo, outlineMat, 1.12);

      const pawMesh = new THREE.Mesh(pawGeo, darkSockMat);
      pawMesh.position.set(0, -0.23, 0.022);
      lowerPivot.add(pawMesh);

      return { upperPivot, lowerPivot };
    };

    this.frontLeft = buildLeg(0.115, -0.09, 0.28, false);
    this.frontRight = buildLeg(-0.115, -0.09, 0.28, false);
    this.backLeft = buildLeg(0.12, -0.07, -0.29, true);
    this.backRight = buildLeg(-0.12, -0.07, -0.29, true);

    // --- 4. Signature 3-Segment Articulated Bushy Fox Tail with Fluffy Cream Tip ---
    this.tailSeg1Pivot.position.set(0, 0.045, -0.40);
    this.bodyPivot.add(this.tailSeg1Pivot);

    const tail1Geo = trackGeo(createTailSegmentGeometry(0.35, 0.095, 0.156, 0.152, 0.06, false));
    const tail1Mesh = new THREE.Mesh(tail1Geo, furOrangeMat);
    tail1Mesh.castShadow = true;
    this.tailSeg1Pivot.add(tail1Mesh);
    addInkOutline(tail1Mesh, tail1Geo, outlineMat, 1.06);

    this.tailSeg2Pivot.position.set(0, 0, -0.25);
    this.tailSeg1Pivot.add(this.tailSeg2Pivot);

    const tail2Geo = trackGeo(createTailSegmentGeometry(0.36, 0.148, 0.174, 0.132, 0.075, false));
    const tail2Mesh = new THREE.Mesh(tail2Geo, furBrightMat);
    tail2Mesh.castShadow = true;
    this.tailSeg2Pivot.add(tail2Mesh);
    addInkOutline(tail2Mesh, tail2Geo, outlineMat, 1.06);

    this.tailSeg3Pivot.position.set(0, 0, -0.26);
    this.tailSeg2Pivot.add(this.tailSeg3Pivot);

    const tail3Geo = trackGeo(createTailSegmentGeometry(0.34, 0.132, 0.125, 0.008, 0.07, true));
    const tail3Mesh = new THREE.Mesh(tail3Geo, furCreamMat);
    tail3Mesh.castShadow = true;
    this.tailSeg3Pivot.add(tail3Mesh);
    addInkOutline(tail3Mesh, tail3Geo, outlineMat, 1.065);

    // --- 5. Dedicated Invisible Raycast Hit Proxy for Lightweight Click Interaction ---
    const proxyGeo = trackGeo(new THREE.SphereGeometry(0.82, 8, 8));
    const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
    this.ownedMaterials.push(proxyMat);
    this.hitProxy = new THREE.Mesh(proxyGeo, proxyMat);
    this.hitProxy.position.set(0, 0.62, 0);
    this.hitProxy.userData = { isFox: true };
    this.bodyTiltGroup.add(this.hitProxy);
  }

  /**
   * Synchronizes the 3D fox rig with live locomotion state, terrain elevation/slope, and
   * procedural quadruped joint pose (zero heap allocations).
   */
  public update(
    state: FoxState,
    pose: FoxPoseAngles,
    groundY: number,
    groundNormal: Vec3,
    dt: number,
  ): void {
    // Ground bottom-center cleanly on meadow terrain
    this.root.position.set(state.x, groundY, state.z);

    // Gently blend slope normal alignment (65% terrain normal + 35% world up so fox never looks awkwardly tilted)
    _normal.set(groundNormal.x * 0.65, groundNormal.y * 0.65 + 0.35, groundNormal.z * 0.65).normalize();
    _slopeQuat.setFromUnitVectors(_up, _normal);
    _yawQuat.setFromAxisAngle(_up, state.yaw);
    _targetQuat.multiplyQuaternions(_slopeQuat, _yawQuat);

    if (!this.hasAlignedOnce) {
      this.currentQuat.copy(_targetQuat);
      this.hasAlignedOnce = true;
    } else {
      const alpha = 1 - Math.exp(-9.0 * Math.min(dt, 0.05));
      this.currentQuat.slerp(_targetQuat, alpha);
    }
    this.bodyTiltGroup.quaternion.copy(this.currentQuat);

    // Softly fade & scale contact shadow during playful hops
    const hopAtten = Math.max(0.45, 1 - state.hopOffset * 0.85);
    this.contactShadow.scale.setScalar(hopAtten);
    (this.contactShadow.material as THREE.MeshBasicMaterial).opacity = 0.82 * hopAtten;

    // Spine & body
    this.bodyPivot.position.y = this.baseBodyHeight + pose.bodyBobY;
    this.bodyPivot.rotation.set(pose.bodyPitchX, 0, pose.bodyRollZ);

    // Neck & head
    this.neckPivot.rotation.set(pose.neckPitchX, pose.neckYawY, 0);
    this.headPivot.rotation.set(pose.headPitchX, pose.headYawY, pose.headRollZ);

    // Independent ears
    this.earLeftPivot.rotation.set(-0.08 + pose.earLeftPitchX, 0.18, -pose.earLeftRollZ);
    this.earRightPivot.rotation.set(-0.08 + pose.earRightPitchX, -0.18, -pose.earRightRollZ);

    // Blinking eyes
    this.eyeLeftMesh.scale.y = pose.eyeScaleY;
    this.eyeRightMesh.scale.y = pose.eyeScaleY;
    const eyeOpen = pose.eyeScaleY > 0.25;
    if (this.eyeLeftMesh.children[0]) this.eyeLeftMesh.children[0].visible = eyeOpen;
    if (this.eyeRightMesh.children[0]) this.eyeRightMesh.children[0].visible = eyeOpen;

    // 4 two-segment legs
    this.frontLeft.upperPivot.rotation.x = pose.frontLeftUpperX;
    this.frontLeft.lowerPivot.rotation.x = pose.frontLeftLowerX;
    this.frontRight.upperPivot.rotation.x = pose.frontRightUpperX;
    this.frontRight.lowerPivot.rotation.x = pose.frontRightLowerX;
    this.backLeft.upperPivot.rotation.x = pose.backLeftUpperX;
    this.backLeft.lowerPivot.rotation.x = pose.backLeftLowerX;
    this.backRight.upperPivot.rotation.x = pose.backRightUpperX;
    this.backRight.lowerPivot.rotation.x = pose.backRightLowerX;

    // 3-segment travelling wave tail
    this.tailSeg1Pivot.rotation.set(pose.tailSeg1PitchX, pose.tailSeg1YawY, 0);
    this.tailSeg2Pivot.rotation.set(pose.tailSeg2PitchX, pose.tailSeg2YawY, 0);
    this.tailSeg3Pivot.rotation.set(pose.tailSeg3PitchX, pose.tailSeg3YawY, 0);
  }

  public dispose(): void {
    for (const g of this.ownedGeometries) g.dispose();
    for (const m of this.ownedMaterials) m.dispose();
    this.shadowTex.dispose();
  }
}
