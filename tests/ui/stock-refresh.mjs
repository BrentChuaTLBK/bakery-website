import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {extname,join,resolve,sep} from 'node:path';
import {completeClientFixture} from '../helpers/client-fixture.mjs';

const require = createRequire(import.meta.url);
const {chromium,webkit,devices} = require(process.env.PLAYWRIGHT_PACKAGE_ROOT
  ? join(process.env.PLAYWRIGHT_PACKAGE_ROOT,'playwright') : 'playwright');
const iphone = process.argv.includes('--iphone');
const root = resolve(import.meta.dirname,'../..');
const origin = 'https://stock-refresh.test';
const mime = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.svg':'image/svg+xml'};
const choices = ['BBQ','Cheese'].map(label=>({id:label.toLowerCase(),label,active:true,surcharge_cents:0}));
const products = [
  {id:'pouch',name:'Sample Nori Pouch',option_groups:[{id:'flavor',label:'Choose your flavor',required_count:1,choices}]},
  {id:'duo',name:'Sample Nori Duo Pack',option_groups:[{id:'flavor',label:'Choose your flavors',required_count:2,choices}]},
].map(p=>({...p,active:true,description:'Sample item',min_quantity:1,lead_days:1,price_cents:10000,stock_remaining:null}));
const catalog = {products,categories:[],inventory:[],zones:[],settings:{paused:false,
  production_weekdays:[0,1,2,3,4,5,6],fulfillment_weekdays:[0,1,2,3,4,5,6]}};
const client = await readFile(join(root,'assets/ordering/client.js'),'utf8');
const mock = completeClientFixture(client,[
  'export const configured=true, ready=Promise.resolve(), auth=null;',
  'const catalog='+JSON.stringify(catalog)+';',
  "const fixture=window.stockRefreshFixture={levels:{pouch:{bbq:5,cheese:0},duo:{bbq:0,cheese:0}},calls:[],pending:{},hidden:false};",
  "Object.defineProperty(document,'hidden',{configurable:true,get:()=>fixture.hidden});",
  "export async function api(action,payload={}){",
  "  fixture.calls.push(action);",
  "  if(action==='site_status')return {active:false,server_time:new Date().toISOString()};",
  "  const stock=id=>({stock_remaining:null,flavor_stock:{flavor:{...fixture.levels[id]}}});",
  "  if(action!=='catalog'&&action!=='product_flavor_stock_available')throw Error('Unexpected sample action: '+action);",
  "  const snapshot=action==='catalog'?{...catalog,products:catalog.products.map(p=>({...p,...stock(p.id)}))}:stock(payload.product_id);",
  "  if(fixture.fail===action){fixture.fail=null;throw Error('Sample stock connection lost');}",
  "  if(fixture.hold===action){fixture.hold=null;return new Promise(resolve=>{fixture.pending[action]=()=>{delete fixture.pending[action];resolve(snapshot);};});}",
  "  return snapshot;",
  "}",
  client.slice(client.indexOf('export function money(')),
].join('\n'));

