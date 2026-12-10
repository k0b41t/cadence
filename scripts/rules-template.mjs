// Fills the school-specific placeholders in firestore.rules.
//
// firestore.rules is committed with placeholders so the public repo holds no
// personal or school details. The real values live in .env.local
// (VITE_BOOTSTRAP_ADMIN_EMAIL, VITE_SCHOOL_DOMAIN) and are written into
// build/firestore.rules by scripts/build-rules.mjs before every deploy.

export const ADMIN_EMAIL_TOKEN = '__BOOTSTRAP_ADMIN_EMAIL__';
export const DOMAIN_REGEX_TOKEN = '__SCHOOL_DOMAIN_REGEX__';

const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/;
const DOMAIN_RE = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;

export function validateRulesConfig({ adminEmail, domain }) {
  const errors = [];
  const email = (adminEmail ?? '').trim().toLowerCase();
  const dom = (domain ?? '').trim().toLowerCase().replace(/^@/, '');
  if (!EMAIL_RE.test(email)) errors.push('VITE_BOOTSTRAP_ADMIN_EMAIL is missing or not a valid email.');
  if (!DOMAIN_RE.test(dom)) errors.push('VITE_SCHOOL_DOMAIN is missing or not a valid domain (e.g. school.example).');
  return { errors, adminEmail: email, domain: dom };
}

export function renderRules(template, config) {
  const { errors, adminEmail, domain } = validateRulesConfig(config);
  if (errors.length) throw new Error(errors.join('\n'));
  for (const token of [ADMIN_EMAIL_TOKEN, DOMAIN_REGEX_TOKEN]) {
    if (!template.includes(token)) throw new Error(`firestore.rules is missing the ${token} placeholder.`);
  }
  // Rules regexes are written inside a single-quoted rules string, so each
  // backslash must be doubled: school.example -> school\\.example
  const domainRegex = domain.replace(/\./g, '\\\\.');
  return template.split(ADMIN_EMAIL_TOKEN).join(adminEmail).split(DOMAIN_REGEX_TOKEN).join(domainRegex);
}
