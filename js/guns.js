// Модели оружия игрока. Детали вырезаны по боковому профилю, как настоящие: коробка, приклад, магазин.
// Ствол смотрит вдоль -z, размеры в метрах.
import * as THREE from 'three';
import { bevelBox, mergePieces, metal, whiten } from './metal.js';

const FINE = 3;          // рисунок потёртостей на оружии мельче, чем на роботах
const EDGE_WEAR = 1.6;   // на скошенных кромках покрытие стёрто, поэтому они светлее
export const EDGE_COLOR = new THREE.Color('#7a5cff');

// ---------- Инструменты ----------

// Деталь по контуру из точек [z, y] толщиной width поперёк
function profileShape(points, width, bevel, bevelSize = bevel, offset = 0) {
  const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
  const depth = Math.max(width - bevel * 2, 0.0005);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelThickness: bevel, bevelSize, bevelOffset: offset, bevelSegments: 1, curveSegments: 1,
  }).translate(0, 0, -depth / 2).rotateY(-Math.PI / 2);
  const { normal } = geometry.attributes;
  const color = new Float32Array(normal.count * 3);
  for (let i = 0; i < normal.count; i++) {
    const across = Math.abs(normal.getX(i));
    color.fill(across > 0.15 && across < 0.95 ? EDGE_WEAR : 1, i * 3, i * 3 + 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
  return geometry;
}

// Клинок остриём вдоль +z: посередине толстый, к кромкам сточен
export function bladeShape(length, width, thickness) {
  const half = width / 2;
  const slope = width * 0.32;
  return profileShape(
    [[0, -half], [length - width * 1.5, -half * 0.86], [length, 0], [length - width * 1.5, half * 0.86], [0, half]],
    thickness, thickness * 0.42, slope, -slope,
  );
}

function createKit() {
  const model = new THREE.Group();
  const add = (geometry, x, y, z, material, parent = model) => {
    const mesh = new THREE.Mesh(whiten(geometry), material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };
  const turned = (points, sides) => new THREE.LatheGeometry(points.map(([r, z]) => new THREE.Vector2(r, z)), sides).rotateX(Math.PI / 2);
  return {
    model,
    add,
    box: (w, h, d, ...rest) => add(bevelBox(w, h, d), ...rest),
    plate: (points, width, material, x = 0, parent = model, bevel = 0.003) => add(profileShape(points, width, bevel, bevel, -bevel), x, 0, 0, material, parent),
    // Точёная деталь вокруг оси ствола: точки [радиус, z] от дула к прикладу
    turned: (points, x, y, material, parent = model, sides = 20) => add(turned(points, sides), x, y, 0, material, parent),
    rod: (radius, from, to, x, y, material, parent = model, sides = 14) => add(
      turned([[0, from], [radius * 0.86, from], [radius, from + radius * 0.14], [radius, to - radius * 0.14], [radius * 0.86, to], [0, to]], sides), x, y, 0, material, parent,
    ),
    // Штифт поперёк оружия
    pin: (radius, length, y, z, material, x = 0) => add(new THREE.CylinderGeometry(radius, radius, length, 10).rotateZ(Math.PI / 2), x, y, z, material),
    cable: (points, radius, material) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), 14, radius, 7), 0, 0, 0, material),
    pivot(x, y, z) {
      const node = new THREE.Group();
      node.position.set(x, y, z);
      model.add(node);
      return node;
    },
  };
}

function createMetals() {
  return {
    gun: metal('#4a4d52', 'parker', FINE),      // воронёная сталь
    steel: metal('#a4a8ad', 'chrome', FINE),    // стёртая сталь: затвор, стволы
    polymer: metal('#2a2c30', 'polymer', FINE), // чёрный пластик
    olive: metal('#454c33', 'polymer', FINE),
    copper: metal('#8a5a38', 'chrome', FINE),
    hole: new THREE.MeshBasicMaterial({ color: '#050506' }),
  };
}

