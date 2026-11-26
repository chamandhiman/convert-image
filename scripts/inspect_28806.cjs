const fs = require('fs');
const readline = require('readline');

async function inspectStep28806() {
  const fileStream = fs.createReadStream('C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e/.system_generated/logs/transcript_full.jsonl');
  const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity });

  for await (const line of rl) {
    try {
      const obj = JSON.parse(line);
      if (obj.step_index === 28806 || obj.step_index === 28807) {
        console.log(`Step ${obj.step_index}: status=${obj.status}`);
        if (obj.content) console.log(obj.content);
        if (obj.tool_calls) console.log(JSON.stringify(obj.tool_calls[0].args));
      }
    } catch (e) {}
  }
}

inspectStep28806();

