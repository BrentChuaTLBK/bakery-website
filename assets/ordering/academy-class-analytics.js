import {formatDate, money} from './client.js?v=approved-20261002-1';

const icons = {
  wallet:'M20 8V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h15V8H5a2 2 0 0 1-2-2 M21 12h-5a2 2 0 0 0 0 4h5z',
  receipt:'M5 3l2 1 3-1 2 1 2-1 3 1 2-1v18l-2-1-3 1-2-1-2 1-3-1-2 1z M9 8h6M9 12h6M9 16h3',
  seats:'M14 20v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2 M12 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M16 3a4 4 0 0 1 0 8 M17 13a6 6 0 0 1 5 6v1',
  chart:'M4 20V14M10 20V10M16 20v-5M22 20V6M3 10l7-6 6 6 5-7',
  refresh:'M20 11a8 8 0 0 0-14-5L3 9m0-6v6h6M4 13a8 8 0 0 0 14 5l3-3m0 6v-6h-6',
  calendar:'M3 5h18v16H3zM3 10h18M8 3v4M16 3v4M8 14h2M14 14h2M8 17h2',
  right:'M9 6l6 6-6 6', left:'M15 6l-6 6 6 6', check:'M4 12l5 5L20 6'
};
const icon = key => `<svg class="ca-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[key]}"/></svg>`;
const amount = (row,key) => Number(row[key]) || 0;
const total = (rows,key) => rows.reduce((sum,r)=>sum+amount(r,key),0);
const percent = (a,b) => b>0 ? (100*a/b).toLocaleString('en-PH',{maximumFractionDigits:1})+'%' : '—';
const breakdown = [['deposits_cents','Down payments'],['balances_cents','Balance payments'],['full_cents','Paid up front'],['refunds_cents','Refunds']];
const breakdownList = rows => `<dl>${breakdown.map(([key,label])=>`<div><dt>${label}</dt><dd>${money(total(rows,key))}</dd></div>`).join('')}</dl>`;
const batchURL = row => '#bookings/'+encodeURIComponent(row.id);
const status = (value,tone='') => `<span class="ca-badge ${tone}">${value}</span>`;

function profitSummary(rows,batchId) {
  const ready=rows.every(r=>r.expense_cents!=null&&r.profit_cents!=null);
  const costs=total(rows,'expense_cents'),profit=total(rows,'profit_cents');
  const href=batchId?'#expenses/'+encodeURIComponent(batchId):'#expenses';
  return `<section class="ca-card ca-profit ${profit<0?'ca-loss':''}">
    <div><h3>Net profit</h3><strong>${ready?money(profit):'—'}</strong>
      <p>${ready?'Net collected minus recorded expenses.':'Expense totals are unavailable.'}</p></div>
    <div><h3>Expenses</h3><strong>${ready?money(costs):'—'}</strong></div>
    <a href="${href}">Manage expenses ${icon('right')}</a>
  </section>`;
}

function summary(rows,filters) {
  const booked=total(rows,'booked_cents'), collected=total(rows,'net_cents'), outstanding=total(rows,'outstanding_cents');
  const reserved=total(rows,'reserved'), capacity=total(rows,'capacity');
  const due=rows.filter(row=>row.outstanding_cents>0).length;
  const extra=rows.reduce((n,r)=>n+Math.max(0,r.reserved-r.capacity),0);
  const available=capacity-reserved+extra;
  const metric=(type,label,number,hint,badge)=>`<article class="ca-card ca-stat">
    <h3>${icon(type)}${label}</h3><div class="ca-value"><strong>${number}</strong>${badge}</div><p>${hint}</p></article>`;
  return `<div class="ca-stats">
    ${metric('wallet','Net collected',money(collected),'Booked fees · '+money(booked),booked>0?status(percent(collected,booked),'green'):'')}
    ${metric('receipt','Still to collect',money(outstanding),rows.length?(due?due+' '+(due===1?'batch':'batches')+' with a balance':'No open balances'):'Outstanding balances',outstanding>0&&booked>0?status(percent(outstanding,booked),'rose'):'')}
    ${metric('seats','Seats reserved',reserved+` <small>/ ${capacity}</small>`,extra?extra+' over capacity · '+available+' available':available+' '+(available===1?'seat':'seats')+' available',capacity?status(percent(reserved,capacity),extra?'rose':''):'')}
  </div>${profitSummary(rows,filters.batch_id)}<section class="ca-card ca-breakdown"><h3><span>${icon('chart')}</span>Payment breakdown</h3>${breakdownList(rows)}</section>`;
}

