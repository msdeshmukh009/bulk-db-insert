const { Pool } = require("pg");

const pool = new Pool({
  host: "localhost",
  user: "postgres",
  database: "postgres",
  password: "postgres",
  port: 5432,
});

function generateShortCode(length = 8) {
  const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  return Array.from({ length }, () =>
    chars.charAt(Math.floor(Math.random() * chars.length))
  ).join("");
}

async function seedData() {
  const TOTAL = 10_000_000;
  const BATCH_SIZE = 5000;

  console.time("⏱ Total Time");

  const client = await pool.connect();

  try {
    for (let i = 0; i < TOTAL; i += BATCH_SIZE) {
      const values = [];

      for (let j = i; j < i + BATCH_SIZE && j < TOTAL; j++) {
        const url = `https://example.com/page/${j}`;
        const code = generateShortCode();
        values.push(`('${url}', '${code}')`);
      }

      const query = `
        INSERT INTO url_shortener (original_url, short_code)
        VALUES ${values.join(", ")}
      `;

      await client.query(query);

      console.log(`Inserted ${Math.min(i + BATCH_SIZE, TOTAL)} / ${TOTAL}`);
    }

    console.log("✅ Done!");
  } catch (err) {
    console.error("❌ Error:", err.message);
  } finally {
    client.release();
    await pool.end();
    console.timeEnd("⏱ Total Time");
  }
}

seedData();