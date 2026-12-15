import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {auditHarness} from './academy-audit-harness.mjs';

const source=await readFile('assets/ordering/client.js','utf8');
function clientTransform(stub){
  for(const name of ['money','manilaDate','formatDate']){
    const start=source.indexOf('export function '+name+'('),end=source.indexOf('\n}',start)+2;
    stub=stub.replace('export const '+name+'=async()=>({});',()=>source.slice(start,end));
  }
  return stub;
}

const samples=[
  ['Holiday cookies','2026-12-05',8,8,32000,16000,16000,0,0],
  ['Chocolate workshop','2026-12-12',7,10,21000,9000,12000,0,0],
  ['Junior bakers','2027-01-09',10,10,40000,32000,8000,0,0],
  ['Bread basics','2027-01-23',6,10,18000,12000,6000,0,0],
  ['Pastry essentials','2027-01-30',9,10,32000,16000,8000,0,16000],
  ['Summer baking camp','2027-02-03',10,12,32000,16000,16000,0,16000],
  ['Cake decorating','2027-02-13',7,12,14000,6000,12000,4000,14000]
].map(([title,first_day,reserved,capacity,d,b,f,r,o],i)=>({
  title,first_day,reserved,capacity,id:`70000000-0000-4444-aaaa-00000000000${i}`,dates:i===5?[first_day,'2027-02-04','2027-02-05']:[first_day],
  deposits_cents:d*100,balances_cents:b*100,full_cents:f*100,refunds_cents:r*100,outstanding_cents:o*100,
  net_cents:(d+b+f-r)*100,booked_cents:(d+b+f-r+o)*100
}));

const mobile=process.env.PLAYWRIGHT_CHANNEL==='webkit';
const s=await auditHarness(mobile?'webkit':'chrome');
const out=process.env.ANALYTICS_PREVIEWS;
const shot=async (page,label)=>{
  if(!out)return;
  await mkdir(out,{recursive:true});
  await page.evaluate(()=>document.fonts.ready);
  await page.screenshot({path:join(out,`${label}-${mobile?'iphone':'desktop'}.png`),fullPage:true,animations:'disabled'});
};
const fits=async page=>{
  const result=await page.evaluate(()=>({
    width:document.documentElement.clientWidth,
    overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,
    clipped:[...document.querySelectorAll('.ca-card,.ca-value,.ca-cols,.ca-stat p,.ca-card dd,.ca-filters')].filter(e=>e.clientWidth>0&&e.scrollWidth>e.clientWidth+2).map(e=>e.className)
  }));
  assert.ok(result.overflow<=1&&!result.clipped.length,JSON.stringify(result));
};
try{
  const widths=mobile?[430,390,375,320]:[1512,1280,1100,1024,768];
  const {page,context}=await s.pageFor(s.h.ids.owner,widths[0],{height:mobile?932:975,clientTransform,...mobile?{isMobile:true,hasTouch:true}:{}});
  let data=samples;
  await page.route('**/rest/v1/rpc/academy_booking_api',async route=>{
    const {p_action,p_payload:p}=route.request().postDataJSON();
    assert.ok(['batches','analytics'].includes(p_action));
    await route.fulfill({json:data.filter(r=>(!p.batch_id||p.batch_id===r.id)&&(!p.start||p.start<=r.first_day)&&(!p.end||p.end>=r.first_day))});
  });
  await page.goto(s.origin+'/academy/admin#class-analytics');
  await page.locator('.ca-trend').waitFor();
  const click=name=>page.locator('.ca-dashboard').getByRole('button',{name,exact:true}).click();
  const report=page.locator('[data-report]');
  const value=async()=>page.locator('.ca-readout output').innerText();
  await shot(page,'classes');
  assert.match(await value(),/₱28,000.00/);
  assert.match(await report.innerText(),/₱46,000.00/);
  await click('Booked');
  assert.match(await value(),/₱42,000.00/);
  await click('Seats');
  await click('Previous class date');
  assert.match(await value(),/10 seats/);
  await click('Next class date');
  assert.match(await value(),/7 seats/);
  await click('Collected');
  await page.locator('.ca-batch').nth(5).locator('summary').click();
  assert.match(await page.locator('.ca-batch').nth(5).innerText(),/Feb 5, 2027/);
  for(const width of widths){
    await page.setViewportSize({width,height:932});
    await fits(page);
  }
  await page.setViewportSize({width:widths[0],height:mobile?932:975});
  await page.getByLabel('From',{exact:true}).fill('2027-02-03');
  await page.getByLabel('Through',{exact:true}).fill('2027-02-03');
  await click('Apply filters');
  await page.locator('.ca-context').waitFor();
  assert.equal(await page.locator('.ca-batch').count(),1);
  await page.getByLabel('Class batch',{exact:true}).selectOption(samples[0].id);
  await click('Apply filters');
  await page.locator('.ca-empty').waitFor();
  await click('Clear filters');
  await page.locator('.ca-trend').waitFor();
  assert.equal(await page.locator('.ca-batch').count(),samples.length);
  await page.getByLabel('From',{exact:true}).fill('2027-02-06');
  await page.getByLabel('Through',{exact:true}).fill('2027-01-01');
  assert.equal(await page.locator('.ca-filters').evaluate(el=>el.checkValidity()),false);
  await page.getByLabel('From',{exact:true}).fill('');
  await page.getByLabel('Through',{exact:true}).fill('');
  assert.equal(await page.locator('.ca-filters').evaluate(el=>el.checkValidity()),true);
  data=[samples[0],{...samples[1],first_day:samples[0].first_day,reserved:11,title:'<b>Surprise</b>'}];
  await click('Refresh');
  await page.getByText('1 over capacity · 0 available',{exact:true}).waitFor();
  assert.match(await value(),/₱106,000.00/);
  assert.equal(await page.locator('.ca-batch a b').count(),0);
  data=[];
  await click('Refresh');
  await page.locator('.ca-empty').waitFor();
  await fits(page);
  await shot(page,'classes-empty');
  await context.close();
  assert.deepEqual(s.errors,[]);
  console.log('PASS class analytics, filters, same-day grouping, overbooking, refund, roster, empty and mobile layout',widths);
}finally{await s.close();}
