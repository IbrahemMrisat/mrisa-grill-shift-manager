// Builds dist/ for Cloudflare Pages.
// Only the whitelisted PUBLIC_* keys below are written into the browser config.
// Secrets (Google keys, spreadsheet ID) are never read here; they live in the Worker.
import { readFileSync, existsSync, rmSync, mkdirSync, cpSync, writeFileSync } from 'node:fs';

const fileEnv = {};
if (existsSync('.env')) {
  for (const line of readFileSync('.env', 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m) fileEnv[m[1]] = m[2];
  }
}

const PUBLIC_KEYS = ['PUBLIC_API_BASE_URL', 'PUBLIC_RESTAURANT_NAME'];
const config = {};
for (const key of PUBLIC_KEYS) {
  config[key.replace(/^PUBLIC_/, '')] = process.env[key] ?? fileEnv[key] ?? '';
}

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist');
cpSync('public', 'dist', { recursive: true });
writeFileSync('dist/config.js', `window.APP_CONFIG = ${JSON.stringify(config, null, 2)};\n`);

console.log('Built dist/. Browser config keys:', Object.keys(config).join(', '));
if (!config.API_BASE_URL) console.warn('Warning: API_BASE_URL is empty; end-of-shift sending will be disabled.');
