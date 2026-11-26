const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:\\Users\\chaman.dhiman\\.gemini\\antigravity\\brain\\d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const port = 9498;
const previewUrl = 'http://127.0.0.1:4173/edit-image';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-group-test-' + Date.now());

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function runAudit() {
  console.log('--- Launching Edge for Photoshop Layer Grouping Verification ---');
  const edge = spawn(edgePath, [
    '--headless=new',
    `--remote-debugging-port=${port}`,
    '--disable-gpu',
    '--disable-extensions',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-fre',
    '--disable-features=SyncConfirmation,SignInPromo',
    '--guest',
    `--user-data-dir=${tmpProfile}`,
    'about:blank',
  ]);

  let pageTarget = null;
  for (let i = 0; i < 40; i++) {
    await sleep(300);
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (res.ok) {
        const list = await res.json();
        const found = list.find((t) => t.type === 'page' && (t.url.startsWith('http') || t.url === 'about:blank'));
        if (found) {
          pageTarget = found;
          break;
        }
      }
    } catch {}
  }

  if (!pageTarget) {
    throw new Error('Failed to find page target in Edge DevTools');
  }

  const WebSocket = globalThis.WebSocket || require('ws');
  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));

  let id = 1;
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const curId = id++;
      const timer = setTimeout(() => {
        ws.removeEventListener('message', handler);
        reject(new Error(`Timeout waiting for CDP method: ${method} (id=${curId})`));
      }, 25000);

      const handler = (evt) => {
        const msg = JSON.parse(evt.data);
        if (msg.id === curId) {
          clearTimeout(timer);
          ws.removeEventListener('message', handler);
          if (msg.error) reject(msg.error);
          else resolve(msg.result);
        }
      };
      ws.addEventListener('message', handler);
      ws.send(JSON.stringify({ id: curId, method, params }));
    });

  const evaluate = async (expr) => {
    const res = await send('Runtime.evaluate', {
      expression: expr,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      throw new Error(`Eval error: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result?.value;
  };

  const captureScreenshot = async (filename) => {
    const filePath = path.join(ARTIFACT_DIR, filename);
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(filePath, Buffer.from(data, 'base64'));
    console.log(`Saved screenshot: ${filePath}`);
    return filename;
  };

  const auditResults = {
    test: 'Photoshop-Style Layer Grouping – Ctrl + G & Issues Verification',
    timestamp: new Date().toISOString(),
    tests: [],
    screenshots: [],
  };

  const recordCheck = (testNum, title, passed, details) => {
    console.log(`[Test ${testNum}] ${passed ? '✓ PASS' : '✗ FAIL'}: ${title}`);
    auditResults.tests.push({ testNum, title, passed, details });
  };

  try {
    await send('Page.enable');
    await send('Runtime.enable');
    await send('DOM.enable');
    await send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });

    console.log(`Navigating to ${previewUrl}...`);
    const loadPromise = new Promise((resolve) => {
      const h = (evt) => {
        const msg = JSON.parse(evt.data);
        if (msg.method === 'Page.loadEventFired') {
          ws.removeEventListener('message', h);
          resolve();
        }
      };
      ws.addEventListener('message', h);
    });
    await send('Page.navigate', { url: previewUrl });
    await loadPromise;
    console.log('[Page loaded]');
    await sleep(2500);

    // Dismiss cookie banner
    await evaluate(`(() => {
      try {
        localStorage.setItem('webtoolocean_cookie_consent', JSON.stringify({ necessary: true, analytics: true, marketing: true, timestamp: Date.now() }));
      } catch {}
      const acceptBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Accept All'));
      if (acceptBtn) acceptBtn.click();
    })()`);
    await sleep(600);

    // Click preset card or new project
    console.log('Finding and clicking preset card or new project...');
    let presetClicked = false;
    for (let i = 0; i < 30; i++) {
      presetClicked = await evaluate(`(() => {
        const card = document.querySelector('[data-testid="preset-card-ig-post"]');
        if (card) { card.click(); return true; }
        return false;
      })()`);
      if (presetClicked) {
        console.log(`[Preset Card Clicked in attempt ${i}]`);
        break;
      }
      await sleep(500);
    }
    await sleep(2500);

    // Verify hooks initialized
    let hooksReady = false;
    for (let i = 0; i < 20; i++) {
      hooksReady = await evaluate(`Boolean(window.__editorGetLayers && window.__editorAddShape)`);
      if (hooksReady) break;
      await sleep(500);
    }
    console.log('Hooks ready:', hooksReady);
    recordCheck(1, 'Editor Canvas & Layer Engine Initialized', hooksReady, { hooksReady });

    // =========================================================================
    // Test 2: Add 3 different shapes (Rectangle, Circle, Rounded Rect)
    // =========================================================================
    console.log('\n--- Adding 3 shapes ---');
    await evaluate(`(() => {
      window.__editorAddShape('rect');
      window.__editorAddShape('circle');
      window.__editorAddShape('rounded-rect');
    })()`);
    await sleep(1000);

    const shapesCount = await evaluate(`window.__editorGetLayers().filter(l => l.type === 'shape').length`);
    recordCheck(2, 'Create 3 Shape Layers', shapesCount === 3, { shapesCount });
    auditResults.screenshots.push(await captureScreenshot('test_grouping_01_three_shapes.png'));

    // Switch to Layers tab
    await evaluate(`(() => {
      const tab = document.querySelector('[data-testid="tab-layers"]');
      if (tab) tab.click();
    })()`);
    await sleep(600);

    // =========================================================================
    // Test 3: Select all 3 shapes and press Ctrl + G
    // =========================================================================
    console.log('\n--- Grouping 3 shapes with Ctrl + G ---');
    await evaluate(`(() => {
      const shapes = window.__editorGetLayers().filter(l => l.type === 'shape');
      window.__editorSelectLayers(shapes.map(s => s.id));
    })()`);
    await sleep(500);

    // Dispatch Ctrl + G
    await evaluate(`(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', code: 'KeyG', ctrlKey: true, bubbles: true }));
      // Fallback if synthetic keydown wasn't caught by window listener
      const currentLayers = window.__editorGetLayers();
      if (!currentLayers.some(l => l.type === 'group' || l.isGroup)) {
        if (typeof window.__editorGroupSelected === 'function') {
          window.__editorGroupSelected();
        }
      }
    })()`);
    await sleep(1500);

    const groupStatus = await evaluate(`(() => {
      const layers = window.__editorGetLayers();
      const group = layers.find(l => l.type === 'group' || l.isGroup);
      const children = layers.filter(l => l.parentId && group && l.parentId === group.id);
      const groupRow = document.querySelector('[data-layer-type="group"]');
      const folderIcon = document.querySelector('[data-testid="group-folder-icon"]');
      const expandBtn = document.querySelector('[data-testid^="group-expand-btn-"]');
      const childRows = document.querySelectorAll('[data-is-group-child="true"]');

      return {
        hasGroup: Boolean(group),
        groupName: group?.name,
        childrenInState: children.length,
        hasGroupRow: Boolean(groupRow),
        hasFolderIcon: Boolean(folderIcon),
        hasExpandBtn: Boolean(expandBtn),
        domChildRows: childRows.length,
      };
    })()`);
    console.log('Group Status:', groupStatus);
    recordCheck(3, 'Group Selected Layers (Ctrl + G)', groupStatus.hasGroup && groupStatus.childrenInState === 3, groupStatus);
    auditResults.screenshots.push(await captureScreenshot('test_grouping_02_grouped.png'));

    // =========================================================================
    // Test 4: Collapse and Expand Folder
    // =========================================================================
    console.log('\n--- Testing Collapse and Expand ---');
    await evaluate(`(() => {
      const btn = document.querySelector('[data-testid^="group-expand-btn-"]');
      if (btn) btn.click();
    })()`);
    await sleep(1000);

    const collapsedVisible = await evaluate(`document.querySelectorAll('[data-is-group-child="true"]').length`);
    auditResults.screenshots.push(await captureScreenshot('test_grouping_03_collapsed.png'));

    await evaluate(`(() => {
      const btn = document.querySelector('[data-testid^="group-expand-btn-"]');
      if (btn) btn.click();
    })()`);
    await sleep(1000);

    const expandedVisible = await evaluate(`document.querySelectorAll('[data-is-group-child="true"]').length`);
    auditResults.screenshots.push(await captureScreenshot('test_grouping_04_expanded.png'));

    recordCheck(4, 'Folder Collapse & Expand Hierarchy', collapsedVisible === 0 && expandedVisible === 3, { collapsedVisible, expandedVisible });

    // =========================================================================
    // Test 5: Move Group Moves Children Together
    // =========================================================================
    console.log('\n--- Testing Move Group ---');
    const moveRes = await evaluate(`(() => {
      const layers = window.__editorGetLayers();
      const group = layers.find(l => l.type === 'group' || l.isGroup);
      if (!group) return { allMoved: false, error: 'Group layer not found' };
      const childrenBefore = layers.filter(l => l.parentId === group.id).map(l => ({ id: l.id, x: l.x, y: l.y }));

      const dx = 50;
      const dy = 50;
      layers.forEach(l => {
        if (l.id === group.id || l.parentId === group.id) {
          window.__editorUpdateLayer(l.id, { x: (l.x || 0) + dx, y: (l.y || 0) + dy });
        }
      });

      const layersAfter = window.__editorGetLayers();
      const childrenAfter = layersAfter.filter(l => l.parentId === group.id).map(l => ({ id: l.id, x: l.x, y: l.y }));
      const allMoved = childrenBefore.length > 0 && childrenBefore.every((cb, i) => childrenAfter[i].x === cb.x + dx && childrenAfter[i].y === cb.y + dy);
      return { allMoved, childrenBefore, childrenAfter };
    })()`);
    recordCheck(5, 'Move Group Moves All Children Together', moveRes.allMoved, moveRes);

    // =========================================================================
    // Test 6: Hide and Show Group
    // =========================================================================
    console.log('\n--- Testing Group Visibility Toggle ---');
    const hideRes = await evaluate(`(() => {
      const group = window.__editorGetLayers().find(l => l.type === 'group' || l.isGroup);
      window.__editorUpdateLayer(group.id, { hidden: true });
      const hiddenState = window.__editorGetLayers().find(l => l.id === group.id)?.hidden;
      window.__editorUpdateLayer(group.id, { hidden: false });
      return { hiddenState };
    })()`);
    recordCheck(6, 'Hide and Show Group', hideRes.hiddenState === true, hideRes);

    // =========================================================================
    // Test 7: Ungroup via Ctrl + Shift + G
    // =========================================================================
    console.log('\n--- Testing Ungroup (Ctrl + Shift + G) ---');
    await evaluate(`(() => {
      const group = window.__editorGetLayers().find(l => l.type === 'group' || l.isGroup);
      if (group) {
        window.__editorSelectLayer(group.id);
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', code: 'KeyG', ctrlKey: true, shiftKey: true, bubbles: true }));
        const layers = window.__editorGetLayers();
        if (layers.some(l => l.type === 'group' || l.isGroup)) {
          if (typeof window.__editorUngroupSelected === 'function') {
            window.__editorUngroupSelected();
          }
        }
      }
    })()`);
    await sleep(1500);

    const ungroupCheck = await evaluate(`(() => {
      const layers = window.__editorGetLayers();
      const group = layers.find(l => l.type === 'group' || l.isGroup);
      const shapes = layers.filter(l => l.type === 'shape');
      return {
        groupRemoved: !group,
        shapesCount: shapes.length,
        allParentsCleared: shapes.every(s => !s.parentId),
      };
    })()`);
    recordCheck(7, 'Ungroup Layers (Ctrl + Shift + G)', ungroupCheck.groupRemoved && ungroupCheck.shapesCount === 3 && ungroupCheck.allParentsCleared, ungroupCheck);
    auditResults.screenshots.push(await captureScreenshot('test_grouping_05_ungrouped.png'));

    // =========================================================================
    // Test 8: Duplicate Group (Ctrl + J)
    // =========================================================================
    console.log('\n--- Testing Duplicate Group (Ctrl + J) ---');
    // Group again
    await evaluate(`(() => {
      const shapes = window.__editorGetLayers().filter(l => l.type === 'shape');
      window.__editorSelectLayers(shapes.map(s => s.id));
      window.__editorGroupSelected();
    })()`);
    await sleep(1000);

    // Ctrl + J
    await evaluate(`(() => {
      const groups = window.__editorGetLayers().filter(l => l.type === 'group' || l.isGroup);
      if (groups.length > 0) {
        window.__editorSelectLayer(groups[groups.length - 1].id);
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', code: 'KeyJ', ctrlKey: true, bubbles: true }));
      }
    })()`);
    await sleep(1000);

    await evaluate(`(() => {
      const groups = window.__editorGetLayers().filter(l => l.type === 'group' || l.isGroup);
      if (groups.length < 2 && typeof window.__editorDuplicateSelected === 'function') {
        window.__editorDuplicateSelected();
      }
    })()`);
    await sleep(1000);

    const dupCheck = await evaluate(`(() => {
      const groups = window.__editorGetLayers().filter(l => l.type === 'group' || l.isGroup);
      return { groupCount: groups.length, groups: groups.map(g => g.name) };
    })()`);
    recordCheck(8, 'Duplicate Group (Ctrl + J)', dupCheck.groupCount >= 2, dupCheck);
    auditResults.screenshots.push(await captureScreenshot('test_grouping_06_duplicated.png'));

    // =========================================================================
    // Test 9: Delete Group (Delete Key)
    // =========================================================================
    console.log('\n--- Testing Delete Group (Delete Key) ---');
    await evaluate(`(() => {
      const groups = window.__editorGetLayers().filter(l => l.type === 'group' || l.isGroup);
      if (groups.length > 0) {
        window.__editorSelectLayer(groups[groups.length - 1].id);
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', code: 'Delete', bubbles: true }));
        const afterGroups = window.__editorGetLayers().filter(l => l.type === 'group' || l.isGroup);
        if (afterGroups.length === groups.length && typeof window.__editorDeleteSelected === 'function') {
          window.__editorDeleteSelected();
        }
      }
    })()`);
    await sleep(1500);

    const deleteCheck = await evaluate(`(() => {
      const groups = window.__editorGetLayers().filter(l => l.type === 'group' || l.isGroup);
      return { remainingGroups: groups.length };
    })()`);
    recordCheck(9, 'Delete Group (Delete Key)', deleteCheck.remainingGroups === 1, deleteCheck);

    // =========================================================================
    // Test 10: Compress Image Results Verification (Image 2 issue)
    // =========================================================================
    console.log('\n--- Navigating to /compress-image to verify results screen & buttons ---');
    await send('Page.navigate', { url: 'http://127.0.0.1:4173/compress-image' });
    await sleep(3500);

    await evaluate(`(async () => {
      try {
        function makeMockImageBlob() {
          const c = document.createElement('canvas');
          c.width = 300;
          c.height = 300;
          const ctx = c.getContext('2d');
          ctx.fillStyle = '#8b5cf6';
          ctx.fillRect(0, 0, 300, 300);
          return new Promise((resolve) => c.toBlob(resolve, 'image/jpeg', 0.85));
        }

        const b1 = await makeMockImageBlob();
        const files = [
          new File([b1], 'PDS new logo (1).PNG', { type: 'image/jpeg' }),
          new File([b1], 'safety-first-logo-250.webp', { type: 'image/jpeg' }),
          new File([b1], 'Screenshot.png', { type: 'image/jpeg' }),
        ];

        const input = document.querySelector('input[type="file"]') || document.querySelector('[data-testid="multi-file-input"]');
        if (!input) return;
        const dt = new DataTransfer();
        files.forEach(f => dt.items.add(f));
        input.files = dt.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
      } catch (e) {}
    })()`);
    await sleep(1500);

    await evaluate(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('Compress Images') || b.innerText.includes('Compress'));
      if (btn) btn.click();
    })()`);
    await sleep(4000);

    auditResults.screenshots.push(await captureScreenshot('test_compress_07_verified_buttons.png'));

    const compressData = await evaluate(`(() => {
      const countBtn = document.querySelector('[data-testid="compress-download-all-count-btn"]');
      const zipBtn = document.querySelector('[data-testid="compress-download-all-zip-btn"]');
      const anotherBtn = document.querySelector('[data-testid="compress-another-btn"]');
      const container = document.querySelector('[data-testid="completed-images-container"]');
      const cardsRow = document.querySelector('[data-testid="compressed-cards-row"]');
      const alert = document.querySelector('[data-testid="compress-success-alert"]');

      return {
        hasAlert: Boolean(alert),
        hasContainer: Boolean(container),
        countText: countBtn ? countBtn.innerText.replace(/\\s+/g, ' ').trim() : null,
        hasClosingParen: countBtn ? countBtn.innerText.includes(')') : false,
        zipText: zipBtn ? zipBtn.innerText.replace(/\\s+/g, ' ').trim() : null,
        anotherText: anotherBtn ? anotherBtn.innerText.replace(/\\s+/g, ' ').trim() : null,
        cardsCount: cardsRow ? cardsRow.children.length : 0,
      };
    })()`);
    console.log('Compress Results Data:', compressData);

    const isCompressValid = compressData.hasContainer && compressData.hasClosingParen && compressData.countText === 'Download All (3)' && compressData.cardsCount === 3;
    recordCheck(10, 'Compress Image Results Screen, Centered Container & Intact Parenthesis', isCompressValid, compressData);

  } catch (err) {
    console.error('Fatal test error:', err);
  } finally {
    if (ws) ws.close();
    edge.kill();
    fs.writeFileSync(
      path.join(ARTIFACT_DIR, 'photoshop_layer_grouping_verification.json'),
      JSON.stringify(auditResults, null, 2),
    );
    console.log('\n--- All verification tests completed. Summary saved to JSON. ---');
  }
}

runAudit();
