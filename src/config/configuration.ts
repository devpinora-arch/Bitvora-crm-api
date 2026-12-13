export default () => ({
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '4000', 10),
  database: {
    url: process.env.DATABASE_URL || '',
    ssl: process.env.DATABASE_URL?.includes('sslmode=require') || 
         process.env.NODE_ENV === 'production' || 
         process.env.DATABASE_URL?.includes('neon.tech')
      ? { rejectUnauthorized: false }
      : false,
  },
  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET || 'pinora_jwt_access_secret_dev_key',
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
    refreshSecret: process.env.JWT_REFRESH_SECRET || 'pinora_jwt_refresh_secret_dev_key',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  },
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:3000',
  seed: {
    adminEmail: process.env.SEED_ADMIN_EMAIL || 'admin@pinora.local',
    adminPassword: process.env.SEED_ADMIN_PASSWORD || 'Admin@Pinora2026',
  },
  payments: {
    youpiEnabled: process.env.PAYMENTS_YOUPI_ENABLED === 'true',
    youpiMode: process.env.PAYMENTS_YOUPI_MODE || 'sandbox',
    youpiApiUrl: process.env.PAYMENTS_YOUPI_API_URL || 'http://localhost:6100',
    youpiCheckoutUrl: process.env.PAYMENTS_YOUPI_CHECKOUT_URL || 'http://localhost:7000',
    youpiMerchantId: process.env.PAYMENTS_YOUPI_MERCHANT_ID || '00000000-0000-0000-0000-000000000001',
    youpiWebhookSecret: process.env.PAYMENTS_YOUPI_WEBHOOK_SECRET || 'pinora_youpi_webhook_secret_dev_key',
    receivingUpiId: process.env.PAYMENTS_RECEIVING_UPI_ID || 'pinora@upi',
    receivingAccountName: process.env.PAYMENTS_RECEIVING_ACCOUNT_NAME || 'Pinora Technologies Pvt Ltd',
    receivingBankAccount: process.env.PAYMENTS_RECEIVING_BANK_ACCOUNT || '918273645019',
    receivingBankIfsc: process.env.PAYMENTS_RECEIVING_BANK_IFSC || 'HDFC0000123',
    taxPercentage: parseFloat(process.env.BILLING_TAX_PERCENTAGE || '18.0'),
    monthlyBaseAmount: parseFloat(process.env.BILLING_MONTHLY_BASE_AMOUNT || '660.0'),
    latePenaltyAmount: parseFloat(process.env.BILLING_LATE_PENALTY_AMOUNT || '50.0'),
  },
  upi: {
    enabled: process.env.UPI_PAYMENT_ENABLED !== 'false',
    mode: (process.env.UPI_PAYMENT_MODE || 'TEST').toUpperCase(),
    testVpa: process.env.UPI_TEST_VPA || 'bithaven.test@okhdfcbank',
    testPayeeName: process.env.UPI_TEST_PAYEE_NAME || 'Bithaven Test Payee',
    productionVpa: process.env.UPI_PRODUCTION_VPA || '',
    productionPayeeName: process.env.UPI_PRODUCTION_PAYEE_NAME || 'Bithaven Technology Solutions',
    allowRealTestTransfer: process.env.UPI_ALLOW_REAL_TEST_TRANSFER === 'true',
    testMaxAmount: parseFloat(process.env.UPI_TEST_MAX_AMOUNT || '2.00'),
    manualVerificationRequired: process.env.UPI_MANUAL_VERIFICATION_REQUIRED !== 'false',
  },
});
