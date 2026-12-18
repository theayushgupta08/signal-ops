const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");

async function exercise(browser, root) {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 768 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // Exercise the clipboard handler without overwriting a developer's system clipboard.
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (text) => (window.copied = text) },
    }),
  );
  page.setDefaultTimeout(5000);
  const at = (s) => page.locator(s).first(),
    click = (s) => at(s).click(),
    read = (s) => at(s).innerText();
  const wait = (s) => at(s).waitFor(),
    esc = () => page.keyboard.press("Escape");
  const open = async (query = "") => {
    await page.goto(root + query);
    await wait("tbody tr");
  };
  const values = () => page.locator(".metric strong").allInnerTexts();
  await open();
  await wait("#tour[open]");
  assert.equal(await read("#tourCount"), "Step 1 of 11");
  await click("#tourNext");
  await page.keyboard.press("ArrowRight");
  assert.match(await read("#tourTitle"), /regression/);
  await click("#tourBack");
  assert.match(await read("#tourTitle"), /numbers/);
  await click("#tourSkip");
  await open();
  assert.equal(await at("#tour").isVisible(), false);
  await click("#replay");
  await esc();
  await at("#tour").waitFor({ state: "hidden" });
  assert(await at("#replay").evaluate((b) => b === document.activeElement));
  for (const [width, height] of [[1366, 768], [320, 568], [768, 420]]) {
    await page.setViewportSize({ width, height });
    await click("#theme");
    await click("#replay");
    for (let step = 1; step <= 11; step++) {
      assert.equal(await read("#tourCount"), "Step " + step + " of 11");
      const box = await at("#tourCard").boundingBox();
      assert(box.x >= 0 && box.x + box.width <= width);
      assert(box.y >= 0 && box.y + box.height <= height);
      assert(await at("#tourCard").evaluate((el) => el.scrollWidth === el.clientWidth));
      if (step > 1 && step < 11) {
        const spot = await at("#spotlight").boundingBox();
        assert(spot.y >= 0 && spot.y + spot.height <= height);
        assert(spot.y + spot.height <= box.y || spot.y >= box.y + box.height,
          "Card covers step " + step + " at width " + width);
      }
      await click("#tourNext");
    }
    assert.equal(await at("#tour").isVisible(), false);
    assert.equal(await page.evaluate(() => scrollY), 0);
  }
  await click("#theme");
  await page.setViewportSize({ width: 1366, height: 768 });
  await open("?view=reports");
  assert.equal(await at("#tour").isVisible(), false);
  await click("#replay");
  assert.equal(await read("#tourCount"), "Step 1 of 9");
  await click("#tourSkip");
  assert.equal(page.url(), root + "?view=reports");
  await open();
  assert.deepEqual(await values(), ["10.45M", "0.60%", "$3,974.71"]);
  assert.equal(await page.locator("tbody tr").count(), 8);
  await click("#audit");
  await click("#excluded summary");
  await click("#includeConflict");
  assert.match(await read("#hypothesis"), /44,817,354/);
  await esc();
  await click("[data-lineage=rate]");
  assert.match(await read("#panel"), /62,655 errors/);
  await click("#panel details summary");
  assert.match(await read("#budget"), /10,454/);
  await page.selectOption("#objective", "99");
  assert.match(await read("#budget"), /104,541/);
  await esc();
  await click("[data-impact]");
  assert.match(await read("#scenario"), /0.32%/);
  await click('[data-point="50"]');
  assert.match(await read("#scenario"), /14,504/);
  await click('[data-point="100"]');
  assert.match(await read("#scenario"), /0.60% → 0.60%/);
  await at("#recovery").press("Home");
  assert.match(await read("#scenario"), /29,009/);
  await click("#summaryCopy");
  await click("#copy");
  await wait("text=Copied to clipboard.");
  assert.match(await page.evaluate(() => window.copied), /29,009/);
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    click("#download"),
  ]);
  assert.equal(
    await fs.readFile(await file.path(), "utf8"),
    await page.inputValue("#brief"),
  );
  await esc();
  await click("#briefing");
  assert.match(await page.inputValue("#brief"), /Web Gateway/);
  await esc();
  await click("[data-toggle=change]");
  assert.match(await read(".steps"), /28,661/);
  assert.match(await read(".charts"), /27,566/);
  await click("[data-toggle=compare]");
  await wait("[data-prior]");
  assert.equal(await page.locator("[data-prior]").count(), 6);
  await click("[data-metric=requests]");
  await wait("[data-prior]");
  await at(".plot").press("ArrowLeft");
  assert.match(await read("#tooltip"), /Oct 22/);
  await click("[data-sort=requests]");
  assert.match(await read("tbody tr"), /Web Gateway/);
  await page.fill("#find", "xyz");
  assert.match(await read("tbody"), /No matching/);
  await page.fill("#find", "sear");
  await page.selectOption("#status", "Degrading");
  await page.reload();
  await wait("#find");
  assert.equal(await page.inputValue("#find"), "sear");
  assert.equal(await page.locator("tbody tr").count(), 1);
  assert.equal(await read(".selected"), "Requests");
  await click("tbody button");
  await wait("#back");
  await click("#why");
  assert.match(await read("#panel"), /264 ms/);
  await esc();
  await click("#back");
  await wait("#find");
  assert.equal(await page.inputValue("#status"), "Degrading");
  await click("#services");
  await click("[value=search]");
  await click("[value=reports]");
  await click("form .primary");
  await wait("text=2 services");
  assert.deepEqual(await values(), ["1.64M", "2.61%", "$1,118.25"]);
  await click(".filters a");
  await wait("text=10.45M");
  for (const [preset, expected] of [
    [1, "1.69M"],
    [14, "20.34M"],
    [30, "44.23M"],
    [7, "10.45M"],
  ]) {
    await click("#dates");
    await click('[data-days="' + preset + '"]');
    await wait("text=" + expected);
    if (preset === 30) {
      assert.match(await read(".notice"), /67.3%/);
      assert.match(await read(".bars"), /47.2%/);
    }
  }
  await click("#dates");
  const inputs = page.locator("input[type=date]");
  await inputs.last().fill("2026-10-09");
  await click("form .primary");
  assert.match(await read("form p"), /before/);
  await inputs.first().fill("2026-10-09");
  await click("form .primary");
  await wait("text=Partial · 7/8 observations");
  await open("?view=search&start=2026-10-16&end=2026-10-16");
  assert.match(await read(".stats"), /Oct 9 cost excluded/);
  await open("?view=web-gateway&start=2026-10-19&end=2026-10-19");
  assert((await values()).every((x) => x === "—"));
  await open("?view=auth-api&start=2026-10-15&end=2026-10-15");
  assert.equal((await values())[2], "—");
  await page.goto(root + "?service=missing");
  await wait("#retry");
  await click("main a");
  await wait("#find");
  await click("#theme");
  await page.reload();
  await wait("html.light #find");
  for (const width of [1536, 1280, 1024, 851, 850, 768, 601, 390, 360, 320]) {
    await page.setViewportSize({ width, height: 844 });
    assert.equal(await page.evaluate(() => document.body.scrollWidth), width);
    if (width <= 850) assert(await page.isVisible("#mobileSort"));
  }
  await page.selectOption("#mobileSort", "requests:-1");
  assert.match(await read("tbody tr"), /Web Gateway/);
  await click("#dates");
  assert(await at("dialog").evaluate((d) => d.scrollWidth === d.clientWidth));
  await esc();
  await click("[data-impact]");
  assert(await at("dialog").evaluate((d) => d.scrollWidth === d.clientWidth));
  await esc();
  await click(".notice .primary");
  await wait("#back");
  assert.equal(await page.evaluate(() => document.body.scrollWidth), 320);
  assert.deepEqual(errors, []);
  await page.close();
  console.log("Passed", root);
}

(async () => {
  const roots = process.argv.slice(2);
  assert(roots.length, "Run python check_browser.py to start both servers");
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    for (const root of roots) await exercise(browser, root);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
