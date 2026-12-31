// Эффекты: искры, следы от пуль, трассеры и свет от вспышки.
// Все предметы создаются один раз и потом используются по кругу.
import * as THREE from 'three';
import { createGlows } from './glow.js';

const SPARKS = 240;
const MARKS = 50; // новый след сверх этого числа заменяет самый старый
const TRACERS = 8;
const SPARK_GRAVITY = 14;
// Цвет, толщина и сколько секунд виден
const TRACER_KINDS = {
  bullet: { color: '#ffdf9a', width: 1, time: 0.05 },
  laser: { color: '#ff4a2a', width: 2.5, time: 0.05 },
  sword: { color: '#ffb52e', width: 14, time: 0.3 },
};
const FLASH_TIME = 0.05;
const FLASH_POWER = 30;
const FLASH = { color: '#ffb060', power: 26, radius: 9, time: 0.07 };    // выстрел
const BLAST = { color: '#ff8a3a', power: 150, radius: 16, time: 0.45 }; // взрыв

const FORWARD = new THREE.Vector3(0, 0, 1);

export function createEffects(scene) {
  const dummy = new THREE.Object3D();
  const heading = new THREE.Vector3();
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);

  function pool(geometry, material, count) {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.frustumCulled = false;
    for (let i = 0; i < count; i++) mesh.setMatrixAt(i, hidden);
    scene.add(mesh);
    return mesh;
  }

  const sparkMesh = pool(
    new THREE.BoxGeometry(0.02, 0.02, 0.1),
    new THREE.MeshBasicMaterial({ color: '#ffc45e', toneMapped: false }),
    SPARKS,
  );
  const sparks = Array.from({ length: SPARKS }, () => ({
    life: 0, fullLife: 1, position: new THREE.Vector3(), velocity: new THREE.Vector3(),
  }));

  const markMesh = pool(
    new THREE.CircleGeometry(0.045, 10),
    new THREE.MeshBasicMaterial({
      color: '#1b1a17', transparent: true, opacity: 0.8, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    }),
    MARKS,
  );

  const tracers = Array.from({ length: TRACERS }, () => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.014, 0.014, 1),
      new THREE.MeshBasicMaterial({
        color: '#ffdf9a', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      }),
    );
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, life: 0, time: 1 };
  });

  // Лампа есть на сцене всегда: если добавлять её на лету, игра подтормаживает
  const flashLight = new THREE.PointLight('#ffc070', 0, 9);
  scene.add(flashLight);

  const glows = createGlows();
  let flashLife = 0;
  let nextSpark = 0;
  let nextMark = 0;
  let nextTracer = 0;

  return {
    sparks(point, normal, count = 9) {
      for (let i = 0; i < count; i++) {
        const spark = sparks[nextSpark];
        nextSpark = (nextSpark + 1) % SPARKS;
        spark.life = spark.fullLife = 0.2 + Math.random() * 0.3;
        spark.position.copy(point);
        spark.velocity.randomDirection().multiplyScalar(1 + Math.random() * 2.5)
          .addScaledVector(normal, 2 + Math.random() * 2);
      }
    },

    mark(point, normal) {
      dummy.position.copy(point).addScaledVector(normal, 0.004);
      dummy.quaternion.setFromUnitVectors(FORWARD, normal);
      dummy.scale.setScalar(0.8 + Math.random() * 0.5);
      dummy.updateMatrix();
      markMesh.setMatrixAt(nextMark, dummy.matrix);
      markMesh.instanceMatrix.needsUpdate = true;
      nextMark = (nextMark + 1) % MARKS;
    },

    // Убирает следы с предмета, которого больше нет. box — его границы
    eraseMarks(box) {
      for (let i = 0; i < MARKS; i++) {
        markMesh.getMatrixAt(i, dummy.matrix);
        heading.setFromMatrixPosition(dummy.matrix);
        if (box.distanceToPoint(heading) < 0.02) markMesh.setMatrixAt(i, hidden);
      }
      markMesh.instanceMatrix.needsUpdate = true;
    },

    // kind — ключ из TRACER_KINDS
    tracer(from, to, kind = 'bullet') {
      const { color, width, time } = TRACER_KINDS[kind];
      const tracer = tracers[nextTracer];
      nextTracer = (nextTracer + 1) % TRACERS;
      tracer.life = tracer.time = time;
      tracer.mesh.visible = true;
      tracer.mesh.position.lerpVectors(from, to, 0.5);
      tracer.mesh.lookAt(to);
      tracer.mesh.scale.set(width, width, from.distanceTo(to));
      tracer.mesh.material.color.set(color);
      tracer.mesh.material.opacity = 0.6;
    },

    // Огонь на один кадр и список самых заметных огней: см. glow.js
    glow: glows.add,
    chooseGlows: glows.choose,

    flash(position, isBlast = false) {
      const { color, power, radius, time } = isBlast ? BLAST : FLASH;
      glows.flash(position, color, power, radius, time);
      flashLight.position.copy(position);
      flashLight.intensity = FLASH_POWER;
      flashLife = FLASH_TIME;
    },

    update(dt) {
      glows.update(dt);
      sparks.forEach((spark, i) => {
        if (spark.life <= 0) return;
        spark.life -= dt;
        if (spark.life <= 0) {
          sparkMesh.setMatrixAt(i, hidden);
          return;
        }
        spark.position.addScaledVector(spark.velocity, dt);
        spark.position.y = Math.max(0.02, spark.position.y - SPARK_GRAVITY * dt * dt / 2);
        spark.velocity.y -= SPARK_GRAVITY * dt;
        dummy.position.copy(spark.position);
        dummy.quaternion.setFromUnitVectors(FORWARD, heading.copy(spark.velocity).normalize());
        dummy.scale.setScalar(spark.life / spark.fullLife);
        dummy.updateMatrix();
        sparkMesh.setMatrixAt(i, dummy.matrix);
      });
      sparkMesh.instanceMatrix.needsUpdate = true;

      for (const tracer of tracers) {
        if (!tracer.mesh.visible) continue;
        tracer.life -= dt;
        tracer.mesh.visible = tracer.life > 0;
        tracer.mesh.material.opacity = 0.6 * Math.max(0, tracer.life / tracer.time);
      }

      flashLife = Math.max(0, flashLife - dt);
      flashLight.intensity = FLASH_POWER * flashLife / FLASH_TIME;
    },

    reset() {
      glows.reset();
      sparks.forEach((spark, i) => {
        spark.life = 0;
        sparkMesh.setMatrixAt(i, hidden);
      });
      for (let i = 0; i < MARKS; i++) markMesh.setMatrixAt(i, hidden);
      markMesh.instanceMatrix.needsUpdate = true;
      for (const tracer of tracers) tracer.mesh.visible = false;
      flashLife = 0;
    },
  };
}
