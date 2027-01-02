import { createHash } from "node:crypto";
import { cutout, type Picture, readPicture, seeThrough, writePicture } from "./picture.ts";
import { type PixelSize, StudioError, type TextureKind } from "./types.ts";

/** Minecraft's own items use about this many colors. */
export const COLORS = 12;
/** Below these shares an item lost its shape: how much of its area is still there, and how much of the square it fills. */
const KEPT = 0.75;
const FILLED = 0.12;
/** An item that fills the whole square has kept its background. */
const WHOLE = 0.97;
/** How different opposite edges of a block may be, from 0 to 255, and compared with neighbors inside the picture. */
const SEAM = 24;
const SEAM_TIMES = 1.5;

export interface PixelArt {
  data: Uint8Array;
  /** Why it can't be read at this size, or nothing when it can. */
  problem?: string;
  /** Opposite edges of a block don't fit together, so a wall of it shows lines. */
  seam?: true;
  /** What was measured: shares of the subject's area still there, and of the square that is filled. */
  kept: number;
  filled: number;
}

/**
 * Turns a large picture into one of 16×16 or 32×32 that looks like Minecraft's own: cut out, cropped, averaged, with hard edges and few
 * colors. The same picture always gives the same result. One that already has the size is used as it is.
 */
export function pixelate(data: Uint8Array, kind: TextureKind, size: PixelSize): PixelArt {
  const picture = readPicture(data);
  if (!picture) throw new StudioError("The picture can't be read. Use a PNG that isn't interlaced.");
  if (picture.width === size && picture.height === size)
    return { data, kept: 1, filled: solidShare(picture), ...(kind === "block" && hasSeam(picture) ? { seam: true as const } : {}) };
  if (kind === "block") {
    const small = average(picture, middleSquare(picture), size);
    fillClear(small);
    fewColors(small);
    return { data: writePicture(small), kept: 1, filled: 1, ...(hasSeam(small) ? { seam: true as const } : {}) };
  }
  if (!seeThrough(picture)) cutout(picture);
  const box = subject(picture);
  if (!box) throw new StudioError("The picture is empty.");
  const small = average(picture, box, size);
  for (let at = 0; at < small.pixels.length; at += 4)
    if (small.pixels[at + 3]! >= 128) small.pixels[at + 3] = 255;
    else small.pixels.fill(0, at, at + 4);
  const kept = stillThere(picture, box, small);
  const filled = solidShare(small);
  fewColors(small);
  const problem =
    filled >= WHOLE
      ? "Its background could not be removed, so it fills the whole square."
      : kept < KEPT || filled < FILLED
        ? `Too little of it is left at ${size}×${size}: ${kept < KEPT ? "its thin parts disappeared" : "it is too thin to fill the square"}.`
        : undefined;
  return { data: writePicture(small), kept, filled, ...(problem ? { problem } : {}) };
}

interface Square {
  left: number;
  top: number;
  side: number;
}

const middleSquare = ({ width, height }: Picture): Square => {
  const side = Math.min(width, height);
  return { left: (width - side) >> 1, top: (height - side) >> 1, side };
};

/** The smallest square around everything that is more solid than clear, with the subject in its middle. */
function subject({ width, height, pixels }: Picture): Square | null {
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (pixels[(y * width + x) * 4 + 3]! >= 128) {
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
  if (right < 0) return null;
  const side = Math.max(right - left, bottom - top) + 1;
  return { left: left - ((side - (right - left + 1)) >> 1), top: top - ((side - (bottom - top + 1)) >> 1), side };
}

/** The part of the large picture that one small pixel covers. */
const span = (start: number, side: number, size: number, at: number) => {
  const from = Math.floor((at * side) / size);
  return [start + from, start + Math.max(from + 1, Math.floor(((at + 1) * side) / size))] as const;
};

/** Every small pixel is the average of what it covers, weighed by how solid that is. Outside the picture everything is clear. */
function average(from: Picture, { left, top, side }: Square, size: number): Picture {
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const [up, down] = span(top, side, size, y);
    for (let x = 0; x < size; x++) {
      const [start, end] = span(left, side, size, x);
      const sum = [0, 0, 0];
      let alpha = 0;
      for (let v = Math.max(0, up); v < Math.min(from.height, down); v++)
        for (let u = Math.max(0, start); u < Math.min(from.width, end); u++) {
          const at = (v * from.width + u) * 4;
          const solid = from.pixels[at + 3]!;
          for (let channel = 0; channel < 3; channel++) sum[channel]! += from.pixels[at + channel]! * solid;
          alpha += solid;
        }
      if (alpha)
        pixels.set([...sum.map((one) => Math.round(one / alpha)), Math.round(alpha / ((down - up) * (end - start)))], (y * size + x) * 4);
    }
  }
  return { width: size, height: size, pixels };
}

/** A solid block has no holes: what was clear gets the average color of the rest. */
function fillClear({ pixels }: Picture) {
  const solid: number[] = [];
  for (let at = 0; at < pixels.length; at += 4) if (pixels[at + 3]) solid.push(at);
  const mean = [0, 1, 2].map((channel) => Math.round(solid.reduce((sum, at) => sum + pixels[at + channel]!, 0) / (solid.length || 1)));
  for (let at = 0; at < pixels.length; at += 4) {
    if (!pixels[at + 3]) pixels.set(mean, at);
    pixels[at + 3] = 255;
  }
}

