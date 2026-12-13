import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AccountManager } from './entities/account-manager.entity';
import { AccountManagerStatusHistory } from './entities/account-manager-status-history.entity';
import { AccountManagersService } from './account-managers.service';
import { AccountManagersController } from './account-managers.controller';
import { User } from '../users/entities/user.entity';
import { UserRole } from '../roles/entities/user-role.entity';
import { Role } from '../roles/entities/role.entity';
import { UserPermission } from '../permissions/entities/user-permission.entity';
import { Permission } from '../permissions/entities/permission.entity';
import { AuthSession } from '../auth/entities/auth-session.entity';
import { UserStatusHistory } from '../users/entities/user-status-history.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      AccountManager,
      AccountManagerStatusHistory,
      User,
      UserRole,
      Role,
      UserPermission,
      Permission,
      AuthSession,
      UserStatusHistory,
    ]),
  ],
  controllers: [AccountManagersController],
  providers: [AccountManagersService],
  exports: [AccountManagersService],
})
export class AccountManagersModule {}
