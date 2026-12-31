// Уровень 3: тронный зал внутри корабля пришельцев.
// Размеры в метрах. Центр зала в точке (0, 0), игрок входит с юга (+z), трон стоит у северной стены.
import * as THREE from 'three';
import { addLights, addMesh, canvasTexture, createBuilder, findSpawns, seededRandom, speckle } from './build.js';
import { fixedGlow, lightCone } from './glow.js';
import { bevelBox, joinArena, metal, tubeShape, whitenAll } from './metal.js';
import { addMirror } from './mirror.js';

const HALF = 32;          // от центра до стены
const CEILING = 14;
const CORNER = 7;         // углы зала срезаны
const DAIS = { z: -29, w: 15, h: 3, d: 6 }; // возвышение с троном: без джетпака на него не забраться

const LIGHTING = {
  look: { rays: 0.0011, toSun: 0.25, halo: 0.00018, corners: 1.3, glow: 0.2, threshold: 0.6 }, // что это, написано в base.js
  sky: '#c6d0e2', ground: '#6b6a7a', skyPower: 4.1,
  sun: '#e6eefc', sunPower: 4.2, sunPosition: new THREE.Vector3(12, 42, 20),
};

const COLUMNS = [[-15, -11], [15, -11], [-15, 13], [15, 13]];

// [x, z, вдоль какой оси]. За высокой стенкой можно стоять, за низкой — присесть
const WALLS = [[-7.5, 5, 'z'], [7.5, -5, 'z'], [-6, -14.5, 'x'], [7, 17, 'x'], [24, 1, 'x'], [-24, 3, 'x']];
const BARRIERS = [
  [0, 9.5, 'x'], [0, -8.5, 'x'], [12, 3.5, 'z'], [-12.5, -3, 'z'], [-13, 22, 'x'], [17, 22, 'x'],
  [22, -8, 'z'], [-22, -7, 'z'], [9, -18, 'x'],
];

// Стены, колонны и стол сносит только последний взрыв Повелителя. Всё ниже может сломать босс, унести тарелка и разбить змей
// [x, z, размер, высота низа]
const CRATES = [
  [4.6, 5, 2, 0], [4.6, 6.7, 1.2, 0], [-5, -5.5, 2, 0], [-3.3, -5.5, 1.2, 0],
  [-5, 15, 2, 0], [-5, 15, 1.2, 2], [-3.2, 15.2, 1.2, 0], [21, 8.5, 2, 0], [22.8, 8.5, 1.2, 0],
  [-21, 12, 2, 0], [-21, 14.1, 2, 0], [-21, 13, 1.2, 2], [13, -20, 2, 0], [-14, -20, 2, 0], [-12.2, -20, 1.2, 0],
  [26, -16, 2, 0], [-27, -14, 2, 0], [25, 18, 1.2, 0], [-26, 21, 2, 0], [3, 23, 1.2, 0], [-1.6, -17.5, 1.2, 0],
];
const PODS = [
  [-10.5, 9.5], [10.8, 9], [-9.5, -9], [10, -10.5], [28.5, 11], [28.5, 13], [28.5, -4], [28.5, -6],
  [-28.5, -3], [-28.5, -5], [-28.5, 9], [18.5, -16.5], [-18.5, 18.5], [9.5, 24],
];
// [x, z, угол вокруг вертикали]
const CONSOLES = [[-17.5, 5.5, 0], [18, 4.5, Math.PI], [-20, -14.5, Math.PI / 2], [20.5, 14.5, -Math.PI / 2], [-8.5, 20, 0], [3.5, -12.5, Math.PI]];

export function createShip() {
  const builder = createBuilder();
  const random = seededRandom(41);
  const mats = createMaterials(random);
  // Бруски со скошенными гранями. y — высота нижней грани
  const box = (x, y, z, w, h, d, material, parent = builder.group) => {
    const mesh = addMesh(new THREE.Mesh(bevelBox(w, h, d), material), parent);
    mesh.position.set(x, y + h / 2, z);
    return mesh;
  };
  const ship = { ...builder, box, mats, random };

  addLights(builder.group, LIGHTING, 50);
  buildSpace(builder.backdrop, random);
  buildFloor(ship);
  buildHull(ship);
  buildDais(ship);
  const rings = buildColumns(ship);
  const { planet, isWhole } = buildTable(ship);
  buildCovers(ship);
  buildDetails(ship);
  joinArena(builder, [planet, ...rings]);

  const lamps = [
    [0, 9, -23, '#9a62ff', 260, 30], [0, 6, 0, '#7fd6ff', 170, 24], [-23, 8, 20, '#6fc8ff', 200, 30], [23, 8, 20, '#ffb27a', 170, 30],
  ].map(([x, y, z, color, power, distance]) => {
    const light = new THREE.PointLight(color, power, distance);
    light.position.set(x, y, z);
    builder.group.add(light);
    return light;
  });

  // Свет колонн, трона и ламп под потолком
  const columnGlows = COLUMNS.map(([x, z]) => fixedGlow(x, 4, z, '#4fc4ea', 26, 10));
  const tableGlow = fixedGlow(0, 2.9, 0, '#5fd0ff', 20, 9);
  const glows = [
    ...columnGlows, tableGlow,
    fixedGlow(-7, 5, -25, '#9a62ff', 30, 12), fixedGlow(7, 5, -25, '#9a62ff', 30, 12),
  ];
  for (const [x, z] of [[-20, -2], [20, 2], [-8, 14], [8, -14], [-8, -14], [8, 14]]) {
    builder.backdrop.add(lightCone(x, CEILING - 0.6, z, '#bcd8ff', 3.4, 0.1, 0.5));
    glows.push(fixedGlow(x, 5, z, '#bcd8ff', 26, 11));
  }

  let time = 0;
  return {
    ...builder,
    half: HALF,
    spawn: new THREE.Vector3(0, 0, 28),
    menuView: { radius: 11, height: 6.5 }, // между колоннами, ниже потолка
    robotSpawns: findSpawns(builder.colliders, HALF),
    lighting: LIGHTING,
    glows,
    fog: new THREE.Fog('#1a1f2b', 25, 150),
    // Где сидит босс и куда он спрыгнет, когда придёт его очередь
    throne: { x: 0, y: DAIS.h, z: DAIS.z + 0.35, landing: { x: 0, z: -20.5 } },
    update(dt) {
      time += dt;
      planet.rotation.y += 0.25 * dt;
      // Сломанные колонны и стол больше не светят
      planet.visible = isWhole();
      tableGlow.power = planet.visible ? 20 : 0;
      columnGlows.forEach((glow, i) => { glow.power = rings[i * 3].parent.parent ? 26 : 0; });
      rings.forEach((ring, i) => { ring.position.y = 1.6 + ((time * 1.6 + i * 1.75) % (CEILING - 3)); });
      const pulse = 0.85 + Math.sin(time * 2.2) * 0.15;
      mats.violet.color.set('#8a55d6').multiplyScalar(pulse);
      lamps[0].intensity = 260 * pulse;
    },
  };
}

