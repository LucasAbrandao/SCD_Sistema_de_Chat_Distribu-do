# Sistema de chat distribuído

Base do marco **Ambiente e contratos**, com persistência, cadastro, login/JWT e consultas de usuários (fase 1, itens R1 I1–I3). Chat autentica HTTP e Socket.IO; interface de acesso e mensagens permanecem pendentes. Consulte [arquitetura](docs/ARQUITETURA.md), [contratos](docs/CONTRATOS.md) e [progresso](docs/PROGRESSO.md).

## Requisitos

Git, Node.js 22.19.0 (npm 11) e Docker Engine com Compose v2.20+ ou Docker Desktop com containers Linux. Reserve a porta local 8080 e acesso ao npm/Docker Hub. No Windows, execute Docker Desktop ou use Docker Engine no WSL2. Não é necessário instalar PostgreSQL, Redis ou Traefik no host.

## Iniciar a partir de um clone limpo

Na raiz do clone, execute:

```sh
npm ci
npm run setup
npm run typecheck
npm run build
docker compose config --quiet
docker compose up --build -d --wait --wait-timeout 180
npm run smoke
```

Abra http://localhost:8080. `setup` gera `.env` com senha local aleatória e um par RSA em `secrets/`, preservando arquivos existentes. Não versionar esses arquivos. Auth usa a chave privada para emitir JWT RS256; Chat carrega exclusivamente a chave pública RSA (ao menos 2048 bits); chave inválida ou privada impede a inicialização. `.env.example` documenta a configuração sem segredos reais. Apenas Traefik publica porta, ligada a 127.0.0.1; nenhuma infraestrutura externa é criada.

Se Docker estiver apenas no WSL, mantenha um terminal Ubuntu aberto e execute os comandos `docker compose ...` na mesma pasta (ou prefixe-os com `wsl -u root --` se o usuário Linux ainda não tiver acesso ao socket). O terminal mantém a distribuição ativa; encerrá-la pode parar também os containers. Node e npm podem rodar no PowerShell. Não compartilhe `node_modules` entre instalações Node Linux/Windows; o build Docker usa seu próprio `npm ci`.

## Organização e operação

- `apps/web`: React/Vite, página inicial responsiva com estado dos serviços; imagem Nginx.
- `services/auth` e `services/chat`: processos Express separados; Chat prepara Socket.IO e adaptador Redis. Auth separa transporte em `src/transport`, regras em `src/domain` e SQL em `src/persistence`; `src/index.ts` configura o processo.
- `packages/contracts`: tipos públicos REST e eventos; `docs/CONTRATOS.md` distingue Auth implementado das operações Chat previstas.
- `docs`: arquitetura, contratos e progresso; `docs/enunciado` guarda o PDF original da professora.
- `infra`: Nginx e configuração dinâmica de Traefik via arquivo, sem acesso ao socket Docker.
- `tests/smoke.mjs`: verifica interface, duas réplicas por serviço, healthchecks, login inválido 401, API interna não exposta, Chat 401 sem token e recusa do handshake sem identidade pelo proxy.

Compose inicia PostgreSQL com volume persistente, Redis, tarefa única `migrate`, duas réplicas de cada serviço, web e Traefik. O executor `scripts/migrate.mjs` cria os esquemas `auth`/`chat` e a tabela `auth.users`. Registra versão, checksum e horário em `public.scd_migrations`, serializa execuções por advisory lock e aplica SQL + registro em uma transação por arquivo. Reexecução preserva dados; erro desfaz o arquivo atual e impede a inicialização das réplicas. Migrações anteriores bem sucedidas permanecem registradas. Versões aplicadas alteradas/ausentes ou inseridas fora de ordem interrompem a execução. Adicione arquivos `NNN_nome.sql` novos, sem BEGIN/COMMIT; nunca edite os já aplicados. Os esquemas da versão inicial (sem registro) são adotados sem apagá-los. Tabelas inesperadas incompatíveis provocam falha explícita, sem apagar ou sobrescrever dados. Esta base compartilha um usuário PostgreSQL de desenvolvimento; isolamento de propriedade é por esquema.

```sh
docker compose ps
docker compose logs --tail=100
docker compose run --rm migrate
docker compose down
```

