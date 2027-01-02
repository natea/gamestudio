import { RULES_CHECKED, SKILLS, type SkillEntry, STEPS, STORE_RULES, USE } from "@studio/minecraft/guide";
import { Dialog } from "./bits.tsx";
import creative from "./pictures/creative.jpg";
import whistle from "./pictures/whistle.jpg";

const PICTURES = {
  creative: {
    src: creative,
    alt: "The Creative inventory in Minecraft, with fox typed in the search box and a fox spawn egg in the list.",
  },
  whistle: { src: whistle, alt: "A mod in the game: the player holds a fox whistle, and a fox glows behind a hedge." },
};

/** Puts an example in the message box. Sending it stays the user's choice. */
function Example({ text, use, label }: { text: string; use?: (text: string) => void; label: string }) {
  return (
    <div class="example">
      <p>“{text}”</p>
      {use && (
        <button type="button" onClick={() => use(text)}>
          {label}
        </button>
      )}
    </div>
  );
}

const GROUPS: SkillEntry["use"][] = ["builds", "advice", "elsewhere"];

/** The Minecraft guide. `inMod` is whether it was opened from a mod, where examples about a mod make sense. */
export function Guide({ inMod, use, close }: { inMod: boolean; use: (text: string) => void; close: () => void }) {
  const label = inMod ? "Put this in the message box" : "Start with this";
  const choose = (text: string) => {
    use(text);
    close();
  };
  return (
    <Dialog title="Make a Minecraft mod" close={close}>
      <ol class="guide" data-test="guide">
        {STEPS.map((step, at) => (
          <li key={step.title}>
            <h3>
              {at + 1}. {step.title}
            </h3>
            {step.text.map((text) => (
              <p key={text}>{text}</p>
            ))}
            {step.links?.map(({ text, url }) => (
              <p key={url}>
                <a href={url} target="_blank" rel="noreferrer">
                  {text}
                </a>
              </p>
            ))}
            {step.picture && (
              <figure>
                <img src={PICTURES[step.picture].src} alt={PICTURES[step.picture].alt} />
              </figure>
            )}
            {step.example && <Example text={step.example} label={label} use={(at === 0) !== inMod ? choose : undefined} />}
          </li>
        ))}
      </ol>
      <section class="stack" data-test="store-rules">
        <h3>What each store allows</h3>
        {STORE_RULES.map(({ store, text, url }) => (
          <p key={store}>
            <strong>{store}.</strong> {text}{" "}
            <a href={url} target="_blank" rel="noreferrer">
              Read the rules
            </a>
          </p>
        ))}
        <p class="note">These rules were last checked on {RULES_CHECKED}. They can change, so read them before you upload.</p>
      </section>
      <section class="stack" data-test="skills">
        <h3>What the agent knows about Minecraft</h3>
        <p>
          Every mod comes with {SKILLS.length} Minecraft skills: guides the coding agent reads when it needs them. You don't have to name
          them. Just ask for what you want.
        </p>
        {GROUPS.map((group) => (
          <div key={group} class="stack">
            <h4>{USE[group]}</h4>
            {SKILLS.filter((skill) => skill.use === group).map((skill) => (
              <details key={skill.skill} data-skill={skill.skill}>
                <summary>
                  <strong>{skill.title}</strong> <code>{skill.skill}</code>
                </summary>
                <p>{skill.purpose}</p>
                {skill.note && <p>{skill.note}</p>}
                <Example text={skill.example} label={label} use={group !== "elsewhere" && (inMod || !skill.later) ? choose : undefined} />
              </details>
            ))}
          </div>
        ))}
        <p class="note">
          The skills come from{" "}
          <a href="https://github.com/Jahrome907/minecraft-agent-skills" target="_blank" rel="noreferrer">
            minecraft-agent-skills
          </a>{" "}
          (MIT license). Game Studio adds one of its own, with corrections for the Minecraft version your mod is for.
        </p>
      </section>
    </Dialog>
  );
}
