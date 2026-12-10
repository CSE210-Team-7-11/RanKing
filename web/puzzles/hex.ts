import { board, randomFor, round } from './round.ts';

const directions = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]] as const;
const svgNs = 'http://www.w3.org/2000/svg';

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attributes: Record<string, string>) {
  const el = document.createElementNS(svgNs, tag);
  for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
  return el;
}

function neighbor(i: number, side: number) {
  const [dq, dr] = directions[side]!;
  const q = i % 4 + dq, r = Math.floor(i / 4) + dr;
  return q >= 0 && q < 4 && r >= 0 && r < 4 ? 4 * r + q : -1;
}

/** Rotate the pipe ends until a connected path reaches the OUT terminal. */
export function hexPaths() {
  const game = round(false, 'Connect IN to OUT. Select a tile to turn it.');
  const random = randomFor(game.day);
  const steps = [0, 0, 0, 1, 1, 1];
  for (let i = steps.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [steps[i], steps[j]] = [steps[j]!, steps[i]!];
  }
  const pipes = Array.from({ length: 16 }, () => [0, 1 + Math.floor(random() * 4)]);
  let here = 0;
  pipes[here] = [];
  for (const step of steps) {
    pipes[here]!.push(step);
    here = neighbor(here, step);
    pipes[here] = [(step + 3) % 6];
  }
  const turns = pipes.map(() => Math.floor(random() * 6));
  const sides = (i: number) => pipes[i]!.map(d => (d + turns[i]!) % 6);
  function powered() {
    const connected = new Set([0]);
    for (const i of connected) {
      for (const d of sides(i)) {
        const next = neighbor(i, d);
        if (next >= 0 && sides(next).includes((d + 3) % 6)) connected.add(next);
      }
    }
    return connected;
  }
  if (powered().has(15)) {
    // At the top-left terminal its only pipe can face outside the grid.
    turns[0] = (9 - pipes[0]![0]!) % 6;
  }

  board.className = 'hex-board';
  const drawing = svg('svg', { viewBox: '0 0 405 270', 'aria-label': 'Hex pipe grid' });
  board.append(drawing);
  let reverse = false;
  game.toggle('Turn counterclockwise', active => { reverse = active; });
  const radius = 35, width = radius * Math.sqrt(3);
  const outline = Array.from({ length: 6 }, (_, i) => {
    const a = (i - .5) * Math.PI / 3;
    return (Math.cos(a) * radius) + ',' + (Math.sin(a) * radius);
  }).join(' ');
  const tiles = pipes.map((_, i) => {
    const x = 34 + width * (i % 4 + Math.floor(i / 4) / 2);
    const y = 51 + 1.5 * radius * Math.floor(i / 4);
    const group = svg('g', { transform: 'translate(' + x + ' ' + y + ')', role: 'button', tabindex: '0' });
    const pipe = svg('path', {});
    group.append(svg('polygon', { points: outline }), pipe);
    if (i === 0 || i === 15) {
      const text = svg('text', { y: i === 0 ? '-36' : '47' });
      text.textContent = i === 0 ? 'IN' : 'OUT'; group.append(text);
    }
    const rotate = () => {
      if (game.ended) return;
      game.move();
      turns[i] = (turns[i]! + (reverse ? 5 : 1)) % 6;
      paint();
      if (powered().has(15)) game.finish('Both terminals are connected!');
    };
    group.onclick = rotate;
    group.onkeydown = e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); rotate(); }
    };
    drawing.append(group);
    return { group, pipe };
  });
  function paint() {
    const connected = powered();
    const names = ['east','southeast','southwest','west','northwest','northeast'];
    tiles.forEach(({ group, pipe }, i) => {
      const exits = sides(i);
      group.dataset.powered = String(connected.has(i));
      group.setAttribute('aria-label', 'Tile ' + (i + 1) + ', ' + exits.map(d => names[d]).join(' and ') + (connected.has(i) ? ', powered' : ''));
      pipe.setAttribute('d', exits.map(d => 'M0 0 L' + (width / 2 * Math.cos(d * Math.PI / 3)) + ' ' + (width / 2 * Math.sin(d * Math.PI / 3))).join(' '));
    });
  }
  paint();
}
