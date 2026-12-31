// Роботы: поведение, выстрелы и разлёт на детали.
import * as THREE from 'three';
import { mergePieces } from './metal.js';
import { createBeams } from './beam.js';
import { BOMB_GRAVITY } from './bombs.js';
import { createDebris } from './debris.js';
import {
  animateShip, animateWormBoss, buildMothership, buildWormBoss, createCityBoss, SHIP_FLIGHT, SHIP_RADIUS,
} from './cityboss.js';
import {
  animateBoss, animateHound, animateSaucer, animateShooter, animateSpider, animateWorm,
  BOSS_RISE_TIME, buildBoss, buildHound, buildSaucer, buildShooter, buildSpider, buildWorm, createParts,
  FLIGHT_HEIGHT, getWindup, WORM_WARN,
} from './models.js';
import { animateMimic, buildMimic, createMimics, MIMIC_BLAST } from './mimic.js';
import { createNavigation } from './navigation.js';
import {
  animateOverlord, buildKnight, buildOverlord, createOverlord, KNIGHT_SWORD, OVERLORD_SWORD,
} from './overlord.js';

const BODY_DAMAGE = 25;    // урон роботу от одной пули
const HEAD_DAMAGE = 50;
const DEADLY_BOSS_DAMAGE = 400; // смертельный выстрел мечом: обычного робота он ломает сразу, а боссу наносит столько

// Чем стреляют. burst — выстрелов в очереди, interval — секунды между ними, speed — скорость заряда в м/с
// (заряды летят не мгновенно, от них можно увернуться), damage — какое поле сложности задаёт урон,
// spread — во сколько раз разброс больше обычного, bolt и size — вид заряда,
// fan — сколько зарядов вылетает веером за один выстрел, rest — доля обычной паузы между очередями
const LASER = { burst: 3, interval: 0.17, speed: 22, damage: 'damage', spread: 1, sound: 'robotShot', bolt: 'laser', size: 1 };
const MACHINE_GUN = { burst: 12, interval: 0.09, speed: 30, damage: 'bullet', spread: 1.6, sound: 'machineGun', bolt: 'bullet', size: 0.6 };
const BOSS_GUN = { ...MACHINE_GUN, burst: 20 };
const BOSS_CANNON = { burst: 4, interval: 0.5, speed: 19, damage: 'damage', spread: 0.6, sound: 'cannon', bolt: 'plasma', size: 1.8, fan: 5 };
const BOSS_FURY_CANNON = { ...BOSS_CANNON, burst: 5, interval: 0.35, fan: 7, rest: 0.6 };
const SAUCER_GUN = { burst: 2, interval: 0.24, speed: 24, damage: 'damage', spread: 1.2, sound: 'saucerShot', bolt: 'saucer', size: 1.1, rest: 2.2 };
const WORM_GUN = { ...MACHINE_GUN, burst: 18, spread: 1.4 };
// Перед очередью глаза один раз плавно разгораются, горят, пока робот стреляет, и гаснут: видно, кто сейчас выстрелит.
// У боссов ещё растёт шар энергии у стволов
const CHARGE_TIME = 0.5;
const CHARGE_KEEP = 0.4;   // на столько секунд робот может потерять игрока из виду и не начинать подготовку заново
const CHARGED_EYES = new THREE.Color('#ff4a26').multiplyScalar(1.7);
const FAN_ANGLE = 0.12;    // радианы между зарядами веера

// Удар вблизи. range — дальность в метрах, height — выше этого игрока не достать, windup — секунды замаха: можно успеть отскочить
const BITE = { range: 1.4, height: 1.4, windup: 0.42, pause: 0.9, damage: 'bite', sound: 'bite' };
const STRIKE = { range: 2, height: 1.4, windup: 0.6, pause: 1.2, damage: 'strike', sound: 'strike' };
const WORM_BITE = { range: 2.8, height: 2.4, windup: 0.55, pause: 1.4, damage: 'slam', sound: 'bite' };
const SLAM = { range: 3.4, height: 2.6, windup: 0.7, pause: 1.5, damage: 'slam', sound: 'strike' };

// Босс. Сначала ломают броню рук, пушки и броню на боках, потом нагрудник. Под ним ядро:
// ранить босса можно только в него, но к этому моменту он достаёт пушки посильнее
const BOSS_HASTE = 1.5;     // во столько раз он ускоряется, когда открылось ядро
const CRATE_PAUSE = 4;      // секунды между походами к следующему ящику, плюс до 3 случайных
const BOSS_FURY = 0.25;     // при такой доле прочности ядра начинается последняя стадия
const BOSS_FURY_HASTE = 1.9;
const SUMMON_FIRST = 15;    // секунды до первого вызова подмоги
const SUMMON_PAUSE = 25;    // и между следующими, плюс до 10 случайных

// Летающая тарелка время от времени зависает и высаживает лучом робота. Собьёшь её до высадки — робота не будет
const BEAM_FIRST = 4;       // секунды до первой попытки
const BEAM_PAUSE = 6;       // и между следующими, плюс до 4 случайных
const BEAM_CHANCE = 0.75;   // с такой вероятностью попытка удаётся
const BEAM_LIMIT = 3;       // роботов на одну тарелку
const BEAM_CHARGE = 1;      // секунды от начала луча до появления робота
const LANDING_TIME = 1.2;   // столько робот спускается по лучу
const HAUL_CHANCE = 0.45;   // вместо высадки тарелка уносит машину, остановку или автомат
const HAUL_PAUSE = 2;       // секунды отдыха после переноски, плюс до 2 случайных
const HAUL_TIME = 14;       // столько летит к преграде, потом бросает затею
const HAUL_HEIGHT = 3.4;    // на такой высоте висит груз
const THROW_CHANCE = 0.6;   // с такой вероятностью сбрасывает груз на игрока, а иначе забирает с собой
const CHASE_TIME = 9;       // дольше за игроком не гонится
const THROW_AIM = 0.8;      // секунды над игроком до броска: можно успеть отбежать
const HAUL_LEAST = 8;       // если преград осталось меньше, тарелка их не трогает: надо же где-то прятаться
const MAX_ROBOTS = 14;      // если их уже столько, тарелка никого не высаживает

// Босс-тарелка тоже высаживает роботов, причём любых. Одновременно на арене не больше summon + 1 таких помощников
const SHIP_BEAM_PAUSE = 6;  // секунды до первой высадки и между следующими, плюс до 4 случайных
const SHIP_BEAM_CHANCES = { shooter: 0.4, hound: 0.3, spider: 0.15, saucer: 0.1, worm: 0.05 };
const blocksFlight = (box, flight) => box.max.y > flight - 1.5 && box.min.y < flight + 1.5;

// Кого по очереди зовёт босс корабля: за бой приходят все обычные роботы
const OVERLORD_HELPERS = [
  (count) => ({ hound: count }), (count) => ({ shooter: count }), () => ({ saucer: 1 }), () => ({ spider: 1 }), (count) => ({ mimic: count }), () => ({ worm: 1 }), () => ({ knight: 1 }),
];

// Гравитационная пушка игрока. Урон — во сколько раз сильнее пули автомата
const CATCH_DISTANCE = 7;   // ближе этого поле останавливает заряды
const CATCH_ANGLE = 0.5;    // косинус половины угла поля
const SHIELD_DISTANCE = 1.8; // на таком расстоянии от глаз заряды отскакивают от щита
const SHIELD_ANGLE = 0.3;    // косинус половины угла щита
const BEAM_RANGE = 60;       // луч командира, метры
const BEAM_WIDTH = 0.26;
const BEAM_TICK = 0.2;       // раз в столько секунд он ранит
const BEAM_BURN = 1.6;      // урон за один раз — доля от урона обычного заряда: луч медленный, но убивает за пару секунд
const BEAM_RETURN = 0.8;     // отражённый щитом луч: во сколько раз сильнее пули за один раз
const RETURN_SPEED = 32;
const RETURN_POWERS = { bullet: 0.6 }; // пули паука слабее
const RETURN_POWER = 1.5;
const THROW_SPEED = 27;
const THROW_GRAVITY = 5;
const CRASH_POWER = 6;      // робот врезался в робота: достаётся обоим
const WALL_POWER = 4;       // робот врезался в стену или пол
const STUN_TIME = 1.2;
const SLASH_STUN = 0.6;     // столько робот не может ударить после попадания мечом игрока
const MIMIC_POWER = 5;      // взрыв обманки ранит и других роботов

// Робот-змей: ползёт под землёй, выныривает в случайном месте, стреляет и плюётся бомбами
const WORM_UNDER = 1.6;     // секунды под землёй, плюс до 1.5 случайных
const WORM_RISE = 0.6;
const WORM_UP = 6;
const WORM_BREAK_CHANCE = 0.4; // с такой вероятностью выныривает прямо под преградой
const WORM_RADIUS = 1;
const BOMB_PAUSE = 3;
const BOMB_FLIGHT = 1.3;    // секунды полёта: можно успеть отбежать
const BOMB_RADIUS = 3.2;

// Виды роботов. radius — полуширина, eye — высота глаз, patrol и hunt — скорости в м/с, turn — резкость поворота,
// gunHeight — на какой высоте пушки, flight — высота полёта, если робот летает, burrows — живёт под землёй,
// breaks — ломает преграды на ходу, summons — кого зовёт на помощь, tall — на сколько метров вытянут вверх и вниз от середины
const KINDS = {
  shooter: {
    health: 100, radius: 0.45, eye: 1.9, patrol: 1.8, hunt: 3.3, turn: 7,
    gun: LASER, gunHeight: 1.65, alert: 'robotAlert', build: buildShooter, animate: animateShooter,
  },
  hound: {
    health: 75, radius: 0.45, eye: 0.65, patrol: 2.6, hunt: 7.3, turn: 12,
    melee: BITE, alert: 'houndAlert', build: buildHound, animate: animateHound,
  },
  spider: {
    health: 100, radius: 0.65, eye: 1.8, patrol: 1.6, hunt: 3.8, turn: 6,
    gun: MACHINE_GUN, gunHeight: 1.5, melee: STRIKE, alert: 'spiderAlert', build: buildSpider, animate: animateSpider,
  },
  saucer: {
    health: 150, radius: 1.1, eye: FLIGHT_HEIGHT, patrol: 3, hunt: 5.5, turn: 5, flight: FLIGHT_HEIGHT,
    gun: SAUCER_GUN, gunHeight: FLIGHT_HEIGHT, alert: 'saucerAlert', build: buildSaucer, animate: animateSaucer,
  },
  worm: {
    // Радиус как у босса: такому же пути преграды не мешают, он их ломает
    health: 300, radius: 1.2, eye: 3, patrol: 0, hunt: 0, turn: 4, burrows: true,
    gun: WORM_GUN, gunHeight: 3.2, melee: STRIKE, alert: 'wormAlert', build: buildWorm, animate: animateWorm,
  },
  // Обманка: стоит под видом предмета, потом бежит и взрывается. Всё это в mimic.js
  mimic: {
    health: 75, radius: 0.45, eye: 1.55, patrol: 3, hunt: 6.6, turn: 10,
    alert: 'houndAlert', build: buildMimic, animate: animateMimic,
  },
  // Командир, самый сильный из обычных: броню сбивают по частям, как у босса корабля
  knight: {
    health: 200, radius: 0.65, eye: 2.5, patrol: 3.4, hunt: 7, turn: 9, isArmored: true, tall: 0.8, sword: KNIGHT_SWORD,
    alert: 'spiderAlert', build: buildKnight, animate: animateOverlord,
  },
  boss: {
    health: 2000, radius: 1.2, eye: 3.4, patrol: 2, hunt: 3.2, turn: 4, isBoss: true, breaks: true, summons: (count) => ({ hound: count }),
    gun: BOSS_GUN, gunHeight: 2.8, melee: SLAM, alert: 'bossAlert', build: buildBoss, animate: animateBoss,
  },
  // Босс города: сначала тарелка, а когда она упадёт — червь
  mothership: {
    health: 2200, radius: SHIP_RADIUS, eye: SHIP_FLIGHT, patrol: 3, hunt: 4, turn: 2, flight: SHIP_FLIGHT, isBoss: true,
    gunHeight: SHIP_FLIGHT, alert: 'bossAlert', build: buildMothership, animate: animateShip,
  },
  wormBoss: {
    health: 2200, radius: 1.2, eye: 2.6, patrol: 3, hunt: 6.5, turn: 5, isBoss: true, breaks: true,
    gunHeight: 2.6, melee: WORM_BITE, alert: 'wormAlert', build: buildWormBoss, animate: animateWormBoss,
  },
  // Босс корабля: семь волн сидит на троне, в восьмой дерётся мечом
  overlord: {
    health: 1300, radius: 1.2, eye: 5, patrol: 5, hunt: 11, turn: 10, isBoss: true, breaks: true, tall: 1.9, sword: OVERLORD_SWORD,
    summons: (count, turn) => OVERLORD_HELPERS[turn % OVERLORD_HELPERS.length](count), summonPause: 8,
    gunHeight: 3.6, alert: 'bossAlert', build: buildOverlord, animate: animateOverlord,
  },
};
// Во что превращается босс корабля. Прочность и броня у него при этом свои
const OVERLORD_FORMS = {
  human: KINDS.overlord,
  down: { ...KINDS.overlord, eye: 2.3 }, // лежит без ног
  ship: {
    ...KINDS.overlord, radius: SHIP_RADIUS, eye: 8.5, flight: 8.5, patrol: 3.5, hunt: 6, turn: 2.5, gunHeight: 8.5, breaks: false, tall: 0,
  },
  spider: {
    ...KINDS.overlord, eye: 3.4, patrol: 2, hunt: 3.6, turn: 4, gun: BOSS_GUN, gunHeight: 2.8, melee: SLAM, tall: 0.6,
  },
};
const FIGHT_SPEED = 2;

