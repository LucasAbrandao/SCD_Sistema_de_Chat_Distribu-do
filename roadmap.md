# Roadmap de implementação e entrega

Preparado em 26/11/2026 a partir do enunciado, da documentação e da inspeção do código na base `ec7ab11`. A fotografia inicial e os planos históricos estão preservados abaixo. Estado atual em 29/11/2026: fases 1–5 **concluídas**, conforme [PROGRESSO](docs/PROGRESSO.md); fase 6 **em andamento**. O planejamento, isoladamente, não comprova implementação.

**Fonte principal:** [enunciado original — SD_TP_Final_2026.pdf](docs/enunciado/SD_TP_Final_2026.pdf). As referências a páginas abaixo usam a numeração das duas páginas do PDF.

## Como usar em um chat separado

Abra o chat no repositório e indique a fase desejada. Leia a seção da fase junto deste contexto geral; nenhuma seção substitui o PDF nem os contratos. Antes de planejar, confira o código e o progresso atuais: fases anteriores podem ter mudado desde esta fotografia.

Prompt sugerido:

> Leia AGENTS.md, roadmap.md, docs/ARQUITETURA.md, docs/CONTRATOS.md, docs/PROGRESSO.md e as páginas pertinentes de docs/enunciado/SD_TP_Final_2026.pdf. Quero planejar a fase N deste roadmap. Confira a implementação e as dependências, diferencie o que já existe do que falta e proponha a menor entrega integrada com validações e critérios de conclusão. Nesta mensagem estou pedindo planejamento; implementação dependerá da minha instrução. Não avance para outras fases nem faça commits, push, PR ou publicação sem pedido explícito.

Este roadmap organiza as fases e seus critérios; as autorizações posteriores constam em [FASE1.md](docs/FASE1.md), [EXECUCAO.md](docs/EXECUCAO.md) e [TESTE_DE_CARGA.md](docs/TESTE_DE_CARGA.md). O usuário autorizou R2–R4 e, em 28/11/2026, R5 em subetapas; em 29/11/2026, o usuário autorizou a preparação local do relatório e da apresentação, depois centralizada no README com remoção do roteiro separado, sem publicação.

## Contexto compartilhado e fontes

- [Enunciado original](docs/enunciado/SD_TP_Final_2026.pdf): requisitos da avaliação.
- [Arquitetura](docs/ARQUITETURA.md): decisões técnicas, topologia e limites conhecidos.
- [Contratos](docs/CONTRATOS.md): REST, eventos, validações, autenticação, erros e recuperação previstos.
- [Progresso](docs/PROGRESSO.md): estado dos marcos e evidências registradas.
- [README](README.md): preparação e execução local.
- [AGENTS.md](AGENTS.md): orientações do repositório.

### Obrigatório, escolhido e ainda indefinido

**Obrigatório pelo PDF:** no mínimo dois microsserviços independentes (usuários/autenticação e chat); login e senha; interface responsiva com lista e área de mensagens; mensagens privadas e em grupos; persistência de usuários e mensagens, incluindo nome do grupo, participantes e data/hora; comunicação persistente com push; réplicas e balanceamento; alta disponibilidade e escalabilidade horizontal; testes unitários, integração e carga com pelo menos 100 usuários simultâneos e 20 grupos; relatório de até 10 páginas com decisões, resultados e URL do código; apresentação em sala.

**Escolhas já documentadas do projeto:** TypeScript, React/Vite, Express, Socket.IO em WebSocket, PostgreSQL, Redis, Traefik e Docker Compose; JWT RS256; posição por conversa e idempotência por tentativa; recuperação pelo histórico. Essas escolhas não são tecnologias impostas pelo PDF. PostgreSQL atende à exigência mínima de banco; NoSQL é recomendação, não obrigação.

**Fora do escopo mínimo explícito:** anexos, chamadas, presença online, confirmação de leitura, edição/exclusão de mensagens, refresh token, recuperação de senha e administração avançada de grupos. Não acrescentar automaticamente. O contrato atual define participantes na criação do grupo.

