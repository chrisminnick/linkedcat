#!/usr/bin/env bash
# Starts the production image against an empty Postgres and checks that it behaves.
# usage: scripts/smoke-container.sh <image>
set -euo pipefail

image=${1:?usage: smoke-container.sh <image>}
docker image inspect "$image" >/dev/null || { echo "FAIL no such image: $image"; exit 1; }

id="linkedcat-smoke-$$"
url="postgresql://linkedcat:linkedcat@$id-db:5432/linkedcat"

cleanup() {
  docker rm -f "$id-app" "$id-noinvite" "$id-db" >/dev/null 2>&1 || true
  docker network rm "$id" >/dev/null 2>&1 || true
}
trap cleanup EXIT

fail() {
  echo "FAIL $1"
  docker logs "$id-app" 2>&1 | tail -30
  exit 1
}

docker network create "$id" >/dev/null
docker run -d --name "$id-db" --network "$id" \
  -e POSTGRES_USER=linkedcat -e POSTGRES_PASSWORD=linkedcat -e POSTGRES_DB=linkedcat \
  postgres:18 >/dev/null
# Asking over TCP skips the temporary server Postgres runs while it sets itself up.
for _ in $(seq 60); do
  docker exec "$id-db" pg_isready -q -h 127.0.0.1 -U linkedcat && break
  sleep 0.5
done

run_app() {
  docker run -d --name "$1" --network "$id" -p 127.0.0.1::10000 \
    -e PORT=10000 -e SESSION_SECRET=smoke-only -e DATABASE_URL="$url" "${@:2}" "$image" >/dev/null
}
run_app "$id-app" -e INVITE_CODE=smoke

base="http://$(docker port "$id-app" 10000/tcp | head -1)"
for _ in $(seq 120); do
  curl -fsS "$base/health" >/dev/null 2>&1 && healthy=1 && break
  sleep 0.5
done
[ "${healthy:-}" = 1 ] || fail 'answers /health within 60 seconds'
echo 'ok   answers /health'

page=$(curl -sS -i -H 'X-Forwarded-Proto: https' "$base/register")
grep -q 'name="inviteCode"' <<<"$page" || fail 'asks for an invite code'
echo 'ok   asks for an invite code'
grep -qi '^set-cookie: lc.sid=.*; Secure' <<<"$page" || fail 'sends a secure session cookie'
echo 'ok   sends a secure session cookie'

css=$(grep -o '/assets/site.css[^"]*' <<<"$page" | head -1)
curl -fsS "$base$css" >/dev/null || fail 'serves the stylesheet'
echo 'ok   serves the stylesheet'

[ "$(docker exec "$id-app" id -u)" != 0 ] || fail 'does not run as root'
echo 'ok   does not run as root'

docker stop -t 15 "$id-app" >/dev/null
code=$(docker inspect -f '{{.State.ExitCode}}' "$id-app")
[ "$code" = 0 ] || fail "stops cleanly (exit code $code)"
echo 'ok   stops cleanly'

run_app "$id-noinvite"
code=$(timeout 60 docker wait "$id-noinvite") || fail 'refuses to start without an invite code'
[ "$code" != 0 ] || fail 'refuses to start without an invite code'
# Captured first: with pipefail, grep -q leaving early would look like a failure.
logs=$(docker logs "$id-noinvite" 2>&1)
grep -q 'Set INVITE_CODE' <<<"$logs" || fail 'explains the missing invite code'
echo 'ok   refuses to start without an invite code'
