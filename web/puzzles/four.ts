import { board, round, square } from './round.ts';

const width = 7, height = 6;
const columns = [3, 2, 4, 1, 5, 0, 6];
const lines: number[][] = [];
for (let r = 0; r < height; r++) for (let c = 0; c < width; c++) {
  for (const [dx, dy] of [[1,0],[0,1],[1,1],[-1,1]] as const) {
    const x = c + 3 * dx, y = r + 3 * dy;
    if (x < 0 || x >= width || y >= height) continue;
    lines.push(Array.from({length:4}, (_, k) => (r + k * dy) * width + c + k * dx));
  }
}

/** Play gold against a local opponent. Only a win submits a score. */
export function fourInARow() {
  const game = round(false, 'You play gold. Choose a column.');
  const discs = Array<number>(width * height).fill(0);
  const slots: HTMLSpanElement[] = [];
  let waiting = false;
  const winning = (side: number) => lines.find(line => line.every(i => discs[i] === side));
  function slot(col: number) {
    for (let row = height - 1; row >= 0; row--) if (!discs[row * width + col]) return row * width + col;
    return -1;
  }
  function choice() {
    let best = -Infinity, bestCol = -1;
    for (const c of columns) {
      const i = slot(c);
      if (i < 0) continue;
      discs[i] = 2;
      if (winning(2)) { discs[i] = 0; return c; }
      let score = 3 - Math.abs(c - 3);
      for (const line of lines) {
        const theirs = line.filter(k => discs[k] === 1).length;
        const ours = line.filter(k => discs[k] === 2).length;
        if (!theirs) score += ours ** 3;
        if (!ours) score -= theirs ** 3;
      }
      for (const response of columns) {
        const j = slot(response);
        if (j < 0) continue;
        discs[j] = 1;
        if (winning(1)) score -= 10000;
        discs[j] = 0;
      }
      discs[i] = 0;
      if (score > best) { best = score; bestCol = c; }
    }
    return bestCol;
  }
  function drop(col: number, side: number) {
    const i = slot(col);
    if (i < 0) return;
    discs[i] = side;
    slots[i]!.classList.add(side === 1 ? 'gold' : 'violet');
    const win = winning(side);
    if (win) {
      win.forEach(k => slots[k]!.classList.add('winning'));
      game.finish(side === 1 ? 'Four in a row. You win!' : 'Purple connects four. Try again?', side === 1);
    } else if (discs.every(Boolean)) game.finish('A draw. Try again?', false);
    update();
  }
  function play(c: number) {
    if (waiting || game.ended || slot(c) < 0) return;
    game.move(); waiting = true; drop(c, 1);
    if (game.ended) return;
    game.message('Purple is choosing a column...');
    setTimeout(() => {
      const col = choice();
      waiting = false;
      if (col >= 0) drop(col, 2);
      if (!game.ended) game.message('Your turn.');
    }, 380);
  }
  board.style.gridTemplateColumns = 'repeat(7, 1fr)';
  for (let c = 0; c < width; c++) {
    const button = square('', () => play(c));
    button.className = 'column';
    for (let r = 0; r < height; r++) {
      const disc = document.createElement('span');
      disc.className = 'disc'; button.append(disc);
      slots[r * width + c] = disc;
    }
  }
  function update() {
    const labels = ['empty','gold','purple'];
    [...board.querySelectorAll('button')].forEach((button, c) => {
      button.disabled = game.ended || slot(c) < 0;
      const stack = discs.filter((_, i) => i % width === c).reverse().filter(Boolean);
      button.setAttribute('aria-label', 'Column ' + (c + 1) + ', ' + (stack.map(n => labels[n]).join(', ') || 'empty'));
    });
  }
  update();
}
