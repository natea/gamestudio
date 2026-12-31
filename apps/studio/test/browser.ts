import { findChrome, Page } from "@studio/playtest";

/** Drives the studio's own page the way a person would: by what it shows. */
export async function openStudio(url: string, size = { width: 1280, height: 800 }) {
  const chrome = findChrome();
  if (!chrome) throw new Error("These tests need Chrome.");
  const page = await Page.open(chrome, size);
  const errors: string[] = [];
  page.on((method, params) => {
    if (method === "Runtime.exceptionThrown") errors.push(JSON.stringify(params));
  });
  await page.send("Page.navigate", { url });
  const until = async (what: string, expression: string, seconds = 30) => {
    const end = Date.now() + seconds * 1000;
    while (Date.now() < end) {
      if (await page.evaluate<boolean>(`Boolean(${expression})`).catch(() => false)) return;
      await Bun.sleep(100);
    }
    throw new Error(`Waited for ${what}. The page shows:\n${await page.evaluate("document.body.innerText")}\n${errors.join("\n")}`);
  };
  const button = (name: string, inside = "body") =>
    `[...(document.querySelector(${JSON.stringify(inside)})?.querySelectorAll('button') ?? [])].find((one) => one.innerText.trim().startsWith(${JSON.stringify(name)}) && !one.disabled)`;
  return {
    page,
    errors,
    until,
    see: (text: string, seconds?: number) => until(`"${text}"`, `document.body.innerText.includes(${JSON.stringify(text)})`, seconds),
    async click(name: string, inside?: string) {
      // Found and clicked in one step: between two, a reloading page can swap the button away.
      await until(`the button "${name}"`, `(() => { const found = ${button(name, inside)}; found?.click(); return found; })()`);
    },
    async fill(selector: string, value: string) {
      await until(selector, `document.querySelector(${JSON.stringify(selector)})`);
      await page.evaluate(`(() => {
        const field = document.querySelector(${JSON.stringify(selector)});
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value").set.call(field, ${JSON.stringify(value)});
        field.dispatchEvent(new Event(field.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
      })()`);
    },
    text: () => page.evaluate<string>("document.body.innerText"),
    async picture(name: string) {
      if (process.env.STUDIO_PICTURES) await Bun.write(`${process.env.STUDIO_PICTURES}/${name}.png`, await page.screenshot());
    },
  };
}
