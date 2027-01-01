/** Quieter than this at either end is silence, as in WanGP's bridge. */
const SILENCE = 10 ** (-45 / 20);
/** Kept before the first and after the last sound, and faded so the cut can't click. */
const EDGE_SECONDS = 0.02;

export interface Finish {
  /** Cut silence at both ends. Never for a loop: its ends have to meet. */
  trim: boolean;
  peakDb: number;
  /** The file is mixed to mono when it would be larger than this. */
  maxBytes?: number;
}

interface Sound {
  rate: number;
  /** One array per channel, each sample from -1 to 1. */
  channels: Float32Array[];
}

/**
 * Tidies a WAV file on this computer, which need not have ffmpeg. Returns 16-bit PCM and what was done to it.
 * A file it can't read is returned as it came.
 */
export function finish(data: Uint8Array, wanted: Finish): { data: Uint8Array; steps: string[] } {
  const sound = read(data);
  if (!sound?.channels[0]?.length) return { data, steps: [] };
  const steps: string[] = [];
  let { channels } = sound;
  const frames = channels[0]!.length;
  const level = (frame: number) => Math.max(...channels.map((channel) => Math.abs(channel[frame]!)));
  if (wanted.trim) {
    let first = 0;
    let last = frames - 1;
    while (first < frames && level(first) < SILENCE) first++;
    while (last > first && level(last) < SILENCE) last--;
    // All silence: nothing to keep, and the length check says so.
    if (first < frames) {
      const edge = Math.round(EDGE_SECONDS * sound.rate);
      const [from, to] = [Math.max(0, first - edge), Math.min(frames, last + 1 + edge)];
      if (from > 0 || to < frames) {
        channels = channels.map((channel) => channel.slice(from, to));
        const fade = Math.min(edge, Math.floor((to - from) / 2));
        for (const channel of channels)
          for (let i = 0; i < fade; i++) {
            if (from > 0) channel[i]! *= i / fade;
            if (to < frames) channel[channel.length - 1 - i]! *= i / fade;
          }
        steps.push("silence trimmed on this computer");
      }
    }
  }
  if (channels.length > 1 && wanted.maxBytes && 44 + channels[0]!.length * channels.length * 2 > wanted.maxBytes) {
    const mono = new Float32Array(channels[0]!.length);
    for (const channel of channels) for (let i = 0; i < mono.length; i++) mono[i]! += channel[i]! / channels.length;
    channels = [mono];
    steps.push("mixed to mono to fit the size limit");
  }
  let peak = 0;
  for (const channel of channels) for (const sample of channel) peak = Math.max(peak, Math.abs(sample));
  if (peak > 0) {
    const gain = 10 ** (wanted.peakDb / 20) / peak;
    for (const channel of channels) for (let i = 0; i < channel.length; i++) channel[i]! *= gain;
    steps.push(`peak set to ${wanted.peakDb} dB`);
  }
  return { data: write({ rate: sound.rate, channels }), steps };
}

/** PCM of 16, 24 or 32 bits, or 32-bit float. Anything else is not read. */
function read(data: Uint8Array): Sound | null {
  const b = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  if (b.length < 12 || b.toString("latin1", 0, 4) !== "RIFF" || b.toString("latin1", 8, 12) !== "WAVE") return null;
  let format: { float: boolean; count: number; rate: number; bytes: number } | null = null;
  for (let at = 12; at + 8 <= b.length; ) {
    const kind = b.toString("latin1", at, at + 4);
    const declared = b.readUInt32LE(at + 4);
    const left = b.length - at - 8;
    if (kind === "fmt " && left >= 16) {
      let tag = b.readUInt16LE(at + 8);
      // The extensible format keeps the real one further on.
      if (tag === 0xfffe && declared >= 26) tag = b.readUInt16LE(at + 32);
      const bits = b.readUInt16LE(at + 22);
      if (!((tag === 1 && [16, 24, 32].includes(bits)) || (tag === 3 && bits === 32))) return null;
      format = { float: tag === 3, count: b.readUInt16LE(at + 10), rate: b.readUInt32LE(at + 12), bytes: bits / 8 };
    }
    if (kind === "data") {
      if (!format?.count || !format.rate) return null;
      // A streamed file can't know its length when the header is written.
      const size = declared && declared <= left ? declared : left;
      const { float, count, rate, bytes } = format;
      const frames = Math.floor(size / (bytes * count));
      const channels = Array.from({ length: count }, () => new Float32Array(frames));
      for (let frame = 0; frame < frames; frame++)
        for (let channel = 0; channel < count; channel++) {
          const where = at + 8 + (frame * count + channel) * bytes;
          channels[channel]![frame] = float
            ? b.readFloatLE(where)
            : bytes === 2
              ? b.readInt16LE(where) / 32768
              : bytes === 3
                ? b.readIntLE(where, 3) / 8388608
                : b.readInt32LE(where) / 2147483648;
        }
      return { rate, channels };
    }
    at += 8 + declared + (declared % 2);
  }
  return null;
}

function write({ rate, channels }: Sound): Uint8Array {
  const count = channels.length;
  const frames = channels[0]!.length;
  const out = Buffer.alloc(44 + frames * count * 2);
  out.write("RIFF", 0, "latin1");
  out.writeUInt32LE(out.length - 8, 4);
  out.write("WAVEfmt ", 8, "latin1");
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(count, 22);
  out.writeUInt32LE(rate, 24);
  out.writeUInt32LE(rate * count * 2, 28);
  out.writeUInt16LE(count * 2, 32);
  out.writeUInt16LE(16, 34);
  out.write("data", 36, "latin1");
  out.writeUInt32LE(frames * count * 2, 40);
  for (let frame = 0; frame < frames; frame++)
    for (let channel = 0; channel < count; channel++) {
      const sample = Math.max(-1, Math.min(1, channels[channel]![frame]!));
      out.writeInt16LE(Math.round(sample * 32767), 44 + (frame * count + channel) * 2);
    }
  return new Uint8Array(out);
}
