const { Pool } = require("pg");

const pool = new Pool({
  host: "localhost",
  user: "postgres",
  database: "postgres",
  password: "postgres",
  port: 5432,
  max: 20,
});

const CONFIG = {
  USER_ID: 190,
  TOTAL_TODOS: 15_000,
  BATCH_SIZE: 5_000,
  PARALLEL_BATCHES: 4,
};

const STATUSES = ["pending", "in_progress", "completed"];

function formatDuration(ms) {
  const h   = Math.floor(ms / 3_600_000);
  const m   = Math.floor((ms % 3_600_000) / 60_000);
  const s   = Math.floor((ms % 60_000) / 1000);
  const mss = Math.floor(ms % 1000);
  return `${h}:${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")}.${String(mss).padStart(3,"0")}`;
}

function buildBatch(offset, count) {
  const values = [];
  const params = [];
  let p = 1;

  for (let i = 0; i < count; i++) {
    const title  = `Todo ${offset + i} (user ${CONFIG.USER_ID})`;
    const status = STATUSES[Math.floor(Math.random() * STATUSES.length)];
    const daysOffset = Math.floor(Math.random() * 91) - 30;
    const dueDate = new Date(Date.now() + daysOffset * 86_400_000);

    values.push(`($${p++}, $${p++}, $${p++}, $${p++})`);
    params.push(title, CONFIG.USER_ID, dueDate, status);
  }

  return {
    sql: `INSERT INTO todos (title, user_id, due_date, status) VALUES ${values.join(", ")}`,
    params,
  };
}

async function run() {
  const { USER_ID, TOTAL_TODOS, BATCH_SIZE, PARALLEL_BATCHES } = CONFIG;

  console.log("═".repeat(54));
  console.log(`  Seeding ${TOTAL_TODOS.toLocaleString()} todos for user_id = ${USER_ID}`);
  console.log("═".repeat(54));

  // Verify user exists before inserting
  const client = await pool.connect();
  const { rows } = await client.query("SELECT id, name FROM users WHERE id = $1", [USER_ID]);
  client.release();

  if (rows.length === 0) {
    console.error(`❌ user_id ${USER_ID} does not exist in users table`);
    process.exit(1);
  }
  console.log(`  User found: ${rows[0].name} (id=${rows[0].id})\n`);

  const start = process.hrtime();
  let totalInserted = 0;

  for (let offset = 0; offset < TOTAL_TODOS; offset += PARALLEL_BATCHES * BATCH_SIZE) {
    const promises = [];

    for (let w = 0; w < PARALLEL_BATCHES; w++) {
      const batchOffset = offset + w * BATCH_SIZE;
      if (batchOffset >= TOTAL_TODOS) break;

      const count = Math.min(BATCH_SIZE, TOTAL_TODOS - batchOffset);
      const { sql, params } = buildBatch(batchOffset, count);

      const c = await pool.connect();
      promises.push(
        c.query(sql, params)
          .then(r => { c.release(); return Number(r.rowCount) || 0; })
          .catch(() => { c.release(); return 0; })
      );
    }

    const results = await Promise.all(promises);
    totalInserted += results.reduce((a, b) => a + b, 0);
  }

  const [s, ns] = process.hrtime(start);
  const ms = s * 1000 + ns / 1e6;

  console.log(`  ✅ Inserted ${totalInserted.toLocaleString()} todos`);
  console.log(`  ⏱  Time: ${formatDuration(ms)}`);
  console.log("═".repeat(54));

  // Confirm total todos for this user
  const c2 = await pool.connect();
  const count = await c2.query("SELECT COUNT(*) AS total FROM todos WHERE user_id = $1", [USER_ID]);
  c2.release();
  console.log(`  Total todos for user ${USER_ID}: ${parseInt(count.rows[0].total).toLocaleString()}`);
  console.log("═".repeat(54) + "\n");
}

run()
  .catch(err => console.error("❌ Fatal:", err.message))
  .finally(() => pool.end());