const solidShare = ({ pixels }: Picture) => {
  let solid = 0;
  for (let at = 3; at < pixels.length; at += 4) if (pixels[at]! >= 128) solid++;
  return solid / (pixels.length / 4);
};

/** How much of the subject's area lies under a solid pixel of the small picture. */
function stillThere(from: Picture, { left, top, side }: Square, small: Picture): number {
  let all = 0;
  let kept = 0;
  for (let y = 0; y < small.height; y++) {
    const [up, down] = span(top, side, small.height, y);
    for (let x = 0; x < small.width; x++) {
      const [start, end] = span(left, side, small.width, x);
      let here = 0;
      for (let v = Math.max(0, up); v < Math.min(from.height, down); v++)
        for (let u = Math.max(0, start); u < Math.min(from.width, end); u++) if (from.pixels[(v * from.width + u) * 4 + 3]! >= 128) here++;
      all += here;
      if (small.pixels[(y * small.width + x) * 4 + 3]) kept += here;
    }
  }
  return all ? kept / all : 0;
}

type Color = [number, number, number];

/** Gives the solid pixels at most `COLORS` colors: splits the widest group of colors in two until there are enough groups. */
function fewColors({ pixels }: Picture) {
  const all: { at: number; color: Color }[] = [];
  for (let at = 0; at < pixels.length; at += 4)
    if (pixels[at + 3]) all.push({ at, color: [pixels[at]!, pixels[at + 1]!, pixels[at + 2]!] });
  if (new Set(all.map(({ color }) => color.join())).size <= COLORS) return;
  /** The channel a group differs in most, and how much all of it differs there. */
  const spread = (group: typeof all) =>
    [0, 1, 2]
      .map((channel) => {
        const values = group.map(({ color }) => color[channel]!);
        const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
        return { channel, mean, total: values.reduce((sum, value) => sum + (value - mean) ** 2, 0) };
      })
      .reduce((most, one) => (one.total > most.total ? one : most));
  const groups = [all];
  while (groups.length < COLORS) {
    const widest = groups.map((group, index) => ({ index, ...spread(group) })).reduce((most, one) => (one.total > most.total ? one : most));
    if (!widest.total) break;
    const group = groups[widest.index]!;
    const low = group.filter(({ color }) => color[widest.channel]! <= widest.mean);
    const high = group.filter(({ color }) => color[widest.channel]! > widest.mean);
    groups.splice(widest.index, 1, low, high);
  }
  for (const group of groups) {
    const color = [0, 1, 2].map((channel) => Math.round(group.reduce((sum, one) => sum + one.color[channel]!, 0) / group.length));
    for (const { at } of group) pixels.set(color, at);
  }
}

/** Whether the left and right or the top and bottom edges differ more than neighbors inside the picture do. */
function hasSeam({ width, height, pixels }: Picture): boolean {
  const between = (one: number, other: number) => {
    const clear = pixels[one * 4 + 3]! < 128;
    if (clear !== pixels[other * 4 + 3]! < 128) return 255;
    return clear ? 0 : Math.max(...[0, 1, 2].map((channel) => Math.abs(pixels[one * 4 + channel]! - pixels[other * 4 + channel]!)));
  };
  const lines = (count: number, length: number, place: (line: number, along: number) => number) => {
    const differ = (a: number, b: number) =>
      Array.from({ length }, (_, along) => between(place(a, along), place(b, along))).reduce((sum, one) => sum + one, 0) / length;
    const edge = differ(0, count - 1);
    const inside = Array.from({ length: count - 1 }, (_, line) => differ(line, line + 1)).reduce((sum, one) => sum + one, 0) / (count - 1);
    return edge > SEAM && edge > inside * SEAM_TIMES;
  };
  return lines(width, height, (x, y) => y * width + x) || lines(height, width, (y, x) => y * width + x);
}

/** A plain stand-in for a picture that isn't made yet: a bordered checkerboard, in a color that follows from its name. */
export function standIn(name: string, size: PixelSize): Uint8Array {
  const hue = createHash("sha256").update(name).digest().readUInt16BE() % 360;
  const shade = (light: number): Color => {
    const part = (n: number) => {
      const k = (n + hue / 30) % 12;
      return Math.round(255 * (light - 0.6 * Math.min(light, 1 - light) * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
    };
    return [part(0), part(8), part(4)];
  };
  const [border, dark, pale] = [shade(0.2), shade(0.45), shade(0.7)];
  const pixels = new Uint8Array(size * size * 4).fill(255);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const edge = Math.min(x, y, size - 1 - x, size - 1 - y) < size / 16;
      const check = (Math.floor((x * 4) / size) + Math.floor((y * 4) / size)) % 2;
      pixels.set(edge ? border : check ? dark : pale, (y * size + x) * 4);
    }
  return writePicture({ width: size, height: size, pixels });
}
