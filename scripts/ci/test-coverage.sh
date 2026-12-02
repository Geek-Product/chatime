#!/usr/bin/env bash
set -euo pipefail

npm ci
npm run test:coverage
test -s server/coverage/lcov.info
