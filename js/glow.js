// Огни: заряды, вспышки и вывески. Настоящих ламп в сцене мало, потому что каждая замедляет все материалы.
// Эти огни складываются в список, а светить их заставляет picture.js, когда кадр уже нарисован.
import * as THREE from 'three';

export const MAX_GLOWS = 16; // столько светит одновременно: остальные слабее или дальше

export function createGlows() {
  const pool = [];       // записи используются повторно, чтобы не мусорить в памяти каждый кадр
  let used = 0;
  let flashes = [];
  const chosen = [];

  function add(position, color, power, radius) {
    const glow = pool[used] ??= { position: new THREE.Vector3(), color: new THREE.Color() };
    used++;
    glow.position.copy(position);
    glow.color.set(color);
    glow.power = power;
    glow.radius = radius;
  }

  return {
    // Светит один кадр. radius — докуда достаёт, метры
    add,

    // Вспышка гаснет за time секунд
    flash(position, color, power, radius, time) {
      flashes.push({ position: position.clone(), color, power, radius, time, life: time });
    },

    // Вызывать в начале кадра, до всех add
    update(dt) {
      used = 0;
      flashes = flashes.filter((flash) => (flash.life -= dt) > 0);
      for (const { position, color, power, radius, time, life } of flashes) add(position, color, power * life / time, radius);
    },

    reset() {
      used = 0;
      flashes = [];
    },

    // Самые заметные огни для камеры в точке eye. fixed — огни самой арены
    choose(eye, fixed) {
      chosen.length = 0;
      for (const glow of fixed) chosen.push(glow);
      for (let i = 0; i < used; i++) chosen.push(pool[i]);
      for (const glow of chosen) glow.weight = glow.power * glow.radius / (4 + eye.distanceTo(glow.position));
      chosen.sort((a, b) => b.weight - a.weight);
      chosen.length = Math.min(chosen.length, MAX_GLOWS);
      return chosen;
    },
  };
}

// Огонь, который стоит на арене всегда
export function fixedGlow(x, y, z, color, power, radius) {
  return { position: new THREE.Vector3(x, y, z), color: new THREE.Color(color), power, radius };
}

// Конус света под лампой, остриём вверх в точке (x, y, z)
export function lightCone(x, y, z, color, bottom, power, top = 0.15) {
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(top, bottom, y, 32, 1, true).translate(0, -y / 2, 0),
    new THREE.ShaderMaterial({
      uniforms: { color: { value: new THREE.Color(color) }, power: { value: power }, height: { value: y } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vView;
        varying float vDown;
        uniform float height;
        void main() {
          vec4 place = modelViewMatrix * vec4(position, 1.0);
          vNormal = normalMatrix * normal;
          vView = -place.xyz;
          vDown = -position.y / height;
          gl_Position = projectionMatrix * place;
        }`,
      fragmentShader: `
        uniform vec3 color;
        uniform float power;
        varying vec3 vNormal;
        varying vec3 vView;
        varying float vDown;
        void main() {
          // К краю конуса свет сходит на нет, поэтому самой поверхности не видно
          float soft = pow(abs(dot(normalize(vNormal), normalize(vView))), 2.5);
          float near = smoothstep(0.3, 2.5, length(vView));
          gl_FragColor = vec4(color * soft * near * power * pow(1.0 - vDown, 1.6), 1.0);
        }`,
    }),
  );
  mesh.position.set(x, y, z);
  return mesh;
}
