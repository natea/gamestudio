// Plays sounds by id. A sound that has not been generated yet is silent, so game code never has to check.
const context = new AudioContext();
const buffers = new Map<string, AudioBuffer>();
let muted = false;
const main = context.createGain();
main.connect(context.destination);

// Browsers keep sound off until the player does something.
for (const event of ["pointerdown", "keydown"]) addEventListener(event, () => void context.resume(), { capture: true });

export async function loadSound(id: string, url: string) {
  const response = await fetch(url);
  if (response.ok) buffers.set(id, await context.decodeAudioData(await response.arrayBuffer()));
  else console.error(`Sound ${id} could not be loaded.`);
}

/** Returns a function that stops the sound. */
export function playSound(id: string, options: { loop?: boolean; volume?: number } = {}): () => void {
  const buffer = buffers.get(id);
  if (!buffer) return () => {};
  const source = context.createBufferSource();
  const gain = context.createGain();
  source.buffer = buffer;
  source.loop = options.loop ?? false;
  gain.gain.value = options.volume ?? 1;
  source.connect(gain).connect(main);
  source.start();
  return () => source.stop();
}

export function setMuted(value: boolean) {
  muted = value;
  main.gain.value = muted ? 0 : 1;
}

export const isMuted = () => muted;
