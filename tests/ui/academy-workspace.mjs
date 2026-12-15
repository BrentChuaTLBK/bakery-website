import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {auditHarness} from './academy-audit-harness.mjs';

const app=await auditHarness(),{origin,h,cookie,cupcake}=app;
const owner=(action,payload)=>app.serial(()=>app.api(h.ids.owner,action,payload));
const output=process.env.ACADEMY_RENDERS;
const issues=[];
try {
 if(output)await mkdir(output,{recursive:true});
 const recipe=await owner('save_recipe',{title:'Chocolate Chip Cookies',document:{variants:[
  {name:'Cookie dough',groups:[{name:'Dough',ingredients:[{name:'Unsalted butter',quantity:'100',unit:'g'},{name:'Brown sugar',quantity:'85',unit:'g'},{name:'Flour',quantity:'170',unit:'g'}]}],
   methods:[{name:'Mix the dough',steps:[{instruction:'Mix the butter and sugar in a bowl. Fold in the flour.'}]},{name:'Bake until golden',steps:[{instruction:'With a grown-up, put the tray in the oven.',timer_minutes:'11',temperature:'180°C'}]}]}
 ]}});
 await owner('assign_recipe',{class_id:cookie.id,recipe_id:recipe.id});
 const bread=await owner('save_class',{name:'Bread Basics',description:'Knead and shape dough.',instructor_id:h.ids.staff,status:'active',products:['Bread']});
 for (const c of [cupcake,bread])await owner('assign',{class_id:c.id,user_ids:[h.ids.customer]});
 const student=await app.pageFor(h.ids.customer),page=student.page;
 const route=async(p,path,selector)=>{
  await p.goto(origin+'/academy/'+path);
  await p.locator(selector).first().waitFor({timeout:9000});
 };
 const check=async(p,id,widths=[320,390,768,900,1024,1200,1440])=>{
  for(const width of widths){
   await p.setViewportSize({width,height:width<600?844:1000});
   await p.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))});
   const overflow=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
   if(overflow>1)issues.push({id,width,overflow,items:await p.evaluate(()=>[...document.querySelectorAll('#academy-app *')].filter(x=>x.getBoundingClientRect().right>innerWidth+2&&x.offsetWidth&&!x.closest('.aw-food,[hidden],.ap-table-wrap,.ap-more:not([open]) .ap-more-links')).slice(0,4).map(x=>x.className))});
   if(output&&[390,1440].includes(width))await p.screenshot({path:join(output,id+'-'+width+'.jpg'),quality:88});
  }
 };
 const full='#recipe/'+cookie.id+'/'+recipe.id;
 const visitor=await app.pageFor(h.ids.unverified,390);
 await visitor.page.clock.install();
 await route(visitor.page,'dashboard#family/schedule','.aw-side');
 assert.equal(new URL(visitor.page.url()).hash,'#dashboard');
 assert.equal(await visitor.page.locator('a[href^="#family"],.awf').count(),0);
 assert.match(await visitor.page.locator('.aw-next').innerText(),/No dates posted yet/);
 assert.equal(await visitor.page.locator('.ap-announcement,.ap-upcoming-card').count(),0);
 await owner('save_upcoming',{title:'Past class',starts_at:'2020-01-01T00:00:00Z',status:'published'});
 await owner('save_upcoming',{title:'Draft class',status:'draft'});
 await owner('save_upcoming',{title:'Bread making',schedule:'Saturdays at 9 AM',status:'published'});
 await owner('save_announcement',{title:'Scheduled announcement',status:'published',publish_at:'2099-12-31T00:00:00Z'});
 await owner('save_announcement',{title:'Bring your apron',content:'Wear an apron in class.',summary:'We have spare aprons if you need one.',status:'published'});
 await visitor.page.clock.fastForward(61000);
 await visitor.page.locator('.aw-next').getByText('Bread making').waitFor();
 assert.ok(await visitor.page.locator('.aw-news').getByText('Bring your apron').isVisible());
 assert.equal(await visitor.page.locator('.ap-announcement').count(),1);
 assert.equal(await visitor.page.locator('.ap-upcoming-card').count(),1);
 assert.doesNotMatch(await visitor.page.locator('body').innerText(),/Past class|Draft class|Scheduled announcement|For grown-ups/);
 await visitor.page.locator('[data-announcement]').click();
 await visitor.page.locator('dialog').getByText('Wear an apron in class.').waitFor();
 await visitor.page.keyboard.press('Escape');
 const starts=new Date(Date.now()+7*86400000);
 await owner('save_upcoming',{title:'Cupcake decorating',schedule:'9 AM – 12 PM',starts_at:starts.toISOString(),status:'published'});
 await visitor.page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await visitor.page.locator('.aw-next').getByText('Cupcake decorating').waitFor();
 await visitor.page.locator('.aw-next').click();
 await visitor.page.locator('[data-section=upcoming] .ap-upcoming-card').first().waitFor();
 assert.deepEqual(await visitor.page.locator('.ap-upcoming-card h3').allTextContents(),['Cupcake decorating','Bread making']);
 await visitor.context.close();
 await route(page,'dashboard'+full+'/bake','.awb-guide');
 await page.getByRole('link',{name:'Home',exact:true}).click();
 await page.locator('.aw-focus').waitFor();
 await check(page,'home');
 assert.equal(await page.locator('a[href^="#family"],.awf').count(),0);
 assert.ok(await page.locator('.aw-next').getByText('Cupcake decorating').isVisible());
 assert.ok(await page.locator('.aw-news').getByText('Bring your apron').isVisible());
 await page.locator('.aw-news').click();
 await page.locator('[data-section=announcements] .ap-announcement.is-unread').waitFor();
 for(const path of ['family','family/payments']){
  await route(page,'dashboard#'+path,'.aw-side');
  assert.equal(new URL(page.url()).hash,'#dashboard');
 }
 await route(page,'dashboard#recipes','.aw-results article');
 await page.locator('[data-aw-save]').first().click();
 await page.locator('[data-filter=saved]').click();
 assert.equal(await page.locator('.aw-results article:visible').count(),1);
 await check(page,'recipes');
 await page.locator('.aw-results article a').first().click();
 await page.locator('.ap-recipe').waitFor();
 await check(page,'recipe');
 await route(page,'dashboard#share/'+cookie.id,'#ap-compose');
 assert.ok(await page.locator('[value=instructor]').isChecked());
 await page.locator('[value=gallery]').check();
 assert.equal(await page.locator('[name=show_name]').isChecked(),false);
 assert.equal(await page.locator('[name=family_review]').evaluate(el=>el.validity.valueMissing),true);
 await page.locator('[name=family_review]').check();
 await page.locator('[name=body]').fill('A new caption');
 assert.equal(await page.locator('[name=family_review]').isChecked(),false);
 await check(page,'sharing',[320,390,1440]);
 await student.context.close();
 for(const who of ['owner','staff']){
  const staff=await app.pageFor(h.ids[who]);
  await route(staff.page,'admin','.aws-dashboard');
  await check(staff.page,who);
  assert.equal(await staff.page.locator('.aws-metric').count(),who==='owner'?4:3);
  await staff.page.setViewportSize({width:390,height:844});
  await staff.page.locator('.ap-mobile-nav .ap-more>summary').click();
  assert.ok(await staff.page.locator('.ap-more[open] [data-nav-id=classes]').isVisible());
  await staff.page.keyboard.press('Escape');
  assert.equal(await staff.page.locator('.ap-more[open]').count(),0);
  await staff.context.close();
 }
 const guest=await app.pageFor(null);
 await route(guest.page,'dashboard','.ap-login');
 await check(guest.page,'welcome');
 await guest.context.close();
 assert.deepEqual(issues,[]);
 assert.deepEqual(app.errors,[]);
 console.log('PASS Academy home, automatically refreshed classes and announcements, old bookmarks, responsive layouts, photo review and staff roles');
} finally {await app.close()}
