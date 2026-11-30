# R5 I1 — execução do instrumento

As integrações abaixo são pequenas verificações funcionais do instrumento, não são as seis rodadas nem comprovam capacidade para 100 clientes. Cada uma usa dois grupos de cinco, duas ondas espaçadas em 1 s e drenagem de 1,5 s, com duas Auth. Os arquivos de cada diretório registram parâmetros, relógios, fonte/configuração com hashes, imagens, amostras e encerramento. A seed de `final7`, `final8` e `final9` foi `0123456789abcdef`. Os IDs de imagem de `final7` são reutilizados nas duas últimas; o runner verifica hashes e IDs antes de usar as imagens.

| Condição | Evidência | Resultado |
|---|---|---|
| Chat 1 | [final7](final7/result.json) | 20 emissões, 20 confirmações, 20 registros auditados e 100 pares push; zero ausências. |
| Chat 2 | [final8](final8/result.json) | 20 emissões, 20 confirmações, 20 registros auditados e 100 pares push; conexões 5/5. |
| Controle negativo Chat 2 | [final9](final9/result.json) | Uma sessão do harness suprimiu callbacks: 90 pares observados, 10 ausentes, 10 recuperáveis no histórico e 20 registros auditados. Não é perda de rede induzida. |

A tentativa inicial [run1](run1/result.json) falhou com `Bad Gateway` durante convergência e foi mantida. As tentativas `run2`–`run4` e `final1`–`final6` documentam versões intermediárias do instrumento; `final3` registrou sequências de controle de terminal como erros do parser de recursos, corrigido nas rodadas posteriores. Não compará-las como experimento de desempenho.

A integração existente `COMPOSE_PROJECT_NAME=scdr5web1128 PORT=18765 npm run test:web-groups-compose` passou: grupo, três remetentes, negação ao externo, reinício planejado e histórico. [Log](web-groups.txt). O teste regravou imagens R3 rastreadas, limpas antes da execução; foram restauradas ao estado anterior. O projeto foi encerrado sem containers ou redes remanescentes e o volume `scdr5web1128_postgres-data` foi preservado.

Cada diretório de rodada contém `remaining-containers.txt`, `remaining-networks.txt`, `preserved-volumes.txt`, `scd-before.txt` e `scd-after.txt`; o runner compara os snapshots da stack preexistente. Volumes de teste não são removidos automaticamente. Recursos Docker e do cliente compartilham a máquina e não demonstram distribuição entre servidores.

Verificações locais finais: `npm run verify:local` terminou com código 0, incluindo formatação, lint, tipos, build, guardrails e 72 testes; `git diff --check` terminou com código 0. Os seis testes novos pertencem ao agregado local.
