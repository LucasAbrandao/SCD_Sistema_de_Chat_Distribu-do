# Progresso do trabalho final

Atualizado em 27/11/2026. A e B são identificadores provisórios dos integrantes.

| Marco | Responsável | Estado | Evidência ou condição |
|---|---|---|---|
| Documentação inicial | Ambos | concluído | AGENTS.md na raiz; arquitetura e progresso em docs/ |
| Colocação no novo repositório | Ambos | concluído | Arquivos no clone local de LucasAbrandao/SCD_Sistema_de_Chat_Distribu-do |
| Organização do diretório principal | Ambos | concluído | Documentação em docs/ e PDF em docs/enunciado/; links locais e referências conferidos |
| Validação da interpretação de disponibilidade | Ambos | pendente | Confirmar com a professora máquinas distintas e falhas de infraestrutura |
| Ambiente e contratos | Ambos | concluído | Build, tipos, oito componentes saudáveis, migração exit 0 e smoke aprovados também em clone limpo local |
| Auth, interface e chat privado | A / B | concluído | Fases 1 e 2 validadas; evidências R2 I4 abaixo |
| Grupos e autorização | A / B | concluído | R3 I1 e I2 concluídos e aprovados |
| Réplicas e recuperação | B / A | em andamento | Entrega entre instâncias e retomada após queda |
| Testes e carga | A / B | pendente | 100 usuários, 20 grupos e medições |
| Relatório e apresentação | Ambos | pendente | Até 10 páginas, URL do código e ensaio |

**Agora** — R2 e R3 concluídos e aprovados. Execução de código R2–R4 em subetapas sequenciais, conforme [EXECUCAO.md](EXECUCAO.md); R4 I1 concluído e aprovado em revisão independente; R4 integral segue em andamento. Cada subetapa usa novos chats Sol 6.1 médio (planejamento/revisão) e Terra 6.1 médio (execução).

### R3 I2 — interface de grupos (concluído e aprovado)

Interface implementada e aprovada em revisão independente. `npm run typecheck`, `npm run build`, `npm run test:web-chat-controller` (11 testes), `npm run test:chat-rest` (11 testes) e `npm run test:chat-identity` (11 testes) passaram. A primeira execução de identity falhou porque uma corrida de teste podia gravar na conversa usada pelo assert seguinte; a fixture foi isolada e eventos correlacionados à tentativa. Chromium em `scdterra3i2b:18103` exercitou criação, remoção, falha simulada de POST, três remetentes, retry com payload idêntico e uma persistência, privado, externo HTTP/socket, reinício planejado e comparação integral de histórico. Stack encerrada sem apagar volume. Repetição `scdterra3i2c:18104` confirmou prontidão direta de cada Chat antes/depois de reinício e grupo de 100 emojis em 320px; stacks encerradas sem remover volumes. Capturas desktop/320 em `evidencias/r3-i2/` foram abertas para inspeção. A execução não representa queda de réplica nem teste de carga. Revisor repetiu tipos/build, controlador (11/11), identity/REST (22/22), diff/sintaxe e integração `scdreview3i2:18106`, com inspeção visual; projeto encerrado sem remover volume. Não repetiu R1 isolado nem clone limpo.

### R3 I1 — backend de grupos (concluído e aprovado)

Em 27/11/2026, tipos, build, `test:chat-identity` (11 testes) e `test:chat-rest` (11 testes) passaram. Auth, PostgreSQL e Redis reais e duas instâncias Chat no mesmo processo exercitaram grupo, terceiro externo, eventos entre instâncias e sessões, nomes Unicode, rollback induzido, Auth inconsistente/lento, grupos idênticos distintos e idempotência cruzada. Grupo de 100 teve todos os membros listados com JWT de teste e o último autenticou no Auth e enviou; não é teste de carga simultânea. Compose isolado `scdterra3i1:18094` construiu os entrypoints, validou três remetentes e externo, histórico e privado e comparou dados após reinício planejado de PostgreSQL e ambas Chat. Projeto encerrado sem apagar volume. O runner final `scdterra3i1e:18094` também comprovou nova mensagem após restart. Revisor independente repetiu tipos, build, identity e REST (22/22), inspeção Unicode, sintaxe e diff, e Compose final `scdreview3i1c:18100`, aprovado incluindo envio após restart; ambos os projetos foram encerrados sem remover volumes. As tentativas anteriores do revisor `scdreview3i1` e `scdreview3i1b` falharam no teste de reconexão pós-restart; corrigiram-se projeto fixo e guardas, prazo/prontidão e reconsulta de portas efêmeras. Foram falhas do teste, não evidência de falha de produção. Interface de grupos permanece pendente; alta disponibilidade e carga não foram validadas neste item.

