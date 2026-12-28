# Mom - Recipe and Meal Management System

Mom is a comprehensive application designed to streamline recipe management, meal planning, and grocery shopping. It combines a robust Django backend with a modern React frontend to provide a seamless user experience for organizing culinary activities.

# Deployment

Mom is currently self hosted and accessable at [mom.joelsander.dev](https://mom.joelsander.dev)

Exposed using cloudflared and containerized using podman

## Features

- **Recipe Management**: Create, edit, and organize your favorite recipes.
- **Recipe Scraping**: Automatically import recipes from various websites.
- **Meal Planning**: specific calendar-based tools for planning meals.
- **Shopping Lists**: Generate and manage shopping lists based on your recipes and plans.
- **Dietary & Health Preferences**: Track and manage dietary restrictions and health-related goals.
- **User Management**: Secure user authentication and profile management.
- **Media Storage**: Efficient handling of recipe images and media using S3-compatible storage.

## AI Agents (MCP)

`mcp-server/` lets an AI agent such as Claude use Mom for you: search, add and cook recipes, plan meals, manage the cart, shopping list and pantry, and save shopping to order history. It can also fill a Walmart cart: the agent finds products and package counts, saves them, and hands you the cart link (also under Cart, Review order). It keeps household preferences in notes you can edit on your profile.

1. In Mom, open **Profile** and create an API key. It is shown once.
2. Add the server to Claude Code, replacing `<key>`:
   ```bash
   claude mcp add --transport http mom https://mom.joelsander.dev/mcp --header "Authorization: Bearer <key>"
   ```
   For the development stack, use `http://localhost:8100/mcp`.

The server stores no credentials: it passes your key to the API with each request. Delete the key in Profile to cut off access. Recipes imported from the web are untrusted text, so review what your agent does with them.

Settings (environment variables of the `mcp-server` service):

- `MOM_API_URL`: where the REST API is (default `http://backend:8000`).
- `MCP_ALLOWED_HOSTS`: comma-separated `Host` values to accept, `name:*` for any port. Other hosts get `421`; requests from web pages (with an `Origin` header) get `403`.

Apps that cannot send a key, such as ChatGPT, use OAuth instead: add `https://mom.joelsander.dev/mcp` as a custom MCP server, choose OAuth, log in to Mom and tap Allow. Disconnect them on your profile. `MCP_PUBLIC_URL` on the `mcp-server` service is the app's public address.

Its tests need no running stack: `cd mcp-server && pip install -r requirements.txt && python -m unittest`.

## Technology Stack

### Backend
- **Framework**: Django 5.2.6 & Django REST Framework 3.16.1
- **Database**: PostgreSQL 15
- **Task Queue**: Celery with Redis 7
- **API Documentation**: DRF Spectacular

### Frontend
- **Framework**: React 19 (via Vite)
- **Language**: TypeScript
- **UI Library**: Material UI (MUI) v7
- **Routing**: React Router DOM
- **Utilities**: Dayjs, Dnd-kit (Drag and Drop)

### Infrastructure
- **Containerization**: Docker & Docker Compose
- **Storage**: MinIO (S3 Compatible Object Storage)

## Prerequisites

- Docker with Docker Compose, or Podman with podman-compose

## Development Setup

1. **Clone the repository**
   ```bash
   git clone https://github.com/jdsander04/mom.git
   cd mom
   ```

2. **Configure the environment**: copy `backend/example.env` to `backend/.env` and fill it in.

3. **Build and start**
   ```bash
   docker compose up --build
   ```

4. **First run only**: create the database tables and the media bucket.
   ```bash
   docker compose exec backend python manage.py migrate
   docker compose exec backend python manage.py init_minio_bucket
   ```

Services: backend (8000), frontend (5173), MCP server (8100, local only), PostgreSQL (5432), Redis (6379), MinIO (API 9000, console 9001), plus a Celery worker for background tasks and Celery beat for the weekly trending recipe fetch.

- Frontend: http://localhost:5173
- Backend API: http://localhost:8000/api/
- MinIO console: http://localhost:9001

## Production

```bash
./run_prod_podman.sh
```

This builds and starts `docker-compose.prod.yml`: nginx serves the frontend on port 8081 and proxies to Gunicorn, and `/mcp` to the MCP server. The MinIO console is only reachable from the host itself (127.0.0.1:9001). After an update that includes migrations, run `python manage.py migrate` in the backend container. The database password comes from `DB_PASSWORD` in `backend/.env`.

## Tests

```bash
docker compose exec backend python manage.py test
```

## API Documentation

Swagger UI is served by the backend at `/api/docs/`. A Postman collection (`Mom API.postman_collection.json`) is also included in the root directory.

## Project Structure

- **backend/**: Django apps (recipes, cart, meal calendar, users, health, diet, preferences) and the `core` project.
- **frontend/**: React + TypeScript app built with Vite.
- **mcp-server/**: MCP server for AI agents, a thin layer over the REST API.
- **docker-compose.yml** / **docker-compose.prod.yml**: development and production stacks.

## Contribution

1. Fork the repository.
2. Create a new branch for your feature or bug fix.
3. Make your changes and commit them with descriptive messages.
4. Push your changes to your fork.
5. Search for existing issues or open a new pull request.

## Optional services

- **Email** (password reset messages): set `EMAIL_HOST` and the related values from `example.env`. Without it, make a link with `python manage.py reset_link <username>`.
- **ChatGPT plan**: on the Profile page, a user can Sign in with ChatGPT so their recipe imports use their own plan (`OPENAI_API_KEY` stays the fallback). OpenAI offers this to open-source and locally hosted apps; remotely hosted or paid services must apply to OpenAI first.
- **Walmart product search**: set `SERPAPI_KEY` (serpapi.com) to suggest products in Review order; `WALMART_STORE_ID` is optional. Without it, paste product links.
- **Instacart**: closed to new applications. With an existing key, set `INSTACART_API_KEY` and `INSTACART_ENABLED=true`.

## Continuous deployment

A push to `main` runs the tests on GitHub, then deploys on the server's self-hosted runner with `deploy/deploy.sh` (backs up the database, rebuilds, restarts, migrates). The server keeps the app's secrets in `~/.config/mom/backend.env` and database backups in `~/mom-backups`. Register a runner with `deploy/setup-runner.sh <token>`. The Cloudflare tunnel is the server's own `cloudflared` service, pointing at port 8081.
