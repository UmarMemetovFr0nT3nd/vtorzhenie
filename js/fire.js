// Огонь, дым и искры пожара. Движение считает видеокарта, поэтому сотни языков пламени почти ничего не стоят.
import * as THREE from 'three';

const NOISE = `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float clouds(vec2 p) { return noise(p) * 0.6 + noise(p * 2.1) * 0.28 + noise(p * 4.3) * 0.12; }
`;

const PLANE_VERTEX = `
  attribute float phase;
  varying vec2 vUv;
  varying float vPhase;
  void main() {
    vUv = uv;
    vPhase = phase;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;

const FLAME_FRAGMENT = `
  uniform float time;
  varying vec2 vUv;
  varying float vPhase;
  ${NOISE}
  void main() {
    float t = time * 1.5 + vPhase * 10.0;
    vec2 p = vec2(vUv.x * 3.0 + vPhase * 7.0, vUv.y * 2.4 - t);
    float side = 1.0 - pow(abs(vUv.x * 2.0 - 1.0), 1.6);
    float heat = clouds(p) * 1.5 * side + (0.45 - vUv.y) * 1.1 * side;
    heat *= smoothstep(0.0, 0.06, vUv.y) * smoothstep(1.0, 0.7, vUv.y);
    float body = smoothstep(0.42, 0.95, heat);
    vec3 color = mix(vec3(0.9, 0.09, 0.01), vec3(1.0, 0.45, 0.05), smoothstep(0.1, 0.5, body));
    color = mix(color, vec3(1.0, 0.85, 0.4), smoothstep(0.55, 1.0, body));
    gl_FragColor = vec4(color * body * 1.6, body);
    #include <colorspace_fragment>
  }
`;

const SMOKE_FRAGMENT = `
  uniform float time;
  varying vec2 vUv;
  varying float vPhase;
  ${NOISE}
  void main() {
    float t = time * 0.22 + vPhase * 10.0;
    float shape = 1.0 - abs(vUv.x * 2.0 - 1.0) / (0.35 + vUv.y * 0.65);
    float density = clouds(vec2(vUv.x * 3.0, vUv.y * 4.0 - t)) * clamp(shape, 0.0, 1.0) * 1.8;
    density *= smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.45, vUv.y);
    vec3 color = mix(vec3(0.32, 0.12, 0.05), vec3(0.035, 0.035, 0.05), smoothstep(0.0, 0.4, vUv.y));
    gl_FragColor = vec4(color, clamp(density, 0.0, 0.75));
    #include <colorspace_fragment>
  }
`;

// Элементы списков: { x, y, z, turn, w, h }, y — низ, turn — поворот вокруг вертикали
export function createFire({ flames, smokes, emberArea }) {
  const group = new THREE.Group();
  const time = { value: 0 };

  function planes(items, fragmentShader, blending) {
    const geometry = new THREE.PlaneGeometry(1, 1);
    geometry.translate(0, 0.5, 0);
    const phases = Float32Array.from(items, (_, i) => (i * 0.618) % 1);
    geometry.setAttribute('phase', new THREE.InstancedBufferAttribute(phases, 1));
    const mesh = new THREE.InstancedMesh(geometry, new THREE.ShaderMaterial({
      uniforms: { time }, vertexShader: PLANE_VERTEX, fragmentShader,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending,
    }), items.length);
    const dummy = new THREE.Object3D();
    items.forEach(({ x, y, z, turn = 0, w, h }, i) => {
      dummy.position.set(x, y, z);
      dummy.rotation.y = turn;
      dummy.scale.set(w, h, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  }

  planes(smokes, SMOKE_FRAGMENT, THREE.NormalBlending).renderOrder = 1;
  planes(flames, FLAME_FRAGMENT, THREE.AdditiveBlending).renderOrder = 2;
  group.add(createEmbers(emberArea, time));

  return { group, update(dt) { time.value += dt; } };
}

// Тлеющие искры летят над улицей
function createEmbers(area, time) {
  const count = 220;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * area * 2;
    positions[i * 3 + 1] = Math.random();
    positions[i * 3 + 2] = (Math.random() - 0.5) * area * 2;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
    uniforms: { time },
    vertexShader: `
      uniform float time;
      varying float vGlow;
      void main() {
        float seed = position.y;
        float rise = fract(seed + time * (0.03 + seed * 0.04));
        vec3 p = vec3(position.x + sin(time * 0.7 + seed * 40.0) * 1.5, rise * 16.0, position.z + cos(time * 0.5 + seed * 25.0) * 1.5);
        vGlow = (1.0 - rise) * (0.6 + 0.4 * sin(time * 9.0 + seed * 90.0));
        vec4 view = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp(60.0 / -view.z, 1.5, 7.0);
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: `
      varying float vGlow;
      void main() {
        float dot = 1.0 - smoothstep(0.1, 0.5, length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(vec3(1.0, 0.42, 0.08) * dot * vGlow, 1.0);
        #include <colorspace_fragment>
      }
    `,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  points.frustumCulled = false;
  return points;
}
