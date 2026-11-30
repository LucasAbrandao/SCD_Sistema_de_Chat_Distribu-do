# R5 I2 — revisão independente

**Aprovada, sem achado bloqueador.** Revisão em 28/11/2026 (America/Sao_Paulo), após confirmação do executor e do principal de que comandos, edições e teardowns estavam encerrados. Seis rodadas mínimas auditáveis, ordem Chat `1,2,1,2,1,2` com Auth=2. I3 é acionada pelo gatilho congelado; sua execução não integra este aceite.

## Verificação efetivamente executada

Dois recálculos independentes com Python 3 via heredoc, na raiz do repositório, terminaram com **exit 0**. Leram os JSON e registros texto diretamente, sem importar `Accounting`, `percentiles` ou o resumidor de recursos do instrumento. Incluíram assertivas sobre contagens, nearest-rank, sequência temporal, parâmetros, diagnósticos, hashes SHA-256 atuais, imagens, recursos, links e teardown. `git diff --check` passou; documentos novos também conferidos por `git diff --no-index --check`. Não executei Docker, testes de integração, nova carga, build ou alterações no instrumento. As verificações locais e integrações pequenas já aprovadas na [revisão I1](../instrumento/REVISAO.md) não foram repetidas.

Por rodada, conferi 2.400 identidades sintéticas de tentativa/mensagem distintas; produto completo 24 ondas × 100 usuários; 120 tentativas por grupo e 24 por usuário. Todas emitidas, ack sem timeout/erro/tardio e marcadas persistidas pela auditoria HTTP; cada tentativa tem exatamente cinco destinatários distintos, correspondentes aos cinco usuários do grupo. Recalculei 9.600 terceiros e 2.400 ecos, todos dentro de 5 s; 12.000 pares únicos/eventos brutos, zero ausências, duplicatas ou indevidos nos contadores. Os resumos push anteriores ao histórico mantêm persistência em zero; o resumo auditado chega a 2.400 persistidas/12.000 pares persistidos sem aumentar push. Nenhuma confirmação ausente do histórico.

Todas as emissões, acks e eventos terminaram dentro de `t0+120000 ms`: 20 envios/s, 20 acks/s e 100 pares/s, sem dividir resultados posteriores pela duração da janela. Conferi 100 logins status 200, uma tentativa por usuário, duas Auth com 50 respostas cada; todos os inícios de login antecedem o primeiro término. A dispersão dos inícios foi 2,55–6,86 ms, compatível com disparo concorrente no mesmo processo.

## Percentis e comparação

Nearest-rank independente: ordenar amostras e selecionar `ceil(p*n)-1`, sem média de percentis. Ack n=2.400; terceiros n=9.600; eco n=2.400; login n=100. p50/p95/p99 de ack/entrega/eco coincidem numericamente com os resumos. Login foi recalculado por `finished-started` dos registros; os percentis diferem até aproximadamente 0,0033 ms do resumo `request.elapsed`, pois o escopo externo inclui overhead do wrapper. A tabela publicada usa esse recálculo externo, sem consequência para metas ou comparação.

| Rodada | p95 login ms (externo) | p95 ack ms | p95 terceiros ms | p95 eco ms |
|---|---:|---:|---:|---:|
| [r01](r01/result.json) | 274,669334 | 62,247625 | 62,279000 | 62,237667 |
| [r02](r02/result.json) | 280,412042 | 55,747208 | 55,931125 | 55,744208 |
| [r03](r03/result.json) | 278,194833 | 64,460083 | 64,490208 | 64,453917 |
| [r04](r04/result.json) | 269,268792 | 62,916708 | 63,282542 | 62,482375 |
| [r05](r05/result.json) | 311,016584 | 75,864083 | 75,782500 | 75,860125 |
| [r06](r06/result.json) | 258,747416 | 53,351500 | 53,636417 | 53,346250 |

