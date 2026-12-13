import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, ILike } from 'typeorm';
import { Business } from './entities/business.entity';
import { CreateBusinessDto } from './dto/create-business.dto';
import { UpdateBusinessDto } from './dto/update-business.dto';
import { QueryBusinessDto } from './dto/query-business.dto';

@Injectable()
export class BusinessesService {
  constructor(
    @InjectRepository(Business)
    private businessRepository: Repository<Business>,
  ) {}

  async findAll(query: QueryBusinessDto): Promise<{ items: Business[]; total: number; page: number; limit: number }> {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const qb = this.businessRepository
      .createQueryBuilder('business')
      .leftJoinAndSelect('business.category', 'category')
      .orderBy('business.created_at', 'DESC')
      .skip(skip)
      .take(limit);

    if (query.search) {
      qb.andWhere(
        '(business.name ILIKE :search OR business.address ILIKE :search OR business.phone ILIKE :search)',
        { search: `%${query.search}%` },
      );
    }

    if (query.pincode) {
      qb.andWhere('business.pincode = :pincode', { pincode: query.pincode });
    }

    if (query.categoryId) {
      qb.andWhere('business.category_id = :categoryId', { categoryId: query.categoryId });
    }

    const [items, total] = await qb.getManyAndCount();
    return { items, total, page, limit };
  }

  async findOne(id: string): Promise<Business> {
    const business = await this.businessRepository.findOne({
      where: { id },
      relations: ['category'],
    });
    if (!business) {
      throw new NotFoundException(`Business with ID ${id} not found`);
    }
    return business;
  }

  async findByGooglePlaceId(googlePlaceId: string): Promise<Business | null> {
    return this.businessRepository.findOne({
      where: { google_place_id: googlePlaceId },
      relations: ['category'],
    });
  }

  async findByPhone(phone: string): Promise<Business[]> {
    return this.businessRepository.find({
      where: { phone: ILike(`%${phone}%`) },
      relations: ['category'],
    });
  }

  async findByNameAndAddress(name: string, address: string): Promise<Business[]> {
    return this.businessRepository.find({
      where: {
        name: ILike(`%${name}%`),
        address: ILike(`%${address}%`),
      },
      relations: ['category'],
    });
  }

  async create(dto: CreateBusinessDto): Promise<Business> {
    // If googlePlaceId provided and already exists, return existing
    if (dto.googlePlaceId) {
      const existing = await this.findByGooglePlaceId(dto.googlePlaceId);
      if (existing) {
        return existing;
      }
    }

    const business = this.businessRepository.create({
      google_place_id: dto.googlePlaceId || null,
      name: dto.name,
      category_id: dto.categoryId || null,
      phone: dto.phone || null,
      address: dto.address || null,
      pincode: dto.pincode || null,
      latitude: dto.latitude || null,
      longitude: dto.longitude || null,
      rating: dto.rating || null,
      review_count: dto.reviewCount || 0,
      website_url: dto.websiteUrl || null,
      google_maps_url: dto.googleMapsUrl || null,
      business_status: dto.businessStatus || null,
      source: dto.source || 'GOOGLE_PLACES',
    });

    return this.businessRepository.save(business);
  }

  async update(id: string, dto: UpdateBusinessDto): Promise<Business> {
    const business = await this.findOne(id);

    if (dto.name !== undefined) business.name = dto.name;
    if (dto.categoryId !== undefined) business.category_id = dto.categoryId;
    if (dto.phone !== undefined) business.phone = dto.phone;
    if (dto.address !== undefined) business.address = dto.address;
    if (dto.pincode !== undefined) business.pincode = dto.pincode;
    if (dto.latitude !== undefined) business.latitude = dto.latitude;
    if (dto.longitude !== undefined) business.longitude = dto.longitude;
    if (dto.rating !== undefined) business.rating = dto.rating;
    if (dto.reviewCount !== undefined) business.review_count = dto.reviewCount;
    if (dto.websiteUrl !== undefined) business.website_url = dto.websiteUrl;
    if (dto.googleMapsUrl !== undefined) business.google_maps_url = dto.googleMapsUrl;
    if (dto.businessStatus !== undefined) business.business_status = dto.businessStatus;

    return this.businessRepository.save(business);
  }
}
