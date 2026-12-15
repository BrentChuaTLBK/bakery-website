import {art, icon} from './academy-workspace-ui.js?v=workspace-20261215-1';
import {cover} from './academy-workspace.js?v=workspace-20261215-1';
import {familyClassUrl} from './academy-registration-form.js?v=group-guardians-1';
import {academyBookingApi} from './academy-booking-client.js?v=group-guardians-1';
import {money, manilaDate} from './client.js?v=approved-20261002-1';

// Enrolled curricula have no dates or fees. Only a private group link can
// identify a booking. Never look up a group by a student's name or email.
function groupAccess(text) {
  let url;
  try { url = new URL(text.trim()); } catch { return null; }
  const allowed = [location.origin, 'https://thelittlebakerkitchen.com', 'https://www.thelittlebakerkitchen.com'];
  if (!allowed.includes(url.origin) || url.username || url.password || url.search ||
      !/^\/academy\/payment\/?$/.test(url.pathname)) return null;
  const params = new URLSearchParams(url.hash.slice(1));
  const kind = params.has('booking') ? 'booking' : 'registration';
  const id = params.get(kind), token = params.get('token');
  const allowedKeys = kind === 'booking' ? [kind,'token','newsletter'] : [kind,'token'];
  for (const key of params.keys()) {
    if (!allowedKeys.includes(key) || params.getAll(key).length !== 1) return null;
  }
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ||
      !/^[0-9a-f]{64}$/.test(token)) return null;
  const newsletter = params.get('newsletter');
  if (newsletter !== null && !/^[0-9a-f]{64}$/.test(newsletter)) return null;
  return {kind, id, token, newsletter};
}

function openPayment(access) {
  const url = new URL(familyClassUrl(access.kind, access.id, access.token));
  if (access.newsletter) url.hash += '&newsletter=' + access.newsletter;
  location.assign(url.href);
}

const dayFormat = new Intl.DateTimeFormat('en-PH', {
  weekday:'long', month:'short', day:'numeric', year:'numeric', timeZone:'Asia/Manila'
});
const dayLabel = day => dayFormat.format(new Date(day+'T12:00:00+08:00'));

