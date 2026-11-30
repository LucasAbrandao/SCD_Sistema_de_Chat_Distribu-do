# Teste de carga — perfil intenso

Estado atual: **concluída e aprovada independentemente** em 29/11/2026, conforme a [auditoria final](evidencias/carga/intensidade/REVISAO.md). [Resultados](evidencias/carga/intensidade/RESULTADOS.md) e [revisão intermediária](evidencias/carga/intensidade/REVISAO_INTERMEDIARIA.md). O plano histórico foi congelado em 28/11/2026. Branch `codex/r5-carga`, HEAD `6a496faece6e4c457b1cca6e0d295f93a8f0841a`, com trabalho R5 existente preservado. I1 e I2 foram aprovadas. O gatilho foi confirmado, o par intenso foi executado e a auditoria final foi aprovada.

## Entrada, responsabilidade e parada

O principal confirma I2 aprovada e executor/revisor I2 com comandos e edições encerrados antes de liberar execução I3. Reler [I1](INSTRUMENTO_DE_CARGA.md), [I2](COMPARACAO_DE_REPLICAS.md), seus resultados/revisões e a instrumentação final. A autorização R5 supera o recorte antigo de Ambiente em AGENTS.md. Executar apenas esta última macroetapa R5: resolver gatilho, eventual par intenso, auditoria e síntese técnica pronta para o usuário. Relatório acadêmico, slides, ensaio e R6 continuam pendentes.

O executor I3 poderá corrigir o harness se necessário e atualizar README, ARQUITETURA, PROGRESSO e R5_I1/I2/I3 quanto a status e notas verificáveis. O principal reserva `docs/TESTE_DE_CARGA.md`, `docs/EXECUCAO.md` e `roadmap.md`. Preservar logs, dados e volumes anteriores; nenhuma alteração de fonte está autorizada por este planejamento enquanto I2 estiver ativa. Sem outros chats/subagentes, commits, push, PR ou publicação. Comunicação entre os pares já criados é permitida; o principal integra decisões e resultados.

## 1. Resolver o gatilho congelado antes de executar

Usar os três p95 por topologia de ack e entrega **a terceiros**, recalculados dos brutos I2. Para cada indicador `x`, registrar `m1`, `m2` (medianas), `F1=[min1,max1]`, `F2=[min2,max2]`, `D=100*abs(m2-m1)/m1` e sobreposição inclusiva `O=max(min1,min2)<=min(max1,max2)`. Se `m1=0` e `m2=0`, `D=0`; se somente `m1=0`, `D=Infinity`. `null` ou amostra insuficiente impede decidir, não equivale a zero. A referência relativa é Chat=1, sem trocar denominador conforme o resultado.

Operacionalização fixada aqui, antes de consultar resultados I2, do texto da I1: intensificar quando **ambas as topologias atenderem todas as metas I1 nas três rodadas** e `((Dack<10% e Dentrega<10%) ou (Oack e Oentrega))`. Mostrar os dois indicadores e os dois ramos, incluindo igualdade em 10% (não satisfaz `<10%`). Metas incluem integridade, conexões contínuas, contagens/push/erros e alvos exploratórios login/ack/entrega da I1. Não escolher a interpretação depois de medir.

Se o gatilho for falso com dados válidos, registrar cálculo e motivo e ir diretamente à consolidação, **sem rodadas extras**. Se o mínimo falhar ou a auditoria não fechar, registrar requisito pendente e investigar a divergência concreta antes de intensificar; falha não é motivo para aumentar carga. Não repetir as seis mínimas por causa de uma correção exclusiva da política de aborto I3. Qualquer repetição exige causa localizada nos dados/instrumento e decisão do principal sobre as rodadas afetadas.

Critério desta etapa: tabela dos seis resultados auditados, cálculo reproduzível e decisão `executar par`, `dispensado pelo gatilho` ou `bloqueado por evidência/meta`, com fonte de cada número.

## 2. Se houver par intenso: garantir aborto antes da carga

Lacuna observada na instrumentação lida: `load-test-client.mjs` verifica integridade principalmente ao final; `load-test-schedule.mjs` emite todas as ondas sem sinal de cancelamento. O watchdog de 600 s não implementa os limites I1 de entrega indevida, erros por ondas encerradas e indisponibilidade sustentada. Confirmar essa lacuna na versão pós-I2; corrigir somente se ainda existir, no harness e seus testes, sem produção, dependência nova ou framework.

Menor correção proposta: estado de aborto idempotente com relógio injetável, consultado pelo agendador antes/depois de esperar e antes de emitir, alimentado pelos callbacks de evento/ack/timeout e monitor existente. Preservar agenda absoluta sem aguardar ack. Um módulo local puro só se necessário para testar a política. Registrar motivo, instante monotônico/UTC, onda, numerador/denominador e última evidência de saúde; retorno diferente de zero e resumo parcial auditável.

