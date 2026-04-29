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

const TOTAL = 500_000_000;
const BATCH_SIZE = 10000;

function getRandomIntInclusive(min, max) {
  min = Math.ceil(min);
  max = Math.floor(max);
  return Math.floor(Math.random() * (max - min + 1) + min);
}


function generateFeet() {
  return getRandomIntInclusive(5, 6); 
}

function generateInches(){
    return getRandomIntInclusive(1, 12);
}

function generateName() {
  return randomUUID().replace(/-/g, "").slice(0, 10);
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
        const feet = generateFeet();
        const inches = generateInches();
        const name = generateName();

        values.push(`($${paramIndex++}, $${paramIndex++}, $${paramIndex++})`);
        params.push(name, feet, inches);
      }

      const query = `
        INSERT INTO measurements (name, feet, inches)
        VALUES ${values.join(", ")}
      `;

      await client.query(query, params);

      if ((i / BATCH_SIZE) % 10 === 0) {
        console.log(`Inserted ~${i + BATCH_SIZE} / ${TOTAL} ~ (${((i + BATCH_SIZE)/TOTAL)*100}%)`);
      }
    }

    console.log("✅ Done inserting 1M rows");
  } catch (err) {
    console.error("❌ Error:", err.message);
  } finally {
    client.release();
    await pool.end();
    console.timeEnd("⏱ Total Time");
  }
}

seedData();