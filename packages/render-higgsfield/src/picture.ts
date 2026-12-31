import { crc32, deflateSync, inflateSync } from "node:zlib";

interface Picture {
  width: number;
  height: number;
  /** Red, green, blue and alpha for every pixel. */
  pixels: Uint8Array;
}

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
/** How far a color may be from the background and still be cleared, and where the soft edge ends. */
const NEAR = 28;
const FAR = 90;

/**
 * Finishing for makers that can't do it themselves: clear the plain background, then shrink to the longest side.
 * A picture that is not a plain 8-bit PNG is returned as it came, and the studio's own checks then decide.
 */
export function finish(data: Uint8Array, wanted: { cutout?: boolean; longest?: number }): Uint8Array {
  let picture = read(data);
  if (!picture) return data;
  const small = !wanted.longest || Math.max(picture.width, picture.height) <= wanted.longest;
  // A model that already cleared the background did it better than a cutout by color can.
  const cut = wanted.cutout === true && !seeThrough(picture);
  if (!cut && small) return data;
  if (cut) cutout(picture);
  if (!small) picture = shrink(picture, wanted.longest!);
  return write(picture);
}

function seeThrough({ pixels }: Picture) {
  for (let at = 3; at < pixels.length; at += 4) if (pixels[at]! < 255) return true;
  return false;
}

/** Clears what is connected to the border and has the border's color. Closed holes inside the subject stay filled. */
function cutout({ width, height, pixels }: Picture) {
  const border: number[] = [];
  for (let x = 0; x < width; x++) border.push(x, (height - 1) * width + x);
  for (let y = 1; y < height - 1; y++) border.push(y * width, y * width + width - 1);
  const middle = (channel: number) => border.map((at) => pixels[at * 4 + channel]!).sort((a, b) => a - b)[border.length >> 1]!;
  const back = [middle(0), middle(1), middle(2)] as const;
  const distance = (at: number) =>
    Math.max(Math.abs(pixels[at * 4]! - back[0]), Math.abs(pixels[at * 4 + 1]! - back[1]), Math.abs(pixels[at * 4 + 2]! - back[2]));
  const seen = new Uint8Array(width * height);
  const cleared: number[] = [];
  const edge: number[] = [];
  const look = (at: number) => {
    if (seen[at]) return;
    seen[at] = 1;
    (distance(at) <= NEAR ? cleared : edge).push(at);
  };
  border.forEach(look);
  // The list grows while it is read, until everything connected to the border was looked at.
  for (let next = 0; next < cleared.length; next++) {
    const at = cleared[next]!;
    const x = at % width;
    if (x > 0) look(at - 1);
    if (x < width - 1) look(at + 1);
    if (at >= width) look(at - width);
    if (at < width * (height - 1)) look(at + width);
  }
  // One flat color all over has no subject. Left as it is, the studio's checks refuse it.
  if (cleared.length === width * height) return;
  // The pixels around the subject are a mix with the background: take the background's part out again.
  for (const at of edge) {
    const share = Math.min(1, distance(at) / FAR);
    for (let channel = 0; channel < 3; channel++) {
      const color = (pixels[at * 4 + channel]! - back[channel]! * (1 - share)) / share;
      pixels[at * 4 + channel] = Math.min(255, Math.max(0, Math.round(color)));
    }
    pixels[at * 4 + 3] = Math.round(pixels[at * 4 + 3]! * share);
  }
  for (const at of cleared) pixels.fill(0, at * 4, at * 4 + 4);
}

