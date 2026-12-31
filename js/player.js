// Игрок: клавиши, обзор мышью, движение и столкновения.
import * as THREE from 'three';

const WALK_SPEED = 5;      // м/с
const RUN_SPEED = 8;
const CROUCH_SPEED = 2.5;
const AIM_SLOW = 0.4;       // с прицелом шаг медленнее на такую долю
const BOOTS = 1.3;          // во столько раз сапоги-скороходы ускоряют шаг и бег
const GRAVITY = 20;        // м/с²: чуть сильнее земной, чтобы прыжок не был «лунным»
const JUMP_HEIGHT = 1.35;  // хватает, чтобы запрыгнуть на малый ящик
const JUMP_SPEED = Math.sqrt(2 * GRAVITY * JUMP_HEIGHT);
const GROUND_CONTROL = 12; // как быстро скорость догоняет желаемую
const AIR_CONTROL = 3;

const RADIUS = 0.35;       // половина ширины игрока
const STAND_HEIGHT = 1.8;
const CROUCH_HEIGHT = 1.05; // ниже малого ящика и бетонного блока
const EYE_GAP = 0.1;        // глаза чуть ниже макушки
const CROUCH_TIME = 0.15;   // секунды, чтобы присесть или встать
const MAX_HEALTH = 100;
const MAX_ARMOR = 100;
const ARMOR_SHARE = 2 / 3;   // такую долю урона принимает на себя броня, пока она есть

const MOUSE_SPEED = 0.003;  // радиан на пиксель
const KICK_RETURN = 9;       // как быстро взгляд возвращается после отдачи
const MAX_PITCH = Math.PI / 2 - 0.02;
const MAX_STEP = 1 / 120;   // длинный кадр делим на части, чтобы не пролетать сквозь предметы
const JUMP_MEMORY = 0.12;   // пробел, нажатый чуть раньше приземления, тоже сработает
const GAP = 0.001;

const JET_TIME = 0.9;       // секунды тяги джетпака
const JET_SPEED = 7.5;      // м/с вверх: хватает, чтобы сесть на крышу двухэтажного дома
const JET_POWER = 60;       // разгон, м/с²
const JET_RUN_SPEED = 10;   // так быстро он несёт в сторону
const JET_RECHARGE = 6;     // секунды до следующего взлёта

const GAME_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'ShiftLeft', 'ShiftRight', 'Space',
  'ControlLeft', 'ControlRight', 'KeyC', 'KeyF',
]);

