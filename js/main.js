// Главный цикл: создаёт части игры и обновляет их каждый кадр.
import * as THREE from 'three';
import { createArena } from './arena.js';
import { createBook } from './book.js';
import { createBombs } from './bombs.js';
import { createPlayer } from './player.js';
import { createPickups } from './pickups.js';
import { bevelBox, metal } from './metal.js';
import { createMirror } from './mirror.js';
import { createPicture } from './picture.js';
import { createRecords } from './records.js';
import { createReflections } from './reflections.js';
import { createRobots } from './robots.js';
import { createWeapon } from './weapon.js';
import { createEffects } from './effects.js';
import { createQuality } from './quality.js';
import { createRules } from './rules.js';
import { createSound } from './sound.js';
import { createUI } from './ui.js';

const STEP_LENGTH = 2.3;    // метров между звуками шагов
const MAX_FRAME_TIME = 0.1; // секунды: более долгий кадр считаем за 0,1

const DOWN = new THREE.Vector3(0, -1, 0);

const canvas = document.getElementById('scene');
const ui = createUI({
  onPlay: captureMouse,
  onMenu: () => setState('menu'),
  onLevel: prepareLevel,
});

const book = createBook();
const records = createRecords();

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (error) {
  ui.showError('Браузер не смог включить 3D-графику. Проверьте, что в его настройках включено аппаратное ускорение.');
  throw error;
}
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false; // тени обновляем через кадр: на глаз не видно, а кадр короче
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, 1, 0.1, 400);
const arena = createArena(scene);
const effects = createEffects(scene);
const sound = createSound();
const player = createPlayer(camera, arena, {
  onHealth(health, wasHit) {
    ui.setHealth(health, wasHit);
    if (wasHit) sound.playerHit();
    if (health <= 0) gameIsLost = true;
  },
  onArmor: ui.setArmor,
  onJetpack: ui.setJetpack,
  onBoots: ui.setBoots,
  onJetStart() {
    sound.jetpack();
    effects.sparks(player.position, DOWN, 30);
  },
});
const bombs = createBombs({ scene, arena, effects, sound, player });
const robots = createRobots({
  scene, arena, player, effects, sound, bombs,
  onDamage(hit) {
    if (!hit.blocked) ui.showHit(hit.destroyed || hit.broken);
    rules.countHit(hit);
  },
  onSummon: (type) => rules.countSummon(type),
  onMeet: book.discover,
  onLeave: () => rules.report(),
});
const weapon = createWeapon({
  scene, camera, player, effects, sound, bombs, robots,
  targets: [arena.group, robots.group],
  onChange: ui.setAmmo,
  onAim: ui.setAiming,
  onShoot() {
    rules.countShot();
    robots.hear(player.position);
  },
});
const pickups = createPickups({
  scene, player, effects,
  onCollect(type) {
    const isTaken = rules.collect(type);
    if (isTaken) book.discover(type);
    return isTaken;
  },
});
const rules = createRules({ robots, player, weapon, pickups, ui, sound, onTravel: travel });

const quality = createQuality(resize, isWeakCard());
const reflections = createReflections(renderer, scene);
const mirror = createMirror(renderer);
const picture = createPicture(renderer);
const metalSample = new THREE.Mesh(bevelBox(0.1, 0.1, 0.1), metal('#ffffff'));

// Встроенная видеокарта слабее отдельной в несколько раз: на ней начинаем с картинки попроще
function isWeakCard() {
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '';
  return !/nvidia|geforce|radeon rx|\barc\b|apple/i.test(name);
}

let state; // 'menu', 'game', 'pause' или 'over'
let gameIsLost = false;
let menuAngle = 0.6;
let stride = 0; // сколько метров пройдено после прошлого шага
let trophies = []; // оружие, с которым игрок перешёл на следующий уровень
// Уровни, пройденные подряд, — одна игра: { id, name, scores }. scores — с какими очками игрок пришёл на каждый уровень
let run = null;