**R4 I1 — concluído e aprovado** — Balanceamento interno de Auth, seleção independente de réplicas e diagnóstico local implementados. Tipos, build, REST/identity (11/11 cada), prazo total de 2 s (2/2) e integração isolada `scdr4i1executor1132:19442` passaram; queda alternada de Auth, mensagens entre instâncias e isolamento foram observados. Medidas e limites em [R4 I1](R4_I1.md). Revisor repetiu tipos, build, prazo e integração isolada `scdr4i1review1141:18141`, aprovando; detalhes e tempos estão no plano. Cadastro restaurado e stacks encerradas sem remover volumes. R4 I2 e interpretação de disponibilidade seguem pendentes.

**Próximo passo** — R4 I2 cobre recuperação de Chat e falhas de dependências. Sem push/PR/publicação.

**Limites** — Usuário delimitou R2–R4, sem R5/carga ou apresentação e sem novas perguntas. Seguir tolerância a falha de réplicas documentada e registrar limites da infraestrutura. Entrega informada para 30/11/2026. A tentativa anterior do R2 foi desfeita; suas evidências não são validação da nova execução.

## R2 I4 — concluído

Em 26/11/2026: `npm run typecheck`, `npm run build`, cadastro (12), autenticação (8), identidade/mensagens (11), controlador web (8) e REST (11, duas execuções) passaram. REST sincroniza entrada nas esperas controladas antes do vencimento, mantendo 401 e o teste 503 separado. Integração `COMPOSE_PROJECT_NAME=scdterra2i4 PORT=18090 BASE_URL=http://127.0.0.1:18090 npm run test:phase-two` passou regressões R1, fluxo privado, terceiro sem acesso, retry e conflito, paginação e restart planejado de PostgreSQL e ambas Chat com o mesmo volume. HTTP comparou registros completos; Chromium exigiu novo login, recuperou histórico e trocou novas mensagens nos dois sentidos. Migrações foram reexecutadas. O projeto isolado é encerrado sem `-v`, credenciais temporárias removidas; o volume permanece. Não é teste de queda de réplica ou de alta disponibilidade. Revisor independente repetiu tipos, build, controlador (8), diff, REST (11) e integração completa em `scdreview2i4:18092`; aprovou após correções da margem de expiração e proteção contra colisão de recursos. Encerrou seu projeto sem `-v`, com volume preservado. Não repetiu isoladamente cadastro, autenticação, identidade nem inspeção visual histórica de I3.

## R2 I3 — concluído

Interface privada implementada e aprovada em revisão. `npm run typecheck`, `npm run build` e oito testes do controlador passaram; regressões `test:phase-one` passaram em Compose isolado `scdterra2i3:18088`. Chromium com backend real validou duas contas, terceiro sem leitura/envio/evento, reconexão, histórico, paginação com 105 fixtures por coleção, evento alto durante histórico retido e retry após ack descartado, com uma única mensagem persistida. Capturas desktop e 320 px foram inspecionadas em [evidências](evidencias/r2-i3/). O teste de rede usa fechamento controlado do WebSocket e não simula queda de réplica. Os testes do controlador incluem UUID anterior ao cursor, busca antiga e duas criações concorrentes simuladas em ambas as ordens e com erro antigo. Após correção da corrida de criação, tipos, build, oito testes e diff foram repetidos; Docker não foi reaberto para essa correção isolada. Revisor repetiu tipos, build, sete testes anteriores, diff e Chromium completo e inspecionou as capturas; não repetiu phase-one nem build Docker. Recuperação após restart do Chat com volume fica para I4; falhas de réplica ficam para R4. Cadastro foi restaurado para false e o projeto isolado encerrado com `docker compose down`, sem `-v`; volume preservado.

