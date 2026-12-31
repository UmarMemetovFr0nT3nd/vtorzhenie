// Экран: всё, что рисуется поверх 3D-сцены. О правилах игры этот файл не знает.

import { DIFFICULTIES } from './rules.js';
import { load, save } from './storage.js';

const LEVELS = {
  1: {
    lead: 'Военную базу захватили роботы. Прячьтесь за ящиками и отбейте её: впереди семь волн, а в восьмой — босс.',
    won: 'База отбита',
  },
  2: {
    lead: 'Роботы жгут ночной город. Прячьтесь за машинами и остановками, сбивайте летающие тарелки, собирайте броню: впереди семь волн и босс.',
    won: 'Город спасён',
    next: 'Второй уровень',
    storageKey: 'object7.city',
    address: 'city',
    hint: 'Город откроется, когда вы победите босса на базе.',
  },
  3: {
    lead: 'Вы на корабле пришельцев, и у вас есть гравипушка: ловите заряды и роботов и бросайте их во врагов. Повелитель смотрит на бой с трона, а в восьмой волне возьмётся за меч и начнёт превращаться.',
    won: 'Корабль захвачен',
    next: 'Третий уровень',
    storageKey: 'object7.ship',
    address: 'ship',
    hint: 'Корабль откроется, когда вы победите босса в городе.',
  },
};

const SURVIVAL_LEAD = 'Волны без конца, и каждая тяжелее прошлой. Каждая пятая — босс, а после него вы попадёте на новую арену: база, город, корабль и снова база. Продержитесь как можно дольше.';

