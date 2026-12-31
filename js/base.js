// Уровень 1: военный объект, ящики, дневной свет.
// Размеры в метрах. Центр арены в точке (0, 0), вход игрока на юге (+z).
import * as THREE from 'three';
import { joinArena } from './metal.js';
import { addMirror } from './mirror.js';
import {
  addLights, addMesh, canvasTexture, createBuilder, paintMaterial, seededRandom, speckle,
} from './build.js';

const HALF = 30;          // от центра до стены
const WALL_HEIGHT = 5;
const WALL_THICKNESS = 1;

// Большой ящик (2 м) закрывает игрока целиком, поверх малого (1,2 м) можно стрелять.
// [x, z, размер, высота низа, вид]
const CRATES = [
  // вокруг вертолётной площадки
  [-7, 3, 2, 0, 'wood'], [-7, 5.05, 2, 0, 'army'], [-7, 3, 1.2, 2, 'wood'],
  [7, -4, 2, 0, 'army'], [7, -1.95, 2, 0, 'wood'], [8.65, -4, 1.2, 0, 'wood'],
  [-4, -9, 2, 0, 'wood'], [-2.35, -9.3, 1.2, 0, 'army'],
  // южная половина
  [4, 11, 2, 0, 'wood'], [5.65, 11, 1.2, 0, 'wood'], [4, 11, 1.2, 2, 'army'],
  [-5, 15, 1.2, 0, 'army'], [-3.75, 15, 1.2, 0, 'army'], [-4.35, 15, 1.2, 1.2, 'wood'],
  [10, 20, 2, 0, 'army'],
  [-10, 22, 1.2, 0, 'wood'], [-10, 20.75, 1.2, 0, 'wood'],
  [-24, 22, 2, 0, 'wood'], [-21.95, 22, 2, 0, 'wood'], [-24, 19.95, 2, 0, 'army'],
  [24, 22, 2, 0, 'wood'], [22.35, 22, 1.2, 0, 'army'],
  // фланги
  [20, 0, 2, 0, 'wood'], [20, 2.05, 2, 0, 'wood'], [20, 1, 1.2, 2, 'army'],
  [-20, 1, 2, 0, 'army'], [-18.35, 1, 1.2, 0, 'wood'],
  [-12, -4, 2, 0, 'wood'],
  // северная половина
  [12, -20, 2, 0, 'army'], [14.05, -20, 2, 0, 'army'], [13, -20, 2, 2, 'wood'],
  [2, -19, 2, 0, 'wood'], [3.65, -19, 1.2, 0, 'wood'],
];

// [x, z, вдоль какой оси, высота низа, цвет]
const CONTAINERS = [
  [18, -10, 'z', 0, '#5d6b45'], [20.5, -10, 'z', 0, '#a4552f'], [19.2, -10, 'z', 2.6, '#3f6173'],
  [15, 11, 'x', 0, '#a4552f'],
  [-16, 10, 'x', 0, '#3f6173'],
  [-6, -21, 'x', 0, '#5d6b45'],
];

// [x, z, вдоль какой оси]
const BARRIERS = [
  [0, 8, 'x'], [0, -7, 'x'], [12, 3, 'z'], [12, 6.2, 'z'], [-12, 3, 'z'],
  [-13, 17, 'x'], [14, 16, 'x'], [8, -13, 'x'], [-10, -9, 'x'],
];

const BARRELS = [
  [-13, -12], [-13, -11.2], [-12.3, -11.6], [24, -20], [24.8, -20],
  [24, 12], [-26, 4], [7, 24], [7.8, 24],
];

const SANDBAGS = [[0, 20], [0, -14]];

// Места появления роботов по всему краю арены: где бы ни был игрок, далёких мест хватит на целую волну
const SPAWNS = [
  [0, -27], [-10, -27], [9, -27], [22, -27], [-27, -24],
  [-27, -6], [26, -4], [-27, 8], [27, 9],
  [-27, 26], [-14, 27], [14, 27], [27, 26],
  [-19, -27], [16, -27], [-27, -16], [27, -16], [-27, 1], [27, 3],
  [-20, 27], [0, 27], [20, 27], [-27, 17], [27, 18],
];

