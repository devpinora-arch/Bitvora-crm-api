import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CommercialCategory } from './entities/commercial-category.entity';
import { CommercialNiche } from './entities/commercial-niche.entity';
import { CommercialCategoryStatusHistory } from './entities/commercial-category-status-history.entity';
import { CommercialNicheStatusHistory } from './entities/commercial-niche-status-history.entity';
import { CommercialProviderMapping } from './entities/commercial-provider-mapping.entity';
import { CommercialCategoriesService } from './commercial-categories.service';
import { CommercialNichesService } from './commercial-niches.service';
import { CommercialCategoriesController } from './commercial-categories.controller';
import { CommercialNichesController } from './commercial-niches.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      CommercialCategory,
      CommercialNiche,
      CommercialCategoryStatusHistory,
      CommercialNicheStatusHistory,
      CommercialProviderMapping,
    ]),
  ],
  controllers: [CommercialCategoriesController, CommercialNichesController],
  providers: [CommercialCategoriesService, CommercialNichesService],
  exports: [CommercialCategoriesService, CommercialNichesService],
})
export class CommercialCategoriesModule {}
