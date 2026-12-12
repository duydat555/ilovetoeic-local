/** A local development client must never accept a production API origin. */
export function isLocalUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password
    )
      return false;
    if (["localhost", "[::1]"].includes(url.hostname)) return true;
    // Tailscale tunnel to the developer machine (HTTPS only, e.g.
    // https://my-mac.tailnet-name.ts.net:8443). Not a production origin.
    if (url.protocol === "https:" && url.hostname.endsWith(".ts.net"))
      return url.hostname.split(".").length >= 3;
    const parts = url.hostname.split(".");
    if (
      parts.length !== 4 ||
      parts.some((part) => !/^\d{1,3}$/.test(part) || Number(part) > 255)
    )
      return false;
    const [first, second] = parts.map(Number);
    return (
      first === 127 ||
      first === 10 ||
      (first === 192 && second === 168) ||
      (first === 172 && second >= 16 && second <= 31)
    );
  } catch {
    return false;
  }
}
export function resolveLocalPath(base: string, path: string): string {
  if (
    !isLocalUrl(base) ||
    !path.startsWith("/") ||
    path.startsWith("//") ||
    path.includes("\\")
  )
    throw new Error("Only paths on the configured local server are allowed.");
  const result = new URL(path, base);
  if (result.origin !== new URL(base).origin)
    throw new Error("The local server origin cannot change.");
  return result.toString();
}
