import React, { useEffect, useRef, useState } from "react";
import { Glass, Button } from "glisse";
import { CloudRain } from "lucide-react";

// ガラスの海
// Blender (Cycles) でレンダリングした夕方の海のループ映像を全画面に敷き、
// WebGL シェーダーで波紋の歪みを重ねる。触ると波紋、雨トグルで雨粒。
// WebGL が使えない環境では素のループ動画を表示する。

const MAX_RIPPLES = 28;

const VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uRes;
uniform vec2 uCover;      // cover-fit のスケール
uniform float uTime;
uniform vec4 uRipples[${MAX_RIPPLES}]; // xy: 位置(画面UV), z: 開始時刻, w: 強さ

void main() {
  vec2 uv = vUv;
  vec2 aspect = vec2(uRes.x / uRes.y, 1.0);
  vec2 offset = vec2(0.0);
  float shine = 0.0;

  for (int i = 0; i < ${MAX_RIPPLES}; i++) {
    vec4 r = uRipples[i];
    float age = uTime - r.z;
    if (r.w <= 0.0 || age < 0.0 || age > 2.6) continue;
    vec2 d = (uv - r.xy) * aspect;
    float dist = length(d);
    float radius = age * 0.34;
    float width = 0.028 + age * 0.03;
    float front = exp(-pow((dist - radius) / width, 2.0));
    float decay = exp(-age * 2.0) * r.w;
    float wave = sin((dist - radius) * 90.0) * front * decay;
    vec2 dir = dist > 0.0001 ? d / dist : vec2(0.0);
    offset += (dir / aspect) * wave * 0.013;
    shine += front * decay * 0.05;
  }

  vec2 sampleUv = (uv - 0.5) * uCover + 0.5 + offset;
  vec3 col = texture2D(uTex, sampleUv).rgb;
  col += shine;
  gl_FragColor = vec4(col, 1.0);
}
`;

export default function App() {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const [rain, setRain] = useState(false);
  const [hintGone, setHintGone] = useState(false);
  const [webglOk, setWebglOk] = useState(true);
  const stateRef = useRef({ rain: false, ripples: [], nextRain: 0 });
  stateRef.current.rain = rain;

  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const gl = canvas.getContext("webgl", { antialias: false, alpha: false });
    if (!gl) {
      setWebglOk(false);
      return;
    }

    const compile = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        console.error(gl.getShaderInfoLog(sh));
        return null;
      }
      return sh;
    };
    const vs = compile(gl.VERTEX_SHADER, VERT);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) {
      setWebglOk(false);
      return;
    }
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );
    const aPos = gl.getAttribLocation(prog, "aPos");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    // 動画が来るまでは淡い海色で埋める
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA,
      gl.UNSIGNED_BYTE, new Uint8Array([168, 198, 200, 255]));

    const uRes = gl.getUniformLocation(prog, "uRes");
    const uCover = gl.getUniformLocation(prog, "uCover");
    const uTime = gl.getUniformLocation(prog, "uTime");
    const uRipples = gl.getUniformLocation(prog, "uRipples[0]");
    const rippleData = new Float32Array(MAX_RIPPLES * 4);

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(window.innerWidth * dpr);
      canvas.height = Math.round(window.innerHeight * dpr);
      canvas.style.width = window.innerWidth + "px";
      canvas.style.height = window.innerHeight + "px";
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    resize();
    window.addEventListener("resize", resize);

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let running = true;
    const start = performance.now();

    const frame = () => {
      if (!running) return;
      raf = requestAnimationFrame(frame);
      const t = (performance.now() - start) / 1000;
      const st = stateRef.current;

      if (st.rain && t >= st.nextRain) {
        st.nextRain = t + 0.12 + Math.random() * 0.35;
        addRipple(Math.random(), 0.35 + Math.random() * 0.6, 0.4, t);
      }

      if (video.readyState >= 2) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
      }
      const vw = video.videoWidth || 432;
      const vh = video.videoHeight || 768;
      const screenAspect = canvas.width / canvas.height;
      const videoAspect = vw / vh;
      const cover = screenAspect > videoAspect
        ? [1, videoAspect / screenAspect]
        : [screenAspect / videoAspect, 1];

      rippleData.fill(0);
      st.ripples = st.ripples.filter((r) => t - r.t < 2.6);
      st.ripples.slice(-MAX_RIPPLES).forEach((r, i) => {
        rippleData[i * 4] = r.x;
        rippleData[i * 4 + 1] = r.y;
        rippleData[i * 4 + 2] = r.t;
        rippleData[i * 4 + 3] = r.s;
      });

      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform2f(uCover, cover[0], cover[1]);
      gl.uniform1f(uTime, t);
      gl.uniform4fv(uRipples, rippleData);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };

    function addRipple(x, y, s, t) {
      const now = t !== undefined ? t : (performance.now() - start) / 1000;
      stateRef.current.ripples.push({ x, y, s, t: now });
    }
    stateRef.current.addRipple = addRipple;

    const onVis = () => {
      if (document.hidden) {
        running = false;
        cancelAnimationFrame(raf);
        video.pause();
      } else if (!running) {
        running = true;
        video.play().catch(() => {});
        frame();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    video.play().catch(() => {});
    frame();

    return () => {
      running = false;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  const lastRef = useRef(null);
  const pointer = (e, strong) => {
    const x = e.clientX / window.innerWidth;
    const y = 1 - e.clientY / window.innerHeight;
    const last = lastRef.current;
    if (!strong && last) {
      const dx = (x - last.x) * window.innerWidth;
      const dy = (y - last.y) * window.innerHeight;
      if (dx * dx + dy * dy < 28 * 28) return;
    }
    lastRef.current = { x, y };
    stateRef.current.addRipple?.(x, y, strong ? 1.0 : 0.7);
    setHintGone(true);
  };

  return (
    <div
      className="gs-app"
      onPointerDown={(e) => pointer(e, true)}
      onPointerMove={(e) => {
        if (e.buttons > 0 || e.pointerType === "touch") pointer(e, false);
      }}
    >
      <video
        ref={videoRef}
        className={webglOk ? "gs-video-hidden" : "gs-video"}
        src="sea.mp4"
        poster="poster.jpg"
        autoPlay
        muted
        loop
        playsInline
        preload="auto"
        aria-hidden="true"
      />
      {webglOk && (
        <canvas ref={canvasRef} className="gs-canvas" aria-label="ガラスの海。触ると波紋が広がります" />
      )}
      <header className="gs-head">
        <h1>ガラスの海</h1>
        <p className={hintGone ? "gs-hint gs-hint-gone" : "gs-hint"}>触ると波紋</p>
      </header>
      <div className="gs-bar-wrap" onPointerDown={(e) => e.stopPropagation()}>
        <Glass className="gs-bar" aria-label="操作">
          <Button
            size="md"
            onClick={() => setRain((v) => !v)}
            aria-pressed={rain}
            aria-label="雨を降らせる"
            className={rain ? "gs-rain-on" : ""}
          >
            <CloudRain size={18} strokeWidth={1.8} aria-hidden="true" />
            雨
          </Button>
        </Glass>
      </div>
    </div>
  );
}
