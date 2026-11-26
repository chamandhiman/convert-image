const fs = require('fs');
const readline = require('readline');

async function testMade() {
  const fileStream = fs.createReadStream('C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e/.system_generated/logs/transcript_full.jsonl');
  const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity });

  const stepsMap = new Map();
  for await (const line of rl) {
    try {
      const obj = JSON.parse(line);
      stepsMap.set(obj.step_index, obj);
    } catch (e) {}
  }

  const indices = Array.from(stepsMap.keys()).sort((a, b) => a - b);
  let editCount = 0;
  let succeededCount = 0;
  let failedCount = 0;

  for (const idx of indices) {
    if (idx < 28389 || idx >= 40270) continue;
    const step = stepsMap.get(idx);
    const calls = step.tool_calls || [];
    for (const call of calls) {
      if (call.name === 'edit_file' && call.args?.Path?.includes('EditImagePage.jsx')) {
        editCount++;
        // Find next step response
        let nextIdx = idx + 1;
        let resp = null;
        while (nextIdx <= idx + 5 && stepsMap.has(nextIdx)) {
          const s = stepsMap.get(nextIdx);
          if (s.content && (s.content.includes('Made ') || s.content.includes('Encountered error'))) {
            resp = s;
            break;
          }
          nextIdx++;
        }

        if (resp && resp.content.includes('Made ')) {
          succeededCount++;
        } else {
          failedCount++;
          console.log(`Step ${idx} failed originally: ${(resp?.content || resp?.error || 'no resp').slice(0, 80)}`);
        }
      }
    }
  }

  console.log(`Summary: Total edit calls: ${editCount}, Succeeded: ${succeededCount}, Failed: ${failedCount}`);
}

testMade();

