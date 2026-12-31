// Босс города. Стадия 1: большая тарелка, её пушки и броню нужно сбить. Стадия 2: снизу вылезает червь,
// ранить их можно только в ядро в его пасти. Стадия 3: тарелка падает, червь гонится за игроком по земле.
import * as THREE from 'three';
import {
  buildRay, createBreakable, createEyeMaterial, createTools, createWormBody, flickerRay, getWindup, pivot, spinBarrels,
} from './models.js';

export const SHIP_FLIGHT = 10;
export const SHIP_RADIUS = 3.2;
const PART_HEALTH = 230;
const CRASH_TIME = 1.5;
const RISE_TIME = 1.3;       // столько червь выбирается из-под обломков

// Пушки тарелки. pause — секунды между очередями, остальное как у других роботов
const SHIP_MACHINE_GUN = { burst: 14, interval: 0.09, speed: 36, damage: 'bullet', spread: 1.8, sound: 'machineGun', bolt: 'bullet', size: 0.7, pause: 1.6 };
const SHIP_LASER = { burst: 3, interval: 0.25, speed: 30, damage: 'damage', spread: 1.2, sound: 'robotShot', bolt: 'laser', size: 1.4, pause: 1.8 };
const SHIP_PLASMA = { burst: 2, interval: 0.6, speed: 20, damage: 'damage', spread: 0.6, sound: 'cannon', bolt: 'plasma', size: 2, fan: 5, pause: 2.6 };
// Когда вылез червь, тарелка достаёт тройные лазеры
const SHIP_TRIPLE_LASER = { ...SHIP_LASER, fan: 3, pause: 2.8 };
const WORM_MACHINE_GUN = { ...SHIP_MACHINE_GUN, burst: 18, spread: 1.5, pause: 2 };
const CHARGE_COLORS = { bullet: '#ffd257', laser: '#ff5a2a', plasma: '#4fa0ff' };
const SHIP_BOMB_PAUSE = 5;
const WORM_BOMB_PAUSE = 3.5;

// Бросок червя из тарелки: замирает и показывает место, потом бьёт туда
const LUNGE_PAUSE = 5;
const LUNGE_RANGE = 14;
const LUNGE_AIM = 0.9;       // секунды: можно успеть отбежать
const LUNGE_STRIKE = 0.3;
const LUNGE_HOLD = 0.7;      // голова у земли: лучший момент стрелять в ядро
const LUNGE_BACK = 0.9;
const BITE_RADIUS = 2;

const SEGMENTS = 14;
const SEGMENT_LENGTH = 0.6;
const NECK = 3.6;            // длина поднятой части тела на земле
const TRAIL_STEP = 0.25;     // метры между точками следа, по которому ползёт хвост
const TRAIL_LENGTH = 36;

const UP = new THREE.Vector3(0, 1, 0);

// ---------- Поведение ----------

