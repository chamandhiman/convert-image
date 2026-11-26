const fs = require('fs');
const readline = require('readline');

async function checkBetween() {
  const fileStream = fs.createReadStream('C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e/.system_generated/logs/transcript_full.jsonl');
  const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity });

  for await (const line of rl) {
    if (!line.includes('EditImagePage.jsx')) continue;
    try {
      const obj = JSON.parse(line);
      if (obj.step_index >= 4400 && obj.step_index <= 6282) {
        console.log(`Step ${obj.step_index}: source=${obj.source}, type=${obj.type}, tool=${obj.tool_calls?.[0]?.name}`);
      }
    } catch (e) {}
  }
}

checkBetween();

