/**
 * Local PostgreSQL for development, no installation or admin rights needed.
 * Runs real Postgres binaries from node_modules (embedded-postgres) as a normal
 * user process, keeps data in .local/pgdata, and applies migrations on start.
 *
 * Usage (from repo root):  npm run db        (Ctrl+C to stop)
 * Connection: postgresql://pcs_user:pcs_password@localhost:5432/pcs_dev
 * Env: PCS_DB_PORT to use another port.
 */

import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EmbeddedPostgres = require(require.resolve('embedded-postgres', { paths: [path.join(ROOT, 'backend')] })).default;
const { migrate } = require(path.join(ROOT, 'backend', 'scripts', 'migrate.js'));

const PORT = parseInt(process.env.PCS_DB_PORT || '5432', 10);
const USER = 'pcs_user';
const PASSWORD = 'pcs_password';
const DATABASE = 'pcs_dev';
const DATA_DIR = path.join(ROOT, '.local', 'pgdata');
const DATABASE_URL = `postgresql://${USER}:${PASSWORD}@localhost:${PORT}/${DATABASE}`;

const pg = new EmbeddedPostgres({
  databaseDir: DATA_DIR,
  user: USER,
  password: PASSWORD,
  port: PORT,
  persistent: true,
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  onLog: () => {},
  onError: (message) => {
    const text = String(message);
    if (/FATAL|PANIC/.test(text)) console.error(text.trim());
  },
});

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  console.log('\nStopping PostgreSQL…');
  await pg.stop().catch(() => {});
  process.exit(0);
}

async function main() {
  const firstRun = !fs.existsSync(path.join(DATA_DIR, 'PG_VERSION'));
  if (firstRun) {
    console.log(`Creating database cluster in ${DATA_DIR} (first run only)…`);
    fs.mkdirSync(path.dirname(DATA_DIR), { recursive: true });
    await pg.initialise();
  }

  await pg.start();

  const client = pg.getPgClient();
  await client.connect();
  const { rowCount } = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [DATABASE]);
  await client.end();
  if (rowCount === 0) {
    await pg.createDatabase(DATABASE);
  }

  await migrate(DATABASE_URL);

  console.log('\n✅ PostgreSQL is running');
  console.log(`   DATABASE_URL=${DATABASE_URL}`);
  console.log('   Press Ctrl+C to stop.\n');

  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  setInterval(() => {}, 1 << 30); // keep the process alive
}

main().catch(async (error) => {
  console.error(`\n✗ ${error.message}`);
  if (/address already in use|could not bind|port/i.test(error.message)) {
    console.error(`  Port ${PORT} is busy. Try:  $env:PCS_DB_PORT="5433"; npm run db`);
  }
  await pg.stop().catch(() => {});
  process.exit(1);
});