/** Every new pixel is the average of the ones it covers, weighed by how solid they are, so edges get no halo. */
function shrink(from: Picture, longest: number): Picture {
  const scale = longest / Math.max(from.width, from.height);
  const width = Math.max(1, Math.round(from.width * scale));
  const height = Math.max(1, Math.round(from.height * scale));
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const top = Math.floor((y * from.height) / height);
    const bottom = Math.max(top + 1, Math.floor(((y + 1) * from.height) / height));
    for (let x = 0; x < width; x++) {
      const left = Math.floor((x * from.width) / width);
      const right = Math.max(left + 1, Math.floor(((x + 1) * from.width) / width));
      let [red, green, blue, alpha] = [0, 0, 0, 0];
      for (let v = top; v < bottom; v++)
        for (let u = left; u < right; u++) {
          const at = (v * from.width + u) * 4;
          const solid = from.pixels[at + 3]!;
          red += from.pixels[at]! * solid;
          green += from.pixels[at + 1]! * solid;
          blue += from.pixels[at + 2]! * solid;
          alpha += solid;
        }
      if (alpha)
        pixels.set(
          [red / alpha, green / alpha, blue / alpha, alpha / ((bottom - top) * (right - left))].map(Math.round),
          (y * width + x) * 4,
        );
    }
  }
  return { width, height, pixels };
}

/** Reads an 8-bit RGB or RGBA picture. Null for any other kind of file. */
function read(data: Uint8Array): Picture | null {
  const file = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  if (file.length < 33 || !file.subarray(0, 8).equals(SIGNATURE)) return null;
  const width = file.readUInt32BE(16);
  const height = file.readUInt32BE(20);
  const channels = file[25] === 2 ? 3 : file[25] === 6 ? 4 : 0;
  if (file[24] !== 8 || !channels || file[28] || !width || !height || width * height > 64e6) return null;
  const parts: Buffer[] = [];
  for (let at = 8; at + 12 <= file.length; ) {
    const length = file.readUInt32BE(at);
    if (file.toString("latin1", at + 4, at + 8) === "IDAT") parts.push(file.subarray(at + 8, at + 8 + length));
    at += 12 + length;
  }
  const stride = width * channels;
  let raw: Buffer;
  try {
    raw = inflateSync(Buffer.concat(parts), { maxOutputLength: (stride + 1) * height + 1024 });
  } catch {
    return null;
  }
  if (raw.length < (stride + 1) * height) return null;
  const pixels = new Uint8Array(width * height * 4).fill(255);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1);
    const filter = raw[start];
    const line = new Uint8Array(raw.subarray(start + 1, start + 1 + stride));
    for (let i = 0; i < stride; i++) {
      const left = i >= channels ? line[i - channels]! : 0;
      const up = previous[i]!;
      if (filter === 1) line[i]! += left;
      else if (filter === 2) line[i]! += up;
      else if (filter === 3) line[i]! += (left + up) >> 1;
      else if (filter === 4) line[i]! += paeth(left, up, i >= channels ? previous[i - channels]! : 0);
    }
    for (let x = 0; x < width; x++)
      for (let channel = 0; channel < channels; channel++) pixels[(y * width + x) * 4 + channel] = line[x * channels + channel]!;
    previous = line;
  }
  return { width, height, pixels };
}

function paeth(left: number, up: number, corner: number) {
  const guess = left + up - corner;
  const [a, b, c] = [Math.abs(guess - left), Math.abs(guess - up), Math.abs(guess - corner)];
  return a <= b && a <= c ? left : b <= c ? up : corner;
}

function write({ width, height, pixels }: Picture): Uint8Array {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1);
    raw[start] = 1;
    for (let i = 0; i < stride; i++) raw[start + 1 + i] = (pixels[y * stride + i]! - (i >= 4 ? pixels[y * stride + i - 4]! : 0)) & 255;
  }
  const chunk = (kind: string, body: Buffer) => {
    const named = Buffer.concat([Buffer.from(kind, "latin1"), body]);
    const out = Buffer.alloc(body.length + 12);
    out.writeUInt32BE(body.length, 0);
    named.copy(out, 4);
    out.writeUInt32BE(crc32(named), body.length + 8);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 6, 0, 0, 0], 8);
  return new Uint8Array(Buffer.concat([SIGNATURE, chunk("IHDR", head), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]));
}
