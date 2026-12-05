// Starts the app: sign-in, then the Food, Gym and Settings tabs.
import { auth } from './api.js';
import { h, fill, showError } from './ui.js';
import { foodView } from './views/food.js';
import { gymView } from './views/gym.js';
import { settingsView } from './views/settings.js';
import { signInView } from './views/signin.js';

const NAMES = { food: 'Food', gym: 'Gym', settings: 'Settings' };
const app = document.getElementById('app');
const tabs = document.getElementById('tabs');

let signedIn = false;
let current = null; // { name, view }
let views = {}; // kept while signed in, so switching tabs loses nothing half-typed

function drawTabs() {
  fill(tabs, Object.keys(NAMES).map((name) =>
    h('button', {
      type: 'button',
      'aria-current': current?.name === name ? 'page' : null,
      onclick: () => show(name),
    }, NAMES[name])));
  tabs.hidden = false;
}

const create = {
  food: foodView,
  gym: gymView,
  settings: () => settingsView({ signOut }),
};

async function show(name) {
  const view = (views[name] ??= create[name]());
  current = { name, view };
  fill(app, view.el);
  drawTabs();
  window.scrollTo(0, 0);
  await view.refresh().catch(showError);
}

async function enter() {
  signedIn = true;
  await show('food');
}

function showSignIn() {
  signedIn = false;
  current = null;
  views = {};
  tabs.hidden = true;
  fill(app, signInView({ onSignedIn: enter }).el);
}

async function signOut() {
  await auth.signOut();
  showSignIn();
}

/** Back in the foreground: pick up what other devices wrote, and the new day. */
async function resume() {
  if (!signedIn || document.visibilityState !== 'visible') return;
  try {
    await current.view.refresh();
  } catch (e) {
    showError(e);
  }
}

async function start() {
  window.addEventListener('error', (e) => showError(e.error));
  window.addEventListener('unhandledrejection', (e) => showError(e.reason));
  document.addEventListener('visibilitychange', resume);
  try {
    auth.onSignedOut(() => { if (signedIn) showSignIn(); });
    if (await auth.session()) await enter();
    else showSignIn();
  } catch (e) {
    showSignIn();
    showError(e);
  }
}

start();
