import { afterEach, describe, expect, it, spyOn } from "bun:test";
import * as fs from "node:fs";
import {
  readOpencodeAuth,
  createOpencodeAIProvider,
  createOAuthFetch,
  setStatePath,
  getStatePath,
  setConnectedProviders,
  isProviderConnected,
  resolveModelFamily,
} from "../src/services/ai/opencode-provider.js";

describe("readOpencodeAuth", () => {
  let readSpy: ReturnType<typeof spyOn>;
  let existsSpy: ReturnType<typeof spyOn>;

  afterEach(() => {
    if (readSpy) readSpy.mockRestore();
    if (existsSpy) existsSpy.mockRestore();
  });

  it("returns OAuth auth when provider has oauth type", () => {
    existsSpy = spyOn(fs, "existsSync").mockReturnValue(true);
    readSpy = spyOn(fs, "readFileSync").mockReturnValue(
      JSON.stringify({
        anthropic: { type: "oauth", refresh: "r", access: "a", expires: 9999 },
      })
    );
    const result = readOpencodeAuth("/state", "anthropic");
    expect(result).toEqual({ type: "oauth", refresh: "r", access: "a", expires: 9999 });
  });

  it("returns API auth when provider has api type", () => {
    existsSpy = spyOn(fs, "existsSync").mockReturnValue(true);
    readSpy = spyOn(fs, "readFileSync").mockReturnValue(
      JSON.stringify({ openai: { type: "api", key: "sk-test" } })
    );
    const result = readOpencodeAuth("/state", "openai");
    expect(result).toEqual({ type: "api", key: "sk-test" });
  });

  it("throws when auth.json file is missing", () => {
    existsSpy = spyOn(fs, "existsSync").mockReturnValue(false);
    expect(() => readOpencodeAuth("/state", "anthropic")).toThrow(/not found/);
  });

  it("throws when provider not in auth.json", () => {
    existsSpy = spyOn(fs, "existsSync").mockReturnValue(true);
    readSpy = spyOn(fs, "readFileSync").mockReturnValue(
      JSON.stringify({
        anthropic: { type: "oauth", refresh: "r", access: "a", expires: 9999 },
      })
    );
    expect(() => readOpencodeAuth("/state", "openai")).toThrow(/not found in opencode auth\.json/);
  });

  it("throws when auth.json contains invalid JSON", () => {
    existsSpy = spyOn(fs, "existsSync").mockReturnValue(true);
    readSpy = spyOn(fs, "readFileSync").mockReturnValue("not-json");
    expect(() => readOpencodeAuth("/state", "anthropic")).toThrow(/invalid JSON/);
  });
});

describe("createOpencodeAIProvider", () => {
  let readSpy: ReturnType<typeof spyOn>;
  let existsSpy: ReturnType<typeof spyOn>;

  afterEach(() => {
    if (readSpy) readSpy.mockRestore();
    if (existsSpy) existsSpy.mockRestore();
  });

  it("creates Anthropic provider with authToken for OAuth", () => {
    existsSpy = spyOn(fs, "existsSync").mockReturnValue(true);
    readSpy = spyOn(fs, "readFileSync").mockReturnValue(
      JSON.stringify({
        anthropic: { type: "oauth", refresh: "r", access: "tok", expires: 9999999999999 },
      })
    );
    const provider = createOpencodeAIProvider(
      "anthropic",
      {
        type: "oauth",
        refresh: "r",
        access: "tok",
        expires: 9999999999999,
      },
      "/mock/state"
    );
    expect(typeof provider).toBe("function");
  });

  it("creates Anthropic provider with apiKey for API auth", () => {
    const provider = createOpencodeAIProvider("anthropic", {
      type: "api",
      key: "sk-ant-test",
    });
    expect(typeof provider).toBe("function");
  });

  it("creates OpenAI provider with apiKey", () => {
    const provider = createOpencodeAIProvider("openai", {
      type: "api",
      key: "sk-test",
    });
    expect(typeof provider).toBe("function");
  });

  it("throws for OpenAI with OAuth auth", () => {
    expect(() =>
      createOpencodeAIProvider("openai", {
        type: "oauth",
        refresh: "r",
        access: "a",
        expires: 1,
      })
    ).toThrow(/does not support OAuth/);
  });

  it("throws for unsupported provider name", () => {
    expect(() => createOpencodeAIProvider("gemini", { type: "api", key: "key" })).toThrow(
      /Unsupported opencode provider/
    );
  });

  it("creates Anthropic provider with OAuth using createOAuthFetch", () => {
    existsSpy = spyOn(fs, "existsSync").mockReturnValue(true);
    readSpy = spyOn(fs, "readFileSync").mockReturnValue(
      JSON.stringify({
        anthropic: { type: "oauth", refresh: "r", access: "tok", expires: 9999999999999 },
      })
    );
    const provider = createOpencodeAIProvider(
      "anthropic",
      {
        type: "oauth",
        refresh: "r",
        access: "tok",
        expires: 9999999999999,
      },
      "/mock/state"
    );
    expect(typeof provider).toBe("function");
  });
});

describe("createOAuthFetch", () => {
  it("returns a fetch function", () => {
    const fetchFn = createOAuthFetch("/state", "anthropic");
    expect(typeof fetchFn).toBe("function");
  });
});

