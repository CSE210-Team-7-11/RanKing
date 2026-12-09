import { gameLink, getCatalog, type CatalogGame, type Review } from './scripts/games.ts';

const PAGE_SIZE = 25;
const REVIEW_PAGE_SIZE = 5;
let games: CatalogGame[] = [];

function requiredElement<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) {
    throw new Error(`The store page is missing the required element: ${selector}`);
  }
  return element;
}

const storeList = requiredElement<HTMLUListElement>('[data-store-list]');
const gameTemplate = requiredElement<HTMLTemplateElement>('#store-game-template');
const searchInput = requiredElement<HTMLInputElement>('#game-search');
const status = requiredElement<HTMLElement>('.store-status');
const storePagination = requiredElement<HTMLElement>('.store-pagination');
const previousStorePage = requiredElement<HTMLButtonElement>('[data-store-previous]');
const nextStorePage = requiredElement<HTMLButtonElement>('[data-store-next]');
const storePageLabel = requiredElement<HTMLElement>('[data-store-page]');
const dialog = requiredElement<HTMLDialogElement>('[data-game-dialog]');
const closeDialog = requiredElement<HTMLButtonElement>('[data-close-dialog]');
const dialogTitle = requiredElement<HTMLElement>('[data-dialog-title]');
const dialogAuthor = requiredElement<HTMLElement>('[data-dialog-author]');
const dialogRating = requiredElement<HTMLElement>('[data-dialog-rating]');
const dialogTags = requiredElement<HTMLUListElement>('[data-dialog-tags]');
const dialogDescription = requiredElement<HTMLElement>('[data-dialog-description]');
const dialogLibrary = requiredElement<HTMLButtonElement>('[data-dialog-library]');
const reviewStatus = requiredElement<HTMLElement>('[data-review-status]');
const reviewList = requiredElement<HTMLUListElement>('[data-review-list]');
const reviewPagination = requiredElement<HTMLElement>('.review-pagination');
const previousReviewPage = requiredElement<HTMLButtonElement>('[data-review-previous]');
const nextReviewPage = requiredElement<HTMLButtonElement>('[data-review-next]');
const reviewPageLabel = requiredElement<HTMLElement>('[data-review-page]');

let currentStorePage = 0;
let currentReviewPage = 0;
let visibleGames = games;
let selectedGame: CatalogGame | null = null;

function formattedRating(rating: number | null): string {
  return rating === null ? 'Not rated' : `${rating.toFixed(1)} / 5`;
}

function populateTags(list: HTMLUListElement, tags: string[]): void {
  list.replaceChildren(...tags.map(tag => {
    const item = document.createElement('li');
    item.textContent = tag;
    return item;
  }));
}

/** Update library membership without changing the player's saved scores. */
function setInLibrary(game: CatalogGame, added: boolean) {
  const key = 'library:' + game.id;
  if (added) localStorage.setItem(key, '1');
  else localStorage.removeItem(key);
  renderStore();
  status.textContent = game.title + (added ? ' added to your library.' : ' removed from your library.');
}

function renderStore(): void {
  const pageCount = Math.max(1, Math.ceil(visibleGames.length / PAGE_SIZE));
  currentStorePage = Math.min(currentStorePage, pageCount - 1);
  const pageGames = visibleGames.slice(
    currentStorePage * PAGE_SIZE,
    (currentStorePage + 1) * PAGE_SIZE,
  );
  storeList.replaceChildren();

  for (const game of pageGames) {
    const card = gameTemplate.content.cloneNode(true) as DocumentFragment;
    const article = card.querySelector<HTMLElement>('.store-game');
    const cover = card.querySelector<HTMLImageElement>('[data-game-cover]');
    const title = card.querySelector<HTMLElement>('[data-game-title]');
    const author = card.querySelector<HTMLElement>('[data-game-author]');
    const rating = card.querySelector<HTMLElement>('[data-game-rating]');
    const tags = card.querySelector<HTMLUListElement>('[data-game-tags]');
    const detailsButton = card.querySelector<HTMLButtonElement>('[data-open-details]');
    const addButton = card.querySelector<HTMLButtonElement>('[data-add-to-library]');

    if (!article || !cover || !title || !author || !rating || !tags || !detailsButton || !addButton) {
      throw new Error('The store game template is missing required fields.');
    }

    article.dataset.gameId = game.id;
    const play = article.querySelector<HTMLAnchorElement>('.action')!;
    play.textContent = 'Play ' + game.title;
    play.href = gameLink(game);
    cover.src = game.coverUri;
    cover.alt = `Cover for ${game.title}`;
    title.textContent = game.title;
    author.textContent = `By ${game.author}`;
    rating.textContent = `Average rating: ${formattedRating(game.rating)}`;
    populateTags(tags, game.tags);
    detailsButton.addEventListener('click', () => openGameDetails(game));
    const key = 'library:' + game.id;
    if (localStorage.getItem(key)) {
      addButton.textContent = 'In library';
      addButton.setAttribute('aria-label', 'Open library');
      addButton.onclick = () => location.assign('library.html');
    } else {
      addButton.textContent = '+ Add to library';
      addButton.onclick = () => {
        setInLibrary(game, true);
        storeList.querySelector<HTMLButtonElement>(`[data-game-id="${CSS.escape(game.id)}"] [data-add-to-library]`)?.focus();
      };
    }
    storeList.append(card);
  }

  storePagination.hidden = pageCount <= 1;
  storePageLabel.textContent = `Page ${currentStorePage + 1} of ${pageCount}`;
  previousStorePage.disabled = currentStorePage === 0;
  nextStorePage.disabled = currentStorePage >= pageCount - 1;
  status.textContent = visibleGames.length === 0
    ? (games.length ? 'No games match your search.' : 'No games in the store yet.')
    : '';
}

