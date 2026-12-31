// Металл: детали со скошенными гранями, потёртая краска и склейка деталей в одну модель.
// Из этого собраны роботы, оружие и корабль. Все рисунки сделаны кодом.
import * as THREE from 'three';
import { canvasTexture, seededRandom } from './build.js';

const BEVEL = 0.035;        // метры: самая широкая фаска
const BEVEL_SHARE = 0.16;   // и не больше этой доли от тонкой стороны
const EDGE_LIGHT = 1.7;     // краска на гранях стёрта, поэтому они светлее
const TILE = 1.1;           // метров в одном повторе рисунка
const TEXTURE_SIZE = 512;

// ---------- Формы ----------

const shapes = new Map(); // одинаковые детали берут одну и ту же форму

function cached(key, build) {
  if (!shapes.has(key)) shapes.set(key, build());
  return shapes.get(key);
}

// Собирает форму из плоских граней. shade — яркость краски на грани
function createShape(seed) {
  const position = [];
  const normals = [];
  const uv = [];
  const color = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const shift = Math.abs(Math.sin(seed * 127.1) * 43.7) % 1; // чтобы у разных деталей рисунок не совпадал

  return {
    // points обходят грань по кругу, outside — направление наружу
    face(points, outside, shades) {
      normal.crossVectors(a.subVectors(points[1], points[0]), b.subVectors(points[2], points[0])).normalize();
      const order = points.map((_, i) => i);
      if (normal.dot(outside) < 0) {
        normal.negate();
        order.reverse();
      }
      const [x, y, z] = [Math.abs(normal.x), Math.abs(normal.y), Math.abs(normal.z)];
      const [across, up] = x > y && x > z ? ['z', 'y'] : y > z ? ['x', 'z'] : ['x', 'y'];
      for (let i = 1; i < points.length - 1; i++) {
        for (const k of [order[0], order[i], order[i + 1]]) {
          const point = points[k];
          position.push(point.x, point.y, point.z);
          normals.push(normal.x, normal.y, normal.z);
          uv.push(point[across] / TILE + shift, point[up] / TILE + shift * 0.7);
          const shade = Array.isArray(shades) ? shades[k] : shades;
          color.push(shade, shade, shade);
        }
      }
    },
    build() {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
      return geometry;
    },
  };
}

// Брусок, у которого срезаны все рёбра
export function bevelBox(w, h, d) {
  return cached(`box ${w} ${h} ${d}`, () => {
    const shape = createShape(w * 3 + h * 5 + d * 7);
    const bevel = Math.min(BEVEL, Math.min(w, h, d) * BEVEL_SHARE);
    const half = [w / 2, h / 2, d / 2];
    const at = (values) => new THREE.Vector3(...values);
    // Точка у угла signs на грани, которая смотрит вдоль оси axis
    const corner = (axis, signs) => at(half.map((size, i) => signs[i] * (i === axis ? size : size - bevel)));
    const signs = [-1, 1];
    for (let axis = 0; axis < 3; axis++) {
      const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
      for (const side of signs) {
        const turn = (su, sv) => { const s = []; s[axis] = side; s[u] = su; s[v] = sv; return s; };
        const outside = at([0, 1, 2].map((i) => (i === axis ? side : 0)));
        shape.face([turn(-1, -1), turn(1, -1), turn(1, 1), turn(-1, 1)].map((s) => corner(axis, s)), outside, 1);
        // Фаска между этой гранью и соседней по оси u
        for (const su of signs) {
          const edge = at([0, 1, 2].map((i) => (i === axis ? side : i === u ? su : 0)));
          shape.face([corner(axis, turn(su, -1)), corner(axis, turn(su, 1)), corner(u, turn(su, 1)), corner(u, turn(su, -1))], edge, EDGE_LIGHT);
        }
      }
    }
    for (const x of signs) for (const y of signs) for (const z of signs) {
      const s = [x, y, z];
      shape.face([corner(0, s), corner(1, s), corner(2, s)], at(s), EDGE_LIGHT);
    }
    return shape.build();
  });
}

