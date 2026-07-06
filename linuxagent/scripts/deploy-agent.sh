#!/usr/bin/env bash
# Instala ou atualiza o agente, dependências, permissões e serviço systemd no servidor.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TARGET_DIR="${TARGET_DIR:-/opt/wg-agent}"
AGENT_USER="${AGENT_USER:-wg-agent}"
SUDOERS_FILE="/etc/sudoers.d/wg-agent"
SERVICE_FILE="/etc/systemd/system/wg-agent.service"

log() {
  local ts
  ts="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
  echo "${ts} [deploy] $*"
}

install_packages() {
  # A instalação automática está limitada a sistemas baseados em APT.
  if command -v apt-get >/dev/null 2>&1; then
    sudo env DEBIAN_FRONTEND=noninteractive apt-get update
    sudo env DEBIAN_FRONTEND=noninteractive apt-get install -y ca-certificates curl gnupg iproute2 iptables wireguard wireguard-tools ufw rsync

    local node_major="0"
    if command -v node >/dev/null 2>&1; then
      node_major="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
    fi

    if [[ "${node_major}" -lt 18 ]]; then
      curl -fsSL https://deb.nodesource.com/setup_20.x | sudo bash -
      sudo env DEBIAN_FRONTEND=noninteractive apt-get install -y nodejs
    fi
    return
  fi

  echo "Gestor de pacotes nao suportado automaticamente. Instale Node.js 18+, WireGuard, wireguard-tools, UFW e rsync." >&2
  exit 1
}

ensure_agent_user() {
  if id -u "${AGENT_USER}" >/dev/null 2>&1; then
    log "User ${AGENT_USER} already exists"
    sudo usermod --shell /usr/sbin/nologin "${AGENT_USER}" || true
    return
  fi

  log "Creating ${AGENT_USER} user"
  sudo useradd --system --no-create-home --shell /usr/sbin/nologin "${AGENT_USER}"
}

backup_file() {
  local path="$1"
  if [[ -f "${path}" ]]; then
    sudo cp -a "${path}" "${path}.bak.$(date -u +%Y%m%d%H%M%S)"
  fi
}

install_config_if_present() {
  local src="$1"
  local dst="$2"
  local mode="$3"

  if [[ ! -f "${src}" ]]; then
    log "Skipping ${dst}; ${src} not present"
    return
  fi

  if [[ -f "${dst}" ]] && sudo cmp -s "${src}" "${dst}"; then
    sudo chmod "${mode}" "${dst}"
    return
  fi

  # Preserva a versão anterior antes de substituir configuração ou segredo.
  backup_file "${dst}"
  sudo install -m "${mode}" "${src}" "${dst}"
}

get_interface_cidr() {
  local conf="$1"
  grep -E '^[[:space:]]*Address[[:space:]]*=' "$conf" |
    head -n1 |
    awk -F'=' '{print $2}' |
    awk -F',' '{print $1}' |
    tr -d '[:space:]'
}

ensure_existing_wireguard_routing() {
  # Reaplica encaminhamento às interfaces já ativas após atualizar os scripts.
  shopt -s nullglob
  for conf in /etc/wireguard/*.conf; do
    local iface
    local cidr
    iface="$(basename "$conf" .conf)"
    cidr="$(get_interface_cidr "$conf")"

    if [[ -z "$cidr" ]] || ! systemctl is-active --quiet "wg-quick@${iface}"; then
      continue
    fi

    sudo /usr/local/bin/wg-agent-ensure-network-routing "$iface" "$cidr" || true
  done
  shopt -u nullglob
}

ensure_sudoers() {
  # O utilizador do serviço recebe apenas acesso aos comandos wg-agent instalados.
  log "Ensuring sudoers permissions for ${AGENT_USER}"
  printf '%s ALL=(root) NOPASSWD: /usr/local/bin/wg-agent-*\n' "${AGENT_USER}" | sudo tee "${SUDOERS_FILE}" >/dev/null
  sudo chmod 440 "${SUDOERS_FILE}"
  if command -v visudo >/dev/null 2>&1; then
    sudo visudo -cf "${SUDOERS_FILE}" >/dev/null
  fi
}

install_service() {
  log "Installing and restarting systemd service"
  sudo rm -rf /etc/systemd/system/wg-agent.service.d
  sudo install -m 644 "${TARGET_DIR}/systemd/wg-agent.service" "${SERVICE_FILE}"
  sudo systemctl daemon-reload
  sudo systemctl enable wg-agent
  sudo systemctl restart wg-agent
}

log "Deploying from ${REPO_DIR} to ${TARGET_DIR}"

log "Installing required packages"
install_packages

log "Ensuring wg-agent user"
ensure_agent_user

sudo install -d -m 755 "${TARGET_DIR}"
# Mantém a instalação alinhada com o pacote sem copiar dependências ou metadados Git.
sudo rsync -a --delete \
  --exclude "node_modules" \
  --exclude ".git" \
  "${REPO_DIR}/" "${TARGET_DIR}/"

log "Installing dependencies and building"
cd "${TARGET_DIR}"
npm install
npm run build

log "Installing scripts"
sudo install -m 755 "${TARGET_DIR}/scripts/wg-agent-*" /usr/local/bin/
ensure_existing_wireguard_routing

log "Ensuring config and secret directories"
sudo install -d -m 700 /etc/wg-agent
sudo install -d -m 700 /var/lib/wg-agent /var/log/wg-agent
install_config_if_present "${TARGET_DIR}/config/config.json" /etc/wg-agent/config.json 600
install_config_if_present "${TARGET_DIR}/config/secret" /etc/wg-agent/secret 600

ensure_sudoers

log "Setting ownership"
sudo chown -R root:root "${TARGET_DIR}"
sudo chown -R "${AGENT_USER}:${AGENT_USER}" /etc/wg-agent /var/lib/wg-agent /var/log/wg-agent

install_service

log "Deploy/install/update complete"
sudo systemctl --no-pager --full status wg-agent || true
