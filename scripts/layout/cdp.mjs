// Minimal Chrome DevTools Protocol driver: launch a headless browser, drive
// page targets, evaluate JS, capture screenshots.
//
// ## The browser: Playwright's bundled headless Chromium, over a pipe
//
// Ben, 2026-12-07: never the system Google Chrome app. This launches the
// `chromium-headless-shell` that the `playwright` dev dependency pins (its
// revision is read from playwright-core's browsers.json, the binary from
// Playwright's own browser cache). That's the same binary
// `chromium.launch({ headless: true })` runs. It's driven over
// `--remote-debugging-pipe`, which is the transport Playwright itself uses:
// no debugging port, no window, nothing that takes focus.
//
// There is deliberately no override for the executable and no fallback. If
// the browser is missing, launch() says how to install it and stops:
//   npx playwright install chromium-headless-shell
// A remote runner points PLAYWRIGHT_BROWSERS_PATH at its Playwright browsers.
//
// Why raw CDP and not Playwright's page API: the checks are written against
// the protocol (touch input, Fetch interception, CPU and network throttling,
// flattened child sessions in check:contact), and every caller keeps working
// unchanged when only the launch and the transport change. Playwright's
// CDPSession can't address child sessions or stream every event with its
// sessionId, which check:contact and check:cwv rely on.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The chromium-headless-shell binary the installed Playwright pins. */
function headlessShell() {
  let pkgDir;
  try {
    pkgDir = dirname(require.resolve("playwright-core/package.json"));
  } catch {
    throw new Error("playwright is not installed. Run `npm install` (it is a devDependency).");
  }
  const { browsers } = JSON.parse(readFileSync(join(pkgDir, "browsers.json"), "utf8"));
  const shell = browsers.find((b) => b.name === "chromium-headless-shell");
  if (!shell) throw new Error("this Playwright has no chromium-headless-shell entry");
  const env = process.env.PLAYWRIGHT_BROWSERS_PATH;
  const root =
    env === "0"
      ? join(pkgDir, ".local-browsers")
      : env ||
        (process.platform === "darwin"
          ? join(homedir(), "Library", "Caches", "ms-playwright")
          : process.platform === "win32"
            ? join(process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local"), "ms-playwright")
            : join(process.env.XDG_CACHE_HOME ?? join(homedir(), ".cache"), "ms-playwright"));
  const dir = join(root, `chromium_headless_shell-${shell.revision}`);
  const sub = existsSync(dir)
    ? readdirSync(dir).find((n) => n.startsWith("chrome-headless-shell-"))
    : null;
  const exe = sub
    ? join(dir, sub, process.platform === "win32" ? "chrome-headless-shell.exe" : "chrome-headless-shell")
    : null;
  if (!exe || !existsSync(exe)) {
    throw new Error(
      `Playwright's headless Chromium (chromium-headless-shell r${shell.revision}) is not installed` +
        `\n  looked in ${dir}` +
        `\n\n  Install it with:\n    npx playwright install chromium-headless-shell\n`
    );
  }
  return exe;
}

/**
 * Starts the browser and returns the driver. `port` is still accepted from
 * the callers that pass one, and ignored. There's no port any more, so two
 * runs on one machine can't collide or adopt each other's browser, which is
 * what the old per-script ports and the stale-port preflight were for.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function launch({ port } = {}) {
  const exe = headlessShell();
  const profile = mkdtempSync(join(tmpdir(), "cdp-profile-"));
  const proc = spawn(
    exe,
    [
      "--headless",
      "--remote-debugging-pipe",
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-extensions",
      "--disable-background-networking",
      "--hide-scrollbars",
      "--mute-audio",
      "--force-device-scale-factor=1",
      "--force-color-profile=srgb",
      "--disable-lcd-text",
      // Extra flags for the environment, space-separated. Containerized
      // runners need "--no-sandbox" (Chromium refuses to start as root
      // without it). Never bake that into the defaults: it turns off a real
      // sandbox, and a local run has no reason to.
      ...(process.env.CHECK_CHROME_FLAGS
        ? process.env.CHECK_CHROME_FLAGS.split(" ")
        : []),
      "about:blank",
    ],
    // fd 3: our commands in, fd 4: the browser's messages out.
    { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] }
  );

  // close() kills the browser on the happy path; this covers every other one.
  // A SIGTERM to this process (a tool timeout, a Ctrl-C) must not leave the
  // browser resident or its profile on disk. Registered before the handshake,
  // so a launch that never comes up also cleans up after itself. It's all
  // synchronous because an "exit" handler can't await.
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    try {
      proc.kill("SIGKILL");
    } catch {
      /* already gone */
    }
    try {
      rmSync(profile, { recursive: true, force: true });
    } catch {
      /* a profile left in tmp is not worth failing an exit path over */
    }
  };
  process.once("exit", cleanup);
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    // Explicit exit codes: registering a handler replaces Node's default
    // behaviour of dying from the signal, so without these a killed run would
    // clean up and then report success.
    process.once(signal, () => {
      cleanup();
      process.exit(signal === "SIGINT" ? 130 : 143);
    });
  }

  const browser = connectPipe(proc);
  try {
    await browser.send("Browser.getVersion", {}, undefined, 30000);
  } catch (error) {
    cleanup();
    throw new Error(`headless Chromium did not start (${exe}): ${error.message}`);
  }

  return {
    proc,
    port: null,
    browser,
    async newPage() {
      const { targetId } = await browser.send("Target.createTarget", {
        url: "about:blank",
      });
      const { sessionId } = await browser.send("Target.attachToTarget", {
        targetId,
        flatten: true,
      });
      return makePage(browser, sessionId, targetId);
    },
    async close() {
      try {
        await browser.send("Browser.close", {}, undefined, 5000);
      } catch {
        /* already gone */
      }
      // Through cleanup() rather than proc.kill() directly, so the happy path
      // also removes the profile directory and disarms the exit handler.
      cleanup();
    },
  };
}

