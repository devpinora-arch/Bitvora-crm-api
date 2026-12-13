import {
  Injectable,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { DataSource, EntityManager, ILike } from 'typeorm';
import { Lead } from '../entities/lead.entity';
import { LeadStatusHistory } from '../entities/lead-status-history.entity';
import { LeadNote } from '../entities/lead-note.entity';
import { Business } from '../../businesses/entities/business.entity';
import { BusinessCategory } from '../../categories/entities/business-category.entity';
import { CommercialCategory } from '../../commercial-categories/entities/commercial-category.entity';
import { CommercialNiche } from '../../commercial-categories/entities/commercial-niche.entity';
import { CommercialMasterStatus, LeadPriority, LeadSource, LeadStatus } from '../../../common/enums';
import { CreateLeadCommand } from '../adapters/lead-creation.adapters';

@Injectable()
export class LeadCreationService {
  constructor(private readonly dataSource: DataSource) {}

  async createLead(
    tenantId: string,
    userId: string,
    command: CreateLeadCommand,
  ): Promise<{ lead: Lead; isDuplicate: boolean; message: string }> {
    if (!command.businessData.name || !command.businessData.name.trim()) {
      throw new BadRequestException('Business name is required');
    }

    return this.dataSource.transaction(async (manager: EntityManager) => {
      const businessRepo = manager.getRepository(Business);
      const leadRepo = manager.getRepository(Lead);
      const statusHistoryRepo = manager.getRepository(LeadStatusHistory);
      const noteRepo = manager.getRepository(LeadNote);
      const categoryRepo = manager.getRepository(BusinessCategory);
      const commCatRepo = manager.getRepository(CommercialCategory);
      const commNicheRepo = manager.getRepository(CommercialNiche);

      // 1. Resolve Commercial Category & Niche Master
      let resolvedCommCatId: string | null = null;
      let resolvedCommNicheId: string | null = null;

      if (command.commercialCategoryId) {
        const commCat = await commCatRepo.findOne({
          where: { id: command.commercialCategoryId },
        });
        if (!commCat) {
          throw new BadRequestException(
            `Commercial Category with ID ${command.commercialCategoryId} not found`,
          );
        }
        if (commCat.status !== CommercialMasterStatus.ACTIVE) {
          throw new BadRequestException(
            `Commercial Category "${commCat.name}" is inactive and ineligible for new leads`,
          );
        }
        resolvedCommCatId = commCat.id;

        // Check if category has active niches
        const activeNichesCount = await commNicheRepo.count({
          where: { category_id: commCat.id, status: CommercialMasterStatus.ACTIVE },
        });

        if (command.commercialNicheId) {
          const commNiche = await commNicheRepo.findOne({
            where: {
              id: command.commercialNicheId,
              category_id: commCat.id,
            },
          });
          if (!commNiche) {
            throw new BadRequestException(
              `Commercial Niche with ID ${command.commercialNicheId} not found under category "${commCat.name}"`,
            );
          }
          if (commNiche.status !== CommercialMasterStatus.ACTIVE) {
            throw new BadRequestException(
              `Commercial Niche "${commNiche.name}" is inactive and ineligible for new leads`,
            );
          }
          resolvedCommNicheId = commNiche.id;
        } else if (activeNichesCount > 0 && command.source === LeadSource.MANUAL) {
          throw new BadRequestException(
            `Commercial Category "${commCat.name}" requires selecting an active Commercial Niche`,
          );
        }
      }

      // 2. Resolve Legacy Category if applicable
      let legacyCategoryId = command.businessData.categoryId || null;
      if (legacyCategoryId) {
        const catById = await categoryRepo.findOne({ where: { id: legacyCategoryId } });
        if (!catById) {
          throw new BadRequestException(`Category with ID ${legacyCategoryId} not found`);
        }
      } else if (command.categoryName) {
        const inputCat = command.categoryName.trim();
        let cat = await categoryRepo.findOne({
          where: { name: ILike(inputCat) },
        });

        if (!cat) {
          const allCategories = await categoryRepo.find({ where: { is_active: true } });
          const lowerInput = inputCat.toLowerCase();
          cat =
            allCategories.find((c) => {
              const cLower = c.name.toLowerCase();
              if (lowerInput.includes(cLower) || cLower.includes(lowerInput)) return true;
              if (Array.isArray(c.search_keywords)) {
                return c.search_keywords.some((kw) => {
                  const kwLower = kw.toLowerCase();
                  return lowerInput.includes(kwLower) || kwLower.includes(lowerInput);
                });
              }
              return false;
            }) || null;
        }

        if (cat) {
          legacyCategoryId = cat.id;
        }
      }

      // 3. Normalization & Deduplication
      const rawPhone = command.businessData.phone;
      const cleanPhone = rawPhone ? rawPhone.replace(/[\s\-\(\)\.]/g, '') : null;
      const normalizedName = command.businessData.name.trim().toLowerCase();

      let existingBusiness: Business | null = null;
      if (command.businessData.googlePlaceId && command.businessData.googlePlaceId.trim()) {
        existingBusiness = await businessRepo.findOne({
          where: {
            google_place_id: command.businessData.googlePlaceId.trim(),
            tenant_id: tenantId,
          },
        });
      }

      if (!existingBusiness && cleanPhone) {
        const candidates = await businessRepo
          .createQueryBuilder('biz')
          .where('biz.phone IS NOT NULL')
          .andWhere('biz.tenant_id = :tenantId', { tenantId })
          .andWhere('LOWER(biz.name) = :name', { name: normalizedName })
          .getMany();

        existingBusiness =
          candidates.find((b) => {
            const bClean = b.phone ? b.phone.replace(/[\s\-\(\)\.]/g, '') : '';
            return bClean === cleanPhone || bClean.endsWith(cleanPhone) || cleanPhone.endsWith(bClean);
          }) || null;
      }

      if (!existingBusiness && command.businessData.pincode && command.businessData.pincode.trim()) {
        existingBusiness = await businessRepo
          .createQueryBuilder('biz')
          .where('biz.pincode = :pincode', { pincode: command.businessData.pincode.trim() })
          .andWhere('biz.tenant_id = :tenantId', { tenantId })
          .andWhere('LOWER(biz.name) = :name', { name: normalizedName })
          .getOne();
      }

      // If business found, check if an active lead already exists
      if (existingBusiness) {
        const existingLead = await leadRepo.findOne({
          where: { business_id: existingBusiness.id, tenant_id: tenantId },
        });

        if (existingLead) {
          // If Manual creation and user hasn't explicitly confirmed duplicate
          if (command.source === LeadSource.MANUAL && !command.confirmDuplicate) {
            throw new ConflictException({
              message: `A lead already exists for "${existingBusiness.name}" in CRM (#${existingLead.lead_number || existingLead.id})`,
              isDuplicate: true,
              existingLeadId: existingLead.id,
              existingLeadNumber: existingLead.lead_number,
            });
          }

          // If Lead Finder discovery ingest or AI candidate
          if (command.source !== LeadSource.MANUAL) {
            const loaded = await this.loadFullLead(existingLead.id, manager);
            return {
              lead: loaded,
              isDuplicate: true,
              message: `Lead already exists in CRM (#${existingLead.lead_number || existingLead.id})`,
            };
          }
        }
      }

      // 4. Create or reuse Business
      let business: Business;
      if (existingBusiness) {
        business = existingBusiness;
        // Enrich any missing contact or location fields from manual entry
        if (command.source === LeadSource.MANUAL) {
          let updated = false;
          if (!business.contact_person && command.businessData.contactPerson) {
            business.contact_person = command.businessData.contactPerson;
            updated = true;
          }
          if (!business.designation && command.businessData.designation) {
            business.designation = command.businessData.designation;
            updated = true;
          }
          if (!business.email && command.businessData.email) {
            business.email = command.businessData.email;
            updated = true;
          }
          if (!business.description && command.businessData.description) {
            business.description = command.businessData.description;
            updated = true;
          }
          if (!business.website_url && command.businessData.websiteUrl) {
            business.website_url = command.businessData.websiteUrl;
            updated = true;
          }
          if (updated) {
            business = await businessRepo.save(business);
          }
        }
      } else {
        const newBiz = businessRepo.create({
          tenant_id: tenantId,
          name: command.businessData.name.trim(),
          description: command.businessData.description || null,
          category_id: legacyCategoryId,
          contact_person: command.businessData.contactPerson || null,
          designation: command.businessData.designation || null,
          phone: command.businessData.phone || null,
          alt_phone: command.businessData.altPhone || null,
          email: command.businessData.email || null,
          whatsapp_number: command.businessData.whatsappNumber || null,
          landline_number: command.businessData.landlineNumber || null,
          address: command.businessData.address || null,
          address_line1: command.businessData.addressLine1 || null,
          address_line2: command.businessData.addressLine2 || null,
          area: command.businessData.area || null,
          city: command.businessData.city || null,
          district: command.businessData.district || null,
          state: command.businessData.state || null,
          country: command.businessData.country || 'India',
          pincode: command.businessData.pincode || null,
          latitude: command.businessData.latitude ?? null,
          longitude: command.businessData.longitude ?? null,
          rating: command.businessData.rating ?? null,
          review_count: command.businessData.reviewCount ?? 0,
          website_url: command.businessData.websiteUrl || null,
          google_maps_url: command.businessData.googleMapsUrl || null,
          google_place_id: command.businessData.googlePlaceId || null,
          business_status: command.businessData.businessStatus || null,
          source: command.businessData.businessSource || (command.source === LeadSource.MANUAL ? 'MANUAL' : 'GOOGLE_PLACES'),
        });
        business = await businessRepo.save(newBiz);
      }

      // 5. Create Lead
      const totalCount = await leadRepo.count();
      let seq = totalCount + 1;
      let leadNumber = `LD-${new Date().getFullYear()}-${String(seq).padStart(4, '0')}`;
      while (await leadRepo.findOne({ where: { lead_number: leadNumber } })) {
        seq++;
        leadNumber = `LD-${new Date().getFullYear()}-${String(seq).padStart(4, '0')}`;
      }

      const lead = leadRepo.create({
        tenant_id: tenantId,
        lead_number: leadNumber,
        business_id: business.id,
        commercial_category_id: resolvedCommCatId,
        commercial_niche_id: resolvedCommNicheId,
        status: command.status || LeadStatus.NEW,
        score: command.score !== undefined ? command.score : (command.source === LeadSource.MANUAL ? 75 : 80),
        priority: command.priority || (command.source === LeadSource.MANUAL ? LeadPriority.LOW : LeadPriority.MEDIUM),
        assigned_to: command.assignedTo || null,
        source_search_id: command.sourceSearchId || null,
        source: command.source,
        external_provider: command.externalProvider || null,
        external_place_id: command.externalPlaceId || null,
        external_reference: command.externalReference || null,
        discovered_at: command.discoveredAt || new Date(),
        source_metadata: command.sourceMetadata || null,
        created_by: userId || null,
      });

      const savedLead = await leadRepo.save(lead);

      // 6. Initial Status History
      let historyRemarks = 'Lead created in system';
      if (command.source === LeadSource.MANUAL) {
        historyRemarks = 'Manually created lead entered into CRM pipeline';
      } else if (command.source === LeadSource.LEAD_FINDER) {
        historyRemarks = command.sourceMetadata?.is_demo
          ? 'Discovered and ingested from Demo Discovery scan'
          : 'Discovered and ingested from Lead Finder search';
      } else if (command.source === LeadSource.AI_DISCOVERY) {
        historyRemarks = 'AI-assisted lead candidate verified and ingested';
      }

      const statusHistory = statusHistoryRepo.create({
        lead_id: savedLead.id,
        from_status: null,
        to_status: savedLead.status,
        remarks: historyRemarks,
        changed_by: userId || null,
      });
      await statusHistoryRepo.save(statusHistory);

      // 7. Optional Lead Note
      if (command.leadNotes) {
        const note = noteRepo.create({
          lead_id: savedLead.id,
          note: command.leadNotes,
          created_by: userId,
        });
        await noteRepo.save(note);
      }

      // 8. Return loaded lead
      const loaded = await this.loadFullLead(savedLead.id, manager);
      return {
        lead: loaded,
        isDuplicate: false,
        message: command.source === LeadSource.MANUAL
          ? 'Lead successfully created and added to CRM'
          : 'Lead successfully added to CRM',
      };
    });
  }

  private async loadFullLead(id: string, manager: EntityManager): Promise<Lead> {
    const lead = await manager.getRepository(Lead).findOne({
      where: { id },
      relations: [
        'business',
        'business.category',
        'commercial_category',
        'commercial_niche',
        'assignee',
        'creator',
        'status_history',
        'status_history.changer',
        'notes',
        'notes.creator',
        'call_history',
        'call_history.caller',
        'followups',
        'followups.assignee',
      ],
      order: {
        status_history: { created_at: 'DESC' },
        notes: { created_at: 'DESC' },
        call_history: { created_at: 'DESC' },
        followups: { scheduled_at: 'ASC' },
      },
    });

    if (!lead) {
      throw new BadRequestException(`Lead ${id} could not be loaded after creation`);
    }

    return lead;
  }
}
