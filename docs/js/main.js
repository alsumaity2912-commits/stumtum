// Starts the app: sign-in, the one visible tab, and settings.
import { auth, profile } from './api.js';
import { h, fill, showError } from './ui.js';
import { foodView } from './views/food.js';
import { gymView } from './views/gym.js';
import { settingsView } from './views/settings.js';
import { signInView } from './views/signin.js';

const HIDDEN_KEY = 'sumsum:hidden-tab';
const NAMES = { food: 'Food', gym: 'Gym', settings: 'Settings' };
const app = document.getElementById('app');
const tabs = document.getElementById('tabs');

let signedIn = false;
let hiddenTab = readCache();
let current = null; // { name, view }

function readCache() {
  try {
    return localStorage.getItem(HIDDEN_KEY) === 'food' ? 'food' : 'gym';
  } catch {
    return 'gym';
  }
}
function rememberHidden(tab) {
  hiddenTab = tab;
  try { localStorage.setItem(HIDDEN_KEY, tab); } catch { /* private window */ }
}
const visibleTab = () => (hiddenTab === 'food' ? 'gym' : 'food');

function drawTabs() {
  fill(tabs, [visibleTab(), 'settings'].map((name) =>
    h('button', {
      type: 'button',
      'aria-current': current?.name === name ? 'page' : null,
      onclick: () => show(name),
    }, NAMES[name])));
  tabs.hidden = false;
}

async function show(name) {
  const view = name === 'food' ? foodView()
    : name === 'gym' ? gymView()
    : settingsView({ hiddenTab: () => hiddenTab, setHiddenTab, signOut });
  current = { name, view };
  fill(app, view.el);
  drawTabs();
  window.scrollTo(0, 0);
  await view.refresh().catch(showError);
}

async function setHiddenTab(tab) {
  await profile.save({ hidden_tab: tab });
  rememberHidden(tab);
  drawTabs();
}

/** Settings may have changed on another device. */
async function loadHiddenTab() {
  const saved = await profile.get();
  rememberHidden(saved?.hidden_tab === 'food' ? 'food' : 'gym');
}

async function enter() {
  signedIn = true;
  await loadHiddenTab().catch(showError);
  await show(visibleTab());
}

function showSignIn() {
  signedIn = false;
  current = null;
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
    await loadHiddenTab();
    if (current.name !== 'settings' && current.name !== visibleTab()) return await show(visibleTab());
    drawTabs();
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
