// Модели роботов из простых фигур и их движения. Что робот делает, решает robots.js.
import * as THREE from 'three';
import { cableShape, hornShape, limbShape, metal, ovalShape, skullShape, spikeShape, teethShape, tubeShape, whiten } from './metal.js';

// Паука разбирают по частям: пока цела броня, корпус не ранить, а пулемёты можно отстрелить
export const ARMOR_HEALTH = 150;
export const GUN_HEALTH = 75;
// Первый босс
export const BOSS_SCALE = 1.9;
export const BOSS_PART_HEALTH = 200;
export const BOSS_CHEST_HEALTH = 400;
export const BOSS_RISE_TIME = 1.5; // столько секунд поднимаются новые пушки

// Летающая тарелка и змей
export const FLIGHT_HEIGHT = 7.5;
const WORM_SCALE = 40;             // прочность одной пластины: две пули
export const WORM_WARN = 1;        // столько до появления дрожит земля
export const WORM_SEGMENTS = 10;
export const WORM_LENGTH = 4;
export const WORM_NECK = 2.2;      // до этой высоты тело стоит прямо, дальше изгибается дугой
export const WORM_ARC = 1.3;

// От 0 до 1: насколько робот замахнулся
export function getWindup(robot) {
  return robot.windup > 0 ? 1 - robot.windup / robot.kind.melee.windup : 0;
}

// ---------- Движения моделей ----------

export function animateHound(robot, moved, dt) {
  // Галоп: передние и задние лапы работают парами
  robot.step += moved * 2.4;
  robot.legs.forEach((leg, i) => {
    const phase = robot.step + (i < 2 ? 0 : 2.4) + (i % 2) * 0.5;
    leg.rotation.x = Math.sin(phase) * 0.85 * robot.stride;
  });
  robot.lunge *= Math.exp(-9 * dt);
  const crouch = getWindup(robot);
  robot.body.position.y = 0.62 + Math.sin(robot.step * 2) * 0.05 * robot.stride - crouch * 0.2;
  robot.body.position.z = robot.lunge * 0.5 - crouch * 0.32;
  robot.body.rotation.x = Math.sin(robot.step) * 0.1 * robot.stride - robot.jolt * 0.2;
  robot.jaw.rotation.x = 0.12 + crouch * 0.8;
}

const SHOOTER_HIP = 1.13;

export function animateShooter(robot, moved, dt) {
  robot.step += moved * 2.7;
  const swing = Math.sin(robot.step) * 0.55 * robot.stride;
  robot.legs[0].rotation.x = swing;
  robot.legs[1].rotation.x = -swing;
  // Перед выстрелом чуть подаётся вперёд
  const ready = robot.ready ?? 0;
  robot.body.position.y = SHOOTER_HIP - Math.abs(swing) * 0.12 - ready * 0.04;
  robot.body.rotation.z = Math.sin(robot.step) * 0.03 * robot.stride;
  robot.body.rotation.x = ready * 0.08 - robot.jolt * 0.18;
  animateGuns(robot, 0.09, dt);
}

export function animateSpider(robot, moved, dt) {
  // Идёт парами лап крест-накрест, бьёт двумя передними
  robot.step += moved * 3.6;
  robot.lunge *= Math.exp(-7 * dt);
  const windup = getWindup(robot);
  robot.legs.forEach((leg, i) => {
    const phase = robot.step + (i % 2) * Math.PI;
    const isFront = i < 2;
    leg.rotation.y = leg.userData.angle * (isFront ? 1 - robot.lunge * 0.6 : 1) + Math.sin(phase) * 0.3 * robot.stride;
    leg.rotation.x = -Math.max(0, Math.cos(phase)) * 0.3 * robot.stride - (isFront ? windup * 1.3 : 0);
  });
  robot.body.position.y = 0.9 + Math.sin(robot.step * 2) * 0.03 * robot.stride - (robot.ready ?? 0) * 0.07; // перед очередью чуть припадает к полу
  robot.body.position.z = robot.lunge * 0.3 - windup * 0.15;
  robot.body.rotation.x = robot.lunge * 0.25 - windup * 0.2 - robot.jolt * 0.06;
  animateGuns(robot, 0.05, dt);
  // Стволы раскручиваются, как только паук увидел игрока
  const wanted = robot.state === 'fight' ? 28 : 0;
  robot.spin += (wanted - robot.spin) * (1 - Math.exp(-5 * dt));
  for (const barrels of robot.barrels) barrels.rotation.z += robot.spin * dt;
}

export function animateBoss(robot, moved, dt) {
  animateSpider(robot, moved / BOSS_SCALE, dt);
  if (robot.chest.health > 0) return;
  // Новые пушки поднимаются из-за спины, ядро пульсирует
  robot.rise = Math.min(1, robot.rise + dt / BOSS_RISE_TIME);
  robot.cannons.group.position.y = 0.35 + robot.rise * 0.6;
  robot.pulse += dt * (robot.isFurious ? 16 : 6);
  robot.core.node.scale.setScalar(1.12 + Math.sin(robot.pulse) * 0.12);
}

export function animateSaucer(robot, moved, dt) {
  robot.step += dt;
  robot.recoil.fill(0);
  robot.body.position.y = Math.sin(robot.step * 1.8) * 0.18;
  robot.body.rotation.x = robot.stride * 0.16 + robot.jolt * 0.12 + (robot.ready ?? 0) * 0.18; // наклоняется к цели
  robot.body.rotation.z = Math.sin(robot.step * 1.3) * 0.06;
  robot.rim.rotation.y += (robot.beaming ? 9 : 2.5) * dt;
  flickerRay(robot, robot.beaming || (robot.cargo !== null && robot.cargo.phase !== 'go'));
}

// Точка тела змея на расстоянии s от земли: сначала вверх, потом дугой вперёд. bend — насколько сильно он согнут
function placeOnWorm(node, s, bend, sway) {
  const arc = Math.max(0, s - WORM_NECK) / WORM_ARC * bend;
  const radius = WORM_ARC / bend;
  node.position.set(
    sway * Math.max(0, s) / WORM_LENGTH,
    s < WORM_NECK ? s : WORM_NECK + Math.sin(arc) * radius,
    (1 - Math.cos(arc)) * radius,
  );
  node.rotation.x = arc;
}