// Ставит выбранную арену и убирает всё, что осталось от прошлой игры
function prepareLevel() {
  arena.load(ui.getLevel());
  player.reset();
  refreshArena();
}

// В выживании после босса игрок попадает на другую арену со всем, что собрал
function travel(level) {
  arena.load(level);
  player.place();
  refreshArena();
  if (level === 3 && !weapon.has('gravity')) {
    weapon.give('gravity');
    showGravity();
  }
}

function showGravity() {
  book.discover('gravity');
  ui.showNotice('Гравипушка — клавиша 5: держите и отпускайте');
}

function refreshArena() {
  effects.reset();
  robots.reset();
  bombs.reset();
  pickups.reset();
  scene.environment = reflections.get(arena.level);
  scene.environmentIntensity = arena.lighting.shine ?? 1;
  weapon.setLighting(arena.lighting, scene.environment);
  // Шейдер металла собираем заранее, иначе игра запнётся на первом роботе
  scene.add(metalSample);
  renderer.compile(scene, camera);
  scene.remove(metalSample);
  sound.setSpace(arena.level);
  ui.showArmor(arena.level > 1 || ui.isSurvival());
}

// Автомат есть всегда, на корабле к нему добавляется гравипушка
function getStartWeapons() {
  if (arena.level === 1) return ['rifle'];
  return arena.level === 3 ? ['rifle', 'gravity', ...trophies] : ['rifle', ...trophies];
}

function saveRun(onPlace) {
  const { isSurvival, level, score, wave, difficulty, isWon } = rules.getResult();
  if (isSurvival) return records.survival.add({ id: run.id, name: run.name, score, wave, difficulty }, onPlace);
  return records.levels.add({ id: run.id, name: run.name, level, score, wave, difficulty, isWon: isWon && !gameIsLost }, onPlace);
}

