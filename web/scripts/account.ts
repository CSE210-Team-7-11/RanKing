import type { User } from '../../src/shared/scores.ts';
import type { BrowserOAuthClient } from '@atproto/oauth-client-browser';

type Session = NonNullable<Awaited<ReturnType<BrowserOAuthClient['init']>>>['session'];
let session: Session | undefined;
let service: { audience: string; method: string };

async function connect() {
  const [{ BrowserOAuthClient, atprotoLoopbackClientMetadata, oauthClientMetadataSchema }, { rankingRegistration }] = await Promise.all([
    import('@atproto/oauth-client-browser'), import('../../src/shared/account-auth.ts'),
  ]);
  const registration = rankingRegistration(location.origin);
  service = registration.service;
  const metadata = registration.metadata;
  const client = new BrowserOAuthClient({
    clientMetadata: location.protocol === 'http:'
      ? atprotoLoopbackClientMetadata(metadata.client_id)
      : oauthClientMetadataSchema.parse(metadata),
    handleResolver: 'https://bsky.social',
    allowHttp: location.protocol === 'http:',
  });
  return { client, scope: registration.metadata.scope };
}

/** Request a fresh service token for each protected API call. */
export async function request(path: string, body?: object): Promise<Response> {
  if (!session) throw new Error('Sign in to use your account.');
  const params = new URLSearchParams({ aud: service.audience, lxm: service.method });
  const response = await session.fetchHandler('/xrpc/com.atproto.server.getServiceAuth?' + params);
  if (!response.ok) throw new Error('Unable to verify your account. Please sign in again.');
  const { token } = await response.json();
  return fetch('/api/v1/' + path, {
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    method: body ? 'POST' : 'GET', body: JSON.stringify(body),
  });
}

function showError(error: unknown) {
  const message = document.createElement('p');
  message.role = 'alert';
  message.textContent = error instanceof Error ? error.message : 'Unable to sign in.';
  document.querySelector('main')?.prepend(message);
}

/** Carry the chosen name through this authorization in the SDK's local state store. */
export async function beginSignIn(handle: string, username?: string) {
  const { client, scope } = await connection;
  await client.signInRedirect(handle, { scope, state: username ? 'signup:' + username : undefined });
}

export function hasSession() {
  return Boolean(session);
}

export async function signOut() {
  await session?.signOut();
  session = undefined;
}

/** Register the verified account or return its existing player without renaming them. */
export async function createPlayer(username: string): Promise<User> {
  const response = await request('users', { username, profilePicture: null });
  if (!response.ok) throw new Error('Could not create your account. Please try again.');
  return response.json();
}

/** Return a profile, null for a guest or unregistered account, or undefined during a redirect. */
async function restore(): Promise<User | null | undefined> {
  const { client } = await connection;
  const result = await client.init();
  session = result?.session;
  if (!session || !result) return null;

  const callback = 'state' in result;
  const username = result.state?.startsWith('signup:') ? result.state.slice('signup:'.length) : '';
  let user: User;
  if (username) {
    user = await createPlayer(username);
  } else {
    const response = await request('users/me');
    if (response.status === 404) {
      const error = await response.json().catch(() => null);
      if (error?.error !== 'No player registered for this account') {
        throw new Error('Could not load your profile.');
      }
      if (callback || location.pathname.endsWith('/profile.html')) {
        location.replace('/signup.html');
        return;
      }
      return null;
    }
    if (!response.ok) throw new Error('Could not load your profile.');
    user = await response.json();
  }

  if (callback) {
    location.replace('/profile.html');
    return;
  }
  return user;
}

function displayPlayer(user: User) {
  for (const avatar of document.querySelectorAll<HTMLElement>('.user-profile img')) {
    avatar.style.backgroundColor = user.profilePicture ?? '';
  }
  const name = document.querySelector('.username');
  if (name) name.textContent = user.username;
  const play = document.querySelector<HTMLAnchorElement>('#bsky-join');
  const profile = document.querySelector<HTMLAnchorElement>('#guest-join');
  if (play && profile) {
    play.href = 'library.html';
    play.removeAttribute('aria-label');
    play.textContent = 'Open library';
    profile.href = 'profile.html';
    profile.textContent = 'My profile';
  }
}

const accountStatus = document.querySelector<HTMLElement>('[data-account-status]');
const profileLink = document.querySelector<HTMLAnchorElement>('.user-profile');
const signIn = document.querySelector<HTMLAnchorElement>('.sign-in');

function offerRetry(message: string) {
  if (accountStatus) {
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.textContent = 'Try again';
    retry.onclick = () => location.reload();
    accountStatus.replaceChildren(message, ' ', retry);
  }
  if (profileLink) {
    profileLink.title = message + ' Open profile to retry.';
    profileLink.setAttribute('aria-label', profileLink.title);
  }
}

const slowCheck = window.setTimeout(() => offerRetry('Still checking your account.'), 6000);
const connection = connect();
export const account = restore().then(user => {
  if (user === undefined) return;
  if (user) displayPlayer(user);
  else {
    if (signIn) signIn.hidden = false;
    const name = profileLink?.querySelector('.username');
    if (name) name.textContent = 'Guest';
  }
  if (accountStatus) accountStatus.hidden = true;
  if (profileLink) {
    profileLink.title = 'Profile';
    profileLink.setAttribute('aria-label', 'Profile');
  }
  return user;
}).catch(error => {
  const message = error instanceof Error ? error.message : 'Account unavailable.';
  offerRetry(message);
  const name = profileLink?.querySelector('.username');
  if (name) name.textContent = 'Retry sign-in';
  return undefined;
}).finally(() => {
  clearTimeout(slowCheck);
  profileLink?.removeAttribute('data-account-pending');
});

document.querySelector('#log-out')?.addEventListener('click', async () => {
  try {
    await signOut();
    location.assign('/');
  } catch (error) { showError(error); }
});
