const { Pool } = require("pg");
const fs = require("fs");
const { performance } = require("perf_hooks");

const CONCURRENCY = 100;              // 🔥 tune this (20–100)
const TOTAL = 1_000_000_000;        // 1B
const LOG_INTERVAL = 10_000;

const pool = new Pool({
  host: "localhost",
  user: "postgres",
  database: "postgres",
  password: "postgres",
  port: 5432,
  max: CONCURRENCY,                 // match concurrency
});

const QUERY = `
  SELECT original_url FROM url_shortener
  WHERE short_code = ANY($1::text[])
`;

const VALUES = ['wjdbKflX', 'qzURAAT5', 'n8Rn0Ypf'];

const logFile = "benchmark.log";

// async logging (non-blocking)
function log(message) {
  const time = new Date().toISOString();
  const line = `[${time}] ${message}\n`;

  console.log(line.trim());
  fs.appendFile(logFile, line, () => {});
}

// shared state
let completed = 0;
let totalLatency = 0;
let startTime = performance.now();
let lastLogTime = performance.now();

async function worker(id) {
  while (true) {
    let current;

    // atomic-ish increment
    current = completed++;
    if (current >= TOTAL) break;

    const start = performance.now();

    try {
      await pool.query(QUERY, [VALUES]);
    } catch (err) {
      log(`Worker ${id} error: ${err.message}`);
      continue;
    }

    const latency = performance.now() - start;
    totalLatency += latency;

    // logging (only one worker effectively logs)
    if (current % LOG_INTERVAL === 0 && current !== 0) {
      const now = performance.now();

      const intervalTime = (now - lastLogTime) / 1000;
      const totalTime = (now - startTime) / 1000;

      const qps = (LOG_INTERVAL / intervalTime).toFixed(2);
      const avgLatency = (totalLatency / current).toFixed(2);
      const progress = ((current / TOTAL) * 100).toFixed(4);

      log(
        `Id: ${id} \n`+
        `Progress: ${current}/${TOTAL} (${progress}%) | \n` +
        `QPS: ${qps} | Avg Latency: ${avgLatency} ms | \n` +
        `Elapsed: ${totalTime.toFixed(2)}s`
      );

      lastLogTime = now;
    }
  }
}

async function run() {
  log(`🚀 Starting benchmark with concurrency=${CONCURRENCY}`);

  try {
    await Promise.all(
      Array.from({ length: CONCURRENCY }, (_, i) => worker(i))
    );

    log("✅ Completed all queries");
  } catch (err) {
    log(`❌ Fatal error: ${err.message}`);
  } finally {
    const totalTime = ((performance.now() - startTime) / 1000).toFixed(2);

    log(`🧾 Final Stats:`);
    log(`Total Time: ${totalTime}s`);
    log(`Total Completed: ${completed}`);

    await pool.end();
  }
}

run();