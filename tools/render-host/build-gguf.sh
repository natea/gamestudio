export CUDA_HOME=/usr/local/cuda-13.0 PATH=$HOME/wangp/venv/bin:/usr/local/cuda-13.0/bin:$PATH TORCH_CUDA_ARCH_LIST=12.0 MAX_JOBS=4 CUDA_VISIBLE_DEVICES=
export LLAMACPP_GGUF_CUDA_VERSION_SUFFIX=+torch210cu130py311
cd ~/wangp/build/llamacpp-gguf-cuda-1.0.33 && nice -n 15 python setup.py bdist_wheel 2>&1; echo "BUILD_EXIT=$?"; ls -la dist
