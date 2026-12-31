// Общая таблица рекордов в бесплатной базе Firebase. Пока адрес пустой, рекорды хранятся только в этом браузере.
// Что можно записывать в базу, проверяют правила из файла firebase-rules.json

const DATABASE = ''; // адрес базы, например 'https://название-default-rtdb.europe-west1.firebasedatabase.app'

const TIMEOUT = 8000;
const LIMIT = 100;   // столько лучших игр показываем

const url = (path) => `${DATABASE}/${path}.json`;

export const isOnline = Boolean(DATABASE);

// Все игры, начиная с лучшей
export async function fetchRecords() {
  const query = new URLSearchParams({ orderBy: '"score"', limitToLast: LIMIT });
  const response = await fetch(`${url('records')}?${query}`, { signal: AbortSignal.timeout(TIMEOUT) });
  if (!response.ok) throw new Error(`База ответила ${response.status}`);
  const rows = Object.entries(await response.json() ?? {}).map(([id, record]) => ({ id, ...record }));
  return rows.sort((a, b) => b.score - a.score);
}

// Возвращает true, если повторять отправку не нужно: запись принята или отклонена правилами
export async function sendRecord({ id, name, score, level, wave, difficulty, isWon }) {
  const response = await fetch(url(`records/${id}`), {
    method: 'PUT',
    body: JSON.stringify({ name, score, level, wave, difficulty, isWon, date: { '.sv': 'timestamp' } }),
    signal: AbortSignal.timeout(TIMEOUT),
    keepalive: true, // дойдёт, даже если вкладку сразу закрыли
  });
  return response.ok || (response.status >= 400 && response.status < 500);
}
