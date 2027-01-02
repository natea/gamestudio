import { expect, test } from "bun:test";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { COLORS, type Picture, pixelate, readPicture, standIn, writePicture } from "../src/index.ts";
import { png } from "./samples.ts";

const real = (name: string) => Bun.file(join(import.meta.dir, "pictures", `${name}.png`)).bytes();

function paint(width: number, height: number, color: (x: number, y: number) => number[]): Uint8Array {
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const [r = 0, g = 0, b = 0, a = 255] = color(x, y);
      pixels.set([r, g, b, a], (y * width + x) * 4);
    }
  return writePicture({ width, height, pixels });
}

const alphas = ({ pixels }: Picture) => new Set(pixels.filter((_, at) => at % 4 === 3));
function colors({ pixels }: Picture) {
  const found = new Set<string>();
  for (let at = 0; at < pixels.length; at += 4) if (pixels[at + 3]) found.add(pixels.slice(at, at + 3).join());
  return found.size;
}

/** Writes a PNG of any color type and depth from finished rows, without line filters. */
function raw(width: number, height: number, depth: number, color: number, rows: number[][], extra: [string, number[]][] = []) {
  const chunk = (kind: string, data: Uint8Array) => {
    const body = Buffer.concat([Buffer.from(kind), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length);
    body.copy(out, 4);
    out.writeUInt32BE(Bun.hash.crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([depth, color], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]),
    chunk("IHDR", head),
    ...extra.map(([kind, data]) => chunk(kind, Uint8Array.from(data))),
    chunk("IDAT", deflateSync(Buffer.from(rows.flatMap((row) => [0, ...row])))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

test("an item becomes a small square with hard edges and few colors, the same every time", async () => {
  const fox = await real("fox");
  for (const size of [16, 32] as const) {
    const { data } = pixelate(fox, "item", size);
    const small = readPicture(data)!;
    expect([small.width, small.height]).toEqual([size, size]);
    expect([...alphas(small)].sort()).toEqual([0, 255]);
    expect(colors(small)).toBeLessThanOrEqual(COLORS);
    expect(colors(small)).toBeGreaterThan(4);
    expect(pixelate(fox, "item", size).data).toEqual(data);
  }
});

test("an item on a plain background is cut out and fills the square", () => {
  const apple = paint(200, 200, (x, y) => (x >= 120 && x < 180 && y >= 30 && y < 90 ? [200, 30, 30] : [255, 255, 255]));
  const small = readPicture(pixelate(apple, "item", 16).data)!;
  const corner = (x: number, y: number) => small.pixels[(y * 16 + x) * 4 + 3];
  // The cutout takes a pixel of the edge, and everything else of the square is the apple.
  expect([corner(1, 1), corner(14, 14), corner(8, 8)]).toEqual([255, 255, 255]);
  expect(colors(small)).toBeLessThanOrEqual(COLORS);
});

test("a wide subject sits in the middle of its square", () => {
  const plank = paint(160, 160, (_, y) => (y < 40 ? [120, 80, 40] : [0, 0, 0, 0]));
  const small = readPicture(pixelate(plank, "item", 16).data)!;
  const rows = [...Array(16).keys()].filter((y) => small.pixels[(y * 16 + 8) * 4 + 3]);
  expect(rows).toEqual([6, 7, 8, 9]);
});

test("a block has no clear pixels, and a wide picture is cropped, not squeezed", () => {
  const wide = paint(300, 100, (x) => (x < 100 ? [255, 0, 0] : x < 200 ? [0, 255, 0, 90] : [0, 0, 255]));
  const small = readPicture(pixelate(wide, "block", 16).data)!;
  expect([...alphas(small)]).toEqual([255]);
  expect(colors(small)).toBe(1);
  expect([...small.pixels.slice(0, 3)]).toEqual([0, 255, 0]);
});

test("a picture that already has the size is used byte for byte", () => {
  const own = png(16, 16);
  expect(pixelate(own, "item", 16).data).toBe(own);
  expect(pixelate(own, "item", 32).data).not.toBe(own);
  expect(pixelate(own, "item", 16).problem).toBeUndefined();
});

test("pictures with lost shapes are held back, chunky ones pass", async () => {
  for (const name of ["fox", "bush", "hammer", "orb"])
    for (const size of [16, 32] as const)
      expect([name, size, pixelate(await real(name), "item", size).problem]).toEqual([name, size, undefined]);
  for (const name of ["bow", "katana"])
    expect(pixelate(await real(name), "item", 16).problem).toContain("Too little of it is left at 16×16");
});

test("an item that still has its background is held back", () => {
  const noise = paint(64, 64, (x, y) => [(x * 97 + y * 31) % 256, (x * 13 + y * 71) % 256, (x * 41) % 256]);
  expect(pixelate(noise, "item", 16).problem).toContain("background could not be removed");
});

test("nothing at all in a picture, and a file that isn't a PNG, say so", () => {
  expect(() =>
    pixelate(
      paint(64, 64, () => [0, 0, 0, 0]),
      "item",
      16,
    ),
  ).toThrow("empty");
  expect(() => pixelate(Buffer.from([0xff, 0xd8, 0xff]), "item", 16)).toThrow("Use a PNG");
});

test("only a block whose edges don't fit together gets a warning", () => {
  const stripes = paint(128, 128, (x) => ((x >> 4) % 2 ? [90, 90, 90] : [110, 110, 110]));
  const ramp = paint(128, 128, (x) => [x * 2, x * 2, x * 2]);
  const upright = paint(128, 128, (_, y) => [y * 2, y * 2, y * 2]);
  const framed = paint(128, 128, (x, y) => (Math.min(x, y, 127 - x, 127 - y) < 8 ? [40, 20, 10] : [200, 160, 90]));
  expect(pixelate(stripes, "block", 16).seam).toBeUndefined();
  expect(pixelate(framed, "block", 16).seam).toBeUndefined();
  expect(pixelate(ramp, "block", 16).seam).toBe(true);
  expect(pixelate(upright, "block", 32).seam).toBe(true);
  expect(pixelate(ramp, "item", 16).seam).toBeUndefined();
});

test("small pictures saved by pixel art programs can be read", () => {
  const palette = raw(
    4,
    2,
    2,
    3,
    [[0b00011011], [0b11100100]],
    [
      ["PLTE", [255, 0, 0, 0, 255, 0, 0, 0, 255, 9, 9, 9]],
      ["tRNS", [0]],
    ],
  );
  const read = readPicture(palette)!;
  expect([...read.pixels.slice(0, 16)]).toEqual([255, 0, 0, 0, 0, 255, 0, 255, 0, 0, 255, 255, 9, 9, 9, 255]);
  expect([...read.pixels.slice(16, 20)]).toEqual([9, 9, 9, 255]);
  expect([...readPicture(raw(2, 1, 1, 0, [[0b01000000]]))!.pixels]).toEqual([0, 0, 0, 255, 255, 255, 255, 255]);
  expect([...readPicture(raw(1, 1, 8, 4, [[70, 128]]))!.pixels]).toEqual([70, 70, 70, 128]);
  expect([...readPicture(raw(1, 1, 16, 2, [[255, 255, 0, 0, 128, 0]]))!.pixels]).toEqual([255, 0, 128, 255]);
  expect([...readPicture(raw(2, 1, 8, 2, [[1, 2, 3, 4, 5, 6]], [["tRNS", [0, 1, 0, 2, 0, 3]]]))!.pixels]).toEqual([
    1, 2, 3, 0, 4, 5, 6, 255,
  ]);
  expect(readPicture(raw(2, 1, 8, 2, [[1, 2, 3]]))).toBeNull();
});

test("stand-ins are solid, the right size, and differ by name", () => {
  const one = readPicture(standIn("ruby_sword", 16))!;
  expect([one.width, [...alphas(one)], colors(one)]).toEqual([16, [255], 3]);
  expect(readPicture(standIn("ruby_sword", 32))!.width).toBe(32);
  expect(standIn("ruby_sword", 16)).toEqual(standIn("ruby_sword", 16));
  expect(standIn("ruby_sword", 16)).not.toEqual(standIn("glow_lamp", 16));
});

test("the clear parts of a block's picture get the color of the rest", () => {
  const pixels = new Uint8Array(64 * 64 * 4);
  for (let at = 0; at < pixels.length / 2; at += 4) pixels.set([40, 160, 80, 255], at);
  const made = readPicture(pixelate(writePicture({ width: 64, height: 64, pixels }), "block", 16).data)!;
  expect(new Set(Array.from({ length: 256 }, (_, at) => made.pixels.slice(at * 4, at * 4 + 4).join()))).toEqual(new Set(["40,160,80,255"]));
});