function balances(rows, esc) {
  const due=rows.filter(r=>r.outstanding_cents>0).sort((a,b)=>b.outstanding_cents-a.outstanding_cents);
  const sum=total(due,'outstanding_cents');
  const groups=due.slice(0,3);
  if(due.length>3)groups.push({title:'Other batches',outstanding_cents:total(due.slice(3),'outstanding_cents')});
  return `<section class="ca-card ca-balances"><div class="ca-row"><h2>Open balances</h2><small>By batch</small></div>
    ${!due.length?`<div class="ca-clear"><span>${icon('check')}</span><strong>${rows.some(r=>r.reserved)?'No balances due':'No reservations yet'}</strong>
      <p>${rows.some(r=>r.reserved)?'Payments cover all booked fees.':'Unpaid fees will appear here.'}</p></div>`:
      `<div class="ca-stripe" aria-hidden="true">${groups.map(r=>`<i style="flex:${amount(r,'outstanding_cents')}"></i>`).join('')}</div>
      <ul>${groups.map(r=>`<li><span class="ca-dot"></span><div>${r.id?
        `<a href="${batchURL(r)}" aria-label="Open balance for ${esc(r.title)}">${esc(r.title)}${icon('right')}</a>`:r.title}
        <b>${money(r.outstanding_cents)}</b></div><small>${percent(r.outstanding_cents,sum)}</small></li>`).join('')}</ul>`}
  </section>`;
}

function batchesList(rows,esc) {
  return `<section class="ca-card ca-batches">
    <div class="ca-row"><h2>By batch</h2><small>${rows.length} ${rows.length===1?'batch':'batches'}</small></div>
    <div class="ca-cols ca-head" aria-hidden="true"><span>Class batch</span><span>Seats reserved</span><span>Booked fees</span><span>Net collected</span><span>Still to collect</span></div>
    ${rows.map(r=>`<article class="ca-batch">
      <div class="ca-cols"><div><a href="${batchURL(r)}">${esc(r.title)}${icon('right')}</a><small>${esc(formatDate(r.first_day))}</small></div>
      <div><span class="ca-label">Seats reserved</span>${amount(r,'reserved')} / ${amount(r,'capacity')}
      <span class="ca-track"><i style="width:${Math.max(0,Math.min(100,100*r.reserved/(r.capacity||1)))}%"></i></span></div>
      ${[['booked_cents','Booked fees'],['net_cents','Net collected'],['outstanding_cents','Still to collect']].map(([k,label])=>`<div><span class="ca-label">${label}</span>${money(r[k])}</div>`).join('')}</div>
      <div class="ca-costs">
        <a href="#expenses/${encodeURIComponent(r.id)}" aria-label="Manage expenses for ${esc(r.title)}">Expenses ${icon('right')}</a>
        <b>${r.expense_cents==null?'—':money(r.expense_cents)}</b>
        <span>Net profit</span><b class="${r.profit_cents<0?'ca-negative':'ca-positive'}">${r.profit_cents==null?'—':money(r.profit_cents)}</b>
      </div>
      <details><summary>Dates and payments</summary>
        <p>${esc(r.dates.map(formatDate).join(' · '))}</p>${breakdownList([r])}</details></article>`).join('')}
  </section>`;
}

// A class spanning several days contributes only on the first day. Plot a single
// observation per start date, including all batches starting on that date.
export function startDateTotals(rows) {
  const dates=new Map();
  for(const row of rows) {
    const day=row.first_day;
    const point=dates.get(day)||{day,booked_cents:0,net_cents:0,reserved:0};
    for(const key of ['booked_cents','net_cents','reserved'])point[key]+=amount(row,key);
    dates.set(day,point);
  }
  return [...dates.values()].sort((a,b)=>a.day.localeCompare(b.day));
}

const metrics=[['net_cents','Collected'],['booked_cents','Booked'],['reserved','Seats']];
function trendHeader() {
  return `<section class="ca-card ca-trend">
    <div class="ca-row"><h2>Class trend</h2><div class="ca-tabs" role="group" aria-label="Chart measure">
      ${metrics.map(([key,label],i)=>`<button type="button" data-series="${key}" aria-pressed="${i===0}">${label}</button>`).join('')}
    </div></div><div class="ca-legend"><i></i><span></span> by first class date</div>
    <div class="ca-plot" aria-hidden="true"></div>
    <div class="ca-readout"><output aria-live="polite"></output><div>
      <button type="button" aria-label="Previous class date">${icon('left')}</button>
      <button type="button" aria-label="Next class date">${icon('right')}</button></div></div>
  </section>`;
}

