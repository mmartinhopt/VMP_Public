# Base de Dados

## 1. Objetivo

A base de dados MariaDB guarda o estado persistente da plataforma VMP: utilizadores, sessões, servidores WireGuard, redes, grupos, peers, tarefas do agente, logs de auditoria e definições globais.

O backend é a única camada aplicacional que deve aceder diretamente à base de dados. O frontend comunica sempre com a API e o agente Linux comunica com os endpoints próprios do backend.

## 2. Stack

- MariaDB 11
- SQL/InnoDB
- TypeORM no backend, com `synchronize: false`
- Docker Compose para ambiente local de desenvolvimento

## 3. Ficheiros Relevantes

| Ficheiro | Função |
| --- | --- |
| `db/vmpdb_structure.sql` | Estrutura atual da base de dados. |
| `db/20260518_app_settings.sql` | Script auxiliar para definições globais da aplicação. |
| `db/compose.yaml` | MariaDB e phpMyAdmin para desenvolvimento local. |
| `db/.env.example` | Exemplo de variáveis para o compose, sem passwords reais. |

## 4. Arranque em Desenvolvimento

Criar o ficheiro local de ambiente a partir do exemplo:

```bash
cd db
cp .env.example .env
```

Editar `db/.env` e substituir todos os valores `CHANGE_ME_*` por credenciais locais.

Arrancar MariaDB e phpMyAdmin:

```bash
cd db
docker compose up -d
```

Por defeito, o compose expõe:

- MariaDB: `localhost:3306`
- phpMyAdmin: `http://localhost:8080`

## 5. Criação do Schema

Com a base de dados em execução, importar a estrutura:

```bash
cd db
set -a
. ./.env
set +a
docker compose exec -T mariadb mariadb \
  -u "$MARIADB_USER" \
  -p"$MARIADB_PASSWORD" \
  "$MARIADB_DATABASE" < vmpdb_structure.sql
```

Também é possível importar o ficheiro através do phpMyAdmin em ambiente local.

## 6. Modelo de Dados

As entidades principais são:

| Área | Tabelas |
| --- | --- |
| Autenticação | `users`, `sessions` |
| Infraestrutura | `servers`, `networks`, `groups`, `peers` |
| Permissões | `user_groups`, `user_network_roles` |
| Agente | `agent_tasks` |
| Auditoria e configuração | `event_logs`, `app_settings` |

O backend valida as relações e permissões antes de criar tarefas ou alterar estado operacional. O agente executa apenas tarefas pendentes emitidas pela API.

## 7. Segurança

- Não publicar `db/.env`, dumps reais, backups ou dados pessoais.
- Não reutilizar passwords de produção nos ficheiros `.env.example`.
- Criar utilizadores MariaDB com permissões mínimas necessárias.
- Manter `synchronize: false` no TypeORM para evitar alterações automáticas ao schema em produção.
- Tratar backups e exportações SQL como dados sensíveis.

## 8. Relação com o Backend

As variáveis de ligação usadas pelo backend ficam em `backend/.env`:

```env
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USERNAME=CHANGE_ME_DB_USER
DB_PASSWORD=CHANGE_ME_DB_PASSWORD
DB_NAME=CHANGE_ME_DB_NAME
```

Os valores devem corresponder ao ambiente MariaDB usado pela instalação.
