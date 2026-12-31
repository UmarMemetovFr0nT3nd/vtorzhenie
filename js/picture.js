// Последняя обработка кадра: свечение ярких предметов, лучи света в воздухе, мягкие тени в углах
// и свет от зарядов и вспышек. Сцена рисуется в картинку, а отсюда она попадает на экран.
import * as THREE from 'three';
import { MAX_GLOWS } from './glow.js';

const GLOW_STEPS = 6;       // во сколько приёмов размывается свечение
const LAMPS = 6;            // у стольких настоящих ламп видно сияние в воздухе
const WEAPON_DEPTH = 0.02;  // доля глубины, отданная оружию: мир всегда дальше
const RAY_STEPS = 22;
const RAY_LENGTH = 48;      // метры: дальше лучи в воздухе не считаем

const VERTEX = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }`;

// Место точки экрана перед камерой и наклон поверхности в ней
const PLACE = `
  uniform sampler2D depthMap;
  uniform mat4 fromScreen;
  uniform vec2 pixel;
  vec3 placeAt(vec2 at) {
    vec4 place = fromScreen * vec4(vec3(at, textureLod(depthMap, at, 0.0).r) * 2.0 - 1.0, 1.0);
    return place.xyz / place.w;
  }
  vec3 normalAt(vec2 at, vec3 place) {
    vec3 left = place - placeAt(at - vec2(pixel.x, 0.0));
    vec3 right = placeAt(at + vec2(pixel.x, 0.0)) - place;
    vec3 down = place - placeAt(at - vec2(0.0, pixel.y));
    vec3 up = placeAt(at + vec2(0.0, pixel.y)) - place;
    vec3 across = abs(left.z) < abs(right.z) ? left : right;
    vec3 along = abs(down.z) < abs(up.z) ? down : up;
    return normalize(cross(across, along));
  }`;

const BRIGHT = `
  varying vec2 vUv;
  uniform sampler2D map;
  uniform vec2 pixel;
  uniform float threshold;
  void main() {
    vec3 sum = vec3(0.0);
    float total = 0.0;
    for (int i = 0; i < 4; i++) {
      vec2 shift = vec2(i % 2 == 0 ? -1.0 : 1.0, i < 2 ? -1.0 : 1.0);
      vec3 color = pow(clamp(texture2D(map, vUv + shift * pixel).rgb, 0.0, 3.0), vec3(2.2));
      float peak = max(color.r, max(color.g, color.b));
      color *= smoothstep(threshold, threshold + 0.25, peak);
      float weight = 1.0 / (1.0 + peak); // одинокая яркая точка не мигает
      sum += color * weight;
      total += weight;
    }
    gl_FragColor = vec4(sum / total, 1.0);
  }`;

const SMALLER = `
  varying vec2 vUv;
  uniform sampler2D map;
  uniform vec2 pixel;
  void main() {
    vec3 sum = texture2D(map, vUv).rgb * 4.0;
    sum += texture2D(map, vUv + pixel).rgb + texture2D(map, vUv - pixel).rgb;
    sum += texture2D(map, vUv + vec2(pixel.x, -pixel.y)).rgb + texture2D(map, vUv + vec2(-pixel.x, pixel.y)).rgb;
    gl_FragColor = vec4(sum / 8.0, 1.0);
  }`;

const BIGGER = `
  varying vec2 vUv;
  uniform sampler2D map;
  uniform sampler2D sharp;
  uniform vec2 pixel;
  uniform float spread;
  void main() {
    vec3 sum = vec3(0.0);
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
      sum += texture2D(map, vUv + vec2(x, y) * pixel).rgb * float((2 - abs(x)) * (2 - abs(y)));
    }
    gl_FragColor = vec4(texture2D(sharp, vUv).rgb + sum / 16.0 * spread, 1.0);
  }`;

// rgb — свет, рассеянный в воздухе, a — насколько точка открыта (в углах темнее)
const AIR = `
  #include <packing>
  varying vec2 vUv;
  ${PLACE}
  uniform sampler2D shadowMap;
  uniform mat4 toShadow;
  uniform mat4 toWorld;
  uniform mat4 toScreen;
  uniform vec3 sunSide;
  uniform vec3 sunColor;
  uniform vec4 air;          // сила лучей, вытянутость к солнцу, сила сияния ламп, сила теней в углах
  uniform vec4 lamps[${LAMPS}];
  uniform vec3 lampColors[${LAMPS}];
  void main() {
    float depth = texture2D(depthMap, vUv).r;
    if (depth < ${WEAPON_DEPTH}) {
      gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
      return;
    }
    float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    vec3 place = placeAt(vUv);
    float far = length(place);
    vec3 ray = place / far;

    // Солнечные лучи: идём вдоль взгляда и смотрим, где воздух освещён
    float reach = min(far, ${RAY_LENGTH.toFixed(1)});
    vec3 eye = toWorld[3].xyz;
    vec3 heading = mat3(toWorld) * ray;
    float lit = 0.0;
    for (int i = 0; i < ${RAY_STEPS}; i++) {
      float at = (float(i) + noise) / ${RAY_STEPS.toFixed(1)};
      vec4 spot = toShadow * vec4(eye + heading * reach * at, 1.0);
      vec3 s = spot.xyz / spot.w;
      bool isInside = s.x > 0.0 && s.x < 1.0 && s.y > 0.0 && s.y < 1.0 && s.z < 1.0;
      lit += !isInside || s.z - 0.002 < unpackRGBAToDepth(textureLod(shadowMap, s.xy, 0.0)) ? 1.0 : 0.0;
    }
    lit *= reach / ${RAY_STEPS.toFixed(1)};
    float g = air.y;
    float toward = dot(heading, sunSide);
    float phase = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * toward, 1.5);
    vec3 light = sunColor * lit * phase * air.x;

    // Сияние вокруг ламп: сколько света рассеялось на пути взгляда
    for (int i = 0; i < ${LAMPS}; i++) {
      float along = dot(ray, lamps[i].xyz);
      float aside = sqrt(max(dot(lamps[i].xyz, lamps[i].xyz) - along * along, 0.0) + 0.15);
      light += lampColors[i] * air.z * (atan((far - along) / aside) + atan(along / aside)) / aside;
    }

    float open = 1.0;
    if (depth < 1.0 && far < 60.0) {
      vec3 normal = normalAt(vUv, place);
      float size = min(0.7 * toScreen[1][1] * 0.5 / -place.z, 0.14);
      float closed = 0.0;
      for (int i = 0; i < 10; i++) {
        float turn = float(i) * 2.4 + noise * 6.283;
        float share = sqrt((float(i) + 0.5) / 10.0);
        vec2 at = vUv + vec2(cos(turn) * pixel.x / pixel.y, sin(turn)) * size * share;
        if (textureLod(depthMap, at, 0.0).r < ${WEAPON_DEPTH}) continue;
        vec3 side = placeAt(at) - place;
        closed += max(dot(side, normal) - 0.03 - 0.002 * far, 0.0) / (dot(side, side) + 0.06);
      }
      open = 1.0 - clamp(closed * 0.1 * air.w, 0.0, 0.75) * smoothstep(60.0, 30.0, far);
    }
    gl_FragColor = vec4(light, open);
  }`;

// Убирает зерно, не размазывая через края предметов
const SMOOTH = `
  varying vec2 vUv;
  ${PLACE}
  uniform sampler2D map;
  void main() {
    float middle = -placeAt(vUv).z;
    vec4 sum = vec4(0.0);
    float total = 0.0;
    for (int x = -2; x <= 2; x++) for (int y = -2; y <= 2; y++) {
      vec2 at = vUv + vec2(x, y) * pixel;
      float weight = 1.0 / (0.02 + abs(-placeAt(at).z - middle) / middle);
      sum += texture2D(map, at) * weight;
      total += weight;
    }
    gl_FragColor = sum / total;
  }`;

const FINAL = `
  varying vec2 vUv;
  ${PLACE}
  uniform sampler2D map;
  uniform sampler2D airMap;
  uniform sampler2D glowMap;
  uniform float glowPower;
  uniform int glows;
  uniform vec4 glowPlaces[${MAX_GLOWS}]; // w — радиус
  uniform vec3 glowColors[${MAX_GLOWS}];
  void main() {
    vec3 color = pow(max(texture2D(map, vUv).rgb, 0.0), vec3(2.2));
    float depth = texture2D(depthMap, vUv).r;
    vec4 air = texture2D(airMap, vUv);
    if (depth > ${WEAPON_DEPTH} && depth < 1.0) {
      float peak = max(color.r, max(color.g, color.b));
      color *= mix(air.a, 1.0, smoothstep(0.5, 0.95, peak)); // светящееся в углах не темнеет
      vec3 place = placeAt(vUv);
      vec3 normal = normalAt(vUv, place);
      vec3 paint = color / (peak + 0.12) * 0.55; // примерный цвет самой поверхности
      vec3 light = vec3(0.0);
      for (int i = 0; i < glows; i++) {
        vec3 side = glowPlaces[i].xyz - place;
        float far = length(side);
        float edge = max(1.0 - pow(far / glowPlaces[i].w, 2.0), 0.0);
        light += glowColors[i] * edge * edge / (0.5 + far * far) * (0.12 + 0.88 * max(dot(normal, side / far), 0.0));
      }
      color += paint * light * mix(air.a, 1.0, 0.4);
    }
    color += air.rgb;
    color += texture2D(glowMap, vUv).rgb * glowPower;
    // Самое яркое сжимаем, чтобы оно не превращалось в белые пятна
    color = mix(color, 0.8 + 0.25 * (1.0 - exp((0.8 - color) / 0.25)), step(0.8, color));
    vec2 corner = vUv - 0.5;
    color *= 1.0 - dot(corner, corner) * 0.45;
    color = pow(clamp(color, 0.0, 1.0), vec3(1.0 / 2.2));
    color = mix(color, color * color * (3.0 - 2.0 * color), 0.3); // тёмное темнее, светлое светлее
    color += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
    gl_FragColor = vec4(color, 1.0);
  }`;

export function createPicture(renderer) {
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  screen.frustumCulled = false;
  const flat = new THREE.Scene();
  flat.add(screen);
  const flatCamera = new THREE.OrthographicCamera();

  const picture = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType, colorSpace: THREE.SRGBColorSpace, samples: 4, depthTexture: new THREE.DepthTexture(1, 1),
  });
  picture.isXRRenderTarget = true; // чтобы Three.js рисовал сюда теми же шейдерами, что и на экран
  const soft = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  const smaller = Array.from({ length: GLOW_STEPS }, soft);
  const bigger = Array.from({ length: GLOW_STEPS - 1 }, soft);
  const rough = soft();
  const airy = soft();

  const pass = (fragmentShader, uniforms) => new THREE.ShaderMaterial({
    vertexShader: VERTEX, fragmentShader, depthTest: false, depthWrite: false,
    uniforms: Object.fromEntries(Object.entries({ map: null, pixel: new THREE.Vector2(), ...uniforms }).map(([name, value]) => [name, { value }])),
  });
  const place = () => ({ depthMap: picture.depthTexture, fromScreen: null });
  const vectors = (Type, count) => Array.from({ length: count }, () => new Type());
  const passes = {
    bright: pass(BRIGHT, { threshold: 0.8 }),
    smaller: pass(SMALLER),
    bigger: pass(BIGGER, { sharp: null, spread: 1 }),
    air: pass(AIR, {
      ...place(), shadowMap: null, toShadow: null, toWorld: null, toScreen: null, sunSide: new THREE.Vector3(), sunColor: new THREE.Color(),
      air: new THREE.Vector4(), lamps: vectors(THREE.Vector4, LAMPS), lampColors: vectors(THREE.Color, LAMPS),
    }),
    smooth: pass(SMOOTH, place()),
    final: pass(FINAL, {
      ...place(), airMap: airy.texture, glowMap: bigger[0].texture, glowPower: 1, glows: 0,
      glowPlaces: vectors(THREE.Vector4, MAX_GLOWS), glowColors: vectors(THREE.Color, MAX_GLOWS),
    }),
  };
  const spot = new THREE.Vector3();

  function draw(name, target, values) {
    const material = passes[name];
    for (const key in values) material.uniforms[key].value = values[key];
    screen.material = material;
    renderer.setRenderTarget(target);
    renderer.render(flat, flatCamera);
  }

  const pixelOf = (name, { width, height }) => passes[name].uniforms.pixel.value.set(1 / width, 1 / height);

  function drawGlow(threshold) {
    pixelOf('bright', picture);
    draw('bright', smaller[0], { map: picture.texture, threshold });
    for (let i = 1; i < GLOW_STEPS; i++) {
      pixelOf('smaller', smaller[i - 1]);
      draw('smaller', smaller[i], { map: smaller[i - 1].texture });
    }
    for (let i = GLOW_STEPS - 2; i >= 0; i--) {
      const from = i === GLOW_STEPS - 2 ? smaller[i + 1] : bigger[i + 1];
      pixelOf('bigger', from);
      draw('bigger', bigger[i], { map: from.texture, sharp: smaller[i].texture });
    }
  }

  function drawAir(camera, { sun, lamps }, look) {
    const { uniforms } = passes.air;
    uniforms.sunSide.value.copy(sun.position).normalize();
    uniforms.sunColor.value.copy(sun.color);
    uniforms.air.value.set(look.rays, look.toSun, look.halo, look.corners);
    for (let i = 0; i < LAMPS; i++) {
      const lamp = lamps[i];
      uniforms.lampColors.value[i].setScalar(0);
      if (!lamp) continue;
      spot.copy(lamp.position).applyMatrix4(camera.matrixWorldInverse);
      uniforms.lamps.value[i].set(spot.x, spot.y, spot.z, 1);
      uniforms.lampColors.value[i].copy(lamp.color).multiplyScalar(lamp.intensity);
    }
    pixelOf('air', rough);
    draw('air', rough, {
      fromScreen: camera.projectionMatrixInverse, toScreen: camera.projectionMatrix, toWorld: camera.matrixWorld,
      shadowMap: sun.shadow.map?.texture ?? null, toShadow: sun.shadow.matrix,
    });
    pixelOf('smooth', rough);
    draw('smooth', airy, { map: rough.texture, fromScreen: camera.projectionMatrixInverse });
  }

  return {
    setSize(width, height) {
      picture.setSize(width, height);
      const at = (divider) => [Math.max(1, Math.round(width / divider)), Math.max(1, Math.round(height / divider))];
      smaller.forEach((target, i) => target.setSize(...at(2 ** (i + 1))));
      bigger.forEach((target, i) => target.setSize(...at(2 ** (i + 1))));
      rough.setSize(...at(2));
      airy.setSize(...at(2));
    },

    // lights — { sun, lamps } арены, look — настройки картинки уровня, glows — огни из glow.js,
    // drawWeapon — дорисовывает оружие поверх мира
    render({ scene, camera, lights, look, glows, drawWeapon }) {
      const gl = renderer.getContext();
      renderer.setRenderTarget(picture);
      renderer.render(scene, camera);
      if (drawWeapon) {
        // Глубину мира не стираем, она ещё нужна: оружию отдаём самый ближний её край
        gl.depthRange(0, WEAPON_DEPTH * 0.9);
        drawWeapon();
        gl.depthRange(0, 1);
      }
      drawGlow(look.threshold);
      drawAir(camera, lights, look);

      const { uniforms } = passes.final;
      glows.forEach((glow, i) => {
        spot.copy(glow.position).applyMatrix4(camera.matrixWorldInverse);
        uniforms.glowPlaces.value[i].set(spot.x, spot.y, spot.z, glow.radius);
        uniforms.glowColors.value[i].copy(glow.color).multiplyScalar(glow.power);
      });
      pixelOf('final', picture);
      draw('final', null, {
        map: picture.texture, fromScreen: camera.projectionMatrixInverse, glowPower: look.glow, glows: glows.length,
      });
    },
  };
}
