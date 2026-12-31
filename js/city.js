// Уровень 2: ночной японский город во время пожара.
// Размеры в метрах. Два проспекта пересекаются в центре (0, 0), игрок входит с юга (+z).
import * as THREE from 'three';
import {
  addLights, addMesh, canvasTexture, createBuilder, findSpawns, paintMaterial, seededRandom, speckle,
} from './build.js';
import { createFire } from './fire.js';
import { fixedGlow, lightCone } from './glow.js';
import { joinArena } from './metal.js';
import { addMirror } from './mirror.js';

const HALF = 36;          // от центра до фасадов вокруг арены
const STREET_END = 6;     // половина ширины проспекта там, где его перекрыли забором
const BLOCK = 21;         // центр каждого из четырёх кварталов внутри арены
const BLOCK_SIZE = 12;
const JAPANESE = '"Yu Gothic UI", "Yu Gothic", Meiryo, "Hiragino Sans", "Noto Sans CJK JP", "MS Gothic", sans-serif';

const WET = { power: 1, base: 0.07, blur: 2.6, puddles: 0.52, damp: 0.38 }; // асфальт после дождя

const LIGHTING = {
  look: { rays: 0.0009, toSun: 0.7, halo: 0.00035, corners: 1.2, glow: 0.22, threshold: 0.62 }, // что это, написано в base.js
  shine: 3.5, // ночью металл ловит огни сильнее, чем на самом деле: так робота видно
  sky: '#7f8fd0', ground: '#6b4a45', skyPower: 2.1,
  sun: '#a9bcff', sunPower: 1.7, sunPosition: new THREE.Vector3(34, 46, 26),
};

// [x, z, вдоль какой оси, вид, цвет]. Машины может сломать босс
const CARS = [
  // перекрёсток и проспекты
  [-3, 14, 'z', 'taxi', '#d9a21b'], [3.6, 17, 'z', 'sedan', '#c9ccd2'], [10.5, 2.9, 'x', 'sedan', '#a5222a'],
  [-10.5, -3, 'x', 'van', '#d5d8de'], [3.2, -8.5, 'z', 'sedan', '#2a4f9c'], [-3.4, -15.5, 'z', 'taxi', '#1d7a4a'],
  [-3.4, 25, 'z', 'van', '#5a6470'], [3.6, -24.5, 'z', 'sedan', '#22252c'],
  [20, -3.2, 'x', 'sedan', '#b9bec8'], [25, 3.2, 'x', 'taxi', '#d9a21b'],
  [-20, 3.2, 'x', 'sedan', '#3d7f86'], [-26, -3.2, 'x', 'van', '#30343d'],
  // переулки у фасадов
  [32.6, 15, 'z', 'sedan', '#8b2f3a'], [32.6, -19, 'z', 'van', '#c9ccd2'],
  [-32.6, -14, 'z', 'taxi', '#1d7a4a'], [-32.6, 19, 'z', 'sedan', '#c9ccd2'],
  [15, 32.6, 'x', 'sedan', '#2a4f9c'], [-17, 32.6, 'x', 'van', '#7a4a2c'],
  [17, -32.6, 'x', 'taxi', '#d9a21b'], [-14, -32.6, 'x', 'sedan', '#5a6470'],
];
const WRECKS = [[0.6, 1.2, 'x'], [-30.5, 1, 'z'], [12, -28.6, 'x']]; // сгоревшие машины остаются на месте
const BUSES = [[-10, 10.6, 'x', '#2f6f52'], [10.2, -11, 'x', '#b23a35']];

// [x, z, вдоль какой оси, в какую сторону открыта]
const BUS_STOPS = [[10.5, 10.5, 'x', -1], [-10.5, -11, 'x', 1], [10.6, 22, 'z', -1], [-10.6, -22, 'z', 1]];

// [x, z, куда смотрит: угол вокруг вертикали]
const VENDING = [
  [14.55, 17.5, -Math.PI / 2], [14.55, 18.7, -Math.PI / 2], [-14.55, 24, Math.PI / 2],
  [-14.55, -18, Math.PI / 2], [14.55, -24, -Math.PI / 2], [14.55, -22.8, -Math.PI / 2],
  [19, 14.55, Math.PI], [-18.5, 14.55, Math.PI], [-24, -14.55, 0], [23, -14.55, 0],
  [-24, 27.45, 0], [23, -27.45, Math.PI],
];
const BARRIERS = [
  [0, 25, 'x'], [-7, 17.5, 'z'], [7.4, -18, 'z'], [17.5, 7.4, 'x'], [-17.5, -7.4, 'x'],
  [0, -19, 'x'], [27.5, -8.2, 'z'], [-27.8, 9, 'z'],
];

const VERTICAL_SIGNS = [
  ['ラーメン', '#ff3b30', '#fff3d6'], ['居酒屋', '#ffb020', '#2a0f08'], ['カラオケ', '#ff3ea5', '#fff'],
  ['ホテル', '#3d7bff', '#eaf2ff'], ['寿司', '#f4f1e6', '#c4161c'], ['薬局', '#25c46b', '#f2fff6'],
  ['喫茶店', '#8a4bff', '#fff'], ['焼き鳥', '#ff5a1f', '#fff3d6'], ['電気', '#16b8d9', '#06222b'],
  ['書店', '#ffe04a', '#2a1a08'],
];
const BOARDS = [
  ['ゲームセンター', '#ff2f7d', '#fff'], ['大衆酒場', '#c4161c', '#ffe9b8'], ['コインランドリー', '#1c9ad6', '#fff'],
  ['中華料理', '#d8321f', '#ffe04a'], ['古着屋', '#5b46d6', '#fff'], ['二十四時間営業', '#1aa35c', '#fff'],
];

