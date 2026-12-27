# Household features and MCP server

Intent: a clean, consistent everyday tool. All schema changes are additive (the app is live).
All endpoints are under `/api`, use Bearer auth and the existing error format.

## Household sharing
- `User.household_owner` (nullable FK to self), `User.invite_code` (nullable, unique).
- Members act on the owner's recipes, cart, meal plan, pantry, orders and budget
  (one helper, `data_user(user)`, used by every query). A member's own data is hidden,
  never deleted, while joined, and returns on leave. Preferences stay per user.
- `GET /household/` -> `{is_owner, owner:{id,username}, members:[{id,username}], invite_code|null}`
- `POST /household/invite/` (owner) -> `{invite_code}` (new code each time)
- `POST /household/join/` `{code}`; `POST /household/leave/`
- `DELETE /household/members/<id>/` (owner)

## API keys (for AI agents)
- Model `ApiKey(user, name, key_hash, created_at, last_used_at)`. Survives logout. Shown once.
- `GET /api-keys/` -> `[{id,name,created_at,last_used_at}]`; `POST /api-keys/` `{name}` -> `{id,name,key}`;
  `DELETE /api-keys/<id>/`. Keys start with `mom_`, sent as `Authorization: Bearer <key>`.
- A key cannot call account, key-management, household or password endpoints.

## Password reset
- `POST /auth/password-reset/` `{email}` -> always 200. Sends `${FRONTEND_URL}/reset-password?uid=..&token=..`
  via SMTP (`EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `DEFAULT_FROM_EMAIL`).
  Without `EMAIL_HOST` nothing is sent; the owner runs `python manage.py reset_link <username>`.
- `POST /auth/password-reset/confirm/` `{uid, token, password}`; Django password validators;
  revokes the login token and API keys. Throttle both endpoints.

## Shopping list, merging, pantry
- `CartItem.checked` bool. `PantryItem(user, name, created_at)`.
- Merge rules (pure module `cart/merge.py`): normalise names (case, simple plurals), convert
  within volume (tsp, tbsp, fl oz, cup, pint, quart, gallon, ml, l) or weight (oz, lb, g, kg),
  never between them; unknown units only merge with the identical unit. Assign an aisle by keyword.
- `GET /shopping-list/` -> `{items:[{name,quantity,unit,aisle,checked,item_ids:[int]}], in_pantry:[same]}`
- `PATCH /shopping-list/` `{item_ids, checked}`
- `GET /pantry/` -> `[{id,name}]`; `POST /pantry/` `{name}`; `DELETE /pantry/<id>/`
- Instacart sends the merged list without pantry items.

## Allergen and diet warnings
- Recipe detail and search/list payloads gain `warnings: [string]`, e.g. "May contain: milk",
  "Not vegetarian: chicken", matched by keyword against the preferences of everyone in the household.
- Keyword matching misses things. The UI says "may contain" and never says a recipe is safe.

## Tags and filters
- `Recipe.tags` (JSON list of short strings), `Recipe.last_made_at`.
- PATCH/create accept `tags`; recipe list and detail return `tags`, `favorite`, `times_made`, `last_made_at`.
- `POST /recipes/<id>/made/` sets `last_made_at`. Filtering is client-side.

## Cooking mode (frontend only)
Full-screen steps from a recipe: large text, previous/next, ingredient list, timers for
durations found in a step, screen wake lock where the browser supports it.

## MCP server (`mcp-server/`)
- Python, official `mcp` SDK, streamable HTTP on port 8100, stateless. Calls the REST API only
  (`MOM_API_URL`), forwarding the caller's `Authorization` header, so it holds no credentials
  and all permissions and validation stay in the API.
- Tools: search/get/add recipes, mark made, get/set meal plan, add dates to cart, get shopping
  list, check off items, add/remove recipe in cart, pantry list/add/remove, create Instacart link.
  No account, household, key or bulk-delete tools.
- A compose service in both files; nginx proxies `/mcp` in prod.

## Approaches
MCP: separate service over the REST API (chosen: no duplicated logic) vs. tools inside Django
(shares the ORM, but needs ASGI and bypasses API validation).
Sharing: act-as-owner helper (chosen: no data migration, reversible) vs. a Household table
owning all rows (cleaner, but rewrites live data).
