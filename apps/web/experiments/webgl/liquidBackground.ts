/**
 * Атмосферная текстура и преломление отрисовываются на одном WebGL2 canvas.
 * Сначала фон записывается в текстуру, затем стекло сдвигает её выборку
 * в видимых областях. Без WebGL2 остаётся статичный CSS-фон с зерном.
 */

import { drawOpticalGlass, OPTICAL_FRAGMENT_SHADER } from './opticalGlass';
import { THEME_EVENT } from '../../src/lib/theme';

// Шейдеры в GLSL ES 3.00: строка "#version" должна быть первой в источнике.
const VERTEX_SHADER = `#version 300 es
layout(location=0) in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER = `#version 300 es
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

uniform vec2 u_resolution;
uniform float u_time;
uniform vec2 u_mouse;
// Палитра приходит из JS (светлая/тёмная тема)
uniform vec3 u_c1;
uniform vec3 u_c2;
uniform vec3 u_c3;
uniform vec3 u_c4;
in vec2 v_uv;
out vec4 outColor;

// Simplex noise 2D (Ashima Arts / Stefan Gustavson, MIT)
vec3 permute(vec3 x) {
  return mod(((x * 34.0) + 1.0) * x, 289.0);
}

float snoise(vec2 v) {
  const vec4 C = vec4(
    0.211324865405187, 0.366025403784439,
    -0.577350269189626, 0.024390243902439
  );
  vec2 i = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod(i, 289.0);
  vec3 p = permute(
    permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0)
  );
  vec3 m = max(
    0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)),
    0.0
  );
  m = m * m;
  m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

