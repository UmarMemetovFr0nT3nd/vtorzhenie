// Босс корабля — Повелитель. Семь волн сидит на троне и смотрит на бой, в восьмой спрыгивает и дерётся мечом.
// Бой идёт в три стадии. Превращается он дважды, и каждый раз из-за потерянной брони:
//   1. На двух ногах. Сбиты две детали — становится тарелкой. Тарелка подбита — возвращается, падает и теряет ноги.
//   2. На четырёх паучьих ногах, быстрее, с гранатомётом на одном плече и пулемётом на другом. Сбит нагрудник — становится пауком.
//   3. Паук подбит — ноги ломаются, босс лежит и бьёт лучом из меча. Сначала сбивают руки, потом ядро.
// Командир — его копия вдвое меньше: не превращается, но так же бьёт мечом и лучом из него.
// Здесь его модель, позы и приёмы. Перед каждым ударом есть замах, а опасное место подсвечено красным.
import * as THREE from 'three';
import { animateShip, buildMothership } from './cityboss.js';
import { bladeShape } from './guns.js';
import { animateBoss, buildBarrels, buildBoss, buildSkull, buildSpiderLegs, createBreakable, createEyeMaterial, createTools, markHead, pivot, stretch } from './models.js';

const PART_HEALTH = 240;
const CHEST_HEALTH = 900;
const SHELL_HEALTH = 2200;   // тарелки и паука, в которых он превращается
const SHELL_PARTS = 0.9;     // доля этой прочности, поделённая между деталями: к концу боя отпадают почти все
const ARM_HEALTH = 450;
const KNIGHT_PART_HEALTH = 50;
const KNIGHT_CHEST_HEALTH = 125;
const KNIGHT_SIZE = 0.5;

const WAKE_TIME = 1.6;       // встаёт с трона
const JUMP_DOWN_TIME = 1.1;

// Удар мечом сбоку: достаёт всех, кто близко и перед ним
const SLASH = { range: 4.3, reach: 4.9, angle: 1.35, height: 3.6, windup: 0.5, strike: 0.18, rest: 0.4 };
// Удар сверху: волна идёт по прямой, от неё уходят в сторону
const SMASH = { range: 8, width: 1.35, height: 1.7, windup: 0.85, strike: 0.14, rest: 0.6, pause: 4 };
// Прыжок на игрока. От волны на земле спасёт и подпрыгивание
const LEAP = { from: 7, windup: 0.55, flight: 0.95, rest: 0.8, radius: 3.4, height: 1, lift: 5.5, pause: 7 };
// Прыжок на стену, а с неё — на игрока
const WALL = { from: 4, windup: 0.3, fly: 0.6, cling: 0.4, flight: 0.75, height: 5.5, gap: 1.7, pause: 6 };
// Вторая стадия
const BROKEN_TO_FLY = 2;     // столько деталей сбить до первого превращения
const FALL_TIME = 2.2;
const FALL_LEGS = 1.1;       // с этой секунды раскладываются новые ноги
const SPIDER_HASTE = 1.1;
const LEG_SCALE = 2.2;
const SPIDER_HIP = 1.95;
const GRENADE_PAUSE = 3.8;
const SHOULDER_GUN = { burst: 14, interval: 0.09, speed: 32, damage: 'bullet', spread: 1.9, sound: 'machineGun', bolt: 'bullet', size: 0.7, pause: 2.8 };
// Третья стадия: лежит и ведёт лучом меча вслед за игроком
const COLLAPSE_TIME = 2;
// Перед этим меч раскаляется, и взрыв сносит все преграды: волна расходится со скоростью speed м/с
const ERUPTION = { charge: 0.9, speed: 42, radius: 75, ball: 15, burn: 0.7 }; // ball и burn — размер огненного шара и сколько он горит
const DOWN_HIP = 0.38;
const STORM = { windup: 1.1, time: 3.4, track: 5.4, rest: 0.8 };
const ARMLESS_HASTE = 1.7;   // без рук чаще стреляет с плеч
// Меч загорается и бьёт непрерывным лучом. Луч начинается в стороне от игрока и ползёт к нему со скоростью
// track м/с: от него уходят вбок бегом или за укрытие. Всё это время робот стоит на месте:
// сначала отводит меч и копит заряд, в момент brace наводит его и потом бьёт
const BLAZE = { from: 5.5, windup: 1.15, brace: 0.6, aside: 3.5, rest: 0.35, pause: 3 };
// Чем владеет каждый: size — размер, damage — поле сложности с уроном меча,
// beam — сколько секунд горит луч, track — его скорость, burn — доля обычного урона луча
export const OVERLORD_SWORD = { size: 1, damage: 'slam', beam: 2.6, track: 5, burn: 1.25 };
export const KNIGHT_SWORD = { size: KNIGHT_SIZE, damage: 'strike', beam: 2, track: 4.3, burn: 1 };
const BLADE_COLOR = '#6f55a8';
const HOT_BLADE_COLOR = '#ffb52e';
// Превращения
const CHANGE_TIME = 1.4;
const FOLDED = 0.25;         // до такого размера сжимается посреди превращения
// Приёмы в чужом облике. Когда облик наполовину сломан, босс повторяет их чаще в HURRY раз.
// Тарелка падает на игрока и лежит на полу: лучший момент стрелять
const PRESS = { windup: 1.2, aim: 0.6, fall: 0.3, rest: 1.3, rise: 0.8, bottom: 1.5, radius: 4, height: 2.6, pause: 7 };
// Тарелка крутит вокруг себя две струи плазмы
const SPIRAL = { windup: 0.7, time: 3, interval: 0.1, speed: 1.7, rest: 0.4, pause: 9 };
const SPIRAL_GUN = { speed: 18, damage: 'damage', spread: 0.3, sound: 'robotShot', bolt: 'plasma', size: 1.5 };
// Паук прыгает, а от удара во все стороны разлетается плазма
const POUNCE_PAUSE = 5;
const POUNCE_BOLTS = 14;
const POUNCE_GUN = { speed: 13, damage: 'damage', spread: 0, bolt: 'plasma', size: 1.5 };
const HURRY = 1.7;
// Пушка на левой руке. Её можно отстрелить
const CANNON = { burst: 3, interval: 0.35, speed: 20, damage: 'damage', spread: 0.7, sound: 'cannon', bolt: 'plasma', size: 1.6, pause: 3 };

