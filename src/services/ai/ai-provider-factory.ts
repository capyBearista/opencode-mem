import { BaseAIProvider, type ProviderConfig } from "./providers/base-provider.js";
import { OpenAIChatCompletionProvider } from "./providers/openai-chat-completion.js";
import { OpenAIResponsesProvider } from "./providers/openai-responses.js";
import { AnthropicMessagesProvider } from "./providers/anthropic-messages.js";
import { GoogleGeminiProvider } from "./providers/google-gemini.js";
import { OpencodeZenProvider } from "./providers/opencode-zen.js";
import { OpencodeGoProvider } from "./providers/opencode-go.js";
import { aiSessionManager } from "./session/ai-session-manager.js";
import type { AIProviderType } from "./session/session-types.js";

export class AIProviderFactory {
  static createProvider(providerType: AIProviderType, config: ProviderConfig): BaseAIProvider {
    switch (providerType) {
      case "openai-chat":
        return new OpenAIChatCompletionProvider(config, aiSessionManager);

      case "openai-responses":
        return new OpenAIResponsesProvider(config, aiSessionManager);

      case "anthropic":
        return new AnthropicMessagesProvider(config, aiSessionManager);

      case "google-gemini":
        return new GoogleGeminiProvider(config, aiSessionManager);

      case "opencode-zen":
        return new OpencodeZenProvider(config, aiSessionManager);

      case "opencode-go":
        return new OpencodeGoProvider(config, aiSessionManager);

      default:
        const supported = AIProviderFactory.getSupportedProviders().join(", ");
        throw new Error(`Unknown provider type: '${providerType}'. Supported types: ${supported}`);
    }
  }

  static getSupportedProviders(): AIProviderType[] {
    return [
      "openai-chat",
      "openai-responses",
      "anthropic",
      "google-gemini",
      "opencode-zen",
      "opencode-go",
    ];
  }

  static cleanupExpiredSessions(): number {
    return aiSessionManager.cleanupExpiredSessions();
  }
}