export function createCity() {
  const builder = createBuilder();
  const random = seededRandom(23);
  const mats = createMaterials(random);
  const flames = [];
  const smokes = [];
  const glows = []; // свет вывесок и фонарей
  const city = { ...builder, random, mats, flames, smokes, glows };

  addLights(builder.group, LIGHTING, 54);
  buildSky(builder.backdrop, random);
  buildGround(city);
  buildEdge(city);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) buildBlock(city, sx * BLOCK, sz * BLOCK, sx > 0 && sz < 0);
  }
  for (const item of CARS) buildCar(city, item);
  for (const [x, z, axis] of WRECKS) buildWreck(city, x, z, axis);
  for (const item of BUSES) buildBus(city, item);
  for (const item of BUS_STOPS) buildBusStop(city, item);
  for (const item of VENDING) buildVending(city, item);
  buildBarriers(city);
  buildStreetFurniture(city);
  buildGate(city);
  joinArena(builder);

  const fire = createFire({ flames, smokes, emberArea: HALF });
  builder.backdrop.add(fire.group);
  const lamps = buildFireLights(builder.group);

  let time = 0;
  return {
    ...builder,
    half: HALF,
    spawn: new THREE.Vector3(0, 0, 30),
    robotSpawns: findSpawns(builder.colliders, HALF),
    lighting: LIGHTING,
    glows,
    fog: new THREE.Fog('#2b2030', 40, 170),
    update(dt) {
      time += dt;
      fire.update(dt);
      // Пламя дрожит, и свет от него тоже
      lamps.forEach(({ light, power }, i) => {
        light.intensity = power * (0.82 + Math.sin(time * 9 + i * 2) * 0.1 + Math.sin(time * 23 + i * 5) * 0.08);
      });
    },
  };
}

// ---------- Небо и земля ----------

function buildSky(backdrop, random) {
  const texture = canvasTexture(2048, 1024, (ctx, w, h) => {
    const horizon = h / 2;
    const sky = ctx.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, '#070914');
    sky.addColorStop(0.55, '#141530');
    sky.addColorStop(0.82, '#3b2036');
    sky.addColorStop(1, '#93401f');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, horizon);
    ctx.fillStyle = '#1a1420';
    ctx.fillRect(0, horizon, w, horizon);

    ctx.fillStyle = 'rgba(255,255,255,.7)';
    for (let i = 0; i < 260; i++) ctx.fillRect(random() * w, random() * horizon * 0.6, 1.5, 1.5);

    // Далёкие дома с окнами
    for (const [color, height] of [['#2a1c2c', 90], ['#15121f', 60]]) {
      for (let x = 0; x < w;) {
        const width = 18 + random() * 46;
        const top = horizon - height * (0.35 + random() * 0.65);
        ctx.fillStyle = color;
        ctx.fillRect(x, top, width, horizon - top);
        for (let wx = x + 4; wx < x + width - 5; wx += 7) {
          for (let wy = top + 5; wy < horizon - 4; wy += 8) {
            if (random() > 0.25) continue;
            ctx.fillStyle = random() < 0.3 ? '#ff7a2a' : '#c9a86a';
            ctx.fillRect(wx, wy, 3, 4);
          }
        }
        x += width;
      }
    }
  });
  backdrop.add(new THREE.Mesh(
    new THREE.SphereGeometry(190, 32, 24),
    new THREE.MeshBasicMaterial({ map: texture, side: THREE.BackSide, fog: false, toneMapped: false }),
  ));
  const moon = new THREE.Mesh(
    new THREE.CircleGeometry(7, 40),
    new THREE.MeshBasicMaterial({ color: '#f6ead0', fog: false, toneMapped: false }),
  );
  moon.position.copy(LIGHTING.sunPosition).setLength(180);
  moon.lookAt(0, 0, 0);
  backdrop.add(moon);
}

function buildGround({ group, backdrop, mats, glows }) {
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2 + 40, HALF * 2 + 40), mats.asphalt);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);

  function paint(w, d, x, z, material, y = 0.015, turn = 0) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), material);
    mesh.rotation.set(-Math.PI / 2, 0, turn);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  // Тротуары вокруг кварталов и жёлтая тактильная плитка по их краю
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      paint(20, 20, sx * BLOCK - sx * 2, sz * BLOCK - sz * 2, mats.pavement, 0.01);
      paint(0.35, 20, sx * 9.6, sz * 19, mats.paintYellow);
      paint(20, 0.35, sx * 19, sz * 9.6, mats.paintYellow);
    }
  }
  // Переходы на перекрёстке и осевые линии
  for (const side of [-1, 1]) {
    for (let i = -5; i <= 5; i++) {
      paint(0.55, 3, i * 1.15, side * 8.2, mats.paintWhite);
      paint(3, 0.55, side * 8.2, i * 1.15, mats.paintWhite);
    }
    for (let p = 13; p < HALF; p += 5) {
      paint(0.16, 2.6, 0, side * p, mats.paintWhite);
      paint(2.6, 0.16, side * p, 0, mats.paintWhite);
    }
  }
  paint(2.6, 5.2, -3.3, 20, mats.stopWord);
  paint(2.6, 5.2, 3.3, -20.4, mats.stopWord, 0.015, Math.PI);

  // Цветные отсветы вывесок на асфальте
  const glow = canvasTexture(128, 128, (ctx, w) => {
    const spot = ctx.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    spot.addColorStop(0, 'rgba(255,255,255,1)');
    spot.addColorStop(0.4, 'rgba(255,255,255,.35)');
    spot.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = spot;
    ctx.fillRect(0, 0, w, w);
  });
  const spots = [
    [13, 20, '#ff3ea5'], [-13, 20, '#3d7bff'], [13, -20, '#ff5a1f'], [-13, -20, '#25c46b'],
    [20, 13, '#16b8d9'], [-20, 13, '#ff3b30'], [21, -13, '#ffb020'], [-21, -13, '#8a4bff'],
    [33, 24, '#ff3ea5'], [-33, 26, '#ffb020'], [33, -10, '#3d7bff'], [-33, -22, '#ff3b30'],
    [22, 33, '#25c46b'], [-10, 33, '#8a4bff'], [24, -33, '#ff3b30'], [-22, -33, '#16b8d9'],
  ];
  for (const [x, z, color] of spots) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.MeshBasicMaterial({
      map: glow, color, transparent: true, opacity: 0.34, depthWrite: false, blending: THREE.AdditiveBlending,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.03, z);
    backdrop.add(mesh);
    glows.push(fixedGlow(x, 2.6, z, color, 14, 9));
  }
}

