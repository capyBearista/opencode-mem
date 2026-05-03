import { BaseAIProvider, type ProviderConfig, type ToolCallResult } from "./base-provider.js";
import type { AISessionManager } from "../session/ai-session-manager.js";
import type { ChatCompletionTool } from "../tools/tool-schema.js";
import { OpenAIChatCompletionProvider } from "./openai-chat-completion.js";
import { AnthropicMessagesProvider } from "./anthropic-messages.js";
import { resolveModelFamily } from "../opencode-provider.js";
import type { ModelFamily } from "../opencode-provider.js";

const GO_BASE_URL = "https://opencode.ai/zen/go/v1";

export class OpencodeGoProvider extends BaseAIProvider {
  private delegate: BaseAIProvider;

  constructor(config: ProviderConfig, aiSessionManager: AISessionManager) {
    const goConfig: ProviderConfig = {
      ...config,
      apiUrl: config.apiUrl || GO_BASE_URL,
    };
    super(goConfig);

    const family = resolveModelFamily(config.model, "go");
    this.delegate = createDelegate(family, goConfig, aiSessionManager);
  }

  getProviderName(): string {
    return "opencode-go";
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
  if (family === "anthropic") {
    return new AnthropicMessagesProvider(config, aiSessionManager);
  }
  return new OpenAIChatCompletionProvider(config, aiSessionManager);
}
