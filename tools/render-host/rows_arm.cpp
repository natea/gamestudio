// Local ARM build of WanGP's table reader (rows.inc) only. For our own use.
#include <algorithm>
#include <atomic>
#include <chrono>
#include <condition_variable>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <mutex>
#include <thread>
#include <vector>
#define CPU_LINEAR_API extern "C" __attribute__((visibility("default")))
typedef struct { uint16_t d; uint8_t qs[16]; } block_iq4_nl;
static_assert(sizeof(block_iq4_nl) == 18, "block size");
static inline float fp16(uint16_t h) { __fp16 f; memcpy(&f, &h, 2); return (float)f; }
#define GGML_CPU_FP16_TO_FP32(x) fp16(x)
static const int8_t kvalues_iq4nl_port[16] = {-127, -104, -83, -65, -49, -35, -22, -10, 1, 13, 25, 38, 53, 69, 89, 113};
static std::atomic<void *> host_stamps{nullptr};
static inline int64_t host_trace_clock() { return 0; }
static inline void host_trace(int, int64_t, int64_t) {}
#include "rows.inc"
