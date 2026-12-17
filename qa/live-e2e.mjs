import { chromium } from "playwright-core";

const BASE = process.env.BASE || "https://payung-one.vercel.app";
const browser = await chromium.launch({
  executablePath: "/usr/bin/google-chrome",
  args: ["--no-sandbox"]
});

const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const consoleErrors = [];
const pageErrors = [];
const failedRequests = [];

page.on("console", (m) => {
  if (m.type() === "error") consoleErrors.push(m.text());
});
page.on("pageerror", (e) => pageErrors.push(e.message));
page.on("response", (r) => {
  // Ignore intentional 409 refusal test on /api/policies
  if (r.status() >= 400 && !(r.status() === 409 && r.url().includes("/api/policies"))) {
    failedRequests.push(r.status() + " " + r.url());
  }
});

const report = { base: BASE, steps: {} };

// --- STEP 1: Landing & Navigation ---
console.log("STEP 1: Landing & Navigation...");
await page.goto(BASE + "/", { waitUntil: "networkidle", timeout: 45000 });
await page.waitForTimeout(2000);
const navResults = {};
for (const anchor of ["#how", "#zones", "#proof", "#truth"]) {
  const link = page.locator('a[href="' + anchor + '"]').first();
  if (await link.count()) {
    await link.click();
    await page.waitForTimeout(400);
    const visible = await page.locator(anchor).isVisible();
    navResults[anchor] = visible;
  } else {
    navResults[anchor] = "link_not_found";
  }
}
const overflow1440 = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
report.steps.landing = { navResults, overflow1440 };
console.log("STEP 1 DONE:", JSON.stringify(report.steps.landing));

// --- STEP 2: Real Live Fiber Monsoon Replay Purchase + Verify 4/4 ---
console.log("STEP 2: Monsoon Replay Purchase...");
await page.goto(BASE + "/#/app", { waitUntil: "networkidle", timeout: 45000 });
await page.waitForTimeout(2500);
// Select South Jakarta (Kemang)
await page.locator(".pg-zone", { hasText: /Kemang/i }).first().click();
await page.getByRole("radio", { name: /monsoon/i }).click();
await page.getByRole("button", { name: /Lock payout/i }).click();
await page.waitForSelector(".pg-card--receipt", { timeout: 65000 });
await page.waitForTimeout(1500);
const monsoonText = await page.locator(".pg-card--receipt").innerText();
const monsoonPolicyId = (monsoonText.match(/PYG-[A-Z0-9-]+/) || [])[0] || "UNKNOWN";
const monsoonHeading = await page.locator(".pg-card--receipt h2").innerText();
const monsoonTrace = (await page.locator(".pg-trace").first().innerText()).replace(/\s+/g, " ").trim();

// Click Verify
await page.getByRole("link", { name: /Verify/i }).first().click();
await page.waitForSelector(".pg-checks", { timeout: 30000 });
await page.waitForTimeout(6000);
const monsoonVerifyText = (await page.locator(".pg-checks").innerText()).replace(/\s+/g, " ").trim();
const monsoonVerifyPassCount = await page.locator(".pg-checks .pg-check--ok, .pg-checks [data-ok='true']").count();
// Fetch exact API record for settleMs
const monsoonApi = await page.evaluate(async (id) => {
  const r = await fetch("/api/policies/" + id);
  return r.ok ? r.json() : null;
}, monsoonPolicyId);
report.steps.monsoon = {
  policyId: monsoonPolicyId,
  heading: monsoonHeading,
  trace: monsoonTrace.slice(0, 180),
  settledInMs: monsoonApi?.settledInMs ?? null,
  status: monsoonApi?.status ?? null,
  rainfallMm: monsoonApi?.reading?.rainfallMm ?? null,
  verifyBanner: (await page.locator(".pg-verify-banner, .pg-card h2, .pg-badge").allInnerTexts()).join(" | ").slice(0, 200),
  verifySummary: monsoonVerifyText.slice(0, 300)
};
console.log("STEP 2 DONE:", JSON.stringify(report.steps.monsoon));

// --- STEP 3: Real Live Fiber Dry Replay Purchase + Verify 4/4 ---
console.log("STEP 3: Dry Replay Purchase...");
await page.goto(BASE + "/#/app", { waitUntil: "networkidle", timeout: 45000 });
await page.waitForTimeout(2000);
await page.locator(".pg-zone", { hasText: /Kemang/i }).first().click();
await page.getByRole("radio", { name: /dry/i }).click();
await page.getByRole("button", { name: /Lock payout/i }).click();
await page.waitForSelector(".pg-card--receipt", { timeout: 65000 });
await page.waitForTimeout(1500);
const dryText = await page.locator(".pg-card--receipt").innerText();
const dryPolicyId = (dryText.match(/PYG-[A-Z0-9-]+/) || [])[0] || "UNKNOWN";
const dryHeading = await page.locator(".pg-card--receipt h2").innerText();