const STAND = {
  hipL: 0, hipR: 0, kneeL: 0.08, kneeR: 0.08, torsoX: 0.06, torsoY: 0, drop: 0.03,
  armRX: -0.2, armRZ: -0.28, elbowR: -0.55, wrist: 0.45, armLX: -0.25, armLZ: 0.28, elbowL: -0.6,
};
const POSES = {
  // Меч воткнут остриём в пол, левая рука на подлокотнике
  sit: {
    ...STAND, hipL: -1.9, hipR: -1.9, kneeL: 1.9, kneeR: 1.9, torsoX: 0, drop: 1.5,
    armRX: -1.3, armRZ: -0.42, elbowR: -0.3, wrist: 3.15, armLX: -0.4, armLZ: 0.3, elbowL: -1.1,
  },
  fallen: { ...STAND, torsoX: 0.85, drop: 1.7, armRX: -1.2, elbowR: -0.2, wrist: 0.7, armLX: -1.3, elbowL: -0.4 },
  down: { ...STAND, torsoX: 0.2, armRX: -1.1, elbowR: -0.3, wrist: 1.2, armLX: -0.9, elbowL: -0.9 },
  crouch: { ...STAND, hipL: -0.9, hipR: -0.9, kneeL: 1.5, kneeR: 1.5, torsoX: 0.45, drop: 0.62, armRX: 0.5, armLX: 0.5, wrist: 0 },
  air: { ...STAND, hipL: -0.9, hipR: -0.3, kneeL: 1.3, kneeR: 0.9, torsoX: 0.15, armRX: -2.7, elbowR: -0.3, wrist: 0.3, armLX: -1.2 },
  slashBack: { ...STAND, torsoY: -1.15, torsoX: 0.1, armRX: -1.45, armRZ: -0.5, elbowR: -0.2, wrist: 1.5, hipL: -0.35, kneeL: 0.5, drop: 0.15 },
  slashEnd: { ...STAND, torsoY: 1.15, torsoX: 0.2, armRX: -1.35, armRZ: 0.35, elbowR: -0.1, wrist: 1.5, hipR: -0.35, kneeR: 0.5, drop: 0.2 },
  // Копит заряд: стоит широко, меч отведён назад
  brace: { ...STAND, torsoY: -0.75, torsoX: 0.2, armRX: -0.9, armRZ: -0.45, elbowR: -1, wrist: 1.6, armLX: -1, elbowL: -1, hipL: -0.55, hipR: 0.35, kneeL: 0.75, kneeR: 0.45, drop: 0.32 },
  aim: { ...STAND, torsoY: 0.1, armRX: -1.5, armRZ: -0.05, elbowR: 0, wrist: 1.5, armLX: -0.6, elbowL: -1.2, hipL: -0.55, hipR: 0.35, kneeL: 0.75, kneeR: 0.45, drop: 0.3 },
  smashBack: { ...STAND, torsoX: -0.2, armRX: -2.85, armRZ: -0.1, elbowR: -0.5, wrist: 0.5, armLX: -2.6, armLZ: 0.1, elbowL: -0.5 },
  smashEnd: { ...STAND, torsoX: 0.55, armRX: -0.95, armRZ: 0.05, elbowR: 0, wrist: 0.75, armLX: -0.9, armLZ: 0, elbowL: 0, hipL: -0.7, kneeL: 1, drop: 0.4 },
};

const UP = new THREE.Vector3(0, 1, 0);

// ---------- Поведение ----------

