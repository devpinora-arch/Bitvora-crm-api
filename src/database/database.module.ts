import { Module, Logger } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ALL_ENTITIES } from './entities';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const logger = new Logger('DatabaseModule');
        const dbUrl = configService.get<string>('database.url');
        const isProd = configService.get<string>('nodeEnv') === 'production';
        const ssl = configService.get('database.ssl');

        if (!dbUrl) {
          logger.warn('DATABASE_URL is not set. Database operations will fail unless configured.');
        }

        return {
          type: 'postgres',
          url: dbUrl || 'postgres://postgres:postgres@localhost:5432/pinora_dev',
          ssl: ssl,
          entities: ALL_ENTITIES,
          synchronize: false,
          autoLoadEntities: true,
          retryAttempts: 3,
          retryDelay: 3000,
          logging: isProd ? ['error'] : ['error', 'warn'],
        };
      },
    }),
  ],
})
export class DatabaseModule {}
