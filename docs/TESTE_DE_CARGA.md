# Teste de carga

## Nomes funcionais

Em 29/11/2026, os arquivos do instrumento foram renomeados para `load-test-*`, com entrada em `scripts/run-load-test.sh`. Os comandos atuais são `npm run test:load-unit` e `npm run test:load`, com variáveis `LOAD_*`; consulte os exemplos no [guia de operação](OPERACAO.md#instrumento-de-teste-de-carga).

As evidências estão em `evidencias/carga/instrumento`, `evidencias/carga/comparacao` e `evidencias/carga/intensidade`, anteriormente `r5/i1`, `r5/i2` e `r5/i3`. Os logs, comandos executados e manifests brutos mantêm seu conteúdo original, inclusive nomes e hashes históricos. Os planos abaixo também preservam comandos históricos; para novas execuções, use o README atual e crie uma nova referência com `LOAD_BUILD=1`. Os hashes anteriores não representam os arquivos após a renomeação.

Estado: **concluído e aprovado independentemente em 29/11/2026**, autorizado em 28/11/2026. Base de produção `6a496fa`, branch `codex/r5-carga`. Esta execução implementa e mede a fase 5; não prepara relatório acadêmico nem apresentação. Alta disponibilidade de infraestrutura permanece pendente de interpretação da professora.

## Condução

Cada subetapa usa dois chats novos: GPT-6.1 Sol com esforço médio planeja e revisa; GPT-6.1 Terra com esforço médio executa. O seletor de velocidade não é exposto pela API, portanto o modo rápido não pode ser confirmado. O principal integra os resultados; nenhum subagente é usado. Sem commits, push, PR ou publicação nesta execução.

| Subetapa | Entrega | Estado |
|---|---|---|
| I1 — instrumento | Gerador, contabilização testada, runner isolado e integração pequena | concluído |
| I2 — comparação | Três rodadas por topologia, 100 usuários e 20 grupos | concluído |
| I3 — consolidação | Intensidade adicional conforme gatilho, auditoria e observações | concluído |

[Plano I1](INSTRUMENTO_DE_CARGA.md). A comparação manteve Auth=2 e variou Chat=1/2; tráfego medido atravessou Traefik. Carga mínima: 100 usuários conectados durante 120 segundos, 20 grupos disjuntos de cinco, uma mensagem por usuário a cada cinco segundos. Cada rodada agendou e confirmou 2.400 mensagens, 9.600 entregas a outros membros e 2.400 ecos, também conferidos no histórico e nos registros de eventos.

Ack, recebimento por destinatário e persistência consultada pelo histórico são métricas distintas. Registrar todas as rodadas, inclusive falhas, sem selecionar apenas o melhor resultado. A execução usa projetos Docker inéditos e preserva a stack `scd`, configurações e volumes existentes.

## Evidências

[I1 executada](evidencias/carga/instrumento/EXECUCAO.md) e [revisada independentemente](evidencias/carga/instrumento/REVISAO.md): 72 testes locais aprovados naquela versão, integração da interface/grupos, integração com 105 mensagens por grupo e detecção controlada de ausências. Essas verificações validam o instrumento, sem representar a carga mínima.

[I2 executada e revisada](COMPARACAO_DE_REPLICAS.md): seis rodadas com 2.400 mensagens persistidas e 12.000 pares push por rodada, sem erros ou ausências. Medianas dos p95 de entrega: 64,49 ms em Chat=1 e 55,93 ms em Chat=2; faixas sobrepostas. [Auditoria I2](evidencias/carga/comparacao/REVISAO.md). O gatilho definido antes da série indica o par adicional de 100 mensagens/s na [I3](CARGA_INTENSA.md).

[I3 executada](evidencias/carga/intensidade/RESULTADOS.md) e [aprovada](evidencias/carga/intensidade/REVISAO.md): 12.000 mensagens e 60.000 pares por condição, sem falhas observadas; p95 de entrega 61,90 ms com uma Chat e 53,89 ms com duas. O instrumento final passou por `verify:local` com 78 testes e três integrações independentes, incluindo aborto controlado. No total das oito medições: **38.400 mensagens persistidas, 153.600 entregas a outros membros e 38.400 ecos**. Distribuição de login Auth 50/50; sockets Chat 100 na condição única e 50/50 na dupla. Todos os projetos de teste encerrados, volumes preservados e snapshots da stack preexistente iguais antes/depois.

O principal também recalculou as oito séries a partir de `attempts`, conferiu pares únicos por membro/grupo, percentis, 100 conexões em todas as amostras, ausência de desconexões e integridade dos hashes de produção entre perfis. Logs I1 também foram copiados literalmente para `.txt`, preservando os originais ignorados pelo Git.

As duas configurações sustentaram as cargas ofertadas. A diferença observada de latência não mede capacidade máxima nem comprova ganho estatístico: as faixas mínimas se sobrepõem e o perfil intenso possui somente um par. A coleta de baseline cobriu aproximadamente 8,4–8,5 dos 10 segundos previstos; CPU/RSS do gerador incluem drenagem. Limites completos constam na síntese. Relatório acadêmico e apresentação permanecem pendentes.

Uma comparação na mesma máquina não demonstra escala entre máquinas nem tolerância à falha de banco, proxy, Redis ou host.
