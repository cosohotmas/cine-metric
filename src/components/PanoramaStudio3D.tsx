import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import * as THREE from "three";
import { CSS3DObject, CSS3DRenderer } from "three/addons/renderers/CSS3DRenderer.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
} from "lucide-react";

export interface StudioWallDef {
  id: string;
  shortLabel: string;
  title: string;
  subtitle: string;
  fullBleed?: boolean;
  render: () => ReactNode;
}

interface PanoramaStudio3DProps {
  walls: StudioWallDef[];
  activeIndex: number;
  onActiveIndexChange: (index: number) => void;
}

// Regular N-sided seamless LED volume dimensions (touching edge-to-edge at computed panelDist)
const SCREEN_W = 1570;
const SCREEN_H_BASE = 870;
const SCREEN_CENTER_Y_BASE = 460;

function computePanelDistance(wallCount: number): number {
  const halfStep = Math.PI / Math.max(wallCount, 3);
  return Math.round(SCREEN_W / (2 * Math.tan(halfStep))) + 4;
}

function computeResponsiveScreenHeight(viewportW: number, viewportH: number): number {
  const aspect = Math.max(viewportW / Math.max(viewportH, 320), 0.75);
  return Math.round(THREE.MathUtils.clamp(SCREEN_W / aspect, 600, 1480));
}

type ViewScaleMode = "stage" | "focus" | "panorama";

// Pre-allocated scratch math helpers — zero allocations inside animation loop
const _lookTarget = new THREE.Vector3();
const _forwardDir = new THREE.Vector3();

function detectSoftwareWebGL(): { supported: boolean; isSoftwareGl: boolean } {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2", { failIfMajorPerformanceCaveat: false });
    if (!gl) {
      const gl1 = canvas.getContext("webgl");
      if (!gl1) return { supported: false, isSoftwareGl: false };
      gl1.getExtension("WEBGL_lose_context")?.loseContext();
      return { supported: true, isSoftwareGl: false };
    }
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    const rendererStr = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? "") : "";
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return { supported: true, isSoftwareGl };
  } catch {
    return { supported: false, isSoftwareGl: false };
  }
}

function createVirtualStageFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;

    // Glossy basalt stage floor with warm rose-amber ambient light bounce near the curved LED wall
    const grad = ctx.createRadialGradient(cx, cy, 80, cx, cy, size * 0.5);
    grad.addColorStop(0, "#1A1317");
    grad.addColorStop(0.55, "#23171B");
    grad.addColorStop(0.8, "#3B2227");
    grad.addColorStop(0.93, "#2A181D");
    grad.addColorStop(1, "#0E0A0C");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Subtle dark stage deck tile seams
    ctx.strokeStyle = "rgba(255, 232, 220, 0.035)";
    ctx.lineWidth = 1.5;
    const gridStep = size / 16;
    for (let i = 1; i < 16; i++) {
      const p = i * gridStep;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }

    // Subtle concentric floor reflection rings
    [220, 360, 442].forEach((r) => {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(240, 148, 114, 0.08)";
      ctx.lineWidth = 2;
      ctx.stroke();
    });
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

function buildStudioOverheadTrussAndCanopy(panelDist: number, wallCount: number, stepAngle: number): THREE.Group {
  const group = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({
    color: "#1B1518",
    roughness: 0.48,
    metalness: 0.72,
  });
  const softboxMat = new THREE.MeshStandardMaterial({
    color: "#FFF1E6",
    emissive: "#FFD0B0",
    emissiveIntensity: 0.85,
    roughness: 0.35,
    metalness: 0.05,
  });
  const warmAccentMat = new THREE.MeshStandardMaterial({
    color: "#F09472",
    emissive: "#E0647B",
    emissiveIntensity: 0.5,
    roughness: 0.3,
  });

  const ceilingY = SCREEN_CENTER_Y_BASE + SCREEN_H_BASE / 2 + 52;

  // Central Glowing Warm Softbox Diffuser Panel (inspired by Virtual Production Studio ceiling)
  const canopyFrame = new THREE.Mesh(new THREE.BoxGeometry(1080, 26, 880), steelMat);
  canopyFrame.position.set(0, ceilingY + 60, -180);
  group.add(canopyFrame);

  const canopyPanel = new THREE.Mesh(new THREE.PlaneGeometry(980, 780), softboxMat);
  canopyPanel.rotation.x = Math.PI / 2;
  canopyPanel.position.set(0, ceilingY + 46, -180);
  group.add(canopyPanel);

  // Overhead Dark Steel Truss Grid & Beams
  const beamGeoLong = new THREE.BoxGeometry(3400, 24, 24);
  [-840, -280, 280, 840].forEach((zPos) => {
    const beam = new THREE.Mesh(beamGeoLong, steelMat);
    beam.position.set(0, ceilingY + 95, zPos);
    group.add(beam);
  });

  const beamGeoCross = new THREE.BoxGeometry(24, 24, 3400);
  [-880, -360, 360, 880].forEach((xPos) => {
    const beam = new THREE.Mesh(beamGeoCross, steelMat);
    beam.position.set(xPos, ceilingY + 95, 0);
    group.add(beam);
  });

  // Curved LED Volume Perimeter Upper Fascia Rings
  const cornerRadius = panelDist / Math.cos(stepAngle / 2);
  const upperFascia = new THREE.Mesh(
    new THREE.TorusGeometry(cornerRadius - 10, 14, 12, wallCount),
    steelMat
  );
  upperFascia.rotation.x = Math.PI / 2;
  upperFascia.rotation.z = stepAngle / 2;
  upperFascia.position.y = SCREEN_CENTER_Y_BASE + SCREEN_H_BASE / 2 + 16;
  group.add(upperFascia);

  const upperLightRim = new THREE.Mesh(
    new THREE.TorusGeometry(cornerRadius - 22, 4.5, 10, wallCount),
    warmAccentMat
  );
  upperLightRim.rotation.x = Math.PI / 2;
  upperLightRim.rotation.z = stepAngle / 2;
  upperLightRim.position.y = SCREEN_CENTER_Y_BASE + SCREEN_H_BASE / 2 + 8;
  group.add(upperLightRim);

  return group;
}

