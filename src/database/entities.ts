import { User } from '../modules/users/entities/user.entity';
import { UserStatusHistory } from '../modules/users/entities/user-status-history.entity';
import { Role } from '../modules/roles/entities/role.entity';
import { UserRole } from '../modules/roles/entities/user-role.entity';
import { Permission } from '../modules/permissions/entities/permission.entity';
import { RolePermission } from '../modules/permissions/entities/role-permission.entity';
import { BusinessCategory } from '../modules/categories/entities/business-category.entity';
import { Business } from '../modules/businesses/entities/business.entity';
import { Search } from '../modules/searches/entities/search.entity';
import { SearchPincode } from '../modules/searches/entities/search-pincode.entity';
import { Lead } from '../modules/leads/entities/lead.entity';
import { LeadStatusHistory } from '../modules/leads/entities/lead-status-history.entity';
import { LeadNote } from '../modules/leads/entities/lead-note.entity';
import { LeadCallHistory } from '../modules/leads/entities/lead-call-history.entity';
import { LeadFollowup } from '../modules/followups/entities/lead-followup.entity';
import { Client } from '../modules/clients/entities/client.entity';
import { ClientStatusHistory } from '../modules/clients/entities/client-status-history.entity';
import { Activity } from '../modules/activities/entities/activity.entity';
import { ApiUsage } from '../modules/api-usage/entities/api-usage.entity';
import { AppSetting } from '../modules/settings/entities/app-setting.entity';
import { AuthSession } from '../modules/auth/entities/auth-session.entity';
import { AccountManager } from '../modules/account-managers/entities/account-manager.entity';
import { AccountManagerStatusHistory } from '../modules/account-managers/entities/account-manager-status-history.entity';
import { CommercialCategory } from '../modules/commercial-categories/entities/commercial-category.entity';
import { CommercialNiche } from '../modules/commercial-categories/entities/commercial-niche.entity';
import { CommercialCategoryStatusHistory } from '../modules/commercial-categories/entities/commercial-category-status-history.entity';
import { CommercialNicheStatusHistory } from '../modules/commercial-categories/entities/commercial-niche-status-history.entity';
import { CommercialProviderMapping } from '../modules/commercial-categories/entities/commercial-provider-mapping.entity';
import { Tenant } from '../modules/tenants/entities/tenant.entity';
import { VendorStatusHistory } from '../modules/tenants/entities/vendor-status-history.entity';
import { UserPermission } from '../modules/permissions/entities/user-permission.entity';
import {
  BillingPlan,
  BillingSubscription,
  BillingInvoice,
  BillingInvoiceItem,
  BillingPayment,
  BillingPaymentAttempt,
  BillingPaymentAllocation,
  BillingReceipt,
  BillingProviderEvent,
  BillingAuditLog,
} from '../modules/billing/entities';

export const ALL_ENTITIES = [
  User,
  Role,
  UserRole,
  Permission,
  RolePermission,
  BusinessCategory,
  Business,
  Search,
  SearchPincode,
  Lead,
  LeadStatusHistory,
  LeadNote,
  LeadCallHistory,
  LeadFollowup,
  Client,
  ClientStatusHistory,
  Activity,
  ApiUsage,
  AppSetting,
  AuthSession,
  AccountManager,
  AccountManagerStatusHistory,
  CommercialCategory,
  CommercialNiche,
  CommercialCategoryStatusHistory,
  CommercialNicheStatusHistory,
  CommercialProviderMapping,
  Tenant,
  VendorStatusHistory,
  UserStatusHistory,
  UserPermission,
  // Billing & Subscriptions (Stage 2)
  BillingPlan,
  BillingSubscription,
  BillingInvoice,
  BillingInvoiceItem,
  BillingPayment,
  BillingPaymentAttempt,
  BillingPaymentAllocation,
  BillingReceipt,
  BillingProviderEvent,
  BillingAuditLog,
];

export {
  User,
  Role,
  UserRole,
  Permission,
  RolePermission,
  BusinessCategory,
  Business,
  Search,
  SearchPincode,
  Lead,
  LeadStatusHistory,
  LeadNote,
  LeadCallHistory,
  LeadFollowup,
  Client,
  ClientStatusHistory,
  Activity,
  ApiUsage,
  AppSetting,
  AuthSession,
  AccountManager,
  AccountManagerStatusHistory,
  CommercialCategory,
  CommercialNiche,
  CommercialCategoryStatusHistory,
  CommercialNicheStatusHistory,
  CommercialProviderMapping,
  Tenant,
  VendorStatusHistory,
  UserStatusHistory,
  UserPermission,
  BillingPlan,
  BillingSubscription,
  BillingInvoice,
  BillingInvoiceItem,
  BillingPayment,
  BillingPaymentAttempt,
  BillingPaymentAllocation,
  BillingReceipt,
  BillingProviderEvent,
  BillingAuditLog,
};
