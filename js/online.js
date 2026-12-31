// Общая таблица рекордов в бесплатной базе Firebase. Если адрес стереть, рекорды останутся только в браузере игрока.
// Что можно записывать в базу, проверяют правила из файла firebase-rules.json

const DATABASE = 'https://vtorzhenie-default-rtdb.europe-west1.firebasedatabase.app';

const TIMEOUT = 8000;
const LIMIT = 100;   // столько лучших игр показываем

const url = (path) => `${DATABASE}/${path}.json`;

export const isOnline = Boolean(DATABASE);

// Все игры таблицы table, начиная с лучшей: 'records' — уровни, 'survival' — выживание
export async function fetchRecords(table) {
  const query = new URLSearchParams({ orderBy: '"score"', limitToLast: LIMIT });
  const response = await fetch(`${url(table)}?${query}`, { signal: AbortSignal.timeout(TIMEOUT) });
  if (!response.ok) throw new Error(`База ответила ${response.status}`);
  const rows = Object.entries(await response.json() ?? {}).map(([id, record]) => ({ id, ...record }));
  return rows.sort((a, b) => b.score - a.score);
}

// Возвращает false, если база запись не приняла. У выживания нет полей level и isWon
export async function sendRecord(table, { id, name, score, level, wave, difficulty, isWon }) {
  const response = await fetch(url(`${table}/${id}`), {
    method: 'PUT',
    body: JSON.stringify({ name, score, level, wave, difficulty, isWon, date: { '.sv': 'timestamp' } }),
    signal: AbortSignal.timeout(TIMEOUT),
    keepalive: true, // дойдёт, даже если вкладку сразу закрыли
  });
  return response.ok;
}
