import * as THREE from 'three';

// Lua gerada no shader: mares (ruído fractal) + crateras em várias escalas.
// A mesma semente produz sempre a mesma superfície.
const vertex = /* glsl */ `
  varying vec3 vLocal;
  varying vec3 vPosW;
  varying mat3 vModel;
  void main() {
    vLocal = normalize(position);
    vModel = mat3(modelMatrix);
    vec4 world = modelMatrix * vec4(position, 1.0);
    vPosW = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const fragment = /* glsl */ `
  uniform vec3 sunDir;
  uniform float seed;
  varying vec3 vLocal, vPosW;
  varying mat3 vModel;

  vec3 hash3(vec3 p) {
    p = fract((p + seed) * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yxx) * p.zyx);
  }
  float noise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash3(i).x, hash3(i + vec3(1,0,0)).x, f.x), mix(hash3(i + vec3(0,1,0)).x, hash3(i + vec3(1,1,0)).x, f.x), f.y),
      mix(mix(hash3(i + vec3(0,0,1)).x, hash3(i + vec3(1,0,1)).x, f.x), mix(hash3(i + vec3(0,1,1)).x, hash3(i + vec3(1,1,1)).x, f.x), f.y),
      f.z);
  }
  float fbm(vec3 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
    return v;
  }
  // x = altura, y = material ejetado (mais claro)
  vec2 craters(vec3 p, float freq, float chance) {
    vec3 q = p * freq, cell = floor(q);
    vec2 result = vec2(0.0);
    for (int x = -1; x <= 1; x++)
    for (int y = -1; y <= 1; y++)
    for (int z = -1; z <= 1; z++) {
      vec3 c = cell + vec3(x, y, z);
      vec3 h = hash3(c);
      if (hash3(c + 17.0).x > chance) continue;
      float r = 0.18 + 0.55 * h.x * h.x;
      float d = length(q - (c + h)) / r;
      if (d > 2.0) continue;
      float bowl = (d * d - 1.0) * (1.0 - step(1.0, d)) * 0.7;
      float rim = exp(-pow((d - 1.0) * 4.0, 2.0)) * 0.35;
      result.x += (bowl + rim) * r / freq;
      result.y += step(0.9, h.y) * (1.0 - smoothstep(0.8, 2.0, d));
    }
    return result;
  }
  vec2 surface(vec3 p) {
    vec3 w = p + (fbm(p * 5.0) - 0.5) * 0.08;
    vec2 c = craters(w, 3.0, 0.3) + craters(w, 8.0, 0.35) + craters(w, 21.0, 0.45) + craters(w, 55.0, 0.4);
    c.x += (fbm(p * 14.0) - 0.5) * 0.022;
    return c;
  }

  void main() {
    vec3 n = normalize(vLocal);
    vec3 t = normalize(cross(n, abs(n.y) < 0.99 ? vec3(0,1,0) : vec3(1,0,0)));
    vec3 b = cross(n, t);
    const float e = 0.004;
    vec2 h = surface(n);
    float ht = surface(normalize(n + t * e)).x;
    float hb = surface(normalize(n + b * e)).x;
    vec3 bumped = normalize(n - (t * (ht - h.x) + b * (hb - h.x)) / e * 0.45);
    vec3 N = normalize(vModel * bumped);
    vec3 V = normalize(cameraPosition - vPosW);

    float maria = smoothstep(0.47, 0.6, fbm(n * 1.7 + 4.0));
    float albedo = mix(0.2, 0.07, maria);
    albedo *= 0.75 + 0.5 * fbm(n * 9.0);
    albedo += min(h.y, 1.0) * 0.08;

    // Lommel-Seeliger: a Lua quase não escurece nas bordas
    float mu0 = max(dot(N, sunDir), 0.0);
    float mu = max(dot(normalize(vModel * n), V), 0.05);
    float light = 2.0 * mu0 / (mu0 + mu) * smoothstep(-0.02, 0.12, dot(normalize(vModel * n), sunDir));
    vec3 color = vec3(1.0, 0.97, 0.93) * albedo * light * 2.2 + albedo * vec3(0.004, 0.006, 0.012);
    gl_FragColor = vec4(color, 1.0);
  }
`;

export function createMoon(sunDir, radius, seed = 7) {
  return new THREE.Mesh(
    new THREE.SphereGeometry(radius, 128, 96),
    new THREE.ShaderMaterial({
      uniforms: { sunDir: { value: sunDir }, seed: { value: seed } },
      vertexShader: vertex,
      fragmentShader: fragment,
    }),
  );
}
