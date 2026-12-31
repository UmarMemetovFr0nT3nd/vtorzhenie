// Арена, на которой сейчас идёт игра. Остальные файлы берут всё отсюда и не знают, какой это уровень.
import * as THREE from 'three';
import { createBase } from './base.js';
import { createCity } from './city.js';
import { createShip } from './ship.js';

const LEVELS = [createBase, createCity, createShip];

export function createArena(world) {
  const built = [];           // уровни строятся, когда понадобятся, и хранятся до конца
  let current = null;
  let colliders = [];
  let breakables = [];
  let sturdies = [];
  let lights = null;
  let cleanVersion = 0;       // при каком version все предметы стояли на своих местах

  const arena = {
    group: new THREE.Group(), // цели для пуль игрока
    level: 0,                 // номер уровня, с единицы
    version: 0,               // растёт, когда проходы на арене изменились
    get colliders() { return colliders; },
    get breakables() { return breakables; },
    get half() { return current.half; },
    get spawn() { return current.spawn; },
    get robotSpawns() { return current.robotSpawns; },
    get throne() { return current.throne; }, // есть только на корабле
    get menuView() { return current.menuView ?? { radius: 27, height: 15 }; }, // откуда арену видно в меню
    get lighting() { return current.lighting; },
    get glows() { return current.glows; },   // огни арены из glow.js
    get lights() { return lights; },         // светило и лампы: { sun, lamps }

    load(level) {
      if (level === arena.level) return;
      if (current) {
        arena.restore();
        arena.group.remove(current.group);
        world.remove(current.backdrop);
      }
      current = built[level] ??= LEVELS[level - 1]();
      arena.level = level;
      arena.version++;
      colliders = [...current.colliders];
      breakables = [...current.breakables];
      sturdies = [...current.sturdies];
      const found = current.group.children;
      lights = { sun: found.find((light) => light.isDirectionalLight), lamps: found.filter((light) => light.isPointLight) };
      arena.group.add(current.group);
      world.add(current.backdrop);
      world.fog = current.fog;
      cleanVersion = arena.version;
    },

    // Ломает предметы, которых касается круг, и всё, что на них стояло. Возвращает сломанные
    breakAround(x, z, radius) {
      const broken = breakables.filter((item) => item.colliders.some(({ min, max }) => (
        Math.hypot(Math.max(min.x - x, 0, x - max.x), Math.max(min.z - z, 0, z - max.z)) < radius
      )));
      broken.forEach(remove);
      for (const { bounds: below } of broken) { // список растёт по ходу: стопка падает целиком
        const upper = breakables.filter(({ bounds: { min, max } }) => (
          Math.abs(min.y - below.max.y) < 0.01
          && min.x < below.max.x && max.x > below.min.x && min.z < below.max.z && max.z > below.min.z
        ));
        upper.forEach(remove);
        broken.push(...upper);
      }
      return broken;
    },

    // Сносит всё ближе radius, даже стены и колонны. Возвращает сломанное
    blast(x, z, radius) {
      const broken = [...breakables, ...sturdies].filter((item) => Math.hypot(item.x - x, item.z - z) < radius);
      broken.forEach(remove);
      return broken;
    },

    // Поднимает предмет с земли: пока он в воздухе, сквозь него можно ходить и стрелять
    lift: remove,

    // Возвращает все предметы на свои места
    restore() {
      if (arena.version === cleanVersion) return;
      colliders = [...current.colliders];
      breakables = [...current.breakables];
      sturdies = [...current.sturdies];
      for (const { object, base } of [...breakables, ...sturdies]) {
        object.position.copy(base);
        current.group.add(object);
      }
      cleanVersion = ++arena.version;
    },

    update: (dt) => current.update(dt),
  };

  function remove(item) {
    breakables = breakables.filter((other) => other !== item);
    sturdies = sturdies.filter((other) => other !== item);
    colliders = colliders.filter((collider) => !item.colliders.includes(collider));
    current.group.remove(item.object);
    arena.version++;
  }

  world.add(arena.group);
  arena.load(1);
  return arena;
}
