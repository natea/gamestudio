import { useEffect, useRef, useState } from "preact/hooks";
import { type StudioState, secureLink, speech } from "./api.ts";
import { Problem, time } from "./bits.tsx";

const RATE = 16000;
const LONGEST = 5 * 60;

/** The recording as the speech model wants it: one channel, 16,000 samples a second, in a WAV file. */
async function wav(recorded: Blob): Promise<Blob> {
  const sound = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await recorded.arrayBuffer());
  const channels = Array.from({ length: sound.numberOfChannels }, (_, at) => sound.getChannelData(at));
  const length = Math.min(sound.length, LONGEST * RATE);
  const view = new DataView(new ArrayBuffer(44 + length * 2));
  const word = (at: number, text: string) => [...text].forEach((letter, i) => void view.setUint8(at + i, letter.charCodeAt(0)));
  word(0, "RIFF");
  view.setUint32(4, 36 + length * 2, true);
  word(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  word(36, "data");
  view.setUint32(40, length * 2, true);
  for (let i = 0; i < length; i++) {
    const level = channels.reduce((sum, channel) => sum + channel[i]!, 0) / channels.length;
    view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, level)) * 32767, true);
  }
  return new Blob([view.buffer], { type: "audio/wav" });
}

const refused = (error: unknown) => {
  const { name, message } = error as Error;
  if (name === "NotAllowedError") return "The browser may not use the microphone. Allow it for this page, then try again.";
  if (name === "NotFoundError") return "There is no microphone on this computer.";
  return message;
};

type Stage = "idle" | "asking" | "listening" | "writing";

/** Speak instead of typing. The words are added to the box, where they can be changed before they are sent. */
export function Speak({ state, add }: { state: StudioState; add: (words: string) => void }) {
  const [stage, setStage] = useState<Stage>("idle");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const recorder = useRef<MediaRecorder | null>(null);
  const gone = useRef(false);
  const latest = useRef(add);
  latest.current = add;

  useEffect(
    () => () => {
      gone.current = true;
      if (recorder.current?.state === "recording") recorder.current.stop();
    },
    [],
  );
  useEffect(() => {
    if (stage !== "listening") return;
    const began = Date.now();
    setSeconds(0);
    const timer = setInterval(() => {
      const now = (Date.now() - began) / 1000;
      setSeconds(Math.floor(now));
      if (now >= LONGEST && recorder.current?.state === "recording") recorder.current.stop();
    }, 500);
    return () => clearInterval(timer);
  }, [stage]);

  if (!state.speech) return null;
  // Browsers hide the microphone from a page that is not secure.
  if (!navigator.mediaDevices)
    return state.secure ? (
      <a class="speak" href={secureLink(state.secure)} target="_blank" rel="noreferrer" data-test="speak-secure">
        Speak (opens the secure address)
      </a>
    ) : null;

  const write = async (parts: Blob[], type: string) => {
    try {
      const { text } = await speech(await wav(new Blob(parts, { type })));
      if (!gone.current) latest.current(text);
    } catch (problem) {
      setError((problem as Error).message);
    }
    setStage("idle");
  };
  const listen = async () => {
    setError("");
    setStage("asking");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const release = () => {
        for (const track of stream.getTracks()) track.stop();
      };
      // The user left while the browser was asking.
      if (gone.current) return release();
      try {
        const made = new MediaRecorder(stream);
        const parts: Blob[] = [];
        made.ondataavailable = (event) => parts.push(event.data);
        made.onstop = () => {
          release();
          if (gone.current) return;
          setStage("writing");
          void write(parts, made.mimeType);
        };
        made.start();
        recorder.current = made;
        setStage("listening");
      } catch (problem) {
        release();
        throw problem;
      }
    } catch (problem) {
      setError(refused(problem));
      setStage("idle");
    }
  };
  const listening = stage === "listening";
  return (
    <>
      <button
        type="button"
        class={listening ? "speak listening" : "speak"}
        data-test="speak"
        disabled={stage === "asking" || stage === "writing"}
        onClick={() => (listening ? recorder.current?.stop() : void listen())}
      >
        {listening ? `Stop listening · ${time(seconds)}` : stage === "writing" ? "Writing it down…" : "Speak"}
      </button>
      <Problem text={error} />
    </>
  );
}

/** Adds spoken words after what is already in the box. */
export const spoken = (words: string) => (before: string) => (before.trim() ? `${before.trimEnd()} ${words}` : words);
