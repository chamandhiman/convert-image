const fs = require('fs');
const readline = require('readline');

async function debugReplayFrom3710() {
  const fileStream = fs.createReadStream('C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e/.system_generated/logs/transcript_full.jsonl');
  const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity });

  let content = null;
  let edits = [];

  for await (const line of rl) {
    if (!line.includes('EditImagePage.jsx')) continue;
    try {
      const obj = JSON.parse(line);
      const calls = obj.tool_calls || [];
      for (const call of calls) {
        if (call.name === 'write_file' && call.args?.Path?.includes('EditImagePage.jsx') && obj.step_index === 3710) {
          content = call.args.Content;
        } else if (call.name === 'edit_file' && call.args?.Path?.includes('EditImagePage.jsx') && obj.step_index > 3710) {
          edits.push({ step: obj.step_index, target: call.args.Target, rep: call.args.Replacement });
        }
      }
    } catch (e) { }
  }

  console.log('Edits after 3710:', edits.length);
  for (let i = 0; i < edits.length; i++) {
    const e = edits[i];
    if (content.includes(e.target)) {
      content = content.replace(e.target, e.rep);
    } else {
      console.log(`First failure at index ${i}, step ${e.step}`);
      console.log('Target was:\n', e.target.slice(0, 100));
      break;
    }
  }
}

debugReplayFrom3710();

