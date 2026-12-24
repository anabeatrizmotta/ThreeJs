import './style.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { gradeShader } from './src/grade.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createEarth } from './src/earth.js';
import { createMoon } from './src/moon.js';
import { createStars, createSun } from './src/sky.js';

const EARTH_RADIUS = 10;
const MOON_RADIUS = EARTH_RADIUS * (1737 / 6371) * 1.25; // proporção real, um pouco ampliada
const MOON_ORBIT_SPEED = 0.002; // rad/s

const renderer = new THREE.WebGLRenderer({ canvas: document.querySelector('#bg'), antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
const loader = new THREE.TextureLoader();

const sky = loader.load(`${import.meta.env.BASE_URL}textures/night-sky.png`);
sky.mapping = THREE.EquirectangularReflectionMapping;
sky.colorSpace = THREE.SRGBColorSpace;
scene.background = sky;
scene.backgroundIntensity = 0.12;

const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.1, 2000);
// em telas verticais a câmera começa mais longe para a Terra caber inteira
const portraitFactor = Math.max(1, 0.85 / camera.aspect);
camera.position.set(0, 6, 40).multiplyScalar(portraitFactor);

const sunDir = new THREE.Vector3(-0.88, 0.16, -0.32).normalize();
const earth = createEarth(loader, sunDir, EARTH_RADIUS, renderer.capabilities.getMaxAnisotropy());
const moon = createMoon(loader, sunDir, MOON_RADIUS, renderer.capabilities.getMaxAnisotropy());
scene.add(earth.group, moon, createStars(3500), createSun(sunDir));

// posição inicial da Lua: atrás da Terra, visível acima e ao lado
const moonStart = window.innerWidth >= window.innerHeight
  ? new THREE.Vector3(30, 13, -50)
  : new THREE.Vector3(8, 22, -50);

function placeMoon(time) {
  moon.position.copy(moonStart).applyAxisAngle(THREE.Object3D.DEFAULT_UP, time * MOON_ORBIT_SPEED);
  moon.lookAt(earth.group.position); // rotação sincronizada: sempre a mesma face para a Terra
}

const controls = new OrbitControls(camera, renderer.domElement);
controls.enablePan = false;
controls.enableDamping = true;
controls.dampingFactor = 0.05;
controls.rotateSpeed = 0.5;

const views = {
  earth: { body: earth.group, distance: 40 * portraitFactor, min: 14, max: 150 },
  moon: { body: moon, distance: 14, min: 5, max: 60 },
};
let view = views.earth;
let transition = false;
const lastTarget = new THREE.Vector3();
const desired = new THREE.Vector3();

function setView(next) {
  view = next;
  transition = true;
  controls.minDistance = 0;
  controls.maxDistance = Infinity;
  button.textContent = view === views.earth ? 'Ver a Lua' : 'Ver a Terra';
}

const button = document.querySelector('#focus');
const toggle = () => setView(view === views.earth ? views.moon : views.earth);
button.addEventListener('click', toggle);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Tab') {
    e.preventDefault();
    toggle();
  }
});

controls.minDistance = view.min;
controls.maxDistance = view.max;

// leve paralaxe com o mouse
const mouse = new THREE.Vector2();
window.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse') {
    mouse.set((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
  }
});

const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
composer.setPixelRatio(renderer.getPixelRatio());
composer.setSize(window.innerWidth, window.innerHeight);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.35, 0.5, 0.95));
composer.addPass(new OutputPass());
const grade = new ShaderPass(gradeShader);
composer.addPass(grade);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
});

const clock = new THREE.Clock();

renderer.setAnimationLoop(() => {
  const delta = Math.min(clock.getDelta(), 0.1);
  const time = clock.elapsedTime;
  const ease = 1 - Math.exp(-3.5 * delta); // transição igual em qualquer taxa de quadros
  earth.update(time);
  lastTarget.copy(view.body.position);
  placeMoon(time);

  if (transition) {
    const target = view.body.position;
    desired.subVectors(camera.position, controls.target).setLength(view.distance);
    // na Lua, a câmera vai para o lado iluminado pelo Sol
    if (view === views.moon) desired.copy(sunDir).applyAxisAngle(THREE.Object3D.DEFAULT_UP, 1.35).multiplyScalar(view.distance);
    desired.add(target);
    controls.target.lerp(target, ease);
    camera.position.lerp(desired, ease);
    if (camera.position.distanceTo(desired) < 0.2) {
      transition = false;
      controls.target.copy(target);
      controls.minDistance = view.min;
      controls.maxDistance = view.max;
    }
  } else {
    // acompanha o astro em foco enquanto ele se move
    camera.position.add(desired.subVectors(view.body.position, lastTarget));
    controls.target.copy(view.body.position);
  }

  controls.update();
  camera.rotateY(-mouse.x * 0.015);
  camera.rotateX(-mouse.y * 0.015);
  grade.uniforms.time.value = time;
  composer.render();
});
