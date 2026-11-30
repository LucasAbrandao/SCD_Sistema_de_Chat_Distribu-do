# Sistema de Chat Distribuído

Pedro Augusto de Portilho Ronzani
Lucas Andrade Brandão

Relatório técnico do Trabalho Final de Sistemas Distribuídos.
Professora: Michelle Hanne. CEFET-MG, Engenharia de Computação.
Belo Horizonte, 2026.

<!-- pagebreak -->

# Resumo

Este trabalho apresenta um sistema de chat distribuído com autenticação, mensagens privadas e grupos, desenvolvido com dois microsserviços independentes e interface responsiva. A solução utiliza React, TypeScript, Express, Socket.IO, PostgreSQL, Redis, Traefik e Docker Compose. O estado persistente fica no PostgreSQL; o Redis propaga eventos entre réplicas de Chat. O protocolo combina confirmação de persistência, idempotência por tentativa, ordenação por conversa e recuperação pelo histórico.

A avaliação reúne testes unitários, integração, navegador, falhas controladas e oito rodadas de carga. As seis rodadas mínimas mantiveram 100 usuários simultâneos em 20 grupos, com 2.400 mensagens por rodada. O par intenso aumentou a cadência para 12.000 mensagens por rodada. Todas as mensagens emitidas foram confirmadas e encontradas na auditoria HTTP do histórico, sem erros ou divergências nas contagens verificadas. Duas réplicas apresentaram menor p95 de confirmação nas condições observadas, mas os experimentos não demonstram capacidade máxima nem ganho estatisticamente comprovado. A infraestrutura compartilhada continua sendo um limite de disponibilidade.

**Palavras-chave:** sistemas distribuídos; microsserviços; WebSocket; replicação; consistência; teste de carga.

## Organização do relatório

| Seção | Página |
|---|---:|
| 1. Objetivos e requisitos | 3 |
| 2. Arquitetura e comunicação | 4 |
| 3. Dados, autenticação e autorização | 5 |
| 4. Consistência e recuperação | 6 |
| 5. Validação funcional e falhas | 7 |
| 6. Metodologia dos estudos de carga | 8 |
| 7. Resultados e discussão | 9 |
| 8. Conclusões | 10 |

<!-- pagebreak -->

# 1. Objetivos e requisitos

O enunciado propõe uma plataforma de comunicação em tempo real com disponibilidade, baixa latência e possibilidade de expansão horizontal. O objetivo da implementação é permitir que usuários autenticados conversem de forma privada ou em grupos, com histórico persistente e recuperação após interrupções de conexão.

A divisão em Auth e Chat separa a gestão de identidade das regras de comunicação. A interface apresenta lista de conversas, histórico e envio de mensagens; a entrega push utiliza conexão WebSocket persistente. A Tabela 1 relaciona os requisitos às decisões implementadas e às evidências disponíveis no repositório.

**Tabela 1 - Requisitos e atendimento observado.**

| Requisito | Solução implementada |
|---|---|
| Dois microsserviços | Auth e Chat em processos e imagens separados |
| Login e senha | Cadastro, Argon2id, login e JWT RS256 |
| Interface responsiva | React; fluxos avaliados em desktop e celular |
| Mensagens 1:1 e 1:N | Conversas privadas e grupos com membros fixos |
| Persistência | Usuários, grupos, membros, mensagens e horário no PostgreSQL |
| Push e réplicas | Socket.IO/WebSocket, Redis e duas Chat atrás do Traefik |
| Testes e carga mínima | Unitários, integração e 100 usuários em 20 grupos |
| Disponibilidade | Recuperação de réplicas e dependências testada; infraestrutura sem redundância |

As escolhas de linguagem e tecnologias são decisões da dupla. O enunciado recomenda bancos relacionais e/ou NoSQL, mas exige no mínimo um banco de dados. O PostgreSQL foi adotado para usuários e mensagens, permitindo transações, restrições de unicidade e histórico em um único mecanismo persistente.

Grupos têm de 2 a 100 participantes, incluindo o criador, definidos na criação. Confirmação de leitura, anexos, edição de mensagens e administração posterior dos membros não integram esta versão. Esses limites mantêm o foco na comunicação, na concorrência e na recuperação exigidas pelo exercício.

A avaliação considera a implementação e as evidências disponíveis até 29/11/2026. As seções seguintes apresentam a topologia, os invariantes de dados e envio, os cenários de falha e o protocolo experimental, distinguindo resultados observados dos limites ainda não avaliados.

<!-- pagebreak -->

# 2. Arquitetura e comunicação

O monorepo organiza a interface em apps/web, os serviços em services/auth e services/chat e os contratos em packages/contracts. Cada backend separa transporte, aplicação e persistência. packages/security compartilha a verificação técnica de JWT. Essa organização mantém as regras de negócio fora dos handlers HTTP e Socket.IO.

