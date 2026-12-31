// Непрерывные лучи из мечей роботов: сначала тонкая красная линия предупреждает, потом горит сам луч.
// И шары энергии, которые растут у стволов перед выстрелом.
import * as THREE from 'three';

const BEAMS = 8;
const ORBS = 60;
const FORWARD = new THREE.Vector3(0, 0, 1);

export function createBeams(scene) {
  // Труба единичной длины вдоль +z: растягиваем её от меча до цели
  const tube = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
  const glow = (color, opacity) => new THREE.MeshBasicMaterial({
    color, opacity, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide,
  });
  const materials = {
    hot: [glow('#fff3cf', 1), glow('#ff9a2a', 0.45), glow('#ff4a12', 0.14)],
    returned: [glow('#f2fbff', 1), glow('#5fc8ff', 0.5), glow('#2b7dff', 0.2)],
    warning: [glow('#ff3a20', 0.55)],
  };
  const widths = { hot: [0.09, 0.2, 0.4], returned: [0.09, 0.2, 0.38], warning: [0.022] };

  const beams = Array.from({ length: BEAMS }, () => {
    const group = new THREE.Group();
    const layers = [0, 1, 2].map(() => {
      const mesh = new THREE.Mesh(tube, materials.hot[0]);
      mesh.frustumCulled = false;
      group.add(mesh);
      return mesh;
    });
    group.visible = false;
    scene.add(group);
    return { group, layers };
  });
  const heading = new THREE.Vector3();
  let used = 0;

  const orbs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), glow('#ffffff', 0.55), ORBS);
  orbs.frustumCulled = false;
  orbs.count = 0;
  scene.add(orbs);
  const place = new THREE.Matrix4();
  const tint = new THREE.Color();
  function orb(position, color, size) {
    if (orbs.count === ORBS) return;
    orbs.setMatrixAt(orbs.count, place.makeScale(size, size, size).setPosition(position));
    orbs.setColorAt(orbs.count, color);
    orbs.count++;
    orbs.instanceMatrix.needsUpdate = orbs.instanceColor.needsUpdate = true;
  }

  return {
    // Лучи живут один кадр: пока меч горит, его рисуют заново
    clear() {
      for (const { group } of beams) group.visible = false;
      used = 0;
      orbs.count = 0;
    },

    // Заряд копится: небольшая искра растёт у ствола. charge — от 0 до 1
    charge(position, color, charge, size) {
      tint.set(color);
      orb(position, tint.multiplyScalar(0.3 + 0.5 * charge), (0.02 + 0.075 * charge) * size);
      orb(position, tint, 0.045 * charge * size);
    },

    // size — во сколько раз луч толще обычного
    // kind: 'hot' — луч робота, 'returned' — отражённый щитом, 'warning' — линия прицела
    draw(from, to, kind, size = 1) {
      if (used === BEAMS) return;
      const { group, layers } = beams[used++];
      heading.copy(to).sub(from);
      const length = heading.length();
      if (length < 0.05) return;
      group.visible = true;
      group.position.copy(from);
      group.quaternion.setFromUnitVectors(FORWARD, heading.divideScalar(length));
      layers.forEach((mesh, i) => {
        mesh.visible = i < materials[kind].length;
        if (!mesh.visible) return;
        mesh.material = materials[kind][i];
        const width = widths[kind][i] * size * (0.85 + Math.random() * 0.3);
        mesh.scale.set(width, width, length);
      });
    },
  };
}
