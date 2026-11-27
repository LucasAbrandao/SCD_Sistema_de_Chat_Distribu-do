# Q2 — Responsabilidades backend e diagnóstico seguro

Estado: concluído; revisão técnica e documental independente aprovada em 27/11/2026.
Base inspecionada: `60bfe37` (Q1 aprovada), branch `codex/roadmap-entrega`, checkout inicialmente limpo.

## Objetivo e limites

Organizar Auth/Chat por responsabilidades reais: casos de uso, validações e erros de aplicação, SQL/rows/mapeamentos, unidade transacional, transporte e composição. Preservar stack, funcionalidades, mensagens/status públicos, JWT, protocolo HTTP/socket e dados. Sem migrações, dependências novas, framework, interfaces especulativas ou pacote genérico de utilidades. R5 e R6 não começam nesta tarefa.

O planejador edita somente este documento e passa a revisor somente leitura após congelá-lo. Executor será o único editor de código e registrará evidências neste documento e referência curta em `PROGRESSO.md`, preservando histórico. Apenas o principal edita `QUALIDADE.md` e `EXECUCAO.md`. Preservar quaisquer alterações preexistentes e docs do principal. Esta dupla não cria chats/agentes, branches, commits, push, PR ou publicação. Não executar `tests/clean-clone.mjs`.

## Observações da base e decisão local

- Chat tem aproximadamente 800 linhas de fonte. `persistence/conversations.ts` concentra quatro operações, SQL, regras de autorização/idempotência, mapeamento e controle delicado de transação. `transport/app.ts` também coordena resolução de participantes no Auth. Extração apenas por tamanho deixaria essas responsabilidades misturadas.
- `domain/conversations.ts` contém `HttpError`, expiração e parsers; HTTP e socket repetem classificação de falha de dependência. Auth é menor: casos de uso já existem em `domain`, mas validação/erros estão junto de cadastro e a persistência importa `RegistrationError` desse módulo.
- `transport/redis-publication.ts` evita rejeição não observada retornando zero, porém não registra a falha. HTTP e socket geram `requestId` sem registro correlacionável. O transporte de identidade também produz erros diretamente.
- As provas existentes observam banco real, restrições adiadas, expiração em locks/pool/SQL/COMMIT, resposta tardia de COMMIT durável e processo morto depois de gravação externamente observada. São invariantes, não obstáculos a simplificar.

A proposta abaixo é uma decisão de organização baseada nesses arquivos; benefício de manutenção ainda não foi medido. A alternativa de manter operações atômicas inteiras no repositório diminuiria o diff, mas manteria regras de aplicação junto do SQL. A separação escolhida mantém a sequência transacional explícita em cada caso de uso, usando consultas concretas ligadas ao mesmo cliente; não introduz um framework de repositórios. Não se exige uma pasta `domain` vazia ou uma entidade por substantivo.

## Árvore e responsabilidades propostas

Nomes abaixo são o alvo; pequenas fusões/renomeações coesas são permitidas se comunicadas ao revisor com a responsabilidade resultante. Não criar fachadas que somente repassem todas as chamadas para manter caminhos internos antigos. Imports internos dos testes/scripts podem acompanhar a mudança.

```text
services/auth/src/
  application/
    authentication.ts       # login, Argon2/JWT e configuração técnica já existente
    registration.ts         # cadastro, habilitação, hash e criação
    validation.ts           # parsers de credenciais, busca e resolução
    errors.ts               # erros de aplicação sem status HTTP
  persistence/users.ts      # quatro consultas atuais, rows e tradução pontual de unicidade
  transport/
    app.ts                  # rotas, JSON, health e respostas
    identity.ts             # proteção HTTP hoje embutida em app.ts
    errors.ts               # mapeamento Auth preservado e resposta correlacionada
  diagnostics.ts            # emissor local restrito de registros técnicos
  index.ts                  # configuração, composição e ciclo de vida
services/chat/src/
  application/
    conversations.ts        # criar/listar/histórico; coordenação com Auth e fluxo transacional
    messages.ts             # validação/envio e sequência atômica de idempotência/autorização
    validation.ts           # parsers atuais, incluindo paginação e conteúdo
    errors.ts               # erros de aplicação e guarda de expiração, sem HTTP
  persistence/
    transaction.ts          # aquisição, deadline, COMMIT/rollback/release atuais
    conversations.ts        # consultas concretas no cliente da transação, sem política HTTP
    rows.ts                 # tipos e mapeamentos SQL→DTO, bigint como string
  integration/auth-users.ts # fetch, deadline total e validação da resposta do Auth
  transport/
    app.ts                  # rotas/JSON/health; chama casos de uso
    identity.ts             # HTTP/handshake, salas, timer e guarda por pacote
    messages.ts             # socket/ack, emissão pós-commit e correlação
    errors.ts               # classificação comum Chat e projeções HTTP/socket
    redis-publication.ts    # contenção da rejeição + diagnóstico, sem esperar peers
    socket-types.ts         # mapas e socket.data de Q1 preservados
  diagnostics.ts            # emissor local e contexto de correlação, se necessário
  index.ts                  # configuração, composição e ciclo de vida
```

