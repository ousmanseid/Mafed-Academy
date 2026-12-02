-- Migration: Persist raw knowledge document content in ai_knowledge_document for restart-safe RAG approval & chunking
ALTER TABLE "ai_knowledge_document"
  ADD COLUMN IF NOT EXISTS "raw_content" TEXT;
