# Q4 — Verificação agregada, CI mínimo e fechamento estrutural

Estado: concluído e aprovado em 27/11/2026, incluindo revisão documental independente.
Base conferida: `c7ff947d5303d788767cec9c617ff30ecdb542b5` (Q3 aprovada e comitada), branch `codex/roadmap-entrega`. A árvore estava limpa antes deste documento. Q1: `60bfe37`; Q2: `68ba921`.

## Objetivo e limites

Fechar a rodada de qualidade com um comando local reproduzível que reúna qualidade, build, guardrails de contratos e os 66 testes Node existentes; CI mínimo que invoque esse comando; mapa de manutenção/leitura e auditoria estrutural objetiva. Preservar produção, funcionalidades, contratos, infraestrutura, dados, fixtures e critérios/asserts dos testes. Sem dependências, hooks, ferramentas adicionais, publicação ou configuração pesada. R5/carga e R6/entrega continuam pendentes.

Planejador escreve somente este documento e o congela; depois atua como revisor somente leitura, inclusive da documentação final. Executor novo implementa e registra resultados aqui e referência curta em `PROGRESSO.md`, preservando referências/histórico. Apenas o principal altera `QUALIDADE.md` e `EXECUCAO.md`. Preservar quaisquer alterações preexistentes e documentos do principal. Não criar chats/agentes, branches, commits, push, PR, secrets externos ou publicação. Não executar `tests/clean-clone.mjs`, pois cria commits auxiliares. A autorização atual prevalece sobre a descrição antiga da etapa no AGENTS; não editar AGENTS, roadmap ou fases para ajustá-los a esta tarefa.

## Evidência observada e decisão proporcional