export function animateWorm(robot, moved, dt) {
  robot.step += dt;
  robot.lunge *= Math.exp(-6 * dt);
  robot.recoil.fill(robot.recoil[0] * Math.exp(-14 * dt));
  const windup = getWindup(robot);
  const bend = 1 + robot.lunge * 0.7 - Math.max(windup, (robot.ready ?? 0) * 0.6) * 0.6;
  const sway = Math.sin(robot.step * 1.7) * 0.3;
  const head = robot.rise * WORM_LENGTH - 0.3 * (1 - robot.rise) - robot.jolt * 0.08;
  robot.segments.forEach((node, i) => {
    const wave = Math.sin(robot.step * 2.4 - i * 0.7) * 0.05;
    placeOnWorm(node, head - i * WORM_LENGTH / WORM_SEGMENTS * 1.05, bend, sway + wave);
  });
  // Ядро светится ровно и раздувается только перед атакой
  robot.core.node.scale.setScalar(0.92 + Math.max(windup, robot.ready ?? 0, robot.spit?.charge ?? 0) * 0.25);
  robot.mound.visible = robot.phase === 'up' || robot.phase === 'warn';
  robot.mound.scale.setScalar(robot.phase === 'warn' ? 1 - robot.phaseTimer / WORM_WARN * 0.8 : Math.max(robot.rise, 0.6));
  spinBarrels(robot, dt);
}

// Стволы в пасти змея раскручиваются, как только он увидел игрока
export function spinBarrels(robot, dt) {
  const wanted = robot.state === 'fight' ? 26 : 4;
  robot.spin += (wanted - robot.spin) * (1 - Math.exp(-5 * dt));
  robot.barrels.rotation.y += robot.spin * dt;
  robot.barrels.position.y = 0.3 - robot.recoil[0] * 0.06;
}

function animateGuns(robot, kick, dt) {
  robot.guns.forEach((gun, i) => {
    robot.recoil[i] *= Math.exp(-14 * dt);
    gun.rotation.x = -robot.pitch;
    gun.position.z = -robot.recoil[i] * kick; // стволы отскакивают назад
  });
}

// ---------- Модели ----------

export function createParts() {
  return {
    box: whiten(new THREE.BoxGeometry(1, 1, 1)),
    black: metal('#555a62', 'chrome'),
    red: metal('#7c1b13', 'chrome'),
    blue: metal('#5d636c', 'chrome'),
    steel: metal('#959aa1', 'chrome'),
    rubble: new THREE.MeshLambertMaterial({ color: '#4a4b55' }),
    silver: metal('#bfc3c9', 'chrome'),
    gap: new THREE.MeshBasicMaterial({ visible: false }), // не видно, но ловит пули в просветах скелета
    copper: metal('#6e4630', 'chrome'),
    violet: new THREE.MeshBasicMaterial({ color: '#b06bff', toneMapped: false }),
    boltGeometry: new THREE.BoxGeometry(0.06, 0.06, 0.55),
    bolts: {
      laser: new THREE.MeshBasicMaterial({ color: '#ff5a2a', toneMapped: false }),
      bullet: new THREE.MeshBasicMaterial({ color: '#ffd257', toneMapped: false }),
      plasma: new THREE.MeshBasicMaterial({ color: '#4fa0ff', toneMapped: false }),
      saucer: new THREE.MeshBasicMaterial({ color: '#62ff8a', toneMapped: false }),
    },
    core: new THREE.MeshBasicMaterial({ color: '#ffe14a', toneMapped: false }),
    furyCore: new THREE.MeshBasicMaterial({ color: '#ff2a1a', toneMapped: false }),
  };
}

// Летающая тарелка. Слабое место, как голова у других, — излучатель снизу и кабина сверху
export function buildSaucer(parts) {
  const root = new THREE.Group();
  const body = pivot(0, 0, 0, root);
  const eyeMaterial = createEyeMaterial();
  const { oval, tube, cable, rod } = createTools();

  function turned(points, material, parent = body) {
    const profile = points.map(([r, y]) => new THREE.Vector2(r, y));
    const mesh = new THREE.Mesh(new THREE.LatheGeometry(profile, 36), material);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  }
  turned([[0.3, -0.36], [0.62, -0.31], [0.95, -0.19], [1.16, -0.07], [1.21, 0], [1.14, 0.08], [0.9, 0.2], [0.6, 0.28], [0, 0.32]], parts.blue);
  turned([[0.78, -0.25], [0.98, -0.17], [0.94, -0.13], [0.76, -0.2]], parts.copper);
  turned([[1.14, -0.09], [1.28, 0], [1.14, 0.09]], parts.blue);

  for (let i = 0; i < 12; i++) {
    const angle = (i + 0.5) * Math.PI / 6;
    const [x, z] = [Math.sin(angle), Math.cos(angle)];
    rod([x * 0.5, 0.3, z * 0.5], [x * 0.9, 0.205, z * 0.9], 0.022, parts.steel, body);  // рёбра обшивки
    rod([x * 0.9, 0.205, z * 0.9], [x * 1.14, 0.09, z * 1.14], 0.022, parts.steel, body);
    if (i % 3 === 0) oval(0.26, 0.12, 0.3, x * 0.74, 0.23, z * 0.74, parts.blue, body, 0.38, angle);
    // Сопла под брюхом
    if (i % 2) tube(0.05, 0.12, x * 0.6, -0.28, z * 0.6, parts.steel, body);
  }
  tube(0.62, 0.07, 0, 0.24, 0, parts.steel, body);

  const head = pivot(0, 0, 0, body);
  const cabin = pivot(0, -0.05, 0, head);
  cabin.scale.set(1.25, 1.3, 1.25);
  turned([[0.46, 0.22], [0.42, 0.42], [0.24, 0.58], [0, 0.63]], eyeMaterial, cabin);
  // Купол закрыт решёткой и крышкой, светятся только щели
  turned([[0.36, 0.48], [0.35, 0.53], [0.22, 0.64], [0, 0.68]], parts.black, cabin);
  for (let i = 0; i < 10; i++) {
    const angle = i * Math.PI / 5;
    cable([[0.49, 0.2], [0.45, 0.42], [0.28, 0.58]].map(([r, y]) => [Math.sin(angle) * r, y, Math.cos(angle) * r]), 0.03, parts.steel, cabin);
  }
  turned([[0, -0.6], [0.3, -0.55], [0.46, -0.42], [0.5, -0.28]], eyeMaterial, head);
  markHead(head);

  // Огни и двигатели крутятся по краю. Огни тоже уязвимы
  const rim = pivot(0, 0, 0, body);
  const lamps = pivot(0, 0, 0, rim);
  for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4;
    const x = Math.sin(angle);
    const z = Math.cos(angle);
    if (i % 2) oval(0.3, 0.18, 0.22, x * 1.04, -0.15, z * 1.04, eyeMaterial, lamps, 0, angle);
    // Плоские двигатели по краю
    else oval(0.3, 0.09, 0.2, x * 1.17, 0, z * 1.17, parts.steel, rim, 0, angle);
  }

  markHead(lamps);

  const guns = [];
  const muzzles = [];
  for (const side of [-1, 1]) {
    const gun = pivot(side * 0.62, -0.3, 0.45, body);
    oval(0.18, 0.17, 0.46, 0, 0, 0, parts.blue, gun);
    tube(0.036, 0.34, 0, -0.01, 0.34, parts.steel, gun, Math.PI / 2);
    tube(0.05, 0.05, 0, -0.01, 0.46, parts.black, gun, Math.PI / 2);
    guns.push(gun);
    muzzles.push(pivot(0, 0, 0.55, gun));
  }

  const ray = buildRay(root, -0.4, FLIGHT_HEIGHT, 0.3);
  return { root, body, rim, ray, guns, muzzles, eyeMaterial };
}

