import { inflateSync } from "node:zlib";
import { type AssetType, type FileFacts, type Limits, StudioError } from "./types.ts";

const FORMATS: Record<AssetType, string[]> = {
  image: ["png", "jpg"],
  sprite: ["png"],
  texture: ["png", "jpg"],
  model: ["glb"],
  music: ["ogg", "wav", "mp3"],
  sfx: ["ogg", "wav", "mp3"],
  voice: ["ogg", "wav", "mp3"],
};

/** Read a file's real format and properties from its bytes, never from its name. */
export function inspect(data: Uint8Array): FileFacts {
  const b = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  const bytes = b.length;
  try {
    if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { format: "png", bytes, ...png(b) };
    if (b[0] === 0xff && b[1] === 0xd8) return { format: "jpg", bytes, transparent: false, ...jpg(b) };
    const tag = b.toString("latin1", 0, 4);
    if (tag === "glTF") return { format: "glb", bytes, ...glb(b) };
    if (tag === "RIFF" && b.toString("latin1", 8, 12) === "WAVE") return { format: "wav", bytes, seconds: wav(b) };
    if (tag === "OggS") return { format: "ogg", bytes, seconds: ogg(b) };
    if (tag.startsWith("ID3") || (b[0] === 0xff && (b[1]! & 0xe0) === 0xe0)) return { format: "mp3", bytes, seconds: mp3(b) };
  } catch (error) {
    throw new StudioError(
      `The file is damaged: ${error instanceof StudioError ? error.message : "it ends too early or has invalid data"}.`,
    );
  }
  throw new StudioError("The file type is not supported.");
}

/** Problems that keep a file out of the game. Empty means it passes. */
export function check(type: AssetType, facts: FileFacts, limits: Limits): string[] {
  const problems: string[] = [];
  if (!FORMATS[type].includes(facts.format)) problems.push(`A ${type} must be ${FORMATS[type].join(" or ")}, but this is ${facts.format}.`);
  if (facts.bytes > limits.maxBytes) problems.push(`The file is ${mb(facts.bytes)}, over the ${mb(limits.maxBytes)} limit.`);
  if (limits.maxWidth && (facts.width ?? 0) > limits.maxWidth)
    problems.push(`It is ${facts.width} pixels wide, over the ${limits.maxWidth} limit.`);
  if (limits.maxHeight && (facts.height ?? 0) > limits.maxHeight)
    problems.push(`It is ${facts.height} pixels high, over the ${limits.maxHeight} limit.`);
  if (limits.transparent && !facts.transparent) problems.push("It needs a transparent background, but its background is solid.");
  if (limits.maxTriangles && (facts.triangles ?? 0) > limits.maxTriangles)
    problems.push(`It has ${facts.triangles} triangles, over the ${limits.maxTriangles} limit.`);
  if (limits.minSeconds && (facts.seconds ?? 0) < limits.minSeconds)
    problems.push(`It lasts ${(facts.seconds ?? 0).toFixed(2)} s, shorter than ${limits.minSeconds} s.`);
  if (limits.maxSeconds && (facts.seconds ?? 0) > limits.maxSeconds)
    problems.push(`It lasts ${(facts.seconds ?? 0).toFixed(2)} s, longer than ${limits.maxSeconds} s.`);
  return problems;
}

const mb = (bytes: number) => `${(bytes / 1048576).toFixed(1)} MB`;

function png(b: Buffer) {
  const width = b.readUInt32BE(16);
  const height = b.readUInt32BE(20);
  const [depth, color, , , interlace] = [b[24], b[25]!, 0, 0, b[28]];
  const idat: Buffer[] = [];
  let hasTrns = false;
  let ended = false;
  for (let at = 8; at + 8 <= b.length; ) {
    const length = b.readUInt32BE(at);
    const kind = b.toString("latin1", at + 4, at + 8);
    if (at + 12 + length > b.length) throw new StudioError("the picture is cut off");
    if (kind === "IDAT") idat.push(b.subarray(at + 8, at + 8 + length));
    if (kind === "tRNS") hasTrns = true;
    if (kind === "IEND") ended = true;
    at += 12 + length;
  }
  if (!ended || !idat.length) throw new StudioError("the picture is cut off");
  if (color !== 6 && color !== 4) return { width, height, transparent: hasTrns };
  if (depth !== 8 || interlace) return { width, height, transparent: true };
  return { width, height, transparent: hasClearBorder(inflateSync(Buffer.concat(idat)), width, height, color === 6 ? 4 : 2) };
}

/** An alpha channel alone proves nothing: a cutout must leave a real share of the picture clear. */
function hasClearBorder(raw: Buffer, width: number, height: number, channels: number) {
  const stride = width * channels;
  if (raw.length < (stride + 1) * height) throw new StudioError("the picture is cut off");
  let previous = Buffer.alloc(stride);
  let clear = 0;
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1);
    const filter = raw[start];
    const line = Buffer.from(raw.subarray(start + 1, start + 1 + stride));
    for (let i = 0; i < stride; i++) {
      const left = i >= channels ? line[i - channels]! : 0;
      const up = previous[i]!;
      const corner = i >= channels ? previous[i - channels]! : 0;
      let guess = 0;
      if (filter === 1) guess = left;
      else if (filter === 2) guess = up;
      else if (filter === 3) guess = (left + up) >> 1;
      else if (filter === 4) {
        const p = left + up - corner;
        const [pa, pb, pc] = [Math.abs(p - left), Math.abs(p - up), Math.abs(p - corner)];
        guess = pa <= pb && pa <= pc ? left : pb <= pc ? up : corner;
      }
      line[i] = (line[i]! + guess) & 255;
    }
    for (let x = channels - 1; x < stride; x += channels) if (line[x]! < 16) clear++;
    previous = line;
  }
  return clear / (width * height) > 0.02;
}

