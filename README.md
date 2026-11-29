# Sistema de chat distribuído

Fase 1 de usuários/autenticação implementada: persistência, cadastro, login/JWT, consultas protegidas e interface responsiva. Chat autentica HTTP e Socket.IO. R2 acrescenta conversas privadas, envio e interface com sincronização de histórico; grupos têm backend e interface de criação e mensagens. Consulte [arquitetura](docs/ARQUITETURA.md), [contratos](docs/CONTRATOS.md), [progresso](docs/PROGRESSO.md) e [medições de carga](docs/evidencias/carga/intensidade/RESULTADOS.md).

## Requisitos

Git, Node.js 22.19.0 (npm 10.9.3 na revisão Q4) e Docker Engine com Compose v2.20+ ou Docker Desktop com containers Linux. Reserve a porta local 8080 e acesso ao npm/Docker Hub. No Windows, execute Docker Desktop ou use Docker Engine no WSL2. Não é necessário instalar PostgreSQL, Redis ou Traefik no host.

Para uma verificação agregada em instalação nova, execute `npm ci` e `npm run verify:local`. Ela reúne formatação, lint, tipos, build, guardrails e testes Node: backend com PostgreSQL/Redis isolados, diagnósticos, prazo e controlador web. Exige Docker CLI e daemon acessível, além de acesso ao npm e ao Docker Hub para instalação e primeiras imagens; não inicia a stack Compose nem usa a porta 8080. `npm run test:local` executa as suítes locais após um build prévio. O agregado não substitui integrações Compose, navegador ou R4 e não mede carga.

Os comandos de qualidade requerem Node.js 22.13 ou superior na série 22. Após `npm ci`, use `npm run quality` para conferir formatação, lint e tipos; `npm run format` aplica a formatação aos arquivos de código e configuração previstos, e `npm run format:check` apenas verifica. `npm run test:contract-guardrails` verifica exemplos positivos e negativos dos contratos e eventos usados pelo Chat.

## Iniciar a partir de um clone limpo

Na raiz do clone, execute:

```sh
npm ci
npm run setup
npm run typecheck
npm run build
docker compose config --quiet
docker compose up --build -d --wait --wait-timeout 180

# Provisione usuários conforme a seção abaixo; depois:
SMOKE_USERS_FILE=/tmp/scd-usuarios.json npm run smoke
```

