import { BaseAIProvider, type ProviderConfig, type ToolCallResult } from "./base-provider.js";
import type { AISessionManager } from "../session/ai-session-manager.js";
import type { ChatCompletionTool } from "../tools/tool-schema.js";
import { OpenAIChatCompletionProvider } from "./openai-chat-completion.js";
import { AnthropicMessagesProvider } from "./anthropic-messages.js";
import { GoogleGeminiProvider } from "./google-gemini.js";
import { resolveModelFamily } from "../opencode-provider.js";
import type { ModelFamily } from "../opencode-provider.js";

const ZEN_BASE_URL = "https://opencode.ai/zen/v1";

export class OpencodeZenProvider extends BaseAIProvider {
  private delegate: BaseAIProvider;

  constructor(config: ProviderConfig, aiSessionManager: AISessionManager) {
    const zenConfig: ProviderConfig = {
      ...config,
      apiUrl: config.apiUrl || ZEN_BASE_URL,
    };
    super(zenConfig);

    const family = resolveModelFamily(config.model, "zen");
    this.delegate = createDelegate(family, zenConfig, aiSessionManager);
  }

  getProviderName(): string {
    return "opencode-zen";
  }

  supportsSession(): boolean {
    return this.delegate.supportsSession();
  }

  async executeToolCall(
    systemPrompt: string,
    userPrompt: string,
    toolSchema: ChatCompletionTool,
    sessionId: string
  ): Promise<ToolCallResult> {
    return this.delegate.executeToolCall(systemPrompt, userPrompt, toolSchema, sessionId);
  }
}

function createDelegate(
  family: ModelFamily,
  config: ProviderConfig,
  aiSessionManager: AISessionManager
): BaseAIProvider {
  switch (family) {
    case "openai":
    case "openai-chat":
      return new OpenAIChatCompletionProvider(config, aiSessionManager);
    case "anthropic":
      return new AnthropicMessagesProvider(config, aiSessionManager);
    case "google":
      return new GoogleGeminiProvider(config, aiSessionManager);
  }
}
