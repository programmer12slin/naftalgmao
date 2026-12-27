#!/bin/bash
# Naftal GMAO — 100% static site (API runs in the browser, no server needed).
# Serves the built app from dist/ (vite preview). Builds first if needed.
cd "$(dirname "$0")"
export PORT="${PORT:-3000}"
if [ ! -f dist/index.html ]; then
  npm run build
fi
exec npx vite preview --port "$PORT" --host 0.0.0.0 --strictPort
