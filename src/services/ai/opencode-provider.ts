import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { join, dirname } from "node:path";
import { generateText, Output } from "ai";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import type { ZodType } from "zod";

const OPENCODE_ZEN_BASE_URL = "https://opencode.ai/zen/v1";
const OPENCODE_GO_BASE_URL = "https://opencode.ai/zen/go/v1";
const GEMINI_CODE_ASSIST_ENDPOINT = "https://cloudcode-pa.googleapis.com";

type OAuthAuth = { type: "oauth"; refresh: string; access: string; expires: number };
type ApiAuth = { type: "api"; key: string };
type Auth = OAuthAuth | ApiAuth;

// --- State (set from plugin init in index.ts) ---
let _statePath: string | null = null;
let _connectedProviders: string[] = [];

export function setStatePath(path: string): void {
  _statePath = path;
}

export function getStatePath(): string {
  if (!_statePath) {
    throw new Error("opencode state path not initialized. Plugin may not be fully started.");
  }
  return _statePath;
}

export function setConnectedProviders(providers: string[]): void {
  _connectedProviders = providers;
}

export function isProviderConnected(providerName: string): boolean {
  return _connectedProviders.includes(providerName);
}

// --- Auth ---
function findAuthJsonPath(statePath: string): string | undefined {
  const candidates = [
    join(statePath, "auth.json"),
    join(dirname(statePath), "share", "opencode", "auth.json"),
    join(statePath.replace("/state/", "/share/"), "auth.json"),
  ];
  return candidates.find(existsSync);
}

export function readOpencodeAuth(statePath: string, providerName: string): Auth {
  const authPath = findAuthJsonPath(statePath);
  let raw: string | undefined;
  if (authPath) {
    try {
      raw = readFileSync(authPath, "utf-8");
    } catch {}
  }
  if (!raw || !authPath) {
    throw new Error(
      `opencode auth.json not found at ${authPath ?? statePath}. Is opencode authenticated?`
    );
  }
  let parsed: Record<string, Auth>;
  try {
    parsed = JSON.parse(raw) as Record<string, Auth>;
  } catch {
    throw new Error(`Failed to read opencode auth.json: invalid JSON`);
  }
  const auth = parsed[providerName];
  if (!auth) {
    const connected = Object.keys(parsed).join(", ") || "none";
    throw new Error(
      `Provider '${providerName}' not found in opencode auth.json. Connected providers: ${connected}`
    );
  }
  return auth;
}

function readOpencodeAuthOptional(statePath: string, ...providerNames: string[]): Auth | null {
  const authPath = findAuthJsonPath(statePath);
  if (!authPath) return null;
  try {
    const raw = readFileSync(authPath, "utf-8");
    const parsed = JSON.parse(raw) as Record<string, Auth>;
    for (const name of providerNames) {
      if (parsed[name]) return parsed[name];
    }
    return null;
  } catch {
    return null;
  }
}

// --- OAuth Fetch (Anthropic) ---
const OAUTH_CLIENT_ID = "9d1c250a-e61b-44d9-88ed-5944d1962f5e";
const OAUTH_TOKEN_URL = "https://console.anthropic.com/v1/oauth/token";
const OAUTH_REQUIRED_BETAS = ["oauth-2025-04-20", "interleaved-thinking-2025-05-14"];
const MCP_TOOL_PREFIX = "mcp_";