// hooks — то, что умеют все роботы. approach(робот, на каком расстоянии встать) ведёт его к игроку,
// burn — луч из меча, prepare и showCharge — заряд, который копится перед выстрелом
export function createOverlord({ scene, player, sound, effects, getDifficulty, fireFrom, smash, approach, prepare, showCharge, burn, search, setForm, controlForm, navigation, openNextArmor, lieDown, blastArena, lineIsClear, scatter, throwBomb, half }) {
  const point = new THREE.Vector3();
  const danger = new THREE.MeshBasicMaterial({
    color: '#ff2a1a', transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  });
  const circle = new THREE.Mesh(new THREE.RingGeometry(LEAP.radius - 0.25, LEAP.radius, 48).rotateX(-Math.PI / 2), danger);
  const lane = new THREE.Mesh(new THREE.PlaneGeometry(SMASH.width * 2, SMASH.range).rotateX(-Math.PI / 2).translate(0, 0, SMASH.range / 2 + 0.8), danger);
  const fire = new THREE.MeshBasicMaterial({
    color: '#ff9a3c', transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false,
  });
  const ball = new THREE.Group(); // шар в шаре: внутри горячее
  for (const size of [1, 0.72, 0.45]) ball.add(new THREE.Mesh(new THREE.SphereGeometry(size, 32, 16), fire));
  scene.add(circle, lane, ball);

  function hideMarks() {
    circle.visible = lane.visible = ball.visible = false;
    circle.scale.setScalar(1);
  }
  hideMarks();

  const distanceTo = (robot) => Math.hypot(player.position.x - robot.position.x, player.position.z - robot.position.z);

  function start(robot, name) {
    robot.act = { name, phase: 'windup', time: 0, target: new THREE.Vector3(), from: new THREE.Vector3(), yaw: 0 };
    robot.wantedYaw = Math.atan2(player.position.x - robot.position.x, player.position.z - robot.position.z);
    return robot.act;
  }

  function finish(robot, pause) {
    robot.act = null;
    robot.pauseTimer = pause;
    if (robot.kind.isBoss) hideMarks();
  }

  function chooseAct(robot, distance, dt) {
    for (const name of ['smash', 'leap', 'wall', 'blaze']) robot.timers[name] -= dt;
    robot.pauseTimer -= dt;
    if (robot.pauseTimer > 0 || !robot.sees || robot.seenTime < getDifficulty().reaction) return;
    const { timers, kind: { sword, isBoss } } = robot;
    const isHigh = player.position.y > 2.4; // игрок на возвышении: туда достанет только луч
    if (distance < SLASH.range * sword.size && !isHigh) {
      start(robot, 'slash');
      sound.swordSwing(robot.position);
    } else if (isBoss && distance > WALL.from && timers.wall <= 0 && !isHigh && findWall(robot, point)) {
      timers.wall = WALL.pause;
      const act = start(robot, 'wall');
      act.from.copy(robot.position);
      act.wall = point.clone();
    } else if (isBoss && distance > LEAP.from && timers.leap <= 0 && !isHigh) {
      timers.leap = LEAP.pause;
      const act = start(robot, 'leap');
      act.from.copy(robot.position);
      aimLanding(robot);
      sound.bossAlert(robot.position);
    } else if (isBoss && distance < SMASH.range && timers.smash <= 0 && !isHigh) {
      timers.smash = SMASH.pause;
      start(robot, 'smash');
    } else if ((distance > BLAZE.from * sword.size || isHigh) && timers.blaze <= 0) {
      timers.blaze = BLAZE.pause;
      aimAside(robot, start(robot, 'blaze'));
      sound.swordBlaze(robot.position);
    }
  }

  // Луч загорится сбоку от игрока, с какой стороны — не угадать
  function aimAside(robot, act) {
    const distance = distanceTo(robot) || 1;
    const side = (Math.random() < 0.5 ? -1 : 1) * BLAZE.aside / distance;
    act.aside = new THREE.Vector3((player.position.z - robot.position.z) * side, 0, (robot.position.x - player.position.x) * side);
    act.burn = 0;
    getChest(act.target).add(act.aside);
  }

  const getChest = (out) => out.copy(player.position).setY(player.position.y + player.getEyeHeight() * 0.7);

  // Меч горит: сначала тонкая линия, потом луч, который догоняет игрока
  function blaze(robot, next, { windup, time, track, rest }, dt) {
    const { act } = robot;
    const isWarning = act.phase === 'windup';
    if (act.phase === 'rest') {
      if (act.time >= rest) finish(robot, 0.15);
      return;
    }
    getChest(point);
    if (isWarning) act.target.copy(point).add(act.aside);
    else {
      point.sub(act.target);
      act.target.addScaledVector(point, Math.min(1, track * dt / Math.max(point.length(), 0.001)));
    }
    act.charge = isWarning ? Math.min(1, act.time / windup) : 1;
    robot.wantedYaw = Math.atan2(act.target.x - robot.position.x, act.target.z - robot.position.z);
    burn(robot, robot.swordMuzzle, act, isWarning, dt);
    if (isWarning && act.time >= windup) next('strike');
    else if (!isWarning && act.time >= time) next('rest');
  }

  // Приземлиться можно только там, где хватает места
  function aimLanding({ act: { target }, navigation }) {
    target.set(player.position.x, 0, player.position.z);
    if (!navigation.isFree(target.x, target.z)) navigation.randomPoint(target, target.x, target.z, 3);
  }

  // Место на стене по пути к игроку. У северной стены стоит трон, туда не прыгает
  function findWall(robot, out) {
    const line = half() - WALL.gap;
    const from = robot.position.clone().setY(3);
    let bestLength = Infinity;
    for (let i = 0; i < 12; i++) {
      const along = (Math.random() - 0.5) * (line - 7) * 2;
      const place = new THREE.Vector3(...[[line, WALL.height, along], [-line, WALL.height, along], [along, WALL.height, line]][i % 3]);
      const length = from.distanceTo(place) + place.distanceTo(player.position);
      if (length >= bestLength || from.distanceTo(place) < 6 || !lineIsClear(from, place)) continue;
      bestLength = length;
      out.copy(place);
    }
    return bestLength < Infinity;
  }

  function land(robot, radius = LEAP.radius, height = LEAP.height) {
    const { target } = robot.act ?? { target: robot.position };
    sound.strike();
    sound.explosion(robot.position);
    effects.sparks(point.copy(target).setY(0.2), UP, 50);
    smash(target.x, target.z, radius * 0.8, target);
    if (distanceTo(robot) < radius && player.position.y < height) player.damage(getDifficulty().slam);
  }

  // Возвращает true, если босс в чужом облике начал особый приём
  function chooseFormAct(robot, dt) {
    const { formTimers, form, shells } = robot;
    const isHurt = shells[form].health < robot.shellHealth / 2;
    for (const name in formTimers) formTimers[name] -= dt * (isHurt ? HURRY : 1);
    if (robot.state !== 'fight' || !robot.sees) return false;
    const distance = distanceTo(robot);
    if (form === 'spider') {
      if (formTimers.pounce > 0 || robot.windup > 0 || player.position.y > 2.4) return false;
      formTimers.pounce = POUNCE_PAUSE;
      start(robot, 'leap').from.copy(robot.position);
      aimLanding(robot);
      sound.bossAlert(robot.position);
      return true;
    }
    if (formTimers.press <= 0 && aimPress(robot, point)) {
      formTimers.press = PRESS.pause;
      start(robot, 'press').target.copy(point);
      robot.isAirborne = true;
      sound.bossAlert(robot.position);
      return true;
    }
    if (formTimers.spiral > 0) return false;
    formTimers.spiral = SPIRAL.pause;
    const act = start(robot, 'spiral');
    act.yaw = robot.wantedYaw + 1.2; // начинает сбоку от игрока
    act.shots = 0;
    sound.swordBlaze(robot.position);
    return true;
  }

  // Куда упасть, чтобы задеть игрока и не застрять в колонне
  function aimPress(robot, out) {
    for (let i = 0; i < 10; i++) {
      if (i === 0) out.set(player.position.x, 0, player.position.z);
      else navigation().randomPoint(out, player.position.x, player.position.z, 3);
      out.y = 0;
      if (navigation().isFree(out.x, out.z) && robot.navigation.isFree(out.x, out.z)) return true;
    }
    return false;
  }

  function press(robot, next, dt) {
    const { act } = robot;
    const depth = PRESS.bottom - robot.kind.flight;
    if (act.phase === 'windup') {
      // Сначала летит за игроком, потом круг замирает, и из него можно выбежать
      if (act.time < PRESS.aim && aimPress(robot, point)) act.target.copy(point);
      robot.position.lerp(act.target, 1 - Math.exp(-5 * dt));
      robot.lift = Math.min(1, act.time / PRESS.windup) * 0.5;
      circle.visible = true;
      circle.scale.setScalar(PRESS.radius / LEAP.radius);
      circle.position.copy(act.target).setY(0.05);
      if (act.time < PRESS.windup) return;
      act.from.copy(robot.position);
      next('strike');
    } else if (act.phase === 'strike') {
      const t = Math.min(1, act.time / PRESS.fall);
      robot.position.lerpVectors(act.from, act.target, t);
      robot.lift = 0.5 + (depth - 0.5) * t * t;
      if (t < 1) return;
      circle.visible = false;
      land(robot, PRESS.radius, PRESS.height);
      next('rest');
    } else if (act.phase === 'rest') {
      if (act.time >= PRESS.rest || robot.shells.ship.health <= 0) next('rise');
    } else {
      const t = Math.min(1, act.time / PRESS.rise);
      robot.lift = depth * (1 - t * t * (3 - 2 * t));
      if (t < 1) return;
      robot.lift = 0;
      robot.isAirborne = false;
      finish(robot, 0);
    }
  }

  function spiral(robot, next) {
    const { act } = robot;
    if (robot.shells.ship.health <= 0) finish(robot, 0);
    else if (act.phase === 'windup') {
      showCharge(robot.forms.ship.hatch, '#4fa0ff', act.time / SPIRAL.windup, 3.5);
      if (act.time >= SPIRAL.windup) next('strike');
    } else if (act.phase === 'strike') {
      robot.wantedYaw = act.yaw + act.time * SPIRAL.speed;
      while (act.shots * SPIRAL.interval < Math.min(act.time, SPIRAL.time)) {
        const angle = act.yaw + act.shots * SPIRAL.interval * SPIRAL.speed;
        act.shots++;
        const reach = Math.max(distanceTo(robot), 3);
        robot.root.updateMatrixWorld(true);
        for (const side of [1, -1]) {
          point.set(Math.sin(angle) * reach * side, player.position.y, Math.cos(angle) * reach * side);
          fireFrom(robot.forms.ship.hatch, SPIRAL_GUN, point.setX(point.x + robot.position.x).setZ(point.z + robot.position.z));
        }
      }
      if (act.time >= SPIRAL.time) next('rest');
    } else if (act.time >= SPIRAL.rest) finish(robot, 0);
  }

  // Кольцо плазмы от приземлившегося паука. Между зарядами можно пройти, а щит их отбивает
  function burst(robot) {
    robot.root.updateMatrixWorld(true);
    const turn = Math.random() * Math.PI;
    for (let i = 0; i < POUNCE_BOLTS; i++) {
      const angle = turn + i / POUNCE_BOLTS * Math.PI * 2;
      const reach = 12;
      fireFrom(robot.forms.spider.body, POUNCE_GUN, point.set(robot.position.x + Math.sin(angle) * reach, 0, robot.position.z + Math.cos(angle) * reach));
    }
    sound.cannon(robot.position);
  }

  function hitWithSlash(robot) {
    const dx = player.position.x - robot.position.x;
    const dz = player.position.z - robot.position.z;
    const turn = Math.atan2(dx, dz) - robot.yaw;
    const { size, damage } = robot.kind.sword;
    const isAhead = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) < SLASH.angle;
    if (isAhead && Math.hypot(dx, dz) < SLASH.reach * size && player.position.y < SLASH.height * size) player.damage(getDifficulty()[damage]);
    if (!robot.kind.isBoss) return;
    smash(robot.position.x + Math.sin(robot.yaw) * 2.4, robot.position.z + Math.cos(robot.yaw) * 2.4, 1.6, robot.position);
  }

  function hitWithSmash(robot) {
    const { yaw } = robot.act;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const dx = player.position.x - robot.position.x;
    const dz = player.position.z - robot.position.z;
    const along = dx * sin + dz * cos;
    const aside = Math.abs(dx * cos - dz * sin);
    if (along > 0 && along < SMASH.range + 0.8 && aside < SMASH.width + 0.3 && player.position.y < SMASH.height) {
      player.damage(getDifficulty().slam);
    }
    for (let step = 2; step <= SMASH.range; step += 1.5) {
      const place = new THREE.Vector3(robot.position.x + sin * step, 0.1, robot.position.z + cos * step);
      effects.sparks(place, UP, 9);
      smash(place.x, place.z, SMASH.width, place);
    }
    sound.strike();
    sound.explosion(robot.position);
  }

  function updateAct(robot, dt) {
    const { act } = robot;
    act.time += dt;
    const next = (phase) => Object.assign(act, { phase, time: 0 });
    const face = () => {
      robot.wantedYaw = Math.atan2(player.position.x - robot.position.x, player.position.z - robot.position.z);
    };
    danger.opacity = 0.4 + Math.sin(act.time * 30) * 0.15;

    if (act.name === 'slash') {
      if (act.phase === 'windup') {
        face();
        if (act.time >= SLASH.windup) next('strike');
      } else if (act.phase === 'strike') {
        if (act.time < SLASH.strike) return;
        hitWithSlash(robot);
        next('rest');
      } else if (act.time >= SLASH.rest) finish(robot, 0.15);
    } else if (act.name === 'smash') {
      if (act.phase === 'windup') {
        // Первую треть замаха ещё целится, потом направление не меняется
        if (act.time < SMASH.windup * 0.35) {
          face();
          act.yaw = robot.wantedYaw;
        }
        lane.visible = true;
        lane.position.set(robot.position.x, 0.05, robot.position.z);
        lane.rotation.y = act.yaw;
        if (act.time >= SMASH.windup) next('strike');
      } else if (act.phase === 'strike') {
        if (act.time < SMASH.strike) return;
        lane.visible = false;
        hitWithSmash(robot);
        next('rest');
      } else if (act.time >= SMASH.rest) finish(robot, 0.2);
    } else if (act.name === 'leap') {
      if (act.phase === 'windup') {
        circle.visible = true;
        circle.position.copy(act.target).setY(0.05);
        if (act.time >= LEAP.windup) {
          act.from.copy(robot.position);
          next('flight');
        }
      } else if (act.phase === 'flight') {
        const progress = Math.min(1, act.time / LEAP.flight);
        robot.isAirborne = progress < 1;
        robot.position.lerpVectors(act.from, act.target, progress);
        robot.lift = Math.sin(progress * Math.PI) * LEAP.lift;
        if (progress < 1) return;
        circle.visible = false;
        robot.lift = 0;
        land(robot);
        if (robot.form === 'spider') burst(robot);
        next('rest');
      } else if (act.time >= LEAP.rest || (robot.form === 'spider' && robot.shells.spider.health <= 0)) finish(robot, 0.3);
    } else if (act.name === 'press') {
      press(robot, next, dt);
    } else if (act.name === 'spiral') {
      spiral(robot, next);
    } else if (act.name === 'wall') {
      jumpOffWall(robot, next);
    } else if (act.name === 'fall') {
      growLegs(robot);
    } else if (act.name === 'collapse') {
      erupt(robot, next);
    } else if (act.name === 'storm') {
      blaze(robot, next, STORM, dt);
    } else if (act.name === 'change') {
      change(robot, dt);
    } else {
      const { beam, track } = robot.kind.sword;
      blaze(robot, next, { ...BLAZE, time: beam, track }, dt);
    }
  }

  // Копит заряд, потом взрывается. Игрока волна не ранит, но прятаться больше не за чем
  function erupt(robot, next) {
    const { act } = robot;
    robot.swordMuzzle.getWorldPosition(point);
    if (act.phase === 'windup') {
      const heat = THREE.MathUtils.clamp(1 - (COLLAPSE_TIME - act.time) / ERUPTION.charge, 0, 1);
      if (heat > 0) effects.glow(point, HOT_BLADE_COLOR, 60 * heat, 14);
      if (act.time < COLLAPSE_TIME) return;
      for (const height of [0.8, 2.5]) {
        point.copy(robot.position).setY(height);
        effects.flash(point, true);
        effects.sparks(point, UP, 60);
      }
      effects.glow(point, '#ffd9a0', 400, 40);
      sound.explosion(robot.position);
      sound.explosion(player.position);
      sound.strike();
      circle.visible = true;
      circle.position.copy(robot.position).setY(0.06);
      next('wave');
      return;
    }
    const radius = act.time * ERUPTION.speed;
    circle.scale.setScalar(Math.max(radius / LEAP.radius, 0.1));
    effects.glow(point.copy(robot.position).setY(2), '#ff8a3a', 300 * Math.max(0, 1 - act.time * 1.4), 40);
    const burn = Math.min(1, act.time / ERUPTION.burn);
    ball.visible = burn < 1;
    ball.position.copy(robot.position).setY(1);
    ball.scale.setScalar(ERUPTION.ball * (1 - (1 - burn) ** 3) + 0.1);
    fire.opacity = 0.6 * (1 - burn) ** 1.5;
    blastArena(robot.position, radius);
    if (radius >= ERUPTION.radius) finish(robot, 0.2);
  }

  function jumpOffWall(robot, next) {
    const { act } = robot;
    if (act.phase === 'windup') {
      if (act.time < WALL.windup) return;
      robot.isAirborne = true;
      robot.wantedYaw = Math.atan2(act.wall.x - robot.position.x, act.wall.z - robot.position.z);
      sound.swordSwing(robot.position);
      next('toWall');
    } else if (act.phase === 'toWall') {
      const t = Math.min(1, act.time / WALL.fly);
      robot.position.lerpVectors(act.from, act.wall, t).y = 0;
      robot.lift = WALL.height * t + Math.sin(t * Math.PI) * 1.2;
      if (t < 1) return;
      sound.clank(robot.position);
      sound.strike();
      effects.sparks(point.copy(act.wall), UP, 20);
      act.from.copy(robot.position);
      aimLanding(robot);
      next('cling');
    } else if (act.phase === 'cling') {
      // Висит на стене лицом к игроку, на полу виден круг
      robot.wantedYaw = Math.atan2(player.position.x - robot.position.x, player.position.z - robot.position.z);
      robot.tilt += (0.7 - robot.tilt) * 0.2;
      circle.visible = true;
      circle.position.copy(act.target).setY(0.05);
      if (act.time >= WALL.cling) next('flight');
    } else if (act.phase === 'flight') {
      const t = Math.min(1, act.time / WALL.flight);
      robot.position.lerpVectors(act.from, act.target, t);
      robot.lift = WALL.height * (1 - t * t);
      robot.tilt = 0.7 * (1 - t);
      if (t < 1) return;
      robot.lift = robot.tilt = 0;
      robot.isAirborne = false;
      circle.visible = false;
      land(robot);
      next('rest');
    } else if (act.time >= LEAP.rest) finish(robot, 0.3);
  }

  // Тарелка подбита: ноги отваливаются, вместо них раскладываются четыре паучьи, а из плеч — гранатомёт и пулемёт
  function startFall(robot) {
    start(robot, 'fall');
    robot.isAirborne = true;
    robot.bossPhase = 2;
    // Броня, что осталась на ногах, пропадает вместе с ними. Её прочность переходит нагруднику
    for (const guard of robot.guards) {
      robot.chest.health += Math.max(guard.health, 0);
      guard.health = 0;
    }
    openNextArmor(robot);
    scatter(robot.joints.legL);
    scatter(robot.joints.legR);
    sound.transform(robot.position);
    sound.explosion(robot.position);
  }

  function growLegs(robot) {
    const { act, newLegs, launchers } = robot;
    const size = THREE.MathUtils.clamp((act.time - FALL_LEGS) / (FALL_TIME - FALL_LEGS), 0.01, 1);
    if (act.time >= FALL_LEGS && !newLegs.parent) {
      robot.body.add(newLegs);
      robot.joints.torso.add(launchers.group);
    }
    newLegs.scale.setScalar(LEG_SCALE * size);
    launchers.group.scale.setScalar(size);
    if (act.time < FALL_TIME) return;
    robot.isAirborne = false;
    robot.haste = SPIDER_HASTE;
    sound.bossAlert(robot.position);
    finish(robot, 0.2);
  }

  // Паук подбит: новые ноги тоже ломаются, и встать босс уже не может
  function startCollapse(robot) {
    start(robot, 'collapse');
    robot.isAirborne = true;
    robot.bossPhase = 3;
    scatter(robot.newLegs);
    lieDown(robot);
    sound.explosion(robot.position);
    sound.bossAlert(robot.position);
  }

  // Гранатомёт и пулемёт на плечах стреляют и на бегу, и во время удара мечом, каждый в своём темпе
  function fireLaunchers(robot, dt) {
    const { grenade, gun } = robot.launchers;
    const canFire = robot.sees && robot.seenTime >= getDifficulty().reaction;
    const haste = robot.arms.some((arm) => arm.health > 0) ? 1 : ARMLESS_HASTE;
    robot.root.updateMatrixWorld(true);

    grenade.timer -= dt;
    if (prepare(grenade, [grenade.muzzle], '#ff3518', 2, canFire, grenade.timer, dt)) {
      grenade.timer = GRENADE_PAUSE / haste;
      throwBomb(grenade.muzzle.getWorldPosition(new THREE.Vector3()));
    }

    point.copy(player.position).y += player.getEyeHeight() * 0.75;
    gun.node.lookAt(point);
    // Вниз почти не наклоняется, иначе стволы ушли бы в грудь
    gun.node.rotation.x = THREE.MathUtils.clamp(gun.node.rotation.x, -0.9, 0.2);
    gun.node.rotation.y = THREE.MathUtils.clamp(gun.node.rotation.y, -1.1, 1.1);
    gun.node.rotation.z = 0;
    gun.timer -= dt;
    if (gun.burst > 0) {
      if (gun.timer > 0 || !canFire) return;
    } else {
      if (!prepare(gun, [gun.muzzle], '#ffd257', 2, canFire, gun.timer, dt)) return;
      gun.burst = SHOULDER_GUN.burst;
    }
    fireFrom(gun.muzzle, SHOULDER_GUN);
    gun.recoil = 1;
    gun.burst--;
    gun.timer = Math.max(gun.timer, -dt) + (gun.burst > 0 ? SHOULDER_GUN.interval : SHOULDER_GUN.pause / haste);
  }

  // Во что пора превратиться: зависит от того, что игрок уже сбил
  function chooseForm({ form, bossPhase, outerParts, chest, shells }) {
    if (form !== 'human') return shells[form].health <= 0 ? 'human' : null;
    if (bossPhase === 1) return outerParts.filter((part) => part.health <= 0).length >= BROKEN_TO_FLY ? 'ship' : null;
    return bossPhase === 2 && chest.health <= 0 ? 'spider' : null;
  }

  function startChange(robot, to) {
    const act = start(robot, 'change');
    act.to = to;
    act.isChanged = false;
    act.from.copy(robot.position);
    act.target.copy(robot.position);
    // Тарелка садится туда, где есть место и нет игрока
    const isGood = ({ x, z }) => navigation().isFree(x, z) && Math.hypot(x - player.position.x, z - player.position.z) > 3.5;
    for (let i = 0; i < 20 && robot.kind.flight && !isGood(act.target); i++) {
      navigation().randomPoint(act.target, robot.position.x, robot.position.z, 8);
    }
    robot.isAirborne = true; // ведём его сами
    sound.transform(robot.position);
  }

  // Сжимается, вращаясь, и раскладывается в другую машину
  function change(robot, dt) {
    const { act } = robot;
    const half = CHANGE_TIME / 2;
    if (!act.isChanged && act.time >= half) {
      act.isChanged = true;
      setForm(robot, act.to);
      point.copy(robot.position).setY(1.8);
      effects.sparks(point, UP, 50);
      effects.flash(point, true);
    }
    const size = THREE.MathUtils.clamp(Math.abs(act.time - half) / half, 0, 1); // 1 — разложен, 0 — сжат
    robot.scale = FOLDED + (1 - FOLDED) * size;
    robot.yaw += 14 * (1 - size) * dt;
    robot.position.lerpVectors(act.from, act.target, Math.min(1, act.time / CHANGE_TIME));
    robot.lift = robot.kind.flight ? (size - 1) * (robot.kind.flight - 1.8) : 0;
    if (act.time < CHANGE_TIME) return;
    robot.scale = 1;
    robot.lift = 0;
    robot.isAirborne = false;
    finish(robot, 0.5);
    robot.formTimers = { press: 3.5, spiral: 7, pounce: 2 };
    if (robot.form !== 'human') return;
    if (robot.bossPhase === 1) startFall(robot);
    else startCollapse(robot);
  }

  function fireCannon(robot, dt) {
    const { cannon } = robot;
    cannon.timer -= dt;
    if (cannon.part.health <= 0) return;
    const canFire = robot.sees && robot.seenTime >= getDifficulty().reaction;
    if (cannon.burst > 0 ? cannon.timer > 0 || !canFire : !prepare(cannon, [cannon.muzzle], '#4fa0ff', 2, canFire, cannon.timer, dt)) return;
    if (cannon.burst <= 0) cannon.burst = CANNON.burst;
    robot.root.updateMatrixWorld(true);
    fireFrom(cannon.muzzle, CANNON);
    cannon.burst--;
    cannon.timer = cannon.burst > 0 ? CANNON.interval : CANNON.pause;
  }

  return {
    hideMarks,

    // Поворачивает голову вслед за игроком
    look(robot, dt) {
      const turn = Math.atan2(player.position.x - robot.position.x, player.position.z - robot.position.z) - robot.yaw;
      const wanted = THREE.MathUtils.clamp(Math.atan2(Math.sin(turn), Math.cos(turn)), -1.1, 1.1);
      robot.headYaw += (wanted - robot.headYaw) * (1 - Math.exp(-4 * dt));
    },

    // Встаёт с трона и спрыгивает в зал. landing — куда
    wake(robot, landing, dt) {
      const before = robot.wakeTime;
      robot.wakeTime += dt;
      if (before === 0) {
        sound.overlordWake();
        robot.act = { name: 'leap', phase: 'windup', time: 0, target: new THREE.Vector3(landing.x, 0, landing.z), from: robot.position.clone() };
        robot.fromLift = robot.lift;
      }
      const progress = (robot.wakeTime - WAKE_TIME) / JUMP_DOWN_TIME;
      robot.isAirborne = true;
      if (progress < 0) return;
      robot.act.phase = 'flight';
      const t = Math.min(1, progress);
      robot.position.lerpVectors(robot.act.from, robot.act.target, t);
      robot.lift = robot.fromLift * (1 - t) + Math.sin(t * Math.PI) * 2.5;
      circle.visible = true;
      circle.position.copy(robot.act.target).setY(0.05);
      if (t < 1) return;
      robot.lift = 0;
      robot.isAirborne = false;
      robot.stage = 'fight';
      land(robot);
      finish(robot, 0.8);
    },

    update(robot, dt) {
      robot.seenTime = robot.state === 'fight' ? robot.seenTime + dt : 0;
      const isBusy = ['change', 'fall', 'collapse'].includes(robot.act?.name);
      if (robot.bossPhase > 1 && robot.form === 'human' && !isBusy) fireLaunchers(robot, dt);
      // Меч отстрелили посреди удара
      if (robot.bossPhase === 3 && !isBusy && robot.swordArm.health <= 0) robot.act = null;
      if (robot.act) {
        if (['slash', 'smash'].includes(robot.act.name) && robot.act.phase === 'windup') {
          effects.glow(robot.swordMuzzle.getWorldPosition(point), '#ffb52e', 7 * Math.min(1, robot.act.time * 2.5) * robot.kind.sword.size, 6);
        }
        updateAct(robot, dt);
        return;
      }
      const form = robot.forms && chooseForm(robot);
      if (form) {
        startChange(robot, form);
        return;
      }
      if (robot.form !== 'human') {
        if (!chooseFormAct(robot, dt)) controlForm(robot, dt);
        return;
      }
      if (robot.bossPhase === 3) {
        robot.wantedYaw = Math.atan2(player.position.x - robot.position.x, player.position.z - robot.position.z);
        if (robot.swordArm.health <= 0 || !robot.sees) return;
        const act = start(robot, 'storm');
        aimAside(robot, act);
        sound.swordBlaze(robot.position);
        return;
      }
      const distance = distanceTo(robot);
      if (robot.state === 'fight') approach(robot, 3.6 * robot.kind.sword.size);
      else search(robot);
      if (robot.cannon && distance > 5) fireCannon(robot, dt);
      chooseAct(robot, distance, dt);
    },

  };
}

