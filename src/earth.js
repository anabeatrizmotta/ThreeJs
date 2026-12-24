import * as THREE from 'three';

const vertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  varying vec3 vEast;
  varying vec3 vNorth;
  void main() {
    vUv = uv;
    vec3 n = normalize(position);
    vec3 east = vec3(n.z, 0.0, -n.x);
    east = length(east) > 1e-4 ? normalize(east) : vec3(1.0, 0.0, 0.0);
    mat3 m = mat3(modelMatrix);
    vNormalW = normalize(m * n);
    vEast = normalize(m * east);
    vNorth = normalize(m * cross(n, east));
    vec4 world = modelMatrix * vec4(position, 1.0);
    vPosW = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const surfaceFragment = /* glsl */ `
  uniform sampler2D dayMap, nightMap, waterMap, topoMap, cloudMap;
  uniform vec3 sunDir;
  uniform float cloudOffset;
  varying vec2 vUv;
  varying vec3 vNormalW, vPosW, vEast, vNorth;

  void main() {
    vec3 N = normalize(vNormalW);
    vec3 V = normalize(cameraPosition - vPosW);
    float water = texture2D(waterMap, vUv).r;

    // relevo: inclina a normal conforme o gradiente de altitude (só em terra firme)
    vec2 e = vec2(1.0 / 2048.0, 1.0 / 1024.0);
    float dx = texture2D(topoMap, vUv + vec2(e.x, 0.0)).r - texture2D(topoMap, vUv - vec2(e.x, 0.0)).r;
    float dy = texture2D(topoMap, vUv + vec2(0.0, e.y)).r - texture2D(topoMap, vUv - vec2(0.0, e.y)).r;
    vec3 Nb = normalize(N - (normalize(vEast) * dx + normalize(vNorth) * dy) * 3.5 * (1.0 - water));

    float geo = dot(N, sunDir);
    float diffuse = max(dot(Nb, sunDir), 0.0);
    float daylight = smoothstep(-0.12, 0.25, geo);

    // sombra das nuvens, deslocada no sentido oposto ao Sol
    vec2 toSun = vec2(dot(sunDir, normalize(vEast)), dot(sunDir, normalize(vNorth)));
    float shadow = texture2D(cloudMap, vUv - vec2(cloudOffset, 0.0) + toSun * 0.0025).a;

    vec3 albedo = texture2D(dayMap, vUv).rgb;
    vec3 color = albedo * diffuse * 1.5 * (1.0 - 0.55 * shadow);
    color += albedo * 0.0015;

    // reflexo do Sol no oceano
    vec3 H = normalize(sunDir + V);
    float nh = max(dot(N, H), 0.0);
    float glint = pow(nh, 220.0) * 1.6 + pow(nh, 28.0) * 0.14;
    color += vec3(1.0, 0.86, 0.66) * glint * water * daylight * (1.0 - shadow);

    // luzes das cidades no lado noturno
    // o mapa noturno tem continentes azulados ao fundo: só o canal vermelho isola as cidades
    float city = smoothstep(0.02, 0.35, texture2D(nightMap, vUv).r);
    color += vec3(1.0, 0.55, 0.22) * city * 2.6 * (1.0 - smoothstep(-0.18, 0.08, geo)) * (1.0 - 0.8 * shadow);

    // tom quente no terminador e névoa azulada na borda
    float dusk = smoothstep(-0.15, 0.05, geo) * (1.0 - smoothstep(0.05, 0.35, geo));
    color += albedo * vec3(0.5, 0.18, 0.04) * dusk * 0.6;
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    color = mix(color, vec3(0.12, 0.24, 0.38), fresnel * smoothstep(0.0, 0.4, geo) * 0.85);

    gl_FragColor = vec4(color, 1.0);
  }
`;

const cloudFragment = /* glsl */ `
  uniform sampler2D cloudMap;
  uniform vec3 sunDir;
  varying vec2 vUv;
  varying vec3 vNormalW, vPosW;

  void main() {
    vec3 N = normalize(vNormalW);
    vec3 V = normalize(cameraPosition - vPosW);
    float cover = texture2D(cloudMap, vUv).a;
    float geo = dot(N, sunDir);
    vec3 tint = mix(vec3(1.0, 0.55, 0.32), vec3(1.0), smoothstep(0.0, 0.35, geo));
    vec3 color = tint * max(geo + 0.08, 0.0) * 0.9 + vec3(0.0008, 0.001, 0.002);
    float limb = smoothstep(0.0, 0.25, dot(N, V));
    gl_FragColor = vec4(color, cover * 0.95 * mix(0.5, 1.0, limb));
  }
`;

const atmosphereFragment = /* glsl */ `
  uniform vec3 sunDir, center;
  uniform float radius;
  varying vec3 vPosW;

  void main() {
    vec3 ray = normalize(vPosW - cameraPosition);
    vec3 closest = cameraPosition + ray * dot(center - cameraPosition, ray);
    vec3 offset = closest - center;
    float height = max(length(offset) / radius - 1.0, 0.0);
    float density = exp(-height / 0.017) * (1.0 - smoothstep(0.05, 0.08, height));
    float sun = dot(normalize(offset), sunDir);
    float lit = smoothstep(-0.25, 0.35, sun);
    vec3 color = mix(vec3(0.55, 0.06, 0.03), vec3(0.14, 0.27, 0.42), smoothstep(-0.05, 0.3, sun));
    float forward = 1.0 + 1.5 * pow(max(dot(ray, sunDir), 0.0), 8.0);
    gl_FragColor = vec4(color * density * lit * forward * 1.25, 1.0);
  }
`;

export function createEarth(loader, sunDir, radius, anisotropy) {
  const load = (file, color) => {
    const map = loader.load(`${import.meta.env.BASE_URL}textures/${file}`);
    if (color) map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.anisotropy = anisotropy;
    return map;
  };
  const cloudMap = load('clouds.png');
  const uniforms = {
    dayMap: { value: load('earth-blue-marble.jpg', true) },
    nightMap: { value: load('earth-night.jpg', true) },
    waterMap: { value: load('earth-water.png') },
    topoMap: { value: load('earth-topology.png') },
    cloudMap: { value: cloudMap },
    cloudOffset: { value: 0 },
    sunDir: { value: sunDir },
  };

  const sphere = new THREE.SphereGeometry(radius, 192, 128);
  const surface = new THREE.Mesh(sphere, new THREE.ShaderMaterial({
    uniforms, vertexShader: vertex, fragmentShader: surfaceFragment,
  }));

  const clouds = new THREE.Mesh(sphere, new THREE.ShaderMaterial({
    uniforms: { cloudMap: { value: cloudMap }, sunDir: { value: sunDir } },
    vertexShader: vertex, fragmentShader: cloudFragment,
    transparent: true, depthWrite: false,
  }));
  clouds.scale.setScalar(1.006);

  const atmosphere = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.09, 128, 96),
    new THREE.ShaderMaterial({
      uniforms: { sunDir: { value: sunDir }, center: { value: new THREE.Vector3() }, radius: { value: radius } },
      vertexShader: vertex, fragmentShader: atmosphereFragment,
      side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }),
  );

  const tilted = new THREE.Group();
  tilted.rotation.z = THREE.MathUtils.degToRad(23.4);
  tilted.add(surface, clouds);

  const group = new THREE.Group();
  group.add(tilted, atmosphere);

  const start = THREE.MathUtils.degToRad(-48); // começa com o Brasil de frente
  return {
    group,
    update(time) {
      surface.rotation.y = start + time * 0.012;
      clouds.rotation.y = start + time * 0.015;
      uniforms.cloudOffset.value = (clouds.rotation.y - surface.rotation.y) / (Math.PI * 2);
    },
  };
}
