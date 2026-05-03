import { readFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { createHash } from "node:crypto";

const GOOGLE_TOKEN_REFRESH_URL = "https://oauth2.googleapis.com/token";
const CACHE_DIR_ENV = process.env.XDG_CACHE_HOME || join(process.env.HOME || "/tmp", ".cache");
const TOKEN_CACHE_PATH = join(
  CACHE_DIR_ENV,
  "opencode",
  "opencode-mem",
  "google-access-tokens.json"
);

interface CachedToken {
  accessToken: string;
  expiresAt: number;
  projectId: string;
}

let _cachedCredentials: { clientId: string; clientSecret: string } | null = null;
let _credentialResolved = false;

async function resolveClientCredentials(): Promise<{
  clientId: string;
  clientSecret: string;
}> {
  if (_credentialResolved && _cachedCredentials) return _cachedCredentials;

  const paths = [
    "opencode-gemini-auth/dist/src/constants.js",
    "opencode-gemini-auth/src/constants.js",
  ];

  for (const specifier of paths) {
    try {
      const mod = await import(specifier);
      const clientId = normalize(mod.GEMINI_CLIENT_ID);
      const clientSecret = normalize(mod.GEMINI_CLIENT_SECRET);
      if (clientId && clientSecret) {
        _cachedCredentials = { clientId, clientSecret };
        _credentialResolved = true;
        return _cachedCredentials!;
      }
    } catch {
      continue;
    }
  }

  throw new Error(
    "Could not resolve opencode-gemini-auth credentials. " +
      "Ensure the opencode-gemini-auth plugin is installed."
  );
}

function normalize(val: unknown): string | undefined {
  if (typeof val === "string" && val.length > 0) return val;
  return undefined;
}

function readTokenCache(): Record<string, CachedToken> {
  try {
    const raw = readFileSync(TOKEN_CACHE_PATH, "utf-8");
    return JSON.parse(raw) as Record<string, CachedToken>;
  } catch {
    return {};
  }
}

function writeTokenCache(cache: Record<string, CachedToken>): void {
  try {
    const dir = dirname(TOKEN_CACHE_PATH);
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
    writeFileSync(TOKEN_CACHE_PATH, JSON.stringify(cache, null, 2));
  } catch {}
}

export async function refreshGeminiAccessToken(params: {
  refreshToken: string;
  statePath: string;
}): Promise<string> {
  const cacheKey = createHash("sha256").update(params.refreshToken).digest("hex").slice(0, 16);
  const cache = readTokenCache();
  const cached = cache[cacheKey];
  if (cached && cached.expiresAt > Date.now() + 120_000) {
    return cached.accessToken;
  }

  const credentials = await resolveClientCredentials();

  const response = await fetch(GOOGLE_TOKEN_REFRESH_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: credentials.clientId,
      client_secret: credentials.clientSecret,
      refresh_token: params.refreshToken,
      grant_type: "refresh_token",
    }),
  });

  if (!response.ok) {
    throw new Error(`Google OAuth token refresh failed: ${response.status}`);
  }

  const data = (await response.json()) as {
    access_token: string;
    expires_in: number;
  };

  cache[cacheKey] = {
    accessToken: data.access_token,
    expiresAt: Date.now() + Math.max(1, data.expires_in) * 1000,
    projectId: "",
  };
  writeTokenCache(cache);

  return data.access_token;
}
