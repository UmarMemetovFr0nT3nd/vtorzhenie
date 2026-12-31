// Отражения на полу: арена рисуется второй раз из-под пола, а материал пола показывает эту картинку.
import * as THREE from 'three';

const SCALE = 0.5;          // картинка отражения во столько раз меньше экрана
const LEVEL = 0.004;        // высота зеркала: чуть выше пола
const SMALL = 0.45;         // метры: детали мельче в отражении не видны, их не рисуем
const FAR = 16;             // и роботов дальше этого тоже
const UP = new THREE.Vector3(0, 1, 0);

// Общее для всех полов
const shared = {
  mirrorMap: { value: null },
  mirrorMatrix: { value: new THREE.Matrix4() },
  mirrorOn: { value: 0 },
};

// Делает материал пола зеркальным. power — сила отражения, base — сколько отражает при взгляде прямо вниз,
// blur — размытость от 0 до 6, puddles — доля луж от 0 до 1: 0 — пол отражает весь одинаково,
// damp — сколько отражает сухое место между лужами
export function addMirror(material, { power, base = 0.04, blur = 2, puddles = 0, damp = 0 }) {
  material.userData.isMirror = true;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, {
      mirrorLook: { value: new THREE.Vector4(power, base, blur, damp) },
      mirrorPuddles: { value: puddles },
    });
    shader.vertexShader = `varying vec4 vMirrorPlace;\n${shader.vertexShader}`
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vMirrorPlace = modelMatrix * vec4(transformed, 1.0);');
    shader.fragmentShader = FUNCTIONS + shader.fragmentShader
      .replace('#include <colorspace_fragment>', `#include <colorspace_fragment>\n${REFLECT}`);
  };
  return material;
}

const FUNCTIONS = `
  uniform sampler2D mirrorMap;
  uniform mat4 mirrorMatrix;
  uniform float mirrorOn;
  uniform vec4 mirrorLook;
  uniform float mirrorPuddles;
  varying vec4 vMirrorPlace;

  float mirrorHash(vec2 p) {
    p = fract(p * vec2(0.1031, 0.1130));
    p += dot(p, p.yx + 33.33);
    return fract((p.x + p.y) * p.x * 7.13 + p.y);
  }
  float mirrorNoise(vec2 p) {
    vec2 cell = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mirrorHash(cell), mirrorHash(cell + vec2(1.0, 0.0)), f.x),
      mix(mirrorHash(cell + vec2(0.0, 1.0)), mirrorHash(cell + vec2(1.0, 1.0)), f.x), f.y);
  }
`;

const REFLECT = `
  if (mirrorOn > 0.5) {
    vec2 ground = vMirrorPlace.xz;
    float puddle = 0.0;
    if (mirrorPuddles > 0.0) {
      float height = mirrorNoise(ground * 0.23 + 40.0) * 0.62 + mirrorNoise(ground * 0.71 + 90.0) * 0.26 + mirrorNoise(ground * 2.9) * 0.12;
      puddle = smoothstep(1.0 - mirrorPuddles, 1.07 - mirrorPuddles, height);
      gl_FragColor.rgb *= 1.0 - 0.3 * puddle; // мокрое темнее
    }
    float isWet = mirrorPuddles > 0.0 ? mix(mirrorLook.w, 1.0, puddle) : 1.0;
    float slope = max(normalize(cameraPosition - vMirrorPlace.xyz).y, 0.0);
    float share = (mirrorLook.y + (1.0 - mirrorLook.y) * pow(1.0 - slope, 4.0)) * mirrorLook.x * isWet;
    vec4 place = mirrorMatrix * vMirrorPlace;
    vec2 spot = place.xy / place.w + (normal - nonPerturbedNormal).xy * vec2(0.05, 0.09) * (1.0 - puddle);
    float blur = mix(mirrorLook.z, 0.4, puddle);
    // Шероховатый пол растягивает отражение вдоль взгляда
    vec2 step = vec2(0.0, 0.0035 * blur);
    vec3 seen = textureLod(mirrorMap, spot, blur).rgb * 0.4
      + (textureLod(mirrorMap, spot + step, blur).rgb + textureLod(mirrorMap, spot - step, blur).rgb) * 0.2
      + (textureLod(mirrorMap, spot + step * 2.2, blur).rgb + textureLod(mirrorMap, spot - step * 2.2, blur).rgb) * 0.1;
    gl_FragColor.rgb = mix(gl_FragColor.rgb, min(seen, vec3(1.2)), clamp(share, 0.0, 0.92));
  }
`;