// Луч от высоты top под тарелкой до земли. flight — высота полёта. Пули пролетают его насквозь
export function buildRay(root, top, flight, radius) {
  const height = flight + top;
  const ray = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius + 1, height, 28, 1, true),
    new THREE.MeshBasicMaterial({
      color: '#62ff8a', transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, toneMapped: false,
    }),
  );
  ray.position.y = top - height / 2;
  ray.raycast = () => {};
  ray.visible = false;
  root.add(ray);
  return ray;
}

export function flickerRay(robot, isVisible) {
  robot.ray.visible = isVisible;
  robot.ray.material.opacity = 0.32 + Math.sin(robot.step * 24) * 0.08;
}

// Тело змея из count колец. Вместо морды — пулемёт в пасти из шипов, голова — слабое место.
// В пасти светится ядро, а стволы стоят вокруг него. Остальное — пластины: от выстрелов они отваливаются
export function createWormBody(parts, parent, count, eyeMaterial, coreMaterial) {
  const { oval, horn, spike, tube } = createTools();
  const turned = (points) => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), 20);
  const ring = turned([[0.36, -0.2], [0.45, -0.12], [0.47, 0], [0.45, 0.12], [0.36, 0.2]]);
  // Кольцо брони выпуклое и заходит на следующее, как у многоножки
  const cover = turned([[0.49, -0.19], [0.57, -0.16], [0.61, -0.05], [0.6, 0.06], [0.54, 0.15], [0.46, 0.19]]);
  const mesh = (geometry, material, y, node) => {
    const object = new THREE.Mesh(geometry, material);
    object.position.y = y;
    object.castShadow = true;
    node.add(object);
    return object;
  };

  const scales = [];
  const addScale = (node) => {
    const part = createBreakable(node, WORM_SCALE);
    part.isScale = true;
    scales.push(part);
  };

  const segments = [];
  for (let i = 0; i < count; i++) {
    const node = pivot(0, 0, 0, parent);
    segments.push(node);
    if (i === 0) continue; // голова ниже
    const size = 0.86 + Math.min(i, 5) * 0.06;
    node.scale.set(size, 1, size);
    mesh(ring, parts.black, 0, node);
    // Под пластинами видно кабели
    for (let k = 0; k < 6; k++) {
      const angle = k * Math.PI / 3;
      tube(0.035, 0.4, Math.cos(angle) * 0.47, 0, Math.sin(angle) * 0.47, k % 2 ? parts.steel : parts.black, node);
    }
    const scale = pivot(0, 0, 0, node);
    mesh(cover, i % 2 ? parts.black : parts.steel, 0, scale);
    for (const side of [-1, 1]) horn([[side * 0.52, 0, 0], [side * 0.76, -0.02, 0.1], [side * 0.82, 0.12, 0.3]], 0.06, parts.steel, scale); // лапки
    horn([[0, 0.02, -0.54], [0, 0.08, -0.74], [0, 0.3, -0.84]], 0.075, parts.black, scale);
    for (let k = 0; k < 4; k++) {
      const angle = Math.PI / 4 + k * Math.PI / 2;
      oval(0.13, 0.2, 0.13, Math.cos(angle) * 0.57, 0, Math.sin(angle) * 0.57, parts.black, scale, 0, -angle);
    }
    addScale(scale);
  }

  // Ось +y головы смотрит туда же, куда стволы
  const head = segments[0];
  mesh(turned([[0.38, -0.24], [0.47, -0.12], [0.54, 0.04], [0.55, 0.16], [0.48, 0.26], [0.36, 0.24]]), parts.black, 0, head);
  mesh(new THREE.TorusGeometry(0.44, 0.035, 8, 24).rotateX(Math.PI / 2), eyeMaterial, 0.25, head);
  for (let i = 0; i < 12; i++) {
    const angle = (i + 0.5) * Math.PI / 6;
    spike(0.05, 0.16, 0.05, Math.sin(angle) * 0.4, 0.32, Math.cos(angle) * 0.4, parts.steel, head); // зубы по кругу
  }
  for (let i = 0; i < 6; i++) {
    const petal = pivot(0, 0.2, 0, head);
    petal.rotation.y = i * Math.PI / 3;
    horn([[0, -0.1, 0.46], [0, 0.18, 0.68], [0, 0.5, 0.66], [0, 0.72, 0.44]], 0.11, parts.red, petal); // жвалы смыкаются над пастью
    for (let k = 0; k < 2; k++) spike(0.04, 0.13, 0.04, 0, 0.3 + k * 0.17, 0.57 - k * 0.03, parts.steel, petal, -1.5);
    addScale(petal);
  }
  const barrels = pivot(0, 0.3, 0, head);
  const radius = 0.34;
  for (let i = 0; i < 6; i++) {
    const angle = i * Math.PI / 3;
    tube(0.042, 0.6, Math.cos(angle) * radius, 0.12, Math.sin(angle) * radius, parts.steel, barrels);
  }
  const heart = pivot(0, 0.36, 0, head);
  mesh(new THREE.IcosahedronGeometry(0.29, 2), coreMaterial, 0, heart);
  const core = createBreakable(heart, 0);
  barrels.traverse((object) => { object.raycast = () => {}; }); // стволы не закрывают ядро от пуль
  markHead(head);
  return { segments, barrels, core, scales, muzzle: pivot(0, 0.8, 0, head) };
}

