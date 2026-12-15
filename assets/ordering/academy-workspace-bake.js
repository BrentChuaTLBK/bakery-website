import {icon,art} from './academy-workspace-ui.js?v=workspace-20261215-1';
import {bakingLabels,recipeGroupName} from './academy-recipe-fields.js?v=academy-recipe-management-1';

// Keep only positions, a content fingerprint and checklist coordinates in tab memory.
// The portal fetches fresh, permission-checked teaching content for each recipe route.
const sessions=new Map();
let timer=null,refreshTimer=null;
const sessionKey=(userId,classId,recipeId)=>JSON.stringify([userId,classId,recipeId]);
const recipeLink=(classId,id)=>'#recipe/'+encodeURIComponent(classId)+'/'+encodeURIComponent(id);
const readSteps=recipe=>(recipe?.document?.variants||[]).flatMap((variant,v)=>
 (variant.methods||[]).flatMap(method=>(method.steps||[])
  .filter(step=>String(step.instruction??'').trim())
  .map(step=>({step,method,v}))));
export const bakeStepCount=recipe=>readSteps(recipe).length;
export function clearBakeProgress(){
 sessions.clear();
 timer=null;
 refreshTimer?.();
}
export function bakeProgress(userId,classId,recipeId){
 const state=sessions.get(sessionKey(userId,classId,recipeId));
 return state?.started?{step:state.index+1,total:state.total,completed:state.completed}:null;
}
function fingerprint(document){
 const text=JSON.stringify(document);
 let hash=2166136261;
 for(let i=0;i<text.length;i++)hash=Math.imul(hash^text.charCodeAt(i),16777619);
 return text.length+'-'+hash;
}
function prepare(options){
 const {recipe,userId,classId,guided}=options;
 const steps=readSteps(recipe),key=sessionKey(userId,classId,recipe.id);
 const revision=recipe.revision??fingerprint(recipe.document);
 let state=sessions.get(key);
 if(!state||state.revision!==revision||(guided&&state.completed)){
  if(timer?.key===key)timer=null;
  state={revision,index:0,total:steps.length,started:false,completed:false,checked:new Set()};
  sessions.set(key,state);
 }
 if(guided&&steps.length)state.started=true;
 return {key,state,steps};
}

const action=(name,label,style='text',attrs='')=>'<button type="button" class="awb-'+style+'" data-bake="'+name+'" '+attrs+'>'+label+'</button>';
const href=(url,label,style='text')=>'<a class="awb-'+style+'" href="'+url+'">'+label+'</a>';
const titleOf=(entry,i)=>String(entry.method.name||'').trim()||'Step '+(i+1);
const quantity=row=>[row.quantity,row.unit].filter(value=>value!=null&&value!=='').join(' ');
const ingredientKey=(v,g,i)=>[v,g,i].join('-');
const checklistHeader=()=>'<div class="awb-count"><span data-ready role="status"></span>'+action('clear','Clear','text','aria-label="Clear ingredient checks"')+'</div>';
function ingredientName(row,key,esc){
 return '<label class="awb-item"><input type="checkbox" data-bake-item="'+key+'"><span>'+esc(row.name)+(row.brand?'<small class="ap-ingredient-brand">'+esc(row.brand)+'</small>':'')+'</span></label>';
}
function showChecklist(recipe,state){
 const list=[...recipe.querySelectorAll('[data-bake-item]')].filter(el=>!el.closest('[data-recipe-component][hidden]'));
 let count=0;
 for(const item of list){
  item.checked=state.checked.has(item.dataset.bakeItem);
  if(item.checked)count++;
 }
 const status=recipe.querySelector('[data-ready]');
 if(status){
  status.textContent=count+' of '+list.length+' ready';
  status.parentElement.hidden=!list.length;
  status.parentElement.querySelector('button').disabled=!count;
 }
}
function bindChecklist(recipe,state){
 recipe.addEventListener('change',event=>{
  const item=event.target.closest('[data-bake-item]');
  if(!item)return;
  if(item.checked)state.checked.add(item.dataset.bakeItem);
  else state.checked.delete(item.dataset.bakeItem);
  showChecklist(recipe,state);
 });
 recipe.addEventListener('click',event=>{
  if(event.target.closest('[data-bake="clear"]')){
   for(const item of recipe.querySelectorAll('[data-bake-item]')){
    if(!item.closest('[data-recipe-component][hidden]'))state.checked.delete(item.dataset.bakeItem);
   }
   showChecklist(recipe,state);
  }
  if(event.target.closest('[data-component-choice]'))showChecklist(recipe,state);
 });
 showChecklist(recipe,state);
}

