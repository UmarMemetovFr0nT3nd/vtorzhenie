// Инструменты, из которых собраны арены: бруски, препятствия, ломаемые предметы и рисованные текстуры.
import * as THREE from 'three';

const unitBox = new THREE.BoxGeometry(1, 1, 1);

export function createBuilder() {
  const group = new THREE.Group();    // всё, во что может попасть пуля
  const backdrop = new THREE.Group(); // небо, огонь, провода: пули летят насквозь
  const colliders = [];               // Box3: сквозь них нельзя пройти и прострелить
  const breakables = [];              // предметы, которые может сломать босс
  const sturdies = [];                // стены и колонны: их сносит только последний взрыв Повелителя

  // y — высота нижней грани
  function box(x, y, z, w, h, d, material, parent = group) {
    const mesh = new THREE.Mesh(unitBox, material);
    mesh.position.set(x, y + h / 2, z);
    mesh.scale.set(w, h, d);
    return addMesh(mesh, parent);
  }

  function solid(x, y, z, w, h, d) {
    const collider = new THREE.Box3(
      new THREE.Vector3(x - w / 2, y, z - d / 2),
      new THREE.Vector3(x + w / 2, y + h, z + d / 2),
    );
    colliders.push(collider);
    return collider;
  }

  // object — модель, own — её препятствия, material — из чего обломки
  function breakable(object, own, material, isMetal = false, list = breakables) {
    const bounds = own.reduce((sum, collider) => sum.union(collider), new THREE.Box3());
    const center = bounds.getCenter(new THREE.Vector3());
    const base = object.position.clone(); // где стоит модель
    list.push({ x: center.x, z: center.z, base, center, bounds, object, colliders: own, material, isMetal });
  }

  return { group, backdrop, colliders, breakables, sturdies, box, solid, breakable };
}

export function addMesh(mesh, parent) {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

export function canvasTexture(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export function speckle(ctx, w, h, count, random) {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = random() < 0.5 ? 'rgba(0,0,0,.08)' : 'rgba(255,255,255,.07)';
    ctx.fillRect(random() * w, random() * h, 2, 2);
  }
}

// Разметка на полу: рисуется поверх него без мерцания
export function paintMaterial(options) {
  return new THREE.MeshLambertMaterial({
    ...options, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
}

// Случайные числа с постоянным началом: арена выглядит одинаково при каждом запуске
export function seededRandom(seed) {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

// Небесный свет и одно светило с тенями. area — половина стороны квадрата, где есть тени
export function addLights(group, { sky, ground, skyPower, sun, sunPower, sunPosition }, area) {
  const light = new THREE.DirectionalLight(sun, sunPower);
  light.position.copy(sunPosition);
  light.castShadow = true;
  light.shadow.mapSize.set(2048, 2048);
  const view = light.shadow.camera;
  view.left = view.bottom = -area;
  view.right = view.top = area;
  view.near = 1;
  view.far = 150;
  light.shadow.bias = -0.0004;
  light.shadow.normalBias = 0.04;
  group.add(new THREE.HemisphereLight(sky, ground, skyPower), light, light.target);
}

// Места появления роботов: по краю арены, где хватает места даже боссу
export function findSpawns(colliders, half) {
  const line = half - 4;
  const spawns = [];
  for (let along = -line; along <= line; along += 5.8) {
    for (const [x, z] of [[along, -line], [along, line], [-line, along], [line, along]]) {
      const isFree = colliders.every(({ min, max }) => (
        min.y > 3 || Math.hypot(Math.max(min.x - x, 0, x - max.x), Math.max(min.z - z, 0, z - max.z)) > 1.4
      ));
      if (isFree && spawns.every(([sx, sz]) => Math.hypot(sx - x, sz - z) > 3)) spawns.push([x, z]);
    }
  }
  return spawns;
}
