// Writes build/firestore.rules from the firestore.rules template, filling in
// the bootstrap admin email and school domain from .env.local / .env (or the
// shell environment). Fails loudly if either value is missing, so a deploy
// can never ship placeholder rules. Run by `npm run deploy:prod`.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { renderRules } from './rules-template.mjs';

// fileURLToPath, not URL.pathname: the latter gives '/C:/...' on Windows.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
for (const file of ['.env.local', '.env']) {
  const p = path.join(root, file);
  if (fs.existsSync(p)) dotenv.config({ path: p, quiet: true });
}

try {
  const template = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
  const rendered = renderRules(template, {
    adminEmail: process.env.VITE_BOOTSTRAP_ADMIN_EMAIL,
    domain: process.env.VITE_SCHOOL_DOMAIN,
  });
  fs.mkdirSync(path.join(root, 'build'), { recursive: true });
  fs.writeFileSync(path.join(root, 'build', 'firestore.rules'), rendered);
  const marker = rendered.split('\n')[1] ?? '';
  console.log(`Wrote build/firestore.rules (${marker.replace(/^\/\/\s*/, '')})`);
} catch (err) {
  console.error(`\nCould not build Firestore rules:\n${err.message}\n`);
  if (/VITE_/.test(err.message)) {
    console.error('Set VITE_BOOTSTRAP_ADMIN_EMAIL and VITE_SCHOOL_DOMAIN in .env.local (see .env.example).');
  }
  process.exit(1);
}
