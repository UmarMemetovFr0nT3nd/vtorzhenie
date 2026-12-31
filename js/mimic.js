// Обманка: притворяется предметом, потом превращается в робота, бежит на игрока и взрывается.
import * as THREE from 'three';
import { buildSkull, createEyeMaterial, createTools, markHead, pivot, stretch } from './models.js';

const REVEAL_DISTANCE = 8;   // игрок подошёл так близко — пора нападать
const REVEAL_TIME = 7;       // дольше не ждёт, плюс до 12 случайных секунд
const UNFOLD_TIME = 0.7;     // столько длится превращение
const FUSE_DISTANCE = 1.9;
const FUSE_TIME = 0.45;      // мигает перед взрывом: ещё можно отбежать
export const MIMIC_BLAST = 3.2;

// hooks — то, что умеют все роботы. remove убирает предмет с арены, explode взрывает робота
export function createMimics({ scene, arena, group, player, sound, remove, explode, approach, search }) {
  const distanceTo = ({ x, z }) => Math.hypot(player.position.x - x, player.position.z - z);

  // Предмет, в который можно превратиться: стоит на полу, сверху ничего нет, игрок не рядом
  function findItem(robots) {
    const items = arena.breakables.filter((item) => (
      item.bounds.min.y < 0.01 && distanceTo(item) > REVEAL_DISTANCE + 1
      && robots.every((robot) => robot.disguise?.item !== item && robot.cargo?.item !== item)
      && arena.breakables.every(({ bounds }) => bounds.min.y < 0.01 || !bounds.intersectsBox(item.bounds))
    ));
    return items[Math.floor(Math.random() * items.length)];
  }

  function setShot(item, onShot) {
    item.object.traverse((object) => {
      if (!object.isMesh) return;
      if (onShot) object.userData.onShot = onShot;
      else delete object.userData.onShot;
    });
  }

  function hide(robot, item) {
    robot.disguise = { item, timer: REVEAL_TIME + Math.random() * 12 };
    robot.isHidden = true;
    robot.unfold = 0;
    group.remove(robot.root);
    setShot(item, () => reveal(robot)); // от выстрела он выдаёт себя сразу
  }

  function reveal(robot) {
    if (!robot.disguise) return;
    const { item } = robot.disguise;
    setShot(item, null);
    robot.disguise = null;
    robot.isHidden = false;
    group.add(robot.root);
    for (const plate of robot.plates) plate.material = item.material;
    if (arena.breakables.includes(item)) {
      // Копия предмета сжимается, пока из неё поднимается робот
      robot.shell = item.object.clone();
      robot.shellSize = robot.shell.scale.clone();
      robot.shell.position.copy(item.base);
      scene.add(robot.shell);
      remove(item);
    }
    sound.mimicReveal(robot.position);
  }

  return {
    findItem,
    hide,

    // Убирает всё, что робот оставил на арене
    clear(robot) {
      if (robot.disguise) setShot(robot.disguise.item, null);
      robot.shell?.removeFromParent();
    },

    update(robot, dt) {
      const distance = distanceTo(robot.position);
      if (robot.disguise) {
        robot.disguise.timer -= dt;
        const isGone = !arena.breakables.includes(robot.disguise.item);
        if (isGone || robot.disguise.timer <= 0 || distance < REVEAL_DISTANCE) reveal(robot);
        return;
      }
      if (robot.unfold < 1) {
        robot.unfold = Math.min(1, robot.unfold + dt / UNFOLD_TIME);
        if (!robot.shell) return;
        robot.shell.scale.copy(robot.shellSize).multiplyScalar(1 - robot.unfold * 0.95);
        if (robot.unfold === 1) robot.shell.removeFromParent();
        return;
      }
      if (robot.fuse > 0) {
        robot.fuse -= dt;
        if (robot.fuse <= 0) explode(robot);
      } else if (robot.sees && distance < FUSE_DISTANCE && player.position.y < 2.6) {
        robot.fuse = FUSE_TIME;
        sound.fuse();
      }
      if (robot.state === 'fight') approach(robot, 1);
      else search(robot);
    },
  };
}

export function animateMimic(robot, moved, dt) {
  robot.step += moved * 2.6;
  robot.time += dt;
  const swing = Math.sin(robot.step) * 0.8 * robot.stride;
  robot.legs[0].rotation.x = swing;
  robot.legs[1].rotation.x = -swing;
  robot.arms[0].rotation.x = -0.5 - swing;
  robot.arms[1].rotation.x = -0.5 + swing;
  robot.body.scale.setScalar(0.15 + robot.unfold * 0.85);
  robot.body.rotation.y = (1 - robot.unfold) * 9;
  robot.body.rotation.x = 0.22 * robot.stride - robot.jolt * 0.2;
  // Бомба мигает, а перед взрывом — очень часто
  const isLit = Math.sin(robot.time * (robot.fuse > 0 ? 60 : 11)) > 0;
  robot.bombMaterial.color.set(isLit ? '#ff2a1a' : '#5a1512');
  robot.bomb.scale.setScalar(robot.fuse > 0 ? 1.35 : 1);
}

