import { getSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

interface Document {
  id: string;
  title: string;
  source: string;
  created_at: string;
  chunk_count?: number;
}

interface DocChunk {
  id: string;
  chunk_index: number;
  content: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

async function getDocuments(): Promise<Document[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("documents")
    .select("id, title, source, created_at")
    .order("created_at", { ascending: false });

  if (error) {
    console.error("[Admin] Erreur chargement documents :", error);
    return [];
  }

  const docs = data ?? [];

  const withCounts = await Promise.all(
    docs.map(async (doc) => {
      const { count } = await supabase
        .from("doc_chunks")
        .select("id", { count: "exact", head: true })
        .eq("document_id", doc.id);

      return { ...doc, chunk_count: count ?? 0 };
    })
  );

  return withCounts;
}

async function getChunksForDocument(documentId: string): Promise<DocChunk[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("doc_chunks")
    .select("id, chunk_index, content, metadata, created_at")
    .eq("document_id", documentId)
    .order("chunk_index", { ascending: true });

  if (error) {
    console.error("[Admin] Erreur chargement chunks :", error);
    return [];
  }

  return data ?? [];
}

interface AdminPageProps {
  searchParams: Promise<{ docId?: string }>;
}

export default async function AdminRagPage({ searchParams }: AdminPageProps) {
  const params = await searchParams;
  const selectedDocId = params.docId ?? null;

  const documents = await getDocuments();
  const selectedDoc = selectedDocId
    ? documents.find((d) => d.id === selectedDocId) ?? null
    : null;
  const chunks = selectedDocId ? await getChunksForDocument(selectedDocId) : [];

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="max-w-6xl mx-auto">
          <h1 className="text-xl font-bold text-gray-900">Administration — RAG</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            Inspection des documents et chunks de la base vectorielle
          </p>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-8 flex gap-8">
        {/* Colonne gauche : liste documents */}
        <aside className="w-80 shrink-0">
          <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-gray-100 bg-gray-50">
              <h2 className="text-sm font-semibold text-gray-700">
                Documents importés ({documents.length})
              </h2>
            </div>

            {documents.length === 0 ? (
              <div className="px-4 py-8 text-center text-sm text-gray-400">
                Aucun document. Lancez{" "}
                <code className="bg-gray-100 px-1 py-0.5 rounded text-xs">
                  pnpm ingest
                </code>{" "}
                pour ingérer des PDFs.
              </div>
            ) : (
              <ul className="divide-y divide-gray-100">
                {documents.map((doc) => (
                  <li key={doc.id}>
                    <a
                      href={`/admin/rag?docId=${doc.id}`}
                      className={`block px-4 py-3 hover:bg-gray-50 transition-colors ${
                        selectedDocId === doc.id
                          ? "bg-indigo-50 border-l-2 border-indigo-600"
                          : ""
                      }`}
                    >
                      <p
                        className={`text-sm font-medium truncate ${
                          selectedDocId === doc.id
                            ? "text-indigo-700"
                            : "text-gray-900"
                        }`}
                      >
                        {doc.title}
                      </p>
                      <p className="text-xs text-gray-400 mt-0.5 truncate">
                        {doc.source}
                      </p>
                      <p className="text-xs text-gray-400 mt-0.5">
                        {doc.chunk_count} chunk
                        {(doc.chunk_count ?? 0) > 1 ? "s" : ""}
                        {" · "}
                        {new Date(doc.created_at).toLocaleDateString("fr-FR")}
                      </p>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>

        {/* Zone principale : chunks */}
        <section className="flex-1">
          {!selectedDoc ? (
            <div className="bg-white rounded-xl border border-gray-200 flex items-center justify-center h-64">
              <p className="text-sm text-gray-400">
                Sélectionnez un document pour inspecter ses chunks.
              </p>
            </div>
          ) : (
            <div>
              <div className="bg-white rounded-xl border border-gray-200 px-6 py-4 mb-4">
                <h2 className="font-semibold text-gray-900">{selectedDoc.title}</h2>
                <p className="text-sm text-gray-500 mt-1">{selectedDoc.source}</p>
                <p className="text-xs text-gray-400 mt-1">
                  {chunks.length} chunks · Importé le{" "}
                  {new Date(selectedDoc.created_at).toLocaleString("fr-FR")}
                </p>
              </div>

              <div className="space-y-3">
                {chunks.map((chunk) => (
                  <div
                    key={chunk.id}
                    className="bg-white rounded-xl border border-gray-200 px-5 py-4"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-medium text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-full">
                        Chunk #{chunk.chunk_index}
                      </span>
                      {chunk.metadata?.page !== undefined && (
                        <span className="text-xs text-gray-400">
                          Page {String(chunk.metadata.page)}
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap">
                      {chunk.content}
                    </p>
                    {Object.keys(chunk.metadata).length > 0 && (
                      <details className="mt-3">
                        <summary className="text-xs text-gray-400 cursor-pointer hover:text-gray-600">
                          Métadonnées
                        </summary>
                        <pre className="mt-1 text-xs text-gray-500 bg-gray-50 rounded p-2 overflow-x-auto">
                          {JSON.stringify(chunk.metadata, null, 2)}
                        </pre>
                      </details>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
