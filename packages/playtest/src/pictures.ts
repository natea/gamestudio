import { readFileSync } from "node:fs";
import { findChrome, Page } from "./chrome.ts";
import { serveGame } from "./serve.ts";

export interface Picture {
  name: string;
  data: Uint8Array;
}

/** Stores refuse pictures much larger than this. A busy 3D scene can pass it as PNG. */
export const PICTURE_BYTES = 3 * 1048576;
const MOMENTS = 10;

const capture = async (page: Page) => {
  const data = await page.screenshot();
  return data.length > PICTURE_BYTES ? page.screenshot("jpeg") : data;
};

const browser = () => {
  const chrome = findChrome();
  if (!chrome) throw new Error("Chrome, Edge or Chromium is needed to take pictures. Install one and try again.");
  return chrome;
};

/** One picture of each moment the game offers in `window.__studio.moments`. Empty when it offers none. */
export async function pictureMoments(folder: string, loadSeconds = 20): Promise<{ pictures: Picture[]; problems: string[] }> {
  const server = serveGame(() => folder, { sandbox: true });
  const page = await Page.open(browser(), { width: 1600, height: 900 });
  try {
    await page.send("Page.navigate", { url: server.url });
    const ready = `(() => { const s = window.__studio?.state?.(); return Boolean(s) && !/^(loading|boot)$/i.test(String(s.phase ?? "")); })()`;
    const end = Date.now() + loadSeconds * 1000;
    while (!(await page.evaluate<boolean>(ready).catch(() => false))) {
      if (Date.now() > end) throw new Error("The game did not finish loading, so no pictures were taken.");
      await Bun.sleep(150);
    }
    const names = await page.evaluate<string[]>(
      `(Array.isArray(window.__studio.moments) ? window.__studio.moments : []).slice(0, ${MOMENTS}).map((one) => String(one?.name ?? "").slice(0, 60))`,
    );
    const pictures: Picture[] = [];
    const problems: string[] = [];
    for (const [at, name] of names.entries()) {
      try {
        await page.evaluate(`Promise.resolve(window.__studio.moments[${at}].show()).then(() => null)`);
        await Bun.sleep(900);
        pictures.push({ name: name || `Moment ${at + 1}`, data: await capture(page) });
      } catch (error) {
        problems.push(`${name || `Moment ${at + 1}`}: ${error instanceof Error ? error.message.split("\n")[0] : error}`);
      }
    }
    return { pictures, problems };
  } finally {
    await page.close();
    server.stop();
  }
}

/** A cover: a picture with the game's name over it, 630 by 500. */
export async function makeCover(picture: string, title: string): Promise<Uint8Array> {
  const data = readFileSync(picture);
  const source = `data:${data[0] === 0x89 ? "image/png" : "image/jpeg"};base64,${data.toString("base64")}`;
  const page = await Page.open(browser(), { width: 630, height: 500 });
  try {
    await page.evaluate(`(async () => {
      const style = "position:fixed;left:0;right:0;";
      document.body.style.margin = "0";
      const image = new Image();
      image.src = ${JSON.stringify(source)};
      image.style.cssText = style + "top:0;width:100%;height:100%;object-fit:cover";
      const shade = document.createElement("div");
      shade.style.cssText = style + "bottom:0;height:60%;background:linear-gradient(transparent, rgb(0 0 0 / .75))";
      const title = document.createElement("div");
      title.textContent = ${JSON.stringify(title)};
      title.style.cssText = style + "bottom:30px;padding:0 30px;text-align:center;color:#fff;font:900 110px/1 ui-rounded,system-ui,sans-serif;letter-spacing:.01em;text-wrap:balance;text-shadow:0 3px 18px rgb(0 0 0 / .6)";
      document.body.append(image, shade, title);
      await image.decode();
      for (let size = 110; size > 24 && (title.scrollWidth > 630 || title.offsetHeight > 230); size -= 4) title.style.fontSize = size + "px";
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    })()`);
    return await capture(page);
  } finally {
    await page.close();
  }
}