export function buildWorm(parts) {
  const root = new THREE.Group();
  const eyeMaterial = createEyeMaterial();
  const { box } = createTools();
  const { segments, barrels, core, scales, muzzle } = createWormBody(parts, root, WORM_SEGMENTS, eyeMaterial, parts.furyCore);

  // Вывороченный асфальт вокруг норы
  const mound = pivot(0, 0, 0, root);
  for (let i = 0; i < 11; i++) {
    const angle = i * Math.PI * 2 / 11;
    const size = 0.4 + (i * 7 % 5) * 0.08;
    box(size, 0.3, size * 0.8, Math.sin(angle) * 0.95, 0.04, Math.cos(angle) * 0.95, parts.rubble, mound, 0.5, angle, 0.2);
  }
  mound.traverse((object) => { object.raycast = () => {}; });

  return { root, segments, core, scales, mound, barrels, spin: 0, guns: [barrels, barrels], muzzles: [muzzle, muzzle], eyeMaterial };
}

// Точка, вокруг которой поворачивается часть робота
// Вытягивает часть робота. joints — суставы внутри неё: они сдвигаются, но сами не растягиваются,
// иначе при повороте деталь перекосит. lift — на сколько поднять часть целиком
export function stretch(node, [x, y, z], joints = [], lift = 0) {
  const matrix = new THREE.Matrix4().makeScale(x, y, z).setPosition(0, lift, 0);
  for (const child of node.children) {
    if (child.isMesh) {
      child.updateMatrix();
      child.matrix.premultiply(matrix);
      child.matrixAutoUpdate = false;
    } else {
      child.position.applyMatrix4(matrix);
      if (!joints.includes(child)) stretch(child, [x, y, z], joints);
    }
  }
}

export function pivot(x, y, z, parent) {
  const node = new THREE.Group();
  node.position.set(x, y, z);
  parent.add(node);
  return node;
}

// Размеры, место, материал, родитель, повороты. oval — округлое тело, box — брусок без острых углов, shell — выгнутый щиток,
// limb — часть руки или ноги, spike — шип остриём вверх, tube — труба вдоль оси y. horn — коготь через точки, cable — шланг,
// rod — стержень между двумя точками
export function createTools() {
  const place = (geometry, x, y, z, material, parent, rx = 0, ry = 0, rz = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  return {
    oval: (w, h, d, ...rest) => place(ovalShape(w, h, d), ...rest),
    box: (w, h, d, ...rest) => place(ovalShape(w, h, d, 5), ...rest),
    shell: (w, h, d, bend, ...rest) => place(ovalShape(w, h, d, 2.8, bend), ...rest),
    limb: (length, top, middle, bottom, ...rest) => place(limbShape(length, top, middle, bottom), ...rest),
    horn: (points, radius, material, parent, tip) => place(hornShape(points, radius, tip), 0, 0, 0, material, parent),
    spike: (w, h, d, ...rest) => place(spikeShape(w, h, d), ...rest),
    tube: (radius, length, ...rest) => place(tubeShape(radius, length), ...rest),
    // Стержень от точки до точки
    rod: (from, to, radius, material, parent) => {
      const start = new THREE.Vector3(...from);
      const step = new THREE.Vector3(...to).sub(start);
      const { x, y, z } = start.addScaledVector(step, 0.5);
      const mesh = place(tubeShape(radius, step.length()), x, y, z, material, parent);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), step.normalize());
      return mesh;
    },
    skull: (kind, ...rest) => place(skullShape(kind), ...rest),
    teeth: (count, w, d, h, ...rest) => place(teethShape(count, w, d, h), ...rest),
    cable: (points, radius, material, parent) => place(cableShape(points, radius), 0, 0, 0, material, parent),
  };
}

// Стальной череп с челюстью на поршнях. size — примерно две трети высоты, y и z — где середина глаз
export function buildSkull(parts, parent, eyeMaterial, size, y, z, material = parts.steel) {
  const { black, steel, silver, copper } = parts;
  const { oval, rod, tube, cable, skull, teeth } = createTools();
  const node = pivot(0, y, z, parent);
  node.scale.setScalar(size);
  skull('human', 0, 0, 0, material, node);
  teeth(8, 0.25, 0.4, 0.13, 0, -0.5, 0, silver, node);
  teeth(8, 0.235, 0.385, 0.12, 0, -0.62, -0.01, silver, node);
  oval(0.42, 0.17, 0.3, 0, -0.74, 0.2, material, node, -0.1);                // подбородок
  oval(0.3, 0.42, 0.34, 0, -0.48, 0, black, node);                           // за зубами темно
  for (const side of [-1, 1]) {
    oval(0.09, 0.09, 0.09, side * 0.18, -0.005, 0.27, eyeMaterial, node);
    rod([side * 0.37, -0.16, -0.02], [side * 0.22, -0.72, 0.16], 0.05, material, node); // челюсть
    rod([side * 0.33, -0.2, 0.18], [side * 0.21, -0.7, 0.26], 0.022, copper, node);     // поршень
    tube(0.12, 0.09, side * 0.4, -0.07, -0.08, black, node, 0, 0, Math.PI / 2);
    tube(0.065, 0.13, side * 0.41, -0.07, -0.08, steel, node, 0, 0, Math.PI / 2);
    cable([[side * 0.45, -0.1, -0.1], [side * 0.5, -0.5, -0.14], [side * 0.42, -1, -0.2], [side * 0.5, -1.3, -0.1]], 0.035, black, node);
  }
  return node;
}

export function createEyeMaterial() {
  return new THREE.MeshBasicMaterial({ toneMapped: false });
}

// Три вращающихся ствола
export function buildBarrels(parts, gun, z) {
  const { tube } = createTools();
  const spinner = pivot(0, 0, z, gun);
  for (let i = 0; i < 3; i++) {
    const angle = i * Math.PI * 2 / 3;
    tube(0.025, 0.5, Math.cos(angle) * 0.055, Math.sin(angle) * 0.055, 0, parts.steel, spinner, Math.PI / 2);
  }
  tube(0.095, 0.04, 0, 0, -0.1, parts.steel, spinner, Math.PI / 2);
  tube(0.03, 0.4, 0, 0, 0, parts.black, spinner, Math.PI / 2);
  tube(0.088, 0.05, 0, 0, 0.12, parts.black, spinner, Math.PI / 2);
  return spinner;
}

export function markHead(head) {
  head.traverse((object) => { if (object.isMesh) object.userData.head = true; });
}

// Часть, которую можно отстрелить отдельно
export function createBreakable(node, health) {
  const part = { node, health };
  node.traverse((object) => { if (object.isMesh) object.userData.part = part; });
  return part;
}

