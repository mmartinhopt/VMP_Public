# VMP Frontend

Consola web Next.js da plataforma VMP. Disponibiliza dashboard, gestão de servidores, redes, grupos, peers, utilizadores, tarefas, logs, definições e perfil.

## Comandos

```bash
npm install
npm run dev
npm run build
npm run start
npm run lint
```

## Configuração

Criar `frontend/.env` a partir de `frontend/.env.example` quando for necessário configurar o endereço da API.

Se `NEXT_PUBLIC_API_URL` ficar vazio, o frontend escolhe automaticamente a API pública em produção ou `http://<host>:3001` em desenvolvimento.

## Documentação

- [Guia do frontend](../docs/desenvolvimento/frontend.md)
- [Manual da plataforma](../docs/manual-plataforma-vmp.md)