// ---------- Дома ----------

// Брусок с окнами: рисунок стены повторяется каждые 14 м и не растягивается
function buildTower(city, x, z, w, h, d, side, roof = city.mats.roof) {
  const geometry = new THREE.BoxGeometry(w, h, d);
  const uv = geometry.attributes.uv;
  const shift = Math.floor(city.random() * 4) / 4;
  for (let i = 0; i < uv.count; i++) {
    const width = i < 8 ? d : w; // первые 8 вершин — грани, смотрящие вдоль x
    uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(width / 3.5)) / 4 + shift, uv.getY(i) * Math.round(h / 3.2) / 4);
  }
  const mesh = new THREE.Mesh(geometry, [side, side, roof, roof, side, side]);
  mesh.position.set(x, h / 2, z);
  return addMesh(mesh, city.group);
}

// Кольцо домов вокруг арены. На концах проспектов стоит строительный забор
function buildEdge(city) {
  const { solid, mats, random, flames, smokes } = city;
  const depth = 10;
  const center = HALF + depth / 2;
  const slots = [-31, -21, -11, 11, 21, 31];
  const burning = new Set(['0:1', '0:4', '1:0', '1:3', '2:2', '2:5', '3:1', '3:4']);
  let count = 0;

  for (let side = 0; side < 4; side++) {
    // Поворот стороны: 0 — север, 1 — восток, 2 — юг, 3 — запад
    const turn = -side * Math.PI / 2;
    const place = (along, out) => {
      const x = along * Math.cos(turn) - out * Math.sin(turn);
      const z = -along * Math.sin(turn) - out * Math.cos(turn);
      return [Math.round(x * 100) / 100, Math.round(z * 100) / 100];
    };
    const isX = side % 2 === 0; // фасад тянется вдоль x
    slots.forEach((along, i) => {
      const isBurning = burning.has(`${side}:${i}`);
      const h = 11 + Math.floor(random() * 5) * 3.2;
      const [x, z] = place(along, center);
      const material = isBurning ? mats.burnt : mats.walls[count % mats.walls.length];
      buildTower(city, x, z, isX ? 10 : depth, h, isX ? depth : 10, material);
      const front = (offset, out = 0) => place(along + offset, HALF - out);
      buildShop(city, front, turn, 9.4, count);
      if (isBurning) {
        for (const [offset, y, w, height] of [[-2.6, 5.4, 2.6, 4.5], [1.8, 8.4, 3, 5], [0, h - 0.4, 9, 7]]) {
          const [fx, fz] = front(offset, y > h - 1 ? -2 : 0.25);
          flames.push({ x: fx, y, z: fz, turn, w, h: height });
        }
        const [sx, sz] = front(0, -4);
        smokes.push({ x: sx, y: h + 2, z: sz, turn, w: 17, h: 26 });
      }
      count++;
    });

    // Забор поперёк проспекта, за ним тёмная улица
    const [x, z] = place(0, HALF + 0.15);
    const w = STREET_END * 2;
    city.box(x, 0, z, isX ? w : 0.3, 3.2, isX ? 0.3 : w, mats.fence);
    city.box(x, 3.2, z, isX ? w : 0.4, 0.4, isX ? 0.4 : w, mats.hazard);
    const [wx, wz] = place(0, HALF + 1);
    solid(wx, 0, wz, isX ? HALF * 2 + 4 : 2, 12, isX ? 2 : HALF * 2 + 4);
  }
}

// Первый этаж: витрина, козырёк и вывески. front(сдвиг вдоль фасада, вынос) отдаёт точку на стене
function buildShop({ group, mats, box }, front, turn, width, index) {
  const isX = Math.abs(Math.sin(turn)) < 0.5;
  const size = (along, out) => (isX ? [along, out] : [out, along]);
  function slab(offset, out, y, along, h, thick, material) {
    const [x, z] = front(offset, out);
    const [w, d] = size(along, thick);
    return box(x, y, z, w, h, d, material);
  }
  function panel(offset, out, y, w, h, material) {
    const [x, z] = front(offset, out);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    mesh.position.set(x, y + h / 2, z);
    mesh.rotation.y = turn;
    group.add(mesh);
  }
  panel(0, 0.03, 0, width * 0.86, 2.8, mats.shops[index % mats.shops.length]);
  slab(0, 0.35, 2.85, width * 0.9, 0.14, 0.7, mats.awnings[index % mats.awnings.length]);
  if (index % 2 === 0) panel(0, 0.06, 3.15, Math.min(width * 0.7, 6.4), 1.1, mats.boards[(index / 2) % mats.boards.length]);

  // Вертикальная вывеска торчит из стены поперёк улицы
  const [x, z] = front((index % 3 - 1) * width * 0.3 + (index % 2 ? 1.2 : -1.2), 0.75);
  const face = mats.signs[index % mats.signs.length];
  const [w, d] = size(0.22, 1);
  const materials = isX
    ? [face, face, mats.dark, mats.dark, mats.dark, mats.dark]
    : [mats.dark, mats.dark, mats.dark, mats.dark, face, face];
  const y = 4.4 + (index % 3) * 0.5;
  const sign = new THREE.Mesh(new THREE.BoxGeometry(w, 3.8, d), materials);
  sign.position.set(x, y + 1.9, z);
  group.add(sign);
}

