// Энергетический щит меча: купол из сот, который стоит на полу вокруг игрока и выгибается вперёд. Пока держишь правую кнопку, заряды роботов отскакивают
// туда, куда смотрит игрок, а луч командира упирается в щит и отражается.
// Энергия тратится, пока щит поднят, и с каждым отбитым зарядом, а потом копится сама.
import * as THREE from 'three';

const ENERGY = 100;
const COST = 12;            // в секунду
const BOLT_COST = 2;        // за каждый отбитый заряд
const REFILL = 22;          // в секунду
const REFILL_DELAY = 0.7;

const RADIUS = 1.35;        // купола, метры
const SPREAD = 1.95;        // радианы от передней точки купола до края: край позади игрока
const AHEAD = 0.85;         // середина купола впереди глаз
const BELOW = 0.5;          // и ниже их
const PITCH_SHARE = 0.6;    // насколько купол наклоняется вслед за взглядом вверх и вниз
const RIPPLES = 3;          // столько ударов видно одновременно

// viewScene — сцена оружия: щит рисуется поверх мира и не проваливается в стены
export function createShield({ viewScene, camera, player, robots, targets, effects, sound }) {
  const direction = new THREE.Vector3();
  const aim = new THREE.Vector3();
  const place = new THREE.Vector3();
  const raycaster = new THREE.Raycaster();
  const turn = new THREE.Quaternion();
  const look = new THREE.Euler(0, 0, 0, 'YXZ');
  const heading = new THREE.Euler(0, 0, 0, 'YXZ');
  const middle = new THREE.Vector3(); // середина купола в мире

  const shared = {
    time: { value: 0 },
    open: { value: 0 },
    shine: { value: 0 },
    eye: { value: 0 },                          // высота глаз над полом
    toWorld: { value: new THREE.Matrix3() },    // поворот камеры
    // xyz — куда ударило, w — сколько секунд назад
    hits: { value: Array.from({ length: RIPPLES }, () => new THREE.Vector4(0, 0, -1, 9)) },
  };
  // Передняя точка купола смотрит вперёд, вдоль -z
  const cap = new THREE.SphereGeometry(RADIUS, 64, 32, 0, Math.PI * 2, 0, SPREAD).rotateX(-Math.PI / 2);
  const group = new THREE.Group();
  // Два слоя на расстоянии друг от друга: при повороте они сдвигаются, и щит выглядит толстым
  for (const [size, power, cells] of [[1, 1, 6], [0.93, 0.3, 9]]) {
    const mesh = new THREE.Mesh(cap, createMaterial(shared, power, cells));
    mesh.scale.setScalar(size);
    group.add(mesh);
  }
  group.visible = false;
  viewScene.add(group);

  let energy = ENERGY;
  let refillDelay = 0;
  let isOn = false;
  let isSpent = false;   // энергия кончилась: сначала отпусти кнопку
  let size = 0;          // от 0 до 1, пока щит раскрывается
  let shine = 0;         // вспышка от отбитого заряда
  let nextHit = 0;

  // Волна по сотам расходится от места удара
  function ripple(point) {
    place.copy(point).sub(middle).applyQuaternion(turn.setFromEuler(heading).invert()).normalize();
    shared.hits.value[nextHit].set(place.x, place.y, place.z, 0);
    nextHit = (nextHit + 1) % RIPPLES;
  }

  function deflect(dt) {
    camera.updateMatrixWorld();
    camera.getWorldDirection(direction);
    raycaster.set(camera.position, direction);
    const [hit] = raycaster.intersectObjects(targets, true);
    aim.copy(hit && hit.distance > 2 ? hit.point : direction.clone().multiplyScalar(40).add(camera.position));
    const points = robots.deflectBolts(camera.position, direction, aim, dt);
    for (const point of points) {
      effects.sparks(point, direction, 6);
      ripple(point);
    }
    if (points.length === 0) return;
    energy -= BOLT_COST * points.length;
    shine = 1;
    sound.shieldHit();
  }

  // Купол стоит в мире, а рисуется в сцене оружия, где камера неподвижна: переводим его туда
  function follow(dt) {
    look.setFromQuaternion(camera.quaternion);
    const lag = Math.atan2(Math.sin(look.y - heading.y), Math.cos(look.y - heading.y));
    heading.y = look.y - lag * Math.exp(-22 * dt); // поворачивается с небольшим опозданием
    heading.x = look.x * PITCH_SHARE;
    middle.set(-Math.sin(heading.y) * AHEAD, -BELOW, -Math.cos(heading.y) * AHEAD).add(camera.position);
    const toCamera = camera.quaternion.clone().invert();
    group.position.copy(middle).sub(camera.position).applyQuaternion(toCamera);
    group.quaternion.setFromEuler(heading).premultiply(toCamera);
    shared.eye.value = player.getEyeHeight();
    shared.toWorld.value.setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(camera.quaternion));
  }

  return {
    isOn: () => isOn,
    getState() {
      if (isOn) return `Щит ${Math.ceil(energy)}%`;
      return isSpent ? 'Щит заряжается' : '';
    },

    // wantsOn — держит ли игрок кнопку с мечом в руках
    update(dt, wantsOn) {
      if (!wantsOn) isSpent = false;
      const wasOn = isOn;
      isOn = wantsOn && !isSpent;
      if (isOn) {
        if (!wasOn) sound.shieldUp();
        energy -= COST * dt;
        refillDelay = REFILL_DELAY;
        deflect(dt);
        if (energy <= 0) {
          energy = 0;
          isOn = false;
          isSpent = true;
          sound.empty();
        }
      } else {
        refillDelay -= dt;
        if (refillDelay <= 0) energy = Math.min(ENERGY, energy + REFILL * dt);
      }
      size += ((isOn ? 1 : 0) - size) * (1 - Math.exp(-12 * dt));
      shine *= Math.exp(-7 * dt);
      follow(dt);
      group.visible = size > 0.03;
      group.scale.setScalar(0.8 + size * 0.2 + shine * 0.01);
      shared.time.value += dt;
      shared.open.value = size;
      shared.shine.value = shine;
      for (const hit of shared.hits.value) hit.w += dt;
    },

    reset() {
      energy = ENERGY;
      refillDelay = size = shine = 0;
      isOn = isSpent = group.visible = false;
    },
  };
}