// hooks — то, что умеют все роботы: стрелять, бросать бомбы, ломать преграды
export function createCityBoss({ player, sound, effects, getDifficulty, fireFrom, throwBomb, prepare, smash, crash }) {
  const point = new THREE.Vector3();
  const toPlayer = new THREE.Vector3();

  function canFire(robot) {
    return robot.sees && robot.seenTime > getDifficulty().reaction;
  }

  function fireTurrets(robot, turrets, dt) {
    for (const turret of turrets) {
      if (turret.part && turret.part.health <= 0) continue;
      if (turret.node) {
        point.copy(player.position).y += 1;
        turret.node.lookAt(point);
      }
      turret.timer -= dt;
      const { gun, burst, muzzle, timer } = turret;
      if (burst > 0 ? timer > 0 || !canFire(robot) : !prepare(turret, [muzzle], CHARGE_COLORS[gun.bolt], 1.2 + gun.size * 0.5, canFire(robot), timer, dt)) continue;
      if (turret.burst <= 0) turret.burst = turret.gun.burst;
      robot.root.updateMatrixWorld(true);
      fireFrom(turret.muzzle, turret.gun);
      robot.recoil[0] = 1;
      turret.burst--;
      turret.timer = Math.max(turret.timer, -dt)
        + (turret.burst > 0 ? turret.gun.interval : turret.gun.pause * (0.8 + Math.random() * 0.5));
    }
  }

  function throwBombs(robot, pause, muzzle, dt) {
    robot.bombTimer -= dt;
    if (!prepare(robot.spit, [muzzle], '#ff3518', 3, canFire(robot), robot.bombTimer, dt)) return;
    robot.bombTimer = pause;
    robot.root.updateMatrixWorld(true);
    throwBomb(muzzle.getWorldPosition(new THREE.Vector3()));
  }

  // Где висит голова, пока червь не бросается
  function getRestPlace(robot, out) {
    const { x, z } = robot.position;
    toPlayer.set(player.position.x - x, 0, player.position.z - z).normalize();
    const sway = Math.sin(robot.step * 1.4) * 0.7;
    return out.set(
      x + toPlayer.x * 2.6 - toPlayer.z * sway,
      SHIP_FLIGHT - 5.4 + Math.sin(robot.step * 2.1) * 0.3,
      z + toPlayer.z * 2.6 + toPlayer.x * sway,
    );
  }

  function updateLunge(robot, dt) {
    const { lungeMove, head } = robot;
    lungeMove.time += dt;
    if (!lungeMove.phase) {
      head.lerp(getRestPlace(robot, point), 1 - Math.exp(-4 * dt));
      point.copy(player.position).y += 1;
      robot.headDirection.lerp(point.sub(head).normalize(), 1 - Math.exp(-6 * dt)).normalize();
      const distance = Math.hypot(player.position.x - robot.position.x, player.position.z - robot.position.z);
      if (lungeMove.time < LUNGE_PAUSE || !canFire(robot) || distance > LUNGE_RANGE) return;
      Object.assign(lungeMove, { phase: 'aim', time: 0 });
      lungeMove.target.copy(player.position);
      sound.wormAlert(distance);
      return;
    }
    const { target, from } = lungeMove;
    if (lungeMove.phase === 'aim') {
      // Отводит голову назад, на земле виден красный круг
      getRestPlace(robot, point).y += 1.6;
      head.lerp(point, 1 - Math.exp(-5 * dt));
      point.copy(target).sub(head).normalize();
      robot.headDirection.lerp(point, 1 - Math.exp(-8 * dt)).normalize();
      if (lungeMove.time < LUNGE_AIM) return;
      Object.assign(lungeMove, { phase: 'strike', time: 0 });
      from.copy(head);
    } else if (lungeMove.phase === 'strike') {
      const progress = Math.min(1, lungeMove.time / LUNGE_STRIKE);
      point.copy(target).y += 0.9;
      head.lerpVectors(from, point, progress * progress);
      if (progress < 1) return;
      Object.assign(lungeMove, { phase: 'hold', time: 0 });
      sound.strike();
      effects.sparks(target, UP, 30);
      smash(target.x, target.z, 1.3, target);
      const distance = Math.hypot(player.position.x - target.x, player.position.z - target.z);
      if (distance < BITE_RADIUS && player.position.y - target.y < 2.2) player.damage(getDifficulty().slam);
    } else if (lungeMove.phase === 'hold') {
      if (lungeMove.time < LUNGE_HOLD) return;
      Object.assign(lungeMove, { phase: 'back', time: 0 });
    } else {
      head.lerp(getRestPlace(robot, point), 1 - Math.exp(-5 * dt));
      point.copy(player.position).sub(head).normalize();
      robot.headDirection.lerp(point, 1 - Math.exp(-4 * dt)).normalize();
      if (lungeMove.time >= LUNGE_BACK) Object.assign(lungeMove, { phase: null, time: 0 });
    }
  }

  return {
    // Стреляет пушками тарелки ship от имени робота: в неё превращается босс корабля
    fireShip(robot, ship, dt) {
      fireTurrets(robot, ship.turrets, dt);
      throwBombs(robot, SHIP_BOMB_PAUSE, ship.hatch, dt);
    },

    // Возвращает true, если тарелке сейчас нельзя двигаться
    updateShip(robot, dt) {
      if (robot.stage === 'crash') {
        robot.crashTime += dt;
        const progress = robot.crashTime / CRASH_TIME;
        robot.fall = progress * progress * (SHIP_FLIGHT - robot.groundHeight - 1);
        if (Math.random() < dt * 25) {
          point.set((Math.random() - 0.5) * 5, SHIP_FLIGHT - robot.fall, (Math.random() - 0.5) * 5).add(robot.position);
          effects.sparks(point, UP, 8);
        }
        if (progress >= 1) crash(robot);
        return true;
      }
      robot.seenTime = robot.state === 'fight' ? robot.seenTime + dt : 0;
      fireTurrets(robot, robot.stage === 'ship' ? robot.turrets : robot.lasers, dt);
      if (robot.stage === 'ship') {
        throwBombs(robot, SHIP_BOMB_PAUSE, robot.hatch, dt);
        return false;
      }
      updateLunge(robot, dt);
      if (robot.lungeMove.phase) return robot.lungeMove.phase !== 'back';
      fireTurrets(robot, robot.wormGuns, dt);
      throwBombs(robot, WORM_BOMB_PAUSE, robot.wormMuzzle, dt);
      return false;
    },

    // Вся броня и пушки сбиты: из люка вылезает червь
    releaseWorm(robot) {
      robot.stage = 'worm';
      robot.root.add(robot.wormGroup);
      robot.head.set(robot.position.x, SHIP_FLIGHT - 1, robot.position.z);
      robot.headDirection.set(0, -1, 0);
      robot.bombTimer = WORM_BOMB_PAUSE;
      for (const turret of [...robot.lasers, ...robot.wormGuns]) turret.timer = 1.8;
      sound.bossAlert(robot.position);
    },

    startCrash(robot, groundHeight) {
      robot.stage = 'crash';
      robot.crashTime = 0;
      robot.groundHeight = groundHeight;
      robot.lungeMove.phase = null;
      sound.bossAlert(robot.position);
    },

    // Разозлённый червь на земле: гонится, как умеют все роботы, и при этом стреляет
    updateWorm(robot, dt) {
      robot.seenTime = robot.state === 'fight' ? robot.seenTime + dt : 0;
      if (robot.windup > 0) return;
      fireTurrets(robot, robot.wormGuns, dt);
      throwBombs(robot, WORM_BOMB_PAUSE, robot.wormMuzzle, dt);
    },
  };
}

