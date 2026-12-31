// Память браузера между запусками. Если она отключена, игра просто ничего не запоминает.

export function load(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

export function save(key, value) {
  try { localStorage.setItem(key, value); } catch { /* память браузера отключена */ }
}
