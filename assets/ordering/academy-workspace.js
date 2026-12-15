import {icon,art} from './academy-workspace-ui.js?v=workspace-20261215-1';
import {bakeStepCount,bakeProgress} from './academy-workspace-bake.js?v=workspace-20261215-1';

const assets='/assets/ordering/academy-workspace/';
const navIcons={
 dashboard:'House',overview:'LayoutDashboard',classes:'GraduationCap',recipes:'BookOpen',gallery:'Images',
 messages:'MessageCircle',family:'UsersRound',preferences:'Settings',announcements:'Megaphone',upcoming:'CalendarDays',
 accounts:'UsersRound',instructors:'ChefHat',bookings:'CalendarDays','class-analytics':'ChartColumn',inbox:'Inbox',
 submissions:'LockKeyhole',moderation:'Images',email:'Mail',newsletter:'Send',analytics:'ChartNoAxesCombined',
 backup:'CloudDownload',settings:'Settings','family/schedule':'CalendarDays','family/payments':'Wallet'
};

export function workspaceNavigation({user,dashboard,active,config,esc}){
 const staff=!!config, enrolled=!!dashboard?.classes?.length, family=active.startsWith('family');
 const student=[['dashboard','Home'],['classes','My classes'],['recipes','Recipes'],['gallery','Gallery'],['messages','Messages']];
 const common=[['announcements','Announcements'],['upcoming','Upcoming classes'],['preferences','Email preferences']];
 const guest=[['dashboard','Home'],['gallery','Student gallery'],['upcoming','Upcoming classes'],['announcements','Announcements']];
 const familyLinks=[['family','Overview'],['family/schedule','Schedule'],['family/payments','Payments'],...(enrolled?[['messages','Messages']]:[]),['preferences','Settings']];
 const items=family?familyLinks:enrolled?student:guest;
 const extra=family?[['dashboard','Back to baking'],...common.slice(0,2)]:[...enrolled?common:[common[2]],['family','For grown-ups']];
 const groups=staff?config.groups:[['',items]];
 const all=groups.flatMap(([,links])=>links);
 const primary=staff?config.primary:items.map(([id])=>id);
 const compact={bookings:'Bookings',inbox:'Inbox',submissions:'Bakes',moderation:'Gallery',upcoming:'Upcoming',announcements:'Updates',gallery:'Gallery'};
 const navLink=([id,label],short=false)=>`<a href="#${esc(id)}" data-nav-id="${esc(id)}" aria-label="${esc(label)}" ${id===active?'aria-current="page"':''}>${icon(navIcons[id]||'BookOpen',19)}<span>${esc(short&&compact[id]||label)}</span></a>`;
 const logo=`<a class="ap-brand aw-logo" href="#${staff?'overview':'dashboard'}" aria-label="TLB Academy by TLB Kitchen"><img src="${assets}hat.png" alt="" width="48" height="48"><span>TLB Academy<small>by TLB Kitchen</small></span></a>`;
 const utilities=`${!staff&&(dashboard?.admin||dashboard?.instructor)?'<a href="/academy/admin">'+icon('LayoutDashboard')+'Academy admin</a>':staff?'<a href="/academy/dashboard">'+icon('ChefHat')+'Baker view</a>':''}
   <a href="/account.html">${icon('CircleUserRound')}My TLB account</a><a href="/shop.html">${icon('ShoppingBasket')}Back to the kitchen</a>
   <button type="button" data-action="motion">${icon('Sparkles')}Reduce motion</button>
   <button type="button" data-action="signout">${icon('LogOut')}Sign out</button>`;
 const summary=(mobile,links)=>`<details class="ap-more"><summary aria-label="${mobile?'More':'Account menu'}">${mobile?icon('Menu')+'<span>More</span>':'<span class="aw-avatar">'+art('baker')+'</span>'+icon('ChevronDown',16)}</summary><div class="ap-more-links">${links.map(item=>navLink(item)).join('')}${utilities}</div></details>`;
 const bell=`<a class="aw-bell" aria-label="Academy updates" href="#announcements">${icon('Bell',22)}</a>`;
 const nav=(phone=false)=>`<nav class="${phone?'ap-mobile-nav':'ap-nav'}" aria-label="${staff?'Academy workspace':'Academy'}">${phone?
  primary.map(id=>all.find(item=>item[0]===id)).filter(Boolean).map(item=>navLink(item,true)).join('')+(staff?summary(true,all.filter(([id])=>!primary.includes(id))):''):
  groups.map(([name,links])=>`<div class="ap-nav-group">${name?'<p>'+esc(name)+'</p>':''}${links.map(item=>navLink(item)).join('')}</div>`).join('')}</nav>`;
 const staffRole=config?.groups.some(([,links])=>links.some(([id])=>id==='accounts'))?'Administrator':'Instructor';
 const tools=staff?'':`<div class="aw-tools">${bell}${summary(false,extra)}</div>`;
 return {
  key:JSON.stringify([user?.id,groups,primary,staff,extra,dashboard?.admin,dashboard?.instructor]),
  desktop:staff?`${logo}<p class="aw-role">${staffRole}</p>${nav()}<div class="ap-sidebar-bottom">${utilities}</div>`:`<div class="aw-hub">${logo}${nav()}${tools}</div>`,
  mobile:`<div class="ap-mobile-brand">${logo}${tools||'<a href="/academy/dashboard" class="ap-pill">Baker view</a>'}</div>${nav(true)}`
 };
}

