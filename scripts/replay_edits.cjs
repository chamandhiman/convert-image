const fs = require('fs');
const readline = require('readline');

async function replay() {
  const fileStream = fs.createReadStream('C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e/.system_generated/logs/transcript_full.jsonl');
  const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity });

  let content = null;
  let editsApplied = 0;
  let failedEdits = 0;

  for await (const line of rl) {
    if (!line.includes('EditImagePage.jsx')) continue;
    try {
      const obj = JSON.parse(line);
      const calls = obj.tool_calls || [];
      for (const call of calls) {
        if (call.name === 'write_file' && call.args?.Path?.includes('EditImagePage.jsx')) {
          content = call.args.Content;
          console.log('Base write_file loaded at step', obj.step_index, 'len:', content.length);
          editsApplied = 0;
          failedEdits = 0;
        } else if (call.name === 'edit_file' && call.args?.Path?.includes('EditImagePage.jsx') && content) {
          if (obj.step_index >= 40270) {
            // Skip the bad edit at step 40273 that replaced 5 occurrences
            continue;
          }
          const { Target, Replacement } = call.args;
          if (content.includes(Target)) {
            // edit_file replaces ALL occurrences if target appears multiple times
            content = content.split(Target).join(Replacement);
            editsApplied++;
          } else {
            console.warn(`Edit at step ${obj.step_index} target not found: ${Target.slice(0, 40)}...`);
            failedEdits++;
          }
        }
      }
    } catch (e) {}
  }

  console.log(`Replay complete. Edits applied: ${editsApplied}, failed: ${failedEdits}`);
  if (content) {
    fs.writeFileSync('src/pages/EditImagePage/EditImagePage.jsx', content);
    const lines = content.split('\n').length;
    console.log(`Saved EditImagePage.jsx! Total lines: ${lines}`);
  }
}

replay();

