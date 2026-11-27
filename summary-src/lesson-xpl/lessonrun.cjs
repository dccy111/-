const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('file://' + process.argv[2]); await p.waitForTimeout(800);
  await p.evaluate(() => { S.notice = S.notice || {}; S.notice.n2611 = 1; lessonStart('c258'); });
  const sid = process.argv[4] || 'c258'; if (sid !== 'c258') await p.evaluate((s) => lessonStart(s), sid);
  let guard = 0, wrongDone = false, xq = 0, refs = 0;
  while (guard++ < 40) {
    const st = await p.evaluate(() => { const c = lessonCards(SK.get(LES.id))[LES.i]; return { done: LES.done, t: c && c.t, i: LES.i, id: c && c.id, a: c && (c.t === 'xq' ? IT.get(c.id).a : c.a) }; });
    if (st.done) break;
    if (['ox', 'xq'].includes(st.t)) {
      // 첫 문제는 일부러 틀리고, 나머지는 맞춘다
      const wrong = !wrongDone; wrongDone = true; const v = ((st.a === true) !== wrong) ? 'O' : 'X';
      await p.click(`[data-act=lessonAns][data-i="${st.i}"][data-v="${v}"]`); await p.waitForTimeout(150);
      if (st.t === 'xq') xq++;
      refs += await p.locator('.lfb details.xmore').count() > 0 ? 1 : 0;
    } else if (['cloze', 'pick', 'case'].includes(st.t)) {
      await p.evaluate(() => { const c = lessonCards(SK.get(LES.id))[LES.i]; lessonGrade(LES.i, true, c.a); });
    } else if (st.t === 'match') { await p.evaluate(() => { const i = LES.i; LES.ans[i] = { ok: true, v: null }; LES.n++; LES.ok++; save(); render(); }); }
    await p.click('[data-testid=lesson-next]'); await p.waitForTimeout(120);
    if (st.t === 'xq' && !process.argv[5]) { await p.screenshot({ path: process.argv[3] + '/lx_xq.png', fullPage: true }); process.argv[5] = '1'; }
  }
  const done = await p.evaluate(() => LES.done); await p.waitForTimeout(200);
  const pts = await p.locator('[data-testid=lesson-pts] li').count();
  await p.screenshot({ path: process.argv[3] + '/lx_done.png', fullPage: true });
  console.log(sid, 'done', done, 'xq answered', xq, 'details seen', refs, 'pts', pts, errs.slice(0, 3)); await b.close();
})();
