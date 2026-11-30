#!/bin/bash
set -euo pipefail
project=${LOAD_PROJECT:?Defina LOAD_PROJECT inédito com prefixo scdload}
port=${LOAD_PORT:?Defina LOAD_PORT livre}
output=${LOAD_EVIDENCE:?Defina LOAD_EVIDENCE como diretório inexistente}
chat=${LOAD_CHAT_REPLICAS:-2}
image_tag=${LOAD_IMAGE_TAG:-scdload-load:local}
build=${LOAD_BUILD:-1}
[[ "$image_tag" =~ ^scdload[a-z0-9_.-]*:[a-zA-Z0-9_.-]+$ && "$build" =~ ^[01]$ ]] || { echo 'Imagem ou opção de build inválida' >&2; exit 1; }
[[ "$project" =~ ^scdload[a-z0-9][a-z0-9_-]*$ && "$chat" =~ ^[12]$ ]] || { echo 'Projeto ou réplicas inválidos' >&2; exit 1; }
[[ "$port" =~ ^[0-9]+$ ]] && ((port > 0 && port < 65536)) || { echo 'Porta inválida' >&2; exit 1; }
[[ ! -e "$output" ]] || { echo 'Diretório de evidência já existe' >&2; exit 1; }
bounded() { python3 - "$@" <<'PY'
import os, signal, subprocess, sys
p = subprocess.Popen(sys.argv[2:], start_new_session=True)
try: sys.exit(p.wait(timeout=int(sys.argv[1])))
except subprocess.TimeoutExpired:
    os.killpg(p.pid, signal.SIGKILL)
    p.wait()
    print('Subprocess timeout', file=sys.stderr)
    sys.exit(124)
PY
}
docker_bounded() { bounded 120 docker "$@"; }
containers=$(docker_bounded container ls -a --filter "label=com.docker.compose.project=$project" -q)
volumes=$(docker_bounded volume ls --filter "label=com.docker.compose.project=$project" -q)
networks=$(docker_bounded network ls --filter "label=com.docker.compose.project=$project" -q)
[[ -z "$containers$volumes$networks" ]] || { echo 'Projeto já possui recursos' >&2; exit 1; }
for service in postgres redis migrate auth-1 auth-2 chat-1 chat-2 web traefik; do
  if docker_bounded container inspect "${project}-${service}-1" >/dev/null 2>&1; then echo 'Nome de container ocupado' >&2; exit 1; fi
done
if docker_bounded volume inspect "${project}_postgres-data" >/dev/null 2>&1 || docker_bounded network inspect "${project}_default" >/dev/null 2>&1; then echo 'Nome de volume ou rede ocupado' >&2; exit 1; fi
bounded 10 node -e "const n=require('net').createServer(); n.once('error',()=>process.exit(1)); n.listen(Number(process.argv[1]),'127.0.0.1',()=>n.close())" "$port"
mkdir -m 700 "$output"
work=$(mktemp -d "${TMPDIR:-/tmp}/scdload.XXXXXX")
chmod 700 "$work"
export POSTGRES_USER=scdtest POSTGRES_DB=scdtest POSTGRES_PASSWORD=$(openssl rand -hex 24) REGISTRATION_ENABLED=true PORT="$port"
override="$work/override.yaml"
compose=(docker compose --env-file /dev/null -p "$project" -f compose.yaml -f "$override")
snapshot_scd() {
  local ids
  ids=$(docker_bounded container ls -a --filter label=com.docker.compose.project=scd -q)
  if [[ -n "$ids" ]]; then docker_bounded inspect --format '{{.Id}} {{.Name}} {{.State.Status}} {{.RestartCount}}' $ids; fi
}
snapshot_scd >"$output/scd-before.txt"
node scripts/load-test-manifest.mjs "$output/manifest.json"
started=false
stats_pid=''

