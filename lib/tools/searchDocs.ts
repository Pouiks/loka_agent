import { tool } from "ai";
import { z } from "zod";
import { searchSimilarChunks, type DocChunk } from "@/lib/rag/retrieval";

export interface SearchDocsResult {
  chunks: Array<{
    content: string;
    source: string;
    page: number | null;
    similarity: number;
  }>;
}

/**
 * Tool AI SDK : recherche dans la documentation via RAG.
 * Utilisé par l'agent pour répondre aux questions sur l'application.
 */
export const searchDocsTool = tool({
  description:
    "Recherche des informations pertinentes dans la documentation de l'application mobile. " +
    "Utilise cet outil lorsque l'utilisateur pose une question sur une fonctionnalité, " +
    "un paramètre, ou l'utilisation de l'application.",
  parameters: z.object({
    query: z
      .string()
      .describe(
        "La question ou les mots-clés à rechercher dans la documentation"
      ),
    topK: z
      .number()
      .optional()
      .default(5)
      .describe("Nombre de résultats à retourner (défaut : 5)"),
  }),
  execute: async ({ query, topK }): Promise<SearchDocsResult> => {
    const chunks: DocChunk[] = await searchSimilarChunks(query, topK ?? 5);

    return {
      chunks: chunks.map((chunk) => ({
        content: chunk.content,
        source: (chunk.metadata?.document_title as string) ?? "Documentation",
        page: (chunk.metadata?.page as number) ?? null,
        similarity: chunk.similarity,
      })),
    };
  },
});
