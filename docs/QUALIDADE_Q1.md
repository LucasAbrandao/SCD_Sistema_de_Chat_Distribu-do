# Q1 — Formatação, lint e contratos consumidos

Estado: concluído; revisão independente e conferência documental aprovadas em 27/11/2026. Data: 27/11/2026.
Base inspecionada: `9d89d2eead91c4e7f7874f93ad72393cd78ad375`, branch `codex/roadmap-entrega`.

## Resultado e limites

Q1 entrega comandos reproduzíveis de formatação/lint, fontes e testes legíveis e contratos REST/Socket.IO efetivamente verificados pelo TypeScript nos produtores e consumidores existentes. Preserva protocolo, funcionalidades, stack, validações runtime, critérios funcionais e asserts. Não extrai camadas, componentes ou casos de uso; essas mudanças pertencem a Q2/Q3. Não inicia R5/R6.

O planejador escreveu somente este documento e passa a revisor somente leitura quando o executor for informado. Executor é o único responsável por código/configurações e por registrar seus resultados aqui e a referência curta em `PROGRESSO.md`. Apenas o principal altera `QUALIDADE.md` e `EXECUCAO.md`. Preservar as mudanças desses documentos e quaisquer outras alterações preexistentes. Nenhum participante desta dupla cria branches, commits, push, PR ou publicação. Não executar `tests/clean-clone.mjs`, que cria commits auxiliares.

## Observações da base

- `packages/contracts/src/index.ts` já declara DTOs Auth, Conversation, Message e os mapas de eventos, mas faltam resultados compartilhados das páginas de conversas/histórico. `CreateConversation` permite combinações que o servidor rejeita.
- Auth e Chat não declaram dependência de `@scd/contracts`; seus DTOs de saída são inferidos localmente. `login` pode alargar `tokenType` para `string`. O controlador web repete um tipo local `Page<T>`.
- `services/chat/src/index.ts`, `transport/identity.ts`, `transport/messages.ts` e a sessão web usam `Server`/`Socket` sem os mapas. A identidade em `socket.data` e parte das linhas PostgreSQL chegam por `any`; o mapper `conversation(row: any)` impede verificar o DTO.
- Os builds individuais de Auth/Chat preparam security, mas não contracts. O build raiz percorre workspaces; não se deve depender da ordem incidental nem de declarações antigas em `dist`. Docker copia todos os manifests antes de `npm ci` e executa o build raiz.
- Node local é 22.19.0, npm 10.9.3; a imagem de build também fixa Node 22.19.0. A configuração raiz declara Node `>=22 <23`.

## Ferramentas e política de qualidade

Adicionar devDependencies exatas na raiz e atualizar o lockfile por npm: `prettier@3.10.1`, `eslint@10.15.0`, `@eslint/js@10.0.1`, `typescript-eslint@8.74.0` e `globals@17.14.0`. Versões e engines foram conferidas via `npm view`; o executor deve confirmar resolução/peers no `npm ci`. ESLint 10 exige Node `^22.13.0` na série 22, atendido pelo ambiente e pela imagem. Ajustar o engine raiz para `>=22.13.0 <23`, documentando o requisito dos comandos, sem atualizar Node/TypeScript ou dependências de aplicação. ESLint 9 não foi escolhido porque a documentação oficial registra seu fim de manutenção em 06/08/2026.

Criar `eslint.config.mjs` em flat config, `.prettierrc.json` e `.prettierignore`. Usar ESLint recommended para JS e TypeScript com `typescript-eslint` recommended, sem regras de estilo concorrentes com Prettier e sem lint que exige programa TypeScript nesta etapa. Definir escopos e globals distintos para Node (`services`, scripts, testes Node, configurações) e navegador (`apps/web/src`); callbacks de Playwright que rodam no navegador exigem override localizado, sem liberar globals de navegador em todo backend.