// onLevel — в меню выбрали другой уровень или режим
export function createUI({ onPlay, onMenu, onLevel }) {
  const byId = (id) => document.getElementById(id);
  const screens = { menu: byId('menu'), pause: byId('pause'), over: byId('over'), game: byId('hud') };
  const play = byId('play');
  const resume = byId('resume');
  const restart = byId('restart');
  const next = byId('next');
  const messages = [byId('message'), byId('pause-message'), byId('over-message')];

  play.addEventListener('click', onPlay);
  resume.addEventListener('click', onPlay);
  restart.addEventListener('click', onPlay);
  next.addEventListener('click', () => {
    selectLevel(getLevel() + 1);
    onPlay();
  });
  for (const button of document.querySelectorAll('.to-menu')) button.addEventListener('click', onMenu);

  // Выбор сложности и рекорды браузер помнит между запусками
  const difficulties = [...document.querySelectorAll('input[name="difficulty"]')];
  const savedDifficulty = difficulties.find((input) => input.value === load('object7.difficulty'));
  if (savedDifficulty) savedDifficulty.checked = true;

  // Следующий уровень открывает победа над боссом прошлого. Адрес с «?city» или «?ship» открывает его сразу
  const levels = [...document.querySelectorAll('input[name="level"]')];
  const getLevel = () => Number(levels.find((input) => input.checked).value);
  function selectLevel(level) {
    levels[level - 1].checked = true;
    save('object7.level', level);
    showLead();
  }

  // Режим: 'levels' — уровни по порядку, 'survival' — выживание, оно всегда начинается с базы
  const modes = [...document.querySelectorAll('input[name="mode"]')];
  const isSurvival = () => modes.find((input) => input.checked).value === 'survival';
  const savedMode = modes.find((input) => input.value === load('object7.mode'));
  if (savedMode) savedMode.checked = true;
  function showLead() {
    byId('lead').textContent = isSurvival() ? SURVIVAL_LEAD : LEVELS[getLevel()].lead;
    byId('levels').hidden = isSurvival();
  }
  function unlock(level) {
    save(LEVELS[level].storageKey, 'open');
    levels[level - 1].disabled = false;
    showLevelHint();
  }
  // Подсказка о ближайшем закрытом уровне
  function showLevelHint() {
    const closed = levels.findIndex((input) => input.disabled) + 1;
    byId('level-hint').hidden = closed === 0;
    if (closed) byId('level-hint').textContent = LEVELS[closed].hint;
  }
  showLevelHint();
  const address = new URLSearchParams(location.search);
  for (const level of [2, 3]) {
    if (load(LEVELS[level].storageKey) || address.has(LEVELS[level].address)) unlock(level);
  }
  function showScoreHint() {
    const { value } = difficulties.find((input) => input.checked);
    byId('score-hint').textContent = `Очки за бой: ×${String(DIFFICULTIES[value].scoreRate).replace('.', ',')}. ${isSurvival() ? 'У выживания своя таблица рекордов.' : 'Если проходить уровни подряд, очки складываются.'}`;
  }
  for (const input of difficulties) input.addEventListener('change', showScoreHint);
  showScoreHint();
  const savedLevel = Number(load('object7.level')) || 1;
  selectLevel(levels[savedLevel - 1]?.disabled === false ? savedLevel : 1);
  for (const input of levels) {
    input.addEventListener('change', () => {
      selectLevel(getLevel());
      onLevel();
    });
  }

  for (const input of modes) {
    input.addEventListener('change', () => {
      save('object7.mode', input.value);
      showLead();
      showScoreHint();
      onLevel();
    });
  }

  function showMessage(text) {
    for (const element of messages) element.textContent = text;
  }

  // Запускает короткую CSS-анимацию заново, даже если прошлая ещё идёт
  function replay(element, className) {
    element.classList.remove(className);
    void element.offsetWidth;
    element.classList.add(className);
  }

  return {
    // name: 'menu', 'game', 'pause' или 'over'
    show(name) {
      for (const key in screens) screens[key].hidden = key !== name;
      showMessage('');
      if (name === 'menu') {
        play.disabled = false;
        play.textContent = 'Играть';
        play.focus();
      }
      if (name === 'pause') resume.focus();
      if (name === 'over') {
        // Короткая пауза, чтобы не нажать кнопку случайно, продолжая стрелять
        restart.disabled = next.disabled = true;
        setTimeout(() => {
          restart.disabled = next.disabled = false;
          (next.hidden ? restart : next).focus();
        }, 700);
      }
    },
    showMessage,
    isSurvival,
    getLevel: () => (isSurvival() ? 1 : getLevel()), // 1, 2 или 3
    // Темнота, за которой меняется арена
    setVeil(isDark) {
      byId('veil').classList.toggle('is-dark', isDark);
    },
    getDifficulty() {
      const { value } = difficulties.find((input) => input.checked);
      save('object7.difficulty', value);
      return value;
    },
    // waves — сколько всего волн, или null, если они бесконечные
    setStatus({ wave, waves, robots, score }) {
      byId('wave').textContent = waves ? `${wave} из ${waves}` : wave;
      byId('robots-left').textContent = robots;
      byId('score').textContent = score;
    },
    // boss: { share, hint } или null, если босса нет
    setBoss(boss) {
      byId('boss').hidden = !boss;
      if (!boss) return;
      byId('boss-hint').textContent = boss.hint;
      byId('boss-bar').style.width = `${boss.share * 100}%`;
    },
    setBanner(text) {
      byId('banner').textContent = text;
    },
    // place, count и best — место в таблице, сколько в ней игр и лучший счёт до этой игры
    setPlace(score, { place, count, best }) {
      byId('result-record').textContent = score > best ? 'Новый рекорд' : best;
      byId('result-place').textContent = `${place} из ${count}`;
    },
    showResult(isWon, result, place) {
      const following = isWon ? LEVELS[result.level + 1] : undefined;
      if (following) {
        unlock(result.level + 1);
        next.textContent = following.next;
      }
      next.hidden = !following;
      restart.classList.toggle('secondary', !next.hidden);
      const seconds = Math.floor(result.time);

      byId('over-title').textContent = isWon ? LEVELS[result.level].won : result.isSurvival ? 'Выживание окончено' : 'Роботы победили';
      byId('result-score').textContent = result.score;
      this.setPlace(result.score, place);
      byId('result-gained').textContent = result.gained;
      byId('result-gained').parentElement.hidden = result.isSurvival;
      byId('result-wave').textContent = result.isSurvival ? result.wave : `${result.wave} из ${result.waves}`;
      byId('result-robots').textContent = result.destroyed;
      byId('result-accuracy').textContent = `${result.accuracy}%`;
      byId('result-time').textContent =
        `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    },
    setHealth(health, wasHit) {
      byId('health').textContent = health;
      byId('health').closest('.health').classList.toggle('is-low', health <= 30);
      byId('health-bar').style.width = `${health}%`;
      if (wasHit) replay(byId('hurt'), 'is-active');
      else byId('hurt').classList.remove('is-active');
    },
    // Броня есть со второго уровня и в выживании, на первом уровне её не показываем
    showArmor(isUsed) {
      byId('armor-block').hidden = !isUsed;
    },
    setArmor(armor) {
      byId('armor').textContent = armor;
      byId('armor-bar').style.width = `${armor}%`;
    },
    setBoots(isOwned) {
      byId('gear-boots').hidden = !isOwned;
    },
    // charge — заряд от 0 до 1, или null, если джетпака нет
    setJetpack(charge) {
      byId('jetpack-block').hidden = charge === null;
      byId('gear-jetpack').hidden = charge === null;
      byId('jetpack').textContent = charge === 1 ? 'F' : '';
      byId('jetpack-bar').style.width = `${charge * 100}%`;
    },
    // Через прицел оружия точка посередине экрана не нужна
    setAiming(isAiming) {
      byId('crosshair').classList.toggle('is-aiming', isAiming);
    },
    // Пуля попала в робота: прицел на миг меняется
    showHit(destroyed) {
      replay(byId('crosshair'), destroyed ? 'is-destroyed' : 'is-hit');
    },
    // current — оружие в руках, owned — всё, что собрано: 'rifle', 'laser', 'machineGun', 'launcher', 'gravity', 'sword'
    setAmmo({ current, owned, name, now, full, rest, isLow, isRestLow, state }) {
      for (const id of ['rifle', 'laser', 'machineGun', 'launcher', 'gravity', 'sword']) {
        const row = byId(`gear-${id}`);
        row.hidden = !owned.includes(id);
        row.classList.toggle('is-current', id === current);
      }
      byId('weapon-name').textContent = name;
      byId('ammo-now').textContent = now;
      byId('ammo-full').textContent = `/ ${rest}`;
      byId('ammo-state').textContent = state;
      byId('ammo-now').closest('.ammo').classList.toggle('is-low', isLow);
      byId('ammo-full').classList.toggle('is-low', isRestLow);
      byId('ammo-bar').style.width = `${now / full * 100}%`;
    },
    // Короткое сообщение внизу экрана, исчезает само
    showNotice(text) {
      byId('notice').textContent = text;
      replay(byId('notice'), 'is-active');
    },
    showError(text) {
      play.disabled = true;
      play.textContent = 'Не запустилось';
      showMessage(text);
    },
  };
}
