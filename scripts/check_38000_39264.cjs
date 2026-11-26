const fs = require('fs');
const readline = require('readline');

async function checkSteps38000_39264() {
  const fileStream = fs.createReadStream('C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e/.system_generated/logs/transcript_full.jsonl');
  const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity });

  for await (const line of rl) {
    if (!line.includes('edit_file') || !line.includes('EditImagePage.jsx')) continue;
    try {
      const obj = JSON.parse(line);
      if (obj.step_index >= 38000 && obj.step_index < 39264) {
        console.log(`Step ${obj.step_index}`);
      }
    } catch (e) { }
  }
}

checkSteps38000_39264();

