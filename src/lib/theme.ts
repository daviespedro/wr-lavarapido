export type Theme = 'dark' | 'light';
const KEY = 'wr-theme';

export function readTheme(): Theme {
  try { return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark'; } catch { return 'dark'; }
}

export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#f3f4f6' : '#09090b');
  try { localStorage.setItem(KEY, theme); } catch { /* sem armazenamento: o tema vale só nesta sessão */ }
}
