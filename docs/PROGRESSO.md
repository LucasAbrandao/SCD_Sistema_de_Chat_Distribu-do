# Progresso do trabalho final

Atualizado em 26/11/2026. A e B são identificadores provisórios dos integrantes.

| Marco | Responsável | Estado | Evidência ou condição |
|---|---|---|---|
| Documentação inicial | Ambos | concluído | AGENTS.md na raiz; arquitetura e progresso em docs/ |
| Colocação no novo repositório | Ambos | concluído | Arquivos no clone local de LucasAbrandao/SCD_Sistema_de_Chat_Distribu-do |
| Organização do diretório principal | Ambos | concluído | Documentação em docs/ e PDF em docs/enunciado/; links locais e referências conferidos |
| Validação da interpretação de disponibilidade | Ambos | pendente | Confirmar com a professora máquinas distintas e falhas de infraestrutura |
| Ambiente e contratos | Ambos | concluído | Build, tipos, oito componentes saudáveis, migração exit 0 e smoke aprovados também em clone limpo local |
| Auth, interface e chat privado | A / B | em andamento | Fase 1 autorizada; chat privado (fase 2) ainda pendente |
| Grupos e autorização | A / B | pendente | Entrega a membros e bloqueio de terceiros |
| Réplicas e recuperação | B / A | pendente | Entrega entre instâncias e retomada após queda |
| Testes e carga | A / B | pendente | 100 usuários, 20 grupos e medições |
| Relatório e apresentação | Ambos | pendente | Até 10 páginas, URL do código e ensaio |

**Agora** — Fase 1 (usuários e autenticação) autorizada em quatro itens sequenciais na branch `codex/roadmap-entrega`, conforme [FASE1.md](FASE1.md). R1 I1 concluído e aprovado na revisão independente; I2–I4 pendentes. Executor e revisor independentes por item; commits locais pelo orquestrador após aprovação, sem push/PR.

**Próximo passo** — O orquestrador confere R1 I1 e faz o commit local autorizado; em seguida, iniciar login, JWT e operações de usuários (I2).

**Parada desta etapa** — Encerrar após a fase 1; conversas e mensagens continuam pendentes. O repositório já possui o commit base `ec7ab11`; as referências abaixo à ausência de commit descrevem apenas o ambiente histórico de 20/11.

## Evidências executadas em 26/11/2026 — R1 I1

Estado: **concluído**, com aprovação independente do item R1 I1 em 26/11/2026; fase 1 permanece em andamento. Node 22.19.0, Docker Desktop/Engine 29.6.1 no macOS. Cadastro em módulos de transporte/regras/persistência, UUID/username único e hash Argon2id; configuração desabilitada por padrão; provisionamento usa a API sem alterar contas existentes.

| Comando/cenário executado | Resultado |
|---|---|
| `npm run typecheck` e `npm run build` | Quatro workspaces aprovados |
| `npm run test:registration` | 12 testes aprovados com PostgreSQL 17.6 real em container temporário exclusivo, sem volume da aplicação |
| Migrações pelo teste acima | Banco novo, esquemas legados com dados preservados, tabela inesperada incompatível recusada sem perda, reexecução, dois executores concorrentes, rollback de SQL/versão, recuperação após falha e detecção de checksum/versão ausente/fora de ordem |
| Cadastro/provisionamento pelo teste acima | Entradas válidas/inválidas, JSON UTF-8 válido (UTF-16 e bytes inválidos recusados) e limites Unicode/16 KiB, cadastro desabilitado, hash/salt/verificação sem trim, oito cadastros concorrentes com um sucesso e sete conflitos, indisponibilidade 503, provisionamento repetido sem troca de credenciais |
| `COMPOSE_PROJECT_NAME=scdr1i1 PORT=18081 docker compose config --quiet` e `docker compose up --build -d --wait --wait-timeout 180` com essas variáveis | Build Docker com Argon2 nativo; oito componentes saudáveis, migrate exit 0; recursos separados do projeto padrão |
| `BASE_URL=http://localhost:18081 npm run smoke` | Interface, saúde e duas réplicas por serviço aprovadas; login/Chat ainda 501 e Socket.IO recusado como antes |
| Cadastro/provisionamento real pelo Traefik em 18081 | Padrão 403; habilitação explícita nas duas réplicas permite criar duas contas fictícias; CLI repetida preserva ambas e informa conflitos; hash Argon2id verificado dentro do container |
| `docker compose run --rm migrate` e reinício de PostgreSQL/Auth no projeto isolado | Reexecução aprovada; três versões registradas; conta e senha preservadas após reinício |

