# Progresso do trabalho final

Atualizado em 29/11/2026. A e B são identificadores provisórios dos integrantes.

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
| Testes e carga | A / B | concluído | Seis mínimas e par intenso executados e [aprovados independentemente](evidencias/carga/intensidade/REVISAO.md); [resultados e limites](evidencias/carga/intensidade/RESULTADOS.md) |
| Relatório e apresentação | Ambos | pendente | Até 10 páginas, URL do código e ensaio |

**Agora** — R5 concluída: seis mínimas e par intenso aprovados na [auditoria final](evidencias/carga/intensidade/REVISAO.md), com contagens completas e saída zero; [síntese e limites](evidencias/carga/intensidade/RESULTADOS.md). A política de aborto foi aprovada na [revisão intermediária](evidencias/carga/intensidade/REVISAO_INTERMEDIARIA.md). O relatório acadêmico e a apresentação permanecem pendentes.

**Nomenclatura do teste de carga** — Arquivos, comandos e configuração usam nomes funcionais (`load-test-*`, `test:load`, `test:load-unit`, `LOAD_*`); [índice atualizado](TESTE_DE_CARGA.md). Renomeação validada com 12 testes do instrumento, formatação, lint, tipos, sintaxe shell e links/imports locais. Os 772 artefatos brutos foram preservados byte a byte; não houve nova rodada de carga.

**Evidências anteriores** — [Histórico de progresso](HISTORICO_PROGRESSO.md), [qualidade](QUALIDADE.md), [R4 I2](R4_I2.md), [revisão I2](evidencias/carga/comparacao/REVISAO.md). A avaliação de alta disponibilidade de infraestrutura depende da interpretação da professora.