**Dúvida essencial para a entrega final:** confirmar com a professora se alta disponibilidade pode ser demonstrada com queda de réplicas de aplicação na mesma máquina ou se exige máquinas distintas e tolerância à falha de infraestrutura. O texto do PDF não define a topologia ou quais falhas serão cobradas. Registrar a resposta; não presumir que o Compose atual satisfaz integralmente esse objetivo. Também falta registrar a data exata de entrega/apresentação.

### Fotografia histórica da implementação em `ec7ab11`

| Área | Evidência atual | Limite |
|---|---|---|
| Monorepo | `apps/web`, `services/auth`, `services/chat`, `packages/contracts` | Estrutura preparada |
| Ambiente | Compose com duas instâncias de Auth e Chat, PostgreSQL, Redis, web e Traefik | Topologia não prova tolerância a falhas nem ganho sob carga |
| Auth | `services/auth/src/index.ts` oferece saúde e consulta `SELECT 1` | Rotas de negócio retornam 501; não há autenticação |
| Chat | `services/chat/src/index.ts` prepara Socket.IO e adaptador Redis | Middleware recusa todas as conexões; não há mensagens |
| Persistência | Migrações `001_schema.sql` criam esquemas `auth` e `chat` | Não há tabelas de usuários, conversas, membros ou mensagens |
| Interface | `apps/web/src/main.tsx` consulta saúde dos serviços | Não há login, lista de conversas ou envio |
| Contratos | Tipos e semântica documentados | Tipos TypeScript não validam entradas em execução |
| Smoke | `tests/smoke.mjs` verifica página, réplicas, respostas 501 e recusa do socket | Não testa um chat funcional |
| Clone limpo | `tests/clean-clone.mjs` e evidência histórica em PROGRESSO | Usa RTK e cria commit em snapshot temporário; não repetir sem avaliar autorização |

Na análise de 26/11/2026, `npm ci`, `npm run typecheck` e `npm run build` passaram com Node 22.19.0 e npm 10.9.3. O README recomenda npm 11. O daemon Docker estava indisponível, portanto containers, smoke e clone limpo não foram revalidados nesta análise. A validação Docker registrada em PROGRESSO é de 20/11/2026, em outro ambiente. O repositório já possui o commit `ec7ab11`; o trecho histórico de PROGRESSO que diz não haver commit inicial está desatualizado.

## Sequência e regra de integração

| Fase | Resultado integrado | Dependência |
|---|---|---|
| 1 | Usuários autenticados e identidade aceita pelo Chat | Ambiente atual |
| 2 | Dois usuários conversam e recuperam histórico | Fase 1 |
| 3 | Grupos com acesso restrito aos participantes | Fase 2 |
| 4 | Troca entre réplicas e recuperação demonstrada | Fases 2 e 3; definição de disponibilidade para fechar o escopo |
| 5 | Testes completos e estudos de carga reproduzíveis | Fases 1 a 4 |
| 6 | Sistema apresentável, relatório e ensaio | Fases anteriores com evidências |

Testes acompanham cada fase; a fase 5 consolida a avaliação, não inaugura os testes. Integrar interface, serviços e banco em cada entrega. Atualizar PROGRESSO ao iniciar, bloquear ou concluir o marco correspondente, com comandos efetivamente executados e referências curtas às evidências. As fases 1 e 2 detalham o marco existente “Auth, interface e chat privado”.

Em cada tarefa de implementação: conferir branch e alterações existentes, usar branch `codex/` por tarefa, preservar trabalho da dupla, revisar o diff e executar tipos, build e testes pertinentes. Commits, push, PR e publicação só com pedido explícito na conversa aplicável. Separar transporte, regras e persistência conforme o comportamento for implementado, reaproveitando a estrutura atual.

## Fase 1 — Usuários e autenticação

**Estado:** concluído e aprovado na revisão independente em 26/11/2026. Evidências atuais em [PROGRESSO](docs/PROGRESSO.md); base inicial e trabalho previsto abaixo são históricos. **Fonte:** [PDF original, página 1, seção 2](docs/enunciado/SD_TP_Final_2026.pdf), serviço de autenticação/usuário; página 2, integração entre autenticação e chat.