/**
 * The protocol over the browser's pipe: one JSON message per command,
 * NUL-terminated in both directions. Same interface the WebSocket client had:
 * `send(method, params, sessionId, timeoutMs)` and `onEvent(fn)`, and events
 * arrive with their `sessionId`.
 */
function connectPipe(proc) {
  const write = proc.stdio[3];
  const read = proc.stdio[4];
  let id = 0;
  const pending = new Map();
  const listeners = new Set();
  let buffer = "";
  let dead = null;

  read.setEncoding("utf8");
  read.on("data", (chunk) => {
    buffer += chunk;
    let end;
    while ((end = buffer.indexOf("\0")) !== -1) {
      const raw = buffer.slice(0, end);
      buffer = buffer.slice(end + 1);
      if (!raw) continue;
      const msg = JSON.parse(raw);
      if (msg.id !== undefined && pending.has(msg.id)) {
        const { resolve: res, reject: rej } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) rej(new Error(JSON.stringify(msg.error)));
        else res(msg.result);
        continue;
      }
      for (const fn of listeners) fn(msg);
    }
  });
  // A browser that exits answers nothing. Fail what is waiting instead of
  // leaving the run on an unsettled await.
  const fail = (why) => {
    dead = new Error(why);
    for (const { reject: rej } of pending.values()) rej(dead);
    pending.clear();
  };
  proc.on("exit", (code, signal) => fail(`browser exited (${signal ?? code})`));
  proc.on("error", (error) => fail(`browser failed to start: ${error.message}`));
  write.on("error", () => {});

  return {
    onEvent: (fn) => (listeners.add(fn), () => listeners.delete(fn)),
    // Every call is bounded. A page laid out in a 15,000px window is enough
    // to take the renderer down, and a dead renderer answers nothing.
    // Without this the run stops on an unsettled await with no output at
    // all, several minutes of work lost and no clue why.
    send(method, params, sessionId, timeoutMs = 180000) {
      if (dead) return Promise.reject(dead);
      const msgId = ++id;
      return new Promise((res, rej) => {
        const timer = setTimeout(() => {
          pending.delete(msgId);
          rej(new Error(`${method} timed out after ${timeoutMs}ms`));
        }, timeoutMs);
        pending.set(msgId, {
          resolve: (v) => (clearTimeout(timer), res(v)),
          reject: (e) => (clearTimeout(timer), rej(e)),
        });
        try {
          write.write(
            JSON.stringify({ id: msgId, method, params: params ?? {}, ...(sessionId ? { sessionId } : {}) }) + "\0"
          );
        } catch (error) {
          clearTimeout(timer);
          pending.delete(msgId);
          rej(error);
        }
      });
    },
  };
}

function makePage(browser, sessionId, targetId) {
  const send = (method, params) => browser.send(method, params, sessionId);

  return {
    sessionId,
    targetId,
    send,

    async init() {
      await send("Page.enable");
      await send("Runtime.enable");
      await send("Network.enable");
    },

    async setViewport(width, height = 900) {
      await send("Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: width <= 900,
        screenWidth: width,
        screenHeight: height,
      });
    },

    // Navigate and wait for the load event plus a quiet beat for fonts and
    // the reveal observer. Reveals are what make text visible at all, so a
    // screenshot or a rect audit taken before they run measures nothing.
    async goto(url, { settle = 900 } = {}) {
      const loaded = new Promise((resolve) => {
        const off = browser.onEvent((msg) => {
          if (
            msg.sessionId === sessionId &&
            msg.method === "Page.loadEventFired"
          ) {
            off();
            resolve();
          }
        });
        setTimeout(() => {
          off();
          resolve();
        }, 25000);
      });
      await send("Page.navigate", { url });
      await loaded;
      await this.eval("document.fonts ? document.fonts.ready.then(()=>1) : 1", {
        awaitPromise: true,
      });
      // Freeze motion, then reveal. getBoundingClientRect() includes the
      // transform, so an element caught mid-reveal measures somewhere it will
      // never actually be — which showed up as pages that appeared to lay out
      // differently in two windows when all that differed was how far the
      // transition had got. Kill transitions and animations first, then add
      // `in` so the reveal lands instantly rather than over 600ms.
      await this.eval(
        `(() => {
           const s = document.createElement("style");
           s.textContent = "*, *::before, *::after { transition: none !important; animation: none !important; }";
           document.head.appendChild(s);
           document.querySelectorAll(".rv").forEach((e) => e.classList.add("in"));
           return 1;
         })()`
      );
      await sleep(settle);
    },

    async eval(expression, opts = {}) {
      const res = await send("Runtime.evaluate", {
        expression,
        returnByValue: true,
        awaitPromise: opts.awaitPromise ?? false,
      });
      if (res.exceptionDetails) {
        throw new Error(
          res.exceptionDetails.exception?.description ??
            JSON.stringify(res.exceptionDetails)
        );
      }
      return res.result.value;
    },

    async screenshot({ fullPage = true } = {}) {
      const res = await send("Page.captureScreenshot", {
        format: "png",
        captureBeyondViewport: fullPage,
        optimizeForSpeed: false,
      });
      return Buffer.from(res.data, "base64");
    },

    async close() {
      await browser.send("Target.closeTarget", { targetId });
    },
  };
}
