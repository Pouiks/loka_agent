import { getSupabaseClient } from "@/lib/supabase/server";
import { getLLMClient, EMBED_MODEL } from "@/lib/llm/provider";

export interface DocChunk {
  id: string;
  document_id: string;
  chunk_index: number;
  content: string;
  metadata: {
    document_title?: string;
    page?: number;
    [key: string]: unknown;
  };
  similarity: number;
}

/**
 * Génère un embedding vectoriel pour un texte donné.
 */
export async function embedQuery(text: string): Promise<number[]> {
  const response = await getLLMClient().embeddings.create({
    model: EMBED_MODEL,
    input: text.trim(),
  });

  return response.data[0].embedding;
}

/**
 * Recherche les chunks les plus pertinents pour une question.
 * Utilise la fonction SQL match_doc_chunks via pgvector.
 */
export async function searchSimilarChunks(
  query: string,
  topK: number = 5
): Promise<DocChunk[]> {
  const embedding = await embedQuery(query);
  const supabase = getSupabaseClient();

  const { data, error } = await supabase.rpc("match_doc_chunks", {
    query_embedding: embedding,
    match_count: topK,
  });

  if (error) {
    console.error("[RAG] Erreur lors de la recherche vectorielle :", error);
    throw new Error(`Erreur recherche RAG : ${error.message}`);
  }

  return (data as DocChunk[]) ?? [];
}
