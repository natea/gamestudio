export const KEY = "sk_test_secret_value";

/** A WAV file: silence, a tone, silence. */
export function tone(seconds = 1, { rate = 44100, channels = 2, lead = 0.2, tail = 0.3, level = 0.25 } = {}): Uint8Array {
  const frames = Math.round(seconds * rate);
  const out = Buffer.alloc(44 + frames * channels * 2);
  out.write("RIFF", 0, "latin1");
  out.writeUInt32LE(out.length - 8, 4);
  out.write("WAVEfmt ", 8, "latin1");
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(channels, 22);
  out.writeUInt32LE(rate, 24);
  out.writeUInt32LE(rate * channels * 2, 28);
  out.writeUInt16LE(channels * 2, 32);
  out.writeUInt16LE(16, 34);
  out.write("data", 36, "latin1");
  out.writeUInt32LE(frames * channels * 2, 40);
  for (let frame = Math.round(lead * rate); frame < frames - Math.round(tail * rate); frame++)
    for (let channel = 0; channel < channels; channel++)
      out.writeInt16LE(Math.round(Math.sin(frame / 8) * level * 32767), 44 + (frame * channels + channel) * 2);
  return new Uint8Array(out);
}

/** An MP3 file of silence: 128 kbit/s frames at 44.1 kHz. */
export function mp3(seconds = 1): Uint8Array {
  const frame = Buffer.alloc(417);
  frame.set([0xff, 0xfb, 0x90, 0x00]);
  return new Uint8Array(Buffer.concat(Array.from({ length: Math.ceil((seconds * 44100) / 1152) }, () => frame)));
}

const no = (status: number, code: string, message: string) => Response.json({ detail: { status: code, message } }, { status });

/** The two ElevenLabs calls the studio uses, in memory, as elevenlabs.io/docs describes them. */
export function fakeElevenLabs() {
  const state = {
    subscription: { tier: "creator", status: "active", character_count: 1000, character_limit: 100000 },
    /** How many sounds were asked for, with what, and in which format. */
    sounds: 0,
    /** How often the plan was read, and how many of the next readings are refused as too many. */
    plans: 0,
    tooMany: 0,
    bodies: [] as { text: string; duration_seconds: number; loop: boolean; model_id: string }[],
    /** The music tracks that were asked for. They count as sounds too. */
    tracks: [] as { prompt: string; music_length_ms: number; model_id: string; force_instrumental: boolean }[],
    formats: [] as string[],
    /** Answer every request for a sound with this instead. */
    refuse: null as (() => Response) | null,
    /** The key may read the plan but not make sound effects. */
    permission: true,
    /** The plan may not have WAV. */
    wav: true,
    /** Answer only when this is done. */
    gate: null as Promise<unknown> | null,
    /** Take the request and never answer. */
    hang: false,
    file: () => tone(),
    url: "",
    stop: () => {},
  };
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    idleTimeout: 0,
    async fetch(request) {
      const { pathname, searchParams } = new URL(request.url);
      if (request.headers.get("xi-api-key") !== KEY) return no(401, "invalid_api_key", "Invalid API key");
      if (pathname === "/v1/user/subscription") {
        state.plans++;
        if (state.tooMany-- > 0) return no(429, "too_many_requests", "You have made too many requests. Please try again later.");
        return Response.json(state.subscription);
      }
      const music = pathname === "/v1/music";
      if (pathname !== "/v1/sound-generation" && !music) return no(404, "not_found", "Not found");
      const format = searchParams.get("output_format") ?? "";
      state.formats.push(format);
      if (!state.wav && format.startsWith("wav"))
        return no(403, "output_format_not_allowed", "The output format wav_44100 is not available on your plan.");
      state.sounds++;
      const asked = await request.json();
      if (music) state.tracks.push(asked as (typeof state.tracks)[number]);
      else state.bodies.push(asked as (typeof state.bodies)[number]);
      if (state.gate) await state.gate;
      if (state.hang) return new Promise<Response>(() => {});
      if (!state.permission)
        return no(401, "missing_permissions", "The API key you used is missing the permission sound_generation to execute this operation.");
      if (state.refuse) return state.refuse();
      state.subscription.character_count += music ? 1000 : 100;
      const data = music ? mp3(state.tracks.at(-1)!.music_length_ms / 1000) : format.startsWith("wav") ? state.file() : mp3();
      return new Response(new Uint8Array(data), { headers: { "content-type": "audio/wav" } });
    },
  });
  state.url = `http://127.0.0.1:${server.port}`;
  state.stop = () => void server.stop(true);
  return state;
}

export const outOfCredits = () =>
  no(401, "quota_exceeded", "This request exceeds your quota. You have 3 credits remaining, while 80 credits are required.");

/** A server whose plan is fine, and whose connection closes after the first bytes of every sound. */
export function droppingServer() {
  const state = { sounds: 0, url: "", stop: () => {} };
  const plan = JSON.stringify({ tier: "creator", status: "active", character_count: 0, character_limit: 1000 });
  const server = Bun.listen({
    hostname: "127.0.0.1",
    port: 0,
    socket: {
      data(socket, data) {
        const text = data.toString("latin1");
        if (text.startsWith("GET "))
          socket.write(`HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-length: ${plan.length}\r\n\r\n${plan}`);
        else if (text.startsWith("POST ")) {
          state.sounds++;
          socket.write("HTTP/1.1 200 OK\r\ncontent-type: audio/wav\r\ncontent-length: 100000\r\n\r\nRIFF");
          socket.end();
        }
      },
    },
  });
  state.url = `http://127.0.0.1:${server.port}`;
  state.stop = () => server.stop(true);
  return state;
}
