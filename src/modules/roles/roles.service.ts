import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Role } from './entities/role.entity';
import { RolePermission } from '../permissions/entities/role-permission.entity';

@Injectable()
export class RolesService {
  constructor(
    @InjectRepository(Role)
    private roleRepository: Repository<Role>,
    @InjectRepository(RolePermission)
    private rolePermissionRepository: Repository<RolePermission>,
  ) {}

  async findAll(): Promise<Role[]> {
    return this.roleRepository.find({
      relations: ['role_permissions', 'role_permissions.permission'],
      order: { name: 'ASC' },
    });
  }

  async findOne(id: string): Promise<Role> {
    const role = await this.roleRepository.findOne({
      where: { id },
      relations: ['role_permissions', 'role_permissions.permission'],
    });
    if (!role) {
      throw new NotFoundException(`Role with ID ${id} not found`);
    }
    return role;
  }

  async assignPermissions(roleId: string, permissionIds: string[]): Promise<Role> {
    await this.findOne(roleId);
    await this.rolePermissionRepository.delete({ role_id: roleId });

    if (permissionIds.length > 0) {
      const rolePermissions = permissionIds.map((permId) =>
        this.rolePermissionRepository.create({ role_id: roleId, permission_id: permId }),
      );
      await this.rolePermissionRepository.save(rolePermissions);
    }

    return this.findOne(roleId);
  }
}