Auth não recebe unidade transacional nova: suas operações SQL atuais são pontuais. Busca/resolução podem chamar os parsers e o repositório diretamente nas rotas; não criar casos de uso que apenas deleguem. As primitivas Argon2/JWT podem permanecer em `application/authentication.ts`: extrair adaptadores/interfaces só para essas bibliotecas aumentaria a estrutura sem necessidade. Separar seus parsers/erros já resolve o acoplamento observado.

No Chat, os casos de uso recebem dependências concretas por factory/construtor simples. A resolução remota pertence à criação da conversa, com token/identidade explícitos; o transporte não decide existência de participantes. URL/querystring é entrada de transporte: o parser preserva semântica e ordem de validação existentes, entregando entradas normalizadas à aplicação. As consultas podem ser funções que recebem `PoolClient` ou objeto pequeno ligado a ele; não criar interface genérica de armazenamento. A unidade transacional fornece o mesmo cliente para toda a operação. A aplicação decide autorização, conflito/idempotência e resultado a partir das consultas, sem SQL nos transportes. Preservar guards entre awaits: mover uma checagem junto de sua consulta não autoriza removê-la.

## Invariantes obrigatórios

1. Preservar strings SQL e seus parâmetros, ordem das consultas/locks e isolamento atual. Mover consultas não é autorização para otimizá-las. No envio: advisory lock por remetente/tentativa antes de consultar conversa e membro; autorização antes de consultar tentativa; conflito de conteúdo/conversa; incremento da posição e inserção quando necessário; consulta dos membros. Tudo dentro da mesma transação. Não fazer autorização/idempotência antes ou depois dela como substituto das verificações atuais.
2. Criar conversa/membros atomicamente; dupla privada ordenada/única e grupos independentes. Histórico verifica existência e participação na mesma transação da leitura. Listagem conserva paginação/filtros. UUID normalizado, unicidade, trimming, Unicode/NUL, limites, chaves extras e cursores continuam iguais. Preservar precedência de validação/erros, inclusive `NOT_IMPLEMENTED` nas factories sem dependência, usada pelos testes.
3. Extrair `transaction` sem reescrever o algoritmo: aquisição e checagem de expiração após espera pelo pool; BEGIN; timeouts SQL/lock; guards antes/depois das consultas; prazo restante do COMMIT com margem de 10 ms; `set_config`; constraints imediatas; COMMIT; guarda após retorno; tratamento de `57014` limitado por expiração; flags de committed/released/discard; destruição no query read timeout e release único. Expiração posterior a COMMIT durável não desfaz a gravação; cliente recupera pelo mesmo identificador. Resultado incerto de COMMIT não vira promessa de rollback. Documentar isso junto da unidade extraída.
4. O deadline de resolução Auth inclui headers e consumo do corpo, aborta e limpa timer; expiração local prevalece no finally da consulta remota como hoje. Não antecipar/repetir chamadas nem retirar validação runtime do resultado. Auth preserva Argon2id/custo, dummy hash para conta ausente, JWT RS256/claims/TTL, proteção de headers duplicados e JSON UTF-8/16 KiB.
5. Erros de aplicação expressam código/mensagem, sem `HttpError`, `status` ou import Express/Socket.IO. Conversão para status pertence ao transporte. Persistência pode traduzir violação de unicidade conhecida em erro de aplicação sem importar um caso de uso inteiro. Erros desconhecidos continuam sanitizados. Não mapear todo erro SQL para indisponibilidade indiscriminadamente.
6. Chat usa uma classificação compartilhada para códigos de dependência/erro de aplicação; projeção HTTP acrescenta tratamento de body-parser/URIError e precedência de expiração. Socket conserva retorno ausente para ack inválido, socket desconectado ou identidade expirada. Mensagens/status existentes não mudam. Preservar diferenças Auth: conjunto de códigos/regexes e mensagem de JSON são distintos do Chat (`55P03` e `connection terminated` não eram regras Auth). Não uniformizar serviços mudando comportamento.
7. Confirmação e `message:new` continuam depois do retorno confirmado da transação. Não esperar peers/Redis para ack. Timer, `auth:expired` antes de disconnect, guarda por pacote, salas derivadas da identidade, reconexão e shutdown limitado permanecem. Não usar desconexão explícita de namespace no shutdown para impedir reconexão.