// Планка с зубцами сверху, на неё ставят прицелы
function addRail({ box }, y, from, to, material) {
  box(0.016, 0.006, to - from, 0, y, (from + to) / 2, material);
  for (let z = from + 0.006; z < to; z += 0.0125) box(0.022, 0.006, 0.0065, 0, y + 0.005, z, material);
}

// Пистолетная рукоятка, спуск и скоба. z — где спуск
function addGrip({ plate, box }, y, z, metals, color = metals.polymer) {
  plate([
    [z + 0.018, y], [z + 0.062, y], [z + 0.068, y - 0.02], [z + 0.104, y - 0.108], [z + 0.098, y - 0.118], [z + 0.062, y - 0.122],
    [z + 0.054, y - 0.112], [z + 0.046, y - 0.082], [z + 0.036, y - 0.074], [z + 0.036, y - 0.056], [z + 0.027, y - 0.046],
  ], 0.031, color, 0, undefined, 0.006);
  box(0.011, 0.0035, 0.062, 0, y - 0.034, z - 0.003, metals.gun);
  box(0.011, 0.034, 0.0035, 0, y - 0.017, z - 0.034, metals.gun);
  plate([[z - 0.004, y], [z + 0.006, y], [z + 0.002, y - 0.014], [z - 0.007, y - 0.026], [z - 0.011, y - 0.025], [z - 0.006, y - 0.013]], 0.007, metals.steel, 0, undefined, 0.001);
}

// Склеивает неподвижные детали и убирает служебные ссылки: модель потом копируют
function finish(model, key) {
  mergePieces(model, `gun ${key}`);
  model.traverse((object) => { if (object.isMesh) object.userData = {}; });
  return model;
}

// ---------- Оружие ----------

