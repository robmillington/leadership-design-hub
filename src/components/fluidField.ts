/**
 * A small WebGL2 fluid field: soft dye that follows the pointer, plus a few
 * particles carried by the same velocity. No dependencies. If float framebuffers
 * are unavailable, `mountFluid` throws and the page keeps the static wash.
 */

import { trailDissipation, velocityDissipation, type FluidTuning } from "./fluidConfig";

export interface FluidHandle {
  destroy: () => void;
}

type Mode = "light" | "dark";

interface FBO {
  tex: WebGLTexture;
  fb: WebGLFramebuffer;
  w: number;
  h: number;
}

interface DoubleFBO {
  read: FBO;
  write: FBO;
  swap: () => void;
}

const VERT = `#version 300 es
out vec2 vUv;
void main() {
  vec2 pos = gl_VertexID == 0
    ? vec2(-1.0, -1.0)
    : gl_VertexID == 1
      ? vec2(3.0, -1.0)
      : vec2(-1.0, 3.0);
  vUv = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}`;

const SPLAT = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTarget;
uniform vec2 uPoint;
uniform vec3 uColor;
uniform float uRadius;
uniform float uAspect;
out vec4 fragColor;
void main() {
  vec2 p = vUv - uPoint;
  p.x *= uAspect;
  float g = exp(-dot(p, p) / (2.0 * uRadius * uRadius));
  fragColor = vec4(texture(uTarget, vUv).rgb + uColor * g, 1.0);
}`;

const ADVECT = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uSource;
uniform sampler2D uVelocity;
uniform float uDt;
uniform float uDissipation;
out vec4 fragColor;
void main() {
  vec2 vel = texture(uVelocity, vUv).xy;
  vec2 coord = clamp(vUv - uDt * vel, vec2(0.0), vec2(1.0));
  fragColor = vec4(texture(uSource, coord).rgb * uDissipation, 1.0);
}`;

const DIVERGENCE = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uVelocity;
uniform vec2 uTexel;
out vec4 fragColor;
void main() {
  float L = texture(uVelocity, vUv - vec2(uTexel.x, 0.0)).x;
  float R = texture(uVelocity, vUv + vec2(uTexel.x, 0.0)).x;
  float B = texture(uVelocity, vUv - vec2(0.0, uTexel.y)).y;
  float T = texture(uVelocity, vUv + vec2(0.0, uTexel.y)).y;
  fragColor = vec4(0.5 * (R - L + T - B), 0.0, 0.0, 1.0);
}`;

const PRESSURE = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uPressure;
uniform sampler2D uDivergence;
uniform vec2 uTexel;
out vec4 fragColor;
void main() {
  float L = texture(uPressure, vUv - vec2(uTexel.x, 0.0)).x;
  float R = texture(uPressure, vUv + vec2(uTexel.x, 0.0)).x;
  float B = texture(uPressure, vUv - vec2(0.0, uTexel.y)).x;
  float T = texture(uPressure, vUv + vec2(0.0, uTexel.y)).x;
  float div = texture(uDivergence, vUv).x;
  fragColor = vec4((L + R + B + T - div) * 0.25, 0.0, 0.0, 1.0);
}`;

const GRADIENT = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uVelocity;
uniform sampler2D uPressure;
uniform vec2 uTexel;
out vec4 fragColor;
void main() {
  float L = texture(uPressure, vUv - vec2(uTexel.x, 0.0)).x;
  float R = texture(uPressure, vUv + vec2(uTexel.x, 0.0)).x;
  float B = texture(uPressure, vUv - vec2(0.0, uTexel.y)).x;
  float T = texture(uPressure, vUv + vec2(0.0, uTexel.y)).x;
  vec2 vel = texture(uVelocity, vUv).xy - vec2(R - L, T - B);
  fragColor = vec4(vel, 0.0, 1.0);
}`;

const DISPLAY = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uDye;
uniform float uGain;
uniform float uCenter;
out vec4 fragColor;
void main() {
  vec3 dye = max(texture(uDye, vUv).rgb, vec3(0.0)) * uGain;
  float edge = smoothstep(0.14, 0.46, abs(vUv.x - 0.5));
  float presence = mix(uCenter, 1.0, edge);
  vec3 rgb = dye * presence;
  float a = clamp(max(rgb.r, max(rgb.g, rgb.b)), 0.0, 0.34);
  fragColor = vec4(min(rgb, vec3(a)), a);
}`;

