const fs = require('fs');
const readline = require('readline');

async function checkTargets() {
  const fileStream = fs.createReadStream('C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e/.system_generated/logs/transcript_full.jsonl');
  const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity });

  for await (const line of rl) {
    if (!line.includes('edit_file') || !line.includes('EditImagePage.jsx')) continue;
    try {
      const obj = JSON.parse(line);
      if (obj.step_index >= 28454 && obj.step_index < 28806) {
        const calls = obj.tool_calls || [];
        for (const call of calls) {
          if (call.name === 'edit_file') {
            if (call.args.Target.includes('exportCanvas') || call.args.Replacement.includes('exportCanvas')) {
              console.log(`Step ${obj.step_index} touched exportCanvas!`);
            }
          }
        }
      }
    } catch (e) {}
  }
}

checkTargets();