const PUDDLES = { power: 0.9, base: 0.1, blur: 3, puddles: 0.36, damp: 0.08 }; // лужи после дождя

// look — обработка кадра: rays — лучи в воздухе, toSun — насколько они ярче, если смотреть на светило,
// halo — сияние вокруг ламп, corners — тени в углах, glow и threshold — сила свечения и с какой яркости оно начинается
const LIGHTING = {
  look: { rays: 0.0014, toSun: 0.62, halo: 0, corners: 1.1, glow: 0.12, threshold: 0.75 },
  sky: '#bcd2ea', ground: '#8d8671', skyPower: 2.1,
  sun: '#ffd49a', sunPower: 4.2, sunPosition: new THREE.Vector3(-42, 32, 24),
};

export function createBase() {
  const builder = createBuilder();
  const { group, backdrop, box, solid, breakable } = builder;
  const random = seededRandom(7);
  const mats = createMaterials(random);

  addLights(group, LIGHTING, 50);
  buildSky(backdrop);
  buildGround(group, mats);
  buildWalls(group, box, solid, mats);
  buildBunker(-20, -15, box, solid, mats);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) buildTower(sx * (HALF + 4), sz * (HALF + 4), group, box, mats);
  }
  for (const [x, z, size, y, kind] of CRATES) {
    breakable(box(x, y, z, size, size, size, mats[kind]), [solid(x, y, z, size, size, size)], mats[kind]);
  }
  for (const item of CONTAINERS) buildContainer(item, group, box, solid, mats);
  buildBarriers(group, solid, mats);
  buildBarrels(group, solid, mats);
  buildSandbags(group, solid, mats, random);
  joinArena(builder);

  return {
    ...builder,
    half: HALF,
    spawn: new THREE.Vector3(0, 0, 25), // здесь появится игрок, лицом на север (-z)
    robotSpawns: SPAWNS,
    lighting: LIGHTING,
    glows: [],
    fog: new THREE.Fog('#d3c7ac', 50, 170),
    update() {},
  };
}

// ---------- Небо ----------

function buildSky(scene) {
  const texture = canvasTexture(16, 512, (ctx, w, h) => {
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#4f7da3');
    sky.addColorStop(0.35, '#8fb0c2');
    sky.addColorStop(0.5, '#dccfb2');
    sky.addColorStop(1, '#dccfb2');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
  });
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(180, 24, 24),
    new THREE.MeshBasicMaterial({ map: texture, side: THREE.BackSide, fog: false, toneMapped: false }),
  );
  scene.add(dome);
  const sun = new THREE.Mesh(
    new THREE.CircleGeometry(4, 40),
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff0cc').multiplyScalar(1.1), fog: false, toneMapped: false }),
  );
  sun.position.copy(LIGHTING.sunPosition).setLength(170);
  sun.lookAt(0, 0, 0);
  scene.add(sun);
}

// ---------- Земля и стены ----------

function buildGround(scene, mats) {
  const outside = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), mats.dirt);
  outside.rotation.x = -Math.PI / 2;
  outside.position.y = -0.05;
  outside.receiveShadow = true;
  scene.add(outside);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, HALF * 2), mats.floor);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  // Разметка — плоские фигуры чуть выше пола
  function paint(geometry, material, x, z) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.015, z);
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
  paint(new THREE.RingGeometry(4.3, 4.7, 64), mats.paintWhite, 0, 0);
  paint(new THREE.PlaneGeometry(0.5, 3.6), mats.paintWhite, -1.1, 0);
  paint(new THREE.PlaneGeometry(0.5, 3.6), mats.paintWhite, 1.1, 0);
  paint(new THREE.PlaneGeometry(1.7, 0.5), mats.paintWhite, 0, 0);

  const dash = new THREE.PlaneGeometry(0.2, 1.6);
  for (const z of [11.5, 14.5, 17.5, 22.5, -11, -17, -20, -23, -26]) {
    paint(dash, mats.paintYellow, 0, z);
  }
}

