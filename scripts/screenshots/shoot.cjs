// Screenshots of the dev page app.html (see README.md next to this file).
const { chromium } = require('playwright');
const [mode, out, scheme, scale, zoomIn, mx, my] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: +(scale||1), colorScheme: scheme||'dark' });
  await p.goto('http://localhost:1420/app.html?data=demo');
  await p.waitForTimeout(3000);
  // The welcome tour opens at the first launch, which every fresh browser is.
  await p.getByText('Skip').click({ timeout: 2000 }).catch(() => {});
  await p.waitForTimeout(300);
  const c = await p.$('canvas'); const box = await c.boundingBox();
  await p.mouse.move(box.x+box.width/2, box.y+box.height/2);
  if (mode!=='details') { await p.keyboard.press('Enter'); await p.waitForTimeout(200); }
  if (process.env.NOSIDE) { await p.keyboard.press('Control+b'); await p.waitForTimeout(300); }
  if (mode==='topology') await p.keyboard.press('2');
  if (mode==='timeline') await p.keyboard.press('3');
  if (mode==='stats') await p.keyboard.press('4');
  await p.waitForTimeout(600);
  if (mode!=='stats') {
    await p.keyboard.press('Control+0'); await p.waitForTimeout(400);
    for (let i=0;i<+(zoomIn||0);i++){ await p.keyboard.press('Control+Equal'); await p.waitForTimeout(150);} 
    if (mx) { await p.mouse.move(+mx, +my); await p.mouse.down(); await p.mouse.move(box.x+box.width/2, box.y+box.height/2,{steps:8}); await p.mouse.up(); }
  }
  await p.waitForTimeout(2500);
  await p.screenshot({ path: out });
  await b.close();
})();
