import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { User } from './entities/user.entity';
import { UserRole } from '../roles/entities/user-role.entity';
import { Role } from '../roles/entities/role.entity';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private userRepository: Repository<User>,
    @InjectRepository(UserRole)
    private userRoleRepository: Repository<UserRole>,
    @InjectRepository(Role)
    private roleRepository: Repository<Role>,
  ) {}

  async findAssignable(tenantId?: string): Promise<Array<{ id: string; name: string; email: string }>> {
    const where: any = { is_active: true };
    if (tenantId) {
      where.tenant_id = tenantId;
    }
    const users = await this.userRepository.find({
      where,
      order: { first_name: 'ASC' },
    });
    return users.map((u) => ({
      id: u.id,
      name: `${u.first_name} ${u.last_name || ''}`.trim(),
      email: u.email,
    }));
  }

  async findAll(): Promise<Omit<User, 'password_hash'>[]> {
    const users = await this.userRepository.find({
      relations: ['user_roles', 'user_roles.role'],
      order: { created_at: 'DESC' },
    });
    return users.map((u) => {
      const { password_hash: _password_hash, ...rest } = u;
      return rest as any;
    });
  }

  async findOne(id: string): Promise<Omit<User, 'password_hash'>> {
    const user = await this.userRepository.findOne({
      where: { id },
      relations: [
        'user_roles',
        'user_roles.role',
        'user_roles.role.role_permissions',
        'user_roles.role.role_permissions.permission',
      ],
    });
    if (!user) {
      throw new NotFoundException(`User with ID ${id} not found`);
    }
    const { password_hash: _password_hash, ...rest } = user;
    return rest as any;
  }

  async create(createDto: CreateUserDto): Promise<Omit<User, 'password_hash'>> {
    const existing = await this.userRepository.findOne({
      where: { email: createDto.email.toLowerCase() },
    });
    if (existing) {
      throw new ConflictException(`User with email ${createDto.email} already exists`);
    }

    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(createDto.password, salt);

    const user = this.userRepository.create({
      email: createDto.email.toLowerCase(),
      password_hash,
      first_name: createDto.firstName,
      last_name: createDto.lastName || null,
      is_active: true,
    });

    const savedUser = await this.userRepository.save(user);

    if (createDto.roleIds && createDto.roleIds.length > 0) {
      const userRoles = createDto.roleIds.map((role_id) =>
        this.userRoleRepository.create({ user_id: savedUser.id, role_id }),
      );
      await this.userRoleRepository.save(userRoles);
    }

    return this.findOne(savedUser.id);
  }

  async update(id: string, updateDto: UpdateUserDto): Promise<Omit<User, 'password_hash'>> {
    const user = await this.userRepository.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException(`User with ID ${id} not found`);
    }

    if (updateDto.firstName !== undefined) user.first_name = updateDto.firstName;
    if (updateDto.lastName !== undefined) user.last_name = updateDto.lastName;
    if (updateDto.isActive !== undefined) user.is_active = updateDto.isActive;

    await this.userRepository.save(user);

    if (updateDto.roleIds !== undefined) {
      await this.userRoleRepository.delete({ user_id: id });
      if (updateDto.roleIds.length > 0) {
        const userRoles = updateDto.roleIds.map((role_id) =>
          this.userRoleRepository.create({ user_id: id, role_id }),
        );
        await this.userRoleRepository.save(userRoles);
      }
    }

    return this.findOne(id);
  }
}
