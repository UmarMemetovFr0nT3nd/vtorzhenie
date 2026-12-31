// Предметы, которые выпадают из роботов: патроны, аптечки, броня, оружие и джетпак.
import * as THREE from 'three';
import { buildLaser, buildLauncher, buildMachineGun, buildSword } from './guns.js';
import { bevelBox, metal, PAINT } from './metal.js';

const TYPES = {
  ammo: { life: 30, color: '#f0b429' },   // life — сколько секунд предмет лежит
  health: { life: 30, color: '#4fd08a' },
  armor: { life: 30, color: '#7fe3ff' },
  laser: { life: 5, color: '#ff4a2a' },
  machineGun: { life: 5, color: '#4b86ff' },
  launcher: { life: 10, color: '#ff8a2a' },
  jetpack: { life: 15, color: '#62ff8a' },
  boots: { life: 15, color: '#ff8ae2' },
  sword: { life: 20, color: '#b06bff' },
};
// Оружие лежит то же, что будет в руках, только крупнее: так его видно издалека
const GUNS = { laser: [buildLaser, 1.5], machineGun: [buildMachineGun, 1.5], launcher: [buildLauncher, 1.2], sword: [buildSword, 1.4] };
const TAKE_DISTANCE = 1.2;  // метры
const BLINK_TIME = 2;       // столько секунд мигает перед исчезновением

export function createPickups({ scene, player, effects, onCollect }) {
  const parts = createParts();
  const place = new THREE.Vector3();
  let items = [];

  function remove(item) {
    scene.remove(item.group);
    items = items.filter((other) => other !== item);
  }

  return {
    has: (type) => items.some((item) => item.type === type),

    drop(type, { x, z }) {
      const group = new THREE.Group();
      group.position.set(x, 0, z);
      const model = buildPickup(type, parts);
      const glow = new THREE.Mesh(parts.beam, parts.glow[type]);
      glow.position.y = 0.9;
      const ring = new THREE.Mesh(parts.ring, parts.glow[type]);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.03;
      group.add(model, glow, ring);
      scene.add(group);
      items.push({ type, group, model, life: TYPES[type].life, age: 0 });
    },

    update(dt) {
      for (const item of [...items]) {
        item.age += dt;
        item.life -= dt;
        if (item.life <= 0) {
          remove(item);
          continue;
        }
        item.model.rotation.y = item.age * 2;
        item.model.position.y = 0.55 + Math.sin(item.age * 3) * 0.08;
        effects.glow(item.model.getWorldPosition(place), TYPES[item.type].color, 2.2, 3.5);
        item.group.visible = item.life > BLINK_TIME || Math.floor(item.life * 8) % 2 === 0;

        const distance = Math.hypot(
          item.group.position.x - player.position.x, item.group.position.z - player.position.z,
        );
        // onCollect отвечает false, если предмет сейчас не нужен: тогда он остаётся лежать
        if (distance < TAKE_DISTANCE && player.position.y < 1 && onCollect(item.type)) remove(item);
      }
    },

    reset() {
      for (const item of items) scene.remove(item.group);
      items = [];
    },
  };
}

function createParts() {
  const matte = (color, kind) => metal(color, kind, 2);
  const glow = {};
  for (const type in TYPES) {
    glow[type] = new THREE.MeshBasicMaterial({
      color: TYPES[type].color, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide,
    });
  }
  return {
    guns: {},
    glow,
    beam: new THREE.CylinderGeometry(0.03, 0.03, 1.8, 8),
    ring: new THREE.RingGeometry(0.42, 0.52, 32),
    olive: matte(PAINT.olive), yellow: matte('#d99f22'), white: matte('#ece9df'),
    green: matte('#2f9e63'), dark: matte(PAINT.dark, 'gun'), blue: matte(PAINT.blue), red: matte(PAINT.red), steel: matte(PAINT.steel, 'steel'),
    hot: new THREE.MeshBasicMaterial({ color: '#ff4a2a', toneMapped: false }),
    violet: new THREE.MeshBasicMaterial({ color: '#b06bff', toneMapped: false }),
    plate: new THREE.MeshBasicMaterial({ color: '#7fe3ff', toneMapped: false }),
  };
}

// Каждое оружие собирается один раз, дальше берутся копии
function copyGun(type, parts) {
  if (!parts.guns[type]) {
    const [build, size] = GUNS[type];
    const { model, flash } = build();
    model.remove(flash);
    model.scale.multiplyScalar(size);
    if (type === 'sword') model.rotation.x = Math.PI / 2; // стоит остриём вверх
    model.traverse((object) => { object.castShadow = true; });
    const center = new THREE.Box3().setFromObject(model).getCenter(new THREE.Vector3());
    model.position.sub(center);
    parts.guns[type] = model;
  }
  return parts.guns[type].clone();
}

// Модель предмета без свечения. type — ключ из TYPES
export function buildPickup(type, parts = createParts()) {
  const model = new THREE.Group();
  if (GUNS[type]) {
    model.add(copyGun(type, parts));
    return model;
  }
  function box(w, h, d, x, y, z, material) {
    const mesh = new THREE.Mesh(bevelBox(w, h, d), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    model.add(mesh);
  }
  if (type === 'ammo') {
    box(0.46, 0.28, 0.28, 0, 0, 0, parts.olive);
    box(0.48, 0.06, 0.3, 0, 0.12, 0, parts.dark);
    box(0.12, 0.2, 0.3, 0, -0.03, 0, parts.yellow);
  } else if (type === 'health') {
    box(0.42, 0.32, 0.24, 0, 0, 0, parts.white);
    box(0.22, 0.07, 0.26, 0, 0, 0, parts.green);
    box(0.07, 0.22, 0.26, 0, 0, 0, parts.green);
  } else if (type === 'armor') {
    // Нагрудник: пластина, плечи и яркая вставка
    box(0.4, 0.34, 0.12, 0, -0.02, 0, parts.steel);
    box(0.28, 0.14, 0.12, 0, -0.24, 0, parts.dark);
    for (const side of [-1, 1]) box(0.12, 0.16, 0.2, side * 0.2, 0.18, 0, parts.blue);
    box(0.16, 0.16, 0.15, 0, 0.02, 0, parts.plate);
  } else if (type === 'jetpack') {
    for (const side of [-1, 1]) {
      box(0.17, 0.42, 0.18, side * 0.13, 0.04, 0, parts.blue);
      box(0.12, 0.08, 0.13, side * 0.13, -0.21, 0, parts.dark);
      box(0.08, 0.08, 0.08, side * 0.13, -0.28, 0, parts.hot);
      box(0.18, 0.05, 0.19, side * 0.13, 0.12, 0, parts.red);
    }
    box(0.12, 0.2, 0.12, 0, 0.04, 0, parts.steel);
  } else if (type === 'boots') {
    for (const side of [-1, 1]) {
      const x = side * 0.13;
      box(0.15, 0.3, 0.17, x, 0.06, -0.06, parts.blue);
      box(0.15, 0.12, 0.34, x, -0.13, 0.03, parts.blue);
      box(0.17, 0.05, 0.37, x, -0.21, 0.03, parts.dark);
      box(0.17, 0.06, 0.19, x, 0.2, -0.06, parts.yellow);
      box(0.04, 0.16, 0.16, x + side * 0.09, 0.02, -0.16, parts.plate);
      box(0.1, 0.05, 0.08, x, -0.16, -0.19, parts.hot);
    }
  }
  return model;
}