`down` preserva o volume PostgreSQL. Não executar `down -v` em dados que devam ser preservados. Para reiniciar, use `docker compose up -d --wait`; para reconstruir, `npm run up`. Rotas públicas `/api/auth`, `/api/chat`, `/socket.io` e `/` preservam os prefixos; `/internal` não é exposto como API. Healthchecks do proxy retiram instâncias não aptas. A URL interna de Auth está preparada para a primeira réplica; balanceamento da consulta interna será entregue no marco de réplicas antes dos testes de falha.

Se `up --wait` falhar, confira `docker compose ps -a` e logs. Se a porta estiver ocupada, altere `PORT` no `.env` e use `BASE_URL` correspondente no smoke. Se houver acesso negado ao socket Docker no WSL, use um terminal com acesso ao daemon ou solicite ao administrador a configuração do usuário. Não registre o conteúdo do `.env` nos logs de evidência.

Alta disponibilidade de infraestrutura e exigência de máquinas distintas aguardam confirmação da professora; isso não impede a preparação local. A fase 1 está autorizada conforme `docs/FASE1.md`; demais fases dependem de nova tarefa.

## Cadastro e usuários fictícios

O padrão é `REGISTRATION_ENABLED=false`, inclusive quando a variável não existe no `.env` anterior. Para criar usuários localmente, defina `REGISTRATION_ENABLED=true` no `.env` e execute `docker compose up -d --wait auth-1 auth-2` (adicione `--build` se houver mudanças de código). Somente o valor exato `true` habilita cadastro; valores diferentes de `true`/`false` impedem a inicialização do Auth.

`POST /api/auth/register` recebe JSON `{username,password}` e retorna 201 `{id,username}`. Username tem 3–32 caracteres ASCII minúsculos `[a-z0-9_]`; senha tem 12–128 pontos de código Unicode, preservada integralmente. Campos extras são rejeitados; corpo JSON exige UTF-8 válido e é limitado a 16 KiB. Hash Argon2id com salt aleatório (19 MiB, duas iterações, paralelismo 1); hash e senha não são retornados nem registrados. Cadastro desabilitado retorna 403, entrada inválida 400, username existente 409 e dependência indisponível 503, sempre com erro estruturado. Login e consultas autenticadas estão disponíveis conforme a seção abaixo.

Para provisionar contas fictícias, salve um arquivo local fora do Git, por exemplo `/tmp/scd-usuarios.json`:

```json
[
  {"username":"demo_alice","password":"senha ficticia alice"},
  {"username":"demo_bruno","password":"senha ficticia bruno"}
]
```

Com cadastro habilitado e ambiente ativo:

```sh
npm run build --workspace @scd/auth
npm run provision:users -- /tmp/scd-usuarios.json
# Para outra porta: BASE_URL=http://localhost:18081 npm run provision:users -- /tmp/scd-usuarios.json
```

O script valida o arquivo inteiro antes de enviar requisições e usa exclusivamente a API pública de cadastro; não contorna a configuração. Reexecutar preserva contas existentes e informa conflitos: a senha fornecida para uma conta existente **não é verificada nem alterada**. Uma falha interrompe o processo sem reverter contas anteriormente criadas; a reexecução é segura. Use somente dados fictícios, mantenha o arquivo fora do repositório e remova-o após o uso. Depois, restaure `REGISTRATION_ENABLED=false` e recrie as réplicas Auth com o mesmo comando. Login já está disponível; a interface será entregue no I4.

## Login, token e consultas de usuários

`POST /api/auth/login` recebe o mesmo JSON de credenciais do cadastro. Sucesso 200 retorna `{accessToken,tokenType:"Bearer",expiresIn:3600,user:{id,username}}`; conta ausente/senha errada retornam o mesmo 401 genérico. Vários logins da mesma conta são permitidos. Envie o token somente no header `Authorization: Bearer <JWT>`; não use URLs nem logs. JWT dura uma hora e exige novo login ao expirar. Ainda não há tela de login neste item.