// Автоматический карабин с коллиматорным прицелом
export function buildRifle() {
  const kit = createKit();
  const { model, add, box, plate, turned, rod, pin, pivot } = kit;
  const metals = createMetals();
  const { gun, steel, polymer, olive, hole } = metals;
  const bore = 0.012;

  plate([[0.1, -0.014], [0.1, 0.028], [0.084, 0.04], [-0.1, 0.04], [-0.1, -0.014]], 0.042, gun);            // верх коробки
  plate([[0.1, -0.012], [-0.1, -0.012], [-0.1, -0.034], [-0.094, -0.066], [-0.026, -0.066], [-0.02, -0.044], [0.07, -0.044], [0.1, -0.03]], 0.036, gun);
  addRail(kit, 0.043, -0.335, 0.092, gun);
  for (const [y, z] of [[-0.022, 0.082], [-0.022, -0.088], [-0.03, 0.03], [-0.032, 0.055]]) pin(0.0035, 0.038, y, z, steel);
  pin(0.007, 0.006, -0.026, 0.066, steel, -0.0195);                                                         // переводчик огня
  box(0.004, 0.005, 0.022, -0.022, -0.024, 0.058, steel);
  pin(0.005, 0.005, -0.03, -0.012, steel, 0.0195);                                                          // кнопка магазина
  plate([[0.055, 0.018], [0.085, 0.022], [0.085, 0.004], [0.06, 0.004]], 0.014, gun, 0.021);                // досылатель
  box(0.052, 0.007, 0.014, 0, 0.034, 0.107, gun);                                                           // рукоятка взведения
  box(0.0015, 0.021, 0.068, 0.0212, 0.012, -0.012, hole);                                                   // окно выброса гильз
  plate([[-0.048, -0.001], [0.024, -0.001], [0.022, -0.016], [-0.046, -0.016]], 0.003, gun, 0.0225, undefined, 0.001); // шторка окна
  addGrip(kit, -0.043, 0.022, metals, olive);

  // Приклад на трубе
  rod(0.0155, 0.1, 0.25, 0, bore, gun);
  rod(0.0185, 0.1, 0.112, 0, bore, steel);
  plate([[0.155, 0.031], [0.282, 0.033], [0.3, 0.026], [0.3, -0.088], [0.284, -0.094], [0.262, -0.07], [0.226, -0.03], [0.165, -0.014]], 0.036, olive, 0, undefined, 0.006);
  plate([[0.2, -0.002], [0.278, -0.002], [0.278, -0.052], [0.262, -0.05], [0.228, -0.014]], 0.0375, polymer, 0, undefined, 0.001);
  box(0.034, 0.122, 0.012, 0, -0.03, 0.305, polymer);

  // Цевьё с вентиляцией
  turned([[0.012, -0.34], [0.0265, -0.34], [0.0285, -0.334], [0.0285, -0.108], [0.025, -0.1], [0, -0.1]], 0, bore, olive, model, 8);
  for (let i = 0; i < 6; i++) {
    const z = -0.132 - i * 0.036;
    box(0.0545, 0.008, 0.024, 0, bore, z, hole);
    box(0.008, 0.0545, 0.024, 0, bore, z, hole);
  }
  // Ствол, газовый блок с мушкой и пламегаситель
  turned([[0.0085, -0.505], [0.0085, -0.4], [0.0105, -0.395], [0.0105, -0.33]], 0, bore, gun);
  plate([[-0.385, 0.0], [-0.352, 0.0], [-0.352, 0.036], [-0.38, 0.036]], 0.02, gun);
  plate([[-0.382, 0.036], [-0.344, 0.036], [-0.348, 0.045], [-0.378, 0.043]], 0.012, steel); // мушка сложена: мешала бы прицелу
  turned([[0.0045, -0.566], [0.0115, -0.566], [0.0125, -0.56], [0.0125, -0.522], [0.0105, -0.516], [0.0105, -0.503], [0.008, -0.5]], 0, bore, gun);
  for (let i = 0; i < 5; i++) {
    const slot = box(0.003, 0.0262, 0.032, 0, bore, -0.541, hole);
    slot.rotation.z = i * Math.PI / 5;
  }
  add(new THREE.CircleGeometry(0.0055, 12).rotateY(Math.PI), 0, bore, -0.5665, hole);

  // Коллиматор: сквозь него видно красную точку
  plate([[-0.03, 0.047], [0.024, 0.047], [0.02, 0.066], [-0.026, 0.066]], 0.026, gun);
  turned([[0.022, -0.026], [0.025, -0.026], [0.025, 0.022], [0.0215, 0.022], [0.022, -0.026]], 0, 0.084, gun, model, 32);
  pin(0.0065, 0.01, 0.084, -0.004, steel, 0.029);
  rod(0.006, -0.012, 0.002, 0, 0.111, steel);
  const glass = new THREE.MeshBasicMaterial({ color: '#7fb4ff', transparent: true, opacity: 0.12, depthWrite: false });
  add(new THREE.CircleGeometry(0.022, 32), 0, 0.084, -0.024, glass);
  add(new THREE.CircleGeometry(0.0008, 12), 0, 0.084, -0.022, new THREE.MeshBasicMaterial({ color: '#ff3020', toneMapped: false }));

  // Изогнутый магазин с рёбрами
  const magazine = pivot(0, 0, 0);
  const bend = (y) => -0.06 - (y + 0.05) ** 2 * 1.5;
  const levels = [-0.045, -0.08, -0.115, -0.15, -0.185];
  plate([...levels.map((y) => [bend(y) + 0.029, y]), ...[...levels].reverse().map((y) => [bend(y) - 0.029, y])], 0.023, gun, 0, magazine);
  for (const shift of [-0.012, 0.01]) plate([...levels.slice(1).map((y) => [bend(y) + shift + 0.0035, y]), ...levels.slice(1).reverse().map((y) => [bend(y) + shift - 0.0035, y])], 0.026, gun, 0, magazine, 0.001);
  box(0.028, 0.012, 0.066, 0, -0.19, bend(-0.19), polymer, magazine).rotation.x = 0.38;

  const bolt = pivot(0, 0, 0);
  box(0.002, 0.016, 0.044, 0.0222, 0.012, -0.018, steel, bolt);

  const flash = buildFlash('#ffffff');
  flash.position.set(0, bore, -0.59);
  model.add(flash);
  finish(model, 'rifle');
  return { model, magazine, bolt, flash };
}

