import { animateRanks } from './scripts/rank-motion.ts';
import { playerLink } from './scripts/friends.ts';
import type { LeaderboardResponse } from '../src/shared/scores.ts';
import { account, request } from './scripts/account.ts';
import { gameLink, populateGames, scoreRoute, type CatalogGame } from './scripts/games.ts';
import { formatScore } from './scripts/scores.ts';

const select = document.querySelector<HTMLSelectElement>('#game-select')!;
const play = document.querySelector<HTMLAnchorElement>('.store-link')!;
let games: CatalogGame[] = [];
const date = document.querySelector<HTMLInputElement>('#puzzle-date')!;
const friends = document.querySelector<HTMLInputElement>('#friends-toggle')!;
const body = document.querySelector<HTMLTableSectionElement>('.global-scores')!;
const nav = document.querySelector<HTMLElement>('.pagination')!;
const prev = nav.querySelector('button')!;
const next = nav.querySelectorAll('button')[1]!;
const size = 10;
let page = 0;
let current = 0;
let rendered = '';
let previousBoard = '';
let previousOrder: number[] = [];

function message(text: string) {
  rendered = '';
  nav.hidden = true;
  body.replaceChildren();
  const cell = body.insertRow().insertCell();
  cell.colSpan = 3;
  cell.textContent = text;
  cell.className = 'status';
}

async function load() {
  const id = ++current;
  const game = games.find(entry => entry.id === select.value);
  if (!game) {
    select.form?.removeAttribute('data-loading');
    return message('No games available.');
  }
  play.href = gameLink(game);
  play.textContent = 'Play ' + game.title;
  play.hidden = false;
  select.form?.removeAttribute('data-loading');
  const start = page * size;
  if (body.querySelector('.status')) message('Loading scores...');
  body.setAttribute('aria-busy', 'true');
  prev.disabled = next.disabled = true;
  try {
    const params = new URLSearchParams({ gameInfo: date.value, start: String(start), end: String(start + size + 1) });
    const path = 'scores/' + scoreRoute(game);
    const personal = friends.checked;
    let owner = 0;
    if (personal) {
      const user = await account;
      owner = user?.id ?? 0;
      if (id !== current) return;
      if (!user) return message(user === null ? "Sign in to see your friends' scores." : 'Could not verify your account.');
    }
    const response = personal
      ? await request(path + '/friends?' + params)
      : await fetch('/api/v1/' + path + '?' + params);
    if (personal && response.status === 404) {
      if (id === current) message('Friend standings are unavailable.');
      return;
    }
    if (!response.ok) throw new Error();
    const scores: LeaderboardResponse = await response.json();
    if (id !== current) return;
    if (!scores.length) return message(personal ? 'No friend scores yet.' : 'No scores yet for this date.');
    const key = JSON.stringify([game.id, game.scoreType, date.value, start, personal, owner]);
    const fingerprint = key + JSON.stringify(scores);
    if (fingerprint === rendered) {
      prev.disabled = page === 0;
      next.disabled = scores.length <= size;
      return;
    }
    let old = previousBoard === key ? previousOrder : [];
    const snapshot = 'ranking:last-board:' + (personal ? 'friends' : 'global');
    if (!old.length) {
      try {
        const cached = JSON.parse(sessionStorage.getItem(snapshot) ?? 'null');
        if (cached?.key === key && Array.isArray(cached.order) && cached.order.every(Number.isSafeInteger)) old = cached.order;
      } catch { /* Storage can be unavailable during private browsing. */ }
    }
    rendered = fingerprint;
    previousBoard = key;
    previousOrder = scores.slice(0, size).map(score => score.userId);
    try { sessionStorage.setItem(snapshot, JSON.stringify({ key, order: previousOrder })); } catch { /* The open page still tracks rank changes in memory. */ }
    body.replaceChildren();
    scores.slice(0, size).forEach((score, i) => {
      const row = body.insertRow();
      if (i + start === 0) row.className = 'winner';
      row.dataset.player = String(score.userId);
      row.insertCell().textContent = String(i + start + 1);
      row.insertCell().append(playerLink(score.user));
      row.insertCell().textContent = formatScore(game.scoreType, score.value);
    });
    animateRanks(body, old);
    void account.then(user => {
      if (!user || id !== current) return;
      for (const row of body.rows) {
        if (row.dataset.player === String(user.id)) row.setAttribute('aria-current', 'true');
      }
    });
    nav.hidden = page === 0 && scores.length <= size;
    prev.disabled = page === 0;
    next.disabled = scores.length <= size;
    nav.querySelector('p')!.textContent = 'Page ' + (page + 1);
  } catch {
    if (current === id) message('Could not load the leaderboard. Refresh to try again.');
  } finally {
    if (current === id) body.removeAttribute('aria-busy');
  }
}

function resetPage() {
  page = 0;
  if (!date.value) date.value = date.max;
  if (games.length) void load();
}

friends.checked = location.hash === '#friends';
date.value = date.max = new Date().toISOString().slice(0, 10);
select.onchange = date.onchange = resetPage;
friends.onchange = () => {
  const url = new URL(location.href);
  url.hash = friends.checked ? 'friends' : '';
  history.pushState(null, '', url);
  resetPage();
};
window.addEventListener('hashchange', () => {
  friends.checked = location.hash === '#friends';
  resetPage();
});
function refreshVisibleBoard() {
  if (!document.hidden && games.length && !body.hasAttribute('aria-busy')) void load();
}
document.addEventListener('visibilitychange', refreshVisibleBoard);
window.addEventListener('pageshow', event => { if (event.persisted) refreshVisibleBoard(); });
window.setInterval(refreshVisibleBoard, 10_000);
prev.onclick = () => { page--; void load(); };
next.onclick = () => { page++; void load(); };
message('Loading games...');
void populateGames(select).then(catalog => {
  games = catalog;
  void load();
}).catch(() => {
  select.add(new Option('Unavailable', ''));
  select.form?.removeAttribute('data-loading');
  message('The game catalog is unavailable.');
});
