# Q3 — Organização do frontend e cache de nomes por sessão

Estado: concluído em 27/11/2026; revisão técnica e documental independente aprovada.
Base conferida: `68ba921` (Q2 aprovada e comitada), branch `codex/roadmap-entrega`, checkout limpo antes deste documento. Q1: `60bfe37`.

## Objetivo e limites

Organizar o React e o controlador de chat por responsabilidades concretas, preservando stack, funcionalidades, contratos públicos, DOM, semântica, mensagens e comportamento responsivo. Reduzir consultas redundantes ao diretório de usuários sem perder nomes, recuperação ou paginação. Sem bibliotecas, store, framework, redesign, endpoints, migrações ou features novas. R5/carga e R6 permanecem pendentes.

Planejador escreve somente este documento e o congela; depois atua como revisor somente leitura. Executor será o único editor da implementação e acrescentará resultados aqui e referência curta em `PROGRESSO.md`, preservando referências existentes. Apenas o principal altera `QUALIDADE.md` e `EXECUCAO.md`. Preservar documentos e alterações preexistentes do principal. Não criar chats/agentes, branches, commits, push, PR ou publicação; não executar `tests/clean-clone.mjs`, que cria commits auxiliares. A autorização atual prevalece sobre instruções antigas de etapa no AGENTS.

## Observações e decisão local

- `Chat.tsx` tem 299 linhas: efeito de ciclo de vida, busca, grupo, lista, sala, histórico, tentativas e composer. Há fronteiras de UI reconhecíveis, mas extrair cada botão/aviso produziria fragmentação desnecessária.
- `controller.ts` tem 470 linhas. Combina estado público, merge/ordem BigInt, timers/acks, seleção/criação/busca, três filas coalescidas de atualização, paginação e listeners. A decisão é retirar algoritmos e recursos coesos, mantendo explícita a coordenação de gerações no controlador.
- `users()` percorre todas as páginas de `/api/auth/users?limit=100` após cada atualização de conversas; eventos, foco, conexão e polling de cinco segundos podem disparar esse caminho mesmo com todos os IDs conhecidos. O problema de redundância é observado no código; a redução precisa de prova por contagem de requisições, ainda não executada.
- `session.ts` tem 193 linhas na base atual e reúne autenticação, propriedade do token/socket e invalidação. O crescimento de linhas não demonstra uma responsabilidade indevida. Mantê-lo coeso; não dividir preventivamente. O contrato `createChat(session,user,changed)` e suas ações/estado são usados diretamente nos testes.
- O harness atual transpila somente `controller.ts` para uma data URL. Extração de imports runtime exige adaptar o carregamento dos módulos reais no teste; isso é infraestrutura de teste, sem permissão para reduzir critérios/asserts.

A estrutura abaixo é uma proposta de manutenção derivada desses arquivos, sem alegar ganho de manutenção medido. Preserva a composição React e o controlador independente de React. A documentação oficial recomenda fronteiras por responsabilidade e estado mínimo; não obriga biblioteca de estado nem hook para cada módulo. Um hook fino aqui serve apenas ao ciclo de vida específico do chat, sem replicar a sessão ou mover sincronização para múltiplos efeitos concorrentes. Fontes e limites ao final.

## Estrutura e ownership

Nomes são o alvo inicial; fusões/renomeações coesas são permitidas se comunicadas ao revisor. Não criar uma fachada que apenas repasse dezenas de funções, nem um contexto genérico para evitar props.

```text
apps/web/src/
  session.ts                    # proprietário do token, socket, HTTP e expiração; preservar
  chat/
    Chat.tsx                    # composição da lista/sala e integração com a sessão
    useChat.ts                  # opcional: efeito createChat/dispose e estado/ref das ações
    ConversationList.tsx        # painel lateral, conexão, lista e integração busca/grupo
    UserSearch.tsx              # formulário/resultados/estados da busca, privada ou grupo
    GroupForm.tsx               # nome, membros e confirmação; sem POST próprio
    ChatRoom.tsx                # cabeçalho, seleção, histórico e composer
    MessageList.tsx             # persistidas e tentativas, remetente/hora/retry
    MessageComposer.tsx         # draft, validação visível e submissão
    controller.ts               # composição das operações, intenções e ciclo de vida
    state.ts                    # tipos/estado inicial e transições/seletores concretos
    messages.ts                 # merge por ID, ordem BigInt e reconciliação das tentativas
    synchronization.ts          # lista/histórico paginados, coalescência e fronteira HTTP
    attempts.ts                 # envio/retry, timers e monotonicidade de persistência
    user-directory.ts           # cache por instância autenticada e hidratação coalescida
```

