import { chromium } from "playwright-core";
const BASE = process.env.BASE || "http://127.0.0.1:3001";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const errs = [];
async function shot(name, hash, w, h, wait = 3500, full = false) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  p.on("console", (m) => { if (m.type() === "error") errs.push(name + ": " + m.text()); });
  p.on("pageerror", (e) => errs.push(name + " PAGEERROR: " + e.message));
  await p.goto(BASE + "/" + hash, { waitUntil: "networkidle" });
  await p.waitForTimeout(wait);
  await p.screenshot({ path: "shots/" + name + ".png", fullPage: full });
  const overflow = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
  if (overflow) errs.push(name + ": horizontal overflow");
  return p;
}
const mode = process.argv[2] || "static";
if (mode === "static") {
  await (await shot("landing-1440", "", 1440, 900)).close();
  await (await shot("landing-full-1440", "", 1440, 900, 4000, true)).close();
  await (await shot("landing-390", "", 390, 844, 3000, true)).close();
  await (await shot("cover-1440", "#/app", 1440, 900, 3000, true)).close();
  await (await shot("verify-1440", "#/app/verify", 1440, 900, 7000, true)).close();
  await (await shot("inspector-1440", "#/app/inspector", 1440, 900, 3000, true)).close();
  await (await shot("vault-1440", "#/app/vault", 1440, 900, 2500, true)).close();
  await (await shot("cover-390", "#/app", 390, 844, 3000, true)).close();
}
if (mode === "flow") {
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  p.on("pageerror", (e) => errs.push("flow PAGEERROR: " + e.message));
  await p.goto(BASE + "/#/app", { waitUntil: "networkidle" });
  await p.waitForTimeout(2500);
  await p.locator(".pg-zone").nth(Number(process.env.ZONE || 1)).click();
  await p.getByRole("radio", { name: new RegExp(process.env.MODE || "monsoon", "i") }).click();
  await p.getByRole("button", { name: /Lock payout/i }).click();
  await p.waitForTimeout(1500);
  await p.screenshot({ path: "shots/flow-1-locking.png", fullPage: true });
  await p.waitForSelector(".pg-card--receipt", { timeout: 60000 });
  await p.waitForTimeout(2500);
  await p.screenshot({ path: "shots/flow-2-receipt.png", fullPage: true });
  console.log("RESULT", await p.locator(".pg-card--receipt h2").innerText(), "|", (await p.locator(".pg-trace").first().innerText()).replace(/\n/g, " "));
  await p.getByRole("link", { name: /Verify this receipt/i }).click();
  await p.waitForTimeout(7000);
  await p.screenshot({ path: "shots/flow-3-verify.png", fullPage: true });
  console.log("VERIFY", (await p.locator(".pg-checks").innerText()).replace(/\n/g, " | "));
  // refusal judge test
  await p.goto(BASE + "/#/app", { waitUntil: "networkidle" }); await p.waitForTimeout(2000);
  await p.getByRole("button", { name: /monsoon/i }).first().click();
  await p.waitForTimeout(4000);
  console.log("REFUSAL", (await p.locator(".pg-refusal").innerText()).replace(/\n/g, " | "));
  await p.locator(".pg-refusal").screenshot({ path: "shots/flow-4-refusal.png" });
}
console.log("ERRORS", JSON.stringify(errs, null, 1));
await b.close();