function bindTrend(root,rows) {
  const points=startDateTotals(rows),last=points.length-1;
  const plot=root.querySelector('.ca-plot'), output=root.querySelector('output');
  const [prev,next]=root.querySelectorAll('.ca-readout button');
  const buttons=root.querySelectorAll('[data-series]');
  const compact=new Intl.NumberFormat('en-PH',{notation:'compact',maximumFractionDigits:1});
  let index=last, series='net_cents';
  const x=i=>last?100*i/last:50;
  const shortDate=i=>new Date(points[i].day+'T00:00:00Z').toLocaleDateString('en-US',{timeZone:'UTC',month:'short',day:'numeric'});
  function show(i) {
    index=Math.max(0,Math.min(last,i));
    const point=points[index];
    plot.style.setProperty('--ca-x',x(index)+'%');
    plot.style.setProperty('--ca-y',point.y+'%');
    output.innerHTML=`<span>${formatDate(point.day)}</span><b>${series==='reserved'?point.reserved+' seats':money(point[series])}</b>`;
    prev.disabled=index===0;
    next.disabled=index===last;
  }
  function render(key) {
    series=key;
    for(const button of buttons)button.setAttribute('aria-pressed',String(button.dataset.series===series));
    root.querySelector('.ca-legend span').textContent=({booked_cents:'Booked fees',net_cents:'Net collected',reserved:'Seats reserved'})[key];
    const peak=points.reduce((n,p)=>Math.max(n,p[key]),0);
    const currency=key!=='reserved';
    const unit=currency?100:1;
    const step=Math.max(1,Math.ceil(peak/(4*unit)))*unit;
    const ceil=step*4;
    const ticks=Array.from({length:5},(_,n)=>n*step);
    const maxIntervals=Math.max(1,Math.floor(plot.clientWidth/53));
    const intervals=last<=maxIntervals?last:Math.min(4,maxIntervals);
    const dates=last?Array.from({length:intervals+1},(_,i)=>Math.round(last*i/intervals)):[0];
    const tickLabel=v=>currency?'₱'+compact.format(v/100):compact.format(v);
    points.forEach(p=>p.y=100-p[key]/ceil*100);
    // Horizontal control handles keep each segment between the two measured values.
    const path=points.map((p,i)=>{
      if(!i)return `M${x(0)} ${p.y}`;
      const handle=(x(i)-x(i-1))*.35;
      return `C${x(i-1)+handle} ${points[i-1].y} ${x(i)-handle} ${p.y} ${x(i)} ${p.y}`;
    }).join(' ');
    plot.innerHTML=`${ticks.map((v,i)=>`<span class="ca-rule" style="bottom:${25*i}%"><span>${tickLabel(v)}</span></span>`).join('')}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none"><defs><linearGradient id="ca-fill" x1="0" y1="0" x2="0" y2="1">
        <stop stop-color="#b36b2d" stop-opacity=".23"/><stop offset="1" stop-color="#b36b2d" stop-opacity=".03"/></linearGradient></defs>
        ${last?`<path d="${path} L100 100 L0 100Z" fill="url(#ca-fill)"/><path d="${path}" stroke="currentColor" stroke-width="2.5" vector-effect="non-scaling-stroke" stroke-linejoin="round" fill="none"/>`:''}
      </svg>
      ${last<=24?points.map((p,i)=>`<i style="left:${x(i)}%;top:${p.y}%"></i>`).join(''):''}
      <span class="ca-guide"></span><i class="ca-point"></i>
      ${dates.map(i=>`<span class="ca-day" style="left:${x(i)}%">${shortDate(i)}</span>`).join('')}`;
    show(index);
  }
  for(const b of buttons)b.onclick=()=>render(b.dataset.series);
  prev.onclick=()=>show(index-1);
  next.onclick=()=>show(index+1);
  const pick=event=>{
    const rect=plot.getBoundingClientRect();
    const i=Math.round((event.clientX-rect.left)/rect.width*last);
    if(i!==index)show(i);
  };
  plot.onpointerdown=pick;
  plot.onpointermove=event=>{if(event.pointerType==='mouse')pick(event);};
  render(series);
  return ()=>render(series);
}

