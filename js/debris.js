// Обломки: сломанный робот распадается на целые части — голову, руки, ноги, грудь.
// Они падают на пол или на крышки ящиков, отскакивают от стен и ложатся плашмя.
import * as THREE from 'three';

const LIFE = 3.5;
const FADE = 0.45;      // секунды: столько обломок уменьшается перед тем, как исчезнуть
const LIMIT = 80;       // больше обломков на арене не бывает
const PARTS = 18;       // а от одной модели отлетает не больше стольких
const BIG = 0.6;        // часть крупнее такой доли модели распадается дальше, на детали
const SHADOW_SIZE = 0.25;
const GRAVITY = 16;
const UP = new THREE.Vector3(0, 1, 0);

export function createDebris(scene, arena) {
  const frame = new THREE.Matrix4();
  const box = new THREE.Box3();
  const point = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  let pieces = [];

  // Собирает обломок из деталей [{ geometry, material, matrix }], matrix — место детали в мире
  function build(items, base) {
    const body = new THREE.Group();
    base.decompose(body.position, body.quaternion, scale);
    frame.compose(body.position, body.quaternion, scale.setScalar(1)).invert();
    const bounds = new THREE.Box3();
    const locals = items.map(({ geometry, matrix }) => {
      const local = frame.clone().multiply(matrix);
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      bounds.union(box.copy(geometry.boundingBox).applyMatrix4(local));
      return local;
    });
    const center = bounds.getCenter(new THREE.Vector3());
    const half = bounds.getSize(new THREE.Vector3()).multiplyScalar(0.5);
    items.forEach(({ geometry, material }, i) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.matrixAutoUpdate = false;
      mesh.matrix.makeTranslation(-center.x, -center.y, -center.z).multiply(locals[i]);
      mesh.castShadow = half.length() > SHADOW_SIZE;
      body.add(mesh);
    });
    body.position.add(center.applyQuaternion(body.quaternion));
    return { body, half, size: half.length() };
  }

  // Отбрасывает обломок от точки from
  function launch({ body, half }, from) {
    const velocity = body.position.clone().sub(from).setY(0);
    if (velocity.lengthSq() > 0.0001) velocity.normalize();
    velocity.x += Math.random() - 0.5;
    velocity.z += Math.random() - 0.5;
    velocity.multiplyScalar(1.2 + Math.random() * 1.8);
    velocity.y = 1.5 + Math.random() * 2.5;
    const flat = ['x', 'y', 'z'].reduce((best, axis) => (half[axis] < half[best] ? axis : best));
    scene.add(body);
    pieces.push({
      body, half, velocity,
      axis: new THREE.Vector3().randomDirection(),
      spin: 2 + Math.random() * 4,
      flat: new THREE.Vector3(Number(flat === 'x'), Number(flat === 'y'), Number(flat === 'z')), // этой стороной ложится на пол
      life: LIFE + Math.random(),
    });
    // Лишние не пропадают рывком, а быстро уменьшаются
    for (let i = 0; i < pieces.length - LIMIT; i++) pieces[i].life = Math.min(pieces[i].life, FADE);
  }

  // Сколько места обломок занимает по высоте от своей середины
  function getSupport({ body, half }) {
    const { elements } = frame.makeRotationFromQuaternion(body.quaternion);
    return (Math.abs(elements[1]) * half.x + Math.abs(elements[5]) * half.y + Math.abs(elements[9]) * half.z) * body.scale.x;
  }

  // Пол под обломком. Если на пути стена, отскакивает от неё
  function findGround({ body: { position }, velocity }, before) {
    let ground = 0;
    let isBlocked = false;
    for (const { min, max } of arena.colliders) {
      if (position.x < min.x || position.x > max.x || position.z < min.z || position.z > max.z) continue;
      if (max.y <= before.y + 0.05) ground = Math.max(ground, max.y);
      else if (min.y < position.y && (before.x < min.x || before.x > max.x || before.z < min.z || before.z > max.z)) isBlocked = true;
    }
    if (isBlocked) {
      position.x = before.x;
      position.z = before.z;
      velocity.x *= -0.35;
      velocity.z *= -0.35;
    }
    return ground;
  }

  function move(piece, dt) {
    const { body, velocity, axis, flat } = piece;
    piece.life -= dt;
    body.scale.setScalar(THREE.MathUtils.clamp(piece.life / FADE, 0.001, 1));
    velocity.y -= GRAVITY * dt;
    const before = point.copy(body.position);
    body.position.addScaledVector(velocity, dt);
    body.quaternion.premultiply(turn.setFromAxisAngle(axis, piece.spin * dt));
    const ground = findGround(piece, before);
    const rest = ground + getSupport(piece);
    if (velocity.y > 0 || body.position.y > rest + 0.02) return;

    velocity.y = velocity.y < -2.5 ? velocity.y * -0.25 : 0;
    const drag = Math.exp(-7 * dt);
    velocity.x *= drag;
    velocity.z *= drag;
    piece.spin *= drag;
    // Заваливается на самую плоскую сторону
    const side = point.copy(flat).applyQuaternion(body.quaternion);
    if (side.y < 0) side.negate();
    turn.setFromUnitVectors(side, UP);
    turn.slerp(new THREE.Quaternion(), Math.exp(-9 * dt));
    body.quaternion.premultiply(turn).normalize();
    body.position.y = ground + getSupport(piece);
  }

  return {
    // Все детали внутри root отлетают в стороны
    scatter(root) {
      root.updateWorldMatrix(true, true);
      const shown = new Set();
      root.traverseVisible((object) => shown.add(object));
      const nodes = new Map();
      const meshes = [];
      root.traverse((object) => { if (object.isMesh) meshes.push(object); });
      for (const mesh of meshes) {
        if (shown.has(mesh) && mesh.material.visible) {
          if (!nodes.has(mesh.parent)) nodes.set(mesh.parent, []);
          nodes.get(mesh.parent).push(mesh);
        }
      }
      const whole = new THREE.Box3();
      const parts = [...nodes].map(([node, group]) => {
        const part = build(group.map(({ geometry, material, matrixWorld }) => ({ geometry, material, matrix: matrixWorld })), node.matrixWorld);
        whole.expandByPoint(point.copy(part.body.position).addScalar(part.size * 0.6));
        whole.expandByPoint(point.copy(part.body.position).addScalar(-part.size * 0.6));
        return { ...part, group };
      });
      const limit = whole.getSize(new THREE.Vector3()).length() / 2 * BIG;
      const from = whole.getCenter(new THREE.Vector3());
      const flying = parts.flatMap((part) => {
        if (part.size < limit) return [part];
        // Склеенный корпус снова распадается на детали
        return part.group.flatMap(({ geometry, material, matrixWorld, userData }) => (
          userData.pieces?.map((piece) => ({ geometry: piece.geometry, matrix: matrixWorld.clone().multiply(piece.matrix) }))
          ?? [{ geometry, matrix: matrixWorld }]
        ).map(({ geometry: shape, matrix }) => build([{ geometry: shape, material, matrix }], matrix)));
      });
      for (const mesh of meshes) mesh.removeFromParent();
      flying.sort((a, b) => b.size - a.size);
      for (const part of flying.slice(0, PARTS)) launch(part, from);
    },

    // Отдельная доска или кусок железа. mesh на сцену не добавляют
    add(mesh, from) {
      mesh.updateMatrix();
      launch(build([{ geometry: mesh.geometry, material: mesh.material, matrix: mesh.matrix }], mesh.matrix), from);
    },

    update(dt) {
      for (const piece of pieces) move(piece, dt);
      pieces = pieces.filter((piece) => {
        if (piece.life > 0) return true;
        scene.remove(piece.body);
        return false;
      });
    },

    clear() {
      for (const { body } of pieces) scene.remove(body);
      pieces = [];
    },
  };
}