export function PanoramaStudio3D({
  walls,
  activeIndex,
  onActiveIndexChange,
}: PanoramaStudio3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const webglMountRef = useRef<HTMLDivElement>(null);
  const cssMountRef = useRef<HTMLDivElement>(null);
  const flatStageRef = useRef<HTMLDivElement>(null);

  const [portalEls, setPortalEls] = useState<HTMLDivElement[]>([]);
  const [viewScaleMode, setViewScaleMode] = useState<ViewScaleMode>("focus");
  const [autoTour, setAutoTour] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(true);
  const [webglActive, setWebglActive] = useState(true);
  const [isDragging, setIsDragging] = useState(false);

  const wallCount = walls.length || 6;
  const stepAngle = (Math.PI * 2) / wallCount;

  // Refs synced into animation loop
  const targetYawRef = useRef(activeIndex * stepAngle);
  const targetPitchRef = useRef(0);
  const viewScaleModeRef = useRef<ViewScaleMode>(viewScaleMode);
  const autoTourRef = useRef(autoTour);
  const activeIndexRef = useRef(activeIndex);
  const onActiveIndexChangeRef = useRef(onActiveIndexChange);
  const suppressClickUntilRef = useRef(0);

  useEffect(() => {
    viewScaleModeRef.current = viewScaleMode;
  }, [viewScaleMode]);

  useEffect(() => {
    autoTourRef.current = autoTour;
  }, [autoTour]);

  useEffect(() => {
    onActiveIndexChangeRef.current = onActiveIndexChange;
  }, [onActiveIndexChange]);

  // Smoothly rotate yaw to requested LED wall segment
  useEffect(() => {
    if (activeIndex === activeIndexRef.current) return;
    activeIndexRef.current = activeIndex;

    const desiredAngle = activeIndex * stepAngle;
    const currentYaw = targetYawRef.current;
    let diff = desiredAngle - currentYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    targetYawRef.current = currentYaw + diff;
    targetPitchRef.current = 0;
  }, [activeIndex, stepAngle]);

  useEffect(() => {
    const container = containerRef.current;
    const webglMount = webglMountRef.current;
    const cssMount = cssMountRef.current;
    const flatStage = flatStageRef.current;
    if (!container || !webglMount || !cssMount || !flatStage) return;

    const { supported, isSoftwareGl } = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer | null = null;

    if (supported) {
      const initW = Math.max(container.clientWidth, 320);
      const initH = Math.max(container.clientHeight, 320);
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: !isSoftwareGl,
          powerPreference: "high-performance",
          alpha: false,
        });
        renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(initW, initH, false);
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.08;
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.shadowMap.enabled = !isSoftwareGl;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        renderer.domElement.style.display = "block";
        renderer.domElement.style.width = "100%";
        renderer.domElement.style.height = "100%";
        webglMount.appendChild(renderer.domElement);
      } catch {
        renderer = null;
      }
    }

    if (!renderer) {
      setWebglActive(false);
      webglMount.style.visibility = "hidden";
      cssMount.style.visibility = "hidden";
      flatStage.style.visibility = "visible";
      flatStage.style.pointerEvents = "auto";

      const fallbackEls: HTMLDivElement[] = [];
      for (let i = 0; i < wallCount; i++) {
        const el = document.createElement("div");
        el.style.position = "absolute";
        el.style.inset = "0";
        el.style.width = "100%";
        el.style.height = "100%";
        el.style.display = i === activeIndexRef.current ? "block" : "none";
        el.dataset.wallIndex = String(i);
        flatStage.appendChild(el);
        fallbackEls.push(el);
      }
      setPortalEls(fallbackEls);

      return () => {
        flatStage.replaceChildren();
        setPortalEls([]);
      };
    }

    setWebglActive(true);

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);

    const cssRenderer = new CSS3DRenderer();
    cssRenderer.setSize(width, height);
    cssRenderer.domElement.style.position = "absolute";
    cssRenderer.domElement.style.inset = "0";
    cssRenderer.domElement.style.pointerEvents = "none";
    cssMount.appendChild(cssRenderer.domElement);

    const webglScene = new THREE.Scene();
    webglScene.background = new THREE.Color("#100B0E");
    webglScene.fog = new THREE.FogExp2("#100B0E", 0.00018);

    const cssScene = new THREE.Scene();

    const panelDist = computePanelDistance(wallCount);
    let dynamicScreenH = computeResponsiveScreenHeight(width, height);
    let dynamicCenterY = dynamicScreenH / 2 + 25;

    const fov = 48;
    const fovRad = THREE.MathUtils.degToRad(fov);
    const initialAspect = Math.max(width / height, 0.75);
    const initialFocusDist = Math.max(
      dynamicScreenH / (2 * Math.tan(fovRad / 2)),
      SCREEN_W / (2 * Math.tan(fovRad / 2) * initialAspect)
    );
    const initialCamOffset = panelDist - initialFocusDist;

    const camera = new THREE.PerspectiveCamera(fov, width / height, 20, 9500);
    camera.position.set(0, dynamicCenterY, -initialCamOffset);

    // Studio IBL Environment
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    webglScene.environment = envRT.texture;
    roomEnv.dispose();

    const hemiLight = new THREE.HemisphereLight("#FFEBE0", "#1E1418", 0.95);
    webglScene.add(hemiLight);

    const overheadKey = new THREE.DirectionalLight("#FFE4D1", 1.75);
    overheadKey.position.set(420, 1450, 380);
    overheadKey.castShadow = !isSoftwareGl;
    overheadKey.shadow.mapSize.set(2048, 2048);
    overheadKey.shadow.camera.near = 100;
    overheadKey.shadow.camera.far = 3600;
    overheadKey.shadow.camera.left = -1600;
    overheadKey.shadow.camera.right = 1600;
    overheadKey.shadow.camera.top = 1600;
    overheadKey.shadow.camera.bottom = -1600;
    webglScene.add(overheadKey);

    const bounceLight = new THREE.PointLight("#E87A90", 2.2, 2600, 1.4);
    bounceLight.position.set(0, 360, 0);
    webglScene.add(bounceLight);

    // Glossy Basalt Virtual Stage Floor (y = 0)
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const floorTex = createVirtualStageFloorTexture(maxAniso);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.24,
      metalness: 0.45,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    const floorMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(panelDist + 590, panelDist + 640, 30, 72),
      floorMat
    );
    floorMesh.position.y = -15;
    floorMesh.receiveShadow = true;
    webglScene.add(floorMesh);

    const cornerRadius = panelDist / Math.cos(stepAngle / 2);
    const lowerPlinthRim = new THREE.Mesh(
      new THREE.TorusGeometry(cornerRadius - 12, 12, 12, wallCount),
      new THREE.MeshStandardMaterial({
        color: "#1B1518",
        roughness: 0.48,
        metalness: 0.72,
      })
    );
    lowerPlinthRim.rotation.x = Math.PI / 2;
    lowerPlinthRim.rotation.z = stepAngle / 2;
    lowerPlinthRim.position.y = 12;
    webglScene.add(lowerPlinthRim);

    // Subtle glowing floor bounce halo directly inside the LED Volume curve
    const floorBounceHalo = new THREE.Mesh(
      new THREE.RingGeometry(panelDist - 160, panelDist + 10, 64),
      new THREE.MeshBasicMaterial({
        color: "#D86B82",
        transparent: true,
        opacity: 0.09,
        side: THREE.DoubleSide,
      })
    );
    floorBounceHalo.rotation.x = -Math.PI / 2;
    floorBounceHalo.position.y = 1.5;
    webglScene.add(floorBounceHalo);

    // Overhead Studio Rigging, Steel Trusses, & Glowing Warm Ceiling LED Diffuser
    const overheadRig = buildStudioOverheadTrussAndCanopy(panelDist, wallCount, stepAngle);
    overheadRig.position.y = dynamicScreenH - SCREEN_H_BASE;
    webglScene.add(overheadRig);

    // Seamless Backing Shell behind the N edge-to-edge LED Panels
    const backingMat = new THREE.MeshStandardMaterial({
      color: "#120D10",
      roughness: 0.55,
      metalness: 0.4,
    });
    const backingGeo = new THREE.BoxGeometry(SCREEN_W + 4, SCREEN_H_BASE + 30, 24);
    const floorStripGeo = new THREE.BoxGeometry(SCREEN_W - 20, 4, 8);

    const wrapperEls: HTMLDivElement[] = [];
    const createdEls: HTMLDivElement[] = [];
    const backingMeshes: THREE.Mesh[] = [];
    const cssObjects: CSS3DObject[] = [];
    const floorGlowMats: THREE.MeshStandardMaterial[] = [];

    for (let i = 0; i < wallCount; i++) {
      const theta = i * stepAngle;
      const wx = Math.sin(theta) * panelDist;
      const wz = -Math.cos(theta) * panelDist;

      const panelBackGroup = new THREE.Group();
      panelBackGroup.position.set(wx, 0, wz);
      panelBackGroup.rotation.y = -theta;

      const backing = new THREE.Mesh(backingGeo, backingMat);
      backing.scale.y = (dynamicScreenH + 30) / (SCREEN_H_BASE + 30);
      backing.position.set(0, dynamicCenterY, -14);
      backingMeshes.push(backing);
      panelBackGroup.add(backing);

      const floorGlowMat = new THREE.MeshStandardMaterial({
        color: "#F09472",
        emissive: "#E0647B",
        emissiveIntensity: i === activeIndexRef.current ? 1.15 : 0.25,
        roughness: 0.25,
      });
      floorGlowMats.push(floorGlowMat);

      const bottomLightLine = new THREE.Mesh(floorStripGeo, floorGlowMat);
      bottomLightLine.position.set(0, 20, 2);
      panelBackGroup.add(bottomLightLine);

      webglScene.add(panelBackGroup);

      // Edge-to-Edge Seamless CSS3D LED Screen Wrapper + Detachable 2D Portal Surface
      const wrapperEl = document.createElement("div");
      wrapperEl.style.width = `${SCREEN_W}px`;
      wrapperEl.style.height = `${dynamicScreenH}px`;
      wrapperEl.style.backfaceVisibility = "hidden";
      wrapperEl.style.webkitBackfaceVisibility = "hidden";
      wrapperEl.style.pointerEvents = "auto";
      wrapperEl.dataset.wallIndex = String(i);
      wrapperEls.push(wrapperEl);

      const screenEl = document.createElement("div");
      screenEl.style.width = "100%";
      screenEl.style.height = "100%";
      screenEl.style.pointerEvents = "auto";
      screenEl.dataset.wallIndex = String(i);
      wrapperEl.appendChild(screenEl);
      createdEls.push(screenEl);

      const cssObj = new CSS3DObject(wrapperEl);
      cssObj.position.set(wx, dynamicCenterY, wz);
      cssObj.rotation.y = -theta;
      cssObjects.push(cssObj);
      cssScene.add(cssObj);
    }

    let flatActiveIdx = -1;
    let lastSettled: boolean | null = null;

    const syncFlatStage = (isSettled: boolean, idx: number) => {
      if (isSettled) {
        if (flatActiveIdx !== idx || lastSettled !== true) {
          if (flatActiveIdx !== -1 && flatActiveIdx !== idx && createdEls[flatActiveIdx]) {
            const prevEl = createdEls[flatActiveIdx];
            prevEl.style.position = "";
            prevEl.style.inset = "";
            wrapperEls[flatActiveIdx]?.appendChild(prevEl);
          }
          const nextEl = createdEls[idx];
          if (nextEl) {
            nextEl.style.position = "absolute";
            nextEl.style.inset = "0";
            nextEl.style.width = "100%";
            nextEl.style.height = "100%";
            nextEl.style.visibility = "visible";
            nextEl.style.pointerEvents = "auto";
            if (nextEl.parentNode !== flatStage) {
              flatStage.appendChild(nextEl);
            }
          }
          flatStage.style.visibility = "visible";
          flatStage.style.pointerEvents = "auto";
          cssMount.style.visibility = "hidden";
          webglMount.style.visibility = "hidden";
          flatActiveIdx = idx;
          lastSettled = true;
        }
      } else if (lastSettled !== false) {
        if (flatActiveIdx !== -1 && createdEls[flatActiveIdx]) {
          const prevEl = createdEls[flatActiveIdx];
          prevEl.style.position = "";
          prevEl.style.inset = "";
          prevEl.style.width = "100%";
          prevEl.style.height = "100%";
          wrapperEls[flatActiveIdx]?.appendChild(prevEl);
        }
        flatActiveIdx = -1;
        flatStage.style.visibility = "hidden";
        flatStage.style.pointerEvents = "none";
        cssMount.style.visibility = "visible";
        webglMount.style.visibility = "visible";
        lastSettled = false;
      }
    };

    targetYawRef.current = activeIndexRef.current * stepAngle;
    targetPitchRef.current = 0;
    syncFlatStage(viewScaleModeRef.current === "focus", activeIndexRef.current);

    setPortalEls(createdEls);

    // 360° VR Panorama Drag-to-Look & Click-Side-Wing-to-Rotate
    let pointerDown = false;
    let dragged = false;
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastY = 0;

    const isInteractiveFormField = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        Boolean(target.closest("[data-no-pan]"))
      );
    };

    const onPointerDown = (ev: PointerEvent) => {
      if (ev.button !== 0) return;
      if (isInteractiveFormField(ev.target)) return;
      pointerDown = true;
      dragged = false;
      startX = ev.clientX;
      startY = ev.clientY;
      lastX = ev.clientX;
      lastY = ev.clientY;
    };

    const onPointerMove = (ev: PointerEvent) => {
      if (!pointerDown) return;
      const totalDist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
      if (!dragged && totalDist > 8) {
        dragged = true;
        setIsDragging(true);
        autoTourRef.current = false;
        setAutoTour(false);
      }
      if (dragged) {
        const dx = ev.clientX - lastX;
        const dy = ev.clientY - lastY;
        lastX = ev.clientX;
        lastY = ev.clientY;
        targetYawRef.current -= dx * 0.0028;
        targetPitchRef.current = THREE.MathUtils.clamp(
          targetPitchRef.current + dy * 0.0018,
          -0.2,
          0.22
        );
      }
    };

    const onPointerUp = (ev: PointerEvent) => {
      if (!pointerDown) return;
      pointerDown = false;
      if (dragged) {
        setIsDragging(false);
        suppressClickUntilRef.current = performance.now() + 90;
        const normYaw = ((targetYawRef.current % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        const nearestIdx = Math.round(normYaw / stepAngle) % wallCount;
        if (nearestIdx !== activeIndexRef.current) {
          activeIndexRef.current = nearestIdx;
          onActiveIndexChangeRef.current(nearestIdx);
        }
      } else {
        // Clicking an angled side wing smoothly turns it to center front!
        const targetEl = ev.target instanceof HTMLElement ? ev.target.closest("[data-wall-index]") : null;
        if (targetEl instanceof HTMLElement) {
          const clickedIdx = Number(targetEl.dataset.wallIndex);
          if (!Number.isNaN(clickedIdx) && clickedIdx !== activeIndexRef.current) {
            ev.stopPropagation();
            ev.preventDefault();
            activeIndexRef.current = clickedIdx;
            const desiredAngle = clickedIdx * stepAngle;
            let diff = desiredAngle - targetYawRef.current;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            targetYawRef.current += diff;
            targetPitchRef.current = 0;
            onActiveIndexChangeRef.current(clickedIdx);
          }
        }
      }
      dragged = false;
    };

    const onClickCapture = (ev: MouseEvent) => {
      if (performance.now() < suppressClickUntilRef.current) {
        ev.stopPropagation();
        ev.preventDefault();
      }
    };

    container.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    container.addEventListener("click", onClickCapture, true);

    let currentWidth = width;
    let currentHeight = height;
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        currentWidth = Math.max(entry.contentRect.width, 300);
        currentHeight = Math.max(entry.contentRect.height, 300);
        dynamicScreenH = computeResponsiveScreenHeight(currentWidth, currentHeight);
        dynamicCenterY = dynamicScreenH / 2 + 25;

        overheadRig.position.y = dynamicScreenH - SCREEN_H_BASE;
        const backingScaleY = (dynamicScreenH + 30) / (SCREEN_H_BASE + 30);
        for (let i = 0; i < wrapperEls.length; i++) {
          wrapperEls[i].style.height = `${dynamicScreenH}px`;
          backingMeshes[i].scale.y = backingScaleY;
          backingMeshes[i].position.y = dynamicCenterY;
          cssObjects[i].position.y = dynamicCenterY;
        }

        camera.aspect = currentWidth / currentHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(currentWidth, currentHeight, false);
        cssRenderer.setSize(currentWidth, currentHeight);
      }
    });
    resizeObserver.observe(container);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      syncFlatStage(true, activeIndexRef.current);
    };
    const onContextRestored = () => {
      syncFlatStage(
        viewScaleModeRef.current === "focus" && !dragged && !autoTourRef.current,
        activeIndexRef.current
      );
    };
    renderer.domElement.addEventListener("webglcontextlost", onContextLost);
    renderer.domElement.addEventListener("webglcontextrestored", onContextRestored);

    let rafId = 0;
    let fenceTimeoutId = 0;
    let lastTime = performance.now();
    let currentYaw = targetYawRef.current;
    let currentPitch = targetPitchRef.current;
    let currentCamOffset = initialCamOffset;
    const gl2 = isSoftwareGl ? (renderer.getContext() as WebGL2RenderingContext) : null;

    const animate = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.1);
      lastTime = now;

      if (autoTourRef.current) {
        targetYawRef.current += dt * 0.15;
        const normYaw = ((targetYawRef.current % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        const nearestIdx = Math.round(normYaw / stepAngle) % wallCount;
        if (nearestIdx !== activeIndexRef.current) {
          activeIndexRef.current = nearestIdx;
          onActiveIndexChangeRef.current(nearestIdx);
        }
      }

      // Compute camera distance along view axis:
      // "focus": Default 100% edge-to-edge full-viewport framing (zero top/bottom/side margins), pulling back slightly during 3D rotation
      // "stage": Pulled-back Virtual Studio framing showing Curved Wings + Ceiling Softbox + Floor
      // "panorama": Wide 360 arc overview
      const aspect = Math.max(currentWidth / currentHeight, 0.75);
      const dHFocus = dynamicScreenH / (2 * Math.tan(fovRad / 2));
      const dWFocus = SCREEN_W / (2 * Math.tan(fovRad / 2) * aspect);
      const focusDist = Math.max(dHFocus, dWFocus);

      const yawDelta = Math.abs(targetYawRef.current - currentYaw);
      const turnPullback = dragged
        ? 280
        : yawDelta > 0.04
        ? Math.min(240, yawDelta * 260)
        : 0;

      let targetOffsetFromCenter = panelDist - (focusDist + turnPullback);
      if (viewScaleModeRef.current === "stage") {
        const stageMinDist = Math.max(1450, dWFocus * 1.18);
        targetOffsetFromCenter = panelDist - Math.min(stageMinDist, panelDist + 160);
      } else if (viewScaleModeRef.current === "panorama") {
        targetOffsetFromCenter = -240;
      }

      currentYaw = THREE.MathUtils.damp(currentYaw, targetYawRef.current, 6.8, dt);
      currentPitch = THREE.MathUtils.damp(currentPitch, targetPitchRef.current, 6.8, dt);
      currentCamOffset = THREE.MathUtils.damp(currentCamOffset, targetOffsetFromCenter, 6.2, dt);

      const isFocusSettled =
        viewScaleModeRef.current === "focus" &&
        !dragged &&
        !autoTourRef.current &&
        Math.abs(targetYawRef.current - currentYaw) < 0.015 &&
        Math.abs(targetPitchRef.current - currentPitch) < 0.015;

      syncFlatStage(isFocusSettled, activeIndexRef.current);

      for (let i = 0; i < createdEls.length; i++) {
        const isFront = i === activeIndexRef.current;
        const shouldShow = !isFocusSettled || isFront;
        const nextVis = shouldShow ? "visible" : "hidden";
        const nextPtr = shouldShow ? "auto" : "none";
        if (createdEls[i].style.visibility !== nextVis) {
          createdEls[i].style.visibility = nextVis;
          createdEls[i].style.pointerEvents = nextPtr;
        }
      }

      if (!isFocusSettled) {
        const cosP = Math.cos(currentPitch);
        _forwardDir.set(
          Math.sin(currentYaw) * cosP,
          Math.sin(currentPitch),
          -Math.cos(currentYaw) * cosP
        );

        const sinY = Math.sin(currentYaw);
        const cosY = -Math.cos(currentYaw);
        camera.position.set(sinY * currentCamOffset, dynamicCenterY, cosY * currentCamOffset);
        _lookTarget.copy(camera.position).addScaledVector(_forwardDir, 600);
        camera.lookAt(_lookTarget);

        for (let i = 0; i < floorGlowMats.length; i++) {
          const goal = i === activeIndexRef.current ? 1.15 : 0.22;
          floorGlowMats[i].emissiveIntensity = THREE.MathUtils.damp(
            floorGlowMats[i].emissiveIntensity,
            goal,
            6,
            dt
          );
        }

        renderer.render(webglScene, camera);
        cssRenderer.render(cssScene, camera);
      }

      if (!isFocusSettled && isSoftwareGl && gl2 && typeof gl2.fenceSync === "function") {
        const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl2.flush();
        const poll = () => {
          if (!sync) {
            rafId = requestAnimationFrame(animate);
            return;
          }
          const status = gl2.clientWaitSync(sync, 0, 0);
          if (status === gl2.TIMEOUT_EXPIRED) {
            fenceTimeoutId = window.setTimeout(poll, 4);
          } else {
            gl2.deleteSync(sync);
            rafId = requestAnimationFrame(animate);
          }
        };
        fenceTimeoutId = window.setTimeout(poll, 4);
      } else {
        rafId = requestAnimationFrame(animate);
      }
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(fenceTimeoutId);
      resizeObserver.disconnect();
      container.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      container.removeEventListener("click", onClickCapture, true);
      renderer.domElement.removeEventListener("webglcontextlost", onContextLost);
      renderer.domElement.removeEventListener("webglcontextrestored", onContextRestored);

      floorTex.dispose();
      envRT.dispose();
      pmrem.dispose();
      webglScene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material) {
          if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose());
          else mesh.material.dispose();
        }
      });
      renderer.dispose();

      flatStage.replaceChildren();
      if (renderer.domElement.parentNode === webglMount) {
        webglMount.removeChild(renderer.domElement);
      }
      if (cssRenderer.domElement.parentNode === cssMount) {
        cssMount.removeChild(cssRenderer.domElement);
      }
      setPortalEls([]);
    };
  }, [wallCount, stepAngle]);

  useEffect(() => {
    if (webglActive || portalEls.length === 0) return;
    portalEls.forEach((el, idx) => {
      el.style.display = idx === activeIndex ? "block" : "none";
    });
  }, [webglActive, portalEls, activeIndex]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      if (e.key === "ArrowRight") {
        onActiveIndexChange((activeIndex + 1) % wallCount);
      } else if (e.key === "ArrowLeft") {
        onActiveIndexChange((activeIndex - 1 + wallCount) % wallCount);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeIndex, onActiveIndexChange, wallCount]);

  const goPrev = () => {
    setAutoTour(false);
    onActiveIndexChange((activeIndex - 1 + wallCount) % wallCount);
  };

  const goNext = () => {
    setAutoTour(false);
    onActiveIndexChange((activeIndex + 1) % wallCount);
  };

  const resetStudioView = () => {
    setAutoTour(false);
    setViewScaleMode("focus");
    targetPitchRef.current = 0;
    onActiveIndexChange(0);
  };

  const activeWall = walls[activeIndex] ?? walls[0];

  return (
    <div
      ref={containerRef}
      className={`relative h-[calc(100vh-44px)] min-h-[640px] w-full overflow-hidden bg-[#100B0E] select-none ${
        isDragging ? "cursor-grabbing" : webglActive ? "cursor-grab" : "cursor-default"
      }`}
    >
      {/* Layer 1: WebGL Virtual Production LED Volume Stage */}
      <div ref={webglMountRef} className="absolute inset-0 z-0" />

      {/* Layer 2: CSS3DRenderer Seamless Curved LED Screens */}
      <div ref={cssMountRef} className="absolute inset-0 z-10 overflow-hidden" />

      {/* Layer 3: Flat 2D Full-Viewport Stage when settled in Focus mode (prevents CSS3D zoom/compositing culling) */}
      <div ref={flatStageRef} className="absolute inset-0 z-[12] overflow-hidden pointer-events-none" />

      {/* Portal Live Dark Translucent Glass UI directly onto LED Wall Segments */}
      {portalEls.map((el, idx) => {
        const wall = walls[idx];
        if (!wall) return null;
        const isCurrent = idx === activeIndex;
        return createPortal(
          <div
            key={wall.id}
            className={`h-full w-full flex flex-col overflow-hidden transition-all duration-300 ${
              isCurrent
                ? "bg-gradient-to-b from-[#171116] via-[#1C141A] to-[#120D11]"
                : "border-x border-white/10 bg-gradient-to-b from-[#140F13] via-[#181116] to-[#100B0E] opacity-95 cursor-pointer"
            }`}
          >
            {/* Minimal Translucent LED Wall Top Bar for Data Screens (Omitted on Full-Bleed Hero) */}
            {!wall.fullBleed && (
              <div className="flex items-center justify-between border-b border-white/[0.1] bg-white/[0.04] px-16 py-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono-tabular rounded-full bg-gradient-to-r from-[#C24C67] to-[#E07A5F] px-2.5 py-0.5 text-[11px] font-bold text-white shrink-0">
                    {String(idx + 1).padStart(2, "0")}
                  </span>
                  <h2 className="font-display text-xl font-bold text-[#FAF3EE] truncate">
                    {wall.title}
                  </h2>
                </div>
                <span className="text-xs text-[#C9B8B0] truncate hidden sm:inline">
                  {wall.subtitle}
                </span>
              </div>
            )}

            {/* LED Wall Interactive Canvas */}
            <div
              key={wall.id}
              data-wall-scroll={wall.fullBleed ? undefined : "true"}
              className={`flex-1 min-h-0 select-text ${
                wall.fullBleed
                  ? "overflow-hidden"
                  : "overflow-y-auto overscroll-contain overflow-x-hidden px-16 pt-5 pb-12"
              } ${isCurrent ? "animate-kinetic-rise" : ""}`}
            >
              {wall.render()}
            </div>
          </div>,
          el
        );
      })}

      {/* Top-Left Stage Readout (Shown in pulled-back stage/panorama modes so focus mode stays edge-to-edge clean) */}
      {webglActive && activeWall && viewScaleMode !== "focus" && (
        <div className="pointer-events-none absolute left-4 top-3 z-20 hidden sm:flex items-center gap-2.5 rounded-full border border-white/15 bg-[#1B1318]/95 px-3.5 py-1.5 text-xs text-[#FAF3EE] shadow-md">
          <Compass className={`h-3.5 w-3.5 text-[#F09472] ${autoTour ? "animate-spin" : ""}`} />
          <span className="font-mono-tabular font-semibold text-[#F09472]">
            {String(activeIndex + 1).padStart(2, "0")}/{String(wallCount).padStart(2, "0")}
          </span>
          <span className="font-display font-bold">{activeWall.shortLabel}</span>
        </div>
      )}

      {/* Top-Right Subtle Navigation Hint (shown when studio menu dock is opened) */}
      {webglActive && !dockCollapsed && (
        <div className="pointer-events-none absolute right-4 top-3 z-20 hidden md:flex items-center rounded-full border border-white/15 bg-[#1B1318]/95 px-3.5 py-1.5 text-[11px] text-[#C9B8B0] shadow-md">
          드래그 360° 회전 · 양옆 곡면 스크린 클릭 시 정면 이동 · 방향키(←/→)
        </div>
      )}

      {/* Left / Right Studio Rotation Arrows */}
      <>
        <button
          type="button"
          onClick={goPrev}
          aria-label="이전 스크린으로 회전"
          className="absolute left-2.5 top-1/2 -translate-y-1/2 z-20 flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-[#1B1318]/75 text-[#FAF3EE] shadow-lg hover:border-[#F09472] hover:bg-[#1B1318]/95 hover:text-white hover:scale-105 transition-all duration-200"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={goNext}
          aria-label="다음 스크린으로 회전"
          className="absolute right-2.5 top-1/2 -translate-y-1/2 z-20 flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-[#1B1318]/75 text-[#FAF3EE] shadow-lg hover:border-[#F09472] hover:bg-[#1B1318]/95 hover:text-white hover:scale-105 transition-all duration-200"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </>

      {/* Collapsible Floating Pill Dock (Zero backdrop-filter over WebGL) */}
      <div className="pointer-events-auto absolute bottom-1.5 left-1/2 z-20 -translate-x-1/2 max-w-[96%]">
        {dockCollapsed ? (
          <button
            type="button"
            onClick={() => setDockCollapsed(false)}
            className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-[#1B1318]/90 px-3.5 py-1 text-[11px] font-semibold text-[#FAF3EE] shadow-lg hover:border-[#F09472] transition-all"
          >
            {activeWall && (
              <>
                <Compass className={`h-3 w-3 text-[#F09472] ${autoTour ? "animate-spin" : ""}`} />
                <span className="font-mono-tabular text-[#F09472]">
                  {String(activeIndex + 1).padStart(2, "0")}/{String(wallCount).padStart(2, "0")}
                </span>
                <span className="text-[#DFD2CC] hidden sm:inline">{activeWall.shortLabel}</span>
                <span aria-hidden="true" className="h-3 w-px bg-white/15" />
              </>
            )}
            <ChevronUp className="h-3 w-3 text-[#F09472]" />
            <span>스튜디오 메뉴</span>
          </button>
        ) : (
          <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-full border border-white/15 bg-[#1B1318]/95 px-3 py-1.5 shadow-2xl">
            <div className="flex flex-wrap items-center justify-center gap-1 text-[11px]">
              {walls.map((w, idx) => {
                const active = idx === activeIndex;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => {
                      setAutoTour(false);
                      onActiveIndexChange(idx);
                    }}
                    className={`rounded-full px-3 py-1.5 transition-all duration-200 whitespace-nowrap ${
                      active
                        ? "bg-[#FAF3EE] text-[#1A1216] font-bold shadow-sm -translate-y-0.5"
                        : "bg-white/[0.06] text-[#DFD2CC] hover:bg-white/[0.14] hover:text-white hover:-translate-y-0.5"
                    }`}
                  >
                    {w.shortLabel}
                  </button>
                );
              })}
            </div>

            {webglActive && (
              <>
                <span aria-hidden="true" className="hidden lg:inline-block h-4 w-px bg-white/15 mx-1" />

                <div className="flex items-center gap-1 text-[11px]">
                  <button
                    type="button"
                    onClick={() =>
                      setViewScaleMode((m) =>
                        m === "focus" ? "stage" : m === "stage" ? "panorama" : "focus"
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-1.5 text-[#FAF3EE] hover:border-[#F09472] transition-all whitespace-nowrap"
                  >
                    {viewScaleMode === "focus" ? (
                      <>
                        <Minimize2 className="h-3 w-3 text-[#F09472]" />
                        스튜디오 뷰
                      </>
                    ) : (
                      <>
                        <Maximize2 className="h-3 w-3 text-[#F09472]" />
                        {viewScaleMode === "stage" ? "파노라마" : "풀 스크린"}
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setAutoTour((v) => !v)}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 transition-all whitespace-nowrap ${
                      autoTour
                        ? "border-[#E0647B] bg-[#3E1E29] text-[#FFD8CF] font-semibold"
                        : "border-white/15 bg-white/[0.06] text-[#FAF3EE] hover:border-[#F09472]"
                    }`}
                  >
                    {autoTour ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                    {autoTour ? "순회 중" : "360° 순회"}
                  </button>

                  <button
                    type="button"
                    onClick={resetStudioView}
                    aria-label="정면 초기화"
                    className="inline-flex items-center justify-center rounded-full border border-white/15 bg-white/[0.06] p-1.5 text-[#FAF3EE] hover:border-[#F09472] transition-all"
                  >
                    <RotateCcw className="h-3 w-3" />
                  </button>
                </div>
              </>
            )}

            <button
              type="button"
              onClick={() => setDockCollapsed(true)}
              aria-label="하단 바 접기"
              className="inline-flex items-center justify-center rounded-full border border-white/15 bg-white/[0.06] p-1.5 text-[#C9B8B0] hover:text-white transition-colors"
            >
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
