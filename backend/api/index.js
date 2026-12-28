process.env.STAGING_MODE = 'true';
process.env.UPLOAD_STORAGE = 'database';
process.env.SERVE_FRONTEND = 'false';
process.env.UPLOAD_DIR = '/tmp/elanteze';
if (process.env.VERCEL_URL) {
  process.env.FRONTEND_URL ||= 'https://' + (process.env.VERCEL_BRANCH_URL || process.env.VERCEL_URL);
  process.env.CORS_ORIGIN ||= process.env.FRONTEND_URL;
}
const { createApp } = require('../dist/app.js');
module.exports = createApp();