// Квартал: невысокий дом с магазинами на все четыре стороны
function buildBlock(city, cx, cz, isBurning) {
  const { solid, mats, random, box, flames, smokes } = city;
  const h = 6.4 + Math.floor(random() * 2) * 3.2;
  const half = BLOCK_SIZE / 2;
  buildTower(city, cx, cz, BLOCK_SIZE, h, BLOCK_SIZE, isBurning ? mats.burnt : mats.walls[Math.floor(random() * mats.walls.length)]);
  solid(cx, 0, cz, BLOCK_SIZE, h, BLOCK_SIZE);

  for (let side = 0; side < 4; side++) {
    const turn = side * Math.PI / 2;
    const front = (offset, out = 0) => [
      cx + Math.sin(turn) * (half + out) + Math.cos(turn) * offset,
      cz + Math.cos(turn) * (half + out) - Math.sin(turn) * offset,
    ];
    buildShop(city, front, turn, 10.5, Math.floor(random() * 30));
    if (isBurning) {
      for (const [offset, y, w, height] of [[-3, 3.6, 2.8, 4], [2.4, 4.2, 3, 4.6]]) {
        const [x, z] = front(offset, 0.2);
        flames.push({ x, y, z, turn, w, h: height });
      }
    }
  }
  if (isBurning) {
    for (const turn of [0.4, 1.97]) flames.push({ x: cx, y: h - 0.4, z: cz, turn, w: 11, h: 8 });
    smokes.push({ x: cx, y: h + 3, z: cz, turn: 0.8, w: 18, h: 26 });
  } else {
    // Баки и блоки вентиляции на крыше
    box(cx - 2.5, h, cz + 1.5, 2, 1.6, 2, mats.metal);
    solid(cx - 2.5, h, cz + 1.5, 2, 1.6, 2);
    box(cx + 2.8, h, cz - 2, 2.6, 1, 1.4, mats.dark);
    solid(cx + 2.8, h, cz - 2, 2.6, 1, 1.4);
  }
}

// ---------- Транспорт ----------

const CAR_LENGTH = 4.3;
const CAR_WIDTH = 1.76;

// Боковой профиль, вытянутый на ширину машины. Точки — [вперёд, вверх]
function profile(points, width) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
  geometry.translate(0, 0, -width / 2);
  return geometry;
}

const SHAPES = {
  sedan: {
    body: profile([[-2.15, 0.3], [2.1, 0.3], [2.15, 0.72], [1.95, 0.86], [1.05, 0.94], [0.42, 1.4], [-1.0, 1.42], [-1.6, 0.98], [-2.1, 0.94]], CAR_WIDTH),
    side: profile([[0.86, 0.97], [0.36, 1.33], [-0.95, 1.35], [-1.38, 0.99]], CAR_WIDTH + 0.02),
    glass: profile([[1.07, 0.97], [0.45, 1.37], [-1.03, 1.39], [-1.58, 1.0]], CAR_WIDTH - 0.24),
    height: 1.42, cabin: [-0.35, 2.5],
  },
  van: {
    body: profile([[-2.15, 0.3], [2.15, 0.3], [2.15, 0.95], [1.6, 1.86], [1.4, 1.95], [-2.05, 1.95], [-2.15, 1.85]], CAR_WIDTH),
    side: profile([[1.72, 1.1], [1.4, 1.7], [-1.95, 1.72], [-1.95, 1.1]], CAR_WIDTH + 0.02),
    glass: profile([[2.13, 1.05], [1.68, 1.8], [-2.19, 1.75], [-2.19, 1.1]], CAR_WIDTH - 0.24),
    height: 1.95, cabin: null,
  },
};
const wheelGeometry = new THREE.CylinderGeometry(0.33, 0.33, 0.22, 16).rotateX(Math.PI / 2);

function buildCarModel(mats, shape, paint, isWreck) {
  const car = new THREE.Group();
  addMesh(new THREE.Mesh(shape.body, paint), car);
  const glass = isWreck ? mats.dark : mats.glass;
  addMesh(new THREE.Mesh(shape.side, glass), car);
  addMesh(new THREE.Mesh(shape.glass, glass), car);
  for (const x of [-1.35, 1.35]) {
    for (const z of [-0.8, 0.8]) {
      const wheel = addMesh(new THREE.Mesh(wheelGeometry, mats.rubber), car);
      wheel.position.set(x, 0.33, z);
    }
  }
  return car;
}

function placeAlong(object, x, z, axis) {
  object.position.set(x, 0, z);
  if (axis === 'z') object.rotation.y = Math.PI / 2;
}

function solidAlong(solid, x, z, axis, shift, y, length, h, width) {
  // Машина вдоль z повёрнута на 90°: её перёд смотрит в сторону -z
  return axis === 'x'
    ? solid(x + shift, y, z, length, h, width)
    : solid(x, y, z - shift, width, h, length);
}