// ---------- Движения модели ----------

// Во что должна прийти поза сейчас и как быстро
function choosePose(robot) {
  if (robot.stage === 'sit') return [POSES.sit, 6];
  if (robot.stage === 'wake' && robot.wakeTime < WAKE_TIME) return robot.wakeTime < 1 ? [STAND, 4] : [POSES.crouch, 9];
  const { act } = robot;
  if (robot.bossPhase === 3) {
    if (act?.name === 'collapse') return [act.phase === 'windup' && act.time < 0.9 ? POSES.fallen : POSES.down, 6];
    return act && act.phase !== 'rest' ? [POSES.aim, 9] : [POSES.down, 6];
  }
  if (!act) return [STAND, 9];
  if (act.name === 'change') return [POSES.crouch, 8];
  if (act.name === 'fall') return act.time < FALL_LEGS ? [POSES.fallen, 7] : [STAND, 4];
  if (act.name === 'wall') return [act.phase === 'toWall' || act.phase === 'flight' ? POSES.air : POSES.crouch, 12];
  if (act.name === 'blaze') {
    if (act.phase === 'rest') return [STAND, 7];
    return act.phase === 'windup' && act.time < BLAZE.brace ? [POSES.brace, 8] : [POSES.aim, 13];
  }
  if (act.name === 'leap') {
    if (act.phase === 'flight') return [POSES.air, 10];
    return [POSES.crouch, act.phase === 'windup' ? 10 : 22];
  }
  const [back, end] = act.name === 'smash' ? [POSES.smashBack, POSES.smashEnd] : [POSES.slashBack, POSES.slashEnd];
  if (act.phase === 'windup') return [back, 9];
  if (act.phase === 'strike') return [end, 24];
  return act.time < 0.3 ? [end, 20] : [STAND, 7];
}