// ---------- Движения моделей ----------

// Кладёт тело червя вдоль линии. getPoint(расстояние от головы, куда записать) — точка линии в мире
const here = new THREE.Vector3();
const next = new THREE.Vector3();

function layBody(robot, spacing, getPoint) {
  robot.root.updateMatrixWorld(true);
  robot.segments.forEach((node, i) => {
    getPoint(i * spacing, here);
    getPoint((i + 0.5) * spacing, next);
    robot.root.worldToLocal(here);
    robot.root.worldToLocal(next);
    node.position.copy(here);
    node.quaternion.setFromUnitVectors(UP, here.sub(next).normalize());
    // Когда червь вытягивается, кольца растягиваются, чтобы между ними не было щелей
    if (i > 0) node.scale.y = Math.max(node.userData.size, spacing / 0.4);
  });
}

export function animateShip(robot, moved, dt) {
  robot.step += dt;
  robot.recoil[0] *= Math.exp(-14 * dt);
  robot.body.rotation.x = robot.stride * 0.08;
  robot.body.rotation.z = Math.sin(robot.step) * 0.04 + (robot.fall / SHIP_FLIGHT) * 0.5;
  robot.rim.rotation.y += (robot.stage === 'crash' || robot.beaming ? 7 : 1) * dt;
  flickerRay(robot, robot.beaming && robot.stage !== 'crash');
  robot.mark.visible = Boolean(robot.lungeMove.phase === 'aim' || robot.lungeMove.phase === 'strike');
  if (robot.stage === 'ship') return;

  spinBarrels(robot, dt);
  robot.core.node.scale.setScalar(1 + Math.sin(robot.step * 3) * 0.04);
  if (robot.stage === 'crash') robot.head.set(robot.position.x, SHIP_FLIGHT - robot.fall - 1.5, robot.position.z);

  // Тело изгибается от люка к голове
  const start = robot.hatch.getWorldPosition(new THREE.Vector3());
  const length = start.distanceTo(robot.head);
  const middle = robot.head.clone().addScaledVector(robot.headDirection, -length * 0.5);
  layBody(robot, length / (SEGMENTS - 1), (distance, out) => {
    const t = Math.min(1, distance / Math.max(length, 0.01)); // 0 — голова, 1 — люк
    out.copy(robot.head).multiplyScalar((1 - t) * (1 - t))
      .addScaledVector(middle, 2 * t * (1 - t))
      .addScaledVector(start, t * t);
    if (distance > length) out.y += distance - length;
  });
  if (robot.mark.visible) {
    robot.mark.position.copy(robot.lungeMove.target).y += 0.06;
    robot.root.worldToLocal(robot.mark.position);
  }
}