function buildWalls(scene, box, solid, mats) {
  const center = HALF + WALL_THICKNESS / 2;
  const length = HALF * 2 + WALL_THICKNESS * 2;
  const rib = 0.4;

  for (const side of [-1, 1]) {
    box(0, -0.2, side * center, length, WALL_HEIGHT + 0.2, WALL_THICKNESS, mats.wall);
    solid(0, 0, side * center, length, WALL_HEIGHT, WALL_THICKNESS);
    box(side * center, -0.2, 0, WALL_THICKNESS, WALL_HEIGHT + 0.2, HALF * 2, mats.wall);
    solid(side * center, 0, 0, WALL_THICKNESS, WALL_HEIGHT, HALF * 2);

    // Рёбра плит и столбики для проволоки
    for (let p = -25; p <= 25; p += 10) {
      const inner = side * (HALF - rib / 2 + 0.2);
      box(p, 0, inner, rib, WALL_HEIGHT + 0.15, rib, mats.concreteDark);
      box(inner, 0, p, rib, WALL_HEIGHT + 0.15, rib, mats.concreteDark);
      box(p, WALL_HEIGHT, side * center, 0.08, 0.9, 0.08, mats.metalDark);
      box(side * center, WALL_HEIGHT, p, 0.08, 0.9, 0.08, mats.metalDark);
    }
    for (const y of [0.3, 0.55, 0.8]) {
      box(0, WALL_HEIGHT + y, side * center, length, 0.025, 0.025, mats.metalDark);
      box(side * center, WALL_HEIGHT + y, 0, 0.025, 0.025, length, mats.metalDark);
    }
  }

  // Ворота на северной стене
  const gateZ = -HALF + 0.1;
  box(0, 0, gateZ, 7.6, 4.4, 0.2, mats.concreteDark);
  for (const x of [-1.75, 1.75]) box(x, 0, gateZ + 0.1, 3.4, 4.1, 0.2, mats.gate);
  box(0, 0.7, gateZ + 0.18, 6.9, 0.6, 0.1, mats.hazard);

  // Фонари на стенах
  for (const x of [-20, -8, 8, 20]) {
    for (const side of [-1, 1]) {
      box(x, 4.1, side * (HALF - 0.15), 0.9, 0.35, 0.3, mats.metalDark);
      box(x, 4.02, side * (HALF - 0.2), 0.7, 0.08, 0.2, mats.lamp);
    }
  }
}

// ---------- Постройки ----------

function buildBunker(x, z, box, solid, mats) {
  const w = 12, h = 4.4, d = 9;
  const front = z + d / 2;
  box(x, 0, z, w, h, d, mats.bunker);
  solid(x, 0, z, w, h + 0.35, d); // вместе с крышей
  box(x, h, z, w + 0.6, 0.35, d + 0.6, mats.concreteDark); // крыша

  box(x - 1.5, 0, front + 0.05, 5.4, 3.4, 0.1, mats.concreteDark);
  box(x - 1.5, 0, front + 0.1, 4.8, 3.1, 0.1, mats.shutter);
  box(x - 1.5, 3.42, front + 0.08, 5.4, 0.35, 0.12, mats.hazard);
  box(x + 3.8, 0, front + 0.05, 1.2, 2.3, 0.12, mats.gate);
  box(x + 3.8, 2.6, front + 0.08, 0.6, 0.2, 0.2, mats.lamp);
  box(x + w / 2 + 0.05, 1.4, z, 0.1, 1.8, 1.8, mats.sign);

  // Вентиляция и антенна
  box(x + 3.5, h + 0.35, z - 1, 2, 1, 2, mats.metal);
  box(x + 0.8, h + 0.35, z - 1.5, 1.2, 0.7, 1.2, mats.metal);
  box(x - 4, h + 0.35, z - 2, 0.12, 5, 0.12, mats.metalDark);
  box(x - 4, h + 4.2, z - 2, 1.6, 0.06, 0.06, mats.metalDark);
  box(x - 4, h + 3.6, z - 2, 1.1, 0.06, 0.06, mats.metalDark);
}

