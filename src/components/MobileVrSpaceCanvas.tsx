import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

interface MobileVrSpaceCanvasProps {
  parallaxRef: React.MutableRefObject<{ x: number; y: number }>;
  activeAccent?: "coral" | "cyan" | "amber";
}

// Pre-allocated scratch helpers — zero GC allocations in render loop
const _lookTarget = new THREE.Vector3(0, 0.15, -4);
const _dummyObj = new THREE.Object3D();
const _tempColor = new THREE.Color();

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
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const gpuStr = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) ?? "") : "";
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpuStr);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return { supported: true, isSoftwareGl };
  } catch {
    return { supported: false, isSoftwareGl: false };
  }
}

function createVrFloorTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;

    const bg = ctx.createRadialGradient(cx, cy, 18, cx, cy, size * 0.5);
    bg.addColorStop(0, "#101B2E");
    bg.addColorStop(0.42, "#0B1120");
    bg.addColorStop(0.8, "#070912");
    bg.addColorStop(1, "#05060B");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);

    // Subtle spatial perspective grid lines on floor only
    ctx.strokeStyle = "rgba(56, 189, 248, 0.11)";
    ctx.lineWidth = 1;
    const step = size / 16;
    for (let i = 1; i < 16; i++) {
      const pos = i * step;
      ctx.beginPath();
      ctx.moveTo(pos, 0);
      ctx.lineTo(pos, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, pos);
      ctx.lineTo(size, pos);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAniso);
  tex.needsUpdate = true;
  return tex;
}

