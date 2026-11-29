import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { createLabGridTexture, createContactShadowTexture } from './textures';
import { createWoodBlock } from './woodBlock';
import { createRollsRoycePhantom } from './rollsRoycePhantom';
import { createDimensionGuides, DimensionLabelAnchor } from './dimensions';

export type CameraPreset = 'default' | 'top' | 'side' | 'front';

export interface SimulationStats {
  woodDistCm: number;
  carDistCm: number;
  woodSpeedCmS: number;
  carSpeedCmS: number;
  pullBackPercent: number;
  isPullingBack: boolean;
  isAnimating: boolean;
}

export interface LabSimulationHandle {
  pushBoth: () => void;
  resetAll: () => void;
  setCameraPreset: (preset: CameraPreset) => void;
}

interface LabSimulationCanvasProps {
  woodOnEdge: boolean;
  doorsOpen: boolean;
  showDimensions: boolean;
  onStatsChange: (stats: SimulationStats) => void;
}

const _mouseNDC = new THREE.Vector2();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _hitPoint = new THREE.Vector3();
const _projVec = new THREE.Vector3();
const _camTargetTarget = new THREE.Vector3();
const _camPosTarget = new THREE.Vector3();

const WOOD_Z = -7.5;
const CAR_Z = 7.5;
// Both objects align their front ends at X = +6.0 cm ("VẠCH XUẤT PHÁT 0 cm")
const WOOD_START_X = 0.0;      // halfLen = 6.0 cm -> front at +6.0 cm
const CAR_START_X = -7.5;      // halfLen = 13.5 cm -> front at +6.0 cm
const BENCH_MIN_X = -25.0;
const BENCH_MAX_X = 72.0;

export const LabSimulationCanvas = React.forwardRef<
  LabSimulationHandle,
  LabSimulationCanvasProps
