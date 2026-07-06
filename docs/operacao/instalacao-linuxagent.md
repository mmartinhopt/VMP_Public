# Instalação do Agente Linux

Este guia descreve a instalação do agente VMP num servidor WireGuard Linux.

## 1. Pré-Requisitos

- Node.js 18 ou superior.
- WireGuard e `wg-quick`.
- `iproute2` e `iptables`.
- UFW, caso se pretenda abertura e fecho automático das portas UDP.
- Permissões `sudo` para criar utilizador, instalar scripts e configurar systemd.

## 2. Instalação Automática Recomendada

O método preferido é usar o pacote gerado pela plataforma na página de servidores.

Depois de transferir e extrair o pacote no servidor:

```bash
cd /opt/wg-agent
chmod +x scripts/deploy-agent.sh
./scripts/deploy-agent.sh
```

O script:

- instala dependências necessárias em sistemas com APT;
- cria o utilizador `wg-agent`;
- instala scripts em `/usr/local/bin`;
- configura permissões `sudoers`;
- cria diretórios de configuração, estado e logs;
- instala e reinicia o serviço `wg-agent`.

## 3. Instalação Manual

Copiar o diretório do agente para o destino final:

```bash
sudo mkdir -p /opt/wg-agent
sudo rsync -a --delete /caminho/para/linuxagent/ /opt/wg-agent/
sudo chown -R root:root /opt/wg-agent
```

Instalar dependências e compilar:

```bash
cd /opt/wg-agent
npm install
npm run build
```

Criar utilizador dedicado:

```bash
sudo useradd --system --no-create-home --shell /usr/sbin/nologin wg-agent
```

Instalar scripts:

```bash
sudo install -m 755 /opt/wg-agent/scripts/wg-agent-* /usr/local/bin/
```

Configurar `sudoers`:

```bash
echo "wg-agent ALL=(root) NOPASSWD: /usr/local/bin/wg-agent-*" | sudo tee /etc/sudoers.d/wg-agent
sudo chmod 440 /etc/sudoers.d/wg-agent
sudo visudo -cf /etc/sudoers.d/wg-agent
```

Criar configuração e segredo:

```bash
sudo install -d -m 700 /etc/wg-agent
sudo cp /opt/wg-agent/config/config.example.json /etc/wg-agent/config.json
sudo nano /etc/wg-agent/config.json
sudo sh -c 'printf "%s\n" "SEGREDO_DO_AGENT" > /etc/wg-agent/secret'
sudo chmod 600 /etc/wg-agent/secret
sudo chown -R wg-agent:wg-agent /etc/wg-agent
```

Criar estado e logs:

```bash
sudo install -d -m 700 /var/lib/wg-agent /var/log/wg-agent
sudo chown -R wg-agent:wg-agent /var/lib/wg-agent /var/log/wg-agent
```

Instalar systemd:

```bash
sudo cp /opt/wg-agent/systemd/wg-agent.service /etc/systemd/system/wg-agent.service
sudo systemd-analyze verify /etc/systemd/system/wg-agent.service
sudo systemctl daemon-reload
sudo systemctl enable --now wg-agent
```

Verificar:

```bash
systemctl status wg-agent
journalctl -u wg-agent -f
```

## 4. Teste a Partir do Repositório

Este modo é útil para desenvolvimento. Não deve ser usado como instalação final.

```bash
cd /home/mmartinho/VMP/linuxagent
npm install
npm run build
cp config/config.dev.example.json config/config.local.json
printf '%s\n' 'SEGREDO_DO_AGENT' > config/secret.local
chmod 600 config/secret.local
mkdir -p logs state
```

Instalar scripts operacionais:

```bash
sudo install -m 755 /home/mmartinho/VMP/linuxagent/scripts/wg-agent-* /usr/local/bin/
```

Permitir execução dos scripts ao utilizador atual:

```bash
echo "$USER ALL=(root) NOPASSWD: /usr/local/bin/wg-agent-*" | sudo tee /etc/sudoers.d/wg-agent-dev
sudo chmod 440 /etc/sudoers.d/wg-agent-dev
sudo visudo -cf /etc/sudoers.d/wg-agent-dev
```

Arrancar manualmente:

```bash
WG_AGENT_CONFIG=/home/mmartinho/VMP/linuxagent/config/config.local.json node dist/main.js
```

## 5. Métricas Locais

```bash
cd /home/mmartinho/VMP/linuxagent
WG_AGENT_CONFIG=/home/mmartinho/VMP/linuxagent/config/config.local.json ./scripts/wg-agent-show-metrics
```

## 6. Logs

- Serviço: `journalctl -u wg-agent`
- Agente: `/var/log/wg-agent/agent.log`
- Scripts: `/var/log/wg-agent/agent-scripts.log`

## 7. Regras Importantes

- O agente não expõe portas públicas.
- O segredo do agente deve ser tratado como credencial sensível.
- Os scripts devem permanecer em `/usr/local/bin` se a configuração `sudoers` usar esse caminho.
- UFW é opcional; quando está ativo, os scripts tentam abrir e fechar as portas UDP das redes.
- Alterações de rede completas usam backup e rollback para reduzir o risco de deixar uma interface inválida.
