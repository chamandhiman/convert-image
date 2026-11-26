const fs = require('fs');
const readline = require('readline');

async function findSessionStart() {
  const fileStream = fs.createReadStream('C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e/.system_generated/logs/transcript_full.jsonl');
  const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity });

  let lastDate = null;
  const steps = [35000, 36000, 37000, 38000, 38500, 39000, 39200];
  for await (const line of rl) {
    try {
      const obj = JSON.parse(line);
      if (steps.includes(obj.step_index)) {
        console.log(`Step ${obj.step_index} date: ${obj.created_at}`);
      }
    } catch (e) { }
  }
}

findSessionStart();

