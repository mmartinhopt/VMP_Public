# Backend

## 1. Objetivo

O backend é a API NestJS da plataforma VMP. Centraliza autenticação, autorização, regras de negócio, persistência, auditoria e orquestração das tarefas que o agente Linux executa nos servidores WireGuard.

## 2. Stack

- NestJS 11
- TypeScript
- TypeORM
- MariaDB
- Passport JWT
- Argon2
- class-validator e class-transformer
- QRCode para perfis WireGuard

## 3. Configuração

Criar `backend/.env` a partir de `backend/.env.example`.

Variáveis principais:

```env
PORT=3001
HOST=127.0.0.1
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USERNAME=CHANGE_ME_DB_USER
DB_PASSWORD=CHANGE_ME_DB_PASSWORD
DB_NAME=CHANGE_ME_DB_NAME
JWT_SECRET=CHANGE_ME_RANDOM_SECRET
JWT_EXPIRES_IN=1d
CORS_ORIGINS=http://localhost:3000,http://127.0.0.1:3000
```

Em produção, o backend deve escutar em `127.0.0.1:3001` e ser exposto apenas através de um reverse proxy HTTPS.

O TypeORM está configurado com `synchronize: false`; o schema deve existir antes de arrancar a API. A referência atual está em `db/vmpdb_structure.sql`.

## 4. Comandos

```bash
cd backend
npm install
npm run start:dev
npm run build
npm run start:prod
```

Lint:

```bash
cd backend
npm run lint
```


## 5. Módulos Principais

| Módulo | Responsabilidade |
| --- | --- |
| `auth` | Login, JWT, sessão atual, logout e origem da ligação. |
| `sessions` | Sessões persistidas, invalidação e expiração por inatividade. |
| `users` | Utilizadores, perfil, roles, estados e password. |
| `servers` | Servidores WireGuard, estado do agente, segredo e pacote de instalação. |
| `networks` | Redes WireGuard, portas, interfaces, CIDR e tarefas de rede. |
| `groups` | Grupos e intervalos IP dentro de uma rede. |
| `user-groups` | Associação entre utilizadores e grupos. |
| `user-network-roles` | Atribuição de gestores a redes. |
| `peers` | Peers, configurações WireGuard, QR code, chaves e tráfego. |
| `agent` | Sincronização e resultados enviados pelo agente Linux. |
| `agent-tasks` | Consulta, detalhe e repetição de tarefas administrativas. |
| `event-logs` | Logs de pedidos, exceções e auditoria. |
| `settings` | Definições globais públicas da plataforma. |

## 6. Autenticação e Permissões

Todas as rotas HTTP são protegidas globalmente por JWT e roles, exceto endpoints marcados como públicos.

Endpoints públicos:

- `POST /auth/login`
- `POST /agent/sync`
- `POST /agent/tasks/:taskId/result`

Perfis suportados:

- `admin`
- `manager`
- `user`

As rotas `/agent/*` não usam JWT de utilizador. O agente autentica-se com bearer token próprio, validado contra o hash do segredo guardado no servidor.

## 7. Middleware e Camadas Transversais

O backend não usa middleware customizado clássico do NestJS com `NestMiddleware`. Em vez disso, usa mecanismos globais do próprio NestJS para tratar autenticação, autorização, validação, serialização, logging e erros.

Estas camadas são configuradas no arranque da aplicação e no módulo principal.

### 7.1. CORS

O CORS é configurado em `backend/src/main.ts` através de `app.enableCors`.

Responsabilidades:

- permitir chamadas do frontend configurado em `CORS_ORIGINS`;
- aceitar origens locais e de redes privadas em desenvolvimento;
- restringir origens em produção;
- permitir os métodos `GET`, `POST`, `PATCH`, `DELETE` e `OPTIONS`;
- aceitar cabeçalhos `Content-Type` e `Authorization`.

### 7.2. ValidationPipe

O `ValidationPipe` global valida todos os DTOs recebidos pelos controllers.

Configuração principal:

```ts
whitelist: true
forbidNonWhitelisted: true
transform: true
```

Efeito prático:

- campos não declarados nos DTOs são rejeitados;
- tipos podem ser transformados quando possível;
- pedidos inválidos são recusados antes de chegar à lógica de negócio.

### 7.3. Guards Globais

O `AppModule` regista dois guards globais:

| Guard | Função |
| --- | --- |
| `JwtAuthGuard` | Exige JWT válido em rotas protegidas e ignora rotas marcadas como públicas. |
| `RolesGuard` | Verifica se a role do utilizador permite aceder à rota. |

Fluxo simplificado:

1. `JwtAuthGuard` verifica se a rota é pública.
2. Se não for pública, valida o token JWT.
3. `RolesGuard` lê as roles exigidas pela rota.
4. Se o utilizador não tiver permissão, o pedido é rejeitado.

As rotas públicas são marcadas com o decorator próprio do projeto. As rotas protegidas devem declarar roles esperadas; caso contrário, o guard bloqueia o acesso por segurança.

### 7.4. Interceptor de Logging

O `RequestLoggingInterceptor` é registado globalmente como `APP_INTERCEPTOR`.

Este interceptor observa pedidos concluídos e regista eventos de auditoria para respostas HTTP com erro. A mensagem inclui método, caminho, código HTTP e duração do pedido.

### 7.5. Exception Filter

O `RequestExceptionFilter` é registado globalmente como `APP_FILTER`.

Responsabilidades:

- capturar exceções não tratadas pelos controllers;
- registar erros internos em `event_logs`;
- devolver uma resposta JSON consistente com `statusCode`, `message` e `error`;
- evitar exposição desnecessária de detalhes internos.

### 7.6. Serialização

O `ClassSerializerInterceptor` é registado em `backend/src/main.ts`.

Este interceptor aplica regras de serialização das entidades e DTOs antes da resposta sair da API. É útil para impedir que campos marcados como excluídos sejam enviados ao cliente.

### 7.7. Ordem Conceptual do Pedido

De forma simplificada, um pedido HTTP passa por estas etapas:

```text
pedido HTTP
  -> CORS
  -> ValidationPipe
  -> JwtAuthGuard
  -> RolesGuard
  -> Controller
  -> Service
  -> Repository/TypeORM
  -> Interceptors/serialização/logging
  -> resposta HTTP
```

Se ocorrer uma exceção, o `RequestExceptionFilter` trata a resposta e o registo do erro.

## 8. Estado Operacional

O backend:

- gera tarefas pendentes para o agente;
- só altera estados operacionais definitivos depois de receber confirmação do agente;
- guarda logs auditáveis das ações relevantes;
- invalida sessões antigas quando o utilizador faz novo login;
- valida permissões reais mesmo quando o frontend esconde ações.

## 9. Documentação Relacionada

- [Referência da API](../referencia/api.md)
- [Enquadramento académico](../enquadramento-academico.md)