export function createOAuthFetch(
  statePath: string,
  providerName: string
): (input: string | Request | URL, init?: RequestInit) => Promise<Response> {
  return async (input: string | Request | URL, init?: RequestInit): Promise<Response> => {
    let auth = readOpencodeAuth(statePath, providerName) as OAuthAuth;

    if (!auth.access || auth.expires < Date.now()) {
      const refreshResponse = await fetch(OAUTH_TOKEN_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          grant_type: "refresh_token",
          refresh_token: auth.refresh,
          client_id: OAUTH_CLIENT_ID,
        }),
      });
      if (!refreshResponse.ok) {
        throw new Error(`OAuth token refresh failed: ${refreshResponse.status}`);
      }
      const json = (await refreshResponse.json()) as {
        access_token: string;
        refresh_token: string;
        expires_in: number;
      };
      auth = {
        type: "oauth",
        refresh: json.refresh_token,
        access: json.access_token,
        expires: Date.now() + json.expires_in * 1000,
      };

      const authPath = findAuthJsonPath(statePath);
      if (authPath) {
        try {
          const allAuth = JSON.parse(readFileSync(authPath, "utf-8")) as Record<string, Auth>;
          allAuth[providerName] = auth;
          writeFileSync(authPath, JSON.stringify(allAuth));
        } catch {}
      }
    }

    const requestInit = init ?? {};
    const requestHeaders = new Headers();
    if (input instanceof Request) {
      input.headers.forEach((value, key) => requestHeaders.set(key, value));
    }
    if (requestInit.headers) {
      if (requestInit.headers instanceof Headers) {
        requestInit.headers.forEach((value, key) => requestHeaders.set(key, value));
      } else if (Array.isArray(requestInit.headers)) {
        for (const pair of requestInit.headers) {
          const [key, value] = pair as [string, string];
          if (typeof value !== "undefined") requestHeaders.set(key, value);
        }
      } else {
        for (const [key, value] of Object.entries(requestInit.headers as Record<string, string>)) {
          if (typeof value !== "undefined") requestHeaders.set(key, String(value));
        }
      }
    }

    const incomingBeta = requestHeaders.get("anthropic-beta") ?? "";
    const incomingBetas = incomingBeta
      .split(",")
      .map((b) => b.trim())
      .filter(Boolean);
    const mergedBetas = [...new Set([...OAUTH_REQUIRED_BETAS, ...incomingBetas])].join(",");

    requestHeaders.set("authorization", `Bearer ${auth.access}`);
    requestHeaders.set("anthropic-beta", mergedBetas);
    requestHeaders.set("user-agent", "claude-cli/2.1.2 (external, cli)");
    requestHeaders.delete("x-api-key");

    let body = requestInit.body;
    if (body && typeof body === "string") {
      try {
        const parsed = JSON.parse(body) as Record<string, unknown>;
        if (parsed.tools && Array.isArray(parsed.tools)) {
          parsed.tools = (parsed.tools as Array<Record<string, unknown>>).map((tool) => ({
            ...tool,
            name: tool.name ? `${MCP_TOOL_PREFIX}${tool.name as string}` : tool.name,
          }));
        }
        if (parsed.messages && Array.isArray(parsed.messages)) {
          parsed.messages = (parsed.messages as Array<Record<string, unknown>>).map((msg) => {
            if (msg.content && Array.isArray(msg.content)) {
              msg.content = (msg.content as Array<Record<string, unknown>>).map((block) => {
                if (block.type === "tool_use" && block.name) {
                  return { ...block, name: `${MCP_TOOL_PREFIX}${block.name as string}` };
                }
                return block;
              });
            }
            return msg;
          });
        }
        body = JSON.stringify(parsed);
      } catch {}
    }

    let requestInput: string | Request | URL = input;
    try {
      let requestUrl: URL | null = null;
      if (typeof input === "string" || input instanceof URL) {
        requestUrl = new URL(input.toString());
      } else if (input instanceof Request) {
        requestUrl = new URL(input.url);
      }
      if (requestUrl?.pathname === "/v1/messages" && !requestUrl.searchParams.has("beta")) {
        requestUrl.searchParams.set("beta", "true");
        requestInput =
          input instanceof Request ? new Request(requestUrl.toString(), input) : requestUrl;
      }
    } catch {}

    const response = await fetch(requestInput, { ...requestInit, body, headers: requestHeaders });

    if (response.body) {
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        async pull(controller) {
          const { done, value } = await reader.read();
          if (done) {
            controller.close();
            return;
          }
          let text = decoder.decode(value, { stream: true });
          text = text.replace(/"name"\s*:\s*"mcp_([^"]+)"/g, '"name": "$1"');
          controller.enqueue(encoder.encode(text));
        },
      });
      return new Response(stream, {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      });
    }

    return response;
  };
}

// --- Model Family Routing ---

export type ModelFamily = "openai" | "anthropic" | "google" | "openai-chat";