// Лазер: батарея сзади, накопители в прорезях, радиатор и линза
export function buildLaser() {
  const kit = createKit();
  const { model, add, box, plate, turned, rod, pin, cable } = kit;
  const metals = createMetals();
  const { gun, steel, polymer, copper, hole } = metals;
  const hot = new THREE.MeshBasicMaterial({ color: '#ff4a2a', toneMapped: false });

  plate([[0.17, -0.04], [0.17, 0.022], [0.15, 0.04], [-0.05, 0.044], [-0.085, 0.03], [-0.085, -0.034], [-0.05, -0.048], [0.12, -0.048]], 0.06, gun, 0, undefined, 0.006);
  plate([[0.165, 0.034], [0.255, 0.03], [0.265, 0.02], [0.265, -0.075], [0.25, -0.08], [0.19, -0.04], [0.165, -0.036]], 0.046, polymer, 0, undefined, 0.007); // приклад с батареей
  box(0.05, 0.05, 0.05, 0, -0.008, 0.215, gun);
  for (let i = 0; i < 3; i++) box(0.0515, 0.006, 0.026, 0, 0.004 - i * 0.012, 0.215, i ? polymer : hot);
  // Прорезь, за ней светятся накопители
  box(0.0612, 0.03, 0.1, 0, 0.002, 0.03, hole);
  for (let i = 0; i < 4; i++) for (const side of [-1, 1]) {
    rod(0.0055, 0.03 - 0.045, 0.03 + 0.045, side * 0.0275, 0.013 - i * 0.0075, i % 2 ? copper : hot, model, 8);
  }
  for (const side of [-1, 1]) for (const z of [-0.028, 0.088]) for (const y of [-0.026, 0.028]) pin(0.004, 0.004, y, z, steel, side * 0.0305);
  addRail(kit, 0.046, -0.04, 0.13, gun);
  // Оптический прицел с перекрестием
  plate([[0.03, 0.05], [0.092, 0.05], [0.086, 0.068], [0.036, 0.068]], 0.024, gun);
  turned([[0.027, 0.028], [0.0305, 0.028], [0.0305, 0.05], [0.0235, 0.064], [0.0235, 0.092], [0.0245, 0.096], [0.0245, 0.112], [0.021, 0.112], [0.0215, 0.07], [0.027, 0.028]], 0, 0.086, gun, model, 32);
  pin(0.007, 0.01, 0.086, 0.078, steel, 0.028);
  add(new THREE.CircleGeometry(0.027, 32), 0, 0.086, 0.03, new THREE.MeshBasicMaterial({ color: '#ff9a6a', transparent: true, opacity: 0.08, depthWrite: false }));
  for (const side of [-1, 1]) {
    add(new THREE.PlaneGeometry(0.022, 0.0004), side * 0.0145, 0.086, 0.032, hole);
    add(new THREE.PlaneGeometry(0.0004, 0.022), 0, 0.086 + side * 0.0145, 0.032, hole);
  }
  add(new THREE.CircleGeometry(0.0006, 12), 0, 0.086, 0.033, hot);
  addGrip(kit, -0.046, 0.05, metals);

  // Ствол: сердечник и рёбра радиатора
  rod(0.021, -0.4, -0.08, 0, -0.004, gun, model, 18);
  for (let i = 0; i < 11; i++) turned([[0.02, -0.1 - i * 0.019], [0.036, -0.1 - i * 0.019], [0.036, -0.094 - i * 0.019], [0.02, -0.094 - i * 0.019]], 0, -0.004, i % 5 === 4 ? copper : gun, model, 20);
  for (const side of [-1, 1]) rod(0.005, -0.4, -0.08, side * 0.03, -0.034, steel, model, 8);
  plate([[-0.3, -0.036], [-0.13, -0.036], [-0.14, -0.056], [-0.285, -0.056]], 0.036, polymer, 0, undefined, 0.005); // цевьё
  // Дульная часть с линзой
  turned([[0.0135, -0.475], [0.021, -0.475], [0.027, -0.462], [0.027, -0.41], [0.032, -0.4], [0.032, -0.375], [0.021, -0.365]], 0, -0.004, steel);
  add(new THREE.CircleGeometry(0.014, 18).rotateY(Math.PI), 0, -0.004, -0.472, hot);
  turned([[0.0278, -0.44], [0.0278, -0.432]], 0, -0.004, hot);
  for (const side of [-1, 1]) cable([[side * 0.026, -0.02, 0.18], [side * 0.043, -0.034, 0.1], [side * 0.04, -0.034, 0], [side * 0.034, -0.026, -0.085]], 0.0045, polymer);

  const flash = buildFlash('#ff5a3a');
  flash.position.set(0, -0.004, -0.51);
  model.add(flash);
  finish(model, 'laser');
  return { model, flash };
}