Resolver avisos simples sem mudar comportamento; usar `--max-warnings=0`. Exceções necessárias devem ser pontuais, justificadas e registradas. Para os `any` de tratamento de erro/adaptador que excedam a tipagem delimitada aqui, é aceitável uma exceção localizada com motivo; não desligar lint globalmente, ignorar diretórios inteiros de fonte ou substituir por casts amplos. SQL rows que produzem DTOs e sockets de aplicação precisam estar efetivamente tipados. Não adicionar plugins React, hook Git, framework de validação ou schemas runtime.

Comandos raiz:

- `format`: escrita somente na lista permitida de fontes/configuração.
- `format:check`: mesma lista, somente verificação.
- `lint`: ESLint dos TS/TSX de fonte e MJS de scripts/testes/configuração, sem autofix implícito.
- `quality`: `format:check`, `lint`, `typecheck`, em sequência; sem Docker ou mutações de fonte.

A lista de formatação deve ser explícita: `apps/web/src/**/*.{ts,tsx,css}`, `apps/web/index.html`, `services/*/src/**/*.ts`, `packages/*/src/**/*.ts`, `scripts/*.mjs`, `tests/*.mjs`, manifests e tsconfigs raiz/workspaces e novas configurações de qualidade. Não usar `prettier --write .`. Excluir também no ignore `node_modules`, `dist`, `.git`, `.env*`, `secrets`, PEM/chaves, logs, cobertura, capturas, `docs/evidencias`, PDFs, Markdown histórico/AGENTS/roadmap e lockfile gerado. Não formatar SQL, shell, Compose ou infraestrutura sem necessidade concreta desta tarefa. Os testes históricos podem receber somente formatação e ajustes de lint semanticamente neutros; `clean-clone.mjs` pode ser formatado/lintado, nunca executado.

## Arquivos e execução delimitada

| Área | Arquivos | Alteração permitida |
|---|---|---|
| Qualidade | `package.json`, `package-lock.json`, novos arquivos de configuração | Dependências exatas, scripts, escopo/ignores e requisito Node |
| Contratos | `packages/contracts/src/index.ts` | União discriminada de criação e tipos de páginas/respostas existentes; preservar campos e nomes públicos |
| Dependências/build | `services/auth/package.json`, `services/chat/package.json` | Declarar `@scd/contracts` exato; compilar contracts antes de typecheck/build de cada consumidor, preservando security |
| Auth | `domain/authentication.ts`, `domain/registration.ts`, `persistence/users.ts`, `transport/app.ts` | Retornos compartilhados, rows SQL e corpos HTTP/erros verificados |
| Chat | `persistence/conversations.ts`, `domain/conversations.ts`, `transport/app.ts`, `transport/identity.ts`, `transport/messages.ts`, `src/index.ts` | DTOs/páginas/erros, rows SQL, tipos completos de servidor/socket e socket.data |
| Integração Auth | `services/chat/src/integration/auth-users.ts` | Consumir resultado compartilhado mantendo a validação runtime já existente |
| Web | `apps/web/src/session.ts`, `apps/web/src/chat/controller.ts` | Socket cliente tipado, páginas compartilhadas e entradas de criação verificadas antes da serialização |
| Fontes/testes restantes | Globs explicitados acima | Formatação e correções locais de lint; sem extração de responsabilidades |
| Documentação | Este arquivo, `docs/PROGRESSO.md`, trecho pertinente do README | Resultado, evidências, limites e uso dos comandos; sem reformatar documentos inteiros |

Não é necessário criar arquivo de tipos se aliases locais bastarem. Um módulo técnico pequeno de aliases Socket.IO no Chat é permitido para compartilhar o mesmo tipo entre os transportes e a inicialização; não introduzir novas camadas. Arquivos não listados precisam de justificativa concreta comunicada ao revisor antes da alteração.

Detalhes obrigatórios:

