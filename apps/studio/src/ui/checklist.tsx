import type { ComponentChildren } from "preact";
import { post, type StudioState } from "./api.ts";
import { Problem, useAction } from "./bits.tsx";

export const GUIDE = "https://github.com/natea/gamestudio/blob/main/docs";

/** The parts of Settings. The first five do work for the games. */
export const SECTIONS = [
  ["agent", "Coding agent"],
  ["wangp", "WanGP"],
  ["higgsfield", "Higgsfield"],
  ["elevenlabs", "ElevenLabs"],
  ["minecraft", "Minecraft mods"],
  ["making", "How games are made"],
  ["studio", "This studio"],
  ["about", "About"],
] as const;
export type Section = (typeof SECTIONS)[number][0];

export type Standing = "ready" | "broken" | "checking" | "missing";

interface Job {
  id: string;
  name: string;
  /** What the service's own entry says it is used for. */
  use: string;
  standing: Standing;
  /** The service that does it, or the one to set up for it. */
  section: Section | null;
  maker: string;
  detail: ComponentChildren;
  /** Set when more than one service could do it. */
  choice?: { path: string; value: string; options: [value: string, name: string][] };
}

type Health = NonNullable<NonNullable<StudioState["higgsfield"]>["health"]>;

const standing = (health: Health | null | undefined): Standing => (!health ? "checking" : health.ready ? "ready" : "broken");

/** Each thing a game can need, who makes it, and whether that works now. */
export function jobs(state: StudioState): Job[] {
  const { host, higgsfield, higgsfieldPlan, elevenlabs } = state;
  const agent = state.agents.find((one) => one.chosen);
  const wangp = host
    ? { section: "wangp" as const, maker: "WanGP", standing: standing(host.health), detail: "On your own graphics card" }
    : { section: "wangp" as const, maker: "", standing: "missing" as const, detail: "Placeholders until you connect a service" };

  const clouds = {
    higgsfield: { maker: "Higgsfield, with an API key", found: higgsfield },
    "higgsfield-plan": { maker: "Higgsfield, with your plan", found: higgsfieldPlan },
    elevenlabs: { maker: "ElevenLabs", found: elevenlabs },
  };
  const by = (maker: string) => {
    if (!(maker in clouds)) return wangp;
    const { maker: name, found } = clouds[maker as keyof typeof clouds];
    const health = found?.health;
    return {
      section: maker === "elevenlabs" ? ("elevenlabs" as const) : ("higgsfield" as const),
      maker: name,
      standing: found ? standing(health) : ("missing" as const),
      detail: health?.nonCommercial
        ? 'Only for games set to "Never sell it"'
        : health?.price
          ? `Up to about $${health.price.usd.toFixed(3)} each`
          : maker === "higgsfield"
            ? "Charges your API balance"
            : "Uses your plan's credits",
    };
  };
  const local: [string, string] = ["wangp", host ? "WanGP" : "WanGP (not connected)"];
  // A service that stopped working stays in the list while it is chosen, so that another can be chosen instead.
  const sounds = elevenlabs && (elevenlabs.health?.ready || state.sounds === "elevenlabs");
  const music = elevenlabs && (elevenlabs.health?.music || state.music === "elevenlabs");

  return [
    {
      id: "games",
      name: "Building the game",
      use: "building games",
      section: "agent",
      maker: agent?.name ?? "",
      standing: !agent ? "missing" : !agent.status ? "checking" : agent.status.ready ? "ready" : "broken",
      detail: agent ? (agent.model.name ? `Model: ${agent.model.name}` : "Its own default model") : "Needed to make a game",
    },
    {
      id: "pictures",
      name: "Pictures, sprites and textures",
      use: "pictures",
      ...by(state.pictures),
      choice:
        higgsfield || higgsfieldPlan
          ? {
              path: "pictures",
              value: state.pictures,
              options: [
                ...(higgsfieldPlan ? [["higgsfield-plan", clouds["higgsfield-plan"].maker] as [string, string]] : []),
                ...(higgsfield ? [["higgsfield", clouds.higgsfield.maker] as [string, string]] : []),
                local,
              ],
            }
          : undefined,
    },
    { id: "models", name: "3D models", use: "3D models", ...wangp, detail: host ? wangp.detail : "Only WanGP makes these" },
    {
      id: "sounds",
      name: "Sound effects",
      use: "sound effects",
      ...by(state.sounds),
      choice: sounds ? { path: "sounds", value: state.sounds, options: [["elevenlabs", "ElevenLabs"], local] } : undefined,
    },
    {
      id: "music",
      name: "Music",
      use: "music",
      ...by(state.music),
      choice: music ? { path: "music", value: state.music, options: [local, ["elevenlabs", "ElevenLabs"]] } : undefined,
    },
    { id: "voices", name: "Character voices", use: "voices", ...wangp, detail: host ? wangp.detail : "Only WanGP makes these" },
    {
      id: "speech",
      name: "Talking instead of typing",
      use: "speech to text",
      section: null,
      maker: state.speech ? "Your speech server" : "",
      standing: state.speech ? "ready" : "missing",
      detail: state.speech ? "Turns what you say into text" : "Optional, and set up on the server",
    },
  ];
}

