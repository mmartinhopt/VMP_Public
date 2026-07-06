# Frontend

## 1. Objetivo

O frontend é a consola web da plataforma VMP. Permite gerir servidores WireGuard, redes, grupos, peers, utilizadores, sessões, tarefas, logs, definições e o perfil do utilizador.

## 2. Stack

- Next.js 16 com App Router
- React 19
- TypeScript
- Tailwind CSS v4
- Lucide React
- jsPDF e jsPDF AutoTable
- React Flow e Dagre para visualização da rede VMP

## 3. Configuração

Criar `frontend/.env` a partir de `frontend/.env.example` quando for necessário ajustar a API.

```env
PORT=3000
ALLOWED_DEV_ORIGINS=localhost,127.0.0.1
NEXT_PUBLIC_API_URL=
```

Se `NEXT_PUBLIC_API_URL` estiver vazio:

- usa `http://<host-do-browser>:3001` em desenvolvimento;
- pode ser definido explicitamente para o URL público da API em produção.

## 4. Comandos

```bash
cd frontend
npm install
npm run dev
npm run build
npm run start
npm run lint
```

Em desenvolvimento, a aplicação fica disponível em `http://localhost:3000`.

## 5. Rotas Principais

| Rota | Função |
| --- | --- |
| `/login` | Autenticação. |
| `/` | Dashboard adaptado ao perfil. |
| `/servers` | Servidores WireGuard, agentes, métricas e pacotes. |
| `/network` | Redes WireGuard. |
| `/groups` | Grupos e intervalos IP. |
| `/peers` | Peers, chaves, QR codes e perfis. |
| `/users` | Utilizadores e atribuição de gestores. |
| `/agent-tasks` | Tarefas do agente e repetição administrativa. |
| `/logs` | Logs de auditoria. |
| `/settings` | Definições globais. |
| `/profile` | Perfil do utilizador autenticado. |
| `/vmp-network` | Visualização gráfica da infraestrutura VMP. |

## 6. Estrutura

```text
frontend/src/
  app/          páginas App Router
  components/   componentes partilhados, shell, auth, tabelas e feedback
  hooks/        hooks próprios
  lib/          API, exportações, validações e helpers
```

## 7. Autenticação no Cliente

O `AuthProvider` gere:

- token JWT;
- utilizador autenticado;
- hidratação a partir de `localStorage`;
- login e logout;
- limpeza de sessão quando a API devolve `401`;
- validação de `/auth/me`.

As permissões visuais são filtradas por perfil, mas a autorização real continua sempre no backend.

## 8. Documentação Relacionada

- [Manual da plataforma](../manual-plataforma-vmp.md)
- [Referência da API](../referencia/api.md)
- [Enquadramento académico](../enquadramento-academico.md)