cleanup() {
  result=$?
  trap - EXIT
  if [[ -n "$stats_pid" ]]; then kill "$stats_pid" 2>/dev/null || true; wait "$stats_pid" || result=1; node scripts/load-test-resource-summary.mjs "$output/resources.txt" "$output/resources-summary.json" "$output/result.json" || result=1; fi
  if [[ "$started" == true ]]; then
    export REGISTRATION_ENABLED=false
    for service in auth-1 auth-2; do
      if bounded 10 "${compose[@]}" ps --status running --services | grep -qx "$service"; then
        if ! bounded 10 "${compose[@]}" exec -T "$service" node -e "if(process.env.REGISTRATION_ENABLED !== 'false') process.exit(1)" >/dev/null 2>&1; then
          if ! bounded 90 "${compose[@]}" up -d --no-deps --wait --wait-timeout 80 "$service" >/dev/null 2>&1; then echo "Aviso: cadastro não pôde ser desabilitado em $service antes do teardown" >&2; result=1; fi
        fi
        if ! bounded 10 "${compose[@]}" exec -T "$service" node -e "if(process.env.REGISTRATION_ENABLED !== 'false') process.exit(1)" >/dev/null 2>&1; then result=1; fi
      fi
    done
    own_ids=$(docker_bounded container ls -a --filter "label=com.docker.compose.project=$project" -q) || result=1
    if [[ -n "$own_ids" ]]; then docker_bounded inspect --format '{{.Name}} {{.State.Status}} {{.RestartCount}}' $own_ids >"$output/restarts-final.txt" || result=1; fi
    if ! bounded 120 "${compose[@]}" down --remove-orphans >"$output/teardown.log" 2>&1; then
      echo "Falha no teardown; temporários preservados em $work" >&2; exit 1
    fi
    docker_bounded container ls -a --filter "label=com.docker.compose.project=$project" --format '{{.Names}}' >"$output/remaining-containers.txt" || result=1
    docker_bounded network ls --filter "label=com.docker.compose.project=$project" --format '{{.Name}}' >"$output/remaining-networks.txt" || result=1
    docker_bounded volume ls --filter "label=com.docker.compose.project=$project" --format '{{.Name}}' >"$output/preserved-volumes.txt" || result=1
    [[ ! -s "$output/remaining-containers.txt" && ! -s "$output/remaining-networks.txt" ]] || result=1
  fi
  snapshot_scd >"$output/scd-after.txt" || result=1
  if ! cmp -s "$output/scd-before.txt" "$output/scd-after.txt"; then echo 'Aviso: estado externo da stack scd mudou durante a execução' >&2; result=1; fi
  rm -rf "$work"
  exit "$result"
}
trap cleanup EXIT
trap 'exit 143' TERM
trap 'exit 130' INT
umask 077
bounded 30 openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out "$work/private.pem" 2>/dev/null
bounded 30 openssl pkey -in "$work/private.pem" -pubout -out "$work/public.pem" 2>/dev/null
cat > "$override" <<YAML
services:
  auth-1: { image: ${image_tag}-auth, ports: ['127.0.0.1::3000'] }
  auth-2: { image: ${image_tag}-auth, ports: ['127.0.0.1::3000'] }
  chat-1: { image: ${image_tag}-chat, ports: ['127.0.0.1::3000'] }
  chat-2: { image: ${image_tag}-chat, ports: ['127.0.0.1::3000'] }
  migrate: { image: ${image_tag}-auth }
  web: { image: ${image_tag}-web }
secrets:
  jwt_private: { file: $work/private.pem }
  jwt_public: { file: $work/public.pem }
YAML
cat > "$work/disable.sh" <<'SH'
#!/bin/bash
set -euo pipefail
export REGISTRATION_ENABLED=false
read -r -a options <<< "$SCD_COMPOSE_OPTIONS"
docker compose "${options[@]}" up -d --no-deps --wait --wait-timeout 90 auth-1 auth-2 >/dev/null
for service in auth-1 auth-2; do docker compose "${options[@]}" exec -T "$service" node -e "if(process.env.REGISTRATION_ENABLED !== 'false') process.exit(1)"; done
SH
export SCD_COMPOSE_OPTIONS="--env-file /dev/null -p $project -f compose.yaml -f $override"
started=true
if [[ "$build" == 1 ]]; then
  bounded 300 "${compose[@]}" build >"$output/build.log" 2>&1
else
  reference=${LOAD_IMAGE_EVIDENCE:?Defina LOAD_IMAGE_EVIDENCE para a evidência do build original}
  for service in auth chat web; do docker_bounded image inspect --format '{{.Id}}' "${image_tag}-${service}"; done >"$output/images.txt"
  node - "$reference" "$output" <<'JS'
const fs = require('node:fs');
const [ref, current] = process.argv.slice(2);
const expected = JSON.parse(fs.readFileSync(`${ref}/manifest.json`));
const actual = JSON.parse(fs.readFileSync(`${current}/manifest.json`));
if (JSON.stringify(expected.hashes) !== JSON.stringify(actual.hashes) || fs.readFileSync(`${ref}/images.txt`, 'utf8') !== fs.readFileSync(`${current}/images.txt`, 'utf8')) {
  throw Error('Código ou IDs de imagem diferem do build original');
}
JS
fi
bounded 300 "${compose[@]}" up --no-build -d --wait --wait-timeout 180 >"$output/up.log" 2>&1
bounded 120 bash scripts/replicas.sh "$chat" 2 >"$output/replicas.log" 2>&1
bounded 20 sleep 12
ports=()
for ((i=1;i<=chat;i++)); do ports+=("$(bounded 10 "${compose[@]}" port "chat-$i" 3000 | sed 's/.*://')"); done
export LOAD_BASE_URL="http://127.0.0.1:$port" LOAD_OUTPUT="$output/result.json" LOAD_DISABLE_REGISTRATION="$work/disable.sh" LOAD_CHAT_PORTS="$(IFS=,; echo "${ports[*]}")"
for service in auth chat web; do docker_bounded image inspect --format '{{.Id}}' "${image_tag}-${service}"; done >"$output/images.txt"
own_ids=$(docker_bounded container ls -a --filter "label=com.docker.compose.project=$project" -q)
if [[ -n "$own_ids" ]]; then docker_bounded inspect --format '{{.Name}} {{.State.Status}} {{.RestartCount}}' $own_ids >"$output/restarts-before.txt"; fi
export LOAD_STATS_MARKER="$work/start-stats"
node scripts/load-test-resources.mjs "$project" "$LOAD_STATS_MARKER" "$output/resources.txt" &
stats_pid=$!
bounded 600 node scripts/load-test-client.mjs >"$output/client.log" 2>&1
