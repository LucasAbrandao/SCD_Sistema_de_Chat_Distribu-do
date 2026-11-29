# R5 — resultados das medições de carga

Dados registrados em 29/11/2026 UTC; [revisão final independente aprovada](REVISAO.md). Cada rodada usou 100 usuários, 20 grupos disjuntos de cinco, payload ASCII de 128 caracteres, seed `5235493200000001`, Auth=2 e janela de 120 s seguida de 15 s de drenagem. Não houve tentativas extras de medição nesta série. Os testes pequenos e controles estão separados em [validação intermediária](VALIDACAO_INTERMEDIARIA.md) e [revisão intermediária](REVISAO_INTERMEDIARIA.md).

## Integridade e vazão

| Perfil / rodada | Chat | Planejadas / emitidas / persistidas | Terceiros / ecos observados | Envios / ack / pares por s na janela | Exit |
|---|---:|---|---|---|---:|
| [i2 r01](../comparacao/r01/result.json) | 1 | 2400 / 2400 / 2400 | 9600 / 2400 | 20 / 20 / 100 | 0 |
| [i2 r02](../comparacao/r02/result.json) | 2 | 2400 / 2400 / 2400 | 9600 / 2400 | 20 / 20 / 100 | 0 |
| [i2 r03](../comparacao/r03/result.json) | 1 | 2400 / 2400 / 2400 | 9600 / 2400 | 20 / 20 / 100 | 0 |
| [i2 r04](../comparacao/r04/result.json) | 2 | 2400 / 2400 / 2400 | 9600 / 2400 | 20 / 20 / 100 | 0 |
| [i2 r05](../comparacao/r05/result.json) | 1 | 2400 / 2400 / 2400 | 9600 / 2400 | 20 / 20 / 100 | 0 |
| [i2 r06](../comparacao/r06/result.json) | 2 | 2400 / 2400 / 2400 | 9600 / 2400 | 20 / 20 / 100 | 0 |
| [i3 r01](r01/result.json) | 1 | 12000 / 12000 / 12000 | 48000 / 12000 | 100 / 100 / 500 | 0 |
| [i3 r02](r02/result.json) | 2 | 12000 / 12000 / 12000 | 48000 / 12000 | 100 / 100 / 500 | 0 |

Todas as oito rodadas tiveram confirmações iguais aos envios, zero erros de aplicação, timeouts, confirmações tardias, ausências, eventos tardios, duplicatas, destinatários indevidos, divergências, desconhecidos, posições divergentes ou confirmações ausentes do histórico. O histórico é auditoria HTTP; os registros exportados são sintéticos e suas flags de auditoria não constituem segunda leitura independente do banco. I2 teve 24 ondas a cada 5 s e 2.400 mensagens por rodada; I3 teve 120 ondas a cada 1 s e 12.000. Nas duas I3 todos os 60.000 pares e confirmações ocorreram dentro da janela; totais após drenagem são os mesmos.

## Latência

Em ms, p50 / p95 / p99, nearest-rank recalculado de tentativas e eventos. Login usa intervalo externo `finished-started` (difere em poucos microssegundos da medida interna). n por linha: login=100, ack=mensagens emitidas, terceiros=4×mensagens e eco=mensagens. Valores de falhas não entram nos percentis, mas seus denominadores permanecem acima.

| Rodada | Login | Ack | Terceiros | Eco |
|---|---|---|---|---|
| i2 r01 | 267.39 / 274.67 / 276.34 | 42.21 / 62.25 / 80.16 | 42.21 / 62.28 / 80.22 | 42.18 / 62.24 / 80.14 |
| i2 r02 | 272.66 / 280.41 / 281.18 | 37.57 / 55.75 / 67.49 | 37.95 / 55.93 / 67.51 | 37.57 / 55.74 / 67.48 |
| i2 r03 | 270.76 / 278.19 / 279.62 | 43.65 / 64.46 / 84.17 | 43.65 / 64.49 / 84.18 | 43.65 / 64.45 / 84.17 |
| i2 r04 | 261.55 / 269.27 / 269.80 | 37.34 / 62.92 / 73.54 | 37.74 / 63.28 / 73.57 | 37.33 / 62.48 / 73.43 |
| i2 r05 | 308.10 / 311.02 / 311.62 | 43.12 / 75.86 / 92.33 | 43.09 / 75.78 / 92.34 | 43.11 / 75.86 / 92.33 |
| i2 r06 | 251.28 / 258.75 / 259.91 | 36.45 / 53.35 / 66.33 | 36.81 / 53.64 / 66.76 | 36.38 / 53.35 / 66.16 |
| i3 r01 | 262.08 / 271.75 / 272.39 | 45.26 / 61.91 / 82.92 | 45.25 / 61.90 / 82.89 | 45.25 / 61.89 / 82.60 |
| i3 r02 | 257.85 / 273.39 / 274.28 | 41.80 / 53.88 / 58.10 | 42.02 / 53.89 / 58.28 | 41.79 / 53.88 / 58.08 |

Nas mínimas, as medianas [faixas] dos três p95 foram: ack Chat=1 **64,46 [62,25; 75,86] ms**, Chat=2 **55,75 [53,35; 62,92] ms**; entrega **64,49 [62,28; 75,78]** e **55,93 [53,64; 63,28] ms**. A diferença relativa das medianas foi 13,52% e 13,27%, respectivamente; ambas as faixas se sobrepõem. Esse ramo do gatilho congelado determinou o par intenso. [Cálculo e revisão I2](../comparacao/REVISAO.md). As medianas de p95 não são um percentil global.

