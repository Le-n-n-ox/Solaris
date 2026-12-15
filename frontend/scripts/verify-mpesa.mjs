// M-Pesa (Paystack sandbox) end-to-end check on the rider page using Paystack's test number.
// Usage: BASE=http://localhost:3000 node scripts/verify-mpesa.mjs [screenshotDir]
import { chromium } from "playwright";
const BASE = process.env.BASE ?? "http://localhost:3000";
const out = process.argv[2];
const browser = await chromium.launch({ channel: "chrome" });
const errors = [];
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
await page.goto(`${BASE}/rider`, { waitUntil: "networkidle" });
await page.getByRole("tab", { name: /M-Pesa prompt/ }).waitFor({ timeout: 15000 });
await page.getByPlaceholder("0712 345 678").fill("0710 000 000");
if (out) await page.screenshot({ path: `${out}/13-mpesa-form.png`, fullPage: true });
await page.getByRole("button", { name: /Send M-Pesa prompt/ }).click();
let result = "timeout";
try {
  await page.getByText(/Paid ✓/).waitFor({ timeout: 45000 });
  result = "paid";
} catch {
  result = (await page.textContent("main"))?.slice(0, 300) ?? "no text";
}
if (out) await page.screenshot({ path: `${out}/14-mpesa-paid.png`, fullPage: true });
const ref = await page.locator("dd.font-mono").first().textContent().catch(() => null);
console.log(JSON.stringify({ result, reference: ref, errors }, null, 1));
await browser.close();
