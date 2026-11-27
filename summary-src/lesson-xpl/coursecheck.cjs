const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + process.argv[2]); await p.waitForTimeout(800);
  // 일부러 몇 개 개념을 풀어 본 상태를 만든다(약점 만들기)
  await p.evaluate(() => { S.notice = S.notice || {}; S.notice.n2611 = 1; const now = Date.now();
    ['c272', 'c273', 'c302', 'c258'].forEach((sid, k) => SK.get(sid).items.slice(0, 8).forEach((it, j) => { S.items[it.id] = { h: 1, t: now - (k + 1) * 3 * 86400000, n: 3, ok: j % 3 === 0 ? 3 : 1, w: j % 3 === 0 ? 0 : 2 }; }));
    nav('home'); });
  await p.waitForTimeout(300);
  console.log('course steps', await p.locator('[data-testid=course-step]').count(), (await p.locator('[data-testid=home-course]').innerText()).replace(/\n/g, ' | ').slice(0, 300));
  await p.locator('[data-testid=home-course]').scrollIntoViewIfNeeded(); await p.screenshot({ path: process.argv[3] + '/course.png' });
  await p.evaluate(() => nav('stats')); await p.waitForTimeout(300);
  console.log('tiles', await p.locator('[data-testid=wm-tile]').count());
  await p.locator('[data-testid=weakmap]').scrollIntoViewIfNeeded(); await p.screenshot({ path: process.argv[3] + '/weakmap.png' });
  await p.locator('[data-testid=wm-tile]').nth(1).click(); await p.waitForTimeout(300);
  console.log('after tile click route', await p.evaluate(() => route.name), errs); await b.close();
})();
