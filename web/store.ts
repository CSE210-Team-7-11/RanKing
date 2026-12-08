interface Review {
  author: string;
  rating: number;
  text: string;
}

interface StoreGame {
  id: string;
  title: string;
  author: string;
  tags: string[];
  rating: number | null;
  description: string;
  reviews: Review[];
}

export {};

const PAGE_SIZE = 25;
const REVIEW_PAGE_SIZE = 5;

const games: StoreGame[] = [
  {
    id: '0',
    title: 'Sudoku',
    author: 'RanKing',
    tags: ['Puzzle', 'Logic', 'Daily'],
    rating: null,
    description: 'Solve a Sudoku puzzle and compare your best time.',
    reviews: [],
  },
  {
    id: '1',
    title: 'Game title',
    author: 'Game creator',
    tags: ['Tag', 'Tag', 'Tag'],
    rating: null,
    description: 'A short description of the game.',
    reviews: [],
  },
  {
    id: '2',
    title: 'Game title',
    author: 'Game creator',
    tags: ['Tag', 'Tag', 'Tag'],
    rating: null,
    description: 'A short description of the game.',
    reviews: [],
  },
];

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
const reviewList = requiredElement<HTMLUListElement>('[data-review-list]');
const reviewPagination = requiredElement<HTMLElement>('.review-pagination');
const previousReviewPage = requiredElement<HTMLButtonElement>('[data-review-previous]');
const nextReviewPage = requiredElement<HTMLButtonElement>('[data-review-next]');
const reviewPageLabel = requiredElement<HTMLElement>('[data-review-page]');

let currentStorePage = 0;
let currentReviewPage = 0;
let visibleGames = games;
let selectedGame: StoreGame | null = null;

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
    cover.alt = `Cover for ${game.title}`;
    title.textContent = game.title;
    author.textContent = `By ${game.author}`;
    rating.textContent = `Average rating: ${formattedRating(game.rating)}`;
    populateTags(tags, game.tags);
    detailsButton.addEventListener('click', () => openGameDetails(game));
    addButton.addEventListener('click', () => {
      status.textContent = 'Adding games to your library is not available yet.';
    });
    storeList.append(card);
  }

  storePagination.hidden = pageCount <= 1;
  storePageLabel.textContent = `Page ${currentStorePage + 1} of ${pageCount}`;
  previousStorePage.disabled = currentStorePage === 0;
  nextStorePage.disabled = currentStorePage >= pageCount - 1;
  status.textContent = visibleGames.length === 0
    ? 'No games match your search.'
    : '';
}

function renderReviews(game: StoreGame): void {
  const pageCount = Math.max(1, Math.ceil(game.reviews.length / REVIEW_PAGE_SIZE));
  currentReviewPage = Math.min(currentReviewPage, pageCount - 1);
  const reviews = game.reviews.slice(
    currentReviewPage * REVIEW_PAGE_SIZE,
    (currentReviewPage + 1) * REVIEW_PAGE_SIZE,
  );
  reviewList.replaceChildren();

  if (reviews.length === 0) {
    const emptyState = document.createElement('li');
    emptyState.textContent = 'No reviews are available yet.';
    reviewList.append(emptyState);
  } else {
    for (const review of reviews) {
      const item = document.createElement('li');
      const heading = document.createElement('h4');
      const text = document.createElement('p');
      heading.textContent = `${review.author} — ${review.rating} / 5`;
      text.textContent = review.text;
      item.append(heading, text);
      reviewList.append(item);
    }
  }

  reviewPagination.hidden = pageCount <= 1;
  reviewPageLabel.textContent = `Page ${currentReviewPage + 1} of ${pageCount}`;
  previousReviewPage.disabled = currentReviewPage === 0;
  nextReviewPage.disabled = currentReviewPage >= pageCount - 1;
}

function openGameDetails(game: StoreGame): void {
  selectedGame = game;
  currentReviewPage = 0;
  dialogTitle.textContent = game.title;
  dialogAuthor.textContent = `By ${game.author}`;
  dialogRating.textContent = `Average rating: ${formattedRating(game.rating)}`;
  populateTags(dialogTags, game.tags);
  dialogDescription.textContent = game.description;
  renderReviews(game);
  dialog.showModal();
}

searchInput.addEventListener('input', () => {
  const query = searchInput.value.trim().toLocaleLowerCase();
  visibleGames = games.filter(game =>
    `${game.title} ${game.author} ${game.tags.join(' ')}`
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
    currentReviewPage -= 1;
    renderReviews(selectedGame);
  }
});

nextReviewPage.addEventListener('click', () => {
  if (selectedGame && (currentReviewPage + 1) * REVIEW_PAGE_SIZE < selectedGame.reviews.length) {
    currentReviewPage += 1;
    renderReviews(selectedGame);
  }
});

renderStore();
