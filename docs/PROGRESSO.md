# Progresso do trabalho final

Atualizado em 27/11/2026. A e B são identificadores provisórios dos integrantes.

| Marco | Responsável | Estado | Evidência ou condição |
|---|---|---|---|
| Documentação inicial | Ambos | concluído | AGENTS.md na raiz; arquitetura e progresso em docs/ |
| Colocação no novo repositório | Ambos | concluído | Arquivos no clone local de LucasAbrandao/SCD_Sistema_de_Chat_Distribu-do |
| Organização do diretório principal | Ambos | concluído | Documentação em docs/ e PDF em docs/enunciado/; links locais e referências conferidos |
| Validação da interpretação de disponibilidade | Ambos | pendente | Confirmar com a professora máquinas distintas e falhas de infraestrutura |
| Ambiente e contratos | Ambos | concluído | Build, tipos, oito componentes saudáveis, migração exit 0 e smoke aprovados também em clone limpo local |
| Auth, interface e chat privado | A / B | concluído | Fases 1 e 2 validadas; evidências R2 I4 no histórico |
| Grupos e autorização | A / B | concluído | R3 I1 e I2 concluídos e aprovados |
| Réplicas e recuperação | B / A | concluído | Código R4 validado e aprovado tecnicamente; alcance acadêmico pendente |
| Testes e carga | A / B | pendente | 100 usuários, 20 grupos e medições |
| Relatório e apresentação | Ambos | pendente | Até 10 páginas, URL do código e ensaio |

**Agora** — Rodada de organização e qualidade autorizada antes do R5, em andamento conforme [QUALIDADE.md](QUALIDADE.md). R2–R4 continuam funcionalmente concluídos; a rodada preserva stack e contratos, com novos pares de executor/revisor por tarefa. Q1 concluído e aprovado na revisão independente, incluindo documentação: [evidências](QUALIDADE_Q1.md). Q2 concluído e aprovado na revisão técnica e documental independente: [plano e evidências](QUALIDADE_Q2.md). Q3 concluído e aprovado na revisão técnica e documental independente em 27/11: [plano e evidências](QUALIDADE_Q3.md). Sem push, PR ou publicação.

**Evidências** — [Histórico de progresso](HISTORICO_PROGRESSO.md), [R4 I1](R4_I1.md) e [R4 I2](R4_I2.md). R5/carga e relatório/apresentação permanecem pendentes; alcance de alta disponibilidade depende da interpretação da professora.

**Validação final** — Tipos/build, 42 testes de backend, 11 de controlador e dois de prazo passaram na revisão independente, além do runner completo de falhas e recuperação. As provas incluem quedas simétricas das Chat, recuperação paginada no Chromium, PostgreSQL/Redis reais, shutdown limitado e processo controlado pós-commit. Medições com opções padrão e cenários com atraso controlado estão separados em [R4 I2](R4_I2.md). Stacks encerradas; volumes preservados. R5 e apresentação não foram iniciados.
