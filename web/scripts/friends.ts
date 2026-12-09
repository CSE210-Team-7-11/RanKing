import type { User } from '../../src/shared/scores.ts';
import { account, request } from './account.ts';

type Relationship = 'none' | 'incoming' | 'outgoing' | 'accepted';
type List = Exclude<Relationship, 'none'>;
type Action = 'request' | 'accept' | 'decline';

interface FriendPage {
  users: (User & { requestId?: string })[];
  hasNext: boolean;
}

const fullPage = 12;
let inbox: Promise<FriendPage & { total: number }> | undefined;

void account.then(user => {
  if (user && document.querySelector('.user-profile')) refreshInbox();
});

async function page(status: 'incoming', start: number): Promise<FriendPage & { total: number }>;
async function page(status: List, start: number, size: number): Promise<FriendPage>;
async function page(status: List, start: number, size = fullPage) {
  const accepted = status === 'accepted';
  const params = new URLSearchParams();
  if (!accepted) params.set('status', status);
  params.set('start', String(start));
  params.set('end', String(start + size + (accepted ? 1 : 0)));
  const response = await request('users/me/friends?' + params);
  if (!response.ok) throw new Error('Could not load friends.');
  const data = await response.json();
  if (accepted && Array.isArray(data)) {
    return { users: data.slice(0, size), hasNext: data.length > size };
  }
  if (!Array.isArray(data?.users) || !Number.isSafeInteger(data.total)) {
    throw new Error('Expected a filtered page of friend requests.');
  }
  return { users: data.users, total: data.total, hasNext: start + size < data.total };
}

function showCount(total: number) {
  const link = document.querySelector<HTMLAnchorElement>('.user-profile');
  if (!link) return;
  link.querySelector('.request-count')?.remove();
  link.href = total ? 'profile.html#friends' : 'profile.html';
  link.title = total ? total + ' pending friend request' + (total === 1 ? '' : 's') : 'Profile';
  link.setAttribute('aria-label', total ? 'Profile, ' + link.title : 'Profile');
  if (total) {
    const badge = document.createElement('span');
    badge.className = 'request-count';
    badge.textContent = total > 99 ? '99+' : String(total);
    link.append(badge);
  }
}

/** Share the first page of incoming requests with the notification badge. */
export function refreshInbox() {
  inbox = page('incoming', 0);
  const pending = inbox;
  void pending.then(result => {
    if (pending === inbox) showCount(result.total);
  }).catch(() => {
    if (pending === inbox) showCount(0);
  });
}

async function relationship(id: number, action?: Action, requestId?: string) {
  const response = await request('friends/' + id, action ? { action, requestId } : undefined);
  if (!response.ok) throw new Error('Could not update friendship.');
  const { status, requestId: pendingId } = await response.json() as { status: Relationship; requestId?: string };
  if (!['none', 'incoming', 'outgoing', 'accepted'].includes(status)) throw new Error('Unknown status.');
  return { status, requestId: pendingId };
}

function controls(container: HTMLElement, id: number, state: Relationship, requestId?: string, updated?: () => void) {
  container.replaceChildren();
  if (state === 'incoming' && !requestId) {
    container.textContent = 'Refresh to load this request.';
    return;
  }
  if (state === 'accepted' || state === 'outgoing') {
    container.textContent = state === 'accepted' ? 'Friends' : 'Request sent';
    return;
  }
  const error = document.createElement('span');
  error.role = 'alert';
  function add(label: string, action: Action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.onclick = async () => {
      const buttons = container.querySelectorAll('button');
      buttons.forEach(item => { item.disabled = true; });
      error.textContent = 'Saving...';
      try {
        const next = await relationship(id, action, requestId);
        controls(container, id, next.status, next.requestId, updated);
        if (action !== 'request') refreshInbox();
        updated?.();
      } catch {
        error.textContent = 'Could not update the request. Try again.';
        buttons.forEach(item => { item.disabled = false; });
      }
    };
    container.append(button);
  }
  if (state === 'incoming') {
    add('Accept', 'accept');
    add('Decline', 'decline');
  } else {
    add('Add friend', 'request');
  }
  container.append(error);
}

export async function showRelationship(id: number, container: HTMLElement) {
  container.textContent = 'Checking friend status...';
  try {
    const current = await relationship(id);
    controls(container, id, current.status, current.requestId);
  } catch {
    container.textContent = 'Could not load friend status.';
  }
}

