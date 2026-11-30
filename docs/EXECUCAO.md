# Execução de código — R2 a R4

**Autorização atual, 28/11/2026, concluída em 29/11/2026:** executar R5/testes de carga em subetapas com pares novos de chats Sol 6.1 médio e Terra 6.1 médio, sem subagentes. [Resultados e acompanhamento R5](TESTE_DE_CARGA.md). Essa autorização supera as restrições históricas abaixo que adiavam R5; R6 permanece pendente. Não houve commits, push, PR ou publicação nesta execução, pois não foram solicitados na conversa atual.

Autorização de 26/11/2026: continuar R2, R3 e R4 em subetapas sequenciais. O usuário delimitou depois: não iniciar R5; testes de carga, relatório e apresentação serão planejados posteriormente. Não fazer novas perguntas; executar o código com as decisões já documentadas. Entrega informada para segunda-feira, 30/11/2026. Base inicial `be38772` (R1 I4), branch `codex/roadmap-entrega`. A tentativa anterior do R2 foi desfeita a pedido do usuário; suas implementações não compõem esta base.

Cada subetapa tem dois chats novos e independentes: planejador/revisor GPT-6.1 Sol, esforço médio; executor GPT-6.1 Terra, esforço médio (Terra mais recente disponível). O seletor de velocidade não é exposto pela API de chats; modo rápido não pode ser confirmado por ela. O principal orquestra, confere os resultados e cria um commit local por subetapa aprovada. Sem push, PR ou publicação externa. Não reutilizar o par de uma subetapa na próxima.

## Sequência

| Fase | Subetapas previstas | Estado |
|---|---|---|
| R2 — privado | I1 persistência/REST; I2 envio/ack/eventos; I3 interface/sincronização; I4 integração/evidências | concluído |
| R3 — grupos | I1 regras/integração backend; I2 interface/validação de grupos | concluído |
| R4 — réplicas/recuperação | I1 balanceamento interno/configuração de escala; I2 falhas/recuperação e medições | concluído |
| R5 — testes/carga | Planejamento posterior solicitado pelo usuário; não iniciar | pendente |
| R6 — entrega | Relatório/apresentação serão planejados posteriormente; não iniciar | pendente |

O recorte das fases futuras será conferido no estado real antes de abrir seus chats. Só uma subetapa terá executor ativo; não editar os mesmos arquivos em paralelo. Planejador define o plano local antes do executor começar e passa a revisor somente leitura. Executor e revisor comunicam achados/correções diretamente entre si. Aprovação exige evidência independente e critérios cumpridos; consenso sem teste não comprova comportamento.

## Limites e decisões externas

- Preservar configurações, chaves e volumes existentes. Testes usam nomes/portas/recursos exclusivos e encerram containers sem apagar volumes da dupla.
- Não restaurar automaticamente commits/arquivos da tentativa desfeita do R2. Conhecimentos sobre casos de falha podem orientar novos testes.
- Não executar o verificador de clone limpo histórico que cria commits auxiliares; na fase R6, adaptá-lo para não criar commits.
- Não há definição adicional da professora além do enunciado. Usuário orientou seguir sem novas perguntas. Implementar e medir o escopo documentado: falha de réplicas de aplicação em uma máquina; registrar os pontos únicos de falha sem declarar tolerância integral de infraestrutura.
- Entrega informada: segunda-feira 30/11/2026. Duração da apresentação não informada; apresentação está fora desta execução.
- Acesso público ao repositório/túnel e envio à professora não são autorizados por esta execução.

## Evidências

Estado atual e referências curtas em `PROGRESSO.md`; planos específicos em `R2_I1.md` etc. Comandos planejados não devem ser registrados como executados. O principal confere diff, arquivos novos, estado dos chats e aprovação antes do commit. Chat executor confirma encerramento de todas as edições para evitar corrida com o commit.


## Encerramento — 27/11/2026

Código de R2, R3 e R4 concluído e aprovado em oito subetapas, cada uma com novo par de chats (16 chats: Sol 6.1 médio e Terra 6.1 médio). O principal conferiu resultados, diff e links e criou um commit local por subetapa; consultar `git log` para os oito commits desta execução, a partir de `be38772`.

R2 terminou em `60c1aa8`, R3 em `1233630` e R4 I1 em `0998c49`; R4 I2 está no commit deste encerramento. Evidências finais e limites em [R4 I2](R4_I2.md), [progresso atual](PROGRESSO.md) e [histórico preservado](HISTORICO_PROGRESSO.md). Execuções independentes encerradas sem containers ativos, com volumes preservados. Configuração local e chaves preexistentes foram preservadas. Não houve push, PR ou publicação.

A execução para aqui conforme o recorte do usuário. R5/carga e R6/relatório/apresentação continuam pendentes. O escopo validado é falha de réplicas de aplicação na mesma máquina e recuperação após retorno das dependências; PostgreSQL, Redis, Traefik e host continuam pontos únicos de falha. O aceite acadêmico de disponibilidade permanece pendente, sem nova pergunta ao usuário ou alegação de tolerância integral de infraestrutura.

## Nova autorização — qualidade antes do R5

Em 27/11/2026, o usuário autorizou uma rodada de qualidade para organização, legibilidade, segregação de componentes frontend e responsabilidades backend, mantendo stack e funcionalidades. Executar quatro tarefas sequenciais conforme [QUALIDADE.md](QUALIDADE.md), cada uma com novo par de chats e revisão independente. Mantido o fluxo anterior de commits locais pelo principal após aprovação, sem push/PR/publicação. A autorização não inicia R5 nem R6.


## Encerramento da rodada de qualidade — 27/11/2026

[Rodada de qualidade](QUALIDADE.md) concluída em Q1–Q4, com oito chats novos conforme o padrão autorizado. Q1 `60bfe37`: formatação/lint e contratos consumidos; Q2 `68ba921`: aplicação/persistência/transporte e diagnóstico backend; Q3 `c7ff947`: componentes React, sincronização/tentativas/merge e cache de nomes; Q4 está no commit deste fechamento, com comando agregado, CI mínimo e mapa de manutenção. Cada tarefa teve aprovação técnica/documental independente e confirmação de encerramento antes do commit local pelo principal.

A revisão final executou `npm ci` e `npm run verify:local` em cópia sem dist/segredos com Node 22.19.0/npm 10.9.3 explícitos: 66 testes, zero falhas/skips. Fase 1/privado, grupos e R4 completos foram executados e repetidos independentemente em Q3; Q4 preservou produção/testes/infra e herdou essas evidências sem repetição desnecessária. Workflow apenas versionado e conferido; não publicado/disparado no GitHub. Stacks de teste encerradas, volumes e recursos preexistentes preservados. Sem push/PR/publicação, R5 e R6 não iniciados.
