#!/usr/bin/env bash
# Build and (re)start the production stack on this machine. Run from a checkout.
set -euo pipefail
cd "$(dirname "$0")/.."

ENV_FILE=${MOM_ENV_FILE:-$HOME/.config/mom/backend.env}
BACKUPS=${MOM_BACKUP_DIR:-$HOME/mom-backups}
[ -f "$ENV_FILE" ] || { echo "Missing $ENV_FILE (copy example.env and fill it in)"; exit 1; }
# Without its own key Django falls back to the one in this public repository.
if ! grep -q '^SECRET_KEY=.' "$ENV_FILE"; then
  printf '\nSECRET_KEY=%s\n' "$(head -c 48 /dev/urandom | od -An -tx1 | tr -d ' \n')" >> "$ENV_FILE"
  echo "Added a SECRET_KEY to $ENV_FILE"
fi
install -m 600 "$ENV_FILE" backend/.env

# -p mom keeps the same volumes (and data) whatever directory the checkout is in.
compose() { podman-compose -p mom --env-file backend/.env -f docker-compose.prod.yml "$@"; }

wait_for_db() {
  for _ in $(seq 30); do
    podman exec postgres-db-prod pg_isready -U postgres_user >/dev/null 2>&1 && return
    sleep 2
  done
  echo "Database did not become ready"; return 1
}

# Build first, so a broken build leaves the running site alone.
compose build

# Start the whole stack at once: podman-compose can hang when asked for a single service.
compose down || true
podman ps -aq --filter label=io.podman.compose.project=mom | xargs -r podman rm -f --depend
compose up -d
wait_for_db

# Back up before migrating.
mkdir -p "$BACKUPS" && chmod 700 "$BACKUPS"
backup="$BACKUPS/mom-$(date +%Y%m%d-%H%M%S).sql.gz"
(umask 077; podman exec postgres-db-prod pg_dump -U postgres_user postgres | gzip > "$backup")
echo "Database backed up to $backup"
ls -t "$BACKUPS"/mom-2*.sql.gz | tail -n +11 | xargs -r rm --

podman exec django-backend-prod python manage.py migrate --noinput
# The static volume keeps its old contents across images, so refresh it.
podman exec django-backend-prod python manage.py collectstatic --noinput
podman exec django-backend-prod python manage.py init_minio_bucket

# Fail the deploy unless the site and the API both answer through nginx.
for url in http://127.0.0.1:8081/ http://127.0.0.1:8081/api/schema/; do
  curl -fsS --retry 15 --retry-delay 2 --retry-all-errors -o /dev/null "$url"
done
# Tidying up must not fail a deploy that is already serving.
podman image prune -f >/dev/null || echo "Image prune failed; continuing"
echo "Deployed $(git rev-parse --short HEAD)"
