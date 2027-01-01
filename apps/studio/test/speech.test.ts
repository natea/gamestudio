/** Speaking a request: the recording, the speech server, and the secure address a microphone needs. */
import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Certificate, serveGame } from "@studio/playtest";
import { serveStudio } from "../src/server.ts";
import { openStudio } from "./browser.ts";
import { studioFixture } from "./setup.ts";

const ends: (() => unknown)[] = [];
afterEach(async () => {
  for (const end of ends.splice(0).reverse()) await end();
});

/** Stands in for whisper.cpp, and remembers what it was sent. */
function fakeWhisper(text = " Make the owl\n slower. ") {
  const heard: Uint8Array[] = [];
  const answer = { text, status: 200 };
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const file = (await request.formData()).get("file") as File;
      heard.push(await file.bytes());
      return Response.json({ text: answer.text }, { status: answer.status });
    },
  });
  ends.push(() => server.stop(true));
  return { heard, answer, address: `http://127.0.0.1:${server.port}` };
}

const recording = (seconds: number, level = 8000) => {
  const data = Buffer.alloc(44 + seconds * 32000);
  data.write("RIFF", 0);
  data.write("WAVEfmt ", 8);
  for (let at = 44; at < data.length; at += 2) data.writeInt16LE(at % 4 ? level : -level, at);
  return data;
};

test("a recording becomes text, and every problem has an answer", async () => {
  const whisper = fakeWhisper();
  const made = await studioFixture({ speech: whisper.address });
  ends.push(made.clean, made.stop);
  const say = async (body: Uint8Array, token = made.server.token) => {
    const response = await fetch(`http://127.0.0.1:${made.server.port}/api/speech`, {
      method: "POST",
      body: body as Uint8Array<ArrayBuffer>,
      headers: { "x-studio-token": token },
    });
    return { status: response.status, ...((await response.json()) as { text?: string; error?: string }) };
  };
  expect(await say(recording(1))).toEqual({ status: 200, text: "Make the owl slower." });
  expect((await say(recording(1), "wrong")).status).toBe(401);
  // None of these reach the model.
  expect((await say(recording(1, 20))).error).toContain("Nothing was heard");
  expect((await say(recording(301))).error).toContain("5 minutes");
  expect((await say(Buffer.from("not a sound"))).error).toContain("could not be read");
  expect(whisper.heard.length).toBe(1);
  whisper.answer.text = " ";
  expect((await say(recording(1))).error).toContain("No words");
  whisper.answer.status = 503;
  expect((await say(recording(1))).error).toContain("does not answer");
});

test("without a speech server there is nothing to speak to", async () => {
  const made = await studioFixture();
  ends.push(made.clean, made.stop);
  expect(made.studio.state().speech).toBe(false);
  expect((await made.call("/api/speech", {})).status).toBe(400);
});

test("spoken words are added to the box and not sent", async () => {
  const whisper = fakeWhisper("It has an owl.");
  const made = await studioFixture({ speech: whisper.address });
  ends.push(made.clean, made.stop);
  const view = await openStudio(made.server.url);
  ends.push(() => view.page.close());
  // A tone stands in for the microphone.
  await view.page.evaluate(`void (navigator.mediaDevices.getUserMedia = async () => {
    const sound = new AudioContext();
    const tone = sound.createOscillator();
    const out = sound.createMediaStreamDestination();
    tone.connect(out);
    tone.start();
    await sound.resume();
    return (window.microphone = out.stream);
  })`);
  await view.fill("#description", "A fox game.");
  await view.click("Speak");
  await view.see("Stop listening · 1 s");
  await view.picture("speak");
  await view.click("Stop listening");
  await view.until("the words", "document.querySelector('#description').value === 'A fox game. It has an owl.'");
  expect(made.studio.state().projects).toEqual([]);
  // The microphone is let go.
  expect(await view.page.evaluate<boolean>("window.microphone.getTracks().every((track) => track.readyState === 'ended')")).toBe(true);
  const [sent] = whisper.heard;
  const header = Buffer.from(sent!);
  expect([header.readUInt16LE(22), header.readUInt32LE(24), header.readUInt16LE(34)]).toEqual([1, 16000, 16]);
  expect(header.length).toBeGreaterThan(44 + 16000);

  // A refused microphone says what to do.
  await view.page.evaluate("void (navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('no', 'NotAllowedError'); })");
  await view.click("Speak");
  await view.see("Allow it for this page");
  expect(view.errors).toEqual([]);
}, 60000);