// Шестиствольный пулемёт с электроприводом и коробом
export function buildMachineGun() {
  const kit = createKit();
  const { model, box, plate, turned, rod, pin, cable, pivot, add } = kit;
  const metals = createMetals();
  const { gun, steel, polymer, olive, copper, hole } = metals;

  turned([[0.03, -0.09], [0.05, -0.085], [0.052, -0.075], [0.052, 0.03], [0.046, 0.04], [0, 0.04]], 0, 0.005, gun, model, 24); // корпус привода
  for (let i = 0; i < 10; i++) {
    const angle = i * Math.PI / 5;
    rod(0.0035, -0.087, -0.082, Math.cos(angle) * 0.043, 0.005 + Math.sin(angle) * 0.043, steel, model, 6);     // болты
  }
  plate([[0.03, 0.042], [0.17, 0.036], [0.185, 0.022], [0.185, -0.05], [0.165, -0.06], [0.03, -0.056]], 0.066, gun, 0, undefined, 0.006);
  for (let i = 0; i < 5; i++) box(0.0675, 0.022, 0.005, 0, -0.012, 0.115 + i * 0.012, hole);                    // решётка мотора
  rod(0.021, 0.02, 0.15, 0.03, -0.044, gun, model, 16);                                                         // мотор
  rod(0.0225, 0.05, 0.06, 0.03, -0.044, copper, model, 16);
  for (const z of [0.05, 0.095, 0.17]) pin(0.005, 0.07, 0.02, z, steel);
  // Рукоятка сверху
  for (const z of [-0.055, 0.075]) box(0.014, 0.045, 0.012, 0, 0.062, z, gun);
  rod(0.0125, -0.075, 0.095, 0, 0.088, polymer);
  addGrip(kit, -0.056, 0.085, metals);

  // Короб и гибкий рукав с патронами
  plate([[-0.055, -0.045], [0.075, -0.045], [0.08, -0.055], [0.08, -0.15], [0.07, -0.158], [-0.05, -0.158], [-0.06, -0.148], [-0.06, -0.055]], 0.074, olive, -0.082, undefined, 0.005);
  for (const y of [-0.07, -0.135]) box(0.077, 0.006, 0.12, -0.082, y, 0.01, olive);
  box(0.03, 0.012, 0.02, -0.082, -0.042, 0.055, steel);
  for (let i = 0; i < 7; i++) {
    const t = i / 6;
    const link = box(0.012, 0.012, 0.062, -0.082 + t * 0.045, -0.036 + Math.sin(t * Math.PI * 0.6) * 0.045, 0.004, i % 2 ? gun : steel);
    link.rotation.z = 1.2 - t * 1.4;
    const round = rod(0.0045, -0.034, 0.03, -0.082 + t * 0.045, -0.029 + Math.sin(t * Math.PI * 0.6) * 0.047, copper, model, 8);
    round.name = 'round';
  }
  cable([[0.03, -0.044, 0.15], [0.045, -0.06, 0.19], [0.02, -0.03, 0.2], [0, -0.01, 0.184]], 0.005, polymer);

  const barrels = pivot(0, 0.005, -0.26);
  for (let i = 0; i < 6; i++) {
    const angle = i * Math.PI / 3;
    const [x, y] = [Math.cos(angle) * 0.03, Math.sin(angle) * 0.03];
    rod(0.0095, -0.23, 0.18, x, y, steel, barrels, 12);
    add(new THREE.CircleGeometry(0.0055, 10).rotateY(Math.PI), x, y, -0.2305, hole, barrels);
  }
  rod(0.012, -0.19, 0.18, 0, 0, gun, barrels);
  for (const z of [-0.195, -0.03, 0.125]) turned([[0.02, z], [0.043, z], [0.0445, z + 0.004], [0.0445, z + 0.014], [0.043, z + 0.018], [0.02, z + 0.018]], 0, 0, gun, barrels, 24);

  const flash = buildFlash('#ffffff');
  flash.position.set(0, 0.005, -0.54);
  model.add(flash);
  finish(model, 'machine');
  return { model, flash, barrels };
}

