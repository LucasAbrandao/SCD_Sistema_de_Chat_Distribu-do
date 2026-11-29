# R5 I3 — auditoria final independente

**Aprovada, sem achado bloqueador**, em 29/11/2026 (America/Sao_Paulo), após confirmação expressa do executor de encerramento de comandos, edições e teardowns. A revisão intermediária já havia aprovado a instrumentação corrigida com 78 testes e três integrações independentes. Nesta revisão final não houve Docker, nova carga, testes de produção ou alteração de fonte; houve recálculo dos brutos e revisão documental. Resultado sem divergência não motivou repetição de carga.

## Recálculos e integridade

Python 3 leu diretamente os oito `result.json`, manifests, recursos e registros texto, sem importar o contabilizador, percentis ou resumidor do instrumento. [Saída numérica](auditoria-final.txt) e [exit code 0](auditoria-final.exit-code.txt). As seis mínimas continuam também cobertas pela [revisão I2](../comparacao/REVISAO.md).

Conferidos produto completo onda × usuário, identidades sintéticas distintas, grupo correspondente ao usuário, 24 ou 120 ondas de 100, cinco destinatários únicos corretos por mensagem, flags de persistência, confirmação, timeout/tardio e contadores de integridade. Totais das oito rodadas: **38.400 mensagens persistidas, 153.600 entregas a terceiros e 38.400 ecos, somando 192.000 pares**. Zero ausências, duplicatas, indevidos, desconhecidos, divergências, erros de aplicação, timeouts, acks tardios ou desconexões nos registros. Push congelado conserva persistência em zero; auditoria posterior acrescenta persistência sem acrescentar crédito de entrega.

Cada intensa contém 12.000 emitidas/confirmadas/persistidas, 48.000 terceiros e 12.000 ecos. As 120 ondas encerradas registram 100 emitidas e zero falhas cada, sem aborto. Emissões, confirmações e todos os eventos ocorreram dentro da janela de 120 s: 100 mensagens/s, 100 acks/s e 500 pares/s. Drenagem não aumenta esses totais. Audit completo, in-flight máximo 100 e final zero.

Nearest-rank p50/p95/p99, incluindo login externo `finished-started`, recalculado e confrontado com todas as linhas da tabela de latência em RESULTADOS. Ack/terceiros/eco coincidem com os resumos internos; login externo tem o overhead já declarado. p95 intensos:

| Chat / Auth | Ack ms | Terceiros ms | Eco ms |
|---|---:|---:|---:|
| 1 / 2 | 61,914375 | 61,902250 | 61,893209 |
| 2 / 2 | 53,882875 | 53,891208 | 53,877666 |

As medianas/faixas I2 e o ramo do gatilho por sobreposição de ack e entrega permanecem sustentados pelos seis resultados. Nenhuma meta ou fórmula foi escolhida após o par. Um par intenso permite relatar os valores observados; não comprova ganho estatístico, capacidade máxima ou escala entre hosts.

## Ambiente, agenda e distribuição

Par homogêneo: mesmos **107 hashes** fonte/configuração/testes/instrumentação e mesmos três IDs de imagem, com hashes atuais conferidos byte a byte. As **62 fontes de produção/configuração/lock** comuns a I2 e I3 não mudaram. Os IDs de imagem foram reconstruídos e diferem de I2, conforme documentado; a comparação homogênea é interna a cada perfil. Os mínimos conservam seus manifests históricos, sem regravação ou repetição.

Parâmetros, seed, Auth=2 e Chat=1/2, 100 usuários/20 grupos, 120 ondas de 1 s, janela de 120 s e drenagem de 15 s conferidos. Comandos usam build somente r01 e referência r01 em r02; execução r01 terminou 03:09:32Z, r02 iniciou 03:09:38Z, sem sobreposição. Agenda por tentativa recalculada em relação a `t0+wave*1000`; atraso máximo 17,300916 ms e 6,853583 ms, sem onda perdida.

