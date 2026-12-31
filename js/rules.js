// Правила игры: сложность, волны роботов, счёт, победа.
import * as survival from './survival.js';

// damage — урон от одного заряда, reaction — секунды до первого выстрела,
// aimError — разброс в радианах, pause — секунды между очередями, bite — урон от укуса,
// slam — от удара босса, bossHealth — во сколько раз босс прочнее обычного, summon — сколько собак он зовёт,
// strike — от удара лапой паука, bomb — от бомбы змея, bullet — от одной его пули, waves — кто приходит в каждой волне базы,
// healsBetweenWaves — лечит ли передышка, scoreRate — во сколько раз больше очков дают
export const DIFFICULTIES = {
  easy: {
    scoreRate: 1, damage: 5, bullet: 2, bite: 8, strike: 10, bomb: 24, slam: 15, bossHealth: 0.75, summon: 1, reaction: 0.9, aimError: 0.055, pause: 1.7, healsBetweenWaves: true,
    waves: [
      { shooter: 2 },
      { shooter: 3 },
      { shooter: 3, hound: 1 },
      { shooter: 5, hound: 1 },
      { shooter: 4, spider: 1, hound: 2 },
      { shooter: 6, spider: 1, hound: 2 },
      { shooter: 7, spider: 2, hound: 3 },
      { boss: 1 },
    ],
  },
  normal: {
    scoreRate: 1.5, damage: 8, bullet: 3, bite: 12, strike: 15, bomb: 35, slam: 25, bossHealth: 1, summon: 2, reaction: 0.6, aimError: 0.035, pause: 1.2, healsBetweenWaves: false,
    waves: [
      { shooter: 3 },
      { shooter: 4 },
      { shooter: 3, hound: 2 },
      { shooter: 4, hound: 2 },
      { shooter: 3, spider: 2, hound: 3 },
      { shooter: 5, spider: 2, hound: 3 },
      { shooter: 5, spider: 3, hound: 4 },
      { boss: 1 },
    ],
  },
  hard: {
    scoreRate: 2, damage: 11, bullet: 4, bite: 16, strike: 20, bomb: 48, slam: 35, bossHealth: 1.3, summon: 3, reaction: 0.4, aimError: 0.025, pause: 0.9, healsBetweenWaves: false,
    waves: [
      { shooter: 4 },
      { shooter: 6 },
      { shooter: 5, hound: 2 },
      { shooter: 5, hound: 3 },
      { shooter: 5, spider: 2, hound: 3 },
      { shooter: 5, spider: 2, hound: 4 },
      { shooter: 4, spider: 3, hound: 5 },
      { boss: 1 },
    ],
  },
};

