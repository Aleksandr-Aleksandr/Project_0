import { Module } from '@nestjs/common';
import { EmbeddingIndexService } from './embedding-index.service';
import { LocalModelsService } from './local-models.service';
import { SearchController } from './search.controller';
import { SearchService } from './search.service';

@Module({
  controllers: [SearchController],
  providers: [LocalModelsService, EmbeddingIndexService, SearchService],
})
export class SearchModule {}