`GroupForm` pode ficar junto de `UserSearch` se a composição conservar suas responsabilidades sem duplicação. `messages` e `attempts` podem ser um módulo coeso se isso evitar dependência circular; estado/tipos não precisam de um arquivo por tipo. O controlador deve deixar de conter todos os algoritmos, sem se tornar mera sequência opaca de factories. Busca e criação podem permanecer nele: compartilham intenções/gerações com seleção e cancelamento; só extrair módulo próprio se a responsabilidade resultar mais clara. Não há meta numérica de linhas/arquivos.

- Um controlador possui o estado de chat e os recursos de sua instância: aborts, gerações, filas e timers. Módulos recebem dependências locais concretas e operações pequenas de leitura/atualização; não introduzir event bus, reducer genérico, container de DI ou interfaces espelho da aplicação.
- Estado público e ações de `createChat` continuam compatíveis. Pode reexportar tipos pelo caminho atual para consumidores reais; não manter cópia antiga do algoritmo para testes.
- Draft/query/erro local continuam com o mesmo ciclo de vida: escolher/voltar limpa draft e erro como hoje; enviar com sucesso limpa draft; alternar criação limpa query. Extrair composer não deve fazê-lo perder draft ao trocar só estado de conexão, nem alterar resets por montagem acidental.
- Componentes recebem estado/props e ações tipadas. Transporte, socket, timers e POST não migram para componentes. Não duplicar ChatState em cada componente nem guardar dados derivados como título em estado.
- Se houver `useChat`, dependências `[session,user]` e cleanup específico devem conservar criação/dispose em cada troca e desmontagem. Sem ref de socket/token no hook e sem closure de controlador antigo. `main.tsx`, autenticação e CSS só mudam se indispensável para a composição, sem reorganização oportunista.

## Invariantes obrigatórios

1. Cada geração de sessão é dona do token/socket e requests; logout, expiração e nova conta invalidam respostas/callbacks antigos. Cache de nomes nunca cruza logout/usuário, mesmo quando a factory de sessão é reutilizada. Não armazenar cache em módulo/global/localStorage. `dispose` aborta requests, cancela timers, listeners e interval; módulos não atualizam estado nem iniciam trabalho posterior ao descarte.
2. Preservar guards de seleção, busca e criação após awaits, inclusive consumo do corpo via sessão. Selecionar outra conversa invalida histórico anterior; busca antiga não substitui nova; dois cliques privados deixam vencer a última intenção, em ambas as ordens de resposta e falha antiga.
3. O bloqueio de POST de grupo é independente da visibilidade do formulário: cancelar/reabrir não libera segundo POST enquanto o anterior estiver em voo. Resultado antigo pode motivar atualização da lista, sem selecionar/apagar formulário atual. Preservar validações Unicode/NUL, nome, limites, membros únicos e criador.
4. Merge por ID, ordem por `BigInt(position)` com desempate atual e reconciliação por remetente/tentativa continuam. Evento/ack de outra conversa não entra no histórico aberto; confirmação pode persistir tentativa de outra conversa. Retry mantém `clientMessageId`, conversa e conteúdo. Uma tentativa persistida nunca regride por erro/timeout/disconnect tardio; limpar os timers pertinentes sem interferir em outra tentativa.
5. Cursor de histórico avança somente pelas páginas HTTP aplicadas da seleção atual; posição alta de evento/ack não pula lacunas. Paginação de histórico e lista continua completa (105 registros e bigint acima de Number seguro). Lista reinicia do começo em cada atualização para descobrir UUID novo anterior ao cursor. Não otimizar essa fronteira usando somente o maior ID visto.
6. Lista/histórico continuam coalescendo gatilhos simultâneos sem perder atualização solicitada durante request em voo ou troca de seleção. Não substituir coalescência por debounce que possa adiar recuperação indefinidamente. Preservar sync inicial, connect/reconnect, foco/visibilidade, gap de evento e polling de cinco segundos.
7. Preservar árvore DOM efetiva, classes, textos, labels, roles, aria-live, atributos disabled, carregamento/vazio/erro, ações e seleção mobile. Componentes podem usar fragments para não introduzir wrappers. Sem redesign, mudança de mensagens de erro ou troca de critério dos testes para acomodar markup novo.