## R2 I2 — concluído

Backend privado com validação, persistência idempotente e eventos após commit implementado; interface e grupos permanecem pendentes. Em 26/11/2026, `npm run typecheck`, `npm run build`, `git diff --check` e `test:chat-identity` passaram. A suíte integra Auth, PostgreSQL e Redis reais e duas instâncias Chat no mesmo processo: autorização, entrega, limites Unicode, idempotência concorrente, bigint, rollback induzido, rejeição de publicação simulada, retry e expiração com locks/pool. Perda de ack foi induzida por desconexão durante inserção; a rejeição de Redis é simulada na Promise de publicação, não uma queda real do serviço. REST passou 11/11 em duas repetições após uma primeira falha intermitente 503 em teste de expiração (esperado 401). Compose isolado `scdterra2i2:18086` validou o entrypoint por envio, evento e histórico; oito serviços saudáveis e migração concluída. Revisor repetiu tipos/build, identidade e REST (21/21), fluxo Compose e classificação dos cinco códigos de rede; não refez build Docker. Stack encerrada com `down`, sem remover volume. Testes de cliente, grupos, carga e recuperação completa pertencem às subetapas seguintes.

## R2 I1 — concluído

Persistência e REST de conversas privadas implementados; envio, grupos e interface de conversa permanecem pendentes. Validação em 26/11/2026, Node 22.19.0 e Docker 29.6.1:

- `npm run typecheck`, `npm run build`, `npm run test:registration` (12), `npm run test:authentication` (8) e `npm run test:chat-identity` (9) passaram. Na primeira tentativa, autenticação encontrou a corrida de inicialização PostgreSQL; a preparação agora aguarda TCP `SELECT 1` e passou na repetição.
- `node --test tests/chat-rest.test.mjs` passou 11 testes, com PostgreSQL e Auth reais e duas instâncias HTTP no mesmo processo: upgrade R1 preservando credencial, concorrência, paginação de 106 conversas e 105 mensagens, bigint, autorização, URI/UTF-8 inválidos, Auth indisponível/inconsistente/lento, redirect e status inesperado, expiração, espera do pool, locks, statement timeout e descarte após timeout do cliente. A simulação de timeout do cliente usa 100 ms para provocar consulta pendente; produção usa 2000 ms.
- Trigger adiada em PostgreSQL confirmou rollback ao expirar antes de commit. Um teste atrasa o retorno do commit no cliente e confirma 401 com dado durável e recuperação da mesma conversa com token vigente; não simula atraso do commit no servidor. O prazo é verificado antes do commit e sua conclusão pode produzir resultado incerto após expiração.
- Compose isolado `scdterra2i1:18084`: build, migração, componentes saudáveis, criação e histórico pelo Traefik via `tests/chat-proxy.mjs`; `test:phase-one -- --keep-stack` passou smoke autenticado, navegador desktop/mobile, restart e migrações. Uma primeira invocação isolada do smoke parou após a parte pública por ausência de arquivo de contas; integração posterior executou o smoke completo. Stack encerrada com `down`, sem apagar volume.
- Revisor independente repetiu tipos/build, REST 11/11 e integração fase 1 em projeto separado, incluindo smoke autenticado e navegador automatizado; rebuild final, proxy, oito componentes saudáveis e migração exit 0 aprovados; projeto `scdreview2i1:18085` encerrado com `down`, sem remover volume. Não revisou visualmente capturas nem executou clone limpo. Revisão encontrou e motivou correções em prazo/commit, redirects e HTTP 201 do Auth.

## Evidências executadas em 26/11/2026 — R1 I1

Estado: **concluído**, com aprovação independente do item R1 I1 em 26/11/2026. Node 22.19.0, Docker Desktop/Engine 29.6.1 no macOS. Cadastro em módulos de transporte/regras/persistência, UUID/username único e hash Argon2id; configuração desabilitada por padrão; provisionamento usa a API sem alterar contas existentes.

