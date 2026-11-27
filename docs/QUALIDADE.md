# Rodada de qualidade antes do R5

Autorizada em 27/11/2026 após revisão estática da entrega R2–R4. Base: `9d89d2e`, branch `codex/roadmap-entrega`. Manter stack, funcionalidades, contratos HTTP/socket, regras de segurança e dados existentes. R5/carga e R6/apresentação continuam pendentes.

## Sequência e critérios

| Tarefa | Escopo | Condição de conclusão | Estado |
|---|---|---|---|
| Q1 | Formatação, lint proporcional, contratos compartilhados consumidos por frontend e backend; eventos Socket.IO tipados | Comandos reproduzíveis de qualidade, tipos/build e regressões pertinentes; sem mudança de protocolo | concluído |
| Q2 | Responsabilidades backend: casos de uso, persistência tipada, transações, transporte, erros e diagnóstico sanitizado | Fronteiras explícitas sem romper atomicidade/ordem de locks; regressões de concorrência, autenticação, falhas e recuperação | concluído |
| Q3 | Componentes React, estado e sincronização do chat, cache de nomes | Componentes coesos e controlador legível; menos consultas redundantes; corridas, paginação, retry e UI desktop/320px preservados | concluído |
| Q4 | Regressão integrada, revisão estrutural final e documentação | Verificações locais e fluxos reais R1–R4 aprovados; evidências atuais, limites e estrutura final documentados | em andamento |

Cada tarefa usa dois chats novos: Sol 6.1 médio planeja e depois revisa em modo somente leitura; Terra 6.1 médio executa. Comunicam achados diretamente entre si. Principal integra e faz somente commit local após aprovação independente e confirmação de que todas as edições/comandos terminaram. Sem push/PR/publicação. A API não expõe seletor Fast.

## Limites da refatoração

- Adotar componentes por responsabilidade e casos de uso explícitos; evitar camadas, interfaces ou bibliotecas sem necessidade concreta. Manter transações e ordem dos locks como invariantes.
- Preservar expiração, timers, guards de geração, cancelamentos, reconexão automática, fronteira HTTP de sincronização separada de eventos e IDs estáveis de retry.
- Manter migrações e esquema de dados; não alterar contratos públicos nem adicionar funcionalidades por conveniência da refatoração.
- Testes com recursos isolados e nomes/portas exclusivos; preservar configurações, chaves, volumes e capturas históricas. Não executar clean-clone histórico que cria commits auxiliares.
- Diferenciar resultados executados de verificações planejadas. Suites existentes são proteção; não enfraquecer asserts para facilitar refatoração.

## Evidências

Cada tarefa terá plano e resultado em `QUALIDADE_Q1.md` a `QUALIDADE_Q4.md`. O progresso atual permanece resumido em `PROGRESSO.md`; este documento registra o escopo da rodada.

Q1 aprovada independentemente: [plano e evidências](QUALIDADE_Q1.md). Formatter/lint, contratos produtores e consumidores, build sem dist e 55 testes verificados pelo revisor; Compose grupos repetido independentemente; UI/R4 executados pelo executor e evidências conferidas pelo revisor.

Q2 aprovada independentemente: [plano e evidências](QUALIDADE_Q2.md). Casos de uso, consultas tipadas, mapeamentos e unidade transacional separados; diagnóstico sanitizado correlacionado. Revisor repetiu 59 testes, builds sem dist, grupos Compose e R4 completo.

Q3 aprovada independentemente: [plano e evidências](QUALIDADE_Q3.md). Componentes React e módulos de sincronização/tentativas/merge/diretório separados; cache por controlador com contagem determinística de consultas. Revisor repetiu 66 testes, integrações de sessão/privado/grupos/R4 e inspeção visual desktop/320px.
