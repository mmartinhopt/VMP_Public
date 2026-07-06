# Referência da API

Base local: `http://localhost:3001`  
Base pública: definida pela instalação, atrás de HTTPS.

## 1. Autenticação

Quase todas as rotas usam:

```http
Authorization: Bearer <token>
```

Exceções:

- `POST /auth/login` é público;
- `POST /agent/sync` e `POST /agent/tasks/:taskId/result` usam o segredo próprio do agente.

Perfis:

- `admin`
- `manager`
- `user`

## 2. Geral

| Método | Rota | Perfis | Função |
| --- | --- | --- | --- |
| `GET` | `/` | `admin` | Estado base da API. |
| `GET` | `/health/db` | `admin` | Verifica ligação à base de dados. |

## 3. Auth

| Método | Rota | Perfis | Função |
| --- | --- | --- | --- |
| `POST` | `/auth/login` | público | Autentica utilizador ativo e cria sessão. |
| `GET` | `/auth/me` | `admin`, `manager`, `user` | Devolve o utilizador autenticado. |
| `GET` | `/auth/origin` | `admin`, `manager`, `user` | Classifica a origem da ligação. |
| `POST` | `/auth/logout` | `admin`, `manager`, `user` | Invalida a sessão atual. |

## 4. Users

| Método | Rota | Perfis | Função |
| --- | --- | --- | --- |
| `POST` | `/users` | `admin` | Cria utilizador. |
| `GET` | `/users` | `admin`, `manager`, `user` | Lista utilizadores visíveis ao perfil. |
| `GET` | `/users/me` | `admin`, `manager`, `user` | Consulta o próprio perfil. |
| `PATCH` | `/users/me` | `admin`, `manager`, `user` | Atualiza o próprio perfil. |
| `GET` | `/users/:id` | `admin`, `manager`, `user` | Consulta utilizador por ID. |
| `PATCH` | `/users/:id` | `admin`, `manager`, `user` | Atualiza utilizador conforme permissões. |
| `DELETE` | `/users/:id` | `admin` | Remove utilizador. |

Notas:

- Apenas `admin` altera `role` ou `status`.
- Um utilizador não pode elevar a própria role.
- Utilizadores não-admin precisam de `currentPassword` para alterar password.

## 5. Servers

| Método | Rota | Perfis | Função |
| --- | --- | --- | --- |
| `POST` | `/servers` | `admin` | Cria servidor e devolve segredo do agente uma única vez. |
| `GET` | `/servers` | `admin` | Lista servidores. |
| `GET` | `/servers/tree` | `admin` | Devolve a árvore da infraestrutura. |
| `GET` | `/servers/:id` | `admin` | Consulta servidor. |
| `PATCH` | `/servers/:id` | `admin` | Atualiza servidor. |
| `PATCH` | `/servers/:id/enable` | `admin` | Reativa servidor. |
| `POST` | `/servers/:id/agent/rotate-secret` | `admin` | Gera novo segredo do agente. |
| `POST` | `/servers/:id/agent/package` | `admin` | Gera pacote de instalação do agente. |
| `DELETE` | `/servers/:id` | `admin` | Remove servidor. |

## 6. Networks

| Método | Rota | Perfis | Função |
| --- | --- | --- | --- |
| `POST` | `/networks` | `admin` | Cria rede WireGuard. |
| `GET` | `/networks` | `admin`, `manager`, `user` | Lista redes visíveis. |
| `GET` | `/networks/server/:serverId` | `admin`, `manager`, `user` | Lista redes de um servidor. |
| `GET` | `/networks/:id` | `admin`, `manager`, `user` | Consulta rede. |
| `PATCH` | `/networks/:id` | `admin`, `manager` | Atualiza rede. |
| `PATCH` | `/networks/:id/disable` | `admin`, `manager` | Cria tarefa para desativar rede. |
| `PATCH` | `/networks/:id/enable` | `admin` | Cria tarefa para ativar rede. |
| `DELETE` | `/networks/:id` | `admin` | Remove rede. |

## 7. Groups

