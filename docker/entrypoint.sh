#!/bin/sh
# Run every service (default) or exactly one: SERVICE=auth|food|planner|progress|gateway
set -e
if [ "${SERVICE:-all}" = "all" ]; then
  exec node /app/scripts/start-backend.mjs
fi
case "$SERVICE" in
  auth|food|planner|progress|gateway) exec node "/app/services/$SERVICE/dist/index.js" ;;
  *) echo "Unknown SERVICE=$SERVICE" >&2; exit 64 ;;
esac