describe("resolveModelFamily", () => {
  describe("Zen service", () => {
    it("maps gpt models to openai family", () => {
      expect(resolveModelFamily("gpt-5.5", "zen")).toBe("openai");
      expect(resolveModelFamily("gpt-5.4-mini", "zen")).toBe("openai");
      expect(resolveModelFamily("gpt-5-nano", "zen")).toBe("openai");
    });

    it("maps codex models to openai family", () => {
      expect(resolveModelFamily("codex-5.3", "zen")).toBe("openai");
      expect(resolveModelFamily("codex-5.2-codex", "zen")).toBe("openai");
    });

    it("maps claude models to anthropic family", () => {
      expect(resolveModelFamily("claude-opus-4-7", "zen")).toBe("anthropic");
      expect(resolveModelFamily("claude-sonnet-4-6", "zen")).toBe("anthropic");
      expect(resolveModelFamily("claude-haiku-4-5", "zen")).toBe("anthropic");
    });

    it("maps gemini models to google family", () => {
      expect(resolveModelFamily("gemini-3.1-pro", "zen")).toBe("google");
      expect(resolveModelFamily("gemini-3-flash", "zen")).toBe("google");
    });

    it("maps other models to openai-chat family", () => {
      expect(resolveModelFamily("qwen3.6-plus", "zen")).toBe("openai-chat");
      expect(resolveModelFamily("minimax-m2.7", "zen")).toBe("openai-chat");
      expect(resolveModelFamily("glm-5.1", "zen")).toBe("openai-chat");
      expect(resolveModelFamily("kimi-k2.6", "zen")).toBe("openai-chat");
      expect(resolveModelFamily("big-pickle", "zen")).toBe("openai-chat");
      expect(resolveModelFamily("ling-2.6-flash", "zen")).toBe("openai-chat");
    });

    it("is case-insensitive", () => {
      expect(resolveModelFamily("GPT-5.5", "zen")).toBe("openai");
      expect(resolveModelFamily("Claude-Opus-4-7", "zen")).toBe("anthropic");
      expect(resolveModelFamily("GEMINI-3.1-PRO", "zen")).toBe("google");
    });
  });

  describe("Go service", () => {
    it("maps minimax models to anthropic family", () => {
      expect(resolveModelFamily("minimax-m2.7", "go")).toBe("anthropic");
      expect(resolveModelFamily("minimax-m2.5", "go")).toBe("anthropic");
    });

    it("maps other models to openai-chat family", () => {
      expect(resolveModelFamily("glm-5.1", "go")).toBe("openai-chat");
      expect(resolveModelFamily("kimi-k2.6", "go")).toBe("openai-chat");
      expect(resolveModelFamily("deepseek-v4-pro", "go")).toBe("openai-chat");
      expect(resolveModelFamily("mimo-v2-pro", "go")).toBe("openai-chat");
      expect(resolveModelFamily("qwen3.6-plus", "go")).toBe("openai-chat");
    });
  });
});

describe("createOpencodeAIProvider", () => {
  it("creates Google provider with API key", () => {
    const provider = createOpencodeAIProvider("google", {
      type: "api",
      key: "AIza-test",
    });
    expect(typeof provider).toBe("function");
  });

  it("creates OpenCode Zen provider with API key", () => {
    const provider = createOpencodeAIProvider("opencode", {
      type: "api",
      key: "oc-test",
    });
    expect(typeof provider).toBe("function");
  });

  it("creates OpenCode Zen provider with opencode-zen alias", () => {
    const provider = createOpencodeAIProvider("opencode-zen", {
      type: "api",
      key: "oc-test",
    });
    expect(typeof provider).toBe("function");
  });

  it("creates OpenCode Go provider with API key", () => {
    const provider = createOpencodeAIProvider("opencode-go", {
      type: "api",
      key: "oc-test",
    });
    expect(typeof provider).toBe("function");
  });

  it("throws for google with OAuth (not yet supported directly)", () => {
    expect(() =>
      createOpencodeAIProvider("google", {
        type: "oauth",
        refresh: "r",
        access: "a",
        expires: 1,
      })
    ).toThrow(/OAuth/);
  });

  it("throws for opencode-zen without API key", () => {
    expect(() =>
      createOpencodeAIProvider("opencode", {
        type: "oauth",
        refresh: "r",
        access: "a",
        expires: 1,
      })
    ).toThrow(/API key/);
  });

  it("throws for opencode-go without API key", () => {
    expect(() =>
      createOpencodeAIProvider("opencode-go", {
        type: "oauth",
        refresh: "r",
        access: "a",
        expires: 1,
      })
    ).toThrow(/API key/);
  });
});

describe("state management", () => {
  it("setStatePath and getStatePath work correctly", () => {
    setStatePath("/test/state");
    expect(getStatePath()).toBe("/test/state");
  });

  it("getStatePath returns the last value set by setStatePath", () => {
    setStatePath("/valid/path");
    expect(getStatePath()).toBe("/valid/path");
  });

  it("setConnectedProviders and isProviderConnected work correctly", () => {
    setConnectedProviders(["anthropic", "openai"]);
    expect(isProviderConnected("anthropic")).toBe(true);
    expect(isProviderConnected("openai")).toBe(true);
    expect(isProviderConnected("gemini")).toBe(false);
  });
});
