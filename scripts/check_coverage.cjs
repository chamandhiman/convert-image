const fs = require('fs');
const readline = require('readline');

async function checkLineCoverage() {
  const fileStream = fs.createReadStream('C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e/.system_generated/logs/transcript_full.jsonl');
  const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity });

  const ranges = [];
  for await (const line of rl) {
    if (!line.includes('read_file') || !line.includes('EditImagePage.jsx')) continue;
    try {
      const obj = JSON.parse(line);
      if (obj.step_index >= 38000 && obj.step_index <= 40050) {
        const args = obj.tool_calls?.[0]?.args;
        if (args && args.StartLine && args.EndLine) {
          ranges.push({ start: args.StartLine, end: args.EndLine, step: obj.step_index });
        }
      }
    } catch (e) {}
  }

  ranges.sort((a, b) => a.start - b.start);
  console.log('Total ranges:', ranges.length);
  for (const r of ranges) {
    console.log(`Lines ${r.start}-${r.end} at step ${r.step}`);
  }
}

checkLineCoverage();