const SIGHT = 42;          // метры
const HEARING = 32;
const ALARM_RANGE = 18;    // робот, заметивший игрока, зовёт соседей
const NEAR = 6;            // ближе отходит назад
const FAR = 15;            // дальше подходит

const BOLT_LIFE = 3;
const BOLTS = 140;

// Червя ранят только в ядро. Взрывы и меч достают до ядра с такого расстояния, иначе сбивают ближнюю пластину
const CORE_BLAST = 1.6;
const CORE_SLASH = 4;

const GRAVITY = 16;
const UP = new THREE.Vector3(0, 1, 0);

const EYE_COLORS = Object.fromEntries(
  Object.entries({ patrol: '#7a1408', search: '#d04a14', hunt: '#d04a14', fight: '#c4220f' }).map(([state, color]) => [state, new THREE.Color(color)]),
);
const EYE_SPEED = 5;       // как быстро глаза меняют цвет: без рывков
const DEAD_EYES = '#1c0806';

const SPAWN_DISTANCE = 12; // метры: ближе к игроку робот не появится

export function createRobots({ scene, arena, player, effects, sound, bombs, onDamage, onSummon, onMeet = () => {}, onLeave = () => {} }) {
  // Карты проходов: широким роботам нужны свои
  let navigations = {};
  let mappedVersion = -1; // для какого состояния арены они построены
  const getStrongColliders = () => {
    const weak = new Set(arena.breakables.flatMap((item) => item.colliders));
    return arena.colliders.filter((box) => !weak.has(box));
  };

  function mapArena() {
    if (mappedVersion === arena.version) return;
    mappedVersion = arena.version;
    navigations = {};
    for (const { radius } of [KINDS.shooter, KINDS.hound, KINDS.spider]) {
      navigations[radius] ??= createNavigation(arena, radius + 0.1);
    }
    // Тарелки облетают только высокое: дома и столбы
    for (const { radius, flight } of [KINDS.saucer, KINDS.mothership]) {
      navigations[radius] = createNavigation(
        arena, radius + 0.1, () => arena.colliders.filter((box) => blocksFlight(box, flight)),
      );
    }
    // Босс ящики и машины не обходит, а ломает
    navigations[KINDS.boss.radius] = createNavigation(arena, KINDS.boss.radius + 0.1, getStrongColliders);
  }
  const group = new THREE.Group(); // цели для пуль игрока
  scene.add(group);
  const parts = createParts();

  let robots = [];
  const debris = createDebris(scene, arena);
  const { scatter } = debris;
  let difficulty = null; // приходит из rules.js
  let watcher = null;    // босс, который сидит на троне и пока не участвует в бою
  let beamChances = {};  // кого высаживают тарелки: { вид: доля }, тоже из rules.js

  const bolts = Array.from({ length: BOLTS }, () => {
    const mesh = new THREE.Mesh(parts.boltGeometry, parts.bolts.laser);
    mesh.visible = false;
    scene.add(mesh);
    // state: 'fly' — летит в игрока, 'frozen' — остановлен гравипушкой, 'returned' — летит обратно в роботов
    return { mesh, life: 0, damage: 0, state: 'fly', velocity: new THREE.Vector3() };
  });
  let nextBolt = 0;
  const beams = createBeams(scene);
  const beamCaster = new THREE.Raycaster();
  let guard = null;      // щит игрока, поднятый в этом кадре: { direction, target }
  let guardHits = [];    // где в него упирались лучи
  mapArena();
  const fireFrom = (node, gun, target) => {
    node.getWorldPosition(muzzle);
    fire(gun, target);
  };
  const cityBoss = createCityBoss({
    player, sound, effects, smash, crash, fireFrom,
    getDifficulty: () => difficulty,
    throwBomb: spitBomb, prepare,
  });
  const overlord = createOverlord({
    scene, player, sound, effects, smash, fireFrom,
    getDifficulty: () => difficulty,
    approach, setForm, controlForm, burn: burnBeam,
    prepare, showCharge,
    search: (robot) => walk(robot, robot.kind.hunt),
    lineIsClear, scatter, throwBomb: spitBomb,
    half: () => arena.half,
    navigation: () => navigations[KINDS.overlord.radius],
    openNextArmor, lieDown, blastArena,
  });

  const mimics = createMimics({
    scene, arena, group, player, sound, approach,
    search: (robot) => walk(robot, robot.kind.hunt),
    explode: explodeMimic,
    remove(item) {
      arena.lift(item);
      for (const collider of item.colliders) effects.eraseMarks(collider);
      refreshPaths([item.bounds]);
    },
  });

  const ray = new THREE.Ray();
  const hitPoint = new THREE.Vector3();
  const eye = new THREE.Vector3();
  const aim = new THREE.Vector3();
  const move = new THREE.Vector3();
  const waypoint = new THREE.Vector3();
  const muzzle = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const playerBox = new THREE.Box3();
  const center = new THREE.Vector3();

  // ---------- Зрение ----------

  // Расстояние до ближайшего препятствия на луче, но не дальше limit
  function distanceToWall(limit) {
    let nearest = limit;
    for (const box of arena.colliders) {
      if (ray.intersectBox(box, hitPoint)) nearest = Math.min(nearest, hitPoint.distanceTo(ray.origin));
    }
    return nearest;
  }

  function lineIsClear(from, to) {
    const distance = from.distanceTo(to);
    ray.origin.copy(from);
    ray.direction.copy(to).sub(from).divideScalar(distance);
    return distanceToWall(distance) >= distance;
  }

  function canSee(robot) {
    const { x, z } = robot.position;
    const dx = player.position.x - x;
    const dz = player.position.z - z;
    const distance = Math.hypot(dx, dz);
    if (distance > SIGHT) return false;
    // Спокойный робот видит только перед собой, вблизи — всё вокруг
    const facing = (Math.sin(robot.yaw) * dx + Math.cos(robot.yaw) * dz) / (distance || 1);
    if (robot.state === 'patrol' && distance > 4 && facing < 0.3) return false;
    eye.set(x, robot.kind.eye, z);
    aim.copy(player.position);
    aim.y += player.getEyeHeight();
    if (lineIsClear(eye, aim)) return true;
    aim.y = player.position.y + player.getEyeHeight() * 0.65;
    return lineIsClear(eye, aim);
  }

  // ---------- Поведение ----------

  function setState(robot, state) {
    if (robot.state === state) return;
    robot.state = state;
  }

  function setGoal(robot, x, z) {
    robot.goal.set(x, 0, z);
    robot.navigation.buildMap(robot.map, x, z);
    robot.stuckTime = 0;
  }

  // Робот узнал, где игрок, но сам его не видит
  function alert(robot, position) {
    if (robot.state === 'fight') return;
    setState(robot, 'hunt');
    robot.lastSeen.copy(position);
    setGoal(robot, position.x, position.z);
  }

  function notice(robot) {
    if (robot.state !== 'fight') {
      robot.windup = 0;
      // Игрок мелькнул за углом: робот его не забыл и продолжает, а не готовится заново
      if (robot.hiddenTime > CHARGE_KEEP) {
        robot.seenTime = 0;
        robot.burst = 0;
        sound[robot.kind.alert](robot.position);
      }
      setState(robot, 'fight');
      for (const other of robots) {
        if (other !== robot && other.position.distanceTo(robot.position) < ALARM_RANGE) {
          alert(other, player.position);
        }
      }
    }
    robot.lastSeen.copy(player.position);
  }

  function chooseNextPlace(robot) {
    if (robot.state === 'hunt') {
      setState(robot, 'search');
      robot.searches = 3;
    }
    if (robot.state === 'search' && robot.searches-- > 0) {
      robot.navigation.randomPoint(waypoint, robot.lastSeen.x, robot.lastSeen.z, 9);
    } else {
      setState(robot, 'patrol');
      robot.navigation.randomPoint(waypoint);
    }
    setGoal(robot, waypoint.x, waypoint.z);
  }

  function think(robot, dt) {
    robot.hiddenTime = robot.sees ? 0 : robot.hiddenTime + dt;
    robot.lookTimer -= dt;
    if (robot.lookTimer <= 0) {
      robot.lookTimer = 0.1;
      robot.sees = !robot.isHidden && canSee(robot);
      if (robot.sees) {
        notice(robot);
      } else if (robot.state === 'fight') {
        // Потерял из виду: идёт туда, где видел в последний раз
        setState(robot, 'hunt');
        setGoal(robot, robot.lastSeen.x, robot.lastSeen.z);
      }
    }

    move.set(0, 0, 0);
    if (robot.kind.burrows) {
      burrow(robot, dt);
      return;
    }
    if (robot.type === 'knight') {
      overlord.look(robot, dt);
      overlord.update(robot, dt);
      return;
    }
    if (robot.type === 'mimic') {
      mimics.update(robot, dt);
      return;
    }
    if (robot.type === 'mothership') {
      if (cityBoss.updateShip(robot, dt) || beam(robot, dt)) return;
      if (robot.state === 'fight') flyAround(robot, dt);
      else walk(robot, robot.kind.hunt);
      return;
    }
    if (robot.type === 'wormBoss') {
      if (robot.rise < 1) return;
      if (robot.state === 'fight') chase(robot, dt);
      else walk(robot, robot.kind.hunt);
      cityBoss.updateWorm(robot, dt);
      return;
    }
    if (robot.type === 'overlord') {
      overlord.look(robot, dt);
      if (robot.stage === 'wake') {
        overlord.wake(robot, arena.throne.landing, dt);
        return;
      }
      overlord.update(robot, dt);
      move.multiplyScalar(robot.haste);
      summon(robot, dt);
      return;
    }
    if (robot.kind.flight && (robot.cargo ? haul(robot, dt) : beam(robot, dt))) return;
    if (robot.state !== 'fight') walk(robot, robot.state === 'patrol' ? robot.kind.patrol : robot.kind.hunt);
    else if (robot.kind.flight) flyAround(robot, dt);
    else if (gunWorks(robot, 0) || gunWorks(robot, 1)) fight(robot, dt);
    else chase(robot, dt);
    move.multiplyScalar(robot.haste);
    if (robot.kind.summons) summon(robot, dt);
  }

  // Босс изредка зовёт подмогу, но не когда её и так много
  function summon(robot, dt) {
    robot.summonTimer -= dt;
    if (robot.summonTimer > 0) return;
    const { summons, summonPause = SUMMON_PAUSE } = robot.kind;
    robot.summonTimer = summonPause * (1 + Math.random() * 0.4);
    if (robots.length > 2) return;
    sound.bossAlert(robot.position);
    for (const helper of spawn(summons(difficulty.summon, robot.summonTurn++))) {
      helper.beamsLeft = 0; // вызванная тарелка сама никого не высаживает
      alert(helper, player.position);
    }
    onSummon(robot.type);
  }

  // Босс корабля меняет облик: другая модель, скорость, оружие и дорога
  function setForm(robot, name) {
    for (const { root, body } of Object.values(robot.forms)) (root === robot.root ? body : root).removeFromParent();
    const form = robot.forms[name];
    robot.root.add(name === 'human' ? robot.body : form.root);
    robot.form = name;
    robot.kind = OVERLORD_FORMS[name];
    robot.navigation = navigations[robot.kind.radius];
    robot.gun = robot.kind.gun;
    robot.guns = form.guns;
    robot.muzzles = form.muzzles;
    robot.gunParts = name === 'human' ? null : form.gunParts;
    robot.burst = robot.windup = 0;
    robot.shotTimer = 1;
    robot.bombTimer = 3;
    robot.velocity.set(0, 0, 0);
    setGoal(robot, player.position.x, player.position.z);
  }

  // Третья стадия: босс лежит и смотрит снизу, а руки теперь можно сбить
  function lieDown(robot) {
    robot.kind = OVERLORD_FORMS.down;
    for (const arm of robot.arms) {
      arm.node.traverse((object) => { if (object.isMesh && object.material !== robot.bladeMaterial) object.material = parts.red; });
    }
    paint(robot.core.node, parts.steel);
  }

  function paint(node, material) {
    node.traverse((object) => { if (object.isMesh) object.material = material; });
  }

  // Поведение в чужом облике
  function controlForm(robot, dt) {
    if (robot.form === 'ship') {
      if (robot.state === 'fight') flyAround(robot, dt);
      else walk(robot, robot.kind.hunt);
      cityBoss.fireShip(robot, robot.forms.ship, dt);
    } else if (robot.state !== 'fight') walk(robot, robot.kind.hunt);
    else if (gunWorks(robot, 0) || gunWorks(robot, 1)) fight(robot, dt);
    else chase(robot, dt);
  }

  // Можно ли тарелке высадить ещё одного: считаем и тех, кого прямо сейчас спускают другие
  function canBeam(robot) {
    if (robot.kind.isBoss) return robots.length - 1 <= difficulty.summon;
    const expected = robots.filter((other) => other.beaming && !other.hasLanded).length;
    return robot.beamsLeft > 0 && robots.length + expected < MAX_ROBOTS;
  }

  // Робот появляется в луче под тарелкой
  function land(robot) {
    const type = pickBeamType(robot.kind.isBoss ? SHIP_BEAM_CHANCES : beamChances);
    const landed = addRobot(type, robot.position.x, robot.position.z);
    if (!landed.kind.burrows) {
      landed.landing = LANDING_TIME;
      landed.landingHeight = robot.kind.flight - 1.5 - (landed.kind.flight ?? 0);
    }
    // Тарелка босса роботов не высаживает, только уносит укрытия: иначе их станет слишком много
    if (robot.kind.isBoss) landed.beamsLeft = 0;
    alert(landed, player.position);
    onSummon(robot.type);
  }

  // Высадка робота лучом. Возвращает true, пока тарелка этим занята
  function beam(robot, dt) {
    const { isBoss } = robot.kind;
    const pause = isBoss ? SHIP_BEAM_PAUSE : BEAM_PAUSE;
    robot.beamTimer -= dt;
    if (robot.beaming) {
      if (!robot.hasLanded && robot.beamTimer <= LANDING_TIME) {
        robot.hasLanded = true;
        robot.beamsLeft--;
        land(robot);
      }
      if (robot.beamTimer > 0) return true;
      robot.beaming = false;
      robot.beamTimer = pause + Math.random() * 4;
      return false;
    }
    if (robot.beamTimer > 0 || robot.state === 'patrol') return false;
    if (Math.random() > BEAM_CHANCE) {
      robot.beamTimer = pause / 2;
      return false;
    }
    if (isBoss && !canBeam(robot)) {
      robot.beamTimer = pause / 2;
      return false;
    }
    if (!isBoss && (!canBeam(robot) || Math.random() < HAUL_CHANCE)) {
      robot.beamTimer = HAUL_PAUSE + Math.random() * 2; // отсчёт пойдёт, когда тарелка избавится от груза
      chooseCargo(robot);
      return false;
    }
    // Под тарелкой должно хватать места даже для паука
    if (!navigations[KINDS.spider.radius].isFree(robot.position.x, robot.position.z)) return false;
    robot.beaming = true;
    robot.hasLanded = false;
    robot.beamTimer = BEAM_CHARGE + LANDING_TIME;
    sound.beam(robot.position);
    return true;
  }

  function pickBeamType(chances) {
    const types = Object.keys(chances);
    let left = Math.random() * types.reduce((sum, type) => sum + chances[type], 0);
    return types.find((type) => (left -= chances[type]) < 0) ?? types[0];
  }

  // Чаще всего тарелка забирает преграду, за которой прячется игрок
  function chooseCargo(robot) {
    const near = arena.breakables
      .map((item) => ({ item, distance: flatDistance(item, player.position) }))
      .filter(({ item, distance }) => distance < 16 && robots.every((other) => other.cargo?.item !== item))
      .sort((a, b) => a.distance - b.distance);
    if (near.length === 0 || arena.breakables.length < HAUL_LEAST) return;
    const { item } = near[Math.random() < 0.6 ? 0 : Math.floor(Math.random() * near.length)];
    robot.cargo = { item, phase: 'go', time: 0, height: 0 };
    setGoal(robot, item.x, item.z);
  }

  // Тарелка летит к преграде, поднимает её, несёт и ставит. Возвращает true, пока сама решает, куда лететь
  function haul(robot, dt) {
    const { cargo } = robot;
    const { item } = cargo;
    cargo.time += dt;
    if (cargo.phase === 'go') {
      if (cargo.time > HAUL_TIME || !arena.breakables.includes(item)) {
        robot.cargo = null;
        return false;
      }
      if (flatDistance(robot.position, item) < 2.6) {
        arena.lift(item);
        for (const collider of item.colliders) effects.eraseMarks(collider);
        scene.add(item.object);
        refreshPaths([item.bounds]);
        item.scale ??= item.object.scale.clone();
        const { min, max } = item.bounds;
        const radius = Math.min(Math.max(max.x - min.x, max.z - min.z) / 2, 2.4) + 0.5;
        Object.assign(cargo, { phase: 'lift', time: 0, x: item.x, z: item.z, size: 1, radius });
        sound.beam(robot.position);
        return true;
      }
      followPath(robot, robot.kind.hunt);
    } else {
      if (cargo.phase === 'fall') {
        fallCargo(robot, dt);
        return true;
      }
      // Груз подтягивается под тарелку, а если она решила его забрать — до самого люка, и уменьшается
      const isTaken = cargo.phase === 'take';
      cargo.height = Math.min(cargo.height + (isTaken ? 4.5 : 3.5) * dt, isTaken ? robot.kind.flight : HAUL_HEIGHT);
      const pull = 1 - Math.exp(-4 * dt);
      cargo.x += (robot.position.x - cargo.x) * pull;
      cargo.z += (robot.position.z - cargo.z) * pull;
      cargo.size = isTaken ? THREE.MathUtils.clamp((robot.kind.flight - cargo.height) / (robot.kind.flight - HAUL_HEIGHT), 0.02, 1) : 1;
      placeCargo(cargo, cargo.phase === 'aim' ? 0.07 : 0);

      if (cargo.phase === 'lift') {
        if (cargo.height < HAUL_HEIGHT) return true;
        Object.assign(cargo, { phase: Math.random() < THROW_CHANCE ? 'chase' : 'take', time: 0 });
      } else if (isTaken) {
        if (cargo.height < robot.kind.flight) return true;
        removeCargo(robot);
        robot.cargo = null;
        return false;
      } else if (cargo.phase === 'chase') {
        // Летит за игроком, пока не окажется над ним. Не догнала — забирает груз себе
        if (cargo.time > CHASE_TIME) cargo.phase = 'take';
        else if (flatDistance(robot.position, player.position) < 1.5) {
          Object.assign(cargo, { phase: 'aim', time: 0, x: robot.position.x, z: robot.position.z });
          cargo.mark = new THREE.Mesh(new THREE.RingGeometry(cargo.radius - 0.15, cargo.radius, 40).rotateX(-Math.PI / 2), parts.furyCore);
          cargo.mark.position.set(robot.position.x, 0.06, robot.position.z);
          scene.add(cargo.mark);
          sound.beam(robot.position);
        } else {
          if (flatDistance(robot.goal, player.position) > 1) setGoal(robot, player.position.x, player.position.z);
          followPath(robot, robot.kind.hunt * 1.25);
        }
      } else if (cargo.time > THROW_AIM) {
        Object.assign(cargo, { phase: 'fall', speed: 0 });
      }
    }
    robot.wantedYaw = Math.atan2(player.position.x - robot.position.x, player.position.z - robot.position.z);
    if (robot.state === 'fight') updateGun(robot, dt);
    return true;
  }

  // Груз висит на своей высоте. shake — на сколько метров дрожит: сейчас упадёт
  function placeCargo({ item, x, z, height, size }, shake) {
    item.object.scale.copy(item.scale).multiplyScalar(size);
    // Уменьшается к своей середине, а не к углу
    item.object.position.copy(item.base).sub(item.center).multiplyScalar(size).add(item.center);
    item.object.position.x += x - item.x + (Math.random() - 0.5) * shake;
    item.object.position.z += z - item.z + (Math.random() - 0.5) * shake;
    item.object.position.y += height;
  }

  // Сброшенный груз летит вниз. Красный круг на земле показывал, откуда уходить
  function fallCargo(robot, dt) {
    const { cargo } = robot;
    const { item } = cargo;
    cargo.speed += GRAVITY * dt;
    cargo.height -= cargo.speed * dt;
    if (cargo.height > 0) {
      placeCargo(cargo, 0);
      return;
    }
    hitPoint.set(cargo.x, 0.3, cargo.z);
    const isUnder = flatDistance(player.position, cargo) < cargo.radius && player.position.y < item.bounds.max.y;
    if (isUnder) player.damage(difficulty.slam);
    sound.crateBreak(hitPoint);
    effects.sparks(hitPoint, UP, 20);
    cargo.height = 0;
    dropCargo(robot);
  }

  function removeCargo({ cargo }) {
    cargo.item.object.scale.copy(cargo.item.scale);
    scene.remove(cargo.item.object);
    cargo.mark?.removeFromParent();
    cargo.mark?.geometry.dispose();
  }

  // Груз падает и разбивается
  function dropCargo(robot) {
    const { cargo } = robot;
    robot.cargo = null;
    if (!cargo || cargo.phase === 'go') return;
    removeCargo({ cargo });
    shatter(cargo.item, new THREE.Vector3(cargo.x, cargo.item.center.y + cargo.height, cargo.z));
    sound.partBreak(robot.position);
  }

  // ---------- Змей ----------

  function burrow(robot, dt) {
    robot.phaseTimer -= dt;
    const { position } = robot;
    if (robot.phase === 'under') {
      if (robot.phaseTimer > 0) return;
      chooseHole(robot);
      robot.phase = 'warn';
      robot.phaseTimer = WORM_WARN;
      robot.yaw = robot.wantedYaw = Math.atan2(player.position.x - position.x, player.position.z - position.z);
      sound.rumble(position);
    } else if (robot.phase === 'warn') {
      robot.dustTimer -= dt;
      if (robot.dustTimer <= 0) {
        robot.dustTimer = 0.1;
        hitPoint.set(position.x + (Math.random() - 0.5) * 1.6, 0.1, position.z + (Math.random() - 0.5) * 1.6);
        effects.sparks(hitPoint, UP, 6);
      }
      if (robot.phaseTimer > 0) return;
      robot.phase = 'up';
      robot.isHidden = false;
      robot.phaseTimer = WORM_UP;
      robot.bombTimer = 2.5;
      robot.burst = robot.charge = robot.spit.charge = 0;
      robot.isAiming = false;
      smash(position.x, position.z, WORM_RADIUS, position);
      if (flatDistance(position, player.position) < 1.9 && player.position.y < 2) player.damage(difficulty.strike);
    } else {
      const isSinking = robot.phaseTimer <= 0;
      robot.rise = THREE.MathUtils.clamp(robot.rise + (isSinking ? -dt : dt) / WORM_RISE, 0, 1);
      if (isSinking) {
        robot.windup = 0;
        if (robot.rise > 0) return;
        robot.phase = 'under';
        robot.isHidden = true;
        robot.sees = false;
        robot.phaseTimer = WORM_UNDER + Math.random() * 1.5;
        return;
      }
      const dx = player.position.x - position.x;
      const dz = player.position.z - position.z;
      if (!robot.sees) robot.phaseTimer -= dt; // игрока не видно — уходит раньше
      if (robot.rise < 1 || robot.state !== 'fight') return;
      robot.wantedYaw = Math.atan2(dx, dz);
      if (strike(robot, Math.hypot(dx, dz), dt)) return;
      // Стреляет и плюётся по очереди: по свечению в пасти ясно, что сейчас будет
      robot.bombTimer -= dt;
      const isSpitting = robot.burst <= 0 && !robot.isAiming && robot.bombTimer <= CHARGE_TIME;
      if (!isSpitting) {
        updateGun(robot, dt);
        robot.isAiming = robot.isCharging;
      }
      if (prepare(robot.spit, [robot.muzzles[0]], '#ff3518', 1.8, isSpitting && robot.sees, robot.bombTimer, dt)) {
        robot.bombTimer = BOMB_PAUSE;
        robot.root.updateMatrixWorld(true);
        robot.muzzles[0].getWorldPosition(muzzle);
        spitBomb(muzzle);
      }
    }
  }

  // Место для появления: случайное рядом с игроком или прямо под преградой
  function chooseHole(robot) {
    const { navigation, position } = robot;
    const isGood = ({ x, z }) => {
      const distance = Math.hypot(x - player.position.x, z - player.position.z);
      return distance > 5 && distance < 20 && navigation.isFree(x, z)
        && robots.every((other) => other === robot || other.kind.flight || flatDistance(other.position, { x, z }) > other.kind.radius + 1.4);
    };
    const covers = arena.breakables.filter(isGood);
    if (covers.length > 0 && Math.random() < WORM_BREAK_CHANCE) {
      const { x, z } = covers[Math.floor(Math.random() * covers.length)];
      position.set(x, 0, z);
      return;
    }
    for (let i = 0; i < 12; i++) {
      navigation.randomPoint(waypoint, player.position.x, player.position.z, 18);
      if (isGood(waypoint)) break;
    }
    position.set(waypoint.x, 0, waypoint.z);
  }

  // Бомба летит туда, где игрок стоит сейчас: красный круг показывает место
  function spitBomb(from) {
    const target = player.position.clone();
    const velocity = target.clone().sub(from).divideScalar(BOMB_FLIGHT);
    velocity.y += BOMB_GRAVITY * BOMB_FLIGHT / 2;
    sound.launch(from);
    bombs.throwBomb({
      from, velocity, target, radius: BOMB_RADIUS, color: '#ff3518',
      touches: (point) => point.distanceTo(aim.copy(player.position).setY(player.position.y + 0.9)) < 0.9,
      onExplode(point) {
        hurtPlayer(point, BOMB_RADIUS);
        smash(point.x, point.z, 1.2, point);
      },
    });
  }

  // Тарелка кружит рядом с игроком и стреляет на лету
  function flyAround(robot, dt) {
    const dx = player.position.x - robot.position.x;
    const dz = player.position.z - robot.position.z;
    if (flatDistance(robot.goal, player.position) > 16 || flatDistance(robot.goal, robot.position) < 1 || robot.stuckTime > 0.8) {
      robot.navigation.randomPoint(waypoint, player.position.x, player.position.z, 13);
      setGoal(robot, waypoint.x, waypoint.z);
    }
    followPath(robot, robot.kind.hunt);
    robot.wantedYaw = Math.atan2(dx, dz);
    if (robot.gun) updateGun(robot, dt);
  }

  function walk(robot, speed) {
    if (robot.position.distanceTo(robot.goal) < 0.9 || robot.stuckTime > 1.2) {
      chooseNextPlace(robot);
    }
    followPath(robot, speed);
    if (move.lengthSq() > 0) robot.wantedYaw = Math.atan2(move.x, move.z);
    robot.wantedPitch = 0;
  }

  function followPath(robot, speed) {
    robot.navigation.nextPoint(robot.map, robot.position.x, robot.position.z, robot.goal.x, robot.goal.z, waypoint);
    move.set(waypoint.x - robot.position.x, 0, waypoint.z - robot.position.z);
    // Клетка рядом с целью может быть чуть в стороне: считаем, что пришли
    if (move.length() < 0.15) {
      robot.stuckTime = Infinity;
      move.set(0, 0, 0);
    } else {
      move.setLength(speed);
    }
  }

  function fight(robot, dt) {
    const dx = player.position.x - robot.position.x;
    const dz = player.position.z - robot.position.z;
    const distance = Math.hypot(dx, dz) || 0.01;
    robot.wantedYaw = Math.atan2(dx, dz);
    aim.copy(player.position);
    aim.y += player.getEyeHeight() * 0.75;
    robot.wantedPitch = Math.atan2(aim.y - robot.kind.gunHeight, distance);
    if (robot.kind.melee && strike(robot, distance, dt)) return;

    if (robot.kind.isBoss && goBreakCrate(robot, dt)) {
      robot.stuckTime = 0;
    } else if (distance > FAR) {
      if (flatDistance(robot.goal, player.position) > 1.5) setGoal(robot, player.position.x, player.position.z);
      followPath(robot, FIGHT_SPEED * 1.3);
      robot.stuckTime = 0;
    } else {
      // Ходит боком и меняет сторону, чтобы в него было труднее попасть
      robot.strafeTimer -= dt;
      if (robot.strafeTimer <= 0) {
        robot.strafeTimer = 0.8 + Math.random() * 1.6;
        robot.strafe = Math.random() < 0.2 ? 0 : Math.random() < 0.5 ? 1 : -1;
      }
      const away = distance < NEAR && !robot.kind.melee ? -1 : 0; // паук не отступает
      move.set(dz * robot.strafe + dx * away, 0, -dx * robot.strafe + dz * away);
      if (move.lengthSq() > 0) {
        move.setLength(FIGHT_SPEED);
        const ahead = 0.35; // смотрим на треть секунды вперёд, чтобы не упираться в ящик
        if (!robot.navigation.isFree(robot.position.x + move.x * ahead, robot.position.z + move.z * ahead)) {
          robot.strafe *= -1;
          move.set(0, 0, 0);
        }
      }
    }

    updateGun(robot, dt);
  }

  // Готовит выстрел и показывает это у стволов nodes. owner — чей заряд копится в поле charge,
  // timer — сколько осталось до выстрела. Возвращает true, когда пора стрелять
  function prepare(owner, nodes, color, size, canFire, timer, dt) {
    const isCharging = canFire && timer <= CHARGE_TIME;
    owner.charge = THREE.MathUtils.clamp((owner.charge ?? 0) + (isCharging ? dt : -2 * dt) / CHARGE_TIME, 0, 1);
    if (owner.charge > 0) for (const node of nodes) showCharge(node, color, owner.charge, size);
    if (!isCharging || timer > 0 || owner.charge < 1) return false;
    owner.charge = 0;
    return true;
  }

  function showCharge(node, color, charge, size) {
    node.getWorldPosition(hitPoint);
    beams.charge(hitPoint, color, charge, size);
    effects.glow(hitPoint, color, 1.5 * charge * size, 3);
  }

  function updateGun(robot, dt) {
    const { gun } = robot;
    robot.seenTime += dt;
    robot.shotTimer -= dt;
    if (robot.burst <= 0) {
      const nodes = robot.kind.isBoss ? robot.muzzles.filter((node, i) => gunWorks(robot, i) && robot.muzzles.indexOf(node) === i) : [];
      // Готов стрелять, только когда заметил игрока, видит его и отдохнул. До тех пор держит заряд, а не копит его заново
      const wait = Math.max(robot.shotTimer, difficulty.reaction - robot.seenTime, robot.sees ? 0 : dt);
      const canFire = robot.sees ? difficulty.reaction - robot.seenTime <= CHARGE_TIME : robot.charge > 0 && robot.hiddenTime < CHARGE_KEEP;
      const isReady = prepare(robot, nodes, parts.bolts[gun.bolt].color, Math.max(1, gun.size), canFire, wait, dt);
      robot.isCharging = robot.charge > 0;
      if (!isReady) return;
    }
    if (robot.seenTime < difficulty.reaction || !robot.sees) return;
    if (robot.shotTimer <= 0) {
      if (robot.burst <= 0) robot.burst = gun.burst;
      shoot(robot);
      robot.burst--;
      // Опоздание вычитаем из следующей паузы: темп одинаков при любой частоте кадров
      const late = Math.max(robot.shotTimer, -dt);
      robot.shotTimer = late + (robot.burst > 0 ? gun.interval : (difficulty.pause + Math.random()) * (gun.rest ?? 1));
    }
  }

  // Босс то сражается, то идёт к ящику или машине, чтобы сломать. Возвращает true, пока идёт
  function goBreakCrate(robot, dt) {
    robot.cratePause -= dt;
    if (robot.cratePause > 0) return false;
    if (!arena.breakables.includes(robot.crate)) {
      // Чаще ближайший к себе, а иногда тот, за которым может прятаться игрок
      const { x, z } = Math.random() < 0.4 ? player.position : robot.position;
      const distanceTo = (crate) => Math.hypot(crate.x - x, crate.z - z);
      robot.crate = arena.breakables.reduce((best, crate) => (
        !best || distanceTo(crate) < distanceTo(best) ? crate : best
      ), null);
    }
    if (!robot.crate) return false;
    if (flatDistance(robot.goal, robot.crate) > 0.5) setGoal(robot, robot.crate.x, robot.crate.z);
    followPath(robot, robot.kind.hunt);
    return true;
  }

  function breakCrates(robot) {
    const { x, z } = robot.position;
    if (smash(x, z, robot.kind.radius + 0.15, robot.position)) robot.cratePause = CRATE_PAUSE + Math.random() * 3;
  }

  // Ломает все преграды, которых касается круг. Возвращает false, если ломать нечего
  function smash(x, z, radius, from) {
    const broken = arena.breakAround(x, z, radius);
    if (broken.length === 0) return false;
    const distance = Math.hypot(from.x - player.position.x, from.z - player.position.z);
    sound.crateBreak(distance);
    if (broken.some((item) => item.isMetal)) sound.partBreak(distance);
    for (const item of broken) {
      for (const collider of item.colliders) effects.eraseMarks(collider);
      shatter(item, item.center);
    }
    refreshPaths(broken.map((item) => item.bounds));
    return true;
  }

  // Взрывная волна сносит всё, до чего дошла. planks мало: ломается сразу весь зал
  function blastArena(from, radius) {
    const broken = arena.blast(from.x, from.z, radius);
    if (broken.length === 0) return;
    for (const item of broken) {
      for (const collider of item.colliders) effects.eraseMarks(collider);
      shatter(item, item.center, 3);
    }
    const nearest = Math.min(...broken.map((item) => flatDistance(item, player.position)));
    sound.crateBreak(nearest);
    sound.partBreak(nearest);
    refreshPaths(broken.map((item) => item.bounds));
  }

  // Обломки преграды разлетаются из точки center
  function shatter({ bounds, material }, center, planks = 10) {
    effects.sparks(center, UP, 20);
    const size = bounds.getSize(new THREE.Vector3());
    const piece = Math.min(size.x, size.z, 2);
    for (let i = 0; i < planks; i++) {
      const plank = new THREE.Mesh(parts.box, material);
      plank.scale.set(piece * 0.18, piece * 0.06, piece * (0.4 + Math.random() * 0.4));
      plank.position.copy(center);
      for (const axis of ['x', 'y', 'z']) plank.position[axis] += (Math.random() - 0.5) * size[axis] * 0.7;
      plank.rotation.set(Math.random() * 3, Math.random() * 3, 0);
      debris.add(plank, center);
    }
  }

  // Преграды исчезли или появились: роботы заново ищут дорогу
  function refreshPaths(changed) {
    for (const { min, max } of changed) {
      for (const navigation of Object.values(navigations)) navigation.update(min.x, max.x, min.z, max.z);
    }
    mappedVersion = arena.version;
    for (const robot of robots) setGoal(robot, robot.goal.x, robot.goal.z);
  }

  // Замах и удар вблизи. Возвращает true, пока робот занят ударом
  function strike(robot, distance, dt) {
    const { melee } = robot.kind;
    const canReach = (range) => distance < range && player.position.y < melee.height && robot.sees;
    robot.strikeTimer -= dt;

    if (robot.windup > 0) {
      robot.windup -= dt;
      // Глаза и корпус разгораются красным
      effects.glow(getCenter(robot, hitPoint), '#ff4a2a', 2 * getWindup(robot), 3);
      if (robot.windup > 0) return true;
      robot.strikeTimer = melee.pause;
      robot.lunge = 1;
      sound[melee.sound]();
      if (canReach(melee.range + 0.3)) player.damage(difficulty[melee.damage]);
      return true;
    }
    if (!canReach(melee.range)) return false;
    if (robot.strikeTimer <= 0) robot.windup = melee.windup;
    return true;
  }

  // Догоняет игрока, чтобы ударить: так ведёт себя собака и паук без пулемётов
  function chase(robot, dt) {
    const dx = player.position.x - robot.position.x;
    const dz = player.position.z - robot.position.z;
    const distance = Math.hypot(dx, dz);
    robot.wantedYaw = Math.atan2(dx, dz);
    if (!strike(robot, distance, dt)) approach(robot, 1);
  }

  // Идёт к игроку, пока не окажется на расстоянии nearest
  function approach(robot, nearest) {
    const dx = player.position.x - robot.position.x;
    const dz = player.position.z - robot.position.z;
    const distance = Math.hypot(dx, dz);
    robot.wantedYaw = Math.atan2(dx, dz);
    robot.stuckTime = 0;
    if (distance < Math.max(nearest, 2.5)) {
      if (distance > nearest) move.set(dx, 0, dz).setLength(robot.kind.hunt);
    } else {
      if (flatDistance(robot.goal, player.position) > 1) setGoal(robot, player.position.x, player.position.z);
      followPath(robot, robot.kind.hunt);
      robot.stuckTime = 0;
      if (move.lengthSq() > 0) robot.wantedYaw = Math.atan2(move.x, move.z);
    }
  }

  function shoot(robot) {
    const { gun } = robot;
    if (gunWorks(robot, 1 - robot.gunSide)) robot.gunSide = 1 - robot.gunSide;
    robot.recoil[robot.gunSide] = 1;
    robot.root.updateMatrixWorld(true);
    robot.muzzles[robot.gunSide].getWorldPosition(muzzle);

    fire(gun);
  }

  // Выстрел из точки muzzle: один заряд или веер
  function fire(gun, target = player.position) {
    const { fan = 1 } = gun;
    for (let i = 0; i < fan; i++) launchBolt(gun, (i - (fan - 1) / 2) * FAN_ANGLE, target);
    if (gun.sound) sound[gun.sound](muzzle);
  }

  // Заряд летит из muzzle туда, где стоит target, обычно это игрок. turn — отклонение в сторону для веера
  function launchBolt(gun, turn, target) {
    const bolt = bolts[nextBolt];
    nextBolt = (nextBolt + 1) % BOLTS;
    aim.copy(target);
    aim.y += player.getEyeHeight() * 0.75;
    bolt.velocity.copy(aim).sub(muzzle).normalize().applyAxisAngle(UP, turn);
    for (const axis of ['x', 'y', 'z']) {
      bolt.velocity[axis] += (Math.random() - 0.5) * 2 * difficulty.aimError * gun.spread;
    }
    bolt.velocity.setLength(gun.speed);
    bolt.damage = difficulty[gun.damage];
    bolt.state = 'fly';
    bolt.kind = gun.bolt;
    bolt.mesh.material = parts.bolts[gun.bolt];
    bolt.mesh.scale.setScalar(gun.size);
    bolt.life = BOLT_LIFE;
    bolt.mesh.position.copy(muzzle);
    bolt.mesh.lookAt(aim.copy(muzzle).add(bolt.velocity));
    bolt.mesh.visible = true;
  }

  // ---------- Движение ----------

  function applyMove(robot, dt) {
    const { position, kind: { radius, flight } } = robot;
    if (robot.kind.burrows || robot.isAirborne || robot.disguise) return 0; // змей стоит там, где вынырнул, а прыжок ведёт overlord.js
    const startX = position.x;
    const startZ = position.z;
    const blend = 1 - Math.exp(-8 * dt);
    robot.velocity.x += (move.x - robot.velocity.x) * blend;
    robot.velocity.z += (move.z - robot.velocity.z) * blend;
    position.x += robot.velocity.x * dt;
    position.z += robot.velocity.z * dt;

    for (const other of robots) {
      if (other !== robot && !other.isHidden && !other.caught && other.kind.flight === flight) pushAway(position, other.position, radius + other.kind.radius + 0.15, 0.5);
    }
    if (!flight && player.position.y < 1.6) pushAway(position, player.position, radius + 0.45, 1);
    if (robot.kind.breaks) breakCrates(robot);
    leaveWalls(position, radius, flight);

    const moved = Math.hypot(position.x - startX, position.z - startZ);
    if (move.lengthSq() > 0 && moved < move.length() * dt * 0.25) robot.stuckTime += dt;
    else if (robot.stuckTime !== Infinity) robot.stuckTime = 0;
    return moved;
  }

  function pushAway(position, from, distance, share) {
    const dx = position.x - from.x;
    const dz = position.z - from.z;
    const now = Math.hypot(dx, dz);
    if (now >= distance || now === 0) return;
    const push = (distance - now) * share / now;
    position.x += dx * push;
    position.z += dz * push;
  }

  // Круглый робот против прямоугольных предметов
  function leaveWalls(position, radius, flight) {
    for (const box of arena.colliders) {
      if (flight ? !blocksFlight(box, flight) : box.min.y > 1.7) continue;
      const nearX = THREE.MathUtils.clamp(position.x, box.min.x, box.max.x);
      const nearZ = THREE.MathUtils.clamp(position.z, box.min.z, box.max.z);
      const dx = position.x - nearX;
      const dz = position.z - nearZ;
      const distance = Math.hypot(dx, dz);
      if (distance >= radius) continue;
      if (distance > 0) {
        position.x = nearX + dx / distance * radius;
        position.z = nearZ + dz / distance * radius;
        continue;
      }
      // Центр внутри предмета: выходим через ближайшую сторону
      const exits = [
        ['x', box.min.x - radius], ['x', box.max.x + radius],
        ['z', box.min.z - radius], ['z', box.max.z + radius],
      ].sort((a, b) => Math.abs(a[1] - position[a[0]]) - Math.abs(b[1] - position[b[0]]));
      position[exits[0][0]] = exits[0][1];
    }
  }

  function animate(robot, moved, dt) {
    const blend = 1 - Math.exp(-robot.kind.turn * dt);
    const turn = Math.atan2(Math.sin(robot.wantedYaw - robot.yaw), Math.cos(robot.wantedYaw - robot.yaw));
    robot.yaw += turn * blend;
    robot.pitch += (robot.wantedPitch - robot.pitch) * blend;

    const speed = Math.min(moved / Math.max(dt, 0.001) / 2, 1);
    robot.stride += (speed - robot.stride) * blend;
    robot.jolt *= Math.exp(-10 * dt);
    robot.root.position.copy(robot.position);
    // По лучу робот спускается с высоты тарелки и вырастает до своего размера
    const landing = robot.landing / LANDING_TIME;
    robot.root.position.y = (robot.kind.flight ?? 0) - (robot.fall ?? 0) + landing * robot.landingHeight + robot.lift;
    robot.root.scale.setScalar(robot.scale * (1 - landing * 0.8));
    robot.root.rotation.set(robot.tilt, robot.yaw, 0, 'YXZ');
    // ready не сбрасывается с первым выстрелом, а держится всю очередь и плавно спадает
    const wantedReady = robot.burst > 0 ? 1 : robot.charge;
    robot.ready += (wantedReady - robot.ready) * (1 - Math.exp(-(wantedReady > robot.ready ? 14 : 5) * dt));
    robot.eyeColor.lerp(EYE_COLORS[robot.state], 1 - Math.exp(-EYE_SPEED * dt));
    const { eyeMaterial } = robot.forms?.[robot.form] ?? robot;
    eyeMaterial.color.copy(robot.eyeColor).lerp(CHARGED_EYES, Math.max(getWindup(robot), robot.ready));
    robot.kind.animate(robot, moved, dt);
  }

  // ---------- Заряды и детали ----------

  function updateBolts(dt) {
    const halfWidth = 0.35;
    playerBox.min.set(player.position.x - halfWidth, player.position.y, player.position.z - halfWidth);
    playerBox.max.set(
      player.position.x + halfWidth, player.position.y + player.getEyeHeight() + 0.1, player.position.z + halfWidth,
    );
    const held = getHeld();
    for (const bolt of bolts) {
      if (bolt.life <= 0) continue;
      if (bolt.state === 'frozen') {
        bolt.mesh.rotation.z += 5 * dt;
        continue;
      }
      bolt.life -= dt;
      const { position } = bolt.mesh;
      const step = bolt.velocity.length() * dt;
      ray.origin.copy(position);
      ray.direction.copy(bolt.velocity).normalize();
      let reach = distanceToWall(step);
      if (ray.direction.y < 0) reach = Math.min(reach, position.y / -ray.direction.y);
      const isReturned = bolt.state === 'returned';
      const hitsPlayer = !isReturned && (playerBox.containsPoint(position)
        || (ray.intersectBox(playerBox, hitPoint) && hitPoint.distanceTo(position) <= reach));
      const robot = isReturned ? findTouched(position, 0.4) : held && getGap(held, position) < 0.4 ? held : null;

      if (robot) {
        // Вернувшийся заряд попал в робота, или пойманный робот закрыл игрока собой
        bolt.life = 0;
        effects.sparks(position, normal.copy(ray.direction).negate(), 8);
        hitRobot(robot, position, RETURN_POWERS[bolt.kind] ?? RETURN_POWER);
      } else if (hitsPlayer) {
        bolt.life = 0;
        player.damage(bolt.damage);
      } else if (reach < step) {
        bolt.life = 0;
        position.addScaledVector(ray.direction, reach);
        effects.sparks(position, normal.copy(ray.direction).negate(), 5);
      } else {
        position.addScaledVector(ray.direction, step);
      }
      bolt.mesh.visible = bolt.life > 0;
      if (bolt.life > 0) effects.glow(position, bolt.mesh.material.color, 5 * bolt.mesh.scale.x, 5);
    }
  }

  // ---------- Луч командира ----------

  // Луч идёт из node в act.target. Его останавливают стены, щит и робот, которого игрок держит гравипушкой.
  // isWarning — пока только показывает, куда ударит
  function burnBeam(robot, node, act, isWarning, dt) {
    robot.root.updateMatrixWorld(true);
    const from = node.getWorldPosition(new THREE.Vector3());
    // Если клинок торчит сквозь укрытие или игрок подошёл ближе острия, луч начинается от самого робота
    eye.set(robot.position.x, from.y, robot.position.z);
    const reachOfBlade = Math.hypot(from.x - eye.x, from.z - eye.z);
    if (Math.hypot(player.position.x - eye.x, player.position.z - eye.z) < reachOfBlade || !lineIsClear(eye, from)) from.copy(eye);
    const heading = new THREE.Vector3().copy(act.target).sub(from).normalize();
    ray.origin.copy(from);
    ray.direction.copy(heading);
    let reach = distanceToWall(BEAM_RANGE);
    if (heading.y < 0) reach = Math.min(reach, from.y / -heading.y);

    let touched = null;
    const held = getHeld();
    if (held) {
      const along = getCenter(held, center).sub(from).dot(heading);
      const aside = Math.sqrt(Math.max(0, center.lengthSq() - along * along));
      if (along > 0 && along < reach && aside < held.kind.radius + BEAM_WIDTH) {
        reach = along;
        touched = held;
      }
    }
    const half = 0.35 + BEAM_WIDTH;
    playerBox.min.set(player.position.x - half, player.position.y, player.position.z - half);
    playerBox.max.set(player.position.x + half, player.position.y + player.getEyeHeight() + 0.1, player.position.z + half);
    let hitsPlayer = false;
    let isReflected = false;
    if (ray.intersectBox(playerBox, hitPoint)) {
      const distance = hitPoint.distanceTo(from);
      if (distance <= reach) {
        isReflected = Boolean(guard) && -heading.dot(guard.direction) > SHIELD_ANGLE;
        hitsPlayer = !isReflected;
        touched = null;
        reach = isReflected ? Math.max(0, distance - 1) : distance;
      }
    }
    const end = heading.clone().multiplyScalar(reach).add(from);
    const { size } = robot.kind.sword;
    if (isWarning) {
      showCharge(node, '#ff8a2a', act.charge, 2.4 * size);
      if (act.charge > 0.5) beams.draw(from, end, 'warning', act.charge * 2);
    } else {
      beams.draw(from, end, 'hot', 0.55 + size * 0.45);
      beams.charge(from, '#ff8a2a', 1, 2.4 * size);
      effects.glow(from, '#ff8a2a', 12, 7);
      effects.glow(end, '#ff8a2a', 12, 7);
    }
    if (isWarning) return;

    act.burn += dt;
    const isTick = act.burn >= BEAM_TICK;
    if (isTick) {
      act.burn -= BEAM_TICK;
      sound.beamHum(Math.min(from.distanceTo(player.position), end.distanceTo(player.position)));
      if (!hitsPlayer) effects.sparks(end, normal.copy(heading).negate(), 5);
      if (hitsPlayer) player.damage(Math.max(1, Math.round(difficulty.damage * BEAM_BURN * robot.kind.sword.burn)));
      if (touched) hitRobot(touched, end, 1);
    }
    if (isReflected) reflectBeam(end, isTick);
  }

  function reflectBeam(from, isTick) {
    const heading = guard.target.clone().sub(from).normalize();
    ray.origin.copy(from);
    ray.direction.copy(heading);
    let reach = distanceToWall(BEAM_RANGE);
    beamCaster.set(from, heading);
    beamCaster.far = reach;
    const [hit] = beamCaster.intersectObject(group, true);
    if (hit) reach = hit.distance;
    const end = heading.multiplyScalar(reach).add(from);
    beams.draw(from, end, 'returned');
    effects.glow(end, '#5fc8ff', 18, 8);
    if (!isTick) return;
    guardHits.push(from.clone());
    effects.sparks(end, UP, 6);
    hit?.object.userData.onShot?.(BEAM_RETURN);
  }

  // ---------- Гравитационная пушка ----------

  const getHeld = () => robots.find((robot) => robot.caught === 'held');
  const getMiddle = ({ kind }) => kind.flight ?? kind.eye * 0.6;
  const getCenter = (robot, out) => out.copy(robot.position).setY(getMiddle(robot) + robot.lift);

  // Робот, которого касается точка
  function findTouched(point, gap, except) {
    return robots.find((robot) => robot !== except && !robot.isHidden && !robot.caught && getGap(robot, point) < gap);
  }

  function hitRobot(robot, point, power, coreReach = CORE_BLAST) {
    const part = robot.scales && robot.stage !== 'ship' ? findWormPart(robot, point, coreReach) : isArmored(robot) ? findOpenPart(robot, point) : null;
    takeShot(robot, part, false, power);
  }

  function findWormPart(robot, point, coreReach) {
    const distanceTo = (part) => part.node.getWorldPosition(new THREE.Vector3()).distanceTo(point);
    if (distanceTo(robot.core) < coreReach) return robot.core;
    const [nearest] = robot.scales.filter((part) => part.health > 0).sort((a, b) => distanceTo(a) - distanceTo(b));
    return nearest ?? null;
  }

  // Удар мечом игрока: задевает всех, кто ближе reach и не дальше angle от взгляда. Возвращает, скольких задел
  function slash(origin, direction, reach, angle, power) {
    const chest = origin.clone().setY(origin.y - 0.5);
    const look = Math.atan2(direction.x, direction.z);
    let count = 0;
    for (const robot of [...robots]) {
      if (robot.isHidden || !robots.includes(robot)) continue;
      const gap = getGap(robot, chest);
      const turn = Math.atan2(robot.position.x - origin.x, robot.position.z - origin.z) - look;
      const isAhead = gap < 0.2 || Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) < angle;
      if (gap > reach || !isAhead || !lineIsClear(chest, getCenter(robot, center).clone())) continue;
      count++;
      if (!isArmored(robot) && robot.kind.melee) {
        robot.windup = 0; // удар робота сорвался
        robot.strikeTimer = Math.max(robot.strikeTimer, SLASH_STUN);
      }
      effects.sparks(getCenter(robot, center), UP, 14);
      hitRobot(robot, chest, power, CORE_SLASH);
    }
    return count;
  }

  // Ищет робота в прицеле. Возвращает 'grabbed', 'heavy' — такого не поднять, или null
  function grab(origin, direction, reach) {
    let best = null;
    let bestOffset = Infinity;
    for (const robot of watcher ? [...robots, watcher] : robots) {
      if (robot.isHidden || robot.landing > 0 || robot.unfold < 1 || robot.caught === 'thrown') continue;
      getCenter(robot, center).sub(origin);
      const along = center.dot(direction);
      if (along < 0 || along > reach) continue;
      const offset = Math.sqrt(Math.max(0, center.lengthSq() - along * along)) - robot.kind.radius;
      if (offset > 0.35 || offset >= bestOffset) continue;
      const distance = center.length();
      ray.origin.copy(origin);
      ray.direction.copy(center).divideScalar(distance);
      if (distanceToWall(distance) < distance - robot.kind.radius) continue;
      best = robot;
      bestOffset = offset;
    }
    if (!best) return null;
    if (isArmored(best) || best.kind.burrows) return 'heavy';
    dropCargo(best);
    best.beaming = false;
    best.windup = best.charge = 0;
    best.caught = 'held';
    return 'grabbed';
  }

  // Держит пойманного робота перед игроком. В out кладёт его середину. Возвращает false, если держать некого
  function carry(origin, direction, distance, dt, out) {
    const robot = getHeld();
    if (!robot) return false;
    ray.origin.copy(origin);
    ray.direction.copy(direction);
    const { radius } = robot.kind;
    out.copy(direction).multiplyScalar(Math.max(1, distanceToWall(distance + radius) - radius)).add(origin);
    out.y = Math.max(out.y, robot.kind.flight ? 0.8 : getMiddle(robot));
    getCenter(robot, center).lerp(out, 1 - Math.exp(-9 * dt));
    robot.position.set(center.x, 0, center.z);
    robot.lift = center.y - getMiddle(robot);
    out.copy(center);
    return true;
  }

  function throwHeld(target) {
    const robot = getHeld();
    if (!robot) return false;
    robot.caught = 'thrown';
    robot.caughtTime = 0;
    robot.velocity.copy(target).sub(getCenter(robot, center)).setLength(THROW_SPEED);
    robot.velocity.y += 0.6; // чуть выше: за время полёта он немного опустится
    return true;
  }

  // Останавливает заряды, которые летят в игрока спереди
  function freezeBolts(origin, direction) {
    for (const bolt of bolts) {
      if (bolt.life <= 0 || bolt.state !== 'fly') continue;
      center.copy(bolt.mesh.position).sub(origin);
      const distance = center.length();
      if (distance > CATCH_DISTANCE || center.dot(direction) < distance * CATCH_ANGLE) continue;
      bolt.state = 'frozen';
    }
  }

  // Отправляет остановленные заряды в точку target. Возвращает, сколько их было
  function releaseBolts(target) {
    const frozen = bolts.filter((bolt) => bolt.life > 0 && bolt.state === 'frozen');
    for (const bolt of frozen) sendBack(bolt, target);
    return frozen.length;
  }

  function sendBack(bolt, target) {
    bolt.state = 'returned';
    bolt.life = BOLT_LIFE;
    bolt.velocity.copy(target).sub(bolt.mesh.position).setLength(RETURN_SPEED);
    bolt.mesh.lookAt(target);
    bolt.mesh.material = parts.violet;
  }

  // Щит отбивает в точку target заряды, которые подлетели спереди. Возвращает места, где они отскочили
  function deflectBolts(origin, direction, target, dt) {
    guard = { direction: direction.clone(), target: target.clone() };
    const points = guardHits;
    guardHits = [];
    for (const bolt of bolts) {
      if (bolt.life <= 0 || bolt.state !== 'fly') continue;
      center.copy(bolt.mesh.position).sub(origin);
      const distance = center.length();
      // Быстрый заряд за кадр пролетает далеко, поэтому ловим его заранее
      if (distance > SHIELD_DISTANCE + bolt.velocity.length() * dt || center.dot(direction) < distance * SHIELD_ANGLE) continue;
      points.push(bolt.mesh.position.clone());
      sendBack(bolt, target);
    }
    return points;
  }

  // Робот висит в луче, летит после броска или приходит в себя на полу
  function updateCaught(robot, dt) {
    robot.caughtTime += dt;
    if (robot.caught === 'held') {
      robot.tilt = Math.sin(robot.caughtTime * 9) * 0.25;
    } else if (robot.caught === 'thrown') {
      robot.tilt += (1.3 - robot.tilt) * (1 - Math.exp(-10 * dt));
      robot.velocity.y -= THROW_GRAVITY * dt;
      getCenter(robot, center);
      const step = robot.velocity.length() * dt;
      ray.origin.copy(center);
      ray.direction.copy(robot.velocity).normalize();
      let reach = distanceToWall(step + 0.4);
      if (ray.direction.y < 0) reach = Math.min(reach, Math.max(0, center.y - 0.3) / -ray.direction.y);
      const isStopped = reach < step + 0.4 || robot.caughtTime > 3;
      center.addScaledVector(ray.direction, Math.min(step, Math.max(0, reach - 0.4)));
      robot.position.set(center.x, 0, center.z);
      robot.lift = center.y - getMiddle(robot);
      const other = findTouched(center, robot.kind.radius + 0.25, robot);
      if (other || isStopped) hitWithRobot(robot, other);
    } else {
      robot.tilt *= Math.exp(-6 * dt);
      if (robot.kind.flight) robot.lift *= Math.exp(-3 * dt);
      else {
        robot.fallSpeed += GRAVITY * dt;
        robot.lift = Math.max(0, robot.lift - robot.fallSpeed * dt);
      }
      if (robot.caughtTime < STUN_TIME || Math.abs(robot.lift) > 0.1) return;
      robot.caught = null;
      robot.tilt = robot.lift = 0;
    }
  }

  // Брошенный робот врезался в другого или в стену
  function hitWithRobot(robot, other) {
    const point = center.clone();
    robot.caught = 'stunned';
    robot.caughtTime = robot.fallSpeed = 0;
    robot.velocity.set(0, 0, 0);
    if (robot.type === 'mimic') {
      explodeMimic(robot);
      return;
    }
    // Мог застрять там, куда роботы не ходят, например на возвышении
    if (!robot.navigation.isFree(robot.position.x, robot.position.z)) {
      robot.navigation.randomPoint(waypoint, robot.position.x, robot.position.z, 5);
      robot.position.set(waypoint.x, 0, waypoint.z);
    }
    effects.sparks(point, UP, 25);
    sound.strike();
    if (other) hitRobot(other, point, CRASH_POWER);
    if (robots.includes(robot)) takeShot(robot, null, false, other ? CRASH_POWER : WALL_POWER);
  }

  // Обманка добежала до игрока, или её бросили гравипушкой
  function explodeMimic(robot) {
    const point = robot.position.clone().setY(0.9 + robot.lift);
    destroy(robot);
    bombs.blast(point, MIMIC_BLAST);
    hurtPlayer(point, MIMIC_BLAST);
    smash(point.x, point.z, 1.2, point);
    blast(point, MIMIC_BLAST, MIMIC_POWER);
    onLeave();
  }

  // Урон игроку от взрыва. За укрытием он не страшен
  function hurtPlayer(point, radius) {
    aim.copy(player.position);
    aim.y += player.getEyeHeight() * 0.7;
    const distance = point.distanceTo(aim);
    eye.copy(point);
    eye.y += 0.3;
    if (distance < radius && lineIsClear(eye, aim)) {
      player.damage(Math.round(difficulty.bomb * (1 - 0.6 * distance / radius)));
    }
  }

  // Взрыв ранит роботов. power — во сколько раз урон в центре больше урона пули, на краю он вдвое меньше
  function blast(point, radius, power) {
    for (const robot of [...robots]) {
      if (robot.isHidden || !robots.includes(robot)) continue;
      const distance = Math.max(0, getGap(robot, point));
      if (distance > radius) continue;
      hitRobot(robot, point, power * (1 - 0.5 * distance / radius));
    }
  }

  function destroy(robot) {
    if (robot.type === 'mimic') mimics.clear(robot);
    robots = robots.filter((other) => other !== robot);
    dropCargo(robot);
    robot.ray?.removeFromParent(); // луч гаснет, а не разлетается
    robot.mound?.removeFromParent();
    robot.eyeMaterial.color.set(DEAD_EYES);
    scatter(robot.root);
    group.remove(robot.root);
    hitPoint.copy(robot.position);
    hitPoint.y = robot.kind.flight ?? robot.kind.eye * 0.7;
    normal.set(0, 1, 0);
    effects.sparks(hitPoint, normal, 45);
    effects.flash(hitPoint, true);
    sound.explosion(robot.position);
  }

  // Вызывается оружием, когда пуля попала в деталь робота
  function takeShot(robot, part, isHead, power) {
    if (robot.health <= 0) return;
    if (robot.stage === 'sit' || robot.stage === 'wake') {
      // Босс на троне неуязвим
      sound.clank(robot.position);
      onDamage({ blocked: true });
      return;
    }
    const isDeadly = power === Infinity;
    const damage = isDeadly ? DEADLY_BOSS_DAMAGE : (isHead ? HEAD_DAMAGE : BODY_DAMAGE) * power;
    const target = isDeadly && !robot.kind.isBoss ? robot : isArmored(robot) ? getBossTarget(robot, part) : getTarget(robot, part);
    if (!target) {
      // Попали туда, где его не пробить
      sound.clank(robot.position);
      onDamage({ blocked: true });
      return;
    }
    if (robot.stage === 'crash') return;
    target.health = isDeadly && target === robot && !robot.kind.isBoss ? 0 : target.health - damage;
    robot.jolt = robot.kind.isBoss ? 0.3 : 1;
    const isCrashing = robot.type === 'mothership' && robot.health <= 0; // дальше бой продолжит червь
    const destroyed = robot.health <= 0 && !isCrashing;
    const broken = target !== robot && target.health <= 0;
    if (broken) {
      if (target.node) {
        target.node.getWorldPosition(hitPoint);
        scatter(target.node);
      } else {
        hitPoint.copy(robot.root.position); // подбит чужой облик босса
      }
      effects.sparks(hitPoint, normal.set(0, 1, 0), 20);
      sound.partBreak(robot.position);
      if (isArmored(robot) && !target.isScale) openNextArmor(robot);
    }
    const torn = isFolded(robot) && tearOff(robot, part, damage);
    if (isCrashing) cityBoss.startCrash(robot, findRoof(robot.position));
    if (target === robot && robot.chest && robot.isFurious === false && robot.health <= robot.coreHealth * BOSS_FURY) {
      enrage(robot);
    }
    if (destroyed) destroy(robot);
    else alert(robot, player.position);
    onDamage({ destroyed, broken: torn || (broken && !target.isScale), isHead, type: robot.type, position: robot.position });
    // Без босса вызванные им роботы ломаются
    if (destroyed && robot.kind.isBoss) overlord.hideMarks();
    if (destroyed && robot.kind.isBoss) for (const other of [...robots]) destroy(other);
  }

  // Урон принимает пулемёт, в который попали, иначе броня, а без неё — сам робот
  function getTarget(robot, part) {
    if (robot.type === 'worm') return getWormTarget(robot, part);
    if (part?.health > 0) return part;
    return robot.armor?.health > 0 ? robot.armor : robot;
  }

  // Червя ранят в ядро, а пластины с его тела просто отваливаются
  function getWormTarget(robot, part) {
    if (part === robot.core) return robot;
    return part?.isScale && part.health > 0 ? part : null;
  }

  // У босса пробить можно только нужную часть. null — попадание впустую
  function getBossTarget(robot, part) {
    if (isChanging(robot)) return null;
    // В чужом облике босса можно бить куда угодно, но прочность у него своя
    if (isFolded(robot)) return robot.shells[robot.form].health > 0 ? robot.shells[robot.form] : null;
    if (!part) return null;
    if (part.isScale || robot.type === 'wormBoss') return getWormTarget(robot, part);
    if (robot.arms?.includes(part)) return robot.bossPhase === 3 && part.health > 0 ? part : null;
    if (part === robot.core) return isCoreOpen(robot) ? robot : null;
    if (part === robot.chest && robot.outerParts.some((outer) => outer.health > 0)) return null;
    if (part.shield?.health > 0) return part.shield; // пушка закрыта бронёй руки
    return part.health > 0 ? part : null;
  }

  // В чужом облике урон идёт и в общую прочность, и в деталь, куда попали: сломанная отваливается
  function tearOff(robot, part, damage) {
    const piece = part?.shield?.health > 0 ? part.shield : part;
    if (!(piece?.health > 0) || !robot.forms[robot.form].breakables.includes(piece)) return false;
    piece.health -= damage;
    if (piece.health > 0) return false;
    // Сбито всё — облик подбит
    if (robot.forms[robot.form].breakables.every(({ health }) => health <= 0)) robot.shells[robot.form].health = 0;
    piece.node.getWorldPosition(hitPoint);
    scatter(piece.node);
    effects.sparks(hitPoint, normal.set(0, 1, 0), 20);
    sound.partBreak(robot.position);
    return true;
  }

  function isCoreOpen(robot) {
    if (robot.arms) return robot.bossPhase === 3 && robot.arms.every((arm) => arm.health <= 0);
    return robot.chest ? robot.chest.health <= 0 : robot.stage !== 'ship';
  }

  // Тарелка упала: преграды под ней разбиты, а из обломков выбирается червь
  function crash(robot) {
    const { x, z } = robot.position;
    robots = robots.filter((other) => other !== robot);
    for (const node of robot.segments) node.removeFromParent();
    robot.mark.removeFromParent();
    robot.ray.removeFromParent();
    scatter(robot.root);
    group.remove(robot.root);
    hitPoint.set(x, robot.groundHeight + 1, z);
    effects.sparks(hitPoint, UP, 60);
    effects.flash(hitPoint, true);
    sound.explosion(robot.position);
    if (robot.groundHeight === 0) {
      smash(x, z, SHIP_RADIUS, robot.position);
      if (flatDistance(robot.position, player.position) < SHIP_RADIUS + 1) player.damage(difficulty.slam);
    }
    const navigation = navigations[KINDS.wormBoss.radius];
    if (navigation.isFree(x, z)) waypoint.set(x, 0, z);
    else navigation.randomPoint(waypoint, x, z, 9);
    const worm = addRobot('wormBoss', waypoint.x, waypoint.z);
    worm.maxHealth = robot.maxHealth;
    // Сбитые пластины заново не вырастают
    robot.scales.forEach((scale, i) => {
      if (scale.health > 0) return;
      worm.scales[i].health = 0;
      worm.scales[i].node.clear();
    });
  }

  // Высота крыши под точкой, 0 — внизу улица
  function findRoof({ x, z }) {
    return arena.colliders.reduce((height, { min, max }) => (
      min.y < 1 && max.y > 3 && x > min.x && x < max.x && z > min.z && z < max.z ? Math.max(height, max.y) : height
    ), 0);
  }

  // Ближайшая к взрыву часть босса, которую сейчас можно пробить
  function findOpenPart(robot, point) {
    const open = isFolded(robot)
      ? robot.forms[robot.form].breakables.filter((part) => part.health > 0)
      : [...robot.outerParts, ...(robot.arms ?? []), robot.chest, robot.core].filter((part) => part && getBossTarget(robot, part));
    const distanceTo = (part) => part.node.getWorldPosition(new THREE.Vector3()).distanceTo(point);
    return open.reduce((best, part) => (!best || distanceTo(part) < distanceTo(best) ? part : best), null);
  }

  function openNextArmor(robot) {
    if (robot.type === 'mothership') {
      if (robot.outerParts.some((part) => part.health > 0)) return;
      cityBoss.releaseWorm(robot);
      makeTarget(robot, robot.wormGroup);
      return;
    }
    if (robot.chest.health <= 0 && robot.kind.sword) {
      if (robot.arms && isCoreOpen(robot)) paint(robot.core.node, parts.core);
      sound.bossAlert(robot.position);
    } else if (robot.chest.health <= 0) {
      // Ядро открыто: босс достаёт новые пушки и ускоряется
      robot.body.add(robot.cannons.group);
      robot.gun = BOSS_CANNON;
      robot.guns = robot.cannons.guns;
      robot.muzzles = robot.cannons.muzzles;
      robot.gunParts = null;
      robot.haste = BOSS_HASTE;
      robot.burst = 0;
      robot.shotTimer = BOSS_RISE_TIME;
      sound.bossAlert(robot.position);
    } else if (robot.outerParts.every((part) => part.health <= 0)) {
      // Нагрудник стал уязвимым и краснеет, как и вся броня, которую можно сбить
      paint(robot.chest.node, parts.red);
    }
  }

  // Последняя стадия: ядро краснеет, босс быстрее бегает и чаще стреляет широким веером
  function enrage(robot) {
    robot.isFurious = true;
    if (robot.type !== 'overlord') {
      robot.gun = BOSS_FURY_CANNON;
      robot.haste = BOSS_FURY_HASTE;
    }
    paint(robot.core.node, parts.furyCore);
    sound.bossAlert(robot.position);
  }

  function prepareBoss(robot) {
    const scale = difficulty.bossHealth;
    robot.health *= scale;
    robot.coreHealth = robot.health;
    robot.isFurious = false;
    for (const part of getBossParts(robot)) part.health *= scale;
    for (const form of Object.values(robot.forms ?? {})) for (const part of form.breakables ?? []) part.health *= scale;
    robot.shellHealth = robot.shells?.ship.health;
    // Прочность червя, который выйдет из упавшей тарелки, видна в полоске с самого начала
    if (robot.type === 'mothership') robot.reserve = { health: KINDS.wormBoss.health * scale };
    robot.maxHealth = getBossHealth(robot);
    alert(robot, player.position);
  }

  // Детали внутри node начинают принимать пули
  function makeTarget(robot, node) {
    node.traverse((object) => {
      if (!object.isMesh) return;
      const { part, head = false } = object.userData;
      object.userData.onShot = (power) => takeShot(robot, part, head, power);
    });
  }

  function addRobot(type, x, z) {
    const robot = createRobot(type, x, z);
    join(robot);
    return robot;
  }

  // Робот вступает в бой
  function join(robot) {
    robots.push(robot);
    if (robot.kind.isBoss) prepareBoss(robot);
    onMeet(robot.type);
  }

  // Сажает босса на трон, если он есть на этой арене
  function seatWatcher() {
    if (watcher) group.remove(watcher.root);
    watcher = null;
    overlord.hideMarks();
    if (!arena.throne) return;
    const { x, y, z } = arena.throne;
    watcher = createRobot('overlord', x, z);
    watcher.lift = y;
    animate(watcher, 0, 0);
  }

  function createRobot(type, x, z) {
    const kind = KINDS[type];
    const navigation = navigations[kind.radius];
    const robot = {
      ...kind.build(parts),
      type,
      kind,
      gun: kind.gun,
      navigation,
      position: new THREE.Vector3(x, 0, z),
      velocity: new THREE.Vector3(),
      goal: new THREE.Vector3(),
      lastSeen: new THREE.Vector3(x, 0, z),
      map: navigation.createMap(),
      state: '',
      health: kind.health,
      scale: 1,
      yaw: Math.atan2(-x, -z), wantedYaw: Math.atan2(-x, -z),
      pitch: 0, wantedPitch: 0,
      sees: false, seenTime: 0, lookTimer: Math.random() * 0.1,
      shotTimer: 0, burst: 0, charge: 0, ready: 0, hiddenTime: Infinity, eyeColor: EYE_COLORS.patrol.clone(), spit: { charge: 0 }, gunSide: 0, recoil: [0, 0],
      strafe: 1, strafeTimer: 0, searches: 0, stuckTime: 0,
      step: 0, stride: 0, jolt: 0, windup: 0, strikeTimer: 0, lunge: 0,
      haste: 1, summonTimer: SUMMON_FIRST, summonTurn: 0,
      crate: null, cratePause: CRATE_PAUSE,
      isHidden: Boolean(kind.burrows), phase: 'under', phaseTimer: WORM_UNDER, rise: 0, dustTimer: 0, bombTimer: 0,
      cargo: null, landing: 0, landingHeight: 0,
      // Что делает с ним гравипушка: 'held', 'thrown', 'stunned' или null. lift — высота над обычным местом
      caught: null, caughtTime: 0, fallSpeed: 0, lift: 0, tilt: 0, isAirborne: false,
      beaming: false, hasLanded: false, beamTimer: (kind.isBoss ? SHIP_BEAM_PAUSE : BEAM_FIRST) + Math.random() * 3, beamsLeft: BEAM_LIMIT,
    };
    robot.scale = robot.root.scale.x;
    assemble(robot);
    setState(robot, 'patrol');
    navigation.randomPoint(waypoint);
    setGoal(robot, waypoint.x, waypoint.z);
    makeTarget(robot, robot.root);
    if (robot.forms) {
      makeTarget(robot, robot.newLegs);
      makeTarget(robot, robot.launchers.group);
      // Облики читают всё общее у самого робота
      robot.forms.human = robot;
      for (const form of [robot.forms.ship, robot.forms.spider]) {
        Object.setPrototypeOf(form, robot);
        makeTarget(robot, form.root);
      }
    }
    animate(robot, 0, 0);
    group.add(robot.root);
    return robot;
  }

  // Склеивает детали. Некоторые части модели появятся на роботе только потом, их берём отдельно
  function assemble(robot) {
    const { root, newLegs, launchers, wormGroup, cannons, forms = {}, plates } = robot;
    const extra = Object.values(forms).filter((form) => form.root !== root).flatMap((form) => [form.root, form.wormGroup, form.cannons?.group]);
    [root, newLegs, launchers?.group, wormGroup, cannons?.group, ...extra].forEach((node, i) => {
      if (node) mergePieces(node, `${robot.type} ${i}`, plates);
    });
  }

  // counts — сколько роботов каждого вида, например { shooter: 3, hound: 1 }
  function spawn(counts) {
    if (counts.overlord) {
      const boss = watcher;
      watcher = null;
      boss.stage = 'wake';
      join(boss);
      return [boss];
    }
    const types = Object.entries(counts).flatMap(([type, count]) => Array(count).fill(type));
    // Подальше от игрока и не друг в друге
    const places = arena.robotSpawns
      .map(([x, z]) => ({ x, z, distance: Math.hypot(x - player.position.x, z - player.position.z) }))
      .filter((place) => place.distance >= SPAWN_DISTANCE)
      .filter((place) => robots.every((r) => (
        Math.hypot(r.position.x - place.x, r.position.z - place.z) > r.kind.radius + 1
      )))
      .sort((a, b) => b.distance - a.distance);
    const added = [];
    for (const type of types) {
      const item = type === 'mimic' ? mimics.findItem(robots) : undefined;
      if (item) {
        const mimic = addRobot(type, item.x, item.z);
        mimics.hide(mimic, item);
        added.push(mimic);
        continue;
      }
      // Широкому роботу подходит не каждое место
      const { isFree } = navigations[KINDS[type].radius];
      const index = places.findIndex(({ x, z }) => isFree(x, z));
      if (index < 0) continue;
      const [{ x, z }] = places.splice(index, 1);
      added.push(addRobot(type, x, z));
    }
    return added;
  }

  function clearBolts() {
    for (const bolt of bolts) {
      bolt.life = 0;
      bolt.mesh.visible = false;
    }
  }

  return {
    group,
    grab, carry, throwHeld, freezeBolts, releaseBolts, deflectBolts,
    getHeldRoot: () => getHeld()?.root ?? null,
    clearBolts,
    // Сколько роботов на арене: всех или одного вида
    count: (type) => (type ? robots.filter((robot) => robot.type === type).length : robots.length),
    setDifficulty(settings) {
      difficulty = settings;
    },
    setBeamChances(chances) {
      beamChances = chances;
    },

    // Свободная точка пола не дальше distance от (x, z)
    findPlace(x, z, distance) {
      navigations[KINDS.shooter.radius].randomPoint(waypoint, x, z, distance);
      return { x: waypoint.x, z: waypoint.z };
    },

    // Куда упадёт предмет из робота: на то же место, а если туда не дойти — рядом
    findDrop({ x, z }) {
      return navigations[KINDS.shooter.radius].isFree(x, z) ? { x, z } : this.findPlace(x, z, 4);
    },

    spawn,

    // Что показать в полоске босса, или null, если его нет. share — сколько прочности осталось, от 0 до 1
    getBoss() {
      const boss = robots.find((robot) => robot.kind.isBoss);
      if (!boss) return null;
      return { share: getBossHealth(boss) / boss.maxHealth, stage: getBossStage(boss) };
    },

    // Касается ли точка робота: по этому граната узнаёт, что попала
    touches: (point) => robots.some((robot) => !robot.isHidden && getGap(robot, point) < 0.5),

    blast,
    slash,

    // Выстрел игрока слышно: ближние роботы идут на звук
    hear(position, range = HEARING) {
      for (const robot of robots) {
        if (robot.position.distanceTo(position) > range) continue;
        if (robot.state === 'hunt' && flatDistance(robot.goal, position) < 2) continue;
        alert(robot, position);
      }
    },

    update(dt) {
      beams.clear();
      for (const robot of [...robots]) {
        if (!robots.includes(robot)) continue; // сломан раньше в этом же кадре
        if (robot.caught) {
          updateCaught(robot, dt);
          if (robots.includes(robot)) animate(robot, 0, dt);
          continue;
        }
        if (robot.landing > 0) {
          robot.landing = Math.max(0, robot.landing - dt);
          move.set(0, 0, 0);
        } else {
          robot.isCharging = false;
          think(robot, dt);
          if (!robot.isCharging) robot.charge = Math.max(0, robot.charge - 2 * dt / CHARGE_TIME);
          if (!robots.includes(robot)) continue; // отражённый луч сломал его самого
        }
        animate(robot, applyMove(robot, dt), dt);
      }
      if (watcher) {
        overlord.look(watcher, dt);
        animate(watcher, 0, dt);
      }
      guard = null;
      updateBolts(dt);
      debris.update(dt);
    },

    reset() {
      for (const robot of robots) {
        group.remove(robot.root);
        if (robot.cargo && robot.cargo.phase !== 'go') removeCargo(robot);
        if (robot.type === 'mimic') mimics.clear(robot);
      }
      debris.clear();
      clearBolts();
      beams.clear();
      guardHits = [];
      robots = [];
      arena.restore();
      mapArena();
      seatWatcher();
    },
  };
}

