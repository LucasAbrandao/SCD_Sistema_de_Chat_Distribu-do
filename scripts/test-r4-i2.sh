#!/bin/bash
set -euo pipefail
# Bound each child process, including cleanup. Terminate its process group on timeout.
bounded() {
  python3 - "$@" <<'PY_TIMEOUT'
import os, signal, subprocess, sys
limit = int(sys.argv[1])
p = subprocess.Popen(sys.argv[2:], start_new_session=True)
try:
    sys.exit(p.wait(timeout=limit))
except subprocess.TimeoutExpired:
    os.killpg(p.pid, signal.SIGKILL)
    p.wait()
    print('Subprocess timeout', file=sys.stderr)
    sys.exit(124)
PY_TIMEOUT
}
docker() { bounded 240 docker "$@"; }
project=${COMPOSE_PROJECT_NAME:?Defina um projeto Docker de teste inédito}
port=${PORT:?Defina uma porta local livre}
[[ "$project" =~ ^scd[a-z0-9][a-z0-9_-]*$ && "$project" != scd ]] || { echo 'Projeto de teste inválido' >&2; exit 1; }
[[ "$port" =~ ^[0-9]+$ ]] && ((port > 0 && port < 65536)) || { echo 'Porta inválida' >&2; exit 1; }
containers=$(docker container ls -a --filter "label=com.docker.compose.project=$project" -q)
volumes=$(docker volume ls --filter "label=com.docker.compose.project=$project" -q)
networks=$(docker network ls --filter "label=com.docker.compose.project=$project" -q)
[[ -z "$containers$volumes$networks" ]] || { echo 'Projeto já possui recursos' >&2; exit 1; }
for service in postgres redis migrate auth-1 auth-2 chat-1 chat-2 web traefik; do
  if docker container inspect "${project}-${service}-1" >/dev/null 2>&1; then echo 'Nome de container ocupado' >&2; exit 1; fi
done
if docker volume inspect "${project}_postgres-data" >/dev/null 2>&1 || docker network inspect "${project}_default" >/dev/null 2>&1; then echo 'Nome de volume ou rede ocupado' >&2; exit 1; fi
bounded 10 node -e "const n=require('net').createServer(); n.once('error',()=>process.exit(1)); n.listen(Number(process.argv[1]),'127.0.0.1',()=>n.close())" "$port" || { echo 'Porta ocupada' >&2; exit 1; }
work=$(mktemp -d "${TMPDIR:-/tmp}/scd-r4.XXXXXX")
export COMPOSE_OVERRIDE="$work/override.yaml"
export POSTGRES_USER=scdtest POSTGRES_DB=scdtest POSTGRES_PASSWORD=$(openssl rand -hex 24) REGISTRATION_ENABLED=true
started=false
cleanup() {
  result=$?
  trap - EXIT
  if [[ "$started" != true ]]; then rm -rf "$work"; exit "$result"; fi
  export REGISTRATION_ENABLED=false
  if ! docker compose --env-file /dev/null -p "$project" -f compose.yaml -f "$COMPOSE_OVERRIDE" up -d --wait --wait-timeout 90 postgres redis >/dev/null 2>&1 || ! docker compose --env-file /dev/null -p "$project" -f compose.yaml -f "$COMPOSE_OVERRIDE" up -d --no-deps --wait --wait-timeout 90 auth-1 auth-2 chat-1 chat-2 >/dev/null 2>&1; then echo 'Falha ao restaurar dependências ou desabilitar cadastro' >&2; result=1; fi
  for auth in auth-1 auth-2; do
    if ! docker compose --env-file /dev/null -p "$project" -f compose.yaml -f "$COMPOSE_OVERRIDE" exec -T "$auth" node -e "if(process.env.REGISTRATION_ENABLED !== 'false') process.exit(1)" >/dev/null 2>&1; then echo 'Falha ao verificar cadastro desabilitado' >&2; result=1; fi
  done
  if ! docker compose --env-file /dev/null -p "$project" -f compose.yaml -f "$COMPOSE_OVERRIDE" down --remove-orphans >/dev/null 2>&1; then echo 'Falha ao encerrar stack; credenciais temporárias preservadas em' "$work" >&2; exit 1; fi
  rm -rf "$work"
  exit "$result"
}
trap cleanup EXIT
bounded 30 openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out "$work/private.pem" 2>/dev/null
bounded 30 openssl pkey -in "$work/private.pem" -pubout -out "$work/public.pem" 2>/dev/null
cat > "$COMPOSE_OVERRIDE" <<YAML
services:
  postgres:
    ports: ['127.0.0.1::5432']
  auth-1:
    ports: ['127.0.0.1::3000']
  auth-2:
    ports: ['127.0.0.1::3000']
  chat-1:
    ports: ['127.0.0.1::3000']
  chat-2:
    ports: ['127.0.0.1::3000']
secrets:
  jwt_private:
    file: $work/private.pem
  jwt_public:
    file: $work/public.pem
YAML
started=true
docker compose --env-file /dev/null -p "$project" -f compose.yaml -f "$COMPOSE_OVERRIDE" up --build -d --wait --wait-timeout 180 postgres redis migrate auth-1 chat-1 web traefik
docker compose --env-file /dev/null -p "$project" -f compose.yaml -f "$COMPOSE_OVERRIDE" up --build -d --wait --wait-timeout 180
export CHAT_PORTS="$(docker compose --env-file /dev/null -p "$project" -f compose.yaml -f "$COMPOSE_OVERRIDE" port chat-1 3000 | sed 's/.*://'),$(docker compose --env-file /dev/null -p "$project" -f compose.yaml -f "$COMPOSE_OVERRIDE" port chat-2 3000 | sed 's/.*://')" BASE_URL="http://127.0.0.1:$port"
bounded 300 node tests/r4-i2-dependencies.mjs

bounded 300 node tests/r4-i2-chat-failover.mjs
R4_DEFAULT_RECONNECT=true bounded 300 node tests/r4-i2-chat-failover.mjs
bounded 300 node tests/r4-i2-browser-failover.mjs
