const fs = require('fs');
const readline = require('readline');

async function checkResp() {
  const fileStream = fs.createReadStream('C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e/.system_generated/logs/transcript_full.jsonl');
  const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity });

  for await (const line of rl) {
    try {
      const obj = JSON.parse(line);
      if ([28663, 28664, 28669, 28670, 28700, 28701].includes(obj.step_index)) {
        console.log(`Step ${obj.step_index}: status=${obj.status}, content=${(obj.content||'').slice(0, 100)}`);
      }
    } catch (e) {}
  }
}

checkResp();