// Гладкие нормали: на шве и у полюсов вершины повторяются, поэтому усредняем их
function smooth(geometry) {
  geometry.computeVertexNormals();
  const { position, normal } = geometry.attributes;
  const sums = new Map();
  const keys = [];
  for (let i = 0; i < position.count; i++) {
    const key = [position.getX(i), position.getY(i), position.getZ(i)].map((value) => Math.round(value * 1e4)).join();
    keys.push(key);
    const sum = sums.get(key) ?? new THREE.Vector3();
    sums.set(key, sum.add(new THREE.Vector3().fromBufferAttribute(normal, i)));
  }
  keys.forEach((key, i) => {
    const { x, y, z } = sums.get(key).clone().normalize();
    normal.setXYZ(i, x, y, z);
  });
  return geometry;
}

function shade(geometry, getShade) {
  const { count } = geometry.attributes.position;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colors.fill(getShade(i), i * 3, i * 3 + 3);
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

// Округлое тело: power 2 — яйцо, 5 — брусок с сильно скруглёнными углами. bend — на сколько метров края загнуты назад,
// так получаются выгнутые щитки
export function ovalShape(w, h, d, power = 2.4, bend = 0) {
  return cached(`oval ${w} ${h} ${d} ${power} ${bend}`, () => {
    const size = Math.max(w, h, d);
    const [around, along] = size > 0.6 ? [20, 14] : size > 0.22 ? [14, 10] : [8, 6];
    const geometry = new THREE.SphereGeometry(1, around, along);
    const { position, uv } = geometry.attributes;
    const heights = [];
    for (let i = 0; i < position.count; i++) {
      const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
      const reach = (Math.abs(x) ** power + Math.abs(y) ** power + Math.abs(z) ** power) ** (-1 / power);
      const [px, py, pz] = [x * reach, y * reach, z * reach];
      position.setXYZ(i, px * w / 2, py * h / 2, pz * d / 2 - bend * (px * px + py * py * 0.6));
      uv.setXY(i, uv.getX(i) * (w + d) * 1.5 / TILE + w, uv.getY(i) * h * 1.5 / TILE + d);
      // У щитков стёрты края, у остальных деталей низ темнее верха
      heights.push(bend > 0 ? 0.85 + 0.75 * Math.max(0, px * px + py * py - 0.55) : 0.92 + py * 0.16);
    }
    return shade(smooth(geometry), (i) => heights[i]);
  });
}

// Рог, коготь или щупальце через точки: к концу сужается. tip — толщина кончика, доля от начала
export function hornShape(points, radius, tip = 0.04) {
  return cached(`horn ${radius} ${tip} ${points}`, () => {
    const [steps, sides] = radius > 0.05 ? [12, 10] : [8, 6];
    const curve = new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(...point)));
    const geometry = new THREE.TubeGeometry(curve, steps, 1, sides);
    const { position, uv } = geometry.attributes;
    const place = new THREE.Vector3();
    const center = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      const t = Math.floor(i / (sides + 1)) / steps;
      curve.getPointAt(t, center);
      place.fromBufferAttribute(position, i).sub(center).multiplyScalar(radius * Math.max(tip, (1 - t) ** 0.75)).add(center);
      position.setXYZ(i, place.x, place.y, place.z);
      uv.setXY(i, t * curve.getLength() / TILE, uv.getY(i) * radius * 6 / TILE);
    }
    return shade(smooth(geometry), (i) => 0.8 + (EDGE_LIGHT - 0.8) * (Math.floor(i / (sides + 1)) / steps) ** 3);
  });
}

// Прямой шип остриём вверх. Остриё светлое: краска с него стёрлась
export function spikeShape(w, h, d) {
  return cached(`spike ${w} ${h} ${d}`, () => hornShape([[0, -h / 2, 0], [0, 0, 0], [0, h / 2, 0]], 0.5).clone().scale(w, 1, d));
}

// Часть руки или ноги вдоль оси y: сверху, в середине и снизу своя толщина. flat — сплющенность по z
export function limbShape(length, top, middle, bottom, flat = 1) {
  return cached(`limb ${length} ${top} ${middle} ${bottom} ${flat}`, () => {
    const side = length / 2;
    const profile = new THREE.CatmullRomCurve3([
      [0, -side - bottom * 0.5], [bottom * 0.75, -side - bottom * 0.2], [bottom, -side + bottom * 0.4], [middle, length * 0.12],
      [top, side - top * 0.4], [top * 0.75, side + top * 0.2], [0, side + top * 0.5],
    ].map(([x, y]) => new THREE.Vector3(x, y, 0))).getPoints(12);
    const geometry = new THREE.LatheGeometry(profile.map(({ x, y }) => new THREE.Vector2(Math.max(x, 0), y)), length > 0.5 ? 14 : 10);
    const { uv } = geometry.attributes;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * middle * 6 / TILE + top, uv.getY(i) * length / TILE + length);
    return whiten(geometry.scale(1, 1, flat));
  });
}

