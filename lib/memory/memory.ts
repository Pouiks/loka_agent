import { getSupabaseClient } from "@/lib/supabase/server";
import { getLLMClient, CHAT_MODEL } from "@/lib/llm/provider";

const SUMMARY_THRESHOLD = 20;
const RECENT_MESSAGES_COUNT = 12;

export interface ChatMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

export interface ConversationMemory {
  summary: string | null;
  recentMessages: ChatMessage[];
}

/**
 * Crée la session en base si elle n'existe pas encore.
 */
export async function ensureSession(sessionId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from("chat_sessions")
    .upsert({ id: sessionId }, { onConflict: "id", ignoreDuplicates: true });

  if (error) {
    console.error("[Memory] Erreur lors de la création de session :", error);
    throw new Error(`Erreur session : ${error.message}`);
  }
}

/**
 * Charge le résumé et les derniers messages pour une session.
 */
export async function loadMemory(sessionId: string): Promise<ConversationMemory> {
  const supabase = getSupabaseClient();

  const [summaryResult, messagesResult] = await Promise.all([
    supabase
      .from("chat_summaries")
      .select("summary")
      .eq("session_id", sessionId)
      .maybeSingle(),
    supabase
      .from("chat_messages")
      .select("role, content")
      .eq("session_id", sessionId)
      .order("created_at", { ascending: false })
      .limit(RECENT_MESSAGES_COUNT),
  ]);

  if (summaryResult.error) {
    console.error("[Memory] Erreur chargement résumé :", summaryResult.error);
  }

  if (messagesResult.error) {
    console.error("[Memory] Erreur chargement messages :", messagesResult.error);
    throw new Error(`Erreur chargement mémoire : ${messagesResult.error.message}`);
  }

  const recentMessages = (messagesResult.data ?? []).reverse() as ChatMessage[];

  return {
    summary: summaryResult.data?.summary ?? null,
    recentMessages,
  };
}

/**
 * Enregistre un message en base pour une session donnée.
 */
export async function saveMessage(
  sessionId: string,
  role: "user" | "assistant",
  content: string
): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from("chat_messages").insert({
    session_id: sessionId,
    role,
    content,
  });

  if (error) {
    console.error("[Memory] Erreur lors de la sauvegarde du message :", error);
    throw new Error(`Erreur sauvegarde message : ${error.message}`);
  }
}

/**
 * Compte les messages de la session et déclenche un résumé si le seuil est dépassé.
 * Le résumé est généré par le LLM et stocké dans chat_summaries.
 */
export async function maybeSummarize(sessionId: string): Promise<void> {
  const supabase = getSupabaseClient();

  const { count, error: countError } = await supabase
    .from("chat_messages")
    .select("id", { count: "exact", head: true })
    .eq("session_id", sessionId);

  if (countError || count === null) return;
  if (count < SUMMARY_THRESHOLD) return;

  const { data: messages, error: msgError } = await supabase
    .from("chat_messages")
    .select("role, content")
    .eq("session_id", sessionId)
    .order("created_at", { ascending: true });

  if (msgError || !messages?.length) return;

  const transcript = messages
    .map((m) => `${m.role === "user" ? "Utilisateur" : "Assistant"}: ${m.content}`)
    .join("\n");

  const llm = getLLMClient();
  const response = await llm.chat.completions.create({
    model: CHAT_MODEL,
    messages: [
      {
        role: "system",
        content:
          "Tu es un assistant qui résume des conversations de support. " +
          "Génère un résumé concis et factuel de cette conversation en 3-5 phrases. " +
          "Inclus les points clés abordés et les solutions trouvées.",
      },
      {
        role: "user",
        content: `Voici la conversation à résumer :\n\n${transcript}`,
      },
    ],
    max_tokens: 500,
  });

  const summary = response.choices[0]?.message?.content;
  if (!summary) return;

  await supabase.from("chat_summaries").upsert(
    {
      session_id: sessionId,
      summary,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "session_id" }
  );
}
