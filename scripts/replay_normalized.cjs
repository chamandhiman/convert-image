const { execSync } = require('child_process');
const fs = require('fs');
const readline = require('readline');

async function replayNormalized() {
  const rawBase = execSync('git show fd9655a:src/pages/EditImagePage/EditImagePage.jsx', { encoding: 'utf8' });
  let content = rawBase.replace(/\r\n/g, '\n');
  console.log('Base fd9655a lines:', content.split('\n').length);

  const fileStream = fs.createReadStream('C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e/.system_generated/logs/transcript_full.jsonl');
  const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity });

  const stepsMap = new Map();

  for await (const line of rl) {
    try {
      const obj = JSON.parse(line);
      if (obj.step_index >= 28389) {
        stepsMap.set(obj.step_index, obj);
      }
    } catch (e) {}
  }

  console.log(`Steps after 28389: ${stepsMap.size}`);

  let applied = 0;
  let skippedFailed = 0;
  let missing = 0;

  const indices = Array.from(stepsMap.keys()).sort((a, b) => a - b);
  for (const idx of indices) {
    if (idx >= 40270) continue; // skip my bad edit
    const step = stepsMap.get(idx);
    const calls = step.tool_calls || [];
    for (const call of calls) {
      if (call.name === 'edit_file' && call.args?.Path?.includes('EditImagePage.jsx')) {
        const resp = stepsMap.get(idx + 1);
        if (resp && resp.status === 'ERROR') {
          skippedFailed++;
          continue;
        }

        const Target = (call.args.Target || '').replace(/\r\n/g, '\n');
        const Replacement = (call.args.Replacement || '').replace(/\r\n/g, '\n');

        if (content.includes(Target)) {
          content = content.split(Target).join(Replacement);
          applied++;
        } else {
          console.warn(`Step ${idx} Target not found! len: ${Target.length}`);
          missing++;
        }
      }
    }
  }

  console.log(`Normalized Replay: Applied: ${applied}, Skipped: ${skippedFailed}, Missing: ${missing}`);
  if (content) {
    fs.writeFileSync('src/pages/EditImagePage/EditImagePage.jsx', content);
    console.log(`Saved EditImagePage.jsx! Lines: ${content.split('\n').length}`);
  }
}

replayNormalized();