- **Entrega indevida:** interromper novos envios assim que um evento identificável do plano alcançar usuário fora dos membros previstos, inclusive antes do ack. Divergência de payload não pode esconder a verificação de destinatário. Registrar também desconhecidos/inconsistentes separadamente.
- **Mais de 10% de erros/timeouts após onda encerrada:** fechar cada onda quando todas as tentativas emitidas tiverem resposta ou vencer o prazo individual de ack de 5 s. Avaliar ao fechar, inclusive a última durante drenagem; usar união de tentativas com erro de aplicação ou timeout, sem dupla contagem e sem apagar timeout por ack tardio, dividida pelos emitidos das ondas já encerradas. Abortar se estritamente `>0,10`; registrar também o resultado de cada onda. Atrasos do gerador e não emitidos permanecem falhas próprias, sem reduzir o planejado.
- **Indisponibilidade por 15 s:** usar relógio monotônico para continuidade. Tratar perda de qualquer conexão exigida ou diagnóstico sem comprovar a soma de 100 como início de indisponibilidade observada do experimento; recuperação comprovada reinicia o prazo. Aos 15 s contínuos, abortar. Amostras ausentes/erros não provam recuperação. Essa definição conservadora não identifica, sozinha, falha do servidor. Preparação/barreira continuam com seus prazos existentes.

Ao abortar, impedir ondas futuras, conservar denominadores planejados e detalhar emitidos/não emitidos. Drenar por até 15 s o já emitido, congelar push, tentar auditoria histórica limitada a 60 s e fechar sockets/monitor/coletores; falha de auditoria não pode apagar o aborto original. O runner conserva teardown limitado, sem `-v`, e registra recursos restantes/volumes. Garantir que o caminho de erro salve tentativas sintéticas, eventos, diagnósticos e recursos disponíveis: o `catch` atual não serializa o detalhamento completo de `attempts` do caminho normal. Não exportar tokens, senhas ou payloads.

Testes determinísticos devem provar: evento indevido antes de ack cancela próximos envios; 10% exatos não abortam e >10% abortam; erro+timeout conta uma tentativa; ack tardio mantém timeout; onda aberta não entra no denominador; última onda é avaliada; 14.999 ms não abortam e 15.000 ms abortam; recuperação reinicia continuidade e amostra falha não a encerra; cancelamento durante espera impede onda seguinte; agenda saudável continua absoluta/concorrente; aborto preserva parcial e executa encerramento limitado. Usar relógio/funções injetáveis e controle no harness, sem falha artificial em produção.

Antes da intensidade, se houver mudança: executar sintaxe dos arquivos afetados, testes novos e `npm run verify:local`, conferindo inclusão dos novos testes em `test:r5`/`test:local`, e `git diff --check`. Depois executar integração pequena real pelo mesmo runner: Chat=1/Auth=2 e Chat=2/Auth=2, dois grupos de cinco, duas ondas, mais controle de aborto no harness que prove interrupção e evidência parcial. O revisor repete independentemente testes e integração pequena com projetos/portas novos; somente então liberar intensidade. Integrações e seus controles ficam separados das medições. Se nenhuma fonte mudar, auditar dados/documentos sem regressão de produção.

Registrar novos SHA-256 dos instrumentos e arquivos alterados, causa e verificações em evidência I3. Hash novo não invalida nem reescreve os mínimos históricos: explicitar versões e limite da comparação. O runner atual compara **todos** os `manifest.hashes` com a referência; após mudança de harness, não apontar `R5_IMAGE_EVIDENCE` antigo e contornar a rejeição. Fixar nova referência I3 homogênea, identificando o delta de hashes e preservando fontes/imagens de produção entre condições.

## 3. Executar somente o par declarado

Perfil: 100 usuários, 20 grupos disjuntos de cinco, payload ASCII de 128 caracteres, seed `5235493200000001`, 120 ondas absolutas de 100 envios a cada 1 s, janela completa de 120 s e drenagem de 15 s. Auth=2; ordem Chat=1, depois Chat=2. Por condição: **12.000 mensagens, 48.000 entregas a terceiros, 12.000 ecos, 60.000 pares**, 600 mensagens por grupo. Ofertado nominal: 100 mensagens/s. Preparação/login/barreira, baseline de 10 s, coleta, prazos e tráfego pelo Traefik seguem I1/I2. `R5_NEGATIVE=0`; controles não entram no par.

| Condição | Projeto proposto | Porta proposta | Evidência |
|---|---|---|---|
| Chat=1/Auth=2 | `scdr5i3r01` | 19171 | `docs/evidencias/carga/intensidade/r01` |
| Chat=2/Auth=2 | `scdr5i3r02` | 19172 | `docs/evidencias/carga/intensidade/r02` |

Conferir disponibilidade antes de mutar; substituir por nomes inéditos se ocupados e registrar. Cada tentativa usa pasta/projeto/volume novos, preservados após teardown; conservar também tentativas falhas. Mesma máquina/VM, limites, imagens por ID, hashes e demais parâmetros entre o par, sem jobs concorrentes iniciados pelo experimento. Se primeira condição abortar, investigar e encaminhar ao principal antes da segunda; o plano não autoriza repetir até obter sucesso nem procurar capacidade máxima.