function jpg(b: Buffer) {
  for (let at = 2; at < b.length; ) {
    if (b[at] !== 0xff) throw new StudioError("the picture has invalid data");
    const marker = b[at + 1]!;
    if (marker === 0xff) {
      at++;
      continue;
    }
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
      return { width: b.readUInt16BE(at + 7), height: b.readUInt16BE(at + 5) };
    at += 2 + b.readUInt16BE(at + 2);
  }
  throw new StudioError("the picture has no size");
}

interface Gltf {
  accessors?: { count: number; bufferView?: number }[];
  bufferViews?: { byteOffset?: number; byteLength: number }[];
  meshes?: { primitives: { mode?: number; indices?: number; attributes: Record<string, number> }[] }[];
}

function glb(b: Buffer) {
  if (b.readUInt32LE(4) !== 2) throw new StudioError("it is not glTF version 2");
  if (b.readUInt32LE(8) !== b.length) throw new StudioError("the model is cut off");
  const length = b.readUInt32LE(12);
  const json = JSON.parse(b.toString("utf8", 20, 20 + length)) as Gltf;
  const binary = 20 + length < b.length ? b.readUInt32LE(20 + length) : 0;
  for (const view of json.bufferViews ?? [])
    if ((view.byteOffset ?? 0) + view.byteLength > binary) throw new StudioError("the model is missing data");
  let triangles = 0;
  for (const mesh of json.meshes ?? [])
    for (const part of mesh.primitives) {
      const accessor = json.accessors?.[part.indices ?? part.attributes.POSITION ?? -1];
      if (!accessor) throw new StudioError("the model is missing data");
      triangles += (part.mode ?? 4) === 4 ? accessor.count / 3 : Math.max(0, accessor.count - 2);
    }
  if (!triangles) throw new StudioError("the model is empty");
  return { triangles: Math.round(triangles) };
}

function wav(b: Buffer) {
  let rate = 0;
  for (let at = 12; at + 8 <= b.length; ) {
    const kind = b.toString("latin1", at, at + 4);
    const size = b.readUInt32LE(at + 4);
    if (kind === "fmt ") rate = b.readUInt32LE(at + 16);
    if (kind === "data") {
      if (!rate) throw new StudioError("the sound has no format");
      return Math.min(size, b.length - at - 8) / rate;
    }
    at += 8 + size + (size % 2);
  }
  throw new StudioError("the sound is empty");
}

function ogg(b: Buffer) {
  const vorbis = b.indexOf("\x01vorbis", 0, "latin1");
  const rate = vorbis > 0 ? b.readUInt32LE(vorbis + 12) : b.includes("OpusHead") ? 48000 : 0;
  const last = b.lastIndexOf(Buffer.from("OggS"));
  if (!rate) throw new StudioError("the sound has no format");
  return Number(b.readBigUInt64LE(last + 6)) / rate;
}

/** Counts frames, so it is right for variable bit rates too. */
function mp3(b: Buffer) {
  const rates = [
    [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
    [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
  ];
  let at = b.toString("latin1", 0, 3) === "ID3" ? 10 + ((b[6]! << 21) | (b[7]! << 14) | (b[8]! << 7) | b[9]!) : 0;
  let seconds = 0;
  while (at + 4 <= b.length && b[at] === 0xff && (b[at + 1]! & 0xe0) === 0xe0) {
    const version = (b[at + 1]! >> 3) & 3;
    const modern = version === 3;
    const sampleRate = [44100, 48000, 32000][(b[at + 2]! >> 2) & 3]! / (modern ? 1 : version === 2 ? 2 : 4);
    const bitRate = rates[modern ? 0 : 1]![b[at + 2]! >> 4]! * 1000;
    if (!bitRate || !sampleRate) break;
    const samples = modern ? 1152 : 576;
    seconds += samples / sampleRate;
    at += Math.floor((samples / 8) * (bitRate / sampleRate)) + ((b[at + 2]! >> 1) & 1);
  }
  if (!seconds) throw new StudioError("the sound is empty");
  return seconds;
}

/** Sensible limits for each type, adjustable per asset. */
export function defaultLimits(type: AssetType): Limits {
  const MB = 1048576;
  switch (type) {
    case "sprite":
      return { maxBytes: 4 * MB, maxWidth: 1024, maxHeight: 1024, transparent: true };
    case "image":
    case "texture":
      return { maxBytes: 4 * MB, maxWidth: 2048, maxHeight: 2048 };
    case "model":
      return { maxBytes: 16 * MB, maxTriangles: 25000 };
    case "music":
      return { maxBytes: 12 * MB, minSeconds: 10, maxSeconds: 240 };
    case "sfx":
      return { maxBytes: 2 * MB, minSeconds: 0.15, maxSeconds: 10 };
    case "voice":
      return { maxBytes: 6 * MB, minSeconds: 0.3, maxSeconds: 60 };
  }
}
