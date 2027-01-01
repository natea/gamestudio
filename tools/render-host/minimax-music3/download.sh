#!/usr/bin/env bash
# Downloads MiniMax-Music3 at the revision MiniMax deploy guide pins, anonymously (own HF_HOME, no token).
set -uo pipefail
cd ~/minimax-music3
export HF_HOME=$PWD/.hf HF_HUB_DISABLE_TELEMETRY=1 HF_HUB_ENABLE_HF_TRANSFER=0
df -h ~ | tail -1
date -u; /usr/bin/time -v timeout 10800 ionice -c3 nice -n 10 .venv-sglang/bin/hf download MiniMaxAI/MiniMax-Music3 --revision fbdf52fbaaca799592917417eb05f1899f1255ec --local-dir weights/MiniMax-Music3-fbdf52f
echo rc=$?; date -u; du -sb weights/MiniMax-Music3-fbdf52f; df -h ~ | tail -1
