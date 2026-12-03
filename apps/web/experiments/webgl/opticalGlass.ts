export const OPTICAL_FRAGMENT_SHADER = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;
uniform sampler2D u_scene;
uniform vec2 u_pixels;
uniform vec4 u_rect;
uniform vec2 u_material;
uniform vec4 u_clip; // низ, верх, зона исчезновения снизу и сверху
uniform bool u_dark;

float roundedDistance(vec2 p, vec2 halfSize, float radius) {
  vec2 q = abs(p) - halfSize + radius;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
}

void main() {
  vec2 point = v_uv * u_pixels;
  vec2 local = point - u_rect.xy;
  vec2 halfSize = u_rect.zw;
  float radius = min(u_material.x, min(halfSize.x, halfSize.y));
  float d = roundedDistance(local, halfSize, radius);
  float aa = max(fwidth(d), 0.5);
  float coverage = 1.0 - smoothstep(-aa, aa, d);
  if (coverage <= 0.0) discard;
  if (u_clip.z > 0.0) coverage *= smoothstep(u_clip.x, u_clip.x + u_clip.z, point.y);
  if (u_clip.w > 0.0) coverage *= 1.0 - smoothstep(u_clip.y - u_clip.w, u_clip.y, point.y);

  vec3 behind = texture(u_scene, v_uv).rgb;
  float bevel = min(23.0, halfSize.y * 0.92);
  float distanceIn = clamp(-d / bevel, 0.0, 1.0);
  // Производная гладкого профиля высоты: ноль на кромке и в плоской части.
  float slope = 16.0 * pow(distanceIn * (1.0 - distanceIn), 2.0);
  vec2 gradient = vec2(
    roundedDistance(local + vec2(0.7, 0), halfSize, radius) -
    roundedDistance(local - vec2(0.7, 0), halfSize, radius),
    roundedDistance(local + vec2(0, 0.7), halfSize, radius) -
    roundedDistance(local - vec2(0, 0.7), halfSize, radius)
  ) / 1.4;
  vec3 normal = normalize(vec3(gradient * slope * 0.62, 1.0));
  const float ior = 1.45;
  vec3 ray = refract(vec3(0, 0, -1), normal, 1.0 / ior);
  vec2 shift = ray.xy * clamp(u_material.y * 0.55, 0.0, 27.0);
  // Не растягиваем крайний тексель при касании границы окна.
  vec2 margin = min(point, u_pixels - point);
  shift *= smoothstep(0.0, 7.0, min(margin.x, margin.y));
  vec3 glass = slope > 0.001 ? texture(u_scene, (point + shift) / u_pixels).rgb : behind;

  float facing = clamp(dot(gradient, vec2(-0.35, 0.72)), -1.0, 1.0);
  float edge = (1.0 - smoothstep(0.0, 8.0, abs(d))) * smoothstep(-0.3, 0.8, facing);
  float specular = pow(max(dot(normal, normalize(vec3(-0.37, 0.55, 0.83))), 0.0), 15.0);
  float fresnel = pow(1.0 - normal.z, 3.0);
  vec3 tint = u_dark ? vec3(0.24, 0.29, 0.34) : vec3(0.93, 0.95, 0.97);
  glass = mix(glass, tint, 0.044);
  glass += vec3(0.94, 0.966, 1.0) * (0.072 * edge + 0.06 * specular * slope + 0.12 * fresnel);
  glass *= 1.0 - slope * smoothstep(0.0, 0.8, -facing) * 0.048;
  outColor = vec4(mix(behind, glass, coverage), 1.0);
}
`;

export function drawOpticalGlass(
  gl: WebGL2RenderingContext,
  program: WebGLProgram,
  uniforms: Record<'rect' | 'pixels' | 'material' | 'dark' | 'clip', WebGLUniformLocation | null>,
  canvas: HTMLCanvasElement,
): void {
  const bounds = canvas.getBoundingClientRect();
  const { width, height } = bounds;
  if (!width || !height) return;
  const sx = canvas.width / width;
  const sy = canvas.height / height;
  gl.useProgram(program);
  gl.uniform2f(uniforms.pixels, width, height);
  gl.uniform1i(uniforms.dark, Number(document.documentElement.dataset.theme === 'dark'));
  const clips = new Map<Element, DOMRect>();
  gl.enable(gl.SCISSOR_TEST);
  for (const layer of document.querySelectorAll<HTMLElement>('[data-optical-glass]')) {
    if (layer.closest('[inert], [hidden]')) continue;
    const rect = layer.getBoundingClientRect();
    if (rect.height < 1 || rect.width < 1) continue;
    const viewport = layer.closest('[data-optical-viewport]');
    let clip = viewport ? clips.get(viewport) : undefined;
    if (viewport && !clip) {
      clip = viewport.getBoundingClientRect();
      clips.set(viewport, clip);
    }
    const clipLow = bounds.bottom - (clip?.bottom ?? bounds.bottom);
    const clipHigh = bounds.bottom - (clip?.top ?? bounds.top);
    const left = Math.max(0, Math.floor((Math.max(rect.left - 2, clip?.left ?? bounds.left) - bounds.left) * sx));
    const right = Math.min(canvas.width, Math.ceil((Math.min(rect.right + 2, clip?.right ?? bounds.right) - bounds.left) * sx));
    const bottom = Math.max(0, Math.floor(Math.max(bounds.bottom - rect.bottom - 2, clipLow) * sy));
    const top = Math.min(canvas.height, Math.ceil(Math.min(bounds.bottom - rect.top + 2, clipHigh) * sy));
    if (right <= left || top <= bottom) continue;
    gl.scissor(left, bottom, right - left, top - bottom);
    gl.uniform4f(uniforms.rect, rect.left - bounds.left + rect.width / 2, bounds.bottom - rect.top - rect.height / 2, rect.width / 2, rect.height / 2);
    gl.uniform2f(uniforms.material, Number(layer.dataset.opticalRadius ?? 24), Number(layer.dataset.opticalThickness ?? 35));
    gl.uniform4f(uniforms.clip, clipLow, clipHigh, viewport?.hasAttribute('data-fade-bottom') ? 30 : 0, viewport?.hasAttribute('data-fade-top') ? 30 : 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  gl.disable(gl.SCISSOR_TEST);
}
