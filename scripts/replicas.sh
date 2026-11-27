#!/bin/bash
set -euo pipefail
if [[ $# != 2 || ! "$1" =~ ^[12]$ || ! "$2" =~ ^[12]$ ]]; then
  echo 'Uso: scripts/replicas.sh CHAT(1|2) AUTH(1|2)' >&2
  exit 1
fi
# Compose options can select the same project and overrides used at startup.
read -r -a options <<< "${SCD_COMPOSE_OPTIONS:-}"
compose=(docker compose "${options[@]}")
"${compose[@]}" up -d --no-deps chat-1 auth-1
if [[ "$1" == 2 ]]; then "${compose[@]}" up -d --no-deps chat-2; else "${compose[@]}" stop chat-2; fi
if [[ "$2" == 2 ]]; then "${compose[@]}" up -d --no-deps auth-2; else "${compose[@]}" stop auth-2; fi
