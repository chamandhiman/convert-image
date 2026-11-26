const { execSync } = require('child_process');
const fs = require('fs');
const readline = require('readline');

async function debugReplay() {
  const baseContent = execSync('git show HEAD:src/pages/EditImagePage/EditImagePage.jsx', { encoding: 'utf8' });
  const fileStream = fs.createReadStream('C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e/.system_generated/logs/transcript_full.jsonl');
  const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity });

  let content = baseContent;
  let edits = [];

  for await (const line of rl) {
    if (!line.includes('edit_file') || !line.includes('EditImagePage.jsx')) continue;
    try {
      const obj = JSON.parse(line);
      const calls = obj.tool_calls || [];
      for (const call of calls) {
        if (call.name === 'edit_file' && call.args?.Path?.includes('EditImagePage.jsx')) {
          edits.push({ step: obj.step_index, target: call.args.Target, rep: call.args.Replacement });
        }
      }
    } catch (e) { }
  }

  console.log('Total edits collected:', edits.length);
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

debugReplay();