// Четвероногий робот смотрит вдоль +z, высота около 1 м
export function buildHound(parts) {
  const { black, steel, silver, copper } = parts;
  const { oval, shell, limb, horn, spike, tube, cable, rod, skull } = createTools();
  const eyeMaterial = createEyeMaterial();
  const root = new THREE.Group();

  const body = pivot(0, 0.62, 0, root);
  oval(0.24, 0.3, 0.56, 0, 0.03, 0.18, black, body);                      // грудь за рёбрами
  oval(0.26, 0.2, 0.3, 0, 0.07, -0.4, steel, body);                       // таз
  rod([0, 0.18, 0.42], [0, 0.14, -0.42], 0.035, black, body);
  for (let i = 0; i < 9; i++) oval(0.09, 0.11, 0.07, 0, 0.19 - i * 0.004, 0.42 - i * 0.1, steel, body);            // позвоночник
  for (let i = 0; i < 6; i++) rod([0, 0.13 + i * 0.045, -0.52 - i * 0.05], [0, 0.17 + i * 0.045, -0.56 - i * 0.05], 0.03 - i * 0.003, i % 2 ? black : steel, body);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const z = 0.38 - i * 0.1;
      horn([[side * 0.03, 0.2, z], [side * (0.2 - i * 0.008), 0.08, z + 0.02], [side * 0.15, -0.1, z + 0.05], [side * 0.03, -0.16 + i * 0.015, z + 0.08]], 0.022, steel, body, 0.6); // рёбра
    }
    shell(0.24, 0.24, 0.05, 0.03, side * 0.2, 0.1, 0.32, steel, body, 0, side * 1.3); // лопатки
    shell(0.24, 0.2, 0.05, 0.03, side * 0.16, 0.1, -0.4, black, body, 0, side * 1.5);
    rod([side * 0.09, 0.02, -0.06], [side * 0.11, 0.05, -0.34], 0.025, copper, body);  // поршни на животе
    cable([[side * 0.08, 0.22, 0.46], [side * 0.17, 0.2, 0.1], [side * 0.12, 0.18, -0.2], [side * 0.1, 0.1, -0.46]], 0.014, black, body);
  }
  oval(0.38, 0.4, 1, 0, 0.04, -0.02, parts.gap, body).castShadow = false;
  limb(0.3, 0.07, 0.075, 0.09, 0, 0.15, 0.46, black, body, 1.1);           // шея
  for (const side of [-1, 1]) rod([side * 0.09, 0.05, 0.36], [side * 0.07, 0.2, 0.58], 0.018, steel, body);

  // Порядок лап: две передние, две задние
  const legs = [[-0.21, 0.3], [0.21, 0.3], [-0.18, -0.38], [0.18, -0.38]].map(([x, z]) => {
    const leg = pivot(x, 0.6, z, root);
    tube(0.085, 0.13, 0, 0, 0, black, leg, 0, 0, Math.PI / 2);
    tube(0.05, 0.16, 0, 0, 0, steel, leg, 0, 0, Math.PI / 2);
    limb(0.3, 0.065, 0.07, 0.04, 0, -0.13, -0.02, steel, leg, 0.3);
    tube(0.05, 0.1, 0, -0.28, -0.07, black, leg, 0, 0, Math.PI / 2);
    limb(0.26, 0.04, 0.042, 0.026, 0, -0.41, -0.03, steel, leg, -0.28);
    rod([0, -0.05, -0.09], [0, -0.38, -0.1], 0.016, copper, leg);          // поршень
    for (const side of [-1, 0, 1]) horn([[side * 0.02, -0.54, 0], [side * 0.05, -0.54, 0.09], [side * 0.06, -0.6, 0.17]], 0.028, steel, leg); // когти
    return leg;
  });

  const head = pivot(0, 0.16, 0.5, body);
  head.scale.setScalar(1.2);
  const jaw = pivot(0, -0.05, 0.04, head);
  const face = pivot(0, 0.08, 0.06, head);
  face.scale.setScalar(0.37);
  skull('hound', 0, 0, 0, steel, face);
  for (const side of [-1, 1]) {
    oval(0.1, 0.1, 0.1, side * 0.25, 0.05, 0.38, eyeMaterial, face);
    tube(0.12, 0.08, side * 0.38, -0.05, -0.05, black, face, 0, 0, Math.PI / 2);
    rod([side * 0.09, 0.02, 0], [side * 0.05, -0.03, 0.26], 0.018, steel, jaw);
    rod([side * 0.13, 0.05, 0.02], [side * 0.07, -0.02, 0.18], 0.01, copper, jaw);
    for (let i = 0; i < 5; i++) {
      const size = i === 4 ? 0.12 : 0.065;
      spike(0.024, size, 0.024, side * (0.09 - i * 0.012), -0.03 - size / 2, 0.2 + i * 0.05, silver, head, Math.PI); // клыки
      if (i < 4) spike(0.022, 0.065, 0.022, side * (0.07 - i * 0.012), 0.015, 0.17 + i * 0.05, silver, jaw);
    }
  }
  oval(0.13, 0.05, 0.36, 0, -0.03, 0.18, steel, jaw);
  markHead(head);

  return { root, body, legs, jaw, eyeMaterial };
}

