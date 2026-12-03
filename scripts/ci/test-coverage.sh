#!/usr/bin/env bash
set -euo pipefail

npm ci --prefer-offline
npm run test:coverage
test -s server/coverage/lcov.info