function setState(next) {
  if (next === 'game' && state !== 'pause') {
    prepareLevel();
    gameIsLost = false;
    weapon.reset(getStartWeapons());
    // Повтор уровня после поражения начинается с тех же очков. Новая игра — с нуля
    if (run?.scores[arena.level] === undefined || run.scores[arena.level] === 0) {
      run = { id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`, name: records.getName(), scores: { [arena.level]: 0 } };
    }
    rules.reset(ui.getDifficulty(), arena.level, run.scores[arena.level], ui.isSurvival());
    if (weapon.has('gravity')) showGravity();
  }
  // Вышел или поставил паузу: результат уже в таблице, даже если вкладку закроют
  if (next === 'pause' || (next === 'menu' && state === 'pause')) saveRun();
  if (next === 'menu') {
    trophies = [];
    run = null;
    prepareLevel();
  }
  state = next;
  player.setActive(state === 'game');
  weapon.setActive(state === 'game');
  sound.setPaused(state !== 'game');
  ui.show(state);
  resize();
}

// Игра идёт, только пока браузер отдаёт ей мышь. Esc возвращает мышь и ставит паузу.
async function captureMouse() {
  sound.unlock();
  try {
    await canvas.requestPointerLock();
  } catch {
    showCaptureError();
    return;
  }
  enterFullscreen();
}

// Приседание на Ctrl опасно: Ctrl+W закрывает вкладку, и обычная страница не может это отменить.
// Во весь экран Chrome и Edge отдают такие сочетания игре.
async function enterFullscreen() {
  try {
    await document.documentElement.requestFullscreen();
    await navigator.keyboard?.lock(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyR', 'KeyF', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6']);
  } catch {
    // Без полного экрана играть можно: от случайного закрытия спасёт вопрос браузера ниже
  }
}

document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement && state === 'game') document.exitPointerLock();
});

window.addEventListener('beforeunload', (event) => {
  if (state === 'game') event.preventDefault();
});

function showCaptureError() {
  if (state !== 'game') ui.showMessage('Браузер ещё не отдал мышь игре. Подождите секунду и нажмите снова. Если не помогает, откройте игру в обычном Chrome или Edge.');
}

// Окно потеряло фокус или вкладка скрыта: ставим паузу, чтобы роботы не стреляли без игрока
function pauseIfAway() {
  if (state !== 'game' || (document.hasFocus() && !document.hidden)) return;
  setState('pause');
  document.exitPointerLock();
}
window.addEventListener('blur', pauseIfAway);
document.addEventListener('visibilitychange', pauseIfAway);

document.addEventListener('pointerlockerror', showCaptureError);
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement === canvas) setState('game');
  else if (state === 'game') setState('pause');
});

function resize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  if (!width || !height) return;
  renderer.setPixelRatio(quality.getPixelRatio());
  renderer.setSize(width, height, false);
  if (quality.isRich()) {
    mirror.setSize(canvas.width, canvas.height);
    picture.setSize(canvas.width, canvas.height);
  }
  camera.aspect = width / height;
  // В меню сдвигаем картинку вправо, чтобы текст слева не закрывал арену
  if (state === 'menu') camera.setViewOffset(width, height, -width * 0.18, 0, width, height);
  else camera.clearViewOffset();
  camera.updateProjectionMatrix();
  weapon.resize(camera.aspect);
}
window.addEventListener('resize', resize);

// Шаги слышны, пока игрок идёт по земле. Сидя он ступает тихо
function updateSteps(dt) {
  const speed = Math.hypot(player.velocity.x, player.velocity.z);
  if (!player.isGrounded() || speed < 3) return;
  stride += speed * dt;
  if (stride < STEP_LENGTH) return;
  stride = 0;
  sound.step();
}

function update(dt) {
  if (state !== 'pause') arena.update(dt);
  if (state === 'game') {
    quality.update(dt);
    player.update(dt);
    effects.update(dt);
    weapon.update(dt);
    sound.listen(camera);
    updateSteps(dt);
    robots.update(dt);
    bombs.update(dt);
    pickups.update(dt);
    const gameIsWon = rules.update(dt);
    if (gameIsLost || gameIsWon) {
      const result = rules.getResult();
      if (!gameIsLost) {
        trophies = weapon.getTrophies();
        run.scores[result.level + 1] = result.score;
      }
      ui.showResult(!gameIsLost, result, saveRun((place) => ui.setPlace(result.score, place)));
      setState('over');
      document.exitPointerLock();
    }
  } else if (state === 'menu') {
    // Медленный облёт арены
    menuAngle += 0.06 * dt;
    const { radius, height } = arena.menuView;
    camera.position.set(Math.sin(menuAngle) * radius, height, Math.cos(menuAngle) * radius);
    camera.lookAt(0, height > 10 ? 0 : 2, 0);
  }
}

setState('menu');

let lastTime;
let frame = 0;
renderer.setAnimationLoop((time) => {
  const dt = Math.min((time - (lastTime ?? time)) / 1000, MAX_FRAME_TIME);
  lastTime = time;
  update(dt);
  renderer.shadowMap.needsUpdate = frame++ % 2 === 0;
  draw();
});

// На слабой видеокарте рисуем сразу на экран, без отражений на полу и обработки кадра
function draw() {
  if (!quality.isRich()) {
    renderer.render(scene, camera);
    if (state !== 'menu') weapon.render(renderer, true);
    return;
  }
  // Отражение снимаем через кадр, по очереди с тенями: так все кадры одинаково короткие
  if (quality.hasMirror()) {
    if (renderer.shadowMap.needsUpdate) mirror.keep();
    else mirror.render(scene, camera, arena.group.children[0], robots.group.children);
  }
  picture.render({
    scene, camera, lights: arena.lights, look: arena.lighting.look,
    glows: effects.chooseGlows(camera.position, arena.glows),
    drawWeapon: state === 'menu' ? null : () => weapon.render(renderer, false),
  });
  mirror.off();
}
