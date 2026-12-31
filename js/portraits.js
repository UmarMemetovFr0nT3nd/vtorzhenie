// Картинки для книжки: те же модели, что в игре, снятые на прозрачном фоне.
import * as THREE from 'three';
import { animateShip, animateWormBoss, buildMothership, buildWormBoss } from './cityboss.js';
import {
  animateBoss, animateHound, animateSaucer, animateShooter, animateSpider, animateWorm,
  buildBoss, buildHound, buildSaucer, buildShooter, buildSpider, buildWorm, createParts,
} from './models.js';
import { animateMimic, buildMimic } from './mimic.js';
import { animateOverlord, buildKnight, buildOverlord } from './overlord.js';
import { whitenAll } from './metal.js';
import { buildPickup } from './pickups.js';
import { createStudio } from './reflections.js';
import { buildGravityGun, buildLaser, buildLauncher, buildMachineGun, buildRifle, buildSword } from './guns.js';

const WIDTH = 420;
const HEIGHT = 260;
const FRONT = [0.7, 0.3, 1];      // откуда смотрит камера
const BELOW = [0.5, -0.55, 1];
const SIDE = [-1, 0.35, -0.75];   // оружие смотрит вдоль -z

const ROBOTS = {
  shooter: [buildShooter, animateShooter, FRONT],
  hound: [buildHound, animateHound, FRONT],
  spider: [buildSpider, animateSpider, FRONT],
  boss: [buildBoss, animateBoss, FRONT],
  saucer: [buildSaucer, animateSaucer, BELOW],
  worm: [buildWorm, animateWorm, FRONT],
  mothership: [buildMothership, animateShip, BELOW],
  wormBoss: [buildWormBoss, animateWormBoss, FRONT],
  knight: [buildKnight, animateOverlord, FRONT],
  mimic: [buildMimic, animateMimic, FRONT],
  // Большой шаг времени: чтобы он успел встать с трона
  overlord: [buildOverlord, (robot) => animateOverlord(Object.assign(robot, { stage: 'fight' }), 0, 10), FRONT],
};
const GUNS = { rifle: buildRifle, laser: buildLaser, machineGun: buildMachineGun, launcher: buildLauncher, gravity: buildGravityGun, sword: buildSword };
const VISIBLE_TAIL = 9; // у червя на картинке видно столько колец: весь он слишком длинный

function poseRobot([build, animate, view]) {
  const robot = {
    ...build(createParts()),
    kind: { melee: { windup: 1 } }, position: new THREE.Vector3(), state: 'fight', phase: 'up', phaseTimer: 0,
    step: 0.5, stride: 0.5, jolt: 0, lunge: 0, windup: 0, recoil: [0, 0], pitch: 0, yaw: 0, rise: 1,
    cargo: null, beaming: false,
  };
  robot.eyeMaterial.color.set('#ff3518');
  animate(robot, 0, 0);
  if (robot.trail) robot.segments.forEach((node, i) => { node.visible = i < VISIBLE_TAIL; });
  return { model: robot.root, view };
}

function buildSubject(id) {
  if (ROBOTS[id]) return poseRobot(ROBOTS[id]);
  if (GUNS[id]) return { model: GUNS[id]().model, view: SIDE };
  return { model: buildPickup(id), view: FRONT };
}

// Возвращает { id: адрес картинки }
export function takePortraits(ids) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setSize(WIDTH, HEIGHT, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const camera = new THREE.PerspectiveCamera(30, WIDTH / HEIGHT, 0.01, 100);
  const studio = createStudio(renderer);
  const pictures = {};
  for (const id of ids) {
    const { model, view } = buildSubject(id);
    const scene = new THREE.Scene();
    scene.environment = studio;
    whitenAll(model);
    const sun = new THREE.DirectionalLight('#fff1d8', 4);
    sun.position.set(view[0] * 2, 3, view[2] * 2);
    scene.add(model, sun, new THREE.HemisphereLight('#dfe8ff', '#8d8a80', 1.6));
    scene.updateMatrixWorld(true);

    // Камера отходит так, чтобы модель поместилась целиком
    const bounds = new THREE.Box3();
    model.traverseVisible((object) => { if (object.isMesh) bounds.expandByObject(object); });
    const { center, radius } = bounds.getBoundingSphere(new THREE.Sphere());
    camera.position.set(...view).setLength(Math.max(radius * (ROBOTS[id] ? 3.1 : 3.4), (bounds.max.y - bounds.min.y) * 2.25)).add(center);
    camera.lookAt(center);
    renderer.render(scene, camera);
    pictures[id] = renderer.domElement.toDataURL();
    scene.traverse((object) => object.geometry?.dispose());
  }
  renderer.dispose();
  renderer.forceContextLoss();
  return pictures;
}