// Труба вдоль оси y
export function tubeShape(radius, length, top = radius) {
  return cached(`tube ${radius} ${length} ${top}`, () => {
    const lip = Math.min(radius, top) * 0.14;
    const side = length / 2;
    // Вторая точка рядом с каждым краем: иначе труба выглядела бы бочкой
    const profile = [
      [0, -side], [radius - lip * 1.2, -side], [radius - lip, -side], [radius, -side + lip], [radius, -side + lip * 1.2],
      [top, side - lip * 1.2], [top, side - lip], [top - lip, side], [top - lip * 1.2, side], [0, side],
    ];
    return whiten(new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(Math.max(x, 0), y)), radius > 0.05 ? 14 : 8));
  });
}

// Череп: слои снизу вверх, у каждого своя ширина, выступ вперёд и назад. Глаза на высоте 0, лицо смотрит вдоль +z.
// Размеры в долях: высота около 1,1
const SKULLS = {
  human: {
    layers: [
      [-0.46, 0.17, 0.33, 0.02], [-0.42, 0.22, 0.37, 0.06], [-0.34, 0.27, 0.39, 0.1], [-0.24, 0.34, 0.4, 0.2], [-0.13, 0.41, 0.42, 0.33],
      [0, 0.4, 0.44, 0.44], [0.14, 0.42, 0.48, 0.51], [0.3, 0.42, 0.47, 0.52], [0.45, 0.36, 0.4, 0.44], [0.56, 0.24, 0.27, 0.29], [0.62, 0.001, 0.001, 0.001],
    ],
    socket: [0.185, 0, 0.12, 0.095, 0.2], nose: [-0.09, -0.24, 0.05, 0.1],
  },
  hound: {
    layers: [
      [-0.34, 0.2, 0.86, 0.1], [-0.3, 0.27, 0.98, 0.16], [-0.2, 0.33, 1.02, 0.28], [-0.1, 0.38, 0.9, 0.38], [0, 0.4, 0.66, 0.46],
      [0.1, 0.38, 0.52, 0.52], [0.18, 0.32, 0.42, 0.5], [0.25, 0.2, 0.27, 0.38], [0.29, 0.001, 0.001, 0.001],
    ],
    socket: [0.25, 0.05, 0.11, 0.085, 0.17], nose: [-0.1, -0.2, 0.07, 0.1],
  },
};

