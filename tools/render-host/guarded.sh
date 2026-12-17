#!/usr/bin/env bash
# Runs one WanGP job with guards. Does not touch qwen4-vllm: refuses to start unless it is stopped and the GPU clock is capped.
# Usage: guarded.sh job.json|commands.deepy [max_minutes]
set -uo pipefail
R=$HOME/wangp; OUT=$R/outputs; MAX=${2:-30}; MAXVRAM=${MAXVRAM:-70}; MIN_AVAIL_GB=${MIN_AVAIL_GB:-25}; MAX_GPU_C=${MAX_GPU_C:-80}; MAX_SOC_C=${MAX_SOC_C:-88}; MAX_CLK=${MAX_CLK:-2050}
JOB=$(realpath -e "$1") || { echo "ABORT: job file not found"; exit 2; }
[ -z "$(docker ps -q --filter name=qwen4-vllm)" ] || { echo "ABORT: qwen4-vllm is running"; exit 2; }
T=$(date +%Y%m%d-%H%M%S); LOG=$R/runs/$T.log; TEL=$R/runs/$T.csv; mkdir -p $R/runs "$OUT"; echo "log $LOG"
say(){ echo "$(date -u +%H:%M:%SZ) $*" | tee -a "$LOG"; }
case "$JOB" in
  *.deepy) CMD=($R/venv/bin/python -u wgp.py --ask-deepy --output-dir "$OUT" --deepy-sessions-dir "$R/deepy-sessions"); IN=$JOB;;
  *) CMD=($R/venv/bin/python -u wgp.py --process "$JOB" --output-dir "$OUT" --verbose 1); IN=/dev/null;;
esac
# --max-vram is unusable on the Spark (NVML memory info: Not Supported); the MemAvailable guard below is the limit
cd $R/WanGP; say "START $(basename "$JOB")"
setsid timeout -k 20 "${MAX}m" "${CMD[@]}" < "$IN" >> "$LOG" 2>&1 & P=$!
echo "utc,gpu_c,gpu_w,gpu_mhz,soc_max_c,avail_gb" > "$TEL"; CLKBAD=0; PAUSED=0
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
awk -F, 'NR>1{for(i=2;i<=5;i++)if($i>m[i])m[i]=$i; if(!a||$6<a)a=$6}END{print "PEAKS gpu_c="m[2]" watts="m[3]" mhz="m[4]" soc_c="m[5]" min_avail_gb="a}' "$TEL" | tee -a "$LOG"
echo DONE | tee -a "$LOG"
