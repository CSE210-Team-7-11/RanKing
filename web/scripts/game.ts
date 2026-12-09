import { account, request } from './account.ts';
import { getCatalog, getGame, scoreRoute, type CatalogGame } from './games.ts';
import { formatScore, guestKey, guestTimes } from './scores.ts';

const frame = document.querySelector<HTMLIFrameElement>('#game-frame')!;
const loading = document.querySelector<HTMLElement>('#game-loading')!;
const result = document.querySelector<HTMLElement>('#result')!;
const date = document.querySelector('time')!;
const dayLength = 86_400_000;
let puzzleDay: number | undefined;

function showDay(day: Date) {
  date.dateTime = day.toISOString().slice(0, 10);
  date.textContent = day.toLocaleDateString('en-US', { dateStyle: 'full', timeZone: 'UTC' });
}

showDay(new Date());

let game: CatalogGame;

async function launch() {
  const id = new URLSearchParams(location.search).get('gid') || (await getCatalog())[0]?.id;
  if (!id) throw new Error('No games available');
  game = await getGame(id);
  document.title = game.title + ' | RanKing';
  document.querySelector('h1')!.textContent = frame.title = game.title;
  document.querySelector<HTMLAnchorElement>('.standings')!.href = 'leaderboard.html?gid=' + encodeURIComponent(id);
  if (game.howToPlay) {
    const help = document.querySelector('details')!;
    help.querySelector('p')!.textContent = game.howToPlay;
    help.hidden = false;
  }
  const url = new URL(game.uri, location.origin);
  if (url.origin !== location.origin || !['http:', 'https:'].includes(url.protocol)) throw new Error('Unexpected game origin');
  frame.addEventListener('load', () => { loading.hidden = true; }, { once: true });
  frame.src = url.href;
}

launch().catch(() => {
  loading.hidden = true;
  frame.hidden = true;
  result.textContent = 'The game could not load. Check the game server and refresh the page.';
});

window.addEventListener('message', async event => {
  // A sandboxed game has an opaque origin. Only accept results from this frame.
  if (event.source !== frame.contentWindow || event.origin !== 'null') return;
  let data = event.data;
  if (game?.id === 'sudoku') {
    if (data?.type === 'sudoku-started') {
      const currentDay = Math.floor(Date.now() / dayLength);
      if (data.seed !== currentDay && data.seed !== currentDay - 1) return;
      puzzleDay = data.seed;
      showDay(new Date(data.seed * dayLength));
      return;
    }
    if (data?.type !== 'sudoku-solved' || puzzleDay === undefined || data.seed !== puzzleDay ||
        !Number.isSafeInteger(data.scoreSeconds) || data.scoreSeconds < 0) return;
    puzzleDay = undefined;
    data = { type: 'game-score', value: data.scoreSeconds, gameInfo: date.dateTime };
  }
  if (!game || data?.type !== 'game-score' || !Number.isFinite(data.value) ||
      typeof data.gameInfo !== 'string') return;
  const attempt = { value: data.value, gameInfo: data.gameInfo };
  const score = formatScore(game.scoreType, attempt.value);
  result.textContent = 'Saving your score of ' + score + '...';
  try {
    const player = await account;
    if (player === undefined) {
      result.textContent = 'You scored ' + score + '. Your account was unavailable. Score not saved.';
      return;
    }
    if (player) {
      const response = await request('scores/' + scoreRoute(game), { ...attempt, userId: player.id });
      if (!response.ok) throw new Error();
      result.textContent = score + ' submitted. See the leaderboard for your rank.';
    } else {
      localStorage.setItem(guestKey, JSON.stringify([{ ...attempt, gameId: game.id, type: game.scoreType, submittedAt: new Date().toISOString() }, ...guestTimes()]));
      result.textContent = score + ' saved to your guest profile on this device.';
    }
  } catch {
    result.textContent = 'We could not confirm that your score of ' + score + ' was saved.';
  }
});
