const { Pool } = require("pg");
const { randomUUID } = require("crypto");

const pool = new Pool({
  host: "localhost",
  user: "postgres",
  database: "postgres",
  password: "postgres",
  port: 5432,
  max: 20,
});

const TOTAL = 37_000_000;
const BATCH_SIZE = 10000;

// Generate short code from UUID
function generateShortCode() {
  return randomUUID().replace(/-/g, "").slice(0, 10); // 10 chars
}

async function seedData() {
  console.time("⏱ Total Time");

  const client = await pool.connect();

  try {
    for (let i = 0; i < TOTAL; i += BATCH_SIZE) {
      const values = [];
      const params = [];

      let paramIndex = 1;

      for (let j = 0; j < BATCH_SIZE && i + j < TOTAL; j++) {
        const url = `https://example.com/page/${i + j}`;
        const code = generateShortCode();

        values.push(`($${paramIndex++}, $${paramIndex++})`);
        params.push(url, code);
      }

      const query = `
        INSERT INTO url_shortener (original_url, short_code)
        VALUES ${values.join(", ")}
        ON CONFLICT (short_code) DO NOTHING
      `;

      await client.query(query, params);

      if ((i / BATCH_SIZE) % 10 === 0) {
        console.log(`Inserted ~${i + BATCH_SIZE} / ${TOTAL} ~ (${((i + BATCH_SIZE)/TOTAL)*100}%)`);
      }
    }

    console.log("✅ Done inserting 100M rows");
  } catch (err) {
    console.error("❌ Error:", err.message);
  } finally {
    client.release();
    await pool.end();
    console.timeEnd("⏱ Total Time");
  }
}

seedData();