## Diagnóstico sanitizado e correlação

Implementar um emissor pequeno por serviço, com sink injetável para provas e padrão stderr estruturado. Não criar pacote compartilhado por duplicação de poucas linhas. Dados permitidos são campos explícitos: serviço/instância, operação de enumeração fixa, código técnico de allowlist e correlação gerada pelo servidor. Não serializar `error`, stack, cause, message bruta, payload, conteúdo, username, senha/hash, token, headers, SQL/parâmetros, URLs, IDs de usuário/conversa ou dados de conexão. Código técnico desconhecido vira valor fixo; não ecoar `error.code` arbitrário. Falha do sink não pode alterar ack/transação nem lançar rejeição não observada.

- Gerar correlação uma vez por requisição HTTP ou tentativa socket; o mesmo `requestId` da resposta de erro deve constar no registro seguro. Cobrir erros produzidos diretamente em proteção HTTP/handshake e fallbacks, além do middleware/ack. Contexto é interno; não aceitar correlação do cliente, adicionar campos ao protocolo ou incluir tokens em contexto assíncrono. Health mantém seus corpos atuais; falha de dependência pode ter correlação apenas interna.
- Operações são nomes fixos de rotas/eventos, nunca `originalUrl` ou path fornecido pelo cliente. Erro esperado pode registrar código seguro, sem descrição livre; erros técnicos precisam distinguir ao menos dependência/erro interno e operação. Eventos de conexões ociosas PostgreSQL/Redis devem usar o mesmo formato seguro com correlação própria, sem fingir pertencer a uma requisição.
- O catch síncrono da emissão pós-commit e a rejeição assíncrona em `containRedisPublication` deixam de ser silenciosos. Preservar o proxy/assinatura e retorno de fallback atual; não aguardar peers nem propagar rejeição ao ack. Capturar somente contexto técnico no momento da chamada para poder reportar a falha tardia. Se usado contexto assíncrono local para atravessar o adaptador, verificar a API primária do Node 22 e provar que duas emissões concorrentes não trocam requestId. Publicações internas sem requisição recebem correlação própria.
- Não transformar falha de publicação em falha de persistência. Os registros dizem publicação falhou, sem afirmar entrega/perda definitiva; histórico/retry continuam a recuperação existente. Não adicionar métricas, dashboards, endpoint público ou exportador.

## Arquivos autorizados e sequência

1. Fontes `services/auth/src` e `services/chat/src`: mover/editar/criar módulos delimitados acima; remover módulos antigos substituídos. Manter entrypoints `dist/index.js` e o comportamento Compose. Não alterar `packages/contracts` ou security para facilitar a refatoração.
2. `tests/*.mjs`, `tests/contract-guardrails.ts` e `scripts/provision-users.mjs`: ajustes de imports/construção dos objetos reais quando necessários. Preservar todas as provas/asserts existentes. O harness pós-commit deve chamar o caso de uso real e observar a gravação de fora antes da barreira, sem substituir por implementação falsa. Testes novos coesos de erros/diagnóstico são permitidos e devem entrar em comando npm reproduzível; `package.json` só pode ganhar esse script e globs necessários, sem dependências/lockfile novos. Não mexer no frontend.
3. `docs/ARQUITETURA.md`: atualizar somente organização/responsabilidades backend e significado/limites do diagnóstico, refletindo o resultado. `README.md`: somente comando adicional de teste se criado. Este documento e `PROGRESSO.md`: resultados, limites e referência curta. Não editar históricos/capturas nem `QUALIDADE.md`/`EXECUCAO.md`.
4. Começar pela extração mecânica de parsers/erros e unidade transacional, depois separar queries/workflows e composição; adicionar classificação/diagnóstico e provas. Fazer checagens curtas entre movimentos antes da regressão completa. Mudança fora dessas áreas exige justificativa ao revisor/principal, sem ampliar escopo por conta própria.

