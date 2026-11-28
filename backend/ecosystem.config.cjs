/**
 * PM2 Ecosystem Configuration for EIMS Backend
 * Usage:
 *   pm2 start ecosystem.config.cjs --env production
 *   pm2 save
 *   pm2 startup  (then run the printed command to enable auto-start)
 */
module.exports = {
  apps: [
    {
      name: 'eims-backend',
      script: './dist/index.js',
      cwd: __dirname,

      // Single instance (increase to 'max' for multi-core with sticky sessions)
      instances: 1,
      exec_mode: 'fork',

      // Process management
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      kill_timeout: 10000,
      restart_delay: 3000,
      max_restarts: 10,
      min_uptime: '15s',

      // Log files (relative to cwd)
      error_file: './logs/pm2-error.log',
      out_file: './logs/pm2-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      merge_logs: true,
      log_type: 'json',

      // Environment variables — dotenv in src/index.ts loads the .env file,
      // but we still set NODE_ENV here so PM2 knows the mode.
      env_production: {
        NODE_ENV: 'production',
      },
      env_development: {
        NODE_ENV: 'development',
      },
    },
  ],
};
