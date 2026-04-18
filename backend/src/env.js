import { config as loadEnv } from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const here = dirname(fileURLToPath(import.meta.url));

// Try, in order: process CWD, backend/.env, project-root/.env.
// dotenv won't override vars already set (e.g. by docker-compose), so this is safe in all environments.
loadEnv();
loadEnv({ path: join(here, '..', '.env') });
loadEnv({ path: join(here, '..', '..', '.env') });
