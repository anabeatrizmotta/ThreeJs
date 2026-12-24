import * as THREE from 'three';

// Mapa fotográfico da Lua com mapa de relevo (normal map).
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
  uniform sampler2D map, normalMap;
  uniform vec3 sunDir;
  varying vec2 vUv;
  varying vec3 vNormalW, vPosW, vEast, vNorth;

  void main() {
    vec3 smoothN = normalize(vNormalW);
    vec3 t = texture2D(normalMap, vUv).xyz * 2.0 - 1.0;
    vec3 N = normalize((normalize(vEast) * t.x + normalize(vNorth) * t.y) * 1.8 + smoothN * t.z);
    vec3 V = normalize(cameraPosition - vPosW);

    // Lommel-Seeliger: a Lua quase não escurece nas bordas
    float mu0 = max(dot(N, sunDir), 0.0);
    float mu = max(dot(smoothN, V), 0.05);
    float light = 2.0 * mu0 / (mu0 + mu) * smoothstep(-0.02, 0.12, dot(smoothN, sunDir));
    vec3 albedo = texture2D(map, vUv).rgb;
    gl_FragColor = vec4(albedo * (light * 1.35 + vec3(0.002, 0.003, 0.006)), 1.0);
  }
`;

export function createMoon(loader, sunDir, radius, anisotropy) {
  const load = (file) => {
    const texture = loader.load(`${import.meta.env.BASE_URL}textures/${file}`);
    texture.anisotropy = anisotropy;
    return texture;
  };
  const map = load('moon.jpg');
  map.colorSpace = THREE.SRGBColorSpace;
  const normalMap = load('moon-normal.jpg');

  const geometry = new THREE.SphereGeometry(radius, 192, 128);
  geometry.rotateY(-Math.PI / 2); // lado visível voltado para +Z, que o lookAt aponta para a Terra

  return new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, normalMap: { value: normalMap }, sunDir: { value: sunDir } },
    vertexShader: vertex,
    fragmentShader: fragment,
  }));
}
