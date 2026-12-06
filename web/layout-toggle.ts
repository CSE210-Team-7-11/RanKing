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
    const iconSource = active ? icon?.dataset.active : icon?.dataset.inactive;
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

setLayout(initialLayout);

for (const button of layoutButtons) {
  button.addEventListener('click', () => {
    const layout = button.dataset.layoutToggle;
    if (!isLayout(layout)) {
      throw new Error('Layout toggle must specify "grid" or "list".');
    }
    setLayout(layout);
  });
}