export function animateOverlord(robot, moved, dt) {
  if (robot.form !== 'human') {
    animateForm(robot, moved, dt);
    return;
  }
  robot.step += moved * 0.75 / robot.root.scale.y;
  robot.time += dt;
  const { joints, pose } = robot;
  const [wanted, speed] = choosePose(robot);
  const blend = 1 - Math.exp(-speed * dt);
  for (const key in pose) pose[key] += (wanted[key] - pose[key]) * blend;

  const isStill = Boolean(robot.act); // бьёт всегда стоя
  const swing = isStill ? 0 : Math.sin(robot.step) * 0.7 * robot.stride;
  const lift = (phase) => Math.max(0, Math.sin(robot.step + phase)) * 0.8 * (isStill ? 0 : robot.stride);
  const breath = Math.sin(robot.time * 1.6) * 0.02;
  joints.legL.rotation.x = pose.hipL + swing;
  joints.legR.rotation.x = pose.hipR - swing;
  joints.kneeL.rotation.x = pose.kneeL + lift(Math.PI);
  joints.kneeR.rotation.x = pose.kneeR + lift(0);
  if (robot.bossPhase === 2) {
    const drop = pose.drop * (robot.act?.name === 'fall' ? 1 : 0.6);
    robot.body.position.y = SPIDER_HIP - drop + Math.sin(robot.step * 2) * 0.05 * robot.stride;
    animateLegs(robot);
  } else if (robot.bossPhase === 3) {
    robot.body.position.y += (DOWN_HIP - robot.body.position.y) * (1 - Math.exp(-6 * dt));
  } else {
    robot.body.position.y = HIP - pose.drop * LEGS - Math.abs(swing) * 0.16;
  }
  joints.torso.rotation.set(pose.torsoX + breath + (robot.act ? 0 : robot.stride * 0.22), pose.torsoY - swing * 0.15, 0);
  joints.armR.rotation.set(pose.armRX - swing * 0.4, 0, pose.armRZ);
  joints.elbowR.rotation.x = pose.elbowR;
  joints.hand.rotation.x = pose.wrist;
  joints.armL.rotation.set(pose.armLX + swing * 0.6, 0, pose.armLZ);
  joints.elbowL.rotation.x = pose.elbowL + (robot.stage === 'sit' ? Math.max(0, Math.sin(robot.time * 5)) * 0.06 : 0);
  joints.head.rotation.set(robot.stage === 'sit' ? 0.22 : 0.05, robot.headYaw - pose.torsoY, 0);

  // Меч разгорается перед каждым ударом
  const { name, phase } = robot.act ?? {};
  const isBeam = ['blaze', 'storm'].includes(name) && phase !== 'rest';
  const isHot = isBeam || (name === 'collapse' && (phase === 'wave' || robot.act.time > COLLAPSE_TIME - ERUPTION.charge)) || (['slash', 'smash'].includes(name) && phase !== 'rest');
  if (isBeam && phase === 'strike') joints.torso.rotation.x += Math.sin(robot.time * 70) * 0.012; // отдача луча
  heat.set(isHot ? HOT_BLADE_COLOR : BLADE_COLOR);
  robot.bladeMaterial.color.lerp(heat, 1 - Math.exp(-7 * dt));
  robot.edges.scale.y = isHot ? 1.25 + Math.sin(robot.time * 40) * 0.12 : 1;

  if (robot.launchers && robot.bossPhase > 1) animateShoulderGun(robot.launchers.gun, dt);
  const pulse = robot.isFurious ? 15 : 6;
  robot.core.node.scale.setScalar(1.05 + Math.sin(robot.time * pulse) * 0.12);
}