export function bindWorkspace(root){
 let reduce=false;
 try{reduce=localStorage.getItem('tlb-academy-reduce-motion')==='1'}catch{}
 const sync=()=>{
  document.documentElement.classList.toggle('aw-reduce',reduce);
  root.querySelectorAll('[data-action=motion]').forEach(btn=>btn.setAttribute('aria-pressed',String(reduce)));
 };
 sync();
 root.querySelectorAll('[data-action=motion]').forEach(btn=>btn.onclick=()=>{
  reduce=!reduce;
  try{localStorage.setItem('tlb-academy-reduce-motion',reduce?'1':'0')}catch{}
  sync();
 });
}
export function closeMenus(root,except=null){
 for(const panel of root.querySelectorAll('.ap-more[open]'))if(panel!==except)panel.open=false;
}

function pastry(title){
 if(/brownie|chocolate bar/i.test(title))return 'brownies';
 if(/cupcake|muffin/i.test(title))return 'cupcakes';
 if(/cinnamon|swirl/i.test(title))return 'rolls';
 if(/bread|pandesal|bun|roll/i.test(title))return 'buns';
 if(/cake|torte/i.test(title))return 'cake';
 if(/cookie|biscuit|lengua/i.test(title))return 'cookie';
 return '';
}
export function cover(title,id,photo){
 const key=pastry(title);
 return id?photo(id,title):key?`<img class="ap-photo" alt="" src="${assets}${key}.webp" loading="lazy">`:
  `<span class="aw-illustration">${art('toast')}</span>`;
}
export function classCard(c,{esc,photo,compact=false}){
 const href='#class/'+encodeURIComponent(c.id);
 const count=c.module_count;
 return `<article class="ap-card ap-class-card">
   <a class="ap-class-image-link" href="${href}" aria-label="Open ${esc(c.name)}">
    ${cover(c.name,c.thumbnail_id,photo)}
    <span class="aw-label">${icon('BookOpen',15)}${count?esc(count)+' '+(count===1?'module':'modules'):c.recipe_shortcut?'Recipe ready':'My class'}</span>
   </a>
   <div class="ap-card-content">
     <h3><a href="${href}">${esc(c.name)}</a></h3>
     <p class="ap-small ap-muted">${esc(c.instructor||'Instructor to be assigned')}</p>
     ${c.products?.length?'<p class="ap-class-products">'+c.products.slice(0,2).map(esc).join(' · ')+'</p>':''}
     <p class="ap-class-description">${esc(c.description)}</p>
     <div class="ap-actions"><a class="aw-enter" href="${href}" aria-label="Open class">${icon('ArrowRight',18)}</a>
     ${!compact&&c.recipe_shortcut?`<a class="ap-link" href="#recipe/${c.id}/${c.recipe_shortcut.id}">${esc(c.recipe_shortcut.title)} →</a>`:''}</div>
     ${c.unread&&c.reply_thread_id?`<a class="ap-reply-link" href="#thread/${c.reply_thread_id}">${esc(c.unread)} new ${c.unread===1?'reply':'replies'} from ${esc(c.instructor||'your instructor')} · Read reply →</a>`:''}
   </div>
 </article>`;
}