// Extend the continuous reader without changing its section jumps or print protection.
export function enhanceFullRecipe(article,options){
 const {recipe:r,esc,classId}=options;
 const {state,steps}=prepare(options);
 if(steps.length){
  const label=state.completed?'Bake again':state.started?'Continue baking':'Start baking';
  article.querySelector('.ap-recipe-cover-copy').insertAdjacentHTML('beforeend',
   href(recipeLink(classId,r.id)+'/bake',icon('ChefHat',19)+label+icon('ArrowRight',18),'primary awb-launch'));
 }
 const panel=article.querySelector('.ap-ingredients-panel>div');
 panel.insertAdjacentHTML('afterbegin',checklistHeader());
 // Preserve the quantity cells and their accessible labels in the full recipe table.
 panel.querySelectorAll('[data-recipe-component]').forEach((section,v)=>{
  section.querySelectorAll('tbody').forEach((body,g)=>{
   [...body.rows].forEach((row,i)=>{
    row.cells[0].innerHTML=ingredientName(r.document.variants[v].groups[g].ingredients[i],ingredientKey(v,g,i),esc);
   });
  });
 });
 bindChecklist(article,state);
}

function needsAdult(step){
 const text=[step.instruction,step.equipment].join(' ');
 const heat=String(step.temperature||'').match(/(\d+(?:\.\d+)?)\s*°?\s*([cf])?\b/i);
 return /\b(?:pre[- ]?heat\w*|oven\w*|stove\w*|microwave\w*|bake[sd]?|baking(?!\s+(?:soda|powder|paper|sheet|tray|tin|pan|mat)\b)|grill\w*|boil\w*|simmer\w*|melt\w*|hot|heat\w*|fry\w*|steam\w*|knife|knives|cut|chop\w*|slic\w*|blender|mixer|torch|broil\w*|grown[- ]?up|adult)\b/i.test(text)
  ||Boolean(heat&&+heat[1]>=(heat[2]?.toLowerCase()==='f'?140:60));
}
function minutesToSeconds(value){
 // A free-text range or qualifier is teaching content, not a precise countdown.
 const raw=String(value??'').trim();
 if(!/^\d+(?:\.\d+)?$/.test(raw))return 0;
 const seconds=Math.round(Number(raw)*60);
 return seconds>0&&Number.isSafeInteger(seconds)?seconds:0;
}
function durationLabel(value){
 return /^\d+(?:\.\d+)?(?:\s*[-–—]\s*\d+(?:\.\d+)?)?$/.test(value)?value+' min':value;
}
function stepDetails(step,esc){
 const values=[['Clock',step.timer_minutes?durationLabel(String(step.timer_minutes).trim()):''],['Thermometer',step.temperature],['Utensils',step.equipment]].filter(([,value])=>value);
 return values.length?'<div class="awb-details">'+values.map(([name,value])=>'<span>'+icon(name,16)+esc(value)+'</span>').join('')+'</div>':'';
}
function guidedIngredients(options,entry){
 const {recipe:r,esc}=options;
 const {v,method}=entry,variant=r.document.variants[v];
 const relatedGroup=recipeGroupName(variant,method.group_id);
 const groups=variant.groups.map((group,g)=>({group,g})).filter(({group})=>!relatedGroup||group.id===method.group_id);
 const rows=groups.map(({group,g})=>(groups.length>1&&group.name?'<h3>'+esc(group.name)+'</h3>':'')+
  group.ingredients.map((row,i)=>'<div class="awb-quantity">'+ingredientName(row,ingredientKey(v,g,i),esc)+'<b>'+esc(quantity(row))+'</b></div>').join('')).join('');
 const settings=variant.baking.filter(setting=>!relatedGroup||!setting.group_id||setting.group_id===method.group_id)
  .map(setting=>{
   const entries=Object.entries(bakingLabels).filter(([key])=>setting[key]);
   if(!entries.length)return '';
   return '<h3>'+esc(setting.name||recipeGroupName(variant,setting.group_id)||'Baking settings')+'</h3><dl>'+
    entries.map(([key,label])=>'<dt>'+esc(label)+'</dt><dd>'+esc(setting[key])+'</dd>').join('')+'</dl>';
  }).join('');
 const collapsible=(label,body)=>body?'<details><summary>'+label+'</summary>'+body+'</details>':'';
 const paragraphs=items=>items.filter(Boolean).map(value=>'<p>'+esc(value)+'</p>').join('');
 return '<div class="awb-row"><h2>Ingredients</h2>'+action('jump-step',icon('ChevronUp',16)+'Back to step','text awb-jump')+
  '<span class="awb-basket">'+icon('ShoppingBasket',22)+'</span></div>'+checklistHeader()+
  (rows||'<p>See the method for what you’ll need.</p>')+
  collapsible('Equipment',paragraphs(variant.equipment))+
  collapsible('Baking settings',settings)+
  collapsible('Notes & tips '+icon('Lightbulb',18),paragraphs([r.document.notes,r.document.tips]));
}
function stepsList(steps,state,esc){
 return steps.map((entry,i)=>action('choose','<b>'+(i+1)+'</b><span>'+esc(titleOf(entry,i))+'<small>'+esc(entry.step.instruction)+'</small></span>','choice','data-index="'+i+'"'+(i===state.index?' aria-current="step"':''))).join('');
}
function guidedBody(options,context){
 const {recipe:r,esc,classId}=options;
 const {steps,state}=context;
 const i=state.index,entry=steps[i],{v,step,method}=entry;
 const variant=r.document.variants[v],adult=needsAdult(step);
 const group=recipeGroupName(variant,method.group_id);
 const name=[variant.name,group].filter((value,n,all)=>value&&all.indexOf(value)===n).join(' · ')||'Method';
 const segments=steps.length<=12?steps.map((_,n)=>'<i'+(n<=i?' class="awb-reached"':'')+'></i>').join(''):'<progress max="'+steps.length+'" value="'+(i+1)+'"></progress>';
 const last=i+1===steps.length;
 return '<section class="awb-card awb-current" tabindex="-1" aria-labelledby="awb-step-title">'+
  '<div class="awb-row awb-top"><strong>Step '+(i+1)+' of '+steps.length+'</strong>'+
  action('jump-list',icon('ShoppingBasket',16)+'Ingredients','text awb-jump')+action('all',icon('List',18)+'All steps')+'</div>'+
  '<div class="awb-track" aria-hidden="true">'+segments+'</div>'+
  '<div class="awb-lesson'+(adult?' awb-adult':'')+'">'+
  '<div class="awb-art">'+art(adult?'mitt':'whisk')+'</div>'+
  '<div class="awb-chips">'+(adult?'<span>'+icon('HandHeart',16)+'Grown-up step</span>':'')+
  (name?'<span>'+icon('ChefHat',16)+esc(name)+'</span>':'')+'</div>'+
  '<h2 id="awb-step-title">'+esc(titleOf(entry,i))+'</h2><p>'+esc(step.instruction)+'</p>'+
  stepDetails(step,esc)+(minutesToSeconds(step.timer_minutes)?'<div class="awb-clock" data-step-clock></div>':'')+'</div>'+
  '<div class="awb-row awb-foot">'+(i?action('previous',icon('ArrowLeft',18)+'Back','secondary'):href(recipeLink(classId,r.id),'Full recipe','secondary'))+
  action(last?'finish':'next',last?'All done!'+icon('PartyPopper',19):'Next step'+icon('ArrowRight',18),'primary')+'</div>'+
  '<small class="awb-hint">'+icon('BookmarkCheck',16)+'Your place is saved in this tab until you refresh.</small></section>'+
  '<aside class="awb-card awb-list" tabindex="-1" aria-label="Ingredient checklist">'+guidedIngredients(options,entry)+'</aside>';
}
export function renderBakeTogether(options){
 if(!options.guided||options.preview||!options.userId)return '';
 const context=prepare(options);
 if(!context.steps.length)return '';
 const {recipe:r,classInfo:c={},classId,esc,photo}=options;
 const back=recipeLink(classId,r.id);
 return '<article class="ap-recipe awb-guide">'+
  '<nav class="awb-row awb-nav" aria-label="Recipe tools">'+href(back,icon('ArrowLeft',16)+'Full recipe')+
  (c.canAsk?href('#ask/'+encodeURIComponent(classId)+'/'+encodeURIComponent(r.id),'Ask '+esc(c.instructor||'instructor')+icon('MessageCircle',18)):'')+'</nav>'+
  '<header class="awb-row awb-title"><div><p>'+icon('ChefHat',16)+'Bake together</p><h1>'+esc(r.title)+'</h1></div>'+
  (r.media?.length?href(back,photo(r.media[0].id,r.title),'picture'):'')+'</header>'+
  '<div class="awb-grid">'+guidedBody(options,context)+'</div>'+
  '<dialog class="awb-menu" aria-labelledby="awb-menu-name"><div class="awb-row"><h2 id="awb-menu-name">All steps</h2>'+
  action('close',icon('X',20),'secondary','aria-label="Close steps"')+'</div><div data-options></div></dialog>'+
  '<div class="ap-sr-only" role="status" data-bake-status></div></article>';
}

