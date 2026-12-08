import {paymentCountdownMarkup,bindPaymentCountdown} from './payment-countdown.js';
import {serverNow} from './server-clock.js';
import {elioShopCard,elioPaidInvitation} from './elio-promo.js?v=elio-page-intro-20261202';
import { orderEmailMarkup, bindOrderEmail } from './order-email.js?v=order-email-layout-20261113';
import {shopFeatureMarkup} from './website-content.js?v=brand-20261001';
import {paymentProofAllowed,deliveryProofAllowed,paymentDue,deliveryStatusText} from './pos.js?v=refund-cancel-20261120';
import {renderPaymentOptions,bindPaymentOptions} from './payment-options.js?v=payment-options-1';
import {deliveryTrackingLink} from './delivery-tracking.js?v=delivery-tracking-1';
import {renderOrderItemPhoto,bindOrderItemPhotos} from './order-item-photos.js?v=order-photos-1';
import {copyOrderId} from './copy-order-id.js?v=short-order-id-1';
import {catalogProductGroups,productCategoryIds} from './catalog-ordering.js?v=multi-category-1';
import {displayPaymentStatus,fulfillmentStatus,isPaymentClosed} from './refund-status.js?v=website-editor-20261127';
import {basketDateAdvice} from './basket-dates.js?v=flavor-stock-1';
import {basketSelectionKey,updateBasketLine} from './basket-edit.js?v=approved-20261002-1';
import {mountCustomerCalendar} from './customer-calendar.js?v=booking-advice-1';
import {syncCheckoutFields,socialContactMessage} from './checkout-fields.js?v=social-contact-1';
import {visibleProductLabel} from './product-label.js';
import {api,auth,ready,configured,money,escapeHtml as esc,formatDate,toast,upload} from './client.js?v=approved-20261002-1';
import {dateInManila,addDays,availability,selectionPrice,selectionLabels,earliestLeadDate,deliveryRestriction,deliveryZone,customerBookingWindow,customerDateIssue,allowsSameDay,sameDayBasketEligible,stockRemaining,flavorRemaining,flavorStockIssue} from './shop-rules.js?v=flavor-stock-1';
import {showLoading,finishLoading} from './loading-state.js?v=loading-1';
import {closeAfterTransition} from './dialog-motion.js';
const $=s=>document.querySelector(s), app=$('#app');
const demo=new URLSearchParams(location.search).get('demo')==='1';
const storageKey=demo?'tlb-demo-checkout-v1':'tlb-checkout-v1';
let state={items:[],fulfillment_date:'',method:'pickup',buyer:{},recipient:{},address:{},instructions:'',promo_code:'',idempotency_key:crypto.randomUUID()};
try{const saved=JSON.parse(localStorage.getItem(storageKey)||'null');if(saved&&Date.now()-saved.saved_at<86400000)state={...state,...saved}}catch{}
let catalog={products:[],categories:[],settings:{},zones:[],inventory:[]},category='all',query='',session=null,quote=null,busy=false,customerCalendar=null;
let stockRead=0, lastCatalogRead=0, refreshOpenProduct=null, foregroundRefresh=null;
const lastProductReads=new Map();
let stopPaymentCountdown=null, orderView=0;
let promoRequest=0,promoPending=false,promoQuote=null,promoKey='',promoMessage='',promoTone='';
const persist=()=>{try{localStorage.setItem(storageKey,JSON.stringify({...state,saved_at:Date.now()}))}catch{}};
const labelsText=labels=>(labels||[]).map(l=>typeof l==='string'?l:`${l.quantity} × ${l.label}${l.surcharge_cents ? ` (+${money(l.surcharge_cents)} each; ${money(l.surcharge_cents*l.quantity)} per unit)` : ''}`).join(', ');
const statusLabel=s=>(s||'').replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
const safeImage=url=>{try{const u=new URL(url,location.href);return ['https:','http:'].includes(u.protocol)?esc(u.href):''}catch{return ''}};
const datetime=d=>d?new Intl.DateTimeFormat('en-PH',{timeZone:'Asia/Manila',dateStyle:'medium',timeStyle:'short'}).format(new Date(d))+' PHT':'—';
const icon='<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M5 8h14l-1 12H6L5 8Z"/><path d="M9 9V6a3 3 0 0 1 6 0v3"/></svg>';
function demoCatalog(){
  const products=[
    {id:'demo-cookie',name:'Build your cookie box',description:'A little of your classic favorite, a little something new. Mix six cookies exactly the way you like. Sample item for design review.',category_id:'cookies',price_cents:60000,min_quantity:1,lead_days:1,active:true,photos:['assets/pastries/CookieBottle/IMG_4116.jpeg'],option_groups:[{id:'flavour',label:'Choose your 6 cookies',required_count:6,choices:[{id:'classic',label:'Classic',surcharge_cents:0,active:true},{id:'matcha',label:'Matcha',surcharge_cents:3000,active:true}]}]},
    {id:'demo-brownie',name:'Chocolate walnut brownies',description:'Rich chocolate, a delicate crust, and a generous scatter of walnuts. A box made for sharing. Sample item for design review.',category_id:'bakes',price_cents:48000,min_quantity:1,lead_days:1,active:true,photos:['assets/pastries/AssortedPastries/Dark Chocolate Walnut Brownies.webp'],option_groups:[]},
    {id:'demo-choux',name:'Choux, a little celebration',description:'Light pastry shells with a crisp topping and a soft cream center. Choose a flavor for your box. Sample item for design review.',category_id:'bakes',price_cents:54000,min_quantity:1,lead_days:2,active:true,photos:['assets/pastries/AssortedPastries/Box of 6 Choux au Craquelin.webp'],option_groups:[{id:'flavour',label:'Box flavor',required_count:1,choices:[{id:'vanilla',label:'Vanilla',surcharge_cents:0,active:true},{id:'ube',label:'Ube',surcharge_cents:4000,active:true}]}]},
    {id:'demo-cake',name:'A classic basque cheesecake',description:'A beautifully caramelized top, a creamy center, and plenty of reasons to gather around the table. Sample item for design review.',category_id:'cakes',price_cents:95000,min_quantity:1,lead_days:2,active:true,photos:['assets/pastries/basque/Vanilla.webp','assets/pastries/basque/Matcha.webp'],option_groups:[]},
  ];
  const inventory=products.flatMap(p=>Array.from({length:90},(_,n)=>({product_id:p.id,date:addDays(dateInManila(),n+1),capacity:10,remaining:10,available:true})));
  return {products,categories:[{id:'cookies',name:'Cookies'},{id:'bakes',name:'Little bakes'},{id:'cakes',name:'Cakes'}],inventory,zones:[{id:'demo-zone',name:'Sample delivery zone',localities:['Sample City / Sample Barangay'],fee_cents:15000,active:true}],settings:{paused:false,shop_name:'TLB Kitchen',production_weekdays:[0,1,2,3,4,5,6],nonproduction_dates:[],fulfillment_weekdays:[0,1,2,3,4,5,6],blocked_dates:[],delivery_window:'9:00 AM – 6:00 PM',pickup_address:'Sample pickup location — set your actual address in admin',pickup_hours:'Sample hours — configurable in admin',pickup_instructions:'Your actual pickup instructions will appear here.',payment_instructions:'Your configured payment methods and account details will appear here after a real order is submitted. This preview does not accept orders or payments.'}};
}
function lineProduct(line){return catalog.products.find(p=>p.id===line.product_id)}
function linePrice(line){try{return selectionPrice(lineProduct(line),line.selections||{})}catch{return Number(line.unit_price_cents||0)}}
function subtotal(){return state.items.reduce((sum,line)=>sum+linePrice(line)*line.quantity,0)}
function amountLines(q){const s=q||{subtotal_cents:subtotal(),discount_cents:0,delivery_cents:zoneFee(),total_cents:subtotal()+zoneFee()};return `<div class="totals"><div><span>Products</span><span>${money(s.subtotal_cents)}</span></div>${s.discount_cents?`<div><span>Promo discount</span><span>−${money(s.discount_cents)}</span></div>`:''}<div><span>${state.method==='pickup'?'Pickup':'Delivery'}</span><span>${state.method==='pickup'?'Free':state.address.locality?money(s.delivery_cents):'Choose area'}</span></div><div class="grand-total"><span>Total</span><span>${money(s.total_cents)}</span></div></div>`}
function selectedZone(){return deliveryZone(catalog.zones,state.address.locality,state.method)}
function zoneFee(){return Number(selectedZone()?.fee_cents||0)}
function zoneDescription(description){return typeof description==='string'&&description.trim()?`<div class="help-card delivery-zone-note"><strong>Delivery area information</strong><div class="delivery-zone-text">${esc(description)}</div></div>`:''}
function updateZoneDescription(){const el=$('#delivery-zone-description');if(el)el.innerHTML=zoneDescription(selectedZone()?.description)}
function sameDayEligible(){return sameDayBasketEligible(state.items,catalog.products,catalog.inventory,state.method)}
function updateFulfillment(){
  const reason=deliveryRestriction(state.items,catalog.products,state.fulfillment_date,catalog.settings),button=$('[data-method="delivery"]'),notice=$('#fulfillment-notice');
  if(button){button.disabled=!!reason;button.setAttribute('aria-describedby','fulfillment-notice')}
  if(notice){notice.textContent=customerDateIssue(state.fulfillment_date,catalog.settings,state.method,new Date(),sameDayEligible())||reason;notice.hidden=!notice.textContent}
}
function basketQuantity(productId, excludedIndex = null) {
  return state.items.reduce((total, line, i) => total + (line.product_id === productId && i !== excludedIndex ? Number(line.quantity) : 0), 0);
}
function stockMessage(product) {
  const remaining = stockRemaining(product);
  return remaining === 0 ? 'Out of stock.' : `Only ${remaining} in stock.`;
}
function lineFlavorStockIssue(product,line,index) {
  return flavorStockIssue(product,[...state.items.filter((_,i)=>i!==index),line],line.selections);
}
function issues() {
  return state.items.flatMap(line => {
    const product = lineProduct(line);
    if (!product) return [`${line.name || 'An item'} is no longer available. Remove it to continue.`];
    const total = basketQuantity(product.id);
    const a = availability(product, state.fulfillment_date, catalog.settings, catalog.inventory, new Date(), state.method);
    const messages = [];
    if (total > stockRemaining(product)) messages.push(`${product.name} · ${stockMessage(product)} Adjust your basket quantity.`);
    else if (!a.available) messages.push(`${product.name} · ${a.reason}`);
    else if (total < product.min_quantity) messages.push(`${product.name} · Add at least ${product.min_quantity} across your selected options.`);
    const flavorIssue = flavorStockIssue(product,state.items);
    if (flavorIssue) messages.push(`${product.name} · ${flavorIssue}`);
    else if (state.fulfillment_date && total > a.remaining) messages.push(`${product.name} · Only ${a.remaining} available on this date.`);
    try { selectionPrice(product, line.selections); } catch (error) { messages.push(`${product.name} · ${error.message}`); }
    return messages;
  });
}
function earliestFor(p){if(state.method==='delivery'&&p.pickup_only===true)return 'Pickup only';const lead=earliestLeadDate(p,catalog.settings);if(!lead)return 'No production days configured';if(lead>customerBookingWindow().maxDate)return 'Outside the current booking window';for(let date=lead;date<=customerBookingWindow().maxDate;date=addDays(date,1)){if(availability(p,date,catalog.settings,catalog.inventory,new Date(),state.method).available)return formatDate(date)}return 'No available dates in the current booking window'}
function productLabelBadge(value){const label=visibleProductLabel(value);return label?`<span class="badge product-label" style="background-color:${label.color};color:${label.textColor}">${esc(label.text)}</span>`:''}
function productCard(p,grouped=false){const titleTag=grouped?'h4':'h3';const a=availability(p,state.fulfillment_date,catalog.settings,catalog.inventory,new Date(),state.method);return `<button class="product-card" data-product="${esc(p.id)}"><div class="product-image">${p.photos?.length?`<img src="${safeImage(p.photos[0])}" alt="${esc(p.name)}" loading="lazy">`:placeholder()}${productLabelBadge(p.label)}</div><div class="product-card-body"><${titleTag}>${esc(p.name)}</${titleTag}>${allowsSameDay(p)?'<span class="badge">Same-day eligible</span> ':''}${p.pickup_only===true?'<span class="badge pickup-only-badge">Pickup only</span>':''}<p class="product-description">${esc(p.description)}</p><div class="product-meta"><span class="product-price">${p.option_groups?.some(g=>g.choices.some(c=>c.surcharge_cents))?'From ':''}${money(p.price_cents)}</span>${stockRemaining(p) === 0 ? '' : '<span class="plus-circle" aria-hidden="true">+</span>'}</div><div class="availability ${a.available?'':'unavailable'}">${esc(a.reason)}</div></div></button>`}
function placeholder(){return '<div class="empty-state" aria-label="Product photo coming soon"><div class="empty-icon">'+icon+'</div><small>Fresh from our kitchen</small></div>'}
function leaveOrderView() {
  stopPaymentCountdown?.();
  stopPaymentCountdown = null;
  return ++orderView;
}
function renderShop(){
  leaveOrderView();customerCalendar?.destroy();customerCalendar=null;$('#demo-ribbon').hidden=!demo;
  app.innerHTML=`<section class="shop-hero"><div class="hero-copy"><span class="eyebrow">TLB Kitchen · Order online</span><h1>A little sweetness,<br>made just for you.</h1><p>Your everyday favorites and treats for the moments worth celebrating. Choose your bakes. We’ll take care of the rest.</p><span class="badge">Made to order &nbsp;·&nbsp; Pickup & delivery</span></div><div class="hero-photo">${shopFeatureMarkup(catalog.shop_feature)}</div></section>
  ${!configured&&!demo?'<div class="notice"><strong>Ordering draft — backend setup pending.</strong> The shop will open once its catalogue, pickup details, payment instructions, and services are configured. <a href="shop.html?demo=1">Explore the sample menu</a> to review the design.</div>':''}
  ${catalog.settings.paused?`<div class="notice"><strong>We’re taking a short ordering pause.</strong> ${esc(catalog.settings.pause_message||'Please check back soon. Existing orders remain accessible through your secure order link or account history.')}</div>`:''}
  <div class="shop-layout"><div><section class="fulfillment-bar" aria-label="Choose fulfillment"><div class="date-field">${icon}<span id="fulfillment-date-label">When is your treat day?</span><div id="customer-date-picker"></div></div><div class="method-toggle" role="group" aria-label="Fulfillment method"><button data-method="pickup" class="${state.method==='pickup'?'selected':''}" aria-pressed="${state.method==='pickup'}">Pickup</button><button data-method="delivery" class="${state.method==='delivery'?'selected':''}" aria-pressed="${state.method==='delivery'}">Delivery</button></div></section><div id="fulfillment-notice" class="notice" role="status" hidden></div>
  <div class="section-heading"><div><span class="eyebrow">Fresh from our kitchen</span><h2 style="margin-top:5px">The menu</h2></div><span class="muted" style="font-size:11px">${demo?'Sample catalogue':catalog.products.filter(p=>p.active).length+' treats'}</span></div>
  <div class="category-row" aria-label="Product categories"><button data-category="all" class="category-chip ${category==='all'?'active':''}">All treats</button>${catalog.categories.map(c=>`<button data-category="${esc(c.id)}" class="category-chip ${category===c.id?'active':''}">${esc(c.name)}</button>`).join('')}</div>
  <label class="search-wrap" style="display:block"><span class="sr-only">Search the menu</span><input id="menu-search" placeholder="Find your favorite…" value="${esc(query)}" type="search"></label><div id="product-grid" class="product-grid"></div>
  <div class="help-card"><strong>A note on your order</strong>Everything in your basket is prepared for one date. We count full production days between ordering and fulfillment. Delivery arrives within ${esc(catalog.settings.delivery_window||'9:00 AM – 6:00 PM')}; exact arrival times are not available.</div></div><aside id="cart" class="panel cart-panel" aria-label="Your basket"></aside></div><button id="mobile-cart" class="mobile-cart" hidden></button>`;
  renderProducts();renderCart();
  customerCalendar=mountCustomerCalendar($('#customer-date-picker'),{value:state.fulfillment_date,settings:catalog.settings,method:state.method,allowSameDay:sameDayEligible(),onSelect:date=>{state.fulfillment_date=date;quote=null;persist();renderProducts();renderCart();if(configured&&!demo)loadInventory()}});
  document.querySelectorAll('[data-method]').forEach(b=>b.onclick=()=>{state.method=b.dataset.method;quote=null;persist();renderShop()});
  document.querySelectorAll('[data-category]').forEach(b=>b.onclick=()=>{category=b.dataset.category;document.querySelectorAll('[data-category]').forEach(x=>x.classList.toggle('active',x===b));renderProducts()});
  $('#menu-search').oninput=e=>{query=e.target.value;renderProducts()};
  if(location.hash==='#cart')requestAnimationFrame(()=>$('#cart')?.scrollIntoView({block:'start'}));
}
function renderProducts(){
  const products=catalog.products.filter(p=>p.active&&(category==='all'||productCategoryIds(p,catalog.categories).includes(category))&&`${p.name} ${p.description}`.toLowerCase().includes(query.toLowerCase()));
  const grid=$('#product-grid'),grouped=category==='all'&&products.length>0;
  grid.classList.toggle('product-grid',!grouped);
  grid.innerHTML=grouped?catalogProductGroups(products,catalog.categories).map((group,index)=>`<section class="shop-category" data-shop-category="${esc(group.id)}" aria-labelledby="shop-category-${index}"><h3 class="shop-category-heading" id="shop-category-${index}">${esc(group.name)}</h3><div class="product-grid">${group.items.map(p=>productCard(p,true)).join('')}</div></section>`).join(''):products.length?products.map(p=>productCard(p)).join(''):`<div class="panel empty-state" style="grid-column:1/-1"><div class="empty-icon">${icon}</div><h3>${query?'No treats found':'Something lovely is on its way'}</h3><p>${query?'Try another name or category.':'Our ordering menu is being prepared. Come back soon to see what’s baking.'}</p>${!configured&&!demo?'<a class="button-secondary" href="shop.html?demo=1">Explore sample menu</a>':''}</div>`;
  if (grouped && !query.trim()) grid.insertAdjacentHTML('afterbegin', elioShopCard());
  grid.querySelectorAll('[data-product]').forEach(b=>b.onclick=()=>openProduct(b.dataset.product));
}

