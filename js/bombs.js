// Бомбы и гранаты: летят по дуге и взрываются. Кому и сколько досталось, решает тот, кто бросил.
import * as THREE from 'three';

export const BOMB_GRAVITY = 14; // м/с²
const LIFE = 6;
const BLAST_TIME = 0.35;

export function createBombs({ scene, arena, effects, sound, player }) {
  const ball = new THREE.IcosahedronGeometry(0.2, 1);
  const shell = new THREE.MeshLambertMaterial({ color: '#23262d' });
  const markGeometry = new THREE.RingGeometry(0.86, 1, 40).rotateX(-Math.PI / 2);
  const markMaterial = new THREE.MeshBasicMaterial({
    color: '#ff3518', transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  });
  const blastGeometry = new THREE.SphereGeometry(1, 20, 14);
  const ray = new THREE.Ray();
  const hit = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  let bombs = [];
  let blasts = [];

  function remove(bomb) {
    scene.remove(bomb.mesh);
    if (bomb.mark) scene.remove(bomb.mark);
  }

  function explode(bomb) {
    remove(bomb);
    blast(bomb.mesh.position, bomb.radius);
    bomb.onExplode(bomb.mesh.position);
  }

  // Только картинка и звук взрыва
  function blast(position, radius) {
    const mesh = new THREE.Mesh(blastGeometry, new THREE.MeshBasicMaterial({
      color: '#ff9a3a', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    }));
    mesh.position.copy(position);
    scene.add(mesh);
    blasts.push({ mesh, radius, life: BLAST_TIME });
    effects.sparks(position, up, 40);
    effects.flash(position, true);
    sound.explosion(position);
  }

  // Долетит ли бомба за этот шаг до препятствия или пола. Точку касания кладёт в hit
  function touchesWorld(position, step, length) {
    ray.origin.copy(position);
    ray.direction.copy(step).divideScalar(length);
    let nearest = Infinity;
    if (step.y < 0) nearest = Math.max(0, position.y - 0.12) / -ray.direction.y;
    for (const box of arena.colliders) {
      if (ray.intersectBox(box, hit)) nearest = Math.min(nearest, hit.distanceTo(position));
    }
    if (nearest > length) return false;
    ray.at(Math.max(0, nearest - 0.05), hit);
    return true;
  }

  return {
    blast,

    // target — где показать круг на земле, touches(точка) — задела ли бомба цель на лету
    throwBomb({ from, velocity, radius, color, target, touches, onExplode }) {
      const mesh = new THREE.Mesh(ball, shell);
      const glow = new THREE.Mesh(ball, new THREE.MeshBasicMaterial({ color, toneMapped: false }));
      glow.scale.set(1.1, 0.4, 1.1);
      mesh.add(glow);
      mesh.position.copy(from);
      scene.add(mesh);
      let mark = null;
      if (target) {
        mark = new THREE.Mesh(markGeometry, markMaterial);
        mark.position.set(target.x, 0.05, target.z);
        mark.scale.setScalar(radius);
        scene.add(mark);
      }
      bombs.push({ mesh, mark, velocity: velocity.clone(), radius, touches, onExplode, life: LIFE });
    },

    update(dt) {
      markMaterial.opacity = 0.5 + Math.sin(performance.now() / 60) * 0.3;
      const step = new THREE.Vector3();
      const exploded = [];
      for (const bomb of bombs) {
        const { mesh, velocity } = bomb;
        effects.glow(mesh.position, mesh.children[0].material.color, 6, 5);
        step.copy(velocity).multiplyScalar(dt);
        step.y -= BOMB_GRAVITY * dt * dt / 2;
        velocity.y -= BOMB_GRAVITY * dt;
        bomb.life -= dt;
        // Быстрая граната за кадр пролетает полметра, поэтому цель проверяем и на середине пути
        const length = step.length();
        const touched = length > 0 && touchesWorld(mesh.position, step, length);
        if (touched) mesh.position.copy(hit);
        else mesh.position.addScaledVector(step, 0.5);
        let isDone = touched || bomb.life <= 0 || bomb.touches(mesh.position);
        if (!isDone) {
          mesh.position.addScaledVector(step, 0.5);
          isDone = bomb.touches(mesh.position);
        }
        mesh.rotation.x += 9 * dt;
        mesh.rotation.z += 6 * dt;
        if (isDone) exploded.push(bomb);
      }
      bombs = bombs.filter((bomb) => !exploded.includes(bomb));
      exploded.forEach(explode);

      blasts = blasts.filter((blast) => {
        blast.life -= dt;
        if (blast.life <= 0) {
          scene.remove(blast.mesh);
          return false;
        }
        const progress = 1 - blast.life / BLAST_TIME;
        blast.mesh.scale.setScalar(blast.radius * (0.3 + 0.7 * Math.sqrt(progress)));
        blast.mesh.material.opacity = 0.7 * (1 - progress);
        return true;
      });
    },

    reset() {
      bombs.forEach(remove);
      for (const { mesh } of blasts) scene.remove(mesh);
      bombs = [];
      blasts = [];
    },
  };
}
