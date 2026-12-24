import * as THREE from 'three';

// Mapa fotográfico da Lua, com relevo derivado do próprio mapa.
const vertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalW, vPosW, vEast, vNorth;
  void main() {
    vUv = uv;
    vec3 n = normalize(position);
    vec3 east = normalize(cross(vec3(0.0, 1.0, 0.0), n) + vec3(1e-5, 0.0, 0.0));
    mat3 m = mat3(modelMatrix);
    vNormalW = normalize(m * n);
    vEast = normalize(m * east);
    vNorth = normalize(m * cross(n, east));
    vec4 world = modelMatrix * vec4(position, 1.0);
    vPosW = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const fragment = /* glsl */ `
  uniform sampler2D map;
  uniform vec3 sunDir;
  varying vec2 vUv;
  varying vec3 vNormalW, vPosW, vEast, vNorth;

  float height(vec2 uv) { return dot(texture2D(map, uv).rgb, vec3(0.333)); }

  void main() {
    vec3 smoothN = normalize(vNormalW);
    vec2 e = vec2(1.0 / 1024.0, 1.0 / 512.0);
    float dx = height(vUv + vec2(e.x, 0.0)) - height(vUv - vec2(e.x, 0.0));
    float dy = height(vUv + vec2(0.0, e.y)) - height(vUv - vec2(0.0, e.y));
    vec3 N = normalize(smoothN - (normalize(vEast) * dx + normalize(vNorth) * dy) * 2.5);
    vec3 V = normalize(cameraPosition - vPosW);

    // Lommel-Seeliger: a Lua quase não escurece nas bordas
    float mu0 = max(dot(N, sunDir), 0.0);
    float mu = max(dot(smoothN, V), 0.05);
    float light = 2.0 * mu0 / (mu0 + mu) * smoothstep(-0.02, 0.12, dot(smoothN, sunDir));
    vec3 albedo = texture2D(map, vUv).rgb;
    gl_FragColor = vec4(albedo * (light * 1.25 + vec3(0.004, 0.006, 0.012)), 1.0);
  }
`;

export function createMoon(loader, sunDir, radius, anisotropy) {
  const map = loader.load(`${import.meta.env.BASE_URL}textures/moon_1024.jpg`);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = anisotropy;

  const geometry = new THREE.SphereGeometry(radius, 128, 96);
  geometry.rotateY(-Math.PI / 2); // lado visível voltado para +Z, que o lookAt aponta para a Terra

  return new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, sunDir: { value: sunDir } },
    vertexShader: vertex,
    fragmentShader: fragment,
  }));
}
