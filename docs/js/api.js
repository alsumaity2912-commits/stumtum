// Everything the app reads and writes. Row-level security in the database keeps
// each account to its own rows; the app adds user_id only where upserts need it.
import config from '../config.js';

let client = null;
function sb() {
  client ??= window.supabase.createClient(config.SUPABASE_URL, config.SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
  return client;
}

function check({ data, error }) {
  if (error) throw error;
  return data;
}

async function userId() {
  const { session } = check(await sb().auth.getSession());
  if (!session) throw new Error('signed out');
  return session.user.id;
}

/** All rows of a query, past the 1000-row page limit. */
async function every(build) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const page = check(await build().range(from, from + 999));
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

export const auth = {
  session: async () => check(await sb().auth.getSession()).session,
  signIn: async (email, password) => { check(await sb().auth.signInWithPassword({ email, password })); },
  signOut: async () => {
    const { error } = await sb().auth.signOut({ scope: 'local' }); // this device only
    if (error) throw error;
  },
  onSignedOut: (callback) => {
    sb().auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') setTimeout(callback, 0);
    });
  },
};

export const profile = {
  get: async () => check(await sb().from('profile').select('*').maybeSingle()),
  save: async (fields) => {
    check(await sb().from('profile').upsert({ ...fields, user_id: await userId() }, { onConflict: 'user_id' }));
  },
};

export const food = {
  list: async (day) => check(await sb().from('food_entries').select('*').eq('day', day).order('created_at')),
  add: async (rows) => { check(await sb().from('food_entries').insert(rows)); },
  remove: async (id) => { check(await sb().from('food_entries').delete().eq('id', id)); },
};

export const water = {
  list: async (day) => check(await sb().from('water_entries').select('*').eq('day', day).order('created_at')),
  add: async (day, ml) => { check(await sb().from('water_entries').insert({ day, ml })); },
  remove: async (id) => { check(await sb().from('water_entries').delete().eq('id', id)); },
};

export const weights = {
  all: async () => every(() => sb().from('weights').select('*').order('day')),
  between: async (from, to) => check(await sb().from('weights').select('*').gte('day', from).lte('day', to).order('day')),
  latest: async () => check(await sb().from('weights').select('*').order('day', { ascending: false }).limit(1))[0] ?? null,
  save: async (day, kg) => {
    check(await sb().from('weights').upsert({ user_id: await userId(), day, kg }, { onConflict: 'user_id,day' }));
  },
  remove: async (day) => { check(await sb().from('weights').delete().eq('day', day)); },
};

export const exercises = {
  list: async () => check(await sb().from('exercises').select('*').order('created_at')),
  add: async (name) => { check(await sb().from('exercises').insert({ name })); },
};

export const workouts = {
  all: async () => every(() => sb().from('workout_sets').select('*').order('day').order('created_at').order('id')),
  add: async (rows) => { check(await sb().from('workout_sets').insert(rows)); },
  remove: async (id) => { check(await sb().from('workout_sets').delete().eq('id', id)); },
};

export const cardio = {
  get: async (day) => check(await sb().from('cardio').select('*').eq('day', day))[0] ?? null,
  save: async (day, kcal) => {
    check(await sb().from('cardio').upsert({ user_id: await userId(), day, kcal }, { onConflict: 'user_id,day' }));
  },
};

/** Food data, through the Edge Function (the only place the USDA key exists). */
async function foodFunction(body) {
  const data = check(await sb().functions.invoke('food', { body }));
  if (!Array.isArray(data?.foods)) throw new Error('unexpected reply');
  return data.foods;
}
export const foodData = {
  byIds: (ids) => foodFunction({ ids }),
  search: (query) => foodFunction({ query }),
};