| Método | Rota | Perfis | Função |
| --- | --- | --- | --- |
| `POST` | `/groups` | `admin`, `manager` | Cria grupo numa rede. |
| `GET` | `/groups` | `admin`, `manager`, `user` | Lista grupos visíveis. |
| `GET` | `/groups/network/:networkId` | `admin`, `manager`, `user` | Lista grupos de uma rede. |
| `GET` | `/groups/:id` | `admin`, `manager`, `user` | Consulta grupo. |
| `PATCH` | `/groups/:id` | `admin`, `manager` | Atualiza grupo. |
| `DELETE` | `/groups/:id` | `admin`, `manager` | Remove grupo. |

## 8. Peers

| Método | Rota | Perfis | Função |
| --- | --- | --- | --- |
| `POST` | `/peers` | `admin`, `manager` | Cria peer. |
| `GET` | `/peers` | `admin`, `manager`, `user` | Lista peers visíveis. |
| `GET` | `/peers/dashboard/me` | `user` | Métricas de peers do próprio utilizador. |
| `GET` | `/peers/group/:groupId` | `admin`, `manager`, `user` | Lista peers de um grupo. |
| `GET` | `/peers/user/:userId` | `admin`, `manager`, `user` | Lista peers de um utilizador. |
| `GET` | `/peers/network/:networkId` | `admin`, `manager`, `user` | Lista peers de uma rede. |
| `GET` | `/peers/:id` | `admin`, `manager`, `user` | Consulta peer. |
| `PATCH` | `/peers/:id` | `admin`, `manager`, `user` | Atualiza peer conforme permissões. |
| `POST` | `/peers/:id/rotate-keys` | `admin`, `manager`, `user` | Regenera chaves e configuração. |
| `DELETE` | `/peers/:id` | `admin`, `manager`, `user` | Remove peer conforme permissões. |

## 9. User Groups

| Método | Rota | Perfis | Função |
| --- | --- | --- | --- |
| `POST` | `/user-groups` | `admin`, `manager` | Associa utilizador a grupo. |
| `GET` | `/user-groups` | `admin`, `manager`, `user` | Lista associações visíveis. |
| `GET` | `/user-groups/user/:userId` | `admin`, `manager`, `user` | Lista grupos de um utilizador. |
| `GET` | `/user-groups/group/:groupId` | `admin`, `manager`, `user` | Lista utilizadores de um grupo. |
| `GET` | `/user-groups/:userId/:groupId` | `admin`, `manager`, `user` | Consulta associação. |
| `DELETE` | `/user-groups/:userId/:groupId` | `admin`, `manager` | Remove associação. |

## 10. User Network Roles

| Método | Rota | Perfis | Função |
| --- | --- | --- | --- |
| `POST` | `/user-network-roles` | `admin` | Atribui gestor a uma rede. |
| `GET` | `/user-network-roles` | `admin` | Lista atribuições. |
| `GET` | `/user-network-roles/user/:userId` | `admin` | Lista redes geridas por um utilizador. |
| `GET` | `/user-network-roles/network/:networkId` | `admin` | Lista gestores de uma rede. |
| `DELETE` | `/user-network-roles/:userId/:networkId` | `admin` | Remove gestor da rede. |

## 11. Agent Tasks

| Método | Rota | Perfis | Função |
| --- | --- | --- | --- |
| `GET` | `/agent-tasks` | `admin` | Lista tarefas com filtros e paginação. |
| `GET` | `/agent-tasks/:id` | `admin` | Consulta detalhe da tarefa. |
| `POST` | `/agent-tasks/:id/retry` | `admin` | Cria nova tentativa a partir da tarefa. |

## 12. Agent

| Método | Rota | Autenticação | Função |
| --- | --- | --- | --- |
| `POST` | `/agent/sync` | segredo do agente | Envia métricas e recebe tarefas. |
| `POST` | `/agent/tasks/:taskId/result` | segredo do agente | Comunica resultado de uma tarefa. |

## 13. Event Logs, Sessions e Settings

| Método | Rota | Perfis | Função |
| --- | --- | --- | --- |
| `GET` | `/event-logs` | `admin` | Lista logs de auditoria. |
| `GET` | `/sessions/active` | `admin` | Lista sessões ativas. |
| `GET` | `/settings` | `admin` | Consulta definições globais. |
| `PATCH` | `/settings` | `admin` | Atualiza definições globais. |
