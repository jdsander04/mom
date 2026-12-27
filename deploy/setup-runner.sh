#!/usr/bin/env bash
# One-time: register this machine as the repository's deploy runner, as a user service.
# Usage: setup-runner.sh <token from GitHub > Settings > Actions > Runners > New self-hosted runner>
set -euo pipefail
token=${1:?pass the runner registration token}
dir=$HOME/actions-runner
mkdir -p "$dir" && cd "$dir"

version=$(curl -fsS https://api.github.com/repos/actions/runner/releases/latest | grep -oP '"tag_name": *"v\K[^"]+')
[ -x config.sh ] || curl -fsSL "https://github.com/actions/runner/releases/download/v$version/actions-runner-linux-x64-$version.tar.gz" | tar xz
./config.sh --unattended --url https://github.com/jdsander04/mom --token "$token" --name "$(hostname)" --labels mom-deploy --replace

mkdir -p "$HOME/.config/systemd/user"
cat > "$HOME/.config/systemd/user/github-runner.service" <<UNIT
[Unit]
Description=GitHub Actions runner (mom)
After=network-online.target

[Service]
WorkingDirectory=$dir
ExecStart=$dir/run.sh
Restart=always
# Restarting the runner must not take the containers it started with it.
KillMode=process

[Install]
WantedBy=default.target
UNIT
systemctl --user daemon-reload
systemctl --user enable --now github-runner.service
# Bring containers back after a reboot.
systemctl --user enable podman-restart.service
systemctl --user --no-pager status github-runner.service | head -5
