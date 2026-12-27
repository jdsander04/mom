Preferences API
===============

Per-user diet and allergen lists, plus suggestion endpoints. All paths are under `/api/` and require `Authorization: Bearer <token>`.

| Method | Path | Body | Response |
|---|---|---|---|
| GET | `preferences/` | | `{diets, allergens}` |
| PUT | `preferences/` | `{diets: [...], allergens: [...]}` (replaces both lists) | `{diets, allergens}` |
| POST | `preferences/diets/` | `{value, id?}` | `{diets}` |
| PATCH | `preferences/diets/<item_id>/` | `{value}` | `{diets}` |
| DELETE | `preferences/diets/<item_id>/delete/` | | `{diets}` |
| GET | `preferences/diet_suggestions/?q=ve` | | `{suggestions}` |
| GET | `preferences/ingredient_suggestions/?q=pe` | | `{suggestions}` |

Allergens have the same POST/PATCH/DELETE endpoints under `preferences/allergens/`.

List items are either strings or `{id, value}` objects. Objects are addressed by `id`, strings by their position in the list. A new item is stored as an object only if the list already holds objects.
