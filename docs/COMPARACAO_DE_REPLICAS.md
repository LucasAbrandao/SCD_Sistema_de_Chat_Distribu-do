# Teste de carga — comparação de réplicas

Estado atual: **série concluída e aprovada** na [revisão independente](evidencias/carga/comparacao/REVISAO.md). O plano abaixo é histórico. I1 aprovada independentemente. Planejamento em 28/11/2026, branch `codex/r5-carga`, HEAD `6a496faece6e4c457b1cca6e0d295f93a8f0841a`, com alterações I1 existentes e preservadas. Resultados e revisão constam nas seções finais.

## Escopo e condição de entrada

Executar e documentar seis rodadas mínimas com o instrumento aprovado em [R5 I1](INSTRUMENTO_DE_CARGA.md), conforme [arquitetura](ARQUITETURA.md), [contratos](CONTRATOS.md) e [fase 5](../roadmap.md#fase-5--testes-completos-e-estudos-de-carga). A autorização atual R5 supera o recorte antigo de Ambiente em AGENTS.md. Este planejamento altera somente este arquivo; não executa testes, carga ou qualquer operação Docker enquanto a I1 está ativa.

O executor só inicia após o principal confirmar I1 aprovada e seus comandos/edições encerrados. Conferir a versão final do runner e seus parâmetros antes de executar: a instrumentação lida ainda estava em implementação. Usar o Node 22/npm compatível registrado na I1. Não editar código durante a série, adicionar ferramenta sem necessidade demonstrada, criar chats/subagentes, commits, push, PR, publicação ou avançar à R6. O executor escreve evidências em `docs/evidencias/carga/comparacao/`, completa este documento e atualiza PROGRESSO brevemente; `TESTE_DE_CARGA.md` e `EXECUCAO.md` ficam reservados ao principal.

## Série congelada

Auth=2 em todas as rodadas; somente Chat varia. Mesma máquina/VM Docker, limites (inclusive ausência de quotas), imagens, hashes das fontes/configuração/lockfile, seed `5235493200000001`, conteúdo ASCII de 128 caracteres, preparação, coleta e prazos da I1. IDs de usuários, conversas e mensagens podem ser novos; os IDs **das imagens** devem permanecer iguais. Cada banco nasce em volume inédito e é preservado após teardown. Login, preparação, mensagens e histórico passam pelo Traefik local; portas diretas são apenas diagnóstico/prontidão.

| Ordem | Chat/Auth | Projeto proposto | Porta proposta | Evidência relativa a `docs/evidencias/carga/comparacao/` | Build |
|---|---|---|---|---|---|
| 1 | 1/2 | `scdr5i2r01` | 19151 | `r01` | 1 |
| 2 | 2/2 | `scdr5i2r02` | 19152 | `r02` | 0 |
| 3 | 1/2 | `scdr5i2r03` | 19153 | `r03` | 0 |
| 4 | 2/2 | `scdr5i2r04` | 19154 | `r04` | 0 |
| 5 | 1/2 | `scdr5i2r05` | 19155 | `r05` | 0 |
| 6 | 2/2 | `scdr5i2r06` | 19156 | `r06` | 0 |

Nomes e portas são propostas, não disponibilidade verificada. Na execução, se ocupados, escolher inéditos e registrar substituição **antes** da rodada; nunca remover recursos existentes para liberar um nome. Não reutilizar diretório de evidência, projeto ou volume de uma tentativa falha. Todas as tentativas entram no registro, inclusive preparação/build/cleanup que falhem. A sequência das seis medições é `1,2,1,2,1,2`; documentar interrupções e tentativas adicionais sem renumerar ou apagar as anteriores.

Cada rodada: 100 logins concorrentes registrados; 20 grupos disjuntos de cinco; 100 sockets autenticados simultâneos e contínuos; 10 s de baseline/estabilidade de recursos antes da barreira; 24 ondas absolutas de 100 envios em `t0+k*5000 ms`, `k=0..23`; janela inteira de 120 s e drenagem de 15 s. Agenda independente de ack. Esperado por rodada: **2.400 mensagens, 9.600 entregas a terceiros, 2.400 ecos, 12.000 pares mensagem/membro**, 120 mensagens por grupo. Estes denominadores não diminuem quando houver falha. Desabilitar `R5_NEGATIVE`; nenhum cenário controlado é medição mínima.

## Comando e condução

Usar `npm run load:r5` e o runner existente, sem script novo de orquestração. Modelo abaixo para a primeira rodada, a executar somente após a condição de entrada. O diretório pai pode existir, mas `r01` e os arquivos de comando/log/status devem ser inéditos. Gravar o comando literal em `r01.command.txt` antes de executá-lo; registrar horários UTC de início/fim e o exit code real imediatamente após retorno, inclusive erro. O log externo alcança erros anteriores à criação de `R5_EVIDENCE`.

```sh
R5_PROJECT=scdr5i2r01 R5_PORT=19151 \
R5_EVIDENCE=docs/evidencias/carga/comparacao/r01 \
R5_CHAT_REPLICAS=1 R5_GROUPS=20 R5_WAVES=24 \
R5_INTERVAL_MS=5000 R5_DRAIN_MS=15000 R5_NEGATIVE=0 \
R5_SEED=5235493200000001 R5_IMAGE_TAG=scdr5-i2:local R5_BUILD=1 \
npm run load:r5 >docs/evidencias/carga/comparacao/r01.run.log 2>&1
run_status=$?
printf '%s\n' "$run_status" >docs/evidencias/carga/comparacao/r01.exit-code.txt
```

Capturar status sem shell `errexit` interromper seu registro; não usar pipeline que substitua o exit code por `tee`. Para r02–r06, substituir projeto/porta/evidência/Chat conforme tabela, usar `R5_BUILD=0` e acrescentar `R5_IMAGE_EVIDENCE=docs/evidencias/carga/comparacao/r01`. Manter os outros parâmetros e tag. O runner compara `manifest.hashes` e `images.txt` com o build original; o executor também confere a igualdade das seis evidências. Registrar versões, máquina/VM, limites, outras cargas locais observadas, prazos, parâmetros e seed junto ao manifest/result, sem inferir parâmetros ausentes. Não iniciar jobs concorrentes do experimento.

Antes de cada próxima rodada, ler status, resultado/erros, distribuição, completude dos artefatos, teardown e preservação de volumes. Confirmar stack `scd` intacta via snapshots sanitizados do runner; não a parar, restaurar, escalar ou reconfigurar. O runner só encerra recursos do próprio projeto, sem `down -v`, prune ou reset. Comparar snapshots e reportar mudanças externas sem corrigi-las. Conservar evidências e recursos necessários à recuperação quando teardown falhar; resolver esse impedimento antes de seguir.

Falha não autoriza mudar metas ou forçar exit 0. Conservar resultados parciais, log, manifest e causa; decidir explicitamente se o ambiente permite continuar. Se fonte/config/lockfile mudar, registrar arquivos/hash, motivo, imagens afetadas e quais rodadas perderam comparabilidade. Parar a série e levar ao principal a decisão de repetir as afetadas ou iniciar série homogênea com novo build; não desligar a verificação de hashes, reconstruir silenciosamente entre condições ou descartar tentativas. Se o primeiro build falhar, registrar tentativa separada e corrigir a condição antes de fixar uma nova referência; somente a primeira rodada da série comparável constrói imagens.

## Evidências e síntese obrigatórias

Preservar por tentativa os artefatos existentes: `manifest.json`, `images.txt`, `result.json` e eventual parcial, `resources.txt`, `resources-summary.json`, logs disponíveis, snapshots `scd-before/after`, restarts antes/depois, teardown, containers/redes restantes e volumes retidos. Registrar arquivo ausente e motivo, inclusive falha precoce. Não anexar segredos, tokens, senhas, conteúdo de mensagens, `.env`, inspect/config completos ou stdout HTTP bruto. Manter o detalhamento sintético de tentativas/eventos suficiente à auditoria; não substituir brutos por tabelas.

O executor completa aqui uma linha por **todas as seis rodadas** e por qualquer tentativa extra, com links locais para evidências, comando/exit code, parâmetros e classificação (válida, falha ou inconclusiva). Apresentar tabelas separadas quando necessário para preservar legibilidade:

- Login: 100 tentativas, sucessos/erros/status, duração de cada tentativa e p50/p95/p99 com `n`; distribuição exclusiva dos logins por Auth, ambas atendendo. Não misturar cadastro, sondas ou criação de grupo nessa distribuição.
- Mensagens: planejadas/emitidas; ack no prazo, erro por código, timeout e ack tardio; persistidas, confirmadas ausentes do histórico, duplicações e divergências de identidade/posição/conteúdo. Histórico completo auditado após congelar push, com 20 grupos/120 mensagens e posições por grupo conferidos.
- Fan-out: terceiros e ecos separados, esperados/únicos observados, ausentes, duplicatas/eventos brutos, indevidos/desconhecidos/inconsistentes; dentro de 5 s, tardios até drenagem e recuperáveis por histórico. Explicitar pares esperados de todas as mensagens e dos persistidos. Recuperação HTTP não recebe crédito push.
- Latência: login, ack, entrega a terceiros e eco, p50/p95/p99 em ms, `n` e ausências/timeouts, com tardios separados. Vazões oferecida/ack/push dentro dos 120 s e totais finais após drenagem separados.
- Simultaneidade: barreira, 100 clientes contínuos, desconexões, intervalos incompletos e erros de amostra; distribuição diagnóstica `current/accepted` por Chat antes/durante/depois. Chat=1 tem 100 na única ativa e segunda inativa; Chat=2 tem sockets reais nas duas, soma 100. Header HTTP não prova distribuição de sockets.
- Recursos: amostras e cobertura real da coleta prevista de 1 s, baseline/janela/drenagem distinguidos, CPU/memória média/máxima por serviço ativo e total de amostras completas, restarts e amostras faltantes. CPU Docker pode exceder 100%; memória container não é memória total do host. Gerador: CPU por deltas de `cpuUsage`/tempo, RSS, atraso de disparo p50/p95/p99/máximo, event loop e in-flight; registrar lacunas e possível saturação sem atribuí-la ao servidor.

Não agregar falhas como zeros nem ocultar tentativas inválidas na comparação. Para cada topologia, apresentar os três valores por rodada e **mediana e faixa [mínimo, máximo]** dos indicadores, sobretudo p95 de login/ack/entrega/eco, vazões, erros e recursos. Mediana de três = valor central ordenado; faixa é descritiva, não intervalo de confiança. Percentil por rodada: nearest-rank `ordenado[ceil(p*n)-1]`; vazio = `null`. A mediana/faixa dos p95 descreve variação entre rodadas e **não é p95 global**. Não calcular média simples de p95 e chamá-la global. Se houver percentil agrupado, recalcular a partir de todas as amostras elegíveis e explicitar condicionamento, denominadores e rodadas incluídas.

Metas congeladas I1: 100 conexões contínuas, 2.400 emissões, zero erros/timeouts, todos os pares no fechamento, nenhuma entrega indevida, duplicação persistida, divergência ou confirmação ausente do histórico; alvos exploratórios p95 login ≤10 s, ack/entrega ≤1 s e prazo push de 5 s. Resultado sem ganho é medição válida; falha ou gerador saturado precisa de classificação explícita. Duas Chat aumentam orçamento agregado de processos na mesma máquina; não demonstram escala entre servidores ou alta disponibilidade de infraestrutura.

## Passagem à revisão e I3

Aplicar o gatilho **já congelado na I1**, sem alterá-lo após medir: se ambas configurações atenderem metas e a diferença das medianas dos p95 de ack e entrega for menor que 10%, ou as faixas entre rodadas se sobrepuserem, o resultado é pouco discriminante. Explicitar os dois indicadores e cálculo relativo usado, com denominador declarado e tratamento de zero; não inventar precisão estatística. Se mínimo falhar, investigar antes de intensificar. Registrar avaliação e encaminhar I3 ao principal; o par adicional de 1 s permanece uma subetapa própria, não entra nas seis rodadas nem é executado por este planejamento.

Ao terminar, executor encerra comandos e edições e entrega resumo com links, status/exit codes, limitações e decisão pendente de I3. Só então o revisor audita independentemente arquivos brutos, recalcula percentis/contagens por tentativa e pares terceiros/eco, confronta resultados com manifests/hashes/imagens e revisa distribuição/recursos/teardown. Não exigir repetição integral das seis se o instrumento já aprovado e logs auditáveis sustentarem a conclusão; divergência concreta deve citar arquivo/campo e menor verificação necessária. Achados e diferenças ficam na devolução própria do revisor; o principal integra. Comunicação executor–revisor pode ocorrer após o principal criar o par I2.

## Evidência deste planejamento

Lidos AGENTS, arquitetura, progresso, contratos, roadmap/fase 5, R5/I1 e `scripts/r5*.mjs`/`run-load-test.sh`, além dos parâmetros npm/README. Conferidos branch, HEAD e estado do Git. Somente este documento foi criado; nenhuma operação Docker, build, teste ou carga foi executada. Na data do planejamento, resultados I2 e revisão independente ainda estavam pendentes. Comandos e edições do planejamento encerrados após conferência textual e de whitespace.

## Resultados da série I2

Série realizada em 29/11/2026 UTC, sem tentativas extras. Seis rodadas válidas pelos critérios de integridade e metas exploratórias, ressalvada a cobertura parcial do baseline de recursos. Todos os comandos literais, horários UTC e códigos de saída estão nos arquivos `rNN.command.txt`, `rNN.start.txt`, `rNN.end.txt`, `rNN.exit-code.txt` e `rNN.run.txt`; os logs do runner foram também copiados para `.txt` preserváveis. Os resultados completos e amostras permanecem nos diretórios vinculados abaixo.

| Rodada | Chat/Auth | Projeto / porta | Exit | Janela UTC | Evidência |
|---|---|---|---:|---|---|
| 01 | 1/2 | scdr5i2r01 / 19151 | 0 | 2026-11-29T02:24:39.110Z–2026-11-29T02:26:39.110Z | [r01](evidencias/carga/comparacao/r01/result.json) |
| 02 | 2/2 | scdr5i2r02 / 19152 | 0 | 2026-11-29T02:28:00.254Z–2026-11-29T02:30:00.254Z | [r02](evidencias/carga/comparacao/r02/result.json) |
| 03 | 1/2 | scdr5i2r03 / 19153 | 0 | 2026-11-29T02:31:20.443Z–2026-11-29T02:33:20.443Z | [r03](evidencias/carga/comparacao/r03/result.json) |
| 04 | 2/2 | scdr5i2r04 / 19154 | 0 | 2026-11-29T02:34:42.411Z–2026-11-29T02:36:42.411Z | [r04](evidencias/carga/comparacao/r04/result.json) |
| 05 | 1/2 | scdr5i2r05 / 19155 | 0 | 2026-11-29T02:38:02.400Z–2026-11-29T02:40:02.400Z | [r05](evidencias/carga/comparacao/r05/result.json) |
| 06 | 2/2 | scdr5i2r06 / 19156 | 0 | 2026-11-29T02:41:22.288Z–2026-11-29T02:43:22.288Z | [r06](evidencias/carga/comparacao/r06/result.json) |

Em todas: 100 logins simultaneamente iniciados, status 200, Auth 50/50; duração individual e status em `loginAttempts`. 20 grupos de cinco, 24 ondas de 100, 5 s entre ondas, 120 s e drenagem 15 s; seed `5235493200000001`, ASCII 128, controle negativo desligado. Build somente na primeira; hashes de manifest e IDs das três imagens iguais nas seis. HEAD `6a496faece6e4c457b1cca6e0d295f93a8f0841a`, árvore com alterações preexistentes, identificadas nos manifests. Node v22.19.0, npm 10.9.3, Docker 29.6.1, Compose 5.3.1; host Darwin arm64, 10 CPUs e 16 GiB; VM Docker 10 CPUs e 4.108.357.632 bytes. Não há quotas CPU/memória declaradas no Compose/override; VM é limite compartilhado. Os snapshots da stack `scd` não mudaram durante nenhuma rodada; outras cargas do host não foram quantificadas. Prazos completos constam nos manifests.

Em cada rodada: 2.400 planejadas, emitidas, confirmadas no prazo e persistidas; zero erro por código, timeout, confirmação tardia ou confirmação ausente no histórico. Auditoria após congelamento de push encontrou 20 grupos com 120 mensagens e posições conferidas; nenhum histórico duplicado ou divergência registrada. Dos 12.000 pares esperados tanto de todas as mensagens quanto das persistidas, 9.600 terceiros e 2.400 ecos foram observados únicos, todos dentro de 5 s: zero ausentes, tardios, recuperáveis por histórico, duplicatas, desconhecidos, indevidos ou inconsistentes. Eventos brutos: 12.000 por rodada. HTTP não recebeu crédito de push. Todos os 2.400 envios e acks e 12.000 pares push ocorreram na janela: 20 envios/s, 20 acks/s e 100 pares/s; totais finais iguais após drenagem.

Barreira atingida com 100 clientes; 135 amostras de diagnóstico por rodada com soma 100, nenhuma desconexão ou erro registrado. Nas rodadas de uma Chat, `current/accepted` foi 100/100 na ativa e a segunda estava inativa; nas de duas, 50/50 em cada, em todas as amostras. Auth 50/50 refere-se apenas a logins, não sondas. Restarts antes/depois: zero; nenhum container ou rede remanescente; seis volumes PostgreSQL próprios preservados.

### Latências por rodada

Valores em ms, p50 / p95 / p99. Recalculados por nearest-rank a partir de `loginAttempts` e `attempts.events`/`ackMs`; n = 100 login, 2.400 ack, 9.600 terceiros e 2.400 ecos. Não há amostras tardias ou ausentes.

| Rodada | Login | Ack | Terceiros | Eco |
|---|---|---|---|---|
| 01 | 267.39 / 274.67 / 276.34 | 42.21 / 62.25 / 80.16 | 42.21 / 62.28 / 80.22 | 42.18 / 62.24 / 80.14 |
| 02 | 272.66 / 280.41 / 281.18 | 37.57 / 55.75 / 67.49 | 37.95 / 55.93 / 67.51 | 37.57 / 55.74 / 67.48 |
| 03 | 270.76 / 278.19 / 279.62 | 43.65 / 64.46 / 84.17 | 43.65 / 64.49 / 84.18 | 43.65 / 64.45 / 84.17 |
| 04 | 261.55 / 269.27 / 269.80 | 37.34 / 62.92 / 73.54 | 37.74 / 63.28 / 73.57 | 37.33 / 62.48 / 73.43 |
| 05 | 308.10 / 311.02 / 311.62 | 43.12 / 75.86 / 92.33 | 43.09 / 75.78 / 92.34 | 43.11 / 75.86 / 92.33 |
| 06 | 251.28 / 258.75 / 259.91 | 36.45 / 53.35 / 66.33 | 36.81 / 53.64 / 66.76 | 36.38 / 53.35 / 66.16 |

Mediana e faixa abaixo descrevem três p95 por configuração, não um p95 global. Vazão e erros têm mediana e faixa constantes: 20 [20,20] envios/s, 20 [20,20] ack/s, 100 [100,100] pares/s e 0 [0,0] erros/timeouts.

| Indicador p95 (ms) | Chat 1: mediana [mín, máx] | Chat 2: mediana [mín, máx] |
|---|---|---|
| Login | 278.19 [274.67, 311.02] | 269.27 [258.75, 280.41] |
| Ack | 64.46 [62.25, 75.86] | 55.75 [53.35, 62.92] |
| Entrega | 64.49 [62.28, 75.78] | 55.93 [53.64, 63.28] |
| Eco | 64.45 [62.24, 75.86] | 55.74 [53.35, 62.48] |

### Recursos e gerador

Coleta Docker com timestamps reais, não intervalo exato de 1 s. Nas seis, primeiro registro ocorreu 8,40–8,50 s antes de t0: faltam aproximadamente 1,5–1,6 s dos 10 s de baseline; drenagem tem registros até aproximadamente 15 s após janela. Na janela houve 240 amostras por serviço ativo, 120 ou 121 segundos completos agregados e zero segundos incompletos no agrupamento; baseline contém 119–136 registros e período após fim da janela 210–248 (até 14,996–15,099 s), conforme número de serviços. Erros de parsing: zero. Esses totais não comprovam amostragem uniforme; `resources.txt` conserva timestamps. CPU Docker pode superar 100%; memória é de containers, não do host.

| Rodada | Total janela CPU média / máx (%) | Memória média / máx (MiB) | Segundos completos | Gerador CPU média / máx (%) | RSS máx MiB | Atraso p50 / p95 / p99 / máx ms | Event loop p95 / máx ms |
|---|---|---|---:|---|---:|---|---|
| 01 | 7.82 / 36.32 | 239.04 / 257.20 | 121 | 1.51 / 6.03 | 108.98 | 3.15 / 7.42 / 16.14 / 18.79 | 21.09 / 28.43 |
| 02 | 9.32 / 47.65 | 322.57 / 345.30 | 120 | 1.65 / 6.30 | 108.19 | 3.79 / 6.87 / 7.66 / 8.34 | 22.09 / 31.34 |
| 03 | 7.54 / 39.56 | 246.33 / 259.06 | 120 | 1.45 / 6.63 | 106.64 | 3.41 / 7.20 / 9.52 / 12.14 | 22.09 / 30.72 |
| 04 | 9.80 / 49.10 | 316.69 / 349.09 | 120 | 1.55 / 5.35 | 100.58 | 2.79 / 6.20 / 7.34 / 8.41 | 22.05 / 29.38 |
| 05 | 7.75 / 39.31 | 247.25 / 260.27 | 120 | 1.49 / 6.08 | 105.34 | 3.29 / 6.46 / 7.46 / 7.96 | 21.09 / 83.76 |
| 06 | 9.48 / 46.22 | 325.87 / 339.72 | 120 | 1.64 / 6.61 | 123.00 | 3.58 / 6.61 / 7.28 / 7.67 | 21.09 / 29.75 |

CPU do gerador deriva de deltas cumulativos de `cpuUsage` divididos por tempo decorrido; média simples dos intervalos. Máximo em voo 100 e no fechamento 0 em todas. Os atrasos e CPU observados não indicam saturação evidente do gerador, sem demonstrar capacidade em outra carga.

CPU e memória por serviço na janela: média / máximo; CPU em %, memória em MiB (240 amostras por serviço).

| Rodada | Serviço | CPU | Memória |
|---|---|---|---|
| 01 | auth-1-1 | 0.57 / 5.26 | 23.85 / 28.89 |
| 01 | auth-2-1 | 0.56 / 5.30 | 23.25 / 28.92 |
| 01 | chat-1-1 | 2.29 / 19.11 | 80.17 / 88.08 |
| 01 | postgres-1 | 2.16 / 10.12 | 49.94 / 52.96 |
| 01 | redis-1 | 0.93 / 2.21 | 9.45 / 10.86 |
| 01 | traefik-1 | 0.99 / 6.33 | 43.95 / 46.71 |
| 01 | web-1 | 0.09 / 1.09 | 8.56 / 8.57 |
| 02 | auth-1-1 | 0.49 / 5.28 | 23.67 / 24.46 |
| 02 | auth-2-1 | 0.51 / 5.26 | 23.99 / 24.77 |
| 02 | chat-1-1 | 1.90 / 13.08 | 72.28 / 75.36 |
| 02 | chat-2-1 | 1.91 / 13.45 | 66.45 / 69.70 |
| 02 | postgres-1 | 2.58 / 13.52 | 69.93 / 73.35 |
| 02 | redis-1 | 0.92 / 2.01 | 9.44 / 9.87 |
| 02 | traefik-1 | 0.96 / 6.72 | 48.51 / 60.30 |
| 02 | web-1 | 0.10 / 1.24 | 8.64 / 8.69 |
| 03 | auth-1-1 | 0.58 / 5.33 | 23.74 / 28.51 |
| 03 | auth-2-1 | 0.58 / 5.31 | 23.66 / 24.89 |
| 03 | chat-1-1 | 2.32 / 21.81 | 79.60 / 87.87 |
| 03 | postgres-1 | 2.09 / 9.21 | 49.79 / 51.96 |
| 03 | redis-1 | 0.83 / 1.97 | 9.46 / 10.59 |
| 03 | traefik-1 | 1.01 / 8.01 | 51.80 / 54.15 |
| 03 | web-1 | 0.09 / 1.06 | 8.60 / 8.65 |
| 04 | auth-1-1 | 0.57 / 6.84 | 20.55 / 28.01 |
| 04 | auth-2-1 | 0.56 / 6.53 | 23.05 / 31.13 |
| 04 | chat-1-1 | 1.95 / 13.08 | 69.98 / 79.38 |
| 04 | chat-2-1 | 1.98 / 13.36 | 68.27 / 77.38 |
| 04 | postgres-1 | 2.69 / 14.02 | 69.95 / 72.60 |
| 04 | redis-1 | 0.88 / 1.96 | 9.43 / 9.86 |
| 04 | traefik-1 | 1.02 / 7.77 | 47.22 / 51.20 |
| 04 | web-1 | 0.11 / 1.26 | 8.57 / 9.56 |
| 05 | auth-1-1 | 0.59 / 5.77 | 23.91 / 28.10 |
| 05 | auth-2-1 | 0.56 / 5.77 | 22.86 / 26.90 |
| 05 | chat-1-1 | 2.35 / 20.78 | 78.37 / 86.35 |
| 05 | postgres-1 | 2.21 / 10.12 | 49.87 / 52.24 |
| 05 | redis-1 | 0.96 / 2.00 | 9.46 / 10.35 |
| 05 | traefik-1 | 1.06 / 8.54 | 54.39 / 56.64 |
| 05 | web-1 | 0.10 / 1.02 | 8.65 / 8.73 |
| 06 | auth-1-1 | 0.57 / 5.62 | 23.76 / 24.54 |
| 06 | auth-2-1 | 0.57 / 5.64 | 23.89 / 24.70 |
| 06 | chat-1-1 | 1.89 / 12.69 | 67.93 / 71.14 |
| 06 | chat-2-1 | 1.90 / 12.55 | 67.56 / 70.39 |
| 06 | postgres-1 | 2.55 / 13.39 | 69.80 / 72.12 |
| 06 | redis-1 | 0.99 / 1.95 | 9.46 / 9.86 |
| 06 | traefik-1 | 0.99 / 7.15 | 55.29 / 60.23 |
| 06 | web-1 | 0.10 / 1.17 | 8.61 / 8.80 |

| Total janela por topologia | CPU média: mediana [mín, máx] % | Memória média: mediana [mín, máx] MiB |
|---|---|---|
| Chat 1 | 7.75 [7.54, 7.82] | 246.33 [239.04, 247.25] |
| Chat 2 | 9.48 [9.32, 9.80] | 322.57 [316.69, 325.87] |

### Gatilho I3

As metas mínimas foram atendidas. Usando a mediana de uma Chat como denominador, diferença relativa de ack = (64.46 − 55.75) / 64.46 = 13.5%; entrega = (64.49 − 55.93) / 64.49 = 13.3%. Denominadores são positivos; se zero, a razão não seria definida. Embora ambas diferenças superem 10%, as faixas de ack e entrega se sobrepõem. Pelo gatilho congelado, o resultado foi **pouco discriminante**. Naquela síntese, I3 ainda não havia sido executada; o par foi depois concluído e consta nos [resultados finais](evidencias/carga/intensidade/RESULTADOS.md). Duas Chat têm orçamento agregado maior na mesma VM e este teste não comprova escala entre máquinas nem disponibilidade da infraestrutura.

## Revisão independente I2

**Aprovada, sem achado bloqueador.** [Auditoria independente](evidencias/carga/comparacao/REVISAO.md): recálculo direto das seis rodadas, contagens/percentis, 104 hashes, IDs de imagens, agenda/janelas, distribuição, recursos e teardown conferidos. Correção documental: registros após janela são 210–248, não 210–240. A lacuna inicial de baseline está aceita e documentada; CPU/RSS do gerador incluem drenagem. O gatilho I3 foi confirmado pela sobreposição das faixas de ack e entrega, sem conclusão estatística ou prova de escala entre máquinas. Nenhuma carga foi repetida nem Docker operado nesta revisão; comandos e edições encerrados. Principal integra o estado documental e coordena I3.