export function resolveModelFamily(modelId: string, service: "zen" | "go"): ModelFamily {
  const lower = modelId.toLowerCase();

  if (service === "go") {
    if (lower.startsWith("minimax-")) return "anthropic";
    return "openai-chat";
  }

  if (lower.startsWith("gpt-") || lower.startsWith("codex-")) {
    return "openai";
  }
  if (lower.startsWith("claude-")) {
    return "anthropic";
  }
  if (lower.startsWith("gemini-")) {
    return "google";
  }
  return "openai-chat";
}

function createModelForFamily(
  family: ModelFamily,
  baseURL: string,
  apiKey: string,
  modelId: string
) {
  switch (family) {
    case "openai":
    case "openai-chat":
      return createOpenAI({ baseURL, apiKey })(modelId);
    case "anthropic":
      return createAnthropic({ baseURL, apiKey })(modelId);
    case "google":
      return createGoogleGenerativeAI({ baseURL, apiKey })(modelId);
  }
}

// --- Google Gemini OAuth Support ---

type GoogleOAuthFetch = (input: string | Request | URL, init?: RequestInit) => Promise<Response>;

function tryBuildGoogleOAuthFetch(statePath: string): GoogleOAuthFetch | null {
  const auth = readOpencodeAuthOptional(statePath, "opencode-gemini-auth", "google");
  if (!auth || auth.type !== "oauth") return null;

  return async (input: string | Request | URL, init?: RequestInit): Promise<Response> => {
    const { refreshGeminiAccessToken } = await import("./google-gemini-auth.js");

    const freshAuth = readOpencodeAuthOptional(statePath, "opencode-gemini-auth", "google");
    if (!freshAuth || freshAuth.type !== "oauth") {
      throw new Error(
        "Google Gemini OAuth auth data is missing or invalid. Re-authenticate via opencode-gemini-auth."
      );
    }

    const raw = (freshAuth as OAuthAuth).refresh ?? "";
    const [rt = "", pj = "", mp = ""] = raw.split("|");
    const refreshToken = rt.trim();
    if (!refreshToken) {
      throw new Error(
        "Google Gemini OAuth refresh token not found. Re-authenticate via opencode-gemini-auth."
      );
    }

    const accessToken = await refreshGeminiAccessToken({ refreshToken, statePath });
    const effectiveProjectId = (pj || mp).trim();

    const headers = new Headers(init?.headers);
    headers.set("Authorization", `Bearer ${accessToken}`);
    headers.delete("x-api-key");
    headers.delete("x-goog-api-key");

    const urlStr =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : (input as Request).url;
    const modelMatch = urlStr.match(/\/models\/([^:]+):(\w+)/);

    if (urlStr.includes("generativelanguage.googleapis.com") && modelMatch) {
      const [, modelId, action] = modelMatch;
      const isStreaming = action === "streamGenerateContent";
      const transformedUrl = `${GEMINI_CODE_ASSIST_ENDPOINT}/v1internal:${action}${isStreaming ? "?alt=sse" : ""}`;

      headers.set(
        "User-Agent",
        `GeminiCLI/2.0.0/${modelId} (${process.platform}; ${process.arch}; terminal)`
      );
      headers.set("x-activity-request-id", randomUUID());

      let body = init?.body;
      if (typeof body === "string" && effectiveProjectId) {
        try {
          const parsed = JSON.parse(body) as Record<string, unknown>;
          body = JSON.stringify({
            project: effectiveProjectId,
            model: modelId,
            user_prompt_id: randomUUID(),
            request: parsed,
          });
        } catch {}
      }

      const response = await fetch(transformedUrl, { ...init, headers, body });

      if (response.ok) {
        const contentType = response.headers.get("content-type") ?? "";
        if (contentType.includes("application/json")) {
          try {
            const text = await response.text();
            const parsed = JSON.parse(text) as Record<string, unknown>;
            if (parsed.response && typeof parsed.response === "object") {
              return new Response(JSON.stringify(parsed.response), {
                status: response.status,
                statusText: response.statusText,
                headers: response.headers,
              });
            }
            return new Response(text, {
              status: response.status,
              statusText: response.statusText,
              headers: response.headers,
            });
          } catch {}
        }
      }

      return response;
    }

    return fetch(input, { ...init, headers });
  };
}