// Револьверный гранатомёт на шесть гранат
export function buildLauncher() {
  const kit = createKit();
  const { model, add, box, plate, turned, rod, pin } = kit;
  const metals = createMetals();
  const { gun, steel, polymer, olive, copper, hole } = metals;

  // Ствол с нарезами и утолщением у дула
  turned([[0.036, -0.4], [0.046, -0.4], [0.049, -0.392], [0.049, -0.36], [0.043, -0.35], [0.043, -0.13], [0.05, -0.12], [0.05, -0.105], [0.036, -0.105]], 0, 0, gun, model, 28);
  turned([[0.036, -0.13], [0.036, -0.4]], 0, 0, steel, model, 28);
  add(new THREE.CircleGeometry(0.036, 24).rotateY(Math.PI), 0, 0, -0.3, hole);
  // Барабан с выемками и гранатами
  const drumY = -0.028;
  turned([[0, -0.1], [0.078, -0.1], [0.082, -0.094], [0.082, 0.03], [0.078, 0.036], [0, 0.036]], 0, drumY, gun, model, 30);
  for (let i = 0; i < 6; i++) {
    const angle = i * Math.PI / 3 + Math.PI / 6;
    const flute = angle + Math.PI / 6;
    rod(0.0215, 0.02, 0.041, Math.cos(angle) * 0.052, drumY + Math.sin(angle) * 0.052, copper, model, 16);
    rod(0.0065, 0.03, 0.0425, Math.cos(angle) * 0.052, drumY + Math.sin(angle) * 0.052, steel, model, 10);
    rod(0.012, -0.085, 0.01, Math.cos(flute) * 0.0745, drumY + Math.sin(flute) * 0.0745, steel, model, 10);
  }
  // Рамка вокруг барабана
  plate([[-0.13, 0.06], [0.07, 0.06], [0.09, 0.05], [0.09, 0.076], [0.07, 0.084], [-0.12, 0.084], [-0.13, 0.076]], 0.034, gun);
  plate([[0.046, 0.076], [0.13, 0.06], [0.15, 0.03], [0.15, -0.06], [0.13, -0.075], [0.046, -0.075]], 0.044, gun, 0, undefined, 0.005);
  plate([[-0.13, 0.076], [-0.105, 0.076], [-0.105, -0.12], [-0.13, -0.105]], 0.04, gun);
  plate([[-0.13, -0.112], [0.12, -0.112], [0.13, -0.12], [-0.13, -0.126]], 0.026, gun);
  addRail(kit, 0.086, -0.12, 0.07, gun);
  // Прицельная рамка
  for (const side of [-1, 1]) box(0.004, 0.05, 0.012, side * 0.017, 0.118, 0.03, gun);
  box(0.038, 0.004, 0.012, 0, 0.143, 0.03, gun);
  box(0.034, 0.003, 0.004, 0, 0.118, 0.03, steel);
  addGrip(kit, -0.074, 0.075, metals, olive);
  // Передняя рукоятка и складной приклад
  plate([[-0.25, -0.044], [-0.19, -0.044], [-0.196, -0.075], [-0.192, -0.15], [-0.198, -0.158], [-0.236, -0.158], [-0.242, -0.15], [-0.24, -0.075]], 0.036, olive, 0, undefined, 0.007);
  turned([[0.044, -0.27], [0.0475, -0.268], [0.0475, -0.175], [0.044, -0.173]], 0, 0, polymer, model, 24);
  for (const y of [0.028, -0.03]) rod(0.009, 0.14, 0.32, 0, y, gun);
  plate([[0.31, 0.05], [0.33, 0.05], [0.336, 0], [0.33, -0.085], [0.31, -0.085]], 0.034, polymer, 0, undefined, 0.006);
  for (const [y, z] of [[0.03, 0.13], [-0.05, 0.13], [0.07, -0.118], [-0.098, -0.118]]) pin(0.006, 0.047, y, z, steel);

  const flash = buildFlash('#ffffff');
  flash.position.set(0, 0, -0.44);
  model.add(flash);
  finish(model, 'launcher');
  model.scale.setScalar(0.72); // толстый ствол не должен закрывать пол-экрана
  return { model, flash };
}