// Паучьи ноги ходят парами крест-накрест и стоят на полу, как бы ни наклонялся корпус
function animateLegs({ newLegs, body, step, stride }) {
  newLegs.position.y = -body.position.y;
  newLegs.children.forEach((leg, i) => {
    const phase = step * 1.6 + (i % 2) * Math.PI;
    leg.rotation.y = leg.userData.angle + Math.sin(phase) * 0.35 * stride;
    leg.rotation.x = -Math.max(0, Math.cos(phase)) * 0.35 * stride;
  });
}

// Чужой облик двигают те же функции, что и настоящих боссов
function animateForm(robot, moved, dt) {
  const form = robot.forms[robot.form];
  for (const key of ['lunge', 'jolt', 'stride', 'charge', 'ready']) form[key] = robot[key];
  (robot.form === 'ship' ? animateShip : animateBoss)(form, moved, dt);
  robot.lunge = form.lunge;
}

// Стволы плечевого пулемёта раскручиваются перед очередью
function animateShoulderGun(gun, dt) {
  const wanted = gun.burst > 0 || gun.charge > 0 ? 30 : 3;
  gun.spin += (wanted - gun.spin) * (1 - Math.exp(-6 * dt));
  gun.recoil *= Math.exp(-14 * dt);
  gun.barrels.rotation.z += gun.spin * dt;
  gun.barrels.position.z = 0.75 - gun.recoil * 0.1;
}

const heat = new THREE.Color();

// ---------- Модель ----------

