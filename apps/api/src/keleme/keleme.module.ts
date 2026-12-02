import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { KnowledgeDocumentService } from './knowledge-document.service.js';
import { KnowledgeChunkerService } from './knowledge-chunker.service.js';
import { QueryClassifierService } from './query-classifier.service.js';
import { KelemeRbacGuard } from './keleme-rbac.guard.js';
import { RagRetrieverService } from './rag-retriever.service.js';
import { LlmAdapterService } from './llm-adapter.service.js';
import { PiiOutputGuardService } from './pii-output-guard.service.js';
import { KelemeContextResolverService } from './keleme-context-resolver.service.js';
import { KelemeConversationService } from './keleme-conversation.service.js';
import { KelemeController } from './keleme.controller.js';

@Module({
  imports: [DatabaseModule, AuthModule, AuditModule],
  controllers: [KelemeController],
  providers: [
    KnowledgeDocumentService,
    KnowledgeChunkerService,
    QueryClassifierService,
    KelemeRbacGuard,
    RagRetrieverService,
    LlmAdapterService,
    PiiOutputGuardService,
    KelemeContextResolverService,
    KelemeConversationService,
  ],
  exports: [
    KnowledgeDocumentService,
    KnowledgeChunkerService,
    QueryClassifierService,
    RagRetrieverService,
    LlmAdapterService,
    PiiOutputGuardService,
    KelemeContextResolverService,
    KelemeConversationService,
  ],
})
export class KelemeModule {}
