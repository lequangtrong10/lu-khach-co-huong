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

async function waitForAdvancingFrames(page, minDelta = 3, timeoutMs = 12000) {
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

async function holdForward(page, durationMs = 1200, jog = false) {
  if (jog) await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyW');
  const start = Date.now();
  // Ensure at least durationMs elapsed AND multiple rendered frames ticked under SwiftShader
  await waitForAdvancingFrames(page, 6, Math.max(5000, durationMs + 3500));
  const remaining = durationMs - (Date.now() - start);
  if (remaining > 0) {
    await page.waitForTimeout(remaining);
  }
  await page.keyboard.up('KeyW');
  if (jog) await page.keyboard.up('ShiftLeft');
  await waitForAdvancingFrames(page, 2, 4000);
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

async function runPlaytest() {
  const { outDir } = parseArgs(process.argv.slice(2));
  fs.mkdirSync(outDir, { recursive: true });

  if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    throw new Error(`dist/index.html not found at ${DIST_DIR}. Run npm run build first.`);
  }

  const failures = [];
  const pageErrors = [];
  const consoleErrors = [];
  const httpErrors = [];
  const failedRequests = [];
  const externalRequests = [];
  const screenshots = {};

  const report = {
    startedAt: new Date().toISOString(),
    expansion: '2.0-Dai-Thung-Lung',
    browserExecutable: null,
    viewport: '1280x720',
    outDir,
    steps: {},
    errors: {
      pageErrors,
      consoleErrors,
      httpErrors,
      failedRequests,
      externalRequests,
    },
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

    page.on('pageerror', (err) => {
      pageErrors.push(err.message || String(err));
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        const locUrl = msg.location()?.url || '';
        if (!isHarmlessFaviconMessage(text) && !isHarmlessFaviconMessage(locUrl)) {
          consoleErrors.push(locUrl ? `${text} (${locUrl})` : text);
        }
      }
    });
    page.on('response', (res) => {
      if (res.status() >= 400 && !isHarmlessFaviconMessage(res.url())) {
        httpErrors.push({ url: res.url(), status: res.status() });
      }
    });
    page.on('request', (req) => {
      const reqUrl = req.url();
      if (!isAllowedOfflineUrl(reqUrl)) {
        externalRequests.push({ url: reqUrl, resourceType: req.resourceType() });
      }
    });
    page.on('requestfailed', (req) => {
      const reqUrl = req.url();
      if (!isHarmlessFaviconMessage(reqUrl)) {
        failedRequests.push({
          url: reqUrl,
          error: req.failure()?.errorText || 'unknown',
        });
      }
    });

    const snapShot = async (filename) => {
      await waitForAdvancingFrames(page, 2, 6000);
      const full = path.join(outDir, filename);
      await page.screenshot({ path: full });
      screenshots[filename] = full;
      return full;
    };

    // =========================================================================
    // STEP 1: Scale & Counts Audit + Title Screen (01-title.png)
    // =========================================================================
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.__GAME__), undefined, { timeout: 20000 });
    await page.waitForSelector('#btn-start-new', { state: 'visible', timeout: 12000 });

    const titleFrames = await waitForAdvancingFrames(page, 4, 12000);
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
        landmarkCount: g.getLandmarkCount(),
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
    assert(audit.npcCount === 50, `Expected npcCount === 50, got ${audit.npcCount}`, failures);
    assert(audit.landmarkCount === 10, `Expected landmarkCount === 10, got ${audit.landmarkCount}`, failures);
    assert(audit.colliderCount > 700, `Expected colliderCount > 700, got ${audit.colliderCount}`, failures);
    assert(audit.colorMapsNotSRGB.length === 0, `Non-sRGB color maps: ${JSON.stringify(audit.colorMapsNotSRGB.slice(0, 5))}`, failures);
    assert(audit.shadowMapEnabled === true, 'Expected shadowMapEnabled === true', failures);
    assert(audit.toneMapping === 4, `Expected toneMapping === 4 (ACESFilmic), got ${audit.toneMapping}`, failures);
    assert(audit.calls > 0 && audit.lights > 0 && audit.shadowCasters > 0, 'Renderer metrics invalid on title screen', failures);

    await snapShot('01-title.png');
    report.steps.scaleAudit = { frames: titleFrames, audit };

    // =========================================================================
    // STEP 2: Start Game & Opening Living Village (02-village-npc-chatter.png)
    // =========================================================================
    await page.locator('#btn-start-new').click();
    await page.waitForFunction(() => window.__GAME__.getSnapshot().started === true, undefined, { timeout: 10000 });
    await waitForAdvancingFrames(page, 4, 8000);

    let npcChatterFound = null;
    const chatterStart = Date.now();
    while (Date.now() - chatterStart < 18000) {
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
    await snapShot('02-village-npc-chatter.png');
    report.steps.openingVillage = {
      waitMs: Date.now() - chatterStart,
      activeConversations: npcChatterFound?.convs ?? [],
      visibleBubbles: npcChatterFound?.visibleBubbles ?? [],
    };

    // =========================================================================
    // STEP 3: First-Person & Third-Person Toggle (V) (03-first-person-village.png)
    // =========================================================================
    const modeBeforeV = await page.evaluate(() => window.__GAME__.getCameraMode());
    const reticleBeforeV = await isReticleVisible(page);
    assert(modeBeforeV === 'third_person', `Expected initial cameraMode 'third_person', got '${modeBeforeV}'`, failures);
    assert(reticleBeforeV === false, 'Expected #fp-reticle hidden in third_person', failures);

    // Position on village square facing north toward houses, banyan & NPCs
    await page.evaluate(() => {
      window.__GAME__.setHour(9.5);
      window.__GAME__.teleportTo(0, 10, Math.PI);
    });
    await waitForAdvancingFrames(page, 3, 5000);

    await page.keyboard.press('KeyV');
    await waitForAdvancingFrames(page, 3, 5000);

    const fpState = await page.evaluate(() => ({
      mode: window.__GAME__.getCameraMode(),
      btnText: document.getElementById('btn-camera-mode')?.textContent?.trim() || '',
      posBefore: window.__GAME__.getSnapshot().playerPos,
    }));
    const reticleInFp = await isReticleVisible(page);
    assert(fpState.mode === 'first_person', `Expected 'first_person' after V, got '${fpState.mode}'`, failures);
    assert(reticleInFp === true, 'Expected #fp-reticle visible in first_person', failures);

    // Walk forward briefly in first-person with held W
    await holdForward(page, 700, false);
    const posAfterFpWalk = await page.evaluate(() => window.__GAME__.getSnapshot().playerPos);
    const fpWalkDist = Math.hypot(
      posAfterFpWalk.x - fpState.posBefore.x,
      posAfterFpWalk.z - fpState.posBefore.z,
    );
    assert(fpWalkDist > 0.6, `Expected first-person forward walk > 0.6m, got ${fpWalkDist.toFixed(2)}m`, failures);

    await snapShot('03-first-person-village.png');

    // Toggle back to third-person via V
    await page.keyboard.press('KeyV');
    await waitForAdvancingFrames(page, 3, 5000);
    const modeAfterSecondV = await page.evaluate(() => window.__GAME__.getCameraMode());
    const reticleAfterSecondV = await isReticleVisible(page);
    assert(modeAfterSecondV === 'third_person', `Expected 'third_person' after second V, got '${modeAfterSecondV}'`, failures);
    assert(reticleAfterSecondV === false, 'Expected #fp-reticle hidden after switching back to third_person', failures);

    report.steps.cameraToggle = {
      modeBeforeV,
      reticleBeforeV,
      fpMode: fpState.mode,
      fpBtnText: fpState.btnText,
      reticleInFp,
      fpWalkDist: Number(fpWalkDist.toFixed(2)),
      modeAfterSecondV,
      reticleAfterSecondV,
    };

    // =========================================================================
    // STEP 4: SOLID Obstacle Collision Test (House wall, Banyan trunk, Well, Box Wall)
    // =========================================================================
    // 4A: Village Tea House (col_village_house_ne at (18, -12), r = 4.2, player r = 0.48 -> minDist = 4.68)
    const houseCenter = { x: 18, z: -12, r: 4.2 };
    await page.evaluate(({ cx, cz }) => {
      // Place directly south of house facing straight north into its wall
      window.__GAME__.teleportTo(cx, cz + 5.2, Math.PI);
    }, { cx: houseCenter.x, cz: houseCenter.z });
    await waitForAdvancingFrames(page, 3, 5000);
    const houseBefore = await page.evaluate(() => window.__GAME__.getSnapshot().playerPos);
    await holdForward(page, 1250, true);
    const houseAfter = await page.evaluate(() => window.__GAME__.getSnapshot().playerPos);
    const houseDistAfter = Math.hypot(houseAfter.x - houseCenter.x, houseAfter.z - houseCenter.z);
    const houseMinAllowed = houseCenter.r + 0.48 - 0.12;
    assert(
      houseDistAfter >= houseMinAllowed,
      `Player penetrated col_village_house_ne! dist=${houseDistAfter.toFixed(2)}m < ${houseMinAllowed.toFixed(2)}m`,
      failures,
    );

    // 4B: Ancient Banyan Tree Trunk (col_village_banyan at (12, 4), r = 2.2, minDist = 2.68)
    const banyanCenter = { x: 12, z: 4, r: 2.2 };
    await page.evaluate(({ cx, cz }) => {
      window.__GAME__.teleportTo(cx, cz + 3.1, Math.PI);
    }, { cx: banyanCenter.x, cz: banyanCenter.z });
    await waitForAdvancingFrames(page, 3, 5000);
    const banyanBefore = await page.evaluate(() => window.__GAME__.getSnapshot().playerPos);
    await holdForward(page, 1250, true);
    const banyanAfter = await page.evaluate(() => window.__GAME__.getSnapshot().playerPos);
    const banyanDistAfter = Math.hypot(banyanAfter.x - banyanCenter.x, banyanAfter.z - banyanCenter.z);
    const banyanMinAllowed = banyanCenter.r + 0.48 - 0.12;
    assert(
      banyanDistAfter >= banyanMinAllowed,
      `Player penetrated col_village_banyan! dist=${banyanDistAfter.toFixed(2)}m < ${banyanMinAllowed.toFixed(2)}m`,
      failures,
    );

    // 4C: Village Stone Well (WELL_POSITION (-4, -12), r = 1.35, minDist = 1.83)
    const wellCenter = { x: -4, z: -12, r: 1.35 };
    await page.evaluate(({ cx, cz }) => {
      window.__GAME__.teleportTo(cx, cz + 2.3, Math.PI);
    }, { cx: wellCenter.x, cz: wellCenter.z });
    await waitForAdvancingFrames(page, 3, 5000);
    const wellBefore = await page.evaluate(() => window.__GAME__.getSnapshot().playerPos);
    await holdForward(page, 1250, true);
    const wellAfter = await page.evaluate(() => window.__GAME__.getSnapshot().playerPos);
    const wellDistAfter = Math.hypot(wellAfter.x - wellCenter.x, wellAfter.z - wellCenter.z);
    const wellMinAllowed = wellCenter.r + 0.48 - 0.12;
    assert(
      wellDistAfter >= wellMinAllowed,
      `Player penetrated col_village_well! dist=${wellDistAfter.toFixed(2)}m < ${wellMinAllowed.toFixed(2)}m`,
      failures,
    );

    // 4D: Temple Solid South-West Box Wall (interior_temple_hall_wall_sw: z=134.5, halfD=0.35 -> south face at z=134.85, x in [142.5, 146.3])
    await page.evaluate(() => {
      window.__GAME__.teleportTo(144.4, 136.0, Math.PI);
    });
    await waitForAdvancingFrames(page, 3, 5000);
    const boxWallBefore = await page.evaluate(() => window.__GAME__.getSnapshot().playerPos);
    await holdForward(page, 1250, true);
    const boxWallAfter = await page.evaluate(() => window.__GAME__.getSnapshot().playerPos);
    // Player should stay south of z=134.85 + 0.48 - 0.15 = 135.18 (unless slid horizontally past x=146.3 doorway)
    const penetratedWall = boxWallAfter.x < 146.1 && boxWallAfter.z < 135.0;
    assert(
      !penetratedWall,
      `Player penetrated temple south-west box wall! pos=(${boxWallAfter.x.toFixed(2)}, ${boxWallAfter.z.toFixed(2)})`,
      failures,
    );

    report.steps.solidCollisions = {
      teaHouse: {
        before: houseBefore,
        after: houseAfter,
        distAfter: Number(houseDistAfter.toFixed(3)),
        minAllowed: Number(houseMinAllowed.toFixed(3)),
      },
      banyanTree: {
        before: banyanBefore,
        after: banyanAfter,
        distAfter: Number(banyanDistAfter.toFixed(3)),
        minAllowed: Number(banyanMinAllowed.toFixed(3)),
      },
      villageWell: {
        before: wellBefore,
        after: wellAfter,
        distAfter: Number(wellDistAfter.toFixed(3)),
        minAllowed: Number(wellMinAllowed.toFixed(3)),
      },
      templeBoxWall: {
        before: boxWallBefore,
        after: boxWallAfter,
        penetrated: penetratedWall,
      },
    };

    // =========================================================================
    // STEP 5: Walk-In Enterable Temple + Sit on Cushion (04 & 05)
    // =========================================================================
    // TEMPLE_INTERIOR_SPEC: center (148, 25.8, 130), halfW 5.5, halfD 4.5, south door z=134.5, ramp z=134.5..137.5
    await page.evaluate(() => {
      window.__GAME__.setHour(10.2);
      window.__GAME__.teleportTo(148, 138.0, Math.PI);
    });
    await waitForAdvancingFrames(page, 3, 5000);
    const templeStartPos = await page.evaluate(() => window.__GAME__.getSnapshot().playerPos);

    // Hold real W to walk UP the stone steps and THROUGH the 3.4m south doorway into the hall
    await page.keyboard.down('ShiftLeft');
    await page.keyboard.down('KeyW');
    let templeWalkPos = templeStartPos;
    const enterStart = Date.now();
    while (Date.now() - enterStart < 12000) {
      await waitForAdvancingFrames(page, 2, 4000);
      templeWalkPos = await page.evaluate(() => window.__GAME__.getSnapshot().playerPos);
      if (templeWalkPos.z <= 132.4) break;
    }
    await page.keyboard.up('KeyW');
    await page.keyboard.up('ShiftLeft');
    await waitForAdvancingFrames(page, 4, 6000);
    templeWalkPos = await page.evaluate(() => window.__GAME__.getSnapshot().playerPos);

    const insideTempleBounds =
      templeWalkPos.x >= 142.5 &&
      templeWalkPos.x <= 153.5 &&
      templeWalkPos.z >= 125.5 &&
      templeWalkPos.z <= 134.5;
    const templeFloorOk = Math.abs(templeWalkPos.y - 25.8) < 0.08;
    assert(
      insideTempleBounds,
      `Player did not walk inside TEMPLE_INTERIOR_SPEC bounds! pos=(${templeWalkPos.x.toFixed(2)}, ${templeWalkPos.y.toFixed(2)}, ${templeWalkPos.z.toFixed(2)})`,
      failures,
    );
    assert(
      templeFloorOk,
      `Expected temple floorY=25.8, got y=${templeWalkPos.y.toFixed(3)}`,
      failures,
    );

    await snapShot('04-temple-interior-3p.png');

    // Move right beside left interior meditation cushion (seat_temple_cushion_left at (145.8, 130.6)) and press E
    await page.evaluate(() => {
      window.__GAME__.teleportTo(145.8, 131.6, Math.PI);
    });
    await waitForAdvancingFrames(page, 4, 6000);
    const cushionInteractable = await page.evaluate(
      () => window.__GAME__.getSnapshot().nearestInteractable,
    );
    await page.keyboard.press('KeyE');
    await waitForAdvancingFrames(page, 4, 6000);

    const sittingAfterE = await page.evaluate(() => ({
      isSitting: window.__GAME__.isPlayerSitting(),
      seatsRestedCount: window.__GAME__.getSnapshot().seatsRestedCount,
      pos: window.__GAME__.getSnapshot().playerPos,
    }));
    assert(
      sittingAfterE.isSitting === true,
      `Expected isPlayerSitting() === true after pressing E near cushion (nearest was ${JSON.stringify(cushionInteractable)})`,
      failures,
    );

    // Switch to First-Person while sitting on cushion inside the temple!
    await page.keyboard.press('KeyV');
    await waitForAdvancingFrames(page, 4, 6000);
    const sitting1p = await page.evaluate(() => ({
      cameraMode: window.__GAME__.getCameraMode(),
      isSitting: window.__GAME__.isPlayerSitting(),
    }));
    assert(sitting1p.cameraMode === 'first_person', `Expected first_person while sitting, got '${sitting1p.cameraMode}'`, failures);
    assert(sitting1p.isSitting === true, 'Expected player to remain sitting when pressing V', failures);

    await snapShot('05-temple-sitting-1p.png');

    // Switch back to 3rd person via V, then move near INCENSE_POSITION (148, 128.4) and light incense via E
    await page.keyboard.press('KeyV');
    await waitForAdvancingFrames(page, 3, 5000);
    await page.evaluate(() => {
      window.__GAME__.teleportTo(148.0, 129.4, Math.PI);
    });
    await waitForAdvancingFrames(page, 4, 6000);
    const incenseInteractable = await page.evaluate(
      () => window.__GAME__.getSnapshot().nearestInteractable,
    );
    await page.keyboard.press('KeyE');
    await waitForAdvancingFrames(page, 3, 5000);
    const incenseCount = await page.evaluate(() => window.__GAME__.getSnapshot().incenseLitCount);
    assert(
      incenseCount >= 1,
      `Expected incenseLitCount >= 1 after pressing E near incense (nearest=${JSON.stringify(incenseInteractable)})`,
      failures,
    );

    report.steps.templeInterior = {
      startPos: templeStartPos,
      walkedInsidePos: templeWalkPos,
      insideTempleBounds,
      templeFloorOk,
      cushionInteractable: cushionInteractable?.id ?? null,
      sittingAfterE,
      sitting1p,
      incenseInteractable: incenseInteractable?.id ?? null,
      incenseLitCount: incenseCount,
    };

    // =========================================================================
    // STEP 6: Quest Objective Markers on World Map + Proximity Guide Arrow (06 & 07)
    // =========================================================================
    // Teleport right next to Bác Năm's live position and talk via E -> accept q_tea
    const bacNamLive = await page.evaluate(() => {
      const n = window.__GAME__.getNpcSnapshots().find((x) => x.id === 'bac_nam');
      return n ? n.position : { x: 4.5, y: 4.2, z: -3.5 };
    });
    await page.evaluate(({ x, z }) => {
      window.__GAME__.setHour(10.0);
      window.__GAME__.teleportTo(x, z + 1.6, Math.PI);
    }, { x: bacNamLive.x, z: bacNamLive.z });
    await waitForAdvancingFrames(page, 4, 6000);

    await page.keyboard.press('KeyE');
    await page.waitForSelector('.lk-dialogue-box', { state: 'visible', timeout: 8000 });
    await page.waitForTimeout(200);
    await page.locator('[data-choice-id="offer_tea"]').click();
    await page.waitForSelector('[data-choice-id="accept_tea"]', { state: 'visible', timeout: 6000 });
    await page.locator('[data-choice-id="accept_tea"]').click();
    await page.waitForTimeout(200);
    const byeBtn = page.locator('[data-choice-id="tea_acc_bye"]');
    if (await byeBtn.isVisible()) {
      await byeBtn.click();
    } else {
      await page.keyboard.press('Escape');
    }
    await page.waitForFunction(() => window.__GAME__.getSnapshot().activeModal === 'none', undefined, { timeout: 6000 });
    await waitForAdvancingFrames(page, 4, 6000);

    const questMarkersInfo = await page.evaluate(() => {
      const markers = window.__GAME__.getActiveGuideMarkers();
      const hoaSenMarkers = markers.filter(
        (m) => m.questId === 'q_tea' && (m.id.includes('sen') || m.labelVi.toLowerCase().includes('sen')),
      );
      return {
        qTeaStatus: window.__GAME__.getSnapshot().quests.q_tea?.status,
        totalMarkers: markers.length,
        hoaSenCount: hoaSenMarkers.length,
        hoaSenMarkers,
      };
    });
    assert(questMarkersInfo.qTeaStatus === 'active', `Expected q_tea active, got ${questMarkersInfo.qTeaStatus}`, failures);
    assert(questMarkersInfo.totalMarkers > 0, 'Expected getActiveGuideMarkers().length > 0', failures);
    assert(questMarkersInfo.hoaSenCount > 0, 'Expected active hoa_sen guide markers for q_tea', failures);

    // Open World Map (M) -> capture 06-world-map-v2.png -> close with Escape (verify activeModal === 'none')
    await page.keyboard.press('KeyM');
    await page.waitForFunction(() => window.__GAME__.getSnapshot().activeModal === 'map', undefined, { timeout: 6000 });
    await waitForAdvancingFrames(page, 4, 6000);
    await page.waitForTimeout(300);
    await snapShot('06-world-map-v2.png');

    await page.keyboard.press('Escape');
    await page.waitForTimeout(220);
    const modalAfterMapEsc = await page.evaluate(() => window.__GAME__.getSnapshot().activeModal);
    assert(
      modalAfterMapEsc === 'none',
      `Expected Escape from World Map to yield activeModal='none', got '${modalAfterMapEsc}'`,
      failures,
    );
    if (modalAfterMapEsc !== 'none') {
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => window.__GAME__.getSnapshot().activeModal === 'none', undefined, { timeout: 5000 });
    }

    // Teleport ~22m away from nearest hoa_sen collectible (col_sen_1 at (33, -51)) on dry ground facing straight at it
    const lotusTarget = questMarkersInfo.hoaSenMarkers[0]?.position ?? { x: 33, y: 2.5, z: -51 };
    // Approach from WSW along the dry village-to-bridge road: (16, -37) is ~22.0m away from (33, -51)
    const viewerX = lotusTarget.x === 33 && lotusTarget.z === -51 ? 16 : lotusTarget.x - 16;
    const viewerZ = lotusTarget.x === 33 && lotusTarget.z === -51 ? -37 : lotusTarget.z + 15;
    const yawToLotus = yawFacing(viewerX, viewerZ, lotusTarget.x, lotusTarget.z);
    await page.evaluate(({ vx, vz, yaw }) => {
      window.__GAME__.setHour(10.5);
      window.__GAME__.teleportTo(vx, vz, yaw);
    }, { vx: viewerX, vz: viewerZ, yaw: yawToLotus });
    await waitForAdvancingFrames(page, 6, 8000);

    const guideDomState = await page.evaluate(() => {
      const layer = document.getElementById('quest-guides-layer');
      const visiblePins = [];
      if (layer) {
        for (const el of layer.querySelectorAll('.lk-quest-guide-pin, .lk-quest-guide-edge')) {
          const style = window.getComputedStyle(el);
          if (style.display !== 'none' && parseFloat(style.opacity || '1') > 0.1) {
            const rect = el.getBoundingClientRect();
            visiblePins.push({
              cls: el.className,
              text: el.textContent?.trim() || '',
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
      return {
        worldGuideCount: window.__GAME__.getWorldCounts().questGuideMarkersActive,
        visiblePins,
      };
    });

    assert(
      guideDomState.worldGuideCount > 0,
      `Expected 3D questGuideMarkersActive > 0, got ${guideDomState.worldGuideCount}`,
      failures,
    );
    assert(
      guideDomState.visiblePins.some((p) => p.cls.includes('lk-quest-guide-pin')),
      `Expected visible HUD proximity guide pin (.lk-quest-guide-pin), got ${JSON.stringify(guideDomState.visiblePins)}`,
      failures,
    );
    await snapShot('07-quest-guide-arrow.png');

    report.steps.questGuides = {
      qTeaStatus: questMarkersInfo.qTeaStatus,
      totalMarkers: questMarkersInfo.totalMarkers,
      hoaSenCount: questMarkersInfo.hoaSenCount,
      modalAfterMapEsc,
      lotusTarget,
      viewerDist: Number(Math.hypot(lotusTarget.x - viewerX, lotusTarget.z - viewerZ).toFixed(2)),
      guideDomState,
    };

    // =========================================================================
    // STEP 7: 3 Brand-New Scenic Regions (08, 09, 10)
    // =========================================================================
    // 7A: Chợ Phiên Ven Sông (cho_phien) — beat drum via E + scenic capture
    await page.evaluate(() => {
      window.__GAME__.setHour(14.5);
      window.__GAME__.teleportTo(163.4, -18.8, Math.atan2(165 - 163.4, -20 - -18.8));
    });
    await waitForAdvancingFrames(page, 4, 6000);
    const drumInteractable = await page.evaluate(() => window.__GAME__.getSnapshot().nearestInteractable);
    await page.keyboard.press('KeyE');
    await waitForAdvancingFrames(page, 3, 5000);
    const choPhienState = await page.evaluate(() => {
      const s = window.__GAME__.getSnapshot();
      const marketNpcs = window.__GAME__
        .getNpcSnapshots()
        .filter((n) => Math.hypot(n.position.x - 165, n.position.z + 20) < 35);
      return {
        discovered: s.discoveredLandmarks.includes('cho_phien'),
        drumsPlayedCount: s.drumsPlayedCount,
        nearbyNpcCount: marketNpcs.length,
        nearbyNpcNames: marketNpcs.map((n) => n.nameVi),
      };
    });
    assert(choPhienState.discovered, 'Expected cho_phien to be discovered', failures);
    assert(choPhienState.drumsPlayedCount >= 1, `Expected drumsPlayedCount >= 1, got ${choPhienState.drumsPlayedCount}`, failures);
    assert(choPhienState.nearbyNpcCount >= 3, `Expected >= 3 NPCs in cho_phien, got ${choPhienState.nearbyNpcCount}`, failures);

    // Frame festive market square, stalls, drum & NPCs (clear of festoon poles)
    await page.evaluate(() => {
      window.__GAME__.teleportTo(155.5, -16.5, Math.atan2(168 - 155.5, -22 - -16.5));
    });
    await waitForAdvancingFrames(page, 4, 6000);
    await snapShot('08-cho-phien.png');

    // 7B: Thác Bạc Khe Đá (thac_bac) — make wish at Đá Nguyện Ước + lookout facing cascade & pool
    await page.evaluate(() => {
      window.__GAME__.setHour(11.2);
      window.__GAME__.teleportTo(-220.0, -22.6, Math.atan2(-221 - -220.0, -24 - -22.6));
    });
    await waitForAdvancingFrames(page, 4, 6000);
    await page.keyboard.press('KeyE');
    await waitForAdvancingFrames(page, 3, 5000);

    // Stand in front of waystone facing west directly at the waterfall cascade (-241, -18) & turquoise pool (-233, -18)
    await page.evaluate(() => {
      window.__GAME__.teleportTo(-219.0, -15.5, Math.atan2(-239 - -219.0, -18 - -15.5));
    });
    await waitForAdvancingFrames(page, 5, 6000);
    const thacBacState = await page.evaluate(() => {
      const s = window.__GAME__.getSnapshot();
      const nearNpcs = window.__GAME__
        .getNpcSnapshots()
        .filter((n) => Math.hypot(n.position.x + 220, n.position.z + 18) < 35);
      return {
        discovered: s.discoveredLandmarks.includes('thac_bac'),
        wishesMadeCount: s.wishesMadeCount,
        nearbyNpcCount: nearNpcs.length,
      };
    });
    assert(thacBacState.discovered, 'Expected thac_bac to be discovered', failures);
    assert(thacBacState.wishesMadeCount >= 1, `Expected wishesMadeCount >= 1, got ${thacBacState.wishesMadeCount}`, failures);
    await snapShot('09-thac-bac.png');

    // 7C: Vườn Đào Thư Các (vuon_dao) — read Bia Thơ Cổ, verify enterable Thư Các, capture peach orchard
    await page.evaluate(() => {
      window.__GAME__.setHour(15.4);
      window.__GAME__.teleportTo(-181.0, 200.4, Math.atan2(-181 - -181.0, 202 - 200.4));
    });
    await waitForAdvancingFrames(page, 4, 6000);
    await page.keyboard.press('KeyE');
    await waitForAdvancingFrames(page, 3, 5000);

    // Verify walking inside Thư Các pavilion (center (-185, 18.2, 188), south door z=191.6)
    await page.evaluate(() => {
      window.__GAME__.teleportTo(-185, 194.2, Math.PI);
    });
    await waitForAdvancingFrames(page, 3, 5000);
    await page.keyboard.down('ShiftLeft');
    await page.keyboard.down('KeyW');
    let pavilionPos = await page.evaluate(() => window.__GAME__.getSnapshot().playerPos);
    const pavStart = Date.now();
    while (Date.now() - pavStart < 10000) {
      await waitForAdvancingFrames(page, 2, 4000);
      pavilionPos = await page.evaluate(() => window.__GAME__.getSnapshot().playerPos);
      if (pavilionPos.z <= 190.2) break;
    }
    await page.keyboard.up('KeyW');
    await page.keyboard.up('ShiftLeft');
    await waitForAdvancingFrames(page, 3, 5000);
    pavilionPos = await page.evaluate(() => window.__GAME__.getSnapshot().playerPos);
    const insidePavilionOk =
      pavilionPos.z <= 191.6 && Math.abs(pavilionPos.y - 18.2) < 0.08;
    assert(
      insidePavilionOk,
      `Expected player inside Thư Các at y=18.2, got (${pavilionPos.x.toFixed(2)}, ${pavilionPos.y.toFixed(2)}, ${pavilionPos.z.toFixed(2)})`,
      failures,
    );

    // Frame unobstructed scenic shot showing peach orchard, enterable Thư Các pavilion, Bia Thơ Cổ & blossoms
    await page.evaluate(() => {
      window.__GAME__.teleportTo(-184.5, 198.2, Math.atan2(-185.0 - -184.5, 188.0 - 198.2));
    });
    await waitForAdvancingFrames(page, 5, 6000);
    const vuonDaoState = await page.evaluate(() => {
      const s = window.__GAME__.getSnapshot();
      const nearNpcs = window.__GAME__
        .getNpcSnapshots()
        .filter((n) => Math.hypot(n.position.x + 185, n.position.z - 195) < 35);
      return {
        discovered: s.discoveredLandmarks.includes('vuon_dao'),
        poemsReadCount: s.poemsReadCount,
        nearbyNpcCount: nearNpcs.length,
        pavilionInsidePos: { x: 0, y: 0, z: 0 },
      };
    });
    vuonDaoState.pavilionInsidePos = pavilionPos;
    assert(vuonDaoState.discovered, 'Expected vuon_dao to be discovered', failures);
    assert(vuonDaoState.poemsReadCount >= 1, `Expected poemsReadCount >= 1, got ${vuonDaoState.poemsReadCount}`, failures);
    await snapShot('10-vuon-dao.png');

    report.steps.newRegions = {
      choPhien: { drumInteractable: drumInteractable?.id ?? null, ...choPhienState },
      thacBac: thacBacState,
      vuonDao: { insidePavilionOk, ...vuonDaoState },
    };

    // =========================================================================
    // STEP 8: Journal v2 Capture & Audit (12-journal-v2.png)
    // =========================================================================
    await page.keyboard.press('KeyJ');
    await page.waitForFunction(() => window.__GAME__.getSnapshot().activeModal === 'journal', undefined, { timeout: 6000 });
    await waitForAdvancingFrames(page, 3, 6000);

    // Tab 1 (Nhiệm vụ): verify all 8 quests rendered
    const questsTabAudit = await page.evaluate(() => {
      const cards = document.querySelectorAll('.lk-journal-panel .lk-quest-card');
      const text = document.querySelector('.lk-journal-panel')?.textContent || '';
      return {
        renderedQuestCards: cards.length,
        hasNewQuests: text.includes('Nhịp Trống Chợ Phiên') && text.includes('Thơ Cổ Vườn Đào'),
        questsCount: Object.keys(window.__GAME__.getSnapshot().quests).length,
      };
    });

    // Tab 2 (Địa danh): verify all 10 landmarks rendered
    await page.locator('.lk-journal-panel .lk-tab-btn', { hasText: 'Địa danh' }).click();
    await page.waitForTimeout(160);
    const landmarksTabAudit = await page.evaluate(() => {
      const cards = document.querySelectorAll('.lk-journal-panel .lk-landmark-card');
      return { renderedLandmarkCards: cards.length };
    });

    // Tab 3 (Hành trình): verify 5 cozy stats + 10-region / 50-NPC summary, then capture 12-journal-v2.png
    await page.locator('.lk-journal-panel .lk-tab-btn', { hasText: 'Hành trình' }).click();
    await page.waitForTimeout(220);
    const statsTabAudit = await page.evaluate(() => {
      const text = document.querySelector('.lk-journal-panel')?.textContent || '';
      const hasTenLandmarks = /\/\s*10/.test(text);
      const hasCozyStats =
        text.includes('Hương đã thắp') &&
        text.includes('Lần đánh trống') &&
        text.includes('Điều ước thác bạc') &&
        text.includes('Bài thơ đã đọc') &&
        text.includes('Lần nghỉ ngồi');
      const hasRegionSummary = text.includes('Cư dân Đại Thung Lũng') && text.includes('50');
      return { hasTenLandmarks, hasCozyStats, hasRegionSummary };
    });

    const journalAudit = {
      ...questsTabAudit,
      ...landmarksTabAudit,
      ...statsTabAudit,
    };
    assert(journalAudit.questsCount === 8 && journalAudit.renderedQuestCards === 8, `Expected 8 quests in Journal, got ${JSON.stringify(questsTabAudit)}`, failures);
    assert(journalAudit.hasNewQuests, 'Journal missing new quests (Nhịp Trống Chợ Phiên / Thơ Cổ Vườn Đào)', failures);
    assert(journalAudit.renderedLandmarkCards === 10, `Expected 10 landmarks in Journal Địa danh tab, got ${journalAudit.renderedLandmarkCards}`, failures);
    assert(journalAudit.hasTenLandmarks, 'Journal Hành trình tab did not display / 10 landmarks', failures);
    assert(journalAudit.hasCozyStats, 'Journal Hành trình tab missing new Expansion 2.0 cozy stats tiles', failures);
    assert(journalAudit.hasRegionSummary, 'Journal Hành trình tab missing 50-NPC Cư dân Đại Thung Lũng summary', failures);

    await snapShot('12-journal-v2.png');

    await page.keyboard.press('Escape');
    await page.waitForTimeout(220);
    const modalAfterJournalEsc = await page.evaluate(() => window.__GAME__.getSnapshot().activeModal);
    assert(modalAfterJournalEsc === 'none', `Expected Escape from Journal -> 'none', got '${modalAfterJournalEsc}'`, failures);
    if (modalAfterJournalEsc !== 'none') {
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => window.__GAME__.getSnapshot().activeModal === 'none', undefined, { timeout: 5000 });
    }
    report.steps.journalV2 = { ...journalAudit, modalAfterJournalEsc };

    // =========================================================================
    // STEP 9: Save v2 + Reload + Continue + Legacy v1 Migration
    // =========================================================================
    // Set cameraMode to first_person so we prove cameraMode persists across save/reload!
    await page.keyboard.press('KeyV');
    await waitForAdvancingFrames(page, 2, 4000);

    const preSave = await page.evaluate(() => {
      const ok = window.__GAME__.saveNow();
      const s = window.__GAME__.getSnapshot();
      const raw = localStorage.getItem('lu_khach_co_huong_save');
      const parsed = raw ? JSON.parse(raw) : null;
      return {
        savedOk: ok,
        storedVersion: parsed?.version ?? null,
        storedCameraMode: parsed?.cameraMode ?? null,
        playerPos: s.playerPos,
        discoveredLandmarks: [...s.discoveredLandmarks],
        qTeaStatus: s.quests.q_tea?.status,
        cameraMode: window.__GAME__.getCameraMode(),
        incenseLitCount: s.incenseLitCount,
        drumsPlayedCount: s.drumsPlayedCount,
        wishesMadeCount: s.wishesMadeCount,
        poemsReadCount: s.poemsReadCount,
        seatsRestedCount: s.seatsRestedCount,
      };
    });
    assert(preSave.savedOk === true, 'saveNow() returned false', failures);
    assert(preSave.storedVersion === 2, `Expected localStorage save version === 2, got ${preSave.storedVersion}`, failures);
    assert(preSave.storedCameraMode === 'first_person', `Expected stored cameraMode 'first_person', got ${preSave.storedCameraMode}`, failures);

    // Reload fresh & Continue
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.__GAME__), undefined, { timeout: 20000 });
    await page.waitForSelector('#btn-continue', { state: 'visible', timeout: 10000 });
    const continueEnabled = await page.locator('#btn-continue').isEnabled();
    assert(continueEnabled === true, '#btn-continue should be enabled after v2 save', failures);

    await page.locator('#btn-continue').click();
    await page.waitForFunction(() => window.__GAME__.getSnapshot().started === true, undefined, { timeout: 10000 });
    await waitForAdvancingFrames(page, 4, 8000);

    const postReload = await page.evaluate(() => {
      const s = window.__GAME__.getSnapshot();
      return {
        playerPos: s.playerPos,
        discoveredLandmarks: [...s.discoveredLandmarks],
        qTeaStatus: s.quests.q_tea?.status,
        cameraMode: window.__GAME__.getCameraMode(),
        incenseLitCount: s.incenseLitCount,
        drumsPlayedCount: s.drumsPlayedCount,
        wishesMadeCount: s.wishesMadeCount,
        poemsReadCount: s.poemsReadCount,
        seatsRestedCount: s.seatsRestedCount,
      };
    });

    const posDelta = Math.hypot(
      postReload.playerPos.x - preSave.playerPos.x,
      postReload.playerPos.z - preSave.playerPos.z,
    );
    const allLandmarksRestored = preSave.discoveredLandmarks.every((id) =>
      postReload.discoveredLandmarks.includes(id),
    );
    assert(posDelta < 1.5, `Expected playerPos delta < 1.5m after Continue, got ${posDelta.toFixed(2)}m`, failures);
    assert(postReload.qTeaStatus === 'active', `Expected q_tea='active' after reload, got '${postReload.qTeaStatus}'`, failures);
    assert(postReload.cameraMode === 'first_person', `Expected cameraMode='first_person' restored, got '${postReload.cameraMode}'`, failures);
    assert(allLandmarksRestored, 'Not all discovered landmarks restored after Continue', failures);

    // Return main page back to third_person so compact 1024x600 HUD shows `[V] Góc 3`
    await page.keyboard.press('KeyV');
    await waitForAdvancingFrames(page, 3, 5000);

    report.steps.saveV2AndMigration = {
      preSave: {
        storedVersion: preSave.storedVersion,
        storedCameraMode: preSave.storedCameraMode,
        discoveredCount: preSave.discoveredLandmarks.length,
      },
      postReload: {
        posDeltaMeters: Number(posDelta.toFixed(3)),
        qTeaStatus: postReload.qTeaStatus,
        cameraMode: postReload.cameraMode,
        discoveredCount: postReload.discoveredLandmarks.length,
        incenseLitCount: postReload.incenseLitCount,
        drumsPlayedCount: postReload.drumsPlayedCount,
        wishesMadeCount: postReload.wishesMadeCount,
        poemsReadCount: postReload.poemsReadCount,
        seatsRestedCount: postReload.seatsRestedCount,
      },
      v1Migration: null,
    };

    // =========================================================================
    // STEP 10: Audio Probe (AnalyserNode)
    // =========================================================================
    const audioUnlocked = await page.evaluate(() => window.__GAME__.isAudioUnlocked());
    let activeEnergy = await samplePeakAudioEnergy(page, 600, 35);
    if (activeEnergy.peak <= 0.0005) {
      await page.keyboard.press('Escape');
      await page.waitForSelector('#chk-mute-audio', { state: 'visible', timeout: 5000 });
      activeEnergy = await samplePeakAudioEnergy(page, 500, 30);
    } else {
      await page.keyboard.press('Escape');
      await page.waitForSelector('#chk-mute-audio', { state: 'visible', timeout: 5000 });
    }

    await page.locator('#chk-mute-audio').check();
    await page.waitForTimeout(380);
    const mutedEnergy = await samplePeakAudioEnergy(page, 320, 35);

    await page.locator('#chk-mute-audio').uncheck();
    await page.waitForTimeout(260);
    await page.locator('#btn-resume').click();
    await page.waitForFunction(() => window.__GAME__.getSnapshot().activeModal === 'none', undefined, { timeout: 5000 });
    const unmutedEnergy = await samplePeakAudioEnergy(page, 550, 35);

    assert(audioUnlocked === true, 'Expected Web Audio unlocked === true', failures);
    assert(activeEnergy.peak > 0.0001, `Expected active audio peak > 0, got ${activeEnergy.peak}`, failures);
    assert(mutedEnergy.peak < 0.002, `Expected muted audio peak near 0, got ${mutedEnergy.peak}`, failures);
    assert(unmutedEnergy.peak > 0.0001, `Expected unmuted audio peak > 0, got ${unmutedEnergy.peak}`, failures);

    report.steps.audioProbe = {
      unlocked: audioUnlocked,
      activePeak: Number(activeEnergy.peak.toFixed(6)),
      mutedPeak: Number(mutedEnergy.peak.toFixed(6)),
      unmutedPeak: Number(unmutedEnergy.peak.toFixed(6)),
    };

    // =========================================================================
    // STEP 11: WebGL Context Loss & Restore + Compact 1024x600 Check (11-compact-1024x600.png)
    // =========================================================================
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

    const restoredFrames = await waitForAdvancingFrames(page, 4, 10000);
    assert(ctxResult.ok && ctxResult.lostFired && ctxResult.restoredFired, `WebGL context restore failed: ${JSON.stringify(ctxResult)}`, failures);
    assert(restoredFrames.ok && restoredFrames.calls > 0, `WebGL did not resume frames after restore`, failures);

    // Compact 1024x600 HUD check (including #btn-camera-mode `[V] Góc 3`)
    await page.setViewportSize({ width: 1024, height: 600 });
    await waitForAdvancingFrames(page, 4, 6000);
    await page.waitForTimeout(350);

    const compactLayout = await page.evaluate(() => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const selectors = [
        '.lk-top-left',
        '.lk-top-center',
        '.lk-top-right',
        '#btn-camera-mode',
        '.lk-minimap-frame',
        '.lk-quest-tracker',
        '.lk-compass-bar',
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
      const topGroups = ['.lk-top-left', '.lk-top-center', '.lk-top-right', '.lk-bottom-right-hints'];
      for (let i = 0; i < topGroups.length; i++) {
        for (let j = i + 1; j < topGroups.length; j++) {
          const a = boxes[topGroups[i]];
          const b = boxes[topGroups[j]];
          if (!a || !b) continue;
          const overlaps = !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
          if (overlaps) overlapPairs.push([topGroups[i], topGroups[j]]);
        }
      }

      const camBtnText = document.getElementById('btn-camera-mode')?.textContent?.trim() || '';
      return { vw, vh, camBtnText, boxes, clipped, overlapPairs };
    });

    assert(Boolean(compactLayout.boxes['#btn-camera-mode']), '#btn-camera-mode is not visible at 1024x600', failures);
    assert(compactLayout.clipped.length === 0, `HUD clipped at 1024x600: ${JSON.stringify(compactLayout.clipped)}`, failures);
    assert(compactLayout.overlapPairs.length === 0, `HUD overlap at 1024x600: ${JSON.stringify(compactLayout.overlapPairs)}`, failures);
    await snapShot('11-compact-1024x600.png');

    report.steps.webglAndCompact = {
      contextRestore: { ...ctxResult, framesAfterRestore: restoredFrames },
      compact1024x600: compactLayout,
    };

    // Close main WebGL context before launching isolated Legacy v1 Migration check
    // (avoids 2 simultaneous SwiftShader 3D tabs competing for software GPU)
    await context.close();

    const v1Context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    let v1LoadedState = null;
    try {
      const v1Page = await v1Context.newPage();
      v1Page.on('pageerror', (err) => pageErrors.push(`[v1] ${err.message || String(err)}`));
      v1Page.on('console', (msg) => {
        if (msg.type() === 'error') {
          const text = msg.text();
          if (!isHarmlessFaviconMessage(text)) consoleErrors.push(`[v1] ${text}`);
        }
      });
      v1Page.on('response', (res) => {
        if (res.status() >= 400 && !isHarmlessFaviconMessage(res.url())) {
          httpErrors.push({ url: res.url(), status: res.status() });
        }
      });
      v1Page.on('request', (req) => {
        const reqUrl = req.url();
        if (!isAllowedOfflineUrl(reqUrl)) {
          externalRequests.push({ url: reqUrl, resourceType: req.resourceType() });
        }
      });

      await v1Page.addInitScript(() => {
        if (!window.localStorage.getItem('__v1_seeded')) {
          const v1Payload = {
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
          };
          window.localStorage.setItem('lu_khach_co_huong_save', JSON.stringify(v1Payload));
          window.localStorage.setItem('__v1_seeded', '1');
        }
      });

      await v1Page.goto(url, { waitUntil: 'domcontentloaded' });
      await v1Page.waitForFunction(() => Boolean(window.__GAME__), undefined, { timeout: 20000 });
      await v1Page.waitForSelector('#btn-continue', { state: 'visible', timeout: 10000 });
      await v1Page.locator('#btn-continue').click();
      await v1Page.waitForFunction(() => window.__GAME__.getSnapshot().started === true, undefined, { timeout: 10000 });
      await waitForAdvancingFrames(v1Page, 3, 10000);

      v1LoadedState = await v1Page.evaluate(() => {
        const s = window.__GAME__.getSnapshot();
        window.__GAME__.saveNow();
        const upgraded = JSON.parse(localStorage.getItem('lu_khach_co_huong_save') || '{}');
        return {
          playerPos: s.playerPos,
          discoveredLandmarks: [...s.discoveredLandmarks],
          qTeaStatus: s.quests.q_tea?.status,
          qMarketStatus: s.quests.q_market?.status,
          qBlossomStatus: s.quests.q_blossom?.status,
          cameraMode: window.__GAME__.getCameraMode(),
          bellRungCount: s.bellRungCount,
          upgradedVersion: upgraded.version,
        };
      });
    } finally {
      await v1Context.close().catch(() => {});
    }

    assert(v1LoadedState?.qTeaStatus === 'active', `Legacy v1 migration lost q_tea status: ${v1LoadedState?.qTeaStatus}`, failures);
    assert(v1LoadedState?.qMarketStatus === 'available', `Legacy v1 migration missing q_market: ${v1LoadedState?.qMarketStatus}`, failures);
    assert(v1LoadedState?.qBlossomStatus === 'available', `Legacy v1 migration missing q_blossom: ${v1LoadedState?.qBlossomStatus}`, failures);
    assert(v1LoadedState?.bellRungCount === 2, `Legacy v1 migration lost bellRungCount=2, got ${v1LoadedState?.bellRungCount}`, failures);
    assert(v1LoadedState?.cameraMode === 'third_person', `Legacy v1 migration cameraMode expected 'third_person', got ${v1LoadedState?.cameraMode}`, failures);
    assert(v1LoadedState?.upgradedVersion === 2, `Legacy v1 save did not upgrade to version 2 on saveNow(), got ${v1LoadedState?.upgradedVersion}`, failures);
    report.steps.saveV2AndMigration.v1Migration = v1LoadedState;

    // Final Zero-Error Assertions
    assert(pageErrors.length === 0, `Page errors: ${pageErrors.join(' | ')}`, failures);
    assert(consoleErrors.length === 0, `Console errors: ${consoleErrors.join(' | ')}`, failures);
    assert(httpErrors.length === 0, `HTTP 4xx/5xx errors: ${JSON.stringify(httpErrors)}`, failures);
    assert(failedRequests.length === 0, `Failed requests: ${JSON.stringify(failedRequests)}`, failures);
    assert(externalRequests.length === 0, `External network requests: ${JSON.stringify(externalRequests)}`, failures);

    report.passed = failures.length === 0;
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
    await new Promise((resolve) => server.close(() => resolve()));
  }

  console.log(JSON.stringify(report, null, 2));
  process.exit(report.passed ? 0 : 1);
}

runPlaytest().catch((err) => {
  console.error(JSON.stringify({ fatalError: err?.stack || String(err) }, null, 2));
  process.exit(1);
});