export function mountClassAnalytics(ui,{draw,api,batches,id}) {
  const {esc,root,formSubmit}=ui;
  draw(`<div class="ca-dashboard">
    <div class="ca-mast"><a href="#bookings">${icon('left')}Bookings &amp; payments</a><div>
      <span data-updated></span><button type="button" data-reload>${icon('refresh')}Refresh</button>
      <a href="/account.html">My account ↗</a></div></div>
    <div class="ca-body">
      <header class="ca-intro"><div><h1>Class analytics</h1><p>Payments and expenses count on the first day of each batch.</p></div>
        <form class="ca-filters">
          <label>Class batch<select aria-label="Class batch" name="batch"><option value="">All batches</option>
            ${batches.map(b=>`<option value="${esc(b.id)}">${esc(b.title)} · ${formatDate(b.first_day)}</option>`).join('')}</select></label>
          <label class="ca-date">From<input type="date" name="start">${icon('calendar')}</label>
          <label class="ca-date">Through<input type="date" name="end">${icon('calendar')}</label>
          <button type="submit">Apply filters</button>
        </form></header>
      <div data-report></div>
    </div></div>`);
  const dashboard=root.querySelector('.ca-dashboard'), report=dashboard.querySelector('[data-report]');
  const form=dashboard.querySelector('form'), refresh=dashboard.querySelector('[data-reload]');
  const {batch,start,end}=form.elements;
  const time=new Intl.DateTimeFormat('en-PH',{hour:'numeric',minute:'2-digit',timeZone:'Asia/Manila'});
  let resizeChart;
  function display(rows,filters={}){
    const selected=batches.find(r=>r.id===filters.batch_id);
    const context=[selected?.title,filters.start?'From '+formatDate(filters.start):'',filters.end?'Through '+formatDate(filters.end):''].filter(Boolean);
    const filtered=context.length>0;
    const empty=`<section class="ca-card ca-empty"><span>${icon('calendar')}</span><h2>${filtered?'No batches in this timeframe.':'No class batches yet'}</h2>
      <p>${filtered?'Try a wider range of first class dates.':'Create a batch to track seats, fees and payments here.'}</p>
      ${filtered?'':`<a href="#bookings">Go to bookings ${icon('right')}</a>`}</section>`;
    dashboard.querySelector('[data-updated]').textContent='Updated '+time.format(new Date())+' PHT';
    report.innerHTML=`${filtered?`<div class="ca-context"><span>${esc(context.join(' · '))}</span><button type="button" data-clear>Clear filters</button></div>`:''}
      ${summary(rows,filters)}
      ${rows.length?`<div class="ca-charts">${trendHeader()}${balances(rows,esc)}</div>${batchesList(rows,esc)}`:empty}`;
    resizeChart=rows.length?bindTrend(report.querySelector('.ca-trend'),rows):null;
    const clear=report.querySelector('[data-clear]');
    if(clear)clear.onclick=()=>{form.reset();end.setCustomValidity('');form.requestSubmit();};
  }
  function validate(){
    end.setCustomValidity(start.value&&end.value&&end.value<start.value?'Choose an end date on or after the start date.':'');
  }
  form.oninput=validate;
  refresh.onclick=()=>form.requestSubmit();
  formSubmit(form,async data=>{
    const filters={batch_id:data.get('batch')||null,start:data.get('start')||null,end:data.get('end')||null};
    refresh.disabled=true;
    const controls=[batch,start,end,report.querySelector('[data-clear]')].filter(Boolean);
    for(const control of controls)control.disabled=true;
    report.setAttribute('aria-busy','true');
    try{
      const rows=await api('analytics',filters);
      if(!filters.start&&!filters.end&&!filters.batch_id){
        batches=rows;
        const current=batch.value;
        batch.replaceChildren(new Option('All batches',''),...rows.map(r=>new Option(r.title+' · '+formatDate(r.first_day),r.id)));
        batch.value=current;
      }
      display(rows,filters);
    }finally{
      report.removeAttribute('aria-busy');
      for(const control of controls)control.disabled=false;
      refresh.disabled=false;
    }
  });
  let width=0;
  const observer=new ResizeObserver(([entry])=>{
    if(!dashboard.isConnected){observer.disconnect();return;}
    if(width!==entry.contentRect.width){
      width=entry.contentRect.width;
      resizeChart?.();
    }
  });
  observer.observe(dashboard);
  ui.registerCleanup(()=>observer.disconnect());
  if(id&&batches.some(b=>b.id===id)){
    batch.value=id;
    display(batches.filter(b=>b.id===id),{batch_id:id});
  }else display(batches);
}
