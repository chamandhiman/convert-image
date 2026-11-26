const fs = require('fs');
const readline = require('readline');

async function replayProperly() {
  console.log('Loading transcript steps...');
  const fileStream = fs.createReadStream('C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e/.system_generated/logs/transcript_full.jsonl');
  const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity });

  // Map step_index -> step object
  const stepsMap = new Map();
  let baseContent = null;

  for await (const line of rl) {
    try {
      const obj = JSON.parse(line);
      stepsMap.set(obj.step_index, obj);
      if (obj.step_index === 3710 && obj.tool_calls) {
        for (const call of obj.tool_calls) {
          if (call.name === 'write_file' && call.args?.Path?.includes('EditImagePage.jsx')) {
            baseContent = call.args.Content;
          }
        }
      }
    } catch (e) {}
  }

  console.log(`Total steps loaded: ${stepsMap.size}`);
  if (!baseContent) {
    console.error('Base content at 3710 not found!');
    return;
  }
  console.log(`Base content length: ${baseContent.length}`);

  let content = baseContent;
  let applied = 0;
  let skippedFailed = 0;
  let targetMissing = 0;

  // Iterate over step indices in order
  const indices = Array.from(stepsMap.keys()).sort((a, b) => a - b);
  for (const idx of indices) {
    if (idx <= 3710 || idx >= 40270) continue;
    const step = stepsMap.get(idx);
    const calls = step.tool_calls || [];
    for (const call of calls) {
      if (call.name === 'edit_file' && call.args?.Path?.includes('EditImagePage.jsx')) {
        // Check response at idx + 1
        const resp = stepsMap.get(idx + 1);
        if (resp && resp.status === 'ERROR') {
          // Edit failed originally, skip it!
          skippedFailed++;
          continue;
        }

        const { Target, Replacement } = call.args;
        if (content.includes(Target)) {
          content = content.split(Target).join(Replacement);
          applied++;
        } else {
          console.warn(`Step ${idx} Target not found! len: ${Target.length}`);
          targetMissing++;
        }
      }
    }
  }

  console.log(`Done! Applied: ${applied}, Skipped known errors: ${skippedFailed}, Missing: ${targetMissing}`);
  if (content) {
    fs.writeFileSync('src/pages/EditImagePage/EditImagePage.jsx', content);
    console.log(`Restored EditImagePage.jsx! Total lines: ${content.split('\n').length}`);
  }
}

replayProperly();

