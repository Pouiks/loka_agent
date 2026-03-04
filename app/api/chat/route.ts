import { NextRequest } from "next/server";
import { streamText } from "ai";
import { openai } from "@ai-sdk/openai";
import { ensureSession, loadMemory, saveMessage, maybeSummarize } from "@/lib/memory/memory";
import { buildAgentConfig } from "@/lib/agent/runAgent";

export const runtime = "nodejs";
export const maxDuration = 60;

interface ChatRequestBody {
  sessionId: string;
  message: string;
}

export async function POST(request: NextRequest) {
  let body: ChatRequestBody;

  try {
    body = await request.json();
  } catch {
    return new Response(JSON.stringify({ error: "Corps de requête invalide" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const { sessionId, message } = body;

  if (!sessionId || typeof sessionId !== "string") {
    return new Response(JSON.stringify({ error: "sessionId manquant ou invalide" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  if (!message || typeof message !== "string" || message.trim().length === 0) {
    return new Response(JSON.stringify({ error: "message manquant ou vide" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  try {
    await ensureSession(sessionId);
    await saveMessage(sessionId, "user", message.trim());
    const memory = await loadMemory(sessionId);
    const agentConfig = buildAgentConfig({
      sessionId,
      userMessage: message.trim(),
      memory,
    });

    const result = await streamText({
      model: openai(process.env.MODEL_NAME ?? "gpt-4.1-mini"),
      system: agentConfig.system,
      messages: agentConfig.messages,
      tools: agentConfig.tools,
      maxSteps: agentConfig.maxSteps,
      temperature: agentConfig.temperature,
      onFinish: async ({ text }) => {
        if (text) {
          await saveMessage(sessionId, "assistant", text);
          await maybeSummarize(sessionId);
        }
      },
    });

    return result.toDataStreamResponse();
  } catch (error) {
    console.error("[API Chat] Erreur :", error);
    return new Response(
      JSON.stringify({ error: "Erreur interne du serveur" }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      }
    );
  }
}
