import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const envPath = resolve(root, '.env');

function parseEnvFile(path) {
  if (!existsSync(path)) return {};
  const content = readFileSync(path, 'utf8');
  const vars = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    vars[key] = value;
  }
  return vars;
}

const fileVars = parseEnvFile(envPath);

function pick(...keys) {
  for (const key of keys) {
    const value = process.env[key] ?? fileVars[key];
    if (value && value.trim()) return value.trim();
  }
  return '';
}

const supabaseUrl = pick('SUPABASE_URL', 'VITE_SUPABASE_URL');
const supabaseAnonKey = pick('SUPABASE_ANON_KEY', 'VITE_SUPABASE_ANON_KEY');

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn(
    '[set-env] Falta SUPABASE_URL o SUPABASE_ANON_KEY. Se genera environment con valores vacíos.',
  );
}

const makeEnv = (production) => `export const environment = {
  production: ${production},
  supabaseUrl: ${JSON.stringify(supabaseUrl)},
  supabaseAnonKey: ${JSON.stringify(supabaseAnonKey)},
};
`;

const outDir = resolve(root, 'src/environments');
mkdirSync(outDir, { recursive: true });
writeFileSync(resolve(outDir, 'environment.ts'), makeEnv(false), 'utf8');
writeFileSync(resolve(outDir, 'environment.prod.ts'), makeEnv(true), 'utf8');

console.log('[set-env] Archivos de entorno generados.');
