const { execSync } = require('child_process');
const fs = require('fs');
const readline = require('readline');

async function replayOnHead() {
  const baseContent = execSync('git show HEAD:src/pages/EditImagePage/EditImagePage.jsx', { encoding: 'utf8' });
  console.log('HEAD lines:', baseContent.split('\n').length);

  const fileStream = fs.createReadStream('C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e/.system_generated/logs/transcript_full.jsonl');
  const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity });

  let content = baseContent;
  let editsApplied = 0;
  let failedEdits = 0;

  for await (const line of rl) {
    if (!line.includes('edit_file') || !line.includes('EditImagePage.jsx')) continue;
    try {
      const obj = JSON.parse(line);
      if (obj.step_index >= 40270) continue; // skip bad edit
      const calls = obj.tool_calls || [];
      for (const call of calls) {
        if (call.name === 'edit_file' && call.args?.Path?.includes('EditImagePage.jsx')) {
          const { Target, Replacement } = call.args;
          if (content.includes(Target)) {
            content = content.split(Target).join(Replacement);
            editsApplied++;
          } else {
            failedEdits++;
          }
        }
      }
    } catch (e) { }
  }

  console.log(`Replay on HEAD: Edits applied: ${editsApplied}, failed: ${failedEdits}`);
  fs.writeFileSync('src/pages/EditImagePage/EditImagePage.jsx', content);
  console.log('Resulting lines:', content.split('\n').length);
}

replayOnHead();

