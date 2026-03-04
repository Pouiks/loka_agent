/**
 * Script d'ingestion de PDFs dans Supabase avec embeddings OpenAI.
 * Usage : pnpm ingest
 *
 * Place tes PDFs dans le dossier /docs avant de lancer le script.
 */

import * as fs from "fs";
import * as nodePath from "path";
import { createClient } from "@supabase/supabase-js";
import OpenAI from "openai";
import dotenv from "dotenv";

// Charger les variables d'environnement (.env.local en priorité, puis .env)
dotenv.config({ path: nodePath.join(process.cwd(), ".env.local") });
dotenv.config({ path: nodePath.join(process.cwd(), ".env") });

const DOCS_DIR = nodePath.join(process.cwd(), "docs");
const CHUNK_SIZE = 1000;
const CHUNK_OVERLAP = 200;
const EMBED_MODEL = "text-embedding-3-small";
const EMBED_BATCH_SIZE = 20;

// Initialisation des clients
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const openaiKey = process.env.OPENAI_API_KEY;

if (!supabaseUrl || !supabaseKey || !openaiKey) {
  console.error(
    "Erreur : Variables d'environnement manquantes.\n" +
      "Vérifiez SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, et OPENAI_API_KEY dans .env.local"
  );
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);
const openai = new OpenAI({ apiKey: openaiKey });

// ---------------------------------------------------------------------------
// Extraction du texte PDF
// ---------------------------------------------------------------------------

async function extractTextFromPdf(
  filePath: string
): Promise<{ text: string; pageCount: number }> {
  const pdfParse = (await import("pdf-parse")).default;
  const buffer = fs.readFileSync(filePath);
  const data = await pdfParse(buffer);
  return { text: data.text, pageCount: data.numpages };
}

// ---------------------------------------------------------------------------
// Nettoyage du texte
// ---------------------------------------------------------------------------

function cleanText(raw: string): string {
  return raw
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

// ---------------------------------------------------------------------------
// Découpage en chunks avec overlap
// ---------------------------------------------------------------------------

interface Chunk {
  content: string;
  chunkIndex: number;
  page: number | null;
}

function splitIntoChunks(text: string, pageCount: number): Chunk[] {
  const chunks: Chunk[] = [];
  let start = 0;
  let index = 0;

  while (start < text.length) {
    const end = Math.min(start + CHUNK_SIZE, text.length);
    const content = text.slice(start, end).trim();

    if (content.length > 50) {
      const estimatedPage =
        pageCount > 0
          ? Math.floor((start / text.length) * pageCount) + 1
          : null;

      chunks.push({
        content,
        chunkIndex: index,
        page: estimatedPage,
      });
      index++;
    }

    if (end >= text.length) break;
    start = end - CHUNK_OVERLAP;
  }

  return chunks;
}

// ---------------------------------------------------------------------------
// Génération des embeddings (par batch)
// ---------------------------------------------------------------------------

async function generateEmbeddings(texts: string[]): Promise<number[][]> {
  const embeddings: number[][] = [];

  for (let i = 0; i < texts.length; i += EMBED_BATCH_SIZE) {
    const batch = texts.slice(i, i + EMBED_BATCH_SIZE);
    const response = await openai.embeddings.create({
      model: EMBED_MODEL,
      input: batch,
    });
    embeddings.push(...response.data.map((d) => d.embedding));
    console.log(
      `  Embeddings générés : ${Math.min(i + EMBED_BATCH_SIZE, texts.length)}/${texts.length}`
    );
  }

  return embeddings;
}

// ---------------------------------------------------------------------------
// Insertion en base
// ---------------------------------------------------------------------------

async function upsertDocument(
  title: string,
  source: string
): Promise<string> {
  const { data: existing } = await supabase
    .from("documents")
    .select("id")
    .eq("source", source)
    .maybeSingle();

  if (existing) {
    await supabase.from("documents").delete().eq("id", existing.id);
    console.log(`  Document existant supprimé (ré-ingestion) : ${title}`);
  }

  const { data, error } = await supabase
    .from("documents")
    .insert({ title, source })
    .select("id")
    .single();

  if (error || !data) {
    throw new Error(`Erreur insertion document : ${error?.message}`);
  }

  return data.id as string;
}

async function insertChunks(
  documentId: string,
  documentTitle: string,
  chunks: Chunk[],
  embeddings: number[][]
): Promise<void> {
  const rows = chunks.map((chunk, i) => ({
    document_id: documentId,
    chunk_index: chunk.chunkIndex,
    content: chunk.content,
    embedding: embeddings[i],
    metadata: {
      document_title: documentTitle,
      page: chunk.page,
    },
  }));

  const BATCH = 50;
  for (let i = 0; i < rows.length; i += BATCH) {
    const batch = rows.slice(i, i + BATCH);
    const { error } = await supabase.from("doc_chunks").insert(batch);
    if (error) {
      throw new Error(`Erreur insertion chunks : ${error.message}`);
    }
  }
}

// ---------------------------------------------------------------------------
// Traitement d'un seul fichier PDF
// ---------------------------------------------------------------------------

async function processPdf(filePath: string): Promise<void> {
  const fileName = nodePath.basename(filePath);
  const title = nodePath.basename(filePath, ".pdf").replace(/[-_]/g, " ");

  console.log(`\nTraitement : ${fileName}`);
  console.log(`  Titre : ${title}`);

  const { text, pageCount } = await extractTextFromPdf(filePath);
  console.log(`  Pages : ${pageCount} | Caractères bruts : ${text.length}`);

  const cleanedText = cleanText(text);
  console.log(`  Caractères après nettoyage : ${cleanedText.length}`);

  const chunks = splitIntoChunks(cleanedText, pageCount);
  console.log(`  Chunks générés : ${chunks.length}`);

  if (chunks.length === 0) {
    console.warn(`  Aucun chunk généré — fichier ignoré.`);
    return;
  }

  console.log(`  Génération des embeddings...`);
  const embeddings = await generateEmbeddings(chunks.map((c) => c.content));

  const documentId = await upsertDocument(title, fileName);
  await insertChunks(documentId, title, chunks, embeddings);

  console.log(
    `  Insertion terminée (${chunks.length} chunks) — document ID : ${documentId}`
  );
}

// ---------------------------------------------------------------------------
// Point d'entrée
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  console.log("=== AgentLoka — Script d'ingestion PDF ===\n");

  if (!fs.existsSync(DOCS_DIR)) {
    fs.mkdirSync(DOCS_DIR, { recursive: true });
    console.log(`Dossier /docs créé. Ajoutez vos PDFs et relancez le script.`);
    return;
  }

  const pdfFiles = fs
    .readdirSync(DOCS_DIR)
    .filter((f) => f.toLowerCase().endsWith(".pdf"))
    .map((f) => nodePath.join(DOCS_DIR, f));

  if (pdfFiles.length === 0) {
    console.log(
      `Aucun PDF trouvé dans ${DOCS_DIR}.\nAjoutez vos fichiers PDF et relancez le script.`
    );
    return;
  }

  console.log(`${pdfFiles.length} PDF(s) trouvé(s) dans /docs\n`);

  for (const filePath of pdfFiles) {
    try {
      await processPdf(filePath);
    } catch (err) {
      console.error(`Erreur lors du traitement de ${filePath} :`, err);
    }
  }

  console.log("\n=== Ingestion terminée ===");
}

main().catch((err) => {
  console.error("Erreur fatale :", err);
  process.exit(1);
});
