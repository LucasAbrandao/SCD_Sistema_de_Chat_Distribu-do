# Contratos REST e Socket.IO — v1

Estado: healthchecks, cadastro, login, busca de usuários, resolução interna e identidade Chat implementados (fase 1, R1 I1–I4). REST e envio Socket.IO de conversas privadas e grupos estão implementados; a interface de conversas privadas e grupos está implementada; operações restantes respondem HTTP 501 `NOT_IMPLEMENTED`. Sem token válido retornam 401. Socket.IO aceita somente identidade JWT válida. Não existe bypass de autenticação.

## Convenções

JSON UTF-8; identificadores UUID; horários ISO 8601 UTC. Posições são inteiros positivos enviados como strings decimais para preservar precisão. Em cadastro, login e resolução interna, campos desconhecidos e entradas inválidas são rejeitados, com limite de corpo HTTP de 16 KiB (inclusive JSON malformado, charset diferente de UTF-8, bytes UTF-8 inválidos e excesso de tamanho retornam 400 `VALIDATION_ERROR`). O REST de Chat aplica as mesmas restrições. Tipos compartilhados em `packages/contracts/src/index.ts`.

HTTP protegido usa `Authorization: Bearer <JWT>`. JWT RS256, `sub` UUID do usuário, `iss=scd-auth`, `aud=scd-chat`, `iat` e `exp`, validade de 3600 segundos. Auth assina com chave privada; Chat verifica com pública e algoritmo fixo. Sem refresh token neste escopo; expiração exige novo login. Nunca registrar tokens ou senhas.

Erro HTTP: `{ "error": { "code": "UNAUTHENTICATED", "message": "Autenticação necessária.", "requestId": "uuid" } }`. Respostas não expõem stack, consultas ou credenciais.

| HTTP | code | Situação |
|---|---|---|
| 400 | VALIDATION_ERROR | Corpo, parâmetros ou cursor inválidos |
| 401 | UNAUTHENTICATED | Token ausente, inválido ou expirado; credenciais incorretas |
| 403 | FORBIDDEN | Usuário sem participação; cadastro desabilitado |
| 404 | NOT_FOUND | Recurso inexistente |
| 409 | CONFLICT | Login duplicado ou reutilização incompatível de clientMessageId |
| 503 | DEPENDENCY_UNAVAILABLE | Banco, Redis ou Auth interno indisponível |
| 501 | NOT_IMPLEMENTED | Operação ainda não entregue |
| 500 | INTERNAL_ERROR | Falha inesperada |

## REST (Auth, conversas privadas e grupos implementados)

| Método e caminho | Entrada | Sucesso |
|---|---|---|
| POST /api/auth/register | `{username,password}` | 201 `{id,username}` |
| POST /api/auth/login | `{username,password}` | 200 `{accessToken,tokenType:"Bearer",expiresIn:3600,user:{id,username}}` |
| GET /api/auth/users?q=&limit=20&after=UUID | Bearer; busca por prefixo de username, cursor por ID | 200 `{items:User[],nextCursor:string\|null}` |
| POST /internal/users/resolve | Bearer do solicitante; `{ids:UUID[]}` (1–100 únicos) | 200 `{users:User[],missingIds:UUID[]}` |
| POST /api/chat/conversations | Bearer; `{type:"private"\|"group",name?,participantIds:UUID[]}` | 201 Conversation; 200 se privada já existe |
| GET /api/chat/conversations?limit=20&after=UUID | Bearer; cursor por ID | 200 `{items:Conversation[],nextCursor:string\|null}` |
| GET /api/chat/conversations/:id/messages?after=0&limit=50 | Bearer; posição exclusiva | 200 `{items:Message[],nextCursor:string\|null}` |

`User={id,username}`. `Conversation={id,type,name,participantIds,createdAt}`; nome nulo para privada. `Message={id,conversationId,senderId,clientMessageId,content,position,createdAt}`. Paginação em ordem crescente por ID nas listas e por posição no histórico; limite máximo 100, mínimo 1. `nextCursor` aponta para o último item quando houver mais; caso contrário, nulo. Ausência de `after` inicia a lista/histórico. Somente conversas do solicitante são retornadas.

Username: 3–32 caracteres ASCII `[a-z0-9_]`, minúsculo, único; senha: 12–128 pontos de código Unicode, sem trim ou normalização silenciosa. Conteúdo: 1–4000 caracteres Unicode, rejeitar somente espaços, preservar texto aceito. Grupo: nome com 1–100 pontos de código Unicode após trim, sem NUL ou surrogates isolados; 2–100 participantes únicos incluindo criador. Privada: exatamente dois participantes distintos incluindo criador, sem nome. Chat valida IDs na API interna de Auth com timeout de 2 segundos; falha resulta em 503, sem criar conversa parcial. Endpoint interno fica fora das rotas públicas do Traefik e valida o mesmo JWT.

