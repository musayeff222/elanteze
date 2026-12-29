process.env.STAGING_MODE = 'true';
process.env.UPLOAD_STORAGE = 'database';
process.env.SERVE_FRONTEND = 'false';
process.env.UPLOAD_DIR = '/tmp/elanteze';
if (process.env.VERCEL_URL) {
  process.env.FRONTEND_URL ||= 'https://' + (process.env.VERCEL_BRANCH_URL || process.env.VERCEL_URL);
  process.env.CORS_ORIGIN ||= process.env.FRONTEND_URL;
}
const { createApp } = require('../dist/app.js');
const fs = require("fs");
const file = require("path").join(process.cwd(),"web-dist","index.html");
module.exports = createApp(fs.existsSync(file)?fs.readFileSync(file,"utf8"):undefined);
