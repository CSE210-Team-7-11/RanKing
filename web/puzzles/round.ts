export const board = document.querySelector<HTMLDivElement>('#board')!;
const status = document.querySelector<HTMLElement>('#message')!;
const count = document.querySelector<HTMLOutputElement>('#count')!;
const mode = document.querySelector<HTMLButtonElement>('#mode')!;
const metric = document.querySelector<HTMLElement>('#metric')!;

/** Controls shared by one round in the sandboxed game frame. */
export function round(timed: boolean, instructions: string) {
  const day = new Date().toISOString().slice(0, 10);
  let moves = 0;
  let ended = false;
  let start: number | undefined;
  const elapsed = () => start === undefined ? 0 : Math.floor((performance.now() - start) / 1000);
  function display() {
    const seconds = elapsed();
    count.value = timed ? Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') : String(moves);
  }
  status.textContent = instructions;
  metric.textContent = timed ? 'Time' : 'Moves';
  display();
  const timer = timed ? window.setInterval(display, 250) : undefined;
  return {
    day,
    get ended() { return ended; },
    move() {
      start ??= performance.now();
      moves++;
      display();
    },
    message(text: string) { status.textContent = text; },
    toggle(label: string, change: (active: boolean) => void) {
      mode.textContent = label;
      mode.hidden = false;
      mode.setAttribute('aria-pressed', 'false');
      mode.onclick = () => {
        const active = mode.getAttribute('aria-pressed') !== 'true';
        mode.setAttribute('aria-pressed', String(active));
        change(active);
      };
    },
    finish(text: string, won = true) {
      if (ended) return;
      ended = true;
      clearInterval(timer);
      display();
      status.textContent = text;
      mode.disabled = true;
      for (const button of board.querySelectorAll('button')) button.disabled = true;
      if (won) window.parent.postMessage({ type: 'game-score', gameInfo: day, value: timed ? elapsed() : moves }, '*');
    },
  };
}

export type Round = ReturnType<typeof round>;

/** Reproduce a puzzle from its UTC day. */
export function randomFor(day: string) {
  let seed = Number(day.replaceAll('-', ''));
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function square(label: string, click: () => void) {
  const cell = document.createElement('button');
  cell.type = 'button';
  cell.setAttribute('aria-label', label);
  cell.onclick = click;
  board.append(cell);
  return cell;
}
