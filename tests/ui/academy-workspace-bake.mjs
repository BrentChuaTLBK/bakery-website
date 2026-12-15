import assert from 'node:assert/strict';
import {auditHarness} from './academy-audit-harness.mjs';

const s=await auditHarness(),{h,cookie,origin}=s;
const api=(action,payload)=>s.serial(()=>s.api(h.ids.owner,action,payload));
const seed=async(title,variants)=>{
 const recipe=await api('save_recipe',{title,document:{variants,student_tips:'Use the back of a spoon.'}});
 await api('assign_recipe',{class_id:cookie.id,recipe_id:recipe.id});
 return '#recipe/'+cookie.id+'/'+recipe.id;
};
try{
 const full=await seed('Guided cake',[
  {name:'Cakes',groups:[
   {id:'dry',name:'Dry mix',ingredients:[{name:'Flour',quantity:'250',unit:'g',brand:'Class brand'},{name:'Cocoa',quantity:'15',unit:'g'}]},
   {id:'wet',name:'Wet mix',ingredients:[{name:'Milk',quantity:'180',unit:'ml'}]}],
   methods:[
    {name:'Mix the dough',group_id:'dry',steps:[{instruction:'Mix in the baking soda.',timer_minutes:'2'}]},
    {name:'Bake the cake',group_id:'wet',steps:[{instruction:'Bake in the oven.',timer_minutes:'12–15',temperature:'180°C',equipment:'Cake tin'}]}],
   baking:[{name:'Oven',group_id:'wet',actual_bottom:'165°C',cooling_minutes:'40'}],equipment:['Bowl','Spoon']},
  {name:'Cream filling',groups:[{name:'Cream',ingredients:[{name:'Milk',quantity:'160',unit:'ml'}]}],
   methods:[{name:'Spread the filling',steps:[{instruction:'Spread with a spatula.'}]}]}
 ]);
 const missing=await seed('Ingredient list only',[{name:'Base',groups:[{name:'Dry',ingredients:[{name:'Flour',quantity:'100',unit:'g'}]}],methods:[{name:'Later',steps:[{instruction:'   '}]}]}]);
 const view=await s.pageFor(h.ids.customer,390,{height:844}),p=view.page;
 const go=hash=>p.goto(origin+'/academy/dashboard'+hash);
 const button=name=>p.getByRole('button',{name,exact:true});
 const action=name=>p.locator('[data-bake="'+name+'"]');
 await go(full);
 await p.getByRole('link',{name:'Start baking'}).waitFor();
 await p.getByRole('cell',{name:'250 g',exact:true}).waitFor();
 await p.getByRole('checkbox',{name:/Flour/}).check();
 await p.getByRole('link',{name:'Start baking'}).click();
 await p.locator('.awb-guide').getByRole('heading',{name:'Mix the dough'}).waitFor();
 assert.equal(await p.locator('.awb-adult').count(),0);
 assert.equal(await p.locator('[data-bake-item]').count(),2);
 assert.equal(await p.locator('[data-bake-item]:checked').count(),1);
 await action('jump-list').click();
 assert(await p.locator('.awb-list').evaluate(n=>document.activeElement===n));
 await action('clear').click();
 assert.equal(await p.locator('[data-bake-item]:checked').count(),0);
 await p.getByRole('checkbox',{name:/Cocoa/}).check();
 await action('jump-step').click();
 assert(await p.locator('.awb-current').evaluate(n=>document.activeElement===n));
 console.log('PASS full recipe, matching ingredient group, shared checklist and keyboard jumps');
 await action('start').focus();
 await p.keyboard.press('Enter');
 await button('Pause timer').waitFor();
 assert(await button('Pause timer').evaluate(n=>document.activeElement===n));
 await p.keyboard.press('Space');
 await button('Resume timer').waitFor();
 await action('next').click();
 await p.getByText('Grown-up step',{exact:true}).waitFor();
 await p.getByText('12–15 min',{exact:true}).waitFor();
 assert.equal(await action('start').count(),0);
 assert.equal(await p.locator('[data-bake-item]').count(),1);
 assert.match(await p.locator('.awb-list').textContent(),/165°C/);
 await p.getByRole('link',{name:'Return to timer'}).click();
 await button('Resume timer').waitFor();
 await button('Reset timer').click();
 await action('start').waitFor();
 assert(await action('start').evaluate(n=>document.activeElement===n));
 await action('all').click();
 await p.locator('dialog [data-index="2"]').click();
 await p.getByRole('heading',{name:'Spread the filling'}).waitFor();
 assert.equal(await p.locator('[data-bake-item]:checked').count(),0);
 assert.match(await p.locator('.awb-list').textContent(),/160 ml/);
 console.log('PASS pause, floating timer, resume, reset, grown-up cue, range handling and component switching');
 await p.locator('.awb-nav a').first().click();
 await p.getByRole('link',{name:'Continue baking'}).waitFor();
 assert.equal(await p.locator('[data-bake-item]:checked').count(),1);
 await p.getByRole('link',{name:'Continue baking'}).click();
 await action('finish').click();
 await p.getByRole('heading',{name:'You did it!'}).waitFor();
 await action('again').click();
 assert.equal(await p.locator('[data-bake-item]:checked').count(),0);
 for(const width of [320,390,768,1024,1440]){
  await p.setViewportSize({width,height:900});
  await p.evaluate(()=>document.fonts.ready);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'no overflow at '+width);
 }
 await go(missing+'/bake');
 await p.locator('.ap-ingredients-panel').waitFor();
 assert.equal(await p.locator('.awb-guide,.awb-launch').count(),0);
 assert.deepEqual(s.errors,[]);
 console.log('PASS same-tab resume, completion, fresh restart, responsive layouts and no-step fallback');
}finally{await s.close();}