### Contexto de entrada histórico

Na base `ec7ab11`, Auth ainda é um processo com healthchecks e respostas 501. Chaves RSA são geradas por `scripts/setup.mjs` e montadas nos serviços, mas ainda não são usadas. O Compose define `REGISTRATION_ENABLED=false`: implementar cadastro sem uma forma explícita de habilitá-lo ou provisionar usuários deixaria a demonstração sem acesso. Chat recusa qualquer socket, inclusive sem token. Cadastro e JWT são soluções escolhidas no projeto para atender ao requisito de usuários/login, não prescrições literais do PDF.

### Trabalho previsto

- Implementar executor de migrações versionadas antes das mudanças de negócio não idempotentes; manter execução única antes das réplicas e testar reexecução sem perda de dados.
- Criar tabela de usuários no esquema Auth, unicidade de username e hash seguro de senha. Nunca retornar hash ou registrar senhas/tokens.
- Implementar `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/users` e `POST /internal/users/resolve` conforme os contratos, com validação real, paginação e erros estruturados.
- Respeitar username de 3–32 caracteres `[a-z0-9_]` minúsculos e senha de 12–128 caracteres, sem alteração silenciosa da senha.
- Emitir e validar JWT RS256 com algoritmo, emissor, audiência, identidade e expiração definidos nos contratos. Auth mantém chave privada; Chat usa pública.
- Validar token no handshake de Chat e preparar proteção HTTP; implementar expiração da conexão sem abrir acesso temporário a mensagens. Não antecipar envio nesta fase.
- Construir interface de acesso e retorno ao login após expiração. Definir tratamento de sessão no navegador, sem colocar segredos em logs ou URLs.
- Oferecer procedimento reproduzível de criação de usuários fictícios, respeitando a chave de cadastro. Manter a API interna fora do roteamento público e protegida conforme o contrato.

### Arquivos e integração

Pontos de partida: `services/auth/src/index.ts`, `services/auth/migrations/`, `services/chat/src/index.ts`, `apps/web/src/main.tsx`, `packages/contracts/src/index.ts`, `scripts/setup.mjs`, `compose.yaml` e `docs/CONTRATOS.md`. Criar módulos internos conforme necessário; não concentrar regras e SQL nos arquivos de transporte.

### Critérios de conclusão e evidências

- [x] Dois usuários distintos conseguem entrar pela interface.
- [x] Login duplicado, entradas inválidas e senha incorreta têm respostas coerentes.
- [x] Token válido é aceito por Chat; ausente, inválido ou expirado é recusado; expiração durante conexão é tratada.
- [x] Busca e resolução de usuários não expõem credenciais e rejeitam acesso indevido.
- [x] Usuários persistem após reinício; migrações rodam com banco novo e já migrado.
- [x] Testes unitários de regras e integração real de Auth → Chat passam; smoke evolui sem perder a verificação de infraestrutura.

**Fora desta fase:** conversas, mensagens, grupos e carga. **Passagem à fase 2:** procedimentos de provisionamento, sessão e testes registrados no [README](README.md). Sem refresh/revogação; token em memória exige novo login após reload/expiração. Claims e expiração são verificados pelo Auth/Chat. Na fotografia histórica da fase 1, a consulta interna apontava para `auth-1`; o balanceamento foi implementado em R4 I1. A fase 2 está concluída e aprovada conforme [PROGRESSO](docs/PROGRESSO.md).

## Fase 2 — Chat privado completo

**Estado:** concluído e aprovado em R2 I4, conforme [evidências](docs/PROGRESSO.md). **Fonte:** [PDF original, página 2, seção 3](docs/enunciado/SD_TP_Final_2026.pdf), interface, mensagens 1:1, histórico e integração; página 1, push persistente e banco.

### Contexto de entrada

Usar a identidade produzida na fase 1. As tabelas e operações de chat ainda não existem na fotografia inicial. Os contratos já definem conversa privada, mensagem, cursores, ack e regras de reenvio. Implementar persistência, permissões e idempotência agora; a fase 4 aprofunda recuperação e validação distribuída, sem justificar um fluxo básico inconsistente.

