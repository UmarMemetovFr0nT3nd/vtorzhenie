// Выживание: волны без конца. Каждая пятая — босс, после него игрок попадает на следующую арену,
// а после корабля снова на базу. Считает только состав и силу волн, сам бой ведёт rules.js

const STAGE = 5;             // волн на одной арене, последняя из них — босс
const ARENAS = 3;
const BOSSES = { 1: 'boss', 2: 'mothership', 3: 'overlord' };
const ESCORT_LIMIT = 6;      // стрелков рядом с боссом: со второго круга по два за круг

// С какой волны приходит, сколько стоит, как часто встречается и сколько таких бывает на арене сразу
const ENEMIES = {
  shooter: { from: 1, cost: 1, weight: 5 },
  hound: { from: 2, cost: 1, weight: 3 },
  spider: { from: 3, cost: 2, weight: 1.6, limit: 3 },
  saucer: { from: 6, cost: 2, weight: 1.5, limit: 4 },
  worm: { from: 8, cost: 3, weight: 0.7, limit: 1 },
  mimic: { from: 11, cost: 1, weight: 1.4, limit: 3 },
  knight: { from: 12, cost: 4, weight: 0.8, limit: 2 },
};
const FIRST_BUDGET = 3;      // на столько роботов хватает первой волны
const BUDGET_GROWTH = 1.4;   // и на столько больше каждой следующей
const BUDGET_SHARE = { easy: 0.75, normal: 1, hard: 1.3 };

const DAMAGE_GROWTH = 0.02;  // прибавка к урону за волну
const SPEED_GROWTH = 0.02;   // на столько быстрее за волну роботы замечают игрока и чаще стреляют
const SPEED_LIMIT = 0.45;    // быстрее этой доли от обычного уже нечестно
const BOSS_GROWTH = 0.35;    // прибавка к прочности боссов за круг
const SUMMON_LIMIT = 5;
const DAMAGES = ['damage', 'bullet', 'bite', 'strike', 'bomb', 'slam'];

const getCircle = (wave) => Math.floor((wave - 1) / (STAGE * ARENAS));

export const isBossWave = (wave) => wave % STAGE === 0;
export const getArena = (wave) => Math.floor((wave - 1) / STAGE) % ARENAS + 1;
export const getBossType = (wave) => BOSSES[getArena(wave)];
export const getEscort = (wave) => Math.min(ESCORT_LIMIT, getCircle(wave) * 2);
export const hasMet = (type, wave) => ENEMIES[type].from <= wave;
export const getLimit = (type) => ENEMIES[type].limit ?? Infinity;

// Кто придёт в этой волне, по порядку: ['shooter', 'hound', ...]. Виды перемешаны поровну с их весом
export function getQueue(wave, difficulty) {
  let budget = Math.max(2, Math.round((FIRST_BUDGET + BUDGET_GROWTH * (wave - 1)) * BUDGET_SHARE[difficulty]));
  const types = Object.keys(ENEMIES).filter((type) => hasMet(type, wave));
  // Новичок этой волны выходит первым
  const queue = types.filter((type) => wave > 1 && ENEMIES[type].from === wave);
  for (const type of queue) budget -= ENEMIES[type].cost;
  const share = (type) => (queue.filter((other) => other === type).length + 1) / ENEMIES[type].weight;
  while (budget > 0) {
    const [type] = types.filter((name) => ENEMIES[name].cost <= budget).sort((a, b) => share(a) - share(b));
    queue.push(type);
    budget -= ENEMIES[type].cost;
  }
  return queue;
}

// base — выбранная сложность из rules.js. Возвращает её же, но сильнее
export function getSettings(base, wave) {
  const harm = 1 + DAMAGE_GROWTH * (wave - 1);
  const speed = Math.max(SPEED_LIMIT, 1 - SPEED_GROWTH * (wave - 1));
  return {
    ...base,
    ...Object.fromEntries(DAMAGES.map((name) => [name, Math.round(base[name] * harm)])),
    reaction: base.reaction * speed,
    pause: base.pause * speed,
    aimError: base.aimError * speed,
    bossHealth: base.bossHealth * (1 + BOSS_GROWTH * getCircle(wave)),
    summon: Math.min(SUMMON_LIMIT, base.summon + getCircle(wave)),
  };
}