## Cache de nomes e critério de consultas

Usar o endpoint existente, sem expor a resolução interna de Auth ao navegador. O cache é o mapa local de IDs/nomes da instância autenticada. Alimentá-lo também com usuário atual, resultados válidos de busca e participantes selecionados/conhecidos, sem aceitar resposta obsoleta de outra sessão.

É aceitável manter uma hidratação inicial completa por instância para preservar a inicialização e a prova existente de abort de requests de nomes mesmo com lista vazia. Após bootstrap, reexaminar IDs necessários nas conversas/mensagens aplicadas: iniciar nova varredura somente quando houver nomes faltantes ou hidratação anterior falhou. Com todos conhecidos, sync/evento/foco/polling não repete o diretório. Não reduzir paginação nem carregar só a primeira página. Não inferir nome por ID ou marcar desconhecido como resolvido permanentemente.

Uma varredura em voo atende demandas concorrentes. Se surgirem IDs novos durante ela, reavaliar depois: nomes já encontrados dispensam outra; se algum novo ainda faltar, permitir uma passagem adicional coalescida. Evitar loop apertado para IDs ausentes: tentativa malsucedida ou ID ainda ausente aguarda próximo gatilho de sync, sem timer agressivo novo. Falha não destrói nomes já conhecidos; manter sinalização existente e recuperação na próxima atualização. Usuário cadastrado depois do bootstrap e conversa/grupo novo precisam hidratar; não usar flag permanente de diretório completo nem cache negativo definitivo.

Prova determinística, usando o controlador real e HTTP falso com páginas/controladores de promessa:

- Diretório de 105 usuários/páginas: hidratação inicial resolve nomes da segunda página e contabiliza cada URL; depois de estabilizado, repetir vários syncs, eventos conhecidos, foco e gatilho de polling e provar **zero novas requisições de diretório**. Requisições de conversas/histórico continuam permitidas e esperadas.
- Vários gatilhos enquanto a hidratação está retida não criam varreduras paralelas; liberar, verificar nomes e contagem exata de páginas conforme o cenário, sem usar duração de execução como métrica.
- Acrescentar participante/conversa após bootstrap, inclusive ID antes do cursor anterior; provar que nome novo aparece por nova busca paginada e eventos conhecidos posteriores não refazem a varredura.
- Falha inicial ou intermediária de diretório seguida de recuperação no próximo sync; nomes antigos preservados, aviso removido na recuperação, sem laço de retry. Novo ID surgido durante varredura não é perdido.
- Dispor antes da resposta e iniciar controlador de outro usuário com a mesma sessão fake reutilizada: cache/nomes/resultados anteriores não aparecem. Provar abort/descarte de resposta tardia.

Contagem é redução de consultas no cenário definido; não equivale a benchmark de latência nem carga R5.

## Arquivos permitidos e sequência