const PARTICLE_UPDATE = `#version 300 es
precision highp float;
in vec2 iPos;
in float iLife;
in float iSeed;
uniform sampler2D uVelocity;
uniform float uDt;
uniform float uTime;
uniform float uAmbient;
uniform float uLifeSeconds;
out vec2 oPos;
out float oLife;
out float oSeed;

float hash(float n) {
  return fract(sin(n * 127.1 + 311.7) * 43758.5453);
}

void main() {
  vec2 pos = iPos;
  vec2 vel = texture(uVelocity, clamp(pos, vec2(0.001), vec2(0.999))).xy;
  float speed = length(vel);
  if (speed > 0.45) vel *= 0.45 / speed;
  float ang = iSeed * 6.2831853 + uTime * 0.11;
  vec2 drift = vec2(cos(ang), sin(ang * 1.37)) * uAmbient;
  pos += (vel + drift) * uDt;
  float life = iLife - uDt / uLifeSeconds;
  if (life <= 0.0 || pos.x < -0.04 || pos.y < -0.04 || pos.x > 1.04 || pos.y > 1.04) {
    pos = vec2(hash(iSeed + uTime), hash(iSeed * 2.17 + 4.2));
    life = 1.0;
  }
  oPos = pos;
  oLife = life;
  oSeed = iSeed;
  gl_Position = vec4(0.0);
}`;

const PARTICLE_UPDATE_FRAG = `#version 300 es
precision highp float;
out vec4 fragColor;
void main() { fragColor = vec4(0.0); }`;

const PARTICLE_DRAW = `#version 300 es
precision highp float;
in vec2 iPos;
in float iLife;
in float iSeed;
uniform float uSize;
uniform float uCenter;
out float vFade;
void main() {
  vec2 clip = iPos * 2.0 - 1.0;
  gl_Position = vec4(clip, 0.0, 1.0);
  gl_PointSize = uSize * (0.55 + fract(iSeed * 17.13) * 0.9);
  float lifeFade = smoothstep(0.0, 0.12, iLife);
  float edge = smoothstep(0.14, 0.46, abs(iPos.x - 0.5));
  vFade = lifeFade * mix(uCenter, 1.0, edge);
}`;

const PARTICLE_FRAG = `#version 300 es
precision highp float;
in float vFade;
uniform vec3 uColor;
out vec4 fragColor;
void main() {
  float d = length(gl_PointCoord - vec2(0.5));
  float circle = smoothstep(0.5, 0.08, d);
  float a = circle * vFade * 0.22;
  fragColor = vec4(uColor * a, a);
}`;

