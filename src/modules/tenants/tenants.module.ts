import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Tenant } from './entities/tenant.entity';
import { VendorStatusHistory } from './entities/vendor-status-history.entity';
import { User } from '../users/entities/user.entity';
import { UserRole } from '../roles/entities/user-role.entity';
import { Role } from '../roles/entities/role.entity';
import { AccountManager } from '../account-managers/entities/account-manager.entity';
import { Lead } from '../leads/entities/lead.entity';
import { Client } from '../clients/entities/client.entity';
import { AuthSession } from '../auth/entities/auth-session.entity';
import { UserStatusHistory } from '../users/entities/user-status-history.entity';
import { TenantsController } from './tenants.controller';
import { TenantsService } from './tenants.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Tenant,
      VendorStatusHistory,
      User,
      UserRole,
      Role,
      AccountManager,
      Lead,
      Client,
      AuthSession,
      UserStatusHistory,
    ]),
  ],
  controllers: [TenantsController],
  providers: [TenantsService],
  exports: [TenantsService],
})
export class TenantsModule {}