export function createPlayer(camera, arena, { onHealth, onArmor = () => {}, onJetpack = () => {}, onBoots = () => {}, onJetStart = () => {} }) {
  const position = new THREE.Vector3(); // точка между ступнями
  const velocity = new THREE.Vector3();
  const keys = new Set();
  let yaw = 0;
  let pitch = 0;
  let height = STAND_HEIGHT;
  let health = MAX_HEALTH;
  let armor = 0;
  let ownsBoots = false;
  let ownsJetpack = false;
  let jetTime = 0;
  let jetCharge = 1;   // от 0 до 1
  let aim = 0;         // насколько оружие поднято к глазу
  let mouseSpeed = MOUSE_SPEED;
  let kickPitch = 0;
  let kickYaw = 0;
  let grounded = true;
  let jumpTimer = 0;
  let active = false;

  camera.rotation.order = 'YXZ';

  window.addEventListener('keydown', (event) => {
    if (!active || !GAME_KEYS.has(event.code)) return;
    event.preventDefault();
    keys.add(event.code);
    if (event.code === 'Space' && !event.repeat) jumpTimer = JUMP_MEMORY;
    if (event.code === 'KeyF' && ownsJetpack && jetCharge >= 1) {
      jetTime = JET_TIME;
      jetCharge = 0;
      onJetStart();
    }
  });
  window.addEventListener('keyup', (event) => keys.delete(event.code));
  window.addEventListener('blur', () => keys.clear());
  window.addEventListener('mousemove', (event) => {
    // Браузер изредка присылает ложный огромный рывок мыши, такие пропускаем
    if (!active || Math.abs(event.movementX) > 500 || Math.abs(event.movementY) > 500) return;
    yaw -= event.movementX * mouseSpeed;
    pitch = THREE.MathUtils.clamp(pitch - event.movementY * mouseSpeed, -MAX_PITCH, MAX_PITCH);
  });

  function axis(plus, plusArrow, minus, minusArrow) {
    const forward = keys.has(plus) || keys.has(plusArrow);
    const back = keys.has(minus) || keys.has(minusArrow);
    return Number(forward) - Number(back);
  }

  function touches(box) {
    return position.x + RADIUS > box.min.x && position.x - RADIUS < box.max.x
      && position.z + RADIUS > box.min.z && position.z - RADIUS < box.max.z
      && position.y + height > box.min.y && position.y < box.max.y;
  }

  // Двигаемся по одной оси за раз: вдоль стены игрок скользит, а не застревает
  function moveSideways(name, distance) {
    if (!distance) return;
    position[name] += distance;
    for (const box of arena.colliders) {
      if (!touches(box)) continue;
      position[name] = distance > 0
        ? box.min[name] - RADIUS - GAP
        : box.max[name] + RADIUS + GAP;
      velocity[name] = 0;
    }
  }

  function moveVertically(distance) {
    position.y += distance;
    grounded = false;
    for (const box of arena.colliders) {
      if (!touches(box)) continue;
      if (distance > 0) {
        position.y = box.min.y - height - GAP;
      } else {
        position.y = box.max.y;
        grounded = true;
      }
      velocity.y = 0;
    }
    if (position.y <= 0) {
      position.y = 0;
      velocity.y = 0;
      grounded = true;
    }
  }

  function updateHeight(dt) {
    const change = (STAND_HEIGHT - CROUCH_HEIGHT) / CROUCH_TIME * dt;
    if (keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('KeyC')) {
      height = Math.max(CROUCH_HEIGHT, height - change);
    } else if (height < STAND_HEIGHT) {
      const before = height;
      height = Math.min(STAND_HEIGHT, height + change);
      if (arena.colliders.some(touches)) height = before; // над головой препятствие
    }
  }

  function step(dt) {
    updateHeight(dt);
    const forward = axis('KeyW', 'ArrowUp', 'KeyS', 'ArrowDown');
    const right = axis('KeyD', 'ArrowRight', 'KeyA', 'ArrowLeft');
    const running = aim < 0.5 && (keys.has('ShiftLeft') || keys.has('ShiftRight')); // целиться на бегу нельзя
    const crouching = height < (STAND_HEIGHT + CROUCH_HEIGHT) / 2;
    const flying = jetTime > 0;
    const boost = ownsBoots ? BOOTS : 1;
    const speed = flying ? JET_RUN_SPEED * boost : crouching ? CROUCH_SPEED : (running ? RUN_SPEED : WALK_SPEED * (1 - aim * AIM_SLOW)) * boost;
    const length = Math.hypot(forward, right) || 1; // по диагонали не быстрее, чем прямо

    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const wantedX = (right * cos - forward * sin) / length * speed;
    const wantedZ = (-right * sin - forward * cos) / length * speed;
    const blend = 1 - Math.exp(-(grounded || flying ? GROUND_CONTROL : AIR_CONTROL) * dt);
    velocity.x += (wantedX - velocity.x) * blend;
    velocity.z += (wantedZ - velocity.z) * blend;

    if (flying) {
      jetTime -= dt;
      velocity.y = Math.min(JET_SPEED, Math.max(velocity.y, 0) + (JET_POWER + GRAVITY) * dt);
    } else if (jumpTimer > 0 && grounded) {
      velocity.y = JUMP_SPEED;
      jumpTimer = 0;
    }
    jumpTimer = Math.max(0, jumpTimer - dt);

    moveSideways('x', velocity.x * dt);
    moveSideways('z', velocity.z * dt);
    const fall = velocity.y * dt - GRAVITY * dt * dt / 2;
    velocity.y -= GRAVITY * dt;
    moveVertically(fall);
  }

  return {
    position,
    velocity,

    // Пока игра на паузе, клавиши и мышь не действуют
    setActive(value) {
      active = value;
      keys.clear();
      jumpTimer = 0;
    },

    // Ставит игрока у входа на арену, здоровье и снаряжение остаются при нём
    place() {
      position.copy(arena.spawn);
      velocity.set(0, 0, 0);
      yaw = 0;
      pitch = 0;
      kickPitch = kickYaw = 0;
      height = STAND_HEIGHT;
      jetTime = 0;
      grounded = true;
    },

    reset() {
      this.place();
      health = MAX_HEALTH;
      armor = 0;
      ownsBoots = false;
      onBoots(false);
      ownsJetpack = false;
      jetCharge = 1;
      onJetpack(null);
      onHealth(health, false);
      onArmor(armor);
    },

    isGrounded: () => grounded,

    // amount — от 0 до 1, zoom — во сколько раз приближен взгляд
    setAim(amount, zoom) {
      aim = amount;
      mouseSpeed = MOUSE_SPEED / zoom;
    },

    getEyeHeight: () => height - EYE_GAP,

    damage(amount) {
      if (health <= 0) return;
      const absorbed = Math.min(armor, Math.round(amount * ARMOR_SHARE));
      if (absorbed > 0) {
        armor -= absorbed;
        onArmor(armor);
      }
      health = Math.max(0, health - (amount - absorbed));
      onHealth(health, true);
    },

    // Отдача: взгляд подбрасывает, потом он сам возвращается
    kick(up, side) {
      kickPitch += up;
      kickYaw += side;
    },

    getHealth: () => health,

    // Возвращает false, если лечить нечего
    heal(amount) {
      if (health <= 0 || health >= MAX_HEALTH) return false;
      health = Math.min(MAX_HEALTH, health + amount);
      onHealth(health, false);
      return true;
    },

    // Возвращает false, если броня уже целая
    addArmor(amount) {
      if (health <= 0 || armor >= MAX_ARMOR) return false;
      armor = Math.min(MAX_ARMOR, armor + amount);
      onArmor(armor);
      return true;
    },

    hasBoots: () => ownsBoots,
    giveBoots() {
      ownsBoots = true;
      onBoots(true);
    },

    hasJetpack: () => ownsJetpack,
    giveJetpack() {
      ownsJetpack = true;
      jetCharge = 1;
      onJetpack(jetCharge);
    },

    update(dt) {
      if (ownsJetpack && jetCharge < 1) {
        jetCharge = Math.min(1, jetCharge + dt / JET_RECHARGE);
        onJetpack(jetCharge);
      }
      const fade = Math.exp(-KICK_RETURN * dt);
      kickPitch *= fade;
      kickYaw *= fade;
      const steps = Math.ceil(dt / MAX_STEP);
      for (let i = 0; i < steps; i++) step(dt / steps);
      camera.position.set(position.x, position.y + height - EYE_GAP, position.z);
      camera.rotation.set(Math.min(pitch + kickPitch, MAX_PITCH), yaw + kickYaw, 0);
    },
  };
}