export function skullShape(kind) {
  return cached(`skull ${kind}`, () => {
    const { layers, socket: [eyeX, eyeY, eyeW, eyeH, eyeDepth], nose: [noseTop, noseBottom, noseWidth, noseDepth] } = SKULLS[kind];
    const [columns, rows] = [44, 30];
    const curve = new THREE.CatmullRomCurve3(layers.map(([y, w, front]) => new THREE.Vector3(w, y, front)));
    const backs = new THREE.CatmullRomCurve3(layers.map(([y, , , back]) => new THREE.Vector3(back, y, 0)));
    const bump = (x, y, w, h) => Math.exp(-((x / w) ** 2) - (y / h) ** 2);
    const position = [];
    const uv = [];
    const color = [];
    const index = [];
    for (let row = 0; row <= rows; row++) {
      const { x: width, y, z: front } = curve.getPoint(row / rows);
      const back = Math.max(backs.getPoint(row / rows).x, 0);
      for (let column = 0; column <= columns; column++) {
        // Спереди точки стоят чаще: там глазницы и нос
        const turn = column / columns * 2 - 1;
        const angle = Math.PI * turn * (0.62 + 0.38 * turn * turn);
        let x = Math.sin(angle) * width;
        let z = Math.cos(angle) * (Math.cos(angle) > 0 ? front : back);
        const side = Math.abs(x);
        let light = 1;
        let warm = 0;
        if (Math.cos(angle) > 0) {
          // Глазница скошена к носу, поэтому взгляд злой
          const slope = (side - eyeX) * 0.45;
          const away = Math.hypot((side - eyeX) / eyeW, (y - eyeY - slope * 0.6) / eyeH);
          const hole = THREE.MathUtils.smoothstep(1.25 - away, 0, 0.7);
          const noseShare = THREE.MathUtils.clamp((noseTop - y) / (noseTop - noseBottom), 0, 1);
          // Провал носа: сверху узкий, снизу шире, края плавные
          const noseEnds = THREE.MathUtils.smoothstep(noseTop + 0.03 - y, 0, 0.04) * THREE.MathUtils.smoothstep(y - noseBottom + 0.05, 0, 0.06);
          const nose = noseEnds * THREE.MathUtils.smoothstep(noseWidth * (0.35 + noseShare) - side, -0.02, 0.035);
          z += 0.085 * bump(side - eyeX * 0.95, y - eyeY - eyeH * 1.15 - slope, 0.17, 0.05); // надбровья
          z += 0.05 * bump(side - eyeX * 1.45, y - eyeY + eyeH * 1.6, 0.1, 0.05);               // скулы
          z -= 0.07 * bump(side - eyeX * 1.35, y - eyeY + eyeH * 3.2, 0.09, 0.08);              // впалые щёки
          x *= 1 - 0.13 * bump(side - eyeX * 1.45, y - eyeY + eyeH * 3.2, 0.12, 0.09);
          z -= eyeDepth * hole + noseDepth * nose;
          light -= 0.9 * Math.max(hole, nose);
          warm = THREE.MathUtils.smoothstep(eyeY - y, -0.12, 0.3); // низ лица будто подсвечен огнём
        }
        x *= 1 - 0.07 * bump(z - 0.12, y - 0.05, 0.16, 0.12); // виски
        position.push(x, y, z);
        uv.push(turn * 0.9, y);
        color.push(light * (1 + warm * 0.35), light * (1 - warm * 0.15), light * (1 - warm * 0.42));
      }
    }
    for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
      const a = row * (columns + 1) + column;
      const b = a + columns + 1;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    return smooth(geometry.setIndex(index));
  });
}

// Ряд зубов дугой: width и depth — размах дуги
export function teethShape(count, width, depth, height) {
  return cached(`teeth ${count} ${width} ${depth} ${height}`, () => {
    const [columns, rows] = [count * 4, 4];
    const position = [];
    const color = [];
    const uv = [];
    const index = [];
    for (let row = 0; row <= rows; row++) for (let column = 0; column <= columns; column++) {
      const angle = (column / columns - 0.5) * 2.5;
      const gap = Math.abs(Math.sin(column / 4 * Math.PI)) ** 0.5; // между зубами щели
      const edge = Math.sin(row / rows * Math.PI) ** 0.4;
      const reach = 0.84 + 0.16 * gap * edge;
      position.push(Math.sin(angle) * width * reach, (row / rows - 0.5) * height, Math.cos(angle) * depth * reach);
      const light = 0.15 + 1.25 * gap * edge;
      color.push(light, light * 0.92, light * 0.82);
      uv.push(column / columns, row / rows * 0.2);
    }
    for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
      const a = row * (columns + 1) + column;
      const b = a + columns + 1;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    return smooth(geometry.setIndex(index));
  });
}

// Кабель или шланг через точки [x, y, z]
export function cableShape(points, radius) {
  return cached(`cable ${radius} ${points}`, () => {
    const curve = new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(...point)));
    return whiten(new THREE.TubeGeometry(curve, 10, radius, 6));
  });
}

// Металл умножает цвет на яркость грани. Формам, где её нет, ставит единицу
export function whiten(geometry) {
  if (!geometry.attributes.color) {
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(geometry.attributes.position.count * 3).fill(1), 3));
  }
  return geometry;
}

// Готовит к металлу все формы внутри модели
export function whitenAll(root) {
  root.traverse((object) => { if (object.isMesh && object.material.vertexColors) whiten(object.geometry); });
  return root;
}

// ---------- Материалы ----------

let wear = null;