// На каждом уровне один новый враг появляется на третьей волне, второй — на пятой.
// Волны второго уровня: новые — летающая тарелка и робот-змей, знакомые собаки и пауки приходят раньше.
// В последней волне столько роботов, сколько тарелкам разрешено держать на арене: MAX_ROBOTS в robots.js
const CITY_WAVES = {
  easy: [
    { shooter: 2, hound: 1 },
    { shooter: 2, spider: 1, hound: 1 },
    { shooter: 2, hound: 1, saucer: 2 },
    { shooter: 3, spider: 1, hound: 1, saucer: 2 },
    { shooter: 3, spider: 1, hound: 2, saucer: 2, worm: 1 },
    { shooter: 3, spider: 2, hound: 2, saucer: 3, worm: 1 },
    { shooter: 4, spider: 2, hound: 3, saucer: 4, worm: 1 },
    { mothership: 1 },
  ],
  normal: [
    { shooter: 2, hound: 2 },
    { shooter: 2, spider: 1, hound: 2 },
    { shooter: 3, spider: 1, hound: 1, saucer: 2 },
    { shooter: 3, spider: 1, hound: 2, saucer: 3 },
    { shooter: 3, spider: 1, hound: 2, saucer: 3, worm: 1 },
    { shooter: 3, spider: 2, hound: 3, saucer: 3, worm: 1 },
    { shooter: 3, spider: 3, hound: 3, saucer: 4, worm: 1 },
    { mothership: 1 },
  ],
  hard: [
    { shooter: 3, hound: 2 },
    { shooter: 3, spider: 2, hound: 2 },
    { shooter: 4, spider: 1, hound: 2, saucer: 2 },
    { shooter: 4, spider: 2, hound: 2, saucer: 3 },
    { shooter: 3, spider: 2, hound: 3, saucer: 3, worm: 1 },
    { shooter: 3, spider: 2, hound: 3, saucer: 4, worm: 1 },
    { shooter: 3, spider: 2, hound: 3, saucer: 5, worm: 1 },
    { mothership: 1 },
  ],
};
// Волны третьего уровня: новые — обманка и командир, поэтому тарелка приходит уже на второй, а змей — на четвёртой. В последней снова не больше MAX_ROBOTS роботов
const SHIP_WAVES = {
  easy: [
    { shooter: 2, hound: 1 },
    { shooter: 2, hound: 1, spider: 1, saucer: 1 },
    { shooter: 2, hound: 2, spider: 1, saucer: 1, mimic: 1 },
    { shooter: 3, hound: 1, spider: 1, saucer: 1, worm: 1, mimic: 2 },
    { shooter: 3, hound: 1, spider: 1, saucer: 1, mimic: 2, knight: 1 },
    { shooter: 3, hound: 2, spider: 1, saucer: 1, worm: 1, mimic: 2, knight: 1 },
    { shooter: 3, hound: 2, spider: 2, saucer: 2, worm: 1, mimic: 3, knight: 1 },
    { overlord: 1 },
  ],
  normal: [
    { shooter: 3, hound: 2 },
    { shooter: 3, hound: 1, spider: 1, saucer: 1 },
    { shooter: 3, hound: 2, spider: 1, saucer: 1, mimic: 2 },
    { shooter: 3, hound: 2, spider: 1, saucer: 1, worm: 1, mimic: 2 },
    { shooter: 3, hound: 2, spider: 1, saucer: 1, worm: 1, mimic: 2, knight: 1 },
    { shooter: 3, hound: 2, spider: 2, saucer: 2, worm: 1, mimic: 2, knight: 1 },
    { shooter: 3, hound: 2, spider: 2, saucer: 2, worm: 1, mimic: 2, knight: 2 },
    { overlord: 1 },
  ],
  hard: [
    { shooter: 4, hound: 2 },
    { shooter: 4, hound: 2, spider: 1, saucer: 1 },
    { shooter: 3, hound: 2, spider: 2, saucer: 1, mimic: 2 },
    { shooter: 3, hound: 2, spider: 2, saucer: 1, worm: 1, mimic: 3 },
    { shooter: 3, hound: 2, spider: 2, saucer: 2, worm: 1, mimic: 2, knight: 1 },
    { shooter: 3, hound: 2, spider: 2, saucer: 2, worm: 1, mimic: 2, knight: 2 },
    { shooter: 2, hound: 2, spider: 2, saucer: 2, worm: 1, mimic: 3, knight: 2 },
    { overlord: 1 },
  ],
};
// Кого и как часто высаживает тарелка. Только тех, кто уже встречался в этой игре
const BEAM_CHANCES = { shooter: 0.5, hound: 0.35, spider: 0.15 };