### Trabalho previsto

- Criar migrações de conversas, participantes e mensagens no esquema Chat, com restrições e índices necessários aos contratos.
- Implementar criação e listagem de conversas privadas e histórico paginado. Uma dupla de usuários identifica uma única conversa, inclusive sob criação concorrente.
- Validar participantes pela API interna de Auth, com timeout de dois segundos e falha explícita sem criação parcial. Chat não deve ler diretamente as tabelas privadas de Auth.
- Implementar `message:send`, confirmação e `message:new`: validar participação/conteúdo, persistir em transação e publicar somente após commit.
- Derivar remetente do token e horário do servidor. Manter posição crescente por conversa, restrição única e idempotência por remetente/`clientMessageId`; reuso incompatível retorna conflito.
- Restringir leitura, envio e entrega aos participantes. O cliente não escolhe livremente salas nem identidade de remetente.
- Construir lista de conversas, busca de usuário, abertura de conversa, histórico e área de envio responsiva. Identificar remetente e horário de forma legível.
- Deduplicar por ID, ordenar por posição e manter o mesmo `clientMessageId` em reenvio incerto. Mostrar envio pendente, persistido ou com erro; ack não significa leitura pelo destinatário.
- Implementar a sincronização básica prevista para abertura/conexão e atualização da lista; preservar o adaptador Redis existente.

### Arquivos e integração

Pontos de partida: `services/chat/src/index.ts`, `services/chat/migrations/`, `apps/web/src/`, `packages/contracts/src/index.ts`, API interna de Auth e `tests/`. Endpoints: `/api/chat/conversations` e `/api/chat/conversations/:id/messages`. Preservar URLs relativas pelo Traefik.

### Critérios de conclusão e evidências

- [x] Duas sessões autenticadas criam uma conversa e enviam mensagens nos dois sentidos, sem recarregar a página para receber.
- [x] Histórico reaparece após atualizar a página e reiniciar a aplicação, preservando o volume do banco.
- [x] Terceiro usuário não consegue listar, consultar, enviar ou receber conteúdo da conversa.
- [x] Reenvio da mesma tentativa não cria outra mensagem; conteúdo/conversa incompatível gera conflito.
- [x] Envio e criação concorrentes respeitam unicidade e ordenação; entradas inválidas são rejeitadas no servidor.
- [x] Integração interface → Auth → Chat → banco e uso em tela pequena são validados.

**Fora desta fase:** criação de grupos e estudo de carga. **Passagem à fase 3:** registrar o fluxo funcional, esquema, testes e limites de recuperação ainda abertos.

## Fase 3 — Grupos e autorização

**Estado:** concluída; implementação de grupos aprovada em revisão independente. **Fonte:** [PDF original, página 2, seção 3](docs/enunciado/SD_TP_Final_2026.pdf), comunicação 1:N, criação de grupos e persistência de nome, participantes, data/hora e mensagens.

### Contexto de entrada

Reaproveitar conversa, participante e mensagem da fase 2. O contrato define grupo com nome de 1–100 caracteres após trim e 2–100 participantes únicos incluindo o criador; participantes são fixados na criação. Não criar administração de membros, papéis ou convites sem nova necessidade acordada.

### Trabalho previsto

- Estender criação/listagem de conversas para `type: group`, validando nome, participantes, existência dos usuários e inclusão do criador.
- Criar grupo e membros atomicamente; rejeitar requisições inválidas sem deixar registros parciais.
- Disponibilizar criação de grupo, seleção de participantes, nome e identificação de participantes na interface.
- Distribuir mensagens a todos os membros autorizados, inclusive conectados a outras réplicas, usando o mesmo fluxo persistente do privado.
- Garantir que um grupo novo se torne visível conforme atualização periódica e recuperação de foco previstas nos contratos.
- Manter autorização em todas as superfícies: listas, histórico, envio e eventos. Ocultar um botão na interface não implementa autorização.

### Arquivos e integração

