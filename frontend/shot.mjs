import { chromium } from 'playwright';
const b = await chromium.launch({channel:'msedge'});
const ctx = await b.newContext({viewport:{width:1440,height:860}, colorScheme:'light'});
const p = await ctx.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message.slice(0,80)));
await p.goto('http://localhost:3127/'); await p.waitForTimeout(2500);
console.log('system(light OS) ->', await p.evaluate(()=>document.documentElement.dataset.mode));
await p.screenshot({path:'L-landing.png'});
await p.goto('http://localhost:3127/simulation'); await p.waitForTimeout(3500); await p.screenshot({path:'L-over.png'});
await p.getByRole('button',{name:'Open menu'}).click(); await p.waitForTimeout(700); await p.screenshot({path:'L-menu.png'});
await p.getByRole('radio',{name:'Dark'}).click(); await p.waitForTimeout(300);
console.log('after Dark ->', await p.evaluate(()=>document.documentElement.dataset.mode), await p.evaluate(()=>localStorage.getItem('solaris-mode')));
await p.getByRole('radio',{name:'System'}).click(); await p.waitForTimeout(300);
await p.getByRole('radio',{name:'Ocean'}).click(); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
await p.emulateMedia({colorScheme:'dark'}); await p.waitForTimeout(400);
console.log('OS flipped to dark ->', await p.evaluate(()=>document.documentElement.dataset.mode));
await p.emulateMedia({colorScheme:'light'}); await p.waitForTimeout(300);
for (const r of ['energy','community','insights']) { await p.goto('http://localhost:3127/simulation/'+r); await p.waitForTimeout(6000); await p.screenshot({path:`L-${r}.png`}); }
await p.keyboard.press('c'); await p.waitForTimeout(1200); await p.screenshot({path:'L-pay.png'});
console.log(errs); await b.close();
