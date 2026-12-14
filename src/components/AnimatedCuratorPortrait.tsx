import React, { useEffect, useRef, useState } from "react";

interface AnimatedCuratorPortraitProps {
  src: string;
  alt: string;
  avatarState: "idle" | "thinking" | "speaking";
  isVoiceSpeaking: boolean;
  syllablePulse: number;
  mode?: "editorial" | "hologram";
  framing?: "waist" | "full";
}

const VERTEX_SHADER_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5);
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

// Natural Candid Presenter Live 2.5D Animation Shader:
// - Mirrors horizontally cleanly so her raised explaining hand gestures toward the right-hand Q&A menus
// - Precision chroma-blue keying (#1669B2 / #06357C) + blue despill keeping dark hair & denim jeans intact
// - Dynamic presenter motion: expressive torso lean, swaying shoulders, gesturing hand arc, head nod/tilt,
//   cursor & ambient gaze tracking, natural blinking, cheek smile lift, and speech-driven lip-sync
const EDITORIAL_FRAGMENT_SHADER_SRC = `
precision highp float;

uniform sampler2D u_tex;
uniform vec2 u_texSize;
uniform vec2 u_canvasSize;
uniform float u_time;
uniform vec2 u_look;
uniform float u_blink;
uniform float u_talk;
uniform float u_smile;
uniform float u_headTilt;
uniform float u_headNod;
uniform float u_handFloat;
uniform float u_fullFraming;

varying vec2 v_uv;

// Measured landmarks in original image space, then mirrored horizontally (1.0 - x)
// Original: leftEye=0.506, rightEye=0.576, mouth=0.542, head=0.542, raisedHand=0.225
const vec2 LEFT_EYE = vec2(1.0 - 0.576, 0.250);
const vec2 RIGHT_EYE = vec2(1.0 - 0.506, 0.250);
const vec2 MOUTH = vec2(1.0 - 0.542, 0.306);
const vec2 HEAD_PIVOT = vec2(1.0 - 0.542, 0.262);
const vec2 GESTURE_HAND = vec2(1.0 - 0.235, 0.435);

float ellipseMask(vec2 p, vec2 c, vec2 r, float feather) {
  float d = length((p - c) / r);
  return 1.0 - smoothstep(1.0 - feather, 1.0, d);
}

vec2 rotateAround(vec2 p, vec2 pivot, float angle, float imgAspect) {
  vec2 d = p - pivot;
  d.x *= imgAspect;
  float ca = cos(angle);
  float sa = sin(angle);
  vec2 rd = vec2(d.x * ca - d.y * sa, d.x * sa + d.y * ca);
  rd.x /= imgAspect;
  return pivot + rd;
}

vec4 sampleChromaBlue(vec2 mirroredUv) {
  vec2 texUv = vec2(1.0 - mirroredUv.x, mirroredUv.y);
  if (texUv.x < 0.002 || texUv.x > 0.998 || texUv.y < 0.002 || texUv.y > 0.998) {
    return vec4(0.0);
  }
  vec3 c = texture2D(u_tex, texUv).rgb;
  float maxRG = max(c.r, c.g);
  float blueExcess = c.b - maxRG;
  float blueOverRed = c.b - c.r;

  // Background has strong blueOverRed (>0.45) and blueExcess (>0.26), while dark denim jeans have ~0
  float isBg = smoothstep(0.06, 0.20, blueExcess) * smoothstep(0.16, 0.36, blueOverRed);
  float alpha = 1.0 - isBg;

  // Despill subtle studio blue bounce on hair & linen edges
  float spill = max(0.0, c.b - maxRG * 1.02) * smoothstep(0.05, 0.22, blueOverRed);
  c.b -= spill * 0.92;
  c.r += spill * 0.08;
  c.g += spill * 0.07;

  // Soft edge wrap so cinema backdrop behind doesn't pick up dark halo
  c = mix(max(c, vec3(0.18, 0.15, 0.14)), c, smoothstep(0.18, 0.88, alpha));
  return vec4(clamp(c, 0.0, 1.0), clamp(alpha, 0.0, 1.0));
}

void main() {
  float imgAspect = u_texSize.x / max(u_texSize.y, 1.0);
  float canAspect = u_canvasSize.x / max(u_canvasSize.y, 1.0);

  // Waist framing (desktop) vs full contain framing (mobile full model view)
  float cropH = 0.86;
  float cropW = cropH * canAspect / max(imgAspect, 0.1);
  vec2 cropOrigin = vec2(0.50 - cropW * 0.5, 0.075);

  if (u_fullFraming > 0.5) {
    cropH = 0.92;
    cropW = cropH * canAspect / max(imgAspect, 0.1);
    if (cropW < 0.98) {
      cropW = 0.98;
      cropH = cropW * imgAspect / max(canAspect, 0.1);
    }
    cropOrigin = vec2(0.50 - cropW * 0.5, 0.996 - cropH);
  }

  vec2 baseUv = cropOrigin + v_uv * vec2(cropW, cropH);
  vec2 uv = baseUv;

  // Expressive upper-body lean, presenter sway & breathing
  float upperWeight = smoothstep(0.94, 0.20, baseUv.y);
  float swayX = sin(u_time * 1.05) * 0.0085 + sin(u_time * 0.46) * 0.0045;
  float swayY = cos(u_time * 1.45) * 0.0030;
  uv.x -= (u_look.x * 0.011 + swayX) * upperWeight;
  uv.y -= (u_look.y * 0.0045 + swayY) * upperWeight;

  // Natural ribcage/shoulder breathing
  float torsoMask = ellipseMask(baseUv, vec2(0.46, 0.52), vec2(0.24, 0.20), 0.65);
  float breath = sin(u_time * 1.55);
  uv.y += breath * 0.0055 * torsoMask;
  uv.x += (baseUv.x - 0.46) * breath * 0.0035 * torsoMask;

  // Expressive explaining hand gesture (figure-8 arc toward floating cards)
  float handMask = ellipseMask(baseUv, GESTURE_HAND, vec2(0.17, 0.16), 0.68);
  float handAmp = 0.0075 + u_handFloat * 0.011;
  float handAngle = sin(u_time * 2.1) * (0.045 + u_handFloat * 0.055);
  vec2 rotHandUv = rotateAround(uv, vec2(0.68, 0.54), handAngle, imgAspect);
  uv = mix(uv, rotHandUv, handMask);
  uv.y += sin(u_time * 2.35) * handAmp * handMask;
  uv.x += cos(u_time * 1.65) * (handAmp * 0.65) * handMask;

  // Flowing hair locks gentle motion
  float hairWing = ellipseMask(baseUv, vec2(0.458, 0.305), vec2(0.16, 0.14), 0.6)
                 * smoothstep(0.04, 0.11, abs(baseUv.x - 0.458));
  uv.x += sin(u_time * 2.05 + baseUv.y * 16.0) * 0.0032 * hairWing;

  // Expressive head tilt, nod & gaze lean
  float headMask = ellipseMask(baseUv, HEAD_PIVOT, vec2(0.125, 0.135), 0.56);
  float headAngle = u_headTilt + u_look.x * 0.032 + sin(u_time * 0.95) * 0.018;
  vec2 rotHeadUv = rotateAround(uv, HEAD_PIVOT, headAngle, imgAspect);
  uv = mix(uv, rotHeadUv, headMask);
  uv += vec2(u_look.x * 0.0055, u_look.y * 0.0038 + u_headNod) * headMask;

  // Expressive eyebrow lift during speech/curiosity
  float browMask = ellipseMask(uv, vec2(HEAD_PIVOT.x, 0.228), vec2(0.085, 0.018), 0.65);
  uv.y += (u_talk * 0.0028 + u_smile * 0.0012) * browMask;

  // Natural Eyelid Blink Warp
  float blinkShadow = 0.0;
  vec2 lidColorUv = uv;

  if (u_blink > 0.002) {
    vec2 dL = (uv - LEFT_EYE) / vec2(0.022, 0.0115);
    float distL = length(dL);
    if (distL < 1.15) {
      float wL = smoothstep(1.15, 0.15, distL);
      float closeL = u_blink * wL;
      uv.y -= (0.0078 * closeL) * smoothstep(-0.35, 1.0, dL.y + 0.55);
      lidColorUv = LEFT_EYE + vec2((uv.x - LEFT_EYE.x) * 0.4, -0.0078);
      float creaseL = 1.0 - smoothstep(0.0, 0.30, abs(dL.y - 0.14 * u_blink));
      blinkShadow = max(blinkShadow, creaseL * wL * u_blink);
    }

    vec2 dR = (uv - RIGHT_EYE) / vec2(0.022, 0.0115);
    float distR = length(dR);
    if (distR < 1.15) {
      float wR = smoothstep(1.15, 0.15, distR);
      float closeR = u_blink * wR;
      uv.y -= (0.0078 * closeR) * smoothstep(-0.35, 1.0, dR.y + 0.55);
      lidColorUv = RIGHT_EYE + vec2((uv.x - RIGHT_EYE.x) * 0.4, -0.0078);
      float creaseR = 1.0 - smoothstep(0.0, 0.30, abs(dR.y - 0.14 * u_blink));
      blinkShadow = max(blinkShadow, creaseR * wR * u_blink);
    }
  }

  // Subtle warm smile cheek-corner lift (strictly outside teeth area so teeth never distort)
  vec2 dM = uv - MOUTH;
  if (u_smile > 0.005) {
    float cornerW = smoothstep(0.015, 0.025, abs(dM.x)) * (1.0 - smoothstep(0.025, 0.034, abs(dM.x)));
    float cornerY = 1.0 - smoothstep(0.0, 0.010, abs(dM.y));
    uv.y += cornerW * cornerY * u_smile * 0.0014;
  }

  vec4 sampled = sampleChromaBlue(uv);
  if (sampled.a < 0.015) {
    gl_FragColor = vec4(0.0);
    return;
  }

  vec3 rgb = sampled.rgb;

  if (blinkShadow > 0.01) {
    vec3 lidCol = sampleChromaBlue(lidColorUv).rgb;
    rgb = mix(rgb, lidCol * 0.90, clamp(blinkShadow * 0.56, 0.0, 0.62));
    rgb = mix(rgb, vec3(0.08, 0.06, 0.06), clamp(blinkShadow * 0.40, 0.0, 0.40));
  }

  // Subtle warm cinema rim illumination around shoulders & hair
  float rimArea = (1.0 - smoothstep(0.30, 0.95, sampled.a)) * 0.45 + smoothstep(0.55, 0.92, v_uv.x) * 0.14;
  rgb += vec3(0.06, 0.035, 0.03) * clamp(rimArea, 0.0, 0.35);

  gl_FragColor = vec4(clamp(rgb, 0.0, 1.0), sampled.a);
}
`;

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export const AnimatedCuratorPortrait: React.FC<AnimatedCuratorPortraitProps> = ({
  src,
  alt,
  avatarState,
  isVoiceSpeaking,
  syllablePulse,
  framing = "waist",
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [webglReady, setWebglReady] = useState(true);

  const stateRef = useRef({
    avatarState,
    isVoiceSpeaking,
    syllablePulse,
    fullFraming: framing === "full" ? 1 : 0,
    targetLookX: 0,
    targetLookY: 0,
    lookX: 0,
    lookY: 0,
    nextBlinkAt: 1.8,
    blinkStart: -1,
    blinkDuration: 0.175,
    doubleBlinkPending: false,
    talkSmooth: 0,
    tiltSmooth: 0,
    nodSmooth: 0,
    smileSmooth: 0.45,
    handFloatSmooth: 0.55,
    lastPulse: syllablePulse,
    pulseEnergy: 0,
  });

  useEffect(() => {
    stateRef.current.avatarState = avatarState;
    stateRef.current.isVoiceSpeaking = isVoiceSpeaking;
    stateRef.current.fullFraming = framing === "full" ? 1 : 0;
    if (syllablePulse !== stateRef.current.lastPulse) {
      stateRef.current.lastPulse = syllablePulse;
      stateRef.current.pulseEnergy = 1.0;
    }
  }, [avatarState, isVoiceSpeaking, syllablePulse, framing]);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.28;
      const nx = Math.max(-1, Math.min(1, (e.clientX - cx) / 480));
      const ny = Math.max(-1, Math.min(1, (e.clientY - cy) / 380));
      stateRef.current.targetLookX = nx;
      stateRef.current.targetLookY = ny;
    };
    const onPointerLeave = () => {
      stateRef.current.targetLookX = 0;
      stateRef.current.targetLookY = 0;
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerleave", onPointerLeave, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const gl = canvas.getContext("webgl", {
      alpha: true,
      premultipliedAlpha: false,
      antialias: true,
      powerPreference: "high-performance",
    });
    if (!gl) {
      setWebglReady(false);
      return;
    }

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, EDITORIAL_FRAGMENT_SHADER_SRC);
    if (!vs || !fs) {
      setWebglReady(false);
      return;
    }

    const prog = gl.createProgram();
    if (!prog) {
      setWebglReady(false);
      return;
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      setWebglReady(false);
      return;
    }

    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );
    const aPos = gl.getAttribLocation(prog, "a_pos");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const uTex = gl.getUniformLocation(prog, "u_tex");
    const uTexSize = gl.getUniformLocation(prog, "u_texSize");
    const uCanvasSize = gl.getUniformLocation(prog, "u_canvasSize");
    const uTime = gl.getUniformLocation(prog, "u_time");
    const uLook = gl.getUniformLocation(prog, "u_look");
    const uBlink = gl.getUniformLocation(prog, "u_blink");
    const uTalk = gl.getUniformLocation(prog, "u_talk");
    const uSmile = gl.getUniformLocation(prog, "u_smile");
    const uHeadTilt = gl.getUniformLocation(prog, "u_headTilt");
    const uHeadNod = gl.getUniformLocation(prog, "u_headNod");
    const uHandFloat = gl.getUniformLocation(prog, "u_handFloat");
    const uFullFraming = gl.getUniformLocation(prog, "u_fullFraming");

    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    let imgWidth = 1024;
    let imgHeight = 1365;
    let imageLoaded = false;

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      imgWidth = img.naturalWidth || 1024;
      imgHeight = img.naturalHeight || 1365;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      imageLoaded = true;
    };
    img.onerror = () => {
      setWebglReady(false);
    };
    img.src = src;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(240, Math.round(rect.width * dpr));
      const h = Math.max(320, Math.round(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    let rafId = 0;
    const startTs = performance.now();
    let prevTs = startTs;

    const render = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - prevTs) / 1000));
      prevTs = now;
      const t = reducedMotion ? 0 : (now - startTs) / 1000;
      const st = stateRef.current;

      const lookEase = 1 - Math.exp(-5.5 * dt);
      st.lookX += (st.targetLookX - st.lookX) * lookEase;
      st.lookY += (st.targetLookY - st.lookY) * lookEase;

      let blinkVal = 0;
      if (!reducedMotion) {
        if (st.blinkStart < 0 && t >= st.nextBlinkAt) {
          st.blinkStart = t;
          st.doubleBlinkPending = Math.random() < 0.22;
        }
        if (st.blinkStart >= 0) {
          const p = (t - st.blinkStart) / st.blinkDuration;
          if (p >= 1) {
            st.blinkStart = -1;
            if (st.doubleBlinkPending) {
              st.doubleBlinkPending = false;
              st.nextBlinkAt = t + 0.14;
            } else {
              st.nextBlinkAt = t + 2.5 + Math.random() * 2.8;
            }
          } else {
            blinkVal =
              p < 0.38
                ? Math.sin((p / 0.38) * (Math.PI * 0.5))
                : Math.cos(((p - 0.38) / 0.62) * (Math.PI * 0.5));
          }
        }
      }

      st.pulseEnergy *= Math.exp(-9.0 * dt);
      let targetTalk = 0;
      if (!reducedMotion && (st.isVoiceSpeaking || st.avatarState === "speaking")) {
        const syllableWave =
          0.42 +
          0.34 * Math.sin(t * 14.5) +
          0.22 * Math.sin(t * 23.2 + 0.9) +
          0.16 * Math.cos(t * 7.8);
        const pauseGate = Math.sin(t * 2.4) > -0.68 ? 1.0 : 0.18;
        const boost = st.isVoiceSpeaking ? 0.95 + st.pulseEnergy * 0.35 : 0.78;
        targetTalk = Math.max(0.04, Math.min(1.0, syllableWave * pauseGate * boost));
      }
      st.talkSmooth += (targetTalk - st.talkSmooth) * (1 - Math.exp(-16.0 * dt));

      const targetTilt =
        st.avatarState === "thinking"
          ? 0.036
          : st.avatarState === "speaking" || st.isVoiceSpeaking
          ? Math.sin(t * 2.1) * 0.022
          : Math.sin(t * 0.9) * 0.008;
      const targetNod =
        !reducedMotion && (st.avatarState === "speaking" || st.isVoiceSpeaking)
          ? Math.sin(t * 3.3) * 0.0028
          : st.avatarState === "thinking"
          ? -0.0022
          : Math.sin(t * 1.2) * 0.0008;
      const targetSmile =
        st.avatarState === "thinking"
          ? 0.25
          : st.avatarState === "speaking" || st.isVoiceSpeaking
          ? 0.72
          : 0.48;
      const targetHandFloat =
        st.avatarState === "speaking" || st.isVoiceSpeaking
          ? 1.0
          : st.avatarState === "thinking"
          ? 0.7
          : 0.45;

      st.tiltSmooth += (targetTilt - st.tiltSmooth) * (1 - Math.exp(-4.2 * dt));
      st.nodSmooth += (targetNod - st.nodSmooth) * (1 - Math.exp(-5.5 * dt));
      st.smileSmooth += (targetSmile - st.smileSmooth) * (1 - Math.exp(-3.5 * dt));
      st.handFloatSmooth += (targetHandFloat - st.handFloatSmooth) * (1 - Math.exp(-3.5 * dt));

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      if (imageLoaded) {
        gl.useProgram(prog);
        gl.uniform1i(uTex, 0);
        gl.uniform2f(uTexSize, imgWidth, imgHeight);
        gl.uniform2f(uCanvasSize, canvas.width, canvas.height);
        gl.uniform1f(uTime, t);
        gl.uniform2f(uLook, st.lookX, st.lookY);
        gl.uniform1f(uBlink, blinkVal);
        gl.uniform1f(uTalk, st.talkSmooth);
        gl.uniform1f(uSmile, st.smileSmooth);
        gl.uniform1f(uHeadTilt, st.tiltSmooth);
        gl.uniform1f(uHeadNod, st.nodSmooth);
        gl.uniform1f(uHandFloat, st.handFloatSmooth);
        gl.uniform1f(uFullFraming, st.fullFraming);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      gl.deleteTexture(texture);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [src]);

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden">
      {webglReady ? (
        <canvas ref={canvasRef} aria-label={alt} className="h-full w-full block" />
      ) : (
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          className="h-full w-full object-contain object-bottom -scale-x-100 animate-avatar-float"
        />
      )}
    </div>
  );
};