function buildCar({ group, box, solid, breakable, mats }, [x, z, axis, kind, color]) {
  const shape = kind === 'van' ? SHAPES.van : SHAPES.sedan;
  const paint = new THREE.MeshLambertMaterial({ color });
  const car = buildCarModel(mats, shape, paint, false);
  for (const side of [-0.62, 0.62]) {
    box(2.14, 0.62, side, 0.05, 0.14, 0.34, mats.headlight, car);
    box(-2.13, 0.7, side, 0.05, 0.14, 0.34, mats.taillight, car);
  }
  if (kind === 'taxi') box(-0.3, 1.42, 0, 0.2, 0.2, 0.7, mats.taxiSign, car);
  placeAlong(car, x, z, axis);
  group.add(car);

  const own = [];
  if (shape.cabin) {
    // На капот можно запрыгнуть, а с него — на крышу
    own.push(solidAlong(solid, x, z, axis, 0, 0, CAR_LENGTH, 0.94, CAR_WIDTH));
    own.push(solidAlong(solid, x, z, axis, shape.cabin[0], 0.94, shape.cabin[1], shape.height - 0.94, CAR_WIDTH));
  } else {
    own.push(solidAlong(solid, x, z, axis, 0, 0, CAR_LENGTH, shape.height, CAR_WIDTH));
  }
  breakable(car, own, paint, true);
}

function buildWreck({ group, solid, mats, flames, smokes }, x, z, axis) {
  const wreck = buildCarModel(mats, SHAPES.sedan, mats.charred, true);
  placeAlong(wreck, x, z, axis);
  group.add(wreck);
  solidAlong(solid, x, z, axis, 0, 0, CAR_LENGTH, 0.94, CAR_WIDTH);
  solidAlong(solid, x, z, axis, -0.35, 0.94, 2.5, 0.48, CAR_WIDTH);
  for (const turn of [0.3, 1.87]) flames.push({ x, y: 0.7, z, turn, w: 2.6, h: 2.6 });
  smokes.push({ x, y: 2.2, z, turn: 0.9, w: 5, h: 10 });
}

function buildBus({ group, box, solid, mats }, [x, z, axis, color]) {
  const bus = new THREE.Group();
  const paint = new THREE.MeshLambertMaterial({ color });
  box(0, 0.35, 0, 9, 1, 2.4, paint, bus);
  box(0, 1.35, 0, 8.96, 1.15, 2.36, mats.busWindows, bus);
  box(0, 2.5, 0, 9, 0.5, 2.4, mats.busTop, bus);
  box(4.5, 2.52, 0, 0.06, 0.4, 1.8, mats.busSign, bus);
  for (const side of [-0.85, 0.85]) {
    box(4.5, 0.7, side, 0.05, 0.22, 0.4, mats.headlight, bus);
    box(-4.5, 0.75, side, 0.05, 0.22, 0.3, mats.taillight, bus);
  }
  for (const wx of [-2.9, 2.9]) {
    for (const wz of [-1.1, 1.1]) {
      const wheel = addMesh(new THREE.Mesh(wheelGeometry, mats.rubber), bus);
      wheel.scale.set(1.4, 1.4, 1.2);
      wheel.position.set(wx, 0.46, wz);
    }
  }
  placeAlong(bus, x, z, axis);
  group.add(bus);
  solidAlong(solid, x, z, axis, 0, 0, 9, 3, 2.4);
}

// ---------- Укрытия на тротуарах ----------

function buildBusStop({ group, box, solid, breakable, mats }, [x, z, axis, open]) {
  const stop = new THREE.Group();
  // Стенка сзади, рекламный щит сбоку, крыша, лавка и знак. Открыта в сторону +z самой модели
  box(0, 0.25, -0.65, 4.2, 1.95, 0.1, mats.frosted, stop);
  box(-2.05, 0.1, 0, 0.14, 2.1, 1.3, mats.poster, stop);
  box(2.05, 0, 0.6, 0.1, 2.35, 0.1, mats.metal, stop);
  box(0, 2.35, 0, 4.6, 0.14, 1.7, mats.metal, stop);
  box(0, 2.27, 0, 3.6, 0.06, 0.16, mats.whiteLight, stop);
  box(0.3, 0.42, -0.35, 2.6, 0.08, 0.42, mats.wood, stop);
  for (const bx of [-0.7, 1.3]) box(bx, 0, -0.35, 0.08, 0.42, 0.36, mats.metal, stop);
  box(2.9, 0, 0.5, 0.08, 2.5, 0.08, mats.metal, stop);
  box(2.9, 2.1, 0.5, 0.75, 0.75, 0.1, mats.stopSign, stop);

  const turn = axis === 'x' ? (open > 0 ? 0 : Math.PI) : open * Math.PI / 2;
  stop.position.set(x, 0, z);
  stop.rotation.y = turn;
  group.add(stop);

  const place = (px, pz, w, d, y, h) => {
    const cos = Math.round(Math.cos(turn));
    const sin = Math.round(Math.sin(turn));
    return solid(
      x + px * cos + pz * sin, y, z - px * sin + pz * cos,
      cos ? w : d, h, cos ? d : w,
    );
  };
  breakable(stop, [
    place(0, -0.65, 4.2, 0.14, 0, 2.35),
    place(-2.05, 0, 0.16, 1.3, 0, 2.35),
    place(0.3, -0.35, 2.6, 0.42, 0, 0.5),
    place(0, 0, 4.6, 1.7, 2.35, 0.14),
  ], mats.metal, true);
}

function buildVending({ group, box, solid, breakable, mats }, [x, z, turn]) {
  const machine = new THREE.Group();
  const index = Math.abs(Math.round(x + z)) % mats.vending.length;
  box(0, 0, 0, 1.05, 1.9, 0.75, mats.vendingBody[index], machine);
  box(0, 0.12, 0.38, 0.95, 1.7, 0.03, mats.vending[index], machine);
  machine.position.set(x, 0, z);
  machine.rotation.y = turn;
  group.add(machine);
  const isX = Math.abs(Math.sin(turn)) < 0.5;
  breakable(machine, [solid(x, 0, z, isX ? 1.05 : 0.8, 1.9, isX ? 0.8 : 1.05)], mats.vendingBody[index], true);
}

