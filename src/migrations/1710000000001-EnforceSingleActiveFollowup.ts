import { MigrationInterface, QueryRunner } from 'typeorm';

export class EnforceSingleActiveFollowup1710000000001 implements MigrationInterface {
  name = 'EnforceSingleActiveFollowup1710000000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Safely reconcile existing duplicate active records before creating unique index
    // For each lead with multiple PENDING follow-ups, keep the latest valid scheduled follow-up
    // as the active record, and update older duplicates to COMPLETED (preserving history).
    await queryRunner.query(`
      WITH ranked_pending AS (
        SELECT id, lead_id,
               ROW_NUMBER() OVER (
                 PARTITION BY lead_id
                 ORDER BY scheduled_at DESC, updated_at DESC, created_at DESC
               ) as rn
        FROM "lead_followups"
        WHERE status = 'PENDING'
      )
      UPDATE "lead_followups"
      SET status = 'COMPLETED',
          completed_at = COALESCE(completed_at, now()),
          remarks = CASE
            WHEN remarks IS NULL OR remarks = '' THEN '[Superseded by latest follow-up]'
            ELSE remarks || ' [Superseded by latest follow-up]'
          END,
          updated_at = now()
      WHERE id IN (
        SELECT id FROM ranked_pending WHERE rn > 1
      );
    `);

    // 2. Create partial unique index on lead_followups (lead_id) for active (PENDING) follow-ups
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "IDX_lead_followups_lead_id_pending"
      ON "lead_followups" ("lead_id")
      WHERE status = 'PENDING';
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX IF EXISTS "IDX_lead_followups_lead_id_pending";
    `);
  }
}