1. `apps/web/src/chat/**`: extrações e composição acima; `session.ts`/`main.tsx` somente ajustes concretamente necessários, preservando responsabilidades. Sem backend, contratos, infraestrutura, dependências ou lockfile novos.
2. `tests/web-chat-controller.test.mjs`: adaptar loader para imports reais e adicionar provas de cache/corridas/recursos; manter os 11 testes e todos os critérios/asserts existentes. Pode criar helper de carregamento TS no diretório de testes ou compilar árvore temporária, sem dependência nova ou build falso do controlador. `package.json` apenas se precisar incluir novo teste em comando reproduzível. Provas de timers podem usar relógio controlado com restauração, sem esperar cinco segundos repetidamente.
3. Runners web podem receber adaptação mínima para destinação/preservação de artefatos ou chamada isolada dos testes existentes, sem mudar asserts. `phase-two.mjs` atualmente apaga o diretório de capturas privadas no finally: copiar/preservar em diretório Q3 novo por mecanismo explícito antes da limpeza, ou executar `web-chat.mjs` na stack isolada com `WEB_CHAT_ARTIFACTS` exclusivo. Não substituir capturas históricas.
4. `docs/ARQUITETURA.md`: somente organização frontend resultante e cache/limites reais. Este documento: evidências da execução. `PROGRESSO.md`: referência curta, sem apagar histórico/referências Q1/Q2. README somente se comando de teste mudar. `QUALIDADE.md`/`EXECUCAO.md` são do principal.
5. Extrair componentes e algoritmos mecanicamente primeiro, validar; depois aplicar cache e suas provas. Mudança fora dessas áreas exige justificativa ao revisor/principal antes de editar. Corrigir regressões do escopo, sem iniciar novas frentes.

## Validação planejada do executor

Nenhum teste abaixo foi executado pelo planejador; são critérios para execução.

1. `npm run quality`, `npm run build`, `npm run test:contract-guardrails`, `npm run test:web-chat-controller`, `git diff --check`. Registrar totais reais, sem skips, e comparar testes/asserts com `68ba921`. Repetir typecheck/build Web sem dist prévio em cópia temporária da árvore atual, excluindo Git, node_modules, dist, .env, secrets e evidências; `npm ci` do lockfile. Não remover dist nem instalar concorrentemente no checkout compartilhado.
2. Provas determinísticas acima e de corridas: histórico antigo/novo, busca antiga/nova, duas criações privadas em ordens inversas, cancelar/reabrir grupo sem POST duplicado, dispose com nomes/histórico/busca retidos; ack/evento/erro tardio/retry e timer não regridem persistência. Exercitar timer de cinco segundos e cleanup, subscribe/unsubscribe e foco/visibilidade no controlador real. Não testar somente helpers puros como substituto do fluxo.
3. Regressão local backend/prazo/diagnóstico para detectar quebra de composição: suites registration, authentication, chat-identity, chat-rest, diagnostics e auth-deadline (base: 42 backend, quatro diagnóstico, dois prazo). Sem alteração backend prevista; nenhuma falha pode ser ocultada por alteração de expectativa.
4. Integrações reais isoladas de fase 1 e privado: login/erros/expiração/logout/troca de conta e sessão antiga, entrega entre sessões, ack perdido/retry, paginação de 105 usuários/conversas/mensagens, evento alto durante histórico retido. `test:phase-two` já engloba fase 1 e privado, mas exige configuração isolada e preservação de capturas; execução equivalente dos mesmos testes na stack isolada é permitida com comandos exatos registrados.
5. `test:chat-groups-compose` e `test:web-groups-compose`: HTTP/socket/ack/autorização e UI de grupo desktop/320px; criação, erros, seleção, nome longo, membros, remetentes e horários. Usar `WEB_GROUP_ARTIFACTS` novo. Inspecionar efetivamente capturas finais privadas/grupos, inclusive 320px; testes verdes não substituem inspeção visual do markup extraído.
6. `test:r4-i2` completo: obrigatório porque sincronização, paginação, reconexão e tentativas são áreas extraídas. Inclui dependências, morte pós-commit, falhas simétricas das Chat, padrão/controlado e recuperação paginada Chromium de privado/grupo. Não iniciar carga R5.

Antes de cada runner, ler requisitos e guardas; projeto, porta e diretório inéditos por execução, verificando recursos existentes por label e nome convencional e porta livre. Fase 1 não tem todas as guardas próprias: usar as de fase 2 ou wrapper temporário equivalente. Usar chaves/credenciais temporárias e env-file isolado, nunca setup/up/down da stack da dupla. `down` sem `-v`; preservar volumes, .env, chaves e capturas históricas. Ao final confirmar que containers, redes e processos criados encerraram; registrar volumes temporários preservados e caminhos das evidências, sem imprimir segredos.

