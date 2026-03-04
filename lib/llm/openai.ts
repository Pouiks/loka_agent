import OpenAI from "openai";

export const EMBED_MODEL = "text-embedding-3-small";
export const CHAT_MODEL = process.env.MODEL_NAME ?? "gpt-4.1-mini";

let _openaiClient: OpenAI | null = null;

/**
 * Client OpenAI créé de façon lazy pour ne pas bloquer le build sans env vars.
 */
export function getOpenAIClient(): OpenAI {
  if (_openaiClient) return _openaiClient;

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "Variable d'environnement manquante : OPENAI_API_KEY est requise."
    );
  }

  _openaiClient = new OpenAI({ apiKey });
  return _openaiClient;
}