// Гравитационная пушка: катушки разгоняют поле, а две стальные клешни его держат
export function buildGravityGun() {
  const kit = createKit();
  const { model, add, box, plate, turned, rod, pin, cable, pivot } = kit;
  const metals = createMetals();
  const { gun, steel, polymer, copper, hole } = metals;
  const violet = new THREE.MeshBasicMaterial({ color: '#b06bff', toneMapped: false });

  plate([[0.18, -0.038], [0.18, 0.02], [0.155, 0.044], [-0.03, 0.048], [-0.07, 0.034], [-0.07, -0.036], [-0.04, -0.052], [0.13, -0.052]], 0.068, gun, 0, undefined, 0.008);
  plate([[0.13, 0.05], [0.0, 0.056], [0.0, 0.044], [0.13, 0.038]], 0.05, polymer);
  // Окно с полем внутри
  box(0.0695, 0.034, 0.09, 0, 0.002, 0.05, hole);
  for (const side of [-1, 1]) {
    rod(0.009, 0.012, 0.088, side * 0.0275, 0.002, violet, model, 12);
    for (let i = 0; i < 5; i++) turned([[0.0085, 0.016 + i * 0.016], [0.0125, 0.016 + i * 0.016], [0.0125, 0.021 + i * 0.016], [0.0085, 0.021 + i * 0.016]], side * 0.0255, 0.002, copper, model, 12);
    for (const [y, z] of [[0.03, -0.045], [-0.034, -0.045], [0.026, 0.145], [-0.034, 0.12]]) pin(0.005, 0.004, y, z, steel, side * 0.0345);
    cable([[side * 0.03, 0.03, 0.12], [side * 0.052, 0.045, 0.04], [side * 0.05, 0.04, -0.06], [side * 0.034, 0.024, -0.12]], 0.005, polymer);
  }
  addGrip(kit, -0.05, 0.07, metals);
  rod(0.019, 0.17, 0.2, 0, -0.008, steel);

  // Медные катушки на горловине
  turned([[0.03, -0.17], [0.046, -0.165], [0.05, -0.15], [0.05, -0.075], [0.044, -0.065]], 0, 0, gun, model, 24);
  for (let i = 0; i < 4; i++) turned([[0.05, -0.155 + i * 0.02], [0.056, -0.152 + i * 0.02], [0.056, -0.144 + i * 0.02], [0.05, -0.141 + i * 0.02]], 0, 0, copper, model, 24);
  add(new THREE.CircleGeometry(0.03, 20).rotateY(Math.PI), 0, 0, -0.171, violet);

  // Клешни на шарнирах с поршнями
  for (const side of [-1, 1]) {
    const arm = add(profileShape([[0.01, -0.02], [0.01, 0.02], [-0.1, 0.025], [-0.12, 0.02], [-0.12, -0.02], [-0.1, -0.025]], 0.015, 0.003, 0.003, -0.003), side * 0.056, 0, -0.14, gun);
    arm.rotation.y = side * 0.22;
    const finger = add(profileShape([[0.014, -0.02], [0.014, 0.02], [-0.07, 0.014], [-0.125, 0.005], [-0.125, -0.005], [-0.07, -0.014]], 0.013, 0.003, 0.003, -0.003), side * 0.082, 0, -0.258, steel);
    finger.rotation.y = -side * 0.34;
    add(new THREE.CylinderGeometry(0.012, 0.012, 0.054, 14), side * 0.082, 0, -0.256, steel);
    add(new THREE.CylinderGeometry(0.012, 0.012, 0.054, 14), side * 0.055, 0, -0.138, steel);
    const piston = rod(0.0055, -0.055, 0.055, side * 0.088, 0.0, copper, model, 8);
    piston.position.z = -0.19;
    piston.rotation.y = side * 0.24;
  }
  add(new THREE.IcosahedronGeometry(0.022, 3), 0, 0, -0.26, violet);
  const ring = pivot(0, 0, -0.26);
  add(new THREE.TorusGeometry(0.046, 0.004, 8, 32), 0, 0, 0, steel, ring);
  for (let i = 0; i < 6; i++) {
    const angle = i * Math.PI / 3;
    box(0.012, 0.012, 0.014, Math.cos(angle) * 0.046, Math.sin(angle) * 0.046, 0, i % 2 ? gun : violet, ring).rotation.z = angle;
  }

  const flash = buildFlash('#b06bff');
  flash.position.set(0, 0, -0.42);
  model.add(flash);
  finish(model, 'gravity');
  return { model, flash, ring };
}

