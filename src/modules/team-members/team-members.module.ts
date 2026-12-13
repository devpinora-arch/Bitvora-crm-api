import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TeamMembersController } from './team-members.controller';
import { TeamMembersService } from './team-members.service';
import { User } from '../users/entities/user.entity';
import { UserRole } from '../roles/entities/user-role.entity';
import { Role } from '../roles/entities/role.entity';
import { UserPermission } from '../permissions/entities/user-permission.entity';
import { UserStatusHistory } from '../users/entities/user-status-history.entity';
import { AuthSession } from '../auth/entities/auth-session.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      User,
      UserRole,
      Role,
      UserPermission,
      UserStatusHistory,
      AuthSession,
    ]),
  ],
  controllers: [TeamMembersController],
  providers: [TeamMembersService],
  exports: [TeamMembersService],
})
export class TeamMembersModule {}