Pontos de partida: módulos de conversas/mensagens criados em `services/chat`, migrações necessárias, interface em `apps/web`, contratos e testes. Evitar duplicar toda a lógica de mensagens para grupos.

### Critérios de conclusão e evidências

- [x] Três usuários autenticados conversam em grupo e veem o mesmo histórico persistido.
- [x] Nome, participantes, remetente, conteúdo e data/hora permanecem após reinício.
- [x] Quarto usuário externo não acessa histórico nem envia/recebe mensagens desse grupo.
- [x] Nome inválido, participantes duplicados/inexistentes e ausência do criador são tratados conforme o contrato.
- [x] Grupo aparece aos participantes sem exigir novo login; chat privado continua funcionando.
- [x] Testes de regras, integração e uso da interface passam.

**Fora desta fase:** editar grupo, remover/adicionar membros depois da criação e administração avançada. **Passagem à fase 4:** registrar evidências privadas e de grupo, especialmente entrega entre instâncias já observada.

## Fase 4 — Réplicas, balanceamento e recuperação

**Estado:** código concluído e aprovado tecnicamente; evidências em [R4 I1](docs/R4_I1.md) e [R4 I2](docs/R4_I2.md). A interpretação acadêmica de disponibilidade continua pendente. **Fonte:** [PDF original, página 1, seções 1 e 2](docs/enunciado/SD_TP_Final_2026.pdf), disponibilidade, escalabilidade, replicação e balanceamento.

### Contexto de entrada

Compose possui `auth-1`, `auth-2`, `chat-1` e `chat-2`, com Traefik e Redis. Os endereços são explícitos, portanto aumentar réplicas não é hoje apenas executar um comando de escala. A consulta interna de Chat usa o pool privado do Traefik para alcançar ambas as Auth, conforme R4 I1. PostgreSQL, Redis, Traefik e host permanecem pontos únicos de falha. Ler a resposta da professora antes de fechar a avaliação de disponibilidade.

### Trabalho previsto

- Confirmar tráfego autenticado real e conexões em instâncias distintas; fornecer identificação/contadores suficientes para as evidências, sem expor dados sensíveis.
- Balancear a consulta interna de Chat ao Auth, mantendo o endpoint interno fora da API pública.
- Definir procedimento reproduzível para operar uma e duas réplicas e para adicionar capacidade dentro da topologia escolhida; documentar mudanças necessárias de roteamento.
- Testar distribuição de mensagens privadas e de grupo entre instâncias usando o adaptador Redis.
- Completar sincronização ao conectar, reconectar, detectar lacuna e periodicamente na conversa aberta, conforme os contratos. Buscar todas as páginas necessárias do histórico e deduplicar ao combinar HTTP e eventos.
- Tratar falha depois da persistência e antes da publicação/ack: permitir recuperação pelo histórico e reenvio com identidade estável, sem prometer entrega exatamente uma vez.
- Interromper uma réplica específica de Chat, observar reconexão, recuperar mensagens e medir retomada. Repetir autenticação e criação de conversa com uma réplica de Auth indisponível.
- Avaliar indisponibilidade de dependências, prontidão, erros e recuperação. Se a professora exigir sobrevivência à falha de infraestrutura/máquina, planejar e autorizar a extensão necessária antes de implementá-la; não declarar o cenário atual suficiente.

### Arquivos e integração

Pontos de partida: `compose.yaml`, `infra/routes.yaml`, módulos de Chat/Auth, sincronização em `apps/web`, `tests/`, README e arquitetura. Qualquer alteração arquitetural deve ser registrada em `docs/ARQUITETURA.md`.

### Critérios de conclusão e evidências

- [x] Instâncias distintas atendem usuários e trocam mensagens privadas e de grupo.
- [x] Queda de réplica de Chat é seguida de reconexão e recuperação de todas as mensagens confirmadas, sem duplicação persistida.
- [x] Queda de uma réplica de Auth não impede o fluxo por dependência exclusiva daquela instância.
- [x] Falhas e tempos de recuperação são registrados, incluindo perdas transitórias de eventos.
- [x] Procedimento de variação do número de réplicas é reproduzível.
- [ ] Alcance de disponibilidade aceito pela professora e pontos únicos de falha restantes constam da documentação. Sem essa definição, não declarar disponibilidade integral concluída.

