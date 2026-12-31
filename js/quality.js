// Выбор графики в меню и подстройка картинки: если кадры идут медленно, рисуем меньше точек, потом отключаем отражения, а последней — обработку кадра.
import { load, save } from './storage.js';

// ratio — точек картинки на точку экрана, не больше. hasMirror — есть ли отражения на полу, isRich — свечение и лучи
const LEVELS = [
  { ratio: 1.5, isRich: true, hasMirror: true }, { ratio: 1.25, isRich: true, hasMirror: true }, { ratio: 1, isRich: true, hasMirror: true },
  { ratio: 1, isRich: true }, { ratio: 0.85, isRich: true },
  { ratio: 1 }, { ratio: 0.85 }, { ratio: 0.7 },
];
// Между какими уровнями выбирает игра. Пока игрок не выбрал сам, сильная видеокарта начинает с качества и может спуститься до низа
const MODES = { quality: [0, 2], speed: [5, 7] };
const STORAGE_KEY = 'object7.graphics';
const SLOW_FRAME = 1 / 55;           // секунды: медленнее 55 кадров в секунду — упрощаем
const SETTLE_TIME = 1;               // первую секунду после перемены не считаем
const MEASURE_TIME = 1.5;
const WORTH_IT = 0.9;                // перемена полезна, если кадр стал короче хотя бы на 10%

export function createQuality(onChange, isWeak) {
  const inputs = [...document.querySelectorAll('input[name="graphics"]')];
  const saved = load(STORAGE_KEY);
  const mode = saved in MODES ? saved : isWeak ? 'speed' : 'quality';
  let [level, lowest] = MODES[mode];
  if (mode !== saved) lowest = LEVELS.length - 1;
  let firstLevel = -1;     // с чего начали упрощать, -1 — ещё не начинали
  let firstFrame = 0;      // какой длины тогда был кадр
  let finished = false;
  let time = 0;
  let frames = 0;

  // Уровни выше плотности самого экрана ничего не меняют, их пропускаем
  const screenRatio = () => window.devicePixelRatio;
  const isSame = (next) => next && next.isRich === LEVELS[level].isRich && next.hasMirror === LEVELS[level].hasMirror && next.ratio >= screenRatio();
  const skipSame = () => { while (level < lowest && isSame(LEVELS[level + 1])) level++; };
  skipSame();

  function change(next) {
    level = next;
    time = frames = 0;
    onChange();
  }

  for (const input of inputs) {
    input.checked = input.value === mode;
    input.addEventListener('change', () => {
      save(STORAGE_KEY, input.value);
      [level, lowest] = MODES[input.value];
      skipSame();
      firstLevel = -1;
      finished = false;
      change(level);
    });
  }

  return {
    getPixelRatio: () => Math.min(screenRatio(), LEVELS[level].ratio),
    isRich: () => LEVELS[level].isRich,
    hasMirror: () => LEVELS[level].hasMirror,

    // Вызывать только во время игры
    update(dt) {
      if (finished) return;
      time += dt;
      if (time > SETTLE_TIME) frames++;
      if (time < SETTLE_TIME + MEASURE_TIME) return;

      const frame = (time - SETTLE_TIME) / frames;
      if (frame <= SLOW_FRAME) {
        time = frames = 0;
      } else if (level < lowest) {
        // Монитор округляет кадры до 30 или 60 в секунду, и польза видна не сразу.
        // Поэтому идём до низа и только там решаем, был ли в этом смысл
        if (firstLevel < 0) {
          firstLevel = level;
          firstFrame = frame;
        }
        change(level + 1);
      } else {
        finished = true;
        if (firstLevel >= 0 && frame > firstFrame * WORTH_IT) change(firstLevel);
      }
    },
  };
}
