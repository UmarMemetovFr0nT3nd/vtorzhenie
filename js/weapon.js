// Оружие: автомат, лазер, пулемёт, гранатомёт, гравипушка и меч, стрельба, перезарядка, смена оружия.
import * as THREE from 'three';
import { createGravity, GRAVITY_CHARGE } from './gravity.js';
import { buildGravityGun, buildLaser, buildLauncher, buildMachineGun, buildRifle, buildSword, EDGE_COLOR } from './guns.js';
import { createShield } from './shield.js';

// Автомат
const MAGAZINE = 30;
const START_RESERVE = 90;    // патроны в запасе в начале игры
const MAX_RESERVE = 150;     // больше с собой не унести
const LOW_RESERVE = 30;      // с этого числа запас на экране краснеет
const RIFLE_INTERVAL = 1 / 8; // секунды: не чаще 8 выстрелов в секунду
const RELOAD_TIME = 1.5;

// Лазер: бьёт вдвое сильнее, стреляет реже, патронов не требует — заряжается сам
const LASER_CHARGE = 20;
const LASER_INTERVAL = 0.3;
const LASER_POWER = 2;
const LASER_REFILL = 1.6;    // зарядов в секунду
const LASER_REFILL_DELAY = 0.7;

// Пулемёт паука: очень скорострельный, но пуля слабее, чем у автомата. Остаётся до конца игры
const BELT = 200;             // больше патронов в нём не помещается
const MACHINE_GUN_INTERVAL = 1 / 18;
const MACHINE_GUN_POWER = 0.6; // доля урона автомата
const MACHINE_GUN_KICK = 0.4;  // доля отдачи автомата

// Гранатомёт змея: граната летит дугой и взрывается от удара
const MAX_GRENADES = 12;
const START_GRENADES = 6;     // столько в найденном гранатомёте
const GRENADE_INTERVAL = 0.8;
const GRENADE_SPEED = 28;     // м/с
const GRENADE_LIFT = 1.5;
const GRENADE_POWER = 8;      // во сколько раз взрыв сильнее пули
const GRENADE_RADIUS = 4;
const GRENADE_KICK = 3;

// Меч командира. Достаёт дальше, чем бьют роботы. Заряд копится сам и от каждого попадания,
// а полный заряд — это один выстрел, который ломает любого обычного робота
const SLASH_INTERVAL = 0.5;
const SLASH_TIME = 0.28;      // сколько длится взмах
const SLASH_REACH = 5.5;      // метры до корпуса робота
const SLASH_ANGLE = 1;        // радианы в каждую сторону от прицела
const SLASH_POWER = 6;        // во сколько раз сильнее пули автомата
const SWORD_CHARGE = 100;
const SWORD_REFILL = 8;       // заряда в секунду
const SWORD_HIT_CHARGE = 15;  // за каждого задетого робота
const SWORD_HOLD = 0.45;     // столько держать кнопку, чтобы заряженный меч выстрелил
const WAVE_TIME = 0.22;      // за столько волна от взмаха проходит всю его дальность
const SWORD_KICK = 4;
const SWORD_BEAM = 0.02;     // луч толстый: прощает промах на столько радиан
const HOT_EDGE_COLOR = new THREE.Color('#ffb52e');

const INTERVALS = { rifle: RIFLE_INTERVAL, laser: LASER_INTERVAL, machineGun: MACHINE_GUN_INTERVAL, launcher: GRENADE_INTERVAL, sword: SLASH_INTERVAL };
const POWERS = { rifle: 1, laser: LASER_POWER, machineGun: MACHINE_GUN_POWER, sword: Infinity };
const KICKS = { machineGun: MACHINE_GUN_KICK, launcher: GRENADE_KICK, sword: SWORD_KICK };
const KEYS = { Digit1: 'rifle', Digit2: 'laser', Digit3: 'machineGun', Digit4: 'launcher', Digit5: 'gravity', Digit6: 'sword' };

const RANGE = 150;           // метры
const KICK = 0.011;          // насколько выстрел подбрасывает взгляд, радианы
const FLASH_TIME = 0.045;
const SWITCH_TIME = 0.3;

