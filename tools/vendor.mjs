// Copies the supabase-js browser build into the app, so it needs no CDN.
// Run after updating the package:  npm run vendor
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';


import { fileURLToPath } from 'node:url';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const pkg = JSON.parse(readFileSync(at('../node_modules/@supabase/supabase-js/package.json'), 'utf8'));

copyFileSync(at('../node_modules/@supabase/supabase-js/dist/umd/supabase.js'), at('../docs/vendor/supabase.js'));
const licence = readFileSync(at('../node_modules/@supabase/supabase-js/LICENSE'), 'utf8');
writeFileSync(at('../docs/vendor/supabase-js.LICENSE.txt'),
  `@supabase/supabase-js ${pkg.version} - https://github.com/supabase/supabase-js\n\n${licence}`);
console.log(`copied supabase-js ${pkg.version}`);