export function mountFluid(canvas: HTMLCanvasElement, tuning: FluidTuning): FluidHandle {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: true,
    powerPreference: "low-power",
    preserveDrawingBuffer: false,
  });
  if (!gl) throw new Error("WebGL2 unavailable");

  const formats = floatFormats(gl);
  if (!formats) {
    throw new Error("Float framebuffers unavailable");
  }

  const programs = {
    splat: program(gl, VERT, SPLAT),
    advect: program(gl, VERT, ADVECT),
    divergence: program(gl, VERT, DIVERGENCE),
    pressure: program(gl, VERT, PRESSURE),
    gradient: program(gl, VERT, GRADIENT),
    display: program(gl, VERT, DISPLAY),
    update: program(gl, PARTICLE_UPDATE, PARTICLE_UPDATE_FRAG, ["oPos", "oLife", "oSeed"]),
    draw: program(gl, PARTICLE_DRAW, PARTICLE_FRAG),
  };

  let velocity: DoubleFBO | null = null;
  let dye: DoubleFBO | null = null;
  let pressure: DoubleFBO | null = null;
  let divergence: FBO | null = null;
  let dpr = 1;
  let simW = 32;
  let simH = 32;

  const count = Math.max(4, Math.round(tuning.density));
  const buffers = [gl.createBuffer(), gl.createBuffer()];
  if (!buffers[0] || !buffers[1]) throw new Error("Buffer allocation failed");
  const seed = seedParticles(count);
  for (const buffer of buffers) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, seed, gl.DYNAMIC_COPY);
  }
  let particleRead = 0;
  const transform = gl.createTransformFeedback();
  if (!transform) throw new Error("Transform feedback unavailable");

  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.BLEND);

  let mode: Mode = document.documentElement.classList.contains("dark") ? "dark" : "light";
  let running = !document.hidden;
  let last = performance.now();
  let time = 0;
  let frame = 0;
  let hasPointer = false;
  let pointerX = 0.5;
  let pointerY = 0.5;
  const splats: { x: number; y: number; dx: number; dy: number }[] = [];

  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, tuning.maxDpr);
    const width = Math.max(1, Math.floor(rect.width * dpr));
    const height = Math.max(1, Math.floor(rect.height * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const next = simSize(rect.width, rect.height, tuning.simScale, tuning.maxSimResolution);
    if (!velocity || next.w !== simW || next.h !== simH) {
      releaseDouble(gl, velocity);
      releaseDouble(gl, dye);
      releaseDouble(gl, pressure);
      deleteFBO(gl, divergence);
      simW = next.w;
      simH = next.h;
      velocity = doubleFBO(gl, simW, simH, formats);
      dye = doubleFBO(gl, simW, simH, formats);
      pressure = doubleFBO(gl, simW, simH, formats);
      divergence = singleFBO(gl, simW, simH, formats);
      clearField(gl, velocity);
      clearField(gl, dye);
      clearField(gl, pressure);
    }
  };

  const onPointer = (event: PointerEvent) => {
    const x = event.clientX / Math.max(1, window.innerWidth);
    const y = 1 - event.clientY / Math.max(1, window.innerHeight);
    if (!hasPointer) {
      pointerX = x;
      pointerY = y;
      hasPointer = true;
      return;
    }
    const dx = x - pointerX;
    const dy = y - pointerY;
    pointerX = x;
    pointerY = y;
    if (dx * dx + dy * dy < 1e-7) return;
    const dist = Math.hypot(dx, dy);
    const steps = Math.min(6, Math.max(1, Math.ceil(dist / 0.02)));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      splats.push({
        x: pointerX - dx * (1 - t),
        y: pointerY - dy * (1 - t),
        dx: dx / steps,
        dy: dy / steps,
      });
    }
  };

  const onPointerOut = (event: PointerEvent) => {
    if (!event.relatedTarget) hasPointer = false;
  };

  const onVisibility = () => {
    if (document.hidden) {
      running = false;
      return;
    }
    if (!running) {
      running = true;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  };

  const observer = new MutationObserver(() => {
    const next: Mode = document.documentElement.classList.contains("dark") ? "dark" : "light";
    if (next === mode) return;
    mode = next;
    if (dye) clearField(gl, dye);
  });
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

  const resizeObserver = new ResizeObserver(() => resize());
  resizeObserver.observe(canvas);
  window.addEventListener("pointermove", onPointer, { passive: true });
  window.addEventListener("pointerout", onPointerOut, { passive: true });
  document.addEventListener("visibilitychange", onVisibility);
  canvas.addEventListener("webglcontextlost", onContextLost, { passive: false });

  resize();

  const tick = (now: number) => {
    if (!running || gl.isContextLost() || !velocity || !dye || !pressure || !divergence) return;
    const dt = Math.min(0.033, Math.max(0.001, (now - last) / 1000));
    last = now;
    time += dt;

    const aspect = simW / Math.max(1, simH);
    const texel = [1 / simW, 1 / simH];
    const palette = tuning.colors[mode];
    const color = mixPalette(palette.dye, time * 0.07);
    const gain = tuning.intensity * 0.16;

    const pending = splats.splice(0, splats.length);
    for (const splat of pending) {
      const vx = clamp((splat.dx / dt) * tuning.force, -0.85, 0.85);
      const vy = clamp((splat.dy / dt) * tuning.force, -0.85, 0.85);
      splatAt(
        gl,
        programs.splat,
        velocity,
        splat.x,
        splat.y,
        [vx, vy, 0],
        tuning.splatRadius,
        aspect
      );
      splatAt(
        gl,
        programs.splat,
        dye,
        splat.x,
        splat.y,
        scale3(color, gain),
        tuning.splatRadius,
        aspect
      );
    }

    const ax = 0.5 + Math.sin(time * 0.05) * 0.28;
    const ay = 0.48 + Math.cos(time * 0.041) * 0.22;
    const ambientForce = tuning.ambient * 0.012;
    splatAt(
      gl,
      programs.splat,
      velocity,
      ax,
      ay,
      [Math.cos(time * 0.16) * ambientForce, Math.sin(time * 0.13) * ambientForce, 0],
      tuning.splatRadius * 1.8,
      aspect
    );
    const ambientDye = tuning.intensity * tuning.ambient * 0.01;
    splatAt(
      gl,
      programs.splat,
      dye,
      ax,
      ay,
      scale3(color, ambientDye),
      tuning.splatRadius * 2.2,
      aspect
    );

    blit(gl, programs.advect, velocity.write, (set) => {
      bindTex(gl, programs.advect, "uSource", velocity!.read.tex, 0);
      bindTex(gl, programs.advect, "uVelocity", velocity!.read.tex, 1);
      set("uDt", dt);
      set("uDissipation", velocityDissipation(dt, tuning.fadeSeconds));
    });
    velocity.swap();

    blit(gl, programs.divergence, divergence, (set) => {
      bindTex(gl, programs.divergence, "uVelocity", velocity!.read.tex, 0);
      set("uTexel", texel);
    });

    clearField(gl, pressure);
    for (let i = 0; i < 10; i++) {
      blit(gl, programs.pressure, pressure.write, (set) => {
        bindTex(gl, programs.pressure, "uPressure", pressure!.read.tex, 0);
        bindTex(gl, programs.pressure, "uDivergence", divergence!.tex, 1);
        set("uTexel", texel);
      });
      pressure.swap();
    }

    blit(gl, programs.gradient, velocity.write, (set) => {
      bindTex(gl, programs.gradient, "uPressure", pressure!.read.tex, 0);
      bindTex(gl, programs.gradient, "uVelocity", velocity!.read.tex, 1);
      set("uTexel", texel);
    });
    velocity.swap();

    blit(gl, programs.advect, dye.write, (set) => {
      bindTex(gl, programs.advect, "uVelocity", velocity!.read.tex, 0);
      bindTex(gl, programs.advect, "uSource", dye!.read.tex, 1);
      set("uDt", dt);
      set("uDissipation", trailDissipation(dt, tuning.fadeSeconds));
    });
    dye.swap();

    stepParticles(gl, programs.update, transform, buffers, particleRead, count, {
      velocity: velocity.read.tex,
      dt,
      time,
      ambient: tuning.ambient * 0.02,
      life: 16,
    });
    particleRead = 1 - particleRead;

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(programs.display);
    bindTex(gl, programs.display, "uDye", dye.read.tex, 0);
    gl.uniform1f(uniform(gl, programs.display, "uGain"), 1);
    gl.uniform1f(uniform(gl, programs.display, "uCenter"), tuning.centerCalm);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(programs.draw);
    bindParticleAttribs(gl, programs.draw, buffers[particleRead]);
    gl.uniform1f(uniform(gl, programs.draw, "uSize"), tuning.particleSize * dpr);
    gl.uniform1f(uniform(gl, programs.draw, "uCenter"), tuning.centerCalm);
    gl.uniform3fv(uniform(gl, programs.draw, "uColor"), palette.particle);
    gl.drawArrays(gl.POINTS, 0, count);
    gl.disable(gl.BLEND);

    if (running) frame = requestAnimationFrame(tick);
  };

  frame = requestAnimationFrame(tick);
  canvas.dataset.ready = "true";

  function onContextLost(event: Event) {
    event.preventDefault();
    running = false;
    cancelAnimationFrame(frame);
  }

  return {
    destroy() {
      running = false;
      cancelAnimationFrame(frame);
      observer.disconnect();
      resizeObserver.disconnect();
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("pointerout", onPointerOut);
      document.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      deleteFBO(gl, velocity?.read);
      deleteFBO(gl, velocity?.write);
      deleteFBO(gl, dye?.read);
      deleteFBO(gl, dye?.write);
      deleteFBO(gl, pressure?.read);
      deleteFBO(gl, pressure?.write);
      deleteFBO(gl, divergence);
      gl.deleteTransformFeedback(transform);
      gl.deleteBuffer(buffers[0]);
      gl.deleteBuffer(buffers[1]);
      for (const item of Object.values(programs)) gl.deleteProgram(item);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      delete canvas.dataset.ready;
    },
  };
}