test("a page with no microphone links to the secure address, with its key", async () => {
  const made = await studioFixture({ speech: fakeWhisper().address });
  ends.push(made.clean, made.stop);
  const share = { name: "studio.test", address: "::1", certificate: new Certificate(pem()) };
  const server = serveStudio(made.studio, made.folder, { share, token: made.server.token });
  ends.push(server.stop);
  const state = async () =>
    (await fetch(`http://127.0.0.1:${server.port}/api/state`, { headers: { "x-studio-token": server.token } })).json();
  const { secure } = (await state()) as { secure: string };
  const view = await openStudio(made.server.url);
  ends.push(() => view.page.close());
  await view.until("the button", "document.querySelector('[data-test=speak]')");
  // What a browser does on a plain shared address.
  await view.page.evaluate(`void (Object.defineProperty(navigator, "mediaDevices", { value: undefined }), window.plain = window.fetch,
    window.fetch = async (...all) => { const answer = await plain(...all); return String(all[0]).endsWith("/state")
      ? Response.json({ ...(await answer.json()), secure: ${JSON.stringify(secure)} }) : answer; })`);
  await view.until("the link", "document.querySelector('[data-test=speak-secure]')");
  expect(await view.page.evaluate<string>("document.querySelector('[data-test=speak-secure]').href")).toBe(`${secure}#${server.token}`);
}, 60000);

function pem() {
  const folder = mkdtempSync(join(tmpdir(), "studio-cert-"));
  const [key, cert] = [join(folder, "key.pem"), join(folder, "cert.pem")];
  const made = Bun.spawnSync(
    ["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=studio.test", "-keyout", key, "-out", cert],
    { stderr: "ignore" },
  );
  if (made.exitCode) throw new Error("This test needs openssl.");
  return { key: readFileSync(key, "utf8"), cert: readFileSync(cert, "utf8") };
}

test("the shared studio and its games also answer over HTTPS, once there is a certificate", async () => {
  const made = await studioFixture();
  ends.push(made.clean, made.stop);
  const certificate = new Certificate();
  // This computer's other local address stands in for its Tailscale one.
  const share = { name: "studio.test", address: "::1", certificate };
  const server = serveStudio(made.studio, join(made.folder, "ui"), { share });
  const game = serveGame(() => import.meta.dir, { share, sandbox: true });
  ends.push(server.stop, game.stop);
  expect([server.secure, game.securePort]).toEqual([null, null]);

  certificate.set(pem());
  const port = Number(new URL(server.secure!).port);
  expect(server.secure).toBe(`https://studio.test:${port}/`);
  const ask = (port: number, path: string, headers = {}) =>
    fetch(`https://[::1]:${port}${path}`, {
      headers: { host: `studio.test:${port}`, ...headers },
      tls: { rejectUnauthorized: false },
      keepalive: false,
    });
  const page = await ask(port, "/");
  expect(page.status).toBe(200);
  expect(page.headers.get("content-security-policy")).toContain("frame-src https://studio.test:*;");
  const token = { "x-studio-token": server.token };
  const state = await ask(port, "/api/state", { ...token, origin: `https://studio.test:${port}` });
  expect(((await state.json()) as { secure: string }).secure).toBe(server.secure!);
  expect((await ask(port, "/api/state")).status).toBe(401);
  expect((await ask(port, "/api/state", { ...token, origin: `http://studio.test:${port}` })).status).toBe(403);
  expect((await ask(port, "/", { host: `evil.test:${port}` })).status).toBe(403);
  const file = await ask(game.securePort!, "/share.test.ts");
  expect(file.headers.get("content-security-policy")).toMatch(/script-src 'self' https:\/\/[^ ]+:\d+ /);
  // The plain address goes on.
  expect((await fetch(`http://[::1]:${server.port}/`, { headers: { host: `studio.test:${server.port}` } })).status).toBe(200);

  // A renewed certificate is used at once, on the same port.
  certificate.set(pem());
  expect(server.secure).toBe(`https://studio.test:${port}/`);
  expect((await ask(port, "/")).status).toBe(200);
});
