# VMP - WireGuard Management Platform

A **VMP - WireGuard Management Platform** é uma plataforma web para gestão centralizada de VPNs WireGuard. Integra frontend, backend, base de dados e um agente Linux capaz de aplicar tarefas operacionais nos servidores VPN.

## Enquadramento Académico

Este projeto foi desenvolvido no âmbito da cadeira de **Projeto** da **Universidade Aberta**.

**Alunos:**

| Nome | Número |
| --- | --- |
| Marco Martinho | 2200037 |
| Sandra Sequeira | 2200026 |
| João Machado | 1700355 |

**Orientador:** Prof. Doutor Arnaldo Santos

## Objetivo

O objetivo da VMP é simplificar a administração de infraestruturas WireGuard, reduzindo a necessidade de configuração manual em servidores Linux e oferecendo uma interface centralizada para gerir redes, utilizadores, grupos, peers, permissões, logs e tarefas operacionais.

A plataforma foi concebida como um sistema completo, dividido em quatro áreas principais:

| Diretório | Função |
| --- | --- |
| `frontend/` | Consola web para administração, dashboards, exportações e gestão por perfil. |
| `backend/` | API REST, autenticação, autorização, regras de negócio, auditoria e tarefas do agente. |
| `linuxagent/` | Serviço Node.js/TypeScript que aplica tarefas WireGuard em servidores Linux. |
| `db/` | Schema MariaDB e compose de apoio ao desenvolvimento. |
| `docs/` | Documentação pública do projeto. |

## Funcionalidades Principais

- Gestão de servidores WireGuard.
- Gestão de redes, grupos e peers.
- Criação de configurações WireGuard e QR codes.
- Modelo de permissões com perfis `admin`, `manager` e `user`.
- Autenticação JWT e sessões persistidas.
- Agente Linux para executar tarefas nos servidores VPN.
- Logs de auditoria e histórico operacional.
- Dashboard e visualização da infraestrutura.
- Exportação de dados em formatos de apoio à operação.

## Stack Técnica

| Componente | Tecnologias |
| --- | --- |
| Frontend | Next.js, React, TypeScript, Tailwind CSS |
| Backend | NestJS, TypeScript, TypeORM, Passport JWT, Argon2 |
| Base de dados | MariaDB |
| Agente Linux | Node.js, TypeScript, Bash, systemd, WireGuard |
| Operação local | Docker Compose, PM2 opcional |

## Endereços de Desenvolvimento

Em desenvolvimento:

- Frontend: `http://localhost:3000`
- Backend/API: `http://localhost:3001`

Em produção, o frontend e o backend devem ficar atrás de um reverse proxy HTTPS. As portas internas `3000` e `3001` não devem ser expostas diretamente.

## Arranque Rápido

Backend:

```bash
cd backend
npm install
npm run start:dev
```

Frontend:

```bash
cd frontend
npm install
npm run dev
```

Agente Linux:

```bash
cd linuxagent
npm install
npm run build
```

Base de dados local:

```bash
cd db
cp .env.example .env
docker compose up -d
```

Os ficheiros `.env.example` usam placeholders. Antes de arrancar cada componente, criar os respetivos `.env` locais e preencher valores próprios.

## Documentação

A documentação detalhada está centralizada em [docs/README.md](./docs/README.md).

Entradas principais:

- [Enquadramento académico](./docs/enquadramento-academico.md)
- [Manual da plataforma](./docs/manual-plataforma-vmp.md)
- [Backend](./docs/desenvolvimento/backend.md)
- [Frontend](./docs/desenvolvimento/frontend.md)
- [Agente Linux](./docs/desenvolvimento/linuxagent.md)
- [Base de dados](./docs/desenvolvimento/base-de-dados.md)
- [Referência da API](./docs/referencia/api.md)
- [Instalação do agente Linux](./docs/operacao/instalacao-linuxagent.md)

## Segurança Antes de Publicar

- Não publicar ficheiros `.env`, `config.local.json`, `secret.local`, perfis WireGuard, backups ou coleções de testes com tokens.
- A pasta `old/` é um arquivo local temporário de material removido do repositório público. Copiar para fora e remover antes da publicação final.
- Os ficheiros `.env.example` usam placeholders e devem ser adaptados em cada ambiente.

## Estado do Projeto

Este repositório representa o trabalho desenvolvido para fins académicos no contexto da cadeira de Projeto da Universidade Aberta. A documentação incluída procura deixar apenas a informação necessária para compreender, instalar e avaliar a solução.
