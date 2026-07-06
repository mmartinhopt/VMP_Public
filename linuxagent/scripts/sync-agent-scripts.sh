#!/usr/bin/env bash
# Valida e instala os scripts operacionais do agente no diretório de executáveis do sistema.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TARGET_BIN="${TARGET_BIN:-/usr/local/bin}"

log() {
  local ts
  ts="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
  echo "${ts} [sync-agent-scripts] $*"
}

scripts=("${SCRIPT_DIR}"/wg-agent-*)

if [[ ! -e "${scripts[0]}" ]]; then
  echo "No wg-agent-* scripts found in ${SCRIPT_DIR}" >&2
  exit 1
fi

log "Validating bash syntax"
# O relatório de métricas é validado pela execução Node; os restantes ficheiros usam sintaxe Bash.
for script in "${scripts[@]}"; do
  if [[ -f "$script" && "$(basename "$script")" != "wg-agent-show-metrics" ]]; then
    bash -n "$script"
  fi
done

log "Installing ${#scripts[@]} scripts into ${TARGET_BIN}"
sudo install -d -m 755 "$TARGET_BIN"
sudo install -m 755 "${scripts[@]}" "$TARGET_BIN/"

log "Installed scripts:"
for script in "${scripts[@]}"; do
  printf '  %s/%s\n' "$TARGET_BIN" "$(basename "$script")"
done

log "Done"