## Validação exigida ao executor

Tudo abaixo é planejado, não executado neste planejamento.

1. `npm run quality`, `npm run build`, `npm run test:contract-guardrails`, novo comando de diagnóstico e `git diff --check`. Conferir diff completo e ausência de segredos/gerados/alterações no frontend ou de contratos. Comparar SQL extraído com a base e documentar sequência de operações por caso de uso; não basta contar consultas. Conferir asserts existentes, distinguindo ajustes de montagem/imports de mudanças de critério.
2. Build/typecheck raiz e individuais Auth/Chat em cópia temporária da árvore atual sem `.git`, `node_modules`, `dist`, `.env`, secrets, evidências e gerados; `npm ci` do lockfile e build sem dist prévio. Não remover dist nem instalar concorrentemente na árvore compartilhada. Não usar `git archive HEAD` como cópia da implementação não comitada. Compose deve construir a árvore atual pelo Dockerfile existente.
3. Executar suites registration, authentication, chat-identity e chat-rest pelos scripts npm; `node --test tests/auth-deadline.test.mjs` e `npm run test:web-chat-controller`. Referência Q1: 42 backend + 2 prazo + 11 controlador, sem skips; registrar totais reais, nenhum teste existente pode desaparecer. Cobrir as provas de concorrência/mesma tentativa entre conversas, posição, acesso negado, paginação bigint, constraints adiadas, timeout SQL/cliente/pool/lock, expiração e COMMIT durável tardio.
4. Provas novas de diagnóstico: falhas HTTP e socket reais ou montadas com os transportes reais e sink capturado; assert do mesmo requestId no erro e no log; falha técnica desconhecida e conhecida, JSON malformado/Auth com mapeamento preservado; proteção HTTP e handshake; canários sensíveis em message/cause/code/payload/token/headers/URL não aparecem em nenhum campo serializado. Incluir falha síncrona de emissão e rejeição assíncrona de publish, ack ainda bem sucedido após persistência, nenhuma rejeição não observada e sink que lança não quebra comportamento. Se contexto assíncrono for adotado, prova de duas operações concorrentes com correlações distintas e falhas fora de ordem. Não testar somente o logger isolado.
5. `npm run test:chat-groups-compose`: privado/grupos com HTTP/socket/ack/eventos, autorização, remetentes concorrentes em duas réplicas e persistência/restart. Usar projeto inédito e porta livre com guardas do runner.
6. `npm run test:r4-i2` completo e isolado: falha de dependências, processo morto pós-commit sem ack, recuperação, falha simétrica das Chat, reconexão padrão/controlada, histórico paginado no Chromium, shutdown e configuração real dos entrypoints. Sem carga R5. É obrigatório pela extração transacional/composição, mesmo com suites menores verdes.

`test:web-groups-compose` não é mínimo nesta tarefa sem alteração frontend; repetir se houver mudança indireta de protocolo/comportamento suspeita ou dúvida não resolvida. Nunca ajustar expectativas para acomodar a refatoração. Registrar falhas ambientais e sua investigação, sem declará-las aprovação.

Antes de cada runner, conferir seus requisitos/variáveis e guardas. Projetos Docker, portas e diretórios temporários devem ser inéditos e separados dos usados em Q1 e dos do revisor. `down` sem `-v`; preservar todos os volumes, .env, chaves, configurações e capturas existentes. Não executar setup/up/down da stack da dupla, nem deixar servidores temporários ativos. Não imprimir credenciais ao registrar comandos/logs. Verificar containers/redes/processos criados ao encerrar e informar volumes temporários preservados.

## Revisão independente e aceite

Após a entrega do executor, o revisor inspeciona diff contra `60bfe37`, os módulos finais e imports de consumidores (inclusive provisionamento e filho pós-commit). Confere SQL/ordem de locks, mesma conexão em cada fluxo, guards em awaits, flags COMMIT/release e classificação/mensagens Auth/Chat. Confere acoplamento dos tipos de Q1 e inexistência de wrappers/camadas sem responsabilidade. Nenhum resultado do executor substitui a revisão.

Mínimo independente em cópia temporária sem dist, sem disputar instalações/builds com executor: `npm ci`, quality, build raiz/individuais Auth/Chat, guardrails, suites backend/prazo/controlador, provas de diagnóstico, Compose grupos e runner R4 I2 completo em recursos próprios. R4 é repetido independentemente porque o código transacional e de composição mudou. Qualquer correção posterior requer nova inspeção e repetição dos cenários afetados antes do aceite final. Revisão da documentação e encerramento dos recursos também fazem parte do aceite.