**Passagem à fase 5:** registrar cenários, comandos de falha/retomada, configuração de réplicas e métricas disponíveis. Restaurar o ambiente após testes de falha.

## Fase 5 — Testes completos e estudos de carga

**Estado:** concluída e aprovada independentemente em 29/11/2026. [Resultados, logs e limites](docs/evidencias/carga/intensidade/RESULTADOS.md), [revisão final](docs/evidencias/carga/intensidade/REVISAO.md) e [subetapas R5](docs/TESTE_DE_CARGA.md). Abaixo está o plano histórico executado. **Fonte:** [PDF original, página 2, Tabela 1](docs/enunciado/SD_TP_Final_2026.pdf), testes unitários, integração e mínimo de 100 usuários simultâneos e 20 grupos; página 1, avaliação dos estudos de caso.

### Contexto de entrada

As fases anteriores devem chegar com seus testes. O smoke inicial espera 501 e rejeição de todos os sockets; adaptá-lo à nova entrega sem perder as verificações de saúde e roteamento. A carga deve atravessar o Traefik e usar autenticação e mensagens reais; 100 requisições ou 100 usuários cadastrados não demonstram 100 usuários simultaneamente conectados trocando mensagens.

### Trabalho previsto

- Consolidar execução reproduzível de testes unitários, integração com serviços/banco e fluxos da interface, sem depender de ações manuais não documentadas.
- Cobrir credenciais, permissões, criação de conversas/grupos, histórico, paginação, concorrência, idempotência, expiração e recuperação.
- Criar usuários e grupos fictícios de forma repetível e isolada; não apagar dados existentes para preparar teste sem autorização apropriada.
- Implementar gerador com cliente Socket.IO: autenticar usuários, conectar, distribuir participantes e enviar mensagens com IDs rastreáveis.
- Verificar remetente, destinatários autorizados, mensagens esperadas/observadas, confirmações e registros persistidos. Definir como contabilizar eco ao remetente, duplicação de eventos, recuperação e entregas atrasadas.
- Registrar ambiente, versão/estado do código, configuração, tempos, CPU/memória, conexões por instância, vazão, latência p95, erros e integridade das entregas.
- Comparar uma e duas réplicas de Chat no mesmo hardware, mantendo as demais condições; relatar honestamente gargalos e resultados sem ganho.

### Protocolo já proposto na arquitetura

100 usuários autenticados e conectados simultaneamente, em 20 grupos de cinco membros. Cada usuário envia uma mensagem a cada cinco segundos, durante dois minutos após todos estarem conectados. Fazer três rodadas com uma réplica de Chat e três com duas, nas mesmas condições. A cadência, a duração e as repetições são escolhas do projeto, não números exigidos pelo PDF; o mínimo de 100 usuários e 20 grupos é exigência do enunciado.

Se necessário, complementar com carga maior para investigar escalabilidade. Não substituir a carga mínima por um experimento diferente. Definir os limites de latência/erro antes da rodada: o PDF pede baixa latência, mas não fornece um SLA numérico. Medir separadamente confirmação de persistência e entrega aos destinatários; p95 de ack sozinho não comprova entrega em tempo real.

### Arquivos e integração

Pontos de partida: `tests/`, scripts de dados fictícios, scripts npm, configuração de uma/duas réplicas e documentação dos resultados. Definir no planejamento a pasta das evidências e o formato dos resultados, evitando despejar tokens ou dados pessoais.

### Critérios de conclusão e evidências

- [x] Testes unitários e de integração efetivamente executados e aprovados, com cobertura das regras centrais.
- [x] Interface/backend e fluxo autenticar → enviar → receber → consultar histórico validados.
- [x] Carga mínima comprovada, com simultaneidade, 20 grupos ativos e mensagens reais.
- [x] Comparação uma/duas réplicas inclui distribuição e resultados de todas as rodadas, não só a melhor.
- [x] Falhas, perdas, duplicações, mensagens recuperadas e limitações são quantificadas.
- [x] Outra pessoa consegue repetir os experimentos a partir dos comandos e configurações salvos.