| Comando/cenário executado | Resultado |
|---|---|
| `npm run typecheck` e `npm run build` | Quatro workspaces aprovados |
| `npm run test:registration` | 12 testes aprovados com PostgreSQL 17.6 real em container temporário exclusivo, sem volume da aplicação |
| Migrações pelo teste acima | Banco novo, esquemas legados com dados preservados, tabela inesperada incompatível recusada sem perda, reexecução, dois executores concorrentes, rollback de SQL/versão, recuperação após falha e detecção de checksum/versão ausente/fora de ordem |
| Cadastro/provisionamento pelo teste acima | Entradas válidas/inválidas, JSON UTF-8 válido (UTF-16 e bytes inválidos recusados) e limites Unicode/16 KiB, cadastro desabilitado, hash/salt/verificação sem trim, oito cadastros concorrentes com um sucesso e sete conflitos, indisponibilidade 503, provisionamento repetido sem troca de credenciais |
| `COMPOSE_PROJECT_NAME=scdr1i1 PORT=18081 docker compose config --quiet` e `docker compose up --build -d --wait --wait-timeout 180` com essas variáveis | Build Docker com Argon2 nativo; oito componentes saudáveis, migrate exit 0; recursos separados do projeto padrão |
| `BASE_URL=http://localhost:18081 npm run smoke` | Interface, saúde e duas réplicas por serviço aprovadas; login/Chat ainda 501 e Socket.IO recusado como antes |
| Cadastro/provisionamento real pelo Traefik em 18081 | Padrão 403; habilitação explícita nas duas réplicas permite criar duas contas fictícias; CLI repetida preserva ambas e informa conflitos; hash Argon2id verificado dentro do container |
| `docker compose run --rm migrate` e reinício de PostgreSQL/Auth no projeto isolado | Reexecução aprovada; três versões registradas; conta e senha preservadas após reinício |

Revisor independente repetiu tipos, build, os 12 testes de banco, smoke e `git diff --check`, e inspecionou o Compose ativo. Um achado de codificação foi corrigido antes da aprovação: UTF-16/bytes UTF-8 inválidos agora retornam 400; U+FFFD válido mantém a senha intacta. O revisor não refez o build Docker independentemente; o executor fez o rebuild e ambos conferiram o ambiente resultante.

Código e comandos reproduzíveis: `scripts/migrate.mjs`, `scripts/provision-users.mjs`, `tests/registration.test.mjs` e [README](../README.md). Projeto de validação `scdr1i1`, porta 18081; cadastro restaurado para desabilitado. Não foi executado `clean-clone.mjs`; commit local autorizado após revisão, sem push/PR. Login, JWT, operações de usuários, identidade no Chat e interface de acesso continuam pendentes em I2–I4.

## Evidências executadas em 26/11/2026 — R1 I2

Estado: **concluído**, aprovado na revisão independente em 26/11/2026. Sem alteração nas migrações I1. Login, busca e resolução separam transporte, regras e SQL; `packages/security` contém somente a política técnica JWT para reutilização no I3. Chat e interface continuam pendentes.

| Comando/cenário executado | Resultado |
|---|---|
| `npm run typecheck` e `npm run build` | Cinco workspaces aprovados; dependências JOSE fixadas e incluídas no build Docker |
| `npm run test:registration` | 12 testes I1 aprovados, incluindo migrações e cadastro concorrente; expectativa de login atualizada para validação 400 |
| `npm run test:authentication` | 8 testes aprovados: PostgreSQL 17.6 real exclusivo e HTTP; credenciais estritas/Unicode e transporte UTF-8/16 KiB; erro genérico 401; quatro logins simultâneos permitidos; JWT/claims/assinaturas adversos, chave diferente, alg none/HS256/RS512, nbf futuro/inválido, cabeçalho crítico desconhecido e expiração real; busca/paginação/prefixo literal; resolução única de até 100 IDs; indisponibilidade 503 |
| Compose `scdr1i1`, porta 18081: `docker compose up --build -d --wait --wait-timeout 180` | Imagens construídas com `npm ci`; oito componentes saudáveis e migrate exit 0, volume preservado |
| `BASE_URL=http://localhost:18081 npm run smoke` | Interface/saúde/duas réplicas preservadas; login incorreto 401, API interna não encaminhada ao Auth, Chat ainda 501 e socket recusado com NOT_IMPLEMENTED |
| Conferência live adicional no Compose | Cadastro fictício/login pelo proxy, 12 consultas com mesmo JWT nas réplicas e resolução interna nas duas Auth aprovados; chamada pública de resolve com token recebe fallback 405 do Nginx, sem acesso ao Auth. Cadastro restaurado para false; volume preservado |
| `git diff --check` | Sem erros de whitespace |

