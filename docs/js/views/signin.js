// Email and password only. The account is made by hand in Supabase; there is no sign-up here.
import { auth } from '../api.js';
import { action, form, h } from '../ui.js';

export function signInView({ onSignedIn }) {
  const email = h('input', { type: 'email', id: 'email', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false' });
  const password = h('input', { type: 'password', id: 'password', autocomplete: 'current-password' });
  const button = h('button', { type: 'submit' }, 'Sign in');
  const el = form({
    class: 'card signin',
    onsubmit: action(async () => {
      if (!email.value.trim() || !password.value) throw new Error('empty');
      button.disabled = true;
      try {
        await auth.signIn(email.value.trim(), password.value);
        await onSignedIn();
      } finally {
        button.disabled = false;
      }
    }),
  },
    h('h1', {}, 'stumtum'),
    h('label', { for: 'email' }, 'Email', email),
    h('label', { for: 'password' }, 'Password', password),
    button);
  return { el };
}
