#!/usr/bin/env node
// Stamps a release version into app.json before `expo prebuild` in CI.
// Usage: node scripts/release-config.mjs <version> <buildNumber> [apiUrl]
// - version: semver "X.Y.Z" (a leading "v" or "mobile-v" is stripped)
// - buildNumber: positive integer (CI run number) -> iOS buildNumber / Android versionCode
// - apiUrl: optional EXPO_PUBLIC_API_URL; must pass the shared local-development check (local network or https://*.ts.net).
// Writes the resolved values to $GITHUB_OUTPUT when present. Never commits anything.
import { readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isLocalUrl } from "../../packages/shared/src/local-development.ts";

const here = dirname(fileURLToPath(import.meta.url));
const appJsonPath = resolve(here, "../app.json");

export function parseVersion(raw) {
  const version = String(raw ?? "").trim().replace(/^(mobile-)?v/, "");
  if (!/^\d+\.\d+\.\d+$/.test(version))
    throw new Error(`Invalid version "${raw}". Expected X.Y.Z or mobile-vX.Y.Z.`);
  return version;
}

export function parseBuildNumber(raw) {
  const n = Number(raw);
  // Android versionCode must be a positive int <= 2100000000.
  if (!Number.isInteger(n) || n < 1 || n > 2_100_000_000)
    throw new Error(`Invalid build number "${raw}".`);
  return n;
}

function main() {
  const [, , rawVersion, rawBuild, rawApi = ""] = process.argv;
  const version = parseVersion(rawVersion);
  const build = parseBuildNumber(rawBuild);
  const apiUrl = rawApi.trim();
  if (apiUrl && !isLocalUrl(apiUrl))
    throw new Error(
      "API URL must be a local development origin (localhost, 127.x, 10.x, 172.16-31.x, 192.168.x, or https://*.ts.net Tailscale tunnel) without credentials.",
    );

  const config = JSON.parse(readFileSync(appJsonPath, "utf8"));
  config.expo.version = version;
  config.expo.ios = { ...config.expo.ios, buildNumber: String(build) };
  config.expo.android = { ...config.expo.android, versionCode: build };
  writeFileSync(appJsonPath, `${JSON.stringify(config, null, 2)}\n`);

  const out = process.env.GITHUB_OUTPUT;
  if (out) appendFileSync(out, `version=${version}\nbuild=${build}\napi_url=${apiUrl}\n`);
  console.log(`app.json -> version ${version}, build ${build}${apiUrl ? `, API ${apiUrl}` : ", default local API"}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
