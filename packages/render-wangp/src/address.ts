import { StudioError } from "@studio/core";

export type Reach = "local" | "private" | "public";

/** Where an address leads. Names we can't place count as public. */
export function reach(host: string): Reach {
  const name = host
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "");
  if (name === "localhost" || name.endsWith(".localhost") || name === "::1" || /^127(\.\d{1,3}){3}$/.test(name)) return "local";
  if (/^(10(\.\d{1,3}){3}|192\.168(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2}|169\.254(\.\d{1,3}){2})$/.test(name))
    return "private";
  // 100.64.0.0/10 is used by private networks such as Tailscale.
  if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])(\.\d{1,3}){2}$/.test(name)) return "private";
  if (/^f[cd][0-9a-f]{2}:|^fe80:/.test(name)) return "private";
  if (/\.(local|lan|home|internal|ts\.net)$/.test(name) || /^[a-z0-9-]+$/.test(name)) return "private";
  return "public";
}

/** Cleans an address, and refuses any that would send the password or the work in the clear. */
export function checkAddress(text: string, networkIsPrivate = false): string {
  let url: URL;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(text.trim()) ? text.trim() : `http://${text.trim()}`);
  } catch {
    throw new StudioError("That is not a web address. Use something like http://localhost:7860.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new StudioError("The address must start with https:// or http://.");
  if (url.username || url.password) throw new StudioError("Put the password in its own field, not in the address.");
  if (url.protocol === "http:") {
    const where = reach(url.hostname);
    if (where === "public")
      throw new StudioError(
        "This address is on the public internet, so it needs HTTPS. With plain http:// anyone on the way could read your password and take over the computer.",
      );
    if (where === "private" && !networkIsPrivate)
      throw new StudioError(
        "This address isn't encrypted. Confirm that you trust everyone on this network, or use HTTPS or an SSH tunnel.",
      );
  }
  return url.origin;
}
