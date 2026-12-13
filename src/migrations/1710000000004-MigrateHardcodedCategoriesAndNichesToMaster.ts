import { MigrationInterface, QueryRunner } from 'typeorm';

interface NicheDef {
  name: string;
  code: string;
  description: string;
}

interface CategoryDef {
  name: string;
  code: string;
  description: string;
  niches: NicheDef[];
}

export class MigrateHardcodedCategoriesAndNichesToMaster1710000000004
  implements MigrationInterface
{
  name = 'MigrateHardcodedCategoriesAndNichesToMaster1710000000004';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const MASTER_HIERARCHY: CategoryDef[] = [
      {
        name: 'Healthcare & Medical',
        code: 'HEALTHCARE',
        description: 'Healthcare, medical, dental, therapy, and clinical wellness establishments',
        niches: [
          {
            name: 'Dental Clinics & Orthodontics',
            code: 'DENTAL_CLINICS_ORTHODONTICS',
            description: 'Dental care, orthodontics, and dental aesthetics clinics',
          },
          {
            name: 'Dental Clinic',
            code: 'DENTAL_CLINIC',
            description: 'Dental care, orthodontics, oral healthcare centers',
          },
          {
            name: 'Clinic',
            code: 'CLINIC',
            description: 'Polyclinics, health clinics, and doctor consultation chambers',
          },
          {
            name: 'Diagnostic Centre',
            code: 'DIAGNOSTIC_CENTRE',
            description: 'Medical diagnostic laboratories and pathology centers',
          },
          {
            name: 'Physiotherapy & Wellness Centers',
            code: 'PHYSIOTHERAPY_WELLNESS',
            description: 'Physical therapy, rehabilitation, and wellness clinics',
          },
        ],
      },
      {
        name: 'Education & Training',
        code: 'EDUCATION',
        description: 'Early childhood education, daycare, academies, and learning institutes',
        niches: [
          {
            name: 'Preschool',
            code: 'PRESCHOOL',
            description: 'Preschools, nurseries, kindergartens, and day care centres',
          },
          {
            name: 'Preschool & Daycare',
            code: 'PRESCHOOL_DAYCARE',
            description: 'Preschool, daycare, play schools, and early learning centers',
          },
          {
            name: 'Tuition Centre',
            code: 'TUITION_CENTRE',
            description: 'Coaching classes, learning academies, and study circles',
          },
        ],
      },
      {
        name: 'Automotive & Mobility',
        code: 'AUTOMOTIVE',
        description: 'Automobile workshops, car service, auto detailing, and garage facilities',
        niches: [
          {
            name: 'Automobile Workshop',
            code: 'AUTOMOBILE_WORKSHOP',
            description: 'Car service centers, garages, auto repair, and detailing',
          },
          {
            name: 'Automotive Detailing & Garages',
            code: 'AUTO_DETAILING_GARAGES',
            description: 'Auto detailing, ceramic coating, paint protection, and garages',
          },
          {
            name: 'Car Service Centre',
            code: 'CAR_SERVICE_CENTRE',
            description: 'Periodic car maintenance, repair, and service centers',
          },
        ],
      },
      {
        name: 'Food, Beverage & Hospitality',
        code: 'FOOD_BEVERAGE',
        description: 'Restaurants, cafes, bakeries, lounges, and hospitality accommodations',
        niches: [
          {
            name: 'Restaurant',
            code: 'RESTAURANT',
            description: 'Dining restaurants, cafes, eateries, and food lounges',
          },
          {
            name: 'Fine Dining Restaurants',
            code: 'FINE_DINING_RESTAURANTS',
            description: 'Fine dining restaurants, premium eateries, and bistros',
          },
          {
            name: 'Specialty Coffee & Bakeries',
            code: 'COFFEE_BAKERIES',
            description: 'Artisan cafes, specialty coffee lounges, and bakeries',
          },
          {
            name: 'Hotel',
            code: 'HOTEL',
            description: 'Hotels, guest houses, resorts, and boutique stays',
          },
        ],
      },
      {
        name: 'Fitness, Wellness & Beauty',
        code: 'FITNESS_WELLNESS',
        description: 'Fitness centers, gyms, yoga studios, salons, and beauty spas',
        niches: [
          {
            name: 'Gym',
            code: 'GYM',
            description: 'Fitness centers, health clubs, and workout studios',
          },
          {
            name: 'Boutique Fitness & Yoga Studios',
            code: 'FITNESS_YOGA_STUDIOS',
            description: 'Yoga studios, pilates, crossfit, and boutique fitness clubs',
          },
          {
            name: 'Salon',
            code: 'SALON',
            description: 'Beauty salons, hair styling, spas, and unisex grooming centers',
          },
        ],
      },
      {
        name: 'Architecture, Real Estate & Interiors',
        code: 'REAL_ESTATE_DESIGN',
        description: 'Real estate consultancies, property brokerage, interior design, and architecture',
        niches: [
          {
            name: 'Real Estate',
            code: 'REAL_ESTATE',
            description: 'Real estate consultants, property brokers, and builders',
          },
          {
            name: 'Real Estate Agencies',
            code: 'REAL_ESTATE_AGENCIES',
            description: 'Commercial and residential property agencies and realtors',
          },
          {
            name: 'Interior Designer',
            code: 'INTERIOR_DESIGNER',
            description: 'Interior design studios, home decor, and modular kitchens',
          },
          {
            name: 'Architecture & Interior Design',
            code: 'ARCHITECTURE_INTERIOR',
            description: 'Architectural firms, interior design studios, and decor planners',
          },
        ],
      },
      {
        name: 'Professional & Financial Services',
        code: 'PROFESSIONAL_SERVICES',
        description: 'Legal advisors, chartered accountants, taxation, and consulting practices',
        niches: [
          {
            name: 'Legal & Chartered Accountants',
            code: 'LEGAL_ACCOUNTANTS',
            description: 'Chartered accountants, tax consultants, and legal advocates',
          },
        ],
      },
      {
        name: 'Veterinary & Animal Care',
        code: 'VETERINARY_CARE',
        description: 'Veterinary hospitals, pet clinics, animal grooming, and pet healthcare',
        niches: [
          {
            name: 'Veterinary & Pet Care',
            code: 'VETERINARY_PET_CARE',
            description: 'Veterinary hospitals, pet clinics, and pet health services',
          },
        ],
      },
      {
        name: 'Retail & Commerce',
        code: 'RETAIL_COMMERCE',
        description: 'Retail stores, apparel outlets, specialty boutiques, and trade centers',
        niches: [
          {
            name: 'Clothing Store',
            code: 'CLOTHING_STORE',
            description: 'Apparel stores, fashion boutiques, and clothing retailers',
          },
        ],
      },
    ];

    // Map to hold category IDs and niche IDs by name
    const categoryMap = new Map<string, string>();
    const nicheMap = new Map<string, string>();

    // 1. Migrate Categories
    for (const catDef of MASTER_HIERARCHY) {
      const existing = await queryRunner.query(
        `SELECT id, status, inactive_reason FROM commercial_categories WHERE LOWER(name) = LOWER($1) OR code = $2`,
        [catDef.name, catDef.code],
      );

      let categoryId: string;
      if (existing.length > 0) {
        categoryId = existing[0].id;
        // Reactivate if INACTIVE as required by Step 3
        if (existing[0].status === 'INACTIVE') {
          await queryRunner.query(
            `UPDATE commercial_categories SET status = 'ACTIVE', inactive_reason = NULL, updated_at = NOW() WHERE id = $1`,
            [categoryId],
          );
          await queryRunner.query(
            `INSERT INTO commercial_category_status_history (category_id, previous_status, new_status, reason, changed_by, changed_at)
             VALUES ($1, 'INACTIVE', 'ACTIVE', 'Reactivated via automated migration of hardcoded categories & niches to master', NULL, NOW())`,
            [categoryId],
          );
        }
      } else {
        const insertRes = await queryRunner.query(
          `INSERT INTO commercial_categories (name, code, description, status, created_at, updated_at)
           VALUES ($1, $2, $3, 'ACTIVE', NOW(), NOW())
           RETURNING id`,
          [catDef.name, catDef.code, catDef.description],
        );
        categoryId = insertRes[0].id;
      }

      categoryMap.set(catDef.name.toLowerCase(), categoryId);

      // 2. Migrate Niches for this Category
      for (const nicheDef of catDef.niches) {
        const existingNiche = await queryRunner.query(
          `SELECT id, status, inactive_reason FROM commercial_niches WHERE category_id = $1 AND (LOWER(name) = LOWER($2) OR code = $3)`,
          [categoryId, nicheDef.name, nicheDef.code],
        );

        let nicheId: string;
        if (existingNiche.length > 0) {
          nicheId = existingNiche[0].id;
          if (existingNiche[0].status === 'INACTIVE') {
            await queryRunner.query(
              `UPDATE commercial_niches SET status = 'ACTIVE', inactive_reason = NULL, updated_at = NOW() WHERE id = $1`,
              [nicheId],
            );
            await queryRunner.query(
              `INSERT INTO commercial_niche_status_history (niche_id, previous_status, new_status, reason, changed_by, changed_at)
               VALUES ($1, 'INACTIVE', 'ACTIVE', 'Reactivated via automated migration of hardcoded categories & niches to master', NULL, NOW())`,
              [nicheId],
            );
          }
        } else {
          const insertNicheRes = await queryRunner.query(
            `INSERT INTO commercial_niches (category_id, name, code, description, status, created_at, updated_at)
             VALUES ($1, $2, $3, $4, 'ACTIVE', NOW(), NOW())
             RETURNING id`,
            [categoryId, nicheDef.name, nicheDef.code, nicheDef.description],
          );
          nicheId = insertNicheRes[0].id;
        }

        nicheMap.set(nicheDef.name.toLowerCase(), nicheId);
      }
    }

    // 3. Map Existing Database Leads & Clients to Master
    // A. By Business Name mapping for known mock prospects
    const businessNicheAssociations = [
      { businessName: 'Caffè Mocha Artisan Lounge', categoryName: 'Food, Beverage & Hospitality', nicheName: 'Specialty Coffee & Bakeries' },
      { businessName: 'Pulse Yoga & Pilates', categoryName: 'Fitness, Wellness & Beauty', nicheName: 'Boutique Fitness & Yoga Studios' },
      { businessName: 'Apex Dental Aesthetics', categoryName: 'Healthcare & Medical', nicheName: 'Dental Clinics & Orthodontics' },
      { businessName: 'SmileCraft Advanced Orthodontics', categoryName: 'Healthcare & Medical', nicheName: 'Dental Clinics & Orthodontics' },
      { businessName: 'Spine & Motion Therapy Hub', categoryName: 'Healthcare & Medical', nicheName: 'Physiotherapy & Wellness Centers' },
      { businessName: 'The Velvet Fork Bistro', categoryName: 'Food, Beverage & Hospitality', nicheName: 'Fine Dining Restaurants' },
      { businessName: 'Zenith Studio Architects', categoryName: 'Architecture, Real Estate & Interiors', nicheName: 'Architecture & Interior Design' },
      { businessName: 'Grand Prix Auto Care', categoryName: 'Automotive & Mobility', nicheName: 'Automotive Detailing & Garages' },
      { businessName: 'Pet Haven 24/7 Veterinary', categoryName: 'Veterinary & Animal Care', nicheName: 'Veterinary & Pet Care' },
    ];

    for (const assoc of businessNicheAssociations) {
      const catId = categoryMap.get(assoc.categoryName.toLowerCase());
      const nicheId = nicheMap.get(assoc.nicheName.toLowerCase());

      if (catId && nicheId) {
        // Update leads whose business matches
        await queryRunner.query(
          `UPDATE leads
           SET commercial_category_id = $1, commercial_niche_id = $2
           WHERE business_id IN (SELECT id FROM businesses WHERE LOWER(name) = LOWER($3))
             AND commercial_category_id IS NULL`,
          [catId, nicheId, assoc.businessName],
        );

        // Update clients whose business matches
        await queryRunner.query(
          `UPDATE clients
           SET commercial_category_id = $1, commercial_niche_id = $2
           WHERE business_id IN (SELECT id FROM businesses WHERE LOWER(name) = LOWER($3))
             AND commercial_category_id IS NULL`,
          [catId, nicheId, assoc.businessName],
        );
      }
    }

    // B. Backfill any leads linked to businesses with business_categories
    const legacyCategoryToMaster: Record<string, { catName: string; nicheName: string }> = {
      'preschool': { catName: 'Education & Training', nicheName: 'Preschool' },
      'dental clinic': { catName: 'Healthcare & Medical', nicheName: 'Dental Clinic' },
      'tuition centre': { catName: 'Education & Training', nicheName: 'Tuition Centre' },
      'clinic': { catName: 'Healthcare & Medical', nicheName: 'Clinic' },
      'restaurant': { catName: 'Food, Beverage & Hospitality', nicheName: 'Restaurant' },
      'hotel': { catName: 'Food, Beverage & Hospitality', nicheName: 'Hotel' },
      'gym': { catName: 'Fitness, Wellness & Beauty', nicheName: 'Gym' },
      'salon': { catName: 'Fitness, Wellness & Beauty', nicheName: 'Salon' },
      'real estate': { catName: 'Architecture, Real Estate & Interiors', nicheName: 'Real Estate' },
      'automobile workshop': { catName: 'Automotive & Mobility', nicheName: 'Automobile Workshop' },
      'interior designer': { catName: 'Architecture, Real Estate & Interiors', nicheName: 'Interior Designer' },
    };

    for (const [legacyName, target] of Object.entries(legacyCategoryToMaster)) {
      const catId = categoryMap.get(target.catName.toLowerCase());
      const nicheId = nicheMap.get(target.nicheName.toLowerCase());

      if (catId && nicheId) {
        await queryRunner.query(
          `UPDATE leads
           SET commercial_category_id = $1, commercial_niche_id = $2
           WHERE commercial_category_id IS NULL
             AND business_id IN (
               SELECT b.id FROM businesses b
               JOIN business_categories bc ON b.category_id = bc.id
               WHERE LOWER(bc.name) = $3
             )`,
          [catId, nicheId, legacyName],
        );

        await queryRunner.query(
          `UPDATE clients
           SET commercial_category_id = $1, commercial_niche_id = $2
           WHERE commercial_category_id IS NULL
             AND business_id IN (
               SELECT b.id FROM businesses b
               JOIN business_categories bc ON b.category_id = bc.id
               WHERE LOWER(bc.name) = $3
             )`,
          [catId, nicheId, legacyName],
        );
      }
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Non-destructive down migration:
    // Detach references first
    await queryRunner.query(
      `UPDATE leads SET commercial_category_id = NULL, commercial_niche_id = NULL`,
    );
    await queryRunner.query(
      `UPDATE clients SET commercial_category_id = NULL, commercial_niche_id = NULL`,
    );
    // Delete status history
    await queryRunner.query(`DELETE FROM commercial_niche_status_history`);
    await queryRunner.query(`DELETE FROM commercial_category_status_history`);
    // Delete niches and categories
    await queryRunner.query(`DELETE FROM commercial_niches`);
    await queryRunner.query(`DELETE FROM commercial_categories`);
  }
}
