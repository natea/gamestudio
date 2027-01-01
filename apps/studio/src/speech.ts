import { StudioError } from "@studio/core";
import { checkAddress } from "@studio/render-wangp";

/** Five minutes of the sound the page sends: 16,000 samples a second, two bytes each. */
const MOST_BYTES = 5 * 60 * 32000 + 1024;
/** Quieter than this at its loudest is silence. Whisper makes up words for silence. */
const QUIET = 300;

/** Turns a recording into text with a whisper.cpp server. The recording is not kept. */
export class Speech {
  private address: string;
  constructor(address: string) {
    this.address = checkAddress(address, true);
  }

  async write(recording: Uint8Array): Promise<string> {
    const view = new DataView(recording.buffer, recording.byteOffset, recording.byteLength);
    // Exactly what the page sends: a 44-byte header, then one channel of 16-bit samples.
    if (recording.length < 44 || view.getUint32(0) !== 0x52494646 || view.getUint32(8) !== 0x57415645)
      throw new StudioError("The recording could not be read. Try again.");
    if (recording.length > MOST_BYTES) throw new StudioError("The recording is longer than 5 minutes. Say it in parts.");
    let loudest = 0;
    for (let at = 44; at + 1 < recording.length; at += 2) loudest = Math.max(loudest, Math.abs(view.getInt16(at, true)));
    if (loudest < QUIET) throw new StudioError("Nothing was heard. Check that the right microphone is on, and try again.");

    const form = new FormData();
    form.set("file", new Blob([recording as Uint8Array<ArrayBuffer>], { type: "audio/wav" }), "speech.wav");
    form.set("response_format", "json");
    let text: string;
    try {
      const response = await fetch(`${this.address}/inference`, { method: "POST", body: form, signal: AbortSignal.timeout(90000) });
      const answer = (await response.json()) as { text?: unknown };
      if (!response.ok || typeof answer.text !== "string") throw new Error(`It answered ${response.status}.`);
      text = answer.text;
    } catch (error) {
      console.error("Speech to text:", error);
      throw new StudioError("Speech to text does not answer right now. Try again in a minute, or type instead.");
    }
    const words = text.replace(/\s+/g, " ").trim();
    if (!words) throw new StudioError("No words were heard. Try again, closer to the microphone.");
    return words;
  }
}
