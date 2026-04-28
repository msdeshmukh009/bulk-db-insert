const fs = require("fs");
const path = require("path");

const LOG_FILE = path.join(__dirname, "benchmark.log");
const INTERVAL = 50000; // check every 50 sec

function getLastLine(data) {
  const lines = data.trim().split("\n");
  return lines[lines.length - 1] || "";
}

function trimLogFile() {
  try {
    if (!fs.existsSync(LOG_FILE)) return;

    const data = fs.readFileSync(LOG_FILE, "utf8");

    if (!data) return;

    const lastLine = getLastLine(data);

    // overwrite file with only last line
    fs.writeFileSync(LOG_FILE, lastLine + "\n");

    console.log(`[${new Date().toISOString()}] Trimmed log file`);
  } catch (err) {
    console.error("Error trimming log:", err.message);
  }
}

// run continuously
setInterval(trimLogFile, INTERVAL);

console.log("🧹 Log monitor started...");