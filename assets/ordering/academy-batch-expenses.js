import {formatDate,manilaDate,money} from './client.js?v=approved-20261002-1';
import {parseAccountingAmount} from './accounting.js?v=class-bookings-1';

const categories=['Ingredients','Packaging','Instructor fees','Staff','Venue','Equipment','Transport','Utilities','Other'];
const batchLabel=b=>b.title+' · '+b.dates.map(formatDate).join(' · ');
const expenseURL=b=>'#expenses/'+encodeURIComponent(b.id);
const tone=n=>n<0?'loss':'positive';

export async function mountBatchExpenses(ui,{id,batches,api,draw,save,openForm}){
 const {root,esc,heading,empty,formSubmit,select,link,button,notice}=ui;
 const batch=batches.find(b=>b.id===id);
 if(!batch){
  const choices=[...batches].sort((a,b)=>b.first_day.localeCompare(a.first_day));
  draw(heading('Batch expenses','Choose a class batch to record costs or review spending.',link('Class analytics','#class-analytics',true))+
   (id?empty('This class batch could not be found.'):'')+
   (choices.length?`<div class="ab-list ab-batches">${choices.map(b=>`<article class="ab-panel">
    <h3><a href="${expenseURL(b)}">${esc(b.title)}</a></h3><p>${esc(b.dates.map(formatDate).join(' · '))}</p>
    <p>Expenses <strong>${b.expense_cents==null?'—':money(b.expense_cents)}</strong></p>
    ${link('Manage expenses',expenseURL(b),true)}</article>`).join('')}</div>`:
    empty('No class batches yet.','Create a batch before recording expenses.')+link('Bookings & payments','#bookings')));
  return;
 }
 const payload={batch_id:batch.id};
 const panel=()=>root.querySelector('[data-expense-panel]');
 const lines=await api('expenses',payload);
 const picker=select('Class batch','batch_id',batches.map(b=>[b.id,b.title+' · '+formatDate(b.first_day)]),batch.id);
 draw(`<section class="ab-expenses">
  <p class="ap-breadcrumb"><a href="#expenses">← All batches</a></p>
  ${heading('Batch expenses','',button('Add expense','add-expense'))}
  <div class="ab-cost-bar">${picker}<div class="ab-cost-links">${link('Open roster','#bookings/'+batch.id,true)}${link('Class analytics','#class-analytics/'+batch.id,true)}</div></div>
  ${batch.dates.length>1?'<p class="ap-small ap-muted">Class dates · '+esc(batch.dates.map(formatDate).join(' · '))+'</p>':''}
  <div data-expense-panel></div>
  <p class="ap-small ap-muted">Expenses appear in Accounting on the first class date. You only need to record them here.</p>
 </section>`);
 root.querySelector('.ab-expenses select').onchange=e=>{location.hash='expenses/'+e.target.value};
 root.querySelector('[data-action=add-expense]').onclick=()=>editor();
 render(lines,batch.net_cents);

 function render(rows,collected){
  const spent=rows.reduce((n,r)=>n+Number(r.amount_cents),0);
  const profit=Number(collected)-spent;
  const host=panel();
  host.innerHTML=`<div class="ab-metrics">
   <div class="ab-metric"><span>Net collected</span><strong>${money(collected)}</strong></div>
   <div class="ab-metric"><span>Expenses</span><strong>${money(spent)}</strong></div>
   <div class="ab-metric ${tone(profit)}"><span>Net profit</span><strong>${money(profit)}</strong></div>
  </div>
  ${rows.length?`<section class="ab-panel ab-ledger"><h3>Recorded expenses (${rows.length})</h3>
    ${rows.map((r,i)=>`<article class="ab-cost">
      <div><strong>${esc(r.description)}</strong><small>${esc(r.category)} · ${esc(formatDate(r.spent_on))}</small>
      ${r.note?'<p>'+esc(r.note)+'</p>':''}</div>
      <b>${money(r.amount_cents)}</b>
      <div class="ab-cost-tools"><button type="button" data-edit="${i}" aria-label="Edit ${esc(r.description)}">Edit</button>
      <button type="button" data-remove="${i}" aria-label="Remove ${esc(r.description)}">Remove</button></div>
    </article>`).join('')}</section>`:empty('No expenses recorded yet.','Add ingredients, packaging or other costs for this batch.')}`;
  for(const el of host.querySelectorAll('[data-edit]'))el.onclick=()=>editor(rows[el.dataset.edit]);
  for(const el of host.querySelectorAll('[data-remove]'))el.onclick=()=>remove(rows[el.dataset.remove]);
 }

 async function submit(d,form,action,values,message){
  const signature=JSON.stringify(values);
  if(form.dataset.signature!==signature){
   delete form.dataset.requestId;
   form.dataset.signature=signature;
  }
  const close=d.querySelector('.ap-dialog-close');
  close.disabled=true;
  const prevent=e=>e.preventDefault();
  d.addEventListener('cancel',prevent);
  try{
   await save(form,action,values);
  }finally{
   close.disabled=false;
   d.removeEventListener('cancel',prevent);
  }
  d.close();
  try{
   const [rows,[summary]]=await Promise.all([api('expenses',payload),api('analytics',payload)]);
   render(rows,summary.net_cents);
   notice(message);
  }catch(error){
   if(!ui.isCurrent())return;
   panel().innerHTML=empty('Change saved. Reload this batch for the latest totals.')+button('Reload batch','reload-expenses');
   panel().querySelector('button').onclick=()=>location.reload();
  }
 }
 function editor(row){
  const amount=row?(row.amount_cents/100).toFixed(2):'';
  const options=categories.map(c=>[c,c]);
  if(row&&!categories.includes(row.category))options.push([row.category,row.category]);
  const d=openForm(row?'Edit expense':'Add expense',`
   <p class="ab-expense-context">${esc(batchLabel(batch))}</p>
   <label>Expense description<input name="description" placeholder="e.g. Butter and flour" value="${esc(row?.description||'')}" required maxlength="160"></label>
   <div class="ab-fields">
    <label>Amount (PHP)<input name="amount" type="number" min="0.01" max="9999999.99" step="0.01" inputmode="decimal" placeholder="0.00" value="${amount}" required></label>
    <label>Date spent<input name="spent_on" type="date" max="${manilaDate()}" value="${esc(row?.spent_on||manilaDate())}" required></label>
   </div>
   ${select('Category','category',options,row?.category||categories[0],true)}
   <label>Notes or reference (optional)<textarea name="note" rows="2" maxlength="1000">${esc(row?.note||'')}</textarea></label>`,
   row?'Save changes':'Save expense');
  const form=d.querySelector('form');
  formSubmit(form,data=>{
   const description=data.get('description').trim();
   if(!description)throw new Error('Describe the expense.');
   return submit(d,form,'save_expense',{...payload,...(row?{id:row.id,revision:row.revision}:{}),
    description,category:data.get('category'),amount_cents:parseAccountingAmount(data.get('amount')),
    spent_on:data.get('spent_on'),note:data.get('note').trim()},row?'Expense updated.':'Expense recorded.');
  });
  form.elements.description.focus();
 }
 function remove(row){
  const d=openForm('Remove this expense?',`<p>${esc(row.description)} · <strong>${money(row.amount_cents)}</strong></p>
   <p>This will remove the cost from ${esc(batchLabel(batch))} and Accounting.</p>
   ${button('Keep expense','keep-expense',true)}`,'Remove expense');
  d.querySelector('[data-action=keep-expense]').onclick=()=>d.close();
  const form=d.querySelector('form');
  formSubmit(form,()=>submit(d,form,'remove_expense',{...payload,id:row.id,revision:row.revision},'Expense removed.'));
 }
}
