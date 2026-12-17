-- Keleme AI Enterprise RAG Metadata, Version Control & Native PostgreSQL Hybrid Retrieval Indexes
-- Additive & idempotent migration compatible with PostgreSQL 16 (Neon & local postgres:16-alpine)

ALTER TABLE "ai_knowledge_document"
  ADD COLUMN IF NOT EXISTS "module" VARCHAR(80) NOT NULL DEFAULT 'general',
  ADD COLUMN IF NOT EXISTS "collection_name" VARCHAR(80) NOT NULL DEFAULT 'mafed_core_overview',
  ADD COLUMN IF NOT EXISTS "role_visibility_json" JSONB,
  ADD COLUMN IF NOT EXISTS "approved_at" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "effective_from" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "effective_to" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "superseded_by_id" UUID,
  ADD COLUMN IF NOT EXISTS "source_uri" VARCHAR(500),
  ADD COLUMN IF NOT EXISTS "source_hash" VARCHAR(64),
  ADD COLUMN IF NOT EXISTS "language" VARCHAR(16) NOT NULL DEFAULT 'en',
  ADD COLUMN IF NOT EXISTS "conflict_flag" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "unresolved_decision_id" VARCHAR(80),
  ADD COLUMN IF NOT EXISTS "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE "knowledge_chunk"
  ADD COLUMN IF NOT EXISTS "section_heading" VARCHAR(240),
  ADD COLUMN IF NOT EXISTS "heading_path" VARCHAR(500),
  ADD COLUMN IF NOT EXISTS "embedding_provider" VARCHAR(60),
  ADD COLUMN IF NOT EXISTS "embedding_model" VARCHAR(100),
  ADD COLUMN IF NOT EXISTS "embedding_dim" INTEGER,
  ADD COLUMN IF NOT EXISTS "token_count" INTEGER,
  ADD COLUMN IF NOT EXISTS "chunk_hash" VARCHAR(64),
  ADD COLUMN IF NOT EXISTS "module" VARCHAR(80),
  ADD COLUMN IF NOT EXISTS "collection_name" VARCHAR(80),
  ADD COLUMN IF NOT EXISTS "role_visibility_json" JSONB,
  ADD COLUMN IF NOT EXISTS "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE "ai_interaction_log"
  ADD COLUMN IF NOT EXISTS "correlation_id" VARCHAR(64),
  ADD COLUMN IF NOT EXISTS "retrieval_latency_ms" INTEGER,
  ADD COLUMN IF NOT EXISTS "tool_latency_ms" INTEGER,
  ADD COLUMN IF NOT EXISTS "tools_used_json" JSONB;

CREATE INDEX IF NOT EXISTS "ai_knowledge_document_status_scope_idx"
  ON "ai_knowledge_document" ("approval_status", "audience_scope");

CREATE INDEX IF NOT EXISTS "ai_knowledge_document_collection_module_status_idx"
  ON "ai_knowledge_document" ("collection_name", "module", "approval_status");

CREATE INDEX IF NOT EXISTS "ai_knowledge_document_source_hash_idx"
  ON "ai_knowledge_document" ("source_hash");

CREATE INDEX IF NOT EXISTS "knowledge_chunk_scope_collection_idx"
  ON "knowledge_chunk" ("audience_scope", "collection_name");

CREATE INDEX IF NOT EXISTS "knowledge_chunk_module_idx"
  ON "knowledge_chunk" ("module");

-- Native PostgreSQL full-text search index for sub-millisecond lexical/BM25 prefiltering + ranking
CREATE INDEX IF NOT EXISTS "knowledge_chunk_fts_gin_idx"
  ON "knowledge_chunk"
  USING GIN (to_tsvector('english', coalesce("section_heading", '') || ' ' || "content_text"));

CREATE INDEX IF NOT EXISTS "ai_interaction_log_correlation_idx"
  ON "ai_interaction_log" ("correlation_id");