![Figura 1 - Componentes e comunicação da implantação local.](../entrega/arquitetura.svg)

O Traefik é a entrada pública na porta 8080: encaminha a raiz para a interface, /api/auth para Auth e /api/chat e /socket.io para Chat. O navegador usa URLs relativas. Os dois microsserviços, Auth e Chat, possuem duas réplicas nomeadas cada: quatro instâncias de aplicação ao todo, sem autoscaling. Acrescentar uma terceira exige alterar Compose, pool de rotas e scripts de seleção.

Auth é responsável pelos usuários e credenciais. Chat é responsável por conversas, participantes e mensagens. Ambos usam o mesmo servidor PostgreSQL, em esquemas distintos. A separação de propriedade é lógica; a configuração de desenvolvimento compartilha o usuário do banco, sem isolamento por credenciais.

Quando Chat precisa validar participantes, consulta Auth via entrypoint privado do Traefik, balanceado entre as duas Auth, com prazo total de dois segundos. A rota interna não é exposta pela entrada pública. O Redis, por meio do adaptador Socket.IO, distribui eventos entre Chat distintas; o histórico durável permanece no PostgreSQL.

Healthchecks removem instâncias não aptas do encaminhamento após convergência. Uma falha pode produzir erros transitórios antes dessa convergência. Todos os containers compartilham uma máquina: isso demonstra distribuição entre processos, mas não isolamento de falhas entre hosts.

<!-- pagebreak -->

# 3. Dados, autenticação e autorização

O modelo persistente contém usuários, conversas, membros e mensagens. A Figura 2 resume o modelo lógico; a referência a usuário no esquema Chat é resolvida pela API de Auth, sem chave estrangeira entre os esquemas de negócio.

![Figura 2 - Modelo lógico e invariantes de persistência.](../entrega/dados.svg)

Uma conversa privada contém exatamente dois usuários distintos. O par normalizado possui restrição única, impedindo conversas privadas duplicadas mesmo sob criação concorrente. Grupos guardam nome e participantes; criação e inclusão dos membros ocorrem atomicamente. Mensagens armazenam conteúdo, remetente, conversa, posição, identificador da tentativa e horário UTC do servidor.

Cada posição é única dentro da conversa. A combinação de remetente e clientMessageId também é única. A chave composta entre mensagem e participação impede persistir uma mensagem atribuída a um usuário que não é membro daquela conversa.

## Credenciais e sessão

Auth armazena hash Argon2id com salt aleatório e emite JWT RS256 com duração de uma hora. A chave privada permanece no Auth; Chat recebe somente a pública. O token é verificado no HTTP, no handshake do socket e quanto ao prazo durante a conexão. Ao expirar, a sessão e o socket são encerrados. O navegador mantém o token somente em memória; atualizar a página requer novo login. Logout local não revoga tokens já emitidos.

## Autorização no servidor

O remetente deriva da identidade autenticada, sem aceitar identidade livre no payload. Listagem, histórico, envio e entrega são restritos aos participantes. O servidor associa o socket à sala do usuário autenticado; o cliente não escolhe salas arbitrárias. Os testes incluem tentativa de acesso de terceiros e credenciais inválidas. Segredos são externos à configuração versionada e diagnósticos evitam conteúdo e credenciais.

<!-- pagebreak -->

# 4. Consistência e recuperação

A confirmação de message:send significa que a mensagem foi persistida. Ela não comprova leitura ou recebimento pelo destinatário. O evento message:new é publicado somente após o commit, mantendo a ordem lógica entre durabilidade e notificação.

![Figura 3 - Persistência, propagação e confirmação de envio.](../entrega/envio.svg)

Para cada tentativa, Chat serializa a chave do remetente com advisory lock transacional. Em seguida, bloqueia a linha da conversa para atribuir a próxima posição. A transação usa um único cliente PostgreSQL; restrições de unicidade reforçam os invariantes. Repetir o mesmo clientMessageId com a mesma conversa e conteúdo retorna a mensagem existente. Reutilizá-lo com dados incompatíveis gera conflito.

A posição define a ordem dentro de cada conversa, sem estabelecer ordem global entre todas elas. O cliente deduplica por ID e ordena por posição ao combinar eventos, confirmações e histórico paginado. A fronteira já aplicada via HTTP é mantida separada das posições vistas em eventos, evitando que um evento adiantado esconda lacunas.

Se o processo cair depois do commit e antes da confirmação, o resultado fica incerto para o cliente. O reenvio com o mesmo identificador recupera o registro sem nova persistência. Se Redis falhar após o commit, o envio pode estar durável mesmo sem push remoto. O histórico é o mecanismo de recuperação.