function floatFormats(gl: WebGL2RenderingContext) {
  if (!gl.getExtension("EXT_color_buffer_float")) return null;
  const internal = gl.RGBA16F;
  const type = gl.HALF_FLOAT;
  const tex = gl.createTexture();
  const fb = gl.createFramebuffer();
  if (!tex || !fb) return null;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, internal, 4, 4, 0, gl.RGBA, type, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(fb);
  gl.deleteTexture(tex);
  if (!ok) return null;
  return { internal, type };
}

function program(
  gl: WebGL2RenderingContext,
  vert: string,
  frag: string,
  varyings?: string[]
): WebGLProgram {
  const vs = shader(gl, gl.VERTEX_SHADER, vert);
  const fs = shader(gl, gl.FRAGMENT_SHADER, frag);
  const prog = gl.createProgram();
  if (!prog) throw new Error("Program allocation failed");
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  if (varyings) gl.transformFeedbackVaryings(prog, varyings, gl.INTERLEAVED_ATTRIBS);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog) || "Link failed";
    gl.deleteProgram(prog);
    throw new Error(log);
  }
  return prog;
}

function shader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const sh = gl.createShader(type);
  if (!sh) throw new Error("Shader allocation failed");
  gl.shaderSource(sh, source);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh) || "Compile failed";
    gl.deleteShader(sh);
    throw new Error(log);
  }
  return sh;
}

