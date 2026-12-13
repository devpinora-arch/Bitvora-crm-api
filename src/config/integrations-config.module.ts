import { Global, Module } from '@nestjs/common';
import { IntegrationsConfigService } from './integrations-config.service';

@Global()
@Module({
  providers: [IntegrationsConfigService],
  exports: [IntegrationsConfigService],
})
export class IntegrationsConfigModule {}