function buildTower(x, z, scene, box, mats) {
  const tower = new THREE.Group();
  tower.position.set(x, 0, z);
  tower.rotation.y = Math.atan2(-x, -z); // лицом к центру
  scene.add(tower);

  for (const sx of [-1.3, 1.3]) {
    for (const sz of [-1.3, 1.3]) box(sx, 0, sz, 0.25, 9.6, 0.25, mats.metalDark, tower);
  }
  box(0, 6.6, 0, 3.6, 0.25, 3.6, mats.metal, tower);
  for (const side of [-1, 1]) {
    box(side * 1.7, 6.85, 0, 0.12, 1.1, 3.5, mats.gate, tower);
    box(0, 6.85, side * 1.7, 3.5, 1.1, 0.12, mats.gate, tower);
  }
  box(0, 9.6, 0, 4.2, 0.25, 4.2, mats.metal, tower);

  // Прожектор
  box(0, 8, 1.8, 0.7, 0.6, 0.5, mats.metalDark, tower);
  box(0, 8.07, 2.06, 0.54, 0.46, 0.06, mats.lamp, tower);
}

function buildContainer([x, z, axis, y, color], scene, box, solid, mats) {
  const w = 2.4, h = 2.6, d = 6;
  const side = new THREE.MeshLambertMaterial({ map: mats.textures.ribs, color });
  const end = new THREE.MeshLambertMaterial({ map: mats.textures.doors, color });
  const plain = new THREE.MeshLambertMaterial({ color });

  const group = new THREE.Group();
  group.position.set(x, y, z);
  if (axis === 'x') group.rotation.y = Math.PI / 2;
  scene.add(group);

  box(0, 0, 0, w, h, d, [side, side, plain, plain, end, end], group);
  // Угловые стойки
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      box(sx * (w / 2 - 0.06), 0, sz * (d / 2 - 0.06), 0.16, h, 0.16, plain, group);
    }
  }
  if (axis === 'x') solid(x, y, z, d, h, w);
  else solid(x, y, z, w, h, d);
}

// ---------- Укрытия ----------

function buildBarriers(scene, solid, mats) {
  const length = 3, width = 0.8, height = 1.1;
  const profile = new THREE.Shape();
  profile.moveTo(-width / 2, 0);
  profile.lineTo(width / 2, 0);
  profile.lineTo(width / 2, 0.15);
  profile.lineTo(0.18, 0.45);
  profile.lineTo(0.12, height);
  profile.lineTo(-0.12, height);
  profile.lineTo(-0.18, 0.45);
  profile.lineTo(-width / 2, 0.15);
  profile.closePath();
  const geometry = new THREE.ExtrudeGeometry(profile, { depth: length, bevelEnabled: false });
  geometry.translate(0, 0, -length / 2);

  for (const [x, z, axis] of BARRIERS) {
    const mesh = new THREE.Mesh(geometry, mats.concrete);
    mesh.position.set(x, 0, z);
    if (axis === 'x') mesh.rotation.y = Math.PI / 2;
    addMesh(mesh, scene);
    if (axis === 'x') solid(x, 0, z, length, height, width);
    else solid(x, 0, z, width, height, length);
  }
}

function buildBarrels(scene, solid, mats) {
  const radius = 0.35, height = 1.1;
  const body = new THREE.CylinderGeometry(radius, radius, height, 20);
  const ring = new THREE.CylinderGeometry(radius + 0.02, radius + 0.02, 0.05, 20);

  BARRELS.forEach(([x, z], i) => {
    const material = i % 3 === 0 ? mats.barrelRed : mats.gate;
    const barrel = new THREE.Mesh(body, material);
    barrel.position.set(x, height / 2, z);
    addMesh(barrel, scene);
    for (const y of [0.03, 0.38, 0.74, height - 0.02]) {
      const hoop = new THREE.Mesh(ring, material);
      hoop.position.set(x, y, z);
      addMesh(hoop, scene);
    }
    solid(x, 0, z, radius * 2, height, radius * 2);
  });
}

