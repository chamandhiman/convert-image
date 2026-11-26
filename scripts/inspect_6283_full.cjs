const fs = require('fs');
const readline = require('readline');

async function inspectStep6283Full() {
  const fileStream = fs.createReadStream('C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e/.system_generated/logs/transcript_full.jsonl');
  const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity });

  for await (const line of rl) {
    try {
      const obj = JSON.parse(line);
      if (obj.step_index === 6283) {
        console.log(JSON.stringify(obj, null, 2));
      }
    } catch (e) {}
  }
}

inspectStep6283Full();

