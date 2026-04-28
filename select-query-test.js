const { Pool } = require("pg");
const fs = require("fs");
const { performance } = require("perf_hooks");

const pool = new Pool({
  host: "localhost",
  user: "postgres",
  database: "postgres",
  password: "postgres",
  port: 5432,
  max: 10,
});

const QUERY = `
  SELECT * FROM url_shortener
  WHERE short_code = ANY($1::text[])
`;

const VALUES = ['wjdbKflX', 'qzURAAT5', 'n8Rn0Ypf'];

const TOTAL = 1_000_000_000; // 1B
const LOG_INTERVAL = 10_000;

const logFile = "benchmark.log";

function log(message) {
  const time = new Date().toISOString();
  const line = `[${time}] ${message}\n`;

  console.log(line.trim());
  fs.appendFileSync(logFile, line);
}

async function run() {
  const client = await pool.connect();

  let totalStart = performance.now();
  let intervalStart = performance.now();

  let lastIteration = 0;
  let totalLatency = 0;

  try {
    log("🚀 Starting benchmark for 1B operations...");

    for (let i = 0; i < TOTAL; i++) {
      const start = performance.now();

      await client.query(QUERY, [VALUES]);

      const latency = performance.now() - start;
      totalLatency += latency;

      // periodic logging
      if (i % LOG_INTERVAL === 0 && i !== 0) {
        const now = performance.now();

        const intervalTime = (now - intervalStart) / 1000;
        const totalTime = (now - totalStart) / 1000;

        const qps = (LOG_INTERVAL / intervalTime).toFixed(2);
        const avgLatency = (totalLatency / i).toFixed(2);

        const progress = ((i / TOTAL) * 100).toFixed(4);
        log(
          `Progress: ${i}/${TOTAL} (${progress}%) | ` +
          `QPS: ${qps} | Avg Latency: ${avgLatency} ms | ` +
          `Elapsed: ${totalTime.toFixed(2)}s`
        );

        intervalStart = now;
        lastIteration = i;
      }
    }

    log("✅ Completed all queries");
  } catch (err) {
    log(`❌ Error at iteration ${lastIteration}: ${err.message}`);
  } finally {
    const totalEnd = performance.now();
    const totalTime = ((totalEnd - totalStart) / 1000).toFixed(2);

    log(`🧾 Final Stats:`);
    log(`Total Time: ${totalTime}s`);
    log(`Last सफल iteration: ${lastIteration}`);

    client.release();
    await pool.end();
  }
}

run();