As medianas e faixas de três p95 por topologia publicadas na [síntese](../../../COMPARACAO_DE_REPLICAS.md#latências-por-rodada) conferem. Ack: mediana 64,460083 → 55,747208 ms, diferença relativa 13,5167% usando Chat=1 como denominador; entrega: 64,490208 → 55,931125 ms, 13,2719%. Denominadores positivos. As interseções das faixas são **[62,247625; 62,916708] ms em ack** e **[62,279000; 63,282542] ms em entrega**. Ambas topologias atendem metas exploratórias; a sobreposição aciona I3 mesmo com diferenças relativas superiores a 10%. Não é prova estatística nem p95 global.

## Agenda, simultaneidade e ambiente

Manifests e comandos identificam seis projetos/portas inéditos na série, seed constante `5235493200000001`, controle negativo desligado e parâmetros 20 grupos/100 usuários/24 ondas/5 s/120 s/15 s. Janelas UTC têm exatamente 120 s e a seguinte rodada só começa após o encerramento anterior. Build somente r01; demais comandos usam `R5_BUILD=0` com referência r01. Os **104 hashes** fonte/config/lockfile são idênticos nas seis e coincidem com os arquivos atuais nesta revisão; HEAD, versões, host/VM e prazos também coincidem. Os três IDs de imagens em `images.txt` são iguais em todas. Não há alteração de fonte a exigir repetição das rodadas.

Recalculei atraso de disparo por `attempt.sent - (t0 + wave*5000)`; p50/p95/p99/máximo da tabela conferem a duas casas. O resumo interno toma timestamp imediatamente antes de `account.emit`, por isso pequenas diferenças de microssegundos não indicam erro de agenda. Máximo observado 18,786333 ms, nenhuma onda perdida/comprimida; máximo em voo 100 e fechamento zero.

Cada rodada tem 135 amostras diagnósticas, desde a barreira até aproximadamente 14,09–14,19 s após o fim da janela. Soma sempre 100, com `current=accepted=100` na Chat única e `50/50` nas duas ativas. Maior lacuna entre diagnósticos: aproximadamente 1,013 s. Restarts/log de seleção comprovam segunda Chat inativa nas rodadas ímpares. Não há desconexão registrada pelo listener contínuo. Amostras discretas, isoladamente, não provariam continuidade; o aceite considera também esses listeners e a instrumentação aprovada.

## Recursos e preservação

Reparsei todos os registros `resources.txt`, converti unidades para bytes e recalculei médias/máximos por serviço, na janela e no global. Reproduzi explicitamente a regra publicada de totais: primeiro valor de cada serviço por segundo UTC, somando apenas buckets com todos os serviços. Todos os resumos coincidem (tolerância numérica 1e-7); todas as linhas publicadas por serviço conferem a duas casas.

| Rodada | CPU total média / máximo % | Memória total média / máximo MiB | Baseline coberto s | Registros após fim da janela |
|---|---|---|---:|---:|
| r01 | 7,824959 / 36,32 | 239,038570 / 257,204 | 8,502 | 210 |
| r02 | 9,315750 / 47,65 | 322,572267 / 345,304 | 8,464 | 248 |
| r03 | 7,542417 / 39,56 | 246,329383 / 259,064 | 8,490 | 217 |
| r04 | 9,800750 / 49,10 | 316,692600 / 349,091 | 8,453 | 248 |
| r05 | 7,749000 / 39,31 | 247,245392 / 260,271 | 8,459 | 217 |
| r06 | 9,478333 / 46,22 | 325,873858 / 339,718 | 8,400 | 248 |

240 registros por serviço ativo na janela; 121 buckets completos em r01 e 120 nos demais, zero incompletos segundo essa regra. Os 121 buckets não significam 121 s de carga: a janela de 120 s atravessa segundos UTC parciais nas duas bordas. Não são amostras simultâneas exatas, médias ponderadas pelo tempo, nem medição de toda a memória/CPU do host.

A lacuna inicial de 1,498–1,600 s dos 10 s nominais de baseline está declarada; coleta termina 14,996–15,099 s após janela, portanto os registros posteriores não são um recorte estritamente limitado a 15 s. Isso não invalida a janela principal e não justifica repetir as seis cargas. A faixa de registros posteriores estava escrita como 210–240 na síntese; **corrigida para 210–248** nesta revisão.

Gerador: 134 registros por rodada (119 dentro da janela), 133 deltas de CPU; médias/máximos recalculados e RSS máximo coincidem com a tabela. Esses números incluem parte da drenagem e não são estritamente só da janela. Event loop é resumo do instrumento, sem histograma bruto disponível para recalcular seu p95. Não há saturação evidente nesta carga, sem inferência de capacidade máxima.

Conferi snapshots `scd-before/after` idênticos em cada rodada; restarts zero nos snapshots antes/depois; logs de teardown encerrados, listas de containers/redes remanescentes vazias e exatamente um volume próprio PostgreSQL preservado por rodada. Os logs `.txt` disponíveis são cópias byte a byte dos `.log` originais presentes. Os seis exit codes são zero e os horários/logs/comandos são coerentes. Não consultei o estado Docker atual: esta conclusão é sobre os artefatos preservados.

## Limites e encaminhamento

Os brutos exportados usam identidades sintéticas e flags de auditoria, preservando contagens/tempos sem conteúdo ou credenciais. IDs originais, payloads e posições não são reexportados; a ausência de divergências nesses campos depende das verificações do instrumento aprovado, cujo hash foi conferido, não de uma segunda leitura independente do banco nesta revisão. Nenhuma afirmação de auditoria direta das linhas PostgreSQL é feita.

A abertura da síntese ainda conserva uma frase do planejamento (“Nenhum resultado de carga I2 é declarado”) e PROGRESSO mantém textos anteriores de I1 pendente; são pendências editoriais para o principal reconciliar, sem efeito nos resultados auditados. A avaliação de infraestrutura altamente disponível continua pendente da professora. A comparação usa a mesma VM e duas Chat aumentam o orçamento agregado; não comprova escala entre máquinas.

Aceite I2 concedido com esses limites. Antes de I3, seu executor deve garantir a política de aborto da intensidade já requerida na I1; este aceite não valida essa política. **Todos os comandos e edições desta revisão estão encerrados**, sem processo de carga/coletor iniciado pelo revisor. Principal responsável pela integração documental e condução da próxima subetapa.