function buildSandbags(scene, solid, mats, random) {
  const perRow = 7, rows = 4, step = 0.58, rowHeight = 0.27;
  const geometry = new THREE.CapsuleGeometry(0.17, 0.28, 4, 10);
  geometry.rotateZ(Math.PI / 2);
  geometry.scale(1, 0.95, 1.5);

  const bags = new THREE.InstancedMesh(geometry, mats.sandbag, SANDBAGS.length * perRow * rows);
  const dummy = new THREE.Object3D();
  let index = 0;
  for (const [x, z] of SANDBAGS) {
    for (let row = 0; row < rows; row++) {
      for (let i = 0; i < perRow; i++) {
        const shift = row % 2 ? step / 4 : -step / 4;
        dummy.position.set(x + (i - (perRow - 1) / 2) * step + shift, 0.15 + row * rowHeight, z);
        dummy.rotation.y = (random() - 0.5) * 0.2;
        dummy.updateMatrix();
        bags.setMatrixAt(index++, dummy.matrix);
      }
    }
    solid(x, 0, z, perRow * step + 0.3, rows * rowHeight + 0.05, 0.54);
  }
  addMesh(bags, scene);
}

// ---------- Материалы: все текстуры рисуются кодом ----------

function createMaterials(random) {
  const matte = (options) => new THREE.MeshLambertMaterial(options);

  const concreteTexture = (color, repeatX, repeatY, seams) => {
    const texture = canvasTexture(512, 512, (ctx, w, h) => {
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, w, h);
      // Пятна рисуем с повтором через край, чтобы не было видно стыков
      for (let i = 0; i < 26; i++) {
        const r = 30 + random() * 80;
        const x = random() * w, y = random() * h;
        const tone = random() < 0.5 ? '0,0,0' : '255,255,255';
        for (const dx of [-w, 0, w]) {
          for (const dy of [-h, 0, h]) {
            const spot = ctx.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
            spot.addColorStop(0, `rgba(${tone},.06)`);
            spot.addColorStop(1, `rgba(${tone},0)`);
            ctx.fillStyle = spot;
            ctx.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
          }
        }
      }
      speckle(ctx, w, h, 9000, random);
      if (seams) {
        ctx.strokeStyle = 'rgba(30,30,25,.55)';
        ctx.lineWidth = 5;
        ctx.strokeRect(0, 0, w, h);
      }
    });
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeatX, repeatY);
    return texture;
  };

  const ribs = canvasTexture(1024, 256, (ctx, w, h) => {
    const step = w / 24;
    for (let i = 0; i < 24; i++) {
      const wave = ctx.createLinearGradient(i * step, 0, (i + 1) * step, 0);
      wave.addColorStop(0, '#fff');
      wave.addColorStop(0.4, '#eee');
      wave.addColorStop(0.55, '#888');
      wave.addColorStop(0.85, '#aaa');
      wave.addColorStop(1, '#fff');
      ctx.fillStyle = wave;
      ctx.fillRect(i * step, 0, step + 1, h);
    }
    ctx.fillStyle = '#c4c4c4';
    ctx.fillRect(0, 0, w, 14);
    ctx.fillRect(0, h - 14, w, 14);
  });

  const doors = canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#ddd';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#555';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, w / 2 - 12, h - 20);
    ctx.strokeRect(w / 2 + 2, 10, w / 2 - 12, h - 20);
    ctx.fillStyle = '#777';
    for (const x of [48, 92, 158, 202]) ctx.fillRect(x, 12, 6, h - 24);
    for (const x of [40, 150]) ctx.fillRect(x, h * 0.55, 66, 8);
  });

  const shutter = canvasTexture(64, 256, (ctx, w, h) => {
    for (let y = 0; y < h; y += 16) {
      ctx.fillStyle = '#7b8073';
      ctx.fillRect(0, y, w, 16);
      ctx.fillStyle = '#4c5047';
      ctx.fillRect(0, y + 12, w, 4);
    }
  });

  const hazard = canvasTexture(512, 64, (ctx, w, h) => {
    ctx.fillStyle = '#d9a21b';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#22231f';
    for (let x = -h; x < w; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, h);
      ctx.lineTo(x + 32, h);
      ctx.lineTo(x + 32 + h, 0);
      ctx.lineTo(x + h, 0);
      ctx.fill();
    }
  });

  const sign = canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#e6e0cd';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = ctx.fillStyle = '#2b3026';
    ctx.lineWidth = 12;
    ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.textAlign = 'center';
    ctx.font = 'bold 40px Arial';
    ctx.fillText('ОБЪЕКТ', w / 2, 76);
    ctx.font = 'bold 150px Arial';
    ctx.fillText('7', w / 2, 214);
  });

  return {
    textures: { ribs, doors },
    floor: addMirror(matte({ map: concreteTexture('#8d8c82', 12, 12, true) }), PUDDLES),
    dirt: matte({ color: '#7d725a' }),
    wall: matte({ map: concreteTexture('#a09d90', 12, 1, false) }),
    bunker: matte({ map: concreteTexture('#8b9079', 2, 1, false) }),
    concrete: matte({ color: '#b3b0a4' }),
    concreteDark: matte({ color: '#77776d' }),
    wood: matte({ map: crateTexture('#a87f4d', '#7d5a32', '#3a2a18', 'ГРУЗ', random) }),
    army: matte({ map: crateTexture('#66714a', '#4a5435', '#d8d3b4', '07-А', random) }),
    metal: matte({ color: '#7c8078' }),
    metalDark: matte({ color: '#3d413c' }),
    gate: matte({ color: '#4d5a3c' }),
    barrelRed: matte({ color: '#a13a26' }),
    sandbag: matte({ color: '#a89870' }),
    shutter: matte({ map: shutter }),
    hazard: matte({ map: hazard }),
    sign: matte({ map: sign }),
    lamp: matte({ color: '#fff2cc', emissive: '#ffdf9a', emissiveIntensity: 2 }),
    paintWhite: addMirror(paintMaterial({ color: '#dedbd0' }), PUDDLES),
    paintYellow: addMirror(paintMaterial({ color: '#d3a127' }), PUDDLES),
  };
}