// Стреляющий робот смотрит вдоль +z, рост 1,8 м
export function buildShooter(parts) {
  const { black, steel, copper } = parts;
  const { oval, shell, limb, horn, tube, cable, rod } = createTools();
  const eyeMaterial = createEyeMaterial();
  const root = new THREE.Group();

  const legs = [-1, 1].map((side) => {
    const leg = pivot(side * 0.14, SHOOTER_HIP, 0, root);
    tube(0.085, 0.13, 0, 0, 0, black, leg, 0, 0, Math.PI / 2);
    tube(0.05, 0.17, 0, 0, 0, steel, leg, 0, 0, Math.PI / 2);
    limb(0.34, 0.065, 0.075, 0.05, 0, -0.19, 0.01, steel, leg, -0.05);
    rod([side * 0.07, -0.02, -0.03], [side * 0.06, -0.36, -0.02], 0.018, black, leg);
    rod([0, -0.06, -0.1], [0, -0.34, -0.07], 0.022, copper, leg);
    limb(0.7, 0.115, 0.1, 0.075, 0, -0.38, 0, parts.gap, leg).castShadow = false;
    tube(0.065, 0.13, 0, -0.39, 0.01, black, leg, 0, 0, Math.PI / 2);        // колено
    oval(0.11, 0.13, 0.07, 0, -0.38, 0.07, steel, leg);
    limb(0.3, 0.045, 0.055, 0.035, 0, -0.57, 0, steel, leg);
    for (const x of [-0.045, 0.045]) rod([x, -0.43, -0.05], [x * 0.7, -0.7, -0.04], 0.013, copper, leg); // поршни
    tube(0.045, 0.11, 0, -0.73, 0, black, leg, 0, 0, Math.PI / 2);
    oval(0.12, 0.055, 0.2, 0, -0.765, 0.03, steel, leg);
    for (const x of [-0.04, 0, 0.04]) rod([x * 0.8, -0.76, 0.08], [x * 1.4, -0.78, 0.22], 0.02, steel, leg); // пальцы
    stretch(leg, [0.9, 1.41, 0.92]);
    return leg;
  });

  const body = pivot(0, SHOOTER_HIP, 0, root);
  oval(0.34, 0.12, 0.2, 0, 0.04, 0, steel, body);                            // таз
  for (const side of [-1, 1]) shell(0.2, 0.19, 0.05, 0.05, side * 0.11, 0.08, 0.05, black, body, -0.2, side * 0.5);
  for (let i = 0; i < 6; i++) tube(0.06, 0.03, 0, 0.11 + i * 0.045, -0.05, i % 2 ? black : steel, body); // позвоночник
  oval(0.44, 0.44, 0.28, 0, 0.47, -0.03, black, body);                       // механизмы за рёбрами
  rod([0, 0.36, 0.17], [0, 0.63, 0.15], 0.028, steel, body);                 // грудина
  for (const side of [-1, 1]) {
    rod([side * 0.07, 0.08, 0.05], [side * 0.13, 0.33, 0.05], 0.022, copper, body); // поршни пресса
    rod([side * 0.11, 0.08, -0.05], [side * 0.18, 0.34, -0.05], 0.018, steel, body);
    for (let i = 0; i < 4; i++) {
      const y = 0.52 - i * 0.065;
      horn([[side * 0.05, y + 0.05, -0.18], [side * (0.27 - i * 0.025), y, -0.03], [side * (0.2 - i * 0.02), y - 0.02, 0.14], [side * 0.02, y - 0.01, 0.18]], 0.022, steel, body, 0.7); // рёбра
    }
    shell(0.25, 0.17, 0.06, 0.07, side * 0.135, 0.6, 0.14, steel, body, -0.35, side * 0.4); // пластины груди
    // Ключицы и тяги к плечам, как у подъёмного крана
    rod([side * 0.05, 0.67, 0.1], [side * 0.45, 0.63, 0.02], 0.028, steel, body);
    rod([side * 0.07, 0.72, -0.06], [side * 0.5, 0.66, -0.06], 0.02, copper, body);
    rod([side * 0.1, 0.44, -0.16], [side * 0.42, 0.56, -0.08], 0.024, black, body);
    tube(0.05, 0.05, side * 0.51, 0.66, -0.02, black, body, Math.PI / 2);
    shell(0.24, 0.24, 0.05, 0.07, side * 0.43, 0.67, -0.02, black, body, -Math.PI / 2, 0, 0); // щиток плеча
    limb(0.3, 0.045, 0.055, 0.045, side * 0.12, 0.5, -0.2, steel, body, 0.1);
    cable([[side * 0.12, 0.32, -0.22], [side * 0.27, 0.27, -0.18], [side * 0.36, 0.42, -0.08]], 0.016, black, body);
  }
  oval(0.6, 0.66, 0.36, 0, 0.36, 0, parts.gap, body).castShadow = false;
  limb(0.2, 0.04, 0.045, 0.055, 0, 0.71, 0.01, black, body, 0.2);            // шея
  for (const side of [-1, 1]) rod([side * 0.07, 0.64, 0.05], [side * 0.05, 0.83, 0.06], 0.014, steel, body);

  const head = pivot(0, 0.58, 0.08, body);
  buildSkull(parts, head, eyeMaterial, 0.285, 0.31, 0.02);
  oval(0.31, 0.42, 0.34, 0, 0.23, 0.02, parts.gap, head).castShadow = false; // попасть можно и чуть мимо черепа
  markHead(head);

  const muzzles = [];
  const guns = [-1, 1].map((side) => {
    const gun = pivot(side * 0.44, 0.46, 0, body);
    rod([side * 0.03, 0.16, -0.02], [0, 0, 0], 0.045, steel, gun);           // плечо
    rod([side * 0.06, 0.15, 0.05], [side * 0.05, -0.02, 0.1], 0.016, copper, gun);
    tube(0.065, 0.13, 0, -0.01, 0, black, gun, 0, 0, Math.PI / 2);           // локоть
    limb(0.36, 0.045, 0.06, 0.055, 0, -0.02, 0.2, steel, gun, -Math.PI / 2); // предплечье-пушка
    rod([0, 0.06, 0.04], [0, 0.05, 0.36], 0.022, black, gun);
    for (const x of [-0.06, 0.06]) rod([x, -0.05, 0.03], [x * 0.8, -0.045, 0.38], 0.014, copper, gun);
    tube(0.036, 0.2, 0, -0.02, 0.45, black, gun, Math.PI / 2);
    for (let i = 0; i < 3; i++) tube(0.052, 0.025, 0, -0.02, 0.4 + i * 0.05, steel, gun, Math.PI / 2);
    muzzles.push(pivot(0, -0.02, 0.56, gun));
    return gun;
  });
  stretch(body, [0.8, 1.16, 0.86], [head]);

  return { root, body, legs, guns, muzzles, eyeMaterial };
}

// Лапа вытянута вдоль +z и повёрнута на свой угол: колено выше корпуса, голень — остриё в пол.
// Порядок по кругу: две передние, две задние
export function buildSpiderLegs(parts, root, plateMaterial, kneeMaterial) {
  const { oval, shell, limb, horn, tube, cable, rod } = createTools();
  return [-0.8, 0.8, 2.35, -2.35].map((angle) => {
    const leg = pivot(Math.sin(angle) * 0.24, 0.85, Math.cos(angle) * 0.24, root);
    leg.rotation.order = 'YXZ';
    leg.userData.angle = angle;
    oval(0.24, 0.22, 0.24, 0, 0, 0.02, parts.steel, leg);
    limb(0.46, 0.075, 0.105, 0.085, 0, 0.15, 0.23, parts.black, leg, 0.983);
    shell(0.21, 0.48, 0.07, 0.06, 0, 0.24, 0.17, plateMaterial, leg, -0.6);                 // щиток на бедре
    oval(0.17, 0.19, 0.2, 0, 0.33, 0.47, parts.steel, leg);
    for (const side of [-1, 1]) tube(0.018, 0.46, side * 0.085, 0.09, 0.29, parts.steel, leg, 0.983); // поршни
    cable([[0, 0.02, 0.1], [0.12, 0.3, 0.2], [0.09, 0.36, 0.42], [0.05, 0.1, 0.58]], 0.015, parts.black, leg);
    tube(0.11, 0.24, 0, 0.35, 0.47, kneeMaterial, leg, 0, 0, Math.PI / 2);                   // колено
    tube(0.065, 0.3, 0, 0.35, 0.47, parts.black, leg, 0, 0, Math.PI / 2);
    rod([0, 0.24, 0.62], [0, -0.3, 0.79], 0.022, parts.copper, leg);
    horn([[0, 0.36, 0.45], [0, 0.1, 0.68], [0, -0.35, 0.72], [0, -0.83, 0.755]], 0.1, parts.steel, leg); // голень
    return leg;
  });
}

