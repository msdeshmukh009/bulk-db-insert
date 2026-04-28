const { Pool } = require("pg");

const pool = new Pool({
  host: "localhost",
  user: "postgres",
  database: "postgres",
  password: "postgres",
  port: 5432,
  max: 20,
});

const QUERIES = [
  {
    name: "Q3 — update single todo status",
    sql: `UPDATE todos SET status = 'completed'::todo_status WHERE id = 31441`,
  },
  {
    name: "Q4 — fetch todos by user_id",
    sql: `SELECT * FROM todos WHERE user_id = 190`,
  },
  {
    name: "Q6 — overdue pending/in-progress todos",
    sql: `
      SELECT * FROM todos
      WHERE due_date < NOW()
        AND (status = 'pending' OR status = 'in_progress')
      ORDER BY due_date ASC
    `,
  },
  {
    name: "Q7 — todo count per user",
    sql: `SELECT user_id, COUNT(*) AS total_todos FROM todos GROUP BY user_id`,
  },
  {
    name: "Q9 — delete user by id",
    sql: `DELETE FROM users WHERE id = 3`,
    // DELETE can't use EXPLAIN ANALYZE safely — run it directly
    direct: true,
  },
  {
    name: "Q10 — latest todo per user",
    sql: `
      SELECT DISTINCT ON (t.user_id)
        t.id AS todo_id, t.title, t.created_at,
        u.id AS user_id, u.name AS user_name
      FROM todos t
      JOIN users u ON t.user_id = u.id
      ORDER BY t.user_id, t.created_at DESC
    `,
  },
  {
    name: "Q11 — completed vs pending counts per user",
    sql: `
      SELECT
        u.id, u.name AS username, u.email,
        SUM(CASE WHEN t.status = 'completed' THEN 1 ELSE 0 END) AS complete_task,
        SUM(CASE WHEN t.status = 'pending' OR t.status = 'in_progress' THEN 1 ELSE 0 END) AS uncomplete_task
      FROM users u
      JOIN todos t ON t.user_id = u.id
      GROUP BY u.id, u.name, u.email
    `,
  },
];

// ─── HELPERS ──────────────────────────────────────────────────────────────────

function formatDuration(ms) {
  const h   = Math.floor(ms / 3_600_000);
  const m   = Math.floor((ms % 3_600_000) / 60_000);
  const s   = Math.floor((ms % 60_000) / 1000);
  const mss = Math.floor(ms % 1000);
  return `${h}:${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")}.${String(mss).padStart(3,"0")}`;
}

// ─── RUNNER ───────────────────────────────────────────────────────────────────

/**
 * For SELECT/UPDATE queries: wrap in EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
 * inside a transaction that we ROLLBACK — so no data is mutated, but Postgres
 * executes the full query and reports real timing.
 *
 * For DELETE (direct: true): run it directly and measure wall-clock time.
 */
async function runQuery({ name, sql, direct }) {
  const client = await pool.connect();
  try {
    if (direct) {
      // Run directly, measure wall clock
      const start = process.hrtime();
      const res = await client.query(sql);
      const [s, ns] = process.hrtime(start);
      return {
        pgMs: null,
        wallMs: s * 1000 + ns / 1e6,
        rows: res.rowCount ?? 0,
        plan: null,
        error: null,
      };
    }

    // Wrap in a transaction so mutations (UPDATE etc) are rolled back
    await client.query("BEGIN");
    const explainSql = `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${sql.trim()}`;
    const res = await client.query(explainSql);
    await client.query("ROLLBACK");

    const plan = res.rows[0]["QUERY PLAN"][0];
    const pgMs = plan["Execution Time"]; // ms, reported by Postgres planner
    const rows = plan.Plan?.["Actual Rows"] ?? 0;

    return { pgMs, wallMs: null, rows, plan, error: null };
  } catch (err) {
    try { await client.query("ROLLBACK"); } catch (_) {}
    return { pgMs: null, wallMs: null, rows: 0, plan: null, error: err.message };
  } finally {
    client.release();
  }
}

// ─── MAIN ─────────────────────────────────────────────────────────────────────

async function benchmark() {
  const overallStart = process.hrtime();

  console.log("\n" + "═".repeat(70));
  console.log("  Query Benchmark  (EXPLAIN ANALYZE — Postgres-measured time)");
  console.log("═".repeat(70) + "\n");

  const results = [];

  for (const query of QUERIES) {
    // Print query name immediately so output appears as each query runs
    process.stdout.write(`  Running ${query.name} ...\n`);

    const res = await runQuery(query);
    res.name = query.name;
    results.push(res);

    if (res.error) {
      console.log(`  ❌ ERROR: ${res.error}\n`);
    } else {
      const time = res.pgMs !== null
        ? `Postgres: ${formatDuration(res.pgMs)}`
        : `Wall clock: ${formatDuration(res.wallMs)}`;
      console.log(`  ✅ ${time}   rows affected/returned: ${res.rows}\n`);
    }
  }

  // ── Summary table ──────────────────────────────────────────────────────────
  const COL = 40;
  console.log("─".repeat(70));
  console.log(`  ${"Query".padEnd(COL)}  ${"PG time".padStart(12)}  ${"Rows".padStart(8)}`);
  console.log("─".repeat(70));

  let slowest = { ms: -1, name: "" };

  for (const { name, pgMs, wallMs, rows, error } of results) {
    const ms = pgMs ?? wallMs ?? 0;
    const timeStr = error ? "ERROR" : formatDuration(ms);
    const label = pgMs !== null ? timeStr : `~${timeStr}`;
    console.log(`  ${name.padEnd(COL)}  ${label.padStart(12)}  ${String(rows).padStart(8)} rows`);
    if (!error && ms > slowest.ms) slowest = { ms, name };
  }

  const [s, ns] = process.hrtime(overallStart);
  const totalMs = s * 1000 + ns / 1e6;

  console.log("─".repeat(70));
  console.log(`  ${"Total wall time (incl. network)".padEnd(COL)}  ${formatDuration(totalMs).padStart(12)}`);
  if (slowest.name) console.log(`  Slowest: ${slowest.name} (${formatDuration(slowest.ms)})`);
  console.log("═".repeat(70) + "\n");
}

benchmark()
  .catch((err) => console.error("Fatal:", err.message))
  .finally(() => pool.end());