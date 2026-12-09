import { gameLink, getGame, type CatalogGame } from './scripts/games.ts';

let library: CatalogGame[] = [];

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

const emptyLibraryMessages = [
  "I ain't got no games.",
  "I'd show you my games if I had any.",
  'All this shelf space and zero games.',
  'My entire game collection fits right here.',
];

const noMatchMessages = [
  'No matches. I even checked under the couch.',
  'No matches. Have you tried turning the search off and on again?',
  "Couldn't find that one. I checked twice.",
  'Zero matches. A new personal best!',
];

function nextMessage(key: string, messages: string[]): string {
  const index = Number(sessionStorage.getItem(key)) % messages.length;
  sessionStorage.setItem(key, String(index + 1));
  return messages[index]!;
}

function renderLibrary(entries: CatalogGame[]): void {
  gameGrid.replaceChildren();

  for (const entry of entries) {
    const card = gameTemplate.content.cloneNode(true) as DocumentFragment;
    const cover = card.querySelector<HTMLImageElement>('[data-game-cover]');
    const playLink = card.querySelector<HTMLAnchorElement>('[data-game-play]');
    const remove = card.querySelector<HTMLButtonElement>('[data-game-remove]');
    const title = card.querySelector<HTMLElement>('[data-game-title]');
    const creator = card.querySelector<HTMLElement>('[data-game-creator]');

    if (!cover || !playLink || !remove || !title || !creator) {
      throw new Error('The library game template is missing required fields.');
    }

    cover.src = entry.coverUri;
    playLink.href = gameLink(entry);
    cover.alt = `Cover for ${entry.title}`;
    playLink.setAttribute('aria-label', 'Play ' + entry.title);

    remove.setAttribute('aria-label', 'Remove ' + entry.title + ' from library');
    remove.onclick = () => {
      const index = Array.from(gameGrid.querySelectorAll('[data-game-remove]')).indexOf(remove);
      localStorage.removeItem('library:' + entry.id);
      library = library.filter(game => game.id !== entry.id);
      ids.delete(entry.id);
      if (!ids.size) {
        gameGrid.replaceChildren();
        showEmptyLibrary();
        requiredElement<HTMLAnchorElement>('.empty-library a').focus();
        return;
      }
      filterLibrary();
      const remaining = gameGrid.querySelectorAll<HTMLButtonElement>('[data-game-remove]');
      (remaining[index] ?? remaining[index - 1] ?? searchInput).focus();
    };

    title.textContent = entry.title;
    creator.textContent = entry.author;
    gameGrid.append(card);
  }

  if (entries.length) {
    libraryStatus.textContent = '';
  } else if (!libraryStatus.textContent) {
    libraryStatus.textContent = nextMessage('library:no-match', noMatchMessages);
  }
}

function showEmptyLibrary() {
  requiredElement<HTMLElement>('.page-header-tools').hidden = true;
  requiredElement<HTMLElement>('[aria-labelledby="games-heading"]').hidden = true;
  requiredElement<HTMLElement>('.empty-library').hidden = false;
  requiredElement('.empty-library h2').textContent = nextMessage('library:empty', emptyLibraryMessages);
}

const ids = new Set(Object.keys(localStorage)
  .filter(key => key.startsWith('library:'))
  .map(key => key.slice('library:'.length)));
if (!ids.size) {
  showEmptyLibrary();
} else {
  requiredElement<HTMLElement>('.page-header-tools').hidden = false;
  requiredElement<HTMLElement>('[aria-labelledby="games-heading"]').hidden = false;
  searchInput.disabled = true;
  libraryStatus.textContent = 'Loading games...';
  void Promise.allSettled([...ids].map(getGame)).then(results => {
    library = results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
    searchInput.disabled = !library.length;
    renderLibrary(library);
    if (library.length < ids.size) libraryStatus.textContent = 'Some games could not load. Refresh to try again.';
  });
}

function filterLibrary() {
  const query = searchInput.value.trim().toLocaleLowerCase();
  const filtered = library.filter(({ title, author }) =>
    `${title} ${author}`.toLocaleLowerCase().includes(query),
  );
  renderLibrary(filtered);
}

searchInput.addEventListener('input', filterLibrary);