// A booking provides whole dates only. The calendar file deliberately omits
// payment links, student names, contact details and invented class times.
function saveDates(booking, days) {
  const compact = iso => iso.replaceAll('-', '');
  const stamp = new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d+Z$/,'Z');
  const label = booking.title.replace(/\\/g,'\\\\').replace(/[\r\n]+/g,' ').replace(/[;,]/g,'\\$&');
  const lines = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//TLB Academy//Workshops//EN'];
  for (const day of days) {
    const start = compact(day);
    const end = compact(new Date(Date.parse(day+'T00:00:00Z')+86400000).toISOString().slice(0,10));
    lines.push('BEGIN:VEVENT','UID:'+booking.batch_id+'-'+start+'@thelittlebakerkitchen.com',
      'DTSTAMP:'+stamp,'DTSTART;VALUE=DATE:'+start,'DTEND;VALUE=DATE:'+end,
      'SUMMARY:'+label,'TRANSP:TRANSPARENT','END:VEVENT');
  }
  lines.push('END:VCALENDAR','');
  const encoder = new TextEncoder();
  const ics = lines.map(line => {
    let bytes=0, folded='';
    for (const char of line) {
      const length=encoder.encode(char).length;
      if (bytes+length>75) { folded+='\r\n '; bytes=1; }
      folded+=char;
      bytes+=length;
    }
    return folded;
  }).join('\r\n');
  const url = URL.createObjectURL(new Blob([ics],{type:'text/calendar;charset=utf-8'}));
  const a = document.createElement('a');
  a.href=url; a.download='TLB-Academy-workshop.ics';
  document.body.append(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export async function showFamily({root, dashboard, shell, esc, photo, hydrate, dialog, registerCleanup, isCurrent, section, upcomingCards}) {
  const classes = dashboard.classes || [];
  const upcoming = dashboard.upcoming || [];
  const current = ['payments','schedule'].includes(section) ? section : 'overview';
  const primary = classes.find(c=>c.unread && c.reply_thread_id) || classes[0];
  const nav = (href, title, glyph='ArrowRight', cls='awf-cta') =>
    `<a class="${cls}" href="${esc(href)}">${esc(title)}${icon(glyph,18)}</a>`;
  const action = (key, title, glyph, cls='awf-cta') =>
    `<button type="button" class="${cls}" data-awf="${key}">${esc(title)}${icon(glyph,18)}</button>`;
  const route = (view, id) => '#'+view+'/'+encodeURIComponent(id);
  const kicker = (text, glyph) => `<div class="awf-kicker">${icon(glyph,16)}${esc(text)}</div>`;
  const tile = (glyph, tone) => `<span class="awf-icon ${tone}">${icon(glyph,21)}</span>`;
  const row = (href, glyph, tone, title, copy) =>
    `<a href="${esc(href)}" class="awf-row">${tile(glyph,tone)}<span><b>${esc(title)}</b><small>${esc(copy)}</small></span>${icon('ChevronRight',17)}</a>`;
  const feesTitle = `<div class="awf-line"><h2>Class fees</h2>${tile('Wallet','gold')}</div>`;
  const titles = {overview:'Family details', schedule:'Family schedule', payments:'Bookings & payments'};
  const intro = {overview:'Classes and payments for your family.', schedule:'Check the dates on your private booking.', payments:'Check your balance and send a receipt.'};
  let access=null, booking=null, view;
  const live = () => isCurrent() && view.isConnected;

  function hero() {
    const info = primary ? `<h2>${esc(primary.name)}</h2>
      <p>${esc(primary.instructor || 'TLB Academy')}</p>
      <div class="awf-actions">${nav(route('class',primary.id),'Open class','BookOpen')}${nav(route('contact',primary.id),'Ask your instructor','MessageCircle','awf-link')}</div>`
      : `<h2>Find a class to bake together</h2><p>See what’s coming up at the Academy.</p>${nav('#upcoming','Browse workshops')}`;
    const image = primary ? cover(primary.name, primary.thumbnail_id, photo) : art('toast');
    return `<article class="awf-hero"><div>${kicker(primary?'Your class':'Explore the Academy','ChefHat')}${info}</div><div class="awf-cover">${image}</div></article>`;
  }

  function classList() {
    if (!classes.length) return '';
    const rows = classes.slice(0,4).map(c=>
      row(route('class',c.id),'BookOpen','cream',c.name,
        [c.instructor,c.module_count ? c.module_count+' '+(c.module_count===1?'module':'modules') : c.recipe_shortcut ? 'Recipe ready' : 'Class materials'].filter(Boolean).join(' · '))).join('');
    return `<section class="awf-panel awf-list"><div class="awf-line"><h2>Family classes</h2>${nav('#classes','See all','ArrowRight','awf-link')}</div>${rows}</section>`;
  }

  function help() {
    const reply = primary?.unread && primary.reply_thread_id;
    const teacher = primary ? row(reply ? route('thread',primary.reply_thread_id) : '#messages',
      'MessageCircle','gold',reply ? primary.instructor || 'Your instructor' : 'Messages',
      reply ? 'Read your instructor’s reply' : 'Your conversations with the teaching team') : '';
    return `<section class="awf-panel awf-list" aria-label="Family links">${teacher}
      ${row('#announcements','Megaphone','rose','Academy updates','Read the latest announcements')}
      <button type="button" class="awf-row" data-awf="privacy">${tile('ShieldCheck','sky')}<span><b>Sharing photos</b><small>Who can see your family’s work?</small></span>${icon('ChevronRight',17)}</button>
      ${row('#preferences','Mail','cream','Email preferences','Academy and Kitchen newsletters')}
      ${row('/contactus.html','CircleHelp','gold','Contact TLB','Get help with a booking or link')}</section>`;
  }

  function invitation() {
    return `<section class="awf-hero awf-invite"><div>${kicker('Private booking','LockKeyhole')}
      <h2>Have a booking link?</h2><p>Use the private link TLB Academy sent your group to see class dates and fees or finish registration.</p>
      ${action('open','Open my booking','ArrowRight')}</div><div class="awf-cover">${art('mitt')}</div></section>`;
  }

  function schedule() {
    const confirmed=!booking.cancelled && booking.paid_cents>0;
    const today=manilaDate();
    const dates=[...booking.dates].sort();
    const next=dates.filter(day=>day>=today);
    const status=booking.cancelled ? 'Closed' : confirmed ? 'Confirmed' : 'Awaiting payment confirmation';
    const entries=dates.map(day=>
      `<li class="awf-row"><time datetime="${esc(day)}"><small>${esc(dayLabel(day).slice(0,3))}</small><b>${+day.slice(-2)}</b></time>
        <span><b>${esc(dayLabel(day))}</b><small>${esc(booking.title)}</small></span></li>`).join('');
    return `<section class="awf-panel awf-list"><div class="awf-line"><h2>Booking dates</h2>
      <span class="awf-status">${status}</span></div>
      ${booking.cancelled ? '<p>This booking is closed.</p>' : `<ul class="awf-dates">${entries}</ul>`}
      ${confirmed && next.length ? `<div class="awf-actions">${action('calendar','Add upcoming dates to calendar','CalendarPlus','awf-link')}</div>
        <small>The calendar file includes class dates only. Check your invitation for times.</small>` : ''}</section>`;
  }

  function payments() {
    const canPay = !booking.cancelled && !booking.proof_pending && booking.due_now>0;
    const status = canPay && booking.proof_declined ? 'New receipt needed' : booking.status;
    return `<section class="awf-panel awf-fees">${feesTitle}<span class="awf-status">${esc(status)}</span>
      <h3>${esc(booking.title)}</h3><small>Group booking · ${esc(booking.reference)}</small>
      <dl>${[['Class fees',booking.total_cents],['Paid',booking.paid_cents],['Remaining balance',booking.balance_cents]].map(([label,amount])=>
        `<div><dt>${label}</dt><dd>${esc(money(amount))}</dd></div>`).join('')}</dl>
      ${canPay ? `<p>Due now <strong>${esc(money(booking.due_now))}</strong></p>` : ''}
      ${action('payment',canPay ? 'Payment details & receipt' : 'View group booking','ArrowRight')}
      ${action('close','Close private booking','X','awf-link')}</section>`;
  }

  function content() {
    if (booking) {
      const first=current==='payments' ? payments() : schedule();
      const second=current==='payments' ? schedule() : payments();
      return `<div class="awf-col">${first}${classList()}</div><div class="awf-col">${second}${help()}</div>`;
    }
    if (current!=='overview') return `<div class="awf-col">${invitation()}${classList()}</div><div class="awf-col">${help()}</div>`;
    const fees=`<section class="awf-panel awf-fees">${feesTitle}<p>Open the private link from TLB Academy to check your balance or send a receipt.</p>
      ${action('open','Open my booking','ArrowRight')}</section>`;
    return `<div class="awf-col">${hero()}<section class="awf-panel awf-list">
      ${row('#family/schedule','CalendarDays','cream','Family schedule','Check your group’s workshop dates')}
      ${row('#family/payments','Wallet','gold','Bookings & payments','Review class fees and receipts')}</section>
      ${classes.length>1?classList():''}</div><div class="awf-col">${fees}${help()}</div>`;
  }

  function drawBooking() {
    view.querySelector('.awf-grid').innerHTML=content();
    hydrate(view.querySelector('.awf-grid'));
    const title=view.querySelector('.awf-grid h2');
    title.tabIndex=-1;title.focus();
  }

  function openGroupDialog() {
    const modal=dialog('Open your private link',`<form class="awf-form" autocomplete="off">
      <p>Paste the booking or registration link your group received from TLB Academy.</p>
      <label for="awf-private-url">Private link</label>
      <input id="awf-private-url" type="url" inputmode="url" maxlength="1000" spellcheck="false" autocapitalize="off" autocorrect="off" autocomplete="off" required aria-describedby="awf-link-help">
      <small id="awf-link-help">Anyone with this link can open the group booking. Keep it within your family. Details close when you leave this view.</small>
      <p role="alert" hidden></p><button type="submit" class="awf-cta">Continue ${icon('ArrowRight',18)}</button>
      <a class="awf-link" href="/contactus.html">Ask TLB for help ${icon('ArrowUpRight',17)}</a></form>`);
    const form=modal.querySelector('form'), input=form.querySelector('input');
    const submit=form.querySelector('[type=submit]'), error=form.querySelector('[role=alert]');
    input.focus();
    const fail=message=>{error.hidden=false;error.textContent=message;input.focus();};
    modal.addEventListener('close',()=>{input.value='';},{once:true});
    form.onsubmit=async event=>{
      event.preventDefault();
      if (submit.disabled || !live()) return;
      const candidate=groupAccess(input.value);
      input.value='';error.hidden=true;
      if (!candidate) return fail('Paste the complete Academy link, including everything after the # sign.');
      if (candidate.kind==='registration') { openPayment(candidate);return; }
      submit.disabled=true;submit.textContent='Opening booking…';
      try {
        const result=await academyBookingApi('family',{id:candidate.id,token:candidate.token});
        if (!live() || !modal.open || !modal.isConnected) return;
        if (!result?.id || result.id.toLowerCase()!==candidate.id.toLowerCase() || !Array.isArray(result.dates))
          throw new Error('Invalid booking response');
        access=candidate;booking=result;
        modal.close();
        drawBooking();
      } catch {
        if (live() && modal.open) fail('We couldn’t open this booking. Check your connection and the link, then try again.');
      } finally {
        submit.disabled=false;submit.textContent='Continue';
      }
    };
  }

  function handle(event) {
    const control=event.target.closest('[data-awf]');
    if (!control || !live()) return;
    switch (control.dataset.awf) {
      case 'open': openGroupDialog();break;
      case 'payment': if (access) openPayment(access);break;
      case 'calendar': if (booking?.paid_cents>0 && !booking.cancelled)
        saveDates(booking,booking.dates.filter(d=>d>=manilaDate()));break;
      case 'close': access=null;booking=null;drawBooking();break;
      case 'privacy': dialog('Sharing photos',`<div class="awf-info"><h3>Private feedback</h3>
        <p>Only your family’s account, your instructor and authorized Academy admins can see private work.</p>
        <h3>Student gallery</h3><p>All signed-in TLB members can see gallery posts. Some classes require a teacher’s approval first.</p>
        <p>Review each photo together. Leave out faces, addresses and personal details.</p></div>`);break;
    }
  }

  const workshops=current!=='payments' && upcoming.length
    ? `<section class="awf-discover"><div class="awf-line"><h2>Explore upcoming workshops</h2>${nav('#upcoming','See all','ArrowRight','awf-link')}</div>
       <p>These are Academy listings. Check your private booking for your own dates.</p>${upcomingCards(upcoming.slice(0,2))}</section>` : '';
  shell(`<div class="awf"><header class="awf-line awf-title"><div><h1>${titles[current]}</h1><p>${intro[current]}</p></div>
    <a class="awf-back" href="#dashboard">${icon('ChefHat',18)} Back to baking ${icon('ChevronRight',15)}</a></header>
    <div class="awf-grid">${content()}</div>${workshops}
    ${!upcoming.length && current!=='payments' ? nav('#upcoming','Explore upcoming workshops','ArrowRight','awf-link') : ''}</div>`,current==='overview'?'family':'family/'+current);
  view=root.querySelector('.awf');
  view.addEventListener('click',handle);
  const clear=()=>{
    const input=document.getElementById('awf-private-url');
    if(input){input.value='';input.closest('dialog')?.close();}
    access=null;
    if(booking){
      booking=null;
      if(view.isConnected) view.querySelector('.awf-grid').innerHTML=content();
    }
  };
  window.addEventListener('pagehide',clear);
  registerCleanup(()=>{window.removeEventListener('pagehide',clear);view.removeEventListener('click',handle);clear();});
}
