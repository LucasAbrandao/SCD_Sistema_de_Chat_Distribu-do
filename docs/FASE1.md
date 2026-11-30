# Fase 1 — plano de execução e revisão

Autorização de 26/11/2026: implementar a fase 1 de `roadmap.md` em quatro tarefas sequenciais na branch existente `codex/roadmap-entrega`. Um chat executor e um chat revisor independente por tarefa, com comunicação direta entre eles. O orquestrador confere o resultado e faz um commit local por tarefa aprovada; sem push, PR ou publicação. Essa autorização substitui o limite anterior de Ambiente e contratos para esta fase e a orientação de criar outra branch.

## Tarefas

| Item | Entrega | Aceitação |
|---|---|---|
| R1 I1 | Persistência, migrações versionadas, cadastro e provisionamento fictício | Banco novo/existente migra sem perda; reexecução segura; unicidade inclusive concorrente; hash seguro; validação e erros; cadastro desabilitado respeitado; procedimento reproduzível |
| R1 I2 | Login, JWT e operações de usuários | RS256 com claims do contrato; credenciais erradas rejeitadas; busca por prefixo com paginação; resolução interna autenticada e sem exposição pública; nenhuma credencial retornada |
| R1 I3 | Identidade no Chat | Token válido aceito; ausente, adulterado, claims inválidos ou expirado recusado; expiração em conexão emite evento e desconecta; HTTP protegido; sem mensagens |
| R1 I4 | Interface e integração final | Duas sessões entram; sessão em memória e retorno ao login; expiração e erros visíveis; integração real Auth → Chat e persistência após reinício; smoke atualizado; tipos/build/testes e conferência visual |

## Decisões de implementação

- Reaproveitar monorepo, SQL/PostgreSQL, serviços, Traefik, Redis e contratos. Separar transporte, regras e persistência à medida que houver uso.
- Hash Argon2id, verificando compatibilidade Docker; tokens RS256 de 3600 segundos conforme contratos. Sem refresh token.
- Token em memória no navegador: atualizar a página exige novo login. Logout local limpa sessão e conexão; sem promessa de revogação do JWT já emitido.
- Cadastro desabilitado por padrão, habilitável explicitamente no ambiente local. Provisionamento deve respeitar essa configuração e não apagar dados existentes.
- Não implementar conversas, mensagens, grupos, carga nem disponibilidade de infraestrutura nesta fase.
- Testes reais de banco e integração devem usar recursos isolados. Não remover volumes/dados existentes. Não executar `tests/clean-clone.mjs`, que faz commits auxiliares.

## Protocolo de trabalho

Executor é o único editor durante sua tarefa; revisor lê, verifica e comunica achados diretamente ao executor. Correções são do executor, seguidas de nova revisão. Revisor só declara aprovação com evidências e limitações explícitas. Não encerrar aprovação com verificações essenciais pendentes. Ambos não fazem commits nem mudam de branch. O orquestrador só inicia o item seguinte após conferir a revisão e fazer o commit do item atual.

O revisor recebe o escopo e critérios independentemente da narrativa do executor. Relatórios finais devem ser concisos, com arquivos, comandos efetivamente executados, achados resolvidos e eventuais pendências. Evidências e estado atual ficam em `docs/PROGRESSO.md`; detalhes intermediários permanecem nos chats.

## Resultado das quatro tarefas — 26/11/2026

- R1 I1: concluído e aprovado, commit local `e08ab4f`.
- R1 I2: concluído e aprovado, commit local `1f15c32`.
- R1 I3: concluído e aprovado, commit local `c9307bc`.
- R1 I4: concluído e aprovado na revisão independente; tipos/build, 29 testes, integração completa e conferência visual desktop/celular executados. Projetos isolados encerrados preservando volumes. Interface responsiva e integração real descritas em [PROGRESSO.md](PROGRESSO.md). Commit local final realizado pelo orquestrador após aprovação; consultar `git log` para o identificador. Fases 2–6 continuam pendentes.
