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
    const title = card.querySelector<HTMLElement>('[data-game-title]');
    const creator = card.querySelector<HTMLElement>('[data-game-creator]');

    if (!cover || !playLink || !title || !creator) {
      throw new Error('The library game template is missing required fields.');
    }

    cover.src = entry.coverUri;
    playLink.href = gameLink(entry);
    cover.alt = `Cover for ${entry.title}`;
    playLink.setAttribute('aria-label', 'Play ' + entry.title);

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

const ids = Object.keys(localStorage)
  .filter(key => key.startsWith('library:'))
  .map(key => key.slice('library:'.length));
const empty = ids.length === 0;
requiredElement<HTMLElement>('.empty-library').hidden = !empty;
requiredElement<HTMLElement>('.page-header-tools').hidden = empty;
requiredElement<HTMLElement>('[aria-labelledby="games-heading"]').hidden = empty;
if (empty) {
  requiredElement('.empty-library h2').textContent = nextMessage('library:empty', emptyLibraryMessages);
} else {
  searchInput.disabled = true;
  libraryStatus.textContent = 'Loading games...';
  void Promise.allSettled(ids.map(getGame)).then(results => {
    library = results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
    searchInput.disabled = !library.length;
    renderLibrary(library);
    if (library.length < ids.length) libraryStatus.textContent = 'Some games could not load. Refresh to try again.';
  });
}

searchInput.addEventListener('input', () => {
  const query = searchInput.value.trim().toLocaleLowerCase();
  const filtered = library.filter(({ title, author }) =>
    `${title} ${author}`.toLocaleLowerCase().includes(query),
  );
  renderLibrary(filtered);
});
