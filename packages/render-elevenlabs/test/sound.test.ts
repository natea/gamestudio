import { expect, test } from "bun:test";
import { check, defaultLimits, inspect } from "@studio/core";
import { finish } from "../src/sound.ts";
import { tone } from "./fake-api.ts";

const peak = (data: Uint8Array) => {
  const b = Buffer.from(data);
  let most = 0;
  for (let at = 44; at < b.length; at += 2) most = Math.max(most, Math.abs(b.readInt16LE(at)));
  return most / 32767;
};
const channels = (data: Uint8Array) => Buffer.from(data).readUInt16LE(22);
const MINUS_3 = 10 ** (-3 / 20);

test("silence is cut from both ends and the peak is set, and the studio's checks accept the file", () => {
  const { data, steps } = finish(tone(1), { trim: true, peakDb: -3 });
  const facts = inspect(data);
  // Half a second of tone, and 20 ms kept on each side.
  expect(facts.seconds).toBeCloseTo(0.54, 2);
  expect(peak(data)).toBeCloseTo(MINUS_3, 2);
  expect(steps).toEqual(["silence trimmed on this computer", "peak set to -3 dB"]);
  expect(check("sfx", facts, defaultLimits("sfx"))).toEqual([]);
  expect(channels(data)).toBe(2);
});

test("a loop keeps its ends", () => {
  const { data, steps } = finish(tone(1), { trim: false, peakDb: -3 });
  expect(inspect(data).seconds).toBeCloseTo(1, 3);
  expect(peak(data)).toBeCloseTo(MINUS_3, 2);
  expect(steps).toEqual(["peak set to -3 dB"]);
});

test("a file over the size limit becomes mono", () => {
  const limits = defaultLimits("sfx");
  const long = tone(10, { lead: 0, tail: 0 });
  expect(finish(long, { trim: true, peakDb: -3, maxBytes: limits.maxBytes }).steps).not.toContain("mixed to mono to fit the size limit");
  const { data, steps } = finish(long, { trim: true, peakDb: -3, maxBytes: 1048576 });
  expect(steps).toContain("mixed to mono to fit the size limit");
  expect(channels(data)).toBe(1);
  expect(check("sfx", inspect(data), { ...limits, maxBytes: 1048576 })).toEqual([]);
});

test("other kinds of WAV are read, and a file that can't be read is left alone", () => {
  // 32-bit float, mono, as a streamed file that does not know its own length.
  const samples = new Float32Array(8000).map((_, i) => (i < 2000 ? 0 : Math.sin(i / 5) * 0.1));
  const head = Buffer.from(tone(0)).subarray(0, 44);
  head.writeUInt16LE(3, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(8000, 24);
  head.writeUInt32LE(32000, 28);
  head.writeUInt16LE(4, 32);
  head.writeUInt16LE(32, 34);
  head.writeUInt32LE(0xffffffff, 40);
  const { data } = finish(new Uint8Array(Buffer.concat([head, Buffer.from(samples.buffer)])), { trim: true, peakDb: -6 });
  expect(inspect(data).seconds).toBeCloseTo(0.77, 2);
  expect(peak(data)).toBeCloseTo(0.5, 2);
  const other = new Uint8Array([1, 2, 3]);
  expect(finish(other, { trim: true, peakDb: -3 })).toEqual({ data: other, steps: [] });
});
