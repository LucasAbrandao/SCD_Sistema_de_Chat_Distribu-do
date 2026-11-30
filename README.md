# Sistema de Chat Distribuído

Trabalho Final de Sistemas Distribuídos do CEFET-MG, por **Pedro Augusto de Portilho Ronzani** e **Lucas Andrade Brandão**. Professora: **Michelle Hanne**.

Chat com login, mensagens privadas, grupos e histórico persistente. Este README é o roteiro para apresentar a arquitetura, demonstrar o sistema e discutir os resultados.

## Índice

1. [Tecnologias](#tecnologias)
2. [Arquitetura](#arquitetura)
3. [Executar localmente](#executar-localmente)
4. [Demonstração passo a passo](#demonstração-passo-a-passo)
5. [Testes](#testes): [unitários](#testes-unitários), [integração](#testes-de-integração) e [carga](#teste-de-carga)
6. [Documentação](#documentação)

## Tecnologias

- **Interface:** React, Vite e TypeScript.
- **Backend:** Node.js/Express, Socket.IO, JWT RS256 e Argon2id.
- **Infraestrutura:** PostgreSQL, Redis, Traefik, Nginx e Docker Compose.
- **Testes:** Node Test Runner, Playwright e gerador de carga com clientes Socket.IO.

## Arquitetura

![Uma caixa por container; duas réplicas para Auth e Chat.](docs/entrega/arquitetura.png)

São **dois microsserviços, Auth e Chat**, cada um com duas réplicas: cópias do mesmo programa em containers separados.

| Container | Função |
|---|---|
| `auth-1` | Login, cadastro e consultas de usuários. |
| `auth-2` | Segunda réplica de Auth. |
| `chat-1` | Conversas, mensagens e histórico. |
| `chat-2` | Segunda réplica de Chat. |
| `postgres` | Banco único de usuários e mensagens. |
| `redis` | Propaga eventos entre as réplicas Chat. |
| `web` | Nginx que entrega a interface React. |
| `traefik` | Encaminha requisições e balanceia as réplicas. |
| `migrate` | Aplica as migrações do banco e encerra. |

São **oito containers contínuos e um temporário**. No diagrama, o símbolo Docker identifica cada container; as setas dos grupos valem para as duas réplicas.

### O que é o Traefik?

O **Traefik encaminha as requisições conforme o prefixo da URL**, distribuindo o atendimento entre as réplicas disponíveis:

| Prefixo | Destino |
|---|---|
| `/api/auth` | `auth-1` ou `auth-2` |
| `/api/chat` e `/socket.io` | `chat-1` ou `chat-2` |
| Demais caminhos (`/`) | `web`, que entrega a interface |

### Por que existe o migrate?

Prepara as tabelas e demais estruturas do PostgreSQL. A sequência é **banco pronto → migrações concluídas → início de Auth e Chat**.

### PostgreSQL: onde ficam os dados

**Guarda usuários, conversas, participantes e mensagens.** É um único banco compartilhado pelas réplicas, com tabelas agrupadas nos schemas `auth` e `chat`:

![Diagrama das tabelas PostgreSQL, com colunas, tipos e relacionamentos.](docs/entrega/postgres.png)

Diagrama gerado das migrações, no estilo de um visualizador de banco. **PK** é chave primária; **FK** liga tabelas. O vínculo com usuários é lógico, validado pela API de Auth.

### Redis: como a mensagem chega à outra réplica

Neste exemplo, Pedro está conectado à `chat-1` e Lucas à `chat-2`. **Cada Chat mantém as conexões dos seus próprios usuários.** Gravar no PostgreSQL preserva a mensagem, mas não a envia automaticamente pela conexão de Lucas.

![Mensagem de Pedro passando por PostgreSQL, Redis e outra réplica até Lucas.](docs/entrega/redis.png)

O adaptador Socket.IO usa **Pub/Sub**: `chat-1` publica no Redis e `chat-2`, que assina os canais, recebe o evento e entrega a Lucas. As duas réplicas publicam e recebem; a figura mostra um sentido.

**PostgreSQL guarda para consultar depois; Redis repassa o evento agora.** Redis não guarda o histórico. Se um evento não chegar, a sincronização busca a mensagem no PostgreSQL. **Persistida significa gravada, não lida.**

## Executar localmente

Se a instalação já foi feita, vá direto para [execução normal](#execução-normal). Execute os comandos na raiz do repositório, em Bash/Zsh ou Linux no WSL, com Docker ativo.

### Instalação inicial

Faça uma vez, com Node.js **22.19.0**, npm **10.9.3** e Docker com Compose:

```sh
npm ci
npm run setup
npm run build
```

`setup` cria `.env` e chaves locais, que devem ficar fora do Git. Depois, siga a execução normal; na primeira subida, use `--build` para construir as imagens.

### Execução normal

**Mantenha o mesmo projeto e porta usados anteriormente** para reutilizar o banco e as contas. Os exemplos usam `scd` e `8080`:

```sh
export COMPOSE_PROJECT_NAME=scd
export PORT=8080
export BASE_URL=http://localhost:8080
docker compose up -d --wait --wait-timeout 180
```

Abra [http://localhost:8080](http://localhost:8080). Repita os três `export` nos demais terminais da demonstração.

Na primeira subida ou após alterar o código, reconstrua as imagens:

```sh
docker compose up --build -d --wait --wait-timeout 180
```

### Cadastro e usuários fictícios

Faça apenas se ainda precisar preparar as contas da demonstração.

No `.env`, coloque temporariamente `REGISTRATION_ENABLED=true` e aplique:

```sh
docker compose up -d --wait auth-1 auth-2
```

Salve estas contas fictícias em `/tmp/scd-usuarios-demo.json`:

```json
[
  {"username":"pedro","password":"pedro12345678"},
  {"username":"lucas","password":"lucas12345678"},
  {"username":"michele","password":"michele12345678"}
]
```

```sh
npm run provision:users -- /tmp/scd-usuarios-demo.json
```

Restaure `REGISTRATION_ENABLED=false` no `.env` e confira o ambiente:

```sh
docker compose up -d --wait auth-1 auth-2
SMOKE_USERS_FILE=/tmp/scd-usuarios-demo.json npm run smoke
```

Contas existentes são preservadas, incluindo a senha original. Se necessário, escolha novos nomes fictícios. Receitas de instalação e diagnóstico estão no [guia de operação](docs/OPERACAO.md).

### Encerrar o ambiente

```sh
docker compose down
```

O banco é preservado. Para retomar, use o mesmo projeto e `docker compose up -d --wait`. Remova o JSON de credenciais fictícias após o uso.

## Demonstração passo a passo

Deixe este README e o terminal abertos. Prepare três sessões de navegador: Pedro, Lucas e Michele.

### 1. Mostrar a arquitetura

Apresente o primeiro diagrama e confira:

```sh
docker compose ps -a
```

### 2. Fazer login

Entre como Pedro e Lucas em sessões distintas. Mostre uma tentativa com senha incorreta e depois o login correto. Reduza a janela para mostrar a interface responsiva.

### 3. Trocar mensagens privadas

Em Pedro, busque `lucas`, clique em **Conversar** e envie uma mensagem. Responda pela sessão de Lucas.

### 4. Criar um grupo

Em Pedro, clique em **Criar grupo**, informe um nome, adicione Lucas e confirme. Troque mensagens entre Pedro e Lucas; deixe Michele fora para a próxima etapa.

### 5. Mostrar o usuário externo

Entre como Michele e deixe essa conta fora do grupo.

### 6. Mostrar a persistência do histórico

Atualize a página de Pedro, entre novamente e abra a conversa privada e o grupo.

### 7. Parar as réplicas de Chat, uma por vez

Pare a primeira réplica:

```sh
docker compose stop chat-1
```

Troque uma nova mensagem entre Pedro e Lucas. Aguarde a reconexão das sessões que forem afetadas.

Restaure a primeira réplica e aguarde ficar saudável:

```sh
docker compose up -d --wait --wait-timeout 180 chat-1
```

Agora pare a segunda e troque outra mensagem:

```sh
docker compose stop chat-2
```

Depois restaure:

```sh
docker compose up -d --wait --wait-timeout 180 chat-2
```

### 8. Parar as réplicas de Auth, uma por vez

Pare a primeira réplica:

```sh
docker compose stop auth-1
```

Saia de uma sessão e faça um novo login após a detecção da falha.

Restaure a primeira e aguarde ficar saudável:

```sh
docker compose up -d --wait --wait-timeout 180 auth-1
```

Agora pare a segunda e repita o logout e o login:

```sh
docker compose stop auth-2
```

Depois restaure:

```sh
docker compose up -d --wait --wait-timeout 180 auth-2
```

## Testes

### Testes unitários

Verificam regras isoladas:

- **Segurança:** validação de tokens JWT.
- **Interface:** validação de grupos e tratamento de respostas atrasadas.
- **Mensagens:** ordenação, deduplicação e reenvio.
- **Gerador de carga:** contagens, percentis e controle dos envios.

### Testes de integração

Verificam os componentes trabalhando juntos:

- **Acesso:** cadastro, login e permissões.
- **Chat:** conversas privadas, grupos e histórico no banco.
- **Consistência:** envios simultâneos e reenvios sem duplicação.
- **Réplicas e falhas:** entrega entre instâncias, reconexão e recuperação do histórico.
- **Navegador:** fluxos pela interface com Playwright.

### Teste de carga

- **Cenário:** 100 usuários simultâneos, em 20 grupos de cinco pessoas.
- **Comparação:** uma e duas réplicas de Chat; dois minutos por execução.
- **Carga mínima:** uma mensagem por usuário a cada cinco segundos.
- **Carga intensa:** uma mensagem por usuário por segundo.

**Resumo das medições de p95**

- **p95:** tempo até receber 95% das confirmações de gravação no PostgreSQL, em milissegundos.
- **Barras:** mediana de três p95 na carga mínima; p95 de uma execução na intensa.

![Resumo do p95 de confirmação por cenário e quantidade de réplicas.](docs/entrega/latencias.png)

- **Latências próximas:** cerca de 8 ms a menos com duas réplicas, sem ganho geral de desempenho demonstrado.
- **Mesma carga atendida:** 20 mensagens/s na mínima e 100 na intensa, nas duas configurações.
- **Resultado:** 38.400 mensagens confirmadas e verificadas no histórico; sem erros ou duplicatas nos contadores avaliados.
- **Limite:** teste local, sem medir capacidade máxima. Detalhes no [relatório](docs/relatorio/relatorio.pdf).