function sameDayRecovery(){if(state.fulfillment_date!==dateInManila())return [];const later=state.items.filter(l=>!allowsSameDay(lineProduct(l)||{})),keep=state.items.filter(l=>allowsSameDay(lineProduct(l)||{}));return later.length&&keep.length&&!basketDateAdvice(keep,catalog.products,catalog.inventory,catalog.settings,state.fulfillment_date,state.method)?later:[];}
function basketAdviceMarkup(){const a=basketDateAdvice(state.items,catalog.products,catalog.inventory,catalog.settings,state.fulfillment_date,state.method);if(!a)return '';return `<div class="notice basket-date-advice" role="status"><strong>${a.earliest?'Choose a date for your whole basket':'No shared date is currently available'}</strong><p>${a.selected&&a.limitingNames.length?esc(a.limitingNames.join(', '))+' cannot be ordered on the selected date. ':''}${a.earliest?'Earliest date for these quantities: '+esc(formatDate(a.earliest))+'. Stock is checked again at checkout.':'Try changing the quantities, products or fulfillment method.'}</p><button type="button" class="button button-secondary" id="basket-choose-date">Choose a date</button>${sameDayRecovery().length?`<button type="button" class="button-quiet" id="basket-keep-today">Keep today · remove ${esc([...new Set(sameDayRecovery().map(l=>lineProduct(l)?.name||l.name))].join(', '))}</button>`:''}</div>`}
function renderCart(){customerCalendar?.update({value:state.fulfillment_date,settings:catalog.settings,method:state.method,allowSameDay:sameDayEligible()});updateFulfillment();const count=state.items.reduce((s,l)=>s+l.quantity,0),errors=issues();$('#cart').innerHTML=`<div class="cart-head"><h2 class="no-margin">Your basket</h2><span class="cart-count">${count}</span></div>${!count?`<div class="empty-state"><div class="empty-icon">${icon}</div><h3>A little room for something sweet</h3><p style="font-size:11px">Pick a treat from the menu<br>and make it yours.</p></div>`:state.items.map((line,i)=>`<div class="cart-line"><div><h3>${esc(lineProduct(line)?.name||line.name||'Unavailable item')}</h3>${lineProduct(line)?.pickup_only===true?'<span class="badge pickup-only-badge">Pickup only</span>':''}<div class="cart-options">${esc(lineProduct(line)?selectionLabels(lineProduct(line),line.selections).join('\n'):'Please remove this item.')}</div><div style="margin-top:9px"><div class="quantity-control"><button data-qty="${i}" data-delta="-1" aria-label="Decrease ${esc(line.name||'item')} quantity">−</button><span>${line.quantity}</span><button data-qty="${i}" data-delta="1" aria-label="Increase ${esc(line.name||'item')} quantity">+</button></div>${lineProduct(line)?.active?`<button type="button" data-edit="${i}" class="remove-line">Edit options</button>`:''}<button data-remove="${i}" class="remove-line">Remove</button></div></div><span class="line-price">${money(linePrice(line)*line.quantity)}</span></div>`).join('')}
  ${basketAdviceMarkup()}${errors.length?`<div class="notice danger" style="margin-top:16px">${[...new Set(errors)].map(esc).join('<br>')}</div>`:''}${count?amountLines():''}<button id="checkout-button" class="button block" ${!count||catalog.settings.paused||errors.length||(!configured&&!demo)?'disabled':''}>${demo?'Preview checkout':'Continue to checkout'} <span aria-hidden="true">→</span></button><p class="cart-footnote">${count&&state.fulfillment_date?`${formatDate(state.fulfillment_date)} · ${statusLabel(state.method)}`:'Select your date before checkout'}<br>Full payment · Confirmed after manual review</p>`;
  document.querySelectorAll('[data-qty]').forEach(button => {
    const index = Number(button.dataset.qty), line = state.items[index], product = lineProduct(line);
    const increasing = button.dataset.delta === '1';
    if (increasing && (!product || basketQuantity(product.id) >= stockRemaining(product) ||
      lineFlavorStockIssue(product,{...line,quantity:line.quantity+1},index))) button.disabled = true;
    button.onclick = () => changeBasketQuantity(button);
  });
  document.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>openProduct(state.items[+b.dataset.edit].product_id,+b.dataset.edit));
  document.querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>{state.items.splice(+b.dataset.remove,1);quote=null;persist();renderCart()});
  const keepToday=$('#basket-keep-today');if(keepToday)keepToday.onclick=()=>{const removed=sameDayRecovery();state.items=state.items.filter(l=>!removed.includes(l));quote=null;persist();renderCart();toast('Your basket now contains the items eligible for today.');};
  const chooseDate=$('#basket-choose-date');if(chooseDate)chooseDate.onclick=()=>$('#fulfillment-date')?.click();
  $('#checkout-button').onclick=()=>{if(!state.fulfillment_date){$('#fulfillment-date').focus();toast('Choose a fulfillment date to continue.');return}openCheckout()};
  const mobile=$('#mobile-cart');mobile.hidden=!count;mobile.innerHTML=`<span>${count} ${count===1?'treat':'treats'} · View basket</span><span>${money(subtotal())}</span>`;mobile.onclick=()=>$('#cart').scrollIntoView({behavior:'smooth',block:'start'});
}
function copyProductStock(product,from) {
  for (const key of ['stock_remaining','flavor_stock']) {
    if (Object.hasOwn(from,key)) product[key]=from[key];
    else delete product[key];
  }
}
async function refreshProductStock(product) {
  if (demo || !configured || !Object.hasOwn(product, 'stock_remaining')) return;
  const action = product.option_groups?.length && Object.hasOwn(product,'flavor_stock') ?
    'product_flavor_stock_available' : 'product_stock_available';
  const read = ++stockRead;
  const stock = await api(action, {product_id: product.id});
  const latest = catalog.products.find(p => p.id === product.id) ?? product;
  if (read > lastCatalogRead && read > (lastProductReads.get(product.id) ?? 0)) {
    const changed = latest.stock_remaining !== stock.stock_remaining ||
      (Object.hasOwn(stock,'flavor_stock') && JSON.stringify(latest.flavor_stock) !== JSON.stringify(stock.flavor_stock));
    Object.assign(latest,stock);
    lastProductReads.set(product.id,read);
    if (changed && $('#product-grid')) renderProducts();
  }
  if (latest !== product) copyProductStock(product,latest);
  refreshOpenProduct?.();
}
async function changeBasketQuantity(button) {
  const index = Number(button.dataset.qty), line = state.items[index], delta = Number(button.dataset.delta);
  if (delta > 0) {
    const product = lineProduct(line);
    if (!product) return;
    button.disabled = true;
    try {
      await refreshProductStock(product);
      if (!$('#cart') || state.items[index] !== line) return;
      if (basketQuantity(product.id) >= stockRemaining(product)) {
        renderCart();
        throw new Error(`${product.name} · ${stockMessage(product)}`);
      }
      const flavorIssue = lineFlavorStockIssue(product,{...line,quantity:line.quantity+delta},index);
      if (flavorIssue) {
        renderCart();
        throw new Error(flavorIssue);
      }
    } catch (error) {
      if (button.isConnected) button.disabled = false;
      toast(error.message, 'danger');
      return;
    }
  }
  line.quantity = Math.max(1, line.quantity + delta);
  quote = null;
  persist();
  renderCart();
}
async function loadInventory({quiet=false}={}) {
  const read = ++stockRead;
  try {
    const next = await api('catalog',{date:state.fulfillment_date});
    if (read < lastCatalogRead || !$('#product-grid')) return;
    // A newer product check can finish while this catalog request is in flight.
    const current = new Map(catalog.products.map(product=>[product.id,product]));
    for (const product of next.products ?? []) {
      if ((lastProductReads.get(product.id) ?? 0)>read && current.has(product.id)) {
        copyProductStock(product,current.get(product.id));
      }
    }
    catalog = {...catalog,...next};
    lastCatalogRead = read;
    renderProducts();
    renderCart();
    refreshOpenProduct?.();
  } catch (error) {
    if (!quiet) toast(error.message,'danger');
  }
}
function refreshVisibleShop() {
  if (document.hidden) {
    foregroundRefresh = null;
    return;
  }
  if (demo || !configured || foregroundRefresh || !$('#product-grid')) return;
  const request = loadInventory({quiet:true});
  foregroundRefresh = request;
  void request.finally(()=>{
    if (foregroundRefresh===request) foregroundRefresh = null;
  });
}
function productAvailabilityText(availability) {
  return !availability.available || state.fulfillment_date ?
    availability.reason : 'Choose your fulfillment date in the menu to check availability.';
}
function openProduct(id,editIndex=null,draft=null){
  const p=catalog.products.find(p=>p.id===id),dialog=$('#product-dialog');
  if(!p?.active){toast('This item is no longer available. Please remove it from your basket.','danger');return;}
  const a=availability(p,state.fulfillment_date,catalog.settings,catalog.inventory,new Date(),state.method);
  const editing=editIndex!==null,original=editing?state.items[editIndex]:null;
  if(editing&&original?.product_id!==id){toast('This basket item changed. Please open it again.','danger');return;}
  const initial=draft||original,selected=structuredClone(initial?.selections||Object.fromEntries((p.option_groups||[]).map(g=>[g.id,{}])));
  for(const g of p.option_groups||[])selected[g.id]||={};
  const photos=(Array.isArray(p.photos)?p.photos:[]).filter(photo=>typeof photo==='string'&&photo.trim()&&safeImage(photo));
  dialog.innerHTML=`<div class="modal-head"><span class="eyebrow">${demo?'Sample product':'Made just for you'}</span><button class="close-button" aria-label="Close product">×</button></div><div class="modal-content"><div class="product-dialog-layout"><div>${photos.length?`<button type="button" class="product-photo-toggle" data-photo-fit="cover" aria-pressed="false" aria-label="View full photo of ${esc(p.name)}" title="View full photo"><img id="detail-photo" class="product-dialog-image" src="${safeImage(photos[0])}" alt="${esc(p.name)}" draggable="false"><span class="product-photo-hint" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><path class="photo-fit-icon" d="M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5M9 9h6v6H9z"/><path class="photo-fill-icon" d="M9 4v5H4m11-5v5h5M4 15h5v5m11-5h-5v5"/></svg></span></button>${photos.length>1?`<div class="photo-thumbs" role="group" aria-label="Product photos">${photos.map((photo,i)=>`<button type="button" data-photo="${i}" aria-label="View photo ${i+1}" aria-pressed="${i===0}"><img src="${safeImage(photo)}" alt=""></button>`).join('')}</div>`:''}`:placeholder()}<div class="help-card"><strong>Freshly made, with a little notice</strong>${p.lead_days} full production day${p.lead_days===1?'':'s'} required.<br>Earliest available: ${esc(earliestFor(p))}.<br>Minimum order: ${p.min_quantity} unit${p.min_quantity===1?'':'s'}.</div></div><div><h2 id="product-title">${esc(p.name)}</h2>${allowsSameDay(p)?'<div class="notice">Same-day orders are available before our order cutoff, subject to stock and pickup or delivery availability. Every product in your basket must be eligible for same-day orders.</div>':''}${p.pickup_only===true?'<div class="notice">This product is available for pickup only. Orders containing it must be collected from the kitchen.</div>':''}<p class="muted product-description">${esc(p.description)}</p><div class="product-price" id="detail-price">${money(p.price_cents)}</div>${(p.option_groups||[]).map((g,gi)=>`<fieldset class="option-group"><legend>${esc(g.label)} <small class="muted">· Choose ${g.required_count}</small></legend>${g.choices.filter(c=>c.active!==false).map(c=>`<div class="option-choice">${g.required_count===1?`<label><input type="radio" name="group-${gi}" data-group="${esc(g.id)}" data-choice="${esc(c.id)}" value="1"> ${esc(c.label)}</label>`:`<label for="choice-${esc(g.id)}-${esc(c.id)}">${esc(c.label)}</label>`}<span class="option-choice-controls"><small>${c.surcharge_cents?'+'+money(c.surcharge_cents):money(0)}</small>${g.required_count!==1?`<span class="option-stepper"><button type="button" data-option-delta="-1" aria-label="Decrease ${esc(c.label)} quantity" disabled>&minus;</button><input id="choice-${esc(g.id)}-${esc(c.id)}" class="option-count" type="number" inputmode="numeric" min="0" max="${g.required_count}" value="0" step="1" data-group="${esc(g.id)}" data-choice="${esc(c.id)}" aria-label="${esc(c.label)} quantity"><button type="button" data-option-delta="1" aria-label="Increase ${esc(c.label)} quantity">+</button></span>`:''}</span></div>`).join('')}<div class="muted" data-group-count="${esc(g.id)}" aria-live="polite" aria-atomic="true" style="font-size:11px;margin-top:8px">0 of ${g.required_count} selected</div></fieldset>`).join('')}<div data-product-availability class="notice ${a.available?'':'danger'}" style="margin-top:20px">${esc(productAvailabilityText(a))}</div><div id="product-error" role="alert"></div></div></div></div><div class="product-dialog-bottom"><div class="product-quantity-field"><label for="product-quantity">Quantity</label><div class="product-quantity-stepper"><button type="button" data-product-quantity-delta="-1" aria-label="Decrease product quantity" disabled><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 12h14"/></svg></button><input id="product-quantity" type="number" inputmode="numeric" min="1" max="999" step="1" value="1" required><button type="button" data-product-quantity-delta="1" aria-label="Increase product quantity"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 12h14M12 5v14"/></svg></button></div></div><button type="button" id="add-to-cart" class="button" ${!a.available?'disabled':''}>Add to basket · ${money(p.price_cents)}</button></div>`;
  dialog.querySelector('.close-button').onclick=()=>closeAfterTransition(dialog);
  const photoTrigger=dialog.querySelector('.product-photo-toggle');
  function selectPhoto(index){
    dialog.querySelector('#detail-photo').src=new URL(photos[index],location.href).href;
    dialog.querySelectorAll('[data-photo]').forEach(button=>button.setAttribute('aria-pressed',String(Number(button.dataset.photo)===index)));
  }
  dialog.querySelectorAll('[data-photo]').forEach(button=>button.onclick=()=>selectPhoto(Number(button.dataset.photo)));
  if(photoTrigger)photoTrigger.onclick=()=>{
    const fullPhoto=photoTrigger.dataset.photoFit!=='contain';
    photoTrigger.dataset.photoFit=fullPhoto?'contain':'cover';
    photoTrigger.setAttribute('aria-pressed',String(fullPhoto));
    photoTrigger.title=fullPhoto?'Fill photo frame':'View full photo';
  };
  $('#product-quantity').value=String(initial?.quantity||1);
  dialog.querySelectorAll('input[data-group]').forEach(input=>{const count=Number(selected[input.dataset.group]?.[input.dataset.choice]||0);if(input.type==='radio')input.checked=count>0;else input.value=String(count);});
  const dateAction=document.createElement('button');dateAction.type='button';dateAction.className='button-quiet';dateAction.id='product-use-next-date';dateAction.hidden=true;$('#product-error').after(dateAction);
  const quantityInput = $('#product-quantity');
  const addButton = $('#add-to-cart');
  const stockNote = document.createElement('p');
  stockNote.id = 'product-stock-note';
  stockNote.setAttribute('role', 'status');
  quantityInput.setAttribute('aria-describedby', stockNote.id);
  dialog.querySelector('.product-dialog-bottom').prepend(stockNote);
  const optionStatus = [...dialog.querySelectorAll('input[data-group]')].map(input=>{
    const status = document.createElement('span');
    status.className = 'option-sold-out';
    status.textContent = 'Out of stock';
    status.hidden = true;
    input.closest('.option-choice').querySelector('label').append(status);
    return {input,status};
  });
  const stockLimit = () => Math.max(0, stockRemaining(p) - basketQuantity(id, editIndex));
  const quantityLimit = () => Math.min(999, Math.max(original?.quantity || 0, stockLimit()));
  let checkingStock = false;
  let nextDate='';
  function refresh(){
    const quantity = quantityInput.valueAsNumber, limit = quantityLimit();
    const currentAvailability = availability(p, state.fulfillment_date, catalog.settings, catalog.inventory, new Date(), state.method);
    const candidate = {product_id:p.id,name:p.name,quantity,selections:selected};
    const flavorIssue = lineFlavorStockIssue(p,candidate,editIndex);
    quantityInput.max = String(Math.max(1, limit));
    const validQuantity = quantityInput.validity.valid && quantity <= limit && !flavorIssue;
    const stock = stockRemaining(p);
    const soldOut = currentAvailability.reason === 'Out of stock' && !editing;
    quantityInput.disabled = soldOut;
    quantityInput.setAttribute('aria-invalid',String(!soldOut && !validQuantity));
    dialog.querySelector('[data-product-quantity-delta="-1"]').disabled=soldOut||!Number.isFinite(quantity)||quantity<=1;
    dialog.querySelector('[data-product-quantity-delta="1"]').disabled=soldOut||quantity>=limit||
      !!lineFlavorStockIssue(p,{...candidate,quantity:quantity+1},editIndex);
    const badge = dialog.querySelector('[data-product-availability]');
    badge.textContent = productAvailabilityText(currentAvailability);
    badge.classList.toggle('danger', !currentAvailability.available);
    const available = stockLimit();
    let stockHint = flavorIssue;
    if (Number.isFinite(stock) && stock > 0 && quantity > available && !validQuantity) {
      stockHint = !available ? 'Your basket already has all the available stock.' :
        `${stockMessage(p)} ${available < stock ? `You can add ${available} more.` : `Choose ${available} or fewer.`}`;
    }
    stockNote.textContent = stockHint;
    stockNote.hidden = !stockHint;
    let price=Number(p.price_cents);
    let optionsComplete = true;
    for(const g of p.option_groups||[]){
      const total=Object.values(selected[g.id]).reduce((sum,count)=>sum+count,0);
      optionsComplete &&= total === g.required_count;
      const remaining=Math.max(0,g.required_count-total);
      for(const c of g.choices)price+=c.surcharge_cents*Number(selected[g.id][c.id]||0);
      dialog.querySelector('[data-group-count="'+CSS.escape(g.id)+'"]').textContent=
        total+' of '+g.required_count+' selected'+(remaining===0&&g.required_count!==1?' · Reduce a quantity to choose another option.':'');
      dialog.querySelectorAll('.option-count[data-group="'+CSS.escape(g.id)+'"]').forEach(input=>{
        const count=selected[g.id][input.dataset.choice]||0;
        input.max=String(count+remaining);
        input.disabled=remaining===0&&count===0;
        const stepper=input.closest('.option-stepper');
        stepper.querySelector('[data-option-delta="1"]').disabled=remaining===0;
        stepper.querySelector('[data-option-delta="-1"]').disabled=count===0;
      });
    }
    for (const {input,status} of optionStatus) {
      const empty = flavorRemaining(p,input.dataset.group,input.dataset.choice) === 0;
      status.hidden = !empty;
      if (input.type === 'radio') input.disabled = empty;
      else if (empty) {
        input.disabled = !Number(input.value);
        input.closest('.option-stepper').querySelector('[data-option-delta="1"]').disabled = true;
      }
    }
    $('#detail-price').textContent=money(price);
    addButton.textContent = checkingStock ? 'Checking stock…' : soldOut ? 'Out of stock' :
      (editing?'Save changes':'Add to basket')+(validQuantity && optionsComplete ? ' · '+money(price*quantity):'');
    addButton.disabled = checkingStock || (!currentAvailability.available && !editing) || !validQuantity || !optionsComplete;
    const items=state.items.filter((_,i)=>i!==editIndex);
    const advice=validQuantity&&state.fulfillment_date===dateInManila()&&!allowsSameDay(p)?basketDateAdvice([...items,candidate],catalog.products,catalog.inventory,catalog.settings,state.fulfillment_date,p.pickup_only?'pickup':state.method):null;
    nextDate=advice?.earliest||'';dateAction.hidden=!nextDate;dateAction.textContent=nextDate?`${p.name} needs a later date. Use ${formatDate(nextDate)}${p.pickup_only&&state.method==='delivery'?' · Pickup':''}`:'';
  }
  function updateChoice(input){
    const group=p.option_groups.find(g=>g.id===input.dataset.group),choice=input.dataset.choice;
    if(input.type==='radio')selected[group.id]={[choice]:1};
    else{
      // Count the other flavors so typing, pasting and stepping share the same cap.
      const others=Object.entries(selected[group.id]).reduce((sum,[id,count])=>sum+(id===choice?0:count),0);
      const value=Number(input.value);
      const count=Math.min(Math.max(0,group.required_count-others),Math.max(0,Number.isFinite(value)?Math.trunc(value):0));
      selected[group.id][choice]=count;
      if(input.value!=='')input.value=String(count);
    }
    refresh();
  }
  dialog.querySelectorAll('input[data-group]').forEach(input=>{
    input.oninput=()=>updateChoice(input);
    if(input.type==='number')input.onblur=()=>{input.value=String(selected[input.dataset.group][input.dataset.choice]||0)};
  });
  dialog.querySelectorAll('[data-option-delta]').forEach(button=>button.onclick=()=>{
    const input=button.closest('.option-stepper').querySelector('input');
    input.value=String((selected[input.dataset.group][input.dataset.choice]||0)+Number(button.dataset.optionDelta));
    updateChoice(input);
  });
  $('#product-quantity').oninput=refresh;
  dialog.querySelectorAll('[data-product-quantity-delta]').forEach(button=>button.onclick=()=>{
    const input=$('#product-quantity'),value=input.valueAsNumber;
    const next = (Number.isFinite(value) ? Math.trunc(value) : 0) + Number(button.dataset.productQuantityDelta);
    input.value = String(Math.min(Math.max(1, quantityLimit()), Math.max(1, next)));
    refresh();
  });
  refresh();
  dateAction.onclick=()=>{if(!nextDate)return;state.fulfillment_date=nextDate;if(p.pickup_only)state.method='pickup';quote=null;persist();renderShop();openProduct(id,editIndex,{quantity:Number($('#product-quantity').value),selections:selected});loadInventory();};
  addButton.onclick=async()=>{
    if (!dialog.open || dialog.inert || checkingStock) return;
    try {
      const price=selectionPrice(p,selected),quantity=Number($('#product-quantity').value);
      const selections = structuredClone(selected);
      checkingStock = true;
      refresh();
      if (!original || quantity > original.quantity || basketSelectionKey(selections) !== basketSelectionKey(original.selections)) {
        await refreshProductStock(p);
        if (!addButton.isConnected || !dialog.open || dialog.inert) return;
        if (quantity !== quantityInput.valueAsNumber || basketSelectionKey(selections) !== basketSelectionKey(selected)) return;
        if (quantity > stockLimit() || lineFlavorStockIssue(p,{product_id:id,quantity,selections},editIndex)) {
          renderCart();
          return;
        }
      }
      if(editing&&state.items[editIndex]!==original)throw Error('This basket item changed. Close this window and try again.');
      state.items=updateBasketLine(state.items,{product_id:p.id,name:p.name,quantity,selections,unit_price_cents:price},editIndex);
      quote=null;
      persist();
      renderCart();
      await closeAfterTransition(dialog);
      if (editing) {
        const key = basketSelectionKey(selections);
        const savedIndex = state.items.findIndex(line => line.product_id === id && basketSelectionKey(line.selections) === key);
        $('#cart [data-edit="'+savedIndex+'"]')?.focus({preventScroll:true});
      }
      toast(editing?'Your basket item was updated.':'Added to your basket.');
    } catch(e) {
      if (!addButton.isConnected || !dialog.open) return;
      $('#product-error').className='notice danger';
      $('#product-error').textContent=e.message;
      $('#product-error').scrollIntoView({block:'nearest'});
    } finally {
      checkingStock = false;
      if (addButton.isConnected && dialog.open) refresh();
    }
  };
  if(!dialog.open)dialog.showModal();
  refreshOpenProduct = ()=>{
    if (!dialog.open || dialog.inert || !addButton.isConnected || !$('#product-grid')) return;
    const latest = catalog.products.find(product=>product.id===id);
    if (latest && latest!==p) copyProductStock(p,latest);
    refresh();
  };
  // Open from the current menu right away and update availability as it arrives.
  void refreshProductStock(p).catch(()=>{});
}
function inputField(label,name,value='',type='text',required=true,extra=''){return `<label class="field">${label}<input name="${name}" type="${type}" value="${esc(value||'')}" ${required?'required':''} ${extra}></label>`}
function readCheckout(form){const f=new FormData(form);state.buyer={name:String(f.get('buyer_name')||''),email:String(f.get('buyer_email')||''),phone:String(f.get('buyer_phone')||''),social_platform:String(f.get('social_platform')||'').trim(),social_username:String(f.get('social_username')||'').trim()};if(f.has('recipient_name')){state.recipient={name:String(f.get('recipient_name')||''),phone:String(f.get('recipient_phone')||'')};state.address={locality:String(f.get('locality')||''),line1:String(f.get('line1')||''),line2:String(f.get('line2')||''),postal_code:String(f.get('postal_code')||'')};}state.instructions=String(f.get('instructions')||'');state.promo_code=String(f.get('promo_code')||'').trim().toUpperCase();persist()}
function payload(){return {items:state.items.map(({product_id,quantity,selections})=>({product_id,quantity,selections})),fulfillment_date:state.fulfillment_date,method:state.method,buyer:state.buyer,recipient:state.method==='delivery'?state.recipient:null,address:state.method==='delivery'?state.address:null,instructions:state.instructions,promo_code:state.promo_code||null,idempotency_key:state.idempotency_key}}
// Promo checks preview the existing quote; final review always checks again.
function promoContextKey(){
  const p=payload();
  return JSON.stringify({code:p.promo_code,items:p.items,date:p.fulfillment_date,method:p.method,locality:p.address?.locality||'',user:session?.user?.id||'',verified:session?.user?.email_confirmed_at||''});
}
function resetPromoCheck(message=''){
  promoRequest++;promoPending=false;promoQuote=null;promoKey=promoContextKey();
  promoMessage=message||(state.promo_code?'Click Apply code to check your discount.':'');promoTone='';
}
function updatePromoUi(){
  const form=$('#checkout-form');if(!form)return;
  if(promoKey!==promoContextKey())resetPromoCheck();
  const message=$('#promo-status'),apply=$('#apply-promo'),remove=$('#remove-promo');
  message.textContent=promoMessage;message.className=promoMessage?`notice promo-status ${promoTone}`:'promo-status';message.hidden=!promoMessage;
  apply.textContent=promoPending?'Checking…':'Apply code';apply.disabled=busy||promoPending||!state.promo_code;
  apply.setAttribute('aria-busy',String(promoPending));remove.hidden=!state.promo_code;remove.disabled=busy;
  $('#review-order').disabled=busy||promoPending;
  $('#checkout-totals').innerHTML=amountLines(promoQuote);
}
async function applyPromoCode(form){
  if(busy||promoPending||form!==$('#checkout-form'))return;
  readCheckout(form);form.elements.namedItem('promo_code').value=state.promo_code;resetPromoCheck();
  if(!state.promo_code){updatePromoUi();return;}
  if(demo||!configured){promoMessage='Promo codes can be checked in the live shop after setup.';promoTone='danger';updatePromoUi();return;}
  if(!session?.user){promoMessage='Sign in with a verified email address to apply a promo code. Your cart is saved.';promoTone='danger';updatePromoUi();return;}
  const request=++promoRequest,key=promoKey,requestPayload=payload();
  const isCurrent=()=>request===promoRequest&&form.isConnected&&form===$('#checkout-form')&&$('#checkout-dialog').open&&key===promoContextKey();
  promoPending=true;promoMessage='Checking your code…';updatePromoUi();
  try{
    const checked=await api('quote',requestPayload);
    if(!isCurrent())return;
    if(checked?.promo_snapshot?.code!==state.promo_code||!Number.isFinite(checked.discount_cents)||checked.discount_cents<0)throw new Error('This code could not be confirmed. Please try again.');
    promoQuote=checked;promoTone='success';
    promoMessage=checked.discount_cents>0?`${state.promo_code} applied — you saved ${money(checked.discount_cents)}.`:`${state.promo_code} is valid, but gives no discount on this basket.`;
  }catch(error){
    if(isCurrent()){promoQuote=null;promoTone='danger';promoMessage=error.message||'We could not check this code. Please try again.';}
  }finally{
    if(request===promoRequest){promoPending=false;if(form===$('#checkout-form'))updatePromoUi();}
  }
}
function openCheckout(){
  const dialog=$('#checkout-dialog'),s=catalog.settings;
  const dateIssue=customerDateIssue(state.fulfillment_date,s,state.method,new Date(),sameDayEligible());
  if(!state.fulfillment_date||dateIssue){if(dialog.open)dialog.close();toast(dateIssue||'Choose a fulfillment date to continue.','danger');$('#fulfillment-date')?.focus();return;}
  if(!state.buyer.email&&session?.user?.email)state.buyer.email=session.user.email;
  resetPromoCheck();
  dialog.innerHTML=`<div class="modal-head"><div><span class="eyebrow">${demo?'Sample checkout':'One more little step'}</span><h2 id="checkout-title">Your order details</h2></div><button class="close-button" aria-label="Close checkout">×</button></div><div class="modal-content"><form id="checkout-form"><div class="checkout-grid"><div><div class="checkout-section"><h3>1. Your details</h3><p class="muted" style="font-size:12px">${session?`Signed in as ${esc(session.user.email)}.`:'Checking out as a guest? That’s fine. <a id="checkout-signin" href="account.html?next=shop.html">Sign in</a> to use a promo code or keep your orders together.'}</p>${inputField('Buyer name','buyer_name',state.buyer.name,'text',true,'autocomplete="name" maxlength="150"')}<div class="field-row">${inputField('Email address','buyer_email',state.buyer.email,'email',true,'autocomplete="email" maxlength="254"')}${inputField('Contact number','buyer_phone',state.buyer.phone,'tel',true,'autocomplete="tel" inputmode="tel" maxlength="40"')}</div><div class="field-row social-contact-row"><label class="field">Social platform <span class="muted">(We may contact you about your order)</span><select name="social_platform" required aria-describedby="social-contact-help"><option value="">Choose a platform</option><option value="facebook" ${state.buyer.social_platform==='facebook'?'selected':''}>Facebook</option><option value="instagram" ${state.buyer.social_platform==='instagram'?'selected':''}>Instagram</option><option value="na" ${state.buyer.social_platform==='na'?'selected':''}>N/A</option></select></label>${inputField('Social username','social_username',state.buyer.social_username,'text',true,`maxlength="100" aria-describedby="social-contact-help" ${['facebook','instagram','na'].includes(state.buyer.social_platform)?'':'disabled'}`)}</div><p id="social-contact-help" class="muted" style="font-size:12px">Enter your username or profile name, or N/A if unavailable.</p></div>
  <div class="checkout-section"><h3>2. ${state.method==='pickup'?'Pickup':'Delivery'} details</h3><div class="badge" style="margin-bottom:15px">${formatDate(state.fulfillment_date)} · ${statusLabel(state.method)}</div>${state.method==='pickup'?`<div class="help-card pickup-details"><strong class="pickup-text">${esc(s.pickup_address||'Pickup address pending configuration')}</strong>${s.pickup_hours?`<div class="pickup-text">${esc(s.pickup_hours)}</div>`:''}${s.pickup_instructions?`<div class="pickup-text">${esc(s.pickup_instructions)}</div>`:''}</div>`:`<p class="muted" style="font-size:12px">Enter the recipient separately, even if you’re receiving the order yourself.</p><div class="field-row">${inputField('Recipient name','recipient_name',state.recipient.name,'text',true,'maxlength="150"')}${inputField('Recipient contact number','recipient_phone',state.recipient.phone,'tel',true,'autocomplete="tel" inputmode="tel" maxlength="40"')}</div><label class="field">Delivery area<select required name="locality"><option value="">Choose your city / barangay</option>${catalog.zones.filter(z=>z.active).flatMap(z=>z.localities.map(l=>`<option value="${esc(l)}" ${state.address.locality===l?'selected':''}>${esc(l)} · ${money(z.fee_cents)}</option>`)).join('')}</select><small>We can deliver only to the listed locations.</small></label><div id="delivery-zone-description" aria-live="polite">${zoneDescription(selectedZone()?.description)}</div>${inputField('House / building, street, and complete address','line1',state.address.line1,'text',true,'autocomplete="address-line1" maxlength="400"')}${inputField('Unit / landmark <span class="muted">Optional</span>','line2',state.address.line2,'text',false,'autocomplete="address-line2" maxlength="200"')}${inputField('Postal code <span class="muted">Optional</span>','postal_code',state.address.postal_code,'text',false,'autocomplete="postal-code" maxlength="20"')}<div class="notice">Delivery may arrive anytime within <strong>${esc(s.delivery_window||'9:00 AM – 6:00 PM')}</strong>. Our team books the courier manually, usually in the morning. Morning arrival and exact times are not guaranteed.</div>`}<label class="field">${state.method==='delivery'?'Delivery instructions':'Order note'} <span class="muted">Optional</span><textarea name="instructions" maxlength="1000">${esc(state.instructions)}</textarea></label></div><div class="checkout-section"><h3>3. Promo code</h3><div class="promo-code-controls"><label class="field">One code per order<input name="promo_code" value="${esc(state.promo_code||'')}" maxlength="50" placeholder="Enter a code" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-describedby="promo-help promo-status"></label><button type="button" id="apply-promo" class="button">Apply code</button></div><p id="promo-help" class="muted promo-help">Requires a signed-in account with verified email. Delivery is excluded from discounts and minimum spend.${session?'':' <a id="promo-signin" href="account.html?next=shop.html">Sign in to use a code</a>.'}</p><div id="promo-status" class="promo-status" role="status" aria-live="polite" aria-atomic="true" hidden></div><button type="button" id="remove-promo" class="button-quiet promo-remove" hidden>Remove code</button></div></div><aside class="checkout-aside"><h3>Made for your day</h3>${state.items.map(l=>`<div style="font-size:12px;margin:15px 0"><strong>${l.quantity} × ${esc(lineProduct(l)?.name||l.name)}</strong><div class="muted" style="font-size:10px">${esc(selectionLabels(lineProduct(l),l.selections).join(', '))}</div></div>`).join('')}<div id="checkout-totals">${amountLines()}</div><small class="muted">We’ll recheck prices and availability before you place the order.</small><div class="help-card"><strong>How payment works</strong>After submitting, pay the full amount using our provided account details and upload your receipt within 30 minutes. We’ll review it and confirm your order.</div>${demo?'<div class="notice" style="margin-top:15px">Sample checkout only. Please do not enter personal information or make a payment.</div>':''}</aside></div><div id="checkout-error" role="alert"></div><div class="dialog-actions"><button type="button" id="back-to-menu" class="button-quiet">Back to menu</button><button class="button" type="submit" id="review-order">Review order →</button></div></form></div>`;
  dialog.querySelector('.close-button').onclick=()=>dialog.close();$('#back-to-menu').onclick=()=>dialog.close();const form=$('#checkout-form');if($('#checkout-signin'))$('#checkout-signin').onclick=()=>readCheckout(form);if($('#promo-signin'))$('#promo-signin').onclick=()=>readCheckout(form);syncCheckoutFields(form);
  form.oninput=form.onchange=()=>{syncCheckoutFields(form);readCheckout(form);quote=null;updatePromoUi();updateZoneDescription()};
  $('#apply-promo').onclick=()=>applyPromoCode(form);
  form.elements.namedItem('promo_code').onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();applyPromoCode(form)}};
  $('#remove-promo').onclick=()=>{form.elements.namedItem('promo_code').value='';readCheckout(form);quote=null;resetPromoCheck('Promo code removed.');updatePromoUi();form.elements.namedItem('promo_code').focus()};
  dialog.onclose=()=>resetPromoCheck();
  updatePromoUi();
  form.onsubmit=async e=>{
    e.preventDefault();if(busy||promoPending)return;syncCheckoutFields(form);if(!form.reportValidity())return;readCheckout(form);
    const socialError=socialContactMessage(state.buyer.social_platform,state.buyer.social_username);if(socialError)return checkoutError(socialError);
    const requestPayload=payload(),snapshot=JSON.stringify(requestPayload),userId=session?.user?.id;
    const reviewButton=$('#review-order');busy=true;updatePromoUi();reviewButton.textContent='Checking your order…';
    try{
      let checked;
      if(demo){
        if(state.promo_code)throw new Error('Promo validation needs the connected backend and a verified account. Leave the sample code field empty.');
        checked={items:state.items.map(l=>({...l,name:lineProduct(l).name,unit_price_cents:linePrice(l),line_total_cents:linePrice(l)*l.quantity,selection_labels:selectionLabels(lineProduct(l),l.selections)})),subtotal_cents:subtotal(),discount_cents:0,delivery_cents:zoneFee(),total_cents:subtotal()+zoneFee(),delivery_zone_name:selectedZone()?.name||'',delivery_zone_description:selectedZone()?.description||''};
      }else checked=await api('quote',requestPayload);
      if(!form.isConnected||form!==$('#checkout-form')||!dialog.open)return;
      if(snapshot!==JSON.stringify(payload())||userId!==session?.user?.id)throw new Error('Your details changed while we checked the order. Please review again.');
      quote=checked;renderReview();
    }catch(error){
      if(form.isConnected&&form===$('#checkout-form')&&dialog.open){
        if (error.code === 'TLB02') void loadInventory();
        quote=null;resetPromoCheck();checkoutError(error.message);
      }
    }finally{
      busy=false;if(form===$('#checkout-form'))reviewButton.textContent='Review order →';updatePromoUi();
    }
  };
  if(!dialog.open)dialog.showModal();
  focusCheckoutStep(dialog);
}
function focusCheckoutStep(dialog){
  const heading=dialog.querySelector('#checkout-title');heading.tabIndex=-1;heading.focus({preventScroll:true});dialog.scrollTop=0;
}
function checkoutError(message){const el=$('#checkout-error');el.className='notice danger';el.textContent=message;el.scrollIntoView({block:'nearest'})}
function renderReview(){
  const dialog=$('#checkout-dialog');dialog.innerHTML=`<div class="modal-head"><div><span class="eyebrow">${demo?'Design preview only':'Please check everything'}</span><h2 id="checkout-title">Ready for a little sweetness?</h2></div><button class="close-button" aria-label="Close review">×</button></div><div class="modal-content"><div class="checkout-grid"><div><div class="notice">${demo?'This is a sample review. No order will be saved and no email will be sent.':'Your stock and any promo use are reserved only when you submit this order.'}</div><h3>${formatDate(state.fulfillment_date)} · ${statusLabel(state.method)}</h3><p>${esc(state.buyer.name)}<br>${esc(state.buyer.email)} · ${esc(state.buyer.phone)}</p>${state.method==='delivery'?`<p><strong>Recipient:</strong> ${esc(state.recipient.name)} · ${esc(state.recipient.phone)}<br>${esc([state.address.line1,state.address.line2,state.address.locality,state.address.postal_code].filter(Boolean).join(', '))}</p>${zoneDescription(quote.delivery_zone_description)}`:`<p class="pickup-text">${esc(catalog.settings.pickup_address||'')}</p>`}${quote.items.map(l=>`<div class="cart-line"><div><strong>${l.quantity} × ${esc(l.name)}</strong><div class="cart-options">${esc([l.description,labelsText(l.selection_labels)].filter(Boolean).join(' · '))}</div></div><strong>${money(l.line_total_cents??l.unit_price_cents*l.quantity)}</strong></div>`).join('')}${state.instructions?`<p style="margin-top:18px">Note: ${esc(state.instructions)}</p>`:''}</div><aside class="checkout-aside"><h3>Your final total</h3>${amountLines(quote)}${state.promo_code?`<p class="notice success promo-status"><strong>${esc(state.promo_code)} applied</strong><br>${quote.discount_cents>0?`You saved ${money(quote.discount_cents)}.`:'This code gives no discount on this basket.'}</p>`:''}<p class="muted" style="font-size:11px">Full initial payment is required. Upload proof within 30 minutes after submission. Payment approval confirms the order.</p></aside></div><div id="checkout-error" role="alert"></div><div class="dialog-actions"><button class="button-quiet" id="edit-checkout">Edit details</button><button class="button" id="place-order" ${demo?'disabled':''}>Place order · ${money(quote.total_cents)}</button></div>${demo?'<p class="muted" style="font-size:12px;margin-top:16px">Once the backend is configured, this step will save the order, reserve the selected date’s quantities, and display your manual payment details.</p>':''}</div>`;
  focusCheckoutStep(dialog);
  dialog.querySelector('.close-button').onclick=()=>dialog.close();$('#edit-checkout').onclick=openCheckout;
  $('#place-order').onclick=async()=>{if(busy||demo)return;busy=true;$('#place-order').disabled=true;$('#place-order').textContent='Saving your order…';try{const expected_quote=Object.fromEntries(['items','subtotal_cents','discount_cents','delivery_cents','total_cents','delivery_zone_name','delivery_zone_description'].filter(k=>Object.hasOwn(quote,k)).map(k=>[k,quote[k]]));const order=await api('create_order',{...payload(),expected_quote});state.items=[];state.promo_code='';state.idempotency_key=crypto.randomUUID();persist();dialog.close();location.hash=`order=${encodeURIComponent(order.id)}${order.access_token?'&token='+encodeURIComponent(order.access_token):''}`;await renderOrder(order);window.scrollTo(0,0)}catch(e){if(e.code==='TLB02')void loadInventory();checkoutError(e.message);$('#place-order').disabled=false;$('#place-order').textContent='Retry submission'}finally{busy=false}};
}
async function renderOrder(provided=null){
  const view=leaveOrderView();customerCalendar?.destroy();customerCalendar=null;const params=new URLSearchParams(location.hash.slice(1)),id=params.get('order'),token=params.get('token');$('#demo-ribbon').hidden=true;
  if(!id)return renderShop();
  if(!configured){app.innerHTML='<div class="panel empty-state"><h1>Order access needs backend setup</h1><p>Your order link will work once the configured shop services are connected.</p><a href="shop.html" class="button-secondary">Back to shop</a></div>';return}
  if(!provided)app.innerHTML='<div class="loading" role="status">Opening your order…</div>';
  try{const order=provided||await api('get_order',{order_id:id},token);if(view!==orderView)return;const s=catalog.settings;const refunded=Boolean(order.refund_label);const active=!isPaymentClosed(order);const tracking=active?deliveryTrackingLink(order,esc):'';const proofPaused=active&&order.uploads_paused===true;const canProof=active&&paymentProofAllowed(order,serverNow());const deliveryProof=deliveryProofAllowed(order);const due=paymentDue(order);
    const deadline=canProof&&!deliveryProof&&order.payment_deadline?new Date(order.payment_deadline).getTime():NaN;
    app.innerHTML=`<a href="shop.html" class="muted" style="font-size:12px">← Back to the menu</a><div class="order-title" style="margin-top:25px"><div><span class="eyebrow">Your order with TLB Kitchen</span><div class="order-reference-row"><h1 id="customer-order-reference">${esc(order.reference)}</h1><button type="button" class="button-secondary order-copy-button no-print" id="copy-order-id">Copy order ID</button></div><p class="muted" style="font-size:12px">Placed ${datetime(order.created_at)}</p><div class="order-statuses"><span class="badge ${order.payment_status==='paid'?'success':''}">${order.deferred_delivery?'Products: ':''}${statusLabel(displayPaymentStatus(order))}</span><span class="badge">${statusLabel(fulfillmentStatus(order))}</span>${refunded?'<span class="badge">Refund marked</span>':''}${order.deferred_delivery&&active?`<span class="badge">${esc(deliveryStatusText(order))}</span>`:''}</div></div><div class="no-print"><button class="button-quiet" id="refresh-order">Refresh status</button></div></div>
    ${orderEmailMarkup(order, token)}<div class="order-layout"><div><section class="panel order-section"><h2>Your treats</h2>${order.items.map(l=>`<div class="cart-line order-item-line">${renderOrderItemPhoto(l,catalog.products)}<div class="order-item-details"><h3>${l.quantity} × ${esc(l.name)}</h3><div class="cart-options">${esc([l.description,labelsText(l.selection_labels)].filter(Boolean).join(' · '))}</div><small class="muted">${money(l.unit_price_cents)} each</small></div><strong class="order-item-total">${money(l.line_total_cents??l.quantity*l.unit_price_cents)}</strong></div>`).join('')}<div class="totals"><div><span>Products</span><span>${money(order.subtotal_cents)}</span></div><div><span>Discount${order.promo_snapshot?.code?' · '+esc(order.promo_snapshot.code):''}</span><span>−${money(order.discount_cents)}</span></div><div><span>${order.method==='pickup'?'Pickup':'Delivery'}</span><span>${order.deferred_delivery&&order.delivery_payment_status==='pending'?(active?'Fee pending':'Fee not set'):money(order.delivery_cents)}</span></div><div class="grand-total"><span>Current order total</span><span>${money(order.total_cents)}</span></div>${order.paid_amount_cents!=null?`<div><span>Original approved payment</span><span>${money(order.paid_amount_cents)}</span></div>`:''}${order.delivery_paid_cents?`<div><span>Delivery payment received</span><span>${money(order.delivery_paid_cents)}</span></div>`:''}</div>${!order.deferred_delivery&&active&&order.payment_status==='paid'&&order.paid_amount_cents!==order.total_cents?'<p class="muted" style="font-size:11px">Your order was updated after payment approval. Any agreed adjustment is handled directly with our team. Payment remains Paid.</p>':''}</section><section class="panel order-section"><h2>${order.source==='popup'?'In-person sale':statusLabel(order.method)} & contact details</h2><div class="info-grid"><div><strong>Fulfillment date</strong>${formatDate(order.fulfillment_date)}</div><div><strong>Buyer</strong>${esc(order.buyer.name)}<br>${esc(order.buyer.email)}<br>${esc(order.buyer.phone)}</div>${order.source==='popup'?`<div><strong>Event</strong>${esc(order.event_name||'Pop-up')}<br>${esc(order.event_location||'')}</div>`:order.method==='delivery'?`<div><strong>Recipient</strong>${esc(order.recipient?.name)}<br>${esc(order.recipient?.phone)}</div><div><strong>Delivery address</strong>${esc([order.address?.line1,order.address?.line2,order.address?.locality,order.address?.postal_code].filter(Boolean).join(', '))}</div><div style="grid-column:1/-1"><strong>Delivery window</strong>${esc(order.delivery_window||s.delivery_window||'9:00 AM – 6:00 PM')}<br><small>Exact arrival time cannot be selected or guaranteed. The team books your courier manually.</small></div>${order.delivery_zone_description?`<div style="grid-column:1/-1">${zoneDescription(order.delivery_zone_description)}</div>`:''}`:`<div><strong>Pickup address</strong><div class="pickup-text">${esc(order.pickup_address||s.pickup_address||'Contact the kitchen for pickup details.')}</div></div><div class="pickup-details"><strong>Pickup hours & instructions</strong><div class="pickup-text">${esc(order.pickup_hours||s.pickup_hours||'')}</div><div class="pickup-text">${esc(order.pickup_instructions||s.pickup_instructions||'')}</div></div>`}${tracking?`<div style="grid-column:1/-1"><strong>Courier tracking</strong>${tracking}<small style="display:block;margin-top:8px">Follow your order on the courier’s tracking page.</small></div>`:''}${order.instructions?`<div style="grid-column:1/-1"><strong>Your instructions</strong>${esc(order.instructions)}</div>`:''}</div></section><section class="panel order-section"><h2>Order updates</h2><ul class="timeline">${(order.history||[]).filter(h=>h.action!=='staff_note').slice().reverse().map(h=>`<li>${esc(statusLabel(h.action))}${h.reason?`<br>${esc(h.reason)}`:''}<small>${datetime(h.at)}</small></li>`).join('')||'<li>Your order has been received.</li>'}</ul></section></div><aside><section class="panel order-section"><h2>${refunded?'Order cancelled':proofPaused?'Payment uploads paused':canProof?(deliveryProof?'Pay your delivery fee':'Your next step: payment'):order.fulfillment_status==='expired'&&order.payment_status==='awaiting_payment'?'Payment window expired':!active?'Order closed':order.delivery_payment_status==='under_review'?'Delivery payment is under review':order.payment_status==='under_review'?'Your payment is under review':order.payment_status==='paid'?(order.deferred_delivery?'Product payment approved':'Payment approved'):'Order payment'}</h2>${refunded?'<div class="notice">Your order has been cancelled. The kitchen has marked it for a full refund and handles the transfer manually. Contact us if you need an update on the transfer.</div>':proofPaused?`<div class="notice">Payment-proof uploads are temporarily paused for website maintenance. Your remaining upload time is protected.${order.payment_deadline&&Number.isFinite(order.payment_seconds_remaining)?` About ${Math.ceil(order.payment_seconds_remaining/60)} minutes remain when uploads resume.`:''} Please return when maintenance ends.</div>`:canProof?`${Number.isFinite(deadline)?paymentCountdownMarkup(deadline,esc(datetime(order.payment_deadline))):`<p class="muted" style="font-size:12px">${deliveryProof?'Your products are paid. Pay the exact delivery fee below and upload its receipt.':'Pay the full amount and upload your proof of payment. Your reservation stays active until our team cancels it.'}</p>`}${renderPaymentOptions({...order,total_cents:due},s)}<div class="notice">${money(due)} due in full.${order.deferred_delivery&&!deliveryProof?' This is for the products; delivery will be collected separately.':''} Your reserved quantities are held while a timely receipt is under review.</div><form id="proof-form"><label class="field">Proof of payment <span class="muted">Required</span><input name="proof" type="file" required accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"><small>JPEG, PNG, WebP or HEIC, maximum 5 MB after preparation. No PDF files.</small></label>${inputField('Payment reference <span class="muted">Optional</span>','payment_reference','','text',false,'maxlength="200"')}<div id="proof-error" role="alert"></div><button type="submit" class="button block">Submit payment proof</button></form>`:!active&&order.payment_status!=='paid'?'<div class="notice">This order is closed and cannot accept payment proof. If you already sent payment, contact our team before taking any further payment action. Your unpaid reservation has been released.</div>':order.payment_status==='under_review'?'<div class="notice success">Your proof was received. The kitchen will review it and confirm the order. Your reservation stays active while you wait.</div>':order.payment_status==='paid'?`${order.deferred_delivery&&active?`<div class="notice">${esc(deliveryStatusText(order))}${order.delivery_payment_status==='pending'?'. We’ll add the exact courier charge after booking.':` · ${money(order.delivery_cents)}`}</div>`:''}<div class="notice success">Your initial payment of ${money(order.paid_amount_cents??order.total_cents)} was approved.</div><p class="muted" style="font-size:12px">${order.fulfillment_status==='cancelled'?'This order was cancelled. Cancellation does not confirm a refund; please contact the team.':order.source==='popup'?'Thank you for visiting our pop-up. Your sale is complete.':'We’ll update this page as your order is prepared.'}</p>${elioPaidInvitation(order)}`:`<div class="notice">${!active?'This order is closed and cannot accept payment proof.':'The payment-proof deadline has passed. Refresh to see its updated status.'} If you already sent payment, contact us before taking any further payment action. Otherwise, you can place a new order when available.</div>`}${order.payment_method==='cash'?`<p>Cash received: ${money(order.cash_received_cents)}<br>Change: ${money(order.change_cents)}</p>`:''}${order.payment_reference?`<p style="font-size:11px">Payment reference: ${esc(order.payment_reference)}</p>`:''}</section><section class="help-card"><strong>Need a hand with your order?</strong>For changes, concerns, or cancellation requests, please contact our kitchen and mention <strong style="display:inline">${esc(order.reference)}</strong>.${s.contact_phone?`<p>${esc(s.contact_phone)}</p>`:''}${s.contact_email?`<p>${esc(s.contact_email)}</p>`:''}<p style="margin-top:10px"><a href="contactus.html">Contact TLB Kitchen →</a></p></section><p class="muted no-print" style="font-size:10px;margin-top:16px">Keep this private link safe. Anyone with the full link can view this order.</p></aside></div>`;
    bindOrderEmail($('#order-email-form'), {
      save: email => api('add_order_email', { order_id: id, email }, token),
      subscribe: async email => {
        const { newsletterRequest } = await import('./newsletter-client.js?v=close-icons-1');
        return newsletterRequest('subscribe', { email, source: 'website', website: '' });
      },
    });
    bindOrderItemPhotos(app);
    if(canProof)bindPaymentOptions(app,order,s);
    $('#refresh-order').onclick=()=>renderOrder();
    $('#copy-order-id').onclick=async event=>{
      const button=event.currentTarget;
      button.disabled=true;
      button.textContent='Copying…';
      const copied=await copyOrderId(order.reference);
      button.disabled=false;
      if(copied){button.textContent='Copied!';toast('Order ID copied. Paste it into your courier notes.');setTimeout(()=>{button.textContent='Copy order ID'},2000)}
      else{button.textContent='Copy order ID';const range=document.createRange();range.selectNodeContents($('#customer-order-reference'));const selection=window.getSelection();selection?.removeAllRanges();selection?.addRange(range);toast('Could not copy automatically. Select the order ID above and copy it.');}
    };
    if(canProof)bindOrderProof(order,id,token,deliveryProof,deadline);
  }catch(e){if(view!==orderView)return;app.innerHTML=`<div class="panel empty-state"><h1>We couldn’t open that order</h1><p>${esc(e.message)}</p><p>Use the complete secure link in your email, or sign in to the account used for this order.</p><a href="account.html?next=shop.html" class="button-secondary">My account</a> <a href="contactus.html" class="button-quiet">Contact the kitchen</a></div>`}
}
function bindOrderProof(order, id, token, deliveryProof, deadline) {
  const form = $('#proof-form');
  const button = form.querySelector('[type="submit"]');
  const errorBox = form.querySelector('#proof-error');
  const hasDeadline = Number.isFinite(deadline);
  let uploading = false;
  let expired = false;

  async function refreshAfterDeadline() {
    try {
      const latest = await api('get_order', {order_id:id}, token);
      if (form.isConnected) await renderOrder(latest);
    } catch {
      if (form.isConnected) {
        form.closest('section').querySelector('[data-countdown-status]').textContent =
          'The deadline has passed. Use Refresh status to check your order.';
      }
    }
  }

  if (hasDeadline) {
    const panel = form.closest('aside');
    const layout = panel.parentElement;
    layout.classList.add('payment-due-layout');
    layout.prepend(panel);
    stopPaymentCountdown = bindPaymentCountdown(panel.querySelector('[data-payment-countdown]'), deadline, () => {
      expired = true;
      button.disabled = true;
      if (!uploading) void refreshAfterDeadline();
    });
  }

  form.onsubmit = async event => {
    event.preventDefault();
    if (busy || expired) return;
    if (hasDeadline && serverNow() >= deadline) {
      button.disabled = true;
      return;
    }
    const file = form.elements.proof.files[0];
    if (!file || file.size > 5*1024*1024 || !['image/jpeg','image/png','image/webp'].includes(file.type)) {
      errorBox.className = 'notice danger';
      errorBox.textContent = 'Choose a JPEG, PNG or WebP image no larger than 5 MB.';
      return;
    }
    busy = true;
    uploading = true;
    button.disabled = true;
    button.textContent = 'Uploading your receipt…';
    try {
      await upload(file, {
        kind:'proof', order_id:id, token, payment_reference:form.elements.payment_reference.value.trim(),
        ...(deliveryProof ? {payment_stage:'delivery',delivery_fee_cents:order.delivery_cents} : {})
      });
      if (form.isConnected) {
        toast(deliveryProof ? 'Delivery proof received. Your delivery payment is under review.' : 'Proof received. Your payment is now under review.');
        await renderOrder();
      }
    } catch (error) {
      errorBox.className = 'notice danger';
      errorBox.textContent = error.message;
      button.disabled = expired || (hasDeadline && serverNow() >= deadline);
      button.textContent = 'Submit payment proof';
    } finally {
      busy = false;
      uploading = false;
      if (expired && form.isConnected) void refreshAfterDeadline();
    }
  };
}
function takeVoucherLink(){
 const params=new URLSearchParams(location.hash.slice(1));if(params.has('order')||!params.has('voucher'))return;
 const code=(params.get('voucher')||'').trim().toUpperCase();
 if(/^[A-Z0-9_-]{1,50}$/.test(code)){state.promo_code=code;persist();toast('Voucher added. Choose your items and apply it at checkout.');}
 history.replaceState(null,'',location.pathname+location.search);resetPromoCheck();quote=null;
}
async function init(){showLoading(app,'shop');takeVoucherLink();try{await ready;if(auth){const {data}=await auth.getSession();session=data.session;auth.onAuthStateChange((event,next)=>{session=next;updatePromoUi();if(event==='SIGNED_OUT'&&location.hash.includes('order=')&&!new URLSearchParams(location.hash.slice(1)).get('token'))setTimeout(()=>renderOrder(),0)})}if(demo)catalog=demoCatalog();else if(configured)catalog=await api('catalog',{date:state.fulfillment_date||null});if(new URLSearchParams(location.hash.slice(1)).has('order'))await renderOrder();else renderShop()}catch(e){app.innerHTML=`<div class="panel empty-state"><h1>The menu is taking a little longer</h1><p>${esc(e.message)}</p><button class="button" id="retry-menu">Try again</button></div>`;$('#retry-menu').onclick=init}finally{finishLoading(app)}}
window.addEventListener('hashchange',()=>{takeVoucherLink();if(location.hash.includes('order='))renderOrder();else renderShop()});
window.addEventListener('focus',refreshVisibleShop);
document.addEventListener('visibilitychange',refreshVisibleShop);
window.addEventListener('pageshow',event=>{if(event.persisted)refreshVisibleShop();});
for (const dialog of document.querySelectorAll('dialog')) {
  const isProduct = dialog.id === 'product-dialog';
  const dismiss = isProduct ? () => closeAfterTransition(dialog) : () => dialog.close();
  if (isProduct) dialog.addEventListener('cancel', event => {
    event.preventDefault();
    dismiss();
  });
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const {left,right,top,bottom} = dialog.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) dismiss();
  });
}
init();


window.addEventListener('tlb-maintenance-change',()=>{if(!busy&&new URLSearchParams(location.hash.slice(1)).has('order'))renderOrder();});
