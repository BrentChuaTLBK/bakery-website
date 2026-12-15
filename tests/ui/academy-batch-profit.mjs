import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {auditHarness} from './academy-audit-harness.mjs';

const app=await auditHarness(),{h,origin}=app;
const source=await readFile('assets/ordering/client.js','utf8');
function clientTransform(stub){
 for(const name of ['money','manilaDate','formatDate']){
  const start=source.indexOf('export function '+name+'('),end=source.indexOf('\n}',start)+2;
  stub=stub.replace('export const '+name+'=async()=>({});',()=>source.slice(start,end));
 }
 return stub;
}
const api=(a,p)=>app.serial(()=>h.as(h.ids.owner,()=>h.scalar('select public.academy_booking_api($1,$2::jsonb)',[a,JSON.stringify(p)])));
const write=(a,p)=>api(a,{request_id:randomUUID(),...p});
try{
 const dates=[await h.day(4),await h.day(5)];
 const batch=await write('create_batch',{title:'Holiday cookies',dates,capacity:12,fee_cents:300000,deposit_cents:120000});
 const other=await write('create_batch',{title:'Chocolate workshop',dates:[await h.day(10)],capacity:8,fee_cents:220000,deposit_cents:100000});
 const spent_on=await h.day(0);
 await write('save_expense',{batch_id:other.id,spent_on,category:'Venue',description:'Studio deposit',amount_cents:105000});
 const group=await write('reserve',{batch_id:batch.id,plan:'full',parent_name:'Sample Adult',contacts:{messenger:'Sample contact'},email:'sample@example.test',
  children:[{name:'A',age:10,allergies:'None'},{name:'B',age:11,allergies:'None'}]});
 const detail=await api('detail',{id:group.id});
 await write('record',{id:group.id,revision:detail.revision,method:'Cash',received_on:spent_on});
 const {page:p,context}=await app.pageFor(h.ids.owner,1440,{height:980,clientTransform});
 p.setDefaultTimeout(9000);
 await p.route('**/rest/v1/rpc/academy_booking_api',async route=>{
  const {p_action,p_payload}=route.request().postDataJSON();
  try{await route.fulfill({json:await api(p_action,p_payload)})}
  catch(e){await route.fulfill({status:400,json:{message:e.message}})}
 });
 const check=async name=>{
  for(const width of [320,390,820,1100,1440]){
   await p.setViewportSize({width,height:width<600?844:980});
   await p.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))});
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' at '+width);
   if(process.env.ACADEMY_RENDERS&&[390,1440].includes(width)){
    await p.evaluate(()=>scrollTo(0,0));
    await p.screenshot({path:join(process.env.ACADEMY_RENDERS,name+'-'+width+'.jpg'),quality:87});
   }
  }
 };
 const button=name=>p.getByRole('button',{name,exact:true});
 const links=(scope,name)=>p.locator(scope).getByRole('link',{name,exact:true});
 await p.goto(origin+'/academy/admin#bookings/'+batch.id);
 await links('.ab-cost-links','Batch expenses').click();
 await button('Add expense').click();
 await p.getByLabel('Expense description').fill('Butter and chocolate');
 await p.getByLabel('Amount (PHP)').fill('1275.50');
 await check('add-expense');
 await button('Save expense').click();
 await button('Edit Butter and chocolate').waitFor();
 const totals=p.locator('.ab-expenses .ab-metrics');
 assert.match(await totals.innerText(),/4,724.50/);
 await button('Add expense').click();
 await p.getByLabel('Expense description').fill('Cookie boxes');
 await p.getByLabel('Amount (PHP)').fill('350');
 await p.locator('dialog [name=category]').selectOption('Packaging');
 await button('Save expense').click();
 await button('Edit Cookie boxes').waitFor();
 await check('expenses');
 await links('.ab-cost-links','Class analytics').click();
 await p.locator('.ca-profit').waitFor();
 assert.equal(await p.locator('.ca-batch').count(),1);
 assert.match(await p.locator('.ca-profit').innerText(),/4,374.50/);
 await button('Clear filters').click();
 await p.locator('.ca-batch').nth(1).waitFor();
 assert.match(await p.locator('.ca-profit').innerText(),/3,324.50/);
 assert.match(await p.locator('.ca-negative').innerText(),/1,050.00/);
 await check('profit');
 await links('.ca-costs','Manage expenses for Holiday cookies').click();
 await button('Edit Cookie boxes').click();
 await p.getByLabel('Amount (PHP)').fill('365');
 await button('Save changes').click();
 await p.getByText('Expense updated.',{exact:true}).waitFor();
 assert.match(await totals.innerText(),/4,359.50/);
 await button('Remove Cookie boxes').click();
 await button('Keep expense').click();
 await button('Remove Cookie boxes').click();
 await button('Remove expense').click();
 await p.getByText('Expense removed.',{exact:true}).waitFor();
 assert.match(await totals.innerText(),/4,724.50/);
 await p.locator('.ab-expenses select').selectOption(other.id);
 await button('Edit Studio deposit').waitFor();
 assert.equal(await p.locator('.ab-cost').count(),1);
 await p.goto(origin+'/academy/admin#expenses');
 await p.getByRole('link',{name:'Manage expenses'}).first().waitFor();
 await check('batch-list');
 await context.close();
 const teacher=await app.pageFor(h.ids.staff);
 await teacher.page.goto(origin+'/academy/admin#expenses/'+batch.id);
 await teacher.page.getByText('This section is for the Academy owner.').waitFor();
 assert.equal(await teacher.page.locator('[data-expense-panel]').count(),0);
 assert.deepEqual(app.errors,[]);
 console.log('PASS Batch expenses, add/edit/remove, switching, profit filters, instructor denial and 320–1440px layouts');
}finally{await app.close()}
