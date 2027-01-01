import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
};

function parseArgs(argv) {
  let outDir = path.join(__dirname, 'playtest-out');
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--out' && argv[i + 1]) {
      outDir = path.resolve(argv[i + 1]);
      i++;
    }
  }
  return { outDir };
}

function findBrowserExecutable() {
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return undefined;
}

function startStaticServer(distDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const rawUrl = (req.url || '/').split('?')[0].split('#')[0];
        let relPath = decodeURIComponent(rawUrl);
        if (relPath === '/' || relPath === '') relPath = '/index.html';

        const fullPath = path.resolve(distDir, '.' + relPath);
        if (!fullPath.startsWith(distDir)) {
          res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Forbidden');
          return;
        }

        if (!fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Not Found');
          return;
        }

        const ext = path.extname(fullPath).toLowerCase();
        const contentType = MIME_TYPES[ext] || 'application/octet-stream';
        res.writeHead(200, {
          'Content-Type': contentType,
          'Cache-Control': 'no-store',
        });
        fs.createReadStream(fullPath).pipe(res);
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end(String(err));
      }
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Failed to bind static server'));
        return;
      }
      resolve({ server, port: addr.port, url: `http://127.0.0.1:${addr.port}/` });
    });
  });
}

function isAllowedOfflineUrl(urlStr) {
  return (
    urlStr.startsWith('http://127.0.0.1:') ||
    urlStr.startsWith('http://127.0.0.1/') ||
    urlStr.startsWith('data:') ||
    urlStr.startsWith('blob:')
  );
}

function isHarmlessFaviconMessage(text) {
  return /favicon\.ico/i.test(text);
}

function assert(condition, message, failures) {
  if (!condition) {
    failures.push(message);
  }
  return Boolean(condition);
}

function yawFacing(fromX, fromZ, toX, toZ) {
  return Math.atan2(toX - fromX, toZ - fromZ);
}

async function waitForAdvancingFrames(page, minDelta = 3, timeoutMs = 15000) {
  return page.evaluate(
    ({ minDelta, timeoutMs }) =>
      new Promise((resolve) => {
        const start = performance.now();
        let initialFrame = null;
        let maxCalls = 0;

        function tick() {
          const g = window.__GAME__;
          if (g && g.renderer && g.renderer.info) {
            const frame = g.renderer.info.render.frame;
            const calls = g.renderer.info.render.calls;
            if (calls > maxCalls) maxCalls = calls;
            if (initialFrame === null) initialFrame = frame;
            if (frame - initialFrame >= minDelta && maxCalls > 0) {
              resolve({ ok: true, initialFrame, finalFrame: frame, calls: maxCalls });
              return;
            }
          }
          if (performance.now() - start > timeoutMs) {
            const g2 = window.__GAME__;
            resolve({
              ok: false,
              initialFrame,
              finalFrame: g2?.renderer?.info?.render?.frame ?? -1,
              calls: maxCalls,
            });
            return;
          }
          requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
      }),
    { minDelta, timeoutMs },
  );
}

async function samplePeakAudioEnergy(page, durationMs = 550, intervalMs = 35) {
  return page.evaluate(
    ({ durationMs, intervalMs }) =>
      new Promise((resolve) => {
        const samples = [];
        const start = performance.now();
        function step() {
          const e = window.__GAME__?.getAudioEnergy?.() ?? 0;
          samples.push(e);
          if (performance.now() - start >= durationMs) {
            const peak = samples.reduce((m, v) => (v > m ? v : m), 0);
            const avg = samples.reduce((s, v) => s + v, 0) / Math.max(1, samples.length);
            resolve({ peak, avg, samplesCount: samples.length });
            return;
          }
          setTimeout(step, intervalMs);
        }
        step();
      }),
    { durationMs, intervalMs },
  );
}

async function holdForward(page, durationMs = 900, jog = false) {
  if (jog) await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyW');
  const start = Date.now();
  await waitForAdvancingFrames(page, 4, Math.max(6000, durationMs + 4000));
  const remaining = durationMs - (Date.now() - start);
  if (remaining > 0) {
    await page.waitForTimeout(remaining);
  }
  await page.keyboard.up('KeyW');
  if (jog) await page.keyboard.up('ShiftLeft');
  await waitForAdvancingFrames(page, 1, 5000);
}

async function moveForwardDistance(page, targetDist, { jog = true, maxMs = 28000 } = {}) {
  const startPos = await page.evaluate(() => window.__GAME__.getSnapshot().playerPos);
  if (jog) await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyW');
  let curPos = startPos;
  const t0 = Date.now();
  try {
    while (Date.now() - t0 < maxMs) {
      await waitForAdvancingFrames(page, 2, 6000);
      curPos = await page.evaluate(() => window.__GAME__.getSnapshot().playerPos);
      if (Math.hypot(curPos.x - startPos.x, curPos.z - startPos.z) >= targetDist) break;
    }
  } finally {
    await page.keyboard.up('KeyW');
    if (jog) await page.keyboard.up('ShiftLeft');
  }
  await waitForAdvancingFrames(page, 1, 5000);
  curPos = await page.evaluate(() => window.__GAME__.getSnapshot().playerPos);
  return {
    startPos,
    endPos: curPos,
    dist: Math.hypot(curPos.x - startPos.x, curPos.z - startPos.z),
  };
}

async function walkForwardUntil(page, predicateFn, { jog = true, maxMs = 12000 } = {}) {
  if (jog) await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyW');
  let latest = null;
  const start = Date.now();
  try {
    while (Date.now() - start < maxMs) {
      await waitForAdvancingFrames(page, 1, 4500);
      latest = await page.evaluate(() => ({
        pos: window.__GAME__.getSnapshot().playerPos,
        swimming: window.__GAME__.isPlayerSwimming(),
        sheltered: window.__GAME__.isPlayerSheltered(),
        vehicle: window.__GAME__.getVehicleMode(),
      }));
      if (predicateFn(latest)) break;
    }
  } finally {
    await page.keyboard.up('KeyW');
    if (jog) await page.keyboard.up('ShiftLeft');
  }
  await waitForAdvancingFrames(page, 1, 5000);
  return page.evaluate(() => ({
    pos: window.__GAME__.getSnapshot().playerPos,
    swimming: window.__GAME__.isPlayerSwimming(),
    sheltered: window.__GAME__.isPlayerSheltered(),
    vehicle: window.__GAME__.getVehicleMode(),
  }));
}

async function isReticleVisible(page) {
  return page.evaluate(() => {
    const el = document.getElementById('fp-reticle');
    if (!el) return false;
    const style = window.getComputedStyle(el);
    return (
      !el.classList.contains('lk-hidden') &&
      style.display !== 'none' &&
      style.visibility !== 'hidden' &&
      parseFloat(style.opacity || '1') > 0.1
    );
  });
}

function attachErrorListeners(page, prefix, buckets) {
  page.on('pageerror', (err) => {
    buckets.pageErrors.push(`${prefix}${err.message || String(err)}`);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      const locUrl = msg.location()?.url || '';
      if (!isHarmlessFaviconMessage(text) && !isHarmlessFaviconMessage(locUrl)) {
        buckets.consoleErrors.push(locUrl ? `${prefix}${text} (${locUrl})` : `${prefix}${text}`);
      }
    }
  });
  page.on('response', (res) => {
    if (res.status() >= 400 && !isHarmlessFaviconMessage(res.url())) {
      buckets.httpErrors.push({ url: res.url(), status: res.status() });
    }
  });
  page.on('request', (req) => {
    const reqUrl = req.url();
    if (!isAllowedOfflineUrl(reqUrl)) {
      buckets.externalRequests.push({ url: reqUrl, resourceType: req.resourceType() });
    }
  });
  page.on('requestfailed', (req) => {
    const reqUrl = req.url();
    if (!isHarmlessFaviconMessage(reqUrl)) {
      buckets.failedRequests.push({
        url: reqUrl,
        error: req.failure()?.errorText || 'unknown',
      });
    }
  });
}