1. `CreateConversation` deve distinguir `{type:'private', participantIds, name?:never}` e `{type:'group', participantIds, name:string}`. Isso descreve a entrada válida; tamanho, existência, autorização e rejeição de chaves extras continuam responsabilidade runtime. Não tipar `req.body` como validado antes do parser existente. No frontend, construir entradas anotadas ou com `satisfies CreateConversation` antes de `JSON.stringify`.
2. Reutilizar User, LoginResult, UserSearchResult, ResolveUsersResult, Conversation, Message, SendMessage, MessageAck e ApiError/ErrorCode. Acrescentar páginas de conversas e mensagens com os mesmos `{items,nextCursor}` atuais. Anotar retornos produtores e verificar corpos na fronteira `res.json` por tipo de resposta Express, variável anotada ou `satisfies`; não usar `as DTO` para silenciar incompatibilidade. Cobrir também erros REST e socket sem mudar mensagens/status.
3. Usar `Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>` e o mesmo conjunto no socket servidor; cliente `Socket<ServerToClientEvents, ClientToServerEvents>`. InterServerEvents vazio deve expressar ausência de eventos próprios, sem index signature permissiva. `SocketData.identity` usa Identity de security, local ao backend; não fazer contracts depender de security/Socket.IO. Propagar o tipo até criação do servidor, instalação de identidade e mensagens; não conservar `Server` amplo num parâmetro intermediário.
4. Payload/socket handshake continuam não confiáveis. Preservar `typeof ack`, validadores de payload, JWT, timer/guarda de expiração, salas e publicação pós-commit. Um ack recebido como unknown pode ser estreitado para o callback já compartilhado após a checagem necessária; não alterar tratamento de callback ausente/malformado.
5. Declarar rows de PostgreSQL coerentes com SELECT/RETURNING usados: timestamps Date, bigint/position string, ids/textos e arrays/membership. Aplicar generics nas queries e retorno dos mappers. Não mudar SQL, transações, ordem de locks, timeout, COMMIT/rollback/release ou migrações. Os generics são hipóteses estáticas sobre o driver/consulta; não validam dados runtime. Não converter position para number.
6. Preservar gerações, cancelamentos, timers, cursor HTTP separado dos eventos, IDs de retry, reconexão e comportamento responsivo. Em Q1 o controlador só muda para consumir tipos, lint e formato.

## Validação exigida ao executor

Executar depois das mudanças; esta seção é um plano, não prova de teste realizado.

1. `npm ci`, `npm run quality`, `npm run build` e `git diff --check`. Conferir lista efetiva de arquivos do formatter/linter e ausência de mudanças em segredos/gerados/históricos. Conferir diff sem whitespace e comparar asserts com a base, além do diff completo: formatação pode dificultar a leitura e não prova neutralidade semântica.
2. Comprovar build sem `dist` prévio, em cópia temporária da árvore atual sem `.git`, `node_modules`, `dist`, `.env`, segredos e artefatos. Rodar `npm ci`, typecheck/build raiz e builds/typechecks individuais Auth/Chat/Web, reiniciando a cópia sem os `dist` gerados entre cenários quando necessário. Não remover `dist` da árvore compartilhada enquanto outro chat executa testes. A cópia usa arquivos atuais, não `git archive HEAD` que excluiria a implementação sem commit. Docker build deve usar a árvore atual e `npm ci` do lockfile.
3. Depois do build, rodar os testes backend existentes: registration, authentication, chat-identity e chat-rest (pelos scripts npm correspondentes), `node --test tests/auth-deadline.test.mjs` e `npm run test:web-chat-controller`. Preservar todos os subtestes/asserts; registrar totais reais, exit codes e eventual dependência indisponível.
4. Rodar `test:chat-groups-compose` para envio/ack/eventos privados e grupos reais e `test:web-groups-compose` para UI desktop/320px e grupos. Usar nomes de projeto/portas inéditos, variáveis exigidas pelos runners e guardas de colisão. Direcionar capturas para um diretório exclusivo Q1 via variável suportada pelo runner; conferir antes de executar, pois capturas históricas não podem ser sobrescritas.
5. Rodar `test:r4-i2` isolado, que exercita dependências, commit, falha simétrica das Chat, reconexão padrão/controlada e recuperação paginada no Chromium. É regressão dos caminhos formatados/tipados, sem carga R5. Não modificar expectativas por causa de falhas; investigar e separar falha ambiental de regressão com evidência.
6. Demonstrar guardrails estáticos com um pequeno arquivo de verificação de tipos (incluído por tsconfig próprio ou comando documentado): casos válidos e `@ts-expect-error` para grupo sem nome, privada com nome, DTO de saída incompatível, evento inexistente, payload/ack incompatíveis e socket.data.identity incorreta. Não introduzir teste que replique implementação; os exemplos negativos devem falhar se a proteção for removida. Os tipos de socket testados precisam ser os mesmos usados pela aplicação, sem aliases desconectados do código real.