const browser = iphone ? await webkit.launch() : await chromium.launch({
  executablePath:process.env.BROWSER_EXECUTABLE_PATH||undefined,
});
try {
  const context = await browser.newContext({
    ...(iphone ? devices['iPhone 15 Pro Max'] : {viewport:{width:1440,height:920}}),
    serviceWorkers:'block',
  });
  await context.route('**/*',async route=>{
    const url = new URL(route.request().url());
    if (url.origin!==origin || route.request().method()!=='GET') return route.abort();
    if (url.pathname==='/assets/ordering/client.js') return route.fulfill({contentType:'text/javascript',body:mock});
    if (/\/(?:traffic|newsletter)\.js$/.test(url.pathname)) return route.fulfill({contentType:'text/javascript',body:''});
    const file = resolve(root,'.'+decodeURIComponent(url.pathname));
    if (!file.startsWith(root+sep)) return route.abort();
    try { return await route.fulfill({contentType:mime[extname(file)]??'application/octet-stream',body:await readFile(file)}); }
    catch { return route.fulfill({status:404,body:''}); }
  });
  const page = await context.newPage();
  const errors = [];
  let navigations = 0;
  page.on('pageerror',error=>errors.push(error.message));
  page.on('framenavigated',frame=>{if(frame===page.mainFrame())navigations++;});
  const pouch = page.locator('.product-card[data-product=pouch]');
  const duo = page.locator('.product-card[data-product=duo]');
  const dialog = page.locator('#product-dialog');
  const cheese = dialog.locator('input[data-choice=cheese]');
  const quantity = dialog.getByLabel('Quantity',{exact:true});
  const add = dialog.locator('#add-to-cart');
  const note = dialog.locator('#product-stock-note');
  const probe = 'product_flavor_stock_available';
  const setStock = (id,values)=>page.evaluate(({id,values})=>Object.assign(window.stockRefreshFixture.levels[id],values),{id,values});
  const hold = action=>page.evaluate(action=>{window.stockRefreshFixture.hold=action;},action);
  const pending = action=>page.waitForFunction(action=>Boolean(window.stockRefreshFixture.pending[action]),action);
  const release = action=>page.evaluate(action=>window.stockRefreshFixture.pending[action](),action);
  const calls = action=>page.evaluate(action=>window.stockRefreshFixture.calls.filter(x=>x===action).length,action);
  const focus = ()=>page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  const close = async()=>{
    await dialog.getByRole('button',{name:'Close product'}).click();
    await dialog.waitFor({state:'hidden'});
  };
  const afterUpdate = ()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const waitForAdd = ()=>page.waitForFunction(()=>{
    const button=document.querySelector('#product-dialog[open] #add-to-cart');
    return button && !button.disabled;
  });

  await page.goto(origin+'/shop.html');
  await pouch.waitFor();
  assert.match(await duo.innerText(),/Out of stock/);

  await setStock('pouch',{cheese:2});
  await hold(probe);
  await pouch.click();
  await pending(probe);
  assert.equal(await dialog.isVisible(),true);
  assert.equal(await cheese.isDisabled(),true);
  await release(probe);
  await cheese.locator('..').locator('.option-sold-out').waitFor({state:'hidden'});
  await cheese.check();
  await quantity.fill('2');
  assert.equal(await add.isEnabled(),true);
  assert.doesNotMatch(await dialog.innerText(),/Only 2 in stock/);

  const beforeReturn = await calls('catalog');
  await setStock('pouch',{cheese:1});
  await page.evaluate(()=>{
    window.stockRefreshFixture.hidden=true;
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('focus'));
  });
  assert.equal(await calls('catalog'),beforeReturn);
  await hold('catalog');
  await page.evaluate(()=>{
    window.stockRefreshFixture.hidden=false;
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('focus'));
  });
  await pending('catalog');
  assert.equal(await calls('catalog'),beforeReturn+1);
  await release('catalog');
  await note.filter({hasText:'Only 1 in stock for Cheese'}).waitFor();
  assert.equal(await cheese.isChecked(),true);
  assert.equal(await quantity.inputValue(),'2');
  assert.equal(await add.isDisabled(),true);
  await close();

  // A delayed per-product result must not undo a more recent refresh on return.
  await setStock('pouch',{cheese:0});
  await hold(probe);
  await pouch.click();
  await pending(probe);
  await setStock('pouch',{cheese:3});
  await focus();
  await cheese.check();
  await quantity.fill('3');
  await waitForAdd();
  await release(probe);
  await afterUpdate();
  assert.equal(await cheese.isEnabled(),true);
  assert.equal(await add.isEnabled(),true);
  await close();

  // A delayed catalog response must also preserve newer per-product stock.
  await setStock('pouch',{cheese:0});
  await hold('catalog');
  await focus();
  await pending('catalog');
  await setStock('pouch',{cheese:4});
  await pouch.click();
  await cheese.check();
  await quantity.fill('4');
  await waitForAdd();
  await release('catalog');
  await afterUpdate();
  assert.equal(await add.isEnabled(),true);
  await add.click();
  await dialog.waitFor({state:'hidden'});
  assert.equal(await page.locator('#cart .cart-count').innerText(),'4');

  await setStock('pouch',{cheese:6});
  await focus();
  const plus = page.locator('#cart [data-delta="1"]');
  await page.waitForFunction(()=>!document.querySelector('#cart [data-delta="1"]')?.disabled);
  await plus.evaluate(button=>{window.stockRefreshFixture.previousPlus=button;});
  await hold(probe);
  await plus.click();
  await pending(probe);
  await focus();
  await page.waitForFunction(()=>!window.stockRefreshFixture.previousPlus.isConnected);
  await release(probe);
  await page.locator('#cart .cart-count').filter({hasText:'5'}).waitFor();

  await setStock('duo',{bbq:2,cheese:2});
  await focus();
  await duo.filter({hasNotText:'Out of stock'}).waitFor();
  await page.evaluate(()=>{window.stockRefreshFixture.fail='product_flavor_stock_available';});
  await duo.click();
  await dialog.locator('input[data-choice=bbq]').fill('1');
  await cheese.fill('1');
  assert.match(await dialog.locator('[data-group-count]').innerText(),/2 of 2 selected/);
  assert.equal(await add.isEnabled(),true);
  assert.equal(await dialog.locator('#product-error').innerText(),'');
  assert.equal(navigations,1);
  assert.deepEqual(errors,[]);
  console.log('PASS '+(iphone?'iPhone WebKit':'desktop Chrome')+' restock on open and return, retained choices, overlapping reads, offline fallback and basket add.');
} finally {
  await browser.close();
}