// Меч командира: сточенный клинок с долом, гарда и рукоять в оплётке. Светится только кромка
export function buildSword() {
  const { model, add, box, plate, rod, turned } = createKit();
  const { gun, steel, polymer, copper } = createMetals();
  const edge = new THREE.MeshBasicMaterial({ color: EDGE_COLOR, toneMapped: false });

  add(bladeShape(0.66, 0.052, 0.011).rotateY(Math.PI), 0, 0, -0.045, steel);
  add(bladeShape(0.672, 0.061, 0.003).rotateY(Math.PI), 0, 0, -0.045, edge);
  for (const side of [-1, 1]) box(0.0015, 0.009, 0.42, side * 0.0052, 0, -0.27, gun);                  // дол
  plate([[-0.066, -0.02], [-0.066, 0.02], [-0.04, 0.03], [-0.04, -0.03]], 0.02, gun);
  plate([
    [-0.045, -0.074], [-0.056, -0.09], [-0.046, -0.096], [-0.028, -0.082], [-0.02, -0.03], [-0.02, 0.03],
    [-0.028, 0.082], [-0.046, 0.096], [-0.056, 0.09], [-0.045, 0.074], [-0.042, 0.03], [-0.042, -0.03],
  ], 0.024, gun, 0, undefined, 0.005);
  rod(0.0125, -0.022, 0.128, 0, 0, polymer);
  for (let i = 0; i < 9; i++) turned([[0.012, -0.012 + i * 0.015], [0.0148, -0.009 + i * 0.015], [0.0148, -0.003 + i * 0.015], [0.012, i * 0.015]], 0, 0, polymer, model, 12);
  for (const z of [-0.018, 0.122]) turned([[0.012, z], [0.0165, z + 0.001], [0.0165, z + 0.007], [0.012, z + 0.008]], 0, 0, copper);
  turned([[0, 0.128], [0.014, 0.13], [0.02, 0.142], [0.018, 0.156], [0, 0.162]], 0, 0, gun, model, 10);

  const flash = buildFlash('#ffb52e');
  flash.position.set(0, 0, -0.6);
  model.add(flash);
  finish(model, 'sword');
  return { model, flash, edge };
}

function buildFlash(color) {
  const flash = new THREE.Mesh(
    new THREE.PlaneGeometry(0.3, 0.3),
    new THREE.MeshBasicMaterial({
      map: flashTexture(), color, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, toneMapped: false,
    }),
  );
  flash.visible = false;
  return flash;
}

function flashTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.translate(size / 2, size / 2);
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, size / 2);
  glow.addColorStop(0, '#fff8dc');
  glow.addColorStop(0.3, '#ffc860');
  glow.addColorStop(1, 'rgba(255,120,20,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); // пятиконечная вспышка
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 ? size * 0.13 : size * 0.5;
    ctx.lineTo(Math.cos(i * Math.PI / 5) * radius, Math.sin(i * Math.PI / 5) * radius);
  }
  ctx.fill();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
