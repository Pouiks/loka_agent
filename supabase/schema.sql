-- Activer l'extension pgvector
create extension if not exists vector;

-- Table documents : métadonnées des fichiers PDF ingérés
create table if not exists documents (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  source text not null,
  created_at timestamp with time zone default now()
);

-- Table doc_chunks : fragments de texte avec embeddings
create table if not exists doc_chunks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references documents(id) on delete cascade,
  chunk_index integer not null,
  content text not null,
  embedding vector(1536),
  metadata jsonb default '{}',
  created_at timestamp with time zone default now()
);

-- Index vectoriel IVFFlat pour recherche par similarité
create index if not exists doc_chunks_embedding_idx
  on doc_chunks
  using ivfflat (embedding vector_cosine_ops)
  with (lists = 100);

-- Table chat_sessions : sessions utilisateur sans compte
create table if not exists chat_sessions (
  id uuid primary key,
  created_at timestamp with time zone default now()
);

-- Table chat_messages : historique des messages par session
create table if not exists chat_messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references chat_sessions(id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system')),
  content text not null,
  created_at timestamp with time zone default now()
);

create index if not exists chat_messages_session_idx
  on chat_messages(session_id, created_at);

-- Table chat_summaries : résumés de conversation (généré après 20 messages)
create table if not exists chat_summaries (
  session_id uuid primary key references chat_sessions(id) on delete cascade,
  summary text not null,
  updated_at timestamp with time zone default now()
);

-- Fonction de recherche vectorielle : retourne les chunks les plus proches
create or replace function match_doc_chunks(
  query_embedding vector(1536),
  match_count int default 5
)
returns table (
  id uuid,
  document_id uuid,
  chunk_index integer,
  content text,
  metadata jsonb,
  similarity float
)
language plpgsql
as $$
begin
  return query
  select
    dc.id,
    dc.document_id,
    dc.chunk_index,
    dc.content,
    dc.metadata,
    1 - (dc.embedding <=> query_embedding) as similarity
  from doc_chunks dc
  where dc.embedding is not null
  order by dc.embedding <=> query_embedding
  limit match_count;
end;
$$;
