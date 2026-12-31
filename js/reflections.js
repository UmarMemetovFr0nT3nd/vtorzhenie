// Отражения: металл отражает зал, в котором стоит. Зал снимается один раз, когда загружен уровень.
import * as THREE from 'three';

const EYE = new THREE.Vector3(0, 4.5, 12); // откуда снимаем: над ящиками, не у стены

export function createReflections(renderer, scene) {
  const maker = new THREE.PMREMGenerator(renderer);
  const taken = [];
  return {
    // Возвращает отражения уровня level. Он уже должен стоять на сцене
    get(level) {
      taken[level] ??= maker.fromScene(scene, 0.02, 0.3, 300, { size: 128, position: EYE }).texture;
      return taken[level];
    },
  };
}

// Для книжки: студия с большими светлыми лампами
export function createStudio(renderer) {
  const room = new THREE.Scene();
  const panel = (color, power, w, h, x, y, z) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    mesh.position.set(x, y, z);
    mesh.lookAt(0, 0, 0);
    room.add(mesh);
  };
  room.background = new THREE.Color('#5b616b');
  panel('#fff4e2', 7, 6, 3, 0, 7, 3);
  panel('#dfe8ff', 5, 3, 6, 7, 2, 2);
  panel('#dfe8ff', 4, 3, 6, -7, 2, -3);
  panel('#20242c', 1, 20, 20, 0, -5, 0);
  return new THREE.PMREMGenerator(renderer).fromScene(room, 0.03).texture;
}
