#!/usr/bin/env bash
# Runs one command on the Spark without endangering WanGP.
# Usage: guard.sh NAME MAX_SECONDS command...
# Refuses to start while the GPU is busy or memory is short. Stops the command when available memory,
# temperature, the clock cap or the time limit is crossed. Writes runs/NAME.csv every second and runs/NAME.peak.
# The heat limit is 80 C, below serve.sh (pause 84 C, stop 88 C): at 88 C WanGP's own guard stops WanGP too.
set -uo pipefail
NAME=$1; MAX_S=$2; shift 2
R=$HOME/minimax-music3; mkdir -p "$R/runs"
START_AVAIL_GB=${START_AVAIL_GB:-50}; MIN_AVAIL_GB=${MIN_AVAIL_GB:-35}
MAX_GPU_C=${MAX_GPU_C:-80}; MAX_SOC_C=${MAX_SOC_C:-80}; MAX_CLK=${MAX_CLK:-2050}; BUSY_PCT=${BUSY_PCT:-5}
LOG=$R/runs/$NAME.log; TEL=$R/runs/$NAME.csv; PEAK=$R/runs/$NAME.peak
say(){ echo "$(date -u +%H:%M:%SZ) $*" | tee -a "$LOG"; }
avail(){ awk '/MemAvailable/{print int($2/1048576)}' /proc/meminfo; }
gpu(){ timeout 5 nvidia-smi --query-gpu=utilization.gpu,temperature.gpu,power.draw,clocks.gr --format=csv,noheader,nounits | tr -d ' '; }
# WanGP rendering shows as GPU use; sample for 5 s so a short gap between its steps is not mistaken for idle.
for _ in 1 2 3 4 5; do U=$(gpu | cut -d, -f1); [ "${U:-0}" -gt "$BUSY_PCT" ] && { say "REFUSE: GPU busy (${U}%), WanGP may be rendering"; exit 3; }; sleep 1; done
A=$(avail); [ "$A" -lt "$START_AVAIL_GB" ] && { say "REFUSE: only ${A} GB available, need ${START_AVAIL_GB}"; exit 3; }
[ -z "$(docker ps -q --filter name=qwen4-vllm)" ] || { say "REFUSE: qwen4-vllm is running"; exit 3; }
say "START $NAME limit ${MAX_S}s avail ${A}GB: $*"
setsid "$@" >> "$LOG" 2>&1 < /dev/null & P=$!
echo "utc,secs,gpu_pct,gpu_c,gpu_w,gpu_mhz,soc_c,avail_gb" > "$TEL"
T0=$(date +%s); MINA=$A; MAXC=0; MAXS=0; MAXW=0; CLKBAD=0; WHY=""
while kill -0 $P 2>/dev/null; do
  G=$(gpu); G=${G:-0,0,0,0}; IFS=, read -r GU GC GW GM <<< "$G"
  S=$(( $(cat /sys/class/thermal/thermal_zone*/temp | sort -n | tail -1) / 1000 )); A=$(avail); E=$(( $(date +%s) - T0 ))
  echo "$(date -u +%H:%M:%S),$E,$GU,$GC,$GW,$GM,$S,$A" >> "$TEL"
  [ "$A" -lt "$MINA" ] && MINA=$A; [ "${GC%.*}" -gt "$MAXC" ] 2>/dev/null && MAXC=${GC%.*}; [ "$S" -gt "$MAXS" ] && MAXS=$S
  awk -v a="$GW" -v b="$MAXW" 'BEGIN{exit !(a>b)}' 2>/dev/null && MAXW=$GW
  W=""
  [ "$A" -lt "$MIN_AVAIL_GB" ] && W="only ${A}GB available"
  [ "${GC%.*}" -ge "$MAX_GPU_C" ] 2>/dev/null && W="GPU ${GC}C"; [ "$S" -ge "$MAX_SOC_C" ] && W="SoC ${S}C"
  [ "$GM" -gt "$MAX_CLK" ] 2>/dev/null && CLKBAD=$((CLKBAD+1)) || CLKBAD=0; [ $CLKBAD -ge 3 ] && W="clock cap not in force (${GM}MHz)"
  [ "$E" -ge "$MAX_S" ] && W="time limit ${MAX_S}s"
  if [ -n "$W" ]; then WHY=$W; say "GUARD STOP: $W"; kill -TERM -- -$P; sleep 5; kill -KILL -- -$P 2>/dev/null; break; fi
  sleep 1
done
wait $P; RC=$?; E=$(( $(date +%s) - T0 ))
echo "name=$NAME exit=$RC secs=$E min_avail_gb=$MINA max_gpu_c=$MAXC max_soc_c=$MAXS max_gpu_w=$MAXW stopped_by=${WHY:-none}" | tee "$PEAK" | tee -a "$LOG"
exit $RC
