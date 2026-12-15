import {workspaceNavigation,closeMenus,bindWorkspace,classCard,welcomeHeading,bakingHighlight,academyHighlights,showRecipeLibrary,bindRecipeBookmark} from './academy-workspace.js?v=workspace-20261215-2';
import {clearBakeProgress,bindBakeTimer} from './academy-workspace-bake.js?v=workspace-20261215-1';
import {icon} from './academy-workspace-ui.js?v=workspace-20261215-1';
import {recentRecipe,rememberRecipe,clearRecentRecipe} from './academy-recent-recipe.js?v=approved-20261002-1';
import {createPortalMedia} from './academy-media-view.js?v=approved-20261002-1';
import {mountConversationList,conversationTime,clearConversationMemory} from './academy-conversations.js?v=academy-approved-comparisons-1';
import {watchThreadUpdates} from './academy-thread-updates.js?v=academy-live-1';
import {materialSection,mountClassMaterials} from './academy-materials.js?v=academy-resources-1';
import {ready,auth,academyPortalApi as rawApi,academyPortalMedia,academyPortalUpload,escapeHtml as esc} from './client.js?v=approved-20261002-1';
import {academyWelcomeImageURL,academyWelcomeDefaultPhoto,academyWelcomeDefaultAlt} from './academy-welcome-image.js?v=academy-approved-comparisons-1';
import {createPhotoUploader} from './academy-photo-upload.js?v=academy-approved-comparisons-1';
import {academyErrorMessage} from './academy-errors.js?v=academy-audit-1';
import {productImageAccept} from './product-image.js?v=approved-20261002-1';
import {prepareAcademyPhoto} from './academy-photo-prepare.js?v=academy-approved-comparisons-1';
import {photoTrayMarkup,mountPhotoTray} from './academy-photo-tray.js?v=academy-approved-comparisons-1';
import {renderBakingRecipe,bindBakingRecipe} from './academy-recipe-view.js?v=workspace-20261215-1';
import {mountAcademyGallery} from './academy-gallery-view.js?v=approved-20261002-1';
import {createAnnouncementView,createUpcomingView} from './academy-announcement-view.js?v=academy-approved-comparisons-1';
import {classSearchMarkup,bindClassSearch,enhanceClassDiscovery} from './academy-discovery.js?v=approved-20261002-1';
const root=document.getElementById('academy-app'),isAdmin=location.pathname.includes('/academy/admin');
let user=null,dashboard=null,generation=0,pendingNotice=null;const viewCleanups=new Set();
let activeThread=null,galleryController=null,galleryMemory=null,focusNextRoute=false;
const beforeLeave=new Set(),studentDrafts=new Map();let displayedHash=null,routeAttempt=0;
function registerBeforeLeave(check,{isDirty=check.isDirty||check.dirty||(()=>false)}={}){const entry={check,isDirty};beforeLeave.add(entry);const dispose=()=>beforeLeave.delete(entry);registerCleanup(dispose);return dispose;}
window.addEventListener('beforeunload',event=>{if([...beforeLeave].some(entry=>entry.isDirty())){event.preventDefault();event.returnValue='';}});
setInterval(()=>{for(const [key,value]of studentDrafts)if(Date.now()-value.at>=30*60*1000)studentDrafts.delete(key);},60000);
function draftFor(key){const value=studentDrafts.get(key);if(value&&Date.now()-value.at<30*60*1000)return value;studentDrafts.delete(key);return null;}
function restoreDraftFields(form,draft){for(const [name,value]of Object.entries(draft?.fields||{})){const field=form.elements.namedItem(name);if(!field)continue;if(field.type==='checkbox')field.checked=value;else if(field.type!=='file')field.value=value;}}
function keepFormDraft(form,tray,key,uploadState){
 let cleared=false,active=true;const status=document.createElement('p');status.className='ap-draft-status ap-small';status.role='status';status.textContent='Draft kept for 30 minutes while you browse Academy in this tab.';form.append(status);
 const capture=()=>{if(!active||cleared||!user||!key.startsWith(user.id+':'))return;const fields={};for(const field of form.elements){if(!field.name||['file','submit','button'].includes(field.type))continue;if(field.type==='radio'){if(field.checked)fields[field.name]=field.value;}else fields[field.name]=field.type==='checkbox'?field.checked:field.value;}studentDrafts.set(key,{fields,files:tray.snapshot?.()||[],upload:uploadState(),at:Date.now()});};
 const changed=()=>{cleared=false;capture();};form.addEventListener('input',changed);form.addEventListener('change',changed);registerCleanup(()=>{capture();active=false;form.removeEventListener('input',changed);form.removeEventListener('change',changed);});
 return {changed,capture,hasWork:()=>Boolean(String(form.elements.body?.value||'').trim()||tray.snapshot?.().length||(form.elements.title&&form.elements.title.value!==form.elements.title.defaultValue)),clear(){cleared=true;studentDrafts.delete(key);}};
}
const mediaView=createPortalMedia({api,download:academyPortalMedia});
async function api(action,payload={}){
 const epoch=generation,actor=user?.id;
 const result=await rawApi(action,payload);
 if(epoch!==generation||actor!==user?.id){const error=new Error('');error.code='ACADEMY_STALE';throw error;}
 return result;
}
const date=v=>v?new Intl.DateTimeFormat('en-PH',{dateStyle:'medium',timeZone:'Asia/Manila'}).format(new Date(v)):'';
const brand='<a class="ap-brand" href="/academy/dashboard" aria-label="TLB Academy by TLB Kitchen"><img src="/assets/img/brands/tlb-academy-logo.png" alt="TLB Academy" width="180" height="180"><small>by TLB Kitchen</small></a>';
const link=(text,href,secondary=false)=>`<a class="ap-button ${secondary?'secondary':''}" href="${esc(href)}">${esc(text)}</a>`;
const button=(text,action,secondary=false)=>`<button type="button" class="ap-button ${secondary?'secondary':''}" data-action="${esc(action)}">${esc(text)}</button>`;
const field=(label,name,value='',type='text',required=false)=>`<label>${esc(label)}<input name="${esc(name)}" type="${type}" value="${esc(value??'')}" ${required?'required':''}></label>`;
const area=(label,name,value='')=>`<label>${esc(label)}<textarea name="${esc(name)}" aria-label="${esc(label)}">${esc(value??'')}</textarea></label>`;
const options=(items,selected)=>items.map(([value,label])=>`<option value="${esc(value)}" ${String(selected??'')===String(value)?'selected':''}>${esc(label)}</option>`).join('');
const select=(label,name,items,selected='',required=false)=>`<label>${esc(label)}<select name="${name}" aria-label="${esc(label)}" ${required?'required':''}>${options(items,selected)}</select></label>`;
const check=(label,name,checked=false)=>`<label class="ap-check"><input type="checkbox" name="${name}" ${checked?'checked':''}>${esc(label)}</label>`;
const empty=(title,copy='')=>`<div class="ap-empty"><h3>${esc(title)}</h3>${copy?`<p class="ap-muted">${esc(copy)}</p>`:''}</div>`;
const heading=(title,copy='',action='')=>`<div class="ap-section-head"><div><h2>${esc(title)}</h2>${copy?`<p>${esc(copy)}</p>`:''}</div>${action}</div>`;
const photo=(id,alt='',className='ap-photo')=>id?`<img class="${className}" data-media-id="${esc(id)}" alt="${esc(alt)}" loading="lazy">`:`<div class="${className} empty" aria-hidden="true">TLB Academy</div>`;
const safeHref=value=>{if(typeof value!=='string'||!value.trim())return '';try{const u=new URL(value,location.origin);return u.protocol==='https:'||(u.origin===location.origin&&value.startsWith('/'))?u.href:'';}catch{return '';}};
const announcementView=createAnnouncementView({esc,date,photo,safeHref,link}),upcomingView=createUpcomingView({esc,date,photo,safeHref,link});
function clearMedia(){mediaView.clear();document.querySelectorAll('.ap-dialog').forEach(d=>d.remove());}
function cleanupView(){for(const cleanup of viewCleanups)cleanup();viewCleanups.clear();activeThread=null;galleryController=null;clearMedia();}
function registerCleanup(fn){viewCleanups.add(fn);}
function notice(message,error=false){if(!message)return;const n=document.getElementById('ap-notice');if(n){n.hidden=false;n.className='ap-banner'+(error?' error':'');n.textContent=message;n.focus();}}
document.addEventListener('pointerdown',event=>closeMenus(root,event.target.closest?.('.ap-more')));
document.addEventListener('focusin',event=>closeMenus(root,event.target.closest?.('.ap-more')));
function navigation(active,config){
 return workspaceNavigation({user,dashboard,active,config,esc});
}
let chromeKey='';
function focusPageStart(target){
 const destination=target||root.querySelector('.ap-admin-content h1,.ap-admin-content h2')||root.querySelector('#ap-page-content h1,#ap-page-content h2')||root.querySelector('#ap-page-content');
 if(!destination)return;destination.tabIndex=-1;destination.focus({preventScroll:true});window.scrollTo({left:0,top:0,behavior:'instant'});
}
function shell(content,active='dashboard',config={}){
 cleanupView();root.setAttribute('aria-busy','false');root.dataset.layout=config.focus||'';root.dataset.workspace=isAdmin?'admin':'student';
 root.dataset.section=active;
 const nav=navigation(active,config.navigation);closeMenus(root);
 if(!root.querySelector('#ap-page-content')){
  root.innerHTML='<a class="ap-skip" href="#ap-page-content">Skip to content</a><aside class="ap-sidebar"></aside><header class="ap-mobile-header"></header><main class="ap-main"><div class="ap-top"></div><div id="ap-route-progress" class="ap-route-progress" role="status" hidden>Opening Academy…</div><div id="ap-notice" role="status" tabindex="-1" hidden></div><div id="ap-page-content" tabindex="-1"></div></main>';
  root.querySelector('.ap-skip').onclick=event=>{event.preventDefault();focusPageStart(root.querySelector('#ap-page-content'));};
  chromeKey='';
 }
 if(chromeKey!==nav.key){
  root.querySelector('.ap-sidebar').innerHTML=nav.desktop;root.querySelector('.ap-mobile-header').innerHTML=nav.mobile;chromeKey=nav.key;
  bindWorkspace(root);
  if(isAdmin&&config.navigation){
   const top=root.querySelector('.ap-top');
   const today=new Intl.DateTimeFormat('en-PH',{dateStyle:'full',timeZone:'Asia/Manila'}).format(new Date());
   top.innerHTML='<span>'+icon('CalendarDays',18)+esc(today)+'</span><button type="button" class="aw-find">'+icon('Search',17)+'Search workspace</button>';
   top.querySelector('button').onclick=()=>{
    const links=root.querySelector('.ap-sidebar .ap-nav').cloneNode(true);
    const d=dialog('Search workspace','<label class="aw-search">'+icon('Search',18)+'<input type="search" aria-label="Search workspace" placeholder="Find a tool"></label><p hidden>No matches. Try another search.</p>');
    d.classList.add('aw-find-dialog');d.append(links);
    const input=d.querySelector('input');
    input.oninput=()=>{
     const q=input.value.trim().toLowerCase();
     for(const a of links.querySelectorAll('a'))a.hidden=!a.textContent.toLowerCase().includes(q);
     for(const group of links.children)group.hidden=!group.querySelector('a:not([hidden])');
     d.querySelector('p').hidden=!!links.querySelector('a:not([hidden])');
    };
    links.onclick=e=>{if(e.target.closest('a'))d.close()};
    input.focus();
   };
  }
  root.querySelectorAll('[data-action=signout]').forEach(b=>b.onclick=async()=>{for(const entry of [...beforeLeave])if(!await entry.check())return;clearRecentRecipe(user?.id);clearConversationMemory(user?.id);clearBakeProgress();generation++;galleryMemory=null;cleanupView();studentDrafts.clear();root.innerHTML='';await auth.signOut();location.href='/academy/dashboard';});
  root.querySelectorAll('.ap-more a').forEach(a=>a.addEventListener('click',()=>a.closest('details').open=false));
  root.querySelectorAll('.ap-more').forEach(more=>more.addEventListener('keydown',event=>{if(event.key==='Escape'){more.open=false;more.querySelector('summary').focus();}}));
 }
 root.querySelectorAll('[data-nav-id]').forEach(a=>{if(a.dataset.navId===active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
 const page=root.querySelector('#ap-page-content');page.inert=false;page.innerHTML=content;
 root.querySelector('#ap-notice').hidden=true;root.querySelector('#ap-route-progress').hidden=true;
 hydrate(page);
 if(!isAdmin)bindBakeTimer(root,user.id,registerCleanup);
 if(pendingNotice){const flash=pendingNotice;if(flash.actor!==user?.id)pendingNotice=null;else if(location.hash===flash.hash){pendingNotice=null;notice(flash.text);if(flash.next){const next=document.createElement('button');next.type='button';next.className='ap-button secondary small ap-confirmation-next';next.textContent=flash.next.submission?'View your submission':'Continue conversation';next.onclick=()=>root.querySelector(flash.next.submission?'[data-submission="'+flash.next.submission+'"]':'[data-action=composer]')?.click();root.querySelector('#ap-notice').append(next);}}}
}
function showLoading(){
 root.setAttribute('aria-busy','true');
 const progress=root.querySelector('#ap-route-progress'),page=root.querySelector('#ap-page-content');
 if(progress){progress.hidden=false;progress.textContent='Opening Academy…';}if(page)page.inert=true;
}
function hydrate(scope){mediaView.hydrate(scope);}
function inspectPhotos(scope){mediaView.bindInspection(scope,{dialog,notice,photo,registerCleanup});}
function dialog(title,content){
 const el=document.createElement('dialog');el.className='ap-dialog';el.setAttribute('aria-labelledby','ap-dialog-'+crypto.randomUUID());
 el.innerHTML=`<button class="ap-dialog-close" aria-label="Close">×</button><h2 id="${el.getAttribute('aria-labelledby')}">${esc(title)}</h2>${content}`;
 document.body.append(el);el.querySelector('button').onclick=()=>el.close();el.addEventListener('close',()=>el.remove());el.showModal();hydrate(el);return el;
}
function fieldError(form,control,message){
 if(!control)return;const old=control.getAttribute('data-error-id');if(old)document.getElementById(old)?.remove();
 const id='ap-field-'+crypto.randomUUID(),n=document.createElement('p');n.id=id;n.className='ap-field-error';n.textContent=message;
 control.setAttribute('data-error-id',id);control.setAttribute('aria-invalid','true');control.setAttribute('aria-describedby',[control.getAttribute('aria-describedby'),id].filter(Boolean).join(' '));
 control.closest('label')?.after(n);
}
function formSubmit(form,handler){
 let busy=false;
 form.addEventListener('invalid',event=>{const details=event.target.closest('details');if(details)details.open=true;fieldError(form,event.target,event.target.validationMessage);},true);
 form.addEventListener('input',event=>{const control=event.target,id=control.getAttribute('data-error-id');if(id){document.getElementById(id)?.remove();control.removeAttribute('aria-invalid');control.removeAttribute('data-error-id');control.setAttribute('aria-describedby',(control.getAttribute('aria-describedby')||'').split(' ').filter(v=>v!==id).join(' '));} });
 form.addEventListener('submit',async event=>{
  event.preventDefault();if(busy)return;busy=true;const buttons=[...form.querySelectorAll('button[type=submit]')];buttons.forEach(b=>b.disabled=true);form.querySelector('[data-form-error]')?.remove();
  try{await handler(new FormData(form),form,event.submitter);}catch(error){
   if(error.code==='ACADEMY_STALE'||!form.isConnected)return;
   const message=academyErrorMessage(error);
   if(error.field==='photos'&&form.querySelector('[data-photo-error]')){const n=form.querySelector('[data-photo-error]');n.textContent=message;n.hidden=false;n.tabIndex=-1;form.elements.photos.setAttribute('aria-invalid','true');n.focus();return;}
   const n=document.createElement('p');n.dataset.formError='';n.role='alert';n.tabIndex=-1;n.className='ap-field-error';n.textContent=message;form.append(n);
   const name=error.field||(/(?:write|add).*(?:message|reply)/i.test(message)?'body':/title|subject/i.test(message)?'title':null),control=name?form.elements[name]:null;
   if(control?.tagName)fieldError(form,control,message);n.focus();
  }finally{busy=false;buttons.forEach(b=>b.disabled=false);form.dispatchEvent(new Event('ap:form-complete'));}
 });
}

function classCards(classes,compact=false){
 return classes.length?'<div class="ap-grid two ap-class-grid">'+classes.map(c=>classCard(c,{esc,photo,compact})).join('')+'</div>':empty("You don't have any Academy classes linked to your account yet.",'Explore upcoming workshops, Academy updates, and what our students are baking.');
}
function replyCards(classes){const unread=classes.filter(c=>c.unread&&c.reply_thread_id);return unread.length?`<section class="ap-reply-summary" aria-label="New instructor replies"><div><p class="ap-category">From your instructors</p><h2>${unread.reduce((sum,c)=>sum+Number(c.unread),0)} new ${unread.reduce((sum,c)=>sum+Number(c.unread),0)===1?'reply':'replies'}</h2></div><div>${unread.map(c=>`<a href="#thread/${c.reply_thread_id}">${esc(c.instructor||'Your instructor')} · ${esc(c.name)} · Read reply →</a>`).join('')}</div></section>`:'';}
function galleryCards(posts){return posts.length?`<div class="ap-grid gallery">${posts.map(p=>`<article class="ap-card"><button class="ap-gallery-open" data-post="${p.id}" aria-label="View ${esc(p.title)}">${photo(p.media[0]?.id,p.title)}${p.media.length>1?`<span class="ap-photo-count">${p.media.length} photos</span>`:''}</button><div class="ap-card-content"><p class="ap-category">${esc(p.category)}</p><h3>${esc(p.title)}</h3><p class="ap-small ap-muted">Made in: ${esc(p.class_name)}</p><p class="ap-small">Shared by ${esc(p.display_name)}</p></div></article>`).join('')}</div>`:empty('The gallery is warming up.','Approved student creations will appear here, from every Academy class.');}
function bindGallery(){root.querySelectorAll('[data-post]').forEach(b=>b.onclick=()=>{history.pushState({academyGalleryParent:location.hash||'#dashboard'},'','#gallery/'+b.dataset.post);route();});}
function upcomingCards(rows){return rows.length?'<div class="ap-grid two">'+rows.map(c=>upcomingView.card(c)).join('')+'</div>':empty('More time in the kitchen, coming soon.','New workshops will be announced here.');}
function announcements(rows){return rows.length?`<div class="ap-grid two">${rows.map(a=>announcementView.card(a)).join('')}</div>`:empty('You’re all caught up.','Academy news and updates will appear here.');}

// The dashboard API enforces publication time and audience. Keep undated
// listings (including free-text schedules) behind the next dated classes.
function publications(data){
 const now=Date.now();
 const starts=row=>row.starts_at?Date.parse(row.starts_at):Infinity;
 return {
  upcoming:data.upcoming.filter(row=>starts(row)>=now).sort((a,b)=>starts(a)-starts(b)),
  announcements:[...data.announcements].sort((a,b)=>Number(!!b.important)-Number(!!a.important)||Number(!!a.read)-Number(!!b.read)||Date.parse(b.publish_at)-Date.parse(a.publish_at))
 };
}
function publicationList(kind,preview){
 const rows=dashboard[kind],isUpcoming=kind==='upcoming';
 const cards=isUpcoming?upcomingCards:announcements;
 if(!preview)return cards(rows);
 if(!rows.length)return '';
 const title=isUpcoming?'Upcoming classes':'Announcements';
 const more=`<a class="ap-button secondary" href="#${kind}" aria-label="See all ${title.toLowerCase()}">See all</a>`;
 return `<section class="ap-section ap-${kind}-preview">${heading(title,'',more)}${cards(rows.slice(0,dashboard.classes.length?2:1))}</section>`;
}
function publicationRegion(kind,preview=false){
 return `<div data-publications="${kind}">${publicationList(kind,preview)}</div>`;
}
function watchPublications(){
 const side=root.querySelector('.aw-side');
 const lists=[...root.querySelectorAll('[data-publications]')];
 let fetching=false;
 async function refresh(){
  if(fetching||document.hidden||document.querySelector('.ap-dialog[open]'))return;
  fetching=true;
  try{
   const fresh=publications(await api('dashboard'));
   if(document.querySelector('.ap-dialog[open]'))return;
   let changed=false;
   for(const list of lists){
    const kind=list.dataset.publications;
    if(JSON.stringify(fresh[kind])===JSON.stringify(dashboard[kind]))continue;
    dashboard[kind]=fresh[kind];
    list.innerHTML=publicationList(kind,!!side);
    if(kind==='announcements')bindAnnouncements();
    hydrate(list);
    changed=true;
   }
   if(side&&changed){
    const focused=[...side.children].indexOf(document.activeElement);
    side.innerHTML=academyHighlights(dashboard,esc);
    side.children[focused]?.focus({preventScroll:true});
   }
  }catch{
   // A failed background read should leave the last successful view usable.
  }finally{fetching=false;}
 }
 const interval=setInterval(refresh,60000);
 window.addEventListener('focus',refresh);
 document.addEventListener('visibilitychange',refresh);
 registerCleanup(()=>{
  clearInterval(interval);
  window.removeEventListener('focus',refresh);
  document.removeEventListener('visibilitychange',refresh);
 });
}
function bindAnnouncements(){root.querySelectorAll('[data-announcement]').forEach(b=>b.onclick=async()=>{try{const a=await api('announcement',{id:b.dataset.announcement});const card=b.closest('article');card.classList.remove('is-unread');card.classList.add('is-read');card.querySelector('.ap-read-state').textContent='Read';const current=dashboard.announcements?.find(x=>x.id===a.id);if(current)current.read=true;dialog(a.title,announcementView.body(a));}catch(e){notice(academyErrorMessage(e),true);}});}

async function showGallery(postId){
 const state=galleryMemory?.actor===user.id&&Date.now()-galleryMemory.at<15*60*1000?galleryMemory:{};
 const actor=user.id;
 galleryController=await mountAcademyGallery({api,root,shell,heading,options,button,galleryCards,bindGallery,hydrate,dialog,photo,esc,notice,errorMessage:academyErrorMessage,shareAction:dashboard.classes.length?button('Share what you made','gallery-share'):link('Explore upcoming classes','#upcoming',true),bindShare:bindGalleryShare,
  closeGalleryPost:()=>{if(history.state?.academyGalleryParent?.startsWith('#gallery'))history.back();else{history.replaceState(null,'','#gallery');route();}}
 },{state,postId,onState:value=>{if(user?.id===actor)galleryMemory={...value,actor};}});
 registerCleanup(()=>galleryController?.dispose());
}
function bindGalleryShare(){
 const action=root.querySelector('[data-action=gallery-share]');if(!action)return;
 action.onclick=()=>{const classes=dashboard.classes.filter(c=>c.sharing_enabled!==false);if(classes.length===1){focusNextRoute=true;location.hash='#share/'+encodeURIComponent(classes[0].id);return;}if(!classes.length){focusNextRoute=true;location.hash='#upcoming';return;}const picker=dialog('Choose your class',`<p>Choose the class for your creation. You’ll choose who can see it in the next step.</p><div class="ap-actions">${classes.map(c=>`<button type="button" class="ap-button secondary" data-share-class="${esc(c.id)}">${esc(c.name)}</button>`).join('')}</div>`);picker.querySelectorAll('[data-share-class]').forEach(b=>b.onclick=()=>{picker.close();focusNextRoute=true;location.hash='#share/'+encodeURIComponent(b.dataset.shareClass);});};
}
async function continueRecipeMarkup(){
 const recent=recentRecipe(user.id);
 if(!recent)return null;
 if(!dashboard.classes.some(c=>c.id===recent.classId)){clearRecentRecipe(user.id);return null}
 try{
  const recipe=await api('recipe',{class_id:recent.classId,id:recent.recipeId});
  return {recipe,recent};
 }catch(error){
  if(error.code==='ACADEMY_STALE')throw error;
  if(['42501','23503','22P02','P0002'].includes(error.code)||/not available|not found|not assigned|access denied/i.test(error.message||''))clearRecentRecipe(user.id);
  return null;
 }
}
async function showClass(id){
 const c=await api('class',{id});c.id=id;
 const recipeLinks=recipes=>recipes.map(r=>`<a class="ap-recipe-link" href="#recipe/${id}/${r.id}"><span>${esc(r.title)}</span><span>Open recipe →</span></a>`).join('');
 const moduleMarkup=(m,i)=>{const recipes=c.recipes.filter(r=>r.module_id===m.id),photos=m.photo_ids||[];return `<article class="ap-module"><div class="ap-module-primary">${photos[0]?'<div class="ap-module-product-photo">'+photo(photos[0],m.name)+'</div>':''}<div><p class="ap-category">Module ${i+1}</p><h2>${esc(m.name)}</h2><p>${esc(m.description)}</p>${m.products?.length?'<p class="ap-class-products">'+m.products.map(esc).join(' · ')+'</p>':''}<div class="ap-recipes">${recipeLinks(recipes)}</div></div></div>${m.notes||m.tips||photos.length>1?`<details class="ap-module-notes" ${String(m.notes||'').length+String(m.tips||'').length<220&&photos.length<=1?'open':''}><summary>Module notes & tips</summary><div class="ap-copy">${esc(m.notes)}</div>${m.tips?'<div class="ap-banner ap-copy">'+esc(m.tips)+'</div>':''}${photos.length>1?'<div class="ap-grid">'+photos.slice(1).map(id=>photo(id,m.name)).join('')+'</div>':''}</details>`:''}</article>`;};
 const thumbnail=c.thumbnail_id||dashboard.classes.find(row=>row.id===id)?.thumbnail_id;
 shell(`<p class="ap-breadcrumb"><a href="#classes">← My classes</a></p><header class="ap-class-header ap-class-identity"><div><p class="ap-category">Your Academy class</p><h1>${esc(c.name)}</h1><p>${esc(c.description)}</p><p>Instructor: <strong>${esc(c.instructor||'To be assigned')}</strong></p></div>${thumbnail?photo(thumbnail,c.name,'ap-photo ap-class-title-photo'):''}</header><section class="ap-section ap-learning-materials">${heading('Your class modules','Your recipes and notes, ready when you are.')}<p class="ap-copy">${esc(c.notes)}</p>${c.modules.map(moduleMarkup).join('')||(!c.recipes.length?empty('Your class materials are being prepared.'):'')}<div class="ap-recipes">${recipeLinks(c.recipes.filter(r=>!r.module_id))}</div></section><section class="ap-class-support" aria-label="Class support"><div><h2>Make it together</h2><p>Get help from ${esc(c.instructor||'your instructor')} or share your latest bake.</p></div><div class="ap-actions">${link(`Ask ${c.instructor||'instructor'}`,`#ask/${id}`,true)}${c.sharing_enabled?link('Share what you made',`#share/${id}`):''}<details><summary>More class support</summary><p>${link(`Contact Instructor — ${c.instructor||'Your instructor'}`,`#contact/${id}`,true)}</p></details></div></section><section class="ap-section">${heading('Your shared creations')}<div class="ap-thread-list">${c.submissions.filter(s=>s.submitted).map(s=>`<div class="ap-thread-row"><button class="ap-button secondary small" data-submission="${s.id}">${esc(s.title)}</button><span class="ap-small">${s.visibility==='instructor'?'Private to instructor':esc(s.moderation==='pending'?'Pending approval':s.moderation)}</span></div>`).join('')||'<p class="ap-muted">Your submitted work and its review status will appear here.</p>'}</div></section>`,'classes');
 enhanceClassDiscovery(root,c,{esc,link});
 root.querySelector('.ap-class-support').insertAdjacentHTML('beforebegin',materialSection);
 void mountClassMaterials(root.querySelector('[data-class-materials]'),{api,esc,dialog,formSubmit,registerCleanup},id);
 root.querySelectorAll('[data-submission]').forEach(b=>b.onclick=async()=>{try{const s=await api('submission',{id:b.dataset.submission});const preview=dialog(s.title,'<p>'+esc(s.visibility==='instructor'?'Private to instructor':s.moderation)+'</p><p class="ap-copy">'+esc(s.caption)+'</p><div class="ap-grid two">'+s.media.map(m=>photo(m.id,s.title)).join('')+'</div>');inspectPhotos(preview);}catch(e){notice(academyErrorMessage(e),true);}});
}
async function showRecipe(classId,id,guided){
 const [recipe,classInfo]=await Promise.all([api('recipe',{class_id:classId,id}),api('class',{id:classId})]);
 classInfo.canAsk=dashboard.classes.some(c=>c.id===classId);
 const opts={recipe,classInfo,classId,esc,photo,link,userId:user.id,guided,registerCleanup};
 shell(renderBakingRecipe(opts),'recipes',{focus:'recipe'});
 bindBakingRecipe(root,opts);
 if(classInfo.canAsk)bindRecipeBookmark(root,user.id,classId,id,recipe.title,esc);
 if(classInfo.canAsk)rememberRecipe(user.id,classId,id);
}


const preparedPhotos=new WeakMap();
async function preparePhoto(source,allowOriginal=true){
 let prepared=preparedPhotos.get(source);
 if(!prepared||(!allowOriginal&&prepared.original)){prepared=await prepareAcademyPhoto(source,{allowOriginal});preparedPhotos.set(source,prepared);}
 return prepared;
}
const draftRequestRejected=error=>/^(?:22[A-Z0-9]{3}|23[A-Z0-9]{3}|42501|40001|P000[12]|PGRST30[12])$/.test(String(error?.code||''));
function restoreUploadProgress(form,files,finished){form.querySelector('button[type=submit]').textContent=files?.length?'Retry upload & send':'Retry & send';for(const [i,file]of (files||[]).entries())form.dispatchEvent(new CustomEvent('academy:photo-upload',{detail:{file,state:i<finished?'ready':'paused',progress:i<finished?100:0,message:i<finished?'Photo ready — retained':'Upload paused. Retry to continue, or edit your photos.'}}));}
const uploadPhotos=createPhotoUploader({api,preparePhoto,upload:academyPortalUpload,esc,errorMessage:academyErrorMessage});

async function showCompose(classId,kind,recipeId){
 const c=await api('class',{id:classId});if(!dashboard.classes.some(x=>x.id===classId))throw Error('Active class access is required.');
 const sharing=kind==='share';if(sharing&&!c.sharing_enabled)throw Error('Sharing is not available for this class.');
 const related=recipeId?c.recipes.find(r=>r.id===recipeId):null;if(recipeId&&!related)throw Error('This recipe is not available in your class.');
 let contextPhoto=null;if(related){try{contextPhoto=(await api('recipe',{class_id:classId,id:related.id})).media?.[0]?.id;}catch(error){if(error.code==='ACADEMY_STALE')throw error;}}
 const key=user.id+':compose:'+kind+':'+classId+':'+(recipeId||''),remembered=draftFor(key),actor=user.id;
 const trayMarkup=photoTrayMarkup({label:`Photos ${sharing?'(required)':'(optional)'}`,required:sharing,accept:productImageAccept},esc);
 const categories=['Cookies','Brownies','Cupcakes','Cakes','Bread','Pastries','Other'],products=[...(c.products||[]),...(related?c.modules.find(m=>m.id===related.module_id)?.products||[]:[])];
 const categoryPatterns={Cookies:/\bcookies?\b/i,Brownies:/\bbrownies?\b/i,Cupcakes:/\bcupcakes?\b/i,Cakes:/\bcakes?\b/i,Bread:/\bbreads?\b/i,Pastries:/\b(?:pastry|pastries)\b/i};
 const matches=categories.filter(category=>categoryPatterns[category]&&products.some(product=>categoryPatterns[category].test(String(product))));
 const category=matches.length===1?matches[0]:'Other';
 const contextFields=`<div class="ap-row">${select('Related module','module_id',[['','Class in general'],...c.modules.map(m=>[m.id,m.name])],related?.module_id)}${select('Related recipe','recipe_id',[['','No specific recipe'],...c.recipes.map(r=>[r.id,r.title])],related?.id)}</div>`;
 shell(`<p class="ap-breadcrumb"><a href="#class/${classId}">← ${esc(c.name)}</a></p>${heading(sharing?'Share what you made':`${kind==='ask'?'Ask':'Contact Instructor —'} ${c.instructor}`,sharing?'Your bake, your choice of audience.':'A little help with your next bake.')}<form class="ap-form ap-student-compose" id="ap-compose"><div class="ap-compose-context ${contextPhoto?'ap-question-context':''}">${contextPhoto?photo(contextPhoto,related.title,'ap-photo ap-question-context-photo'):''}<div><p class="ap-category">${esc(c.name)}</p><p><strong>${related?esc(related.title):'With '+esc(c.instructor)}</strong></p>${related?'<button type="button" class="ap-context-edit" data-edit-context>Change subject or recipe</button>':''}</div></div>${sharing?trayMarkup+field('Product / title','title','','text',true)+area('Caption (optional)','body')+select('Product category (optional)','category',categories.map(v=>[v,v]),category):area('Message','body')+trayMarkup}${sharing?`<fieldset class="ap-audiences"><legend>Who can see this?</legend>${c.gallery_enabled?`<label class="ap-audience"><input type="radio" name="visibility" value="gallery"><span><strong>Share to Academy Gallery</strong><small>All signed-in TLB accounts can see this ${c.require_approval?'after instructor/admin approval':'when submitted'}.</small></span></label>`:''}<label class="ap-audience"><input type="radio" name="visibility" value="instructor" checked><span><strong>Private to Instructor — ${esc(c.instructor)}</strong><small>Only you, ${esc(c.instructor)}, and authorized Academy Admin can see this.</small></span></label></fieldset><div data-gallery-name><p>Choose a photo of your bake without faces, school names or addresses. Check the photo and caption together before sharing.</p>${check('Show my safe display name in the gallery','show_name',false)}${check('A grown-up and I checked this post and agree to share it with everyone signed in to TLB.','family_review',false)}</div><details class="ap-optional-context"><summary>Related class details (optional)</summary>${contextFields}</details>`:`<details class="ap-optional-context" ${related?'':'open'}><summary>Subject & class details</summary>${field('Subject','title',related?('Question about '+related.title).slice(0,160):'','text',true)}${contextFields}</details>`}<div class="ap-upload-list"></div><div class="ap-compose-end"><p class="ap-small" id="ap-visibility"></p><button class="ap-button" type="submit">${sharing?'Submit your creation':'Send private message'}</button><button type="button" class="ap-button secondary" data-cancel-upload hidden>Cancel upload & edit</button></div></form>`,'classes');
 const form=root.querySelector('#ap-compose');let draftState;
 const resetReview=()=>{if(sharing&&form.elements.family_review&&!form.elements.family_review.disabled)form.elements.family_review.checked=false;};
 const tray=mountPhotoTray(form,{preparePhoto,required:sharing,esc,onChange:()=>{resetReview();draftState?.changed()}});
 if(sharing)form.addEventListener('input',event=>{if(event.target.name!=='family_review')resetReview()});
 let requestKey=remembered?.upload?.requestKey||crypto.randomUUID(),draft=remembered?.upload?.draft||null,attempt=remembered?.upload?.attempt||null,finishedFiles=remembered?.upload?.finishedFiles||0,savedFiles=remembered?.upload?.savedFiles||null,submittedVisibility=remembered?.upload?.submittedVisibility||null,sending=false;
 restoreDraftFields(form,remembered);tray.restore?.(remembered?.files||[]);
 if(sharing&&!draft&&!attempt)resetReview();
 const visibility=()=>{const audience=sharing?form.elements.visibility.value:'instructor';form.querySelector('#ap-visibility').textContent=audience==='gallery'?`Visible to all signed-in TLB accounts ${c.require_approval?'after instructor/admin approval':'when submitted'}.`:`Only you, ${c.instructor}, and authorized Academy Admin can see your ${sharing?'creation':'message and photos'}.`;if(sharing){form.querySelector('[data-gallery-name]').hidden=audience!=='gallery';form.elements.show_name.disabled=audience!=='gallery'||Boolean(draft||attempt);form.elements.family_review.disabled=form.elements.show_name.disabled;form.elements.family_review.required=audience==='gallery'&&!draft&&!attempt;}};
 const lock=()=>{[...form.elements].filter(e=>e.tagName!=='BUTTON').forEach(e=>e.disabled=true);tray.lock();};if(draft||attempt){lock();restoreUploadProgress(form,savedFiles,finishedFiles);}
 const cancel=form.querySelector('[data-cancel-upload]'),syncCancel=()=>{cancel.hidden=!draft&&!attempt;cancel.disabled=sending;cancel.textContent=savedFiles?.length?'Cancel upload & edit':'Cancel draft & edit';};syncCancel();
 draftState=keepFormDraft(form,tray,key,()=>({requestKey,draft,attempt,finishedFiles,savedFiles,submittedVisibility}));registerCleanup(()=>tray.dispose());
 registerBeforeLeave(()=>{if(!sending)return true;notice('Your photos are still being sent. Please wait before leaving this page.');return false;},{isDirty:()=>sending||draftState.hasWork()});
 form.addEventListener('change',visibility);visibility();
 form.querySelector('[data-edit-context]')?.addEventListener('click',()=>{form.querySelector('.ap-optional-context').open=true;form.elements.title.focus();});
 form.elements.recipe_id.onchange=()=>{const recipe=c.recipes.find(r=>r.id===form.elements.recipe_id.value);if(recipe)form.elements.module_id.value=recipe.module_id||'';draftState.changed();};
 form.elements.title.maxLength=160;form.elements.body.maxLength=sharing?5000:10000;form.elements.body.required=!sharing;
 const recoverDraft=async()=>{try{draft=await api(sharing?'draft_submission':'start_thread',attempt);draftState.capture();return draft;}catch(error){if(draftRequestRejected(error)){attempt=null;savedFiles=null;requestKey=crypto.randomUUID();[...form.elements].forEach(e=>e.disabled=false);tray.unlock?.();visibility();}else if(error.code!=='ACADEMY_STALE'){restoreUploadProgress(form,savedFiles,finishedFiles);throw new Error(academyErrorMessage(error)+' Your draft could not be confirmed. Retry with these same details, or cancel this attempt before editing.');}throw error;}};
 cancel.onclick=async()=>{if((!draft&&!attempt)||sending)return;sending=true;syncCancel();try{if(!draft)await recoverDraft();await api('cancel_draft',{id:draft.id,kind:sharing?'submission':'message'});if(!form.isConnected||user?.id!==actor)return;draft=null;attempt=null;finishedFiles=0;savedFiles=null;submittedVisibility=null;requestKey=crypto.randomUUID();[...form.elements].forEach(e=>e.disabled=false);tray.unlock?.();tray.restore?.(tray.snapshot?.()||[]);form.querySelector('.ap-upload-list').innerHTML='';form.querySelector('[data-form-error]')?.remove();form.querySelector('button[type=submit]').textContent=sharing?'Submit your creation':'Send private message';visibility();notice('Upload cancelled. Your text and selected photos are ready to edit.');}catch(error){notice(academyErrorMessage(error),true);}finally{sending=false;syncCancel();draftState.capture();}};
 formSubmit(form,async data=>{
  sending=true;syncCancel();try{
   const body=String(data.get('body')||'').trim();if(!draft&&!attempt&&!sharing&&!body)throw Object.assign(new Error('Write your message.'),{field:'body'});
   if(sharing&&!draft&&!attempt&&data.get('visibility')==='gallery'&&!data.has('family_review'))throw Object.assign(new Error('Review this post with a grown-up first.'),{field:'family_review'});
   const files=savedFiles||await tray.files();
   if(!draft&&!attempt){submittedVisibility=data.get('visibility');attempt=Object.freeze({idempotency_key:requestKey,class_id:classId,title:data.get('title'),subject:data.get('title'),body,caption:body,category:data.get('category')||'Other',visibility:data.get('visibility'),show_name:sharing&&data.get('visibility')==='gallery'&&data.has('show_name'),module_id:data.get('module_id'),recipe_id:data.get('recipe_id'),type:kind==='ask'?'question':'message'});savedFiles=files;lock();draftState.capture();}
   if(!draft)await recoverDraft();
   for(let i=finishedFiles;i<files.length;i++){await uploadPhotos([files[i]],{purpose:sharing?'submission':'message',class_id:classId,[sharing?'submission_id':'message_id']:draft.id},form.querySelector('.ap-upload-list'));finishedFiles=i+1;draftState.capture();}
   if(!form.isConnected||user?.id!==actor)throw Object.assign(new Error(''),{code:'ACADEMY_STALE'});
   await api(sharing?'submit_work':'send_message',{id:draft.id});draftState.clear();
   const hash=sharing?'#class/'+classId:'#thread/'+draft.thread_id;
   pendingNotice={actor:user.id,hash,next:sharing?{submission:draft.id}:{reply:true},text:sharing?(submittedVisibility==='instructor'?'Your creation was sent privately to '+c.instructor+'.':c.require_approval?'Your photos were submitted for review. They will appear in the Academy Gallery after approval.':'Your creation is now shared in the Academy Gallery.'):'Your '+(kind==='ask'?'question':'message')+' was sent to '+c.instructor+'. Your conversation and photos stay private.'};sending=false;location.hash=hash;
  }finally{sending=false;syncCancel();draftState.capture();}
 });
}
async function showThreads(){return mountConversationList({api,root,draw:body=>shell(body,'messages'),heading,select,empty,esc,registerCleanup},{classes:dashboard.classes,actorId:user.id});}
async function showThread(id,adminNavigation){
 let thread=await api('thread',{id,mark_read:false});const key=user.id+':reply:'+id,remembered=draftFor(key),actor=user.id;
 const messageMarkup=messages=>messages.map(m=>`<article class="ap-message ${m.mine?'mine':''}" data-message-id="${m.id}" tabindex="-1"><p class="ap-small"><strong>${esc(m.sender)}</strong> · ${conversationTime(m.created_at,esc)}</p><p class="ap-copy">${esc(m.body)}</p><div class="ap-grid ${m.media.length===1?'ap-single-attachment':''}">${m.media.map(p=>photo(p.id,'Private question attachment')).join('')}</div></article>`).join('');
 shell(`<p class="ap-breadcrumb"><a href="#${isAdmin?'inbox':'messages'}">← Conversations</a></p>${heading(thread.subject,`${thread.class_name} · ${thread.instructor}`)}${isAdmin?'':'<details class="ap-thread-context-details"><summary>Recipe & class details</summary>'}<dl class="ap-context-strip ap-thread-context"><div><dt>Student</dt><dd>${esc(thread.account_name)}</dd></div><div><dt>Class</dt><dd>${esc(thread.class_name)}</dd></div>${thread.module_name?'<div><dt>Module</dt><dd>'+esc(thread.module_name)+'</dd></div>':''}${thread.recipe_title?'<div><dt>Recipe</dt><dd><a href="/academy/dashboard#recipe/'+esc(thread.class_id)+'/'+esc(thread.recipe_id)+'">'+esc(thread.recipe_title)+'</a></dd></div>':''}</dl>${isAdmin?'':'</details>'}<div class="ap-thread-tools"><p class="ap-small ap-muted" data-thread-state>Private conversation · ${thread.resolved?'Resolved':'Open'}</p>${isAdmin?button(thread.resolved?'Reopen conversation':'Mark resolved','resolve',true):''}${button('Jump to latest','latest',true)}${button('Write a reply','composer',true)}</div><div class="ap-new-reply" hidden role="status"><span>A new reply is ready.</span>${button('Show new reply','new-reply')}</div><div id="ap-thread-messages">${messageMarkup(thread.messages)}</div><section class="ap-reply-composer" aria-labelledby="ap-reply-title"><h2 id="ap-reply-title">Continue the conversation</h2><form class="ap-form" id="ap-thread-form"><label>Your reply<textarea name="body" required maxlength="10000"></textarea></label>${photoTrayMarkup({label:'Optional photos',accept:productImageAccept},esc)}<div class="ap-upload-list"></div><button type="submit" class="ap-button">Send reply</button><button type="button" class="ap-button secondary" data-cancel-upload hidden>Cancel upload & edit</button></form></section>`,isAdmin?'inbox':'messages',{navigation:adminNavigation});
 const form=root.querySelector('#ap-thread-form'),messages=root.querySelector('#ap-thread-messages'),banner=root.querySelector('.ap-new-reply');let draftState;const tray=mountPhotoTray(form,{preparePhoto,esc,onChange:()=>draftState?.changed()});restoreDraftFields(form,remembered);tray.restore?.(remembered?.files||[]);
 inspectPhotos(messages);
 const latest=()=>{const last=messages.lastElementChild;last?.scrollIntoView({block:'center'});last?.focus({preventScroll:true});};
 const state={id,last:thread.messages.at(-1)?.id};activeThread=state;
 const liveStatus=document.createElement('span');liveStatus.className='ap-small ap-muted';liveStatus.dataset.liveStatus='';liveStatus.textContent='Updates automatically';root.querySelector('.ap-thread-tools').append(liveStatus);
 const syncResolved=resolved=>{thread.resolved=resolved;root.querySelector('[data-thread-state]').textContent='Private conversation · '+(resolved?'Resolved':'Open');const b=root.querySelector('[data-action=resolve]');if(b)b.textContent=resolved?'Reopen conversation':'Mark resolved';};
 root.querySelector('[data-action=latest]').onclick=async()=>{banner.hidden=true;latest();try{await markRead();}catch(e){notice(academyErrorMessage(e),true);}};
 root.querySelector('[data-action=composer]').onclick=()=>{form.scrollIntoView({block:'start'});form.elements.body.focus({preventScroll:true});};
 const markRead=async()=>{const last=thread.messages.at(-1);if(last)await api('read_thread',{id,message_id:last.id});};
 let refreshing=Promise.resolve();
 function refreshMessages(scroll){
  // A send and a background update may overlap. Fetch in order and keep the
  // composer DOM intact; never let an older response replace newer messages.
  const task=refreshing.catch(()=>{}).then(async()=>{
   if(activeThread!==state)return;
   const fresh=await api('thread',{id,mark_read:false});if(activeThread!==state||(!scroll&&document.visibilityState==='hidden'))return;
   const scrollPosition={x:window.scrollX,y:window.scrollY},focused=document.activeElement,typing=form.contains(focused),lastBox=messages.lastElementChild?.getBoundingClientRect();
   const follow=!typing&&!document.querySelector('.ap-dialog[open]')&&lastBox&&lastBox.bottom>0&&lastBox.bottom<=innerHeight+80;
   const focusedBox=focused?.getBoundingClientRect(),typingVisible=typing&&focusedBox.bottom>0&&focusedBox.top<innerHeight;
   const anchor=typingVisible?focused:window.scrollY>0?[...messages.children].find(n=>{const r=n.getBoundingClientRect();return r.bottom>0&&r.top<innerHeight;}):null,top=anchor?.getBoundingClientRect().top;
   const rendered=new Set([...messages.children].map(n=>n.dataset.messageId)),added=fresh.messages.filter(m=>!rendered.has(m.id));
   messages.insertAdjacentHTML('beforeend',messageMarkup(added));thread=fresh;state.last=fresh.messages.at(-1)?.id;syncResolved(fresh.resolved);
   if(added.length){banner.querySelector('span').textContent='New replies have been added.';banner.hidden=Boolean(scroll||follow);hydrate(messages);inspectPhotos(messages);}
   if(scroll||follow){banner.hidden=true;await markRead();if(activeThread!==state)return;if(scroll)latest();else messages.lastElementChild?.scrollIntoView({block:'nearest'});}
   else if(anchor)window.scrollBy(0,anchor.getBoundingClientRect().top-top);
   else{messages.getBoundingClientRect();window.scrollTo(scrollPosition.x,scrollPosition.y);}
  });refreshing=task;return task;
 }
 root.querySelector('[data-action=new-reply]').onclick=async event=>{const b=event.currentTarget;b.disabled=true;try{await refreshMessages(true);}catch(e){notice(academyErrorMessage(e),true);}finally{b.disabled=false;}};
 root.querySelector('[data-action=resolve]')?.addEventListener('click',async event=>{try{await api('resolve_thread',{id,resolved:!thread.resolved});thread.resolved=!thread.resolved;event.target.textContent=thread.resolved?'Reopen conversation':'Mark resolved';root.querySelector('[data-thread-state]').textContent='Private conversation · '+(thread.resolved?'Resolved':'Open');}catch(e){notice(academyErrorMessage(e),true);}});

 let requestKey=remembered?.upload?.requestKey||crypto.randomUUID(),draft=remembered?.upload?.draft||null,attempt=remembered?.upload?.attempt||null,finished=remembered?.upload?.finished||0,savedFiles=remembered?.upload?.savedFiles||null,sending=false;
 if(draft||attempt){form.elements.body.disabled=true;tray.lock();restoreUploadProgress(form,savedFiles,finished);}
 const cancel=form.querySelector('[data-cancel-upload]'),syncCancel=()=>{cancel.hidden=!draft&&!attempt;cancel.disabled=sending;cancel.textContent=savedFiles?.length?'Cancel upload & edit':'Cancel draft & edit';};syncCancel();
 draftState=keepFormDraft(form,tray,key,()=>({requestKey,draft,attempt,finished,savedFiles}));registerCleanup(()=>tray.dispose());
 registerBeforeLeave(()=>{if(!sending)return true;notice('Your reply is still being sent. Please wait before leaving this page.');return false;},{isDirty:()=>sending||draftState.hasWork()});
 const recoverDraft=async()=>{try{draft=await api('draft_reply',attempt);draftState.capture();return draft;}catch(error){if(draftRequestRejected(error)){attempt=null;savedFiles=null;requestKey=crypto.randomUUID();form.elements.body.disabled=false;tray.unlock?.();}else if(error.code!=='ACADEMY_STALE'){restoreUploadProgress(form,savedFiles,finished);throw new Error(academyErrorMessage(error)+' Your reply draft could not be confirmed. Retry with these same details, or cancel this attempt before editing.');}throw error;}};
 cancel.onclick=async()=>{if((!draft&&!attempt)||sending)return;sending=true;syncCancel();try{if(!draft)await recoverDraft();await api('cancel_draft',{id:draft.id,kind:'message'});if(!form.isConnected||user?.id!==actor)return;draft=null;attempt=null;finished=0;savedFiles=null;requestKey=crypto.randomUUID();form.elements.body.disabled=false;tray.unlock?.();form.querySelector('.ap-upload-list').innerHTML='';form.querySelector('[data-form-error]')?.remove();form.querySelector('button[type=submit]').textContent='Send reply';notice('Upload cancelled. Your reply and selected photos are ready to edit.');}catch(error){notice(academyErrorMessage(error),true);}finally{sending=false;syncCancel();draftState.capture();}};
 formSubmit(form,async data=>{
  sending=true;syncCancel();try{
   const files=savedFiles||await tray.files();
   if(!draft&&!attempt){attempt=Object.freeze({id,idempotency_key:requestKey,body:data.get('body')});savedFiles=files;form.elements.body.disabled=true;tray.lock();draftState.capture();}
   if(!draft)await recoverDraft();
   for(let i=finished;i<files.length;i++){await uploadPhotos([files[i]],{purpose:'message',message_id:draft.id},form.querySelector('.ap-upload-list'));finished=i+1;draftState.capture();}
   if(!form.isConnected||user?.id!==actor)throw Object.assign(new Error(''),{code:'ACADEMY_STALE'});
   await api('send_message',{id:draft.id});form.reset();form.elements.body.disabled=false;tray.reset();form.querySelector('.ap-upload-list').innerHTML='';draft=null;attempt=null;finished=0;savedFiles=null;requestKey=crypto.randomUUID();form.querySelector('button[type=submit]').textContent='Send reply';draftState.clear();await refreshMessages(true);
  }finally{sending=false;syncCancel();draftState.capture();}
 });

 await markRead();
 registerCleanup(watchThreadUpdates({
  check:async()=>{const status=await api('thread_status',{id});if(activeThread!==state)return;syncResolved(status.resolved);if(status.last_message_id&&status.last_message_id!==state.last)await refreshMessages(false);},
  onState:text=>{if(activeThread===state)liveStatus.textContent=text;},
  onError:error=>{if(activeThread!==state||error.code==='ACADEMY_STALE')return;if(error.code==='42501'||error.code==='PGRST301'){cleanupView();route();}}
 }));
}

async function preferences(){
 shell(`${heading('A little more from TLB','Choose the updates you’d like to receive.')}<div class="ap-grid two ap-preferences"><section class="ap-card"><div class="ap-card-content"><h2>TLB Academy Newsletter</h2><p>New classes, workshops, baking camps, and Academy news.</p><form class="ap-form" id="ap-newsletter">${check('Send me Academy news and promotions','academy',dashboard.academy_newsletter)}<p class="ap-small ap-muted">Optional. Unsubscribe anytime. Class enrollment doesn’t subscribe you.</p><p class="ap-preference-state ap-small" role="status">Saved</p><button type="submit" class="ap-button" disabled>Save Academy preference</button></form></div></section><section class="ap-card"><div class="ap-card-content"><h2>TLB Kitchen Newsletter</h2><div id="ap-kitchen-newsletter" class="newsletter-preferences"></div></div></section></div>`,'preferences');
 const form=root.querySelector('#ap-newsletter');let saved=dashboard.academy_newsletter;
 const sync=()=>{const dirty=form.elements.academy.checked!==saved;form.querySelector('button').disabled=!dirty;form.querySelector('.ap-preference-state').textContent=dirty?'Unsaved changes':'Saved';};
 form.elements.academy.onchange=sync;form.addEventListener('ap:form-complete',sync);
 formSubmit(form,async data=>{const r=await api('newsletter',{academy:data.has('academy')});dashboard.academy_newsletter=saved=r.academy;sync();notice('Your Academy newsletter preference is saved.');});
 const {mountNewsletterPreferences}=await import('./newsletter.js?v=approved-20261002-1');await mountNewsletterPreferences(root.querySelector('#ap-kitchen-newsletter'),user.email,{showSavedState:true});
}
function gate(){
 cleanupView();root.setAttribute('aria-busy','false');root.dataset.layout='guest';chromeKey='';
 const fallback=academyWelcomeDefaultPhoto,epoch=generation;
 root.innerHTML=`<main class="ap-login">${brand}<section class="ap-hero ap-welcome-hero"><div><p class="eyebrow">Something good starts here</p><h1>Welcome to TLB Academy</h1><p>Learn, bake and share with your family.</p><div class="ap-actions">${link('Log In','/account.html?next=%2Facademy%2Fdashboard')}${link('Create an Account','/account.html?mode=signup&next=%2Facademy%2Fdashboard',true)}</div><a class="ap-recovery-link" href="/account.html?mode=recover&next=%2Facademy%2Fdashboard">Forgot your password?</a></div><img class="ap-welcome-image" data-welcome-image src="${esc(fallback)}" alt="${esc(academyWelcomeDefaultAlt)}" fetchpriority="high"></section><ul class="ap-gate-benefits"><li><strong>Your classes & recipes</strong><span>Ready when a class is assigned to your TLB account.</span></li><li><strong>Student creations</strong><span>See what everyone has been baking after signing in.</span></li><li><strong>What’s coming next</strong><span>Discover upcoming classes, workshops, and Academy news.</span></li></ul><p class="ap-gate-note">Use your existing TLB account. New accounts can browse the gallery and upcoming classes. Class recipes become available after enrollment.</p><p class="ap-gate-note"><a href="/">← Back to TLB Kitchen</a></p></main>`;
 const image=root.querySelector('[data-welcome-image]');image.onerror=()=>{image.onerror=null;image.src=fallback;image.alt=academyWelcomeDefaultAlt;};
 void rawApi('public_welcome').then(config=>{if(epoch!==generation||user||!image.isConnected)return;const url=config?.photo_path?academyWelcomeImageURL(config.photo_path):'';if(url){image.src=url;image.alt=config.photo_alt||'A bake from TLB Academy';}}).catch(()=>{});
}
function renderOverview(continued){
 const classes=dashboard.classes;
 const focus=bakingHighlight({dashboard,...continued,userId:user.id,esc,photo});
 const news=publicationRegion('announcements',true);
 const creations=`<section class="ap-section ap-gallery-preview">${heading('From the gallery','',link('Explore gallery','#gallery',true))}${galleryCards(dashboard.gallery.slice(0,3))}</section>`;
 const upcoming=publicationRegion('upcoming',true);
 const mine=classes.length?heading('My classes','',link('View all','#classes',true))+classCards(classes.slice(0,4),true)+(classes.length>4?'<p class="ap-small ap-muted">Showing 4 of '+classes.length+' classes</p>':''):
  '<div class="ap-context-strip"><strong>No classes assigned yet</strong><p>Your class materials will appear here when assigned.</p></div>';
 const discovery=`<div class="aw-discovery${classes.length?'':' ap-new-student-discovery'}">${upcoming}${news}${classes.length?'':creations}</div>`;
 shell(welcomeHeading(dashboard,esc,replyCards(classes))+focus+'<section class="ap-section ap-dashboard-classes">'+mine+'</section>'+discovery+(classes.length?creations:''));
 bindGallery();bindAnnouncements();watchPublications();
}
function routeError(error){
 if(error.code==='ACADEMY_STALE')return;
 shell(`${empty('Academy is unavailable right now.',academyErrorMessage(error))}<div class="ap-actions">${button('Try again','retry',true)}${link('My TLB account','/account.html',true)}</div>`);
 root.querySelector('[data-action=retry]').onclick=route;
}
async function route(){
 if(!isAdmin&&/^#family(?:\/|$)/.test(location.hash))history.replaceState(history.state,'','#dashboard');
 const requested=location.hash,attempt=++routeAttempt;
 if(displayedHash!==null&&requested!==displayedHash){for(const entry of [...beforeLeave]){if(!await entry.check()){if(attempt===routeAttempt){history.replaceState(history.state,'',location.pathname+location.search+displayedHash);focusNextRoute=false;}return;}if(attempt!==routeAttempt)return;}}
 displayedHash=requested;
 const focusHeading=focusNextRoute;focusNextRoute=false;
 const [rawView,id,recipeId,mode]=location.hash.slice(1).split('/'),view=rawView||'dashboard';
 if(!isAdmin&&view==='gallery'&&galleryController&&user){try{await galleryController.navigate(id);}catch(e){routeError(e);}return;}
 const current=++generation;cleanupView();showLoading();
 try{
  await ready;const {data}=await auth.getSession();if(current!==generation)return;
  const actor=data.session?.user;if(user?.id!==actor?.id){clearRecentRecipe(user?.id);clearConversationMemory(user?.id);clearBakeProgress();galleryMemory=null;studentDrafts.clear();}user=actor;if(!user)return gate();
  const overviewViews=['dashboard','classes','announcements','upcoming','preferences'];
  if(!isAdmin && view==='preferences'){
   const client=await import('./academy-booking-client.js?v=group-guardians-1');
   if(current!==generation)return;
   await client.academyBookingApi('claim_newsletter').catch(()=>{});
  }
  dashboard=await api(!isAdmin&&overviewViews.includes(view)?'dashboard':'navigation');if(current!==generation)return;
  if(isAdmin){const {mountAcademyAdmin}=await import('./academy-portal-admin.js?v=workspace-20261215-1');if(current!==generation)return;return await mountAcademyAdmin({isCurrent:()=>current===generation&&user?.id===actor.id,api,root,user,dashboard,shell,notice,heading,empty,field,area,select,check,options,link,button,esc,date,photo,hydrate,dialog,formSubmit,uploadPhotos,productImageAccept,showThread,announcementView,upcomingView,registerCleanup,registerBeforeLeave,inspectPhotos});}
  if(view==='recipes')return await showRecipeLibrary({root,dashboard,api,shell,userId:user.id,esc,photo,link,empty,hydrate,isCurrent:()=>current===generation});
  if(view==='class')return await showClass(id);if(view==='recipe')return await showRecipe(id,recipeId,mode==='bake');if(['share','ask','contact'].includes(view))return await showCompose(id,view,recipeId);if(view==='gallery')return await showGallery(id);if(view==='messages')return await showThreads();if(view==='thread')return await showThread(id);if(view==='preferences')return await preferences();
  if(view==='classes'){shell(`${heading('My classes','Your recipes, notes, and a little guidance along the way.')}${classSearchMarkup(dashboard.classes)}${classCards(dashboard.classes)}`,'classes');bindClassSearch(root);}
  else{
   if(!dashboard.announcements)dashboard=await api('dashboard');
   Object.assign(dashboard,publications(dashboard));
   if(view==='upcoming'||view==='announcements'){
    shell(heading(view==='upcoming'?'Coming up in the Academy':'Academy announcements')+publicationRegion(view),view);
    if(view==='announcements')bindAnnouncements();
    watchPublications();
    return;
   }
   const continueRecipe=await continueRecipeMarkup();if(current!==generation)return;
   renderOverview(continueRecipe);
  }
 }catch(e){if(current!==generation)return;routeError(e);}
 finally{if(focusHeading&&current===generation&&view!=='gallery'&&!root.querySelector('#ap-notice:not([hidden])'))focusPageStart();}
}
// Only fresh in-app links move focus; Back/Forward and gallery restoration keep
// their existing scroll behavior. Section-jump buttons never enter this path.
root.addEventListener('click',event=>{
 const anchor=event.target.closest?.('a[href]');if(!anchor||event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||anchor.target||anchor.hasAttribute('download'))return;
 const destination=new URL(anchor.href);if(destination.origin===location.origin&&destination.pathname.replace(/\/$/,'')===location.pathname.replace(/\/$/,'')&&destination.hash&&destination.hash!==location.hash&&destination.hash!=='#ap-page-content')focusNextRoute=true;
});
window.addEventListener('hashchange',route);
await ready;
auth?.onAuthStateChange((event,session)=>{
 if(event==='SIGNED_OUT'||(user&&session?.user?.id!==user.id)){clearRecentRecipe(user?.id);clearConversationMemory(user?.id);clearBakeProgress();generation++;dashboard=null;user=null;galleryMemory=null;studentDrafts.clear();cleanupView();gate();}
 if(event==='SIGNED_IN'&&!user)setTimeout(route,0);
});
let checkingAccess=false;
async function checkCurrentAccess(){
 const [view,id]=location.hash.slice(1).split('/');
 if(!checkingAccess&&user&&document.visibilityState!=='hidden'&&view==='recipes'&&!isAdmin){
  checkingAccess=true;
  try{
   const updated=await api('navigation');
   if(JSON.stringify(updated.classes)!==JSON.stringify(dashboard?.classes))await route();
  }catch(error){if(error.code!=='ACADEMY_STALE')await route()}
  finally{checkingAccess=false}
  return;
 }
 if(checkingAccess||!user||document.visibilityState==='hidden'||!['class','recipe','share','ask','contact','gallery'].includes(view)||!id)return;
 checkingAccess=true;
 try{
  await api(view==='gallery'?'gallery_post':'class',{id});
 }catch(error){if(error.code!=='ACADEMY_STALE'){cleanupView();await route();}}
 finally{checkingAccess=false;}
}
window.addEventListener('focus',checkCurrentAccess);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')checkCurrentAccess();});
setInterval(checkCurrentAccess,15000);
await route();
