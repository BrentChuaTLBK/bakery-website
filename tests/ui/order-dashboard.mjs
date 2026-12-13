import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,join,extname} from 'node:path';
import {completeClientFixture} from '../helpers/client-fixture.mjs';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_PACKAGE_ROOT?join(process.env.PLAYWRIGHT_PACKAGE_ROOT,'playwright'):'playwright');
const root=resolve(import.meta.dirname,'../..'),out=join(root,'tests/artifacts/order-dashboard'),origin='https://orders-dashboard.test';
const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const base={revision:1,created_at:today+'T00:00:00Z',fulfillment_date:today,method:'pickup',payment_status:'paid',fulfillment_status:'preparing',buyer:{name:'Ana Sample',email:'sample@example.test',phone:'09171234567'},items:[{name:'Cookie box',quantity:2,unit_price_cents:50000,line_total_cents:100000}],subtotal_cents:100000,total_cents:100000,discount_cents:0,delivery_cents:0,history:[],payment_reference:'DEMO',source:'website'};
const fixtures=[{...base,id:'review',reference:'TLB-REVIEW',payment_status:'under_review',fulfillment_status:'pending_confirmation',proof_path:'private-demo-proof'}, {...base,id:'ready',reference:'TLB-READY'}, {...base,id:'delivery',reference:'TLB-DELIVERY',method:'delivery'}, {...base,id:'completed',reference:'TLB-COMPLETE',fulfillment_status:'completed'}, {...base,id:'cancelled',reference:'TLB-CANCEL',payment_status:'under_review',fulfillment_status:'cancelled'}, {...base,id:'refund',reference:'TLB-REFUND',refund_label:true}, {...base,id:'pos',reference:'TLB-POS',source:'direct_message',deferred_delivery:true,delivery_payment_status:'under_review',proof_stage:'delivery',proof_path:'delivery-proof'}];
const client=await readFile(join(root,'assets/ordering/client.js'),'utf8'),helpers=client.slice(client.indexOf('export function money('));
const mock=completeClientFixture(client,`export const configured=true,ready=Promise.resolve(),auth={getSession:async()=>({data:{session:{user:{id:'owner'}}}}),onAuthStateChange:()=>{}};export async function api(action,payload={}){const response=await fetch('/fixture-api',{method:'POST',body:JSON.stringify({action,payload})});const result=await response.json();if(!response.ok)throw Error(result.error);return result}export async function websiteVisitorStats(){return {}}${helpers}`);
const browser=await chromium.launch({channel:'chrome',headless:true}),checks=[];
await mkdir(out,{recursive:true});
try{for(const width of[1440,390]){
 const orders=structuredClone(fixtures),calls=[],errors=[];const context=await browser.newContext({viewport:{width,height:1100},serviceWorkers:'block'});
 await context.route('**/*',async route=>{const url=new URL(route.request().url());if(url.origin!==origin)return route.abort();if(url.pathname==='/assets/ordering/client.js')return route.fulfill({contentType:'text/javascript',body:mock});if(url.pathname==='/fixture-api'){const{action,payload}=route.request().postDataJSON();calls.push({action,payload});let result;if(action==='admin_bootstrap')result={role:'owner',products:[],categories:[],orders,inventory:[],zones:[],staff:[],promos:[],settings:{paused:false,pickup_address:'Sample kitchen'}};else if(action==='get_order')result=orders.find(o=>o.id===payload.order_id);else if(action==='staff_order_link')result={id:payload.order_id,access_token:'fixture-link'};
  else if(action==='proof_url')result={url:origin+'/proof.svg'};else if(action==='set_refund_label'){
   const o=orders.find(o=>o.id===payload.order_id);assert.equal(payload.revision,o.revision);assert.ok(payload.idempotency_key);assert.ok(payload.reason);
   if(payload.enabled){assert.equal(payload.cancel_fulfillment,true);assert.equal(typeof payload.restore_stock,'boolean');o.fulfillment_status='cancelled';}
   else{assert.equal(o.fulfillment_status,'cancelled');assert.equal('restore_stock' in payload,false);}
   o.refund_label=payload.enabled;o.revision++;result=o;
  }else if(action==='approve_payment'||action==='set_fulfillment'){const o=orders.find(o=>o.id===payload.order_id);assert.equal(payload.revision,o.revision);assert(payload.idempotency_key);if(action==='approve_payment'){o.payment_status='paid';o.fulfillment_status='confirmed';o.paid_amount_cents=o.total_cents;}else o.fulfillment_status=payload.status;o.revision++;result=o;}else if(action==='accounting_get_delivery')result={cost:null,order_revision:1};else throw Error('Unexpected action '+action);return route.fulfill({contentType:'application/json',body:JSON.stringify(result)});}if(url.pathname==='/proof.svg')return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="white"/><text x="10" y="30">Fictional receipt</text></svg>'});try{return route.fulfill({contentType:({'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.woff2':'font/woff2'})[extname(url.pathname)]||'application/octet-stream',body:await readFile(join(root,url.pathname))})}catch{return route.fulfill({status:404,body:''})}});
 const page=await context.newPage();page.setDefaultTimeout(6000);page.on('pageerror',e=>errors.push(e.message));await page.goto(origin+'/manage.html#orders');await page.locator('.order-view-tabs').waitFor();
 assert.equal(await page.locator('#order-table .order-selected').count(),0);assert.equal(await page.locator('#order-quick-panel').isVisible(),false);assert.equal(await page.locator('.orders-dashboard.has-order-selection').count(),0);await page.screenshot({path:join(out,`orders-initial-${width}.png`),fullPage:true});
 await page.locator('[data-print-order=review]').check();assert.equal(await page.locator('#print-selection-count').innerText(),'1 selected');assert.equal(await page.locator('#order-quick-panel').isVisible(),false);await page.locator('[data-print-order=review]').uncheck();
 await page.locator('#order-table [data-action=open-order][data-id=review]').click();await page.locator('#admin-dialog[open]').waitFor();assert.equal(await page.locator('#order-quick-panel').isVisible(),false);await page.locator('#dialog-close').click();
 const requestsBeforeRowClick=calls.length;await page.locator('[data-order-row=review] td').nth(2).click({position:{x:8,y:8}});assert.equal(await page.locator('#order-quick-panel').isVisible(),true);assert.equal(await page.locator('[data-order-row=review]').getAttribute('class'),'order-selected');assert.equal(calls.length,requestsBeforeRowClick,'A row preview does not fetch or modify the order');assert.equal(await page.locator('#print-selection-count').innerText(),'0 selected');
 await page.getByRole('button',{name:'Close quick actions',exact:true}).click();assert.equal(await page.locator('#order-quick-panel').isVisible(),false);assert.equal(await page.locator('#order-table .order-selected').count(),0);
 const quick=page.locator('[data-action=select-order][data-id=review]');assert.equal(await quick.getAttribute('aria-expanded'),'false');await quick.focus();await quick.press('Enter');assert.equal(await quick.getAttribute('aria-expanded'),'true');assert((await quick.boundingBox()).height>=(width<760?44:36));await page.getByRole('button',{name:'Close quick actions',exact:true}).click();assert(await quick.evaluate(el=>el===document.activeElement));await quick.press('Space');assert.equal(await page.locator('#order-quick-panel').isVisible(),true);
 await page.locator('#order-search').fill('DELIVERY');assert.equal(await page.locator('#order-table tbody tr').count(),1);assert.equal(await page.locator('#order-table .order-selected').count(),0);assert.equal(await page.locator('#order-quick-panel').isVisible(),false);await page.locator('[data-action=clear-filters]').click();
 await page.reload();await page.locator('.order-view-tabs').waitFor();assert.equal(await page.locator('#order-table .order-selected').count(),0);assert.equal(await page.locator('#order-quick-panel').isVisible(),false);
 await page.locator('[data-order-view=review]').click();assert.equal(await page.locator('#order-table tbody tr').count(),2);assert.equal(await page.locator('#order-quick-panel').isVisible(),false);assert.equal(await page.locator('[data-order-view=review] span').textContent(),'2');assert.equal(await page.locator('.orders-dashboard input[type=date]').count(),0);
 const picker=page.locator('.accounting-date-picker:has([name=filter-date])');await picker.locator('summary').click();await picker.locator(`[data-date-value="${today}"]`).click();assert.equal(await page.locator('[name=filter-date]').inputValue(),today);assert.equal(await page.locator('#order-table tbody tr').count(),2);await picker.locator('summary').click();await picker.locator('[data-date-clear]').click();assert.equal(await page.locator('[name=filter-date]').inputValue(),'');
 await page.locator('[data-action=select-order][data-id=review]').click();await page.locator('#order-quick-panel [data-intent=proof]').click();await page.locator('#proof-viewer img').waitFor();assert.equal(calls.filter(c=>c.action==='approve_payment').length,0);await page.locator('#dialog-close').click();
 await page.locator('#order-quick-panel [data-intent=approve]').click();await page.locator('[data-form=order-action]').waitFor();assert.equal(calls.filter(c=>c.action==='approve_payment').length,0);await page.locator('[data-form=order-action] [type=submit]').click();await page.locator('#admin-dialog [data-action=payment-approve]').waitFor({state:'detached'});await page.locator('#dialog-close').click();assert.equal(await page.locator('#order-table tbody tr').count(),1);assert.equal(await page.locator('#order-quick-panel').isVisible(),false);assert.equal(await page.locator('#order-table .order-selected').count(),0);
 await page.locator('[data-order-view=today]').click();await page.locator('[data-action=select-order][data-id=review]').click();assert.match(await page.locator('#order-quick-panel').innerText(),/Start preparing/);
 for(const next of['preparing','ready_for_pickup','completed']){await page.locator('#order-quick-panel [data-intent=progress]').click();assert.equal(await page.locator('[data-form=order-progress]').getAttribute('data-status'),next);await page.locator('[data-form=order-progress] [type=submit]').click();await page.locator('[data-form=order-progress]').waitFor({state:'detached'});await page.locator('#dialog-close').click();}
 assert.equal(await page.locator('#order-table [data-order-row=review]').count(),0);
 await page.locator('[data-order-view=all]').click();await page.locator('[data-action=select-order][data-id=completed]').click();assert.equal(await page.locator('#order-quick-panel [data-intent]').count(),0);
 await page.locator('[data-action=select-order][data-id=refund]').click();assert.equal(await page.locator('#order-quick-panel [data-intent]').count(),0);
 await page.locator('[data-action=select-order][data-id=pos]').click();assert.match(await page.locator('#order-quick-panel').innerText(),/Open POS order/);assert.equal(await page.locator('#order-quick-panel [data-intent=approve]').count(),0);
 // The order changes after the list was loaded. The quick action must fetch and
 // respect the newly completed record before offering any progress mutation.
 await page.locator('[data-action=select-order][data-id=ready]').click();orders.find(o=>o.id==='ready').fulfillment_status='completed';const writes=calls.filter(c=>c.action==='set_fulfillment').length;await page.locator('#order-quick-panel [data-intent=progress]').click();await page.locator('#print-order').waitFor();assert.equal(await page.locator('[data-form=order-progress]').count(),0);assert.equal(calls.filter(c=>c.action==='set_fulfillment').length,writes);await page.locator('#dialog-close').click();
 await page.locator('#order-search').fill('DELIVERY');assert.equal(await page.locator('#order-table tbody tr').count(),1);await page.locator('[data-action=select-order][data-id=delivery]').click();await page.locator('#order-quick-panel [data-intent=progress]').click();assert.equal(await page.locator('[data-form=order-progress]').getAttribute('data-status'),'out_for_delivery');await page.locator('[data-form=order-progress] [type=submit]').click();await page.locator('[data-form=order-progress]').waitFor({state:'detached'});await page.locator('#dialog-close').click();
 await page.locator('[data-action=clear-filters]').click();await page.locator('[data-order-view=all]').click();
 const dash=page.locator('#order-table'),modal=page.locator('#admin-dialog'),stock=modal.locator('[name=restore_stock]');
 // A historical refund mark can hide a saved fulfillment status that is still active.
 await dash.locator('[data-action=open-order][data-id=refund]').click();
 await modal.getByRole('button',{name:'Remove refund mark'}).click();
 assert.match(await modal.locator('form').innerText(),/saved fulfillment status \(Preparing\)/i);
 await page.locator('#dialog-close').click();
 assert.equal(calls.some(c=>c.action==='set_refund_label' && c.payload.order_id==='refund'),false);
 // An ordinary paid order can be cancelled and marked for refund in one confirmation.
 await dash.locator('[data-action=open-order][data-id=delivery]').click();
 await modal.getByRole('button',{name:'Mark full refund',exact:true}).click();
 assert.match(await modal.locator('form').innerText(),/cancel fulfillment.*manually/s);
 assert.equal(await stock.isChecked(),false);
 if(width===390) await stock.check();
 await modal.getByLabel('Cancellation reason (visible to the customer)').fill('Customer requested a full refund');
 await modal.locator('[type=submit]').click();
 await modal.getByRole('button',{name:'Remove refund mark'}).waitFor();
 assert.equal(calls.filter(c=>c.action==='set_refund_label').at(-1).payload.restore_stock,width===390);
 assert.deepEqual(await modal.locator('.order-status-row .badge').allTextContents(),['Paid','Cancelled','Refund']);
 assert.equal(await modal.locator('[data-action=fulfill-order], [data-action=reopen-order], [data-action=edit-order]').count(),0);
 await page.locator('#dialog-close').click();
 for(const filter of ['cancelled','refunded']){
  await page.locator('[data-filter=fulfillment]').selectOption(filter);
  assert.equal(await dash.locator('[data-order-row=delivery]').count(),1);
 }
 await dash.locator('[data-action=open-order][data-id=delivery]').click();
 await modal.getByRole('button',{name:'Remove refund mark'}).click();
 assert.match(await modal.locator('form').innerText(),/Fulfillment stays cancelled/);
 assert.equal(await stock.count(),0);
 await modal.getByLabel('Reason',{exact:true}).fill('Correcting the refund record');
 await modal.locator('[type=submit]').click();
 await modal.getByRole('button',{name:'Mark full refund'}).waitFor();
 assert.deepEqual(await modal.locator('.order-status-row .badge').allTextContents(),['Paid','Cancelled']);
 await page.locator('#dialog-close').click();
 assert.equal(await dash.locator('[data-order-row=delivery]').count(),0);
 await page.locator('[data-filter=fulfillment]').selectOption('cancelled');
 assert.equal(await dash.locator('[data-order-row=delivery]').count(),1);
 await page.locator('[data-action=clear-filters]').click();
 await page.locator('[data-action=select-order][data-id=delivery]').click();assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.locator('#toast-region .notice').last().waitFor({state:'detached',timeout:10000});await page.screenshot({path:join(out,`orders-${width}.png`),fullPage:true});assert.deepEqual(errors,[]);checks.push(`${width}px: empty initial selection, row whitespace, separate print/full-order actions, keyboard selection, close/filter/reset, branded calendar, proof and explicit approval, fulfillment and refreshed-state safety passed`);await context.close();
}await writeFile(join(out,'results.json'),JSON.stringify(checks,null,2));checks.forEach(c=>console.log('PASS '+c));}finally{await browser.close()}