function singleFBO(
  gl: WebGL2RenderingContext,
  w: number,
  h: number,
  formats: { internal: number; type: number }
): FBO {
  const tex = gl.createTexture();
  const fb = gl.createFramebuffer();
  if (!tex || !fb) throw new Error("Framebuffer allocation failed");
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, formats.internal, w, h, 0, gl.RGBA, formats.type, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { tex, fb, w, h };
}

function doubleFBO(
  gl: WebGL2RenderingContext,
  w: number,
  h: number,
  formats: { internal: number; type: number }
): DoubleFBO {
  let read = singleFBO(gl, w, h, formats);
  let write = singleFBO(gl, w, h, formats);
  return {
    get read() {
      return read;
    },
    get write() {
      return write;
    },
    swap() {
      const next = read;
      read = write;
      write = next;
    },
  };
}

function clearField(gl: WebGL2RenderingContext, target: DoubleFBO | FBO) {
  gl.clearColor(0, 0, 0, 0);
  const list = "read" in target ? [target.read, target.write] : [target];
  for (const fbo of list) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo.fb);
    gl.viewport(0, 0, fbo.w, fbo.h);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}

function deleteFBO(gl: WebGL2RenderingContext, fbo?: FBO | null) {
  if (!fbo) return;
  gl.deleteFramebuffer(fbo.fb);
  gl.deleteTexture(fbo.tex);
}

function releaseDouble(gl: WebGL2RenderingContext, target: DoubleFBO | null) {
  if (!target) return;
  deleteFBO(gl, target.read);
  deleteFBO(gl, target.write);
}

type UniformSetter = (name: string, value: number | number[]) => void;

function blit(
  gl: WebGL2RenderingContext,
  prog: WebGLProgram,
  target: FBO,
  setUniforms: (set: UniformSetter) => void
) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, target.fb);
  gl.viewport(0, 0, target.w, target.h);
  gl.useProgram(prog);
  setUniforms((name, value) => {
    const loc = uniform(gl, prog, name);
    if (typeof value === "number") gl.uniform1f(loc, value);
    else if (value.length === 2) gl.uniform2fv(loc, value);
    else gl.uniform3fv(loc, value);
  });
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

function splatAt(
  gl: WebGL2RenderingContext,
  prog: WebGLProgram,
  target: DoubleFBO,
  x: number,
  y: number,
  color: number[],
  radius: number,
  aspect: number
) {
  blit(gl, prog, target.write, (set) => {
    bindTex(gl, prog, "uTarget", target.read.tex, 0);
    gl.uniform2f(uniform(gl, prog, "uPoint"), x, y);
    gl.uniform3fv(uniform(gl, prog, "uColor"), color);
    gl.uniform1f(uniform(gl, prog, "uRadius"), radius);
    gl.uniform1f(uniform(gl, prog, "uAspect"), aspect);
    set("uRadius", radius);
  });
  target.swap();
}

function bindTex(
  gl: WebGL2RenderingContext,
  prog: WebGLProgram,
  name: string,
  tex: WebGLTexture,
  unit: number
) {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.uniform1i(uniform(gl, prog, name), unit);
}

const uniformCache = new WeakMap<WebGLProgram, Map<string, WebGLUniformLocation | null>>();