Comando modelo para a primeira, após revisão da política. Registrar comando literal em `r01.command.txt`, início/fim UTC e exit code real em `r01.exit-code.txt`, incluindo falhas anteriores à criação da pasta. Preparar diretório pai, mantendo `r01` inexistente. Capturar retorno sem shell `errexit`/pipeline esconder o status.

```sh
R5_PROJECT=scdr5i3r01 R5_PORT=19171 \
R5_EVIDENCE=docs/evidencias/carga/intensidade/r01 \
R5_CHAT_REPLICAS=1 R5_GROUPS=20 R5_WAVES=120 \
R5_INTERVAL_MS=1000 R5_DRAIN_MS=15000 R5_NEGATIVE=0 \
R5_SEED=5235493200000001 R5_IMAGE_TAG=scdr5-i3:local R5_BUILD=1 \
npm run load:r5 >docs/evidencias/carga/intensidade/r01.run.txt 2>&1
run_status=$?
printf '%s\n' "$run_status" >docs/evidencias/carga/intensidade/r01.exit-code.txt
```

Para r02, trocar projeto/porta/evidência/Chat conforme tabela, usar `R5_BUILD=0 R5_IMAGE_EVIDENCE=docs/evidencias/carga/intensidade/r01` e mesma tag. Construir uma vez a referência I3 e registrar IDs; comparar hashes e IDs exatamente entre o par. Se imagens diferirem das I2, declarar diferença de proveniência e conferir identidade das fontes de produção; a comparação principal continua sendo interna a cada perfil. Não reconstruir entre condições. Guardar manifest/configuração sanitizada, versões/host/VM/quotas, imagens, resultado/partial, amostras de recursos, logs permitidos, restarts, snapshots `scd`, teardown, recursos restantes e volumes, como I2. Logs importantes devem ter cópia `.txt`: `*.log` é ignorado pelo Git e não pode ser a única evidência.

## 4. Consolidar, revisar e encerrar

Produzir síntese em `docs/evidencias/carga/intensidade/RESULTADOS.md`, com fontes por linha, todas as seis mínimas e o par intenso se executado, tentativas extras/falhas separadas e decisão do gatilho. Apresentar as métricas exigidas em [I2 — evidências e síntese](COMPARACAO_DE_REPLICAS.md#evidências-e-síntese-obrigatórias): login, ack, entrega a terceiros e eco com p50/p95/p99/n; contagens/denominadores planejados, emitidos e persistidos; erros/timeouts/tardios/ausências/duplicatas/indevidos; histórico e divergências; vazões na janela e totais após drenagem; simultaneidade e distribuição Auth/Chat; CPU/memória por serviço e totais com cobertura real, baseline/janela/drenagem; CPU/RSS, event loop, atraso máximo/percentis e in-flight do gerador. Registrar lacunas de coleta e possível saturação.

Para as mínimas, mostrar três valores por topologia e mediana/faixa descritiva; para intensidade, valores individuais por condição. Recalcular nearest-rank dos brutos; manter falhas fora dos percentis condicionados e visíveis nos denominadores, `null` em vazio. Não chamar mediana/média de p95 de percentil global. Não misturar intensidade com mínimo para obter agregado. Separar observação, inferência e teste controlado. Um par não sustenta alegação de ganho estatístico; mesma máquina e maior orçamento de processos com duas Chat não demonstram escala entre hosts nem disponibilidade de infraestrutura. Resultado sem ganho continua resultado válido.

Auditoria independente após executor encerrar comandos/edições: revisor recalcula contagens e percentis por tentativa e pares terceiros/eco a partir dos brutos, confronta resumos com manifests/hashes/imagens, janela/agenda, distribuição, recursos, exit codes, teardown e volumes. Conferir cobertura de serviços contra topologia esperada: total calculado apenas com serviços observados não prova completude. Achado cita arquivo/campo, efeito e menor verificação necessária; não requer automaticamente repetir seis mínimas. Guardar devolução em `docs/evidencias/carga/intensidade/REVISAO.md` e comunicar ao principal.

Atualizar os documentos permitidos para um estado final coerente: remover afirmações de pendência já resolvidas em seus resumos atuais, preservar evidência histórica identificada, distinguir testes executados de planejados e deixar requisito não atendido explicitamente pendente. Entregar ao principal links, observações sustentadas, limitações e pendências para integrar os arquivos reservados. Encerrar quando gatilho estiver resolvido, resultados/evidências auditados, política validada se usada e documentação coerente; parar em R5.

## Evidência deste planejamento

Lidos AGENTS, ARQUITETURA, PROGRESSO, CONTRATOS, fase 5/6 do roadmap, R5/I1/I2, todos os scripts `r5*`, testes da agenda/contabilização, package.json e regras de ignore. Conferidos branch, HEAD e alterações existentes. Somente `docs/CARGA_INTENSA.md` criado; nenhuma execução Docker, build, teste ou carga. Verificação textual/whitespace do documento realizada; na data do planejamento, resultados e intensidade ainda estavam pendentes. Todos os comandos e edições deste planejamento encerrados após a conferência final.
