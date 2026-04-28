const { Pool } = require("pg");
const { randomUUID } = require("crypto");

// ─── CONFIG ────────────────────────────────────────────────────────────────────
const pool = new Pool({
  host: "localhost",
  user: "postgres",
  database: "postgres",
  password: "postgres",
  port: 5432,
  max: 20,
});
//✅   9,50,00,000 / 20,00,00,000 ( 47.5%) | +58.22s | total 373m 31.9s | ~1,718 rows/s
const CONFIG = {
  TOTAL_USERS: 400_000_000,    // Scale to 1_000_000_000 for 1B
//   TODOS_PER_USER_AVG: 10,    // 10M todos for 1M users
TOTAL_TODOS:400_000_000,
  USER_BATCH_SIZE: 5_000,
  TODO_BATCH_SIZE: 5_000,
  PARALLEL_BATCHES: 4,
  CHECKPOINT_EVERY: 100_000,
};

// ─── HELPERS ──────────────────────────────────────────────────────────────────

function formatDuration(ms) {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(2)}s`;
  const m = Math.floor(ms / 60_000);
  const s = ((ms % 60_000) / 1000).toFixed(1);
  return `${m}m ${s}s`;
}

function formatNum(n) {
  return n.toLocaleString();
}

function elapsed(start) {
  const [s, ns] = process.hrtime(start);
  return s * 1000 + ns / 1e6;
}

/**
 * Run a query. On ANY error (FK violation, unique, etc.) silently return 0.
 */
async function runQuery(sql, params) {
  const client = await pool.connect();
  try {
    const res = await client.query(sql, params);
    return Number(res.rowCount) || 0;
  } catch (_err) {
    return 0; // catch and do nothing
  } finally {
    client.release();
  }
}

// ─── USERS ────────────────────────────────────────────────────────────────────

function buildUserBatch(offset, count) {
  const values = [];
  const params = [];
  let p = 1;

  for (let i = 0; i < count; i++) {
    values.push(`($${p++}, $${p++})`);
    params.push(`User ${offset + i}`, `user_${randomUUID()}@example.com`);
  }

  return {
    sql: `INSERT INTO users (name, email) VALUES ${values.join(", ")} ON CONFLICT (email) DO NOTHING`,
    params,
  };
}

async function seedUsers() {
  const TOTAL = CONFIG.TOTAL_USERS;
  const BATCH = CONFIG.USER_BATCH_SIZE;
  const PARALLEL = CONFIG.PARALLEL_BATCHES;
  const CHECK = CONFIG.CHECKPOINT_EVERY;

  console.log(`\n👤 Seeding ${formatNum(TOTAL)} users`);
  console.log(`   batch=${formatNum(BATCH)}  parallel=${PARALLEL}  checkpoint=every ${formatNum(CHECK)}\n`);

  const globalStart = process.hrtime();
  let checkpointStart = process.hrtime();
  let totalInserted = 0;
  let lastCheckpoint = 0;

  for (let offset = 0; offset < TOTAL; offset += PARALLEL * BATCH) {
    const promises = [];

    for (let w = 0; w < PARALLEL; w++) {
      const batchOffset = offset + w * BATCH;
      if (batchOffset >= TOTAL) break;
      const count = Math.min(BATCH, TOTAL - batchOffset);
      const { sql, params } = buildUserBatch(batchOffset, count);
      promises.push(runQuery(sql, params));
    }

    const results = await Promise.all(promises);
    totalInserted += results.reduce((a, b) => a + (Number(b) || 0), 0);

    const currentRow = Math.min(offset + PARALLEL * BATCH, TOTAL);
    if (currentRow - lastCheckpoint >= CHECK || currentRow === TOTAL) {
      const sinceCheckpoint = elapsed(checkpointStart);
      const sinceStart = elapsed(globalStart);
      const pct = ((currentRow / TOTAL) * 100).toFixed(1);
      const rate = Math.round((CHECK / sinceCheckpoint) * 1000);
      console.log(
        `  ✅ ${formatNum(currentRow).padStart(13)} / ${formatNum(TOTAL)} ` +
          `(${pct.padStart(5)}%) | +${formatDuration(sinceCheckpoint)} | ` +
          `total ${formatDuration(sinceStart)} | ~${formatNum(rate)} rows/s`
      );
      lastCheckpoint = currentRow;
      checkpointStart = process.hrtime();
    }
  }

  const totalMs = elapsed(globalStart);
  console.log(`\n  🏁 Users done — ${formatNum(totalInserted)} inserted in ${formatDuration(totalMs)}`);
  return totalMs;
}

// ─── TODOS ────────────────────────────────────────────────────────────────────

function buildTodoBatch(todoOffset, count, minId, maxId) {
  const values = [];
  const params = [];
  const STATUSES = ['pending', 'in_progress', 'completed'];
  let p = 1;

  for (let i = 0; i < count; i++) {
    // Random pick in [minId, maxId]. Gaps in the SERIAL range may cause FK
    // errors — runQuery catches them and moves on, no special handling needed.
    const userId = Math.floor(Math.random() * (maxId - minId + 1)) + minId;

    // due_date: random day between 30 days ago and 60 days from now
    const daysOffset = Math.floor(Math.random() * 91) - 30;
    const dueDate = new Date(Date.now() + daysOffset * 86_400_000);

    const status = STATUSES[Math.floor(Math.random() * STATUSES.length)];

    values.push(`($${p++}, $${p++}, $${p++}, $${p++})`);
    params.push(`Todo ${todoOffset + i}`, userId, dueDate, status);
  }

  return {
    sql: `INSERT INTO todos (title, user_id, due_date, status) VALUES ${values.join(", ")} ON CONFLICT DO NOTHING`,
    params,
  };
}

async function seedTodos() {
  const TOTAL_TODOS = CONFIG.TOTAL_TODOS;
  const BATCH = CONFIG.TODO_BATCH_SIZE;
  const PARALLEL = CONFIG.PARALLEL_BATCHES;
  const CHECK = CONFIG.CHECKPOINT_EVERY;

  // MIN/MAX uses the primary key index — instant, no table scan
  const client = await pool.connect();
  const { rows } = await client.query("SELECT MIN(id) AS min_id, MAX(id) AS max_id FROM users");
  client.release();

  const minId = parseInt(rows[0].min_id, 10);
  const maxId = parseInt(rows[0].max_id, 10);

  if (!minId || !maxId) {
    throw new Error("No users found in DB — run seedUsers first or check for failed inserts.");
  }

  console.log(`\n📝 Seeding ${formatNum(TOTAL_TODOS)} todos  (user id range ${formatNum(minId)}–${formatNum(maxId)})`);
  console.log(`   batch=${formatNum(BATCH)}  parallel=${PARALLEL}  checkpoint=every ${formatNum(CHECK)}\n`);

  const globalStart = process.hrtime();
  let checkpointStart = process.hrtime();
  let totalInserted = 0;
  let lastCheckpoint = 0;

  for (let offset = 0; offset < TOTAL_TODOS; offset += PARALLEL * BATCH) {
    const promises = [];

    for (let w = 0; w < PARALLEL; w++) {
      const batchOffset = offset + w * BATCH;
      if (batchOffset >= TOTAL_TODOS) break;
      const count = Math.min(BATCH, TOTAL_TODOS - batchOffset);
      const { sql, params } = buildTodoBatch(batchOffset, count, minId, maxId);
      promises.push(runQuery(sql, params));
    }

    const results = await Promise.all(promises);
    totalInserted += results.reduce((a, b) => a + (Number(b) || 0), 0);

    const currentRow = Math.min(offset + PARALLEL * BATCH, TOTAL_TODOS);
    if (currentRow - lastCheckpoint >= CHECK || currentRow === TOTAL_TODOS) {
      const sinceCheckpoint = elapsed(checkpointStart);
      const sinceStart = elapsed(globalStart);
      const pct = ((currentRow / TOTAL_TODOS) * 100).toFixed(1);
      const rate = Math.round((CHECK / sinceCheckpoint) * 1000);
      console.log(
        `  ✅ ${formatNum(currentRow).padStart(13)} / ${formatNum(TOTAL_TODOS)} ` +
          `(${pct.padStart(5)}%) | +${formatDuration(sinceCheckpoint)} | ` +
          `total ${formatDuration(sinceStart)} | ~${formatNum(rate)} rows/s`
      );
      lastCheckpoint = currentRow;
      checkpointStart = process.hrtime();
    }
  }

  const totalMs = elapsed(globalStart);
  console.log(`\n  🏁 Todos done — ${formatNum(totalInserted)} inserted in ${formatDuration(totalMs)}`);
  return totalMs;
}

// ─── MAIN ─────────────────────────────────────────────────────────────────────

async function main() {
  console.log("═══════════════════════════════════════════════════════════");
  console.log("  🌱  DB Seeder");
  console.log(`      ${formatNum(CONFIG.TOTAL_USERS)} users  ·  ${formatNum(CONFIG.TOTAL_TODOS)} todos`);
  console.log("═══════════════════════════════════════════════════════════");

  const overallStart = process.hrtime();

  try {
    const RUN_USERS = true;   // set false to skip user seeding
    const RUN_TODOS = false;   // set false to skip todo seeding

    const userMs = RUN_USERS ? await seedUsers() : null;
    const todoMs = RUN_TODOS ? await seedTodos() : null;

    const overallMs = elapsed(overallStart);
    console.log("\n═══════════════════════════════════════════════════════════");
    console.log("  📊  Summary");
    if (userMs !== null) console.log(`      Users : ${formatDuration(userMs)}`);
    if (todoMs !== null) console.log(`      Todos : ${formatDuration(todoMs)}`);
    console.log(`      Total : ${formatDuration(overallMs)}`);
    console.log("═══════════════════════════════════════════════════════════\n");
  } catch (err) {
    console.error("❌ Fatal error:", err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

main();