Revisor independente repetiu tipos, build, os 12 testes de banco, smoke e `git diff --check`, e inspecionou o Compose ativo. Um achado de codificação foi corrigido antes da aprovação: UTF-16/bytes UTF-8 inválidos agora retornam 400; U+FFFD válido mantém a senha intacta. O revisor não refez o build Docker independentemente; o executor fez o rebuild e ambos conferiram o ambiente resultante.

Código e comandos reproduzíveis: `scripts/migrate.mjs`, `scripts/provision-users.mjs`, `tests/registration.test.mjs` e [README](../README.md). Projeto de validação `scdr1i1`, porta 18081; cadastro restaurado para desabilitado. Não foi executado `clean-clone.mjs`; commit local autorizado após revisão, sem push/PR. Login, JWT, operações de usuários, identidade no Chat e interface de acesso continuam pendentes em I2–I4.

## Evidências executadas em 20/11/2026

Ambiente: Windows, Node 22.19.0, npm 11.7.0; Docker Engine 29.7.2 e Compose 5.5.0 no Ubuntu 24.04/WSL2. Docker não está no PATH Windows; comandos Docker executados com `wsl -u root --` porque o usuário Linux não tem acesso ao socket. Não foi necessário instalar ferramentas globais. Dependências npm instaladas e fixadas no lockfile.

| Comando executado | Resultado |
|---|---|
| `npm run setup` | `.env` e chaves RSA locais gerados, ignorados pelo Git |
| `npm run typecheck` | Web, Auth, Chat e contracts aprovados |
| `npm run build` | Quatro workspaces compilados; bundle React/Vite gerado |
| `npm audit` | Zero vulnerabilidades reportadas após atualizar Vite para 7.3.8 |
| `wsl -u root -- docker compose config --quiet` | Configuração válida |
| `wsl -u root -- docker compose up --build -d --wait --wait-timeout 180` | Imagens construídas; após corrigir healthcheck IPv4 do Nginx e porta interna do Traefik, subida aprovada com `up -d --wait --wait-timeout 180` |
| `npm run smoke` | Interface 200; duas instâncias distintas de Auth e Chat; healthchecks 200; rotas de negócio 501; Socket.IO recusa namespace com NOT_IMPLEMENTED pelo Traefik |
| `node tests/clean-clone.mjs` | PASS: clone Git local sem dependências, `.env` ou chaves; repetiu npm ci/setup/tipos/build, Compose build/up e smoke na porta 8081 |
| `docker compose ps -a` no clone | Oito componentes healthy; tarefa migrate finalizada com código 0 |

Snapshot de validação aprovado: `C:\Users\lucas\AppData\Local\Temp\scd-clean-DfL4oL\clone`, projeto `scdclean1795207773811`. O script encerrou os containers desse projeto; snapshot e volume de teste foram preservados. Como o repositório original não tem commits, o script fez um commit somente no snapshot temporário e clonou esse snapshot, sem alterar o índice ou histórico da dupla. Duas tentativas anteriores detectaram os problemas corrigidos de healthcheck e porta; a execução final passou integralmente.

Contratos REST, autenticação, erros, paginação e Socket.IO revisados em `CONTRATOS.md`, com tipos em `packages/contracts`. Cadastro/login/envio/grupos/carga não foram implementados nem testados neste marco. A interface inicial mostra o estado dos serviços; não houve validação visual em navegador nesta etapa.

## Pendências e limites

- Sem bloqueio técnico para este marco. Para usar Docker pelo usuário Linux sem root, o administrador pode configurar o acesso ao socket; o procedimento WSL como root já foi validado.
- Manter terminal WSL aberto ao operar Docker Engine nesta instalação; o encerramento automático da distribuição pode parar os containers. README registra o procedimento.
- Professora: confirmar abrangência de alta disponibilidade (infraestrutura e máquinas distintas). Permanece pendente sem impedir esta base.
- Revisão pela dupla e publicação via PR ainda pendentes; nenhum push foi feito. Demais marcos permanecem pendentes.
- Base usa um usuário PostgreSQL local e esquemas separados. R1 I1 acrescenta executor versionado e cadastro; autorização real e balanceamento de consultas internas Auth continuam pendentes nos itens/marcos correspondentes.