## Revisão independente e aceite

Executor informa diff/arquivos, comandos, resultados, capturas, contagens, limites e confirma explicitamente que TODAS as edições/comandos terminaram antes de pedir revisão. O revisor compara contra `68ba921`, percorre componentes/DOM e algoritmos resultantes, ownership de estado/recursos, guardas após awaits, cursor HTTP, cache e reconciliação. Confere que os testes antigos continuam exercitando a implementação real e não perderam assert/critério.

Mínimo independente: em cópia temporária atual sem dist/segredos, `npm ci`, quality, build, typecheck Web, guardrails e suite de controlador completa com provas adicionais; regressão backend/prazo/diagnóstico. Repetir integrações reais fase 1/privado e grupos web com recursos próprios, inspecionar capturas desktop/320px. Repetir R4 completo pela mudança de sincronização. Grupos web e R4 usam backend real; ainda conferir evidências do runner chat-groups do executor e repetir se houver dúvida de protocolo/ack/autorização. Não disputar builds/instalações com executor.

Achados seguem diretamente ao executor e principal por comunicação autorizada. Executor corrige ou apresenta objeção concreta; revisor não altera código nem documentação compartilhada após congelar este plano. Cada correção requer nova inspeção e repetição dos cenários afetados antes do aceite, inclusive documentação final. Aprovação só com evidências reais e limites registrados. Revisor e executor confirmam encerramento de TODAS as edições/comandos. Principal integra apenas após revisão independente final; Git de integração fica fora desta dupla.

## Fontes primárias e aplicação

Consultadas em 27/11/2026; a documentação corrente do site é mais recente que React 19.2.0 fixado no projeto. Aqui se usam somente princípios de composição/estado e hooks já existentes, sem atualizar React ou adotar API nova.

