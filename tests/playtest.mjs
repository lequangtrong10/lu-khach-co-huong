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

function boxesOverlap(a, b) {
  if (!a || !b) return false;
  return !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
}

async function waitForAdvancingFrames(page, minDelta = 2, timeoutMs = 15000) {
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

async function runFramesForMs(page, durationMs) {
  const start = Date.now();
  while (Date.now() - start < durationMs) {
    await waitForAdvancingFrames(page, 1, 5000);
    await page.waitForTimeout(40);
  }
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

async function holdForward(page, durationMs = 900, jog = true) {
  if (jog) await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyW');
  const start = Date.now();
  try {
    while (Date.now() - start < durationMs) {
      await waitForAdvancingFrames(page, 1, 5000);
    }
  } finally {
    await page.keyboard.up('KeyW');
    if (jog) await page.keyboard.up('ShiftLeft');
  }
  await waitForAdvancingFrames(page, 1, 5000);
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
    expansion: '3.5-Thoi-Hon',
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
    // STARTUP: Scale Audit & Start Game
    // =========================================================================
    console.error('[playtest] Startup & Scale Audit');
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
        dynamicColliderCount: g.getDynamicColliderCount(),
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        frame: renderer.info.render.frame,
        lights,
        meshes,
        shadowMapEnabled: renderer.shadowMap.enabled,
        shadowCasters,
        toneMapping: renderer.toneMapping,
        colorMapsNotSRGB,
      };
    });

    assert(titleFrames.ok, 'Title screen frames did not advance with calls > 0', failures);
    assert(audit.npcCount === 105, `Expected npcCount === 105, got ${audit.npcCount}`, failures);
    assert(audit.travelerCount === 15, `Expected travelerCount === 15, got ${audit.travelerCount}`, failures);
    assert(audit.landmarkCount === 24, `Expected landmarkCount === 24, got ${audit.landmarkCount}`, failures);
    assert(audit.interiorCount === 8, `Expected interiorCount === 8, got ${audit.interiorCount}`, failures);
    assert(audit.bridgeCount === 3, `Expected bridgeCount === 3, got ${audit.bridgeCount}`, failures);
    assert(audit.wildlifeCount >= 90, `Expected wildlifeCount >= 90, got ${audit.wildlifeCount}`, failures);
    assert(audit.colliderCount >= 1100, `Expected colliderCount >= 1100, got ${audit.colliderCount}`, failures);
    assert(audit.dynamicColliderCount === 8, `Expected dynamicColliderCount === 8, got ${audit.dynamicColliderCount}`, failures);
    assert(audit.colorMapsNotSRGB.length === 0, `Non-sRGB color maps found`, failures);
    assert(audit.shadowMapEnabled === true && audit.toneMapping === 4, 'Renderer shadow/toneMapping invalid', failures);

    report.steps.scaleAudit = { frames: titleFrames, audit };

    // Start game
    await page.locator('#btn-start-new').click();
    await page.waitForFunction(() => window.__GAME__.getSnapshot().started === true, undefined, { timeout: 12000 });
    await waitForAdvancingFrames(page, 3, 8000);

    // Record initial buffalo states while player is far away at Làng An Yên (for AI movement check)
    const buffaloesT0 = await page.evaluate(() => window.__GAME__.getWildlifeStates().buffaloes);

    // =========================================================================
    // CHECK 12 (EARLY): Ambient-First Audio Pacing (before any discovery!)
    // =========================================================================
    console.error('[playtest] Check 12: Ambient-First Audio Pacing');
    const audioPacingInitial = await page.evaluate(() => ({
      musicStyle: window.__GAME__.getSnapshot().musicStyle,
      momentActive: window.__GAME__.isMusicMomentActive(),
      musicGain: window.__GAME__.getMusicGain(),
      audioUnlocked: window.__GAME__.isAudioUnlocked(),
    }));
    await page.evaluate(() => {
      window.__GAME__.triggerMusicMoment('discovery');
    });
    await runFramesForMs(page, 850);
    const audioPacingAfterMoment = await page.evaluate(() => ({
      momentActive: window.__GAME__.isMusicMomentActive(),
      musicGain: window.__GAME__.getMusicGain(),
    }));

    assert(
      audioPacingInitial.musicStyle === 'auto',
      `Expected default musicStyle === 'auto', got '${audioPacingInitial.musicStyle}'`,
      failures,
    );
    assert(
      audioPacingInitial.momentActive === false && audioPacingInitial.musicGain < 0.02,
      `Expected ambient-first silence initially (moment=false, gain<0.02), got ${JSON.stringify(audioPacingInitial)}`,
      failures,
    );
    assert(
      audioPacingAfterMoment.momentActive === true && audioPacingAfterMoment.musicGain > 0.005,
      `Expected triggerMusicMoment('discovery') to activate music & raise gain > 0.005, got ${JSON.stringify(audioPacingAfterMoment)}`,
      failures,
    );
    report.steps.ambientFirstAudio = {
      initial: audioPacingInitial,
      afterDiscoveryMoment: audioPacingAfterMoment,
    };

    // =========================================================================
    // CHECK 1: Solid Waystone, Prop (Bell Frame, Market Stall) & Buffalo Colliders
    // =========================================================================
    console.error('[playtest] Check 1: Solid Colliders (Waystone, Bell, Market Stall, Buffalo)');

    // 1A: Waystone (lang_an_yen waystone at (-10, -232), r=0.82)
    await page.evaluate(() => {
      window.__GAME__.setHour(10.2);
      window.__GAME__.teleportTo(-10, -229.6, Math.PI);
    });
    await waitForAdvancingFrames(page, 1, 5000);
    await holdForward(page, 950, true);
    const waystonePos = await page.evaluate(() => window.__GAME__.getSnapshot().playerPos);
    const waystoneDist = Math.hypot(waystonePos.x - -10, waystonePos.z - -232);
    assert(
      waystoneDist >= 1.15 && waystonePos.z > -232.0,
      `Player penetrated waystone (-10,-232)! pos=(${waystonePos.x.toFixed(2)},${waystonePos.z.toFixed(2)}), dist=${waystoneDist.toFixed(2)}m`,
      failures,
    );

    // 1B: Bell frame (Đại Hồng Chung at (200, -98), center r=0.92 + 4 corner pillars)
    await page.evaluate(() => {
      window.__GAME__.teleportTo(200, -95.2, Math.PI);
    });
    await waitForAdvancingFrames(page, 1, 5000);
    await holdForward(page, 950, true);
    const bellPos = await page.evaluate(() => window.__GAME__.getSnapshot().playerPos);
    const bellDist = Math.hypot(bellPos.x - 200, bellPos.z - -98);
    assert(
      bellDist >= 1.2 && bellPos.z > -98.0,
      `Player penetrated Đại Hồng Chung bell frame (200,-98)! pos=(${bellPos.x.toFixed(2)},${bellPos.z.toFixed(2)}), dist=${bellDist.toFixed(2)}m`,
      failures,
    );

    // 1C: Market stall (col_market_stall_n at (147, -203), halfW=2.8, halfD=1.5)
    await page.evaluate(() => {
      window.__GAME__.teleportTo(147, -199.5, Math.PI);
    });
    await waitForAdvancingFrames(page, 1, 5000);
    await holdForward(page, 950, true);
    const stallPos = await page.evaluate(() => window.__GAME__.getSnapshot().playerPos);
    assert(
      stallPos.z >= -201.6,
      `Player penetrated market stall (147,-203)! ended at pos=(${stallPos.x.toFixed(2)},${stallPos.z.toFixed(2)})`,
      failures,
    );

    // Compare buffalo states/positions before approaching to prove living autonomous movement!
    const buffaloesT1 = await page.evaluate(() => window.__GAME__.getWildlifeStates().buffaloes);
    const buffaloChanges = buffaloesT1.map((b1, idx) => {
      const b0 = buffaloesT0[idx];
      const moved = b0 ? Math.hypot(b1.x - b0.x, b1.z - b0.z) : 0;
      const stateChanged = b0 ? b1.state !== b0.state : false;
      return { id: b1.id, fromState: b0?.state, toState: b1.state, moved: Number(moved.toFixed(3)), stateChanged };
    });

    // 1D: Water buffalo dynamic collider (wildlife.getDynamicColliders(), r=1.35 + player 0.48 = 1.83m)
    const targetBufBefore = buffaloesT1[0];
    await page.evaluate(({ bx, bz }) => {
      window.__GAME__.teleportTo(bx, bz + 2.8, Math.PI);
    }, { bx: targetBufBefore.x, bz: targetBufBefore.z });
    await waitForAdvancingFrames(page, 1, 5000);
    await holdForward(page, 950, true);
    const bufCollisionCheck = await page.evaluate((bufId) => {
      const p = window.__GAME__.getSnapshot().playerPos;
      const b = window.__GAME__.getWildlifeStates().buffaloes.find((x) => x.id === bufId);
      const dist = b ? Math.hypot(p.x - b.x, p.z - b.z) : 0;
      return { playerPos: p, buffalo: b, dist };
    }, targetBufBefore.id);
    assert(
      bufCollisionCheck.dist >= 1.5 && bufCollisionCheck.playerPos.z > bufCollisionCheck.buffalo.z - 0.3,
      `Player penetrated dynamic water buffalo collider! dist=${bufCollisionCheck.dist.toFixed(2)}m, p=${JSON.stringify(bufCollisionCheck.playerPos)}, b=${JSON.stringify(bufCollisionCheck.buffalo)}`,
      failures,
    );

    report.steps.solidColliders = {
      waystone: { pos: waystonePos, dist: Number(waystoneDist.toFixed(3)) },
      bellFrame: { pos: bellPos, dist: Number(bellDist.toFixed(3)) },
      marketStall: { pos: stallPos },
      buffaloDynamic: {
        id: targetBufBefore.id,
        dist: Number(bufCollisionCheck.dist.toFixed(3)),
        playerPos: bufCollisionCheck.playerPos,
        buffaloPos: { x: bufCollisionCheck.buffalo.x, z: bufCollisionCheck.buffalo.z },
      },
    };

    // =========================================================================
    // CHECK 2: Living Wildlife AI + Petting (01-buffalo-pet.png, 02-storks-flight.png)
    // =========================================================================
    console.error('[playtest] Check 2: Living Wildlife AI + Petting');
    const anyBuffaloMovedOrChanged = buffaloChanges.some((c) => c.moved > 0.04 || c.stateChanged);
    assert(
      anyBuffaloMovedOrChanged,
      `Expected buffaloes to move or change state over time, observed: ${JSON.stringify(buffaloChanges)}`,
      failures,
    );

    // Approach buffalo[0] within 8m -> verify look_at_player -> press E to pet!
    await page.evaluate((bufId) => {
      const b = window.__GAME__.getWildlifeStates().buffaloes.find((x) => x.id === bufId);
      const px = b.x + 1.8;
      const pz = b.z + 1.9;
      const yaw = Math.atan2(b.x - px, b.z - pz);
      window.__GAME__.setHour(10.3);
      window.__GAME__.teleportTo(px, pz, yaw);
    }, targetBufBefore.id);
    await runFramesForMs(page, 650);

    const bufLookCheck = await page.evaluate((bufId) => {
      const b = window.__GAME__.getWildlifeStates().buffaloes.find((x) => x.id === bufId);
      const snap = window.__GAME__.getSnapshot();
      return {
        state: b?.state,
        nearestKind: snap.nearestInteractable?.kind ?? null,
        nearestId: snap.nearestInteractable?.id ?? null,
        petsBefore: snap.petsGivenCount,
      };
    }, targetBufBefore.id);

    assert(
      bufLookCheck.state === 'look_at_player',
      `Expected buffalo state 'look_at_player' when player within 8m, got '${bufLookCheck.state}'`,
      failures,
    );

    // Trigger pet via E
    await page.keyboard.press('KeyE');
    let petAnimObserved = null;
    let petSnapTaken = false;
    const petPollStart = Date.now();
    while (Date.now() - petPollStart < 2500) {
      await waitForAdvancingFrames(page, 1, 5000);
      const st = await page.evaluate(() => ({
        anim: window.__GAME__.getActiveActionAnim(),
        pets: window.__GAME__.getSnapshot().petsGivenCount,
      }));
      if (st.anim === 'pet') {
        petAnimObserved = 'pet';
        if (!petSnapTaken) {
          await snapShot('01-buffalo-pet.png');
          petSnapTaken = true;
        }
      }
      if (st.pets > bufLookCheck.petsBefore && petSnapTaken) break;
    }
    if (!petSnapTaken) {
      await snapShot('01-buffalo-pet.png');
    }
    const petsAfter = await page.evaluate(() => window.__GAME__.getSnapshot().petsGivenCount);

    assert(
      petAnimObserved === 'pet',
      `Expected active action anim 'pet' when petting buffalo, got '${petAnimObserved}' (nearest=${bufLookCheck.nearestKind})`,
      failures,
    );
    assert(
      petsAfter === bufLookCheck.petsBefore + 1,
      `Expected petsGivenCount to increment from ${bufLookCheck.petsBefore} to ${bufLookCheck.petsBefore + 1}, got ${petsAfter}`,
      failures,
    );

    // Chickens -> flee state when approached closely
    const chickenTarget = await page.evaluate(() => window.__GAME__.getWildlifeStates().chickens[0]);
    await page.evaluate(({ cx, cz }) => {
      window.__GAME__.teleportTo(cx, cz + 1.5, Math.PI);
    }, { cx: chickenTarget.x, cz: chickenTarget.z });
    await runFramesForMs(page, 550);
    const fleeingChickens = await page.evaluate(() =>
      window.__GAME__.getWildlifeStates().chickens.filter((c) => c.state === 'flee'),
    );
    assert(
      fleeingChickens.length >= 1,
      `Expected chickens to enter 'flee' state when approached, got 0 fleeing`,
      failures,
    );

    // Grounded white storks in doi_lua_vang -> takeoff / soar_circle (02-storks-flight.png)
    const riceStorkTarget = await page.evaluate(() => {
      const storks = window.__GAME__.getWildlifeStates().storks;
      const inRice = storks
        .map((s, idx) => ({ ...s, idx, distToRice: Math.hypot(s.x - -140, s.z - -185) }))
        .filter((s) => s.distToRice < 75)
        .sort((a, b) => a.distToRice - b.distToRice);
      return inRice.find((s) => s.state === 'stand_peck') ?? inRice[0] ?? storks[0];
    });
    await page.evaluate(({ sx, sz }) => {
      window.__GAME__.setHour(10.6);
      window.__GAME__.teleportTo(sx, sz + 4.8, Math.PI);
    }, { sx: riceStorkTarget.x, sz: riceStorkTarget.z });

    let flyingStorks = [];
    const storkStartTs = Date.now();
    while (Date.now() - storkStartTs < 3500) {
      await waitForAdvancingFrames(page, 2, 5000);
      flyingStorks = await page.evaluate(() =>
        window.__GAME__
          .getWildlifeStates()
          .storks.filter((s) => s.state === 'takeoff' || s.state === 'soar_circle'),
      );
      if (flyingStorks.length >= 1 && Date.now() - storkStartTs >= 900) break;
    }
    await snapShot('02-storks-flight.png');

    assert(
      flyingStorks.length >= 1,
      `Expected grounded white storks in doi_lua_vang to enter 'takeoff'/'soar_circle', got 0 flying`,
      failures,
    );

    report.steps.wildlifeAI = {
      buffaloAutonomousSample: buffaloChanges.slice(0, 4),
      buffaloLookAndPet: {
        ...bufLookCheck,
        petAnimObserved,
        petsAfter,
      },
      fleeingChickensCount: fleeingChickens.length,
      riceStorksFlyingCount: flyingStorks.length,
      sampleFlyingStork: flyingStorks[0] ?? null,
    };

    // =========================================================================
    // CHECK 3 & 4: Sculpted Buddha Statue + Action Animations + Rain Shelter NPCs
    // =========================================================================
    console.error('[playtest] Check 3 & 4: Buddha Statue, Action Anims & Rain Shelter NPCs');
    // Walk into Chùa Cổ Đỉnh Mây (center (190, 25.7, -109), south door z=-104.4)
    await page.evaluate(() => {
      window.__GAME__.setWeatherMood({ weather: 'sunny', autoCycle: false });
      window.__GAME__.setHour(10.5);
      window.__GAME__.teleportTo(190, -102.2, Math.PI);
    });
    await waitForAdvancingFrames(page, 1, 5000);
    const templeWalk = await walkForwardUntil(page, (s) => s.pos.z <= -106.5, { jog: true, maxMs: 12000 });
    assert(
      templeWalk.sheltered === true && Math.abs(templeWalk.pos.y - 25.7) < 0.15,
      `Expected sheltered inside Chùa Cổ Đỉnh Mây at y=25.7, got ${JSON.stringify(templeWalk)}`,
      failures,
    );

    // Frame the sculpted lotus-halo Buddha statue cleanly from slightly off-axis
    await page.evaluate(() => {
      window.__GAME__.teleportTo(190.8, -106.9, Math.atan2(190 - 190.8, -112.4 - -106.9));
      window.__GAME__.setCameraMode('first_person');
    });
    await waitForAdvancingFrames(page, 2, 5000);
    await snapShot('03-buddha-statue.png');
    await page.evaluate(() => {
      window.__GAME__.setCameraMode('third_person');
    });
    await waitForAdvancingFrames(page, 1, 5000);

    // Check 4A: Action anim 'pray' at Temple Incense (190, -110.8)
    await page.evaluate(() => {
      window.__GAME__.teleportTo(190, -109.3, Math.PI);
    });
    await waitForAdvancingFrames(page, 2, 5000);
    const incensePre = await page.evaluate(() => ({
      nearest: window.__GAME__.getSnapshot().nearestInteractable?.kind ?? null,
      incenseCount: window.__GAME__.getSnapshot().incenseLitCount,
    }));
    await page.keyboard.press('KeyE');
    let prayAnimSeen = null;
    const prayStart = Date.now();
    while (Date.now() - prayStart < 2200) {
      await waitForAdvancingFrames(page, 1, 5000);
      const a = await page.evaluate(() => window.__GAME__.getActiveActionAnim());
      if (a) {
        prayAnimSeen = a;
        break;
      }
    }
    await runFramesForMs(page, 1100);

    // Check 4B: Action anim 'strike' at Đại Hồng Chung bell (200, -98)
    await page.evaluate(() => {
      window.__GAME__.teleportTo(200, -95.8, Math.PI);
    });
    await waitForAdvancingFrames(page, 2, 5000);
    await page.keyboard.press('KeyE');
    let strikeAnimSeen = null;
    const strikeStart = Date.now();
    while (Date.now() - strikeStart < 2200) {
      await waitForAdvancingFrames(page, 1, 5000);
      const a = await page.evaluate(() => window.__GAME__.getActiveActionAnim());
      if (a) {
        strikeAnimSeen = a;
        break;
      }
    }
    await runFramesForMs(page, 900);

    assert(
      prayAnimSeen === 'pray' || strikeAnimSeen === 'strike',
      `Expected non-null action animation ('pray' or 'strike'), got pray='${prayAnimSeen}', strike='${strikeAnimSeen}' (incenseNearest='${incensePre.nearest}')`,
      failures,
    );

    // Check 3B: Rain -> regional NPCs walk toward SHELTER_POINTS (Làng An Yên shelter at (16.0, -247.2))
    await page.evaluate(() => {
      window.__GAME__.setHour(10.5);
      window.__GAME__.setWeatherMood({ weather: 'sunny', autoCycle: false });
      window.__GAME__.teleportTo(0, -234, Math.PI);
    });
    await waitForAdvancingFrames(page, 2, 5000);

    const shelterPoint = { x: 16.0, z: -247.2 };
    const villagersBeforeRain = await page.evaluate((sp) => {
      return window.__GAME__
        .getNpcSnapshots()
        .filter((n) => n.id.startsWith('v_lang_'))
        .map((n) => ({
          id: n.id,
          x: n.position.x,
          z: n.position.z,
          dist: Math.hypot(n.position.x - sp.x, n.position.z - sp.z),
        }));
    }, shelterPoint);

    await page.evaluate(() => {
      window.__GAME__.setWeatherMood({ weather: 'rain', autoCycle: false });
    });
    await runFramesForMs(page, 4200);

    const villagersInRain = await page.evaluate((sp) => {
      return window.__GAME__
        .getNpcSnapshots()
        .filter((n) => n.id.startsWith('v_lang_'))
        .map((n) => ({
          id: n.id,
          x: n.position.x,
          z: n.position.z,
          dist: Math.hypot(n.position.x - sp.x, n.position.z - sp.z),
        }));
    }, shelterPoint);

    const rainDeltas = villagersInRain.map((after) => {
      const before = villagersBeforeRain.find((b) => b.id === after.id);
      return {
        id: after.id,
        distBefore: Number((before?.dist ?? 0).toFixed(2)),
        distAfter: Number(after.dist.toFixed(2)),
        closerBy: Number(((before?.dist ?? after.dist) - after.dist).toFixed(2)),
      };
    });
    const movedTowardShelterCount = rainDeltas.filter((d) => d.closerBy > 0.4 || d.distAfter < 4.5).length;

    assert(
      movedTowardShelterCount >= 2,
      `Expected regional villagers in Làng An Yên to walk toward shelter (16,-247.2) in rain, deltas: ${JSON.stringify(rainDeltas)}`,
      failures,
    );

    // Restore sunny weather
    await page.evaluate(() => {
      window.__GAME__.setWeatherMood({ weather: 'sunny', autoCycle: false });
    });
    await waitForAdvancingFrames(page, 1, 5000);

    report.steps.buddhaActionAndRainShelter = {
      templeWalk,
      actionAnims: { prayAnimSeen, strikeAnimSeen },
      rainShelter: { shelterPoint, movedTowardShelterCount, rainDeltas },
    };

    // =========================================================================
    // CHECK 5: Market Price Consistency + Rare Market-Day Merchant (04-trade-market.png)
    // =========================================================================
    console.error('[playtest] Check 5: Market Price Consistency & Rare Merchant');
    await page.evaluate(() => {
      window.__GAME__.teleportTo(150, -190, Math.PI);
      window.__GAME__.setWeatherMood({ lunarDay: 3, festival: 'none', weather: 'sunny', autoCycle: false });
    });
    await waitForAdvancingFrames(page, 2, 5000);
    const merchantOnNormalDay = await page.evaluate(() => window.__GAME__.getMarketMerchantVisible());

    await page.evaluate(() => {
      window.__GAME__.setWeatherMood({ lunarDay: 1, festival: 'none', weather: 'sunny', autoCycle: false });
    });
    await waitForAdvancingFrames(page, 2, 5000);
    const merchantOnMarketDay = await page.evaluate(() => ({
      visible: window.__GAME__.getMarketMerchantVisible(),
      isMarketDay: window.__GAME__.getSnapshot().calendarWeather.isMarketDay,
      isMarketMerchantActive: window.__GAME__.getSnapshot().isMarketMerchantActive,
    }));

    assert(merchantOnNormalDay === false, `Expected merchant hidden on lunarDay 3, got ${merchantOnNormalDay}`, failures);
    assert(
      merchantOnMarketDay.visible === true &&
        merchantOnMarketDay.isMarketDay === true &&
        merchantOnMarketDay.isMarketMerchantActive === true,
      `Expected merchant visible on lunarDay 1 market day, got ${JSON.stringify(merchantOnMarketDay)}`,
      failures,
    );

    await page.evaluate(() => window.__GAME__.openActivity('trade'));
    await page.waitForSelector('.lk-activity-panel .lk-trade-table', { state: 'visible', timeout: 8000 });
    await waitForAdvancingFrames(page, 2, 5000);

    const rareStallCheck = await page.evaluate(() => {
      const sec = document.querySelector('.lk-rare-stall');
      const txt = sec?.textContent || '';
      return {
        exists: Boolean(sec),
        hasTitle: txt.includes('Gian hàng hiếm (Ngày Chợ Phiên)'),
        cardCount: sec ? sec.querySelectorAll('.lk-activity-card').length : 0,
      };
    });
    assert(
      rareStallCheck.exists && rareStallCheck.hasTitle && rareStallCheck.cardCount >= 2,
      `Rare Market-Day stall missing in trade modal: ${JSON.stringify(rareStallCheck)}`,
      failures,
    );

    await snapShot('04-trade-market.png');

    // Read EXACT displayed buyPrice on first enabled row -> click Buy -> ASSERT coinsBefore - coinsAfter === displayedBuyPrice
    const tradeCheck = await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('.lk-trade-table .lk-trade-row:not(.is-head)'));
      for (let i = 0; i < rows.length; i++) {
        const buyBtn = Array.from(rows[i].querySelectorAll('button')).find(
          (b) => b.textContent?.trim() === 'Mua' && !b.disabled,
        );
        if (buyBtn) {
          const priceText = rows[i].querySelector('.lk-trade-price')?.textContent?.trim() || '';
          const parsed = parseInt(priceText.replace(/[^\d]/g, ''), 10);
          const name = rows[i].querySelector('.lk-trade-name strong')?.textContent?.trim() || '';
          return { rowIndex: i, name, priceText, displayedBuyPrice: parsed };
        }
      }
      return null;
    });
    assert(
      tradeCheck !== null && Number.isFinite(tradeCheck.displayedBuyPrice),
      `Could not find enabled Mua row in trade table`,
      failures,
    );

    const coinsBeforeBuy = await page.evaluate(() => window.__GAME__.getSnapshot().coins);
    const targetBuyRow = page.locator('.lk-trade-table .lk-trade-row:not(.is-head)').nth(tradeCheck.rowIndex);
    await targetBuyRow.locator('button', { hasText: /^Mua$/ }).click();
    await page.waitForTimeout(220);
    const coinsAfterBuy = await page.evaluate(() => window.__GAME__.getSnapshot().coins);
    const actualSpent = coinsBeforeBuy - coinsAfterBuy;

    assert(
      actualSpent === tradeCheck.displayedBuyPrice,
      `Market price consistency BUG! Displayed=${tradeCheck.displayedBuyPrice}đ, actual coins spent=${actualSpent}đ (before=${coinsBeforeBuy}, after=${coinsAfterBuy})`,
      failures,
    );

    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);

    report.steps.marketTrade = {
      merchantOnNormalDay,
      merchantOnMarketDay,
      rareStallCheck,
      priceCheck: {
        item: tradeCheck?.name,
        displayedBuyPrice: tradeCheck?.displayedBuyPrice,
        coinsBeforeBuy,
        coinsAfterBuy,
        actualSpent,
        exactMatch: actualSpent === tradeCheck?.displayedBuyPrice,
      },
    };

    // =========================================================================
    // CHECK 6: Real Bầu Cua Tôm Cá (05-bau-cua.png)
    // =========================================================================
    console.error('[playtest] Check 6: Real Bầu Cua Tôm Cá');
    await page.evaluate(() => window.__GAME__.openActivity('bau_cua'));
    await page.waitForSelector('.lk-baucua-board', { state: 'visible', timeout: 8000 });
    await waitForAdvancingFrames(page, 2, 5000);

    const bauCuaUi = await page.evaluate(() => {
      const panelText = document.querySelector('.lk-activity-panel')?.textContent || '';
      const cells = Array.from(document.querySelectorAll('.lk-baucua-cell')).map((el) => ({
        face: el.dataset.face,
        label: el.querySelector('.lk-baucua-label')?.textContent?.trim() || '',
      }));
      return {
        cells,
        hasForbiddenSum11Text: /tổng\s*(từ|>=|≥)?\s*11/i.test(panelText),
      };
    });

    const expectedLabels = ['Bầu', 'Cua', 'Tôm', 'Cá', 'Gà', 'Nai'];
    const actualLabels = bauCuaUi.cells.map((c) => c.label);
    assert(
      bauCuaUi.cells.length === 6 && expectedLabels.every((l) => actualLabels.includes(l)),
      `Expected 6 Bầu Cua linh vật buttons (${expectedLabels.join(', ')}), got ${JSON.stringify(actualLabels)}`,
      failures,
    );
    assert(
      bauCuaUi.hasForbiddenSum11Text === false,
      `Found forbidden legacy 'tổng từ 11' text in Bầu Cua modal!`,
      failures,
    );

    const coinsBeforeBauCua = await page.evaluate(() => window.__GAME__.getSnapshot().coins);
    await page.locator('.lk-baucua-cell[data-face="bau"]').click();
    await page.waitForTimeout(120);
    await page.locator('.lk-baucua-wrap button.lk-btn-primary', { hasText: /Xóc Bầu Cua/ }).click();
    await page.waitForSelector('.lk-baucua-wrap .lk-activity-result', { state: 'visible', timeout: 6000 });
    await waitForAdvancingFrames(page, 2, 5000);

    const bauCuaAfter = await page.evaluate(() => {
      const diceLabels = Array.from(document.querySelectorAll('.lk-die-face.is-baucua .lk-die-label')).map(
        (el) => el.textContent?.trim() || '',
      );
      const resultText = document.querySelector('.lk-baucua-wrap .lk-activity-result')?.textContent?.trim() || '';
      return {
        diceLabels,
        resultText,
        coinsAfter: window.__GAME__.getSnapshot().coins,
      };
    });
    const bauMatches = bauCuaAfter.diceLabels.filter((l) => l === 'Bầu').length;
    const expectedBauDelta = bauMatches > 0 ? 10 * bauMatches : -10;
    const actualBauDelta = bauCuaAfter.coinsAfter - coinsBeforeBauCua;

    assert(
      bauCuaAfter.diceLabels.length === 3,
      `Expected 3 linh vật dice rendered, got ${bauCuaAfter.diceLabels.length}`,
      failures,
    );
    assert(
      actualBauDelta === expectedBauDelta,
      `Bầu Cua payout math mismatch! dice=${JSON.stringify(bauCuaAfter.diceLabels)}, matches=${bauMatches}, expectedDelta=${expectedBauDelta}, actualDelta=${actualBauDelta}`,
      failures,
    );

    await snapShot('05-bau-cua.png');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);

    report.steps.bauCua = {
      cells: bauCuaUi.cells,
      hasForbiddenSum11Text: bauCuaUi.hasForbiddenSum11Text,
      betOnBau: 10,
      rolledDice: bauCuaAfter.diceLabels,
      bauMatches,
      expectedDelta: expectedBauDelta,
      actualDelta: actualBauDelta,
      resultText: bauCuaAfter.resultText,
    };

    // =========================================================================
    // CHECK 7: Ingredient Cooking + Fire-Control Minigame (06-cooking-fire.png)
    // =========================================================================
    console.error('[playtest] Check 7: Ingredient Cooking + Fire-Control Minigame');
    const preCookState = await page.evaluate(() => {
      const s = window.__GAME__.getSnapshot();
      return {
        hoaSen: s.inventoryIngredients.hoa_sen ?? 0,
        duongPhen: s.inventoryIngredients.duong_phen ?? 0,
        cheHatSenDishes: s.inventoryDishes.che_hat_sen ?? 0,
      };
    });

    await page.evaluate(() => window.__GAME__.openActivity('cook'));
    await page.waitForSelector('.lk-activity-panel .lk-activity-grid', { state: 'visible', timeout: 8000 });
    await waitForAdvancingFrames(page, 2, 5000);

    const cookCardInfo = await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll('.lk-activity-panel .lk-activity-card'));
      for (let i = 0; i < cards.length; i++) {
        const title = cards[i].querySelector('.lk-activity-card-title')?.textContent?.trim() || '';
        if (title.toLowerCase().includes('chè hạt sen')) {
          const ingText = cards[i].querySelector('.lk-ing-req-list')?.textContent?.trim() || '';
          const btnText = cards[i].querySelector('button.lk-btn-primary')?.textContent?.trim() || '';
          return { index: i, title, ingText, btnText };
        }
      }
      return null;
    });
    assert(
      cookCardInfo !== null &&
        cookCardInfo.ingText.includes('Hoa sen') &&
        cookCardInfo.ingText.includes('Đường phèn'),
      `Chè Hạt Sen card missing real ingredients (Hoa sen, Đường phèn): ${JSON.stringify(cookCardInfo)}`,
      failures,
    );

    const cheCard = page.locator('.lk-activity-panel .lk-activity-card').nth(cookCardInfo.index);
    await cheCard.locator('button', { hasText: /Nhóm bếp/ }).click();
    await page.waitForSelector('.lk-fire-wrap .lk-fire-track', { state: 'visible', timeout: 6000 });

    // Hold Space briefly to push flame into sweet zone and capture active fire-control bar!
    await page.keyboard.down('Space');
    await runFramesForMs(page, 650);
    await page.keyboard.up('Space');
    const fireBarVisible = await page.locator('.lk-fire-wrap .lk-fire-cursor').isVisible();
    await snapShot('06-cooking-fire.png');

    // Keep modulating flame lightly until the 4s Fire-Control minigame completes
    const fireWaitStart = Date.now();
    let toggleHold = false;
    while (Date.now() - fireWaitStart < 14000) {
      const stillRunning = await page.locator('.lk-fire-wrap').isVisible();
      if (!stillRunning) break;
      toggleHold = !toggleHold;
      if (toggleHold) await page.keyboard.down('Space');
      else await page.keyboard.up('Space');
      await waitForAdvancingFrames(page, 2, 5000);
      await page.waitForTimeout(160);
    }
    await page.keyboard.up('Space').catch(() => {});
    await page.waitForSelector('.lk-activity-panel .lk-activity-grid', { state: 'visible', timeout: 6000 });

    const postCookState = await page.evaluate(() => {
      const s = window.__GAME__.getSnapshot();
      const resultBanner = document.querySelector('.lk-activity-panel .lk-activity-result')?.textContent?.trim() || '';
      return {
        hoaSen: s.inventoryIngredients.hoa_sen ?? 0,
        duongPhen: s.inventoryIngredients.duong_phen ?? 0,
        cheHatSenDishes: s.inventoryDishes.che_hat_sen ?? 0,
        resultBanner,
      };
    });

    assert(fireBarVisible === true, 'Fire-Control bar did not become visible', failures);
    assert(
      postCookState.hoaSen === preCookState.hoaSen - 2 &&
        postCookState.duongPhen === preCookState.duongPhen - 1 &&
        postCookState.cheHatSenDishes === preCookState.cheHatSenDishes + 1,
      `Cooking did not consume ingredients or add Chè Hạt Sen: pre=${JSON.stringify(preCookState)}, post=${JSON.stringify(postCookState)}`,
      failures,
    );

    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);

    report.steps.cookingFire = {
      cardInfo: cookCardInfo,
      fireBarVisible,
      preCookState,
      postCookState,
    };

    // =========================================================================
    // CHECK 8: Real Watercolor Sketch Capture (K) + Journal Lightbox (07-watercolor-sketch.png)
    // =========================================================================
    console.error('[playtest] Check 8: Real Watercolor Sketch Capture (K) + Journal Lightbox');
    const chuaCauYaw = yawFacing(96.8, 111.2, 118, 110);
    await page.evaluate((yaw) => {
      window.__GAME__.setHour(15.2);
      window.__GAME__.setWeatherMood({ weather: 'sunny', autoCycle: false });
      window.__GAME__.teleportTo(96.8, 111.2, yaw);
    }, chuaCauYaw);
    await waitForAdvancingFrames(page, 4, 7000);

    await page.keyboard.press('KeyK');
    const sketchWaitStart = Date.now();
    let sketchMeta = { count: 0, sketchedIds: [] };
    while (Date.now() - sketchWaitStart < 12000) {
      await waitForAdvancingFrames(page, 2, 5000);
      sketchMeta = await page.evaluate(() => ({
        count: window.__GAME__.getSketchCount(),
        sketchedIds: [...window.__GAME__.getSnapshot().sketchedIds],
      }));
      if (sketchMeta.count >= 1 && sketchMeta.sketchedIds.length >= 1) break;
    }

    const latestSketchId = sketchMeta.sketchedIds[sketchMeta.sketchedIds.length - 1] ?? null;
    const sketchDataInfo = latestSketchId
      ? await page.evaluate(async (id) => {
          const url = await window.__GAME__.getSketchImage(id);
          return {
            hasUrl: typeof url === 'string',
            prefixOk: typeof url === 'string' && url.startsWith('data:image/jpeg;base64,'),
            length: typeof url === 'string' ? url.length : 0,
          };
        }, latestSketchId)
      : { hasUrl: false, prefixOk: false, length: 0 };

    assert(
      sketchMeta.count >= 1 && Boolean(latestSketchId),
      `Expected getSketchCount() >= 1 & sketchedIds after pressing K, got ${JSON.stringify(sketchMeta)}`,
      failures,
    );
    assert(
      sketchDataInfo.prefixOk && sketchDataInfo.length > 5000,
      `Expected real JPEG dataURL (length > 5000) from getSketchImage('${latestSketchId}'), got ${JSON.stringify(sketchDataInfo)}`,
      failures,
    );

    // Open Journal (J) -> Ký họa & Ca dao -> verify <img> thumbnail -> open Lightbox!
    await page.keyboard.press('KeyJ');
    await page.waitForFunction(() => window.__GAME__.getSnapshot().activeModal === 'journal', undefined, { timeout: 6000 });
    await page.locator('.lk-journal-panel .lk-tab-btn', { hasText: 'Ký họa & Ca dao' }).click();
    await page.waitForSelector('.lk-sketch-gallery img.lk-sketch-thumb', { state: 'visible', timeout: 8000 });

    const thumbCheck = await page.evaluate(() => {
      const img = document.querySelector('.lk-sketch-gallery img.lk-sketch-thumb');
      return {
        exists: Boolean(img),
        srcOk: Boolean(img && img.src.startsWith('data:image/')),
        naturalWidth: img ? img.naturalWidth : 0,
        naturalHeight: img ? img.naturalHeight : 0,
      };
    });
    assert(
      thumbCheck.exists && thumbCheck.srcOk && thumbCheck.naturalWidth > 100,
      `Journal watercolor <img> thumbnail failed to render: ${JSON.stringify(thumbCheck)}`,
      failures,
    );

    await page.locator('.lk-sketch-frame.has-image').first().click();
    await page.waitForSelector('.lk-sketch-lightbox:not(.lk-hidden) .lk-sketch-lightbox-img', {
      state: 'visible',
      timeout: 6000,
    });
    await page.waitForTimeout(250);
    await snapShot('07-watercolor-sketch.png');

    // Esc closes Lightbox first, second Esc closes Journal
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);

    report.steps.watercolorSketch = {
      sketchMeta,
      latestSketchId,
      sketchDataInfo,
      thumbCheck,
    };

    // =========================================================================
    // CHECK 9: In-3D Fishing (F) (08-fishing.png)
    // =========================================================================
    console.error('[playtest] Check 9: In-3D Fishing (F)');
    // fish_cau_da_reu dock spot at (48, -242), facing east (Math.PI * 0.5) toward river at (66, -242)
    await page.evaluate(() => {
      window.__GAME__.setHour(10.8);
      window.__GAME__.teleportTo(48, -242, Math.PI * 0.5);
    });
    await waitForAdvancingFrames(page, 2, 5000);

    const preFish = await page.evaluate(() => ({
      fishCaughtCount: window.__GAME__.getSnapshot().fishCaughtCount,
      caCount: window.__GAME__.getSnapshot().inventoryIngredients.ca ?? 0,
    }));

    await page.keyboard.press('KeyF');
    await waitForAdvancingFrames(page, 2, 5000);

    const fishCastCheck = await page.evaluate(() => {
      const hud = document.getElementById('fishing-hud');
      return {
        state: window.__GAME__.getFishingState(),
        hudVisible: Boolean(hud && !hud.classList.contains('lk-hidden')),
      };
    });
    assert(
      fishCastCheck.state !== 'idle' && fishCastCheck.hudVisible,
      `Expected fishing active & #fishing-hud visible after F, got ${JSON.stringify(fishCastCheck)}`,
      failures,
    );

    // Wait for 'casting' (0.55s) -> 'waiting'
    const castWaitStart = Date.now();
    while (Date.now() - castWaitStart < 4000) {
      await waitForAdvancingFrames(page, 1, 5000);
      const st = await page.evaluate(() => window.__GAME__.getFishingState());
      if (st === 'waiting' || st === 'bite') break;
    }

    await page.evaluate(() => window.__GAME__.forceFishingBite());
    await waitForAdvancingFrames(page, 2, 5000);

    const biteCheck = await page.evaluate(() => {
      const hud = document.getElementById('fishing-hud');
      const label = hud?.querySelector('.lk-fishing-label')?.textContent?.trim() || '';
      return {
        state: window.__GAME__.getFishingState(),
        isBiteClass: Boolean(hud?.classList.contains('is-bite')),
        label,
      };
    });
    assert(
      biteCheck.state === 'bite' && biteCheck.isBiteClass && biteCheck.label.includes('[F] Kéo cần!'),
      `Expected '[F] Kéo cần!' pulsing on forceFishingBite(), got ${JSON.stringify(biteCheck)}`,
      failures,
    );

    await snapShot('08-fishing.png');

    await page.keyboard.press('KeyF');
    await runFramesForMs(page, 500);

    const postFish = await page.evaluate(() => ({
      fishCaughtCount: window.__GAME__.getSnapshot().fishCaughtCount,
      caCount: window.__GAME__.getSnapshot().inventoryIngredients.ca ?? 0,
      state: window.__GAME__.getFishingState(),
    }));
    assert(
      postFish.fishCaughtCount === preFish.fishCaughtCount + 1 &&
        postFish.caCount === preFish.caCount + 1,
      `Expected fishCaughtCount & ca ingredient to increment +1: pre=${JSON.stringify(preFish)}, post=${JSON.stringify(postFish)}`,
      failures,
    );

    report.steps.fishing = { preFish, fishCastCheck, biteCheck, postFish };

    // =========================================================================
    // CHECK 10: Cinematic Seat Camera & Hide HUD (H) (09 & 10)
    // =========================================================================
    console.error('[playtest] Check 10: Cinematic Seat Camera & Hide HUD (H)');
    // Wait until fishing finishes returning to idle, then teleport beside seat_bridge_view (42, -250.5)
    await runFramesForMs(page, 900);
    await page.evaluate(() => {
      window.__GAME__.setHour(16.2);
      window.__GAME__.teleportTo(42, -249.3, Math.PI);
    });
    await waitForAdvancingFrames(page, 2, 5000);

    const seatNearest = await page.evaluate(() => window.__GAME__.getSnapshot().nearestInteractable);
    await page.keyboard.press('KeyE');
    await runFramesForMs(page, 850);

    const seatState = await page.evaluate(() => {
      const pill = document.getElementById('sitting-pill');
      const pillVisible = Boolean(pill && !pill.classList.contains('lk-hidden'));
      const pillText = pill?.textContent?.trim() || '';
      return {
        isSitting: window.__GAME__.isPlayerSitting(),
        isCinematicActive: window.__GAME__.isCinematicActive(),
        pillVisible,
        pillText,
      };
    });
    assert(
      seatState.isSitting === true && seatState.isCinematicActive === true,
      `Expected sitting + cinematic camera active after E on seat (nearest=${seatNearest?.kind}), got ${JSON.stringify(seatState)}`,
      failures,
    );
    assert(
      seatState.pillVisible && seatState.pillText.includes('WASD') && seatState.pillText.includes('đứng dậy'),
      `Expected calm #sitting-pill with 'WASD để đứng dậy', got ${JSON.stringify(seatState)}`,
      failures,
    );
    await snapShot('09-cinematic-seat.png');

    // Press H -> Hide HUD
    await page.keyboard.press('KeyH');
    await waitForAdvancingFrames(page, 2, 5000);
    const hudHiddenState = await page.evaluate(() => {
      const chrome = document.querySelector('.lk-hud-chrome');
      const badge = document.getElementById('hud-hidden-badge');
      return {
        isHudHidden: window.__GAME__.isHudHidden(),
        chromeHidden: Boolean(chrome?.classList.contains('lk-hidden')),
        badgeVisible: Boolean(badge && !badge.classList.contains('lk-hidden')),
      };
    });
    assert(
      hudHiddenState.isHudHidden === true && hudHiddenState.chromeHidden === true && hudHiddenState.badgeVisible === true,
      `Expected H to hide HUD chrome & show restore badge, got ${JSON.stringify(hudHiddenState)}`,
      failures,
    );
    await snapShot('10-hud-hidden.png');

    // Press H again -> restore HUD
    await page.keyboard.press('KeyH');
    await waitForAdvancingFrames(page, 2, 5000);
    const hudRestored = await page.evaluate(() => !window.__GAME__.isHudHidden());
    assert(hudRestored === true, 'Expected second H press to restore HUD', failures);

    // Stand up from seat via W
    await holdForward(page, 300, false);
    const stoodUp = await page.evaluate(() => !window.__GAME__.isPlayerSitting());
    assert(stoodUp === true, 'Expected W to stand up from seat', failures);

    report.steps.cinematicSeatAndHudHide = {
      seatState,
      hudHiddenState,
      hudRestored,
      stoodUp,
    };

    // =========================================================================
    // CHECK 11: Road Event Banner (11-road-event.png)
    // =========================================================================
    console.error('[playtest] Check 11: Road Event Banner');
    const rumorsBeforeEvent = await page.evaluate(() => window.__GAME__.getSnapshot().rumors.length);
    await page.evaluate(() => {
      window.__GAME__.forceRoadEvent('peddler_rumor');
    });
    await waitForAdvancingFrames(page, 2, 5000);

    const roadBannerShown = await page.evaluate(() => {
      const el = document.getElementById('road-event-banner');
      const btns = el ? Array.from(el.querySelectorAll('.lk-road-event-choices button')).map((b) => b.textContent?.trim() || '') : [];
      return {
        visible: Boolean(el && !el.classList.contains('lk-hidden')),
        activeModal: window.__GAME__.getSnapshot().activeModal,
        title: el?.querySelector('.lk-road-event-title')?.textContent?.trim() || '',
        choices: btns,
      };
    });
    assert(
      roadBannerShown.visible && roadBannerShown.activeModal === 'none' && roadBannerShown.choices.length >= 1,
      `Road event banner did not render non-blocking with choices: ${JSON.stringify(roadBannerShown)}`,
      failures,
    );
    await snapShot('11-road-event.png');

    await page.locator('#road-event-banner .lk-road-event-choices button').first().click();
    await waitForAdvancingFrames(page, 2, 5000);
    await page.waitForTimeout(200);

    const roadBannerResolved = await page.evaluate(() => {
      const el = document.getElementById('road-event-banner');
      const s = window.__GAME__.getSnapshot();
      return {
        hidden: Boolean(el?.classList.contains('lk-hidden')),
        activeRoadEvent: s.activeRoadEvent,
        rumorsAfter: s.rumors.length,
        latestRumor: s.rumors[s.rumors.length - 1] ?? null,
      };
    });
    assert(
      roadBannerResolved.hidden &&
        roadBannerResolved.activeRoadEvent === null &&
        roadBannerResolved.rumorsAfter > rumorsBeforeEvent,
      `Road event choice did not resolve & add rumor: before=${rumorsBeforeEvent}, after=${JSON.stringify(roadBannerResolved)}`,
      failures,
    );

    report.steps.roadEvent = {
      shown: roadBannerShown,
      resolved: roadBannerResolved,
    };

    // =========================================================================
    // CHECK 13: Core Regressions (Swim, Side Bridge Jump, V, Ctrl, Audio, Save v4, WebGL, Map Labels, 1024x600)
    // =========================================================================
    console.error('[playtest] Check 13: Core Regressions');

    // 13A: Swimming across river (west bank (55,-274) -> east bank x > 72)
    await page.evaluate(() => {
      window.__GAME__.setHour(10.5);
      window.__GAME__.teleportTo(55, -274, Math.PI * 0.5);
    });
    await waitForAdvancingFrames(page, 1, 5000);
    let enteredSwim = false;
    await page.keyboard.down('ShiftLeft');
    await page.keyboard.down('KeyW');
    const swimT0 = Date.now();
    try {
      while (Date.now() - swimT0 < 40000) {
        await waitForAdvancingFrames(page, 2, 6000);
        const cur = await page.evaluate(() => ({
          pos: window.__GAME__.getSnapshot().playerPos,
          swimming: window.__GAME__.isPlayerSwimming(),
        }));
        if (cur.swimming) enteredSwim = true;
        if (cur.pos.x >= 73.0) break;
      }
    } finally {
      await page.keyboard.up('KeyW');
      await page.keyboard.up('ShiftLeft');
    }
    const swimEndPos = await page.evaluate(() => window.__GAME__.getSnapshot().playerPos);
    assert(enteredSwim === true && swimEndPos.x > 72, `Swim regression failed! enteredSwim=${enteredSwim}, endX=${swimEndPos.x.toFixed(2)}`, failures);

    // 13B: Jumping onto Cầu Đá Rêu from the side (y >= 3.2)
    await page.evaluate(() => {
      window.__GAME__.teleportTo(71.5, -251.1, Math.PI);
    });
    await waitForAdvancingFrames(page, 1, 5000);
    await page.keyboard.down('ShiftLeft');
    await page.keyboard.down('KeyW');
    await waitForAdvancingFrames(page, 1, 4000);
    await page.keyboard.press('Space');
    let sideJumpLanded = null;
    const jStart = Date.now();
    let jRetries = 0;
    try {
      while (Date.now() - jStart < 18000) {
        await waitForAdvancingFrames(page, 1, 5000);
        const p = await page.evaluate(() => window.__GAME__.getSnapshot().playerPos);
        if (p.y >= 3.2 && Math.abs(p.z - -255) < 2.8) {
          sideJumpLanded = p;
          break;
        }
        if (jRetries < 3 && p.z > -252.5) {
          await page.keyboard.press('Space');
          jRetries++;
        }
      }
    } finally {
      await page.keyboard.up('KeyW');
      await page.keyboard.up('ShiftLeft');
    }
    const sideJumpBest = sideJumpLanded ?? (await page.evaluate(() => window.__GAME__.getSnapshot().playerPos));
    assert(
      sideJumpBest.y >= 3.2 && Math.abs(sideJumpBest.z - -255) < 2.8,
      `Bridge side jump regression failed! pos=${JSON.stringify(sideJumpBest)}`,
      failures,
    );

    // 13C: V 1st/3rd person + Ctrl pointer-lock handler intact
    await page.evaluate(() => {
      window.__GAME__.teleportTo(0, -234, Math.PI);
    });
    await waitForAdvancingFrames(page, 1, 5000);
    const camBeforeV = await page.evaluate(() => window.__GAME__.getCameraMode());
    await page.keyboard.press('KeyV');
    await waitForAdvancingFrames(page, 1, 5000);
    const camInFp = await page.evaluate(() => window.__GAME__.getCameraMode());
    const retInFp = await isReticleVisible(page);
    await page.keyboard.press('KeyV');
    await waitForAdvancingFrames(page, 1, 5000);
    const camBackTp = await page.evaluate(() => window.__GAME__.getCameraMode());
    const retBackTp = await isReticleVisible(page);
    assert(
      camBeforeV === 'third_person' && camInFp === 'first_person' && retInFp === true && camBackTp === 'third_person' && retBackTp === false,
      `V camera toggle failed: before=${camBeforeV}, fp=${camInFp}/${retInFp}, back=${camBackTp}/${retBackTp}`,
      failures,
    );

    // Ctrl pointer-lock handler intact check
    await page.evaluate(() => {
      const c = document.getElementById('game-canvas');
      window.__plCalls = 0;
      window.__origReqPL = c.requestPointerLock;
      c.requestPointerLock = function () {
        window.__plCalls++;
      };
    });
    await page.keyboard.press('ControlLeft');
    await page.waitForTimeout(100);
    const ctrlPointerLockCalls = await page.evaluate(() => {
      const c = document.getElementById('game-canvas');
      if (window.__origReqPL) c.requestPointerLock = window.__origReqPL;
      return window.__plCalls || 0;
    });
    assert(ctrlPointerLockCalls >= 1, `Ctrl pointer-lock handler did not invoke requestPointerLock (calls=${ctrlPointerLockCalls})`, failures);

    // 13D: Audio AnalyserNode (unlocked, active > 0, mute ~0, unmute > 0)
    const audioUnlocked = await page.evaluate(() => window.__GAME__.isAudioUnlocked());
    const activeEnergy = await samplePeakAudioEnergy(page, 550, 35);
    await page.keyboard.press('Escape');
    await page.waitForSelector('#chk-mute-audio', { state: 'visible', timeout: 6000 });
    await page.locator('#chk-mute-audio').check();
    await page.waitForTimeout(380);
    const mutedEnergy = await samplePeakAudioEnergy(page, 320, 35);
    await page.locator('#chk-mute-audio').uncheck();
    await page.waitForTimeout(260);
    await page.locator('#btn-resume').click();
    await page.waitForFunction(() => window.__GAME__.getSnapshot().activeModal === 'none', undefined, { timeout: 6000 });
    const unmutedEnergy = await samplePeakAudioEnergy(page, 550, 35);

    assert(audioUnlocked === true, 'Audio not unlocked', failures);
    assert(activeEnergy.peak > 0.0001, `Active audio peak <= 0.0001: ${activeEnergy.peak}`, failures);
    assert(mutedEnergy.peak < 0.002, `Muted audio peak >= 0.002: ${mutedEnergy.peak}`, failures);
    assert(unmutedEnergy.peak > 0.0001, `Unmuted audio peak <= 0.0001: ${unmutedEnergy.peak}`, failures);

    // Ensure dinh_lang_co is discovered too so all 3 northern map labels (dinh_lang_co, lang_an_yen, cau_da_reu) render!
    await page.evaluate(() => {
      window.__GAME__.teleportTo(-55, -265, Math.PI);
    });
    await waitForAdvancingFrames(page, 3, 5000);
    await page.evaluate(() => {
      window.__GAME__.teleportTo(0, -234, Math.PI);
    });
    await waitForAdvancingFrames(page, 3, 5000);

    // 13E: Save v4 + Reload + Continue Persistence (zero base64 in localStorage!)
    const preSave = await page.evaluate(() => {
      const ok = window.__GAME__.saveNow();
      const raw = localStorage.getItem('lu_khach_co_huong_save') || '';
      const parsed = raw ? JSON.parse(raw) : null;
      const s = window.__GAME__.getSnapshot();
      return {
        savedOk: ok,
        storedVersion: parsed?.version ?? null,
        containsBase64: raw.includes('data:image/'),
        coins: s.coins,
        fishCaughtCount: s.fishCaughtCount,
        petsGivenCount: s.petsGivenCount,
        rumorsCount: s.rumors.length,
        sketchedIdsCount: s.sketchedIds.length,
        playerPos: s.playerPos,
      };
    });
    assert(preSave.savedOk === true && preSave.storedVersion === 4, `Expected v4 save, got ${JSON.stringify(preSave)}`, failures);
    assert(preSave.containsBase64 === false, `localStorage save must NOT contain base64 data:image/ URLs!`, failures);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.__GAME__), undefined, { timeout: 25000 });
    await page.waitForSelector('#btn-continue', { state: 'visible', timeout: 12000 });
    await page.locator('#btn-continue').click();
    await page.waitForFunction(() => window.__GAME__.getSnapshot().started === true, undefined, { timeout: 12000 });
    await waitForAdvancingFrames(page, 3, 8000);

    const postReload = await page.evaluate(() => {
      const s = window.__GAME__.getSnapshot();
      return {
        coins: s.coins,
        fishCaughtCount: s.fishCaughtCount,
        petsGivenCount: s.petsGivenCount,
        rumorsCount: s.rumors.length,
        sketchedIdsCount: s.sketchedIds.length,
        playerPos: s.playerPos,
      };
    });
    const reloadDelta = Math.hypot(postReload.playerPos.x - preSave.playerPos.x, postReload.playerPos.z - preSave.playerPos.z);
    assert(
      postReload.coins === preSave.coins &&
        postReload.fishCaughtCount === preSave.fishCaughtCount &&
        postReload.petsGivenCount === preSave.petsGivenCount &&
        postReload.rumorsCount === preSave.rumorsCount &&
        postReload.sketchedIdsCount === preSave.sketchedIdsCount &&
        reloadDelta < 1.5,
      `Save v4 Continue mismatch! pre=${JSON.stringify(preSave)}, post=${JSON.stringify(postReload)}, delta=${reloadDelta.toFixed(2)}`,
      failures,
    );

    // 13F: WebGL Context Loss & Restore
    const ctxResult = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const canvas = document.getElementById('game-canvas');
          const gl = window.__GAME__.renderer.getContext();
          const ext = gl.getExtension('WEBGL_lose_context');
          if (!ext) {
            resolve({ ok: false, reason: 'WEBGL_lose_context unavailable' });
            return;
          }
          let lostFired = false;
          let restoredFired = false;
          const timer = setTimeout(() => resolve({ ok: false, lostFired, restoredFired, reason: 'timeout' }), 8000);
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
    const restoredFrames = await waitForAdvancingFrames(page, 3, 12000);
    assert(ctxResult.ok && ctxResult.lostFired && ctxResult.restoredFired, `WebGL restore failed: ${JSON.stringify(ctxResult)}`, failures);
    assert(restoredFrames.ok && restoredFrames.calls > 0, 'WebGL frames did not resume after restore', failures);

    // 13G: World Map 3 Northern Labels Non-Collision Check (13-world-map-labels.png)
    await page.keyboard.press('KeyM');
    await page.waitForFunction(() => window.__GAME__.getSnapshot().activeModal === 'map', undefined, { timeout: 6000 });
    await waitForAdvancingFrames(page, 2, 5000);
    const mapLabelsCheck = await page.evaluate(() => {
      // Compute exact 512px label rects matching WorldMapModal.ts LANDMARK_LABEL_OFFSETS
      const size = 512;
      const HALF = 600;
      const SPAN = 1200;
      const worldToCanvas = (wx, wz) => ({ cx: ((wx + HALF) / SPAN) * size, cy: ((wz + HALF) / SPAN) * size });
      const c = document.createElement('canvas');
      const ctx = c.getContext('2d');
      ctx.font = '600 8.5px "Segoe UI", Arial, sans-serif';
      const targets = [
        { id: 'dinh_lang_co', name: 'Đình Làng Cổ', x: -55, z: -265, dx: -30, dy: -22 },
        { id: 'lang_an_yen', name: 'Làng An Yên', x: 0, z: -240, dx: -4, dy: 9 },
        { id: 'cau_da_reu', name: 'Cầu Đá Rêu', x: 62, z: -255, dx: 36, dy: -6 },
      ];
      const rects = targets.map((t) => {
        const p = worldToCanvas(t.x, t.z);
        const w = ctx.measureText(t.name).width + 6;
        const lx = Math.max(w * 0.5 + 4, Math.min(size - w * 0.5 - 4, p.cx + t.dx));
        const ly = Math.max(12, Math.min(size - 16, p.cy + t.dy));
        return {
          id: t.id,
          left: Math.round(lx - w * 0.5),
          right: Math.round(lx + w * 0.5),
          top: Math.round(ly - 1),
          bottom: Math.round(ly + 10.5),
        };
      });
      const overlaps = [];
      for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
          const a = rects[i];
          const b = rects[j];
          const ov = !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
          if (ov) overlaps.push([a.id, b.id]);
        }
      }
      const snap = window.__GAME__.getSnapshot();
      return {
        all3Discovered: ['dinh_lang_co', 'lang_an_yen', 'cau_da_reu'].every((id) =>
          snap.discoveredLandmarks.includes(id),
        ),
        rects,
        overlaps,
      };
    });
    assert(
      mapLabelsCheck.all3Discovered && mapLabelsCheck.overlaps.length === 0,
      `Northern map labels collision or missing discovery: ${JSON.stringify(mapLabelsCheck)}`,
      failures,
    );
    await snapShot('13-world-map-labels.png');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);

    // 13H: 1024x600 Compact Layout Check (12-compact-1024x600.png)
    await page.setViewportSize({ width: 1024, height: 600 });
    await page.evaluate(() => {
      window.__GAME__.setHour(10.4);
      window.__GAME__.teleportTo(0, -234, Math.PI);
    });
    await runFramesForMs(page, 1200);

    const compactLayout = await page.evaluate(() => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const getBox = (el) => {
        if (!el) return null;
        const st = window.getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity || '1') < 0.05) return null;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return null;
        return {
          left: Math.round(r.left),
          top: Math.round(r.top),
          right: Math.round(r.right),
          bottom: Math.round(r.bottom),
          width: Math.round(r.width),
          height: Math.round(r.height),
        };
      };
      const overlaps = (a, b) =>
        Boolean(a && b && !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top));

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
        const b = getBox(document.querySelector(sel));
        if (!b) continue;
        boxes[sel] = b;
        if (b.left < -1 || b.top < -1 || b.right > vw + 1 || b.bottom > vh + 1) {
          clipped.push({ sel, box: b });
        }
      }

      const topLevelGroups = ['.lk-top-left', '.lk-top-center', '.lk-top-right', '#vehicle-strip', '.lk-bottom-right-hints'];
      const overlapPairs = [];
      for (let i = 0; i < topLevelGroups.length; i++) {
        for (let j = i + 1; j < topLevelGroups.length; j++) {
          if (overlaps(boxes[topLevelGroups[i]], boxes[topLevelGroups[j]])) {
            overlapPairs.push([topLevelGroups[i], topLevelGroups[j]]);
          }
        }
      }

      // Chinh Phục Thiên Lý tracker badge check
      const qtTitle = document.querySelector('.lk-qt-title')?.textContent?.trim() || '';
      const qtSub = document.querySelector('.lk-qt-sub')?.textContent?.trim() || '';
      const qtCount = document.querySelector('.lk-qt-count')?.textContent?.trim() || '';

      // Top-center guide pin vs #hud-lunar-chip
      const lunarBox = boxes['#hud-lunar-chip'] ?? null;
      const guidePins = Array.from(document.querySelectorAll('.lk-quest-guide-pin, .lk-quest-guide-edge'))
        .map((el) => getBox(el))
        .filter(Boolean);
      const guideTouchesLunar = guidePins.some((gb) => overlaps(gb, lunarBox));

      // Bottom speech bubbles vs .lk-bottom-right-hints
      const hintsBox = boxes['.lk-bottom-right-hints'] ?? null;
      const bubbleBoxes = Array.from(document.querySelectorAll('.lk-npc-bubble'))
        .map((el) => getBox(el))
        .filter(Boolean);
      const bubbleCoversHints = bubbleBoxes.some((bb) => overlaps(bb, hintsBox));

      return {
        vw,
        vh,
        qtTitle,
        qtSub,
        qtCount,
        guidePinsCount: guidePins.length,
        guideTouchesLunar,
        visibleBubblesCount: bubbleBoxes.length,
        bubbleCoversHints,
        clipped,
        overlapPairs,
      };
    });

    assert(compactLayout.clipped.length === 0, `HUD clipped at 1024x600: ${JSON.stringify(compactLayout.clipped)}`, failures);
    assert(compactLayout.overlapPairs.length === 0, `HUD overlap at 1024x600: ${JSON.stringify(compactLayout.overlapPairs)}`, failures);
    assert(compactLayout.guideTouchesLunar === false, `Quest guide pin overlaps #hud-lunar-chip at 1024x600!`, failures);
    assert(compactLayout.bubbleCoversHints === false, `Speech bubble overlaps .lk-bottom-right-hints at 1024x600!`, failures);
    if (compactLayout.qtTitle.includes('Chinh Phục Thiên Lý')) {
      assert(
        /^\d+\/24$/.test(compactLayout.qtCount),
        `Expected Chinh Phục Thiên Lý badge to read X/24, got '${compactLayout.qtCount}' (sub='${compactLayout.qtSub}')`,
        failures,
      );
    }

    await snapShot('12-compact-1024x600.png');
    await context.close();

    // =========================================================================
    // CHECK 13I: Isolated Legacy Save Migrations (v1->v4, v2->v4, v3->v4)
    // =========================================================================
    console.error('[playtest] Check 13I: Legacy Save Migrations v1/v2/v3 -> v4');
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
        await waitForAdvancingFrames(mPage, 2, 10000);

        return await mPage.evaluate(() => {
          const s = window.__GAME__.getSnapshot();
          window.__GAME__.saveNow();
          const upgraded = JSON.parse(localStorage.getItem('lu_khach_co_huong_save') || '{}');
          return {
            playerPos: s.playerPos,
            questsCount: Object.keys(s.quests).length,
            qTeaStatus: s.quests.q_tea?.status,
            coins: s.coins,
            bellRungCount: s.bellRungCount,
            ingredients: { ...s.inventoryIngredients },
            questMarkerMode: s.questMarkerMode,
            upgradedVersion: upgraded.version,
          };
        });
      } finally {
        await mCtx.close().catch(() => {});
      }
    };

    const v1ToV4 = await runLegacyMigrationTest('v1->v4', {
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

    const v2ToV4 = await runLegacyMigrationTest('v2->v4', {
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

    const v3ToV4 = await runLegacyMigrationTest('v3->v4', {
      version: 3,
      savedAt: '2026-10-01T00:00:00.000Z',
      playerPos: { x: 0, y: 4.2, z: -234 },
      playerYaw: 3.14,
      cameraMode: 'third_person',
      vehicleMode: 'foot',
      unlockedVehicles: ['foot', 'sampan'],
      hour: 10.5,
      lunarDay: 1,
      lunarMonth: 3,
      season: 'spring',
      weather: 'sunny',
      festival: 'none',
      autoCycleWeather: true,
      musicStyle: 'auto',
      discoveredLandmarks: ['lang_an_yen', 'cho_phien', 'cau_da_reu'],
      collectedIds: ['col_sen_1'],
      litLanternIds: [],
      bellRungCount: 3,
      beaconLit: false,
      incenseLitCount: 1,
      drumsPlayedCount: 1,
      wishesMadeCount: 0,
      poemsReadCount: 1,
      seatsRestedCount: 1,
      relicsFoundCount: 0,
      coins: 210,
      stamina: 92,
      inventoryGoods: { duong_phen: 2 },
      inventoryDishes: {},
      ownedGear: [],
      lastFortuneDay: null,
      lastFortuneSlipId: null,
      collectedCaDaoIds: [],
      sketchedLandmarks: ['lang_an_yen'],
      wishesLaunched: [],
      minigamesPlayed: { dice: 0, swing: 0, lantern: 0 },
      quests: {
        q_tea: { id: 'q_tea', status: 'active', objectives: [] },
        q_conquer: { id: 'q_conquer', status: 'active', objectives: [] },
      },
      dialogueVars: { greeted_bac_nam: true },
      audio: { master: 0.8, music: 0.6, ambience: 0.7, sfx: 0.8, ui: 0.7, muted: false },
      photosTaken: 2,
      playTimeSec: 360,
      npcChatsWitnessed: 4,
    });

    assert(v1ToV4.upgradedVersion === 4 && v1ToV4.questsCount === 12 && v1ToV4.playerPos.z < -200 && v1ToV4.bellRungCount === 2, `v1->v4 migration invalid: ${JSON.stringify(v1ToV4)}`, failures);
    assert(v2ToV4.upgradedVersion === 4 && v2ToV4.questsCount === 12 && v2ToV4.playerPos.z < -200, `v2->v4 migration invalid: ${JSON.stringify(v2ToV4)}`, failures);
    assert(v3ToV4.upgradedVersion === 4 && v3ToV4.coins === 210 && (v3ToV4.ingredients.hoa_sen ?? 0) >= 2 && (v3ToV4.ingredients.duong_phen ?? 0) >= 1, `v3->v4 migration invalid: ${JSON.stringify(v3ToV4)}`, failures);

    report.steps.regressions = {
      swim: { enteredSwim, endX: Number(swimEndPos.x.toFixed(2)) },
      sideBridgeJump: sideJumpBest,
      cameraVAndCtrl: { camBeforeV, camInFp, retInFp, camBackTp, retBackTp, ctrlPointerLockCalls },
      audioAnalyser: {
        unlocked: audioUnlocked,
        activePeak: Number(activeEnergy.peak.toFixed(6)),
        mutedPeak: Number(mutedEnergy.peak.toFixed(6)),
        unmutedPeak: Number(unmutedEnergy.peak.toFixed(6)),
      },
      saveV4: { preSave, postReload, reloadDelta: Number(reloadDelta.toFixed(3)) },
      webglContextRestore: { ...ctxResult, framesAfterRestore: restoredFrames },
      worldMapNorthLabels: mapLabelsCheck,
      compact1024x600: compactLayout,
      legacyMigrations: { v1ToV4, v2ToV4, v3ToV4 },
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
