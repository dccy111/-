const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + process.argv[2]); await p.waitForTimeout(800);
  const r = await p.evaluate(() => {
    S.notice = S.notice || {}; S.notice.n2611 = 1; const out = {};
    for (const [name, prior] of [['new', null], ['weak', { h: 1, t: Date.now() - 1e8, n: 3, ok: 1, w: 2 }], ['strong', { h: 30, t: Date.now() - 3600000, n: 5, ok: 5, w: 0 }]]) {
      S.cur = null; startSession('skill', 'c258'); const e = S.cur.q.find((x) => IT.get(x.id).k === 'ox' || IT.get(x.id).k === 'pick'); S.cur.i = S.cur.q.indexOf(e);
      if (prior) S.items[e.id] = { ...prior }; else delete S.items[e.id];
      const x0 = S.xp; answer(true); out[name] = S.xp - x0; S.cur = null;
    }
    startSession('review'); return out;
  });
  console.log(JSON.stringify(r), errs.slice(0, 2)); await b.close();
})();