export function playerLink(user: User) {
  const link = document.createElement('a');
  link.className = 'player-link';
  link.href = 'profile.html?id=' + user.id;
  const avatar = document.createElement('img');
  avatar.className = 'avatar';
  avatar.alt = '';
  avatar.src = new URL('../assets/knight.svg', import.meta.url).href;
  avatar.style.backgroundColor = user.profilePicture ?? '';
  link.append(avatar, user.username);
  return link;
}

export function showFriends() {
  const section = document.querySelector<HTMLElement>('#friends')!;
  const tabs = Array.from(section.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
  const panel = section.querySelector<HTMLElement>('#friend-panel')!;
  const list = panel.querySelector('ul')!;
  const message = panel.querySelector('p')!;
  const retry = panel.querySelector<HTMLButtonElement>('.friend-retry')!;
  const nav = panel.querySelector('nav')!;
  const [prev, next] = nav.querySelectorAll('button');
  const label = nav.querySelector('span')!;
  const empty = {
    accepted: 'Choose a player on the leaderboard to add a friend.',
    incoming: 'No pending friend requests.',
    outgoing: 'No unanswered requests.',
  };
  const offsets = { accepted: 0, incoming: 0, outgoing: 0 };
  function pageSize() {
    const columns = getComputedStyle(list).gridTemplateColumns.split(' ').length;
    return columns === 1 ? 6 : fullPage;
  }

  section.hidden = false;
  let size = pageSize();
  let selected: List = 'accepted';
  let generation = 0;

  async function load() {
    const version = ++generation;
    const status = selected;
    const start = offsets[status];
    panel.setAttribute('aria-busy', 'true');
    list.inert = true;
    if (list.dataset.status !== status) list.style.visibility = 'hidden';
    prev!.disabled = next!.disabled = true;
    retry.hidden = true;
    if (!list.childElementCount) message.textContent = 'Loading...';
    try {
      const firstRequests = status === 'incoming' && !start && inbox;
      const result = await (firstRequests || page(status, start, size));
      if (version !== generation) return;
      if (!result.users.length && start) {
        offsets[status] = Math.max(0, start - size);
        void load();
        return;
      }
      list.dataset.status = status;
      list.replaceChildren();
      message.textContent = result.users.length ? '' : empty[status];
      for (const user of result.users.slice(0, size)) {
        const row = document.createElement('li');
        row.append(playerLink(user));
        if (status === 'incoming') {
          const actions = document.createElement('div');
          actions.className = 'friend-actions';
          controls(actions, user.id, status, user.requestId, () => { void load(); });
          row.append(actions);
        }
        list.append(row);
      }
      prev!.disabled = start === 0;
      next!.disabled = !result.hasNext && result.users.length <= size;
      label.textContent = 'Page ' + (start / size + 1);
      nav.hidden = !start && next!.disabled;
    } catch {
      if (version !== generation) return;
      list.replaceChildren();
      nav.hidden = true;
      message.textContent = 'Could not load this list.';
      retry.hidden = false;
    } finally {
      if (version === generation) {
        list.inert = false;
        list.style.removeProperty('visibility');
        panel.removeAttribute('aria-busy');
      }
    }
  }

  function select(status: List) {
    selected = status;
    for (const tab of tabs) {
      tab.setAttribute('aria-selected', String(tab.id === status));
      tab.tabIndex = tab.id === status ? 0 : -1;
    }
    panel.setAttribute('aria-labelledby', status);
    void load();
  }

  tabs.forEach((tab, index) => {
    tab.onclick = () => {
      if (location.hash === '#friends') history.replaceState(null, '', location.pathname + location.search);
      select(tab.id as List);
    };
    tab.onkeydown = event => {
      const target = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: tabs.length - 1 }[event.key];
      if (target === undefined) return;
      event.preventDefault();
      const other = tabs[(target + tabs.length) % tabs.length]!;
      other.focus();
      other.click();
    };
  });
  prev!.onclick = () => { offsets[selected] -= size; void load(); };
  next!.onclick = () => { offsets[selected] += size; void load(); };
  retry.onclick = () => {
    if (selected === 'incoming') refreshInbox();
    void load();
  };
  function openInbox() {
    if (location.hash !== '#friends') return;
    select('incoming');
    section.scrollIntoView();
  }
  new ResizeObserver(() => {
    const nextSize = pageSize();
    if (nextSize === size) return;
    size = nextSize;
    for (const key of Object.keys(offsets) as List[]) {
      offsets[key] -= offsets[key] % size;
    }
    void load();
  }).observe(list);
  window.addEventListener('hashchange', openInbox);
  if (location.hash === '#friends') openInbox();
  else select('accepted');
}
