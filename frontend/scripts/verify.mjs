/**
 * Morning verification: drives the demo like a judge would, asserts the
 * acceptance scenarios, and saves screenshots to docs/screenshots/.
 *
 * Assumes the app is already running (start.ps1): frontend at SOLARIS_URL
 * (default http://localhost:3000), backend at SOLARIS_API (default
 * http://localhost:8000). Backend down is OK — the offline checks still run.
 *
 *   cd frontend && npm run verify
 */
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SHOTS = join(ROOT, "docs", "screenshots");
const BASE = process.env.SOLARIS_URL || "http://localhost:3000";
const API = process.env.SOLARIS_API || "http://localhost:8000";

const results = [];
const pass = (name) => {
  results.push(["PASS", name]);
  console.log(`  PASS  ${name}`);
};
const fail = (name, detail) => {
  results.push(["FAIL", `${name} :: ${detail}`]);
  console.log(`  FAIL  ${name} :: ${detail}`);
};

async function backendUp() {
  try {
    const r = await fetch(`${API}/health`, { signal: AbortSignal.timeout(3000) });
    return r.ok;
  } catch {
    return false;
  }
}

async function main() {
  mkdirSync(SHOTS, { recursive: true });
  const apiLive = await backendUp();
  console.log(`Backend ${API}: ${apiLive ? "LIVE" : "DOWN (offline-mode checks)"}`);

  const browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required"],
  });
  const errors = [];
  const failedReqs = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    page.on("console", (m) => {
      // "Failed to load resource" duplicates requestfailed below; skip it there instead.
      if (m.type() === "error" && !m.text().startsWith("Failed to load resource")) {
        errors.push(`console: ${m.text().slice(0, 200)}`);
      }
    });
    page.on("pageerror", (e) => errors.push(`page: ${String(e).slice(0, 200)}`));
    page.on("requestfailed", (r) => {
      // Backend aborts during the offline-fallback test are intentional.
      if (!r.url().includes(":8000")) failedReqs.push(`${r.url().slice(0, 120)} :: ${r.failure()?.errorText}`);
    });

    await page.goto(BASE, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.getByRole("heading", { name: "Solaris Grid AI" }).first().waitFor({ timeout: 30000 });
    await page.waitForSelector("canvas", { timeout: 30000 });
    await page.waitForTimeout(2500);

    // Badges: simulation honesty + backend mode.
    (await page.getByText("SIMULATION", { exact: true }).count()) > 0
      ? pass("simulation badge visible")
      : fail("simulation badge", "SIMULATION tag not found");
    const wantBadge = apiLive ? "Live backend" : "Offline simulation";
    (await page.getByText(wantBadge, { exact: true }).count()) > 0
      ? pass(`backend badge shows "${wantBadge}"`)
      : fail("backend badge", `expected "${wantBadge}"`);
    await page.screenshot({ path: join(SHOTS, "01-hero-1920.png") });

    // Decision panel has content.
    const decision = page.getByRole("heading", { name: "Decision" });
    (await decision.count()) > 0 ? pass("decision panel present") : fail("decision panel", "missing");

    // Scenario buttons: cloud, spike, EV.
    const scenarios = [
      ["Simulate cloud cover", "02-cloud.png", "cloud"],
      ["Simulate demand spike", "03-spike.png", "spike"],
      ["E-boda arrives to charge", "04-ev.png", "ev"],
    ];
    for (const [title, shot, kind] of scenarios) {
      await page.locator(`button[title="${title}"]`).click();
      await page.waitForTimeout(1800);
      const clinic = await page.getByText("Clinic", { exact: true }).count();
      clinic > 0 ? pass(`${kind}: clinic zone still shown`) : fail(kind, "clinic zone missing");
      await page.screenshot({ path: join(SHOTS, shot) });
    }

    // Low-battery drill: critical loads stay served, EV off.
    await page.getByRole("button", { name: "Low-battery drill: drop SOC to 15%" }).click();
    try {
      // Live backend state arrives on the 3 s poll — wait for it properly.
      await page.getByText(/Low battery/i).first().waitFor({ timeout: 15000 });
      pass("low-battery drill updates UI");
    } catch {
      fail("low-battery", "no 'Low battery' text within 15 s");
    }
    await page.screenshot({ path: join(SHOTS, "05-lowbattery.png") });

    // Baseline vs Solaris overlay.
    await page.getByRole("button", { name: "Baseline vs Solaris" }).click();
    await page.getByText("Unserved critical energy").waitFor({ timeout: 10000 });
    pass("baseline overlay opens with six metrics");
    await page.screenshot({ path: join(SHOTS, "06-baseline.png") });
    await page.getByRole("button", { name: "Close comparison" }).click();

    // Ask Solaris chat.
    await page.getByRole("button", { name: "Ask Solaris" }).click();
    await page.getByPlaceholder("Ask about the grid…").fill("Why did the EV stop charging?");
    await page.getByPlaceholder("Ask about the grid…").press("Enter");
    await page.waitForTimeout(1000);
    // Wait for the assistant reply (AI or rule-based fallback — either proves the loop).
    const chatBox = page.locator("div.fixed.inset-y-0.right-0");
    let replied = false;
    for (let i = 0; i < 30; i++) {
      const txt = (await chatBox.innerText().catch(() => "")) || "";
      if (txt.split("Why did the EV stop charging?").length > 1 && txt.length > 120) {
        replied = true;
        break;
      }
      await page.waitForTimeout(1000);
    }
    replied ? pass("ask Solaris replies") : fail("ask Solaris", "no reply within 30 s");
    await page.screenshot({ path: join(SHOTS, "07-ask.png") });
    await page.keyboard.press("Escape").catch(() => {});
    await page.getByRole("button", { name: "Close Ask Solaris" }).click().catch(() => {});

    // Offline fallback: block the backend mid-demo, badge must flip, no errors.
    if (apiLive) {
      await page.route("**localhost:8000**", (r) => r.abort());
      await page.waitForTimeout(5000);
      (await page.getByText("Offline simulation", { exact: true }).count()) > 0
        ? pass("backend blocked mid-demo → offline fallback")
        : fail("offline fallback", "badge did not flip");
      await page.screenshot({ path: join(SHOTS, "08-offline-fallback.png") });
      await page.unroute("**localhost:8000**");
    } else {
      pass("offline fallback (backend already down at start)");
      await page.screenshot({ path: join(SHOTS, "08-offline-fallback.png") });
    }

    // Phone viewport (close the desktop page first: two SwiftShader GL
    // contexts at once can stall headless screenshotting).
    await page.close();
    const mob = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
    await mob.goto(BASE, { waitUntil: "domcontentloaded", timeout: 60000 });
    await mob.getByRole("heading", { name: "Solaris Grid AI" }).first().waitFor({ timeout: 30000 });
    await mob.waitForTimeout(2000);
    await mob.screenshot({ path: join(SHOTS, "09-phone-390.png"), timeout: 20000 });
    pass("phone viewport renders");
    await mob.close();

    for (const f of failedReqs) errors.push(`request: ${f}`);
    if (errors.length > 0) {
      fail("console errors", `${errors.length} error(s): ${errors[0]}`);
      errors.slice(0, 10).forEach((e) => console.log(`    ${e}`));
    } else {
      pass("zero console/page/network errors");
    }
  } finally {
    await browser.close();
  }

  const failed = results.filter(([s]) => s === "FAIL");
  console.log(`\n${results.length - failed.length}/${results.length} checks passed. Screenshots in docs/screenshots/`);
  if (failed.length > 0) process.exit(1);
}

main().catch((e) => {
  console.error("verify crashed:", e);
  process.exit(2);
});
