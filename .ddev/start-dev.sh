#!/usr/bin/env bash
set -euo pipefail

cd /var/www/html

while [ ! -x "/var/www/html/node_modules/.bin/concurrently" ]; do
  sleep 3
done

exec npm run dev