// Облики сделаны из моделей настоящих боссов, но в серебре. Остальное они берут у самого робота: их связывает robots.js
function createForms(robot, parts) {
  const own = { ...parts, blue: parts.silver };
  robot.forms = { human: robot };
  for (const [name, build] of [['ship', buildMothership], ['spider', buildBoss]]) {
    const form = { step: 0, ...build(own) };
    form.eyeMaterial.color.set('#ff3518');
    // Детали отпадают, как у настоящих боссов. Нагрудник паука можно сбить сразу, поэтому он тоже красный
    form.breakables = [...form.outerParts, form.chest].filter(Boolean);
    for (const part of form.breakables) part.health = SHELL_HEALTH * SHELL_PARTS / form.breakables.length;
    form.chest?.node.traverse((object) => { if (object.isMesh) object.material = parts.red; });
    robot.forms[name] = form;
  }
  return robot;
}

const HIP = 3.1;
const LEGS = 1.3; // во столько раз вытянуты ноги: настолько же глубже он приседает

// Робот-великан высотой около 6 м, смотрит вдоль +z, меч в правой руке (-x).
// Красным сделано только то, что можно сбить прямо сейчас
export function buildOverlord(parts) {
  const robot = buildBody(parts, PART_HEALTH, CHEST_HEALTH, true);
  const newLegs = new THREE.Group();
  buildSpiderLegs(parts, newLegs, parts.silver, parts.steel);
  // Руки можно отстрелить в третьей стадии. Наплечники и пушка на них — отдельные детали
  const arms = [robot.joints.armL, robot.joints.armR].map((node) => {
    const arm = { node, health: ARM_HEALTH };
    node.traverse((object) => { if (object.isMesh) object.userData.part ??= arm; });
    return arm;
  });
  return createForms(Object.assign(robot, {
    newLegs, launchers: buildLaunchers(parts), arms, swordArm: arms[1], guards: robot.outerParts.slice(0, 2),
    shells: { ship: { health: SHELL_HEALTH }, spider: { health: SHELL_HEALTH } }, bossPhase: 1,
  }), parts);
}

// Гранатомёт на правом плече и пулемёт на левом: появляются во второй стадии
function buildLaunchers(parts) {
  const { oval, shell, tube } = createTools();
  const group = new THREE.Group();
  const [launcher, node] = [-1, 1].map((side) => {
    const base = pivot(side * 0.95, 1.95, -0.1, group);
    oval(0.56, 0.52, 0.95, 0, 0, -0.1, parts.black, base);
    shell(0.56, 0.75, 0.12, 0.16, 0, 0.22, -0.1, parts.silver, base, -Math.PI / 2);
    return base;
  });
  launcher.rotation.x = -0.35;
  node.position.y += 0.18;
  node.rotation.order = 'YXZ';
  for (const x of [-0.13, 0.13]) {
    tube(0.125, 0.75, x, 0, 0.55, parts.steel, launcher, Math.PI / 2);
    oval(0.18, 0.18, 0.08, x, 0, 0.92, parts.furyCore, launcher);
  }

  const barrels = buildBarrels(parts, node, 0.75);
  barrels.scale.set(2.4, 2.4, 2);
  oval(0.34, 0.42, 0.46, 0.33, -0.12, -0.1, parts.steel, node); // барабан с лентой
  return {
    group,
    grenade: { muzzle: pivot(0, 0, 1.05, launcher), timer: 1.5, charge: 0 },
    gun: { node, barrels, muzzle: pivot(0, 0, 1.35, node), timer: 2.5, charge: 0, burst: 0, spin: 0, recoil: 0 },
  };
}

export function buildKnight(parts) {
  const robot = buildBody(parts, KNIGHT_PART_HEALTH, KNIGHT_CHEST_HEALTH, false);
  robot.root.scale.setScalar(KNIGHT_SIZE);
  return Object.assign(robot, { stage: 'fight', pose: { ...STAND } });
}