const FIRST_DELAY = 3;      // секунды до первой волны
const WAVE_DELAY = 5;       // передышка между волнами
const TRAVEL_DELAY = 10;    // в выживании после босса: время собрать предметы перед новой ареной
const TRAVEL_HEAL = 50;     // здоровье за победу над боссом в выживании
const VEIL_TIME = 0.4;      // за столько до новой арены экран темнеет
const ALIVE_LIMIT = 12;     // больше роботов сразу в выживании не выходит, остальные ждут
const RESERVE_PAUSE = 1;    // секунды между попытками выпустить подкрепление
const RESERVE_TRIES = 10;   // если на пустой арене им так и не нашлось места, волна кончается
const WIN_DELAY = 1.5;      // чтобы увидеть, как разлетается последний робот
const WAVE_HEAL = 30;       // здоровье за пройденную волну
// Что выпадает из сломанного робота, шансы от 0 до 1. Сначала один особый предмет, а патроны и аптечка — отдельно от него
const LASER_WAVE = 3;       // лазер выпадает начиная с этой волны
const LASER_CHANCE = 0.25;
const MACHINE_GUN_CHANCE = 0.45; // только из пауков
const BOOTS_CHANCE = 0.35;   // только из обманок
const JETPACK_CHANCE = 0.5;  // только из летающих тарелок
const LAUNCHER_CHANCE = 0.5; // только из змея
const HEALTH_CHANCE = { 1: 0.13, 2: 0.15, 3: 0.2 }; // по уровням
const HEALTH_CHANCE_LOW = 0.35; // если здоровья мало
const LOW_HEALTH = 40;
const ARMOR_LEVEL = 2;      // броня встречается начиная с этого уровня
const ARMOR_CHANCE = 0.2;
const AMMO_CHANCE = { 1: 0.26, 2: 0.28, 3: 0.35 };
const AMMO_CHANCE_LOW = 0.58; // если патронов почти не осталось
const LOW_BULLETS = 40;
const BOSS_HEALTH_CHANCE = 0.35; // из каждой части босса выпадает аптечка, а иначе патроны
// Из роботов, которых вызвал босс, предметы выпадают чаще
const HELPER_WEAPON_CHANCE = 0.2; // любое оружие, которого у игрока ещё нет
const HELPER_HEALTH_CHANCE = 0.26;
const HELPER_AMMO_CHANCE = 0.47;
const DROP_GAP = 0.5;        // метры между предметами из одного робота
const LEVEL_WEAPONS = { 1: ['laser', 'machineGun'], 2: ['laser', 'machineGun', 'launcher'], 3: ['laser', 'machineGun', 'launcher'] };
const AMMO_AMOUNT = 30;      // патронов автомата в одной пачке
const BELT_AMOUNT = 50;      // и сколько в ней же для пулемёта
const GRENADE_AMOUNT = 2;    // и гранат
const HEALTH_AMOUNT = 25;
const ARMOR_AMOUNT = 25;
const SUPPLY_DELAY = 3;      // через столько секунд без патронов рядом появится ящик

const HUNT_INTERVAL = 8;    // как часто последние роботы узнают, где игрок

const ROBOT_SCORE = 100;
const SPECIAL_SCORES = { mimic: 150, saucer: 200, worm: 300, knight: 400 };
const BOSS_SCORE = 1500;
const BOSS_TYPES = ['boss', 'mothership', 'wormBoss', 'overlord'];
const HEAD_BONUS = 50;      // если последний выстрел был в голову
const WAVE_SCORE = 200;     // умножается на номер волны

const WEAPON_NOTICES = {
  laser: 'Лазер ваш! Клавиша 2',
  machineGun: 'Пулемёт ваш! Клавиша 3',
  launcher: 'Гранатомёт ваш! Клавиша 4',
  sword: 'Меч ваш! Щит — правая кнопка. Клавиша 6',
};

const SUMMON_NOTICES = { boss: 'Босс вызвал собак', overlord: 'Повелитель вызвал подмогу' };

const BOSS_HINTS = {
  wake: 'Повелитель встаёт с трона!',
  ship: 'Сбейте пушки и красную броню',
  spider: 'Он стал пауком! Сбивайте красную броню и уходите из красного круга',
  flying: 'Он стал тарелкой! Сбивайте красные детали и уходите из красного круга',
  armor: 'Сбейте красную броню и пушки',
  chest: 'Сбейте нагрудник',
  change: 'Он меняется! Сейчас его не пробить',
  arms: 'Он не встанет! Сбейте руки и бегите вбок от луча',
  core: 'Стреляйте в жёлтое ядро',
  fury: 'Босс в ярости! Добейте ядро',
  worm: 'Стреляйте в ядро в пасти червя',
  crash: 'Тарелка падает! Отойдите',
  rage: 'Червь в ярости! Добейте ядро',
};

const ARENA_NAMES = { 1: 'База', 2: 'Город', 3: 'Корабль' };

function getWaves(difficulty, level) {
  return { 1: DIFFICULTIES[difficulty].waves, 2: CITY_WAVES[difficulty], 3: SHIP_WAVES[difficulty] }[level];
}

