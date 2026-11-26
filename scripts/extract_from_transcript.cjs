const fs = require('fs');
const readline = require('readline');

async function findLatestFile() {
  const fileStream = fs.createReadStream('C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e/.system_generated/logs/transcript_full.jsonl');
  const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity });
  let latestContent = null;
  let latestIdx = -1;
  let lineNum = 0;

  for await (const line of rl) {
    lineNum++;
    if (line.includes('write_file') && line.includes('EditImagePage.jsx')) {
      try {
        const obj = JSON.parse(line);
        const calls = obj.tool_calls || [];
        for (const call of calls) {
          if (call.name === 'write_file' && call.args?.Path?.includes('EditImagePage.jsx')) {
            console.log('Found write_file at line', lineNum, 'step', obj.step_index);
            latestContent = call.args.Content;
            latestIdx = obj.step_index;
          }
        }
      } catch (e) {}
    }
  }

  if (latestContent) {
    console.log('Writing latest content from step', latestIdx, 'length:', latestContent.length);
    fs.writeFileSync('src/pages/EditImagePage/EditImagePage.jsx', latestContent);
    console.log('Restored successfully!');
  } else {
    console.log('No write_file found in transcript_full.jsonl');
  }
}

findLatestFile();