>(({ woodOnEdge, doorsOpen, showDimensions, onStatsChange }, ref) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const labelsContainerRef = useRef<HTMLDivElement>(null);
  const labelElsRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const [webglError, setWebglError] = useState(false);

  const propsRef = useRef({
    woodOnEdge,
    doorsOpen,
    showDimensions,
    onStatsChange,
  });
  propsRef.current = {
    woodOnEdge,
    doorsOpen,
    showDimensions,
    onStatsChange,
  };

  const simRef = useRef({
    woodX: WOOD_START_X,
    woodVx: 0,
    carX: CAR_START_X,
    carVx: 0,
    woodAngle: 0,
    doorProgress: 0,
    forceArrowTimer: 0,
    isPullingBack: false,
    pullStartPointerX: 0,
    pullStartCarX: CAR_START_X,
    pullBackDist: 0,
    needsWheelReset: false,
    cameraTweenActive: false,
    needsRender: true,
    requestRenderFn: () => {},
  });

  useImperativeHandle(ref, () => ({
    pushBoth: () => {
      const s = simRef.current;
      if (s.woodX - WOOD_START_X > 36 || s.carX - CAR_START_X > 46) {
        s.woodX = WOOD_START_X;
        s.carX = CAR_START_X;
      }
      // Equal horizontal impulse applied to both (~700g Phantom rolls farther due to low rolling resistance & inertia)
      s.woodVx = 38.0;
      s.carVx = 38.0;
      s.forceArrowTimer = 0.45;
      s.isPullingBack = false;
      s.pullBackDist = 0;
      s.needsRender = true;
      s.requestRenderFn();
    },
    resetAll: () => {
      const s = simRef.current;
      s.woodX = WOOD_START_X;
      s.woodVx = 0;
      s.carX = CAR_START_X;
      s.carVx = 0;
      s.forceArrowTimer = 0;
      s.isPullingBack = false;
      s.pullBackDist = 0;
      s.needsWheelReset = true;
      _camPosTarget.set(22, 23, 42);
      _camTargetTarget.set(-1, 2.5, 0);
      s.cameraTweenActive = true;
      s.needsRender = true;
      s.requestRenderFn();
    },
    setCameraPreset: (preset: CameraPreset) => {
      const s = simRef.current;
      const centerX = ((s.woodX - WOOD_START_X) + (s.carX - CAR_START_X)) * 0.35 - 1;
      if (preset === 'top') {
        _camPosTarget.set(centerX, 48, 0.01);
        _camTargetTarget.set(centerX, 0, 0);
      } else if (preset === 'side') {
        _camPosTarget.set(centerX, 7.5, 44);
        _camTargetTarget.set(centerX, 3.2, 0);
      } else if (preset === 'front') {
        _camPosTarget.set(centerX + 36, 11, 16);
        _camTargetTarget.set(centerX, 2.8, 0);
      } else {
        _camPosTarget.set(22, 23, 42);
        _camTargetTarget.set(-1, 2.5, 0);
      }
      s.cameraTweenActive = true;
      s.needsRender = true;
      s.requestRenderFn();
    },
  }));

  useEffect(() => {
    simRef.current.needsRender = true;
    simRef.current.requestRenderFn();
  }, [woodOnEdge, doorsOpen, showDimensions]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const probeCanvas = document.createElement('canvas');
        const gl = probeCanvas.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2)
    );
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError(true);
    };
    const handleContextRestored = () => {
      setWebglError(false);
      simRef.current.needsRender = true;
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const scene = new THREE.Scene();
    const bgHex = 0xedf1f5;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.Fog(bgHex, 85, 200);

    const camera = new THREE.PerspectiveCamera(
      36,
      container.clientWidth / container.clientHeight,
      0.5,
      350
    );
    camera.position.set(22, 23, 42);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // Studio 3-point lighting + RectAreaLight softbox for deep mirror-black car reflections
    const hemiLight = new THREE.HemisphereLight(0xf2f7ff, 0xcbd5e1, 0.78);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff6ea, 2.0);
    keyLight.position.set(28, 42, 30);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 5;
    keyLight.shadow.camera.far = 120;
    keyLight.shadow.camera.left = -58;
    keyLight.shadow.camera.right = 58;
    keyLight.shadow.camera.top = 38;
    keyLight.shadow.camera.bottom = -38;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.025;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xe2eeff, 0.9);
    rimLight.position.set(-30, 22, -26);
    scene.add(rimLight);

    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      const softbox = new THREE.RectAreaLight(0xffffff, 2.6, 36, 12);
      softbox.position.set(4, 24, 10);
      softbox.lookAt(0, 2, 0);
      scene.add(softbox);
    }

    // Lab Table (130 cm × 56 cm, 1 unit = 1 cm)
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const benchWidth = 130; // X ∈ [-40, +90]
    const benchDepth = 56;  // Z ∈ [-28, +28]
    const benchCenterX = 25;

    const gridTexture = createLabGridTexture(benchWidth, benchDepth, maxAniso);
    const benchTopMat = new THREE.MeshStandardMaterial({
      map: gridTexture,
      roughness: 0.76,
      metalness: 0.04,
      envMapIntensity: 0.45,
    });

    const benchTopGeo = new THREE.BoxGeometry(benchWidth, 1.8, benchDepth);
    const benchTop = new THREE.Mesh(benchTopGeo, [
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.2 }),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.2 }),
      benchTopMat, // +Y face at Y = 0.00
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 }),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.2 }),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.2 }),
    ]);
    benchTop.position.set(benchCenterX, -0.9, 0);
    benchTop.receiveShadow = true;
    scene.add(benchTop);

    const floorPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(500, 500),
      new THREE.MeshStandardMaterial({ color: 0xe6ebf0, roughness: 0.92, metalness: 0.0 })
    );
    floorPlane.rotation.x = -Math.PI / 2;
    floorPlane.position.y = -1.82;
    scene.add(floorPlane);

    // Build Experiment Objects
    const shadowTex = createContactShadowTexture();
    const woodRig = createWoodBlock(maxAniso, shadowTex);
    woodRig.root.position.set(WOOD_START_X, 0, WOOD_Z);
    scene.add(woodRig.root);

    const carRig = createRollsRoycePhantom(maxAniso, shadowTex);
    carRig.root.position.set(CAR_START_X, 0, CAR_Z);
    scene.add(carRig.root);

    // Dimension Guides (12×6×3 cm & 27×10×8 cm)
    const dimGuides = createDimensionGuides();
    dimGuides.woodGroup.position.set(WOOD_START_X, 0, WOOD_Z);
    dimGuides.carGroup.position.set(CAR_START_X, 0, CAR_Z);
    dimGuides.setVisible(propsRef.current.showDimensions);
    scene.add(dimGuides.woodGroup, dimGuides.carGroup);

    // Pull-Back Tension Bar
    const pullBackBarGroup = new THREE.Group();
    pullBackBarGroup.visible = false;
    const pullTrackMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 0.8),
      new THREE.MeshBasicMaterial({
        color: 0xd97706,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
      })
    );
    pullTrackMesh.rotation.x = -Math.PI / 2;
    pullTrackMesh.position.y = 0.05;
    const pullTipCone = new THREE.Mesh(
      new THREE.ConeGeometry(0.65, 1.3, 12),
      new THREE.MeshBasicMaterial({ color: 0xd97706 })
    );
    pullTipCone.rotation.z = -Math.PI / 2;
    pullTipCone.position.y = 0.08;
    pullBackBarGroup.add(pullTrackMesh, pullTipCone);
    scene.add(pullBackBarGroup);

    // Equal Force Arrows during push
    const pushArrowsGroup = new THREE.Group();
    pushArrowsGroup.visible = false;
    const buildForceArrow = (z: number, y: number) => {
      const g = new THREE.Group();
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.18, 4.0, 12),
        new THREE.MeshBasicMaterial({ color: 0x0284c7 })
      );
      shaft.rotation.z = Math.PI / 2;
      shaft.position.set(2.0, y, 0);
      const head = new THREE.Mesh(
        new THREE.ConeGeometry(0.48, 1.1, 14),
        new THREE.MeshBasicMaterial({ color: 0x0284c7 })
      );
      head.rotation.z = -Math.PI / 2;
      head.position.set(4.3, y, 0);
      g.add(shaft, head);
      g.position.z = z;
      return g;
    };
    const woodForceArrow = buildForceArrow(WOOD_Z, 1.5);
    const carForceArrow = buildForceArrow(CAR_Z, 2.8);
    pushArrowsGroup.add(woodForceArrow, carForceArrow);
    scene.add(pushArrowsGroup);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(-1, 2.5, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 16;
    controls.maxDistance = 120;
    controls.minPolarAngle = 0.06;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.update();

    controls.addEventListener('start', () => {
      simRef.current.cameraTweenActive = false;
      requestRender();
    });
    controls.addEventListener('change', () => {
      requestRender();
    });

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Raycasting for Pull-Back Car Mechanism
    const raycaster = new THREE.Raycaster();
    let activePointerId: number | null = null;
    let lastHoverCheck = 0;

    const updateNDC = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      _mouseNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _mouseNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      updateNDC(e.clientX, e.clientY);
      raycaster.setFromCamera(_mouseNDC, camera);
      const hits = raycaster.intersectObject(carRig.hitProxy, false);

      if (hits.length > 0 && raycaster.ray.intersectPlane(_groundPlane, _hitPoint)) {
        const s = simRef.current;
        activePointerId = e.pointerId;
        renderer.domElement.setPointerCapture(e.pointerId);
        controls.enabled = false;
        s.isPullingBack = true;
        s.carVx = 0;
        s.pullStartPointerX = _hitPoint.x;
        s.pullStartCarX = s.carX;
        s.pullBackDist = 0;
        renderer.domElement.style.cursor = 'grabbing';
        requestRender();
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const s = simRef.current;
      if (s.isPullingBack && e.pointerId === activePointerId) {
        updateNDC(e.clientX, e.clientY);
        raycaster.setFromCamera(_mouseNDC, camera);
        if (raycaster.ray.intersectPlane(_groundPlane, _hitPoint)) {
          const deltaPointerX = _hitPoint.x - s.pullStartPointerX;
          const targetX = THREE.MathUtils.clamp(
            s.pullStartCarX + deltaPointerX,
            Math.max(BENCH_MIN_X, s.pullStartCarX - 20),
            s.pullStartCarX
          );
          const dx = targetX - s.carX;
          s.carX = targetX;
          s.pullBackDist = Math.max(0, s.pullStartCarX - s.carX);
          carRig.spinWheelsByDeltaX(dx);
          requestRender();
        }
        return;
      }

      const now = performance.now();
      if (now - lastHoverCheck > 60) {
        lastHoverCheck = now;
        updateNDC(e.clientX, e.clientY);
        raycaster.setFromCamera(_mouseNDC, camera);
        const hits = raycaster.intersectObject(carRig.hitProxy, false);
        renderer.domElement.style.cursor = hits.length > 0 ? 'grab' : 'default';
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const s = simRef.current;
      if (s.isPullingBack && e.pointerId === activePointerId) {
        try {
          renderer.domElement.releasePointerCapture(e.pointerId);
        } catch {
          // Ignore
        }
        activePointerId = null;
        s.isPullingBack = false;
        controls.enabled = true;
        renderer.domElement.style.cursor = 'default';

        if (s.pullBackDist > 0.6) {
          s.carVx = Math.min(86, s.pullBackDist * 4.3);
        }
        s.pullBackDist = 0;
        requestRender();
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerUp);

    const updateProjectedDimensionLabels = () => {
      const { showDimensions: visible, woodOnEdge: onEdge } = propsRef.current;
      const containerEl = labelsContainerRef.current;
      if (!containerEl) return;
      containerEl.style.display = visible ? 'block' : 'none';
      if (!visible) return;

      const s = simRef.current;
      const anchors: DimensionLabelAnchor[] = dimGuides.getAnchors(
        s.woodX,
        WOOD_Z,
        s.carX,
        CAR_Z,
        onEdge
      );

      const width = container.clientWidth;
      const height = container.clientHeight;

      for (const anchor of anchors) {
        const el = labelElsRef.current.get(anchor.id);
        if (!el) continue;

        _projVec.copy(anchor.worldPos).project(camera);
        if (_projVec.z > 1) {
          el.style.opacity = '0';
          continue;
        }
        const sx = (_projVec.x * 0.5 + 0.5) * width;
        const sy = (-_projVec.y * 0.5 + 0.5) * height;
        el.style.opacity = '1';
        el.style.transform = `translate3d(${sx}px, ${sy}px, 0) translate(-50%, -50%)`;

        const mainSpan = el.querySelector('[data-main]') as HTMLElement | null;
        if (mainSpan && mainSpan.textContent !== anchor.text) {
          mainSpan.textContent = anchor.text;
        }
        const subSpan = el.querySelector('[data-sub]') as HTMLElement | null;
        if (subSpan && anchor.subText && subSpan.textContent !== anchor.subText) {
          subSpan.textContent = anchor.subText;
        }
      }
    };

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let lastTime = performance.now();
    let lastStatsEmit = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function stepSimulation(dt: number): boolean {
      const s = simRef.current;
      const { woodOnEdge: targetOnEdge, doorsOpen: targetDoorsOpen, showDimensions: showDims } =
        propsRef.current;

      let stillMoving = false;

      const targetWoodAngle = targetOnEdge ? Math.PI / 2 : 0;
      if (Math.abs(s.woodAngle - targetWoodAngle) > 0.001) {
        s.woodAngle = THREE.MathUtils.damp(s.woodAngle, targetWoodAngle, 10, dt);
        stillMoving = true;
      } else {
        s.woodAngle = targetWoodAngle;
      }
      woodRig.setTiltAngle(s.woodAngle);

      const targetDoor = targetDoorsOpen ? 1 : 0;
      if (Math.abs(s.doorProgress - targetDoor) > 0.001) {
        s.doorProgress = THREE.MathUtils.damp(s.doorProgress, targetDoor, 8.5, dt);
        stillMoving = true;
      } else {
        s.doorProgress = targetDoor;
      }
      carRig.setDoorOpenProgress(s.doorProgress);

      // Wood sliding physics (high sliding friction: a = -46 cm/s²)
      if (Math.abs(s.woodVx) > 0.05) {
        const prevX = s.woodX;
        const sign = Math.sign(s.woodVx);
        const decel = 46.0;
        const nextVx = s.woodVx - sign * decel * dt;
        if (Math.sign(nextVx) !== sign) {
          s.woodVx = 0;
        } else {
          s.woodVx = nextVx;
          s.woodX = THREE.MathUtils.clamp(prevX + s.woodVx * dt, BENCH_MIN_X, BENCH_MAX_X);
          if (s.woodX === BENCH_MAX_X || s.woodX === BENCH_MIN_X) s.woodVx = 0;
          stillMoving = true;
        }
      }

      // Rolls-Royce 1:20 (~700g) rolling physics (smooth low rolling friction: a = -6.4 cm/s²)
      if (!s.isPullingBack && Math.abs(s.carVx) > 0.05) {
        const prevX = s.carX;
        const sign = Math.sign(s.carVx);
        const decel = 6.4;
        const nextVx = s.carVx - sign * decel * dt;
        if (Math.sign(nextVx) !== sign) {
          s.carVx = 0;
        } else {
          s.carVx = nextVx;
          s.carX = THREE.MathUtils.clamp(prevX + s.carVx * dt, BENCH_MIN_X, BENCH_MAX_X);
          const dx = s.carX - prevX;
          carRig.spinWheelsByDeltaX(dx);
          if (s.carX === BENCH_MAX_X || s.carX === BENCH_MIN_X) s.carVx = 0;
          stillMoving = true;
        }
      }

      woodRig.root.position.set(s.woodX, 0, WOOD_Z);
      carRig.root.position.set(s.carX, 0, CAR_Z);
      if (s.needsWheelReset) {
        carRig.resetWheelRotation();
        s.needsWheelReset = false;
      }

      dimGuides.setVisible(showDims);
      dimGuides.updateWoodDimensions(targetOnEdge);
      dimGuides.woodGroup.position.set(s.woodX, 0, WOOD_Z);
      dimGuides.carGroup.position.set(s.carX, 0, CAR_Z);

      if (s.isPullingBack && s.pullBackDist > 0.25) {
        pullBackBarGroup.visible = true;
        const barLen = s.pullBackDist;
        pullTrackMesh.scale.set(barLen, 1, 1);
        pullTrackMesh.position.set(s.carX + 13.8 + barLen * 0.5, 0.05, CAR_Z);
        pullTipCone.position.set(s.carX + 13.8 + barLen + 0.6, 0.08, CAR_Z);
      } else {
        pullBackBarGroup.visible = false;
      }

      if (s.forceArrowTimer > 0) {
        s.forceArrowTimer = Math.max(0, s.forceArrowTimer - dt);
        pushArrowsGroup.visible = s.forceArrowTimer > 0;
        woodForceArrow.position.set(s.woodX + 6.5, 0, WOOD_Z);
        carForceArrow.position.set(s.carX + 13.9, 0, CAR_Z);
        stillMoving = true;
      } else {
        pushArrowsGroup.visible = false;
      }

      if (s.cameraTweenActive) {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _camPosTarget.x, 7, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _camPosTarget.y, 7, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _camPosTarget.z, 7, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, _camTargetTarget.x, 7, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, _camTargetTarget.y, 7, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, _camTargetTarget.z, 7, dt);

        if (
          camera.position.distanceTo(_camPosTarget) < 0.08 &&
          controls.target.distanceTo(_camTargetTarget) < 0.05
        ) {
          camera.position.copy(_camPosTarget);
          controls.target.copy(_camTargetTarget);
          s.cameraTweenActive = false;
        } else {
          stillMoving = true;
        }
      }

      const controlsChanged = controls.update();
      if (controlsChanged) stillMoving = true;

      const now = performance.now();
      if (now - lastStatsEmit > 65 || !stillMoving) {
        lastStatsEmit = now;
        propsRef.current.onStatsChange({
          woodDistCm: Number((s.woodX - WOOD_START_X).toFixed(1)),
          carDistCm: Number((s.carX - CAR_START_X).toFixed(1)),
          woodSpeedCmS: Number(Math.abs(s.woodVx).toFixed(1)),
          carSpeedCmS: Number(Math.abs(s.carVx).toFixed(1)),
          pullBackPercent: Math.round((s.pullBackDist / 20) * 100),
          isPullingBack: s.isPullingBack,
          isAnimating: stillMoving,
        });
      }

      return stillMoving;
    }

    function requestRender() {
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        renderDirty = false;
        const now = performance.now();
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;

        const keepGoing = stepSimulation(dt);
        renderer.render(scene, camera);
        updateProjectedDimensionLabels();

        const done = () => {
          renderBusy = false;
          if (keepGoing || renderDirty || simRef.current.needsRender) {
            simRef.current.needsRender = false;
            requestRender();
          }
        };

        if (isSoftwareGl) {
          afterDraw(done);
        } else {
          done();
        }
      });
    }

    simRef.current.requestRenderFn = requestRender;
    requestRender();

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w === 0 || h === 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };
    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

      controls.dispose();
      envRT.dispose();
      gridTexture.dispose();
      shadowTex.dispose();

      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });

      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (webglError) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-[#edf1f5] text-slate-700 p-6">
        <div className="max-w-md text-center space-y-2">
          <p className="text-base font-semibold text-slate-900">
            Không thể khởi tạo khung hình 3D WebGL
          </p>
          <p className="text-sm text-slate-600">
            Vui lòng bật tăng tốc phần cứng trình duyệt hoặc tải lại trang để tiếp tục mô phỏng.
          </p>
        </div>
      </div>
    );
  }

  const labelDefs = [
    { id: 'wood-length', defaultText: 'Dài: 12 cm', defaultSub: 'Đáy 12×6 = 72 cm²', tone: 'wood' },
    { id: 'wood-width', defaultText: 'Rộng: 6 cm', tone: 'wood' },
    { id: 'wood-height', defaultText: 'Cao: 3 cm', tone: 'wood' },
    { id: 'car-length', defaultText: 'Dài: 27 cm', defaultSub: 'Rolls-Royce 1:20 · ~700 g', tone: 'car' },
    { id: 'car-width', defaultText: 'Rộng: 10 cm', tone: 'car' },
    { id: 'car-height', defaultText: 'Cao: 8 cm', tone: 'car' },
  ] as const;

  return (
    <div className="relative w-full h-full overflow-hidden">
      <div ref={containerRef} className="w-full h-full" />

      <div
        ref={labelsContainerRef}
        className="pointer-events-none fixed inset-0 z-10 overflow-hidden"
        style={{ display: showDimensions ? 'block' : 'none' }}
      >
        {labelDefs.map((item) => (
          <div
            key={item.id}
            ref={(el) => {
              if (el) labelElsRef.current.set(item.id, el);
              else labelElsRef.current.delete(item.id);
            }}
            className={`absolute top-0 left-0 px-2.5 py-1 rounded-md border text-[11px] font-mono tabular-nums leading-tight shadow-sm whitespace-nowrap ${
              item.tone === 'wood'
                ? 'bg-[#fffbeb]/95 border-amber-700/35 text-amber-950'
                : 'bg-slate-900/92 border-slate-700 text-amber-100'
            }`}
            style={{ opacity: 0 }}
          >
            <div data-main className="font-semibold">
              {item.defaultText}
            </div>
            {'defaultSub' in item && item.defaultSub && (
              <div data-sub className="text-[10px] opacity-85 font-sans">
                {item.defaultSub}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
});

LabSimulationCanvas.displayName = 'LabSimulationCanvas';