// Расстояние по полу: игрок может стоять на ящике
function flatDistance(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

// Сколько метров от точки до робота. У червя, который висит под тарелкой, голова далеко от её середины
function getGap(robot, point) {
  const { position, kind } = robot;
  const middle = (kind.flight ?? kind.eye * 0.6) + robot.lift;
  const height = Math.max(0, Math.abs(middle - point.y) - (kind.tall ?? 0));
  const gap = Math.hypot(position.x - point.x, height, position.z - point.z) - kind.radius;
  return robot.stage === 'worm' ? Math.min(gap, robot.head.distanceTo(point) - 0.9) : gap;
}

// Бьётся ли робот по частям: боссы и командир
function isArmored({ kind }) {
  return Boolean(kind.isBoss || kind.isArmored);
}

// Прямо сейчас превращается, падает или теряет ноги
function isChanging(robot) {
  return ['change', 'fall', 'collapse'].includes(robot.act?.name);
}

// Превратился ли босс корабля в кого-то другого
function isFolded(robot) {
  return Boolean(robot.forms) && robot.form !== 'human';
}

// Пулемёты паука можно отстрелить, у остальных пушки не ломаются
function gunWorks(robot, side) {
  if (!robot.gun) return false;
  return !robot.gunParts || robot.gunParts[side].health > 0;
}

function getBossStage(boss) {
  if (boss.type === 'wormBoss') return 'rage';
  if (boss.type === 'mothership') return boss.stage;
  if (boss.stage === 'wake') return 'wake';
  if (isChanging(boss)) return 'change';
  if (isFolded(boss)) return boss.form === 'ship' ? 'flying' : 'spider';
  if (boss.bossPhase === 3 && boss.arms.some((arm) => arm.health > 0)) return 'arms';
  if (boss.isFurious) return 'fury';
  if (boss.chest.health <= 0) return 'core';
  return boss.outerParts.some((part) => part.health > 0) ? 'armor' : 'chest';
}

// Всё, что у босса сбивают, кроме него самого
function getBossParts({ outerParts, chest, arms = [], shells = {} }) {
  return [...outerParts, chest, ...arms, ...Object.values(shells)].filter(Boolean);
}

function getBossHealth(robot) {
  return [robot, robot.reserve, ...getBossParts(robot)]
    .reduce((sum, part) => sum + Math.max(part?.health ?? 0, 0), 0);
}
