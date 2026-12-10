import { nonogram, lightsOut } from './puzzles/grids.ts';
import { hexPaths } from './puzzles/hex.ts';
import { fourInARow } from './puzzles/four.ts';

const games = new Map([
  ['nonogram', nonogram], ['lights-out', lightsOut],
  ['hex-paths', hexPaths], ['four-in-a-row', fourInARow],
]);
const start = games.get(new URLSearchParams(location.search).get('game') ?? '');
if (start) start();
else document.querySelector('#message')!.textContent = 'Unknown game.';
document.querySelector<HTMLButtonElement>('#restart')!.onclick = () => location.reload();
