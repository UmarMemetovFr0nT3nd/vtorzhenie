// Поиск пути для роботов: пол разбит на клетки по полметра, занятые клетки обходим.

const CELL = 0.5;
const ROBOT_HEIGHT = 1.7;
const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

// getColliders возвращает препятствия, которые нужно обходить
export function createNavigation(arena, radius, getColliders = () => arena.colliders) {
  const size = Math.round(arena.half * 2 / CELL);
  const count = size * size;
  const blocked = new Uint8Array(count);
  const queue = new Int32Array(count);

  const center = (i) => -arena.half + (i + 0.5) * CELL;
  const toCell = (v) => Math.min(size - 1, Math.max(0, Math.floor((v + arena.half) / CELL)));

  // Соседи каждой клетки, куда можно шагнуть, не срезая угол ящика. -1 — соседа нет.
  // Считаем заранее, чтобы во время боя путь находился быстро.
  const neighbours = new Int32Array(count * 8);
  const edge = arena.half - radius - 0.2;

  function isBlocked(x, z, colliders) {
    if (Math.abs(x) > edge || Math.abs(z) > edge) return true;
    return colliders.some((box) => {
      if (box.min.y > ROBOT_HEIGHT) return false;
      const dx = Math.max(box.min.x - x, 0, x - box.max.x);
      const dz = Math.max(box.min.z - z, 0, z - box.max.z);
      return Math.hypot(dx, dz) < radius;
    });
  }

  function findNeighbours(ix, iz) {
    NEIGHBOURS.forEach(([dx, dz], k) => {
      const x = ix + dx;
      const z = iz + dz;
      const isClosed = x < 0 || z < 0 || x >= size || z >= size || blocked[z * size + x]
        || (dx && dz && (blocked[iz * size + x] || blocked[z * size + ix]));
      neighbours[(iz * size + ix) * 8 + k] = isClosed ? -1 : z * size + x;
    });
  }

  // Пересчитывает проходы в прямоугольнике: вся арена при запуске, а потом — место сломанного ящика
  function update(minX, maxX, minZ, maxZ) {
    const colliders = getColliders();
    const reach = radius + CELL;
    const [x1, x2, z1, z2] = [minX - reach, maxX + reach, minZ - reach, maxZ + reach].map(toCell);
    for (let iz = z1; iz <= z2; iz++) {
      for (let ix = x1; ix <= x2; ix++) blocked[iz * size + ix] = isBlocked(center(ix), center(iz), colliders) ? 1 : 0;
    }
    for (let iz = Math.max(0, z1 - 1); iz <= Math.min(size - 1, z2 + 1); iz++) {
      for (let ix = Math.max(0, x1 - 1); ix <= Math.min(size - 1, x2 + 1); ix++) findNeighbours(ix, iz);
    }
  }
  update(-arena.half, arena.half, -arena.half, arena.half);

  function isFree(x, z) {
    return !blocked[toCell(z) * size + toCell(x)];
  }

  // Ближайшая свободная клетка: игрок может стоять на ящике или вплотную к нему
  function nearestFree(x, z) {
    const cx = toCell(x);
    const cz = toCell(z);
    let best = -1;
    let bestDistance = Infinity;
    for (let ring = 0; ring < size && best < 0; ring++) {
      for (let iz = Math.max(0, cz - ring); iz <= Math.min(size - 1, cz + ring); iz++) {
        for (let ix = Math.max(0, cx - ring); ix <= Math.min(size - 1, cx + ring); ix++) {
          if (Math.max(Math.abs(ix - cx), Math.abs(iz - cz)) !== ring) continue;
          const cell = iz * size + ix;
          const distance = Math.hypot(center(ix) - x, center(iz) - z);
          if (!blocked[cell] && distance < bestDistance) {
            best = cell;
            bestDistance = distance;
          }
        }
      }
    }
    return best;
  }

  function lineIsFree(x1, z1, x2, z2) {
    const steps = Math.ceil(Math.hypot(x2 - x1, z2 - z1) / (CELL / 2));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      if (!isFree(x1 + (x2 - x1) * t, z1 + (z2 - z1) * t)) return false;
    }
    return true;
  }

  // Карта шагов: в каждой клетке записано, сколько шагов от неё до цели
  function buildMap(map, goalX, goalZ) {
    map.fill(-1);
    const goal = nearestFree(goalX, goalZ);
    let head = 0;
    let tail = 0;
    map[goal] = 0;
    queue[tail++] = goal;
    while (head < tail) {
      const cell = queue[head++];
      for (let k = cell * 8; k < cell * 8 + 8; k++) {
        const next = neighbours[k];
        if (next < 0 || map[next] >= 0) continue;
        map[next] = map[cell] + 1;
        queue[tail++] = next;
      }
    }
  }

  // Куда идти сейчас: самая дальняя точка пути, до которой можно дойти по прямой
  function nextPoint(map, x, z, goalX, goalZ, out) {
    let cell = nearestFree(x, z);
    out.x = center(cell % size);
    out.z = center(Math.floor(cell / size));
    if (!isFree(x, z)) return;
    for (let step = 0; step < 16 && map[cell] > 0; step++) {
      let best = cell;
      let bestDistance = Infinity;
      const wanted = map[cell] - 1;
      for (let k = cell * 8; k < cell * 8 + 8; k++) {
        const next = neighbours[k];
        if (next < 0 || map[next] !== wanted) continue;
        const distance = Math.hypot(
          center(next % size) - goalX, center(Math.floor(next / size)) - goalZ,
        );
        if (distance < bestDistance) {
          best = next;
          bestDistance = distance;
        }
      }
      cell = best;
      const px = center(cell % size);
      const pz = center(Math.floor(cell / size));
      if (!lineIsFree(x, z, px, pz)) break;
      out.x = px;
      out.z = pz;
    }
  }

  // Клетки, до которых можно дойти от точки старта: в закрытые карманы роботов не посылаем
  const reachable = [];
  const startMap = new Int16Array(count);
  buildMap(startMap, arena.spawn.x, arena.spawn.z);
  startMap.forEach((steps, cell) => { if (steps >= 0) reachable.push(cell); });

  return {
    update,
    isFree,
    buildMap,
    nextPoint,
    createMap: () => new Int16Array(count),

    // Случайная доступная точка; если задан радиус, то рядом с (x, z)
    randomPoint(out, x = 0, z = 0, distance = Infinity) {
      const near = distance === Infinity ? reachable : reachable.filter((cell) => (
        !blocked[cell] && Math.hypot(center(cell % size) - x, center(Math.floor(cell / size)) - z) <= distance
      ));
      const cells = near.length > 0 ? near : reachable;
      const cell = cells[Math.floor(Math.random() * cells.length)];
      out.x = center(cell % size);
      out.z = center(Math.floor(cell / size));
    },
  };
}