// onTravel(level) — в выживании пора перенести игрока на другую арену
export function createRules({ robots, player, weapon, pickups, ui, sound, onTravel }) {
  let difficulty = 'normal';
  let settings = DIFFICULTIES.normal;
  let level = 1;
  let isSurvival = false;
  let queue = [];           // кто в выживании ещё не вышел на арену
  let reserveTimer = 0;
  let reserveTries = 0;
  let bossStage;            // по ней видно, что пора сменить подсказку
  let phase = 'break';      // 'break' — передышка, 'fight' — бой, 'travel' — сборы на новую арену, 'won' — победа
  let timer = 0;
  let wave = 0;
  let score = 0;            // очки за всю игру: они переходят с уровня на уровень
  let startScore = 0;       // с чем игрок пришёл на этот уровень
  let time = 0;
  let shots = 0;
  let hits = 0;
  let destroyed = 0;
  let banner = '';
  let supplyTimer = 0;

  function addScore(points) {
    score += Math.round(points * settings.scoreRate);
  }

  function showBanner(text) {
    if (text === banner) return;
    banner = text;
    ui.setBanner(text);
  }

  // Бой с боссом: все остальные роботы в нём — его помощники
  const isBossWave = (number) => (isSurvival ? survival.isBossWave(number) : number === settings.waves.length);

  function report() {
    ui.setStatus({ wave: Math.max(wave, 1), waves: isSurvival ? null : settings.waves.length, robots: robots.count() + queue.length, score });
    reportBoss();
  }

  function reportBoss() {
    const boss = robots.getBoss();
    bossStage = boss?.stage;
    ui.setBoss(boss && { share: boss.share, hint: BOSS_HINTS[boss.stage] });
  }

  function startWave() {
    wave++;
    phase = 'fight';
    timer = HUNT_INTERVAL;
    const met = new Set(isSurvival ? [] : settings.waves.slice(0, wave).flatMap(Object.keys));
    const hasMet = (type) => (isSurvival ? survival.hasMet(type, wave) : met.has(type));
    robots.setBeamChances(Object.fromEntries(Object.entries(BEAM_CHANCES).filter(([type]) => hasMet(type))));
    if (isSurvival) startSurvivalWave();
    else robots.spawn(settings.waves[wave - 1]);
    sound.waveStart();
    showBanner('');
    report();
  }

  function startSurvivalWave() {
    settings = survival.getSettings(DIFFICULTIES[difficulty], wave);
    robots.setDifficulty(settings);
    reserveTimer = reserveTries = 0;
    if (isBossWave(wave)) {
      robots.spawn({ [survival.getBossType(wave)]: 1 });
      robots.spawn({ shooter: survival.getEscort(wave) });
    } else {
      queue = survival.getQueue(wave, difficulty);
      callReserve();
    }
  }

  // Выпускает из очереди столько роботов, сколько помещается на арене
  function callReserve() {
    const counts = {};
    let room = ALIVE_LIMIT - robots.count();
    for (const type of queue) {
      if (room <= 0) break;
      if (robots.count(type) + (counts[type] ?? 0) >= survival.getLimit(type)) continue;
      counts[type] = (counts[type] ?? 0) + 1;
      room--;
    }
    const added = robots.spawn(counts);
    for (const { type } of added) queue.splice(queue.indexOf(type), 1);
    reserveTries = added.length ? 0 : reserveTries + 1;
    if (reserveTries >= RESERVE_TRIES && robots.count() === 0) queue = [];
    report();
  }

  // Подкрепление выходит, когда на арене осталась половина роботов
  function updateReserve(dt) {
    reserveTimer -= dt;
    if (queue.length === 0 || reserveTimer > 0 || robots.count() > ALIVE_LIMIT / 2) return;
    reserveTimer = RESERVE_PAUSE;
    callReserve();
  }

  function travel() {
    level = survival.getArena(wave + 1);
    onTravel(level);
    player.heal(TRAVEL_HEAL);
    ui.setVeil(false);
    phase = 'break';
    timer = WAVE_DELAY;
    report();
  }

  function finishWave() {
    addScore(WAVE_SCORE * wave);
    robots.clearBolts(); // заряд, пущенный уже сломанным роботом, не должен испортить победу
    if (isSurvival && isBossWave(wave)) {
      phase = 'travel';
      timer = TRAVEL_DELAY;
    } else if (isBossWave(wave)) {
      phase = 'won';
      timer = WIN_DELAY;
    } else {
      phase = 'break';
      timer = WAVE_DELAY;
      if (settings.healsBetweenWaves) player.heal(WAVE_HEAL);
    }
    report();
  }

  // Оружие, которого нет ни у игрока, ни на земле, или undefined
  function pickMissingWeapon() {
    const missing = LEVEL_WEAPONS[level].filter((name) => !weapon.has(name) && !pickups.has(name));
    return missing[Math.floor(Math.random() * missing.length)];
  }

  function dropFrom(type, position) {
    const laserAllowed = type === 'shooter' && wave >= LASER_WAVE
      && !weapon.has('laser') && !pickups.has('laser');
    const isBoss = BOSS_TYPES.includes(type);
    const machineGunAllowed = (type === 'spider' || isBoss)
      && !weapon.has('machineGun') && !pickups.has('machineGun');
    const jetpackAllowed = type === 'saucer' && !player.hasJetpack() && !pickups.has('jetpack');
    const bootsAllowed = type === 'mimic' && !player.hasBoots() && !pickups.has('boots');
    const launcherAllowed = type === 'worm' && !weapon.has('launcher') && !pickups.has('launcher');
    const swordAllowed = type === 'knight' && !weapon.has('sword') && !pickups.has('sword');
    const isHelper = !isBoss && isBossWave(wave);
    const helperWeapon = isHelper && Math.random() < HELPER_WEAPON_CHANCE ? pickMissingWeapon() : undefined;
    if (swordAllowed) pickups.drop('sword', position); // пока меча нет, он выпадает из каждого командира
    else if (laserAllowed && Math.random() < LASER_CHANCE) pickups.drop('laser', position);
    else if (machineGunAllowed && Math.random() < MACHINE_GUN_CHANCE) pickups.drop('machineGun', position);
    else if (launcherAllowed && Math.random() < LAUNCHER_CHANCE) pickups.drop('launcher', position);
    else if (bootsAllowed && Math.random() < BOOTS_CHANCE) pickups.drop('boots', position);
    else if (jetpackAllowed && Math.random() < JETPACK_CHANCE) pickups.drop('jetpack', position);
    else if (helperWeapon) pickups.drop(helperWeapon, position);
    else if (isBoss) pickups.drop(Math.random() < BOSS_HEALTH_CHANCE ? 'health' : 'ammo', position);
    else if (type === 'knight' || ((isSurvival || level >= ARMOR_LEVEL) && Math.random() < ARMOR_CHANCE)) pickups.drop('armor', position);
    if (!isBoss) dropSupplies(position, isHelper);
  }

  // Патроны и аптечка могут выпасть обе сразу, поэтому ложатся по сторонам
  function dropSupplies({ x, z }, isHelper) {
    let healthChance = isHelper ? HELPER_HEALTH_CHANCE : HEALTH_CHANCE[level];
    let ammoChance = isHelper ? HELPER_AMMO_CHANCE : AMMO_CHANCE[level];
    if (player.getHealth() < LOW_HEALTH) healthChance = HEALTH_CHANCE_LOW;
    if (weapon.getBullets() < LOW_BULLETS) ammoChance = AMMO_CHANCE_LOW;
    if (Math.random() < healthChance) pickups.drop('health', { x: x - DROP_GAP, z });
    if (Math.random() < ammoChance) pickups.drop('ammo', { x: x + DROP_GAP, z });
  }

  // Без патронов и другого оружия игру не пройти, поэтому помогаем игроку
  function updateSupply(dt) {
    const isHelpless = weapon.isHelpless() && !pickups.has('ammo');
    supplyTimer = isHelpless ? supplyTimer + dt : 0;
    if (supplyTimer < SUPPLY_DELAY) return;
    supplyTimer = 0;
    pickups.drop('ammo', robots.findPlace(player.position.x, player.position.z, 8));
    ui.showNotice('Рядом появились патроны');
  }

  return {
    report,

    // Игрок наступил на предмет. Возвращает false, если предмет сейчас не нужен
    collect(type) {
      if (type === 'ammo') {
        const added = weapon.addBullets(AMMO_AMOUNT, BELT_AMOUNT, GRENADE_AMOUNT);
        const texts = [];
        if (added.rifle > 0) texts.push(`Патроны: +${added.rifle}`);
        if (added.machineGun > 0) texts.push(`Пулемёт: +${added.machineGun}`);
        if (added.launcher > 0) texts.push(`Гранаты: +${added.launcher}`);
        if (texts.length === 0) return false;
        ui.showNotice(texts.join('   '));
      } else if (type === 'health') {
        if (!player.heal(HEALTH_AMOUNT)) return false;
        ui.showNotice(`+${HEALTH_AMOUNT} здоровья`);
      } else if (type === 'armor') {
        if (!player.addArmor(ARMOR_AMOUNT)) return false;
        ui.showNotice(`+${ARMOR_AMOUNT} брони`);
      } else if (type === 'boots') {
        if (player.hasBoots()) return false;
        player.giveBoots();
        ui.showNotice('Сапоги-скороходы ваши! Шаг и бег стали быстрее');
      } else if (type === 'jetpack') {
        if (player.hasJetpack()) return false;
        player.giveJetpack();
        ui.showNotice('Джетпак ваш! Взлёт — клавиша F');
      } else {
        weapon.give(type);
        ui.showNotice(`${WEAPON_NOTICES[type]} или колесо`);
      }
      sound.pickup();
      return true;
    },

    // carried — очки, с которыми игрок пришёл с прошлого уровня. survives — режим выживания, он начинается с базы
    reset(name, newLevel = 1, carried = 0, survives = false) {
      isSurvival = survives;
      queue = [];
      ui.setVeil(false);
      difficulty = name;
      level = newLevel;
      settings = { ...DIFFICULTIES[name], waves: getWaves(name, newLevel) };
      robots.setDifficulty(settings);
      phase = 'break';
      timer = FIRST_DELAY;
      score = startScore = carried;
      wave = time = shots = hits = destroyed = supplyTimer = 0;
      report();
    },

    // Босс вызвал собак или тарелка высадила робота
    countSummon(type) {
      ui.showNotice(SUMMON_NOTICES[type] ?? 'Тарелка высадила робота');
      report();
    },

    countShot() {
      shots++;
    },

    countHit({ destroyed: isDestroyed, broken, isHead, type, position }) {
      hits++;
      const isBoss = BOSS_TYPES.includes(type);
      if (isBoss) reportBoss();
      // Из босса предметы падают по ходу боя, немного в стороне от его лап
      if (isBoss && broken) dropFrom(type, robots.findPlace(position.x, position.z, 6));
      if (!isDestroyed) return;
      destroyed++;
      if (isBoss) {
        addScore(BOSS_SCORE);
      } else {
        // Тарелку могли сбить над машиной, а у змея нора: предмет должен упасть туда, где его можно взять
        dropFrom(type, SPECIAL_SCORES[type] ? robots.findPlace(position.x, position.z, 3) : robots.findDrop(position));
        addScore((SPECIAL_SCORES[type] ?? ROBOT_SCORE) + (isHead ? HEAD_BONUS : 0));
      }
      report();
    },

    // Возвращает true, когда игра выиграна
    update(dt) {
      if (phase !== 'won') {
        time += dt;
        updateSupply(dt);
      }
      timer -= dt;
      if (phase === 'break') {
        const name = isBossWave(wave + 1) ? 'Босс' : `Волна ${wave + 1}`;
        showBanner(`${name} через ${Math.max(1, Math.ceil(timer))}`);
        if (timer <= 0) startWave();
      } else if (phase === 'travel') {
        showBanner(`${ARENA_NAMES[survival.getArena(wave + 1)]} через ${Math.max(1, Math.ceil(timer))}`);
        if (timer <= VEIL_TIME) ui.setVeil(true);
        if (timer <= 0) travel();
      } else if (phase === 'fight') {
        updateReserve(dt);
        if (robots.getBoss()?.stage !== bossStage) reportBoss();
        if (robots.count() + queue.length === 0) {
          finishWave();
        } else if (timer <= 0) {
          // Последних роботов не нужно искать по всей арене: они придут сами
          timer = HUNT_INTERVAL;
          if (robots.count() + queue.length <= 2) robots.hear(player.position, Infinity);
        }
      }
      return phase === 'won' && timer <= 0;
    },

    getResult() {
      return {
        isSurvival, difficulty, level, score, gained: score - startScore, isWon: phase === 'won', wave: Math.max(wave, 1), waves: settings.waves.length, destroyed, time,
        accuracy: shots ? Math.min(100, Math.round(hits / shots * 100)) : 0 /* граната может задеть сразу нескольких */,
      };
    },
  };
}
