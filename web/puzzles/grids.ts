import { board, randomFor, round, square } from './round.ts';

/** Describe consecutive filled cells in a row or column. */
function runs(line: boolean[]) {
  return line.map(on => on ? '1' : '0').join('').match(/1+/g)?.map(run => run.length).join(' ') ?? '0';
}

export function nonogram() {
  const game = round(true, 'Ink squares to match the clues.');
  const random = randomFor(game.day);
  const patterns = [
    ['01110','10001','10101','10001','01110'],
    ['00100','01110','11111','00100','00100'],
    ['01010','11111','11111','01110','00100'],
    ['11100','10100','11111','00101','00111'],
  ];
  let target = patterns[Math.floor(random() * patterns.length)]!.map(row => [...row].map(ch => ch === '1'));
  if (random() < .5) target = target.map(row => row.toReversed());
  if (random() < .5) target.reverse();
  const lines = (grid: boolean[][]) => [...grid, ...grid[0]!.map((_, i) => grid.map(row => row[i]!))].map(runs);
  const clues = lines(target);
  const marks = Array<number>(25).fill(0);
  const cells: HTMLButtonElement[] = [];
  let cross = false;
  game.toggle('Mark blank', active => { cross = active; });
  board.style.gridTemplateColumns = '1.15fr repeat(5, 1fr)';
  function clue(text: string) {
    const label = document.createElement('span');
    label.className = 'clue'; label.textContent = text; board.append(label);
  }
  function mark(i: number, blank: boolean) {
    if (game.ended) return;
    game.move();
    const brush = blank ? -1 : 1;
    const value = marks[i] === brush ? 0 : brush;
    marks[i] = value;
    const cell = cells[i]!;
    cell.className = value === 1 ? 'ink' : value === -1 ? 'cross' : '';
    cell.textContent = value === -1 ? '×' : '';
    cell.setAttribute('aria-label', position(i) + ', ' + (value === 1 ? 'filled' : value === -1 ? 'crossed' : 'empty'));
    const grid = target.map((row, y) => row.map((_, x) => marks[y * 5 + x] === 1));
    if (lines(grid).every((line, index) => line === clues[index])) game.finish('Picture complete!');
  }
  const position = (i: number) => 'Row ' + (Math.floor(i / 5) + 1) + ', column ' + (i % 5 + 1);
  clue('');
  clues.slice(5).forEach(line => clue(line.replaceAll(' ', '\n')));
  for (let i = 0; i < 25; i++) {
    if (i % 5 === 0) clue(clues[i / 5]!);
    const cell = square(position(i) + ', empty', () => mark(i, cross));
    cell.oncontextmenu = e => { e.preventDefault(); mark(i, true); };
    cells.push(cell);
  }
}

export function lightsOut() {
  const game = round(false, 'Turn off every light.');
  const random = randomFor(game.day);
  const lights = Array<boolean>(25).fill(false);
  function flip(i: number) {
    for (const j of [i, i - 5, i + 5, i % 5 ? i - 1 : -1, i % 5 < 4 ? i + 1 : -1]) {
      if (j >= 0 && j < 25) lights[j] = !lights[j];
    }
  }
  // Scrambling with legal presses guarantees that replaying them solves the board.
  for (let i = 0; i < 25; i++) if (random() < .34) flip(i);
  if (!lights.some(Boolean)) flip(12);
  board.style.gridTemplateColumns = 'repeat(5, 1fr)';
  const cells = lights.map((_, i) => square('', () => {
    if (game.ended) return;
    game.move(); flip(i); paint();
    if (!lights.some(Boolean)) game.finish('Lights out!');
  }));
  function paint() {
    cells.forEach((cell, i) => {
      cell.className = lights[i] ? 'light' : 'dark';
      cell.textContent = lights[i] ? '●' : '·';
      cell.setAttribute('aria-label', 'Row ' + (1 + Math.floor(i / 5)) + ', column ' + (1 + i % 5) + (lights[i] ? ', lit' : ', off'));
      cell.setAttribute('aria-pressed', String(lights[i]));
    });
  }
  paint();
}
