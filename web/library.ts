interface LibraryEntry {
  id: string;
  title: string;
  creator: string;
}

export {};

const demoLibrary: LibraryEntry[] = [
  { id: '0', title: 'Sudoku', creator: 'RanKing' },
  { id: '1', title: 'Game title', creator: 'Game creator' },
  { id: '2', title: 'Game title', creator: 'Game creator' },
];

function requiredElement<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) {
    throw new Error(`The library page is missing the required element: ${selector}`);
  }
  return element;
}

const gameGrid = requiredElement<HTMLUListElement>('[data-game-grid]');
const gameTemplate = requiredElement<HTMLTemplateElement>('#game-card-template');
const searchInput = requiredElement<HTMLInputElement>('#library-search');
const libraryStatus = requiredElement<HTMLElement>('.library-status');

function renderLibrary(entries: LibraryEntry[]): void {
  gameGrid.replaceChildren();

  for (const entry of entries) {
    const card = gameTemplate.content.cloneNode(true) as DocumentFragment;
    const cover = card.querySelector<HTMLImageElement>('[data-game-cover]');
    const playLink = card.querySelector<HTMLAnchorElement>('[data-game-play]');
    const title = card.querySelector<HTMLElement>('[data-game-title]');
    const creator = card.querySelector<HTMLElement>('[data-game-creator]');

    if (!cover || !playLink || !title || !creator) {
      throw new Error('The library game template is missing required fields.');
    }

    cover.alt = `Cover for ${entry.title}`;
    playLink.href = `games/${encodeURIComponent(entry.id)}`;
    playLink.addEventListener('click', event => event.preventDefault());
    title.textContent = entry.title;
    creator.textContent = entry.creator;
    gameGrid.append(card);
  }

  libraryStatus.textContent = entries.length === 0 ? 'No games match your search.' : '';
}

renderLibrary(demoLibrary);

searchInput.addEventListener('input', () => {
  const query = searchInput.value.trim().toLocaleLowerCase();
  const filtered = demoLibrary.filter(({ title, creator }) =>
    `${title} ${creator}`.toLocaleLowerCase().includes(query),
  );
  renderLibrary(filtered);
});