A interface sincroniza ao conectar ou reconectar, recuperar foco, detectar lacunas e periodicamente na conversa aberta, a cada cinco segundos. O protocolo não promete entrega de eventos exatamente uma vez: eventos podem atrasar, faltar ou repetir. A combinação de persistência, identidade estável de tentativa e sincronização reconstrói o estado apresentado ao usuário.

<!-- pagebreak -->

# 5. Validação funcional e falhas

A avaliação combina regras isoladas, dependências reais, integração Compose e navegador. A consolidação do instrumento de carga registra npm run verify:local com Node 22.19.0 e npm 10.9.3: formatação, lint, tipos, build e 78 testes aprovados, sem skips. Esse agregado complementa as integrações Compose e de navegador, executadas separadamente.

As integrações anteriores cobrem login, identidade, privado, grupos, autorização de terceiros, paginação, concorrência, repetição de envio e expiração. A avaliação da interface registra inspeção em desktop e largura de 320 px. Esses resultados são evidências já salvas; os testes funcionais não foram reexecutados na preparação deste relatório.

**Tabela 2 - Cenários de falha e recuperação observada.**

| Cenário | Observação e limite |
|---|---|
| Queda de cada Chat | Reconexão à sobrevivente e continuidade de envio; sonda padrão da revisão observou troca em 3.813 e 4.541 ms |
| Navegador ausente | Privado e grupo recuperaram 105/105 mensagens, em ordem e sem repetição; auditoria em duas páginas HTTP |
| PostgreSQL parado | Readiness 503 nas quatro réplicas, sem restart; login, histórico e retry recuperados após retorno |
| Redis parado | Ack durável sem evento remoto no primeiro segundo; histórico e nova entrega cruzada após retorno |
| Processo após commit | Término controlado antes de ack/evento; histórico e retry recuperaram uma única linha |

Na execução de revisão dos cenários de falha, os tempos da sonda padrão incluem docker compose stop síncrono, backoff e convergência. São observações pontuais, sem SLA. Os testes do navegador retêm deliberadamente reconexão e histórico para produzir ausência; seus tempos não medem retomada natural.

A prova pós-commit encerra um processo controlado que usa persistência de produção, após observar o commit por segunda conexão. Não representa queda de container naquela janela. Os 105 envios sequenciais são uma fixture de recuperação e paginação, não teste de carga.

Esses cenários demonstram recuperação das aplicações e de suas conexões às dependências. PostgreSQL, Redis, Traefik e host continuam pontos únicos de falha. A interpretação acadêmica de alta disponibilidade permanece dependente de confirmação da professora.

<!-- pagebreak -->

# 6. Metodologia dos estudos de carga

O gerador autentica clientes reais Socket.IO e envia o tráfego pelo Traefik local, em projetos Compose isolados. Cada rodada utiliza 100 usuários simultâneos em 20 grupos disjuntos de cinco membros, duas Auth e uma ou duas Chat. O payload é ASCII de 128 caracteres; a seed comum é 5235493200000001.

**Tabela 3 - Perfis experimentais executados.**

| Parâmetro | Carga mínima | Carga intensa |
|---|---|---|
| Rodadas | 3 por condição; 6 no total | 1 por condição; 2 no total |
| Usuários / grupos | 100 / 20 | 100 / 20 |
| Intervalo por usuário | 5 segundos | 1 segundo |
| Janela / drenagem | 120 s / 15 s | 120 s / 15 s |
| Mensagens por rodada | 2.400 | 12.000 |
| Taxa oferecida | 20 mensagens/s | 100 mensagens/s |
| Réplicas Chat | Alternância 1, 2, 1, 2, 1, 2 | 1 e depois 2 |

Uma mensagem produz quatro entregas a outros membros e um eco ao remetente: são cinco pares mensagem-receptor. Assim, uma rodada mínima espera 9.600 entregas a terceiros e 2.400 ecos; uma intensa espera 48.000 e 12.000. O p95 é o tempo que abrange 95% das medições. Na confirmação, mede do envio até o retorno de gravação no PostgreSQL; na entrega, até o recebimento por outro membro. Ambos usam o relógio monotônico do cliente e o método nearest-rank.

O host é darwin arm64, com 10 CPUs lógicas e 16 GiB de RAM; a VM Docker dispõe de 10 CPUs e 3,83 GiB. Foram registrados Node 22.19.0, npm 10.9.3, Docker 29.6.1 e Compose 5.3.1. O código de produção, a configuração e as dependências foram comparados entre os perfis sem divergências. Cada par usou as mesmas imagens nas duas condições; as imagens foram reconstruídas antes da carga intensa.