function buildBarriers({ box, solid, mats }) {
  for (const [x, z, axis] of BARRIERS) {
    const [w, d] = axis === 'x' ? [3, 0.5] : [0.5, 3];
    box(x, 0, z, w, 0.8, d, mats.concrete);
    box(x, 0.8, z, w, 0.3, d, mats.hazard);
    solid(x, 0, z, w, 1.1, d);
  }
}

function buildStreetFurniture({ box, solid, backdrop, mats, glows }) {
  // Светофоры на углах перекрёстка
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = sx * 10.2;
      const z = sz * 7.6;
      box(x, 0, z, 0.2, 5.4, 0.2, mats.metal);
      solid(x, 0, z, 0.24, 5.4, 0.24);
      box(x - sx * 1.6, 5, z, 3.2, 0.12, 0.12, mats.metal);
      box(x - sx * 2.6, 4.75, z, 1.3, 0.45, 0.2, mats.dark);
      const lit = sx === sz ? 0 : 2;
      [mats.lightGreen, mats.lightYellow, mats.lightRed].forEach((material, i) => {
        box(x - sx * 2.6 + (i - 1) * 0.4, 4.84, z, 0.26, 0.26, 0.24, i === lit ? material : mats.metal);
      });
    }
  }
  // Столбы с проводами вдоль проспектов и фонари на них
  const poles = [];
  for (const x of [-12.6, 12.6]) {
    for (const z of [-29.5, -13, 13, 29.5]) {
      box(x, 0, z, 0.28, 8.4, 0.28, mats.concrete);
      box(x, 7.6, z, 1.8, 0.12, 0.12, mats.metal);
      box(x + 0.35, 6.4, z, 0.5, 0.8, 0.5, mats.metal);
      box(x - Math.sign(x) * 0.9, 5.6, z, 1.6, 0.1, 0.12, mats.metal);
      box(x - Math.sign(x) * 1.6, 5.5, z, 0.7, 0.1, 0.24, mats.whiteLight);
      solid(x, 0, z, 0.3, 8.4, 0.3);
      const lampX = x - Math.sign(x) * 1.6;
      backdrop.add(lightCone(lampX, 5.5, z, '#cfe0ff', 2.6, 0.16));
      glows.push(fixedGlow(lampX, 5.1, z, '#cfe0ff', 26, 11));
      poles.push([x, z]);
    }
  }
  const points = [];
  const wire = (x1, y1, z1, x2, y2, z2) => {
    const steps = 10;
    const at = (t) => [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t - Math.sin(t * Math.PI) * 0.8, z1 + (z2 - z1) * t];
    for (let i = 0; i < steps; i++) points.push(...at(i / steps), ...at((i + 1) / steps));
  };
  for (let i = 0; i + 1 < poles.length; i++) {
    const [x, z] = poles[i];
    const [nextX, nextZ] = poles[i + 1];
    if (x === nextX) for (const dx of [-0.8, 0, 0.8]) wire(x + dx, 7.75, z, x + dx, 7.75, nextZ);
  }
  for (const z of [-13, 13]) wire(-12.6, 7.4, z, 12.6, 7.4, z);
  const wires = new THREE.BufferGeometry();
  wires.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  backdrop.add(new THREE.LineSegments(wires, new THREE.LineBasicMaterial({ color: '#0c0d14' })));
}

// Красные ворота тории в северном конце проспекта и бумажные фонари
function buildGate({ group, box, solid, mats }) {
  const z = -33.2;
  for (const x of [-3.2, 3.2]) {
    box(x, 0, z, 0.55, 5.6, 0.55, mats.torii);
    box(x, 0, z, 0.75, 0.6, 0.75, mats.dark);
    solid(x, 0, z, 0.75, 5.6, 0.75);
  }
  box(0, 4.3, z, 7.4, 0.4, 0.4, mats.torii);
  box(0, 5.6, z, 8.6, 0.45, 0.6, mats.torii);
  box(0, 6.05, z, 9.2, 0.2, 0.8, mats.dark);
  box(0, 4.7, z, 0.8, 0.9, 0.2, mats.dark);

  const lantern = new THREE.SphereGeometry(0.26, 14, 10).scale(1, 1.25, 1);
  for (const [x, y, lz] of [
    [-2, 3.8, z], [-0.7, 3.8, z], [0.7, 3.8, z], [2, 3.8, z],
    [14.4, 2.3, 21], [14.4, 2.3, 22.2], [14.4, 2.3, 23.4], [-14.4, 2.3, -22], [-14.4, 2.3, -23.2],
    [-20, 2.3, 14.4], [-21.2, 2.3, 14.4], [-22.4, 2.3, 14.4], [20, 2.3, -14.4], [18.8, 2.3, -14.4],
  ]) {
    const mesh = new THREE.Mesh(lantern, mats.lantern);
    mesh.position.set(x, y, lz);
    group.add(mesh);
  }
}

// Лампы рядом с самыми большими пожарами
function buildFireLights(group) {
  return [
    [0.6, 3, 1.2, 90, 20], [14, 6, -14, 160, 30], [-30, 5, 1, 70, 18], [0, 9, 34, 120, 32], [24, 5, -31, 90, 24],
  ].map(([x, y, z, power, distance]) => {
    const light = new THREE.PointLight('#ff7a2e', power, distance);
    light.position.set(x, y, z);
    group.add(light);
    return { light, power };
  });
}

