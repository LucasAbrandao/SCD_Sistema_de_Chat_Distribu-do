# Validação intermediária I3

A primeira seção registra a versão histórica; a versão corrigida foi [aprovada independentemente](REVISAO_INTERMEDIARIA.md).

## Primeira versão — histórico

Política implementada no harness, sem alteração dos serviços. `npm run verify:local` exit 0: formatação, lint, tipos, build, guardrails e 76 testes; saída em [verify.txt](verify.txt). `npm run test:r5` exit 0, 10 testes. `git diff --check` e `node --check` dos quatro scripts passaram.

Integrações reais sequenciais, isoladas, 10 usuários, dois grupos, duas ondas: [uma Chat](small1/result.json) e [duas Chat](small2/result.json), ambas exit 0, 20 persistidas e 100 pares observados, sem erros. [Controle de aborto](abort-control/result.json): evento sintético de destinatário indevido com payload divergente antes de ack, exit 1 esperado; 20 planejados, um emitido e persistido, cinco pares, drenagem e histórico executados. Em todas, containers e redes próprios encerrados; volumes de dados preservados. Comandos, saídas e códigos estão ao lado das pastas. Arquivos `.txt` copiam logs para acompanhamento em Git.

Cobertura determinística: limite estrito de 10%, ondas abertas, fechamento final, 14.999/15.000 ms, recuperação e falha de amostra, evento indevido antes de ack e cancelamento durante espera; testes existentes cobrem timeout e ack tardio. O controle real exercita aborto e preservação parcial. **Limitações da primeira versão (resolvidas na versão corrigida abaixo e avaliadas na revisão intermediária):** não há teste determinístico específico que acione erro e timeout para a mesma tentativa na integração dos callbacks; o caminho excepcional de falha durante auditoria precisa ser inspecionado quanto à preservação de timestamps e dados parciais. Não iniciar intensidade até revisão e resolução de achados.

4ae4569d9cb93f86eb0627132d59002a8972a7dc018d16039b20b7ae6357383f  scripts/load-test-abort.mjs
cf530d3f096c348943c1c7c0a5a05956aef27eb720d15251a6c5681adf6e5d09  scripts/load-test-accounting.mjs
bbb3f1a7e5ce4031db59d068f848b30f25a498e988b3130d9215ad928b0ff46e  scripts/load-test-schedule.mjs
b1d75d3fd154c139764b6e078f5a4016750ab06915abe1b63b35d679277597c4  scripts/load-test-client.mjs
391a1c424247da6c8bb84c2b1827b44c8a213b99a5a7af21ee3a796d7d84dc77  tests/load-test-abort.test.mjs
9bf93395441a8757aa855f53a2d63c037386d228a14979404e605a6841740209  package.json

## Versão corrigida após revisão

Janela planejada é registrada no início; término efetivo de emissão e congelamento de push, em tempos UTC e monotônico, são preservados antes da auditoria. O estado/erro da auditoria é registrado em `audit`; aborto original permanece no resultado final. Settlement idempotente é compartilhado pelo harness e teste de timeout seguido de erro tardio. Teste de falha da auditoria cobre o wrapper e a retenção dos marcos e snapshot. A revisão independente deve avaliar o alcance desse teste.

[verify-v2.txt](verify-v2.txt): exit 0, 78 testes. `test:r5`: 12 testes aprovados. Integrações repetidas com código corrigido: [Chat=1](small-v2-1/result.json) e [Chat=2](small-v2-2/result.json), exit 0, 20 persistidas/100 pares cada; [controle](abort-v2/result.json) exit 1 esperado, 20 planejadas, uma emitida/persistida e cinco pares, com auditoria concluída. Encerramento sem containers/redes e três volumes próprios preservados. Registros de comandos e logs junto às pastas. Emissão do controle terminou 3,33 ms após t0; o snapshot de push foi congelado após a drenagem. Todas as operações do executor estão encerradas para revisão.

Hashes corrigidos:
4ae4569d9cb93f86eb0627132d59002a8972a7dc018d16039b20b7ae6357383f  scripts/load-test-abort.mjs
cf530d3f096c348943c1c7c0a5a05956aef27eb720d15251a6c5681adf6e5d09  scripts/load-test-accounting.mjs
63bf7ed6605602bcca03a8b22a7ba0a2e41f0d2a5624e9921fba51fbb001d445  scripts/load-test-lifecycle.mjs
bbb3f1a7e5ce4031db59d068f848b30f25a498e988b3130d9215ad928b0ff46e  scripts/load-test-schedule.mjs
50915706a5df85df6f53c8f92869b8ddde1c55cfe725f6b92a9447f9acd88a07  scripts/load-test-client.mjs
c294705778c84db298c252490a78d67808a6a9be40f9b3070bed226524b87008  tests/load-test-abort.test.mjs
9bf93395441a8757aa855f53a2d63c037386d228a14979404e605a6841740209  package.json
