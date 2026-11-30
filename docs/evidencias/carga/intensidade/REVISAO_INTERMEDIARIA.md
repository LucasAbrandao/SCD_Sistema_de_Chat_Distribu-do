# I3 — revisão independente da política de aborto

**Aprovada para o par intenso**, em 29/11/2026 (America/Sao_Paulo). Revisão iniciada após o executor confirmar encerramento de todas as operações; nenhum teste ou carga concorrente. A aprovação cobre a instrumentação corrigida e verificações abaixo, não antecipa resultados da intensidade.

## Achado resolvido e alcance

A primeira inspeção identificou que marcos UTC/monotônico e snapshot push só entravam em `result` depois da auditoria histórica. Uma falha HTTP nessa etapa eliminaria os dados necessários à interpretação da janela. O executor corrigiu antes desta rodada independente: marcos são atribuídos ao iniciar carga; término efetivo de emissão, freeze, push, event loop e in-flight são salvos antes do histórico. O wrapper registra `audit.status/error`; `catch/finally` conservam esses campos, detalhamento sintético, recursos e motivo original de aborto. Inspeção do caminho corrigido sem outro bloqueador.

O teste de falha de auditoria exercita o wrapper com campos pré-existentes; não simula uma falha de rede no processo completo nem prova sozinho a ordem das atribuições no harness. O aceite combina esse teste com inspeção direta da ordem e do `catch/finally`. Integrações reais abaixo auditam histórico com sucesso. Essa limitação não é apresentada como teste de falha HTTP real.

Callbacks de ack/timeout usam o mesmo settlement idempotente testado. Fechamento só ocorre com onda selada e todas as emissões resolvidas; último timeout fecha também a última onda. Erros/timeouts contam pela união de tentativas encerradas, limiar estrito >10%, sem apagar timeout por ack tardio. Entrega identificável indevida dispara aborto antes da validação de payload; agenda consulta cancelamento antes/depois de espera e por envio. Indisponibilidade usa monotônico, recuperação comprovada reinicia prazo e amostra falha não comprova recuperação. Monitor discreto tem resolução aproximada de 1 s, além do atraso do event loop; não alegar interrupção em exatos 15.000 ms reais.

## Verificações executadas

- `npm run verify:local`: **exit 0**, formatação/lint/tipos/build/guardrails e **78 testes**, sem falhas/skips. [Saída](revisao-intermediaria/verify.txt), [status](revisao-intermediaria/verify.exit-code.txt).
- Sintaxe dos cinco scripts afetados e `git diff --check`: exit 0. Nenhuma fonte alterada pelo revisor.
- Assertivas adicionais via Node sobre o settlement efetivamente importado: erro precoce seguido de timeout, timeout seguido de erro, timeout seguido de sucesso e sucesso cujo callback já excedeu 5 s. Uma conclusão por tentativa, uma falha por onda, fechamento final e flags timeout/tardio corretos. [Saída](revisao-intermediaria/settlement.txt), [status](revisao-intermediaria/settlement.exit-code.txt).
- Três integrações reais sequenciais pelo runner, com projetos/portas inéditos, mesma referência `scdr5-i3v2:local`, `R5_BUILD=0`, dois grupos/10 usuários/duas ondas de 1 s/drenagem 15 s. Comandos, horários e exit codes estão junto às pastas em [revisao-intermediaria](revisao-intermediaria/).

| Caso | Projeto / porta | Resultado | Contagens auditadas |
|---|---|---|---|
| [Chat=1/Auth=2](revisao-intermediaria/r01/result.json) | scdr5i3review01 / 19281 | exit 0 | 20 emitidas/persistidas, 80 terceiros + 20 ecos, nenhuma ausência |
| [Chat=2/Auth=2](revisao-intermediaria/r02/result.json) | scdr5i3review02 / 19282 | exit 0 | 20 emitidas/persistidas, 80 terceiros + 20 ecos, nenhuma ausência |
| [Controle sintético de aborto](revisao-intermediaria/r03/result.json) | scdr5i3review03 / 19283 | exit 1 esperado | 20 planejadas, 1 emitida/persistida, 4 terceiros + 1 eco, 95 pares ausentes do planejado |

O controle injeta evento sintético indevido com payload divergente antes do ack, exclusivamente no harness. Motivo registrado `unauthorized delivery`, onda 0; futuras emissões foram impedidas, drenagem >=15 s e auditoria concluída. Não é observação de entrega indevida pelo servidor. Os 19 envios não emitidos continuam no denominador planejado.

Recálculo independente em Python, sem importar Accounting/percentiles: identidades de destinatários por grupo, planejados/emitidos/persistidos, terceiros/ecos, ausências, p50/p95/p99 nearest-rank de ack/entrega/eco, soma de ondas encerradas, marcos, diagnóstico e integridade dos artefatos conferem. [Resumo](revisao-intermediaria/audit.txt), exit 0. Diagnósticos somam 10 e ambas Chat ativas recebem conexões na condição de duas; duas Auth atendem logins. As três execuções mantêm todos os hashes iguais à referência corrigida e aos arquivos atuais, bem como os mesmos IDs de imagem.

Snapshots `scd-before/after` idênticos em cada integração; listas próprias de containers/redes remanescentes vazias; exatamente um volume PostgreSQL preservado por projeto. Logs importantes foram copiados byte a byte de `.log` para `.txt`. Nenhum dado/volume foi removido. Essas integrações pequenas e o controle validam o instrumento; não substituem o par intenso nem as seis mínimas históricas.

## Passagem ao executor

Executar somente o par intenso do plano, com nova referência I3 homogênea, hashes/IDs iguais entre condições, projetos/volumes/portas/pastas inéditos e registros `.txt`. Registrar o delta de instrumentação em relação à I2, preservando todos os brutos mínimos. Para eventual aborto, distinguir janela planejada dos marcos efetivos; o resumidor atual recorta recursos pela janela planejada e exige interpretação explícita nesses casos.

A consolidação deve reconciliar as frases históricas sobre testes ausentes em VALIDACAO_INTERMEDIARIA com a versão corrigida, preservando a identificação das versões; documentos reservados ao principal permanecem intactos. Revisão final dos brutos e documentos ocorrerá após o executor encerrar o par e suas edições. **Todos os comandos, testes, integrações, teardowns e edições desta revisão intermediária estão encerrados.** Nenhum coletor/processo de carga permanece iniciado pelo revisor. Executor autorizado a prosseguir conforme liberação já dada pelo principal.
