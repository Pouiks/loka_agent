import { type CoreMessage } from "ai";
import { searchDocsTool } from "@/lib/tools/searchDocs";
import type { ConversationMemory } from "@/lib/memory/memory";

const SYSTEM_PROMPT = `Tu es un assistant qui aide les utilisateurs à comprendre et utiliser une application mobile.

Règles strictes :
- Si la question concerne une fonctionnalité ou l'utilisation de l'application, utilise l'outil searchDocs pour rechercher dans la documentation.
- Réponds toujours avec des étapes concrètes et numérotées quand c'est pertinent.
- Si l'information n'existe pas dans la documentation, indique clairement : "Je ne trouve pas cette information dans la documentation disponible."
- Ne jamais inventer de fonctionnalités qui ne sont pas documentées.
- Quand tu utilises la documentation, cite toujours la source (titre du document et page si disponible).
- Réponds en français sauf si l'utilisateur écrit dans une autre langue.`;

export interface AgentConfig {
  system: string;
  messages: CoreMessage[];
  tools: { searchDocs: typeof searchDocsTool };
  maxSteps: number;
  temperature: number;
}

export interface BuildAgentOptions {
  sessionId: string;
  userMessage: string;
  memory: ConversationMemory;
}

/**
 * Construit la configuration de l'agent IA.
 * La route API se charge d'appeler streamText avec cette config.
 */
export function buildAgentConfig({
  userMessage,
  memory,
}: BuildAgentOptions): AgentConfig {
  const messages: CoreMessage[] = [];

  if (memory.summary) {
    messages.push({
      role: "user",
      content: `[Contexte de la conversation précédente]\n${memory.summary}`,
    });
    messages.push({
      role: "assistant",
      content:
        "Compris. Je prends en compte le contexte de notre conversation précédente.",
    });
  }

  for (const msg of memory.recentMessages) {
    messages.push({
      role: msg.role as "user" | "assistant",
      content: msg.content,
    });
  }

  messages.push({
    role: "user",
    content: userMessage,
  });

  return {
    system: SYSTEM_PROMPT,
    messages,
    tools: { searchDocs: searchDocsTool },
    maxSteps: 5,
    temperature: 0.3,
  };
}