// Потёртая краска: швы, заклёпки, грязь и царапины. Один рисунок — цвет, второй — рельеф и блеск
function getWear() {
  if (wear) return wear;
  const random = seededRandom(907);
  const seams = [];
  for (const base of [0.12, 0.47, 0.81]) {
    seams.push(['x', base + random() * 0.08], ['y', base + random() * 0.08]);
  }
  const blots = Array.from({ length: 26 }, () => [random(), random(), 0.04 + random() * 0.14, random()]);
  const scratches = Array.from({ length: 90 }, () => [random(), random(), (random() - 0.5) * 0.16, (random() - 0.5) * 0.16, random()]);
  const chips = Array.from({ length: 120 }, () => [random(), random(), 1 + random() * 3.5, random()]);

  // Рисует с повтором через край, чтобы на стыках не было границ
  const wrapped = (ctx, size, draw) => {
    for (const x of [-size, 0, size]) for (const y of [-size, 0, size]) {
      ctx.save();
      ctx.translate(x, y);
      draw();
      ctx.restore();
    }
  };
  const drawSeams = (ctx, size, dark, light) => {
    for (const [axis, place] of seams) {
      const at = Math.round(place * size);
      const line = (shift, width) => (axis === 'x' ? ctx.fillRect(at + shift, 0, width, size) : ctx.fillRect(0, at + shift, size, width));
      ctx.fillStyle = dark;
      line(0, 3);
      ctx.fillStyle = light;
      line(3, 1.5);
    }
  };
  const eachRivet = (size, draw) => {
    for (const [axis, place] of seams) {
      if (axis === 'x') continue;
      for (let i = 0; i < 12; i++) draw((i + 0.5) / 12 * size, place * size + 12);
    }
  };

  const size = TEXTURE_SIZE;
  const map = canvasTexture(size, size, (ctx) => {
    ctx.fillStyle = '#e2e2e2';
    ctx.fillRect(0, 0, size, size);
    for (const [x, y, r, power] of blots) {
      wrapped(ctx, size, () => {
        const blot = ctx.createRadialGradient(x * size, y * size, 0, x * size, y * size, r * size);
        blot.addColorStop(0, `rgba(38,30,22,${0.05 + power * 0.14})`);
        blot.addColorStop(1, 'rgba(38,30,22,0)');
        ctx.fillStyle = blot;
        ctx.fillRect((x - r) * size, (y - r) * size, r * size * 2, r * size * 2);
      });
    }
    drawSeams(ctx, size, 'rgba(8,8,10,.75)', 'rgba(255,255,255,.35)');
    eachRivet(size, (x, y) => {
      ctx.fillStyle = 'rgba(10,10,12,.55)';
      ctx.fillRect(x - 2.5, y - 2, 6, 6);
      ctx.fillStyle = 'rgba(255,255,255,.5)';
      ctx.fillRect(x - 2, y - 2, 3, 3);
    });
    for (const [x, y, dx, dy, power] of scratches) {
      ctx.strokeStyle = power < 0.6 ? `rgba(255,255,255,${0.15 + power * 0.5})` : `rgba(10,8,6,${power * 0.35})`;
      ctx.lineWidth = 0.6 + power;
      wrapped(ctx, size, () => {
        ctx.beginPath();
        ctx.moveTo(x * size, y * size);
        ctx.lineTo((x + dx) * size, (y + dy) * size);
        ctx.stroke();
      });
    }
    for (const [x, y, r, power] of chips) {
      ctx.fillStyle = power < 0.5 ? 'rgba(20,18,16,.5)' : 'rgba(255,255,255,.45)';
      ctx.fillRect(x * size, y * size, r, r * (0.5 + power));
    }
  });
  // Яркость — высота для рельефа и шероховатость: в швах матово, на царапинах блестит
  const relief = canvasTexture(size, size, (ctx) => {
    ctx.fillStyle = '#b4b4b4';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 5000; i++) {
      const shade = 165 + Math.floor(random() * 30);
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(random() * size, random() * size, 1 + random() * 3, 1);
    }
    drawSeams(ctx, size, '#303030', '#d8d8d8');
    eachRivet(size, (x, y) => {
      ctx.fillStyle = '#f4f4f4';
      ctx.beginPath();
      ctx.arc(x, y, 3.4, 0, 7);
      ctx.fill();
    });
    for (const [x, y, dx, dy, power] of scratches) {
      ctx.strokeStyle = `rgba(70,70,70,${power * 0.7})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x * size, y * size);
      ctx.lineTo((x + dx) * size, (y + dy) * size);
      ctx.stroke();
    }
  });
  relief.colorSpace = THREE.NoColorSpace;
  for (const texture of [map, relief]) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  wear = { map, relief };
  return wear;
}

let polish = null;

// Полированный металл роботов: без швов и заклёпок, только копоть и тонкие царапины
function getPolish() {
  if (polish) return polish;
  const random = seededRandom(411);
  const size = TEXTURE_SIZE;
  const spots = (ctx, count, reach, paint) => {
    for (let i = 0; i < count; i++) {
      const [x, y, r] = [random() * size, random() * size, (0.3 + random()) * reach * size];
      const tint = paint(random());
      for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) {
        const spot = ctx.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
        spot.addColorStop(0, `rgba(${tint})`);
        spot.addColorStop(1, `rgba(${tint.replace(/[^,]+$/, '0')})`);
        ctx.fillStyle = spot;
        ctx.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
      }
    }
  };
  const scratch = (ctx, count, paint) => {
    for (let i = 0; i < count; i++) {
      const [x, y] = [random() * size, random() * size];
      ctx.strokeStyle = paint(random());
      ctx.lineWidth = 0.5 + random() * 0.8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (random() - 0.5) * 70, y + (random() - 0.5) * 70);
      ctx.stroke();
    }
  };
  const map = canvasTexture(size, size, (ctx) => {
    ctx.fillStyle = '#e6e6e6';
    ctx.fillRect(0, 0, size, size);
    spots(ctx, 34, 0.12, (power) => (power < 0.7 ? `22,18,15,${0.15 + power * 0.4}` : `112,58,26,${power * 0.35}`));
    scratch(ctx, 90, (power) => `rgba(255,255,255,${power * 0.4})`);
  });
  const relief = canvasTexture(size, size, (ctx) => {
    ctx.fillStyle = '#8c8c8c';
    ctx.fillRect(0, 0, size, size);
    spots(ctx, 30, 0.12, (power) => `225,225,225,${power * 0.6}`); // где копоть, там матово
    scratch(ctx, 80, (power) => `rgba(60,60,60,${power * 0.6})`);
  });
  relief.colorSpace = THREE.NoColorSpace;
  for (const texture of [map, relief]) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  polish = { map, relief };
  return polish;
}

const fine = new Map();

function getFineWear(detail, isSmooth) {
  const source = isSmooth ? getPolish() : getWear();
  if (detail === 1) return source;
  const key = `${detail} ${isSmooth}`;
  if (!fine.has(key)) {
    const textures = Object.entries(source).map(([name, texture]) => {
      const copy = texture.clone();
      copy.repeat.setScalar(detail);
      return [name, copy];
    });
    fine.set(key, Object.fromEntries(textures));
  }
  return fine.get(key);
}

// kind: 'paint' — краска поверх стали, 'steel' — голый металл, 'gun' — воронёный, 'chrome' — полированный металл роботов,
// 'parker' — матовая оружейная сталь, 'polymer' — пластик
const FINISHES = {
  paint: { metalness: 0.45, roughness: 0.62 },
  steel: { metalness: 0.9, roughness: 0.5 },
  gun: { metalness: 0.5, roughness: 0.6 },
  chrome: { metalness: 0.95, roughness: 0.5 },
  parker: { metalness: 0.75, roughness: 0.8 },
  polymer: { metalness: 0.05, roughness: 1 },
};

// detail — во сколько раз рисунок мельче: оружие держат у самых глаз
export function metal(color, kind = 'paint', detail = 1) {
  const { map, relief } = getFineWear(detail, ['chrome', 'parker', 'polymer'].includes(kind));
  return new THREE.MeshStandardMaterial({
    color, ...FINISHES[kind], map, roughnessMap: relief, bumpMap: relief, bumpScale: 1.4, vertexColors: true,
  });
}

// Яркие цвета делали роботов игрушечными, поэтому краска тёмная и чуть выцветшая
export const PAINT = { red: '#861614', blue: '#1d3560', dark: '#464b55', steel: '#8f959c', silver: '#bfc4cb', olive: '#5a6342' };

// ---------- Склейка ----------

const merged = new Map();

// Детали одного узла с общим материалом становятся одной моделью: видеокарте в разы меньше вызовов.
// Сами детали остаются в userData.pieces: на них робот разлетается. keep — детали, которые склеивать нельзя
export function mergePieces(root, key, keep = []) {
  whitenAll(root);
  const nodes = [];
  root.traverse((node) => nodes.push(node));
  let count = 0;
  for (const node of nodes) {
    const groups = new Map();
    for (const mesh of node.children) {
      if (!mesh.isMesh || mesh.children.length > 0 || keep.includes(mesh) || !mesh.visible) continue;
      if (mesh.matrixAutoUpdate) mesh.updateMatrix(); // у вытянутых деталей матрица уже готова: см. stretch
      const { part, head } = mesh.userData;
      const same = [...groups.values()].find(([first]) => (
        first.material === mesh.material && first.userData.part === part && first.userData.head === head
        && Object.hasOwn(first, 'raycast') === Object.hasOwn(mesh, 'raycast') && first.castShadow === mesh.castShadow
      ));
      if (same) same.push(mesh);
      else groups.set(mesh, [mesh]);
    }
    for (const pieces of groups.values()) {
      count++;
      if (pieces.length < 2) continue;
      const [first] = pieces;
      const name = `${key} ${count} ${pieces.length}`;
      if (!merged.has(name)) merged.set(name, joinGeometry(pieces));
      const mesh = new THREE.Mesh(merged.get(name), first.material);
      mesh.castShadow = first.castShadow;
      mesh.receiveShadow = first.receiveShadow;
      mesh.userData = { ...first.userData, pieces };
      if (Object.hasOwn(first, 'raycast')) mesh.raycast = first.raycast;
      else castByPieces(mesh, pieces);
      node.remove(...pieces);
      node.add(mesh);
    }
  }
}

// Луч проверяет не все треугольники склеенной модели, а только те детали, рядом с которыми проходит
function castByPieces(mesh, pieces) {
  const found = [];
  const bounds = new THREE.Sphere();
  mesh.raycast = (raycaster, hits) => {
    if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
    bounds.copy(mesh.geometry.boundingSphere).applyMatrix4(mesh.matrixWorld);
    if (!raycaster.ray.intersectsSphere(bounds)) return;
    for (const piece of pieces) {
      piece.matrixWorld.multiplyMatrices(mesh.matrixWorld, piece.matrix);
      piece.raycast(raycaster, found);
      for (const hit of found) {
        hit.object = mesh;
        hit.face.normal.applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(piece.matrix));
        hits.push(hit);
      }
      found.length = 0;
    }
  };
}

// Склеивает всё неподвижное на арене. Каждый ломаемый предмет остаётся отдельным. moving — то, что движется само
export function joinArena({ group, backdrop, breakables, sturdies }, moving = []) {
  const objects = [...breakables, ...sturdies].map((item) => item.object);
  group.remove(...objects);
  for (const root of [group, ...objects]) joinStill(root, moving);
  group.add(...objects);
  whitenAll(group);
  whitenAll(backdrop);
}

function joinStill(root, moving) {
  root.updateMatrixWorld(true);
  const toRoot = root.matrixWorld.clone().invert();
  const groups = [];
  root.traverse((mesh) => {
    if (!mesh.isMesh || mesh.isInstancedMesh || mesh === root || mesh.children.length > 0 || Array.isArray(mesh.material)) return;
    if (!mesh.visible || Object.hasOwn(mesh, 'raycast') || moving.some((object) => object === mesh || object === mesh.parent)) return;
    const same = groups.find(([first]) => (
      first.material === mesh.material && first.castShadow === mesh.castShadow && first.receiveShadow === mesh.receiveShadow
    ));
    if (same) same.push(mesh);
    else groups.push([mesh]);
  });
  for (const pieces of groups) {
    if (pieces.length < 2) continue;
    for (const piece of pieces) {
      piece.matrix.multiplyMatrices(toRoot, piece.matrixWorld);
      piece.removeFromParent();
    }
    const [{ material, castShadow, receiveShadow }] = pieces;
    const mesh = new THREE.Mesh(joinGeometry(pieces), material);
    Object.assign(mesh, { castShadow, receiveShadow });
    castByPieces(mesh, pieces);
    root.add(mesh);
  }
}

function joinGeometry(pieces) {
  const data = { position: [], normal: [], uv: [], color: [] };
  for (const piece of pieces) {
    const source = piece.geometry.index ? piece.geometry.toNonIndexed() : piece.geometry.clone();
    whiten(source).applyMatrix4(piece.matrix);
    for (const name in data) for (const value of source.attributes[name].array) data[name].push(value);
    source.dispose();
  }
  const geometry = new THREE.BufferGeometry();
  for (const name in data) geometry.setAttribute(name, new THREE.Float32BufferAttribute(data[name], name === 'uv' ? 2 : 3));
  return geometry;
}