void main() {
  vec2 p = (v_uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0);
  float t = u_time * 0.010;
  vec2 drift = 0.055 * vec2(sin(t), cos(t * 0.81));
  vec2 q = p + drift;
  vec2 warp = vec2(snoise(q * 1.04 + 2.4), snoise(q * 0.92 - 3.8));
  q += warp * 0.23;

  // Перекрывающиеся объёмы взвеси с разной резкостью и направлением света.
  float body = snoise(q * vec2(1.22, 1.63) + vec2(7.2, 0.5));
  float mist = snoise(q * 1.9 + warp * 0.23);
  float plume = smoothstep(-0.49, 0.62, body + mist * 0.24);
  float paleVeil = smoothstep(-0.55, 0.65, snoise(q * vec2(0.93, 1.94) - 6.1));
  float fiber = snoise(q * vec2(2.8, 6.4) + warp * 0.9);
  float sidelighting = 1.0 - smoothstep(0.06, 1.04, length((p - vec2(-0.36, 0.24)) * vec2(0.9, 1.1)));
  float vignette = smoothstep(0.42, 1.22, length(p * vec2(0.83, 1.3)));
  float cursor = exp(-dot(v_uv - u_mouse, v_uv - u_mouse) * 14.0);

  vec3 col = mix(u_c1, u_c2, plume * 0.85);
  col = mix(col, u_c3, paleVeil * 0.47 * (1.0 - plume * 0.37));
  col = mix(col, u_c4, sidelighting * (0.25 + 0.22 * paleVeil));
  col *= 1.0 - vignette * 0.15;
  col += vec3(mist * 0.026 + fiber * 0.010 + cursor * 0.008);

  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

/** Молочный свет, серебристая взвесь и холодные тени. */
type Palette = [number, number, number][];
const PALETTE_LIGHT: Palette = [
  [0.92, 0.925, 0.918],
  [0.60, 0.657, 0.705],
  [0.69, 0.74, 0.774],
  [0.99, 0.978, 0.95],
];
const PALETTE_DARK: Palette = [
  [0.105, 0.132, 0.163],
  [0.205, 0.25, 0.295],
  [0.135, 0.189, 0.237],
  [0.31, 0.359, 0.407],
];

/** Ограничение devicePixelRatio, чтобы не грузить слабые устройства. */
const MAX_DPR = 1.35;
const MAX_PIXELS = 2_500_000;
const MIN_DRAW_INTERVAL = 1000 / 30;
/** Средняя длительность кадра (мс), выше которой снижаем разрешение. */
const FRAME_BUDGET_MS = 28;
/** Минимальный множитель разрешения. */
const MIN_SCALE = 0.5;
/** Интервал проверки качества (мс). */
const QUALITY_CHECK_MS = 2000;

/**
 * Инициализирует «жидкий» фон на переданном canvas.
 * Возвращает функцию очистки (остановка цикла, слушатели, GPU-ресурсы).
 */
export function createLiquidBackground(canvas: HTMLCanvasElement): () => void {
  const maybeGl = canvas.getContext('webgl2', {
    antialias: false,
    alpha: false,
    depth: false,
    stencil: false,
    powerPreference: 'low-power',
  });
  if (!maybeGl) {
    canvas.style.display = 'none';
    console.info('WebGL2 недоступен — используется статичный CSS-фон');
    return () => undefined;
  }
  // Не-null контекст: сужение типа не попадает во вложенные функции
  const gl: WebGL2RenderingContext = maybeGl;
  // При prefers-reduced-motion рисуем один статичный кадр без цикла
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    .matches;

  let program: WebGLProgram | null = null;
  let buffer: WebGLBuffer | null = null;
  let opticalProgram: WebGLProgram | null = null;
  let scene: WebGLFramebuffer | null = null;
  let texture: WebGLTexture | null = null;
  let sceneWidth = 0;
  let sceneHeight = 0;
  let optics: Parameters<typeof drawOpticalGlass>[2] | null = null;
  let opticalReady = false;
  let redraw = 0;
  let uResolution: WebGLUniformLocation | null = null;
  let uTime: WebGLUniformLocation | null = null;
  let uMouse: WebGLUniformLocation | null = null;
  let uColors: (WebGLUniformLocation | null)[] = [];
  let raf = 0;
  let running = false;
  let lastTime = 0;
  let lastDraw = 0;
  let sceneDirty = true;
  let time = 0;

  // Адаптивное качество: если кадры длиннее бюджета — уменьшаем разрешение
  let quality = 1;
  let frameAccumMs = 0;
  let frameCount = 0;
  let lastQualityCheck = 0;

  // Текущая и целевая позиции курсора (нормализованные) — плавное следование
  const mouse = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5 };

  function compile(type: number, source: string): WebGLShader | null {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.error('Ошибка компиляции шейдера:', gl.getShaderInfoLog(shader));
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  function link(fragment: string): WebGLProgram | null {
    const vs = compile(gl.VERTEX_SHADER, VERTEX_SHADER);
    const fs = compile(gl.FRAGMENT_SHADER, fragment);
    if (!vs || !fs) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return null;
    }
    const linked = gl.createProgram();
    if (!linked) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return null;
    }
    gl.attachShader(linked, vs);
    gl.attachShader(linked, fs);
    gl.linkProgram(linked);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(linked, gl.LINK_STATUS)) {
      console.error(
        'Ошибка линковки шейдерной программы:',
        gl.getProgramInfoLog(linked),
      );
      gl.deleteProgram(linked);
      return null;
    }
    return linked;
  }

  /** Программы и буфер для полноэкранного прохода. */
  function init(): boolean {
    const linked = link(FRAGMENT_SHADER);
    if (!linked) return false;
    program = linked;
    gl.useProgram(program);

    buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    // Треугольная полоса из 4 вершин на весь экран
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );
    const aPos = gl.getAttribLocation(program, 'a_pos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    uResolution = gl.getUniformLocation(program, 'u_resolution');
    uTime = gl.getUniformLocation(program, 'u_time');
    uMouse = gl.getUniformLocation(program, 'u_mouse');
    uColors = ['u_c1', 'u_c2', 'u_c3', 'u_c4'].map((name) =>
      gl.getUniformLocation(linked, name),
    );
    applyPalette();

    opticalProgram = link(OPTICAL_FRAGMENT_SHADER);
    scene = gl.createFramebuffer();
    texture = gl.createTexture();
    sceneWidth = 0;
    sceneHeight = 0;
    opticalReady = false;
    if (opticalProgram && scene && texture) {
      optics = {
        pixels: gl.getUniformLocation(opticalProgram, 'u_pixels'),
        rect: gl.getUniformLocation(opticalProgram, 'u_rect'),
        material: gl.getUniformLocation(opticalProgram, 'u_material'),
        dark: gl.getUniformLocation(opticalProgram, 'u_dark'),
        clip: gl.getUniformLocation(opticalProgram, 'u_clip'),
      };
      gl.useProgram(opticalProgram);
      gl.uniform1i(gl.getUniformLocation(opticalProgram, 'u_scene'), 0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    return true;
  }

  /** Backing-store под CSS-размер, DPR (≤ MAX_DPR) и текущее качество. */
  function resize(): void {
    const cssPixels = Math.max(1, canvas.clientWidth * canvas.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR, Math.sqrt(MAX_PIXELS / cssPixels)) * quality;
    const width = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const height = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    if (opticalProgram && scene && texture && (width !== sceneWidth || height !== sceneHeight)) {
      sceneWidth = width;
      sceneHeight = height;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, scene);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      opticalReady = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      document.documentElement.toggleAttribute('data-optical-webgl', opticalReady);
    }
    sceneDirty = true;
    requestStillFrame();
  }

  function render(refreshScene = true): void {
    if (gl.isContextLost()) return;
    const useOptics = opticalReady && opticalProgram && optics && scene && texture &&
      document.querySelector('[data-optical-glass]');
    if (!useOptics || refreshScene || sceneDirty) {
      gl.useProgram(program);
      if (useOptics) gl.bindFramebuffer(gl.FRAMEBUFFER, scene);
      gl.uniform2f(uResolution, canvas.width, canvas.height);
      gl.uniform1f(uTime, time);
      gl.uniform2f(uMouse, mouse.x, mouse.y);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      sceneDirty = !useOptics;
    }
    if (useOptics && opticalProgram && optics) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, scene);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
      gl.blitFramebuffer(0, 0, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      drawOpticalGlass(gl, opticalProgram, optics, canvas);
    }
  }

  function requestStillFrame(): void {
    if (!reduceMotion || redraw || document.hidden) return;
    redraw = requestAnimationFrame(() => {
      redraw = 0;
      render();
    });
  }

  /** Палитра по эффективной теме (data-theme на <html>). */
  function applyPalette(): void {
    gl.useProgram(program);
    const palette =
      document.documentElement.dataset.theme === 'dark'
        ? PALETTE_DARK
        : PALETTE_LIGHT;
    palette.forEach((rgb, index) => {
      const location = uColors[index] ?? null;
      gl.uniform3f(location, rgb[0] ?? 0, rgb[1] ?? 0, rgb[2] ?? 0);
    });
  }

  /** Смена темы: обновить палитру; если анимация не идёт — перерисовать кадр. */
  function onTheme(): void {
    applyPalette();
    sceneDirty = true;
    requestStillFrame();
  }

  function frame(now: number): void {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    const delta = lastTime ? Math.min((now - lastTime) / 1000, 0.1) : 0;
    lastTime = now;
    time += delta;
    mouse.x += (mouse.tx - mouse.x) * 0.06;
    mouse.y += (mouse.ty - mouse.y) * 0.06;

    // Адаптивное качество: длинные кадры → ниже разрешение canvas
    frameAccumMs += delta * 1000;
    frameCount += 1;
    if (now - lastQualityCheck >= QUALITY_CHECK_MS && frameCount >= 20) {
      if (frameAccumMs / frameCount > FRAME_BUDGET_MS && quality > MIN_SCALE) {
        quality = Math.max(MIN_SCALE, quality * 0.75);
        resize();
      }
      frameAccumMs = 0;
      frameCount = 0;
      lastQualityCheck = now;
    }
    const refreshScene = now - lastDraw >= MIN_DRAW_INTERVAL - 1;
    if (refreshScene) lastDraw = now;
    render(refreshScene);
  }

  function start(): void {
    if (running) return;
    running = true;
    lastTime = 0;
    lastDraw = 0;
    lastQualityCheck = performance.now();
    raf = requestAnimationFrame(frame);
  }

  function stop(): void {
    running = false;
    cancelAnimationFrame(raf);
  }

  function onPointerMove(e: PointerEvent): void {
    mouse.tx = e.clientX / window.innerWidth;
    mouse.ty = 1 - e.clientY / window.innerHeight;
  }

  function onVisibility(): void {
    if (document.hidden) stop();
    else if (reduceMotion) requestStillFrame();
    else start();
  }

  function onContextLost(e: Event): void {
    e.preventDefault();
    stop();
    document.documentElement.removeAttribute('data-optical-webgl');
    canvas.style.visibility = 'hidden';
  }

  function onContextRestored(): void {
    if (init()) {
      canvas.style.visibility = '';
      resize();
      if (reduceMotion) render();
      else start();
    } else {
      canvas.style.display = 'none';
    }
  }

  if (!init()) {
    canvas.style.display = 'none';
    return () => undefined;
  }
  resize();
  if (!reduceMotion) start();

  const observer = reduceMotion ? new MutationObserver(requestStillFrame) : null;
  observer?.observe(document.getElementById('root') ?? document.body, {
    subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style', 'inert', 'hidden', 'data-fade-top', 'data-fade-bottom'],
  });
  document.addEventListener('scroll', requestStillFrame, true);
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);
  window.visualViewport?.addEventListener('resize', resize);
  window.addEventListener('resize', resize);
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener(THEME_EVENT, onTheme);
  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);

  return () => {
    stop();
    cancelAnimationFrame(redraw);
    observer?.disconnect();
    resizeObserver.disconnect();
    window.visualViewport?.removeEventListener('resize', resize);
    document.removeEventListener('scroll', requestStillFrame, true);
    document.documentElement.removeAttribute('data-optical-webgl');
    window.removeEventListener('resize', resize);
    window.removeEventListener('pointermove', onPointerMove);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener(THEME_EVENT, onTheme);
    canvas.removeEventListener('webglcontextlost', onContextLost);
    canvas.removeEventListener('webglcontextrestored', onContextRestored);
    if (buffer) gl.deleteBuffer(buffer);
    if (program) gl.deleteProgram(program);
    buffer = null;
    program = null;
    gl.deleteProgram(opticalProgram);
    gl.deleteFramebuffer(scene);
    gl.deleteTexture(texture);
  };
}