function crateTexture(board, frame, ink, label, random) {
  return canvasTexture(512, 512, (ctx, w, h) => {
    const planks = 6, plank = h / planks;
    for (let i = 0; i < planks; i++) {
      ctx.fillStyle = board;
      ctx.fillRect(0, i * plank, w, plank);
      ctx.fillStyle = `rgba(0,0,0,${random() * 0.18})`;
      ctx.fillRect(0, i * plank, w, plank);
      ctx.fillStyle = 'rgba(0,0,0,.09)'; // волокна
      for (let k = 0; k < 9; k++) {
        ctx.fillRect(random() * w * 0.6, i * plank + random() * plank, 80 + random() * 300, 2);
      }
      ctx.fillStyle = 'rgba(0,0,0,.5)'; // щель
      ctx.fillRect(0, (i + 1) * plank - 4, w, 4);
    }

    const beam = 58;
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-Math.PI / 4);
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.fillRect(-w * 0.7, -beam / 2 - 5, w * 1.4, beam + 10);
    ctx.fillStyle = frame;
    ctx.fillRect(-w * 0.7, -beam / 2, w * 1.4, beam);
    ctx.restore();

    ctx.strokeStyle = 'rgba(0,0,0,.4)';
    ctx.lineWidth = beam * 2 + 10;
    ctx.strokeRect(0, 0, w, h);
    ctx.strokeStyle = frame;
    ctx.lineWidth = beam * 2;
    ctx.strokeRect(0, 0, w, h);

    ctx.fillStyle = '#25251f'; // болты
    for (const x of [29, w - 29]) {
      for (const y of [29, h / 2, h - 29]) {
        ctx.beginPath();
        ctx.arc(x, y, 7, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.fillStyle = ink;
    ctx.font = 'bold 58px Arial';
    ctx.fillText(label, 78, 140);
    speckle(ctx, w, h, 5000, random);
  });
}
