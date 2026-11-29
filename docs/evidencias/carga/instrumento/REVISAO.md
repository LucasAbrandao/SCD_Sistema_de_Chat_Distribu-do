# R5 I1 — revisão independente

Revisão concluída em 28/11/2026, na branch `codex/r5-carga`, HEAD `6a496faece6e4c457b1cca6e0d295f93a8f0841a`, após o executor confirmar comandos/edições encerrados. **Aprovada para I2, sem achado bloqueador.** Não houve alteração de produção ou do instrumento pelo revisor. Fontes/configuração medidas estão identificadas pelos manifests e hashes das integrações abaixo.

## Verificações executadas

- `npm run verify:local`: exit 0; formatação/lint/tipos/build/guardrails e 72 testes, sem falhas ou skips. [Log independente](review-verify.log).
- `bash -n scripts/run-load-test.sh` e `git diff --check`: exit 0.
- Assertivas independentes em memória: 2.400 tentativas planejadas com apenas uma emitida preservam 12.000 pares esperados, 11.999 ausentes e quatro ausentes da mensagem persistida. Não confundir ausências planejadas com perdas de persistidos.
- Execução controlada do cliente com `R5_BASE_URL=http://127.0.0.1:1`: exit 1, falha precoce de preparação, resumo parcial e totais esperados 2.400 mensagens/9.600 terceiros/2.400 ecos preservados. [Resultado](review-early-failure.json). Sem stack Docker nesse caso.
- Auditoria independente de `final7`, `final8`, `final9` e das duas integrações da revisão: recálculo de contagens/p95 de terceiros a partir das tentativas/eventos, confrontação dos resumos e separação entre push congelado e persistência auditada.

## Integrações reais independentes

Reutilizaram imagens de `final7` com `R5_BUILD=0 R5_IMAGE_EVIDENCE=docs/evidencias/carga/instrumento/final7`, seed `0123456789abcdef`, duas Auth, dois grupos de cinco e drenagem 1.500 ms. Comandos abaixo rodados com `npm run load:r5`, na raiz do repositório. Ambas terminaram com exit 0; são verificações pequenas do instrumento, não rodadas mínimas I2.

| Cenário | Parâmetros específicos | Resultado |
|---|---|---|
| [Paginação](review-page/result.json) | `R5_PROJECT=scdr5i1reviewpage1128 R5_PORT=19371 R5_EVIDENCE=docs/evidencias/carga/instrumento/review-page R5_CHAT_REPLICAS=2 R5_GROUPS=2 R5_WAVES=21 R5_INTERVAL_MS=100 R5_DRAIN_MS=1500` | 210 mensagens, 105 por grupo; 210 ack/persistidas; 840 entregas a terceiros e 210 ecos; sem ausência, duplicação ou erro. Exercita duas páginas por grupo, além do limite 100. |
| [Controle negativo](review-negative/result.json) | `R5_PROJECT=scdr5i1reviewneg1128 R5_PORT=19372 R5_EVIDENCE=docs/evidencias/carga/instrumento/review-negative R5_CHAT_REPLICAS=1 R5_GROUPS=2 R5_WAVES=2 R5_INTERVAL_MS=1000 R5_DRAIN_MS=1500 R5_NEGATIVE=1` | 20 ack/persistidas; 72 entregas a terceiros e 18 ecos; 10 pares ausentes/recuperáveis conforme supressão deliberada de callbacks de uma sessão. Não é perda de rede. |

Logins distribuídos 5/5 nas duas Auth em ambas; sockets 5/5 nas duas Chat no primeiro cenário e 10 na única Chat ativa no segundo. Snapshots `scd-before/after` idênticos, sem containers/redes remanescentes e volumes próprios preservados. Conferidos `images.txt` e `manifest.hashes` iguais à referência nas duas execuções. Resumos de recursos sem erro de parsing; contagens e p95 recalculados sem usar `Accounting.summary()` como oráculo.

## Decisões e limites de aceite

O código registra a tentativa antes do emit e observa eventos antes do ack; mede latências com um relógio monotônico; não aguarda ack para iniciar outra onda; conserva timeout após ack tardio e distingue eco/terceiros/duplicatas/ausências/histórico. O exit code acusa falhas de integridade; o controle negativo retorna sucesso somente com a ausência exata esperada pelo harness. A recuperação HTTP não aumenta os pares push.

A coleta Docker usa o stream disponível, sem garantir amostras exatamente a cada 1 s; timestamps brutos e resumo por janela permitem avaliar cobertura real em I2. Totais de recursos usam segundos com todos os serviços observados, com segundos incompletos informados. Isso é aceito como ajuste metodológico proporcional, não como amostragem exata ou medição do consumo total do host. Não há quotas CPU/memória por serviço declaradas em Compose/override; o teto compartilhado da VM Docker consta no manifest. Latência de login inclui preparação concorrente própria, separada da janela de mensagens.

As metas exploratórias de p95 e saturação do agendador precisam ser avaliadas nos resultados I2; o exit code não substitui essa avaliação. A instrumentação possui watchdog e retornos parciais, mas a política adicional de interrupção da rodada intensa I3 (erro >10%, indisponibilidade sustentada ou entrega indevida) deverá ser garantida explicitamente antes daquela execução; não foi exercitada nem é requisito de aprovação das pequenas integrações I1. Sem inferência de escalabilidade ou capacidade para 100 usuários nesta revisão.

Não repetidos cenários de falha R4 ou UI, pois produção não mudou; a integração web/grupos do executor permanece evidência dele. A verificação local independente cobre os testes existentes de backend/controlador. Nenhuma das seis rodadas mínimas I2 foi executada pelo revisor.

Ao encerrar: todos os comandos, edições e teardowns desta revisão encerrados; não há coletor/timer/cliente de revisão em execução. Próxima etapa depende da coordenação do principal.
