import {icon} from './academy-workspace-ui.js?v=workspace-20261215-1';
import {cover} from './academy-workspace.js?v=workspace-20261215-1';

const tasks = {
  question: {label:'Questions to answer', href:'#inbox', icon:'MessageCircle', action:'Reply'},
  gallery: {label:'Gallery posts awaiting review', href:'#moderation/pending', icon:'Images', action:'Review'},
  private: {label:'New private bakes', href:'#submissions/private', icon:'LockKeyhole', action:'Feedback'},
  payment: {label:'Batches with balances', href:'#bookings', icon:'ReceiptText', action:'Open roster'}
};
const place = 'Asia/Manila';
const dayLabel = new Intl.DateTimeFormat('en-PH',{timeZone:place,month:'short',day:'numeric',year:'numeric'});
const pesos = new Intl.NumberFormat('en-PH',{currency:'PHP',style:'currency',minimumFractionDigits:0,maximumFractionDigits:2});
const money = cents => pesos.format(cents/100);
const symbol = type => `<span class="aws-icon aws-${type}">${icon(tasks[type].icon,21)}</span>`;
const clamp = fraction => Math.min(100,Math.max(0,100*fraction));
const meter = (ratio,label) => `<span class="aws-meter"><progress max="100" value="${clamp(ratio)}" aria-label="${label}"></progress><b>${label}</b></span>`;
const number = n => Number.isSafeInteger(n)&&n>=0 ? n.toLocaleString('en-PH') : '—';
const countLink = (type,count) => `<a class="ap-attention-card aws-metric" href="${tasks[type].href}">
  ${symbol(type)}<span><strong>${number(count)}</strong><span>${tasks[type].label}</span></span>${icon('ArrowUpRight',16)}</a>`;

export async function staffAttention(ui,boot) {
  try { return await ui.api('instructor_attention'); }
  catch (error) {
    if (!ui.isCurrent()) throw error;
    // The earlier owner endpoint has no per-reader count for private work.
    if (boot.owner) {
      try {return await ui.api('admin_attention');}
      catch (failure) {if (!ui.isCurrent()) throw failure;}
    }
    return {pending_gallery:boot.metrics.pending_gallery};
  }
}

export function staffInboxSummary(attention) {
  return `<div class="ap-instructor-attention aws-metrics">
    ${countLink('question',attention.needs_reply)}
    ${countLink('gallery',attention.pending_gallery)}
    ${countLink('private',attention.private_unseen)}
  </div>`;
}

function greeting(ui,boot,now) {
  const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:place,hour:'numeric',hourCycle:'h23'}).format(now));
  const time=hour<12?'morning':hour<18?'afternoon':'evening';
  const name=String(ui.dashboard?.name||'').trim();
  const first=/^(tlb(?: member| account| m\.)?|customer|student|account)$/i.test(name)?'':name.split(/\s+/)[0];
  const teacher=boot.instructors.find(i=>i.user_id===ui.user.id)?.display_name;
  const who=(!boot.owner&&teacher)||first;
  return `Good ${time}${who?', '+ui.esc(who):''}.`;
}

function queueDate(value,ui) {
  const time=Date.parse(value);
  if(!Number.isFinite(time))return '';
  const minutes=Math.floor((Date.now()-time)/60000);
  const label=minutes<0||minutes>=1440?dayLabel.format(time):minutes<1?'Just now':minutes<60?minutes+' min ago':Math.floor(minutes/60)+' hr ago';
  return `<time datetime="${ui.esc(value)}">${label}</time>`;
}

function queueRow(item,ui) {
  const {type,name,subject,context,href,when,media}=item;
  const figure=media?ui.photo(media,'','aws-thumb'):symbol(type);
  return `<article class="aws-task">${figure}
    <div><div class="aws-who"><b>${ui.esc(name)}</b>${queueDate(when,ui)}</div>
      <div class="aws-subject">${ui.esc(subject)}</div><small>${ui.esc(context)}</small></div>
    <a class="aws-open" href="${ui.esc(href)}" aria-label="${tasks[type].action} · ${ui.esc(subject)} · ${ui.esc(name)}">${tasks[type].action}${icon('ChevronRight',15)}</a>
  </article>`;
}

// Page sizes and cursors match the destination lists. The submissions API uses
// UUID order, so sort only the rows in hand and keep paging explicit.
async function queuePage(ui,type,cursor) {
  if(type==='question'){
    const page=await ui.api('thread_page',{filter:'needs_reply',limit:12,cursor});
    return {cursor:page.next_cursor,items:page.threads.map(t=>({
      type,id:t.id,name:t.account_name,subject:t.subject,context:t.class_name,when:t.last_activity,href:'#thread/'+t.id
    }))};
  }
  const gallery=type==='gallery';
  const page=await ui.api('admin_submissions_page',{visibility:gallery?'gallery':'instructor',status:gallery?'pending':'',limit:12,cursor});
  const items=page.submissions.filter(s=>gallery?s.visibility==='gallery'&&s.moderation==='pending':s.visibility==='instructor'&&!s.seen&&s.moderation!=='removed');
  return {cursor:page.next_cursor,items:items.map(s=>({
    type,id:s.id,name:s.account_name,subject:s.title,context:s.class_name,when:s.created_at,media:s.media?.[0]?.id,
    href:(gallery?'#moderation/':'#submissions/')+s.id+(cursor?'/'+cursor:'')
  }))};
}