- Q1 introduziu formatter/lint e contratos consumidos; Q2 separou responsabilidades backend e correlacionou diagnósticos; Q3 separou componentes/algoritmos web e cache por controlador. Seus planos/resultados foram consultados integralmente para delimitar o fechamento.
- A raiz já oferece `quality`, `build`, `test:contract-guardrails` e scripts individuais. Encadear os scripts individuais de backend repete builds sem acrescentar cenários. As sete suítes podem ser enumeradas uma vez num script de testes, depois do build raiz.
- Os testes locais usam módulos reais compilados/transpilados, Docker CLI para PostgreSQL/Redis próprios, nomes com PID/tempo e portas efêmeras em loopback; não exigem Compose, `.env`, chaves persistentes nem Chromium. As chaves RSA são geradas nos testes. As quatro suítes backend totalizam 42 testes; diagnóstico 4, prazo 2, controlador 18: base de 66, sem skips.
- Q3 registra execução e repetição independente de fase 1/privado, grupos web e R4 completo na produção que Q4 herda, além da conferência do runner chat-grupos e inspeção de capturas desktop/320 px. A revisão recuperou 105 mensagens nos dois cenários Chromium de R4. Essas evidências estão em [Q3](QUALIDADE_Q3.md#evidências-de-execução); não são novas execuções Q4.

A decisão local é repetir o novo agregado em instalação isolada por executor e revisor, conferir a estrutura e demonstrar ausência de diff em produção/contratos/infra/fixtures desde a base. Sem mudança nessas áreas, não repetir integralmente navegador/Compose/R4: a nova variável é a orquestração dos comandos e o workflow. O agregado não substitui as integrações nem afirma testar carga/disponibilidade de infraestrutura. Se surgir defeito concreto, comunicar ao principal e executor um plano corretivo pequeno antes de editar; revalidar os cenários afetados conforme o risco. Não refatorar por preferência ou reabrir features.

## Implementação delimitada

### Comandos raiz

Adicionar apenas dois scripts em `package.json`:

```json
{
  "test:local": "node --test --test-concurrency=1 tests/registration.test.mjs tests/authentication.test.mjs tests/chat-identity.test.mjs tests/chat-rest.test.mjs tests/diagnostics.test.mjs tests/auth-deadline.test.mjs tests/web-chat-controller.test.mjs",
  "verify:local": "npm run quality && npm run build && npm run test:contract-guardrails && npm run test:local"
}
```

`test:local` pressupõe build; o ponto de entrada documentado para instalação nova é `npm ci` seguido de `npm run verify:local`. A lista das suítes aparece somente em `test:local`; workflow e documentação chamam o agregado, sem copiar a lista longa. `--test-concurrency=1` limita arquivos concorrentes para reduzir disputa por CPU/Docker nos testes de prazo; preserva concorrência explícita dentro dos cenários e isolamento de processos do runner Node. Não usar `--test-force-exit`, filtros, skips, fallback que esconda falhas ou `continue-on-error`.

Manter os scripts individuais e seus pré-requisitos compatíveis. O build raiz e os guardrails podem continuar preparando contracts/security como hoje; não reestruturar builds dos workspaces por otimização nesta tarefa. Não reconstruir aplicação antes de cada arquivo de teste. Sem alteração de dependências/lockfile. Adicionar `.github/workflows/quality.yml` explicitamente aos globs de `format` e `format:check`, para o próprio YAML entrar na verificação Prettier existente; não alargar para todo o repositório ou Markdown histórico.

Docker CLI e daemon local acessível são obrigatórios para `verify:local`, inclusive no CI. Informar necessidade de acesso ao npm/Docker Hub na instalação/primeira imagem. `quality` continua disponível como verificação sem Docker. O agregado não chama setup/up/down/migrate da stack da dupla e não exige sua porta 8080. Falta de daemon não pode virar skip/sucesso; o erro real deve interromper a execução.

### Workflow mínimo

Criar somente `.github/workflows/quality.yml`, com um job Linux direto na VM, sem container de job nem `services` com portas fixas:

- Eventos `push` e `pull_request`; sem `pull_request_target`, agendamento, deploy, release, publicação ou disparo externo nesta tarefa.
- `permissions: {contents: read}` no nível do workflow; nenhuma permissão de escrita ou secret configurado pela dupla.
- `runs-on: ubuntu-24.04`, `timeout-minutes: 15`. Sem matriz ou workflows reutilizáveis adicionais.
- Checkout por `actions/checkout@d23441a48e516b6c34aea4fa41551a30e30af803` com comentário `v6.1.0` e `persist-credentials: false`.
- Node por `actions/setup-node@249970729cb0ef3589644e2896645e5dc5ba9c38` com comentário `v6.5.0`, `node-version: '22.19.0'` e `package-manager-cache: false`. O runtime interno Node 24 dessas ações é independente do Node 22 usado pelo projeto.
- Executar `npm ci` e `npm run verify:local`. Sem cache, instalação global, login em registry, serviço compartilhado, upload de artefatos ou comandos Git de escrita. Os testes gerenciam seus próprios containers exclusivos e portas efêmeras.

As tags/SHA acima foram conferidas por `git ls-remote --tags` nos dois repositórios oficiais e seus READMEs versionados foram abertos em 27/11/2026. São versões estáveis escolhidas e fixadas; não há necessidade de perseguir a major mais nova. Executor e revisor devem confirmar a correspondência dos SHA e inputs nas fontes oficiais e registrar o resultado. A imagem oficial Ubuntu 24.04 documenta Docker Client/Server; a disponibilidade publicada não demonstra uma execução deste projeto no CI. Não publicar/disparar o workflow nem afirmar que passou remotamente.

### Documentação e mapa de manutenção

Editar pontualmente `README.md` e `docs/ARQUITETURA.md`, refletindo arquivos existentes, sem reescrever decisões de arquitetura ou expandir funcionalidades. Documentar:

1. Instalação/uso do agregado, pré-requisitos Node 22.19.0 e Docker, total/escopo dos testes, diferença entre verificações sem Docker, suítes locais e integrações Compose/navegador/R4. Conferir a descrição de npm contra a versão real do ambiente/Node fixado; o README hoje cita npm 11, enquanto Q1 registrou npm 10.9.3. Corrigir apenas com evidência efetiva, sem atualizar dependências.
2. Ordem útil de leitura: contratos e security; composição `src/index.ts`; transportes; aplicação/validação/erros; persistência/rows/transação; integração Auth; no web, sessão → Chat/componentes → controlador → sincronização/tentativas/merge/diretório. Referenciar caminhos reais e responsabilidades, sem arquivos opcionais do plano Q2/Q3 que não foram criados.
3. Procedimento de manutenção: onde mudar contrato/validação/query/interface, quais verificações executar e quais invariantes preservar. Consultas SQL de negócio ficam na persistência; transação mantém cliente único, locks e fronteiras de COMMIT. Transporte converte erros e emite após commit. Aplicação não recebe dependência de Express/Socket.IO nem status HTTP. Não exigir interfaces/repositórios abstratos inexistentes.
4. Runners existentes: `test:phase-two` engloba fase 1/privado; chat-grupos, web-grupos e R4 têm propósitos distintos. Conferir guardas e variáveis no código antes de documentar. Para fase privada isolada com chave própria, explicar override Compose das secrets, `COMPOSE_ENV_FILES=/dev/null`, credenciais temporárias, `WEB_TEST_JWT_PRIVATE_KEY` correspondente, projeto/porta inéditos e `WEB_CHAT_ARTIFACTS` inexistente para preservação explícita. Remeter à receita Q3 com limites claros; não sugerir sobrescrever secrets do checkout.
5. Capturas: descrever fielmente preservação/limpeza padrão de `phase-two` e uso de `WEB_CHAT_ARTIFACTS`/`WEB_GROUP_ARTIFACTS`. Guardar em diretório novo, sem substituir capturas históricas; logs/capturas `/tmp` são evidência local temporária. Nenhum caminho temporário é link durável versionado. Não incorporar credenciais a exemplos/logs.
6. Estado atual: Q1–Q3 aprovadas e Q4 somente concluída após esta revisão; R5/R6 pendentes e interpretação acadêmica de alta disponibilidade em aberto. Não usar o agregado para declarar carga ou tolerância integral à falha de PostgreSQL/Redis/Traefik/host.

Executor atualiza `PROGRESSO.md` ao iniciar e concluir com referência curta a este documento, preservando Q1–Q3 e histórico. O trecho de validação final hoje remete aos totais antigos de R4: contextualizá-lo como evidência histórica ou apontar os totais atuais com proveniência, sem afirmar que testes antigos foram executados agora. Principal fecha `QUALIDADE.md`/`EXECUCAO.md` após aceite.

## Auditoria estrutural final

Executor registra aqui achados com caminhos e limites; revisor confere independentemente o código final e o diff contra a base Q4. Não basta afirmar que existem pastas ou contar linhas.

| Critério | Evidência a conferir |
|---|---|
| Responsabilidades backend | Rotas/JSON/ack/identidade no transporte; regras na aplicação; SQL/rows/transação em persistência; fetch/deadline em integração; composição e shutdown no index |
| Imports sem ciclos runtime | Enumerar imports relativos reais e distinguir `import type`; percorrer o grafo backend e web. Tipos de ChatState retornam ao controlador somente como type; não confundir isso com ciclo de execução |
| SQL fora do transporte de negócio | Inspecionar queries, inclusive imports/helpers; registrar exceção técnica existente `SELECT 1` de health no Auth/composição Chat, sem criar camada para ela |
| Aplicação sem HTTP | Sem Express/Socket.IO/status HTTP nos casos de uso/erros. A integração remota usa fetch e códigos HTTP por sua responsabilidade técnica |
| Contratos usados | DTOs de entrada/saída e mapas `ClientToServerEvents`/`ServerToClientEvents` realmente aplicados em servidor e cliente; guardrails positivos/negativos compilados; validação runtime preservada |
| React e callbacks | Filhos de apresentação recebem estado/ações/callbacks; não recebem refs/socket nem criam transporte. `Chat.tsx` mantém a ref/efeito local de composição; sessão é proprietária do token/socket |
| Cache e recursos locais | Diretório por instância de controlador, sem singleton/cache global nem cache negativo permanente; abort/gerações/timers/subscribe/dispose preservados; observar provas Q3 e os 18 testes |
| Logs seguros | Entradas explícitas, operações fixas, códigos limitados e correlação; não serializar erro/payload/token/SQL/IDs. Conferir também entrypoints e publicação; os quatro testes de diagnóstico permanecem |
| Qualidade e preservação | Formatação/lint/tipos/build/guardrails passam; produção, contratos, migrações, infra, fixtures e asserts sem diff desde `c7ff947`; exceções existentes de lint têm justificativa localizada |

Se a auditoria encontrar problema preexistente fora do escopo, registrá-lo com consequência concreta e informar ao principal; não convertê-lo silenciosamente em nova refatoração. Os limites preexistentes já registrados em Q3 não autorizam features nesta tarefa.

## Validação do executor e revisão independente

Tudo nesta seção é planejado; nenhum teste foi executado pelo planejador.

1. Executor conclui implementação/docs; `git diff --check`; confere escopo do diff e que sete suítes e seus asserts não foram alterados. Validar sintaxe YAML com o parser Prettier já instalado e revisar semântica de eventos, job, permissions, timeout, inputs e SHA contra fontes oficiais. Não instalar validador adicional nem chamar um workflow externo.
2. Em cópia temporária da árvore atual (incluindo arquivos não comitados da Q4), excluir `.git`, `node_modules`, todos os `dist`, `.env*`, secrets/chaves, logs/capturas/evidências e gerados; preservar manifests/lockfile/configuração/código/testes necessários. Não usar `git archive HEAD`, que perderia a Q4. Registrar caminho/método de cópia e versões Node/npm/Docker sem imprimir segredos. Não remover dist ou instalar dependências no checkout compartilhado.
3. Na cópia, executar `npm ci` e o novo `npm run verify:local` inteiro. Registrar comandos, exit codes, quality/build/guardrails e total efetivo **66/66**, sem skips, falhas ou cancelados. O agregado precisa demonstrar build a partir de ausência de dist, sem chave/configuração local. Não repetir builds/suítes avulsos que o agregado já provou sem nova causa.
4. Conferir recursos Docker antes/depois: nomes dos próprios testes, portas efêmeras, nenhum container/processo próprio restante. Suites locais removem somente seus containers; não executar cleanup global, prune ou `down -v`, nem tocar stacks/volumes da dupla. Se houver falha, diagnosticar e encerrar apenas recursos comprovadamente desta execução; não ocultar falha por retries cegos.
5. Comprovar ausência de mudanças de produção/contratos/infra/fixtures desde a base Q4 por diff de caminhos e inspeção do diff completo. Referenciar as evidências Q3 reais de fase 1/privado/grupos/R4 e explicar por que foram herdadas. Sem essas mudanças, não se exige nova rodada integral Compose/browser/R4. Se houver correção de código autorizada, documentar o motivo e repetir os cenários afetados antes do aceite.
6. Executor envia ao revisor e principal resultado, arquivos, comandos, contagens, auditoria, referências Q3, limitações do CI não executado e confirma explicitamente que **TODAS as edições, comandos e teardown foram encerrados**. Revisor só inicia a cópia/verificação após esse encerramento para evitar corrida.
7. Revisor, somente leitura no checkout, confere o diff e documentação final, sem depender do relato do executor. Cria sua própria cópia sem dist/segredos, executa `npm ci` e o mesmo `npm run verify:local`, verifica 66/66, YAML/semântica/SHA/fontes e a auditoria estrutural. Confere ausência de alterações em produção e validade das evidências Q3 herdadas. Não repetir integrações integrais sem causa nova.
8. Achados são comunicados diretamente ao executor e principal; executor corrige/revalida ou apresenta objeção concreta. Correções exigem nova inspeção e verificações pertinentes, sem reenfileirar testes alheios ao risco. Aprovação inclui documentação e encerramento de recursos. Revisor confirma explicitamente **TODAS as edições, comandos e teardown encerrados**. Somente então o principal integra/fecha a rodada; esta dupla não faz Git de integração.

## Fontes primárias e limites

Consultadas em 27/11/2026. Sustentam capacidades/configuração, não comprovam sucesso deste repositório no CI.

- [Node 22.19.0 — CLI](https://github.com/nodejs/node/blob/v22.19.0/doc/api/cli.md#--test-concurrency): a opção limita arquivos de teste concorrentes. A escolha de um arquivo por vez é local, para reduzir disputa; não desativa a concorrência criada dentro dos testes.
- [checkout v6.1.0](https://github.com/actions/checkout/tree/v6.1.0): checkout e `persist-credentials: false`; runtime da ação e requisito de runner documentados. SHA conferido no repositório oficial.
- [setup-node v6.5.0](https://github.com/actions/setup-node/tree/v6.5.0): escolha explícita de Node e `package-manager-cache`; Node interno da ação não determina Node da aplicação. SHA conferido no repositório oficial.
- [GitHub — sintaxe de workflows](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax): eventos, permissions e timeout de job. [Execução hospedada](https://docs.github.com/en/actions/how-tos/manage-runners/github-hosted-runners/use-github-hosted-runners): cada job ganha VM própria, encerrada ao final.
- [Imagem Ubuntu 24.04](https://github.com/actions/runner-images/blob/main/images/ubuntu/Ubuntu2404-Readme.md): inventário publicado inclui Docker Client/Server. A imagem pode evoluir; fixar o rótulo Ubuntu reduz mudança de distribuição, sem fixar toda a VM.
- [GitHub — uso seguro](https://docs.github.com/en/actions/reference/security/secure-use#using-third-party-actions): SHA completo vinculado ao repositório oficial é opção documentada para fixar ações. Adotar lockfile de workflows ou mecanismos adicionais seria configuração fora do mínimo desta tarefa.

## Evidências da execução e revisão

### Execução em 27/11/2026

- Em `/tmp/scd-q4-exec.svKx0z`, cópia por `rsync` da árvore atual excluindo `.git`, `node_modules`, todos os `dist`, `.env*`, `secrets`, capturas, logs e cobertura: `npm ci` exit 0 e `npm run verify:local` exit 0. Docker client/server 29.6.1. Node 22.19.0 e npm 10.9.3 foram conferidos no checkout e posteriormente na cópia; não foram registrados no mesmo processo do agregado, portanto a versão efetivamente usada nessa execução permanece incerta devido ao fnm. A compatibilidade com Node 22 depende da execução independente do revisor com PATH explícito. Formatação (inclusive YAML via Prettier), lint, tipos, build, guardrails e **66 testes aprovados, zero falhas, skips ou cancelamentos**. Logs temporários: `/tmp/scd-q4-ci.log`, `/tmp/scd-q4-verify.log`; não são evidência versionada.
- Listagens Docker antes/depois foram idênticas; nenhum container próprio permaneceu. Testes gerenciam containers e portas próprios, sem Compose da dupla. `git diff --check` aprovado; diff desde `c7ff947` não contém produção, contratos, migrações, infraestrutura, fixtures, testes ou lockfile. Arquivos novos de Q4 incluem o workflow e este plano.
- `git ls-remote` confirmou os dois SHAs oficiais especificados. Os `action.yml` das tags oficiais confirmam `persist-credentials`, `node-version`, `package-manager-cache` e runtime Node 24. Sintaxe e permissões confrontadas com documentação GitHub; imagem publicada Ubuntu 24.04 lista Docker. O workflow não foi publicado nem executado remotamente: configuração e disponibilidade documentada não comprovam execução do projeto no CI.
- As integrações de fase 1/privado, grupos e R4 são herdadas da [execução e revisão Q3](QUALIDADE_Q3.md#evidências-de-execução), pois as áreas executáveis e asserts não mudaram. Não foram repetidas nesta execução; carga e disponibilidade de infraestrutura seguem sem comprovação por este agregado.

### Auditoria estrutural

- `services/auth/src/transport/app.ts` e `services/chat/src/transport/{app,messages,identity}.ts` tratam rotas, identidade, respostas e ack; `application` valida e coordena regras, `persistence` concentra consultas e mapeamentos, `integration/auth-users.ts` usa fetch e prazo de dois segundos. `index.ts` compõe processos e shutdown. SQL de negócio está em `persistence`; exceções técnicas são `SELECT 1` de health em Auth transport e Chat index. Casos de uso e erros não importam Express/Socket.IO nem status HTTP; a integração remota interpreta HTTP como parte de sua função.
- `persistence/transaction.ts` obtém cliente único e executa BEGIN/COMMIT/ROLLBACK; `application/conversations.ts` coordena e `persistence/conversations.ts` mantém advisory lock e incremento de posição. `transport/messages.ts` publica após retorno da operação transacional. O resultado pós-commit não garante entrega Redis.
- Percurso automatizado dos imports relativos dos 38 arquivos TS/TSX backend/web: 84 imports, 26 somente de tipos, nenhum ciclo runtime; import CSS externo ao grafo. `ChatState` retorna aos módulos de sincronização, diretório, tentativas e merge somente por `import type`. Guardrails compilados; contratos e mapas de eventos são usados em `transport/socket-types.ts` e `session.ts`, com validação runtime nos transportes/aplicação.
- `session.ts` detém socket/token e cancelamentos; `Chat.tsx` detém ref/efeito de composição. Filhos recebem estado e ações, sem socket/ref nem transporte próprio. `controller.ts` cria diretório por instância, gerencia gerações, aborts, timers, inscrição e dispose; `user-directory.ts` repete busca de nomes ausentes/falhos sem cache negativo permanente. Os 18 testes de controlador e evidências Q3 cobrem esses comportamentos, sem provar todas as corridas possíveis.
- `diagnostics.ts` de ambos serviços emite campos explícitos, códigos limitados e correlação gerada; entrypoints, transporte e publicação usam operações fixas sem serializar erro, payload, token, SQL ou IDs. Quatro testes de diagnóstico passaram. Exceções de lint localizadas justificam rejeição de NUL e assinatura sobrecarregada de `publish`; não alteradas.

### Revisão independente

Revisor repetiu `npm ci` e `npm run verify:local` em `/tmp/scd-q4-review22.vhopGm`, cópia isolada sem Git, dependências, dist, configurações privadas, chaves ou evidências, com PATH explícito para Node 22.19.0/npm 10.9.3: ambos exit 0, quality/build/guardrails e 66/66 testes, zero falhas, cancelamentos, skips ou todo. Docker 29.6.1; containers e redes retornaram ao estado inicial e não restaram processos de teste. Dez volumes anônimos criados nas duas execuções do revisor foram preservados; nenhum volume foi removido. Logs e snapshots em `/tmp/scd-q4-review22-{ci,verify}.log` e `/tmp/scd-q4-review-volumes-{before,after}` são temporários.

A primeira cópia do revisor também passou 66 testes, mas usou Node 24.18.0/npm 11.16.0 por troca do fnm e registrou `EBADENGINE`; não constitui prova para Node 22. O revisor conferiu independentemente diff, asserts, fontes oficiais, semântica do YAML, links, grafo e auditoria descritos acima e aprovou tecnicamente. Integrações Q3 permanecem herdadas; CI não foi publicado nem executado. Conferência documental final concluída e aprovada em 27/11/2026.

Todas as edições, comandos e teardown do executor foram encerrados antes do pedido de revisão; revisor confirmou suas execuções e teardown encerrados.
