import { account, beginSignIn, createPlayer, hasSession, signOut } from './scripts/account.ts';

const form = document.querySelector('form')!;
const username = document.querySelector<HTMLInputElement>('#player')!;
const handle = document.querySelector<HTMLInputElement>('#handle')!;
const submit = form.querySelector('button')!;
const message = form.querySelector('p')!;
const alternate = document.querySelector<HTMLElement>('#switch')!;
const signIn = new URLSearchParams(location.search).has('signin');

if (signIn) {
  document.title = 'Sign in | RanKing';
  document.querySelector('h1')!.textContent = 'Sign in';
  document.querySelector<HTMLElement>('#player-field')!.hidden = true;
  username.disabled = true;
  alternate.innerHTML = 'New to RanKing? <a href="signup.html">Create an account</a>';
}

account.then(user => {
  if (user === undefined) return;
  if (user) {
    location.replace('/profile.html');
    return;
  }

  if (hasSession() && !signIn) {
    document.querySelector<HTMLElement>('#handle-field')!.hidden = true;
    handle.disabled = true;
    submit.textContent = 'Create account';
    alternate.innerHTML = 'Bluesky connected. <a href="signup.html?signin">Use another account</a>';
    alternate.querySelector('a')!.onclick = async event => {
      event.preventDefault();
      await signOut();
      location.replace('/signup.html?signin');
    };
  }
  alternate.hidden = false;
  submit.disabled = false;
});

form.onsubmit = async event => {
  event.preventDefault();
  if (submit.disabled) return;
  const name = username.value.trim();
  const identity = handle.value.trim().replace(/^@/, '');
  if (!signIn && !name) {
    message.textContent = 'Enter a username.';
    username.focus();
    return;
  }
  if (!handle.disabled && !identity) {
    message.textContent = 'Enter your Bluesky handle.';
    handle.focus();
    return;
  }

  message.textContent = '';
  submit.disabled = true;
  const label = submit.textContent;
  submit.textContent = handle.disabled ? 'Creating account...' : 'Connecting to Bluesky...';
  try {
    if (handle.disabled) {
      await createPlayer(name);
      location.replace('/profile.html');
    } else {
      await beginSignIn(identity, signIn ? undefined : name);
    }
  } catch (error) {
    message.textContent = error instanceof Error ? error.message : 'Could not connect to Bluesky.';
    submit.textContent = label;
    submit.disabled = false;
  }
};