Cem logins status 200 por intensa, um por usuário, todos os inícios anteriores ao primeiro término e distribuição Auth 50/50. Diagnósticos desde a barreira até a drenagem somam sempre 100, `current=accepted=100` na única Chat e `50/50` nas duas, com 135 amostras por rodada. Segunda Chat inativa na primeira condição consta nos snapshots de estado. Nenhuma desconexão no listener contínuo. A continuidade é apoiada por listener e amostras; amostragem sozinha não provaria ausência de lacunas entre observações.

## Recursos e preservação

Reparseados registros de recursos das oito rodadas, unidades convertidas para bytes e resumos global/janela recalculados. Conferidos explicitamente **sete serviços ativos esperados na intensa r01 e oito em r02**: duas Auth, uma/duas Chat, PostgreSQL, Redis, Traefik e web. Assim, serviço omitido não desaparece silenciosamente do denominador de completude. Todos têm 240 registros na janela e todos os valores por serviço em RESULTADOS conferem.

| Intensa | CPU total média / máximo % | Memória total média / máximo MiB | Buckets completos / incompletos |
|---|---|---|---|
| r01 | 21,453471 / 37,75 | 245,499769 / 263,406 | 121 / 0 |
| r02 | 25,842750 / 50,95 | 334,075617 / 356,517 | 120 / 0 |

Totais seguem a regra publicada: primeira observação de cada serviço por segundo UTC, somente buckets com todos os serviços. São amostras discretas, não médias ponderadas nem medições simultâneas exatas. Os 121 buckets de r01 resultam de segundos parciais nas bordas de uma janela de 120 s; não são 121 s de carga. Docker CPU pode exceder 100% e memória container não é memória total do host.

Baseline efetivamente coberto: 8,473/8,520 s dos 10 s planejados; 119/144 registros anteriores e 217/240 posteriores, com último registro 15,026/14,980 s após fim. Esses limites publicados conferem. CPU do gerador recalculada por deltas: média/máximo 4,326297/13,116271% e 4,159367/9,149685%; RSS máximo 143,140625/134,0625 MiB. Há 134 amostras por intensa, incluindo parte da drenagem. Event loop é resumo do instrumento, sem histograma bruto para recalcular seu p95. Nada disso prova ausência de saturação de toda a máquina ou identifica causalmente um gargalo.

Exit codes zero, snapshots `scd-before/after` idênticos, restarts zero, logs de teardown encerrados, listas próprias de containers/redes remanescentes vazias e um volume PostgreSQL preservado por rodada. Cópias `.txt` coincidem byte a byte com todos os `.log` presentes nas oito pastas. Esta auditoria se refere aos registros preservados; não consulta o estado Docker atual nem realiza segunda leitura PostgreSQL. Identidades, payloads e posições originais não são exportados: sua verificação depende do instrumento aprovado, enquanto a revisão recalcula os dados sintéticos disponíveis.

## Documentos e encerramento

Corrigidas duas frases antigas no README que ainda tratavam carga/I2 como futuras; atualizados estados atuais de I3, PROGRESSO, ARQUITETURA e RESULTADOS para refletir este aceite. Notas históricas de I1/I2 e da primeira validação intermediária foram identificadas como históricas e ligadas às resoluções posteriores. Os arquivos reservados `docs/TESTE_DE_CARGA.md`, `docs/EXECUCAO.md` e `roadmap.md` permanecem sob integração exclusiva do principal. Links locais e whitespace dos documentos alterados conferidos.

R5 pode ser encerrada tecnicamente: instrumento revisado, seis mínimas íntegras, gatilho resolvido, par intenso auditado e observações/limites documentados. Relatório e apresentação/R6 continuam pendentes; interpretação acadêmica de alta disponibilidade depende da professora. Uma VM compartilha infraestrutura e duas Chat aumentam o orçamento agregado de processos.

**Todos os comandos, recálculos, edições e verificações desta auditoria final estão encerrados.** Nenhuma carga, coletor ou teardown foi iniciado pelo revisor nesta etapa final. Integrações anteriores da revisão intermediária já tinham terminado com recursos próprios encerrados e volumes preservados. Principal informado para integrar o fechamento de R5.
