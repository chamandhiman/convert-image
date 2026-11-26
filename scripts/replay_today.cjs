const { execSync } = require('child_process');
const fs = require('fs');
const readline = require('readline');

async function replayToday() {
  const baseContent = execSync('git show fd9655a:src/pages/EditImagePage/EditImagePage.jsx', { encoding: 'utf8' });
  console.log('Base fd9655a lines:', baseContent.split('\n').length);

  const fileStream = fs.createReadStream('C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e/.system_generated/logs/transcript_full.jsonl');
  const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity });

  const stepsMap = new Map();

  for await (const line of rl) {
    try {
      const obj = JSON.parse(line);
      if (obj.created_at && obj.created_at >= '2026-11-25T00:00:00Z') {
        stepsMap.set(obj.step_index, obj);
      }
    } catch (e) {}
  }

  console.log(`Today's steps: ${stepsMap.size}`);

  let content = baseContent;
  let applied = 0;
  let skippedFailed = 0;
  let missing = 0;

  const indices = Array.from(stepsMap.keys()).sort((a, b) => a - b);
  for (const idx of indices) {
    if (idx >= 40270) continue; // skip my bad edit and git checkout
    const step = stepsMap.get(idx);
    const calls = step.tool_calls || [];
    for (const call of calls) {
      if (call.name === 'edit_file' && call.args?.Path?.includes('EditImagePage.jsx')) {
        const resp = stepsMap.get(idx + 1);
        if (resp && resp.status === 'ERROR') {
          skippedFailed++;
          continue;
        }

        const { Target, Replacement } = call.args;
        if (content.includes(Target)) {
          content = content.split(Target).join(Replacement);
          applied++;
        } else {
          console.warn(`Step ${idx} target missing! len: ${Target.length}`);
          missing++;
        }
      }
    }
  }

  console.log(`Today replay: Applied: ${applied}, Skipped: ${skippedFailed}, Missing: ${missing}`);
  if (content) {
    fs.writeFileSync('src/pages/EditImagePage/EditImagePage.jsx', content);
    console.log(`Saved EditImagePage.jsx! Lines: ${content.split('\n').length}`);
  }
}

replayToday();

