# Recorded responses

Recorded on 2026-12-04 from the real services and replayed by `tests/stack/upstream.js`.
No personal key was used (USDA's public demo key, and Open Food Facts needs none).
Trimmed to the fields the app reads; values are unchanged.

| File | Request |
|---|---|
| `usda-foods.json` | `POST /fdc/v1/foods` for every food in `docs/js/core/foods.js`, abridged format |
| `usda-search-salmon.json` | `POST /fdc/v1/foods/search` "salmon" (Foundation, SR Legacy, Survey) |
| `usda-search-nothing.json` | the same search for "almarai laban" (no USDA hit) |
| `off-search-almarai-laban.json` | Open Food Facts `cgi/search.pl` for "almarai laban" |
