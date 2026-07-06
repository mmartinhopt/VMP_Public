# VMP Backend

API NestJS da plataforma VMP. Gere autenticação, autorização, utilizadores, servidores, redes WireGuard, grupos, peers, logs, sessões e tarefas enviadas ao agente Linux.

## Comandos

```bash
npm install
npm run start:dev
npm run build
npm run start:prod
```

## Configuração

Criar `backend/.env` a partir de `backend/.env.example`.

Por defeito, a API usa a porta `3001`. Em produção deve escutar em `127.0.0.1:3001`, atrás do Caddy.

## Documentação

- [Guia do backend](../docs/desenvolvimento/backend.md)
- [Referência da API](../docs/referencia/api.md)