async function runPlaytest() {
  const { outDir } = parseArgs(process.argv.slice(2));
  fs.mkdirSync(outDir, { recursive: true });

  if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    throw new Error(`dist/index.html not found at ${DIST_DIR}. Run npm run build first.`);
  }

  const failures = [];
  const errorBuckets = {
    pageErrors: [],
    consoleErrors: [],
    httpErrors: [],
    failedRequests: [],
    externalRequests: [],
  };
  const screenshots = {};

  const report = {
    startedAt: new Date().toISOString(),
    expansion: '3.0-Thien-Ly-Viet-Nam',
    browserExecutable: null,
    viewport: '1280x720',
    outDir,
    steps: {},
    errors: errorBuckets,
    screenshots,
    failures,
    passed: false,
  };

  const { server, url } = await startStaticServer(DIST_DIR);
  let browser = null;

  try {
    const executablePath = findBrowserExecutable();
    report.browserExecutable = executablePath || 'playwright-default';

    const launchOpts = {
      headless: true,
      args: [
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        '--ignore-gpu-blocklist',
      ],
    };
    if (executablePath) {
      launchOpts.executablePath = executablePath;
    }

    browser = await chromium.launch(launchOpts);
    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
    });
    const page = await context.newPage();
    attachErrorListeners(page, '', errorBuckets);

    const snapShot = async (filename) => {
      await waitForAdvancingFrames(page, 1, 7000);
      const full = path.join(outDir, filename);
      await page.screenshot({ path: full });
      screenshots[filename] = full;
      console.error(`[playtest] saved ${filename}`);
      return full;
    };

    // =========================================================================
    // STEP 1: Scale Audit & Title Screen (01-title.png)
    // =========================================================================
    console.error('[playtest] Step 1: Scale Audit');
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.__GAME__), undefined, { timeout: 25000 });
    await page.waitForSelector('#btn-start-new', { state: 'visible', timeout: 15000 });

    const titleFrames = await waitForAdvancingFrames(page, 2, 15000);
    const audit = await page.evaluate(() => {
      const g = window.__GAME__;
      const { renderer, scene } = g;
      let lights = 0;
      let shadowCasters = 0;
      let meshes = 0;
      const colorMapsNotSRGB = [];
      const visitedMaterials = new Set();

      scene.traverse((obj) => {
        if (obj.isLight) lights++;
        if (obj.isMesh) {
          meshes++;
          if (obj.castShadow) shadowCasters++;
        }
        const mats = Array.isArray(obj.material)
          ? obj.material
          : obj.material
            ? [obj.material]
            : [];
        for (const mat of mats) {
          if (!mat || visitedMaterials.has(mat.uuid)) continue;
          visitedMaterials.add(mat.uuid);
          for (const mapKey of ['map', 'emissiveMap']) {
            const tex = mat[mapKey];
            if (tex && tex.isTexture && tex.colorSpace !== 'srgb') {
              colorMapsNotSRGB.push({
                object: obj.name || obj.type,
                material: mat.name || mat.type,
                mapKey,
                colorSpace: tex.colorSpace,
              });
            }
          }
        }
      });

      return {
        npcCount: g.getNpcCount(),
        travelerCount: g.getTravelerCount(),
        landmarkCount: g.getLandmarkCount(),
        interiorCount: g.getInteriorCount(),
        bridgeCount: g.getBridgeCount(),
        wildlifeCount: g.getWildlifeCount(),
        colliderCount: g.getColliderCount(),
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        frame: renderer.info.render.frame,
        lights,
        meshes,
        shadowMapEnabled: renderer.shadowMap.enabled,
        shadowCasters,
        toneMapping: renderer.toneMapping,
        toneMappingExposure: renderer.toneMappingExposure,
        colorMapsNotSRGB,
        worldCounts: g.getWorldCounts(),
      };
    });

    assert(titleFrames.ok, 'Title screen frames did not advance with calls > 0', failures);
    assert(audit.npcCount === 105, `Expected npcCount === 105, got ${audit.npcCount}`, failures);
    assert(audit.travelerCount === 15, `Expected travelerCount === 15, got ${audit.travelerCount}`, failures);
    assert(audit.landmarkCount === 24, `Expected landmarkCount === 24, got ${audit.landmarkCount}`, failures);
    assert(audit.interiorCount === 8, `Expected interiorCount === 8, got ${audit.interiorCount}`, failures);
    assert(audit.bridgeCount === 3, `Expected bridgeCount === 3, got ${audit.bridgeCount}`, failures);
    assert(audit.wildlifeCount >= 50, `Expected wildlifeCount >= 50, got ${audit.wildlifeCount}`, failures);
    assert(audit.colliderCount > 900, `Expected colliderCount > 900, got ${audit.colliderCount}`, failures);
    assert(
      audit.colorMapsNotSRGB.length === 0,
      `Non-sRGB color maps: ${JSON.stringify(audit.colorMapsNotSRGB.slice(0, 5))}`,
      failures,
    );
    assert(audit.shadowMapEnabled === true, 'Expected shadowMapEnabled === true', failures);
    assert(audit.toneMapping === 4, `Expected toneMapping === 4 (ACESFilmic), got ${audit.toneMapping}`, failures);
    assert(audit.calls > 0 && audit.lights > 0 && audit.shadowCasters > 0, 'Renderer metrics invalid on title screen', failures);

    await snapShot('01-title.png');
    report.steps.scaleAudit = { frames: titleFrames, audit };

    // =========================================================================
    // STEP 2: Start Game & Living Village HUD (02-village-hud.png)
    // =========================================================================
    await page.locator('#btn-start-new').click();
    await page.waitForFunction(() => window.__GAME__.getSnapshot().started === true, undefined, { timeout: 12000 });
    await waitForAdvancingFrames(page, 4, 8000);

    let npcChatterFound = null;
    const chatterStart = Date.now();
    while (Date.now() - chatterStart < 38000) {
      const check = await page.evaluate(() => {
        const convs = window.__GAME__.getActiveConversations();
        const layer = document.getElementById('npc-bubbles-layer');
        const visibleBubbles = [];
        if (layer) {
          for (const el of layer.querySelectorAll('.lk-npc-bubble')) {
            const style = window.getComputedStyle(el);
            const opacity = parseFloat(style.opacity || '0');
            if (style.display !== 'none' && opacity > 0.1) {
              const speaker = el.querySelector('.lk-bubble-speaker')?.textContent?.trim() || '';
              const text = el.querySelector('.lk-bubble-text')?.textContent?.trim() || '';
              const rect = el.getBoundingClientRect();
              if (text.length > 0 && rect.width > 0 && rect.height > 0) {
                visibleBubbles.push({
                  speaker,
                  text,
                  rect: {
                    x: Math.round(rect.x),
                    y: Math.round(rect.y),
                    w: Math.round(rect.width),
                    h: Math.round(rect.height),
                  },
                });
              }
            }
          }
        }
        return { convs, visibleBubbles };
      });

      const hasBacNamCoMay = check.convs.some(
        (c) =>
          (c.npcA === 'bac_nam' && c.npcB === 'co_may') ||
          (c.npcA === 'co_may' && c.npcB === 'bac_nam') ||
          c.speaker === 'bac_nam' ||
          c.speaker === 'co_may',
      );
      if (check.convs.length > 0 && check.visibleBubbles.length > 0 && hasBacNamCoMay) {
        npcChatterFound = check;
        break;
      }
      if (!npcChatterFound && check.convs.length > 0 && check.visibleBubbles.length > 0) {
        npcChatterFound = check;
      }
      await page.waitForTimeout(220);
    }

    const hudCheck = await page.evaluate(() => {
      const snap = window.__GAME__.getSnapshot();
      const stripEl = document.getElementById('vehicle-strip');
      const vehicleBtns = stripEl
        ? Array.from(stripEl.querySelectorAll('.lk-vehicle-btn')).map((b) => ({
            mode: b.dataset.vehicle,
            text: b.textContent?.trim() || '',
          }))
        : [];
      const coinsEl = document.getElementById('hud-coins');
      const staminaEl = document.querySelector('.lk-stamina-fill');
      const lunarChipEl = document.getElementById('hud-lunar-chip');
      return {
        coinsSnapshot: snap.coins,
        staminaSnapshot: snap.stamina,
        coinsText: coinsEl?.textContent?.trim() || '',
        staminaWidth: staminaEl ? window.getComputedStyle(staminaEl).width : '',
        lunarChipText: lunarChipEl?.textContent?.trim() || '',
        vehicleBtns,
      };
    });

    assert(
      npcChatterFound !== null && npcChatterFound.convs.length > 0,
      'No active autonomous NPC conversation observed in Làng An Yên',
      failures,
    );
    assert(
      npcChatterFound !== null && npcChatterFound.visibleBubbles.length > 0,
      'No visible Vietnamese speech bubble in #npc-bubbles-layer',
      failures,
    );
    assert(
      hudCheck.vehicleBtns.length === 5,
      `Expected 5 vehicle buttons in #vehicle-strip, got ${hudCheck.vehicleBtns.length}`,
      failures,
    );
    assert(
      hudCheck.coinsSnapshot === 150 && hudCheck.coinsText.includes('150'),
      `Expected starter coins 150, got snap=${hudCheck.coinsSnapshot}, dom='${hudCheck.coinsText}'`,
      failures,
    );
    assert(
      hudCheck.staminaSnapshot >= 95 && parseFloat(hudCheck.staminaWidth) > 10,
      `Expected healthy stamina bar, got snap=${hudCheck.staminaSnapshot}, width='${hudCheck.staminaWidth}'`,
      failures,
    );
    assert(
      hudCheck.lunarChipText.length > 5,
      `Expected non-empty #hud-lunar-chip, got '${hudCheck.lunarChipText}'`,
      failures,
    );

    await snapShot('02-village-hud.png');
    report.steps.openingVillage = {
      waitMs: Date.now() - chatterStart,
      activeConversations: npcChatterFound?.convs ?? [],
      visibleBubbles: npcChatterFound?.visibleBubbles ?? [],
      hudCheck,
    };

    // =========================================================================
    // STEP 3: CRITICAL FIX — Swimming Across River + Rowing Sampan (03 & 04)
    // =========================================================================
    console.error('[playtest] Step 3: Swimming + Sampan');
    // North of cau_da_reu (z = -274): river center is x ≈ 65.
    // Start on dry west bank (55, -274, terrY ≈ 2.18) facing east (PI/2) straight across the deep river!
    await page.evaluate(() => {
      window.__GAME__.setHour(10.2);
      window.__GAME__.teleportTo(55, -274, Math.PI * 0.5);
    });
    await waitForAdvancingFrames(page, 1, 6000);
    const swimStart = await page.evaluate(() => window.__GAME__.getSnapshot().playerPos);

    let enteredSwimState = false;
    let swimSnapCaptured = false;
    let swimPeakPos = null;
    await page.keyboard.down('ShiftLeft');
    await page.keyboard.down('KeyW');
    const swimLoopStart = Date.now();
    try {
      while (Date.now() - swimLoopStart < 45000) {
        await waitForAdvancingFrames(page, 2, 6000);
        const cur = await page.evaluate(() => ({
          pos: window.__GAME__.getSnapshot().playerPos,
          swimming: window.__GAME__.isPlayerSwimming(),
        }));
        if (cur.swimming) {
          enteredSwimState = true;
          swimPeakPos = cur.pos;
          if (!swimSnapCaptured && cur.pos.x >= 63) {
            await snapShot('03-swimming-river.png');
            swimSnapCaptured = true;
          }
        }
        // Cross cleanly past river center (~65) onto opposite east side (x >= 73.5)
        if (cur.pos.x >= 73.5) break;
      }
    } finally {
      await page.keyboard.up('KeyW');
      await page.keyboard.up('ShiftLeft');
    }
    await waitForAdvancingFrames(page, 1, 5000);
    const swimEnd = await page.evaluate(() => ({
      pos: window.__GAME__.getSnapshot().playerPos,
      swimming: window.__GAME__.isPlayerSwimming(),
    }));
    if (!swimSnapCaptured) {
      await snapShot('03-swimming-river.png');
    }

    assert(enteredSwimState === true, 'Expected isPlayerSwimming() === true when walking into deep river!', failures);
    assert(
      swimEnd.pos.x > 72,
      `Expected player to swim cleanly across river center (x~65) to east side (x > 72), ended at x=${swimEnd.pos.x.toFixed(2)}`,
      failures,
    );

    // Switch to Sampan (4) on the river and row smoothly south along the river!
    await page.evaluate(() => {
      window.__GAME__.teleportTo(65, -280, 0);
    });
    await waitForAdvancingFrames(page, 1, 5000);
    await page.keyboard.press('Digit4');
    await waitForAdvancingFrames(page, 1, 5000);

    const sampanModeBefore = await page.evaluate(() => window.__GAME__.getVehicleMode());
    const sampanMove = await moveForwardDistance(page, 6.0, { jog: true, maxMs: 25000 });
    const sampanModeAfter = await page.evaluate(() => window.__GAME__.getVehicleMode());
    const sampanMoveDist = sampanMove.dist;
    const sampanBefore = { mode: sampanModeBefore, pos: sampanMove.startPos };
    const sampanAfter = { mode: sampanModeAfter, pos: sampanMove.endPos };
    assert(
      sampanBefore.mode === 'sampan' && sampanAfter.mode === 'sampan',
      `Expected vehicleMode 'sampan', got before='${sampanBefore.mode}', after='${sampanAfter.mode}'`,
      failures,
    );
    assert(
      sampanMoveDist > 5.0,
      `Expected sampan to glide smoothly > 5.0m along river, moved ${sampanMoveDist.toFixed(2)}m`,
      failures,
    );
    await snapShot('04-sampan-river.png');

    await page.keyboard.press('Digit1');
    await waitForAdvancingFrames(page, 1, 5000);

    report.steps.swimAndSampan = {
      swim: {
        start: swimStart,
        midSwimPos: swimPeakPos,
        end: swimEnd.pos,
        enteredSwimState,
        crossedRiverCenter: swimEnd.pos.x > 72,
      },
      sampan: {
        mode: sampanAfter.mode,
        before: sampanBefore.pos,
        after: sampanAfter.pos,
        moveDist: Number(sampanMoveDist.toFixed(2)),
      },
    };

    // =========================================================================
    // STEP 4: CRITICAL FIX — Jump Onto Bridge From SIDE + Walk Chùa Cầu (05)
    // =========================================================================
    console.error('[playtest] Step 4: Bridge Side Jump + Chùa Cầu');
    // cau_da_reu center (62, -255), parapet_s at z = -251.88 (x in 46.8..77.2).
    // Stand on dry east-side bank right beside the south parapet at (71.5, -251.1) (terrY ≈ 1.45, deckY ≈ 3.28)
    // facing straight north (PI) over the side curb onto the deck (NOT the road mouth!).
    await page.evaluate(() => {
      window.__GAME__.setHour(10.6);
      window.__GAME__.teleportTo(71.5, -251.1, Math.PI);
    });
    await waitForAdvancingFrames(page, 1, 5000);
    const bridgeJumpStart = await page.evaluate(() => window.__GAME__.getSnapshot().playerPos);

    await page.keyboard.down('ShiftLeft');
    await page.keyboard.down('KeyW');
    await waitForAdvancingFrames(page, 1, 4000);
    await page.keyboard.press('Space');

    let bridgeJumpLanded = null;
    const jumpStartTs = Date.now();
    let jumpRetries = 0;
    try {
      while (Date.now() - jumpStartTs < 18000) {
        await waitForAdvancingFrames(page, 1, 5000);
        const p = await page.evaluate(() => window.__GAME__.getSnapshot().playerPos);
        if (p.y >= 3.2 && Math.abs(p.z - -255) < 2.8) {
          bridgeJumpLanded = p;
          break;
        }
        if (jumpRetries < 3 && p.z > -252.5) {
          await page.keyboard.press('Space');
          jumpRetries++;
        }
      }
    } finally {
      await page.keyboard.up('KeyW');
      await page.keyboard.up('ShiftLeft');
    }
    await waitForAdvancingFrames(page, 1, 5000);
    const bridgeJumpEnd = await page.evaluate(() => window.__GAME__.getSnapshot().playerPos);
    const bridgeJumpBest = bridgeJumpLanded ?? bridgeJumpEnd;

    assert(
      bridgeJumpBest.y >= 3.2 && Math.abs(bridgeJumpBest.z - -255) < 2.8,
      `Side jump onto cau_da_reu failed! start=(${bridgeJumpStart.x.toFixed(2)},${bridgeJumpStart.y.toFixed(2)},${bridgeJumpStart.z.toFixed(2)}) end=(${bridgeJumpBest.x.toFixed(2)},${bridgeJumpBest.y.toFixed(2)},${bridgeJumpBest.z.toFixed(2)})`,
      failures,
    );
    assert(
      bridgeJumpBest.x >= 47.5 && bridgeJumpBest.x <= 76.5,
      `Side jump x drifted outside side-curb span [47.5, 76.5]: x=${bridgeJumpBest.x.toFixed(2)}`,
      failures,
    );

    // Walk across covered tile bridge Chùa Cầu Hội An (115, 110), length 34 (x in 98..132)
    await page.evaluate(() => {
      window.__GAME__.setHour(15.2);
      window.__GAME__.teleportTo(107, 110, Math.PI * 0.5);
    });
    await waitForAdvancingFrames(page, 1, 5000);
    let chuaCauPeakY = 0;
    await page.keyboard.down('ShiftLeft');
    await page.keyboard.down('KeyW');
    const ccStart = Date.now();
    try {
      while (Date.now() - ccStart < 28000) {
        await waitForAdvancingFrames(page, 2, 6000);
        const p = await page.evaluate(() => window.__GAME__.getSnapshot().playerPos);
        if (p.y > chuaCauPeakY) chuaCauPeakY = p.y;
        if (p.x >= 117) break;
      }
    } finally {
      await page.keyboard.up('KeyW');
      await page.keyboard.up('ShiftLeft');
    }
    await waitForAdvancingFrames(page, 1, 5000);
    const chuaCauEnd = await page.evaluate(() => window.__GAME__.getSnapshot().playerPos);

    assert(
      chuaCauEnd.x >= 116 && chuaCauPeakY >= 4.2,
      `Expected walking across Chùa Cầu Hội An (peakY >= 4.2, x >= 116), got x=${chuaCauEnd.x.toFixed(2)}, peakY=${chuaCauPeakY.toFixed(2)}`,
      failures,
    );

    await page.evaluate(() => {
      window.__GAME__.teleportTo(96.8, 111.2, Math.atan2(118 - 96.8, 110 - 111.2));
    });
    await snapShot('05-chua-cau-bridge.png');

    report.steps.bridges = {
      cauDaReuSideJump: {
        start: bridgeJumpStart,
        landed: bridgeJumpBest,
        passed: bridgeJumpBest.y >= 3.2 && Math.abs(bridgeJumpBest.z - -255) < 2.8,
      },
      chuaCauHoiAn: {
        endPos: chuaCauEnd,
        peakY: Number(chuaCauPeakY.toFixed(3)),
      },
    };

    // =========================================================================
    // STEP 5: CRITICAL FIX — Enterable Interiors (06 & 07 + Temple & Nhà Rường)
    // =========================================================================
    console.error('[playtest] Step 5: Enterable Interiors');
    // 5A: Đình Làng Cổ (center (-55, 5.5, -274), south door z=-269.2, ramp to -266.0)
    await page.evaluate(() => {
      window.__GAME__.setHour(10.5);
      window.__GAME__.teleportTo(-55, -267.0, Math.PI);
    });
    await waitForAdvancingFrames(page, 1, 5000);
    const dinhRes = await walkForwardUntil(page, (s) => s.pos.z <= -271.2, { jog: true, maxMs: 10000 });
    assert(
      dinhRes.sheltered === true && Math.abs(dinhRes.pos.y - 5.5) < 0.15,
      `Expected sheltered inside Đình Làng Cổ at y=5.5, got sheltered=${dinhRes.sheltered}, pos=${JSON.stringify(dinhRes.pos)}`,
      failures,
    );
    await snapShot('06-dinh-lang-interior.png');

    // 5B: Quán Trọ Đêm Mưa (center (-25, 6.15, 146), south door z=150.8, ramp to 153.8)
    await page.evaluate(() => {
      window.__GAME__.setWeatherMood({ weather: 'rain', autoCycle: false });
      window.__GAME__.setHour(17.4);
      window.__GAME__.teleportTo(-25, 153.0, Math.PI);
    });
    await waitForAdvancingFrames(page, 2, 6000);
    const innRes = await walkForwardUntil(page, (s) => s.pos.z <= 148.5, { jog: true, maxMs: 10000 });
    assert(
      innRes.sheltered === true && Math.abs(innRes.pos.y - 6.15) < 0.15,
      `Expected sheltered inside Quán Trọ Đêm Mưa at y=6.15, got sheltered=${innRes.sheltered}, pos=${JSON.stringify(innRes.pos)}`,
      failures,
    );
    await snapShot('07-inn-rain-interior.png');

    await page.evaluate(() => {
      window.__GAME__.setWeatherMood({ weather: 'sunny', autoCycle: false });
      window.__GAME__.setHour(10.5);
    });

    // 5C: Chùa Cổ Đỉnh Mây (center (190, 25.7, -109), south door z=-104.4, ramp to -101.2)
    await page.evaluate(() => {
      window.__GAME__.teleportTo(190, -102.2, Math.PI);
    });
    await waitForAdvancingFrames(page, 1, 5000);
    const templeRes = await walkForwardUntil(page, (s) => s.pos.z <= -106.2, { jog: true, maxMs: 10000 });
    assert(
      templeRes.sheltered === true && Math.abs(templeRes.pos.y - 25.7) < 0.15,
      `Expected sheltered inside Chùa Cổ Đỉnh Mây at y=25.7, got sheltered=${templeRes.sheltered}, pos=${JSON.stringify(templeRes.pos)}`,
      failures,
    );

    // 5D: Nhà Rường Cố Đô (center (-95, 7.5, 61), south door z=65.4, ramp to 68.4)
    await page.evaluate(() => {
      window.__GAME__.teleportTo(-95, 67.6, Math.PI);
    });
    await waitForAdvancingFrames(page, 1, 5000);
    const nhaRuongRes = await walkForwardUntil(page, (s) => s.pos.z <= 63.4, { jog: true, maxMs: 10000 });
    assert(
      nhaRuongRes.sheltered === true && Math.abs(nhaRuongRes.pos.y - 7.5) < 0.15,
      `Expected sheltered inside Nhà Rường Cố Đô at y=7.5, got sheltered=${nhaRuongRes.sheltered}, pos=${JSON.stringify(nhaRuongRes.pos)}`,
      failures,
    );

    report.steps.interiors = {
      dinhLangCo: dinhRes,
      quanTroDemMua: innRes,
      chuaCoDinhMay: templeRes,
      nhaRuongCo: nhaRuongRes,
    };

    // =========================================================================
    // STEP 6: Vehicles, Iconic Regions & Mùa Nước Nổi (08, 09, 10, 11)
    // =========================================================================
    console.error('[playtest] Step 6: Vehicles, Regions & Flood');
    await page.evaluate(() => {
      window.__GAME__.unlockAllVehiclesForTest();
    });

    // 6A: Horse riding on Con Đường Thiên Lý near doi_lua_vang / lang_an_yen (08-horse-riding.png)
    const horseYaw = yawFacing(-48, -222, -140, -185);
    await page.evaluate((yaw) => {
      window.__GAME__.setHour(10.0);
      window.__GAME__.teleportTo(-48, -222, yaw);
    }, horseYaw);
    await waitForAdvancingFrames(page, 1, 5000);
    await page.keyboard.press('Digit2');
    await waitForAdvancingFrames(page, 1, 5000);
    const horseMove = await moveForwardDistance(page, 5.5, { jog: true, maxMs: 25000 });
    const horseAfter = await page.evaluate(() => ({
      mode: window.__GAME__.getVehicleMode(),
      pos: window.__GAME__.getSnapshot().playerPos,
    }));
    const horseDist = horseMove.dist;
    assert(horseAfter.mode === 'horse', `Expected 'horse' mode, got '${horseAfter.mode}'`, failures);
    assert(horseDist > 4.0, `Expected horse to gallop > 4.0m, moved ${horseDist.toFixed(2)}m`, failures);
    await snapShot('08-horse-riding.png');

    // 6B: Sailboat on Vịnh Biển Ngọc (40, 442+) (09-sailboat-bay.png)
    await page.evaluate(() => {
      window.__GAME__.setHour(11.2);
      window.__GAME__.teleportTo(46, 442, 0.22);
    });
    await waitForAdvancingFrames(page, 1, 5000);
    await page.keyboard.press('Digit5');
    await waitForAdvancingFrames(page, 1, 5000);
    const sailMove = await moveForwardDistance(page, 5.5, { jog: true, maxMs: 25000 });
    const sailAfter = await page.evaluate(() => ({
      mode: window.__GAME__.getVehicleMode(),
      pos: window.__GAME__.getSnapshot().playerPos,
    }));
    const sailDist = sailMove.dist;
    assert(sailAfter.mode === 'sailboat', `Expected 'sailboat' mode, got '${sailAfter.mode}'`, failures);
    assert(sailDist > 4.0, `Expected sailboat to sail > 4.0m in bay, moved ${sailDist.toFixed(2)}m`, failures);
    await snapShot('09-sailboat-bay.png');

    // 6C: Chợ Nổi Miền Tây (75, 290) — sampan floating ON water among the 5 fruit boats & cây bẹo (10-cho-noi.png)
    await page.keyboard.press('Digit4');
    await waitForAdvancingFrames(page, 1, 4000);
    const choNoiYaw = yawFacing(41, 300, 36, 286);
    await page.evaluate((yaw) => {
      window.__GAME__.setHour(10.8);
      window.__GAME__.teleportTo(41, 300, yaw);
    }, choNoiYaw);
    await snapShot('10-cho-noi.png');

    // 6D: Miếu Cổ Sương Mù (-255, -280) at dusk (18.6) with glowing shrine fireflies & Ông Địa (11-mieu-co-dusk.png)
    await page.keyboard.press('Digit1');
    await waitForAdvancingFrames(page, 1, 4000);
    await page.evaluate(() => {
      window.__GAME__.setHour(18.6);
      window.__GAME__.teleportTo(-255, -275.5, Math.PI);
    });
    await waitForAdvancingFrames(page, 2, 7000);
    const mieuInfo = await page.evaluate(() => {
      const ongDia = window.__GAME__.getNpcSnapshots().find((n) => n.id === 'ong_dia');
      return {
        timePhase: window.__GAME__.getTimePhase(),
        ongDiaPos: ongDia?.position ?? null,
      };
    });
    await snapShot('11-mieu-co-dusk.png');

    // 6E: Mùa Nước Nổi (flood) -> assert effectiveWaterLevel > 1.0 & sail sampan over flooded lowland (46, 294, terrY=0.39 -> submerged 1.06m!)
    await page.evaluate(() => {
      window.__GAME__.setHour(14.0);
      window.__GAME__.setWeatherMood({ weather: 'flood', autoCycle: false });
      window.__GAME__.teleportTo(46, 294, -0.35);
    });
    await waitForAdvancingFrames(page, 1, 6000);
    await page.keyboard.press('Digit4');
    await waitForAdvancingFrames(page, 1, 5000);
    const floodBefore = await page.evaluate(() => ({
      waterLevel: window.__GAME__.getEffectiveWaterLevel(),
      mode: window.__GAME__.getVehicleMode(),
      pos: window.__GAME__.getSnapshot().playerPos,
    }));
    const floodMove = await moveForwardDistance(page, 5.0, { jog: true, maxMs: 25000 });
    const floodAfter = await page.evaluate(() => ({
      waterLevel: window.__GAME__.getEffectiveWaterLevel(),
      pos: window.__GAME__.getSnapshot().playerPos,
    }));
    const floodSailDist = floodMove.dist;
    assert(
      floodBefore.waterLevel > 1.0,
      `Expected getEffectiveWaterLevel() > 1.0 during flood, got ${floodBefore.waterLevel}`,
      failures,
    );
    assert(
      floodSailDist > 3.5,
      `Expected sampan to sail cleanly over flooded lowlands > 3.5m, moved ${floodSailDist.toFixed(2)}m`,
      failures,
    );

    await page.evaluate(() => {
      window.__GAME__.setWeatherMood({ weather: 'sunny', autoCycle: false });
      window.__GAME__.setHour(10.4);
    });
    await page.keyboard.press('Digit1');
    await waitForAdvancingFrames(page, 1, 5000);

    report.steps.vehiclesAndRegions = {
      horse: { mode: horseAfter.mode, moveDist: Number(horseDist.toFixed(2)) },
      sailboat: { mode: sailAfter.mode, moveDist: Number(sailDist.toFixed(2)) },
      mieuCoDusk: mieuInfo,
      flood: {
        effectiveWaterLevel: floodBefore.waterLevel,
        sampanMoveDist: Number(floodSailDist.toFixed(2)),
        boatY: Number(floodAfter.pos.y.toFixed(2)),
      },
    };

    // =========================================================================
    // STEP 7: Lifestyle Activities & Sổ Tay Dư Địa Chí (12 & 13)
    // =========================================================================
    console.error('[playtest] Step 7: Lifestyle Activities & Journal');
    await page.evaluate(() => {
      window.__GAME__.teleportTo(150, -190, Math.PI);
    });
    await waitForAdvancingFrames(page, 1, 6000);

    // 7A: Trade ActivityModal -> capture 12-trade-modal.png -> Buy & Sell -> Escape
    const coinsBeforeTrade = await page.evaluate(() => window.__GAME__.getSnapshot().coins);
    await page.evaluate(() => window.__GAME__.openActivity('trade'));
    await page.waitForSelector('.lk-activity-panel .lk-trade-table', { state: 'visible', timeout: 8000 });
    await waitForAdvancingFrames(page, 3, 5000);
    await snapShot('12-trade-modal.png');

    await page.locator('.lk-trade-table button:not([disabled])', { hasText: /^Mua$/ }).first().click();
    await page.waitForTimeout(180);
    const afterBuy = await page.evaluate(() => {
      const s = window.__GAME__.getSnapshot();
      const totalGoods = Object.values(s.inventoryGoods).reduce((a, b) => a + (b || 0), 0);
      return { coins: s.coins, totalGoods };
    });
    assert(
      afterBuy.coins < coinsBeforeTrade && afterBuy.totalGoods >= 1,
      `Trade buy did not update coins/inventory: before=${coinsBeforeTrade}, after=${JSON.stringify(afterBuy)}`,
      failures,
    );

    await page.locator('.lk-trade-table button:not([disabled])', { hasText: /^Bán$/ }).first().click();
    await page.waitForTimeout(180);
    const afterSell = await page.evaluate(() => {
      const s = window.__GAME__.getSnapshot();
      const totalGoods = Object.values(s.inventoryGoods).reduce((a, b) => a + (b || 0), 0);
      return { coins: s.coins, totalGoods };
    });
    assert(
      afterSell.coins > afterBuy.coins && afterSell.totalGoods === afterBuy.totalGoods - 1,
      `Trade sell did not update coins/inventory: afterBuy=${JSON.stringify(afterBuy)}, afterSell=${JSON.stringify(afterSell)}`,
      failures,
    );

    await page.keyboard.press('Escape');
    await page.waitForTimeout(220);
    const modalAfterTradeEsc = await page.evaluate(() => window.__GAME__.getSnapshot().activeModal);
    assert(modalAfterTradeEsc === 'none', `Expected Escape from Trade -> 'none', got '${modalAfterTradeEsc}'`, failures);

    // 7B: Fortune (Xin Xăm) -> draw a slip -> verify rendered -> Escape
    await page.evaluate(() => window.__GAME__.openActivity('fortune'));
    await page.waitForSelector('.lk-fortune-wrap button', { state: 'visible', timeout: 6000 });
    await page.locator('.lk-fortune-wrap button').first().click();
    await page.waitForSelector('.lk-fortune-slip', { state: 'visible', timeout: 5000 });
    const fortuneRendered = await page.evaluate(() => ({
      num: document.querySelector('.lk-fortune-num')?.textContent?.trim() || '',
      tier: document.querySelector('.lk-fortune-tier')?.textContent?.trim() || '',
      title: document.querySelector('.lk-fortune-title')?.textContent?.trim() || '',
      verse: document.querySelector('.lk-fortune-verse')?.textContent?.trim() || '',
    }));
    assert(
      fortuneRendered.title.length > 0 && fortuneRendered.verse.length > 0,
      `Fortune slip did not render properly: ${JSON.stringify(fortuneRendered)}`,
      failures,
    );
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);

    // 7C: Cook -> cook a dish -> verify coins drop & dish count increases -> Escape
    const preCook = await page.evaluate(() => {
      const s = window.__GAME__.getSnapshot();
      const dishes = Object.values(s.inventoryDishes).reduce((a, b) => a + (b || 0), 0);
      return { coins: s.coins, dishes };
    });
    await page.evaluate(() => window.__GAME__.openActivity('cook'));
    await page.waitForSelector('.lk-activity-panel button', { state: 'visible', timeout: 6000 });
    await page.locator('.lk-activity-panel button:not([disabled])', { hasText: /Nấu/ }).first().click();
    await page.waitForTimeout(180);
    const postCook = await page.evaluate(() => {
      const s = window.__GAME__.getSnapshot();
      const dishes = Object.values(s.inventoryDishes).reduce((a, b) => a + (b || 0), 0);
      return { coins: s.coins, dishes };
    });
    assert(
      postCook.coins < preCook.coins && postCook.dishes === preCook.dishes + 1,
      `Cooking did not drop coins or increase dish count: pre=${JSON.stringify(preCook)}, post=${JSON.stringify(postCook)}`,
      failures,
    );
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);

    // 7D: Sketch current landmark with K -> verify sketch count increases!
    const preSketchCount = await page.evaluate(() => window.__GAME__.getSnapshot().sketchedLandmarks.length);
    await page.keyboard.press('KeyK');
    await waitForAdvancingFrames(page, 3, 5000);
    const postSketch = await page.evaluate(() => {
      const s = window.__GAME__.getSnapshot();
      return {
        sketchCount: s.sketchedLandmarks.length,
        sketchedLandmarks: [...s.sketchedLandmarks],
        caDaoCount: s.collectedCaDaoIds.length,
      };
    });
    assert(
      postSketch.sketchCount > preSketchCount,
      `Expected pressing K to increase sketch count from ${preSketchCount}, got ${postSketch.sketchCount}`,
      failures,
    );

    // 7E: Open Sổ Tay Dư Địa Chí (J) -> inspect all 5 tabs -> capture 13-journal-dudiachi.png
    await page.keyboard.press('KeyJ');
    await page.waitForFunction(() => window.__GAME__.getSnapshot().activeModal === 'journal', undefined, { timeout: 6000 });
    await waitForAdvancingFrames(page, 3, 5000);

    const tabCount = await page.locator('.lk-journal-panel .lk-tab-btn').count();
    const questsCards = await page.locator('.lk-journal-panel .lk-quest-card').count();

    await page.locator('.lk-journal-panel .lk-tab-btn', { hasText: 'Địa danh' }).click();
    await page.waitForTimeout(160);
    const landmarkCards = await page.locator('.lk-journal-panel .lk-landmark-card').count();

    await page.locator('.lk-journal-panel .lk-tab-btn', { hasText: 'Âm nhạc' }).click();
    await page.waitForTimeout(160);
    const musicText = await page.evaluate(() => document.querySelector('.lk-journal-panel')?.textContent || '');
    const hasJukeboxTracks =
      musicText.includes('Đàn Tranh Bắc Bộ') &&
      musicText.includes('Đờn Ca Tài Tử Nam Bộ');

    await page.locator('.lk-journal-panel .lk-tab-btn', { hasText: 'Ký họa & Ca dao' }).click();
    await page.waitForTimeout(200);
    const sketchTabText = await page.evaluate(() => document.querySelector('.lk-journal-panel')?.textContent || '');
    await snapShot('13-journal-dudiachi.png');

    assert(tabCount === 5, `Expected 5 tabs in Sổ Tay Dư Địa Chí, got ${tabCount}`, failures);
    assert(questsCards === 12, `Expected 12 quest cards in Journal, got ${questsCards}`, failures);
    assert(landmarkCards === 24, `Expected 24 landmark cards in Journal, got ${landmarkCards}`, failures);
    assert(hasJukeboxTracks, 'Journal Âm nhạc Jukebox missing regional music tracks', failures);
    assert(
      sketchTabText.includes('Chợ Phiên') || sketchTabText.includes('Ca dao'),
      'Journal Ký họa & Ca dao tab missing sketch/ca dao content',
      failures,
    );

    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);

    report.steps.lifestyleAndJournal = {
      trade: { beforeCoins: coinsBeforeTrade, afterBuy, afterSell, modalAfterTradeEsc },
      fortune: fortuneRendered,
      cook: { preCook, postCook },
      sketch: postSketch,
      journal: { tabCount, questsCards, landmarkCards, hasJukeboxTracks },
    };

    // =========================================================================
    // STEP 8: World Map 1200m (M) (14-world-map-1200m.png)
    // =========================================================================
    console.error('[playtest] Step 8: World Map 1200m');
    const activeMarkersCount = await page.evaluate(() => window.__GAME__.getActiveGuideMarkers().length);
    await page.keyboard.press('KeyM');
    await page.waitForFunction(() => window.__GAME__.getSnapshot().activeModal === 'map', undefined, { timeout: 6000 });
    await waitForAdvancingFrames(page, 1, 6000);
    await page.waitForTimeout(220);

    const mapAudit = await page.evaluate(() => {
      const panel = document.querySelector('.lk-map-panel');
      const text = panel?.textContent || '';
      const has24 = /\/\s*24/.test(text);
      const canvasEl = panel?.querySelector('canvas');
      return {
        has24,
        canvasW: canvasEl?.width ?? 0,
        canvasH: canvasEl?.height ?? 0,
      };
    });
    assert(mapAudit.has24 && mapAudit.canvasW > 200, `World Map audit failed: ${JSON.stringify(mapAudit)}`, failures);
    await snapShot('14-world-map-1200m.png');

    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    const modalAfterMapEsc = await page.evaluate(() => window.__GAME__.getSnapshot().activeModal);
    assert(modalAfterMapEsc === 'none', `Expected Escape from World Map -> 'none', got '${modalAfterMapEsc}'`, failures);

    report.steps.worldMap = { activeMarkersCount, ...mapAudit, modalAfterMapEsc };

    // =========================================================================
    // STEP 9: Regression Checks (V toggle, Solid Walls, Audio, Save v3, WebGL, 1024x600)
    // =========================================================================
    console.error('[playtest] Step 9: Regressions & Legacy Migrations');
    await page.evaluate(() => {
      window.__GAME__.setHour(10.0);
      window.__GAME__.teleportTo(0, -230, Math.PI);
    });
    await waitForAdvancingFrames(page, 1, 5000);
    const modeBeforeV = await page.evaluate(() => window.__GAME__.getCameraMode());
    const reticleBeforeV = await isReticleVisible(page);
    await page.keyboard.press('KeyV');
    await waitForAdvancingFrames(page, 1, 5000);
    const modeInFp = await page.evaluate(() => window.__GAME__.getCameraMode());
    const reticleInFp = await isReticleVisible(page);
    await page.keyboard.press('KeyV');
    await waitForAdvancingFrames(page, 1, 5000);
    const modeBackTp = await page.evaluate(() => window.__GAME__.getCameraMode());
    const reticleBackTp = await isReticleVisible(page);

    assert(modeBeforeV === 'third_person' && reticleBeforeV === false, 'Initial TP camera / reticle check failed', failures);
    assert(modeInFp === 'first_person' && reticleInFp === true, `FP toggle failed: mode=${modeInFp}, reticle=${reticleInFp}`, failures);
    assert(modeBackTp === 'third_person' && reticleBackTp === false, `Back-to-TP toggle failed: mode=${modeBackTp}, reticle=${reticleBackTp}`, failures);

    // 9B: Solid Wall Collision (circle house col_village_house_nw (-19,-252,r=3.8) + box wall DINH_LANG SW wall)
    await page.evaluate(() => {
      window.__GAME__.teleportTo(-19, -247.3, Math.PI);
    });
    await waitForAdvancingFrames(page, 1, 5000);
    await holdForward(page, 850, true);
    const houseWallPos = await page.evaluate(() => window.__GAME__.getSnapshot().playerPos);
    const houseWallDist = Math.hypot(houseWallPos.x - -19, houseWallPos.z - -252);
    const houseMinDist = 3.8 + 0.48 - 0.12;
    assert(
      houseWallDist >= houseMinDist,
      `Player penetrated solid building col_village_house_nw! dist=${houseWallDist.toFixed(2)}m < ${houseMinDist.toFixed(2)}m`,
      failures,
    );

    // Solid Box Wall: Đình Làng Cổ south-west wall
    await page.evaluate(() => {
      window.__GAME__.teleportTo(-59.0, -267.8, Math.PI);
    });
    await waitForAdvancingFrames(page, 1, 5000);
    await holdForward(page, 850, true);
    const dinhWallPos = await page.evaluate(() => window.__GAME__.getSnapshot().playerPos);
    const penetratedDinhWall = dinhWallPos.x < -57.2 && dinhWallPos.z < -269.0;
    assert(
      !penetratedDinhWall,
      `Player penetrated solid box wall of Đình Làng Cổ! pos=(${dinhWallPos.x.toFixed(2)}, ${dinhWallPos.z.toFixed(2)})`,
      failures,
    );

    // 9C: Audio AnalyserNode (unlocked, activePeak > 0, mute ~0, unmute > 0)
    const audioUnlocked = await page.evaluate(() => window.__GAME__.isAudioUnlocked());
    let activeEnergy = await samplePeakAudioEnergy(page, 600, 35);
    await page.keyboard.press('Escape');
    await page.waitForSelector('#chk-mute-audio', { state: 'visible', timeout: 6000 });
    if (activeEnergy.peak <= 0.0001) {
      activeEnergy = await samplePeakAudioEnergy(page, 500, 30);
    }
    await page.locator('#chk-mute-audio').check();
    await page.waitForTimeout(380);
    const mutedEnergy = await samplePeakAudioEnergy(page, 320, 35);
    await page.locator('#chk-mute-audio').uncheck();
    await page.waitForTimeout(260);
    await page.locator('#btn-resume').click();
    await page.waitForFunction(() => window.__GAME__.getSnapshot().activeModal === 'none', undefined, { timeout: 6000 });
    const unmutedEnergy = await samplePeakAudioEnergy(page, 550, 35);

    assert(audioUnlocked === true, 'Expected Web Audio unlocked === true', failures);
    assert(activeEnergy.peak > 0.0001, `Expected active audio peak > 0, got ${activeEnergy.peak}`, failures);
    assert(mutedEnergy.peak < 0.002, `Expected muted audio peak near 0, got ${mutedEnergy.peak}`, failures);
    assert(unmutedEnergy.peak > 0.0001, `Expected unmuted audio peak > 0, got ${unmutedEnergy.peak}`, failures);

    // 9D: Save v3 + Reload + Continue Persistence
    await page.evaluate(() => {
      window.__GAME__.teleportTo(0, -231, Math.PI);
    });
    await waitForAdvancingFrames(page, 3, 5000);
    const preSave = await page.evaluate(() => {
      const ok = window.__GAME__.saveNow();
      const s = window.__GAME__.getSnapshot();
      const raw = localStorage.getItem('lu_khach_co_huong_save');
      const parsed = raw ? JSON.parse(raw) : null;
      return {
        savedOk: ok,
        storedVersion: parsed?.version ?? null,
        coins: s.coins,
        sketches: [...s.sketchedLandmarks],
        unlockedVehicles: [...s.unlockedVehicles],
        discoveredCount: s.discoveredLandmarks.length,
        playerPos: s.playerPos,
      };
    });
    assert(preSave.savedOk === true && preSave.storedVersion === 3, `Expected v3 save, got ${JSON.stringify(preSave)}`, failures);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.__GAME__), undefined, { timeout: 25000 });
    await page.waitForSelector('#btn-continue', { state: 'visible', timeout: 12000 });
    const continueEnabled = await page.locator('#btn-continue').isEnabled();
    assert(continueEnabled === true, '#btn-continue should be enabled after v3 save', failures);
    await page.locator('#btn-continue').click();
    await page.waitForFunction(() => window.__GAME__.getSnapshot().started === true, undefined, { timeout: 12000 });
    await waitForAdvancingFrames(page, 4, 8000);

    const postReload = await page.evaluate(() => {
      const s = window.__GAME__.getSnapshot();
      return {
        coins: s.coins,
        sketches: [...s.sketchedLandmarks],
        unlockedVehicles: [...s.unlockedVehicles],
        discoveredCount: s.discoveredLandmarks.length,
        playerPos: s.playerPos,
      };
    });
    const reloadPosDelta = Math.hypot(
      postReload.playerPos.x - preSave.playerPos.x,
      postReload.playerPos.z - preSave.playerPos.z,
    );
    assert(postReload.coins === preSave.coins, `Coins mismatch after Continue: ${preSave.coins} -> ${postReload.coins}`, failures);
    assert(postReload.sketches.length === preSave.sketches.length, `Sketches mismatch after Continue`, failures);
    assert(postReload.unlockedVehicles.length === preSave.unlockedVehicles.length, `Vehicles mismatch after Continue`, failures);
    assert(reloadPosDelta < 1.5, `Position delta > 1.5m after Continue: ${reloadPosDelta.toFixed(2)}m`, failures);

    // 9E: WebGL Context Loss & Restore
    const ctxResult = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const canvas = document.getElementById('game-canvas');
          const g = window.__GAME__;
          const gl = g.renderer.getContext();
          const ext = gl.getExtension('WEBGL_lose_context');
          if (!ext) {
            resolve({ ok: false, reason: 'WEBGL_lose_context unavailable' });
            return;
          }
          let lostFired = false;
          let restoredFired = false;
          const timer = setTimeout(() => {
            resolve({ ok: false, lostFired, restoredFired, reason: 'timeout' });
          }, 8000);

          canvas.addEventListener(
            'webglcontextlost',
            () => {
              lostFired = true;
              setTimeout(() => ext.restoreContext(), 0);
            },
            { once: true },
          );
          canvas.addEventListener(
            'webglcontextrestored',
            () => {
              restoredFired = true;
              clearTimeout(timer);
              resolve({ ok: true, lostFired, restoredFired });
            },
            { once: true },
          );
          ext.loseContext();
        }),
    );
    const restoredFrames = await waitForAdvancingFrames(page, 4, 12000);
    assert(ctxResult.ok && ctxResult.lostFired && ctxResult.restoredFired, `WebGL context restore failed: ${JSON.stringify(ctxResult)}`, failures);
    assert(restoredFrames.ok && restoredFrames.calls > 0, 'WebGL did not resume frames after restore', failures);

    // 9F: Responsive 1024x600 Compact HUD Check (15-compact-1024x600.png)
    await page.setViewportSize({ width: 1024, height: 600 });
    await waitForAdvancingFrames(page, 4, 7000);
    await page.waitForTimeout(350);

    const compactLayout = await page.evaluate(() => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const selectors = [
        '.lk-top-left',
        '.lk-top-center',
        '.lk-top-right',
        '#hud-lunar-chip',
        '#hud-coins',
        '.lk-stamina-wrap',
        '#btn-camera-mode',
        '#vehicle-strip',
        '.lk-bottom-right-hints',
      ];
      const boxes = {};
      const clipped = [];

      for (const sel of selectors) {
        const el = document.querySelector(sel);
        if (!el) continue;
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        boxes[sel] = {
          left: Math.round(r.left),
          top: Math.round(r.top),
          right: Math.round(r.right),
          bottom: Math.round(r.bottom),
          width: Math.round(r.width),
          height: Math.round(r.height),
        };
        if (r.left < -1 || r.top < -1 || r.right > vw + 1 || r.bottom > vh + 1) {
          clipped.push({ sel, box: boxes[sel] });
        }
      }

      const overlapPairs = [];
      const topLevelGroups = [
        '.lk-top-left',
        '.lk-top-center',
        '.lk-top-right',
        '#vehicle-strip',
        '.lk-bottom-right-hints',
      ];
      for (let i = 0; i < topLevelGroups.length; i++) {
        for (let j = i + 1; j < topLevelGroups.length; j++) {
          const a = boxes[topLevelGroups[i]];
          const b = boxes[topLevelGroups[j]];
          if (!a || !b) continue;
          const overlaps = !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
          if (overlaps) overlapPairs.push([topLevelGroups[i], topLevelGroups[j]]);
        }
      }

      const camBtnText = document.getElementById('btn-camera-mode')?.textContent?.trim() || '';
      return { vw, vh, camBtnText, boxes, clipped, overlapPairs };
    });

    assert(Boolean(compactLayout.boxes['#btn-camera-mode']), '#btn-camera-mode not visible at 1024x600', failures);
    assert(Boolean(compactLayout.boxes['#vehicle-strip']), '#vehicle-strip not visible at 1024x600', failures);
    assert(Boolean(compactLayout.boxes['#hud-lunar-chip']), '#hud-lunar-chip not visible at 1024x600', failures);
    assert(Boolean(compactLayout.boxes['#hud-coins']), '#hud-coins not visible at 1024x600', failures);
    assert(compactLayout.clipped.length === 0, `HUD clipped at 1024x600: ${JSON.stringify(compactLayout.clipped)}`, failures);
    assert(compactLayout.overlapPairs.length === 0, `HUD overlap at 1024x600: ${JSON.stringify(compactLayout.overlapPairs)}`, failures);
    await snapShot('15-compact-1024x600.png');

    // Close main context before isolated legacy migration tests (prevents SwiftShader contention)
    await context.close();

    // 9G: Legacy v1 -> v3 Migration Test
    const runLegacyMigrationTest = async (label, payload) => {
      const mCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      try {
        const mPage = await mCtx.newPage();
        attachErrorListeners(mPage, `[${label}] `, errorBuckets);
        await mPage.addInitScript((seed) => {
          if (!window.localStorage.getItem('__legacy_seeded')) {
            window.localStorage.setItem('lu_khach_co_huong_save', JSON.stringify(seed));
            window.localStorage.setItem('__legacy_seeded', '1');
          }
        }, payload);

        await mPage.goto(url, { waitUntil: 'domcontentloaded' });
        await mPage.waitForFunction(() => Boolean(window.__GAME__), undefined, { timeout: 25000 });
        await mPage.waitForSelector('#btn-continue', { state: 'visible', timeout: 12000 });
        await mPage.locator('#btn-continue').click();
        await mPage.waitForFunction(() => window.__GAME__.getSnapshot().started === true, undefined, { timeout: 12000 });
        await waitForAdvancingFrames(mPage, 3, 10000);

        return await mPage.evaluate(() => {
          const s = window.__GAME__.getSnapshot();
          window.__GAME__.saveNow();
          const upgraded = JSON.parse(localStorage.getItem('lu_khach_co_huong_save') || '{}');
          return {
            playerPos: s.playerPos,
            questsCount: Object.keys(s.quests).length,
            qTeaStatus: s.quests.q_tea?.status,
            qCourierStatus: s.quests.q_courier_letter?.status,
            coins: s.coins,
            unlockedVehicles: [...s.unlockedVehicles],
            bellRungCount: s.bellRungCount,
            upgradedVersion: upgraded.version,
          };
        });
      } finally {
        await mCtx.close().catch(() => {});
      }
    };

    const v1Migrated = await runLegacyMigrationTest('v1->v3', {
      version: 1,
      savedAt: '2026-01-01T00:00:00.000Z',
      playerPos: { x: 4, y: 4.2, z: 6 },
      playerYaw: 3.14,
      hour: 11.5,
      discoveredLandmarks: ['lang_an_yen', 'cau_da_reu'],
      collectedIds: ['col_sen_1'],
      litLanternIds: ['lantern_wharf_1'],
      bellRungCount: 2,
      beaconLit: false,
      quests: {
        q_tea: { id: 'q_tea', status: 'active', objectives: [] },
        q_wharf: { id: 'q_wharf', status: 'available', objectives: [] },
        q_bamboo: { id: 'q_bamboo', status: 'available', objectives: [] },
        q_temple: { id: 'q_temple', status: 'available', objectives: [] },
        q_summit: { id: 'q_summit', status: 'available', objectives: [] },
        q_conquer: { id: 'q_conquer', status: 'active', objectives: [] },
      },
      dialogueVars: { greeted_bac_nam: true },
      audio: { master: 0.8, music: 0.6, ambience: 0.7, sfx: 0.8, ui: 0.7, muted: false },
      photosTaken: 1,
      playTimeSec: 120,
      npcChatsWitnessed: 3,
    });

    const v2Migrated = await runLegacyMigrationTest('v2->v3', {
      version: 2,
      savedAt: '2026-06-01T00:00:00.000Z',
      playerPos: { x: 2, y: 4.2, z: 8 },
      playerYaw: 3.14,
      cameraMode: 'third_person',
      hour: 10.0,
      discoveredLandmarks: ['lang_an_yen', 'cho_phien'],
      collectedIds: ['col_sen_1'],
      litLanternIds: [],
      bellRungCount: 1,
      beaconLit: false,
      incenseLitCount: 1,
      drumsPlayedCount: 2,
      wishesMadeCount: 1,
      poemsReadCount: 1,
      seatsRestedCount: 2,
      quests: {
        q_tea: { id: 'q_tea', status: 'active', objectives: [] },
        q_wharf: { id: 'q_wharf', status: 'available', objectives: [] },
        q_bamboo: { id: 'q_bamboo', status: 'available', objectives: [] },
        q_temple: { id: 'q_temple', status: 'available', objectives: [] },
        q_summit: { id: 'q_summit', status: 'available', objectives: [] },
        q_conquer: { id: 'q_conquer', status: 'active', objectives: [] },
        q_market: { id: 'q_market', status: 'available', objectives: [] },
        q_blossom: { id: 'q_blossom', status: 'available', objectives: [] },
      },
      dialogueVars: { greeted_bac_nam: true },
      audio: { master: 0.8, music: 0.6, ambience: 0.7, sfx: 0.8, ui: 0.7, muted: false },
      photosTaken: 2,
      playTimeSec: 240,
      npcChatsWitnessed: 5,
    });

    assert(v1Migrated.upgradedVersion === 3, `v1->v3 did not upgrade to version 3: ${JSON.stringify(v1Migrated)}`, failures);
    assert(v1Migrated.questsCount === 12 && v1Migrated.qTeaStatus === 'active', `v1->v3 quests invalid: ${JSON.stringify(v1Migrated)}`, failures);
    assert(v1Migrated.playerPos.z < -200, `v1->v3 did not translate legacy lang_an_yen Z coord: ${JSON.stringify(v1Migrated.playerPos)}`, failures);
    assert(v1Migrated.bellRungCount === 2, `v1->v3 lost bellRungCount: ${v1Migrated.bellRungCount}`, failures);

    assert(v2Migrated.upgradedVersion === 3, `v2->v3 did not upgrade to version 3: ${JSON.stringify(v2Migrated)}`, failures);
    assert(v2Migrated.questsCount === 12 && v2Migrated.qTeaStatus === 'active', `v2->v3 quests invalid: ${JSON.stringify(v2Migrated)}`, failures);
    assert(v2Migrated.playerPos.z < -200, `v2->v3 did not translate legacy lang_an_yen Z coord: ${JSON.stringify(v2Migrated.playerPos)}`, failures);

    report.steps.regressions = {
      cameraToggle: { modeBeforeV, reticleBeforeV, modeInFp, reticleInFp, modeBackTp, reticleBackTp },
      solidWalls: {
        houseWallDist: Number(houseWallDist.toFixed(3)),
        houseMinDist: Number(houseMinDist.toFixed(3)),
        dinhWallPos,
        penetratedDinhWall,
      },
      audioProbe: {
        unlocked: audioUnlocked,
        activePeak: Number(activeEnergy.peak.toFixed(6)),
        mutedPeak: Number(mutedEnergy.peak.toFixed(6)),
        unmutedPeak: Number(unmutedEnergy.peak.toFixed(6)),
      },
      saveV3: { preSave, postReload, reloadPosDelta: Number(reloadPosDelta.toFixed(3)) },
      legacyMigrations: { v1ToV3: v1Migrated, v2ToV3: v2Migrated },
      webglContextRestore: { ...ctxResult, framesAfterRestore: restoredFrames },
      compact1024x600: compactLayout,
    };

    // Final Zero-Error Assertions
    assert(errorBuckets.pageErrors.length === 0, `Page errors: ${errorBuckets.pageErrors.join(' | ')}`, failures);
    assert(errorBuckets.consoleErrors.length === 0, `Console errors: ${errorBuckets.consoleErrors.join(' | ')}`, failures);
    assert(errorBuckets.httpErrors.length === 0, `HTTP 4xx/5xx errors: ${JSON.stringify(errorBuckets.httpErrors)}`, failures);
    assert(errorBuckets.failedRequests.length === 0, `Failed requests: ${JSON.stringify(errorBuckets.failedRequests)}`, failures);
    assert(errorBuckets.externalRequests.length === 0, `External network requests: ${JSON.stringify(errorBuckets.externalRequests)}`, failures);

    report.passed = failures.length === 0;
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(() => resolve()));
  }

  console.log(JSON.stringify(report, null, 2));
  process.exit(report.passed ? 0 : 1);
}

runPlaytest().catch((err) => {
  console.error(JSON.stringify({ fatalError: err?.stack || String(err) }, null, 2));
  process.exit(1);
});
