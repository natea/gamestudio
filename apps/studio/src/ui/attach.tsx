import { useEffect, useRef, useState } from "preact/hooks";
import { fileUrl, upload } from "./api.ts";

export interface Attached {
  id: string;
  name: string;
}

interface Chip {
  /** Only on this page, until the studio gives the file its id. */
  key: string;
  name: string;
  /** A picture shown from memory while it uploads. */
  preview: string;
  id: string;
  error: string;
}

const LIMIT = 10;
const BYTES = 25 * 1048576;
const PICTURE = /\.(png|jpe?g|webp|gif)$/i;
const SOUND = /\.(ogg|mp3|wav|m4a)$/i;
const TYPE: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  ogg: "audio/ogg",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
};
const typeOf = (name: string) => TYPE[name.split(".").at(-1)?.toLowerCase() ?? ""] ?? "application/octet-stream";

/** A pasted picture has no name of its own. */
const named = (file: File) =>
  file.name && file.name !== "image.png"
    ? file.name
    : `pasted-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-")}.${file.type.split("/")[1] ?? "png"}`;

/** Files the user is about to send: each is uploaded as soon as it is added. */
export function useAttachments(project: string, only?: RegExp) {
  const [chips, setChips] = useState<Chip[]>([]);
  const change = (key: string, next: Partial<Chip>) =>
    setChips((all) => all.map((chip) => (chip.key === key ? { ...chip, ...next } : chip)));
  const add = (files: Iterable<File>) => {
    const list = [...files];
    setChips((all) => {
      const room = LIMIT - all.length;
      const added = list.slice(0, Math.max(room, 0)).map((file) => {
        const name = named(file);
        const key = `${Date.now()}-${Math.random()}`;
        const chip: Chip = { key, name, preview: PICTURE.test(name) ? URL.createObjectURL(file) : "", id: "", error: "" };
        if (only && !only.test(name)) chip.error = "Only a PNG, JPEG or WebP picture can be used here.";
        else if (!file.size) chip.error = "This file is empty.";
        else if (file.size > BYTES) chip.error = "This file is larger than 25 MB.";
        else
          upload(`projects/${project}/attach?${new URLSearchParams({ name })}`, file).then(
            (answer) => change(key, { id: (answer as Attached).id }),
            (error: Error) => change(key, { error: error.message }),
          );
        return chip;
      });
      const over = list.length - added.length;
      return over > 0
        ? [
            ...all,
            ...added,
            { key: `over-${Date.now()}`, name: `${over} more`, preview: "", id: "", error: `At most ${LIMIT} files go with one message.` },
          ]
        : [...all, ...added];
    });
  };
  const remove = (key: string) =>
    setChips((all) => {
      const gone = all.find((chip) => chip.key === key);
      if (gone?.preview) URL.revokeObjectURL(gone.preview);
      return all.filter((chip) => chip.key !== key);
    });
  const clear = () =>
    setChips((all) => {
      for (const chip of all) if (chip.preview) URL.revokeObjectURL(chip.preview);
      return [];
    });
  const files: Attached[] = chips.filter((chip) => chip.id).map((chip) => ({ id: chip.id, name: chip.name }));
  const waiting = chips.some((chip) => !chip.id && !chip.error);
  const failed = chips.some((chip) => chip.error);
  return { chips, add, remove, clear, files, waiting, failed };
}

export type Attachments = ReturnType<typeof useAttachments>;

/** Files from a paste, leaving pasted text alone. */
export function pasted(event: ClipboardEvent, attachments: Attachments) {
  const files = [...(event.clipboardData?.files ?? [])];
  if (!files.length) return;
  event.preventDefault();
  attachments.add(files);
}

/** Files dropped on an area, with `dragging` set while they are over it. */
export function useDrop(attachments: Attachments) {
  const [dragging, setDragging] = useState(false);
  const depth = useRef(0);
  const hasFiles = (event: DragEvent) => [...(event.dataTransfer?.types ?? [])].includes("Files");
  return {
    dragging,
    handlers: {
      onDragEnter: (event: DragEvent) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        depth.current++;
        setDragging(true);
      },
      onDragOver: (event: DragEvent) => {
        if (hasFiles(event)) event.preventDefault();
      },
      onDragLeave: () => {
        depth.current = Math.max(0, depth.current - 1);
        if (!depth.current) setDragging(false);
      },
      onDrop: (event: DragEvent) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        depth.current = 0;
        setDragging(false);
        attachments.add(event.dataTransfer?.files ?? []);
      },
    },
  };
}

export function AttachButton({ attachments, label = "Attach", accept }: { attachments: Attachments; label?: string; accept?: string }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" class="quiet" data-test="attach" onClick={() => input.current?.click()}>
        {label}
      </button>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        accept={accept}
        aria-label={`${label}: choose files`}
        onChange={(event) => {
          attachments.add(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
        }}
      />
    </>
  );
}

export function Chips({ attachments }: { attachments: Attachments }) {
  if (!attachments.chips.length) return null;
  return (
    <ul class="chips" aria-label="Attached files">
      {attachments.chips.map((chip) => (
        <li key={chip.key} class={chip.error ? "failed" : chip.id ? "" : "uploading"} data-test="chip">
          {chip.preview ? <img src={chip.preview} alt="" /> : null}
          <span class="name">{chip.name}</span>
          <span class="state" role={chip.error ? "alert" : undefined}>
            {chip.error || (chip.id ? "" : "Uploading…")}
          </span>
          <button type="button" class="quiet" aria-label={`Remove ${chip.name}`} onClick={() => attachments.remove(chip.key)}>
            ×
          </button>
        </li>
      ))}
    </ul>
  );
}

function Shown({ project, file }: { project: string; file: Attached }) {
  const [url, setUrl] = useState("");
  const [problem, setProblem] = useState("");
  const picture = PICTURE.test(file.name);
  const sound = SOUND.test(file.name);
  useEffect(() => {
    let made = "";
    let gone = false;
    fileUrl(`projects/${project}/attachment/${file.id}`, typeOf(file.name)).then(
      (found) => {
        if (gone) URL.revokeObjectURL(found);
        else {
          made = found;
          setUrl(found);
        }
      },
      (error: Error) => setProblem(error.message),
    );
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [project, file.id]);
  if (problem)
    return (
      <span class="empty">
        {file.name}: {problem}
      </span>
    );
  if (!url) return <span class="empty">{file.name}</span>;
  if (picture)
    return (
      <a href={url} target="_blank" rel="noreferrer" title={`Open ${file.name} full size`}>
        <img src={url} alt={file.name} />
      </a>
    );
  // biome-ignore lint/a11y/useMediaCaption: the user's own sound, with no words we know of to caption.
  if (sound) return <audio controls src={url} aria-label={file.name} />;
  return (
    <a href={url} download={file.name}>
      {file.name}
    </a>
  );
}

/** The files that went with a message. */
export function MessageFiles({ project, files }: { project: string; files: Attached[] }) {
  return (
    <div class="files" data-test="message-files">
      {files.map((file) => (
        <Shown key={file.id} project={project} file={file} />
      ))}
    </div>
  );
}