await page.getByRole("link", { name: /Verify/i }).first().click();
await page.waitForSelector(".pg-checks", { timeout: 30000 });
await page.waitForTimeout(6000);
const dryVerifyText = (await page.locator(".pg-checks").innerText()).replace(/\s+/g, " ").trim();
const dryApi = await page.evaluate(async (id) => {
  const r = await fetch("/api/policies/" + id);
  return r.ok ? r.json() : null;
}, dryPolicyId);
report.steps.dry = {
  policyId: dryPolicyId,
  heading: dryHeading,
  settledInMs: dryApi?.settledInMs ?? null,
  status: dryApi?.status ?? null,
  rainfallMm: dryApi?.reading?.rainfallMm ?? null,
  verifySummary: dryVerifyText.slice(0, 300)
};
console.log("STEP 3 DONE:", JSON.stringify(report.steps.dry));

// --- STEP 4: 409 Already-Raining Refusal ---
console.log("STEP 4: 409 Refusal...");
await page.goto(BASE + "/#/app", { waitUntil: "networkidle", timeout: 45000 });
await page.waitForTimeout(2000);
await page.getByRole("button", { name: /Try to buy during a monsoon/i }).click();
await page.waitForSelector(".pg-refusal", { timeout: 20000 });
await page.waitForTimeout(1000);
const refusalText = (await page.locator(".pg-refusal").innerText()).replace(/\s+/g, " ").trim();
report.steps.refusal409 = {
  text: refusalText,
  has2020Wib: /1 Jan 2020.*04:00 WIB/i.test(refusalText) || /2020.*04:00/i.test(refusalText)
};
console.log("STEP 4 DONE:", JSON.stringify(report.steps.refusal409));

// --- STEP 5: Real 60-Second Live Window Policy ---
console.log("STEP 5: 60-Second Live Window Policy...");
await page.goto(BASE + "/#/app", { waitUntil: "networkidle", timeout: 45000 });
await page.waitForTimeout(2000);
await page.locator(".pg-zone", { hasText: /Kemang/i }).first().click();
await page.getByRole("radio", { name: /60-second|60s/i }).click();
await page.getByRole("button", { name: /Lock payout/i }).click();
// Wait for locked state (active policy card or receipt or countdown)
await page.waitForTimeout(6000);
const lockedBodyText = await page.locator("main").innerText();
const live60PolicyId = (lockedBodyText.match(/PYG-[A-Z0-9-]+/) || [])[0] || "UNKNOWN";
const live60Initial = live60PolicyId !== "UNKNOWN" ? await page.evaluate(async (id) => {
  const r = await fetch("/api/policies/" + id);
  return r.ok ? r.json() : null;
}, live60PolicyId) : null;
console.log("STEP 5 LOCKED:", live60PolicyId, live60Initial?.status);

// Wait up to 75s for the 60s window to auto-resolve on live testnet
let live60Final = live60Initial;
for (let i = 0; i < 20; i++) {
  await page.waitForTimeout(4000);
  if (live60PolicyId !== "UNKNOWN") {
    live60Final = await page.evaluate(async (id) => {
      const r = await fetch("/api/policies/" + id);
      return r.ok ? r.json() : null;
    }, live60PolicyId);
    if (live60Final && live60Final.status !== "ACTIVE") break;
  }
}
report.steps.live60s = {
  policyId: live60PolicyId,
  initialStatus: live60Initial?.status ?? null,
  finalStatus: live60Final?.status ?? null,
  outcome: live60Final?.outcome ?? null,
  settledInMs: live60Final?.settledInMs ?? null,
  rainfallMm: live60Final?.reading?.rainfallMm ?? null
};
console.log("STEP 5 DONE:", JSON.stringify(report.steps.live60s));

// --- STEP 6: Inspector, Vault, and Bahasa Indonesia (ID) ---
console.log("STEP 6: Inspector, Vault, Bahasa ID...");
await page.goto(BASE + "/#/app/inspector", { waitUntil: "networkidle", timeout: 45000 });
await page.waitForTimeout(2500);
const inspectorText = (await page.locator("main").innerText()).replace(/\s+/g, " ");
const hasRpcMethods = /new_invoice|send_payment|settle_invoice|cancel_invoice/.test(inspectorText);
const healthNow = await page.evaluate(async () => (await fetch("/api/health")).json());

await page.goto(BASE + "/#/app/vault", { waitUntil: "networkidle", timeout: 45000 });
await page.waitForTimeout(2500);
const vaultText = (await page.locator("main").innerText()).replace(/\s+/g, " ");
const hasSweepTx = vaultText.includes("0x6c6496c91943");
const hasCloseProof = vaultText.includes("0x39a988e94b");

// Switch language to ID
const idBtn = page.getByRole("button", { name: /^ID$/i }).first();
await idBtn.click();
await page.waitForTimeout(800);
const vaultIdText = (await page.locator("main").innerText()).replace(/\s+/g, " ").slice(0, 200);
await page.goto(BASE + "/#/app", { waitUntil: "networkidle", timeout: 45000 });
await page.waitForTimeout(1500);
const coverIdText = (await page.locator("main").innerText()).replace(/\s+/g, " ").slice(0, 250);

report.steps.inspectorAndVaultAndId = {
  hasRpcMethods,
  channel: healthNow.channel,
  policiesCount: healthNow.policies,
  hasSweepTx,
  hasCloseProof,
  vaultIdSample: vaultIdText,
  coverIdSample: coverIdText
};

report.errors = { consoleErrors, pageErrors, failedRequests };
console.log("=== FINAL E2E REPORT ===");
console.log(JSON.stringify(report, null, 2));

await browser.close();