Todos os runners Docker devem usar recursos próprios; `down` sem `-v`, preservar volumes e recursos preexistentes. Não executar setup/up/down da stack da dupla. Não iniciar servidor permanente. Antes de reportar, verificar encerramento dos containers/processos criados; registrar recursos temporários preservados e limites. Testes que usam PostgreSQL efêmero já criam nomes próprios e portas dinâmicas; conferir isso antes de executá-los. Nunca imprimir segredos ao registrar comandos.

## Revisão independente e aceite

Executor informa arquivos, comandos e resultados exatos, exceções de lint, limites e confirma que todas as edições/comandos terminaram. Revisor inspeciona diff contra `9d89d2e`, código resultante e acoplamento dos tipos às fronteiras reais; verifica protocolo, asserts, consultas/transações e se o formatter respeitou a lista. Resultados do executor não substituem verificação independente.

Mínimo independente: executar `quality`, build sem dist em cópia temporária, testes backend/controller/deadline e um runner Compose real cobrindo HTTP/socket/ack/autorização (grupos), com nomes/portas próprios. Inspecionar as evidências dos runners UI/R4 e repetir qualquer cenário afetado por correção ou com dúvida não resolvida; se a alteração exceder tipos/formato/lint neutro, exigir repetição independente do cenário correspondente. Verificar guardrails negativos e listas de inclusão/ignore. Revisor permanece somente leitura na árvore compartilhada, usando diretórios temporários para provas, sem concorrência de builds/instalações com o executor.

Achados vão diretamente ao executor e ao principal; correções continuam com o executor. Aprovação final somente após nova inspeção e validação apropriada de todas as correções. Revisor devolve resultado, evidências próprias, limitações e confirmação explícita de que não há edições/comandos ativos. Principal integra depois desse aceite, conforme autorização de Git que possui; esta dupla não faz Git de publicação/commit.

## Fontes de configuração consultadas

