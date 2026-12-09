import type { User } from '../src/shared/scores.ts';
import { showFriends, showRelationship } from './scripts/friends.ts';
import { account, request } from './scripts/account.ts';
import { populateGames, scoreRoute, type CatalogGame } from './scripts/games.ts';
import { formatScore, guestTimes, type GuestTime } from './scripts/scores.ts';

const body = document.querySelector('tbody')!;
const status = document.querySelector<HTMLElement>('#profile-status')!;
const more = document.querySelector<HTMLButtonElement>('#more')!;
const select = document.querySelector<HTMLSelectElement>('#score-filter')!;
const size = 10;
let games: CatalogGame[] = [];
let current = 0;
let guestHistory: GuestTime[] | undefined;

async function load(reset = false) {
  const game = games.find(entry => entry.id === select.value);
  if (!game) {
    status.textContent = 'No games available.';
    return;
  }
  const id = ++current;
  const start = reset ? 0 : body.rows.length;
  more.disabled = true;
  body.setAttribute('aria-busy', 'true');
  status.textContent = 'Loading scores...';
  if (reset) body.style.visibility = 'hidden';
  try {
    const user = await account;
    if (user === undefined) return;
    let scores: GuestTime[];
    if (user) {
      const path = 'users/' + user.id + '/' + scoreRoute(game);
      const response = await request(path + '?start=' + start + '&end=' + (start + size + 1));
      if (!response.ok) throw new Error();
      scores = await response.json();
    } else {
      // Guest times saved before the game selector was added all belong to Sudoku.
      if (reset || !guestHistory) guestHistory = guestTimes();
      scores = guestHistory.filter(score => (score.gameId ?? 'sudoku') === game.id &&
        (!score.type || score.type === game.scoreType)).slice(start, start + size + 1);
    }
    if (id !== current) return;
    if (reset) body.replaceChildren();
    for (const score of scores.slice(0, size)) {
      const row = body.insertRow();
      const date = new Date(score.submittedAt).toLocaleDateString();
      for (const value of [game.title, score.gameInfo, formatScore(game.scoreType, score.value), date]) {
        row.insertCell().textContent = value;
      }
    }
    more.hidden = scores.length <= size;
    status.textContent = body.rows.length ? '' : 'No scores yet for this game.';
  } catch {
    if (id === current) {
      if (reset) body.replaceChildren();
      status.textContent = 'Could not load your scores.';
    }
  } finally {
    if (id === current) {
      more.disabled = false;
      body.style.removeProperty('visibility');
      body.removeAttribute('aria-busy');
    }
  }
}

async function showProfile() {
  const user = await account;
  status.textContent = '';
  if (user === undefined) return;
  const target = new URLSearchParams(location.search).get('id');
  const avatar = document.querySelector<HTMLElement>('.profile-summary .avatar')!;
  if (target !== null && (!user || target !== String(user.id))) {
    document.querySelector('.user-profile')?.removeAttribute('aria-current');
    if (!/^[1-9]\d*$/.test(target)) {
      status.textContent = 'Player not found.';
      return;
    }
    status.textContent = 'Loading profile...';
    const response = await fetch('/api/v1/users/' + target);
    if (!response.ok) {
      status.textContent = response.status === 404 ? 'Player not found.' : 'Could not load this player.';
      return;
    }
    const player: User = await response.json();
    status.textContent = '';
    document.querySelector('#profile-name')!.textContent = player.username;
    avatar.style.backgroundColor = player.profilePicture ?? '';
    document.querySelector<HTMLElement>('.profile-description')!.hidden = true;
    document.querySelector<HTMLElement>('.guest-actions')!.hidden = true;
    document.querySelector<HTMLElement>('.profile-summary')!.hidden = false;
    const actions = document.querySelector<HTMLElement>('#relationship')!;
    actions.hidden = false;
    if (user) await showRelationship(player.id, actions);
    else {
      const link = document.createElement('a');
      link.href = 'signup.html?signin';
      link.textContent = 'Sign in to add a friend';
      actions.append(link);
    }
    return;
  }
  if (user) {
    avatar.style.backgroundColor = user.profilePicture ?? '';
    document.querySelector('#profile-name')!.textContent = user.username;
    document.querySelector('.profile-description')!.textContent = 'Connected to Bluesky';
    document.querySelector<HTMLElement>('.account-actions')!.hidden = false;
    document.querySelector<HTMLElement>('.guest-actions')!.hidden = true;
  }
  document.querySelector<HTMLElement>('.profile-summary')!.hidden = false;
  if (user) showFriends();
  status.textContent = 'Loading games...';
  try { games = await populateGames(select); }
  catch {
    status.textContent = 'Could not load games. Refresh to try again.';
    return;
  }
  document.querySelector<HTMLElement>('.scores')!.hidden = false;
  await load();
}

select.onchange = () => {
  more.hidden = true;
  void load(true);
};
more.onclick = () => { void load(); };
void showProfile().catch(() => { status.textContent = 'Could not load this profile.'; });
