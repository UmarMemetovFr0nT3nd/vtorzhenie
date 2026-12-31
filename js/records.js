// Таблица рекордов: кто играл и сколько набрал. Хранится в памяти этого браузера,
// а если в online.js указана база, то ещё и в общей таблице для всех игроков.
import { fetchRecords, isOnline, sendRecord } from './online.js';
import { load, save } from './storage.js';

const STORAGE_KEY = 'object7.records';
const NAME_KEY = 'object7.name';
const NO_NAME = 'Игрок';
const LIMIT = 200;   // столько игр помнит таблица, самые слабые забываются
const LAST_LEVEL = 3;
const DIFFICULTIES = { easy: 'Лёгкая', normal: 'Обычная', hard: 'Сложная' };

export function createRecords() {
  const byId = (id) => document.getElementById(id);
  const menu = byId('menu');
  const screen = byId('records');
  const open = byId('open-records');
  const nameInput = byId('player-name');
  let lastId = null; // последняя игра выделена в таблице

  nameInput.value = load(NAME_KEY) ?? '';
  nameInput.addEventListener('input', () => save(NAME_KEY, nameInput.value.trim()));
  nameInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') byId('play').focus();
  });

  // Другая вкладка могла что-то записать, поэтому каждый раз читаем заново
  function read() {
    try {
      const rows = JSON.parse(load(STORAGE_KEY) ?? '[]');
      return Array.isArray(rows) ? rows : [];
    } catch {
      return [];
    }
  }

  const getName = () => nameInput.value.trim() || NO_NAME;

  function describe({ level, wave, isWon }) {
    if (isWon) return level === LAST_LEVEL ? 'Игра пройдена' : `Уровень ${level} пройден`;
    return `Уровень ${level}, волна ${wave}`;
  }

  function createRow(record, place) {
    const row = document.createElement('tr');
    row.classList.toggle('is-last', record.id === lastId);
    const cells = [
      place, record.name, record.score, describe(record), DIFFICULTIES[record.difficulty] ?? '',
      new Date(record.date).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
    ];
    for (const text of cells) {
      const cell = document.createElement('td');
      cell.textContent = text;
      row.append(cell);
    }
    return row;
  }

  // Отправляет в общую таблицу всё, что туда ещё не попало, например из-за пропавшего интернета
  let sending = Promise.resolve();
  function sync() {
    if (!isOnline) return sending;
    sending = sending.then(async () => {
      for (const record of read().filter(({ isSent }) => !isSent)) {
        if (!await sendRecord(record)) return;
        // Пока запись отправлялась, результат мог вырасти: тогда отправим ещё раз
        write(read().map((row) => (row.id === record.id && row.score === record.score && row.isWon === record.isWon ? { ...row, isSent: true } : row)));
      }
    }).catch(() => {}); // нет связи: попробуем в следующий раз
    return sending;
  }

  function write(rows) {
    save(STORAGE_KEY, JSON.stringify(rows.slice(0, LIMIT)));
  }

  function fill(rows) {
    byId('records-list').replaceChildren(...rows.map((record, i) => createRow(record, i + 1)));
    byId('records-table').hidden = rows.length === 0;
    byId('records-empty').hidden = rows.length > 0;
  }

  // Сначала показывает свои игры, а когда придёт ответ — общую таблицу
  async function show() {
    const note = byId('records-note');
    fill(read());
    note.textContent = isOnline ? 'Загружаю общую таблицу…' : 'Здесь игры из этого браузера.';
    menu.hidden = true;
    screen.hidden = false;
    screen.scrollTop = 0;
    byId('close-records').focus({ preventScroll: true });
    if (!isOnline) return;
    await sync();
    try {
      fill(await fetchRecords());
      note.textContent = 'Общая таблица: здесь все, кто играл.';
    } catch {
      note.textContent = 'Нет связи с общей таблицей. Здесь игры из этого браузера, они отправятся позже.';
    }
  }

  function hide() {
    screen.hidden = true;
    menu.hidden = false;
    open.focus();
  }

  open.addEventListener('click', show);
  byId('close-records').addEventListener('click', hide);
  window.addEventListener('keydown', (event) => {
    if (event.code === 'Escape' && !screen.hidden) hide();
  });

  sync();

  return {
    getName,

    // Записывает игру. Уровни, пройденные подряд, — одна игра с одним id, в таблице остаётся лучший её результат.
    // Возвращает место в таблице и лучший счёт до этой игры. onPlace получит то же самое из общей таблицы, когда она ответит
    add(record, onPlace) {
      const rows = read();
      const index = rows.findIndex(({ id }) => id === record.id);
      const [old] = index < 0 ? [] : rows.splice(index, 1);
      const best = rows[0]?.score ?? 0;
      const isBetter = !old || record.score > old.score || (record.score === old.score && record.isWon);
      const kept = isBetter ? { ...record, date: Date.now() } : old;
      rows.push(kept);
      rows.sort((a, b) => b.score - a.score);
      write(rows);
      lastId = record.id;
      sync().then(() => isOnline && onPlace && fetchRecords()).then((all) => {
        const index = all ? all.findIndex(({ id }) => id === record.id) : -1;
        if (index >= 0) onPlace({ place: index + 1, count: all.length, best: all.find(({ id }) => id !== record.id)?.score ?? 0 });
      }).catch(() => {});
      return { place: rows.indexOf(kept) + 1, count: rows.length, best };
    },
  };
}
