# Enquadramento Académico

## 1. Contexto

A VMP - WireGuard Management Platform foi desenvolvida no âmbito de uma unidade curricular de Projeto Informático da Universidade Aberta.

O objetivo do projeto é demonstrar a conceção e implementação de uma plataforma completa para gestão centralizada de redes VPN WireGuard, integrando frontend web, API, persistência em base de dados e agente Linux operacional.

## 2. Problema Tratado

A administração manual de redes WireGuard pode tornar-se difícil quando existem vários servidores, grupos, utilizadores e peers. O projeto procura responder a esse problema com:

- gestão centralizada de servidores WireGuard;
- criação e manutenção de redes, grupos e peers;
- geração de configurações e QR codes para clientes;
- modelo de permissões por perfil;
- logs de auditoria;
- agente Linux que aplica tarefas no servidor VPN;
- observação de estado e métricas operacionais.

## 3. Organização Técnica

O sistema está dividido em quatro áreas principais:

| Área | Responsabilidade |
| --- | --- |
| `frontend/` | Interface web de administração e utilização. |
| `backend/` | API REST, autenticação, autorização, regras de negócio e auditoria. |
| `linuxagent/` | Serviço instalado no servidor WireGuard para executar tarefas controladas. |
| `db/` | Estrutura MariaDB e apoio ao ambiente de desenvolvimento. |

## 4. Critérios de Publicação

Este repositório público deve conter apenas o necessário para compreender, instalar e evoluir o projeto. Ficam excluídos ficheiros locais, segredos, perfis WireGuard reais, backups, coleções de teste com tokens e documentação experimental.

Os exemplos de configuração usam placeholders. Cada instalação deve criar os seus próprios ficheiros `.env` e segredos fora do controlo de versões.
