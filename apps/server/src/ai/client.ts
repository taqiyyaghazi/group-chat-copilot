import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { Env } from "../env.js";

export function createAiModel(env: Env) {
  const provider = createOpenAICompatible({
    name: "9router",
    baseURL: env.AI_BASE_URL,
    apiKey: env.AI_API_KEY || "no-key",
  });
  return provider(env.AI_MODEL);
}
