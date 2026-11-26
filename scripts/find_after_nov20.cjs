const fs = require('fs');
const readline = require('readline');

async function findFirstAfterNov20() {
  const fileStream = fs.createReadStream('C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e/.system_generated/logs/transcript_full.jsonl');
  const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity });

  for await (const line of rl) {
    try {
      const obj = JSON.parse(line);
      if (obj.created_at && obj.created_at >= '2026-11-21T00:00:00Z') {
        console.log(`First step after Nov 20: ${obj.step_index} at ${obj.created_at}`);
        break;
      }
    } catch (e) {}
  }
}

findFirstAfterNov20();