function reviewQueue(ui,host,counts) {
  const cursors=new Map(['question','gallery','private'].filter(type=>counts[type]!==0).map(type=>[type,null]));
  const items=new Map(), failed=new Set();
  let oldest=false,expanded=false,busy=false;
  const sort=host.querySelector('[data-aws-sort]'),rows=host.querySelector('[data-aws-rows]');
  const toggle=host.querySelector('[data-aws-toggle]'),more=host.querySelector('[data-aws-more]');
  const info=host.querySelector('[data-aws-info]');
  const active=()=>host.isConnected&&ui.isCurrent();
  function display(){
    const ordered=[...items.values()].sort((a,b)=>(Date.parse(b.when)-Date.parse(a.when))*(oldest?-1:1));
    const shown=expanded?ordered:ordered.slice(0,5);
    rows.innerHTML=shown.map(row=>queueRow(row,ui)).join('');
    ui.hydrate(rows);
    sort.disabled=items.size<2;
    sort.innerHTML=icon('ArrowUpDown',16)+(oldest?'Oldest first':'Latest first');
    toggle.hidden=items.size<=5;
    toggle.textContent=expanded?'Show fewer':'Show '+(items.size-5)+' more';
    more.hidden=!cursors.size;
    more.textContent=failed.size?'Try again':'Load more';
    info.innerHTML=failed.size?`Some items could not load. ${[...failed].map(k=>`<a href="${tasks[k].href}">${tasks[k].label}</a>`).join(' · ')}`:
      cursors.size?`${shown.length} shown. More pages are available.`:
      !shown.length?`${icon('CircleCheck',22)} No questions or bakes need review.`:'';
    info.hidden=!info.innerHTML;
  }
  async function load(){
    if(busy||!active())return;
    busy=true;more.disabled=true;rows.setAttribute('aria-busy','true');
    const sources=[...cursors];
    const pages=await Promise.allSettled(sources.map(([type,cursor])=>queuePage(ui,type,cursor)));
    if(!active())return;
    pages.forEach((result,i)=>{
      const [type]=sources[i];
      if(result.status==='rejected'){failed.add(type);return;}
      failed.delete(type);
      const {items:batch,cursor}=result.value;
      for(const item of batch)items.set(type+item.id,item);
      if(cursor)cursors.set(type,cursor);else cursors.delete(type);
    });
    busy=false;more.disabled=false;rows.removeAttribute('aria-busy');display();
  }
  more.onclick=()=>{expanded=true;load();};
  toggle.onclick=()=>{expanded=!expanded;display();};
  sort.onclick=()=>{oldest=!oldest;display();};
  return load();
}

function teachingClasses(ui,boot) {
  const classes=boot.classes.filter(c=>c.status==='active').slice(0,3);
  return `<section class="aws-card"><header><h2>My classes</h2><a href="#classes">View all ${icon('ArrowRight',16)}</a></header>
    ${classes.map(c=>`<a class="aws-class" href="#classes/${ui.esc(c.id)}"><span class="aws-class-art">${cover(c.name,c.thumbnail_id,ui.photo)}</span>
      <span><b>${ui.esc(c.name)}</b><small>Open class materials</small></span>${icon('ChevronRight',16)}</a>`).join('')||'<p>No active classes assigned.</p>'}</section>
    <section class="aws-card aws-note">${symbol('private')}<h3>Private feedback</h3>
      <p>Only the family and their teaching team can see these bakes.</p><a href="#submissions/private">View private bakes ${icon('ArrowRight',17)}</a></section>`;
}

