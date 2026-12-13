import { plainToInstance } from 'class-transformer';
import { IsEnum, IsNumber, IsOptional, IsString, validateSync } from 'class-validator';

enum Environment {
  Development = 'development',
  Production = 'production',
  Test = 'test',
}

class EnvironmentVariables {
  @IsEnum(Environment)
  @IsOptional()
  NODE_ENV: Environment = Environment.Development;

  @IsNumber()
  @IsOptional()
  PORT: number = 4000;

  @IsString()
  @IsOptional()
  DATABASE_URL?: string;

  @IsString()
  @IsOptional()
  JWT_ACCESS_SECRET?: string;

  @IsString()
  @IsOptional()
  JWT_ACCESS_EXPIRES_IN: string = '15m';

  @IsString()
  @IsOptional()
  JWT_REFRESH_SECRET?: string;

  @IsString()
  @IsOptional()
  JWT_REFRESH_EXPIRES_IN: string = '7d';

  @IsString()
  @IsOptional()
  FRONTEND_URL: string = 'http://localhost:3000';

  @IsString()
  @IsOptional()
  SEED_ADMIN_EMAIL?: string;

  @IsString()
  @IsOptional()
  SEED_ADMIN_PASSWORD?: string;

  @IsString()
  @IsOptional()
  PAYMENTS_YOUPI_ENABLED?: string;

  @IsString()
  @IsOptional()
  PAYMENTS_YOUPI_MODE?: string;

  @IsString()
  @IsOptional()
  PAYMENTS_YOUPI_API_URL?: string;

  @IsString()
  @IsOptional()
  PAYMENTS_YOUPI_CHECKOUT_URL?: string;

  @IsString()
  @IsOptional()
  PAYMENTS_YOUPI_MERCHANT_ID?: string;

  @IsString()
  @IsOptional()
  PAYMENTS_YOUPI_WEBHOOK_SECRET?: string;

  @IsString()
  @IsOptional()
  PAYMENTS_RECEIVING_UPI_ID?: string;

  @IsString()
  @IsOptional()
  PAYMENTS_RECEIVING_ACCOUNT_NAME?: string;

  @IsString()
  @IsOptional()
  PAYMENTS_RECEIVING_BANK_ACCOUNT?: string;

  @IsString()
  @IsOptional()
  PAYMENTS_RECEIVING_BANK_IFSC?: string;

  @IsString()
  @IsOptional()
  UPI_PAYMENT_ENABLED?: string = 'true';

  @IsString()
  @IsOptional()
  UPI_PAYMENT_MODE?: string = 'TEST';

  @IsString()
  @IsOptional()
  UPI_TEST_VPA?: string;

  @IsString()
  @IsOptional()
  UPI_TEST_PAYEE_NAME?: string;

  @IsString()
  @IsOptional()
  UPI_PRODUCTION_VPA?: string;

  @IsString()
  @IsOptional()
  UPI_PRODUCTION_PAYEE_NAME?: string;

  @IsString()
  @IsOptional()
  UPI_ALLOW_REAL_TEST_TRANSFER?: string = 'false';

  @IsString()
  @IsOptional()
  UPI_TEST_MAX_AMOUNT?: string = '2.00';

  @IsString()
  @IsOptional()
  UPI_MANUAL_VERIFICATION_REQUIRED?: string = 'true';
}

export function validate(config: Record<string, unknown>) {
  const validatedConfig = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });
  const errors = validateSync(validatedConfig, { skipMissingProperties: false });

  if (errors.length > 0) {
    throw new Error(errors.toString());
  }

  // Bitvora UPI Environment Startup Validation
  const upiEnabled = config.UPI_PAYMENT_ENABLED !== 'false';
  const upiMode = String(config.UPI_PAYMENT_MODE || 'TEST').toUpperCase();

  if (upiEnabled) {
    if (upiMode === 'PRODUCTION') {
      const prodVpa = String(config.UPI_PRODUCTION_VPA || '').trim();
      const prodPayee = String(config.UPI_PRODUCTION_PAYEE_NAME || '').trim();

      if (!prodVpa) {
        throw new Error(
          '[Startup Config Error] UPI_PAYMENT_MODE is PRODUCTION, but UPI_PRODUCTION_VPA is not configured. Production must have a verified business merchant UPI ID and cannot fall back to personal UPI.',
        );
      }

      if (!prodVpa.includes('@')) {
        throw new Error(
          `[Startup Config Error] Invalid UPI_PRODUCTION_VPA "${prodVpa}". Must follow valid VPA format (e.g. merchant@bank).`,
        );
      }

      if (!prodPayee) {
        throw new Error(
          '[Startup Config Error] UPI_PAYMENT_MODE is PRODUCTION, but UPI_PRODUCTION_PAYEE_NAME is not configured.',
        );
      }
    } else {
      // In TEST mode, ensure test VPA is present or defaultable
      const testVpa = String(config.UPI_TEST_VPA || config.PAYMENTS_RECEIVING_UPI_ID || '').trim();
      if (!testVpa) {
        throw new Error(
          '[Startup Config Error] In TEST mode, UPI_TEST_VPA or PAYMENTS_RECEIVING_UPI_ID must be provided.',
        );
      }
    }
  }

  return validatedConfig;
}