export const MobileVrSpaceCanvas: React.FC<MobileVrSpaceCanvasProps> = ({
  parallaxRef,
  activeAccent = "cyan",
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [fallbackActive, setFallbackActive] = useState(false);
  const accentRef = useRef(activeAccent);
  accentRef.current = activeAccent;

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const { supported, isSoftwareGl } = detectSoftwareWebGL();
    if (!supported) {
      setFallbackActive(true);
      return;
    }

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const width = Math.max(mount.clientWidth, 320);
    const height = Math.max(mount.clientHeight, 480);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: "high-performance",
        alpha: false,
      });
    } catch {
      setFallbackActive(true);
      return;
    }

    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#070912");
    scene.fog = new THREE.FogExp2("#070912", 0.055);

    const camera = new THREE.PerspectiveCamera(54, width / height, 0.1, 70);
    camera.position.set(0, 0.45, 5.2);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    roomEnv.dispose();

    // Clean atmospheric studio lighting (no harsh glare behind text)
    const hemi = new THREE.HemisphereLight("#7DD3FC", "#0F101A", 0.72);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight("#E2EEFF", 0.95);
    keyLight.position.set(2.5, 5.5, 4.0);
    scene.add(keyLight);

    const rimCyan = new THREE.PointLight("#38BDF8", 2.4, 20, 1.5);
    rimCyan.position.set(-2.4, 1.4, -5.0);
    scene.add(rimCyan);

    const rimCoral = new THREE.PointLight("#E0647B", 1.9, 18, 1.5);
    rimCoral.position.set(2.6, -1.0, -3.5);
    scene.add(rimCoral);

    // 1. Grounded Dark Hologram Stage Floor (clean, no floating hula-hoop rings)
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const floorTex = createVrFloorTexture(maxAniso);
    const floorMesh = new THREE.Mesh(
      new THREE.CircleGeometry(20, 64),
      new THREE.MeshStandardMaterial({
        map: floorTex,
        roughness: 0.35,
        metalness: 0.55,
      })
    );
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.set(0, -2.55, -3.8);
    scene.add(floorMesh);

    // 2. Subtle Horizon Light Pillars in Deep Background Edges (clean vertical depth, zero mid-screen clutter)
    const pillarMatCyan = new THREE.MeshBasicMaterial({
      color: "#38BDF8",
      transparent: true,
      opacity: 0.12,
    });
    const pillarMatCoral = new THREE.MeshBasicMaterial({
      color: "#E0647B",
      transparent: true,
      opacity: 0.09,
    });

    const leftBeam = new THREE.Mesh(new THREE.PlaneGeometry(0.035, 9), pillarMatCyan);
    leftBeam.position.set(-3.4, 0.5, -8.5);
    scene.add(leftBeam);

    const rightBeam = new THREE.Mesh(new THREE.PlaneGeometry(0.035, 9), pillarMatCoral);
    rightBeam.position.set(3.4, 0.5, -8.5);
    scene.add(rightBeam);

    // 3. Subtle Fine Atmospheric Light Dust in Deep Background Only (no oversized bright confetti)
    const moteCount = 48;
    const moteGeo = new THREE.SphereGeometry(0.025, 6, 6);
    const moteMat = new THREE.MeshBasicMaterial({
      color: "#FFFFFF",
      transparent: true,
      opacity: 0.22,
    });
    const moteMesh = new THREE.InstancedMesh(moteGeo, moteMat, moteCount);
    moteMesh.frustumCulled = false;

    const moteSeeds: Array<{
      x: number;
      y: number;
      z: number;
      speed: number;
      phase: number;
      scale: number;
    }> = [];
    const palette = ["#7DD3FC", "#BAE6FD", "#F09472"];
    for (let i = 0; i < moteCount; i++) {
      const spreadX = ((i * 73) % 100) / 100 - 0.5;
      const seed = {
        x: spreadX * 8.5,
        y: -2.0 + ((i * 53) % 100) * 0.048,
        z: -4.8 - ((i * 31) % 100) * 0.09,
        speed: 0.16 + (i % 4) * 0.08,
        phase: i * 0.71,
        scale: 0.45 + (i % 3) * 0.2,
      };
      moteSeeds.push(seed);
      _dummyObj.position.set(seed.x, seed.y, seed.z);
      _dummyObj.scale.setScalar(seed.scale);
      _dummyObj.updateMatrix();
      moteMesh.setMatrixAt(i, _dummyObj.matrix);
      _tempColor.set(palette[i % palette.length]);
      moteMesh.setColorAt(i, _tempColor);
    }
    moteMesh.instanceMatrix.needsUpdate = true;
    if (moteMesh.instanceColor) moteMesh.instanceColor.needsUpdate = true;
    moteMesh.computeBoundingSphere();
    scene.add(moteMesh);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let gyroX = 0;
    let gyroY = 0;
    const onOrientation = (ev: DeviceOrientationEvent) => {
      if (typeof ev.gamma === "number" && typeof ev.beta === "number") {
        gyroX = THREE.MathUtils.clamp(ev.gamma / 35, -1, 1);
        gyroY = THREE.MathUtils.clamp((ev.beta - 45) / 35, -1, 1);
      }
    };
    window.addEventListener("deviceorientation", onOrientation);

    const onResize = () => {
      if (!mount) return;
      const w = Math.max(mount.clientWidth, 300);
      const h = Math.max(mount.clientHeight, 400);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    window.addEventListener("resize", onResize);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setFallbackActive(true);
    };
    const onContextRestored = () => setFallbackActive(false);
    renderer.domElement.addEventListener("webglcontextlost", onContextLost);
    renderer.domElement.addEventListener("webglcontextrestored", onContextRestored);

    let rafId = 0;
    let timerId = 0;
    let disposed = false;
    let camX = 0;
    let camY = 0.45;
    let lastTime = performance.now();
    const gl2 = isSoftwareGl ? (renderer.getContext() as WebGL2RenderingContext) : null;

    const afterDraw = (cb: () => void) => {
      if (disposed || !gl2 || typeof gl2.fenceSync !== "function") {
        timerId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl2.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl2.getSyncParameter(sync, gl2.SYNC_STATUS);
        if (state === gl2.UNSIGNALED) {
          timerId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl2.deleteSync(sync);
          timerId = window.setTimeout(cb, 80);
        }
      };
      timerId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.08);
      lastTime = now;
      const elapsed = now * 0.001;

      const px = THREE.MathUtils.clamp(parallaxRef.current.x + gyroX * 0.4, -1.2, 1.2);
      const py = THREE.MathUtils.clamp(parallaxRef.current.y + gyroY * 0.3, -0.8, 0.8);

      camX = THREE.MathUtils.damp(camX, px * 0.72, 4.5, dt);
      camY = THREE.MathUtils.damp(camY, 0.45 - py * 0.3, 4.5, dt);
      camera.position.set(camX, camY, 5.2);
      _lookTarget.set(px * 0.3, 0.15 - py * 0.15, -4.5);
      camera.lookAt(_lookTarget);

      if (!reducedMotion) {
        for (let i = 0; i < moteCount; i++) {
          const s = moteSeeds[i];
          const floatY = s.y + Math.sin(elapsed * s.speed + s.phase) * 0.18;
          const driftX = s.x + Math.cos(elapsed * s.speed * 0.5 + s.phase) * 0.1;
          _dummyObj.position.set(driftX, floatY, s.z);
          _dummyObj.scale.setScalar(s.scale);
          _dummyObj.updateMatrix();
          moteMesh.setMatrixAt(i, _dummyObj.matrix);
        }
        moteMesh.instanceMatrix.needsUpdate = true;
      }

      const goalCyan = accentRef.current === "cyan" ? 2.7 : 1.9;
      const goalCoral = accentRef.current === "coral" ? 2.4 : 1.4;
      rimCyan.intensity = THREE.MathUtils.damp(rimCyan.intensity, goalCyan, 5, dt);
      rimCoral.intensity = THREE.MathUtils.damp(rimCoral.intensity, goalCoral, 5, dt);

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      rafId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      window.removeEventListener("deviceorientation", onOrientation);
      window.removeEventListener("resize", onResize);
      renderer.domElement.removeEventListener("webglcontextlost", onContextLost);
      renderer.domElement.removeEventListener("webglcontextrestored", onContextRestored);

      floorTex.dispose();
      envRT.dispose();
      pmrem.dispose();
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material) {
          if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose());
          else mesh.material.dispose();
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, [parallaxRef]);

  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#070912]">
      {fallbackActive ? (
        <div
          aria-hidden="true"
          className="h-full w-full"
          style={{
            background:
              "radial-gradient(circle at 50% 24%, rgba(56,189,248,0.14), transparent 52%), radial-gradient(circle at 50% 78%, rgba(224,100,123,0.12), transparent 55%), #070912",
          }}
        />
      ) : (
        <div ref={mountRef} className="h-full w-full" />
      )}
    </div>
  );
};
