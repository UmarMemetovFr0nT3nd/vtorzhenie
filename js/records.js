// Две таблицы рекордов, для уровней и для выживания: кто играл и сколько набрал. Хранится в памяти этого браузера,
// а если в online.js указана база, то ещё и в общей таблице для всех игроков.
import { fetchRecords, isOnline, sendRecord } from './online.js';
import { load, save } from './storage.js';

const NAME_KEY = 'object7.name';
const NO_NAME = 'Игрок';
const LIMIT = 200;   // столько игр помнит таблица, самые слабые забываются
const LAST_LEVEL = 3;
const DIFFICULTIES = { easy: 'Лёгкая', normal: 'Обычная', hard: 'Сложная' };

// Одна таблица: storageKey — где лежит в браузере, path — где в общей базе
function createTable(storageKey, path) {
  let lastId = null; // последняя игра выделена в таблице

  // Другая вкладка могла что-то записать, поэтому каждый раз читаем заново
  function read() {
    try {
      const rows = JSON.parse(load(storageKey) ?? '[]');
      return Array.isArray(rows) ? rows : [];
    } catch {
      return [];
    }
  }

  function write(rows) {
    save(storageKey, JSON.stringify(rows.slice(0, LIMIT)));
  }

  // Отправляет в общую таблицу всё, что туда ещё не попало, например из-за пропавшего интернета
  let sending = Promise.resolve();
  const refused = new Set(); // что база не приняла: до следующего запуска игры не повторяем
  function sync() {
    if (!isOnline) return sending;
    sending = sending.then(async () => {
      for (const record of read().filter(({ id, score, isSent }) => !isSent && !refused.has(`${id} ${score}`))) {
        if (!await sendRecord(path, record)) {
          refused.add(`${record.id} ${record.score}`);
          continue;
        }
        // Пока запись отправлялась, результат мог вырасти: тогда отправим ещё раз
        write(read().map((row) => (row.id === record.id && row.score === record.score && row.isWon === record.isWon ? { ...row, isSent: true } : row)));
      }
    }).catch(() => {}); // нет связи: попробуем в следующий раз
    return sending;
  }

  sync();

  return {
    read,
    sync,
    fetchAll: () => fetchRecords(path),
    isLast: ({ id }) => id === lastId,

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
      sync().then(() => isOnline && onPlace && fetchRecords(path)).then((all) => {
        const index = all ? all.findIndex(({ id }) => id === record.id) : -1;
        if (index >= 0) onPlace({ place: index + 1, count: all.length, best: all.find(({ id }) => id !== record.id)?.score ?? 0 });
      }).catch(() => {});
      return { place: rows.indexOf(kept) + 1, count: rows.length, best };
    },
  };
}

export function createRecords() {
  const byId = (id) => document.getElementById(id);
  const menu = byId('menu');
  const screen = byId('records');
  const open = byId('open-records');
  const nameInput = byId('player-name');
  const tabs = [...document.querySelectorAll('input[name="records-mode"]')];
  const tables = {
    levels: createTable('object7.records', 'records'),
    survival: createTable('object7.survival', 'survival'),
  };
  let shown = 'levels';

  nameInput.value = load(NAME_KEY) ?? '';
  nameInput.addEventListener('input', () => save(NAME_KEY, nameInput.value.trim()));
  nameInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') byId('play').focus();
  });

  const getName = () => nameInput.value.trim() || NO_NAME;

  function describe({ level, wave, isWon }) {
    if (!level) return `Волна ${wave}`;
    if (isWon) return level === LAST_LEVEL ? 'Игра пройдена' : `Уровень ${level} пройден`;
    return `Уровень ${level}, волна ${wave}`;
  }

  function createRow(record, place) {
    const row = document.createElement('tr');
    row.classList.toggle('is-last', tables[shown].isLast(record));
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

  function fill(rows) {
    byId('records-list').replaceChildren(...rows.map((record, i) => createRow(record, i + 1)));
    byId('records-table').hidden = rows.length === 0;
    byId('records-empty').hidden = rows.length > 0;
  }

  // mode — какую таблицу показать: 'levels' или 'survival'. Сначала видны свои игры, а когда придёт ответ — общая таблица
  async function show(mode) {
    const note = byId('records-note');
    const table = tables[mode];
    shown = mode;
    tabs.find((input) => input.value === mode).checked = true;
    byId('records-title').textContent = mode === 'survival' ? 'Рекорды выживания' : 'Рекорды';
    fill(table.read());
    note.textContent = isOnline ? 'Загружаю общую таблицу…' : 'Здесь игры из этого браузера.';
    if (!isOnline) return;
    await table.sync();
    try {
      const rows = await table.fetchAll();
      if (shown !== mode) return; // пока ждали ответ, открыли другую таблицу
      fill(rows);
      note.textContent = 'Общая таблица: здесь все, кто играл.';
    } catch {
      if (shown === mode) note.textContent = 'Нет связи с общей таблицей. Здесь игры из этого браузера, они отправятся позже.';
    }
  }

  // Открывается таблица того режима, который выбран в меню
  function openScreen() {
    menu.hidden = true;
    screen.hidden = false;
    show(document.querySelector('input[name="mode"]:checked').value);
    screen.scrollTop = 0;
    byId('close-records').focus({ preventScroll: true });
  }

  function hide() {
    screen.hidden = true;
    menu.hidden = false;
    open.focus();
  }

  open.addEventListener('click', openScreen);
  for (const input of tabs) input.addEventListener('change', () => show(input.value));
  byId('close-records').addEventListener('click', hide);
  window.addEventListener('keydown', (event) => {
    if (event.code === 'Escape' && !screen.hidden) hide();
  });

  return { getName, ...tables };
}
