#!/bin/sh
# Installs speech to text on a Linux computer with an NVIDIA card, over ssh: scripts/install-speech.sh [ssh name]
# Builds whisper.cpp there and downloads Whisper large-v3-turbo (1.6 GB). Safe to run again: finished parts are kept.
# The studio uses it from its next start.
set -eu
host=${1:-spark}
unit=$(dirname "$0")/../deploy/game-studio-speech.service

# shellcheck disable=SC2016 # The variables belong to the other computer.
ssh "$host" '
set -eu
version=v1.9.6
commit=96ec4d9823e9d0211944172da35f9f29134af990
model=https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-large-v3-turbo.bin
sum=1fc70f774d38eb169993ac391eea357ef47c88757ef72ee5943879b7e8e2bc69

folder=$HOME/game-studio/speech
units=$HOME/.config/systemd/user
mkdir -p "$folder" "$units"
cat > "$units/game-studio-speech.service.new"
cd "$folder"

if [ "$(cat built 2>/dev/null)" != "$commit" ]; then
  nvcc=$(command -v nvcc || ls /usr/local/cuda/bin/nvcc 2>/dev/null) || { echo "The CUDA toolkit (nvcc) is not installed there." >&2; exit 1; }
  rm -rf source
  git -c advice.detachedHead=false clone --quiet --depth 1 --branch "$version" https://github.com/ggml-org/whisper.cpp source
  [ "$(git -C source rev-parse HEAD)" = "$commit" ] || { echo "whisper.cpp $version is not the expected commit." >&2; exit 1; }
  echo "Building whisper.cpp $version"
  { cmake -S source -B source/build -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DGGML_CUDA=ON -DCMAKE_CUDA_COMPILER="$nvcc" \
      -DCMAKE_CUDA_ARCHITECTURES=native -DWHISPER_BUILD_TESTS=OFF &&
    nice cmake --build source/build --target whisper-server -j 8; } > build.log 2>&1 || { tail -n 30 build.log >&2; exit 1; }
  mv source/build/bin/whisper-server whisper-server.new
  mv whisper-server.new whisper-server
  rm -rf source
  echo "$commit" > built
fi

if [ ! -e model.bin ]; then
  echo "Downloading the model"
  curl --fail --silent --show-error --location --continue-at - --output model.part "$model"
  echo "$sum  model.part" | sha256sum --check --quiet || { rm -f model.part; echo "The model did not arrive whole. Run this again." >&2; exit 1; }
  mv model.part model.bin
fi

mv "$units/game-studio-speech.service.new" "$units/game-studio-speech.service"
systemctl --user daemon-reload
systemctl --user enable --quiet game-studio-speech
systemctl --user restart game-studio-speech
for i in $(seq 60); do
  curl --fail --silent --output /dev/null http://127.0.0.1:4779/health && break
  [ "$i" != 60 ] || { echo "It does not answer. See why with: journalctl --user -u game-studio-speech" >&2; exit 1; }
  sleep 1
done

env=$HOME/.config/game-studio.env
if [ -e "$env" ] && ! grep -q "^GAMESTUDIO_SPEECH=" "$env"; then echo "GAMESTUDIO_SPEECH=http://127.0.0.1:4779" >> "$env"; fi
echo "Speech to text is running. The studio uses it from its next start."
' < "$unit"
