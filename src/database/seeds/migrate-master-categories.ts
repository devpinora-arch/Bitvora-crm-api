import AppDataSource from '../data-source';
import { MigrateHardcodedCategoriesAndNichesToMaster1710000000004 } from '../../migrations/1710000000004-MigrateHardcodedCategoriesAndNichesToMaster';

async function run() {
  console.log('Starting idempotent Commercial Category & Niche migration seed...');
  if (!AppDataSource.isInitialized) {
    await AppDataSource.initialize();
  }

  const queryRunner = AppDataSource.createQueryRunner();
  await queryRunner.connect();
  await queryRunner.startTransaction();

  try {
    const migration = new MigrateHardcodedCategoriesAndNichesToMaster1710000000004();
    await migration.up(queryRunner);
    await queryRunner.commitTransaction();
    console.log('✅ Commercial Category & Niche migration completed successfully.');
  } catch (err) {
    await queryRunner.rollbackTransaction();
    console.error('❌ Migration failed:', err);
    throw err;
  } finally {
    await queryRunner.release();
    if (AppDataSource.isInitialized) {
      await AppDataSource.destroy();
    }
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
