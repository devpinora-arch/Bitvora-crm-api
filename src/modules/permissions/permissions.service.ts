import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Permission } from './entities/permission.entity';

export const MODULE_PERMISSIONS_CATALOG = [
  {
    id: 'dashboard',
    module: 'dashboard',
    name: 'Dashboard',
    permissions: [
      { id: 'dashboard.view', key: 'dashboard.view', code: 'dashboard.view', name: 'View Dashboard', action: 'VIEW' },
    ],
  },
  {
    id: 'lead_finder',
    module: 'lead_finder',
    name: 'Lead Finder',
    permissions: [
      { id: 'lead_finder.view', key: 'lead_finder.view', code: 'lead_finder.view', name: 'View Lead Finder', action: 'VIEW' },
    ],
  },
  {
    id: 'all_leads',
    module: 'all_leads',
    name: 'All Leads',
    permissions: [
      { id: 'all_leads.view', key: 'all_leads.view', code: 'all_leads.view', name: 'View All Leads', action: 'VIEW' },
      { id: 'all_leads.create', key: 'all_leads.create', code: 'all_leads.create', name: 'Create Leads', action: 'CREATE' },
      { id: 'all_leads.edit', key: 'all_leads.edit', code: 'all_leads.edit', name: 'Edit Leads', action: 'EDIT' },
      { id: 'all_leads.assign', key: 'all_leads.assign', code: 'all_leads.assign', name: 'Assign Leads', action: 'ASSIGN' },
    ],
  },
  {
    id: 'new_leads',
    module: 'new_leads',
    name: 'New Leads',
    permissions: [
      { id: 'new_leads.view', key: 'new_leads.view', code: 'new_leads.view', name: 'View New Leads', action: 'VIEW' },
      { id: 'new_leads.create', key: 'new_leads.create', code: 'new_leads.create', name: 'Create Leads', action: 'CREATE' },
      { id: 'new_leads.edit', key: 'new_leads.edit', code: 'new_leads.edit', name: 'Edit Leads', action: 'EDIT' },
    ],
  },
  {
    id: 'lead_details',
    module: 'lead_details',
    name: 'Lead Details',
    permissions: [
      { id: 'lead_details.view', key: 'lead_details.view', code: 'lead_details.view', name: 'View Lead Details', action: 'VIEW' },
      { id: 'lead_details.edit', key: 'lead_details.edit', code: 'lead_details.edit', name: 'Edit Lead Details', action: 'EDIT' },
      { id: 'lead_details.assign', key: 'lead_details.assign', code: 'lead_details.assign', name: 'Assign Leads', action: 'ASSIGN' },
    ],
  },
  {
    id: 'followups',
    module: 'followups',
    name: 'Follow Back',
    permissions: [
      { id: 'followups.view', key: 'followups.view', code: 'followups.view', name: 'View Follow Back', action: 'VIEW' },
      { id: 'followups.create', key: 'followups.create', code: 'followups.create', name: 'Schedule Follow Back', action: 'CREATE' },
      { id: 'followups.edit', key: 'followups.edit', code: 'followups.edit', name: 'Update Follow Back', action: 'EDIT' },
      { id: 'follow_back.view', key: 'follow_back.view', code: 'follow_back.view', name: 'View Follow Back (Legacy)', action: 'VIEW' },
    ],
  },
  {
    id: 'clients',
    module: 'clients',
    name: 'Clients & Projects',
    permissions: [
      { id: 'clients.view', key: 'clients.view', code: 'clients.view', name: 'View Clients', action: 'VIEW' },
      { id: 'clients.create', key: 'clients.create', code: 'clients.create', name: 'Convert to Client', action: 'CREATE' },
      { id: 'clients.edit', key: 'clients.edit', code: 'clients.edit', name: 'Edit Clients', action: 'EDIT' },
    ],
  },
  {
    id: 'account_managers',
    module: 'account_managers',
    name: 'Account Managers',
    permissions: [
      { id: 'account_managers.view', key: 'account_managers.view', code: 'account_managers.view', name: 'View Account Managers', action: 'VIEW' },
      { id: 'account_managers.create', key: 'account_managers.create', code: 'account_managers.create', name: 'Create Account Managers', action: 'CREATE' },
      { id: 'account_managers.edit', key: 'account_managers.edit', code: 'account_managers.edit', name: 'Edit Account Managers', action: 'EDIT' },
      { id: 'account_managers.manage', key: 'account_managers.manage', code: 'account_managers.manage', name: 'Manage Status', action: 'MANAGE' },
    ],
  },
  {
    id: 'commercial_categories',
    module: 'commercial_categories',
    name: 'Commercial Category & Niche',
    permissions: [
      { id: 'commercial_categories.view', key: 'commercial_categories.view', code: 'commercial_categories.view', name: 'View Categories & Niches', action: 'VIEW' },
    ],
  },
  {
    id: 'reports',
    module: 'reports',
    name: 'Reports',
    permissions: [
      { id: 'reports.view', key: 'reports.view', code: 'reports.view', name: 'View Reports', action: 'VIEW' },
      { id: 'reports.export', key: 'reports.export', code: 'reports.export', name: 'Export Reports', action: 'EXPORT' },
    ],
  },
  {
    id: 'team_status',
    module: 'team_status',
    name: 'Team & Status',
    permissions: [
      { id: 'team_status.view', key: 'team_status.view', code: 'team_status.view', name: 'View Team Members', action: 'VIEW' },
      { id: 'team_status.create', key: 'team_status.create', code: 'team_status.create', name: 'Create Members', action: 'CREATE' },
      { id: 'team_status.edit', key: 'team_status.edit', code: 'team_status.edit', name: 'Edit Members', action: 'EDIT' },
      { id: 'team_status.manage', key: 'team_status.manage', code: 'team_status.manage', name: 'Manage Access & Status', action: 'MANAGE' },
    ],
  },
  {
    id: 'settings',
    module: 'settings',
    name: 'Settings',
    permissions: [
      { id: 'settings.view', key: 'settings.view', code: 'settings.view', name: 'View Settings', action: 'VIEW' },
      { id: 'settings.edit', key: 'settings.edit', code: 'settings.edit', name: 'Change Settings & Password', action: 'EDIT' },
    ],
  },
];

@Injectable()
export class PermissionsService {
  constructor(
    @InjectRepository(Permission)
    private permissionRepository: Repository<Permission>,
  ) {}

  async findAll(): Promise<Permission[]> {
    return this.permissionRepository.find({
      order: { module: 'ASC', code: 'ASC' },
    });
  }

  getModulesCatalog() {
    return MODULE_PERMISSIONS_CATALOG.map((m) => {
      const moduleId = m.id || m.module;
      return {
        id: moduleId,
        module: moduleId,
        name: m.name,
        description: m.name,
        permissions: m.permissions.map((p) => {
          const permKey = p.key || p.code;
          return {
            id: permKey,
            key: permKey,
            code: permKey,
            name: p.name,
            action: p.action,
            description: p.name,
          };
        }),
      };
    });
  }
}