function timeLeft(){
 return timer.end?Math.max(0,Math.ceil((timer.end-Date.now())/1000)):timer.left;
}
function timeString(seconds){
 return seconds?String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0'):'Time’s up!';
}
function paintClock(article,context){
 const node=article.querySelector('[data-step-clock]');
 if(!node)return;
 const entry=context.steps[context.state.index];
 const active=timer?.key===context.key&&timer.index===context.state.index;
 const remaining=active?timeLeft():0;
 const mode=!active?'start':!remaining?'done':timer.end?'running':'paused';
 if(node.dataset.mode!==mode){
  const hadFocus=node.contains(document.activeElement);
  node.dataset.mode=mode;
  const label=mode==='running'?'Pause timer':mode==='done'?'Restart timer':'Resume timer';
  node.innerHTML=mode==='start'?action('start',icon('Timer',20)+'Start '+Number(entry.step.timer_minutes)+' min timer','secondary'):
   '<b role="timer"></b>'+action('pause',icon(mode==='running'?'Pause':'Play',19),'secondary','aria-label="'+label+'" title="'+label+'"')+
   action('reset',icon('RotateCcw',19),'secondary','aria-label="Reset timer" title="Reset timer"');
  if(hadFocus)node.querySelector('button').focus({preventScroll:true});
 }
 if(active){
  const readout=node.querySelector('b'),text=timeString(remaining);
  if(readout.textContent!==text)readout.textContent=text;
 }
}
function focusSection(el){
 el.focus({preventScroll:true});
 el.scrollIntoView({block:'start'});
}
function completion(options){
 const {recipe:r,classInfo:c={},classId,esc}=options;
 return '<section class="awb-finish" tabindex="-1">'+art('toast')+'<h2>You did it!</h2><p>You finished '+esc(r.title)+'.</p>'+
  '<div class="awb-actions">'+(c.sharing_enabled?href('#share/'+encodeURIComponent(classId)+'/'+encodeURIComponent(r.id),icon('Camera',19)+'Share my bake','primary'):'')+
  href('#dashboard','Back home','secondary')+action('again','Bake again','text')+'</div></section>';
}
export function bindBakeTogether(article,options){
 const context=prepare(options),{state,steps,key}=context;
 const {userId,classId,recipe:r,registerCleanup,esc}=options;
 const grid=article.querySelector('.awb-grid'),menu=article.querySelector('.awb-menu');
 const status=article.querySelector('[data-bake-status]');
 const display=index=>{
  state.index=index;
  grid.innerHTML=guidedBody(options,context);
  showChecklist(article,state);
  paintClock(article,context);
  status.textContent='Step '+(index+1)+' of '+steps.length;
  focusSection(article.querySelector('.awb-current'));
 };
 bindChecklist(article,state);
 const clock=()=>paintClock(article,context);
 article.addEventListener('awb-tick',clock);
 const returnToTimer=()=>{
  if(timer?.key===key&&!state.completed)display(timer.index);
 };
 article.addEventListener('awb-return',returnToTimer);
 article.addEventListener('click',event=>{
  const target=event.target.closest('[data-bake]');
  if(!target)return;
  const name=target.dataset.bake;
  if(name==='all'){
   menu.querySelector('[data-options]').innerHTML=stepsList(steps,state,esc);
   menu.showModal();
   menu.querySelector('[aria-current]')?.scrollIntoView({block:'nearest'});
  }else if(name==='close')menu.close();
  else if(name==='choose'){menu.close();display(Number(target.dataset.index));}
  else if(name==='jump-list')focusSection(article.querySelector('.awb-list'));
  else if(name==='jump-step')focusSection(article.querySelector('.awb-current'));
  else if(name==='previous'||name==='next')display(state.index+(name==='next'?1:-1));
  else if(name==='finish'){
   if(timer?.key===key&&timeLeft()&&!confirm('A timer is still active. Finish this bake and stop the timer?'))return;
   if(timer?.key===key)timer=null;
   state.completed=true;
   grid.innerHTML=completion(options);
   focusSection(grid.firstElementChild);
  }else if(name==='again'){
   state.completed=false;
   state.checked.clear();
   display(0);
  }else if(name==='start'){
   if(timer&&timeLeft()&&!confirm('Another timer is active. Replace it with this one?'))return;
   const seconds=minutesToSeconds(steps[state.index].step.timer_minutes);
   timer={userId,key,index:state.index,url:recipeLink(classId,r.id)+'/bake',seconds,end:Date.now()+seconds*1000};
  }else if(name==='pause'&&timer){
   const left=timeLeft();
   if(timer.end&&left){timer.left=left;timer.end=0;}
   else{timer.end=Date.now()+(left||timer.seconds)*1000;timer.announced=false;}
  }else if(name==='reset')timer=null;
  clock();
  refreshTimer?.();
 });
 clock();
 registerCleanup(()=>{if(menu.open)menu.close();});
}