`GET /api/auth/users?q=demo_&limit=20&after=UUID` busca prefixo literal (underscore incluído), ordena por UUID e retorna `{items,nextCursor}`. Omita `after` na primeira página; repita o cursor enquanto não for nulo. Apenas `q` (0–32 caracteres do domínio de username), `limit` (1–100, padrão 20) e `after` UUID são aceitos, sem repetições.

`POST /internal/users/resolve`, somente na rede Docker Auth, recebe `{ids:[UUID]}` com 1–100 IDs únicos e o mesmo header Bearer; retorna `{users,missingIds}` sem hashes. Não é API pública do Traefik. Contrato e API do verificador técnico reutilizável em [CONTRATOS.md](docs/CONTRATOS.md#login-e-usuários-implementados-r1-i2). Chat reutiliza a mesma política conforme a seção abaixo.

## Identidade no Chat (R1 I3)

HTTP de negócio `/api/chat/*` exige um único header Bearer válido; healthchecks continuam públicos. Sem identidade retorna 401 `UNAUTHENTICATED`; token válido alcança 501 `NOT_IMPLEMENTED` nas rotas de conversas/histórico. Nenhuma conversa/mensagem é persistida ou publicada neste item.

Conecte Socket.IO com `transports:['websocket']` e `auth:{token:accessToken}`. Falha no handshake retorna `connect_error` com `data:{code:"UNAUTHENTICATED",message,requestId}`. A identidade verificada fica em `socket.data.identity` no servidor. Nenhuma sala de conversa ou usuário é associada nesta fase. O timer emite `auth:expired` e desconecta; é removido ao encerrar o socket. Uma checagem adicional antes de processar cada pacote impede aceitar eventos expirados se o event loop atrasar o timer. Um novo login e uma nova conexão são necessários após expiração; logout não revoga tokens emitidos.

```sh
npm run test:chat-identity
# Opcional: validação live em projeto isolado previamente iniciado, com duas réplicas.
COMPOSE_PROJECT_NAME=scdr1i1 PORT=18081 BASE_URL=http://localhost:18081 node tests/chat-proxy.mjs
```

O teste automatizado cria PostgreSQL e Redis exclusivos, sem volumes, Auth HTTP real e dois servidores Chat com adaptador Redis. Cobre assinatura/claims adversos, HTTP protegido, identidade, expiração ativa e ausência de mensagens. Chaves efêmeras ficam no teste; tokens de expiração próxima usam `iat` retroativo e preservam `exp-iat=3600`, sem bypass de produção. O script live habilita cadastro nas duas Auth do projeto indicado, cria uma conta fictícia única e restaura cadastro `false` em `finally`; preserva contas e volumes, sem editar `.env`. Usa a chave local exclusivamente no teste de expiração e também verifica diretamente ambas as Chat pela rede privada. Exige `COMPOSE_PROJECT_NAME` diferente de `scd`, `PORT` e `BASE_URL` explícitos; use apenas projeto de teste.

## Testes de cadastro e migrações

```sh
npm run typecheck
npm run build
npm run test:registration
npm run test:authentication
```

O teste exige Docker ativo e cria um container PostgreSQL 17.6 temporário, porta aleatória ligada somente a 127.0.0.1, sem volumes da aplicação. Verifica migrações novas/existentes, execução concorrente, reexecução, rollback e checksums; cadastro, limites, Argon2id, conflito concorrente e provisionamento repetido. Remove apenas seu próprio container ao terminar. O teste de autenticação também cria PostgreSQL exclusivo e chaves RSA efêmeras: cobre login, sessões simultâneas, claims/assinaturas/expiração adversos, paginação, prefixos, resolução interna e indisponibilidade. O smoke de infraestrutura verifica Chat 401 e recusa do socket sem token, além de saúde e roteamento; não pressupõe tela de login.

## Verificação isolada de clone limpo

`node tests/clean-clone.mjs` exige também RTK no PATH (convenção deste ambiente). O verificador copia somente arquivos não ignorados, cria um snapshot Git temporário e faz um clone local, sem criar commits no repositório da dupla. Executa os passos acima usando a porta 8081 e projeto Compose exclusivo; no Windows usa Docker no WSL como root. Ao terminar, remove os containers e preserva o snapshot e o volume de teste, informando seus caminhos. O uso normal pelo README não exige RTK.
