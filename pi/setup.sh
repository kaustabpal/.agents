#!/usr/bin/env bash
# setup.sh — bootstrap @caliper/pi on a fresh machine.
#
# After cloning ~/.agents, run this to wire the Pi package back up:
#   - installs the runtime npm deps
#   - symlinks per-user configs into ~/.pi/agent/configs/
#   - registers the local package source in ~/.pi/agent/settings.json
#
# Idempotent: safe to re-run.
#
# Usage:
#   bash setup.sh
#   bash setup.sh --skip-npm      # skip the dependency install

set -euo pipefail

SCRIPT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)
PI_CONFIG_DIR="${HOME}/.pi/agent/configs"
PI_SETTINGS="${HOME}/.pi/agent/settings.json"

RUN_NPM=1
for arg in "$@"; do
  case "$arg" in
    --skip-npm) RUN_NPM=0 ;;
    -h|--help)  sed -n '2,16p' "${BASH_SOURCE[0]}"; exit 0 ;;
    *) echo "Unknown flag: $arg" >&2; echo "Run 'bash setup.sh --help'." >&2; exit 1 ;;
  esac
done

# 1. Runtime dependencies.
if [[ "$RUN_NPM" -eq 1 ]]; then
  echo "Installing runtime deps in ${SCRIPT_DIR} ..."
  (cd "$SCRIPT_DIR" && npm install)
fi

# 2. Per-user configs the extensions read from ~/.pi/agent/configs/<name>.json.
echo "Wiring configs into ${PI_CONFIG_DIR} ..."
mkdir -p "$PI_CONFIG_DIR"
for cfg in "$SCRIPT_DIR"/configs/*.json; do
  name=$(basename "$cfg")
  target="$PI_CONFIG_DIR/$name"
  if [[ -e "$target" && ! -L "$target" ]]; then
    echo "  Skipping $name — a real file already exists at $target; leaving it."
    continue
  fi
  ln -sfn "$cfg" "$target"
  echo "  Linked $name -> $cfg"
done

# Hashline reads its configuration directly from the agent directory.
hashline_config="${PI_CONFIG_DIR%/configs}/hashline.json"
if [[ ! -e "$hashline_config" && ! -L "$hashline_config" ]]; then
  ln -s "$SCRIPT_DIR/hashline.json" "$hashline_config"
fi

# 3. Register the local package source in Pi settings (idempotent).
echo "Registering package source in ${PI_SETTINGS} ..."
PI_SETTINGS_PATH="$PI_SETTINGS" PI_PKG_PATH="$SCRIPT_DIR" node -e '
const fs = require("fs");
const path = require("path");
const settingsPath = process.env.PI_SETTINGS_PATH;
const pkgPath = process.env.PI_PKG_PATH;
let settings;
try { settings = JSON.parse(fs.readFileSync(settingsPath, "utf8")); }
catch { settings = {}; }
if (!Array.isArray(settings.packages)) settings.packages = [];
if (!settings.packages.includes(pkgPath)) {
  settings.packages.push(pkgPath);
  fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
  fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2) + "\n");
  console.log("  Added package source: " + pkgPath);
} else {
  console.log("  Package source already present: " + pkgPath);
}
'

echo "Done."
