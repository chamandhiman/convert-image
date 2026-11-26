const fs = require('fs');
const readline = require('readline');

async function findLatestRead() {
  const fileStream = fs.createReadStream('C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e/.system_generated/logs/transcript_full.jsonl');
  const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity });

  let latestRead = null;
  let latestIdx = -1;

  for await (const line of rl) {
    if (!line.includes('Showing lines') || !line.includes('EditImagePage.jsx')) continue;
    try {
      const obj = JSON.parse(line);
      const content = obj.content || '';
      if (content.includes('Showing lines 1-') && content.includes('EditImagePage.jsx')) {
        console.log('Found full read_file at step', obj.step_index);
        latestRead = content;
        latestIdx = obj.step_index;
      }
    } catch (e) {}
  }

  console.log('Latest step reading from line 1:', latestIdx);
}

findLatestRead();

