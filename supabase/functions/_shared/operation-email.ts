const escape=(v:unknown)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export function renderOperationEmail(payload:any){
 if(payload?.channel==='payment_settings')return paymentSettingsEmail(payload);
 const channel=payload.channel==='calendar'?'Google Calendar sync':'Email delivery';
 const recovered=payload.phase==='recovered';
 const title=recovered?`${channel} recovered`:`Action needed: ${channel} is delayed`;
 const message=recovered?'The monitor no longer finds sustained failures or overdue jobs. Email provider acceptance does not confirm inbox delivery.':`${Number(payload.affected)||1} job(s), or the calendar connection, need attention. Open the dashboard to review affected jobs. Check service credentials, provider limits and recent logs before retrying manually.`;
 const url='https://thelittlebakerkitchen.com/manage.html'+(payload.channel==='calendar'?'#calendar':'#overview');
 const text=`TLB Kitchen\n${title}\n\n${message}\n\nObserved: ${payload.observed_at}\nIncident: ${payload.incident_id}\n\nOpen dashboard: ${url}\n\nThis operational alert contains no customer or payment details.`;
 const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escape(title)}</title></head><body style="margin:0;background:#fefaef;color:#382719;font-family:Arial,sans-serif"><main style="max-width:560px;margin:24px auto;padding:28px;background:#fff;border:1px solid #e4d4c1;border-radius:12px"><p>TLB Kitchen</p><h1 style="font-size:24px">${escape(title)}</h1><p style="line-height:1.6">${escape(message)}</p><p><a href="${url}" style="color:#794b26">Open dashboard</a></p><p style="font-size:12px">Observed: ${escape(payload.observed_at)}<br>Incident: ${escape(payload.incident_id)}</p><p style="font-size:12px">This operational alert contains no customer or payment details.</p></main></body></html>`;
 return {html,text};
}

// Treat the payload as data only. No dashboard-provided account text or URLs
// may become part of this security notification, even on a malformed retry.
function paymentSettingsEmail(payload:any){
  const title='Payment details changed';
  const date=new Date(payload.observed_at);
  const when=Number.isFinite(date.getTime())?new Intl.DateTimeFormat('en-PH',{
    timeZone:'Asia/Manila',month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit',hour12:true
  }).format(date)+' · Manila time':'Time unavailable';
  const actor=payload.actor==='self'?'Your owner account':payload.actor==='other'?'Another account':'System update';
  const labels=new Map([
    ['added','added'],['removed','removed'],['name','account name changed'],['number','account number changed'],
    ['label','method renamed'],['note','note changed'],['enabled','shown to customers'],['disabled','hidden from customers'],
    ['position','reordered']
  ]);
  const suffix=(v:unknown)=>typeof v==='string'&&/^\d{4}$/.test(v)?'•••• '+v:'';
  const changes:string[]=[];
  for(const item of (Array.isArray(payload.changes)?payload.changes:[]).slice(0,20)){
    const position=Number.isInteger(item?.position)&&item.position>=1&&item.position<=20?' '+item.position:'';
    const fields=(Array.isArray(item?.fields)?item.fields:[]).map((key:unknown)=>labels.get(String(key))).filter(Boolean);
    const before=suffix(item?.before),after=suffix(item?.after);
    const ending=before&&after&&before!==after?before+' → '+after:after||before;
    changes.push('Method'+position+(ending?' ('+ending+')':'')+' · '+(fields.join(', ')||'updated'));
  }
  if(payload.shared_note===true)changes.push('Shared payment note changed');
  if(payload.instructions===true&&!changes.length)changes.push('Payment instructions changed');
  if(!changes.length)changes.push('Payment settings updated');
  const review='Open the TLB Kitchen dashboard from your own bookmark. Check Shop settings → Payment options against your bank records.';
  const warning='If you didn’t make this change, pause new payment requests and secure your owner account from a trusted device.';
  const heading='TLB Kitchen · Security alert';
  const text=[heading,title,when,actor,changes.map(s=>'• '+s).join('\n'),review,warning].join('\n\n');
  const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head>
    <body style="margin:0;padding:20px 12px;background:#f8f3ea;color:#30221d;font:16px/1.55 Arial,sans-serif">
    <main style="max-width:530px;margin:auto;padding:24px;border-radius:16px;border:1px solid #dfd1c1;background:#fffcf7;color:#30221d">
    <strong style="font-size:14px;color:#784827">${heading}</strong>
    <h1 style="font:normal 29px/1.15 Georgia,serif;margin:14px 0 8px">${title}</h1>
    <p style="margin:0;font-size:14px">${escape(when)}<br>${actor}</p>
    <ul style="padding:16px 16px 16px 32px;background:#f4ebdf;border-radius:10px">${changes.map(line=>'<li>'+escape(line)+'</li>').join('')}</ul>
    <p>${review}</p><p style="margin-bottom:0"><strong>${warning}</strong></p></main></body></html>`;
  return {html,text};
}
