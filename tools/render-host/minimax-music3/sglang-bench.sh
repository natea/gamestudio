#!/usr/bin/env bash
# Starts SGLang-Omni with MiniMax-Music3 on one GPU, makes the clips named in CLIPS, then stops the server.
# Run under guard.sh. Usage: sglang-bench.sh TAG "frames:name frames:name ..."
set -uo pipefail
TAG=$1; CLIPS=$2
R=$HOME/minimax-music3; cd "$R"
export PATH=$R/.venv-sglang/bin:/usr/local/cuda-13.0/bin:$PATH CUDA_HOME=/usr/local/cuda-13.0 HF_HOME=$R/.hf HF_HUB_OFFLINE=1 HF_HUB_DISABLE_TELEMETRY=1 CUDA_VISIBLE_DEVICES=0
export TRITON_CACHE_DIR=$R/.triton TORCHINDUCTOR_CACHE_DIR=$R/.inductor FLASHINFER_WORKSPACE_BASE=$R/.flashinfer
MODEL=$R/weights/MiniMax-Music3-fbdf52f; PORT=${PORT:-8013}; MEMF=${MEMF:-0.2}
OUT=$R/samples/$TAG; mkdir -p "$OUT"; L=$R/runs/$TAG
t(){ date +%s.%N; }
T0=$(t)
setsid .venv-sglang/bin/sgl-omni serve --model-path "$MODEL" --model-name MiniMaxAI/MiniMax-Music3 \
  --host 127.0.0.1 --port "$PORT" --mem-fraction-static "$MEMF" ${EXTRA:-} > "$L.server.log" 2>&1 < /dev/null & S=$!
trap 'kill -TERM -- -$S 2>/dev/null; sleep 5; kill -KILL -- -$S 2>/dev/null' EXIT
# Per-process GPU memory, to see what the server itself holds.
( echo "utc,pid,used_mib" > "$L.gpu-apps.csv"; while kill -0 $S 2>/dev/null; do
    nvidia-smi --query-compute-apps=pid,used_memory --format=csv,noheader,nounits | sed "s/^/$(date -u +%H:%M:%S),/" >> "$L.gpu-apps.csv"; sleep 1; done ) &
until curl -fsS "http://127.0.0.1:$PORT/health" > /dev/null 2>&1; do
  kill -0 $S 2>/dev/null || { echo "SERVER DIED before ready"; tail -40 "$L.server.log"; exit 1; }
  sleep 2
done
T1=$(t); echo "ready_s=$(echo "$T1 - $T0" | bc)"
DESC=${DESC:-"Instrumental only, no vocals, no singing, no voice. Upbeat adventure video game background music loop at 120 BPM in C major: bright plucked synth lead, warm pad, punchy bass, light steady drums. Same energy from the first beat to the last, no intro, no fade-out, no ending, so it can repeat seamlessly."}
for clip in $CLIPS; do
  IFS=: read -r F N SEED <<< "$clip"; SEED=${SEED:-7}
  BODY=$(jq -n --arg d "$DESC" --argjson f "$F" --argjson s "$SEED" '{model:"MiniMaxAI/MiniMax-Music3", input:"[Instrumental]", instructions:$d, seed:$s, max_new_tokens:$f, response_format:"wav", stream:false}')
  W=$(curl -sS --max-time 1800 -o "$OUT/$N.wav" -w '%{http_code} %{time_total}' -H 'Content-Type: application/json' -d "$BODY" "http://127.0.0.1:$PORT/v1/audio/speech")
  echo "clip=$N seed=$SEED frames=$F http_time=$W bytes=$(stat -c %s "$OUT/$N.wav")"
  file "$OUT/$N.wav"
done
echo "total_s=$(echo "$(t) - $T0" | bc)"