export function animateWormBoss(robot, moved, dt) {
  robot.step += dt;
  robot.recoil[0] *= Math.exp(-14 * dt);
  robot.lunge *= Math.exp(-5 * dt);
  robot.rise = Math.min(1, robot.rise + dt / RISE_TIME);
  spinBarrels(robot, dt);
  robot.core.node.scale.setScalar(1 + Math.sin(robot.step * 4) * 0.05);

  // След: хвост ползёт там же, где прошла голова
  const { trail, position } = robot;
  const forward = new THREE.Vector3(Math.sin(robot.yaw), 0, Math.cos(robot.yaw));
  if (trail.length === 0) {
    for (let i = 0; i < TRAIL_LENGTH; i++) trail.push(position.clone().addScaledVector(forward, -i * TRAIL_STEP));
  }
  while (trail[0].distanceTo(position) > TRAIL_STEP) {
    trail.unshift(trail[0].clone().lerp(position, TRAIL_STEP / trail[0].distanceTo(position)));
    trail.pop();
  }

  const reach = robot.lunge * 1.5 - getWindup(robot) * 0.8;
  const sink = (1 - robot.rise) * 5;
  layBody(robot, SEGMENT_LENGTH, (distance, out) => {
    if (distance < NECK) {
      // Поднятая шея изогнута, как у кобры
      const t = 1 - distance / NECK; // 0 — у земли, 1 — голова
      out.copy(position).addScaledVector(forward, Math.sin(t * Math.PI * 1.5) * -0.5 + t * t * (0.9 + reach));
      out.y = 0.5 + Math.sin(t * Math.PI * 0.58) * 2.2 - Math.max(0, reach) * t * 0.6;
    } else {
      const place = Math.min((distance - NECK) / TRAIL_STEP, trail.length - 1.001);
      const i = Math.floor(place);
      out.lerpVectors(trail[i], trail[i + 1], place - i);
      const wave = Math.sin(distance * 1.6 - robot.step * 7) * 0.25 * robot.stride;
      out.x += forward.z * wave;
      out.z -= forward.x * wave;
      out.y = 0.5;
    }
    out.y -= sink;
  });
}

// ---------- Модели ----------

function createBossWorm(parts, parent, coreMaterial) {
  const eyeMaterial = createEyeMaterial();
  const worm = createWormBody(parts, parent, SEGMENTS, eyeMaterial, coreMaterial);
  worm.segments.forEach((node, i) => {
    const size = i === 0 ? 1.8 : 1.6 - i * 0.045;
    node.userData.size = size;
    node.scale.setScalar(size);
  });
  return { ...worm, eyeMaterial };
}

