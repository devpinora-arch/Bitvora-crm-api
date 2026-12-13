import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SearchesService } from './searches.service';
import { SearchesController } from './searches.controller';
import { GooglePlacesService } from './google-places.service';
import { Search } from './entities/search.entity';
import { SearchPincode } from './entities/search-pincode.entity';
import { Business } from '../businesses/entities/business.entity';
import { Lead } from '../leads/entities/lead.entity';
import { CommercialCategory } from '../commercial-categories/entities/commercial-category.entity';
import { CommercialNiche } from '../commercial-categories/entities/commercial-niche.entity';
import { ApiUsageModule } from '../api-usage/api-usage.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Search,
      SearchPincode,
      Business,
      Lead,
      CommercialCategory,
      CommercialNiche,
    ]),
    ApiUsageModule,
  ],
  controllers: [SearchesController],
  providers: [SearchesService, GooglePlacesService],
  exports: [SearchesService, GooglePlacesService, TypeOrmModule],
})
export class SearchesModule {}