**Passagem à fase 6:** entregar resultados e conclusões para o relatório, distinguindo hipóteses, medições e limites do ambiente.

## Fase 6 — Acabamento, relatório e apresentação

**Estado:** em andamento. [Relatório local](docs/entrega/README.md) preservado e [apresentação centralizada no README](README.md#demonstração-passo-a-passo) em 29/11/2026; ensaio, clone limpo atual, acesso da avaliadora e interpretação acadêmica de disponibilidade permanecem pendentes. **Fonte:** [PDF original, página 1, seção 1](docs/enunciado/SD_TP_Final_2026.pdf), relatório de até 10 páginas, URL do código e apresentação em sala; página 2, interface responsiva e resultados dos testes.

### Contexto de entrada

O sistema deve chegar funcional e testado. O relatório descreve decisões e resultados reais; não pode tratar infraestrutura configurada ou testes planejados como comportamento comprovado. Hospedagem pública não é requisito explícito. A arquitetura propõe Quick Tunnel como opção de demonstração; sua publicação exige autorização e não substitui o funcionamento local.

### Trabalho previsto

- Revisar interface em desktop e celular: navegação entre lista e conversa, seleção de participantes, legibilidade, data/hora, estados vazios, carregamento, erros, conexão e envio.
- Revisar README e executar instalação a partir de clone limpo, com migrações, usuários fictícios, testes, inicialização e encerramento. Evitar commits automáticos, inclusive os feitos pelo verificador atual em snapshot; ajustar o procedimento ou obter autorização específica antes de executá-lo.
- Conferir coerência entre arquitetura, contratos, progresso, código e resultados; corrigir afirmações históricas que não descrevem mais o estado atual.
- Preparar relatório de até 10 páginas cobrindo requisitos, componentes e comunicação, dados, concorrência, réplicas/falhas, testes, resultados, limitações e URL acessível do código-fonte.
- Preparar roteiro e material de apresentação compatíveis com o tempo informado pela professora; ainda não há duração definida neste contexto.
- Preparar ambiente e usuários fictícios e ensaiar o roteiro completo. Se um túnel for autorizado, testar acesso externo e manter alternativa local.
- Conferir acesso da professora ao código e às entregas. Publicação, commits, push e PR continuam dependendo de pedido explícito.

### Roteiro mínimo de demonstração

1. Mostrar a topologia e quais instâncias estão atendendo.
2. Entrar com duas sessões e trocar mensagens privadas em tempo real.
3. Criar grupo com terceiro usuário e demonstrar a entrega aos membros.
4. Demonstrar negação de acesso de um usuário externo.
5. Atualizar/reabrir a aplicação e recuperar o histórico.
6. Interromper uma réplica de aplicação, demonstrar retomada e restaurar o ambiente.
7. Apresentar os resultados da carga e da comparação de réplicas, com limites e conclusões.

### Critérios de conclusão e evidências

- [ ] Clone limpo sobe pelo README e oferece o fluxo funcional completo.
- [ ] Uso em desktop/celular foi conferido visualmente e os problemas encontrados foram tratados.
- [ ] Relatório revisado tem no máximo 10 páginas e URL válida/acessível do código.
- [x] Resultados apresentados correspondem às evidências salvas; oito JSONs de carga conferidos na preparação documental.
- [ ] Demonstração ensaiada, com dados fictícios, ambiente restaurável e alternativa local.
- [ ] Interpretação de alta disponibilidade resolvida e atendida no escopo confirmado.
- [ ] PROGRESSO registra estado final e pendências reais, sem estimativas percentuais.

## Regra para considerar a entrega completa

Concluir exige os requisitos do [PDF original](docs/enunciado/SD_TP_Final_2026.pdf) funcionando, evidências reproduzíveis de testes/carga/falhas no escopo confirmado e relatório/apresentação coerentes com esses resultados. Build aprovado, dois containers ativos ou uma demonstração sem carga, isoladamente, não encerram o trabalho.
