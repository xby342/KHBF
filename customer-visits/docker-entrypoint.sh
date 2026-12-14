#!/bin/sh
set -e

if [ -n "$DATABASE_URL" ]; then
  echo "[startup] Applying database migrations..."
  node scripts/migrate.mjs
fi

echo "[startup] Starting customer-visits server on ${HOSTNAME:-0.0.0.0}:${PORT:-3000}..."
exec node server.js
