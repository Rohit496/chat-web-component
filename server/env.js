import fs from 'node:fs';
import path from 'node:path';

/**
 * Loads .env into process.env, without a dependency.
 *
 * A real environment variable always wins — this only fills in what is missing,
 * so `ANTHROPIC_API_KEY=… npm run dev` still overrides the file. Values are
 * never logged; callers should report presence, not content.
 */
export function loadEnv(root) {
  const file = path.join(root, '.env');
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch {
    return; // No .env is the normal case.
  }

  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const eq = trimmed.indexOf('=');
    if (eq < 1) continue;

    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();

    // Strip one matching pair of surrounding quotes, if present.
    if (value.length > 1 && ((value[0] === '"' && value.at(-1) === '"') || (value[0] === "'" && value.at(-1) === "'"))) {
      value = value.slice(1, -1);
    }

    if (value && process.env[key] === undefined) process.env[key] = value;
  }
}