export function welcomeHeading(dashboard,esc){
 const name=String(dashboard.name||'').trim();
 const personal=name&&!/^(tlb(?: member| account| m\.)?|customer|student|account)$/i.test(name);
 const text=personal?'Hi, '+name.split(/\s+/)[0]+'!':'Welcome to your Academy.';
 return `<header class="ap-welcome aw-hi"><div><h1>${esc(text)} <span aria-hidden="true">${icon('Sparkles',32)}</span></h1><p>What shall we bake today?</p></div><a class="aw-grown" href="#family">${icon('UsersRound',18)}For grown-ups${icon('ChevronRight',15)}</a></header>`;
}
export function bakingHighlight({dashboard,recipe,recent,userId,esc,photo,replies}){
 const rows=dashboard.classes;
 const c=rows.find(row=>row.id===recent?.classId)||rows.find(row=>row.recipe_shortcut)||rows[0];
 const target=recipe||c?.recipe_shortcut;
 const progress=recipe&&bakeProgress(userId,c.id,recent.recipeId);
 const steps=recipe?bakeStepCount(recipe):0;
 const guided=steps>0;
 const count=progress?.total||steps;
 const step=progress?.step||1;
 const title=target?.title||c?.name||'Your next bake';
 const href=target?'#recipe/'+c.id+'/'+(recipe?recent.recipeId:target.id)+(guided?'/bake':''):c?'#class/'+c.id:'#upcoming';
 const action=progress?.completed?'Bake again':progress?'Continue baking':guided?'Start baking':recipe?'Continue recipe':target?'Open recipe':c?'Open class':'Find a workshop';
 const image=recipe?.media?.[0]?.id;
 const key=pastry(title);
 const picture=image?photo(image,title,'ap-photo aw-feature-photo'):key&&key!=='cookie'?`<img class="aw-feature-photo" alt="" src="${assets}${key}.webp">`:`<div class="aw-cloth"></div><img class="aw-stack" src="${assets}stack.webp" alt="" fetchpriority="high">${icon('Sparkles',32)}`;
 const upcoming=dashboard.upcoming?.find(x=>x.starts_at&&Date.parse(x.starts_at)>=Date.now());
 const next=upcoming?new Intl.DateTimeFormat('en-PH',{month:'short',day:'numeric',timeZone:'Asia/Manila'}).formatToParts(new Date(upcoming.starts_at)):[];
 const datePart=key=>esc(next.find(v=>v.type===key)?.value);
 const schedule=upcoming?`<a class="aw-next" href="#upcoming"><span class="aw-date"><small>${datePart('month')}</small>${datePart('day')}</span><span><small>Upcoming workshop</small><b>${esc(upcoming.title)}</b></span>${icon('ArrowUpRight')}</a>`:
  `<a class="aw-next" href="#family/schedule">${icon('CalendarDays',28)}<span><small>For grown-ups</small><b>Family schedule</b></span>${icon('ArrowUpRight')}</a>`;
 const inbox=replies||`<a class="aw-teacher" href="${c?'#messages':'#announcements'}"><span class="aw-avatar">${art('chef')}</span><span><b>${c?'Ask your instructor':'Academy updates'}</b><span>${c?'Get help with a class or recipe.':'See what’s new in the kitchen.'}</span></span>${icon('ChevronRight',18)}</a>`;
 return `<section class="aw-focus ${recipe?'ap-continue-recipe':''}" aria-label="${recipe?'Continue your last recipe':'Start baking'}">
   <article class="aw-bake"><div class="aw-food">${picture}</div><div class="aw-copy">
    <p class="aw-kicker">${icon('ChefHat',18)}${progress?.completed?'Fresh from the oven':recipe?'In the kitchen':'Ready to bake'}</p>
    <h2>${esc(title)}</h2>
    ${guided?`<div class="aw-progress" style="--aw-unit:${100/Math.min(count,20)}%" aria-hidden="true"><i style="width:${Math.min(100,100*step/count)}%"></i></div><p>${progress?.completed?'All done!':'Step '+step+' of '+count}</p>`:`<p>${esc(target?c.name:c?.instructor||'Explore the Academy')}</p>`}
    <a class="ap-button" href="${href}">${action}${icon('ArrowRight',18)}</a></div></article>
   <div class="aw-side">${schedule}${inbox}</div>
 </section>`;
}