Abra [http://localhost:8080](http://localhost:8080). `setup` gera `.env` com senha local aleatória e um par RSA em `secrets/`, preservando arquivos existentes. Não versionar esses arquivos. Auth usa a chave privada para emitir JWT RS256; Chat carrega exclusivamente a chave pública RSA (ao menos 2048 bits); chave inválida ou privada impede a inicialização. `.env.example` documenta a configuração sem segredos reais. Apenas Traefik publica porta, ligada a 127.0.0.1; nenhuma infraestrutura externa é criada.

Se Docker estiver apenas no WSL, mantenha um terminal Ubuntu aberto e execute os comandos `docker compose ...` na mesma pasta (ou prefixe-os com `wsl -u root --` se o usuário Linux ainda não tiver acesso ao socket). O terminal mantém a distribuição ativa; encerrá-la pode parar também os containers. Node e npm podem rodar no PowerShell. Não compartilhe `node_modules` entre instalações Node Linux/Windows; o build Docker usa seu próprio `npm ci`.

## Leitura e manutenção

Comece por `packages/contracts/src/index.ts` e `packages/security/src/index.ts`; em cada serviço, leia `src/index.ts`, `transport`, `application` e `persistence`. Em Chat, `integration/auth-users.ts` resolve usuários no Auth. No web, siga `session.ts` → `chat/Chat.tsx` e componentes → `chat/controller.ts` → `synchronization.ts`, `attempts.ts`, `messages.ts` e `user-directory.ts`.

Ao mudar contratos, atualize consumidores e validação runtime e execute `npm run verify:local` e as integrações afetadas. Regras e validação pertencem à aplicação, consultas de negócio e mapeamentos à persistência, apresentação aos componentes. Preserve o cliente único por transação, locks e fronteira de commit; transporte converte erros e publica após commit. Casos de uso não dependem de Express, Socket.IO ou status HTTP. Mudanças de interface ou recuperação exigem também os runners de navegador ou R4 pertinentes.

## Organização e operação

- `apps/web`: React/Vite, login responsivo, sessão em memória e estado da conexão autenticada; imagem Nginx.
- `services/auth` e `services/chat`: processos Express separados; Chat prepara Socket.IO e adaptador Redis. Ambos separam transporte em `src/transport`, casos de uso e validações em `src/application` e SQL em `src/persistence`; `src/index.ts` configura cada processo.
- `packages/contracts`: tipos públicos REST e eventos; `docs/CONTRATOS.md` distingue operações implementadas das previstas.
- `docs`: arquitetura, contratos e progresso; `docs/enunciado` guarda o PDF original da professora.
- `infra`: Nginx e configuração dinâmica de Traefik via arquivo, sem acesso ao socket Docker.
- `tests/smoke.mjs`: verifica interface, duas réplicas por serviço, healthchecks, login real e inválido 401, API interna não exposta, Chat 401 sem token, socket válido e recusa do handshake sem identidade pelo proxy. Exige `SMOKE_USERS_FILE` apontando para o JSON fictício provisionado.

Compose inicia PostgreSQL com volume persistente, Redis, tarefa única `migrate`, duas réplicas de cada serviço, web e Traefik. O executor `scripts/migrate.mjs` cria os esquemas `auth`/`chat` e a tabela `auth.users`. Registra versão, checksum e horário em `public.scd_migrations`, serializa execuções por advisory lock e aplica SQL + registro em uma transação por arquivo. Reexecução preserva dados; erro desfaz o arquivo atual e impede a inicialização das réplicas. Migrações anteriores bem sucedidas permanecem registradas. Versões aplicadas alteradas/ausentes ou inseridas fora de ordem interrompem a execução. Adicione arquivos `NNN_nome.sql` novos, sem BEGIN/COMMIT; nunca edite os já aplicados. Os esquemas da versão inicial (sem registro) são adotados sem apagá-los. Tabelas inesperadas incompatíveis provocam falha explícita, sem apagar ou sobrescrever dados. Esta base compartilha um usuário PostgreSQL de desenvolvimento; isolamento de propriedade é por esquema.

```sh
docker compose ps
docker compose logs --tail=100
docker compose run --rm migrate
docker compose down
```

`down` preserva o volume PostgreSQL. Não executar `down -v` em dados que devam ser preservados. Para reiniciar, use `docker compose up -d --wait`; para reconstruir, `npm run up`. Rotas públicas `/api/auth`, `/api/chat`, `/socket.io` e `/` preservam os prefixos; `/internal` não é exposto como API. Healthchecks do proxy retiram instâncias não aptas. Chat resolve usuários pelo entrypoint interno do Traefik, balanceado entre as Auth; a detecção de falha pode causar erros transitórios.

Se `up --wait` falhar, confira `docker compose ps -a` e logs. Se a porta estiver ocupada, altere `PORT` no `.env` e use `BASE_URL` correspondente no smoke. Se houver acesso negado ao socket Docker no WSL, use um terminal com acesso ao daemon ou solicite ao administrador a configuração do usuário. Não registre o conteúdo do `.env` nos logs de evidência.

Alta disponibilidade de infraestrutura e exigência de máquinas distintas aguardam confirmação da professora; isso não impede a preparação local. A fase 1 está concluída; a execução de R2–R4 foi autorizada em subetapas conforme [EXECUCAO](docs/EXECUCAO.md). R5/carga foi concluída e revisada; [resultados e limites](docs/evidencias/carga/intensidade/RESULTADOS.md). Relatório e apresentação permanecem pendentes.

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

O script valida o arquivo inteiro antes de enviar requisições e usa exclusivamente a API pública de cadastro; não contorna a configuração. Reexecutar preserva contas existentes e informa conflitos: a senha fornecida para uma conta existente **não é verificada nem alterada**. Uma falha interrompe o processo sem reverter contas anteriormente criadas; a reexecução é segura. Use somente dados fictícios, mantenha o arquivo fora do repositório e remova-o após o uso. Depois, restaure `REGISTRATION_ENABLED=false` e recrie as réplicas Auth com o mesmo comando. Entre pela interface usando as contas provisionadas.

## Login, token e consultas de usuários

`POST /api/auth/login` recebe o mesmo JSON de credenciais do cadastro. Sucesso 200 retorna `{accessToken,tokenType:"Bearer",expiresIn:3600,user:{id,username}}`; conta ausente/senha errada retornam o mesmo 401 genérico. Vários logins da mesma conta são permitidos. Envie o token somente no header `Authorization: Bearer <JWT>`; não use URLs nem logs. JWT dura uma hora e exige novo login ao expirar. A interface usa URLs relativas, token somente em memória e `auth.token` no socket. Atualizar a página exige novo login. Logout local encerra a conexão, mas não revoga JWT já emitido. Expiração, erro de autenticação no handshake e HTTP 401 encerram a sessão com explicação; recuperar foco também verifica o prazo.

`GET /api/auth/users?q=demo_&limit=20&after=UUID` busca prefixo literal (underscore incluído), ordena por UUID e retorna `{items,nextCursor}`. Omita `after` na primeira página; repita o cursor enquanto não for nulo. Apenas `q` (0–32 caracteres do domínio de username), `limit` (1–100, padrão 20) e `after` UUID são aceitos, sem repetições.

`POST /internal/users/resolve`, somente na rede Docker Auth, recebe `{ids:[UUID]}` com 1–100 IDs únicos e o mesmo header Bearer; retorna `{users,missingIds}` sem hashes. Não é API pública do Traefik. Contrato e API do verificador técnico reutilizável em [CONTRATOS.md](docs/CONTRATOS.md#login-e-usuários-implementados-r1-i2). Chat reutiliza a mesma política conforme a seção abaixo.

## Identidade no Chat (R1 I3)

HTTP de negócio `/api/chat/*` exige um único header Bearer válido; healthchecks continuam públicos. Sem identidade retorna 401 `UNAUTHENTICATED`; token válido permite criar e listar conversas privadas e grupos e consultar seu histórico. Envio e publicação estão implementados para ambos; a interface também atende grupos. Use `npm run test:chat-rest` para executar a integração isolada com PostgreSQL e Auth reais.

Conecte Socket.IO com `transports:['websocket']` e `auth:{token:accessToken}`. Falha no handshake retorna `connect_error` com `data:{code:"UNAUTHENTICATED",message,requestId}`. A identidade verificada fica em `socket.data.identity` no servidor. O servidor associa o socket à sala do usuário autenticado para entregar eventos aos participantes. O timer emite `auth:expired` e desconecta; é removido ao encerrar o socket. Uma checagem adicional antes de processar cada pacote impede aceitar eventos expirados se o event loop atrasar o timer. Um novo login e uma nova conexão são necessários após expiração; logout não revoga tokens emitidos.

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

O teste exige Docker ativo e cria um container PostgreSQL 17.6 temporário, porta aleatória ligada somente a 127.0.0.1, sem volumes da aplicação. Verifica migrações novas/existentes, execução concorrente, reexecução, rollback e checksums; cadastro, limites, Argon2id, conflito concorrente e provisionamento repetido. Remove apenas seu próprio container ao terminar. O teste de autenticação também cria PostgreSQL exclusivo e chaves RSA efêmeras: cobre login, sessões simultâneas, claims/assinaturas/expiração adversos, paginação, prefixos, resolução interna e indisponibilidade. O smoke verifica login real/socket válido e recusa sem token, além de saúde, duas réplicas e roteamento.

## Verificação isolada de clone limpo

A execução registrada em 20/11/2026 é histórica. `tests/clean-clone.mjs` cria commit auxiliar em snapshot temporário e seu smoke inicial ainda não provisiona contas para o fluxo atual. Não foi executado na fase 1. Antes de reutilizá-lo, adaptar provisionamento/credenciais do smoke e obter autorização aplicável aos commits auxiliares. O procedimento manual de instalação acima usa `npm ci`, setup e Compose; não exige RTK.

## Integração final da fase 1 e navegador

```sh
npx playwright install chromium
npm run typecheck
npm run build
npm run test:registration
npm run test:authentication
npm run test:chat-identity
COMPOSE_PROJECT_NAME=scdphase1 PORT=18082 BASE_URL=http://localhost:18082 npm run test:phase-one
```

Use um nome exclusivo e uma porta livre para os testes isolados. O último comando constrói e inicia sua própria stack, habilita cadastro temporariamente, cria duas contas fictícias novas, restaura cadastro false, reexecuta migrações, reinicia PostgreSQL/Auth sem apagar volumes e confirma login após o reinício. Valida busca e resolução internas protegidas, smoke real e Chromium desktop (1440×1000)/celular (390×844): duas sessões, estados de erro/carregamento, logout/reload, ausência de storage, HTTP 401, handshake inválido, expiração e recuperação de foco com timers suspensos. Uma resposta antiga não pode derrubar a sessão seguinte. Os testes de banco anteriores cobrem também banco novo/legado, unicidade e claims adversos.

Por padrão o script encerra apenas seu projeto com `down`, preservando volumes. `-- --keep-stack` mantém a stack para revisão; o comando informa a pasta temporária de screenshots; o arquivo temporário de credenciais fictícias (modo 600) é removido ao terminar. Termine a revisão com `COMPOSE_PROJECT_NAME=scdphase1 PORT=18082 docker compose down`. A stack de trabalho e seus volumes não são alterados. Não executar `tests/clean-clone.mjs` nesta fase; a evidência de clone limpo em PROGRESSO é histórica.

### Interface de conversas privadas

Depois de entrar, busque o username e abra uma conversa. A lista e o histórico são atualizados ao reconectar, recuperar foco e periodicamente. O envio indica persistência, não leitura. Se a confirmação não chegar, use **Tentar novamente** para repetir a mesma tentativa; enquanto desconectado, o envio fica indisponível. Atualizar a página exige novo login.

`node --test tests/web-chat-controller.test.mjs` exercita sincronização simulada. Para `npm run test:web-chat`, suba um Compose **exclusivo**, habilite temporariamente cadastro nas réplicas Auth e informe `COMPOSE_PROJECT_NAME` e `BASE_URL`; o teste adiciona contas, conversas e mensagens fictícias diretamente ao banco isolado e por padrão grava capturas em `docs/evidencias/r2-i3`. Defina `WEB_CHAT_ARTIFACTS` para um diretório novo, sem substituir capturas históricas. Não execute contra dados da dupla. Restaure cadastro desabilitado e encerre o projeto sem remover volumes.

Para preservar capturas históricas e usar chaves próprias, prefira a receita isolada em [Q3](docs/QUALIDADE_Q3.md#evidências-de-execução): gere par RSA e credenciais temporárias, use override Compose das secrets, `COMPOSE_ENV_FILES=/dev/null`, projeto e porta inéditos, `WEB_TEST_JWT_PRIVATE_KEY` correspondente e `WEB_CHAT_ARTIFACTS` em diretório ainda inexistente. Não sobrescreva secrets do checkout. Capturas e logs em `/tmp` são temporários, não evidências versionadas.

### Integração do chat privado

Após `npm run setup`, instalar Chromium com `npx playwright install chromium`. Com Docker disponível, escolha projeto Compose inédito e porta livre:

```sh
COMPOSE_PROJECT_NAME=scdphase2 PORT=18090 BASE_URL=http://127.0.0.1:18090 npm run test:phase-two
```

O comando recusa recursos existentes do projeto e porta ocupada; constrói a stack, executa a regressão da fase 1 e o fluxo privado em Chromium e pelo Traefik. Reinicia PostgreSQL e ambas as Chat com o mesmo volume, reexecuta migrações e compara histórico integral; testa retomada e novas mensagens. O cadastro é temporariamente habilitado. Ao fim encerra somente esse projeto sem `-v`, preservando seu volume, e remove as credenciais temporárias e as capturas do teste privado. As capturas da regressão R1 permanecem na pasta temporária informada pelo comando, sem o arquivo de credenciais. Se `WEB_CHAT_ARTIFACTS` apontar para diretório inexistente, o runner o cria e preserva as capturas privadas. Não usar contra a stack da dupla. É reinício planejado local, não teste de tolerância a falhas de infraestrutura.

Para suítes locais isoladas, use `npm run verify:local`; elas complementam a integração Compose e não substituem o comando acima. `test:phase-two` já inclui a regressão da fase 1.

### Integração do backend de grupos

`npm run test:diagnostics` verifica correlação e sanitização dos diagnósticos de Auth e Chat.

`npm run test:chat-identity` e `npm run test:chat-rest` executam testes com dependências reais isoladas. Para testar também os entrypoints em Compose, escolha um projeto Docker inédito e uma porta livre:

```sh
COMPOSE_PROJECT_NAME=scdgrupoteste PORT=18094 npm run test:chat-groups-compose
```

O comando recusa recursos já associados ao projeto e porta ocupada, cria credenciais temporárias, habilita cadastro apenas nessa stack e publica portas efêmeras das duas Chat em localhost para testar distribuição. Ao terminar, encerra o projeto sem apagar o volume PostgreSQL; não altera `.env` nem as chaves locais. O teste reinicia PostgreSQL e Chat com o mesmo volume. Isso não comprova recuperação de falha de réplica. A interface permite criar grupos com participantes fixos e reutiliza o fluxo de mensagens privadas. Para executar a integração com Chromium, use `COMPOSE_PROJECT_NAME=scdteste PORT=18104 npm run test:web-groups-compose` com projeto e porta inéditos; o volume é preservado. `WEB_GROUP_ARTIFACTS` permite escolher um diretório novo para preservar capturas sem substituir as históricas.

### Réplicas nomeadas e diagnóstico local

Com a stack já iniciada e migrações concluídas, `scripts/replicas.sh 1 2` seleciona uma Chat e duas Auth; `scripts/replicas.sh 2 1` seleciona duas Chat e uma Auth; `scripts/replicas.sh 2 2` restaura ambas. Os argumentos são Chat e Auth, respectivamente. Para projetos ou overrides, informe as opções do Compose em `SCD_COMPOSE_OPTIONS` (sem espaços nos caminhos), por exemplo `SCD_COMPOSE_OPTIONS="-p scdteste -f compose.yaml -f /tmp/override.yaml" scripts/replicas.sh 1 2`. Aguarde saúde e convergência dos healthchecks do proxy antes de testar. Parar uma Chat desconecta seus sockets. Alternar Chat preserva Auth e dados; não é autoscaling. Uma terceira réplica exige declarar outro serviço nomeado, incluí-lo no pool de `infra/routes.yaml` e ajustar scripts de seleção e evidência.

Respostas de Auth e Chat trazem `X-SCD-Instance`. `GET /diagnostics/sockets`, acessível apenas diretamente na rede Docker da Chat, retorna instância, sockets autenticados atuais e conexões aceitas acumuladas locais. Não contém dados de usuários. O endpoint não é roteado publicamente. A porta 8081 interna do Traefik não é publicada no host; sua única rota resolve usuários e exige JWT. PostgreSQL, Redis, Traefik e host permanecem pontos únicos de falha.

Para repetir a integração R4 I1, use projeto e porta inéditos: `COMPOSE_PROJECT_NAME=scdr4teste PORT=18120 bash scripts/test-r4-i1.sh`. O runner recusa colisões, cria credenciais temporárias, usa sockets pelo proxy e publica portas efêmeras de Chat apenas para diagnóstico. Restaura cadastro desabilitado, encerra sem `-v` e preserva o volume isolado. Não representa carga nem recuperação de Chat.

Para repetir os cenários de R4 I2 com Docker, Python 3 e Chromium disponíveis, use um projeto e porta inéditos: `COMPOSE_PROJECT_NAME=scdr4falhas PORT=18121 npm run test:r4-i2`. O runner cria credenciais efêmeras, recusa colisões, expõe portas temporárias de serviços somente em localhost para diagnóstico e teste, restaura cadastro desabilitado e encerra sem remover o volume de teste. Ele interrompe réplicas e dependências apenas na stack isolada. Os 105 envios sequenciais são uma fixture funcional de paginação, não estudo de carga. As medições e limitações constam em [R4 I2](docs/R4_I2.md).

### Instrumento de teste de carga

Os comandos atuais usam nomes funcionais e variáveis `LOAD_*`. As evidências históricas mantêm os comandos e hashes originais; depois da renomeação, crie uma nova referência com `LOAD_BUILD=1` para repetir os experimentos.

O instrumento usa contas e grupos sintéticos, tráfego por Traefik e projeto Compose isolado. Requer Docker, Python 3, OpenSSL e Node 22. Execute os testes do contabilizador e da agenda com `npm run test:load-unit`. O plano, as metas e as limitações estão em [Instrumento de carga](docs/INSTRUMENTO_DE_CARGA.md); as seis mínimas e o par intenso foram executados e [revisados independentemente](docs/evidencias/carga/intensidade/REVISAO.md).

Crie previamente apenas o diretório pai de evidências e escolha projeto, porta e diretório de resultado inéditos. Exemplo pequeno, com duas Auth, uma Chat, dois grupos de cinco, duas ondas e drenagem de 1,5 s:

```sh
mkdir -p docs/evidencias/carga/instrumento
LOAD_PROJECT=scdloadexemplo1 LOAD_PORT=18901 LOAD_EVIDENCE=docs/evidencias/carga/instrumento/exemplo1 \
  LOAD_CHAT_REPLICAS=1 LOAD_GROUPS=2 LOAD_WAVES=2 LOAD_INTERVAL_MS=1000 LOAD_DRAIN_MS=1500 npm run test:load
```

Os padrões da carga mínima são 20 grupos, 24 ondas, intervalo de 5 s e drenagem de 15 s. Para comparar rodadas, use a mesma seed hexadecimal de 16 caracteres em `LOAD_SEED`; sem ela, uma seed é gerada e registrada. Para reutilizar as mesmas imagens de uma execução anterior, informe `LOAD_BUILD=0 LOAD_IMAGE_EVIDENCE=docs/evidencias/carga/instrumento/exemplo1`, além de novos projeto, porta e diretório. O runner confere os hashes das fontes e IDs das imagens; a tag padrão é `scdload-load:local`, configurável por `LOAD_IMAGE_TAG`. Use `LOAD_CHAT_REPLICAS=2` para a outra condição, mantendo duas Auth. `LOAD_NEGATIVE=1` suprime eventos de um receptor no cliente para testar a detecção; esse resultado controlado não representa perda real de rede.

A saída contém manifest, resultado JSON, amostras Docker e resumo de CPU/memória, IDs das imagens, estado da stack `scd` e nomes dos volumes retidos. Latências usam relógio monotônico do cliente; ausência de push e recuperação por histórico são contadas separadamente. CPU Docker pode ultrapassar 100%, e memória de container não é memória total do host. O runner recusa projeto, porta e evidência ocupados, usa credenciais temporárias, encerra somente seu projeto sem `-v` e preserva seu volume. Um erro de teardown preserva os arquivos temporários para recuperação. Não executa túnel nem altera a stack `scd`.