// Корпус паука: головогрудь, раздутое брюшко сзади и торс. Общий для робота-паука и босса
function buildSpiderBody({ black, blue, steel, copper }, body, tools) {
  const { oval, shell, limb, horn, cable, rod } = tools;
  oval(0.58, 0.3, 0.66, 0, 0, 0, black, body);
  oval(0.62, 0.5, 0.74, 0, 0.1, -0.5, black, body, 0.25);                  // брюшко
  for (let i = 0; i < 4; i++) shell(0.52 - i * 0.05, 0.26, 0.07, 0.1, 0, 0.34 - i * i * 0.025, -0.3 - i * 0.16, blue, body, -1.45 - i * 0.28);
  for (const side of [-1, 1]) {
    oval(0.24, 0.24, 0.24, side * 0.43, 0.72, -0.01, black, body);                        // плечевой шарнир
    rod([side * 0.05, 0.8, 0.06], [side * 0.48, 0.72, 0], 0.036, steel, body);            // ключицы
    rod([side * 0.08, 0.84, -0.1], [side * 0.54, 0.76, -0.08], 0.024, copper, body);
    rod([side * 0.1, 0.1, 0.16], [side * 0.17, 0.4, 0.14], 0.03, copper, body);
    cable([[side * 0.2, 0.2, -0.4], [side * 0.36, 0.34, -0.36], [side * 0.42, 0.5, -0.12]], 0.022, black, body);
    cable([[side * 0.12, 0.12, 0.24], [side * 0.24, 0.18, 0.28], [side * 0.26, 0.36, 0.18]], 0.018, steel, body);
    for (let i = 0; i < 3; i++) {
      const y = 0.4 - i * 0.07;
      horn([[side * 0.08, y + 0.04, -0.2], [side * (0.27 - i * 0.03), y, 0], [side * 0.18, y - 0.02, 0.17], [side * 0.06, y, 0.2]], 0.026, steel, body, 0.4); // рёбра
    }
  }
  limb(0.24, 0.12, 0.1, 0.14, 0, 0.2, 0, steel, body);
  oval(0.6, 0.56, 0.42, 0, 0.52, 0, black, body);
  limb(0.2, 0.08, 0.08, 0.1, 0, 0.78, 0.05, steel, body, 0.2);
}

// Робот-паук смотрит вдоль +z: четыре лапы, сверху торс робота. Высота около 2,1 м
// Голова паука: глухой шлем с одним красным фонарём вместо лица
function buildHelmet(parts, parent, eyeMaterial, size, y, z) {
  const { black, blue, steel, copper } = parts;
  const { oval, shell, tube, box, rod, cable } = createTools();
  const node = pivot(0, y, z, parent);
  node.scale.setScalar(size);
  oval(0.86, 0.95, 0.95, 0, -0.08, -0.02, black, node);
  oval(1.02, 0.86, 1.12, 0, 0.14, -0.08, steel, node);                       // купол
  box(0.17, 0.12, 0.98, 0, 0.56, -0.1, blue, node, 0.05);                    // гребень
  shell(1.08, 0.3, 0.1, 0.3, 0, 0.27, 0.36, blue, node, -0.3);               // козырёк
  shell(1.06, 0.5, 0.1, 0.3, 0, -0.24, -0.46, blue, node, 0.25, Math.PI);    // назатыльник
  for (const side of [-1, 1]) {
    shell(0.62, 0.68, 0.1, 0.12, side * 0.46, -0.28, 0.1, steel, node, 0, side * 1.25);   // нащёчники
    tube(0.17, 0.12, side * 0.53, -0.02, -0.12, black, node, 0, 0, Math.PI / 2);
    tube(0.1, 0.17, side * 0.54, -0.02, -0.12, steel, node, 0, 0, Math.PI / 2);
    for (const height of [0.24, -0.44]) tube(0.035, 0.04, side * 0.36, height, 0.46, copper, node, Math.PI / 2); // болты
    cable([[side * 0.3, -0.46, 0.34], [side * 0.44, -0.72, 0.2], [side * 0.3, -1, -0.08]], 0.045, black, node);
  }
  // Решётка на месте рта
  oval(0.56, 0.4, 0.3, 0, -0.44, 0.32, black, node);
  for (let i = -2; i <= 2; i++) rod([i * 0.09, -0.32, 0.49], [i * 0.075, -0.58, 0.43], 0.026, steel, node);
  // Фонарь
  tube(0.29, 0.2, 0, -0.03, 0.47, black, node, Math.PI / 2);
  tube(0.31, 0.06, 0, -0.03, 0.5, steel, node, Math.PI / 2);
  tube(0.26, 0.06, 0, -0.03, 0.56, black, node, Math.PI / 2);
  oval(0.42, 0.42, 0.18, 0, -0.03, 0.57, eyeMaterial, node);
}

// Рука от плеча к пулемёту: плечо выше него на rise и ближе к корпусу на reach
function addArm({ oval, rod }, { black, steel, copper }, gun, side, reach, rise) {
  rod([-side * reach, rise, -0.02], [-side * 0.06, 0.03, -0.02], 0.055, steel, gun);
  rod([-side * reach, rise - 0.06, -0.09], [-side * 0.08, -0.03, -0.09], 0.024, copper, gun);
  oval(0.17, 0.17, 0.17, -side * 0.12, 0.05, -0.02, black, gun);
}

