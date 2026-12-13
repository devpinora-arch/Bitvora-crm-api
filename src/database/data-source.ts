import { DataSource, DataSourceOptions } from 'typeorm';
import * as dotenv from 'dotenv';
import * as path from 'path';
import { ALL_ENTITIES } from './entities';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const isProduction = process.env.NODE_ENV === 'production';
const dbUrl = process.env.DATABASE_URL || '';

const sslConfig =
  dbUrl.includes('sslmode=require') || isProduction || dbUrl.includes('neon.tech')
    ? { rejectUnauthorized: false }
    : false;

export const dataSourceOptions: DataSourceOptions = {
  type: 'postgres',
  url: dbUrl || 'postgres://postgres:postgres@localhost:5432/pinora_dev',
  ssl: sslConfig,
  entities: ALL_ENTITIES,
  migrations: [path.resolve(__dirname, '../migrations/*{.ts,.js}')],
  synchronize: false,
  logging: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
};

const AppDataSource = new DataSource(dataSourceOptions);

export default AppDataSource;