export function buildMothership(parts) {
  const { black, red, blue, steel } = parts;
  const { oval, shell, box, tube, cable, rod } = createTools();
  const root = new THREE.Group();
  const body = pivot(0, 0, 0, root);
  const eyeMaterial = createEyeMaterial();

  function turned(points, material, parent = body) {
    const mesh = new THREE.Mesh(new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), 40), material);
    mesh.castShadow = true;
    parent.add(mesh);
  }
  turned([[0.9, -1.05], [1.6, -0.95], [2.5, -0.62], [3.15, -0.25], [3.35, 0], [3.15, 0.2], [2.4, 0.54], [1.5, 0.8], [0, 0.92]], black);
  turned([[3.15, -0.24], [3.5, 0], [3.15, 0.24]], steel);
  turned([[2.1, -0.75], [2.7, -0.48], [2.6, -0.4], [2, -0.66]], blue);
  turned([[1.25, 0.72], [1.15, 1.2], [0.7, 1.6], [0, 1.72]], eyeMaterial);
  // Купол закрыт решёткой и крышкой, светятся только щели
  turned([[0.95, 1.36], [0.94, 1.48], [0.6, 1.74], [0, 1.84]], black);
  for (let i = 0; i < 12; i++) {
    const angle = i * Math.PI / 6;
    cable([[1.32, 0.7], [1.2, 1.2], [0.8, 1.58]].map(([r, y]) => [Math.sin(angle) * r, y, Math.cos(angle) * r]), 0.07, steel, body);
  }
  turned([[0.92, -1.06], [1.05, -0.98], [1.05, -1.2], [0.85, -1.2], [0.85, -1.06]], steel);
  turned([[0, -1.07], [0.85, -1.07]], parts.rubble);

  // Рёбра, люки и трубы на корпусе
  for (let i = 0; i < 20; i++) {
    const angle = (i + 0.5) * Math.PI / 10;
    const [x, z] = [Math.sin(angle), Math.cos(angle)];
    rod([x * 1.4, 0.82, z * 1.4], [x * 2.4, 0.55, z * 2.4], 0.06, steel, body);
    rod([x * 2.4, 0.55, z * 2.4], [x * 3.2, 0.18, z * 3.2], 0.06, steel, body);
    if (i % 4 === 0) oval(0.75, 0.3, 0.8, x * 1.8, 0.68, z * 1.8, blue, body, 0.2, angle);
    if (i % 4 === 2) tube(0.17, 0.26, x * 1.7, 0.76, z * 1.7, black, body);
    if (i % 2) oval(0.34, 0.14, 0.6, x * 2.95, -0.36, z * 2.95, black, body, 0.42, angle);
  }
  tube(1.34, 0.16, 0, 0.74, 0, steel, body);

  const rim = pivot(0, 0, 0, body);
  for (let i = 0; i < 16; i++) {
    const angle = i * Math.PI / 8;
    const x = Math.sin(angle);
    const z = Math.cos(angle);
    if (i % 2) oval(0.28, 0.16, 0.2, x * 3.02, -0.4, z * 3.02, eyeMaterial, rim, 0, angle);
    else oval(0.8, 0.24, 0.5, x * 3.35, 0, z * 3.35, steel, rim, 0, angle); // двигатели
  }

  // Четыре красные бронеплиты на днище
  const outerParts = [];
  for (let i = 0; i < 4; i++) {
    const plate = pivot(0, 0, 0, body);
    plate.rotation.y = i * Math.PI / 2 + Math.PI / 4;
    shell(2.7, 1.8, 0.26, 0.32, 0, -0.84, 1.95, red, plate, Math.PI / 2 - 0.35);
    shell(1.7, 0.9, 0.22, 0.2, 0, -1.04, 1.35, red, plate, Math.PI / 2 - 0.1);
    oval(2.6, 0.5, 0.7, 0, -0.32, 2.85, red, plate); // край плиты виден и сбоку
    // Красные фонари: ночью по ним видно, куда стрелять
    oval(1.5, 0.24, 0.2, 0, -0.36, 3.14, eyeMaterial, plate);
    oval(0.9, 0.2, 0.5, 0, -1.05, 1.95, eyeMaterial, plate, 0.35);
    outerParts.push(createBreakable(plate, PART_HEALTH));
  }

  // Пять пушек: два пулемёта, два лазера и плазменная
  const turrets = [
    [0.9, SHIP_MACHINE_GUN], [-0.9, SHIP_MACHINE_GUN], [2.3, SHIP_LASER], [-2.3, SHIP_LASER], [0, SHIP_PLASMA],
  ].map(([angle, gun], i) => {
    const node = pivot(Math.sin(angle) * 2.5, -1.02, Math.cos(angle) * 2.5, body);
    node.scale.setScalar(1.4);
    oval(0.66, 0.6, 0.85, 0, 0, 0, red, node);
    oval(0.3, 0.2, 0.3, 0, -0.24, 0.12, eyeMaterial, node);
    if (gun === SHIP_MACHINE_GUN) {
      for (const [x, y] of [[-0.1, 0.08], [0.1, 0.08], [0, -0.1]]) tube(0.05, 0.9, x, y, 0.75, steel, node, Math.PI / 2);
      tube(0.19, 0.06, 0, 0, 1.05, black, node, Math.PI / 2);
    } else if (gun === SHIP_LASER) {
      tube(0.13, 0.8, 0, 0, 0.7, black, node, Math.PI / 2);
      for (let k = 0; k < 3; k++) tube(0.16, 0.05, 0, 0, 0.55 + k * 0.17, steel, node, Math.PI / 2);
      box(0.12, 0.12, 0.16, 0, 0, 1.12, parts.bolts.laser, node);
    } else {
      tube(0.24, 0.6, 0, 0, 0.55, black, node, Math.PI / 2);
      oval(0.34, 0.34, 0.16, 0, 0, 0.86, parts.bolts.plasma, node);
      for (let k = 0; k < 3; k++) tube(0.275, 0.05, 0, 0, 0.42 + k * 0.14, steel, node, Math.PI / 2);
    }
    const part = createBreakable(node, PART_HEALTH);
    outerParts.push(part);
    return { node, part, gun, muzzle: pivot(0, 0, 1.25, node), timer: 1 + i * 0.6, burst: 0 };
  });

  const lasers = [-1.2, 1.2].map((angle, i) => ({
    muzzle: pivot(Math.sin(angle) * 2.9, -0.6, Math.cos(angle) * 2.9, body), gun: SHIP_TRIPLE_LASER, timer: i * 1.3, burst: 0,
  }));

  // Червь ждёт внутри и появится во второй стадии
  const wormGroup = new THREE.Group();
  const worm = createBossWorm(parts, wormGroup, parts.core);
  const mark = new THREE.Mesh(new THREE.RingGeometry(BITE_RADIUS - 0.2, BITE_RADIUS, 40).rotateX(-Math.PI / 2), parts.furyCore);
  mark.raycast = () => {};
  mark.visible = false;
  root.add(mark);

  return {
    root, body, rim, ray: buildRay(root, -1.1, SHIP_FLIGHT, 0.8), outerParts, turrets, lasers, mark, wormGroup, eyeMaterial,
    guns: [], muzzles: [], stage: 'ship', fall: 0, crashTime: 0, bombTimer: SHIP_BOMB_PAUSE,
    hatch: pivot(0, -1.1, 0, body),
    segments: worm.segments, barrels: worm.barrels, spin: 0, core: worm.core, scales: worm.scales, wormMuzzle: worm.muzzle,
    wormGuns: [{ muzzle: worm.muzzle, gun: WORM_MACHINE_GUN, timer: 0, burst: 0 }],
    head: new THREE.Vector3(), headDirection: new THREE.Vector3(0, -1, 0),
    lungeMove: { phase: null, time: 0, target: new THREE.Vector3(), from: new THREE.Vector3() },
  };
}

export function buildWormBoss(parts) {
  const root = new THREE.Group();
  const { muzzle, ...worm } = createBossWorm(parts, root, parts.furyCore);
  return {
    root, ...worm, outerParts: [], guns: [], muzzles: [], spin: 0, trail: [], bombTimer: WORM_BOMB_PAUSE,
    wormMuzzle: muzzle, wormGuns: [{ muzzle, gun: WORM_MACHINE_GUN, timer: 0, burst: 0 }],
  };
}