export function createMirror(renderer) {
  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType, colorSpace: THREE.SRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
  });
  target.isXRRenderTarget = true; // чтобы Three.js рисовал сюда теми же шейдерами, что и на экран
  shared.mirrorMap.value = target.texture;
  const eye = new THREE.PerspectiveCamera();
  const place = new THREE.Vector3();
  const aim = new THREE.Vector3();
  const plane = new THREE.Plane();
  const clip = new THREE.Vector4();
  const corner = new THREE.Vector4();
  const sphere = new THREE.Sphere();
  const skipped = new Map(); // что не попадает в отражение на каждой арене: сам пол и мелочь
  const hidden = [];

  function findSkipped(group) {
    if (!skipped.has(group)) {
      const found = [];
      group.updateMatrixWorld(true);
      group.traverse((object) => {
        if (!object.isMesh || object.children.length > 0) return;
        if (object.material.userData?.isMirror) found.push(object);
        else if (!object.isInstancedMesh) {
          if (!object.geometry.boundingSphere) object.geometry.computeBoundingSphere();
          if (sphere.copy(object.geometry.boundingSphere).applyMatrix4(object.matrixWorld).radius < SMALL) found.push(object);
        }
      });
      skipped.set(group, found);
    }
    return skipped.get(group);
  }

  function hide(object) {
    if (!object.visible) return;
    object.visible = false;
    hidden.push(object);
  }

  return {
    setSize(width, height) {
      target.setSize(Math.max(1, Math.round(width * SCALE)), Math.max(1, Math.round(height * SCALE)));
    },

    // Снимает отражение для камеры. ground — часть арены, в которой лежит пол, robots — модели роботов
    render(scene, camera, ground, robots) {
      camera.updateMatrixWorld();
      // Камера под полом смотрит на то же самое снизу вверх
      place.setFromMatrixPosition(camera.matrixWorld);
      aim.set(0, 0, -1).transformDirection(camera.matrixWorld).add(place);
      eye.up.set(0, 1, 0).transformDirection(camera.matrixWorld);
      for (const vector of [place, aim]) vector.y = 2 * LEVEL - vector.y;
      eye.up.y *= -1;
      eye.up.negate();
      eye.position.copy(place);
      eye.lookAt(aim);
      eye.updateMatrixWorld();
      eye.projectionMatrix.copy(camera.projectionMatrix);

      shared.mirrorMatrix.value
        .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
        .multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);

      // Ближнюю границу камеры кладём на пол: то, что под ним, в отражение не попадёт
      plane.setFromNormalAndCoplanarPoint(UP, place.set(0, LEVEL, 0)).applyMatrix4(eye.matrixWorldInverse);
      clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      const { elements } = eye.projectionMatrix;
      corner.set((Math.sign(clip.x) + elements[8]) / elements[0], (Math.sign(clip.y) + elements[9]) / elements[5], -1, (1 + elements[10]) / elements[14]);
      clip.multiplyScalar(2 / clip.dot(corner));
      elements[2] = clip.x;
      elements[6] = clip.y;
      elements[10] = clip.z + 1;
      elements[14] = clip.w;
      eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();

      findSkipped(ground).forEach(hide);
      for (const robot of robots) if (robot.position.distanceTo(camera.position) > FAR) hide(robot);
      renderer.setRenderTarget(target);
      renderer.render(scene, eye);
      renderer.setRenderTarget(null);
      for (const object of hidden) object.visible = true;
      hidden.length = 0;
      shared.mirrorOn.value = 1;
    },

    // Показывает прошлый снимок. Он привязан к полу, поэтому при повороте головы отражения не съезжают
    keep() {
      shared.mirrorOn.value = 1;
    },

    // После кадра: всё остальное, например съёмка зала для металла, рисуется без зеркала
    off() {
      shared.mirrorOn.value = 0;
    },
  };
}