Revisor independente repetiu tipos, build, os 20 testes, smoke e diff/check, todos aprovados. Cenários adicionais com PostgreSQL exclusivo: 45 contas paginadas em 20/20/5 sem lacunas/duplicações, parâmetros repetidos codificados, controles inválidos, claims assinados adversos nos dois endpoints protegidos e header Authorization duplicado recusado com 401. Conferiu cadastro false nas duas Auth, oito componentes healthy e migrate exit 0; não refez o build Docker, executado pelo executor. Sem achados bloqueantes.

Contrato técnico do verificador e API interna em [CONTRATOS.md](CONTRATOS.md#login-e-usuários-implementados-r1-i2); comandos em [README](../README.md#login-token-e-consultas-de-usuários). Chaves dos testes são efêmeras; tokens ficam só em memória/headers, sem logs ou URLs. Nenhum commit/push/PR/publicação; `clean-clone.mjs` não executado.

## Evidências executadas em 26/11/2026 — R1 I3

Estado: **concluído**, aprovado na revisão independente em 26/11/2026. Chat reutiliza `@scd/security` com pública RSA e separa transporte HTTP/socket da inicialização de infraestrutura. Não há salas de negócio nem handlers/persistência/publicação de mensagens.

| Comando/cenário executado | Resultado |
|---|---|
| `npm run typecheck` e `npm run build` | Cinco workspaces aprovados; Chat compila o verificador compartilhado também em build individual |
| `npm run test:registration` e `npm run test:authentication` | 20 testes I1/I2 aprovados, com PostgreSQL exclusivo |
| `npm run test:chat-identity` / `node --test tests/chat-identity.test.mjs` | 9 testes com PostgreSQL/Redis exclusivos, Auth HTTP real e duas Chat com adaptador Redis; identidade server-side, assinatura/algoritmos/claims adversos e ausentes/tipos inválidos, HTTP 401 antes de 501, headers duplicados, token em query recusado, expiração ativa e guarda de pacote com timer ainda pendente, desconexão e ausência de mensagens; transporte do adaptador Redis conferido por evento exclusivo do teste |
| Compose `scdr1i1:18081`: `docker compose up --build -d --wait --wait-timeout 180` com `COMPOSE_PROJECT_NAME=scdr1i1 PORT=18081` | Build com `npm ci`, oito componentes healthy; migrate exit 0; volume preservado |
| `COMPOSE_PROJECT_NAME=scdr1i1 PORT=18081 BASE_URL=http://localhost:18081 node tests/chat-proxy.mjs` | Cadastro fictício e login pelo Traefik; 12 conexões e requisições HTTP autenticadas; conexão direta a cada Chat na rede privada com token do Auth; `auth:expired` precede disconnect pelo proxy; cadastro temporariamente true e restaurado false nas duas Auth sem editar `.env`, contas/volumes preservados |
| `BASE_URL=http://localhost:18081 npm run smoke` | Interface inicial/saúde/duas réplicas preservadas, Chat 401 sem token e socket recusado com code/message/requestId; nenhuma tela de login pressuposta |
| `git diff --check` | Sem erros de whitespace |

Revisor independente repetiu tipos/build e os 29 testes I1/I2/I3, script live pelo Traefik, smoke e diff/check, todos aprovados. Conferiu oito componentes healthy e migrate exit 0. Probes adicionais: header/query não substituem `auth.token`; `auth.token` array/null recusado; `aud` numérico, `sub` nulo, `exp` fracionário e duração incorreta recusados em HTTP/socket; entrypoint real rejeita arquivo de chave privada antes de acessar infraestrutura. Sem achados bloqueantes. O revisor não refez o build Docker, executado pelo executor; validou o ambiente resultante. Cadastro restaurado false nas duas Auth.

Tokens de expiração próxima são assinados somente nos testes, com `iat` retroativo e duração contratual de 3600 segundos. O processo recebe somente pública; nenhum bypass de teste entra em produção. Timer é limpo ao desconectar; nova checagem de prazo antes de cada pacote cobre atraso do event loop. Futuras operações assíncronas deverão checar validade antes de efeitos de negócio. Sem revogação/consulta de existência a cada conexão. Interface continua pendente em I4; conversas/mensagens ficam na fase 2. Não foram executados commits, push, PR, publicação nem `clean-clone.mjs` pelo executor.

## Evidências executadas em 26/11/2026 — R1 I4

Estado: **concluído**, aprovado na revisão independente em 26/11/2026. A fase 1 não inclui chat privado: o marco “Auth, interface e chat privado” permanece em andamento e fases 2–6 continuam pendentes.

| Comando/cenário executado | Resultado |
|---|---|
| `npm run typecheck` e `npm run build` | Cinco workspaces aprovados; web compila contracts antes de consumir tipos, inclusive em build Docker sem dist prévio |
| `npm run test:registration`, `npm run test:authentication`, `npm run test:chat-identity` | 29 testes aprovados novamente: banco novo/legado/reexecução, cadastro/unicidade/validação, login/claims adversos, APIs protegidas e expiração real durante conexão |
| `COMPOSE_PROJECT_NAME=scdr1i1 PORT=18081 BASE_URL=http://localhost:18081 npm run test:phase-one -- --keep-stack` | Build Docker, oito componentes healthy, migrate exit 0; duas novas contas fictícias, cadastro restaurado false, duas reexecuções de migração e restart PostgreSQL/Auth sem perda; login e busca protegida pelo proxy; resolução protegida nas duas Auth e API interna não exposta |
| Smoke integrado e repetição final | Página/saúde/distribuição em duas réplicas por serviço preservadas; login real 200, credencial incorreta 401, socket válido aceito, ausente e adulterado recusados; Chat HTTP protegido |
| Chromium real via `tests/web-session.mjs` | Desktop 1440×1000 e celular 390×844, duas sessões independentes; erro de senha, loading/desabilitado, logout, reload exige login, storage vazio, HTTP 401 e handshake adulterado retornam ao login; expiração durante conexão e recuperação de foco com timers suspensos; resposta 401 antiga não encerra nova sessão |
| Conferência visual | Executor abriu os quatro screenshots de login e sessão autenticada desktop/mobile: labels, legibilidade e ausência de overflow verificadas; capturas finais em `docs/evidencias/fase1/` |
| `git diff --check` | Sem erros de whitespace |

Sessão somente em memória, sem refresh ou revogação de JWT; geração de sessão e AbortController impedem callbacks antigos de alterar sessão atual. Prazo absoluto do JWT é observado por timer e eventos de foco/visibilidade. UI mostra usuário, conexão e limite de mensagens futuras sem antecipar conversas. Cadastro via procedimento explícito no README; sem tela de cadastro necessária.

Revisor independente repetiu tipos/build, Auth/Chat (17 testes), cadastro (12 testes), navegador e integração completa em `scdreviewi4:18083`, incluindo banco novo, reexecução, restart e APIs/smoke. Conferiu telas em 390px/320px sem overflow, recuperação de conexão e ausência de tokens em URL/logs/cookies/IndexedDB. Prova controlada confirmou que login antigo e callback obsoleto não restauram/derrubam sessão seguinte e só um socket permanece ativo. Nenhum achado bloqueante. Na primeira execução conjunta das suítes houve perda de conexão PostgreSQL após `pg_isready` em cadastro; a repetição isolada passou 12/12. Trata-se de limitação transitória observada na preparação do teste, sem falha funcional reproduzida; não foi alterada nesta tarefa.

Projetos isolados `scdr1i1:18081` (executor) e `scdreviewi4:18083` (revisor) encerrados com `down`, sem `-v`; volumes e todas as contas preservados. A stack de trabalho não foi alterada. Capturas Chromium em viewports de desktop/celular; não houve teste em aparelho físico/Safari. Clone limpo **não** foi reexecutado; a evidência abaixo é histórica. Sem commits/push/PR/publicação pelo executor.

## Evidências executadas em 20/11/2026

Ambiente: Windows, Node 22.19.0, npm 11.7.0; Docker Engine 29.7.2 e Compose 5.5.0 no Ubuntu 24.04/WSL2. Docker não está no PATH Windows; comandos Docker executados com `wsl -u root --` porque o usuário Linux não tem acesso ao socket. Não foi necessário instalar ferramentas globais. Dependências npm instaladas e fixadas no lockfile.

| Comando executado | Resultado |
|---|---|
| `npm run setup` | `.env` e chaves RSA locais gerados, ignorados pelo Git |
| `npm run typecheck` | Web, Auth, Chat e contracts aprovados |
| `npm run build` | Quatro workspaces compilados; bundle React/Vite gerado |
| `npm audit` | Zero vulnerabilidades reportadas após atualizar Vite para 7.3.8 |
| `wsl -u root -- docker compose config --quiet` | Configuração válida |
| `wsl -u root -- docker compose up --build -d --wait --wait-timeout 180` | Imagens construídas; após corrigir healthcheck IPv4 do Nginx e porta interna do Traefik, subida aprovada com `up -d --wait --wait-timeout 180` |
| `npm run smoke` | Interface 200; duas instâncias distintas de Auth e Chat; healthchecks 200; rotas de negócio 501; Socket.IO recusa namespace com NOT_IMPLEMENTED pelo Traefik |
| `node tests/clean-clone.mjs` | PASS: clone Git local sem dependências, `.env` ou chaves; repetiu npm ci/setup/tipos/build, Compose build/up e smoke na porta 8081 |
| `docker compose ps -a` no clone | Oito componentes healthy; tarefa migrate finalizada com código 0 |

Snapshot de validação aprovado: `C:\Users\lucas\AppData\Local\Temp\scd-clean-DfL4oL\clone`, projeto `scdclean1795207773811`. O script encerrou os containers desse projeto; snapshot e volume de teste foram preservados. Como o repositório original não tem commits, o script fez um commit somente no snapshot temporário e clonou esse snapshot, sem alterar o índice ou histórico da dupla. Duas tentativas anteriores detectaram os problemas corrigidos de healthcheck e porta; a execução final passou integralmente.

Contratos REST, autenticação, erros, paginação e Socket.IO revisados em `CONTRATOS.md`, com tipos em `packages/contracts`. Cadastro/login/envio/grupos/carga não foram implementados nem testados neste marco. A interface inicial mostra o estado dos serviços; não houve validação visual em navegador nesta etapa.

## Pendências e limites

- Sem bloqueio técnico para este marco. Para usar Docker pelo usuário Linux sem root, o administrador pode configurar o acesso ao socket; o procedimento WSL como root já foi validado.
- Manter terminal WSL aberto ao operar Docker Engine nesta instalação; o encerramento automático da distribuição pode parar os containers. README registra o procedimento.
- Professora: confirmar abrangência de alta disponibilidade (infraestrutura e máquinas distintas). Permanece pendente sem impedir esta base.
- Revisão pela dupla e publicação via PR ainda pendentes; nenhum push foi feito. Demais marcos permanecem pendentes.
- Base usa um usuário PostgreSQL local e esquemas separados. R1 I1 acrescenta executor versionado e cadastro; identidade/autorização JWT estão implementadas na fase 1; autorização de conversas e balanceamento de consultas internas Auth continuam pendentes nas fases 2–4.
