# Agente Linux

## 1. Objetivo

O agente Linux é um serviço Node.js/TypeScript instalado nos servidores WireGuard. Não expõe API pública; comunica apenas para fora com o backend, recolhe métricas, recebe tarefas e aplica alterações através de scripts locais controlados.

## 2. Stack

- Node.js 18+
- TypeScript
- WireGuard e `wg-quick`
- systemd
- Bash
- iproute2, iptables e UFW quando disponível

## 3. Configuração

O agente lê a configuração indicada por `WG_AGENT_CONFIG`.

Caminho padrão em produção:

```text
/etc/wg-agent/config.json
```

Exemplo:

```json
{
  "backendUrl": "https://api.exemplo.com",
  "syncIntervalSeconds": 10,
  "secretPath": "/etc/wg-agent/secret",
  "logPath": "/var/log/wg-agent/agent.log",
  "scriptsDir": "/usr/local/bin",
  "stateDir": "/var/lib/wg-agent",
  "peerOnlineSeconds": 180
}
```

O segredo do agente deve existir em `secretPath`. O backend guarda apenas o hash.

## 4. Comandos

```bash
cd linuxagent
npm install
npm run build
npm run start
npm run metrics
```

Modo de desenvolvimento:

```bash
cd linuxagent
cp config/config.dev.example.json config/config.local.json
printf '%s\n' 'SEU_SECRET_AQUI' > config/secret.local
chmod 600 config/secret.local
mkdir -p logs state
WG_AGENT_CONFIG=./config/config.local.json npm run start
```

## 5. Estrutura

```text
linuxagent/
  src/       ciclo principal, métricas, WireGuard e execução de tarefas
  scripts/   comandos privilegiados instalados em /usr/local/bin
  systemd/   unidade do serviço wg-agent
  config/    exemplos de configuração
```

## 6. Scripts Operacionais

Os scripts `wg-agent-*` são instalados em `/usr/local/bin` e executados via `sudo` pelo agente.

Responsabilidades principais:

- criar, sincronizar, ativar, desativar, recarregar, reiniciar e remover redes;
- criar, atualizar e remover peers;
- garantir routing, NAT e regras de firewall;
- recolher estado WireGuard;
- gerar relatório local de métricas.

Permissão sudoers recomendada:

```sudoers
wg-agent ALL=(root) NOPASSWD: /usr/local/bin/wg-agent-*
```

## 7. Regras Operacionais

- O backend é a fonte de verdade.
- O agente aplica apenas tarefas recebidas e reporta resultados.
- Chaves e configurações sensíveis são guardadas com permissões restritas.
- UFW é opcional; quando está ativo, os scripts tentam abrir ou fechar portas UDP automaticamente.
- Alterações completas de rede usam backup e rollback quando a aplicação falha.

## 8. Documentação Relacionada

- [Instalação do agente Linux](../operacao/instalacao-linuxagent.md)
- [Enquadramento académico](../enquadramento-academico.md)
