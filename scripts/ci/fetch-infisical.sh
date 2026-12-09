#!/usr/bin/env bash
set -euo pipefail

umask 077
command -v infisical >/dev/null || { echo "::error::Infisical CLI is not installed on runner"; exit 1; }
test -n "${INFISICAL_URL:-}" || { echo "::error::Missing INFISICAL_URL"; exit 1; }
test -n "${INFISICAL_PROJECT_ID:-}" || { echo "::error::Missing INFISICAL_PROJECT_ID"; exit 1; }
test -n "${INFISICAL_ENV:-}" || { echo "::error::Missing INFISICAL_ENV"; exit 1; }

export INFISICAL_DISABLE_UPDATE_CHECK=true
export INFISICAL_DOMAIN="${INFISICAL_URL%/}"
infisical export \
  --projectId="$INFISICAL_PROJECT_ID" \
  --env="$INFISICAL_ENV" \
  --path="${INFISICAL_PATH:-/}" \
  --format=dotenv-eval \
  --output-file=.env.infisical
chmod 600 .env.infisical