// ---------- Космос за окнами ----------

function buildSpace(backdrop, random) {
  const stars = canvasTexture(4096, 2048, (ctx, w, h) => {
    ctx.fillStyle = '#020308';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 14; i++) {
      const x = random() * w;
      const y = random() * h;
      const cloud = ctx.createRadialGradient(x, y, 0, x, y, 520);
      cloud.addColorStop(0, random() < 0.5 ? 'rgba(90,50,170,.25)' : 'rgba(30,90,160,.22)');
      cloud.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = cloud;
      ctx.fillRect(0, 0, w, h);
    }
    for (let i = 0; i < 5200; i++) {
      const isBig = random() < 0.03;
      ctx.fillStyle = `rgba(${random() < 0.3 ? '255,226,196' : '214,228,255'},${isBig ? 0.95 : 0.15 + random() * 0.6})`;
      ctx.beginPath();
      ctx.arc(random() * w, random() * h, isBig ? 1.9 : 0.7 + random() * 0.5, 0, 7);
      ctx.fill();
    }
  });
  const space = (options) => new THREE.MeshBasicMaterial({ fog: false, toneMapped: false, ...options });
  backdrop.add(new THREE.Mesh(new THREE.SphereGeometry(190, 32, 24), space({ map: stars, side: THREE.BackSide })));

  // Земля: корабль висит прямо над ней. Свет падает сбоку, по краю светится воздух
  const planet = new THREE.Mesh(new THREE.SphereGeometry(36, 64, 48), space({ map: drawEarth(random) }));
  planet.position.set(-150, 14, -25);
  planet.rotation.set(0.3, 1, 0.2);
  const air = new THREE.Mesh(new THREE.SphereGeometry(37.2, 64, 48), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vec4 place = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-place.xyz);
        gl_Position = projectionMatrix * place;
      }`,
    fragmentShader: `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        float edge = 1.0 - max(dot(normalize(vNormal), normalize(vView)), 0.0);
        float glow = pow(edge, 3.0) * smoothstep(1.0, 0.8, edge) * 1.6;
        gl_FragColor = vec4(vec3(0.25, 0.55, 1.0) * glow, 1.0);
      }`,
  }));
  air.position.copy(planet.position);
  const moon = new THREE.Mesh(new THREE.SphereGeometry(9, 32, 20), space({ map: drawMoon(random) }));
  moon.position.set(140, 24, 25);
  backdrop.add(planet, air, moon);
}

// Плавный случайный рельеф от 0 до 1: из него материки, облака и кратеры
function createNoise(random) {
  const SIZE = 256;
  const grid = Float32Array.from({ length: SIZE * SIZE }, random);
  const at = (x, y, period) => grid[((y % SIZE) * SIZE + (x % period)) % grid.length];
  const smooth = (t) => t * t * (3 - 2 * t);
  // u от 0 до 1 замыкается в круг: на шаре не видно шва
  return (u, v, start, octaves) => {
    let sum = 0;
    let power = 0.5;
    for (let i = 0, period = start; i < octaves; i++, period *= 2, power /= 2) {
      const x = u * period;
      const y = v * period / 2 + i * 17;
      const [x0, y0] = [Math.floor(x), Math.floor(y)];
      const [tx, ty] = [smooth(x - x0), smooth(y - y0)];
      const top = at(x0, y0, period) * (1 - tx) + at(x0 + 1, y0, period) * tx;
      const bottom = at(x0, y0 + 1, period) * (1 - tx) + at(x0 + 1, y0 + 1, period) * tx;
      sum += (top * (1 - ty) + bottom * ty) * power;
    }
    return sum / (1 - 1 / 2 ** octaves);
  };
}

function paintSphere(width, getColor) {
  return canvasTexture(width, width / 2, (ctx, w, h) => {
    const image = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) image.data.set(getColor(x / w, y / h), (y * w + x) * 4);
    }
    ctx.putImageData(image, 0, 0);
  });
}

function drawEarth(random) {
  const noise = createNoise(random);
  const mix = (a, b, t) => a.map((value, i) => value + (b[i] - value) * t);
  const step = THREE.MathUtils.smoothstep;
  return paintSphere(1024, (u, v) => {
    const height = noise(u, v, 6, 6);
    const cold = Math.abs(v - 0.5) * 2;
    let color = mix([5, 18, 46], [16, 58, 96], step(height, 0.36, 0.53));
    if (height > 0.53) {
      const dry = noise(u, v + 0.4, 10, 4);
      color = mix([38, 58, 30], [122, 100, 62], step(dry, 0.42, 0.62));
      color = mix(color, [92, 84, 76], step(height, 0.62, 0.74));
    }
    color = mix(color, [226, 234, 240], step(cold + (height - 0.5) * 0.5, 0.82, 0.9));
    const cloud = step(noise(u + v * 0.15, v * 1.6 + 0.2, 8, 6), 0.52, 0.72);
    color = mix(color, [236, 240, 244], cloud * 0.9);
    // Ночная сторона
    const day = 0.05 + 0.95 * step(Math.cos((u - 0.42) * Math.PI * 2) * Math.sin(v * Math.PI), -0.15, 0.55);
    return [...color.map((value) => value * day), 255];
  });
}

function drawMoon(random) {
  const noise = createNoise(random);
  return paintSphere(512, (u, v) => {
    const shade = 60 + noise(u, v, 8, 6) * 120 - (noise(u, v + 0.5, 5, 3) > 0.55 ? 24 : 0);
    return [shade, shade * 0.99, shade * 0.96, 255];
  });
}

// ---------- Корпус ----------

function buildFloor({ group, mats }) {
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, HALF * 2), mats.floor);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);
  // Светящиеся круги в центре и дорожка к трону
  const paint = (geometry, material, x, z) => {
    const mesh = new THREE.Mesh(geometry.rotateX(-Math.PI / 2), material);
    mesh.position.set(x, 0.015, z);
    group.add(mesh);
  };
  paint(new THREE.RingGeometry(5.2, 5.4, 64), mats.cyanLine, 0, 0);
  paint(new THREE.RingGeometry(10.6, 10.72, 80), mats.cyanLine, 0, 0);
  for (const x of [-2.4, 2.4]) {
    paint(new THREE.PlaneGeometry(0.12, 20), mats.violetLine, x, -15.8);
    paint(new THREE.PlaneGeometry(0.12, 20), mats.violetLine, x, 20);
  }
}

// Брусок из панелей: рисунок повторяется каждые 8 м и не растягивается
function panelBox({ group, mats }, x, y, z, w, h, d) {
  const geometry = new THREE.BoxGeometry(w, h, d);
  const { uv } = geometry.attributes;
  const repeat = (length) => Math.max(1, Math.round(length / 2)) / 4;
  for (let i = 0; i < uv.count; i++) {
    const [across, up] = i < 8 ? [d, h] : i < 16 ? [w, d] : [w, h]; // грани вдоль x, y и z
    uv.setXY(i, uv.getX(i) * repeat(across), uv.getY(i) * repeat(up));
  }
  const mesh = addMesh(new THREE.Mesh(geometry, mats.hull), group);
  mesh.position.set(x, y + h / 2, z);
  return mesh;
}

function buildHull(ship) {
  const { group, box, solid, mats } = ship;
  const still = (mesh) => { mesh.castShadow = false; return mesh; }; // свет идёт с потолка, стены его не закрывают
  const thick = 1;
  const far = HALF + thick / 2;

  for (const side of [-1, 1]) {
    // Север и юг — глухие стены
    still(panelBox(ship, 0, 0, side * far, HALF * 2, CEILING, thick));
    solid(0, 0, side * far, HALF * 2 + 4, CEILING + 2, thick);
    solid(side * far, 0, 0, thick, CEILING + 2, HALF * 2 + 4);
    // Запад и восток — окна в космос
    still(panelBox(ship, side * far, 0, 0, thick, 3, HALF * 2));
    still(panelBox(ship, side * far, 10, 0, thick, CEILING - 10, HALF * 2));
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, 7), mats.glass);
    glass.position.set(side * HALF, 6.5, 0);
    glass.rotation.y = -side * Math.PI / 2;
    group.add(glass);
    for (let z = -24; z <= 24; z += 8) {
      still(box(side * (HALF - 0.1), 0, z, 0.9, CEILING, 1.1, mats.rib));
      still(box(side * (HALF - 0.58), 0.6, z, 0.08, CEILING - 1.2, 0.07, z % 16 ? mats.cyan : mats.violet));
    }
    for (const y of [2.94, 10]) still(box(side * (HALF - 0.02), y, 0, 0.2, 0.05, HALF * 2, mats.cyan));
    for (let x = -24; x <= 24; x += 8) {
      if (side < 0 && Math.abs(x) < DAIS.w / 2 + 1) continue;
      still(box(x, 0, side * (HALF - 0.1), 1.1, CEILING, 0.9, mats.rib));
      still(box(x, 0.6, side * (HALF - 0.58), 0.07, CEILING - 1.2, 0.08, x % 16 ? mats.cyan : mats.violet));
    }
    // Запертые ворота, через которые вошёл игрок
    if (side > 0) {
      still(box(0, 0, HALF - 0.15, 7, 6, 0.5, mats.rib));
      still(box(0, 0, HALF - 0.45, 5.6, 5.2, 0.2, mats.dark));
      still(box(0, 0, HALF - 0.57, 0.14, 5.2, 0.06, mats.violet));
    }
  }

  // Срезанные углы. Препятствия — ступенькой из двух брусков: наклонных в игре нет
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const slab = still(panelBox(ship, sx * (HALF - CORNER / 2), 0, sz * (HALF - CORNER / 2), CORNER * Math.SQRT2 + 1, CEILING, 0.8));
      slab.rotation.y = sx * sz * Math.PI / 4;
      const strip = still(box(sx * (HALF - CORNER / 2 - 0.35), 1, sz * (HALF - CORNER / 2 - 0.35), 0.12, CEILING - 2, 0.12, mats.violet));
      strip.rotation.y = Math.PI / 4;
      for (const [w, d] of [[CORNER * 0.72, CORNER * 0.42], [CORNER * 0.42, CORNER * 0.72], [CORNER * 0.57, CORNER * 0.57]]) {
        solid(sx * (HALF - w / 2), 0, sz * (HALF - d / 2), w, CEILING, d);
      }
    }
  }

  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, HALF * 2), mats.ceiling);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = CEILING;
  group.add(ceiling);
  solid(0, CEILING, 0, HALF * 2, 2, HALF * 2);
  for (const [radius, material] of [[7, mats.cyan], [13, mats.violet]]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.07, 8, 96).rotateX(Math.PI / 2), material);
    ring.position.y = CEILING - 0.75;
    group.add(ring);
  }
  for (let x = -24; x <= 24; x += 8) still(box(x, CEILING - 0.7, 0, 0.7, 0.7, HALF * 2, mats.rib));
}

// Возвышение и трон. Сам босс — робот, его сажает сюда robots.js
function buildDais(ship) {
  const { box, solid, mats } = ship;
  const { z, w, h, d } = DAIS;
  panelBox(ship, 0, 0, z, w, h, d);
  box(0, h - 0.25, z, w + 0.3, 0.25, d + 0.3, mats.rib);
  solid(0, 0, z, w + 0.3, h, d + 0.3);
  const front = z + d / 2;
  for (let i = -3; i <= 3; i++) box(i * 2.1, 0.3, front + 0.08, 0.16, h - 0.8, 0.1, i % 2 ? mats.violet : mats.cyan);

  box(0, h, z - 0.35, 2.6, 0.95, 2.2, mats.rib);                 // сиденье
  box(0, h, z - 1.75, 3.4, 6.6, 0.7, mats.dark);                 // спинка
  solid(0, h, z - 1.2, 3.4, 6.6, 1.8);
  for (const side of [-1, 1]) {
    box(side * 1.62, h, z - 0.4, 0.5, 1.95, 2.3, mats.rib);      // подлокотники
    box(side * 1.62, h + 1.95, z - 0.4, 0.56, 0.08, 2.3, mats.violet);
    box(side * 1.85, h, z - 1.8, 0.5, 7.6, 0.9, mats.rib).rotation.z = -side * 0.12;
    box(side * 1.35, h + 1, z - 1.38, 0.1, 5.2, 0.06, mats.violet);
    box(side * 6.4, h, z + 1.6, 0.6, 2.6, 0.6, mats.rib);        // столбики по краям
    box(side * 6.4, h + 2.6, z + 1.6, 0.8, 0.5, 0.8, mats.violet);
  }
}

// Колонны реактора: внутри поднимаются светящиеся кольца
function buildColumns({ group, box, solid, breakable, sturdies, mats }) {
  const core = new THREE.CylinderGeometry(0.75, 0.75, CEILING, 16);
  const cap = new THREE.CylinderGeometry(1.5, 1.7, 1.3, 8);
  const ringGeometry = new THREE.TorusGeometry(0.95, 0.06, 8, 36).rotateX(Math.PI / 2);
  const rings = [];
  for (const [x, z] of COLUMNS) {
    const column = new THREE.Group();
    group.add(column);
    const place = (geometry, material, y, parent = column) => {
      const mesh = addMesh(new THREE.Mesh(geometry, material), parent);
      mesh.position.set(x, y, z);
      return mesh;
    };
    place(core, mats.energy, CEILING / 2).castShadow = false;
    place(cap, mats.rib, 0.65);
    place(cap, mats.rib, CEILING - 0.65, group).rotation.x = Math.PI;
    for (const [dx, dz] of [[1.15, 1.15], [-1.15, 1.15], [1.15, -1.15], [-1.15, -1.15]]) {
      box(x + dx, 0, z + dz, 0.4, CEILING, 0.4, mats.rib, column);
    }
    for (let i = 0; i < 3; i++) {
      const ring = place(ringGeometry, mats.cyan, 2);
      ring.castShadow = false;
      rings.push(ring);
    }
    breakable(column, [solid(x, 0, z, 2.8, CEILING, 2.8)], mats.rib, true, sturdies);
  }
  return rings;
}

// Круглый стол в центре с голограммой Земли
function buildTable({ group, backdrop, solid, breakable, sturdies, mats }) {
  const table = new THREE.Group();
  group.add(table);
  const add = (geometry, material, y, parent = table) => {
    const mesh = addMesh(new THREE.Mesh(geometry, material), parent);
    mesh.position.y = y;
    return mesh;
  };
  add(new THREE.CylinderGeometry(2, 1.6, 1, 12), mats.rib, 0.5);
  add(new THREE.TorusGeometry(1.85, 0.07, 8, 48).rotateX(Math.PI / 2), mats.cyan, 1.02);
  breakable(table, [solid(0, 0, 0, 3.4, 1.05, 3.4)], mats.rib, true, sturdies);
  const planet = new THREE.Group();
  planet.position.y = 2.9;
  const shine = add(new THREE.SphereGeometry(1.15, 20, 14), mats.hologram, 0, planet);
  const lines = add(new THREE.SphereGeometry(1.18, 14, 9), mats.hologramLines, 0, planet);
  shine.castShadow = lines.castShadow = false;
  backdrop.add(planet);
  return { planet, isWhole: () => table.parent !== null };
}

// ---------- Укрытия ----------

function buildCovers(ship) {
  const { group, box, solid, breakable, sturdies, mats } = ship;
  const size = (axis, along, across) => (axis === 'x' ? [along, across] : [across, along]);
  for (const [x, z, axis] of WALLS) {
    const [w, d] = size(axis, 5.6, 0.7);
    const wall = new THREE.Group();
    group.add(wall);
    panelBox({ ...ship, group: wall }, x, 0, z, w, 2.5, d);
    box(x, 2.5, z, w + 0.1, 0.16, d + 0.1, mats.rib, wall);
    box(x, 0, z, w + 0.14, 0.3, d + 0.14, mats.rib, wall);
    box(x, 0.36, z, w + 0.03, 0.045, d + 0.03, mats.violet, wall);
    const [stepX, stepZ] = size(axis, 1.4, 0);
    for (const i of [-1.5, -0.5, 0.5, 1.5]) box(x + stepX * i, 0.3, z + stepZ * i, axis === 'x' ? 0.16 : w + 0.12, 2.2, axis === 'x' ? d + 0.12 : 0.16, mats.rib, wall);
    breakable(wall, [solid(x, 0, z, w, 2.66, d)], mats.rib, true, sturdies);
  }
  for (const [x, z, axis] of BARRIERS) {
    const [w, d] = size(axis, 3.2, 0.6);
    const barrier = new THREE.Group();
    group.add(barrier);
    box(x, 0, z, w, 1.1, d, mats.rib, barrier);
    box(x, 0.88, z, w + 0.03, 0.04, d + 0.03, mats.cyan, barrier);
    const [endX, endZ] = size(axis, 1.35, 0);
    for (const i of [-1, 1]) box(x + endX * i, 0, z + endZ * i, axis === 'x' ? 0.4 : w + 0.12, 1.14, axis === 'x' ? d + 0.12 : 0.4, mats.dark, barrier);
    breakable(barrier, [solid(x, 0, z, w, 1.1, d)], mats.rib, true, sturdies);
  }

  for (const [x, z, s, y] of CRATES) {
    const crate = new THREE.Group();
    crate.position.set(x, y, z);
    group.add(crate);
    box(0, 0.02, 0, s * 0.94, s - 0.04, s * 0.94, mats.crate, crate);
    const edge = s * 0.09;
    for (const y of [0, s - edge]) box(0, y, 0, s, edge, s, mats.rib, crate);
    for (const [cx, cz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) box(cx * (s - edge) / 2, 0, cz * (s - edge) / 2, edge, s, edge, mats.rib, crate);
    box(0, s * 0.62, 0, s * 0.955, s * 0.025, s * 0.955, mats.violet, crate);
    breakable(crate, [solid(x, y, z, s, s, s)], mats.rib, true);
  }

  // Капсулы для перевозки роботов
  const base = new THREE.CylinderGeometry(0.72, 0.8, 0.35, 12);
  const tube = new THREE.CylinderGeometry(0.6, 0.6, 1.7, 16);
  for (const [x, z] of PODS) {
    const pod = new THREE.Group();
    pod.position.set(x, 0, z);
    group.add(pod);
    for (const [geometry, material, y] of [[base, mats.rib, 0.17], [tube, mats.pod, 1.2], [base, mats.rib, 2.2]]) {
      addMesh(new THREE.Mesh(geometry, material), pod).position.y = y;
    }
    // Внутри стоит неготовый робот
    for (const [w, h, d, y] of [[0.3, 0.7, 0.24, 0.4], [0.5, 0.4, 0.3, 1.1], [0.24, 0.24, 0.24, 1.55]]) box(0, y, 0, w, h, d, mats.dark, pod);
    box(0, 1.66, 0.12, 0.16, 0.025, 0.02, mats.cyan, pod);
    for (const angle of [0.8, 2.35, 3.93, 5.5]) {
      const rod = addMesh(new THREE.Mesh(tubeShape(0.035, 1.9), mats.rib), pod);
      rod.position.set(Math.sin(angle) * 0.62, 1.2, Math.cos(angle) * 0.62);
    }
    breakable(pod, [solid(x, 0, z, 1.4, 2.38, 1.4)], mats.rib, true);
  }

  // Пульты с наклонным экраном. Экран смотрит в сторону +z самой модели
  for (const [x, z, turn] of CONSOLES) {
    const console = new THREE.Group();
    console.position.set(x, 0, z);
    console.rotation.y = turn;
    group.add(console);
    box(0, 0, 0, 3, 1, 0.9, mats.rib, console);
    box(0, 0.95, 0.1, 2.8, 0.1, 0.7, mats.screen, console).rotation.x = 0.35;
    box(0, 1.1, -0.38, 2.8, 0.5, 0.1, mats.screen, console);
    const isX = Math.abs(Math.sin(turn)) < 0.5;
    breakable(console, [solid(x, 0, z, isX ? 3 : 0.9, 1.2, isX ? 0.9 : 3)], mats.rib, true);
  }
}

// ---------- Мелкие детали ----------

// Одинаковые детали рисуются за один вызов каждая (instancing), поэтому их может быть много.
// Они ни на что не влияют: пули летят сквозь них в стену
function buildDetails({ backdrop, mats, random }) {
  const dummy = new THREE.Object3D();
  const many = (geometry, material, places) => {
    const mesh = new THREE.InstancedMesh(geometry, material, places.length);
    places.forEach(([x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1], i) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(rx, ry, rz);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.receiveShadow = true;
    backdrop.add(mesh);
  };
  // Перебирает пролёты между рёбрами вдоль всех стен. put(сдвиг вдоль стены, высота, отступ) считает место
  const pipes = [];
  const thin = [];
  const clamps = [];
  const boxes = [];
  const vents = [];
  const lamps = [];
  const half = Math.PI / 2;
  for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const put = (along, y, gap) => [sx * (HALF - gap) + (sx ? 0 : along), y, sz * (HALF - gap) + (sz ? 0 : along)];
    const across = sx ? [half, 0, 0] : [0, 0, half];  // труба вдоль стены
    const turn = sx ? half : 0;
    for (let bay = -20; bay <= 20; bay += 8) {
      const isDais = sz < 0 && Math.abs(bay) < 10;
      const isGate = sz > 0 && Math.abs(bay) < 6;
      if (!isGate && !isDais) {
        pipes.push([...put(bay, 0.45, 0.28), ...across]);
        thin.push([...put(bay, 0.85, 0.22), ...across], [...put(bay, 1.02, 0.22), ...across]);
        for (const shift of [-2.4, 0, 2.4]) clamps.push([...put(bay + shift, 0.62, 0.24), 0, turn]);
        if (random() < 0.7) boxes.push([...put(bay + (random() - 0.5) * 4, 1.75, 0.16), 0, turn]);
        vents.push([...put(bay + (random() < 0.5 ? -1.6 : 1.6), 2.3, 0.08), 0, turn]);
      }
      thin.push([...put(bay, 11.4, 0.3), ...across]);
      pipes.push([...put(bay, 12.1, 0.45), ...across]);
      for (const shift of [-2.4, 2.4]) clamps.push([...put(bay + shift, 11.9, 0.35), 0, turn]);
      lamps.push([...put(bay, 10.7, 0.22), 0, turn]);
    }
  }
  // Потолок: поперечные фермы, трубы и лампы между балками
  const beams = [];
  const cables = [];
  for (let z = -28; z <= 28; z += 4) {
    beams.push([0, CEILING - 0.28, z]);
    for (let x = -20; x <= 20; x += 8) if (Math.abs(z) % 8 === 0 && Math.hypot(x, z) > 15) lamps.push([x, CEILING - 0.5, z + 2, half, 0, 0]);
  }
  for (let z = -20; z <= 20; z += 8) for (const x of [-21.4, -13.2, 10.9, 19.1]) pipes.push([x, CEILING - 0.75, z, half]);
  for (let i = 0; i < 34; i++) {
    const x = Math.round((random() - 0.5) * 6) * 8 + (random() < 0.5 ? -0.5 : 0.5);
    cables.push([x, CEILING - 1.3, (random() - 0.5) * 56, 0, random() * 3, 0, 1, 0.5 + random(), 1]);
  }
  // Решётки в полу вдоль стен и люки
  const grates = [];
  for (let along = -21; along <= 21; along += 3) for (const side of [-1, 1]) grates.push([side * 30.1, 0.012, along]);

  many(tubeShape(0.16, 8), mats.pipe, pipes);
  many(tubeShape(0.055, 8), mats.rib, thin);
  many(bevelBox(0.14, 0.95, 0.34), mats.dark, clamps);
  many(bevelBox(1.1, 0.8, 0.3), mats.pipe, boxes);
  many(ventShape(), mats.dark, vents);
  many(bevelBox(1.6, 0.12, 0.08), mats.lamp, lamps);
  many(bevelBox(HALF * 2, 0.3, 0.34), mats.dark, beams);
  many(new THREE.TorusGeometry(1.1, 0.045, 5, 16, Math.PI).rotateZ(Math.PI), mats.dark, cables);
  many(new THREE.PlaneGeometry(1.7, 2.7).rotateX(-half), mats.grate, grates);
}

// Вентиляционная решётка: рамка с пластинами
function ventShape() {
  const parts = [bevelBox(1.5, 0.08, 0.14).clone().translate(0, 0.4, 0), bevelBox(1.5, 0.08, 0.14).clone().translate(0, -0.4, 0)];
  for (let i = 0; i < 5; i++) parts.push(bevelBox(1.4, 0.05, 0.1).clone().rotateX(0.6).translate(0, -0.26 + i * 0.13, 0));
  const geometry = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv', 'color']) {
    const values = parts.flatMap((part) => [...part.attributes[name].array]);
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, name === 'uv' ? 2 : 3));
  }
  return geometry;
}

// ---------- Материалы: все рисунки сделаны кодом ----------

function createMaterials(random) {
  const glowing = (options) => new THREE.MeshBasicMaterial({ toneMapped: false, ...options });
  const plated = ({ map, bump }, options, x = 1, y = 1) => {
    for (const texture of [map, bump]) texture.repeat.set(x, y);
    return new THREE.MeshStandardMaterial({ map, bumpMap: bump, roughnessMap: bump, ...options });
  };

  // Рисует сразу цвет и рельеф. Рельеф задаёт и блеск: чем темнее, тем глаже
  const surface = (width, height, draw) => {
    const relief = document.createElement('canvas');
    relief.width = width;
    relief.height = height;
    const map = canvasTexture(width, height, (ctx) => draw(ctx, relief.getContext('2d'), width, height));
    const bump = new THREE.CanvasTexture(relief);
    bump.anisotropy = 8;
    for (const texture of [map, bump]) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    return { map, bump };
  };
  const stain = (ctx, x, y, w, h, power) => {
    const streak = ctx.createLinearGradient(0, y, 0, y + h);
    streak.addColorStop(0, `rgba(6,6,9,${power})`);
    streak.addColorStop(1, 'rgba(6,6,9,0)');
    ctx.fillStyle = streak;
    ctx.fillRect(x, y, w, h);
  };

  // Корпус: листы разного размера, швы, люки, потёки. Лист 128 точек — это метр
  const panels = (tone) => surface(1024, 1024, (ctx, high, w, h) => {
    high.fillStyle = '#9a9a9a';
    high.fillRect(0, 0, w, h);
    const plate = (x, y, pw, ph) => {
      const drift = (random() - 0.5) * 20;
      const shade = tone.map((value) => value + drift + (random() - 0.5) * 4);
      ctx.fillStyle = `rgb(${shade})`;
      ctx.fillRect(x, y, pw, ph);
      const level = 142 + Math.floor(random() * 26);
      high.fillStyle = `rgb(${level},${level},${level})`;
      high.fillRect(x, y, pw, ph);
      // Шов: тёмная щель и блик на кромке
      for (const [context, dark, light] of [[ctx, 'rgba(5,6,9,.85)', 'rgba(190,205,225,.22)'], [high, '#1c1c1c', '#d0d0d0']]) {
        context.fillStyle = dark;
        context.fillRect(x, y, pw, 4);
        context.fillRect(x, y, 4, ph);
        context.fillStyle = light;
        context.fillRect(x + 4, y + 4, pw - 4, 2);
        context.fillRect(x + 4, y + 4, 2, ph - 4);
      }
      for (let i = 0; i <= pw / 64; i++) {
        for (const edge of [y + 16, y + ph - 12]) {
          const bx = x + 16 + i * (pw - 32) / Math.floor(pw / 64);
          ctx.fillStyle = 'rgba(8,9,12,.6)';
          ctx.beginPath();
          ctx.arc(bx, edge, 4, 0, 7);
          ctx.fill();
          high.fillStyle = '#e8e8e8';
          high.beginPath();
          high.arc(bx, edge, 4, 0, 7);
          high.fill();
        }
      }
      if (pw >= 192 && ph >= 192 && random() < 0.4) {
        // Люк с ручкой
        const [hx, hy, hw, hh] = [x + pw * 0.25, y + ph * 0.25, pw * 0.5, ph * 0.5];
        ctx.fillStyle = 'rgba(8,10,14,.35)';
        ctx.fillRect(hx, hy, hw, hh);
        for (const [context, color] of [[ctx, 'rgba(5,6,9,.8)'], [high, '#262626']]) {
          context.strokeStyle = color;
          context.lineWidth = 5;
          context.strokeRect(hx, hy, hw, hh);
        }
        high.fillStyle = '#efefef';
        high.fillRect(hx + hw * 0.4, hy + hh - 24, hw * 0.2, 10);
        ctx.fillStyle = 'rgba(150,165,185,.35)';
        ctx.fillRect(hx + hw * 0.4, hy + hh - 24, hw * 0.2, 10);
      } else if (random() < 0.3) {
        // Щели охлаждения
        for (let i = 0; i < 5; i++) {
          ctx.fillStyle = 'rgba(4,5,8,.85)';
          ctx.fillRect(x + pw * 0.3, y + ph * 0.35 + i * 14, pw * 0.4, 6);
          high.fillStyle = '#101010';
          high.fillRect(x + pw * 0.3, y + ph * 0.35 + i * 14, pw * 0.4, 6);
        }
      } else if (random() < 0.3) {
        // Метка неизвестными знаками
        ctx.fillStyle = 'rgba(150,170,200,.32)';
        for (let i = 0; i < 4; i++) {
          for (let k = 0; k < 5; k++) if (random() < 0.55) ctx.fillRect(x + 28 + i * 20 + (k % 2) * 7, y + 34 + Math.floor(k / 2) * 7, 6, 5);
        }
      }
      for (let i = 0; i < pw / 40; i++) stain(ctx, x + random() * pw, y + 6, 2 + random() * 12, ph * (0.3 + random() * 0.6), 0.1 + random() * 0.2);
    };
    // Делит квадрат на листы разного размера
    const split = (x, y, pw, ph) => {
      if (pw > 512 || (pw > 128 && random() < 0.62 && pw >= ph)) {
        split(x, y, pw / 2, ph);
        split(x + pw / 2, y, pw / 2, ph);
      } else if (ph > 384 || (ph > 128 && random() < 0.5)) {
        split(x, y, pw, ph / 2);
        split(x, y + ph / 2, pw, ph / 2);
      } else plate(x, y, pw, ph);
    };
    split(0, 0, w, h);
    speckle(ctx, w, h, 9000, random);
  });
  const hull = panels([74, 80, 92]);
  const roof = panels([52, 56, 68]);

  // Пол: тёмные шестиугольные плиты, местами затёртые до блеска
  const hexes = surface(1024, 888, (ctx, high, w, h) => {
    ctx.fillStyle = '#14161b';
    ctx.fillRect(0, 0, w, h);
    high.fillStyle = '#1a1a1a';
    high.fillRect(0, 0, w, h);
    const radius = h / 6 / (Math.sqrt(3) / 2);
    const shades = Array.from({ length: 12 }, () => [random(), random()]);
    for (let col = -1; col <= 4; col++) {
      for (let row = -1; row <= 3; row++) {
        const cx = col * radius * 1.5;
        const cy = (row + (Math.abs(col) % 2) / 2) * radius * Math.sqrt(3);
        // Плиты у края рисунка повторяют плиты с другой стороны
        const [a, b] = shades[((col + 4) % 4) * 3 + ((row + 3) % 3)];
        const trace = (context, size) => {
          context.beginPath();
          for (let i = 0; i < 6; i++) context.lineTo(cx + Math.cos(i * Math.PI / 3) * size, cy + Math.sin(i * Math.PI / 3) * size);
          context.closePath();
        };
        trace(ctx, radius - 4);
        ctx.fillStyle = `rgb(${50 + a * 12},${54 + a * 12},${64 + a * 14})`;
        ctx.fill();
        ctx.strokeStyle = 'rgba(160,178,205,.16)';
        ctx.lineWidth = 3;
        ctx.stroke();
        const level = 118 + Math.floor(b * 60);
        trace(high, radius - 4);
        high.fillStyle = `rgb(${level},${level},${level})`;
        high.fill();
        trace(ctx, radius * 0.72);
        ctx.strokeStyle = 'rgba(6,7,10,.4)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    for (let i = 0; i < 90; i++) {
      const [x, y, turn, length] = [random() * w, random() * h, random() * 3, 20 + random() * 90];
      ctx.strokeStyle = `rgba(${random() < 0.5 ? '170,185,205' : '4,5,7'},${0.06 + random() * 0.14})`;
      ctx.lineWidth = 1 + random() * 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(turn) * length, y + Math.sin(turn) * length);
      ctx.stroke();
    }
    speckle(ctx, w, h, 12000, random);
  });
  const grate = surface(128, 256, (ctx, high, w, h) => {
    ctx.fillStyle = '#3c4048';
    ctx.fillRect(0, 0, w, h);
    high.fillStyle = '#c0c0c0';
    high.fillRect(0, 0, w, h);
    for (let y = 10; y < h - 8; y += 13) {
      ctx.fillStyle = '#050608';
      ctx.fillRect(10, y, w - 20, 7);
      high.fillStyle = '#080808';
      high.fillRect(10, y, w - 20, 7);
    }
  });
  const screen = canvasTexture(512, 128, (ctx, w, h) => {
    ctx.fillStyle = '#07222e';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#46e0ff';
    ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      ctx.strokeRect(8 + i * 126, 10, 112, h - 20);
      ctx.beginPath();
      for (let k = 0; k <= 12; k++) ctx.lineTo(14 + i * 126 + k * 8, 64 + Math.sin(k * (i + 1) * 0.7) * 26 * random());
      ctx.stroke();
      ctx.fillStyle = i % 2 ? '#b06bff' : '#46e0ff';
      for (let k = 0; k < 5; k++) ctx.fillRect(18 + i * 126, 96 + k * 3 - 10, random() * 90, 2);
    }
  });

  return {
    floor: addMirror(plated(hexes, { metalness: 0.55, roughness: 0.62, bumpScale: 2 }, 14, 16), { power: 1, base: 0.26, blur: 1.6 }),
    hull: plated(hull, { metalness: 0.6, roughness: 0.75, bumpScale: 3 }),
    ceiling: plated(roof, { metalness: 0.5, roughness: 0.85, bumpScale: 3 }, 8, 8),
    grate: plated(grate, { metalness: 0.7, roughness: 0.6, bumpScale: 3 }),
    crate: metal('#5a6070'),
    rib: metal('#59606d', 'gun'),
    dark: metal('#2c3038', 'gun'),
    pipe: metal('#767f8c', 'steel'),
    lamp: glowing({ color: new THREE.Color('#dcebff').multiplyScalar(6) }),
    glass: new THREE.MeshBasicMaterial({ color: '#7fb4ff', transparent: true, opacity: 0.07, depthWrite: false }),
    cyan: glowing({ color: '#4fb9d6' }),
    violet: glowing({ color: '#8a55d6' }),
    cyanLine: glowing({ color: '#1f6475' }),
    violetLine: glowing({ color: '#50308a' }),
    energy: glowing({ color: '#123f5c' }),
    pod: new THREE.MeshStandardMaterial({ color: '#2f8f74', emissive: '#0c4a38', transparent: true, opacity: 0.45, roughness: 0.12, metalness: 0.1, depthWrite: false }),
    screen: glowing({ map: screen }),
    hologram: glowing({ color: '#2aa8ff', transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending }),
    hologramLines: glowing({ color: '#7fe9ff', wireframe: true, transparent: true, opacity: 0.5 }),
  };
}