const SAYS: Record<Standing, string> = { ready: "Ready", broken: "Not working", checking: "Checking", missing: "Not connected" };

/** Drawn, so it looks the same on every computer, and named, so it isn't told by colour alone. */
export const Mark = ({ standing }: { standing: Standing }) => (
  <svg class={`mark ${standing}`} viewBox="0 0 20 20" role="img" aria-label={SAYS[standing]}>
    <circle cx="10" cy="10" r="9" />
    {standing === "ready" && <path d="M5.8 10.4l2.9 2.9 5.6-6.2" />}
    {standing === "broken" && <path d="M10 5.4v5.4M10 14.1v.3" />}
  </svg>
);

/** One sentence on whether anything needs doing. */
function summary(all: Job[]) {
  const game = all.find((job) => job.id === "games")!;
  if (game.standing === "missing" || game.standing === "broken")
    return "Start with the coding agent. Everything else is optional: a game uses placeholders until you connect art and sound.";
  const broken = all.filter((job) => job.standing === "broken");
  if (broken.length > 0) return `Not working right now: ${broken.map((job) => job.use).join(", ")}.`;
  if (all.some((job) => job.standing === "checking")) return "Checking what is connected…";
  const art = all.filter((job) => job.id !== "speech" && job.standing === "missing");
  if (art.length > 0) return "You can make games now. They use placeholders for anything that isn't connected yet.";
  return "Everything a game needs is connected.";
}

/** What the studio can make, by whom, and what still needs setting up. */
export function Checklist({ state, refresh, show }: { state: StudioState; refresh: () => void; show: (section: Section) => void }) {
  const { busy, error, run } = useAction();
  const all = jobs(state);
  return (
    <section class="checklist" aria-labelledby="checklist-title" data-test="checklist">
      <h2 id="checklist-title">What your studio can do</h2>
      <p>{summary(all)}</p>
      <ul>
        {all.map(({ id, name, standing, section, maker, detail, choice }) => (
          <li key={id} data-test={`job-${id}`} data-standing={standing}>
            <Mark standing={standing} />
            <div>
              <strong>{name}</strong>
              <span>{standing === "broken" ? "Not working" : standing === "checking" ? "Checking…" : detail}</span>
            </div>
            <div class="by">
              {choice ? (
                <select
                  aria-label={`${name}: made by`}
                  value={choice.value}
                  disabled={busy}
                  onChange={(event) => {
                    const picked = event.currentTarget.value;
                    void run(async () => {
                      await post(choice.path, { maker: picked });
                      refresh();
                    });
                  }}
                  data-test={choice.path}
                >
                  {choice.options.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              ) : (
                maker && <span>{maker}</span>
              )}
              {section && (standing === "missing" || standing === "broken") && (
                <button type="button" onClick={() => show(section)} aria-label={`${standing === "broken" ? "Fix" : "Set up"}: ${name}`}>
                  {standing === "broken" ? "Fix" : "Set up"}
                </button>
              )}
              {id === "speech" && standing === "missing" && (
                <a href={`${GUIDE}/run-as-a-service.md#speak-your-requests`} target="_blank" rel="noreferrer">
                  How to
                </a>
              )}
            </div>
          </li>
        ))}
      </ul>
      <Problem text={error} />
    </section>
  );
}

/** How a service stands, whether or not it is used for anything. */
export function serviceStanding(state: StudioState, section: Section): Standing | null {
  const of = (found: { health?: Health | null } | null): Standing => (found ? standing(found.health) : "missing");
  if (section === "agent") return jobs(state)[0]!.standing;
  if (section === "wangp") return of(state.host);
  if (section === "elevenlabs") return of(state.elevenlabs);
  if (section === "minecraft") {
    const { ready, stage, error } = state.minecraft;
    return ready ? "ready" : stage ? "checking" : error ? "broken" : "missing";
  }
  if (section !== "higgsfield") return null;
  const ways = [state.higgsfieldPlan, state.higgsfield].filter((one) => one !== null).map(of);
  return (["ready", "checking", "broken"] as const).find((one) => ways.includes(one)) ?? "missing";
}

/** "Used for music and 3D models", or what the service could be used for. */
export function usedFor(state: StudioState, section: Section): string {
  if (section === "minecraft") {
    const { ready, stage, error, supported } = state.minecraft;
    return ready ? "Ready" : stage ? "Setting up" : error ? "Setup failed" : supported ? "Optional, not set up" : "Not on this computer";
  }
  const uses = jobs(state)
    .filter((job) => job.section === section && job.maker)
    .map((job) => job.use);
  if (uses.length > 0) return uses.join(", ").replace(/^./, (first) => first.toUpperCase());
  const connected = serviceStanding(state, section);
  return connected === "missing" ? (section === "agent" ? "None chosen" : "Not connected") : connected ? "Connected, not used" : "";
}

/** Where to look first: what stops the user, then what is broken. */
export const firstSection = (state: StudioState): Section => jobs(state).find((job) => job.standing === "broken")?.section ?? "agent";