function uniform(gl: WebGL2RenderingContext, prog: WebGLProgram, name: string) {
  let map = uniformCache.get(prog);
  if (!map) {
    map = new Map();
    uniformCache.set(prog, map);
  }
  if (!map.has(name)) map.set(name, gl.getUniformLocation(prog, name));
  return map.get(name) ?? null;
}

function stepParticles(
  gl: WebGL2RenderingContext,
  prog: WebGLProgram,
  transform: WebGLTransformFeedback,
  buffers: WebGLBuffer[],
  readIndex: number,
  count: number,
  input: { velocity: WebGLTexture; dt: number; time: number; ambient: number; life: number }
) {
  const writeIndex = 1 - readIndex;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffers[readIndex]);
  bindUpdateAttribs(gl, prog);
  bindTex(gl, prog, "uVelocity", input.velocity, 0);
  gl.uniform1f(uniform(gl, prog, "uDt"), input.dt);
  gl.uniform1f(uniform(gl, prog, "uTime"), input.time);
  gl.uniform1f(uniform(gl, prog, "uAmbient"), input.ambient);
  gl.uniform1f(uniform(gl, prog, "uLifeSeconds"), input.life);
  gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, transform);
  gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, buffers[writeIndex]);
  gl.enable(gl.RASTERIZER_DISCARD);
  gl.beginTransformFeedback(gl.POINTS);
  gl.drawArrays(gl.POINTS, 0, count);
  gl.endTransformFeedback();
  gl.disable(gl.RASTERIZER_DISCARD);
  gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
  gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
}

function bindUpdateAttribs(gl: WebGL2RenderingContext, prog: WebGLProgram) {
  const stride = 16;
  enableAttrib(gl, prog, "iPos", 2, stride, 0);
  enableAttrib(gl, prog, "iLife", 1, stride, 8);
  enableAttrib(gl, prog, "iSeed", 1, stride, 12);
}

function bindParticleAttribs(gl: WebGL2RenderingContext, prog: WebGLProgram, buffer: WebGLBuffer) {
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  bindUpdateAttribs(gl, prog);
}

function enableAttrib(
  gl: WebGL2RenderingContext,
  prog: WebGLProgram,
  name: string,
  size: number,
  stride: number,
  offset: number
) {
  const loc = gl.getAttribLocation(prog, name);
  if (loc < 0) return;
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, offset);
}

function seedParticles(count: number): Float32Array {
  const data = new Float32Array(count * 4);
  const cols = Math.ceil(Math.sqrt(count * 1.45));
  const rows = Math.ceil(count / cols);
  let i = 0;
  for (let y = 0; y < rows && i < count; y++) {
    for (let x = 0; x < cols && i < count; x++) {
      const jx = (Math.random() - 0.5) * 0.65;
      const jy = (Math.random() - 0.5) * 0.65;
      data[i * 4] = clamp((x + 0.5 + jx) / cols, 0.03, 0.97);
      data[i * 4 + 1] = clamp((y + 0.5 + jy) / rows, 0.03, 0.97);
      data[i * 4 + 2] = 0.25 + Math.random() * 0.75;
      data[i * 4 + 3] = Math.random();
      i++;
    }
  }
  return data;
}

function simSize(cssW: number, cssH: number, scale: number, maxRes: number) {
  let w = Math.max(32, Math.round(Math.max(1, cssW) * scale));
  let h = Math.max(32, Math.round(Math.max(1, cssH) * scale));
  const longest = Math.max(w, h);
  if (longest > maxRes) {
    const fit = maxRes / longest;
    w = Math.max(32, Math.round(w * fit));
    h = Math.max(32, Math.round(h * fit));
  }
  return { w, h };
}

function mixPalette(colors: [number, number, number][], t: number): [number, number, number] {
  if (colors.length === 0) return [0.5, 0.5, 0.5];
  if (colors.length === 1) return colors[0];
  const wrapped = ((t % colors.length) + colors.length) % colors.length;
  const index = Math.floor(wrapped);
  const next = (index + 1) % colors.length;
  const f = wrapped - index;
  const smooth = f * f * (3 - 2 * f);
  return [
    colors[index][0] + (colors[next][0] - colors[index][0]) * smooth,
    colors[index][1] + (colors[next][1] - colors[index][1]) * smooth,
    colors[index][2] + (colors[next][2] - colors[index][2]) * smooth,
  ];
}

function scale3(color: [number, number, number], gain: number): [number, number, number] {
  return [color[0] * gain, color[1] * gain, color[2] * gain];
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