Na intensidade, p95 de ack foi 61,91 → 53,88 ms e de terceiros 61,90 → 53,89 ms entre uma e duas Chat. É uma observação de um par na mesma máquina, sem prova estatística de ganho ou escala entre hosts; duas réplicas também têm maior orçamento agregado de processos.

## Ambiente e distribuição

HEAD `6a496faece6e4c457b1cca6e0d295f93a8f0841a` com alterações de trabalho; fontes de produção/configuração/lock comparadas a I2: 62 hashes, 0 divergências. Hashes completos do par são idênticos; IDs das três imagens são idênticos entre o par. As imagens foram reconstruídas para I3 e seus IDs diferem de I2; versões e IDs constam nos manifests e `images.txt`. A mudança do harness não altera as evidências mínimas.
Host: darwin arm64, 10 CPUs lógicas e 16.00 GiB; VM Docker: 10 CPUs e 3.83 GiB. Versões: Node v22.19.0, npm 10.9.3, Docker 29.6.1, Compose 5.3.1.

- [I3 r01](r01/result.json): janela 2026-11-29T03:07:14.633Z–2026-11-29T03:09:14.633Z; 135 amostras de diagnóstico, distribuição inicial 100; maior intervalo 1.06 s; desconexões 0; login por Auth 50/50.
- [I3 r02](r02/result.json): janela 2026-11-29T03:10:34.979Z–2026-11-29T03:12:34.979Z; 135 amostras de diagnóstico, distribuição inicial 50/50; maior intervalo 1.03 s; desconexões 0; login por Auth 50/50.

Cada condição preservou seu volume PostgreSQL, sem containers/redes próprios restantes; snapshots da stack `scd` anterior e posterior coincidem. Logs de execução, restart, teardown, horários, comandos e IDs estão nas pastas de cada rodada; cópias `.txt` evitam depender dos `.log` ignorados.

## Recursos e gerador

Média/máximo Docker para a janela principal, incluindo somente serviços ativos observados; total por bucket de segundo com todos os serviços observados, não memória total do host nem média ponderada. Os arquivos originais permitem verificar cobertura e timestamps. CPU do gerador é calculada por deltas de CPU/tempo e inclui parte da drenagem; RSS é máximo observado. Event loop é resumo do instrumento, sem histograma bruto.

| I3 | CPU total média / máx % | Memória total média / máx MiB | Buckets completos / incompletos | Gerador CPU média / máx % | RSS máx MiB | Agenda p50 / p95 / p99 / máx ms | Loop p95 / máx ms |
|---|---|---|---|---|---|---|---|
| r01 | 21.45 / 37.75 | 245.50 / 263.41 | 121 / 0 | 4.33 / 13.12 | 143.14 | 2.55 / 4.93 / 6.10 / 17.30 | 22.07 / 100.14 |
| r02 | 25.84 / 50.95 | 334.08 / 356.52 | 120 / 0 | 4.16 / 9.15 | 134.06 | 2.61 / 5.10 / 6.01 / 6.85 | 22.07 / 57.67 |

| I3 / serviço | CPU média / máx % | Memória média / máx MiB | amostras na janela |
|---|---|---|---:|
| r01 auth-2 | 0.55 / 5.67 | 23.30 / 29.58 | 240 |
| r01 auth-1 | 0.55 / 5.77 | 24.37 / 25.93 | 240 |
| r01 chat-1 | 6.92 / 19.45 | 88.55 / 93.73 | 240 |
| r01 postgres | 9.57 / 14.57 | 52.06 / 56.34 | 240 |
| r01 redis | 0.92 / 1.96 | 3.83 / 4.73 | 240 |
| r01 traefik | 3.00 / 8.41 | 45.10 / 48.65 | 240 |
| r01 web | 0.08 / 1.09 | 8.62 / 10.11 | 240 |
| r02 auth-1 | 0.53 / 5.43 | 25.36 / 26.15 | 240 |
| r02 auth-2 | 0.54 / 5.61 | 23.18 / 23.99 | 240 |
| r02 chat-1 | 5.07 / 13.36 | 80.73 / 88.09 | 240 |
| r02 chat-2 | 5.08 / 12.87 | 73.41 / 80.45 | 240 |
| r02 postgres | 10.75 / 19.77 | 70.95 / 75.38 | 240 |
| r02 redis | 0.94 / 1.92 | 9.45 / 9.87 | 240 |
| r02 traefik | 2.86 / 15.41 | 42.54 / 43.04 | 240 |
| r02 web | 0.10 / 1.11 | 8.60 / 11.11 | 240 |

r01: baseline observado desde 8.473 s antes da janela; 119 registros anteriores, 217 posteriores, até 15.026 s após o fim. Gerador: 134 amostras, in-flight máximo 100, no fechamento 0. Cobertura de 10 s de baseline não é integral; registros posteriores podem ultrapassar a drenagem nominal.

r02: baseline observado desde 8.520 s antes da janela; 144 registros anteriores, 240 posteriores, até 14.980 s após o fim. Gerador: 134 amostras, in-flight máximo 100, no fechamento 0. Cobertura de 10 s de baseline não é integral; registros posteriores podem ultrapassar a drenagem nominal.

Em I2, o baseline coletado cobriu aproximadamente 8,4–8,5 dos 10 s planejados; CPU/RSS do gerador incluem drenagem. Detalhes por serviço, cobertura e limitações das seis mínimas estão em [R5 I2](../../../COMPARACAO_DE_REPLICAS.md#recursos-e-gerador). A coleta não mede saturação de toda a máquina e não determina capacidade máxima.

Os testes não avaliam falha do host, proxy ou banco. A interpretação de alta disponibilidade permanece pendente da professora. Relatório acadêmico e apresentação pertencem à fase seguinte.
