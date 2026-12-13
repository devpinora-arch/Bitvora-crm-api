import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD, APP_FILTER } from '@nestjs/core';
import configuration from './config/configuration';
import { validate } from './config/env.validation';
import { DatabaseModule } from './database/database.module';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';

import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { RolesModule } from './modules/roles/roles.module';
import { PermissionsModule } from './modules/permissions/permissions.module';
import { CategoriesModule } from './modules/categories/categories.module';
import { BusinessesModule } from './modules/businesses/businesses.module';
import { SearchesModule } from './modules/searches/searches.module';
import { LeadsModule } from './modules/leads/leads.module';
import { FollowupsModule } from './modules/followups/followups.module';
import { ClientsModule } from './modules/clients/clients.module';
import { ActivitiesModule } from './modules/activities/activities.module';
import { ApiUsageModule } from './modules/api-usage/api-usage.module';
import { SettingsModule } from './modules/settings/settings.module';
import { ReportsModule } from './modules/reports/reports.module';
import { HealthModule } from './modules/health/health.module';
import { AccountManagersModule } from './modules/account-managers/account-managers.module';
import { CommercialCategoriesModule } from './modules/commercial-categories/commercial-categories.module';
import { TeamMembersModule } from './modules/team-members/team-members.module';
import { TenantsModule } from './modules/tenants/tenants.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { BillingModule } from './modules/billing/billing.module';
import { BillingOverdueGuard } from './common/guards/billing-overdue.guard';
import { IntegrationsConfigModule } from './config/integrations-config.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      validate,
    }),
    IntegrationsConfigModule,
    DatabaseModule,
    AuthModule,
    UsersModule,
    RolesModule,
    PermissionsModule,
    CategoriesModule,
    BusinessesModule,
    SearchesModule,
    LeadsModule,
    FollowupsModule,
    ClientsModule,
    ActivitiesModule,
    ApiUsageModule,
    SettingsModule,
    ReportsModule,
    HealthModule,
    AccountManagersModule,
    CommercialCategoriesModule,
    TeamMembersModule,
    TenantsModule,
    DashboardModule,
    BillingModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: BillingOverdueGuard,
    },
    {
      provide: APP_FILTER,
      useClass: HttpExceptionFilter,
    },
  ],
})
export class AppModule {}
