# VMP Linux Agent

Agente Node.js/TypeScript instalado nos servidores WireGuard. Recolhe métricas, sincroniza com o backend, executa tarefas pendentes e aplica alterações através de scripts Linux controlados.

## Comandos

```bash
npm install
npm run build
npm run start
npm run metrics
```

## Configuração

O agente lê a configuração indicada por `WG_AGENT_CONFIG`. Em produção, o caminho padrão é `/etc/wg-agent/config.json` e o segredo fica em `/etc/wg-agent/secret`.

## Documentação

- [Guia do agente Linux](../docs/desenvolvimento/linuxagent.md)
- [Instalação do agente Linux](../docs/operacao/instalacao-linuxagent.md)
