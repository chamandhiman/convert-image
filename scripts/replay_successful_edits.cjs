const fs = require('fs');
const readline = require('readline');

async function replaySuccessfulEdits() {
  const fileStream = fs.createReadStream('C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e/.system_generated/logs/transcript_full.jsonl');
  const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity });

  let content = null;
  const steps = [];

  for await (const line of rl) {
    if (!line.includes('EditImagePage.jsx') && !line.includes('write_file') && !line.includes('edit_file')) continue;
    try {
      const obj = JSON.parse(line);
      steps.push(obj);
    } catch (e) {}
  }

  // Find base write_file at step 3710
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i];
    if (s.step_index === 3710 && s.tool_calls) {
      for (const call of s.tool_calls) {
        if (call.name === 'write_file' && call.args?.Path?.includes('EditImagePage.jsx')) {
          content = call.args.Content;
          console.log('Base content set from step 3710. Length:', content.length);
        }
      }
    }
  }

  if (!content) {
    console.error('No base content found!');
    return;
  }

  let appliedCount = 0;
  let skippedFailed = 0;
  let targetNotFound = 0;

  for (let i = 0; i < steps.length; i++) {
    const s = steps[i];
    if (s.step_index > 3710 && s.step_index < 40270 && s.tool_calls) {
      for (const call of s.tool_calls) {
        if (call.name === 'edit_file' && call.args?.Path?.includes('EditImagePage.jsx')) {
          // Look for next step output
          const nextStep = steps[i + 1];
          if (nextStep && nextStep.status === 'ERROR') {
            skippedFailed++;
            continue; // Skip edits that originally failed
          }

          const { Target, Replacement } = call.args;
          if (content.includes(Target)) {
            content = content.split(Target).join(Replacement);
            appliedCount++;
          } else {
            console.log(`Step ${s.step_index} target not found in replayed content! Target len: ${Target.length}`);
            targetNotFound++;
          }
        }
      }
    }
  }

  console.log(`Replay result: Applied: ${appliedCount}, Skipped known errors: ${skippedFailed}, Target not found: ${targetNotFound}`);
  if (content) {
    fs.writeFileSync('src/pages/EditImagePage/EditImagePage.jsx', content);
    console.log('Saved EditImagePage.jsx! Total lines:', content.split('\n').length);
  }
}

replaySuccessfulEdits();

