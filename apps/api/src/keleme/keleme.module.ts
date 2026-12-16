import { forwardRef, Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { HealthModule } from '../health/health.module.js';
import { ReportsModule } from '../reports/reports.module.js';
import { CommunicationsModule } from '../communications/communications.module.js';
import { PortalsModule } from '../portals/portals.module.js';
import { AcademicOperationsModule } from '../academic-ops/academic-ops.module.js';
import { KnowledgeDocumentService } from './knowledge-document.service.js';
import { KnowledgeChunkerService } from './knowledge-chunker.service.js';
import { QueryClassifierService } from './query-classifier.service.js';
import { KelemeRbacGuard } from './keleme-rbac.guard.js';
import { RagRetrieverService } from './rag-retriever.service.js';
import { LlmAdapterService } from './llm-adapter.service.js';
import { PiiOutputGuardService } from './pii-output-guard.service.js';
import { KelemeContextResolverService } from './keleme-context-resolver.service.js';
import { KelemeConversationService } from './keleme-conversation.service.js';
import { KelemeCacheService } from './keleme-cache.service.js';
import { PdfExtractorService } from './pdf-extractor.service.js';
import { EmbeddingService } from './embedding.service.js';
import { KelemeToolRegistryService } from './keleme-tool-registry.service.js';
import { KelemeAgentService } from './keleme-agent.service.js';
import { KelemeController } from './keleme.controller.js';

@Module({
  imports: [
    DatabaseModule,
    AuthModule,
    AuditModule,
    HealthModule,
    ReportsModule,
    CommunicationsModule,
    forwardRef(() => PortalsModule),
    forwardRef(() => AcademicOperationsModule),
  ],
  controllers: [KelemeController],
  providers: [
    KelemeCacheService,
    PdfExtractorService,
    EmbeddingService,
    KnowledgeDocumentService,
    KnowledgeChunkerService,
    QueryClassifierService,
    KelemeRbacGuard,
    RagRetrieverService,
    LlmAdapterService,
    PiiOutputGuardService,
    KelemeContextResolverService,
    KelemeConversationService,
    KelemeToolRegistryService,
    KelemeAgentService,
  ],
  exports: [
    KelemeCacheService,
    PdfExtractorService,
    EmbeddingService,
    KnowledgeDocumentService,
    KnowledgeChunkerService,
    QueryClassifierService,
    KelemeRbacGuard,
    RagRetrieverService,
    LlmAdapterService,
    PiiOutputGuardService,
    KelemeContextResolverService,
    KelemeConversationService,
    KelemeToolRegistryService,
    KelemeAgentService,
  ],
})
export class KelemeModule {}