export function buildSpider(parts) {
  const { black, red, blue, steel } = parts;
  const tools = createTools();
  const { oval, shell, tube } = tools;
  const eyeMaterial = createEyeMaterial();
  const root = new THREE.Group();

  const legs = buildSpiderLegs(parts, root, black, steel);

  const body = pivot(0, 0.9, 0, root);
  buildSpiderBody(parts, body, tools);
  oval(0.2, 0.22, 0.08, 0, 0.5, 0.2, eyeMaterial, body);                   // ядро под бронёй

  const plates = pivot(0, 0.5, 0, body);
  for (const side of [-1, 1]) {
    shell(0.36, 0.54, 0.09, 0.11, side * 0.16, 0.03, 0.27, red, plates, 0, side * 0.35);
    oval(0.35, 0.18, 0.44, side * 0.4, 0.27, 0, red, plates, 0, 0, -side * 0.45);
  }
  shell(0.14, 0.56, 0.08, 0.06, 0, 0.02, 0.33, blue, plates);
  shell(0.62, 0.52, 0.09, 0.12, 0, 0.02, -0.25, blue, plates, 0, Math.PI);
  const armor = createBreakable(plates, ARMOR_HEALTH);

  const head = pivot(0, 0.78, 0.08, body);
  buildHelmet(parts, head, eyeMaterial, 0.42, 0.3, 0.03);
  markHead(head);

  const muzzles = [];
  const barrels = [];
  const guns = [-1, 1].map((side) => {
    // Руки опущены и отведены в стороны: колени ходят между ними и корпусом, не задевая пулемёты
    const gun = pivot(side * 0.94, 0.59, 0, body);
    addArm(tools, parts, gun, side, 0.48, 0.13);
    oval(0.22, 0.25, 0.5, 0, 0, 0.06, blue, gun);
    oval(0.14, 0.28, 0.28, side * 0.13, -0.05, 0, black, gun);               // барабан с лентой
    tube(0.1, 0.08, 0, 0, 0.29, black, gun, Math.PI / 2);
    barrels.push(buildBarrels(parts, gun, 0.46));
    muzzles.push(pivot(0, 0, 0.74, gun));
    return gun;
  });
  const gunParts = guns.map((gun) => createBreakable(gun, GUN_HEALTH));

  return { root, body, legs, guns, muzzles, barrels, armor, gunParts, eyeMaterial, spin: 0 };
}

// Босс: паук почти вдвое крупнее, высота около 4 м. Размеры здесь до увеличения.
// Красным сделано только то, что можно сбить прямо сейчас
export function buildBoss(parts) {
  const { black, red, blue, steel } = parts;
  const tools = createTools();
  const { oval, shell, tube } = tools;
  const eyeMaterial = createEyeMaterial();
  const root = new THREE.Group();
  root.scale.setScalar(BOSS_SCALE);
  const legs = buildSpiderLegs(parts, root, blue, steel);

  const body = pivot(0, 0.9, 0, root);
  buildSpiderBody(parts, body, tools);
  shell(0.58, 0.54, 0.1, 0.12, 0, 0.54, -0.22, blue, body, 0, Math.PI);
  // Ядро — единственное слабое место, спрятано под нагрудником. Урон в него как в голову
  const coreNode = pivot(0, 0.52, 0.23, body);
  oval(0.36, 0.36, 0.14, 0, 0, -0.02, parts.core, coreNode);
  const core = createBreakable(coreNode, 0);
  markHead(coreNode);

  const chestNode = pivot(0, 0.52, 0, body);
  for (const side of [-1, 1]) shell(0.4, 0.62, 0.1, 0.11, side * 0.16, 0, 0.35, steel, chestNode, 0, side * 0.3);
  shell(0.17, 0.66, 0.1, 0.07, 0, 0, 0.41, steel, chestNode);
  const chest = createBreakable(chestNode, BOSS_CHEST_HEALTH);

  const head = pivot(0, 0.82, 0.1, body);
  buildHelmet(parts, head, eyeMaterial, 0.46, 0.33, 0.05);

  const muzzles = [];
  const barrels = [];
  const gunParts = [];
  const outerParts = [];
  const guns = [-1, 1].map((side) => {
    // Броня на боку и плече
    const flank = pivot(side * 0.38, 0.52, 0, body);
    shell(0.5, 0.54, 0.1, 0.1, side * 0.02, 0, 0, red, flank, 0, side * Math.PI / 2);
    oval(0.43, 0.22, 0.52, side * 0.12, 0.32, 0, red, flank, 0, 0, -side * 0.4);
    outerParts.push(createBreakable(flank, BOSS_PART_HEALTH));

    const gun = pivot(side * 1.02, 0.58, 0, body);
    addArm(tools, parts, gun, side, 0.5, 0.2);
    oval(0.21, 0.24, 0.54, 0, 0, 0.06, blue, gun);
    oval(0.14, 0.28, 0.28, side * 0.11, -0.06, -0.02, black, gun);
    tube(0.1, 0.08, 0, 0, 0.32, black, gun, Math.PI / 2);
    barrels.push(buildBarrels(parts, gun, 0.48));
    muzzles.push(pivot(0, 0, 0.76, gun));
    const gunPart = createBreakable(gun, BOSS_PART_HEALTH);

    // Броня руки поверх пушки: сначала сбивают её
    const sleeve = pivot(0, 0, 0, gun);
    shell(0.36, 0.54, 0.08, 0.1, 0, 0.15, 0.06, red, sleeve, -Math.PI / 2);
    shell(0.52, 0.36, 0.08, 0.08, side * 0.2, -0.01, 0.06, red, sleeve, 0, side * Math.PI / 2);
    shell(0.36, 0.34, 0.08, 0.06, side * 0.02, 0, 0.33, red, sleeve);
    gunPart.shield = createBreakable(sleeve, BOSS_PART_HEALTH);
    gunParts.push(gunPart);
    outerParts.push(gunPart, gunPart.shield);
    return gun;
  });

  return {
    root, body, legs, guns, muzzles, barrels, gunParts, outerParts, chest, core, eyeMaterial,
    cannons: buildCannons(parts), spin: 0, rise: 0, pulse: 0,
  };
}

// Новые пушки босса. Появляются на нём, когда открылось ядро
function buildCannons(parts) {
  const { oval, shell, tube } = createTools();
  const group = new THREE.Group();
  const muzzles = [];
  const guns = [-1, 1].map((side) => {
    const gun = pivot(side * 0.46, 0, 0, group);
    oval(0.28, 0.28, 0.56, 0, 0, -0.05, parts.black, gun);
    shell(0.3, 0.44, 0.07, 0.09, 0, 0.12, -0.05, parts.blue, gun, -Math.PI / 2);
    tube(0.085, 0.5, 0, 0, 0.4, parts.steel, gun, Math.PI / 2);
    for (let i = 0; i < 3; i++) tube(0.1, 0.035, 0, 0, 0.28 + i * 0.13, parts.bolts.plasma, gun, Math.PI / 2);
    oval(0.11, 0.11, 0.06, 0, 0, 0.65, parts.bolts.plasma, gun);
    muzzles.push(pivot(0, 0, 0.72, gun));
    return gun;
  });
  return { group, guns, muzzles };
}
