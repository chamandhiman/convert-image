const fs = require('fs');
const readline = require('readline');

async function checkReadsAfter37000() {
  const fileStream = fs.createReadStream('C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e/.system_generated/logs/transcript_full.jsonl');
  const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity });

  for await (const line of rl) {
    if (!line.includes('Showing lines') || !line.includes('EditImagePage.jsx')) continue;
    try {
      const obj = JSON.parse(line);
      if (obj.step_index >= 37000) {
        const firstLine = (obj.content || '').split('\n').find(l => l.includes('Showing lines'));
        console.log(`Step ${obj.step_index}: ${firstLine}`);
      }
    } catch (e) {}
  }
}

checkReadsAfter37000();

