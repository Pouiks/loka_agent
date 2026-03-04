# AgentLoka — Chatbot RAG sur documentation PDF

Chatbot web permettant d'interroger une documentation PDF via un assistant IA. Basé sur Next.js, OpenAI, Supabase et pgvector. Pas de création de compte requise.

## Architecture

```
/docs/*.pdf  →  scripts/ingest.ts  →  Supabase (doc_chunks + embedding)
                                              ↓
Browser (sessionId localStorage)  →  /api/chat  →  runAgent  →  searchDocs (RAG)  →  OpenAI (stream)
                                              ↓
                                    Supabase (chat_messages, chat_summaries)
```

## Prérequis

- Node.js >= 18
- pnpm (`npm i -g pnpm`)
- Compte [Supabase](https://supabase.com) (gratuit)
- Clé API [OpenAI](https://platform.openai.com)

---

## 1. Installation

```bash
cd AgentLoka
pnpm install
```

---

## 2. Configuration des variables d'environnement

Copiez `.env.example` vers `.env.local` et remplissez les valeurs :

```bash
cp .env.example .env.local
```

```env
OPENAI_API_KEY=sk-...
SUPABASE_URL=https://xxxx.supabase.co
SUPABASE_ANON_KEY=eyJ...
SUPABASE_SERVICE_ROLE_KEY=eyJ...
MODEL_NAME=gpt-4.1-mini
```

> Les clés Supabase se trouvent dans : **Project Settings > API** sur [supabase.com](https://supabase.com)

---

## 3. Configuration Supabase

### Activer pgvector et créer le schéma

1. Ouvrez votre projet Supabase
2. Allez dans **SQL Editor**
3. Exécutez le contenu du fichier `supabase/schema.sql`

Ce script crée :
- Les tables `documents`, `doc_chunks`, `chat_sessions`, `chat_messages`, `chat_summaries`
- L'index vectoriel IVFFlat sur `doc_chunks.embedding`
- La fonction `match_doc_chunks` pour la recherche par similarité

---

## 4. Ingestion de la documentation PDF

Placez vos fichiers PDF dans le dossier `/docs` :

```
docs/
  guide-utilisateur.pdf
  faq.pdf
  ...
```

Puis lancez le script d'ingestion :

```bash
pnpm ingest
```

Le script :
1. Parcourt tous les PDFs dans `/docs`
2. Extrait et nettoie le texte
3. Découpe en chunks (1000 caractères, overlap 200)
4. Génère les embeddings via OpenAI (`text-embedding-3-small`)
5. Insère tout dans Supabase

Pour ré-ingérer un PDF (après mise à jour), relancez simplement `pnpm ingest` — les anciens chunks sont remplacés.

---

## 5. Lancement en développement

```bash
pnpm dev
```

Ouvrez [http://localhost:3000](http://localhost:3000)

- **Chat** : [http://localhost:3000/chat](http://localhost:3000/chat)
- **Admin RAG** : [http://localhost:3000/admin/rag](http://localhost:3000/admin/rag)

---

## 6. Déploiement sur Vercel

### Via CLI

```bash
npm i -g vercel
vercel
```

### Via l'interface Vercel

1. Connectez votre dépôt GitHub/GitLab sur [vercel.com](https://vercel.com)
2. Ajoutez les variables d'environnement dans **Project Settings > Environment Variables** :
   - `OPENAI_API_KEY`
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `MODEL_NAME`
3. Déployez

> Le script `pnpm ingest` doit être lancé localement avant le déploiement, ou depuis un environnement avec accès à Supabase.

---

## Structure du projet

```
AgentLoka/
├── app/
│   ├── layout.tsx              # Layout racine
│   ├── page.tsx                # Redirect vers /chat
│   ├── globals.css
│   ├── api/
│   │   └── chat/
│   │       └── route.ts        # API POST /api/chat (streaming)
│   ├── chat/
│   │   └── page.tsx            # Interface chat
│   └── admin/
│       └── rag/
│           └── page.tsx        # Admin : inspection documents/chunks
├── lib/
│   ├── agent/
│   │   └── runAgent.ts         # Agent IA avec tools (streamText)
│   ├── llm/
│   │   ├── openai.ts           # Config OpenAI
│   │   └── provider.ts         # Abstraction provider (remplaçable)
│   ├── memory/
│   │   └── memory.ts           # Gestion mémoire conversation
│   ├── rag/
│   │   └── retrieval.ts        # embedQuery + searchSimilarChunks
│   ├── supabase/
│   │   └── server.ts           # Client Supabase serveur
│   └── tools/
│       └── searchDocs.ts       # Tool AI SDK pour la recherche RAG
├── scripts/
│   └── ingest.ts               # Script d'ingestion PDF
├── supabase/
│   └── schema.sql              # Schéma base de données
├── docs/                       # Dossier pour les PDFs
├── .env.example
├── next.config.ts
├── package.json
└── tsconfig.json
```

---

## Changer de provider LLM

Pour remplacer OpenAI par Claude (Anthropic) :

1. Installer le SDK : `pnpm add @ai-sdk/anthropic`
2. Créer `lib/llm/claude.ts` avec votre configuration
3. Modifier `lib/llm/provider.ts` pour exporter depuis `./claude`
4. Mettre à jour `lib/agent/runAgent.ts` pour utiliser le nouveau modèle

---

## Mémoire de conversation

- Chaque session est identifiée par un UUID stocké dans `localStorage`
- Les messages sont persistés dans `chat_messages`
- Au-delà de 20 messages, un résumé est généré automatiquement et stocké dans `chat_summaries`
- L'agent utilise : résumé + 12 derniers messages comme contexte

---

## Session utilisateur

Aucune création de compte. Au premier chargement :

```js
const id = crypto.randomUUID();
localStorage.setItem("chat_session_id", id);
```

Le `sessionId` est envoyé avec chaque requête et permet de retrouver l'historique.
