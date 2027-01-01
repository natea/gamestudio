import { afterEach, beforeEach, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findOnModrinth, type ModRelease, modrinthProject, modrinthRefusal, uploadToCurseForge, uploadToModrinth } from "../src/index.ts";
import { FakeStores } from "./fake-stores.ts";

const data = "a tested mod file";
const release: ModRelease = {
  full: "1.1.0+26.4.1",
  version: "1.1.0",
  minecraft: "26.4.1",
  file: "fox-whistle-1.1.0+26.4.1.jar",
  sha512: createHash("sha512").update(data).digest("hex"),
  bytes: data.length,
  changelog: "- The whistle reaches further.",
  license: "MIT",
  environment: "*",
  ownAssets: 0,
  made: "2027-01-01T00:00:00Z",
};
let stores: FakeStores;
let folder: string;
let path: string;
beforeEach(() => {
  stores = new FakeStores();
  folder = mkdtempSync(join(tmpdir(), "mod-stores-"));
  path = join(folder, release.file);
  writeFileSync(path, data);
});
afterEach(() => {
  stores.stop();
  rmSync(folder, { recursive: true, force: true });
});
const modrinth = () => ({ token: stores.token, api: stores.modrinth, seconds: 1 });
const curseforge = () => ({ token: stores.token, api: stores.curseforge, seconds: 1 });
const toModrinth = async () =>
  uploadToModrinth(await modrinthProject("https://modrinth.com/mod/fox-whistle", modrinth()), release, path, modrinth());
const toCurseForge = (wait = true) => uploadToCurseForge({ id: "123456", name: "Fox Whistle" }, release, path, wait, curseforge());

test("an unlisted Modrinth project gets the file, with what it needs", async () => {
  const sent = await toModrinth();
  expect(sent).toMatchObject({ state: "sent", link: "https://modrinth.com/project/fox-whistle/version/VERSION1" });
  const [upload] = stores.uploads;
  expect(upload!.data).toEqual({
    project_id: "AABBCCDD",
    name: "Fox Whistle 1.1.0+26.4.1",
    version_number: "1.1.0+26.4.1",
    changelog: "- The whistle reaches further.",
    dependencies: [{ project_id: "P7dR8mSH", dependency_type: "required" }],
    game_versions: ["26.4.1"],
    version_type: "release",
    loaders: ["fabric"],
    environment: "client_and_server",
    featured: false,
    file_parts: ["file"],
    primary_file: "file",
  });
  expect(await upload!.file.text()).toBe(data);
  expect(upload!.file.name).toBe(release.file);
  expect(upload!.agent).toBe("game-studio (mod upload)");
});

test.each([
  ["approved", null, false],
  ["unlisted", "approved", false],
  ["draft", "listed", false],
  ["processing", "unlisted", false],
  ["archived", null, false],
  ["withheld", null, false],
  ["something-new", null, false],
  [undefined, null, false],
  ["draft", null, true],
  ["private", null, true],
  ["unlisted", "unlisted", true],
])("Modrinth status %p asking for %p may get a file: %p", async (status, requested, may) => {
  expect(modrinthRefusal(status, requested) === "").toBe(may);
  stores.project = { ...stores.project, status, requested_status: requested };
  if (may) expect((await toModrinth()).state).toBe("sent");
  else {
    await expect(toModrinth()).rejects.toThrow("so nothing was sent");
    expect(stores.uploads).toEqual([]);
  }
});

test("a refusal gives the store's reason, and a wrong token is never repeated", async () => {
  stores.answer = "refuse";
  expect(await toModrinth()).toEqual({ state: "refused", reason: "Version exists already" });
  expect(await toCurseForge()).toEqual({ state: "refused", reason: "Invalid file" });
  const wrong = await uploadToCurseForge({ id: "1", name: "x" }, release, path, true, { ...curseforge(), token: "secret-wrong-token" });
  expect(wrong.state).toBe("refused");
  expect(JSON.stringify(wrong)).not.toContain("secret-wrong-token");
  await expect(modrinthProject("fox-whistle", { ...modrinth(), token: "secret-wrong-token" })).rejects.toThrow("refused the token");
});

test("a lost answer is unknown, sent once, and Modrinth can be asked", async () => {
  stores.answer = "lose";
  const [one, two] = await Promise.all([toModrinth(), toCurseForge()]);
  expect(one).toMatchObject({ state: "unknown", link: "https://modrinth.com/project/fox-whistle/versions" });
  expect(two).toMatchObject({ state: "unknown", link: "https://authors.curseforge.com/#/projects/123456/files" });
  expect(stores.uploads).toHaveLength(2);
  expect(await findOnModrinth("fox-whistle", release, modrinth())).toMatchObject({ state: "sent" });
  stores.versions = [];
  expect(await findOnModrinth("fox-whistle", release, modrinth())).toMatchObject({ state: "refused" });
  stores.stop();
  expect(await findOnModrinth("fox-whistle", release, modrinth())).toBeNull();
});

test("an error page from a store is unknown too, not refused", async () => {
  stores.answer = "break";
  expect((await toModrinth()).state).toBe("unknown");
  expect((await toCurseForge()).state).toBe("unknown");
});

test("CurseForge waits for the user unless told otherwise, and is told about Fabric API", async () => {
  expect(await toCurseForge()).toMatchObject({ state: "sent", review: expect.stringContaining("release it there yourself") });
  await toCurseForge(false);
  const [waiting, live] = stores.uploads;
  expect(waiting!.path).toBe("/curseforge/projects/123456/upload-file");
  expect(waiting!.data).toEqual({
    changelog: "- The whistle reaches further.",
    changelogType: "markdown",
    displayName: "Fox Whistle 1.1.0+26.4.1",
    gameVersionNames: ["26.4.1", "Fabric", "Java 25", "Client", "Server"],
    releaseType: "release",
    isMarkedForManualRelease: true,
    relations: { projects: [{ slug: "fabric-api", type: "requiredDependency" }] },
  });
  expect(live!.data.isMarkedForManualRelease).toBe(false);
});

test("a file that isn't the tested one is never sent", async () => {
  writeFileSync(path, "something else");
  await expect(toModrinth()).rejects.toThrow("not the one that was tested");
  await expect(toCurseForge()).rejects.toThrow("not the one that was tested");
  expect(stores.uploads).toEqual([]);
});

test("addresses that can't be a project are refused before anything is asked", async () => {
  await expect(modrinthProject("../user", modrinth())).rejects.toThrow("address of the Modrinth project");
  await expect(modrinthProject("unknown-mod", modrinth())).rejects.toThrow("no such project");
  await expect(uploadToCurseForge({ id: "fox-whistle", name: "x" }, release, path, true, curseforge())).rejects.toThrow("project's number");
});