const REST = new THREE.Vector3(0.17, -0.17, -0.42);  // место модели перед глазами
const MUZZLE = new THREE.Vector3(0.14, -0.12, -0.8); // откуда вылетает трассер
// Правая кнопка: оружие поднимается к глазу. eye — место модели, при котором прицел ровно посередине
const AIMS = {
  rifle: { zoom: 1.6, eye: new THREE.Vector3(0, -0.084, -0.2) },
  laser: { zoom: 2.5, eye: new THREE.Vector3(0, -0.086, -0.23) },
};
const AIM_MUZZLE = new THREE.Vector3(0, -0.07, -0.8);
const AIM_SPEED = 13;
const AIM_KICK = 0.5;   // с прицелом отдача вдвое слабее
const VIEW_LIGHT = 0.9; // оружие освещено чуть слабее арены

export function createWeapon({ scene, camera, player, effects, sound, targets, bombs, robots, onChange, onShoot, onAim = () => {} }) {
  // Оружие рисуется отдельно, поверх мира: вблизи стены ствол в неё не проваливается
  const viewScene = new THREE.Scene();
  const viewCamera = new THREE.PerspectiveCamera(55, 1, 0.01, 10);
  const sun = new THREE.DirectionalLight();
  const sky = new THREE.HemisphereLight();
  const sunPosition = new THREE.Vector3();
  const flashLight = new THREE.PointLight('#ffc070', 0, 3);
  flashLight.position.set(0.15, 0, -1);
  viewScene.add(sky, sun, sun.target, flashLight);

  const models = { rifle: buildRifle(), laser: buildLaser(), machineGun: buildMachineGun(), launcher: buildLauncher(), gravity: buildGravityGun(), sword: buildSword() };
  const gravity = createGravity({
    scene, camera, robots, targets, effects, sound, onThrow: onShoot,
  });
  for (const name in models) viewScene.add(models[name].model);

  const shield = createShield({ viewScene, camera, player, robots, targets, effects, sound });

  // Светящаяся дуга показывает, докуда достаёт взмах
  const wave = new THREE.Mesh(
    new THREE.RingGeometry(0.82, 1, 32, 1, Math.PI / 2 - SLASH_ANGLE, SLASH_ANGLE * 2).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: '#9f8bff', transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, toneMapped: false,
    }),
  );
  wave.visible = false;
  scene.add(wave);

  const raycaster = new THREE.Raycaster();
  raycaster.far = RANGE;
  const direction = new THREE.Vector3();
  const muzzle = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();
  const inverseView = new THREE.Quaternion();

  let active = false;
  let trigger = false;
  let guard = false;       // зажата правая кнопка: щит меча или прицел
  let aim = 0;             // от 0 до 1: насколько оружие поднято к глазу
  let zoom = 1;
  const wideView = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  let current = 'rifle';
  let owned = new Set();
  let gravityReport = ''; // что сейчас показано на экране про гравипушку
  let ammo = MAGAZINE;
  let reserve = START_RESERVE;
  let charge = LASER_CHARGE;
  let refillDelay = 0;
  let belt = 0;       // патроны пулемёта
  let grenades = 0;
  let swordCharge = 0;
  let holdTime = -1;  // сколько держат кнопку с заряженным мечом, -1 — выстрела не будет
  let waveTime = 0;
  let swordReport = '';
  let slashTime = 0;  // сколько осталось взмаху
  let slashSide = 1;  // взмахи идут по очереди справа налево и обратно
  let spin = 0;       // скорость вращения его стволов
  let cooldown = 0;
  let reload = 0;     // сколько секунд уже идёт перезарядка, 0 — не идёт
  let switching = 0;  // сколько секунд осталось до готовности после смены оружия
  let recoil = 0;     // отдача модели, от 0 до 1
  let flashLife = 0;
  let walk = 0;       // фаза покачивания при ходьбе
  let walkAmount = 0;

  window.addEventListener('contextmenu', (event) => {
    if (active) event.preventDefault();
  });
  window.addEventListener('mousedown', (event) => {
    if (!active) return;
    if (event.button === 2) guard = true;
    if (event.button !== 0) return;
    trigger = true;
    holdTime = current === 'sword' && swordCharge >= SWORD_CHARGE ? 0 : -1;
    if ((current === 'rifle' && ammo === 0 && reserve === 0) || (current === 'machineGun' && belt === 0)
      || (current === 'launcher' && grenades === 0)) sound.empty();
  });
  window.addEventListener('mouseup', (event) => {
    if (event.button === 0) trigger = false;
    if (event.button === 2) guard = false;
  });
  window.addEventListener('blur', () => { trigger = guard = false; });
  window.addEventListener('keydown', (event) => {
    if (!active || (event.code !== 'KeyR' && !KEYS[event.code])) return;
    event.preventDefault(); // иначе Ctrl+R (перезарядка сидя) обновит страницу
    if (event.code === 'KeyR') startReload();
    else select(KEYS[event.code]);
  });
  window.addEventListener('wheel', (event) => {
    if (!active) return;
    event.preventDefault(); // иначе Ctrl + колесо изменит масштаб страницы
    const names = Object.values(KEYS).filter(has);
    const next = names.indexOf(current) + (event.deltaY > 0 ? 1 : -1);
    select(names.at(next % names.length));
  }, { passive: false });

  function has(name) {
    return owned.has(name);
  }

  // Оружие достаётся заряженным
  function add(name) {
    owned.add(name);
    if (name === 'rifle') {
      ammo = MAGAZINE;
      reserve = START_RESERVE;
    } else if (name === 'laser') charge = LASER_CHARGE;
    else if (name === 'machineGun') belt = BELT;
    else if (name === 'launcher') grenades = START_GRENADES;
    else if (name === 'sword') swordCharge = SWORD_CHARGE;
  }

  function report() {
    const send = (state) => onChange({ current, owned: [...owned], ...state });
    if (current === 'gravity') {
      const now = Math.floor(gravity.getCharge());
      send({
        name: 'Гравипушка', now, full: GRAVITY_CHARGE, rest: GRAVITY_CHARGE,
        isLow: now < 25, isRestLow: false, state: gravity.getState(),
      });
      return;
    }
    if (current === 'sword') {
      const isFull = swordCharge >= SWORD_CHARGE;
      send({
        name: 'Меч', now: Math.floor(swordCharge), full: SWORD_CHARGE, rest: SWORD_CHARGE,
        isLow: false, isRestLow: false, state: shield.getState() || (isFull ? 'Зажмите левую кнопку' : ''),
      });
      return;
    }
    if (current === 'launcher') {
      send({
        name: 'Гранатомёт', now: grenades, full: MAX_GRENADES, rest: MAX_GRENADES,
        isLow: grenades <= 2, isRestLow: false, state: grenades === 0 ? 'Нет гранат' : '',
      });
      return;
    }
    if (current === 'machineGun') {
      send({
        name: 'Пулемёт', now: belt, full: BELT, rest: BELT,
        isLow: belt <= 40, isRestLow: false, state: belt === 0 ? 'Нет патронов' : '',
      });
      return;
    }
    if (current === 'laser') {
      send({
        name: 'Лазер', now: Math.floor(charge), full: LASER_CHARGE, rest: LASER_CHARGE,
        isLow: charge < 4, isRestLow: false, state: '',
      });
      return;
    }
    const isEmpty = ammo === 0 && reserve === 0;
    send({
      name: 'Автомат', now: ammo, full: MAGAZINE, rest: reserve,
      isLow: ammo <= 8, isRestLow: reserve <= LOW_RESERVE,
      state: reload > 0 ? 'Перезарядка' : isEmpty ? 'Нет патронов' : '',
    });
  }

  function select(name) {
    if (name === current || !has(name)) return;
    current = name;
    aim = 0;
    applyAim(1);
    holdTime = -1;
    reload = 0; // смена оружия прерывает перезарядку
    switching = SWITCH_TIME;
    flashLife = 0;
    sound.reload('bolt');
    if (name === 'rifle' && ammo === 0) startReload();
    report();
  }

  function startReload() {
    if (current !== 'rifle' || reload > 0 || ammo === MAGAZINE || reserve === 0) return;
    reload = Number.EPSILON;
    report();
  }

  function updateReload(dt) {
    if (reload <= 0) return;
    const before = reload / RELOAD_TIME;
    reload += dt;
    const now = reload / RELOAD_TIME;
    for (const [moment, part] of [[0.18, 'out'], [0.62, 'in'], [0.85, 'bolt']]) {
      if (before < moment && now >= moment) sound.reload(part);
    }
    if (now >= 1) {
      reload = 0;
      const taken = Math.min(MAGAZINE - ammo, reserve);
      ammo += taken;
      reserve -= taken;
      report();
    }
  }

  function updateCharge(dt) {
    refillDelay -= dt;
    if (refillDelay > 0 || charge >= LASER_CHARGE) return;
    const before = Math.floor(charge);
    charge = Math.min(LASER_CHARGE, charge + LASER_REFILL * dt);
    if (current === 'laser' && Math.floor(charge) !== before) report();
  }

  function chargeSword(amount) {
    if (!has('sword') || swordCharge >= SWORD_CHARGE) return;
    const before = Math.floor(swordCharge);
    swordCharge = Math.min(SWORD_CHARGE, swordCharge + amount);
    if (current !== 'sword') return;
    if (swordCharge === SWORD_CHARGE) sound.swordReady();
    if (Math.floor(swordCharge) !== before) report();
  }

  // Взмах задевает всех роботов перед игроком и сбивает им удар
  function slash() {
    slashTime = SLASH_TIME;
    waveTime = WAVE_TIME;
    slashSide = -slashSide;
    sound.swordSwing(0);
    camera.updateMatrixWorld();
    camera.getWorldDirection(direction);
    wave.position.copy(camera.position);
    wave.position.y -= 0.5;
    wave.rotation.y = Math.atan2(-direction.x, -direction.z);
    const count = robots.slash(camera.position, direction, SLASH_REACH, SLASH_ANGLE, SLASH_POWER);
    if (count === 0) return;
    sound.impact(1);
    player.kick(KICK, slashSide * KICK);
    onShoot();
    chargeSword(SWORD_HIT_CHARGE * count);
  }

  function shootSword() {
    holdTime = -1;
    swordCharge = 0;
    slashTime = 0;
    cooldown = SLASH_INTERVAL;
    sound.swordShot();
    fireRay();
    report();
  }

  // Заряженный меч стреляет, если нажать кнопку и не отпускать
  function updateSword(dt) {
    shield.update(dt, guard && current === 'sword' && switching <= 0);
    if (shield.isOn() || !trigger) holdTime = -1;
    if (holdTime >= 0 && switching <= 0) {
      if (holdTime === 0) sound.swordBlaze(0);
      holdTime += dt;
      if (holdTime >= SWORD_HOLD) shootSword();
    }

    waveTime = Math.max(0, waveTime - dt);
    wave.visible = waveTime > 0;
    wave.scale.setScalar(1 + (SLASH_REACH - 1) * (1 - waveTime / WAVE_TIME));
    wave.material.opacity = 0.6 * waveTime / WAVE_TIME;

    const state = shield.getState();
    if (current !== 'sword' || state === swordReport) return;
    swordReport = state;
    report();
  }

  function updateAim(dt) {
    const sight = AIMS[current];
    const isAiming = active && guard && Boolean(sight) && switching <= 0 && reload <= 0;
    const before = aim;
    aim += (Number(isAiming) - aim) * (1 - Math.exp(-AIM_SPEED * dt));
    if (Math.abs(aim - Number(isAiming)) < 0.004) aim = Number(isAiming);
    if (isAiming && before === 0) sound.aim();
    applyAim(sight?.zoom ?? 1);
  }

  // Приближает взгляд. Мышь и шаг замедляются вместе с ним
  function applyAim(power) {
    const wanted = 1 + (power - 1) * aim;
    if (wanted === zoom) return;
    zoom = wanted;
    camera.fov = THREE.MathUtils.radToDeg(Math.atan(wideView / zoom)) * 2;
    camera.updateProjectionMatrix();
    player.setAim(aim, zoom);
    onAim(aim > 0.6);
  }

  function updateGravity(dt) {
    if (!has('gravity')) return;
    camera.updateMatrixWorld();
    muzzle.copy(MUZZLE).applyMatrix4(camera.matrixWorld);
    gravity.update(dt, trigger && current === 'gravity' && switching <= 0, muzzle);
    const shown = `${Math.floor(gravity.getCharge())} ${gravity.getState()}`;
    if (current !== 'gravity' || shown === gravityReport) return;
    gravityReport = shown;
    report();
  }

  function canShoot() {
    if (switching > 0) return false;
    if (current === 'machineGun') return belt > 0;
    if (current === 'launcher') return grenades > 0;
    if (current === 'sword') return !shield.isOn() && holdTime <= 0; // пока копит выстрел, не рубит
    if (current === 'gravity') return false; // она работает, пока держишь кнопку: см. gravity.js
    return current === 'laser' ? charge >= 1 : ammo > 0 && reload <= 0;
  }

  function shoot() {
    if (current === 'laser') {
      charge--;
      refillDelay = LASER_REFILL_DELAY;
      sound.laserShot();
    } else if (current === 'machineGun') {
      belt--;
      sound.machineGun(0);
    } else if (current === 'launcher') {
      grenades--;
      sound.launch(0);
    } else {
      ammo--;
      sound.shot();
    }
    fireRay();

    if (current === 'rifle' && ammo === 0 && reserve > 0) {
      startReload(); // пустой магазин меняется сам
    } else if ((current === 'machineGun' && belt === 0) || (current === 'launcher' && grenades === 0)
      || (current === 'rifle' && ammo === 0)) {
      // Оружие опустело: берём то, из которого ещё можно стрелять
      select(findLoaded());
    }
    report();
  }

  // Сам выстрел: вспышка, отдача и луч, а у гранатомёта — граната
  function fireRay() {
    const { flash } = models[current];
    recoil = 1;
    flashLife = FLASH_TIME;
    flash.rotation.z = Math.random() * Math.PI;
    flash.scale.setScalar((0.8 + Math.random() * 0.5) * (1 - aim * 0.55)); // у прицела вспышка не закрывает цель

    camera.updateMatrixWorld();
    camera.getWorldDirection(direction); // точно в центр экрана
    muzzle.lerpVectors(MUZZLE, AIM_MUZZLE, aim).applyMatrix4(camera.matrixWorld);

    if (current === 'launcher') throwGrenade();
    else hitTarget();
    effects.flash(muzzle);
    onShoot();
    const kick = KICK * (KICKS[current] ?? 1) * (1 - aim * (1 - AIM_KICK));
    player.kick(kick, (Math.random() - 0.5) * kick);
  }

  // Оружие, из которого ещё можно стрелять
  function findLoaded() {
    if (has('rifle') && ammo + reserve > 0) return 'rifle';
    if (has('laser')) return 'laser';
    if (belt > 0) return 'machineGun';
    if (grenades > 0) return 'launcher';
    if (has('sword')) return 'sword';
    return has('gravity') ? 'gravity' : current;
  }

  function throwGrenade() {
    const velocity = direction.clone().multiplyScalar(GRENADE_SPEED);
    velocity.y += GRENADE_LIFT;
    // Вылетает почти из глаз: иначе у самой стены граната оказалась бы за ней
    const from = camera.position.clone().addScaledVector(direction, 0.35);
    bombs.throwBomb({
      from, velocity, radius: GRENADE_RADIUS, color: '#4b86ff',
      touches: robots.touches,
      onExplode: (point) => robots.blast(point, GRENADE_RADIUS, GRENADE_POWER),
    });
  }

  function cast(along) {
    raycaster.set(camera.position, along);
    return raycaster.intersectObjects(targets, true)[0];
  }

  // Если в центре робота нет, ищет его вокруг, в толщине луча
  function castBeam() {
    const middle = cast(direction);
    if (middle?.object.userData.onShot) return middle;
    for (const size of [SWORD_BEAM / 2, SWORD_BEAM]) {
      for (let i = 0; i < 8; i++) {
        const angle = i * Math.PI / 4;
        const aside = new THREE.Vector3(Math.cos(angle) * size, Math.sin(angle) * size, 0).applyQuaternion(camera.quaternion);
        const hit = cast(aside.add(direction).normalize());
        if (hit?.object.userData.onShot) return hit;
      }
    }
    return middle;
  }

  // Луч летит точно в центр экрана и попадает сразу
  function hitTarget() {
    const beam = current === 'laser' || current === 'sword' ? current : undefined;
    const hit = current === 'sword' ? castBeam() : cast(direction);
    if (hit) {
      normalMatrix.getNormalMatrix(hit.object.matrixWorld);
      normal.copy(hit.face.normal).applyMatrix3(normalMatrix).normalize();
      effects.sparks(hit.point, normal);
      if (hit.object.userData.onShot) hit.object.userData.onShot(POWERS[current]);
      else effects.mark(hit.point, normal);
      effects.tracer(muzzle, hit.point, beam);
      sound.impact(hit.point);
    } else {
      effects.tracer(muzzle, direction.multiplyScalar(RANGE).add(camera.position), beam);
    }
  }

  function animate(dt) {
    recoil *= Math.exp(-16 * dt);
    const { model, flash } = models[current];
    for (const name in models) models[name].model.visible = name === current;
    const isSpinning = current === 'machineGun' && trigger;
    spin += ((isSpinning ? 30 : 0) - spin) * (1 - Math.exp(-6 * dt));
    models.machineGun.barrels.rotation.z += spin * dt;
    flash.visible = flashLife > 0;
    flashLight.intensity = flash.visible ? 3 : 0;

    const speed = Math.hypot(player.velocity.x, player.velocity.z);
    const wanted = player.isGrounded() ? Math.min(speed / 8, 1) : 0;
    walkAmount += (wanted - walkAmount) * (1 - Math.exp(-8 * dt));
    walk += speed * 1.5 * dt;

    const sway = walkAmount * (1 - aim * 0.92);
    model.position.copy(REST);
    if (aim > 0) model.position.lerp(AIMS[current].eye, aim);
    model.position.x += Math.sin(walk) * 0.012 * sway;
    model.position.y -= Math.abs(Math.cos(walk)) * 0.014 * sway;
    model.position.y -= switching / SWITCH_TIME * 0.25; // новое оружие поднимается снизу
    model.position.z += recoil * 0.045;
    if (gravity.isOn()) {
      model.position.x += (Math.random() - 0.5) * 0.004;
      model.position.y += (Math.random() - 0.5) * 0.004;
    }
    models.gravity.ring.rotation.z += (gravity.isOn() ? 14 : 1.5) * dt;
    model.rotation.set(recoil * 0.05 * (1 - aim * 0.8), 0.04 * (1 - aim), 0);

    if (current === 'sword') animateSword(model, dt);

    // Перезарядка: оружие опускается, магазин уходит вниз и возвращается
    const { magazine, bolt } = models.rifle;
    const progress = reload / RELOAD_TIME;
    const smooth = THREE.MathUtils.smoothstep;
    const lowered = smooth(progress, 0, 0.18) - smooth(progress, 0.85, 1);
    model.position.y -= lowered * 0.05;
    model.rotation.x += lowered * 0.3;
    model.rotation.z = lowered * 0.45;
    const removed = smooth(progress, 0.18, 0.36) - smooth(progress, 0.42, 0.62);
    magazine.position.y = -removed * 0.35;
    bolt.position.z = recoil * 0.03 + (progress > 0.76 && progress < 0.85 ? 0.05 : 0);

    // Солнце или луна светит на оружие с той же стороны, что и на арену
    inverseView.copy(camera.quaternion).invert();
    sun.position.copy(sunPosition).applyQuaternion(inverseView);
  }

  // Взмах — дуга поперёк экрана, полный заряд виден по цвету лезвия
  function animateSword(model, dt) {
    slashTime = Math.max(0, slashTime - dt);
    const progress = slashTime > 0 ? 1 - slashTime / SLASH_TIME : 0;
    const swing = Math.min(1, progress * 6, (1 - progress) * 4); // плавно входит во взмах и выходит из него
    const across = slashSide * Math.cos(progress * Math.PI) * swing; // от 1 до -1: справа налево или обратно
    model.position.x += across * 0.16 - swing * 0.17;
    model.position.y += swing * 0.05;
    model.position.z -= swing * 0.08 + recoil * 0.12;
    model.rotation.set(0.8 - swing * 0.35 - recoil * 0.7, 0.14 - swing * 0.14 - across * 0.9, -0.1 - swing * across * 0.5);
    // Отводит меч назад перед выстрелом, а под щитом опускает в сторону
    const pull = holdTime > SLASH_TIME ? (holdTime - SLASH_TIME) / (SWORD_HOLD - SLASH_TIME) : 0;
    model.position.z += pull * 0.1;
    model.position.x += pull * (Math.random() - 0.5) * 0.008 + (shield.isOn() ? 0.05 : 0);
    model.position.y -= shield.isOn() ? 0.05 : 0;
    const isFull = swordCharge >= SWORD_CHARGE;
    const { edge } = models.sword;
    edge.color.lerpColors(EDGE_COLOR, HOT_EDGE_COLOR, isFull ? 1 : swordCharge / SWORD_CHARGE * 0.5);
  }

  return {
    has, // есть ли у игрока это оружие: 'rifle', 'laser', 'machineGun', 'launcher', 'gravity' или 'sword'
    getBullets: () => ammo + reserve,
    isHelpless: () => ammo + reserve + belt + grenades === 0 && !has('laser') && !has('gravity') && !has('sword'), // стрелять совсем нечем

    setActive(value) {
      active = value;
      trigger = guard = false;
      if (value) return;
      aim = 0;
      applyAim(1);
    },

    // Свет арены: ночью и оружие должно быть тёмным
    // reflections — что отражается в металле
    setLighting(light, reflections) {
      viewScene.environment = reflections;
      viewScene.environmentIntensity = light.shine ?? 1;
      sky.color.set(light.sky);
      sky.groundColor.set(light.ground);
      sky.intensity = light.skyPower * VIEW_LIGHT;
      sun.color.set(light.sun);
      sun.intensity = light.sunPower * VIEW_LIGHT;
      sunPosition.copy(light.sunPosition);
    },

    // Пополняет автомат, а если есть, то пулемёт и гранатомёт. Возвращает, сколько патронов поместилось в каждый
    addBullets(forRifle, forMachineGun, forLauncher) {
      const added = {
        rifle: has('rifle') ? Math.min(forRifle, MAX_RESERVE - reserve) : 0,
        machineGun: has('machineGun') ? Math.min(forMachineGun, BELT - belt) : 0,
        launcher: has('launcher') ? Math.min(forLauncher, MAX_GRENADES - grenades) : 0,
      };
      reserve += added.rifle;
      belt += added.machineGun;
      grenades += added.launcher;
      if (ammo === 0) startReload();
      report();
      return added;
    },

    give(name) {
      add(name);
      select(name);
    },

    // Оружие, добытое в прошлом уровне: его можно передать в reset
    getTrophies: () => ['laser', 'machineGun', 'launcher', 'sword'].filter(has),

    // names — с чем игрок начинает, первое сразу в руках
    reset(names) {
      owned = new Set();
      ammo = reserve = belt = grenades = swordCharge = slashTime = waveTime = 0;
      holdTime = -1;
      wave.visible = false;
      shield.reset();
      names.forEach(add);
      [current] = names;
      charge = LASER_CHARGE;
      gravity.reset();
      cooldown = reload = recoil = flashLife = switching = refillDelay = spin = 0;
      report();
    },

    update(dt) {
      flashLife -= dt;
      switching = Math.max(0, switching - dt);
      updateReload(dt);
      updateAim(dt);
      updateCharge(dt);
      chargeSword(SWORD_REFILL * dt);

      // Лишнее время переносим на следующий выстрел: темп одинаков при любой частоте кадров
      cooldown -= dt;
      while (cooldown <= 0 && trigger && canShoot()) {
        cooldown += INTERVALS[current];
        if (current === 'sword') slash();
        else shoot();
      }
      if (!trigger || !canShoot()) cooldown = Math.max(cooldown, 0);
      updateSword(dt);
      updateGravity(dt);
      animate(dt);
    },

    resize(aspect) {
      viewCamera.aspect = aspect;
      viewCamera.updateProjectionMatrix();
    },

    // clearsDepth — стереть ли глубину мира, чтобы оружие было поверх него
    render(renderer, clearsDepth) {
      renderer.autoClear = false;
      if (clearsDepth) renderer.clearDepth();
      renderer.render(viewScene, viewCamera);
      renderer.autoClear = true;
    },
  };
}