// --- Provider ---
export function createOpencodeAIProvider(providerName: string, auth: Auth, statePath?: string) {
  if (providerName === "anthropic") {
    if (auth.type === "oauth") {
      if (!statePath) throw new Error("statePath is required for OAuth authentication");
      return createAnthropic({
        apiKey: "",
        fetch: createOAuthFetch(statePath, providerName) as unknown as typeof globalThis.fetch,
      });
    }
    return createAnthropic({ apiKey: auth.key });
  }
  if (providerName === "openai") {
    if (auth.type === "oauth") {
      throw new Error("OpenAI does not support OAuth authentication. Use an API key instead.");
    }
    return createOpenAI({ apiKey: auth.key });
  }
  if (providerName === "google") {
    if (auth.type === "api") {
      return createGoogleGenerativeAI({ apiKey: auth.key });
    }
    if (auth.type === "oauth") {
      throw new Error(
        "Google OAuth via opencode-gemini-auth is not supported in this context. " +
          "Use the opencodeProvider bridge path which handles OAuth automatically, " +
          "or configure a Google API key directly."
      );
    }
    throw new Error("Invalid auth type for google provider");
  }
  if (providerName === "opencode" || providerName === "opencode-zen") {
    if (auth.type !== "api") {
      throw new Error("OpenCode Zen requires an API key. Use `opencode auth connect` to set up.");
    }
    const baseURL = OPENCODE_ZEN_BASE_URL;
    return (modelId: string) =>
      createModelForFamily(resolveModelFamily(modelId, "zen"), baseURL, auth.key, modelId);
  }
  if (providerName === "opencode-go") {
    if (auth.type !== "api") {
      throw new Error("OpenCode Go requires an API key. Use `opencode auth connect` to set up.");
    }
    const baseURL = OPENCODE_GO_BASE_URL;
    return (modelId: string) =>
      createModelForFamily(resolveModelFamily(modelId, "go"), baseURL, auth.key, modelId);
  }
  throw new Error(
    `Unsupported opencode provider: '${providerName}'. Supported providers: anthropic, openai, google, opencode, opencode-zen, opencode-go`
  );
}

// --- Structured Output ---
export async function generateStructuredOutput<T>(options: {
  providerName: string;
  modelId: string;
  statePath: string;
  systemPrompt: string;
  userPrompt: string;
  schema: ZodType<T>;
  temperature?: number;
}): Promise<T> {
  const providersToTry: string[] =
    options.providerName === "google" ? ["google", "opencode-gemini-auth"] : [options.providerName];

  let auth: Auth | null = null;
  let resolvedProvider = options.providerName;

  if (options.providerName === "google") {
    auth = readOpencodeAuthOptional(options.statePath, ...providersToTry);
    if (!auth) {
      throw new Error(
        `Google provider not found in auth.json. Run \`opencode auth login google\` with an API key, or install the opencode-gemini-auth plugin for OAuth-based Gemini CLI access.`
      );
    }
    if (auth.type === "oauth") {
      const customFetch = tryBuildGoogleOAuthFetch(options.statePath);
      if (!customFetch) {
        throw new Error(
          "Google OAuth auth data found but could not initialize token refresh. " +
            "Re-authenticate with `opencode auth login google` or connect via opencode-gemini-auth plugin."
        );
      }
      const model = createGoogleGenerativeAI({
        apiKey: "",
        fetch: customFetch as unknown as typeof globalThis.fetch,
      })(options.modelId);
      const result = await generateText({
        model,
        system: options.systemPrompt,
        prompt: options.userPrompt,
        output: Output.object({ schema: options.schema }),
        temperature: options.temperature ?? 0.3,
      });
      return result.output as T;
    }
  } else {
    auth = readOpencodeAuth(options.statePath, options.providerName);
  }

  const provider = createOpencodeAIProvider(resolvedProvider, auth, options.statePath);
  const result = await generateText({
    model: provider(options.modelId),
    system: options.systemPrompt,
    prompt: options.userPrompt,
    output: Output.object({ schema: options.schema }),
    temperature: options.temperature ?? 0.3,
  });
  return result.output as T;
}
