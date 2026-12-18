#!/usr/bin/env bash
set -euo pipefail

set -a
. ./.env.infisical
set +a

test -n "${SONAR_HOST_URL:-}" || { echo "::error::Missing SONAR_HOST_URL in Infisical"; exit 1; }
test -n "${SONAR_TOKEN:-}" || { echo "::error::Missing SONAR_TOKEN in Infisical"; exit 1; }
test -s server/coverage/lcov.info || { echo "::error::Missing coverage report"; exit 1; }

docker run --rm --network host \
  -e SONAR_HOST_URL \
  -e SONAR_TOKEN \
  -v "$PWD:/usr/src:ro,Z" \
  sonarsource/sonar-scanner-cli:latest \
  -Dsonar.projectKey=chatime \
  -Dsonar.projectName=Chatime \
  -Dsonar.sources=server,web \
  -Dsonar.exclusions=**/node_modules/**,**/dist/**,**/build/**,**/coverage/**,**/uploads/** \
  -Dsonar.javascript.lcov.reportPaths=server/coverage/lcov.info \
  -Dsonar.sourceEncoding=UTF-8 \
  -Dsonar.qualitygate.wait=false