// Bookmarks contain references only. Access to every class and recipe is checked by the existing API.
function bookmarks(userId){
 try{
  const values=JSON.parse(localStorage.getItem('tlb-academy-saved:'+userId)||'[]');
  return new Set(Array.isArray(values)?values.filter(v=>typeof v==='string'):[]);
 }catch{return new Set()}
}
function bookmarkButton(key,saved,title,esc){
 return `<button type="button" data-aw-save="${esc(key)}" aria-pressed="${saved.has(key)}" aria-label="Bookmark ${esc(title)}">${icon('Bookmark')}</button>`;
}
function bindBookmarks(root,userId,saved,onChange){
 for(const btn of root.querySelectorAll('[data-aw-save]')){
  btn.onclick=()=>{
   const key=btn.dataset.awSave;
   if(saved.has(key))saved.delete(key);else saved.add(key);
   try{localStorage.setItem('tlb-academy-saved:'+userId,JSON.stringify([...saved]))}catch{}
   btn.setAttribute('aria-pressed',String(saved.has(key)));
   onChange?.();
  };
 }
}
export function bindRecipeBookmark(root,userId,classId,recipeId,title,esc){
 const actions=root.querySelector('.ap-recipe-cover .ap-actions,.ap-recipe-cover-copy');
 if(!actions)return;
 const saved=bookmarks(userId);
 actions.insertAdjacentHTML('beforeend',bookmarkButton(classId+'/'+recipeId,saved,title,esc));
 bindBookmarks(actions,userId,saved);
}
export async function showRecipeLibrary({dashboard,root,api,shell,userId,esc,photo,link,empty,hydrate,isCurrent}){
 const classes=dashboard.classes;
 if(!classes.length){
  shell(empty('Your recipes','Your class recipes will appear here after enrollment.')+link('Upcoming classes','#upcoming'),'recipes');
  return;
 }
 const saved=bookmarks(userId);
 shell(`<div class="aw-library"><div class="ap-section-head"><h1>My recipes</h1><label class="aw-search">${icon('Search',18)}<input type="search" placeholder="Find a recipe" aria-label="Find a recipe"></label></div>
   <div class="aw-filters"><button type="button" data-filter="all" aria-pressed="true">All recipes</button>
   <button type="button" data-filter="saved" aria-pressed="false">${icon('Bookmark',16)} Saved</button>
   ${classes.map(c=>`<button type="button" data-filter="${esc(c.id)}" aria-pressed="false">${esc(c.name)}</button>`).join('')}</div>
   <p role="status" class="aw-status">Opening your recipes…</p>
   <div class="aw-results"></div></div>`,'recipes');
 const host=root.querySelector('.aw-library'),status=host.querySelector('.aw-status'),results=host.querySelector('.aw-results');
 let filter='all',loading=true;
 const apply=()=>{
  const q=host.querySelector('input').value.trim().toLowerCase();let count=0;
  for(const item of results.children){
   const visible=filter==='all'||filter==='saved'&&saved.has(item.dataset.key)||filter===item.dataset.class;
   item.hidden=!visible||!item.textContent.toLowerCase().includes(q);
   if(!item.hidden)count++;
  }
  status.textContent=loading?'Opening your recipes…':count?'':q?'No matching recipes. Try a different search.':filter==='saved'?'Tap the bookmark on a recipe to save it here.':'No recipes in this class yet.';
 };
 host.querySelector('input').oninput=apply;
 host.querySelectorAll('[data-filter]').forEach(btn=>btn.onclick=()=>{
  filter=btn.dataset.filter;
  host.querySelectorAll('[data-filter]').forEach(el=>el.setAttribute('aria-pressed',String(el===btn)));
  apply();
 });
 // Bound concurrent requests and abandon work as soon as the account or route changes.
 let current=0;
 async function readClass(){
  while(isCurrent()&&current<classes.length){
   const c=classes[current++];
   try{
    const details=await api('class',{id:c.id});
    if(!isCurrent()||!host.isConnected)return;
    const tiles=details.recipes.map(r=>{
     const key=c.id+'/'+r.id;
     const image=details.modules?.find(m=>m.id===r.module_id)?.photo_ids?.[0]||details.thumbnail_id;
     return `<article class="ap-card" data-class="${esc(c.id)}" data-key="${esc(key)}">
      <a href="#recipe/${esc(key)}">${cover(r.title,image,photo)}<div class="ap-card-content"><h3>${esc(r.title)}</h3><p>${esc(c.name)}</p></div></a>
      ${bookmarkButton(key,saved,r.title,esc)}</article>`;
    });
    const entries=document.createElement('template');
    entries.innerHTML=tiles.join('');
    bindBookmarks(entries.content,userId,saved,apply);
    results.append(entries.content);apply();hydrate(results);
   }catch(e){
    if(!isCurrent()||!host.isConnected)return;
    const retry=document.createElement('p');
    retry.textContent='Could not load '+c.name+'. ';
    retry.insertAdjacentHTML('beforeend',link('Open class','#class/'+c.id,true));
    host.append(retry);
   }
  }
 }
 await Promise.all([readClass(),readClass()]);
 if(isCurrent()&&host.isConnected){loading=false;apply()}
}