## Cadastro implementado

`REGISTRATION_ENABLED=false` por padrão, habilitado apenas pelo valor exato `true`. Cadastro desabilitado retorna 403 `FORBIDDEN`; entrada inválida, 400 `VALIDATION_ERROR`; username duplicado, 409 `CONFLICT`, inclusive sob concorrência; indisponibilidade do banco, 503 `DEPENDENCY_UNAVAILABLE`. O parser JSON rejeita corpos inválidos antes da regra de habilitação. Sucesso retorna somente `{id,username}` com UUID gerado no servidor. PostgreSQL mantém unicidade e hash Argon2id com salt aleatório; nenhuma senha/hash sai na resposta ou em logs. O provisionamento fictício usa essa mesma API, preserva conflitos e nunca troca senhas existentes. Procedimento no [README](../README.md#cadastro-e-usuários-fictícios).

## Login e usuários implementados (R1 I2)

Login reutiliza a validação estrita de credenciais do cadastro e preserva a senha integral. Usuário inexistente e senha incorreta retornam o mesmo 401 `UNAUTHENTICATED`, com mensagem genérica. Sessões simultâneas do mesmo usuário são permitidas. A resposta de sucesso tem `Cache-Control: no-store`; não há refresh nem revogação.

Auth carrega `JWT_PRIVATE_KEY_FILE` (RSA de ao menos 2048 bits) na inicialização; configuração inválida impede a subida. Emissão fixa `RS256`, `iss=scd-auth`, `aud=scd-chat`, `sub` UUID e `exp=iat+3600`. A política compartilhada em `@scd/security` exporta `createTokenVerifier(publicKey)` → função assíncrona `(token) => {sub,iat,exp}`. Aceita chave pública `KeyObject`/`CryptoKey`; nenhuma chave privada ou persistência faz parte do pacote. Exige os cinco claims, tipos e valores exatos, assinatura válida, `iat` não futuro e expiração vigente. Rejeita algoritmo alternativo, audiência em array, `nbf` futuro/inválido e cabeçalhos críticos desconhecidos. Erros da biblioteca são convertidos pelo transporte para 401 genérico. Chat reutiliza essa função no HTTP e no handshake Socket.IO.

`GET /api/auth/users` exige um único header Bearer; token em query não autentica. Parâmetros permitidos apenas `q`, `limit`, `after`, sem repetições. `q` é prefixo literal de 0–32 caracteres `[a-z0-9_]`; `_` é literal e `%` é inválido pelo domínio (400), nunca curinga. `limit` é decimal canônico de 1–100 (padrão 20), `after` é UUID exclusivo. Resultado em ordem UUID ascendente, consulta de um item adicional para calcular `nextCursor`; último lote tem cursor nulo.

`POST /internal/users/resolve` recebe somente `{ids}` com 1–100 UUIDs únicos (comparação sem distinção de maiúsculas). Exige o mesmo Bearer e política JWT da busca. Retorna `users` em ordem UUID e `missingIds` na ordem solicitada, IDs normalizados para minúsculas. Só retorna `{id,username}`; corpo inválido 400, token inválido 401 e banco indisponível 503. Acesso é exclusivamente pela rede interna (`http://traefik:8081/internal/users/resolve`); o entrypoint interno do Traefik balanceia as Auth e não é publicado no host, nem encaminhado pela entrada pública. Não existe autenticação por chave interna nem acesso direto de Chat às tabelas Auth. Ambas as operações retornam `Cache-Control: no-store`.

## REST privado — R2 I1

A criação privada exige dois participantes distintos incluindo o solicitante, sem nome; o Auth interno confirma sua existência antes da transação. A dupla identifica uma conversa única; retorno 201 na criação e 200 quando já existe. Grupo válido cria conversa e membros atomicamente e retorna 201, inclusive para grupos com mesmo nome e participantes. A consulta interna tem prazo de dois segundos incluindo o corpo; falhas ou resposta inconsistente retornam 503 e participante ausente retorna 400. Histórico exige participação (403 para terceiro, 404 se inexistente). A migração existente suporta grupos. As listas usam cursores exclusivos; posições são strings decimais até o máximo de bigint. Consultas SQL possuem limites no servidor e identidade é revalidada após esperas. O prazo é verificado antes do commit; se o commit começar válido e terminar após a expiração, a resposta pode ser 401 ou incerta apesar da gravação. Após novo login a repetição da dupla retorna a conversa existente sem duplicação.

## Identidade e mensagens Socket.IO implementadas

Path `/socket.io`, namespace `/`, cliente e servidor `transports:['websocket']`. Handshake `auth:{token:JWT}`; token validado antes de associar salas autorizadas. `connect_error` usa mensagem legível e `data:{code,message,requestId}`. Identidade inválida retorna `UNAUTHENTICATED`; a mesma mensagem genérica consta em `error.message` e `error.data.message`. Token em query, header ou payload de evento não substitui `auth.token`.

| Evento | Direção | Payload / resposta |
|---|---|---|
| message:send | cliente → Chat | `{conversationId,clientMessageId,content}`, callback obrigatório |
| ack de message:send | Chat → remetente | `{ok:true,message:Message}` ou `{ok:false,error:{code,message,requestId}}` |
| message:new | Chat → membros | `Message` persistida, após commit |
| auth:expired | Chat → cliente | sem payload; servidor desconecta em seguida |

A identidade `{sub,iat,exp}` é definida pelo servidor em `socket.data.identity`. Cada socket entra na sala de usuário derivada do JWT; o cliente não escolhe salas. Timer e guarda por pacote encerram identidade expirada. HTTP mantém a identidade no contexto da requisição; healthchecks são públicos. Chave pública RSA de ao menos 2048 bits é obrigatória; não há consulta de revogação por conexão.

O envio privado ou em grupo exige callback e exatamente os três campos do contrato. Conteúdo preservado tem 1–4000 pontos Unicode, não pode ser apenas espaços e rejeita NUL e surrogates isolados. Remetente vem de `sub`; UUIDs são normalizados. A chave `(remetente,clientMessageId)` é serializada antes do bloqueio da conversa: repetição idêntica retorna a mesma mensagem; conteúdo ou conversa diferente retorna CONFLICT, após autorização da conversa pedida. A posição é alocada em transação e retornada como string. Ack confirma persistência, não leitura. Caso o ack não chegue em 5 segundos, o cliente pode reenviar com o mesmo ID. Se o commit começar vigente e terminar após expiração, o resultado pode ser incerto e recuperável por histórico ou retry após autenticação.

Eventos Redis ocorrem após commit e podem se perder. Não há promessa de entrega exatamente uma vez: deduplicar por ID e ordenar por posição. Recuperar histórico ao conectar, reconectar, detectar lacuna e a cada cinco segundos na conversa aberta. Atualizar lista ao recuperar foco e periodicamente (cinco segundos). Servidor associa salas de usuário; somente membros podem consultar/enviar/receber. Expiração durante conexão emite auth:expired e exige novo login.

## Saúde implementada

`GET /health/live`: processo ativo; `GET /health/ready`: PostgreSQL acessível e, em Chat, ambas as conexões Redis prontas e PING concluído. Prontidão retorna 200 `{status:"ok",service,instance}` ou 503 `{status:"unavailable",service}`. Aliases públicos `/api/auth/health` e `/api/chat/health` permitem conferir roteamento e réplica. Healthchecks não validam regras de negócio.

Referências: [Socket.IO, opções](https://socket.io/docs/v4/server-options/), [adaptador Redis](https://socket.io/docs/v4/redis-adapter/), [Traefik, balanceamento e saúde](https://doc.traefik.io/traefik/reference/routing-configuration/http/load-balancing/service/).

## Sessão da interface (R1 I4)

Login via HTTP relativo; socket somente WebSocket com `auth.token`. JWT não é escrito em storage, cookies ou URL. Atualizar a página exige login. Logout local limpa memória e desconecta; não revoga o JWT emitido. A interface apresenta usuário e estado de conexão. `auth:expired`, `connect_error` com `UNAUTHENTICATED` e HTTP 401 de consulta protegida retornam ao login com explicação. O prazo absoluto `exp` é observado por timer e ao recuperar foco/visibilidade. Tentativas e callbacks carregam geração de sessão; respostas antigas são ignoradas e requisições antigas abortadas. A interface privada sincroniza listas completas e histórico paginado, mantendo o cursor HTTP separado de eventos e confirmações; deduplica mensagens e conserva a identidade da tentativa para retry manual. A interface de grupos permite criá-los e conversar com participantes fixos.

Respostas HTTP de Auth e Chat incluem `X-SCD-Instance` com hostname técnico. `GET /diagnostics/sockets` na rede interna de cada Chat retorna `{instance,current,accepted}`: sockets autenticados atuais no namespace e conexões aceitas acumuladas nesse processo. Não é roteado pela entrada pública nem pelo entrypoint interno de resolução. A consulta interna mantém prazo total de dois segundos e não faz retry; podem ocorrer erros transitórios até a convergência do healthcheck.
