const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + process.argv[2]); await p.waitForTimeout(800);
  const res = {};
  const setup = (admin) => p.evaluate((admin) => {
    S.notice = S.notice || {}; S.notice.n2611 = 1; Cloud.admin = admin; window.__calls = 0;
    ADM = { view: 'users', sort: 'joined', users: null, stats: null, reports: null, errors: null, loading: '', err: '' };
    const daily = Array.from({ length: 14 }, (_, i) => ({ day: dayOffset(i - 13), users: i % 5, secs: i * 300 }));
    Cloud.adminStats = async () => { window.__calls++; return { online: ['dbeld'], today: 3, daily, total_secs: 27800, days: 14, kinds: [{ kind: 'lessonstart', n: 10, users: 4, secs: 0, sn: 0, sok: 0 }, { kind: 'lessondone', n: 7, users: 4, secs: 900, sn: 40, sok: 30 }, { kind: 'xq', n: 12, users: 3, secs: 0, sn: 12, sok: 8 }, { kind: 'lessonprac', n: 5, users: 3, secs: 700, sn: 50, sok: 38 }], refs: [], hours: [] }; };
    nav('stats');
  }, admin);
  // 일반 계정: 보이면 안 된다
  await setup(false); await p.waitForTimeout(400);
  res.normal = { top: await p.locator('[data-testid=adm-top]').count(), calls: await p.evaluate(() => window.__calls) };
  // 관리자 계정
  await setup(true); await p.waitForTimeout(600);
  const firstIsAdm = await p.evaluate(() => { const st = document.querySelector('#app .stack'); return st && st.firstElementChild && st.firstElementChild.getAttribute('data-testid'); });
  res.admin = { top: await p.locator('[data-testid=adm-top]').count(), firstChild: firstIsAdm, calls: await p.evaluate(() => window.__calls), pos: await p.evaluate(() => Math.round(document.querySelector('[data-testid=adm-top]').getBoundingClientRect().top)), text: (await p.locator('[data-testid=adm-top]').innerText()).replace(/\n/g, ' | ').slice(0, 260) };
  await p.screenshot({ path: process.argv[3] + '/admtop.png' });
  // 다른 탭 갔다 돌아와도 1분 안에는 다시 안 받는다
  await p.evaluate(() => { nav('home'); nav('stats'); }); await p.waitForTimeout(300);
  res.admin.callsAfterReturn = await p.evaluate(() => window.__calls);
  await p.click('[data-testid=adm-top] [data-testid=admin-open]'); await p.waitForTimeout(300);
  res.admin.openRoute = await p.evaluate(() => route.name);
  console.log(JSON.stringify(res), errs.slice(0, 3)); await b.close();
})();
