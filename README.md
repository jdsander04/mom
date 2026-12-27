# Mom - Recipe and Meal Management System

Mom is a comprehensive application designed to streamline recipe management, meal planning, and grocery shopping. It combines a robust Django backend with a modern React frontend to provide a seamless user experience for organizing culinary activities.

# Deployment

Mom is currently self hosted and accessable at [mom.js-tiles.dev](https://mom.js-tiles.dev)

Exposed using cloudflared and containerized using podman

## Features

- **Recipe Management**: Create, edit, and organize your favorite recipes.
- **Recipe Scraping**: Automatically import recipes from various websites.
- **Meal Planning**: specific calendar-based tools for planning meals.
- **Shopping Lists**: Generate and manage shopping lists based on your recipes and plans.
- **Dietary & Health Preferences**: Track and manage dietary restrictions and health-related goals.
- **User Management**: Secure user authentication and profile management.
- **Media Storage**: Efficient handling of recipe images and media using S3-compatible storage.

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

Services: backend (8000), frontend (5173), PostgreSQL (5432), Redis (6379), MinIO (API 9000, console 9001), plus a Celery worker for background tasks and Celery beat for the weekly trending recipe fetch.

- Frontend: http://localhost:5173
- Backend API: http://localhost:8000/api/
- MinIO console: http://localhost:9001

## Production

```bash
./run_prod_podman.sh
```

This builds and starts `docker-compose.prod.yml`: nginx serves the frontend on port 8081 and proxies to Gunicorn. The MinIO console is only reachable from the host itself (127.0.0.1:9001). After an update that includes migrations, run `python manage.py migrate` in the backend container. Set the database password in `docker-compose.prod.yml` (it is left blank in the repository) to match `DB_PASSWORD` in `backend/.env`.

## Tests

```bash
docker compose exec backend python manage.py test
```

## API Documentation

Swagger UI is served by the backend at `/api/docs/`. A Postman collection (`Mom API.postman_collection.json`) is also included in the root directory.

## Project Structure

- **backend/**: Django apps (recipes, cart, meal calendar, users, health, diet, preferences) and the `core` project.
- **frontend/**: React + TypeScript app built with Vite.
- **docker-compose.yml** / **docker-compose.prod.yml**: development and production stacks.

## Contribution

1. Fork the repository.
2. Create a new branch for your feature or bug fix.
3. Make your changes and commit them with descriptive messages.
4. Push your changes to your fork.
5. Search for existing issues or open a new pull request.
