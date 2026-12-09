#!/usr/bin/env bash
set -euo pipefail

umask 077
set -a
. ./.env.infisical
set +a

required=(APP_URL CHATIME_DATABASE_URL JWT_SECRET UPLOAD_MAX_MB CLIENT_ORIGIN)
for v in "${required[@]}"; do
  test -n "${!v:-}" || { echo "::error::Missing required Infisical secret: $v"; exit 1; }
done

if [[ "$APP_URL" != https://* ]]; then
  echo "::warning::APP_URL is not https:// - browsers only allow Web Push on secure origins"
fi

if [ -n "${VAPID_PUBLIC_KEY:-}" ] && [ -n "${VAPID_PRIVATE_KEY:-}" ]; then
  VAPID_SUBJECT="${VAPID_SUBJECT:-mailto:admin@example.com}"
else
  VAPID_PUBLIC_KEY=""
  VAPID_PRIVATE_KEY=""
  VAPID_SUBJECT=""
  echo "::warning::VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY missing from Infisical - Web Push will be disabled"
fi

printf '%s\n' \
  "PORT=4001" "CHATIME_PORT=4001" "CLIENT_ORIGIN=$CLIENT_ORIGIN" \
  "APP_URL=$APP_URL" "NODE_ENV=${NODE_ENV:?}" \
  "CHATIME_DATABASE_URL=$CHATIME_DATABASE_URL" "UPLOAD_DIR=server/uploads" \
  "UPLOAD_MAX_MB=$UPLOAD_MAX_MB" "JWT_SECRET=$JWT_SECRET" \
  "ACCESS_TOKEN_TTL=15m" "REFRESH_TOKEN_TTL_DAYS=30" \
  "VAPID_PUBLIC_KEY=$VAPID_PUBLIC_KEY" "VAPID_PRIVATE_KEY=$VAPID_PRIVATE_KEY" \
  "VAPID_SUBJECT=$VAPID_SUBJECT" > .env.rendered
chmod 600 .env.rendered