- [Prettier — instalação e versões exatas](https://prettier.io/docs/install) e [ignores](https://prettier.io/docs/ignore): instalação local, check/write e exclusões. Decisão local adicional: allowlist, para impedir formatação acidental de documentação/artefatos.
- [ESLint — flat config](https://eslint.org/docs/latest/use/configure/configuration-files): arquivos, ignores e configuração. [ESLint 9](https://eslint.org/docs/v9.x/use/configure/configuration-files) registra fim de manutenção; a escolha aqui é ESLint 10.
- [typescript-eslint — início](https://typescript-eslint.io/getting-started/) e [compatibilidade](https://typescript-eslint.io/users/dependency-versions/): recommended e suporte a ESLint 10/TypeScript 5.9.3. Engines/peers das versões fixadas foram conferidos diretamente no registro npm; instalação e execução eram previstas como prova do executor e foram satisfeitas conforme evidências abaixo.
- [Socket.IO 4 — TypeScript](https://socket.io/docs/v4/typescript/): ordem dos mapas no servidor/cliente e socket.data. A própria documentação ressalta que os tipos não substituem validação de entrada.

## Evidências da execução

Execução concluída em 27/11/2026; revisão técnica independente aprovada. Sem alteração de protocolo, SQL, migrações ou critérios dos testes. `README.md` descreve os comandos e Node mínimo; o guardrail adicional usa `tests/contract-guardrails.ts` e `tests/tsconfig.contract-guardrails.json`, ligado aos tipos usados na aplicação. Os generics de rows descrevem o resultado esperado do driver, sem validação runtime adicional.

- `npm ci`, `npm run quality`, `npm run build`, `npm run test:contract-guardrails` e `git diff --check`: exit 0. O guardrail cobre criação, DTO, evento, payload, ack e identidade, com casos válidos e negativos. Uma primeira execução após formatar o guardrail revelou diretivas em linhas incorretas; corrigidas, a execução final passou.
- Cópia temporária da árvore atual sem `.git`, `node_modules`, `dist`, `.env`, segredos e evidências: `npm ci`, typecheck e build raiz; typecheck e build individuais de Auth, Chat e Web, removendo os `dist` da cópia entre consumidores: exit 0. Cópia em `/tmp/scd-q1-copy.OLgGUs`.
- Registration 12/12, authentication 8/8, chat-identity 11/11, chat-rest 11/11, auth-deadline 2/2 e web-chat-controller 11/11: exit 0, nenhum skip. Runners de banco usam nomes próprios e portas dinâmicas.
- `test:chat-groups-compose` (projeto `scdq1exec20261127a`, porta 18741), `test:web-groups-compose` (`scdq1exec20261127b`, 18742, capturas em `/tmp/scd-q1-captures-20261127`) e `test:r4-i2` (`scdq1exec20261127c`, 18743): exit 0. UI cobre desktop e 320 px. R4 cobriu commit sem ack, falhas de PostgreSQL/Redis, quedas simétricas com reconexão padrão/controlada e recuperação paginada de 105 mensagens nos dois cenários de navegador. Build Docker usou a árvore atual e o lockfile.
- Os três projetos terminaram sem containers ou redes; volumes `scdq1exec20261127{a,b,c}_postgres-data` preservados, sem `-v`. As cinco capturas novas e logs `/tmp/scd-q1-*.log` permanecem temporários; nenhuma captura histórica foi sobrescrita.
- Comparação sintática via Espree dos testes MJS contra `9d89d2e`, ignorando posições e representação literal: ASTs iguais. Comparação das strings das 4 consultas Auth e 20 Chat com a base: iguais. Formatter e lint usam as listas explícitas; `git diff --check` passou. Não se executou `clean-clone.mjs`.
- Exceções ESLint: rejeição de NUL em quatro regexes com comentários locais; argumentos Express `_next`; interfaces vazias dos contratos/eventos; `prefer-const` em inicialização/timer capturado; `any` localizado no proxy do adaptador Redis para preservar assinatura sobrecarregada. Globals de navegador apenas em web e nos arquivos de callbacks Playwright; Node em serviços, packages, scripts, testes e configuração. A avaliação independente deve conferir diff, acoplamento dos tipos e exceções.

### Revisão independente

Revisor sem achados bloqueantes: em cópia `/tmp/scd-q1-review-e7_yyr3d` sem `dist` prévio, `npm ci`, quality, build e guardrails passaram; suites backend, prazo e controlador passaram 55/55, sem skips. Compose de grupos em `scdq1rev20261127a`, porta 18751, passou com privado/grupos, três remetentes, duas instâncias, autorização e persistência após restart; sem containers/redes após teardown, volume preservado. O revisor conferiu contratos nas fronteiras, as 24 consultas, diferenças sintáticas e logs UI/R4, além de duas capturas. UI e R4 não foram repetidos independentemente. Logs da revisão em `/tmp/scd-q1-review-{install,quality,build,guardrails,tests,compose}.log`.

A conferência documental final foi aprovada pelo revisor em 27/11/2026. A integração permanece com o principal; todas as edições e comandos do executor foram encerrados.
