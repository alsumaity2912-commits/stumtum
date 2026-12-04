// Settings for this copy of the app. Everything here is sent to the browser, so only
// public values belong here. The USDA key does NOT go here: it is an Edge Function secret.
export default {
  SUPABASE_URL: 'https://epblcipvbyeothhldrhy.supabase.co', // Project URL
  SUPABASE_KEY: 'sb_publishable_bB_lZ5pVndWB9Uxykchsxg_uhV0aIFA', // publishable key: made to be public
  WATER_GOAL_ML: 2000,
  MIN_CALORIE_TARGET: 1500, // the calculated calorie target never goes below this
  MAX_LOSS_KG_PER_WEEK: 1, // largest weekly loss rate the settings accept
};