// One timer across Academy routes. Use a wall-clock deadline, including after background throttling.
export function bindBakeTimer(root,userId,registerCleanup){
 let floating=null,timeout=null;
 const announcement=document.createElement('span');
 announcement.className='ap-sr-only';
 announcement.setAttribute('role','status');
 root.append(announcement);
 const tick=()=>{
  clearTimeout(timeout);
  const state=timer?.userId===userId?sessions.get(timer.key):null;
  const guide=root.querySelector('.awb-guide');
  const inGuide=guide&&timer?.url===location.hash;
  if(inGuide)guide.dispatchEvent(new Event('awb-tick'));
  if(!state||(inGuide&&timer.index===state.index)){
   floating?.remove();floating=null;
  }else{
   if(!floating){
    floating=document.createElement('a');
    floating.className='awb-floating';
    floating.innerHTML=icon('Timer',19)+'<span></span>';
    floating.setAttribute('aria-label','Return to timer');
    floating.addEventListener('click',event=>{
     if(!timer)return;
     const session=sessions.get(timer.key);
     if(!session)return;
     session.index=timer.index;
     if(location.hash===timer.url){
      event.preventDefault();
      root.querySelector('.awb-guide')?.dispatchEvent(new Event('awb-return'));
      tick();
     }
    });
    root.append(floating);
   }
   floating.href=timer.url;
   const label=(timer.end?'':'Paused · ')+timeString(timeLeft());
   const readout=floating.querySelector('span');
   if(readout.textContent!==label)readout.textContent=label;
  }
  if(state&&!timeLeft()&&!timer.announced){
   timer.announced=true;
   announcement.textContent='Time’s up! Check your bake with a grown-up.';
  }
  if(state&&timer.end&&timeLeft())timeout=setTimeout(tick,500);
 };
 refreshTimer=tick;
 tick();
 registerCleanup(()=>{
  clearTimeout(timeout);
  if(refreshTimer===tick)refreshTimer=null;
  floating?.remove();
  announcement.remove();
 });
}
