#!/usr/bin/env sh
set -eu

if [ ! -f .dev.vars ]; then
  secret="$(node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))")"
  printf "SESSION_SECRET=%s\n" "$secret" > .dev.vars
  echo "Generated local .dev.vars with random SESSION_SECRET"
fi

npx wrangler types
npx wrangler d1 migrations apply DB --local

exec npx wrangler dev --ip 0.0.0.0 --port 8787
