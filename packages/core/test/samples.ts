import { deflateSync } from "node:zlib";

/** A small PNG. Clear pixels surround the subject unless solid is set. */
export function png(width = 64, height = 64, solid = false): Uint8Array {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const inside = x > width / 4 && x < (width * 3) / 4 && y > height / 4;
      raw.set([200, 80, 40, solid || inside ? 255 : 0], y * (width * 4 + 1) + 1 + x * 4);
    }
  const chunk = (kind: string, data: Uint8Array) => {
    const body = Buffer.concat([Buffer.from(kind), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(Bun.hash.crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 6], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]),
    chunk("IHDR", head),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** A GLB with that many triangles. cut drops the end of its data. */
export function glb(triangles = 12, cut = false): Uint8Array {
  const data = Buffer.alloc(triangles * 36);
  for (let i = 0; i < triangles * 9; i++) data.writeFloatLE(Math.sin(i), i * 4);
  const json = Buffer.from(
    JSON.stringify({
      asset: { version: "2.0" },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ mesh: 0 }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
      accessors: [{ bufferView: 0, componentType: 5126, count: triangles * 3, type: "VEC3", min: [-1, -1, -1], max: [1, 1, 1] }],
      bufferViews: [{ buffer: 0, byteLength: data.length }],
      buffers: [{ byteLength: data.length }],
    }),
  );
  const padded = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
  const head = Buffer.alloc(20);
  head.write("glTF");
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(28 + padded.length + data.length, 8);
  head.writeUInt32LE(padded.length, 12);
  head.write("JSON", 16);
  const bin = Buffer.alloc(8);
  bin.writeUInt32LE(data.length, 0);
  bin.write("BIN\0", 4);
  const whole = Buffer.concat([head, padded, bin, data]);
  return cut ? whole.subarray(0, whole.length - 20) : whole;
}

export function wav(seconds = 1, rate = 8000): Uint8Array {
  const data = Buffer.alloc(seconds * rate * 2);
  for (let i = 0; i < seconds * rate; i++) data.writeInt16LE(Math.round(Math.sin(i / 3) * 8000), i * 2);
  const head = Buffer.alloc(44);
  head.write("RIFF");
  head.writeUInt32LE(36 + data.length, 4);
  head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write("data", 36);
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}
