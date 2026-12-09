import listActive from './assets/icons/list-lavender.svg';
import listInactive from './assets/icons/list-purple.svg';
import gridActive from './assets/icons/card-lavender.svg';
import gridInactive from './assets/icons/card-purple.svg';

const icons = {
  list: { active: listActive, inactive: listInactive },
  grid: { active: gridActive, inactive: gridInactive },
};

type Layout = 'grid' | 'list';

const layoutButtons = document.querySelectorAll<HTMLButtonElement>(
  '[data-layout-toggle]',
);

function isLayout(value: string | undefined): value is Layout {
  return value === 'grid' || value === 'list';
}

function setLayout(layout: Layout): void {
  document.body.dataset.layout = layout;

  for (const button of layoutButtons) {
    const buttonLayout = button.dataset.layoutToggle;
    if (!isLayout(buttonLayout)) {
      throw new Error('Layout toggle must specify "grid" or "list".');
    }

    const active = buttonLayout === layout;
    button.setAttribute('aria-pressed', String(active));

    const icon = button.querySelector('img');
    const iconSource = active ? icons[buttonLayout].active : icons[buttonLayout].inactive;
    if (!icon || !iconSource) {
      throw new Error('Layout toggle must provide active and inactive icons.');
    }
    icon.src = iconSource;
  }
}

const selectedButton = [...layoutButtons].find(
  (button) => button.getAttribute('aria-pressed') === 'true',
);
const initialLayout = selectedButton?.dataset.layoutToggle;
if (!isLayout(initialLayout)) {
  throw new Error('A layout toggle must be initially selected.');
}

const key = 'layout:' + location.pathname;
const saved = localStorage.getItem(key) ?? undefined;
setLayout(isLayout(saved) ? saved : initialLayout);
document.querySelector('form')?.addEventListener('submit', event => event.preventDefault());

for (const button of layoutButtons) {
  button.addEventListener('click', () => {
    const layout = button.dataset.layoutToggle;
    if (!isLayout(layout)) {
      throw new Error('Layout toggle must specify "grid" or "list".');
    }
    localStorage.setItem(key, layout);
    setLayout(layout);
  });
}