let reviewRequest = 0;

async function renderReviews(game: CatalogGame, page = 0) {
  const id = ++reviewRequest;
  const start = page * REVIEW_PAGE_SIZE;
  const canGoBack = !previousReviewPage.disabled;
  const canGoForward = !nextReviewPage.disabled;
  reviewStatus.textContent = 'Loading reviews...';
  reviewList.setAttribute('aria-busy', 'true');
  previousReviewPage.disabled = nextReviewPage.disabled = true;
  let reviews: Review[];
  try {
    const response = await fetch('/api/v1/games/' + encodeURIComponent(game.id) +
      '/reviews?start=' + start + '&end=' + (start + REVIEW_PAGE_SIZE + 1));
    if (!response.ok) throw new Error();
    reviews = await response.json();
    if (!Array.isArray(reviews)) throw new Error();
  } catch {
    if (id !== reviewRequest) return;
    reviewList.removeAttribute('aria-busy');
    previousReviewPage.disabled = !canGoBack;
    nextReviewPage.disabled = !canGoForward;
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.textContent = 'Try again';
    retry.onclick = () => { void renderReviews(game, page); };
    reviewStatus.replaceChildren('Could not load reviews. ', retry);
    return;
  }
  if (id !== reviewRequest) return;
  currentReviewPage = page;
  reviewStatus.textContent = '';
  reviewList.removeAttribute('aria-busy');
  reviewList.replaceChildren();
  if (reviews.length === 0) {
    const emptyState = document.createElement('li');
    emptyState.textContent = 'No reviews are available yet.';
    reviewList.append(emptyState);
  } else {
    for (const review of reviews.slice(0, REVIEW_PAGE_SIZE)) {
      const item = document.createElement('li');
      const heading = document.createElement('h4');
      const text = document.createElement('p');
      heading.textContent = `${review.author} — ${review.rating} / 5`;
      text.textContent = review.text;
      item.append(heading, text);
      reviewList.append(item);
    }
  }

  reviewPagination.hidden = !currentReviewPage && reviews.length <= REVIEW_PAGE_SIZE;
  reviewPageLabel.textContent = 'Page ' + (currentReviewPage + 1);
  previousReviewPage.disabled = currentReviewPage === 0;
  nextReviewPage.disabled = reviews.length <= REVIEW_PAGE_SIZE;
}

function openGameDetails(game: CatalogGame): void {
  selectedGame = game;
  currentReviewPage = 0;
  reviewList.replaceChildren();
  reviewPagination.hidden = true;
  previousReviewPage.disabled = nextReviewPage.disabled = true;
  dialogLibrary.textContent = localStorage.getItem('library:' + game.id) ? 'Remove from library' : 'Add to library';
  dialogTitle.textContent = game.title;
  dialogAuthor.textContent = `By ${game.author}`;
  dialogRating.textContent = `Average rating: ${formattedRating(game.rating)}`;
  populateTags(dialogTags, game.tags);
  dialogDescription.textContent = game.description;
  const play = dialog.querySelector<HTMLAnchorElement>('.action')!;
  play.textContent = 'Play ' + game.title;
  play.href = gameLink(game);
  void renderReviews(game);
  dialog.showModal();
}

dialogLibrary.onclick = () => {
  if (!selectedGame) return;
  const add = !localStorage.getItem('library:' + selectedGame.id);
  setInLibrary(selectedGame, add);
  dialogLibrary.textContent = add ? 'Remove from library' : 'Add to library';
};

searchInput.addEventListener('input', () => {
  const query = searchInput.value.trim().toLocaleLowerCase();
  visibleGames = games.filter(game =>
    `${game.title} ${game.author} ${game.description} ${game.tags.join(' ')}`
      .toLocaleLowerCase()
      .includes(query),
  );
  currentStorePage = 0;
  renderStore();
});

previousStorePage.addEventListener('click', () => {
  if (currentStorePage > 0) {
    currentStorePage -= 1;
    renderStore();
  }
});

nextStorePage.addEventListener('click', () => {
  if ((currentStorePage + 1) * PAGE_SIZE < visibleGames.length) {
    currentStorePage += 1;
    renderStore();
  }
});

closeDialog.addEventListener('click', () => dialog.close());
dialog.addEventListener('click', event => {
  if (event.target === dialog) dialog.close();
});

previousReviewPage.addEventListener('click', () => {
  if (selectedGame && currentReviewPage > 0) {
    void renderReviews(selectedGame, currentReviewPage - 1);
  }
});

nextReviewPage.addEventListener('click', () => {
  if (selectedGame && !nextReviewPage.disabled) {
    void renderReviews(selectedGame, currentReviewPage + 1);
  }
});

searchInput.disabled = true;
status.textContent = 'Loading games...';
void getCatalog().then(catalog => {
  games = visibleGames = catalog;
  searchInput.disabled = false;
  renderStore();
}).catch(() => {
  status.textContent = 'Could not load the store. Refresh to try again.';
});
