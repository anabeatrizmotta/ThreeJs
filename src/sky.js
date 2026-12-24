import * as THREE from 'three';

// gerador determinístico (mulberry32): o céu é igual a cada carregamento
function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createStars(count = 9000, seed = 42) {
  const rnd = random(seed);
  const positions = [], colors = [], sizes = [];
  const bandNormal = new THREE.Vector3(0.45, 0.85, 0.28).normalize();
  const tints = ['#aac4ff', '#ffffff', '#fff1dd', '#ffd9a8'].map((c) => new THREE.Color(c));
  const p = new THREE.Vector3();

  for (let i = 0; i < count; i++) {
    p.set(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1);
    if (p.lengthSq() > 1 || p.lengthSq() < 0.01) { i--; continue; }
    p.normalize();
    // um terço das estrelas se concentra numa faixa, como a Via Láctea
    if (i % 3 === 0) p.addScaledVector(bandNormal, -p.dot(bandNormal) * 0.85).normalize();
    positions.push(...p.multiplyScalar(900).toArray());
    const magnitude = Math.pow(rnd(), 6); // muitas fracas, poucas brilhantes
    const tint = tints[Math.floor(rnd() * tints.length)];
    colors.push(...tint.clone().multiplyScalar(0.18 + magnitude * 1.6).toArray());
    sizes.push(1.0 + magnitude * 2.4);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('tint', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('size', new THREE.Float32BufferAttribute(sizes, 1));

  return new THREE.Points(geometry, new THREE.ShaderMaterial({
    uniforms: { pixelRatio: { value: Math.min(window.devicePixelRatio, 2) } },
    vertexShader: /* glsl */ `
      attribute vec3 tint;
      attribute float size;
      uniform float pixelRatio;
      varying vec3 vTint;
      void main() {
        vTint = tint;
        gl_PointSize = size * pixelRatio;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vTint;
      void main() {
        float a = 1.0 - smoothstep(0.2, 0.5, length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(vTint * a, 1.0);
      }
    `,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
}

export function createSun(sunDir) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.08, 'rgba(255,250,235,1)');
  gradient.addColorStop(0.16, 'rgba(255,215,150,0.35)');
  gradient.addColorStop(1, 'rgba(255,160,80,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 256, 256);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map, depthWrite: false, blending: THREE.AdditiveBlending });
  material.color.multiplyScalar(1.6);
  const sprite = new THREE.Sprite(material);
  sprite.position.copy(sunDir).multiplyScalar(800);
  sprite.scale.setScalar(140);
  return sprite;
}
