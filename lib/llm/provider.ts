/**
 * Abstraction du provider LLM.
 * Pour remplacer OpenAI par Claude ou un autre provider :
 * 1. Installer le SDK correspondant (ex: @anthropic-ai/sdk)
 * 2. Créer lib/llm/claude.ts sur le même modèle avec getLLMClient()
 * 3. Modifier les exports ci-dessous
 */

export { getOpenAIClient as getLLMClient, CHAT_MODEL, EMBED_MODEL } from "./openai";