// Соты на куполе. Края и рёбра сот светятся сильнее, а блик показывает кривизну
function createMaterial(shared, power, cells) {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, power: { value: power }, cells: { value: cells } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec3 vPlace;
      varying vec3 vNormal;
      varying vec3 vView;
      varying float vHeight;
      uniform mat3 toWorld;
      uniform float eye;
      void main() {
        vec4 place = modelViewMatrix * vec4(position, 1.0);
        vPlace = normalize(position);
        vNormal = normalMatrix * normal;
        vView = -place.xyz;
        vHeight = (toWorld * place.xyz).y + eye;
        gl_Position = projectionMatrix * place;
      }`,
    fragmentShader: `
      uniform float time;
      uniform float open;
      uniform float shine;
      uniform float power;
      uniform float cells;
      uniform vec4 hits[${RIPPLES}];
      varying vec3 vPlace;
      varying vec3 vNormal;
      varying vec3 vView;
      varying float vHeight; // над полом

      // xy — место внутри соты, zw — её номер
      vec4 findCell(vec2 p) {
        const vec2 s = vec2(1.0, 1.7320508);
        vec4 id = floor(vec4(p, p - vec2(0.5, 1.0)) / s.xyxy) + 0.5;
        vec4 q = vec4(p - id.xy * s, p - (id.zw + 0.5) * s);
        return dot(q.xy, q.xy) < dot(q.zw, q.zw) ? vec4(q.xy, id.xy) : vec4(q.zw, id.zw + 0.5);
      }

      void main() {
        vec3 place = normalize(vPlace);
        float angle = acos(clamp(-place.z, -1.0, 1.0));
        float away = angle / ${SPREAD.toFixed(2)};       // 0 — верхушка, 1 — край
        if (away > open * 1.02 || vHeight < 0.0) discard;
        vec4 cell = findCell(place.xy / max(length(place.xy), 0.0001) * angle * cells);
        vec2 q = abs(cell.xy);
        float edge = 0.5 - max(dot(q, vec2(0.5, 0.8660254)), q.x);
        float line = smoothstep(0.07, 0.015, edge);
        float bevel = smoothstep(0.2, 0.0, edge) * (0.5 + 0.5 * dot(normalize(cell.xy + 0.0001), vec2(-0.6, 0.8)));

        vec3 normal = normalize(vNormal);
        vec3 view = normalize(vView);
        float facing = abs(dot(normal, view));
        float glass = pow(1.0 - facing, 2.2);
        float gloss = pow(max(dot(reflect(-normalize(vec3(-0.5, 0.75, 0.6)), -normal * sign(dot(-normal, view))), view), 0.0), 26.0);
        float blink = 0.5 + 0.5 * sin(time * 2.2 + fract(sin(dot(cell.zw, vec2(12.9, 78.2))) * 43758.5) * 6.28);

        float light = 0.012 + glass * 0.42 + line * (0.07 + glass * 0.75) + bevel * (0.03 + glass * 0.2) + blink * 0.012 + gloss * 0.3;
        light += exp(-vHeight * 22.0) * 0.7;  // светящаяся линия там, где купол стоит на полу
        light += smoothstep(0.12, 0.0, open - away) * (1.0 - open) * 2.0;
        float white = gloss * 0.7;
        for (int i = 0; i < ${RIPPLES}; i++) {
          float far = acos(clamp(dot(place, hits[i].xyz), -1.0, 1.0));
          float ring = exp(-pow((far - hits[i].w * 2.2) * 10.0, 2.0)) * exp(-hits[i].w * 4.0);
          light += ring * (0.45 + line);
          white += ring * 0.8;
        }
        light += shine * (0.02 + line * 0.12);
        vec3 color = mix(vec3(0.16, 0.55, 1.0), vec3(0.55, 0.9, 1.0), clamp(line * 0.6 + glass, 0.0, 1.0));
        gl_FragColor = vec4(mix(color, vec3(1.0), clamp(white, 0.0, 1.0)) * light * power, 1.0);
      }`,
  });
}
