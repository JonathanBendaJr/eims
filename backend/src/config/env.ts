import dotenv from 'dotenv';
dotenv.config();

export const env = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: parseInt(process.env.PORT || '3001'),
  FRONTEND_URL: process.env.FRONTEND_URL || 'http://localhost:5173',

  DB_HOST: process.env.DB_HOST || 'DESKTOP-PLMIQUR',
  DB_PORT: parseInt(process.env.DB_PORT || '1433'),
  DB_NAME: process.env.DB_NAME || 'eims_db',
  DB_USER: process.env.DB_USER || 'eims_user',
  DB_PASSWORD: process.env.DB_PASSWORD || 'Abcd@1234',
  DB_ENCRYPT: process.env.DB_ENCRYPT === 'true',
  DB_TRUST_SERVER_CERTIFICATE: process.env.DB_TRUST_SERVER_CERTIFICATE !== 'false',

  DATABASE_URL: process.env.DATABASE_URL ||
    `sqlserver://${process.env.DB_HOST || 'DESKTOP-PLMIQUR'}:${process.env.DB_PORT || '1433'};` +
    `database=${process.env.DB_NAME || 'eims_db'};` +
    `user=${process.env.DB_USER || 'eims_user'};` +
    `password=${process.env.DB_PASSWORD || 'Abcd@1234'};` +
    `encrypt=${process.env.DB_ENCRYPT || 'false'};` +
    `trustServerCertificate=${process.env.DB_TRUST_SERVER_CERTIFICATE !== 'false' ? 'true' : 'false'}`,

  JWT_SECRET: process.env.JWT_SECRET || 'dev-jwt-secret-change-in-prod',
  JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET || 'dev-refresh-secret-change-in-prod',
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '15m',
  JWT_REFRESH_EXPIRES_IN: process.env.JWT_REFRESH_EXPIRES_IN || '7d',

  ENCRYPTION_KEY: process.env.ENCRYPTION_KEY || '0'.repeat(64),

  SMTP_HOST: process.env.SMTP_HOST || '',
  SMTP_PORT: parseInt(process.env.SMTP_PORT || '587'),
  SMTP_SECURE: process.env.SMTP_SECURE === 'true',
  SMTP_USER: process.env.SMTP_USER || '',
  SMTP_PASS: process.env.SMTP_PASS || '',
  SMTP_FROM_NAME: process.env.SMTP_FROM_NAME || 'EIMS Monitoring',
  SMTP_FROM_EMAIL: process.env.SMTP_FROM_EMAIL || '',

  INITIAL_ADMIN_EMAIL: process.env.INITIAL_ADMIN_EMAIL || 'admin@organization.org',
  INITIAL_ADMIN_PASSWORD: process.env.INITIAL_ADMIN_PASSWORD || 'Admin@123456',
  INITIAL_ADMIN_NAME: process.env.INITIAL_ADMIN_NAME || 'System Administrator',

  MONITORING_ENABLED: process.env.MONITORING_ENABLED !== 'false',
  MONITORING_CONCURRENCY: parseInt(process.env.MONITORING_CONCURRENCY || '10'),
  MONITORING_DEFAULT_INTERVAL: parseInt(process.env.MONITORING_DEFAULT_INTERVAL || '5'),
  MONITORING_DEFAULT_TIMEOUT: parseInt(process.env.MONITORING_DEFAULT_TIMEOUT || '30'),
  MONITORING_DEFAULT_RETRIES: parseInt(process.env.MONITORING_DEFAULT_RETRIES || '3'),
  MONITORING_DEFAULT_RETRY_INTERVAL: parseInt(process.env.MONITORING_DEFAULT_RETRY_INTERVAL || '30'),

  ALLOWED_INTERNAL_CIDRS: (process.env.ALLOWED_INTERNAL_CIDRS || '10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,127.0.0.0/8').split(','),

  APP_NAME: process.env.APP_NAME || 'Enterprise Infrastructure Monitoring System',
  APP_SHORT_NAME: process.env.APP_SHORT_NAME || 'EIMS',
  TIMEZONE: process.env.TIMEZONE || 'UTC',
  LOG_LEVEL: process.env.LOG_LEVEL || 'info',
};

export default env;
