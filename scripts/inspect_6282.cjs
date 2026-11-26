const fs = require('fs');
const readline = require('readline');

async function inspectStep6282() {
  const fileStream = fs.createReadStream('C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e/.system_generated/logs/transcript_full.jsonl');
  const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity });

  for await (const line of rl) {
    try {
      const obj = JSON.parse(line);
      if (obj.step_index >= 6280 && obj.step_index <= 6285) {
        console.log(`Step ${obj.step_index}: status=${obj.status}, type=${obj.type}, error=${obj.error}`);
        if (obj.content) console.log('Content preview:', obj.content.slice(0, 150));
      }
    } catch (e) {}
  }
}

inspectStep6282();

