const fs = require('fs');
const readline = require('readline');

async function inspectStep4074() {
  const fileStream = fs.createReadStream('C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e/.system_generated/logs/transcript_full.jsonl');
  const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity });

  for await (const line of rl) {
    try {
      const obj = JSON.parse(line);
      if (obj.step_index === 4074 || obj.step_index === 4075) {
        console.log(`Step ${obj.step_index}:`, JSON.stringify(obj).slice(0, 500));
      }
    } catch (e) {}
  }
}

inspectStep4074();