Achados são enviados diretamente ao executor e ao principal, sem edições do revisor na árvore compartilhada. Executor responde com correção/evidência ou objeção concreta; revisor verifica. Só aprovar com critérios atendidos, documentação coerente, resultados e limites reais registrados. Ambos confirmam explicitamente que TODAS as edições e comandos terminaram. Principal integra apenas depois dessa revisão final; Git de integração continua fora desta dupla.

## Evidências da execução e revisão

Execução e revisão independente concluídas; documentação aprovada em 27/11/2026. Todas as edições e comandos do executor e revisor foram encerrados. Auth separou validação, erros, cadastro/autenticação e proteção HTTP. Chat mantém um serviço de aplicação coeso para criação, listagem, histórico e envio; consultas tipadas e mapeamentos ficam em persistência, com unidade transacional extraída. O transporte compartilha classificação Chat; a resolução de usuários é coordenada pelo caso de uso. Diagnósticos estruturados têm sink injetável e correlação gerada no servidor; contexto de publicação é capturado sincronamente, sem contexto assíncrono global nem espera por Redis.

Conferência SQL contra `60bfe37`: as strings foram preservadas; a inserção de membros, anteriormente repetida nas duas ramas, é agora uma consulta reutilizada. Envio mantém lock advisory → conversa/membro → tentativa → posição e inserção se nova → membros. Criação mantém inserção de conversa → membros → leitura da privada; histórico mantém verificação de membro → leitura; listagem mantém filtro e paginação. Cada sequência ocorre com o mesmo cliente e guards entre consultas. Aquisição, timeouts, constraints, COMMIT, expiração e release permanecem na unidade transacional.

Validações executadas até aqui: build e guardrails raiz, quality, quatro testes novos de diagnóstico, suites de cadastro (12), autenticação (8), identidade (11) e REST (11), prazo (2), controlador (11), sem skips; grupos Compose isolado `scdq2execg827` na porta 28427 passou e encerrou sem remover volume. A primeira execução de prazo falhou porque o teste inspecionava `status` no erro interno removido; após ajustar a prova para código de aplicação e projeção 503, ambos passaram, mantendo os limites temporais. Uma tentativa inicial de quality encontrou import não utilizado, corrigido; quality posterior passou. A regressão final repetiu os totais acima. Em cópia temporária da árvore sem Git, dependências, dist, segredos ou evidências, `npm ci`, build e typecheck raiz e individuais Auth/Chat passaram. `test:r4-i2` completo passou no projeto isolado `scdq2execr828`, porta 28428: dependências, morte após commit observado, reconexão simétrica controlada e padrão e histórico paginado no Chromium. Após teardown, não restam containers ou redes desses dois projetos; volumes `scdq2execg827_postgres-data` e `scdq2execr828_postgres-data` foram preservados. Quality e `git diff --check` finais passaram. Não foi executado clean-clone histórico nem carga.

**Revisão independente** — Em cópia temporária sem Git, dist ou segredos, `npm ci`, quality, build, guardrails, quatro testes de diagnóstico, 42 de backend, dois de prazo e 11 de controlador passaram sem skips; builds e typechecks individuais Auth/Chat também passaram sem dist prévio. O revisor comparou SQL, transação, guards, parsers e classificação. Uma prova suplementar com Server e RedisAdapter 8.3.0 reais e rede simulada confirmou captura síncrona da publicação e correlações distintas para rejeições em ordem inversa; o Compose usou Redis real.

Grupos (`scdq2revg1127`, porta 28541) e R4 completo (`scdq2revr1127`, porta 28542) passaram independentemente, incluindo processo morto após commit observado, recuperação, dependências, shutdown, quedas simétricas e reconexões controlada e padrão. Chromium recuperou 105 mensagens em conversa privada e grupo. O revisor confirmou ausência de containers e redes dos projetos após teardown; volumes `scdq2revg1127_postgres-data` e `scdq2revr1127_postgres-data` foram preservados. `test:web-groups-compose` não foi repetido; o Chromium de R4 foi executado. README foi corrigido na revisão para refletir `src/application`. Sem carga R5.

Evidências temporárias da revisão: `/tmp/scd-q2-review-*.log` e cópia `/var/folders/dc/z1q8jh2x6pb6rwvj66rw99dm0000gn/T/scd-q2-review-h_z50qda`.