// Худой робот с бомбой в груди. На нём висят куски предмета, которым он притворялся
export function buildMimic(parts) {
  const { black, steel, silver, copper } = parts;
  const { oval, shell, limb, horn, tube, cable, rod } = createTools();
  const eyeMaterial = createEyeMaterial();
  const bombMaterial = new THREE.MeshBasicMaterial({ color: '#ff2a1a', toneMapped: false });
  const root = new THREE.Group();
  const body = pivot(0, 0, 0, root);
  const plates = [];
  const plate = (...args) => plates.push(shell(...args));

  oval(0.34, 0.2, 0.26, 0, 0.6, 0, black, body);
  for (let i = 0; i < 3; i++) oval(0.15, 0.05, 0.15, 0, 0.68 + i * 0.045, -0.06, steel, body);
  oval(0.5, 0.5, 0.26, 0, 0.93, -0.13, black, body);
  const bomb = pivot(0, 0.92, 0.1, body);
  const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.19, 3), bombMaterial);
  bomb.add(ball);
  // Рёбра обхватывают бомбу, как клетка
  for (const side of [-1, 1]) for (let i = 0; i < 4; i++) {
    const y = 1.1 - i * 0.11;
    horn([[side * 0.12, y + 0.03, -0.18], [side * 0.27, y, 0], [side * 0.2, y - 0.02, 0.22], [side * 0.05, y - 0.03, 0.31]], 0.03, steel, body, 0.35);
  }
  for (const side of [-1, 1]) {
    rod([side * 0.04, 1.16, 0.06], [side * 0.36, 1.12, -0.02], 0.026, steel, body);        // ключицы
    rod([side * 0.06, 0.62, 0.08], [side * 0.14, 0.78, 0.04], 0.02, copper, body);
  }
  plate(0.62, 0.62, 0.1, 0.12, 0, 0.98, -0.26, steel, body, 0.1, Math.PI);

  const head = pivot(0, 1.2, 0, body);
  buildSkull(parts, head, eyeMaterial, 0.215, 0.22, 0.03);
  plate(0.21, 0.23, 0.04, 0.07, 0, 0.35, -0.02, steel, head, -Math.PI / 2);
  markHead(head);

  const legs = [];
  const arms = [];
  for (const side of [-1, 1]) {
    const leg = pivot(side * 0.15, 0.58, 0, body);
    oval(0.17, 0.17, 0.18, 0, 0, 0, black, leg);
    limb(0.26, 0.065, 0.08, 0.05, 0, -0.14, 0.03, steel, leg, -0.3);
    oval(0.11, 0.12, 0.12, 0, -0.28, 0.07, steel, leg);
    limb(0.24, 0.05, 0.06, 0.035, 0, -0.41, 0.03, black, leg, 0.3);
    cable([[side * 0.02, 0.02, -0.1], [side * 0.06, -0.2, -0.1], [0, -0.4, -0.05]], 0.015, black, leg);
    for (const x of [-0.04, 0, 0.04]) horn([[x, -0.52, 0], [x * 1.6, -0.51, 0.1], [x * 2, -0.57, 0.2]], 0.032, steel, leg); // когти
    plate(0.2, 0.28, 0.06, 0.05, 0, -0.13, 0.12, steel, leg, -0.3);
    stretch(leg, [0.85, 1.4, 0.9]);
    legs.push(leg);
    const arm = pivot(side * 0.33, 1.1, -0.05, body);
    oval(0.17, 0.17, 0.17, side * 0.02, 0, 0, steel, arm);
    limb(0.28, 0.05, 0.065, 0.045, side * 0.03, -0.17, 0, black, arm);
    limb(0.26, 0.05, 0.06, 0.035, side * 0.03, -0.4, 0.09, steel, arm, -0.7);
    plate(0.28, 0.32, 0.06, 0.07, side * 0.1, -0.06, 0, steel, arm, 0, side * Math.PI / 2);
    for (const x of [-0.05, 0, 0.05]) horn([[side * 0.03 + x * 0.6, -0.46, 0.17], [side * 0.03 + x * 1.6, -0.53, 0.29], [side * 0.03 + x, -0.66, 0.34]], 0.028, silver, arm); // когти
    stretch(arm, [0.85, 1.25, 0.95]);
    arms.push(arm);
  }
  stretch(body, [0.82, 1.18, 0.88], [head, bomb, ...legs, ...arms], 0.115);
  return {
    root, body, bomb, bombMaterial, plates, legs, arms, eyeMaterial, guns: [], muzzles: [],
    time: Math.random() * 5, unfold: 1, fuse: 0, disguise: null, shell: null,
  };
}