- [React — Thinking in React](https://react.dev/learn/thinking-in-react): componentes por responsabilidade e fluxo de dados. Sustenta a separação de lista/sala/formulários; a escolha exata dos arquivos é local, sem evidência de que mais componentes seriam melhores.
- [React — Choosing the State Structure](https://react.dev/learn/choosing-the-state-structure): agrupar estado relacionado, evitar contradições/duplicação e derivar valores. Sustenta preservar um proprietário do chat e evitar cópias em filhos; não exige converter o controlador para reducer.
- [React — Reusing Logic with Custom Hooks](https://react.dev/learn/reusing-logic-with-custom-hooks): hooks para lógica específica com efeitos/cleanup. O hook fino é opcional; cache e concorrência ficam em módulos independentes de React para conservar o contrato/testabilidade atuais.

## Evidências de execução

Execução concluída e revisão técnica e documental independente aprovada.

- Implementação: componentes de lista, busca, grupo, sala, histórico e compositor; módulos de sincronização, tentativas, merge e diretório por controlador. Sem mudanças no protocolo ou dependências. O loader dos testes transpila os módulos reais; os 11 casos anteriores continuam e há sete adicionais para paginação, contagem, concorrência, falhas, sessão e recursos, incluindo timers de ack.
- `npm run quality`, `npm run build`, `npm run test:contract-guardrails`, `npm run test:web-chat-controller` e `git diff --check`: aprovados; controlador 18/18, sem skips. Em cópia temporária sem Git, dist, segredos ou node_modules, `npm ci`, typecheck e build Web passaram. Regressão local `node --test tests/registration.test.mjs tests/authentication.test.mjs tests/chat-identity.test.mjs tests/chat-rest.test.mjs tests/diagnostics.test.mjs tests/auth-deadline.test.mjs`: 48/48, sem skips.
- Integração `test:chat-groups-compose` em `scdq3execchatgroup`, porta 18173: aprovada. `test:web-groups-compose` final em `scdq3execgroup4`, porta 18180, com `WEB_GROUP_ARTIFACTS=/tmp/scdq3execgroup4-artifacts`: aprovada; capturas de grupo desktop e 320 px inspecionadas. Artefatos temporários são locais, não são evidência versionada permanente.
- A primeira execução web-grupos e uma repetição antes do ajuste falharam ao enviar antes da seleção privada completar; o mesmo resultado ocorreu em cópia da base `68ba921`. O runner agora espera o heading da privada antes de enviar, mantendo os asserts. Isso estabiliza a precondição do teste; não corrige a possibilidade preexistente de enviar na conversa anterior durante a abertura assíncrona.
- A primeira execução da fase privada isolada falhou no JWT curto por usar a chave histórica do helper contra uma stack com chave temporária. O helper agora aceita `WEB_TEST_JWT_PRIVATE_KEY`; `phase-two` aceita `WEB_CHAT_ARTIFACTS` novo, criado sem sobrescrever, e o preserva. As execuções posteriores usam chaves próprias montadas por override e nunca alteram as chaves do checkout.
- `test:phase-two` no projeto `scdq3execphase3`, porta 18179: aprovado com as variáveis de teste e override de chaves temporárias descritos abaixo. Incluiu sessão, autenticação, expiração, troca de conta, privado, 105 registros paginados, evento alto e retry. Capturas `/tmp/scdq3execphase3-artifacts/{desktop,mobile-320}.png` inspecionadas. Uma execução equivalente anterior com cópia temporária dos runners também passou.
- `test:r4-i2` em `scdq3execr4`, porta 18175: aprovado antes do ajuste final de assinatura de sincronização. Repetição final em `scdq3execr4final`, porta 18181: aprovada, incluindo dependências, morte após commit, falhas simétricas e recuperação paginada no navegador privado e grupo. Revisão técnica independente aprovada.

Para a fase privada final, o executor usou um diretório temporário com par RSA gerado por `openssl`, override Compose apontando as duas secrets para esse par, `COMPOSE_ENV_FILES=/dev/null`, usuário/banco e senha temporários gerados, projeto e porta inéditos. Exportou `COMPOSE_FILE` com `compose.yaml` e override, `WEB_TEST_JWT_PRIVATE_KEY` apontando à chave privada temporária e `WEB_CHAT_ARTIFACTS=/tmp/scdq3execphase3-artifacts`, então executou `npm run test:phase-two`. O runner verifica projeto, recursos convencionais e porta; o teardown usa `down` sem `-v`. Os logs locais são `/tmp/scdq3execphase3.log`, `/tmp/scdq3execgroup4.log`, `/tmp/scdq3execchatgroup.log` e `/tmp/scdq3execr4.log` e `/tmp/scdq3execr4final.log`; contêm dados de teste e não são artefatos versionados. Nenhuma implementação foi alterada pelo planejador.

Após os runners, auditoria por nomes `scdq3exec*` não encontrou containers, redes ou processos restantes. Os 11 volumes PostgreSQL de teste com esse prefixo permanecem preservados; não houve `down -v`. A primeira fase privada interrompida deixou sua fixture temporária de chaves em `/tmp/scdq3phase.TewEJZ`; não foram alteradas as chaves ou o `.env` do checkout. Todas as edições e comandos do executor foram encerrados antes da solicitação de revisão.

**Revisão independente:** em cópia isolada, `npm ci`, quality, build, typecheck Web, guardrails, 18 testes de controlador e 48 de backend/prazo/diagnóstico passaram; os 11 testes originais foram comparados textualmente com `68ba921`. Fase 1/privado (`scdq3revphase1127`, porta 28661), grupos web (`scdq3revgroup1127`, 28662) e R4 completo (`scdq3revr41127`, 28663) passaram. O revisor inspecionou as sete capturas desktop/320 px em `/tmp/scdq3revphase1127-artifacts` e `/tmp/scdq3revgroup1127-artifacts`; conferiu o log chat-grupos do executor sem repetir esse runner separadamente. No R4, um HTTP 502 transitório durante a queda padrão da Chat 2 foi recuperado; os dois cenários Chromium recuperaram 105 mensagens. Sem containers, redes ou processos restantes nos projetos da revisão; os três volumes PostgreSQL foram preservados. Logs locais: `/tmp/scd-q3-review-*.log`.

Executor e revisor confirmaram o encerramento de todas as edições e comandos das respectivas validações.
