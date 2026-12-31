// Гравитационная пушка. Пока держишь кнопку, поле перед игроком останавливает заряды, а луч держит робота в воздухе.
// Отпустишь — всё пойманное летит туда, куда смотришь. Заряд тратится, пока пушка работает, и потом копится сам.
import * as THREE from 'three';

export const GRAVITY_CHARGE = 100;
const FIELD_COST = 16;      // заряда в секунду, пока открыто поле
const HOLD_COST = 24;       // и пока в луче робот
const THROW_COST = 12;
const REFILL = 16;
const REFILL_DELAY = 0.7;
const HOLD_DISTANCE = 4.6;  // метры от глаз до пойманного робота
const REACH = 24;
const COLOR = '#b06bff';

export function createGravity({ scene, camera, robots, targets, effects, sound, onThrow }) {
  const direction = new THREE.Vector3();
  const aim = new THREE.Vector3();
  const start = new THREE.Vector3();
  const end = new THREE.Vector3();
  const raycaster = new THREE.Raycaster();
  raycaster.far = 120;

  const glow = (opacity) => new THREE.MeshBasicMaterial({
    color: COLOR, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending, toneMapped: false,
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.05, 1, 12, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5), glow(0.55));
  const field = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.05, 40), glow(0.3));
  beam.visible = field.visible = false;
  scene.add(beam, field);

  let charge = GRAVITY_CHARGE;
  let refillDelay = 0;
  let isOn = false;
  let isSpent = false;   // заряд кончился: сначала отпусти кнопку
  let isHeavy = false;   // целимся в того, кого не поднять
  let time = 0;
  let humTimer = 0;

  function look() {
    camera.updateMatrixWorld();
    camera.getWorldDirection(direction);
  }

  // Бросает всё пойманное туда, куда смотрит игрок
  function release() {
    isOn = false;
    beam.visible = field.visible = false;
    look();
    raycaster.set(camera.position, direction);
    const heldRoot = robots.getHeldRoot();
    const hit = raycaster.intersectObjects(targets, true).find(({ object }) => !isInside(object, heldRoot));
    aim.copy(hit ? hit.point : direction.clone().multiplyScalar(60).add(camera.position));
    const threwRobot = robots.throwHeld(aim);
    const threwBolts = robots.releaseBolts(aim) > 0;
    if (!threwRobot && !threwBolts) return;
    if (threwRobot) charge = Math.max(0, charge - THROW_COST);
    sound.gravityThrow();
    onThrow();
  }

  function isInside(object, root) {
    for (let node = object; node && root; node = node.parent) if (node === root) return true;
    return false;
  }

  function pull(dt, muzzle) {
    look();
    robots.freezeBolts(camera.position, direction);
    if (!robots.getHeldRoot()) {
      const result = robots.grab(camera.position, direction, REACH);
      isHeavy = result === 'heavy';
      if (result === 'grabbed') sound.gravityGrab();
    }
    const isHolding = robots.carry(camera.position, direction, HOLD_DISTANCE, dt, end);
    charge -= (isHolding ? HOLD_COST : FIELD_COST) * dt;
    refillDelay = REFILL_DELAY;

    humTimer -= dt;
    if (humTimer <= 0) {
      humTimer = 0.24;
      sound.gravityHum(isHolding);
    }
    field.visible = true;
    field.position.copy(camera.position).addScaledVector(direction, 2.2);
    field.quaternion.copy(camera.quaternion);
    field.scale.setScalar(1.25 + Math.sin(time * 14) * 0.05);
    beam.visible = isHolding;
    if (isHolding) {
      start.copy(muzzle);
      beam.position.copy(start);
      beam.lookAt(end);
      beam.scale.set(1 + Math.sin(time * 40) * 0.25, 1 + Math.cos(time * 37) * 0.25, start.distanceTo(end));
      if (Math.random() < dt * 14) effects.sparks(end, direction, 2);
    }
  }

  return {
    getCharge: () => charge,
    isOn: () => isOn,
    // Подсказка под названием оружия
    getState: () => (isSpent ? 'Заряжается' : isOn && isHeavy ? 'Слишком тяжёлый' : ''),

    // wantsOn — держит ли игрок кнопку с этой пушкой в руках
    update(dt, wantsOn, muzzle) {
      time += dt;
      if (!wantsOn) isSpent = false;
      if (wantsOn && !isSpent) {
        isOn = true;
        pull(dt, muzzle);
        if (charge <= 0) {
          charge = 0;
          isSpent = true;
          release();
        }
        return;
      }
      if (isOn) release();
      isHeavy = false;
      refillDelay -= dt;
      if (refillDelay <= 0) charge = Math.min(GRAVITY_CHARGE, charge + REFILL * dt);
    },

    reset() {
      charge = GRAVITY_CHARGE;
      refillDelay = humTimer = 0;
      isOn = isSpent = isHeavy = false;
      beam.visible = field.visible = false;
    },
  };
}