function buildBody(parts, partHealth, chestHealth, hasCannon) {
  const { black, red, steel, silver, violet, copper } = parts;
  const { oval, shell, limb, box, horn, spike, tube, cable, rod } = createTools();
  const eyeMaterial = createEyeMaterial();
  const root = new THREE.Group();
  const body = pivot(0, HIP, 0, root); // таз
  const outerParts = [];
  const plate = (node) => {
    const part = createBreakable(node, partHealth);
    outerParts.push(part);
    return part;
  };

  oval(1, 0.6, 0.75, 0, 0.05, 0, black, body);
  shell(0.5, 0.8, 0.14, 0.14, 0, -0.14, 0.4, silver, body);

  const [legL, legR] = [1, -1].map((side) => {
    const leg = pivot(side * 0.42, 0, 0, body);
    oval(0.62, 0.62, 0.66, 0, 0, 0, steel, leg);
    for (const x of [-0.14, 0.14]) tube(0.045, 0.9, x, -0.55, -0.28, copper, leg);                   // поршни
    limb(0.85, 0.25, 0.3, 0.19, 0, -0.55, 0, black, leg);
    shell(0.52, 0.85, 0.16, 0.16, side * 0.05, -0.5, 0.27, silver, leg, 0, side * 0.3);
    const knee = pivot(0, -1.1, 0, leg);
    oval(0.44, 0.48, 0.5, 0, 0, 0, steel, knee);
    cable([[side * 0.16, 0.2, -0.2], [side * 0.3, -0.1, -0.34], [side * 0.22, -0.5, -0.28]], 0.04, black, knee);
    limb(0.85, 0.18, 0.25, 0.14, 0, -0.56, -0.02, steel, knee, 0.05);
    shell(0.34, 0.8, 0.12, 0.1, 0, -0.55, -0.24, black, knee, 0, Math.PI);
    oval(0.46, 0.3, 0.8, 0, -1.12, 0.06, black, knee);
    for (const x of [-0.18, 0, 0.18]) horn([[x, -1.12, 0.3], [x * 1.4, -1.06, 0.62], [x * 1.6, -1.26, 0.95]], 0.11, steel, knee); // когти
    horn([[0, -1.12, -0.24], [0, -1.12, -0.44], [0, -1.26, -0.56]], 0.09, steel, knee);
    const guard = pivot(0, 0, 0, knee);
    shell(0.56, 0.95, 0.16, 0.17, 0, -0.55, 0.27, red, guard);
    oval(0.42, 0.34, 0.2, 0, -0.04, 0.27, red, guard);
    plate(guard);
    return { leg, knee };
  });

  const torso = pivot(0, 0.3, 0, body);
  for (let i = 0; i < 5; i++) oval(0.5 + i * 0.05, 0.17, 0.46, 0, -0.02 + i * 0.12, -0.04, i % 2 ? black : steel, torso); // пояс
  oval(1.75, 1.25, 1, 0, 1, 0, black, torso);                                                        // грудная клетка
  shell(1.4, 1.15, 0.2, 0.3, 0, 1.05, -0.45, steel, torso, 0, Math.PI);
  limb(0.4, 0.2, 0.2, 0.28, 0, 1.6, 0.05, steel, torso, 0.15);                                       // шея
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const y = 0.74 - i * 0.13;
      horn([[side * 0.2, y + 0.1, -0.44], [side * (0.72 - i * 0.07), y, -0.05], [side * (0.55 - i * 0.05), y - 0.03, 0.4], [side * 0.14, y, 0.5]], 0.06, steel, torso, 0.4); // рёбра
    }
    cable([[side * 0.3, 0.1, 0.2], [side * 0.5, 0.25, 0.26], [side * 0.6, 0.55, 0.3]], 0.045, black, torso);
    cable([[side * 0.3, 0.1, -0.24], [side * 0.56, 0.3, -0.36], [side * 0.5, 0.66, -0.5]], 0.05, black, torso);
    cable([[side * 0.2, 1.4, -0.56], [side * 0.3, 1.72, -0.42], [side * 0.14, 1.8, -0.1]], 0.04, black, torso);
    limb(1.1, 0.12, 0.17, 0.1, side * 0.5, 1.2, -0.66, silver, torso, -0.12, 0, -side * 0.2);        // сопла за спиной
    oval(0.2, 0.16, 0.2, side * 0.61, 1.82, -0.74, violet, torso);
    rod([side * 0.12, 1.66, 0.3], [side * 1.15, 1.5, 0.12], 0.08, steel, torso);                  // ключицы
    rod([side * 0.15, 1.78, -0.1], [side * 1.3, 1.62, -0.12], 0.055, copper, torso);
    rod([side * 0.18, 0.1, 0.3], [side * 0.36, 0.62, 0.36], 0.07, copper, torso);                 // поршни пресса
    oval(0.8, 0.36, 0.85, side * 0.56, 1.46, 0, silver, torso, 0, 0, -side * 0.3);
  }

  // Ядро под нагрудником: единственное слабое место
  const coreNode = pivot(0, 1, 0.46, torso);
  oval(0.56, 0.56, 0.24, 0, 0, 0, parts.core, coreNode);
  const core = createBreakable(coreNode, 0);
  markHead(coreNode);
  const chestNode = pivot(0, 1, 0, torso);
  for (const side of [-1, 1]) shell(0.95, 1.05, 0.2, 0.26, side * 0.36, 0.02, 0.62, silver, chestNode, -0.05, side * 0.38);
  shell(0.3, 1.15, 0.2, 0.18, 0, -0.03, 0.76, black, chestNode);
  for (const side of [-1, 1]) for (let i = 0; i < 4; i++) {
    horn([[side * 0.12, 0.34 - i * 0.2, 0.76], [side * 0.45, 0.36 - i * 0.2, 0.68], [side * 0.78, 0.44 - i * 0.2, 0.36]], 0.05, black, chestNode, 0.6); // рёбра поверх нагрудника
  }
  const chest = createBreakable(chestNode, chestHealth);

  // Череп в стальном воротнике
  const head = pivot(0, 1.62, 0.1, torso);
  buildSkull(parts, head, eyeMaterial, 0.58, 0.68, 0.04, silver);
  shell(0.6, 0.6, 0.1, 0.22, 0, 0.28, -0.22, black, head, 0.1, Math.PI);

  const [armL, armR] = [1, -1].map((side) => {
    const arm = pivot(side * 1.22, 1.3, 0, torso);
    oval(0.56, 0.58, 0.6, 0, 0, 0, steel, arm);
    for (const z of [-0.2, 0.2]) tube(0.04, 0.7, side * 0.14, -0.5, z, copper, arm);
    limb(0.7, 0.2, 0.25, 0.17, 0, -0.42, 0, black, arm);
    const pad = pivot(0, 0, 0, arm);
    oval(0.98, 0.5, 1, side * 0.12, 0.2, 0, red, pad, 0, 0, -side * 0.4);
    shell(0.8, 0.6, 0.12, 0.2, side * 0.36, -0.12, 0, red, pad, 0.25, side * Math.PI / 2);
    plate(pad);
    const elbow = pivot(0, -0.9, 0, arm);
    oval(0.42, 0.44, 0.44, 0, 0, 0, black, elbow);
    cable([[0, 0.24, -0.16], [side * 0.1, 0, -0.3], [0, -0.4, -0.24]], 0.04, black, elbow);
    limb(0.75, 0.17, 0.26, 0.16, 0, -0.42, 0, steel, elbow);
    for (let i = 0; i < 3; i++) tube(0.245 - i * 0.02, 0.05, 0, -0.4 - i * 0.12, 0, black, elbow);
    shell(0.46, 0.62, 0.12, 0.13, 0, -0.35, -0.2, silver, elbow, 0, Math.PI);
    oval(0.32, 0.36, 0.36, 0, -0.95, 0, black, elbow);
    for (const z of [-0.11, 0, 0.11]) horn([[side * 0.1, -1, z], [side * 0.13, -1.2, z * 1.1], [-side * 0.04, -1.3, z]], 0.06, steel, elbow); // пальцы
    return { arm, elbow };
  });

  // Пушка вдоль левого предплечья
  let cannon = null;
  if (hasCannon) {
    const node = pivot(0.38, -0.45, 0.05, armL.elbow);
    oval(0.42, 1.25, 0.5, 0, -0.05, 0, red, node);
    tube(0.15, 0.5, 0, -0.78, 0, black, node);
    for (let i = 0; i < 3; i++) tube(0.18, 0.05, 0, -0.66 - i * 0.12, 0, steel, node);
    oval(0.2, 0.12, 0.2, 0, -1.04, 0, parts.bolts.plasma, node);
    cannon = { part: plate(node), muzzle: pivot(0, -1.2, 0, node), timer: 2, burst: 0 };
  }

  // Меч: клинок вытянут вдоль +z кисти
  const hand = pivot(0, -0.98, 0, armR.elbow);
  const bladeMaterial = new THREE.MeshBasicMaterial({ color: BLADE_COLOR, toneMapped: false });
  tube(0.075, 0.9, 0, 0, -0.1, black, hand, Math.PI / 2);
  for (let i = 0; i < 4; i++) tube(0.09, 0.05, 0, 0, -0.4 + i * 0.18, steel, hand, Math.PI / 2);
  box(0.17, 0.95, 0.15, 0, 0, 0.38, steel, hand);  // гарда
  box(0.24, 0.36, 0.24, 0, 0, 0.4, black, hand);
  const blade = (length, width, thickness, material, parent) => {
    const mesh = new THREE.Mesh(bladeShape(length, width, thickness), material);
    mesh.position.z = 0.45;
    mesh.castShadow = true;
    parent.add(mesh);
  };
  blade(3.35, 0.4, 0.11, silver, hand);
  for (const side of [-1, 1]) box(0.012, 0.07, 2, side * 0.058, 0, 1.6, black, hand); // дол
  const edges = pivot(0, 0, 0, hand);
  blade(3.42, 0.47, 0.035, bladeMaterial, edges);
  oval(0.24, 0.24, 0.24, 0, 0, -0.57, violet, hand);

  // Высокий и поджарый: каждая кость вытянута отдельно
  stretch(body, [0.82, 1.05, 0.85], [legL.leg, legR.leg, torso]);
  stretch(torso, [0.78, 1.16, 0.8], [head, armL.arm, armR.arm]);
  for (const [node, joint] of [[legL.leg, legL.knee], [legL.knee], [legR.leg, legR.knee], [legR.knee]]) stretch(node, [0.82, LEGS, 0.86], [joint]);
  for (const [node, joint] of [[armL.arm, armL.elbow], [armL.elbow], [armR.arm, armR.elbow], [armR.elbow, hand]]) stretch(node, [0.8, 1.25, 0.84], [joint]);

  return {
    root, body, eyeMaterial, bladeMaterial, edges, outerParts, chest, core, cannon, swordMuzzle: pivot(0, 0, 3.8, hand),
    joints: {
      legL: legL.leg, legR: legR.leg, kneeL: legL.knee, kneeR: legR.knee,
      torso, head, armL: armL.arm, armR: armR.arm, elbowL: armL.elbow, elbowR: armR.elbow, hand,
    },
    pose: { ...POSES.sit }, headYaw: 0, time: 0, guns: [], muzzles: [],
    stage: 'sit', wakeTime: 0, act: null, pauseTimer: 1, timers: { smash: 2, leap: 5, wall: 3, blaze: 1.5 },
    form: 'human',
  };
}
