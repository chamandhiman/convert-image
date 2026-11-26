const fs = require('fs');
const readline = require('readline');

async function inspectRecentEdits() {
  const fileStream = fs.createReadStream('C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e/.system_generated/logs/transcript_full.jsonl');
  const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity });

  for await (const line of rl) {
    if (!line.includes('edit_file') || !line.includes('EditImagePage.jsx')) continue;
    try {
      const obj = JSON.parse(line);
      if (obj.step_index >= 39600 && obj.step_index < 40270) {
        const calls = obj.tool_calls || [];
        for (const call of calls) {
          if (call.name === 'edit_file' && call.args?.Path?.includes('EditImagePage.jsx')) {
            console.log(`Step ${obj.step_index}: target len ${call.args.Target?.length}, rep len ${call.args.Replacement?.length}`);
          }
        }
      }
    } catch (e) {}
  }
}

inspectRecentEdits();