As repetições da carga mínima mantêm o mesmo cenário e servem para observar a variação entre execuções. A ordem alterna uma e duas Chat. O aumento da intensidade foi acionado porque as faixas de latência das condições mínimas se sobrepuseram. A auditoria do histórico usa HTTP; não é uma segunda contagem independente no banco.

<!-- pagebreak -->

# 7. Resultados e discussão

As oito execuções terminaram com sucesso: 38.400 mensagens foram emitidas, confirmadas e encontradas no histórico HTTP, sendo 14.400 na carga mínima e 24.000 na intensa. Foram observadas as 153.600 entregas a terceiros e 38.400 ecos esperados, sem erros, timeouts, ausências ou duplicatas nos contadores verificados.

**Tabela 4 - p95 de confirmação e entrega por execução, em ms.**

| Perfil / repetição | Réplicas | Mensagens | Confirmação | Entrega |
|---|---:|---:|---:|---:|
| Mínima 1 | 1 | 2.400 | 62,25 | 62,28 |
| Mínima 1 | 2 | 2.400 | 55,75 | 55,93 |
| Mínima 2 | 1 | 2.400 | 64,46 | 64,49 |
| Mínima 2 | 2 | 2.400 | 62,92 | 63,28 |
| Mínima 3 | 1 | 2.400 | 75,86 | 75,78 |
| Mínima 3 | 2 | 2.400 | 53,35 | 53,64 |
| Intensa única | 1 | 12.000 | 61,91 | 61,90 |
| Intensa única | 2 | 12.000 | 53,88 | 53,89 |

Mínima 1, 2 e 3 são repetições do mesmo cenário, e não níveis crescentes de carga. Cada uma inclui uma execução com uma Chat e outra com duas. A carga intensa tem uma única execução por configuração. Confirmação é o retorno de persistência ao remetente; entrega é o recebimento por outro membro.

Com uma Chat, o p95 mínimo subiu de 62,25 para 64,46 e 75,86 ms. A causa dessa variação não foi isolada. A CPU média dos serviços foi 7,82%, 7,54% e 7,75%, sem aumento correspondente. Não há suporte para atribuir a subida a saturação progressiva, coleta de lixo ou outro mecanismo específico.

Para resumir as repetições mínimas, usamos a mediana dos três p95: 64,46 ms com uma Chat e 55,75 ms com duas. As faixas foram 62,25-75,86 e 53,35-62,92 ms e se sobrepõem. Essas medianas não são um percentil global. Na carga intensa, os p95 foram 61,91 e 53,88 ms; um único par não sustenta generalização estatística.

Na prática, as latências foram próximas: a diferença no resumo foi de cerca de 8 ms a favor de duas Chat em ambos os cenários. Isso não demonstra ganho geral de desempenho. As duas condições confirmaram as taxas oferecidas: 20 mensagens/s na carga mínima e 100 na intensa. Nas execuções intensas, as conexões foram 100 com uma Chat e 50/50 com duas; os logins Auth ficaram em 50/50. A comparação descreve atendimento e distribuição, sem medir capacidade máxima.

<!-- pagebreak -->

# 8. Conclusões

O sistema implementa os fluxos de autenticação, chat privado e grupos com persistência e comunicação push entre réplicas. Idempotência, transações e ordenação por conversa sustentam a recuperação de resultados incertos; a sincronização pelo histórico complementa a propagação transitória de eventos.

As evidências de carga atendem ao mínimo de 100 usuários simultâneos em 20 grupos e incluem todas as rodadas comparativas. Nas condições medidas, duas Chat dividiram as conexões e apresentaram menor p95 em parte das comparações, com consumo agregado maior. A amostra, o hardware compartilhado e a ausência de saturação impedem concluir ganho geral de escalabilidade. O estudo caracteriza esse ambiente local.

Na carga intensa, a CPU média agregada Docker passou de 21,45% com uma Chat para 25,84% com duas; a memória média passou de 245,50 para 334,08 MiB. Esses valores somam os serviços observados, não toda a máquina. Duas réplicas possuem maior orçamento agregado de processos e o menor p95 observado veio acompanhado de maior consumo.

A recuperação de falhas de réplica foi exercitada, assim como o retorno de PostgreSQL e Redis. A solução não mantém o serviço se o host, o proxy ou o banco único falhar. A aceitação desse alcance de disponibilidade precisa ser confirmada com a professora. Também permanecem fora desta preparação o novo ensaio da demonstração, a revalidação atual em clone limpo e a confirmação de acesso da avaliadora ao código. A preparação documental não substitui esses passos de entrega.

**Disponibilidade do código-fonte:** https://github.com/LucasAbrandao/SCD_Sistema_de_Chat_Distribu-do