function workshops(ui,batches,now) {
  if(!batches)return `<section class="aws-card aws-note"><h2>Bookings &amp; payments</h2><p>Workshop totals are unavailable right now.</p><a href="#bookings">Open bookings ${icon('ArrowRight',16)}</a></section>`;
  const dateParts=new Intl.DateTimeFormat('sv-SE',{timeZone:place,year:'numeric',month:'2-digit',day:'2-digit'});
  const today=dateParts.format(now);
  const next=batches.map(b=>({...b,day:b.dates.find(day=>day>=today)})).filter(b=>b.day).sort((a,b)=>a.day.localeCompare(b.day)).slice(0,3);
  const month=batches.filter(b=>b.first_day.slice(0,7)===today.slice(0,7));
  const selected=month.length?month:batches;
  const total=key=>selected.reduce((sum,b)=>sum+Number(b[key]),0);
  const booked=total('booked_cents'),net=total('net_cents'),outstanding=total('outstanding_cents');
  const label=month.length?new Intl.DateTimeFormat('en-PH',{month:'long',timeZone:place}).format(now)+' fees':'All workshop fees';
  const ratio=booked>0?net/booked:0;
  return `<section class="aws-card"><header><h2>Next workshops</h2><a href="#bookings">View all ${icon('ArrowRight',16)}</a></header>
    ${next.map(b=>`<a class="aws-class" href="#bookings/${ui.esc(b.id)}">
      <span class="aws-class-art">${cover(b.title,null,ui.photo)}</span>
      <span><b>${ui.esc(b.title)}</b><small>${dayLabel.format(new Date(b.day))}</small>
        ${meter(b.reserved/b.capacity,number(b.reserved)+' / '+number(b.capacity)+' seats')}</span></a>`).join('')||'<p>No upcoming workshops scheduled.</p>'}</section>
    <a class="aws-fees" href="#class-analytics"><span>${label} ${icon('ArrowUpRight',19)}</span>
      <strong>${money(net)}</strong><small>collected of ${money(booked)} booked</small>
      ${booked>0?meter(ratio,Math.round(ratio*100)+'%'):''}<small>${money(outstanding)} outstanding</small>
      ${month.length?'<small>Based on each batch’s first class date.</small>':''}</a>`;
}

function createMenu(ui) {
  const links=[['classes/new','GraduationCap','Class'],['recipes/new','BookOpen','Student recipe'],['announcements/new','Megaphone','Announcement'],['upcoming/new','CalendarDays','Upcoming class'],['email','Mail','Class email'],['newsletter','BookHeart','Newsletter']];
  const dialog=ui.dialog('Create',`<div class="aws-create-list">${links.map(([id,i,title])=>`<a href="#${id}">${icon(i,21)}${title}${icon('ChevronRight',16)}</a>`).join('')}</div>`);
  dialog.querySelectorAll('a').forEach(a=>a.onclick=()=>dialog.close());
}

async function ownerBatches(ui) {
  const {academyBookingApi}=await import('./academy-booking-client.js?v=group-guardians-1');
  if(!ui.isCurrent())return null;
  const data=await academyBookingApi('batches');
  return Array.isArray(data)?data:null;
}

export async function mountStaffOverview(ui,{boot,draw}) {
  const [attentionResult,bookingResult]=await Promise.allSettled([staffAttention(ui,boot),boot.owner?ownerBatches(ui):null]);
  if(!ui.isCurrent())return;
  const attention=attentionResult.value||{},batches=bookingResult.value||null,now=new Date();
  const counts={question:attention.needs_reply,gallery:attention.pending_gallery,private:attention.private_unseen};
  const total=Object.values(counts).every(Number.isSafeInteger)?counts.question+counts.gallery+counts.private:null;
  const copy=total===null?'Check your questions and student work.':total?`You have ${number(total)} ${total===1?'item':'items'} to review.`:'You’re all caught up on questions and student work.';
  const create=boot.owner?`<button type="button" class="ap-button" data-aws-create>${icon('Plus',18)} Create ${icon('ChevronDown',16)}</button>`:
    `<a class="ap-button" href="#classes">My classes ${icon('ArrowRight',17)}</a>`;
  const metrics=Object.entries(boot.metrics).filter(([key,value])=>Number.isSafeInteger(value)&&!['pending_gallery','unanswered'].includes(key));
  draw(`<div class="aws-dashboard">
    <header class="aws-intro"><div><h1>${greeting(ui,boot,now)}</h1><p>${copy}</p></div>${create}</header>
    <div class="aws-metrics ${boot.owner?'aws-four':''}">
      ${boot.owner?countLink('payment',batches?.filter(b=>b.outstanding_cents>0).length):''}
      ${Object.entries(counts).map(([type,n])=>countLink(type,n)).join('')}
    </div>
    <div class="aws-layout">
      <section class="aws-card aws-review"><header><h2>Needs attention</h2>
        <button type="button" data-aws-sort disabled>${icon('ArrowUpDown',16)} Latest first</button></header>
        <div data-aws-rows></div><p data-aws-info role="status">Loading your review queue…</p>
        <div class="aws-actions"><button type="button" data-aws-toggle hidden></button><button type="button" data-aws-more hidden></button></div>
      </section>
      <aside>${boot.owner?workshops(ui,batches,now):teachingClasses(ui,boot)}</aside>
    </div>
    <section class="aws-card aws-stats"><header><h2>Your teaching kitchen</h2>${boot.owner?`<a href="#analytics">Academy analytics ${icon('ArrowRight',16)}</a>`:''}</header>
      <dl>${metrics.map(([key,value])=>`<div><dt>${ui.esc(key.replaceAll('_',' '))}</dt><dd>${number(value)}</dd></div>`).join('')}</dl></section>
  </div>`);
  const host=ui.root.querySelector('.aws-dashboard');
  if(boot.owner)host.querySelector('[data-aws-create]').onclick=()=>createMenu(ui);
  await reviewQueue(ui,host,counts);
}
