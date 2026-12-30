import {
  type HostHealth,
  HostUnreachable,
  JobNotFound,
  type RenderJob,
  type RenderProvider,
  type RenderRequest,
  StudioError,
} from "@studio/core";
import { checkAddress } from "./address.ts";

/** WanGP versions this studio has been tested with. */
export const TESTED = ["21.33"];

export interface HostSettings {
  address: string;
  /** The user said everyone on this network can be trusted. Needed for http:// on a private network. */
  networkIsPrivate?: boolean;
  password?: string;
}

/** Talks to the studio_bridge plugin inside the user's own WanGP. */
export class WanGPProvider implements RenderProvider {
  private origin: string;
  private cookie = "";

  constructor(private settings: HostSettings) {
    this.origin = checkAddress(settings.address, settings.networkIsPrivate);
  }

  async health(): Promise<HostHealth> {
    const not = (reason: string): HostHealth => ({ ready: false, reason, version: "", gpu: "" });
    let response: Response;
    try {
      response = await this.call("/studio_bridge/health");
    } catch (error) {
      if (error instanceof HostUnreachable) return not(error.message);
      if (error instanceof StudioError) return { ...not(error.message), refused: true };
      throw error;
    }
    const found = (await response.json().catch(() => null)) as {
      bridge?: string;
      wangp?: string;
      gpu?: string;
      ready?: boolean;
      reason?: string;
    } | null;
    if (response.status === 404 || (response.ok && !found?.bridge))
      return not(
        "WanGP answers, but the Studio Bridge plugin is missing. Copy plugins/studio_bridge into WanGP's plugins folder, turn it on in WanGP's Plugins tab and restart WanGP.",
      );
    if (!response.ok || !found) return not(`WanGP answered with an error (${response.status}).`);
    const version = String(found.wangp ?? "unknown");
    return {
      ready: found.ready === true,
      reason: found.reason ?? "",
      version,
      gpu: String(found.gpu ?? "unknown"),
      ...(TESTED.includes(version)
        ? {}
        : { warning: `This is WanGP ${version}. The studio was tested with ${TESTED.join(", ")}, so some things may not work.` }),
    };
  }

  submit = (request: RenderRequest) => this.json<RenderJob>("/studio_bridge/jobs", request);
  events = (id: string, after: number) => this.json<RenderJob>(`/studio_bridge/jobs/${encodeURIComponent(id)}?after=${after}`);
  cancel = (id: string) => this.json<RenderJob>(`/studio_bridge/jobs/${encodeURIComponent(id)}/cancel`, {});

  async download(id: string, file: number): Promise<Uint8Array> {
    const response = await this.checked(await this.call(`/studio_bridge/jobs/${encodeURIComponent(id)}/files/${file}`, undefined, 300000));
    return response.bytes().catch(() => {
      throw new HostUnreachable("The connection dropped during the download.");
    });
  }

  private async json<T>(path: string, body?: unknown): Promise<T> {
    const response = await this.checked(await this.call(path, body));
    return (await response.json().catch(() => {
      throw new HostUnreachable("The connection dropped.");
    })) as T;
  }

  private async checked(response: Response) {
    if (response.ok) return response;
    const detail = ((await response.json().catch(() => null)) as { detail?: string } | null)?.detail;
    if (response.status === 404) {
      // Without the plugin every address is missing. That says nothing about the job.
      if (detail !== "No such job." && detail !== "No such file.")
        throw new HostUnreachable("The Studio Bridge plugin is not running in WanGP.");
      throw new JobNotFound(detail);
    }
    if (response.status >= 500) throw new HostUnreachable(`WanGP answered with an error (${response.status}).`);
    throw new StudioError(detail ?? `WanGP refused the request (${response.status}).`);
  }

  private async call(path: string, body?: unknown, timeout = 30000): Promise<Response> {
    const send = () =>
      this.fetch(path, {
        method: body === undefined ? "GET" : "POST",
        headers: { accept: "application/json", ...(body === undefined ? {} : { "content-type": "application/json" }) },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeout),
      });
    let response = await send();
    // A WanGP restart ends every sign-in, so sign in again once.
    if (response.status === 401 || response.status === 303) {
      await this.signIn();
      response = await send();
      if (response.status === 401 || response.status === 303) throw new StudioError("WanGP did not accept the sign-in.");
    }
    return response;
  }

  private async signIn() {
    if (!this.settings.password) throw new StudioError("WanGP asks for a password. Add it in the studio's settings.");
    const page = await this.fetch("/auth/login", { headers: { accept: "text/html" } });
    const csrf = /name="csrf"[^>]*value="([^"]*)"|value="([^"]*)"[^>]*name="csrf"/.exec(await page.text());
    const form = new URLSearchParams({ password: this.settings.password, ...(csrf ? { csrf: csrf[1] ?? csrf[2]! } : {}) });
    const response = await this.fetch("/auth/login", { method: "POST", body: form, headers: { origin: this.origin } });
    if (response.status === 429)
      throw new StudioError("WanGP is refusing sign-ins for a moment after too many wrong passwords. Wait a minute and try again.");
    const cookie = response.headers.getSetCookie()[0]?.split(";")[0];
    if (response.status !== 303 || !cookie) throw new StudioError("WanGP did not accept the password.");
    this.cookie = cookie;
  }

  private async fetch(path: string, init: RequestInit): Promise<Response> {
    const headers = new Headers(init.headers);
    if (this.cookie) headers.set("cookie", this.cookie);
    try {
      // Redirects are never followed: the password must not travel to another address.
      return await fetch(this.origin + path, { signal: AbortSignal.timeout(30000), ...init, headers, redirect: "manual" });
    } catch {
      throw new HostUnreachable("The WanGP computer does not answer. Check that it is on and WanGP is running.");
    }
  }
}
