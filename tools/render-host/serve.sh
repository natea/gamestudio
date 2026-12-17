#!/usr/bin/env bash
# Runs the WanGP web interface on this machine only, with the same guards as guarded.sh. Stop it with: serve.sh stop
# Reach it from another computer with an SSH tunnel: ssh -N -L 7860:127.0.0.1:7860 spark
set -uo pipefail
R=$HOME/wangp; PORT=${PORT:-7860}; PIDFILE=$R/runs/serve.pid
MIN_AVAIL_GB=${MIN_AVAIL_GB:-20}; MAX_GPU_C=${MAX_GPU_C:-80}; MAX_SOC_C=${MAX_SOC_C:-88}; MAX_CLK=${MAX_CLK:-2050}
if [ "${1:-}" = stop ]; then
  # Look for the process itself: the pid file can be missing, and a stop that does nothing leaves old code running.
  P=$(pgrep -o -u "$(id -u)" -f "^$R/venv/bin/python -u wgp.py --server-port $PORT ") || { echo "not running"; rm -f "$PIDFILE"; exit 0; }
  G=$(ps -o pgid= -p "$P" | tr -d ' '); kill -TERM -- "-$G"; kill -CONT -- "-$G" 2>/dev/null
  for _ in $(seq 15); do pgrep -g "$G" >/dev/null || { echo "stopped"; rm -f "$PIDFILE"; exit 0; }; sleep 1; done
  kill -KILL -- "-$G"; sleep 2; rm -f "$PIDFILE"  # WanGP can ignore the polite signal; jobs are saved and continue after a restart
  pgrep -g "$G" >/dev/null && { echo "still running (process group $G)"; exit 1; }; echo "stopped (forced)"; exit 0
fi
[ -z "$(docker ps -q --filter name=qwen4-vllm)" ] || { echo "ABORT: qwen4-vllm is running"; exit 2; }
ss -ltn | grep -q "127.0.0.1:$PORT " && { echo "ABORT: port $PORT is in use"; exit 2; }
T=$(date +%Y%m%d-%H%M%S); LOG=$R/runs/serve-$T.log; TEL=$R/runs/serve-$T.csv; mkdir -p "$R/runs"; echo "log $LOG"
say(){ echo "$(date -u +%H:%M:%SZ) $*" | tee -a "$LOG"; }
cd "$R/WanGP"; say "START web interface on 127.0.0.1:$PORT"
GRADIO_ANALYTICS_ENABLED=False setsid "$R/venv/bin/python" -u wgp.py --server-port "$PORT" --output-dir "$R/outputs" --deepy-sessions-dir "$R/deepy-sessions" < /dev/null >> "$LOG" 2>&1 & P=$!
echo $P > "$PIDFILE"; echo "utc,gpu_c,gpu_w,gpu_mhz,soc_max_c,avail_gb" > "$TEL"; CLKBAD=0; PAUSED=0
while kill -0 $P 2>/dev/null; do
  G=$(timeout 5 nvidia-smi --query-gpu=temperature.gpu,power.draw,clocks.gr --format=csv,noheader,nounits | tr -d ' '); G=${G:-0,0,0}
  S=$(( $(cat /sys/class/thermal/thermal_zone*/temp | sort -n | tail -1) / 1000 )); A=$(awk '/MemAvailable/{print int($2/1048576)}' /proc/meminfo)
  echo "$(date -u +%H:%M:%S),$G,$S,$A" >> "$TEL"; sync "$TEL" "$LOG"
  W=""; C=${G%%,*}; M=${G##*,}
  [ "$C" -ge "$MAX_GPU_C" ] 2>/dev/null && W="GPU ${C}C"; [ "$S" -ge "$MAX_SOC_C" ] && W="SoC ${S}C"; [ "$A" -lt "$MIN_AVAIL_GB" ] && W="only ${A}GB available"
  [ "$M" -gt "$MAX_CLK" ] 2>/dev/null && CLKBAD=$((CLKBAD+1)) || CLKBAD=0; [ $CLKBAD -ge 3 ] && W="clock cap not in force (${M}MHz)"
  if [ -n "$W" ]; then say "GUARD STOP: $W"; kill -TERM -- -$P; kill -CONT -- -$P; sleep 5; kill -KILL -- -$P 2>/dev/null; fi
  # Cool down by pausing the job instead of losing it; the stop limits above still apply.
  if [ $PAUSED = 0 ] && [ "$S" -ge "${PAUSE_SOC_C:-84}" ]; then kill -STOP -- -$P; PAUSED=1; PAUSES=$((${PAUSES:-0}+1)); fi
  if [ $PAUSED = 1 ] && [ "$S" -le "${RESUME_SOC_C:-76}" ]; then kill -CONT -- -$P; PAUSED=0; fi
  sleep 1
done
wait $P; say "EXIT=$? pauses=${PAUSES:-0}"