// ---------- Материалы: все рисунки сделаны кодом ----------

function createMaterials(random) {
  const matte = (options) => new THREE.MeshLambertMaterial(options);
  const glowing = (options) => new THREE.MeshBasicMaterial({ toneMapped: false, ...options });

  // Стена 4 на 4 окна и такая же картинка, где видны только светящиеся окна
  function wall(base, frame, litShare, litColors) {
    const windows = Array.from({ length: 16 }, () => (
      random() < litShare ? litColors[Math.floor(random() * litColors.length)] : null
    ));
    const draw = (onlyLight) => canvasTexture(512, 512, (ctx, w, h) => {
      ctx.fillStyle = onlyLight ? '#000' : base;
      ctx.fillRect(0, 0, w, h);
      if (!onlyLight) speckle(ctx, w, h, 5000, random);
      windows.forEach((light, i) => {
        const x = (i % 4) * 128;
        const y = Math.floor(i / 4) * 128;
        if (!onlyLight) {
          ctx.fillStyle = 'rgba(0,0,0,.35)';
          ctx.fillRect(x, y + 118, 128, 8);
          ctx.fillStyle = frame;
          ctx.fillRect(x + 18, y + 22, 92, 78);
        }
        ctx.fillStyle = light ?? (onlyLight ? '#000' : '#10131c');
        ctx.fillRect(x + 24, y + 28, 38, 66);
        ctx.fillRect(x + 66, y + 28, 38, 66);
      });
    });
    const map = draw(false);
    const emissiveMap = draw(true);
    for (const texture of [map, emissiveMap]) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    return matte({ map, emissiveMap, emissive: '#ffffff', emissiveIntensity: 0.9 });
  }

  const warm = ['#e8b45a', '#d99a48', '#f0d9a0', '#9fc4e8'];
  const sign = (text, back, ink) => glowing({ map: canvasTexture(128, 486, (ctx, w, h) => {
    ctx.fillStyle = back;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 6;
    ctx.strokeRect(9, 9, w - 18, h - 18);
    ctx.fillStyle = ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const step = (h - 50) / text.length;
    ctx.font = `bold ${Math.min(88, step * 0.92)}px ${JAPANESE}`;
    [...text].forEach((letter, i) => {
      // В вертикальной строке знак долготы пишут вертикально
      ctx.save();
      ctx.translate(w / 2, 25 + step * (i + 0.5));
      if (letter === 'ー') ctx.rotate(Math.PI / 2);
      ctx.fillText(letter, 0, 0);
      ctx.restore();
    });
  }) });
  const board = (text, back, ink, w = 768, h = 132) => glowing({ map: canvasTexture(w, h, (ctx) => {
    ctx.fillStyle = back;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold ${Math.min(h * 0.7, w / text.length * 0.86)}px ${JAPANESE}`;
    ctx.fillText(text, w / 2, h / 2 + 4);
  }) });

  const shop = (light, items) => glowing({ color: '#d8d8d8', map: canvasTexture(512, 180, (ctx, w, h) => {
    ctx.fillStyle = '#14161e';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i++) {
      const x = 10 + i * 125;
      const shine = ctx.createLinearGradient(0, 10, 0, h);
      shine.addColorStop(0, light);
      shine.addColorStop(1, '#2a2026');
      ctx.fillStyle = shine;
      ctx.fillRect(x, 12, 117, h - 20);
      for (let k = 0; k < 14; k++) {
        ctx.fillStyle = items[Math.floor(random() * items.length)];
        ctx.fillRect(x + 6 + (k % 7) * 15, k < 7 ? 70 : 112, 11, 20 + random() * 12);
      }
    }
  }) });
  const shutter = matte({ map: canvasTexture(512, 180, (ctx, w, h) => {
    for (let y = 0; y < h; y += 12) {
      ctx.fillStyle = '#747b88';
      ctx.fillRect(0, y, w, 12);
      ctx.fillStyle = '#454b57';
      ctx.fillRect(0, y + 9, w, 3);
    }
  }) });

  const vending = ['#e8eef5', '#ffe3e0', '#dff1ff'].map((back) => glowing({ color: '#dddddd', map: canvasTexture(128, 230, (ctx, w, h) => {
    ctx.fillStyle = back;
    ctx.fillRect(0, 0, w, h);
    const drinks = ['#d8321f', '#1c9ad6', '#25a35c', '#f0b429', '#5b46d6', '#7a4a2c'];
    for (let row = 0; row < 3; row++) {
      for (let i = 0; i < 7; i++) {
        ctx.fillStyle = drinks[Math.floor(random() * drinks.length)];
        ctx.fillRect(9 + i * 16, 14 + row * 42, 11, 27);
      }
      ctx.fillStyle = '#4a5160';
      ctx.fillRect(6, 43 + row * 42, w - 12, 4);
    }
    ctx.fillStyle = '#1b1e27';
    ctx.fillRect(12, 178, 78, 34);
  }) }));

  const asphalt = canvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#4a4c57';
    ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, 16000, random);
    ctx.strokeStyle = 'rgba(0,0,0,.25)';
    for (let i = 0; i < 7; i++) {
      ctx.beginPath();
      let x = random() * w;
      let y = random() * h;
      ctx.moveTo(x, y);
      for (let k = 0; k < 6; k++) ctx.lineTo(x += (random() - 0.5) * 90, y += (random() - 0.5) * 90);
      ctx.stroke();
    }
  });
  asphalt.wrapS = asphalt.wrapT = THREE.RepeatWrapping;
  asphalt.repeat.set(14, 14);
  const tiles = canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#74727c';
    ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, 3000, random);
    ctx.strokeStyle = 'rgba(20,20,30,.45)';
    ctx.lineWidth = 3;
    for (let i = 0; i <= 4; i++) ctx.strokeRect(i * 64 - 64, 0, 64, h);
    for (let i = 0; i <= 4; i++) ctx.strokeRect(0, i * 64 - 64, w, 64);
  });
  tiles.wrapS = tiles.wrapT = THREE.RepeatWrapping;
  tiles.repeat.set(8, 8);
  const hazard = canvasTexture(256, 32, (ctx, w, h) => {
    ctx.fillStyle = '#e0a81e';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1b1c20';
    for (let x = -h; x < w; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, h);
      ctx.lineTo(x + 16, h);
      ctx.lineTo(x + 16 + h, 0);
      ctx.lineTo(x + h, 0);
      ctx.fill();
    }
  });
  const fence = canvasTexture(256, 64, (ctx, w, h) => {
    for (let x = 0; x < w; x += 16) {
      ctx.fillStyle = x % 32 ? '#c3c8d0' : '#a4aab4';
      ctx.fillRect(x, 0, 16, h);
    }
    ctx.fillStyle = '#2c8a5a';
    ctx.fillRect(0, 44, w, 12);
  });
  const stopWord = canvasTexture(256, 512, (ctx, w, h) => {
    ctx.fillStyle = '#e2e0da';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 170px ${JAPANESE}`;
    ['止', 'ま', 'れ'].forEach((letter, i) => ctx.fillText(letter, w / 2, h * (i + 0.5) / 3));
  });
  const busWindows = canvasTexture(512, 64, (ctx, w, h) => {
    ctx.fillStyle = '#171a24';
    ctx.fillRect(0, 0, w, h);
    for (let x = 6; x < w - 20; x += 63) {
      ctx.fillStyle = '#e3c98c';
      ctx.fillRect(x, 5, 55, h - 12);
      ctx.fillStyle = '#6b5136';
      ctx.fillRect(x + 8, 34, 16, 24);
      ctx.fillRect(x + 32, 34, 16, 24);
    }
  });
  const poster = canvasTexture(128, 208, (ctx, w, h) => {
    const back = ctx.createLinearGradient(0, 0, w, h);
    back.addColorStop(0, '#ff4f8b');
    back.addColorStop(1, '#ffb03a');
    ctx.fillStyle = back;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(w / 2, 76, 38, 0, Math.PI * 2);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.font = `bold 42px ${JAPANESE}`;
    ctx.fillText('祭り', w / 2, 168);
  });

  return {
    walls: [
      wall('#565b6b', '#8d93a3', 0.35, warm), wall('#6b4b47', '#9a8279', 0.3, warm),
      wall('#3e4760', '#77809a', 0.45, warm), wall('#6f6a62', '#a39c8f', 0.25, warm),
    ],
    burnt: wall('#2f2826', '#1a1514', 0.75, ['#ff6a1a', '#ff8c2a', '#d9420e', '#ffb347']),
    signs: VERTICAL_SIGNS.map((item) => sign(...item)),
    boards: BOARDS.map((item) => board(...item)),
    shops: [shop('#ffe2a8', ['#c4161c', '#e8c26a', '#6b8f3a', '#f1e6cc']), shutter,
      shop('#cfe8ff', ['#1c9ad6', '#25a35c', '#d8321f', '#f0b429']), shop('#ffc9a0', ['#7a2c1c', '#c96a2a', '#2f3a55'])],
    awnings: ['#a3222a', '#26406e', '#2f6f52', '#b0752a'].map((color) => matte({ color })),
    vending,
    vendingBody: ['#d5d8de', '#c4161c', '#1f55b0'].map((color) => matte({ color })),
    asphalt: addMirror(matte({ map: asphalt }), WET),
    pavement: addMirror(paintMaterial({ map: tiles, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), WET),
    paintWhite: addMirror(paintMaterial({ color: '#c9c8cf' }), WET),
    paintYellow: addMirror(paintMaterial({ color: '#c99a22' }), WET),
    stopWord: paintMaterial({ map: stopWord, transparent: true }),
    hazard: matte({ map: hazard }),
    fence: matte({ map: fence }),
    concrete: matte({ color: '#8d8c94' }),
    metal: matte({ color: '#6d727e' }),
    dark: matte({ color: '#1d1f28' }),
    roof: matte({ color: '#3b3d49' }),
    wood: matte({ color: '#8a5c36' }),
    torii: matte({ color: '#d0301f' }),
    glass: matte({ color: '#1a2233', emissive: '#1b2a44', emissiveIntensity: 0.6 }),
    rubber: matte({ color: '#191a1f' }),
    charred: matte({ color: '#2a2422' }),
    frosted: matte({ color: '#a9c4cf', emissive: '#4c6a78', emissiveIntensity: 0.6 }),
    busTop: matte({ color: '#d9d4c6' }),
    busWindows: glowing({ map: busWindows, color: '#cfcfcf' }),
    busSign: board('回送', '#14161e', '#ffb03a', 256, 56),
    poster: glowing({ map: poster, color: '#d8d8d8' }),
    stopSign: board('バス', '#f4f1e6', '#1f55b0', 128, 128),
    taxiSign: glowing({ color: '#ffe9a8' }),
    headlight: glowing({ color: '#fff1c8' }),
    taillight: glowing({ color: '#ff2418' }),
    whiteLight: glowing({ color: '#eaf2ff' }),
    lantern: glowing({ color: '#ff4a26' }),
    lightGreen: glowing({ color: '#25e0a0' }),
    lightYellow: glowing({ color: '#ffc62e' }),
    lightRed: glowing({ color: '#ff3a2a' }),
  };
}
