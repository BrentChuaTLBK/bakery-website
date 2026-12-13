import {matchesOrderView,matchesUpcomingOrder,isOverdueOrder,orderNextStep,orderQuickPanel,canEditDeliveryTracking} from './order-dashboard.js?v=overdue-orders-1';
import {brandName} from './brand.js?v=brand-20261001';
import {mountMaintenance} from './maintenance-admin.js?v=approved-20261002-1';
let maintenanceController=null;
import {mountVoucherCampaigns} from './voucher-campaigns.js?v=approved-20261002-1';
let voucherController=null;
import {bindDashboardNav} from './dashboard-nav.js?v=grouped-nav-1';
import {paymentSettingsMarkup,readPaymentSettings,bindPaymentSettings} from './payment-options-manager.js?v=brand-20261001';
import {mountNewsletters,mountWelcomeOffer} from './newsletter-manager.js?v=draft-delete-20261002-1';
import { confirmDialog } from './site-dialog.js?v=brand-20261001';
import { deliveryTrackingUrlForSave, deliveryTrackingLink } from './delivery-tracking.js?v=delivery-tracking-1';
import { mountAcademy } from './academy-manager.js?v=approved-20261002-1';
import { renderNewsletterPromos } from './newsletter-promos.js?v=vouchers-1';
import { prepareProductImage, productImageAccept } from './product-image.js?v=mobile-product-photos-20261022-1';
import { api, auth, ready, configured, money, escapeHtml, manilaDate, formatDate, toast, upload, websiteVisitorStats } from './client.js?v=approved-20261002-1';
import { prepareOrderSave, normalizeOrderEditReason } from './order-edit-save.js?v=custom-confirmation-1';
import { orderOverrideReview } from './delivery-date-confirmation.js?v=per-item-stock-1';
import { confirmOrderTotalChange } from './order-edit-confirmation.js?v=custom-confirmation-1';
import { socialContactMessage } from './checkout-fields.js?v=social-contact-1';
import { displayPaymentStatus, fulfillmentStatus, matchesFulfillmentStatus, isActiveFulfillment, isPaymentClosed, needsPaymentReview } from './refund-status.js?v=website-editor-20261127';
import { renderProductPhotos, bindProductPhotoOrder } from './product-photos.js?v=photo-order-1';
import { printOrderSlips } from './order-slips.js?v=order-workflow-20261113';
import { mountOrderChecklists } from './order-checklists.js?v=refund-cancel-20261120';
import { mountLiveChecklist } from './live-checklist.js?v=checklist-items-20261127';
import { productLabelSettings, labelTextColor, MAX_LABEL_LENGTH } from './product-label.js';
import { duplicateProductDraft } from './product-duplicate.js?v=approved-20261002-1';
import { dateCalendar, bindDateCalendars, calendarDates } from './date-calendar.js?v=schedule-crossout-1';
import { accountingDatePicker, accountingDateTimePicker, bindAccountingDates } from './accounting-date-picker.js?v=production-calendar-20261015';
import { quantitySelection, quantitySaveRows, quantityStatus } from './daily-quantities.js?v=daily-quantities-1';
import { analyticsDateRange, buildAnalytics } from './analytics.js?v=refund-cancel-20261120';
import { renderAnalytics } from './analytics-view.js?v=refund-cancel-20261120';
import { bindSalesChart } from './sales-chart.js?v=sales-tooltip-1';
import { renderPickupReminder } from './pickup-reminder.js?v=pickup-reminder-1';
import { mountAccounting, mountDeliveryAccounting } from './accounting-manager.js?v=category-filter-20261019';
import { monthRange } from './accounting.js?v=accounting-1';
import { renderWebsiteVisitors, createVisitorPoller } from './website-visitors.js?v=visitors-2';
import { mountGalleryManager } from './gallery-manager.js?v=approved-20261002-1';
import { mountPartyCartPhotos } from './party-cart-photos-manager.js?v=approved-20261002-1';
import { orderedCatalogProducts, productCategoryIds } from './catalog-ordering.js?v=multi-category-1';
import { mountCatalogOrder } from './catalog-order.js?v=brand-20261001';
import { eventPage } from './event-page.js?v=dessert-bar-1';
import { mountPartyPackageManager } from './party-package-manager.js?v=brand-20261001';

import { mountOrderPhotos, orderPhotosMarkup } from './order-photos.js?v=order-workflow-20261113';
import {mountCalendar} from './calendar-manager.js?v=unpaid-calendar-20261127';
import {mountProduction} from './production-manager.js?v=production-summary-20261015';
import {mountPOS} from './pos-manager.js?v=per-item-stock-1';
import {mountProductStock} from './product-stock-manager.js?v=flavor-stock-1';
import {salesSource,deliveryStatusText,posOrderUrl} from './pos.js?v=refund-cancel-20261120';

const $ = (selector, scope = document) => scope.querySelector(selector);
const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];
const esc = escapeHtml;
const clone = value => JSON.parse(JSON.stringify(value));
const uid = () => crypto.randomUUID();
const PAYMENT = ['awaiting_payment', 'under_review', 'paid', 'rejected', 'cancelled', 'expired'];
const FULFILLMENT = ['pending_confirmation', 'confirmed', 'preparing', 'ready_for_pickup', 'out_for_delivery', 'completed', 'refunded', 'cancelled', 'expired'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const state = { view: location.hash === '#dessert' ? 'dessert' : location.hash === '#packages' ? 'packages' : 'overview', role: null, connected: false, products: [], categories: [], inventory: [], promos: [], zones: [], orders: [], settings: {}, staff: [], filters: { search: '', payment: '', fulfillment: '', date: '', method: '', refund: '', upcoming: false }, inventoryDates: [manilaDate()], inventoryDrafts: {} };
state.orderView='all';state.selectedOrderId=null;
if(location.hash==='#orders')state.view='orders';
state.productFilters = { search: '', status: '', category: '' };
state.accountingFilter = monthRange(manilaDate().slice(0, 7));
if (location.hash === '#pos') state.view = 'pos';
if (location.hash === '#academy') state.view = 'academy';
if (location.hash === '#accounting') state.view = 'accounting';
if (location.hash === '#backups') state.view = 'backups';
state.promoFilter = '';
state.printSelection = new Set();
let activeOrder = null;
let productDraft = null;
let productCopySource = null;
let productUpload = null;
let productPhotoError = '';
let clearPhotoDrag = () => {};
let catalogOrder = null;
let editDraft = null;
let modalReturnFocus = null;
let promoStatusTimer = null;
let clearSalesChart = () => {};
let calendarController=null;
let productionController=null;
let unmountOrderChecklists;
let liveChecklist;
if (location.hash === '#checklist') state.view = 'checklist';
state.productionFilters={};
if(location.hash==='#production')state.view='production';
state.calendarFilters={};
if(/^#calendar(?:\?|$)/.test(location.hash))state.view='calendar';
state.analyticsFilter = { period: 'this_month', ...analyticsDateRange('this_month', manilaDate()) };
const visitorPoller = createVisitorPoller({
  fetchReport: websiteVisitorStats,
  onChange(traffic) {
    state.websiteTraffic = traffic;
    const panel = $('#website-visitors');
    if (panel && state.view === 'analytics') panel.innerHTML = renderWebsiteVisitors(traffic, esc);
  },
});
function syncVisitorPolling() { visitorPoller.setActive(state.connected && state.view === 'analytics' && !document.hidden); }
document.addEventListener('visibilitychange', syncVisitorPolling);
window.addEventListener('pagehide', () => visitorPoller.setActive(false));
window.addEventListener('pageshow', syncVisitorPolling);
window.addEventListener('pageshow', event => {if(event.persisted&&['calendar','production','checklist'].includes(state.view))render();});
document.addEventListener('visibilitychange', syncPromoStatuses);
window.addEventListener('pageshow', syncPromoStatuses);
window.addEventListener('pagehide', () => {clearTimeout(promoStatusTimer);calendarController?.destroy();productionController?.destroy();maintenanceController?.destroy();});
window.addEventListener('pagehide', () => liveChecklist?.destroy());
const modal = $('#admin-dialog');
window.addEventListener('beforeunload', event => {
  if (productUpload || catalogOrder?.dirty || catalogOrder?.busy || ['#pos-manager','#payment-options-editor','#homepage-manager','#newsletter-manager','#newsletter-offer-manager','#voucher-manager','#academy-manager', '#party-package-manager', '#party-cart-photo-manager'].some(selector => $(selector)?.dataset.dirty === 'true' || $(selector)?.dataset.busy === 'true')) { event.preventDefault(); event.returnValue = ''; }
});
bindDateCalendars($('#workspace'));
bindAccountingDates($('#workspace'));
bindAccountingDates(modal);
const label = value => String(value || '').replaceAll('_', ' ').replace(/^\w/, c => c.toUpperCase());
const badge = value => `<span class="badge ${esc(value)}${value === 'refunded' ? ' refund' : ''}">${esc(label(value))}</span>`;
const humanDate = value => value ? formatDate(value) : '—';
const dateTime = value => value ? new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) + ' PHT' : '—';
const amount = cents => (Number(cents || 0) / 100).toFixed(2);
const cents = value => Math.round(Number(value || 0) * 100);
const safeImage = value => typeof value === 'string' && (/^https?:\/\//.test(value) || /^assets\//.test(value)) ? value : '';
const list = value => String(value || '').split(/\r?\n/).map(v => v.trim()).filter(Boolean);
const owner = () => !state.connected || state.role === 'owner';
const readonly = () => state.connected && state.role !== 'owner' ? '<p class="notice">Only an owner can change this section. Your staff role can manage orders and daily quantities.</p>' : '';
const locked = () => !state.connected ? 'disabled title="Connect the backend before saving"' : '';
const ownerLocked = () => !state.connected || state.role !== 'owner' ? 'disabled' : '';
const option = (value, text, selected) => `<option value="${esc(value)}" ${String(selected) === String(value) ? 'selected' : ''}>${esc(text)}</option>`;
const options = (values, selected, first = 'All') => `${first === null ? '' : option('', first, selected)}${values.map(v => option(v, label(v), selected)).join('')}`;
const input = (name, text, value = '', type = 'text', attrs = '', hint = '') => type === 'date'
  ? accountingDatePicker(name, text, value, manilaDate(), { optional: !attrs.includes('required'), attrs })
  : type === 'datetime-local' ? accountingDateTimePicker(name, text, value, manilaDate(), { optional: !attrs.includes('required'), attrs })
  : `<label class="field">${esc(text)}<input name="${esc(name)}" type="${type}" value="${esc(value ?? '')}" ${attrs}>${hint ? `<small>${esc(hint)}</small>` : ''}</label>`;
const textarea = (name, text, value = '', hint = '', attrs = '') => `<label class="field">${esc(text)}<textarea name="${esc(name)}" ${attrs}>${esc(value ?? '')}</textarea>${hint ? `<small>${esc(hint)}</small>` : ''}</label>`;
const select = (name, text, markup, attrs = '') => `<label class="field">${esc(text)}<select name="${esc(name)}" ${attrs}>${markup}</select></label>`;
function socialFields(buyer) {
  const platform = String(buyer.social_platform || '').trim().toLowerCase();
  return `<div class="field-row">${select('social_platform', 'Social platform', option('', 'Not recorded', platform) + option('facebook', 'Facebook', platform) + option('instagram', 'Instagram', platform) + option('na', 'N/A', platform))}${input('social_username', 'Username / profile name', platform === 'na' ? 'N/A' : buyer.social_username, 'text', `maxlength="100" ${platform ? 'required' : 'disabled'} ${platform === 'na' ? 'readonly' : ''} data-social-platform="${esc(platform)}"`, 'Enter the customer’s username or profile name, or N/A if unavailable. Older orders may have no social contact recorded.')}</div>`;
}
function syncAdminSocial(form) {
  const platform = form.elements.namedItem('social_platform');
  const username = form.elements.namedItem('social_username');
  if (!platform || !username) return;
  const choice = platform.value;
  username.disabled = !choice;
  username.required = Boolean(choice);
  username.readOnly = choice === 'na';
  if (!choice) username.value = '';
  else if (choice === 'na') username.value = 'N/A';
  else if (username.dataset.socialPlatform === 'na') username.value = '';
  username.dataset.socialPlatform = choice;
}
const check = (name, text, checked = false, attrs = '') => `<label class="check-field"><input type="checkbox" name="${esc(name)}" ${checked ? 'checked' : ''} ${attrs}><span>${esc(text)}</span></label>`;
const formError = '<div class="form-error" role="alert"></div>';
const actions = (text = 'Save changes', permission = 'owner') => `<div class="dialog-actions"><button type="button" class="button button-secondary" data-action="close-dialog">Cancel</button><button type="submit" class="button" ${permission === 'owner' ? ownerLocked() : locked()}>${esc(text)}</button></div>`;
const fieldValue = (form, name) => form.elements.namedItem(name)?.value?.trim() ?? '';
const fieldChecked = (form, name) => Boolean(form.elements.namedItem(name)?.checked);
const heading = (title, subtitle, buttons = '') => `<div class="view-heading"><div><span class="eyebrow">TLB Kitchen</span><h1>${esc(title)}</h1><p>${esc(subtitle)}</p></div>${buttons ? `<div class="row-actions">${buttons}</div>` : ''}</div>`;
const empty = (title, description, action = '') => `<div class="empty-state"><div class="empty-icon" aria-hidden="true">♧</div><h3>${esc(title)}</h3><p>${esc(description)}</p>${action}</div>`;

function setupNotice() {
  if (state.connected) return '';
  return `<div class="notice"><strong>Draft dashboard · backend setup pending.</strong> You can explore the layout and forms. Saving, accounts, uploads, orders, and email delivery become available after the setup steps are completed. <a href="docs/SETUP.md" target="_blank" rel="noopener">Open setup guide</a></div>`;
}
function showDialog(title, content, { preserveScroll = false, focusSelector } = {}) {
  // Actions await the discard decision before replacing a catalog editor.
  if (productUpload || catalogOrder?.dirty || catalogOrder?.busy) return false;
  catalogOrder?.destroy(); catalogOrder = null;
  clearPhotoDrag();
  const scrollTop = preserveScroll && modal.open ? modal.scrollTop : 0;
  if (!modal.open) modalReturnFocus = document.activeElement;
  $('#dialog-title').textContent = title;
  $('#dialog-body').innerHTML = content;
  modal.classList.toggle('website-order-editor', Boolean($('[data-form="order-edit"]', modal)));
  if (!modal.open) modal.showModal();
  const renderedBody = $('#dialog-body').firstElementChild;
  modal.scrollTop = scrollTop;
  requestAnimationFrame(() => {
    if (!modal.open || $('#dialog-body').firstElementChild !== renderedBody) return;
    modal.scrollTop = scrollTop;
    const target = focusSelector ? $(focusSelector, $('#dialog-body')) : preserveScroll ? null : $('input:not([type=hidden]), select, textarea, button', $('#dialog-body'));
    // A slow render frame must not steal focus once someone starts editing.
    if (renderedBody.contains(document.activeElement) && document.activeElement !== target) return;
    target?.focus({ preventScroll: true });
    if (preserveScroll && target) target.scrollIntoView({ block: 'nearest' });
  });
  return true;
}
async function leaveCatalogEditor() {
  const editor = catalogOrder;
  if (!editor) return true;
  if (!await editor.canLeave() || catalogOrder !== editor) return false;
  editor.destroy(); catalogOrder = null;
  return true;
}
async function closeDialog() { if (productUpload || !await leaveCatalogEditor()) return; clearPhotoDrag(); modal.close(); modalReturnFocus?.focus?.({ preventScroll: true }); }
// Editor dismissal is explicit: backdrop taps and Escape must not discard work.
modal.addEventListener('cancel', event => event.preventDefault());
$('#dialog-close').addEventListener('click', closeDialog);

async function refresh() {
  if (!configured) return;
  const result = await api('admin_bootstrap');
  Object.assign(state, result, { connected: true, analyticsUpdatedAt: new Date().toISOString() });
  const recipeLink=$('[data-recipe-link]');if(recipeLink){
    recipeLink.hidden=true;
    if(state.role==='owner')recipeLink.hidden=false;
    else import('./recipe-access-check.js').then(async({checkRecipeAccess})=>{const access=await checkRecipeAccess(auth);if(!state.connected)return;recipeLink.hidden=false;recipeLink.href=access.role==='kitchen'?'recipes.html?view=kitchen':'recipes.html';}).catch(()=>{});
  }
  const welcomeIds = new Set((state.newsletter_promos || []).map(promo => promo.id));
  state.promos = state.promos.filter(promo => !welcomeIds.has(promo.id));
  state.products = orderedCatalogProducts(state.products, state.categories);
  state.categories.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0) || a.name.localeCompare(b.name));
  const reviews = state.orders.filter(needsPaymentReview).length;
  $('#review-count').textContent = reviews;
  $('#review-count').hidden = reviews === 0;
  $('#shop-status').textContent = state.settings.paused ? 'New orders paused' : 'Shop accepting orders';
  render();
}
const syncDashboardNav = bindDashboardNav();
function render() {
  liveChecklist?.destroy();
  liveChecklist = null;
  unmountOrderChecklists?.();
  unmountOrderChecklists = null;
  maintenanceController?.destroy();maintenanceController=null;
  const maintenanceLink=$('[data-view=maintenance]');if(maintenanceLink)maintenanceLink.style.display=state.connected&&state.role==='owner'?'':'none';
  if(state.view==='maintenance'&&state.role!=='owner')state.view='overview';
  const backupLink=$('[data-view=backups]');if(backupLink)backupLink.style.display=state.connected&&state.role==='owner'?'':'none';
  if(state.view==='backups'&&state.role!=='owner')state.view='overview';
  voucherController?.destroy();voucherController=null;
  const offerLink=$('[data-view=vouchers]');if(offerLink)offerLink.style.display=state.connected&&state.role==='owner'?'':'none';
  if(state.view==='vouchers'&&state.role!=='owner')state.view='overview';
  calendarController?.destroy();calendarController=null;
  productionController?.destroy();productionController=null;
  document.body.classList.toggle('production-workspace',state.view==='production');
  document.body.classList.toggle('pos-workspace',state.view==='pos');
  clearSalesChart();
  const newsletterLink=$('[data-view=newsletters]');if(newsletterLink)newsletterLink.style.display=state.connected&&state.role==='owner'?'':'none';
  if(state.view==='newsletters'&&state.role!=='owner')state.view='overview';
  const homepageLink = $('[data-view=homepage]');
  if(homepageLink) homepageLink.style.display=state.connected&&state.role==='owner'?'':'none';
  if(state.view==='homepage'&&state.role!=='owner')state.view='overview';
  const academyLink = $('[data-view=academy]');
  if(academyLink) academyLink.style.display=state.connected&&state.role==='owner'?'':'none';
  if(state.view==='academy'&&state.role!=='owner')state.view='overview';
  const accountingLink = $('[data-view="accounting"]');
  if (accountingLink) accountingLink.style.display = state.connected && state.role === 'owner' ? '' : 'none';
  if (state.view === 'accounting' && state.connected && state.role !== 'owner') state.view = 'overview';
  $$('.sidebar-link').forEach(button => { button.classList.toggle('active', button.dataset.view === state.view); button.setAttribute('aria-current', button.dataset.view === state.view ? 'page' : 'false'); });
  syncDashboardNav();
  const views = { maintenance:()=>'<div id="maintenance-manager"></div>', vouchers:()=>'<div id="voucher-manager"></div>', calendar:()=>'<div id="order-calendar-manager"></div>', homepage: () => '<div id="homepage-manager"></div>', newsletters: () => '<div id="newsletter-manager"></div>', academy: () => '<div id="academy-manager"></div>', accounting: () => '<div id="accounting-manager"></div>', overview: overviewView, analytics: analyticsView, pos: () => '<div id="pos-manager"></div>', orders: ordersView, products: productsView, inventory: inventoryView, promos: promosView, settings: settingsView, team: teamView, galleries: () => '<div id="gallery-manager"></div>', packages: () => '<div id="party-package-manager"></div><div id="party-cart-photo-manager"></div>', dessert: () => '<div id="party-package-manager"></div><div id="party-cart-photo-manager"></div>' };
  views.backups=()=>'<div id="backup-manager"></div>';
  views.production=()=>'<div id="production-manager"></div>';
  views.stock=()=>heading('Stock','Set the units available to sell across all fulfillment dates.')+'<div id="product-stock-manager"></div>';
  views.checklist = () => state.connected ? '<div id="live-checklist"></div>' : '<p class="notice">Sign in with a staff account to see the order checklist.</p>';
  $('#workspace').innerHTML = setupNotice() + views[state.view]();
  if (state.view === 'checklist' && state.connected) {
    liveChecklist = mountLiveChecklist($('#live-checklist'), {
      products: state.products,
      loadOrders: () => api('order_checklist'),
      setPrepared: (order, prepared, item) => api(item === null ? 'set_order_prepared' : 'set_order_item_prepared', {
        order_id: order.id, prepared, content_key: order.content_key, ...(item === null ? {} : { item_number: item }),
      }),
      setPrepNote: (order, note, noteVersion) => api('set_order_prep_note', { order_id: order.id, note, note_version: noteVersion }),
    });
  }
  if (state.view === 'orders' && state.connected) {
    const panel = document.createElement('details');
    panel.className = 'panel order-checklist-panel';
    $('#workspace .order-view-tabs').before(panel);
    unmountOrderChecklists = mountOrderChecklists(panel, { api, today: manilaDate(), initialDate: state.filters.date });
  }
  if(state.view==='backups'){
    const root=$('#backup-manager');root.textContent='Opening order backups…';
    Promise.all([import('./backup-manager.js?v=approved-20261002-1'),import('./client.js?v=approved-20261002-1')]).then(([view,client])=>{
      if(root.isConnected)view.mountBackups(root,{role:state.role,connected:state.connected,api:client.orderBackupApi,connection:client.orderBackupConnection,archive:client.orderBackupDownload});
    }).catch(()=>{if(root.isConnected)root.textContent='Order backups could not load. Open this tab again to retry.';});
  }
  if (state.view === 'homepage') {
    const root = $('#homepage-manager'); root.textContent = 'Opening the Website content editor…';
    Promise.all([import('./homepage-manager.js?v=approved-20261002-1'), import('./homepage-client.js?v=approved-20261002-1')]).then(([view, client]) => {
      if(root.isConnected) view.mountHomepage(root,{role:state.role,connected:state.connected,api:client.homepageApi,upload});
    }).catch(() => { if(root.isConnected) root.textContent = 'The Home page editor could not load. Open this tab again to retry.'; });
  }
  if(state.view==='maintenance')maintenanceController=mountMaintenance($('#maintenance-manager'),{owner:owner()});
  if (state.view === 'vouchers') voucherController=mountVoucherCampaigns($('#voucher-manager'),{owner:owner()});
  if (state.view === 'newsletters') mountNewsletters($('#newsletter-manager'),{settings:state.settings,products:state.products,promos:state.promos});
  if (state.view === 'settings') bindPaymentSettings($('[data-form="settings"]'),{readonly:Boolean(ownerLocked())});
  if (state.view === 'promos'&&owner()) mountWelcomeOffer($('#newsletter-offer-manager'));
  if (state.view === 'pos') { mountPOS($('#pos-manager'),{api,role:state.role,connected:state.connected,products:state.products,settings:state.settings,printOrderSlips,openOrder,orderId:state.posOrderId,onOrderSaved(o){state.orders=state.orders.filter(x=>x.id!==o.id);state.orders.unshift(o);}});state.posOrderId=null;}
  if (state.view === 'stock') mountProductStock($('#product-stock-manager'), {api, products:state.products, connected:state.connected, safeImage, esc});
  if (state.view === 'academy') {
    $('#academy-manager').insertAdjacentHTML('beforebegin','<section class="panel"><h2>TLB Academy Student Dashboard</h2><p>Manage class access, instructors, student recipes, gallery moderation, and private conversations.</p><a class="button" href="/academy/admin">Open Academy administration →</a></section>');
    mountAcademy($('#academy-manager'),{role:state.role,connected:state.connected});
  }
  if (state.view === 'accounting') mountAccounting($('#accounting-manager'), { api, role: state.role, connected: state.connected, money, escapeHtml: esc, today: manilaDate(), filters: state.accountingFilter, openOrder });
  if(state.view==='calendar')calendarController=mountCalendar($('#order-calendar-manager'),{api,calendarConnection:async(...args)=>(await import('./client.js?v=approved-20261002-1')).calendarConnection(...args),role:state.role,connected:state.connected,openOrder,toast,esc,filters:state.calendarFilters});
  if(state.view==='production')productionController=mountProduction($('#production-manager'),{api,role:state.role,connected:state.connected,toast,esc,filters:state.productionFilters,calendarBound:true});
  clearSalesChart = bindSalesChart($('#workspace'));
  if (state.view === 'galleries') mountGalleryManager($('#gallery-manager'), { role: state.role, connected: state.connected, api: async (...args) => (await import('./client.js?v=approved-20261002-1')).galleryApi(...args), upload });
  if (['packages', 'dessert'].includes(state.view)) {
    const page = state.view === 'dessert' ? 'dessert' : 'party', service = eventPage(page);
    const invoke = name => async (...args) => (await import('./client.js?v=approved-20261002-1'))[name](...args);
    mountPartyPackageManager($('#party-package-manager'), { role: state.role, connected: state.connected, page, api: invoke(service.packagesClient), cartApi: invoke(service.itemsClient) });
    mountPartyCartPhotos($('#party-cart-photo-manager'), { role: state.role, connected: state.connected, page, api: invoke(service.photosClient), upload });
  }
  syncOrderPrintSelection();
  syncVisitorPolling();
  syncPromoStatuses();
}
function analyticsView() {
  return heading('Analytics', 'Your orders, sales and most-loved products.', `<button class="button button-secondary" data-action="refresh" ${locked()}>Refresh analytics</button>`) + renderAnalytics(state, { today: manilaDate(), money, escapeHtml: esc, formatDate });
}
function overviewView() {
  const today = manilaDate();
  const todayOrders = state.orders.filter(o => o.fulfillment_date === today && isActiveFulfillment(o));
  const reviews = state.orders.filter(needsPaymentReview);
  const upcoming = state.orders.filter(matchesUpcomingOrder).sort((a, b) => a.fulfillment_date.localeCompare(b.fulfillment_date));
  const activeProducts = state.products.filter(p => p.active).length;
  return heading('A little overview', `Your kitchen, at a glance. ${humanDate(today)} · Manila`, `<button class="button button-secondary" data-view="calendar">Order calendar</button><button class="button button-secondary" data-action="refresh" ${locked()}>Refresh</button><a class="button" href="shop.html">Open shop ↗</a>`) +
    `<div class="metric-grid">${[
      ['Today’s orders', todayOrders.length, 'Pickup and delivery, active orders'],
      ['Payments to review', reviews.length, 'Proof received · quantities held'],
      ['Upcoming orders', upcoming.length, 'Includes overdue orders'],
      ['Active products', activeProducts, 'Availability set by product and date']
    ].map(([title,value,note],index)=>`${index<2?`<button type="button" class="panel metric-card" data-action="order-view" data-order-view="${index===0?'today':'review'}">`:'<div class="panel metric-card">'}<div class="metric-label">${title}<span aria-hidden="true">↗</span></div><div class="metric-value">${value}</div><div class="metric-note">${note}</div>${index<2?'</button>':'</div>'}`).join('')}</div>
    <section class="panel"><div class="section-heading"><h2>Coming out of the kitchen</h2><button class="button button-quiet" data-action="upcoming">View all →</button></div>${upcoming.length ? orderTable(upcoming.slice(0, 7), true) : empty('Your next bake starts here', 'Scheduled orders will appear here as customers check out. Set up your products and daily quantities to get started.')}</section>
    ${state.settings.paused ? '<p class="notice" style="margin-top:22px">New orders are paused. Existing order links and valid payment-proof uploads remain available.</p>' : ''}
    ${state.connected ? emailStatusCard() : ''}`;
}
function staffSignInUrl(){return 'account.html?next='+encodeURIComponent('manage.html'+(['pos','production','checklist'].includes(state.view)?'#'+state.view:''))}
function emailStatusCard() {
  const rows = Array.isArray(state.email_status) ? state.email_status : [];
  const counts = rows.reduce((result, row) => { result[row.status] = (result[row.status] || 0) + 1; return result; }, {});
  const alerts = rows.filter(row => row.last_error && row.status !== 'sent');
  const problems = alerts.filter(row => !row.alert_acknowledged);
  const acknowledged = alerts.filter(row => row.alert_acknowledged);
  const description = row => `<strong>${esc(label(row.event_type))}</strong> · ${esc(row.order_id ? state.orders.find(o => o.id === row.order_id)?.reference || 'Order notification' : row.event_type==='operational_alert'?'Operational notification':'Newsletter notification')}<br>${esc(row.last_error)}`;
  const incidents=(state.operation_incidents||[]).filter(i=>!i.resolved_at);
  const operations=incidents.map(i=>`<div class="notice danger" role="status"><strong>${i.channel==='calendar'?'Calendar updates':'Email delivery'} need attention</strong><p>${i.affected} affected job(s) or an overdue calendar connection. Delayed since ${esc(new Date(i.opened_at).toLocaleString('en-PH',{timeZone:'Asia/Manila'}))} PHT.</p>${i.channel==='calendar'?'<button class="button button-secondary" data-view="calendar">View calendar sync</button>':`<p>Review the email jobs below, newsletter delivery and the provider logs. Pending messages have not been confirmed delivered.</p>${owner()?'<button class="button button-secondary" data-view="newsletters">View newsletters</button>':''}`}</div>`).join('');
  return `<section id="email-delivery" class="panel" style="margin-top:22px"><div class="section-heading"><h2 tabindex="-1">Email delivery</h2><a class="button button-quiet" href="docs/SETUP.md" target="_blank" rel="noopener">Email setup →</a></div>${operations}${rows.length ? `<p class="muted">Latest ${rows.length} notifications: ${Object.entries(counts).map(([status, count]) => `${count} ${label(status).toLowerCase()}`).map(esc).join(' · ')}</p>` : '<p class="muted">No notifications queued yet. Email sending requires the configured email service and scheduler.</p>'}${problems.slice(0,4).map(row => `<div class="notice danger email-delivery-alert"><p>${description(row)}</p><button type="button" class="button button-secondary" data-action="acknowledge-email-alert" data-id="${esc(row.id)}">Acknowledge &amp; dismiss</button></div>`).join('')}${problems.length>4?`<p class="help-text">${problems.length-4} more alerts will appear as you dismiss these.</p>`:''}${acknowledged.length?`<details class="email-delivery-acknowledged"><summary>Acknowledged alerts (${acknowledged.length})</summary>${acknowledged.map(row=>`<p class="notice">${description(row)}</p>`).join('')}</details>`:''}<p class="help-text">Acknowledging an alert clears it from this list. Email records and scheduled retries are kept; a new failure appears again.</p><p class="help-text no-margin">Queued or pending messages have not been confirmed delivered. A sent status means the email provider accepted the message; check the recipient inbox during acceptance testing.</p></section>`;
}
function filteredOrders() {
  const f = state.filters;
  const query = f.search.toLowerCase(), today = manilaDate();
  return state.orders.filter(o => matchesOrderView(o,state.orderView,today) && (!query || `${o.reference} ${o.buyer?.name || ''} ${o.buyer?.email || ''} ${o.buyer?.phone || ''}`.toLowerCase().includes(query)) && (!f.payment || (f.payment === 'under_review' ? needsPaymentReview(o) : displayPaymentStatus(o) === f.payment)) && matchesFulfillmentStatus(o, f.fulfillment) && (!f.date || o.fulfillment_date === f.date) && (!f.method || o.method === f.method) && (!f.refund || Boolean(o.refund_label) === (f.refund === 'yes')) && (!f.upcoming || matchesUpcomingOrder(o))).sort((a, b) => f.upcoming ? a.fulfillment_date.localeCompare(b.fulfillment_date) : b.created_at.localeCompare(a.created_at));
}
function orderTable(orders, compact = false) {
  const today = manilaDate();
  if (!orders.length) return empty('No orders to show', 'Orders matching your filters will appear here.');
  return `<div class="table-wrap"><table class="data-table"><thead><tr>${compact ? '' : '<th class="order-select-cell"><input type="checkbox" id="select-print-orders" aria-label="Select all shown orders for printing"></th>'}<th>Order / customer</th><th>Fulfillment</th><th>Payment</th>${compact ? '' : '<th>Next step</th>'}<th>Total</th></tr></thead><tbody>${orders.map(order => `<tr ${!compact?`data-order-row="${esc(order.id)}" class="${order.id===state.selectedOrderId?'order-selected':''}"`:''}>${compact ? '' : `<td class="order-select-cell"><input type="checkbox" data-print-order="${esc(order.id)}" aria-label="Select ${esc(order.reference)} for printing" ${state.printSelection.has(order.id) ? 'checked' : ''}></td>`}<td><button class="table-link" data-action="open-order" data-id="${esc(order.id)}">${esc(order.reference)}</button><small>${esc(order.buyer?.name || 'Client not recorded')} · ${esc(salesSource(order))}${order.refund_label ? ' · Refund label' : ''}</small></td><td>${esc(humanDate(order.fulfillment_date))}${isOverdueOrder(order,today)?'<small><strong>Overdue</strong></small>':''}<small>${esc(order.source==='popup'?'In-person sale':label(order.method))}</small></td><td>${badge(displayPaymentStatus(order))}${order.deferred_delivery?`<small>${esc(deliveryStatusText(order))}</small>`:''}</td>${compact ? '' : `<td><span class="order-next-heading">${esc(orderNextStep(order).title)}</span>${badge(fulfillmentStatus(order))}<button type="button" class="table-link order-select-action" data-action="select-order" data-id="${esc(order.id)}" aria-label="Quick actions for ${esc(order.reference)}" aria-controls="order-quick-panel" aria-expanded="${order.id===state.selectedOrderId}">Quick actions →</button></td>`}<td>${money(order.total_cents)}</td></tr>`).join('')}</tbody></table></div>`;
}
function syncOrderPrintSelection() {
  if (state.view !== 'orders') return;
  const shown = new Set(filteredOrders().map(order => order.id));
  state.printSelection.forEach(id => { if (!shown.has(id)) state.printSelection.delete(id); });
  const count = state.printSelection.size;
  const all = $('#select-print-orders');
  if (all) { all.checked = count > 0 && count === shown.size; all.indeterminate = count > 0 && count < shown.size; }
  $$('[data-print-order]').forEach(box => { box.checked = state.printSelection.has(box.dataset.printOrder); });
  const status = $('#print-selection-count');
  if (status) status.textContent = `${count} selected`;
  const button = $('[data-action="print-selected-orders"]');
  if (button) { button.disabled = !count || !state.connected; button.textContent = count ? `Print selected (${count})` : 'Print selected'; }
  const clear = $('[data-action="clear-print-selection"]');
  if (clear) clear.disabled = !count;
}
async function loadPrintOrders(ids) {
  const orders = new Array(ids.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(4, ids.length) }, async () => {
    while (next < ids.length) {
      const index = next++;
      orders[index] = await api('get_order', { order_id: ids[index] });
    }
  }));
  return orders;
}
function ordersView() {
  const f = state.filters,shown=filteredOrders();
  if(!shown.some(o=>o.id===state.selectedOrderId))state.selectedOrderId=null;
  return heading('Orders', 'From the first checkout to the final handoff.', `<button class="button button-secondary" data-action="export-orders" ${locked()}>Export CSV</button><button class="button" data-action="refresh" ${locked()}>Refresh orders</button>`) + orderViewTabs() + `<div class="orders-dashboard${state.selectedOrderId?' has-order-selection':''}"><section class="panel"><div class="filters"><label>Search<input type="search" id="order-search" data-filter="search" placeholder="Reference, name, email, or phone" value="${esc(f.search)}"></label><label>Payment<select data-filter="payment">${options(PAYMENT, f.payment, 'All payment statuses')}</select></label><label>Fulfillment<select data-filter="fulfillment">${options(FULFILLMENT, f.fulfillment, 'All fulfillment statuses')}</select></label><label>Method<select data-filter="method">${options(['pickup', 'delivery'], f.method, 'Pickup & delivery')}</select></label></div><div class="filter-secondary">${input('filter-date', 'Fulfillment date', f.date, 'date', 'data-filter="date"')}${select('filter-refund', 'Refund label', option('', 'All orders', f.refund) + option('yes', 'With Refund label', f.refund) + option('no', 'Without Refund label', f.refund), 'data-filter="refund"')}<label class="check-field no-margin"><input type="checkbox" data-filter="upcoming" ${f.upcoming ? 'checked' : ''}>Upcoming, including overdue</label><button class="button button-quiet" data-action="clear-filters">Clear filters</button></div><div class="section-heading"><h2 class="order-view-title">${orderViewTitle()}</h2><p class="muted no-margin" id="order-count">${shown.length} orders</p></div><div class="order-print-actions"><p id="print-selection-count" aria-live="polite">0 selected</p><button class="button button-secondary" data-action="print-selected-orders" disabled>Print selected</button><button class="button button-quiet" data-action="clear-print-selection" disabled>Clear selection</button></div><div id="order-table">${orderTable(shown)}</div></section><aside class="panel order-quick-panel" id="order-quick-panel" aria-label="Selected order" ${state.selectedOrderId?'':'hidden'}>${currentOrderPanel()}</aside></div>`;
}
function orderViewTitle(){return {all:'All orders',awaiting:'Awaiting payment',review:'Needs review',today:'Due today'}[state.orderView]||'All orders';}
function orderViewTabs(){const today=manilaDate();return `<div class="order-view-tabs" role="group" aria-label="Order views">${[['awaiting','Awaiting payment'],['review','Needs review'],['today','Due today'],['all','All orders']].map(([id,title])=>`<button type="button" class="button" data-action="order-view" data-order-view="${id}" aria-pressed="${state.orderView===id}">${title}<span>${state.orders.filter(o=>matchesOrderView(o,id,today)).length}</span></button>`).join('')}</div>`;}
function currentOrderPanel(){const order=state.orders.find(o=>o.id===state.selectedOrderId);return order?`<button type="button" class="order-quick-close" data-action="close-quick-order" aria-label="Close quick actions">×</button>${orderQuickPanel(order,{escapeHtml:esc,money,formatDate:humanDate,locked:!state.connected})}`:'';}
function syncOrderQuickPanel(){
 const panel=$('#order-quick-panel');panel.hidden=!state.selectedOrderId;panel.innerHTML=currentOrderPanel();
 panel.closest('.orders-dashboard').classList.toggle('has-order-selection',!!state.selectedOrderId);
 $$('#order-table [data-order-row]').forEach(row=>{const selected=row.dataset.orderRow===state.selectedOrderId;row.classList.toggle('order-selected',selected);row.querySelector('[data-action="select-order"]').setAttribute('aria-expanded',String(selected));});
}
function closeQuickOrder(){
 const trigger=$(`#order-table [data-action="select-order"][data-id="${CSS.escape(state.selectedOrderId||'')}"]`);
 state.selectedOrderId=null;syncOrderQuickPanel();trigger?.focus({preventScroll:true});
}
function updateOrderResults(){
 const orders=filteredOrders();if(!orders.some(o=>o.id===state.selectedOrderId))state.selectedOrderId=null;
 $('#order-table').innerHTML=orderTable(orders);$('#order-count').textContent=`${orders.length} orders`;
 syncOrderQuickPanel();syncOrderPrintSelection();
}
function selectQuickOrder(id){
 if(!filteredOrders().some(o=>o.id===id))return;state.selectedOrderId=id;
 syncOrderQuickPanel();
 if(innerWidth<=1250)$('#order-quick-panel').scrollIntoView({behavior:'smooth',block:'start'});
}
async function quickOrderAction(id,intent){
 if(!state.connected||!['owner','staff'].includes(state.role))return;
 // Fetch the current record before showing any existing approval/progress flow.
 activeOrder=null;await openOrder(id,{showTracking:intent==='tracking'});if(activeOrder?.id!==id)return;
 if(intent==='tracking')return;
 const next=orderNextStep(activeOrder);
 if(intent==='proof'){
  const proof=$('[data-action="view-proof"]',modal);if(proof)await onAction(proof);return;
 }
 if(next.action==='pos'){await onAction($('[data-action="pos-open-order"]',modal));return;}
 if(intent==='approve'&&next.action==='approve'){orderActionDialog('approve_payment');return;}
 if(intent==='progress'&&next.action==='progress'){
  showDialog(next.label,`<form data-form="order-progress" data-status="${esc(next.status)}">${formError}<p class="muted">${esc(activeOrder.reference)} · ${esc(activeOrder.buyer?.name||'')}</p><p>Confirm that the order is ${esc(next.status==='preparing'?'being prepared':next.status==='ready_for_pickup'?'ready for pickup':next.status==='out_for_delivery'?'with the courier for delivery':'received by the customer')}.</p><div class="dialog-actions"><button type="button" class="button button-secondary" data-action="back-order">Back</button><button type="submit" class="button">${esc(next.label)}</button></div></form>`);
 }
}
function filteredProducts() {
  const { search, status, category } = state.productFilters;
  const query = search.trim().toLowerCase();
  return state.products.filter(product =>
    (!query || product.name.toLowerCase().includes(query)) &&
    (!status || Boolean(product.active) === (status === 'active')) &&
    (!category || (category === '__uncategorized__' ? !productCategoryIds(product, state.categories).length : productCategoryIds(product, state.categories).includes(category)))
  );
}
function productFiltersActive() {
  const f = state.productFilters;
  return Boolean(f.search || f.status || f.category);
}
function productResults(products) {
  if (!state.products.length) return `<section class="panel">${empty('Room for something delicious', 'Your ordering catalog starts empty. Add your own products, photos, and prices when you’re ready.', `<button class="button" data-action="new-product" ${owner() ? '' : 'disabled'}>+ Add your first product</button>`)}</section>`;
  const canManage = state.connected && state.role === 'owner';
  return products.length ? `<div class="product-grid product-management-grid">${products.map(product => {
    const photo = safeImage(product.photos?.[0]);
    const categories = productCategoryIds(product, state.categories).map(id => state.categories.find(c => c.id === id)?.name).filter(Boolean).join(' · ') || 'Uncategorized';
    return `<article class="panel product-card" data-product-card="${esc(product.id)}"><div class="product-card-main"><div class="product-photo">${photo ? `<img src="${esc(photo)}" alt="" loading="lazy">` : '<span>No photo</span>'}</div><div class="product-card-body"><h3>${esc(product.name)}</h3><p class="product-card-category">${esc(categories)}</p><p class="product-card-price">${money(product.price_cents)}</p><div class="product-card-meta"><span>${product.lead_days} full production day${product.lead_days === 1 ? '' : 's'}</span><div class="product-card-badges">${badge(product.active ? 'active' : 'hidden')}${product.allow_same_day === true ? '<span class="badge">Same-day eligible</span>' : ''}${product.pickup_only ? '<span class="badge">Pickup only</span>' : ''}</div></div></div></div><div class="product-card-actions${canManage ? '' : ' product-card-actions--single'}"><button type="button" class="button" data-action="edit-product" data-id="${esc(product.id)}" aria-label="${owner() ? 'Edit' : 'View'} ${esc(product.name)}">${owner() ? 'Edit product' : 'View product'}</button>${canManage ? `<button type="button" class="button button-secondary" data-action="duplicate-product" data-id="${esc(product.id)}" aria-label="Duplicate ${esc(product.name)}">Duplicate</button><button type="button" class="button button-secondary product-delete-button" data-action="delete-product" data-id="${esc(product.id)}" aria-label="Delete ${esc(product.name)}">Delete</button>` : ''}</div></article>`;
  }).join('')}</div>` : `<section class="panel">${empty('No matching products', 'Try another product name, status, or category, or clear the filters.')}</section>`;
}
function updateProductResults() {
  const products = filteredProducts();
  $('#product-results').innerHTML = productResults(products);
  $('#product-count').textContent = `Showing ${products.length} of ${state.products.length} product${state.products.length === 1 ? '' : 's'}`;
  $('[data-action="clear-product-filters"]').disabled = !productFiltersActive();
}
function productsView() {
  const f = state.productFilters;
  if (f.category && f.category !== '__uncategorized__' && !state.categories.some(c => c.id === f.category)) f.category = '';
  const products = filteredProducts();
  return '<section class="product-management" aria-label="Product management">' + heading('Your menu', 'Beautiful bakes, thoughtfully described.', `<button class="button button-secondary" data-action="categories">Arrange categories</button><button class="button button-secondary" data-action="reorder-products" ${ownerLocked()}>Arrange products</button><button class="button" data-action="new-product" ${owner() ? '' : 'disabled'}>+ Add product</button>`) + readonly() +
    `<div class="product-filters" role="search" aria-label="Filter products"><label class="field product-search">Search products<input id="product-search" type="search" data-product-filter="search" placeholder="Search by product name" value="${esc(f.search)}" aria-controls="product-results" autocomplete="off"></label>${select('product-status', 'Status', option('', 'All statuses', f.status) + option('active', 'Active', f.status) + option('hidden', 'Hidden', f.status), 'data-product-filter="status" aria-controls="product-results"')}${select('product-category', 'Category', option('', 'All categories', f.category) + state.categories.map(c => option(c.id, c.name, f.category)).join('') + option('__uncategorized__', 'Uncategorized', f.category), 'data-product-filter="category" aria-controls="product-results"')}</div>` +
    `<div class="product-filter-summary"><p class="muted no-margin" id="product-count" role="status">Showing ${products.length} of ${state.products.length} product${state.products.length === 1 ? '' : 's'}</p><button type="button" class="button button-quiet" data-action="clear-product-filters" ${productFiltersActive() ? '' : 'disabled'}>Clear filters</button></div><div id="product-results">${productResults(products)}</div></section>`;
}
function inventoryView() {
  return heading('Daily quantities', 'Choose your dates, then set only the limits you need.') +
    `<form data-form="inventory">${formError}<div class="quantity-layout"><aside class="panel quantity-calendar">${dateCalendar('inventory_dates', 'Select dates', state.inventoryDates, 'Choose one or more fulfillment dates.', manilaDate(), !state.connected, { saveLabel: 'Save quantities', selectionLabel: 'Apply quantities to these dates', minDate: manilaDate() })}<p class="quantity-explainer">The same total applies separately to each selected date. Pickup and delivery share the quantity.</p></aside><section class="panel quantity-products"><div class="quantity-products-heading"><div><h2>All products</h2><p>Blank = no limit · 0 = no stock</p></div><span>${state.products.length} products</span></div><p class="quantity-help">Totals include quantities already ordered. Clearing a saved quantity removes its limit. Product availability and shop schedules still apply.</p><div id="quantity-products">${inventoryProducts()}</div><div class="quantity-save"><p id="quantity-save-summary" aria-live="polite">${inventorySaveSummary()}</p><button type="button" class="button button-secondary" data-action="reset-quantities">Reset edits</button><button type="submit" class="button" ${locked()}>Save quantities</button></div></section></div></form>`;
}
function inventorySaveSummary() {
  const count = Object.keys(state.inventoryDrafts).length, dates = state.inventoryDates.length;
  return count ? `${count} edited product${count === 1 ? '' : 's'} will apply to ${dates} selected date${dates === 1 ? '' : 's'}.` : dates ? `${dates} date${dates === 1 ? '' : 's'} selected. Saved limits are shown; mixed limits stay unchanged until edited.` : 'Select at least one date to begin.';
}
function inventoryProducts() {
  return state.products.length ? state.products.map(product => {
    const value = quantitySelection(product.id, state.inventoryDates, state.inventory, state.inventoryDrafts);
    const id = `quantity-${product.id}`, disabled = !state.connected || !state.inventoryDates.length;
    const photo = safeImage(product.photos?.[0]);
    return `<div class="quantity-product" data-quantity-product="${esc(product.id)}"><div class="quantity-photo">${photo ? `<img src="${esc(photo)}" alt="" loading="lazy">` : '<span>No photo</span>'}</div><div class="quantity-product-name"><label for="${esc(id)}">${esc(product.name)}</label>${product.active ? '' : '<span class="quantity-hidden">Hidden from menu</span>'}</div><div class="quantity-control-field"><label class="sr-only" for="${esc(id)}">${esc(product.name)} total quantity per date</label><div class="quantity-input-row"><input id="${esc(id)}" data-quantity-id="${esc(product.id)}" type="number" min="0" max="1000000" step="1" inputmode="numeric" value="${esc(value.value)}" placeholder="${value.mixed ? 'Mixed' : 'No limit'}" aria-describedby="${esc(id)}-status" ${disabled ? 'disabled' : ''}><button type="button" class="button button-quiet" data-action="unlimit-quantity" data-id="${esc(product.id)}" aria-label="Remove limit for ${esc(product.name)}" ${disabled ? 'disabled' : ''}>No limit</button></div><small id="${esc(id)}-status" data-quantity-status>${esc(quantityStatus(value, state.inventoryDates))}</small></div></div>`;
  }).join('') : empty('No products yet', 'Add products to your menu to set daily quantities.');
}
function updateInventoryProducts() {
  $('#quantity-products').innerHTML = inventoryProducts();
  $('#quantity-save-summary').textContent = inventorySaveSummary();
}
function promoStatus(promo, now = Date.now()) {
  const expires = Date.parse(promo.expires_at);
  if (Number.isFinite(expires) && expires <= now) return 'expired';
  return promo.active ? 'active' : 'inactive';
}
function syncPromoStatuses() {
  clearTimeout(promoStatusTimer);
  promoStatusTimer = null;
  if (state.view !== 'promos' || document.hidden) return;
  const results = $('#promo-results');
  if (!results) return;
  const now = Date.now();
  results.innerHTML = promoResults(now);
  const welcome = $('#newsletter-promo-results');
  if (welcome) welcome.innerHTML = renderNewsletterPromos(state.newsletter_promos || [], { money, escapeHtml: esc, dateTime, now });
  const nextExpiry = [...state.promos, ...(state.newsletter_promos || [])].reduce((next, promo) => {
    const expires = Date.parse(promo.expires_at);
    return expires > now ? Math.min(next, expires) : next;
  }, Infinity);
  if (Number.isFinite(nextExpiry)) promoStatusTimer = setTimeout(syncPromoStatuses, Math.min(nextExpiry - now, 2147483647));
}
function promoUsage(promo) {
  const counts = [promo.usage_count, promo.redeemed_count, promo.reserved_count];
  if (!counts.every(value => Number.isSafeInteger(value) && value >= 0)) return '<span class="muted">Usage unavailable</span>';
  return `<strong>${promo.usage_count} / ${promo.global_limit}</strong><small>${promo.redeemed_count} paid · ${promo.reserved_count} reserved</small>`;
}
function filteredPromos(now = Date.now()) {
  return state.promos.filter(promo => !state.promoFilter || promoStatus(promo, now) === state.promoFilter);
}
function promoResults(now = Date.now()) {
  const promos = filteredPromos(now);
  return `<p class="muted" role="status">Showing ${promos.length} of ${state.promos.length} promo codes</p><section class="panel">${promos.length ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Code</th><th>Discount</th><th>Minimum purchase</th><th>Uses / total limit</th><th>Per account</th><th>Expires · Manila</th><th>Status</th><th></th></tr></thead><tbody>${promos.map(promo => `<tr><td><strong>${esc(promo.code)}</strong></td><td>${promo.kind === 'percent' ? `${promo.value}%` : money(promo.value)}${promo.cap_cents && promo.kind === 'percent' ? `<small>Up to ${money(promo.cap_cents)}</small>` : ''}</td><td>${money(promo.min_subtotal_cents)}</td><td>${promoUsage(promo)}</td><td>${promo.per_account_limit} uses</td><td>${esc(dateTime(promo.expires_at))}</td><td>${badge(promoStatus(promo, now))}</td><td><div class="row-actions"><button class="table-link" data-action="edit-promo" data-id="${esc(promo.id)}">Edit</button><button type="button" class="table-link" data-action="delete-promo" data-id="${esc(promo.id)}" aria-label="Delete promo ${esc(promo.code)}" ${ownerLocked()}>Delete</button></div></td></tr>`).join('')}</tbody></table></div>` : empty(state.promos.length ? 'No matching promo codes' : 'A thoughtful extra, when you’re ready', state.promos.length ? 'Choose another status to see your other promo codes.' : 'Create percentage or fixed-amount discounts with minimum spend and usage limits.')}</section>`;
}
function promosView() {
  return heading('A little treat', 'Promo codes for customers with verified email accounts.', `<button class="button" data-action="new-promo" ${owner() ? '' : 'disabled'}>+ Create promo code</button>`) + readonly() +
    `<h2>Regular promo codes</h2><div class="filter-secondary">${select('promo-status-filter', 'Status', option('', 'All promo codes', state.promoFilter) + option('active', 'Active', state.promoFilter) + option('expired', 'Expired', state.promoFilter) + option('inactive', 'Inactive', state.promoFilter), 'id="promo-status-filter" aria-controls="promo-results" aria-describedby="promo-filter-help"')}<p id="promo-filter-help" class="muted">Inactive codes have not expired, but are disabled or not yet activated.</p></div><div id="promo-results">${promoResults()}</div><p class="muted">Discounts apply to products and option surcharges. Delivery fees are excluded. Paid and reserved uses both count toward the total limit. Reservations include orders awaiting payment or payment review; expired, rejected or cancelled unpaid orders release them. Paid cancellations and refunds remain counted.</p>${owner() ? '<div id="newsletter-offer-manager"></div><div id="newsletter-promo-results"></div>' : ''}`;
}
function deletePromoDialog(id) {
  const promo = state.promos.find(item => item.id === id);
  if (!promo) throw new Error('Promo code not found. Refresh the dashboard and try again.');
  showDialog('Delete promo code', `<form data-form="delete-promo" data-id="${esc(id)}">${formError}<p>Delete <strong>${esc(promo.code)}</strong>?</p><p class="muted">This removes the code from your promo list and stops new uses. Existing order discounts and usage history are kept.</p><p class="notice">This cannot be undone from the dashboard. The code name cannot be reused. To stop it temporarily, edit the code and turn off “Make this code active” instead.</p><div class="dialog-actions"><button type="button" class="button button-secondary" data-action="close-dialog">Cancel</button><button type="submit" class="button button-danger" ${ownerLocked()}>Delete promo code</button></div></form>`);
}
function weekdayFields(name, title, values) {
  return `<h3>${esc(title)}</h3><div class="weekday-options">${DAYS.map((day, i) => `<label><input name="${name}" type="checkbox" value="${i}" ${(values ?? [0, 1, 2, 3, 4, 5, 6]).includes(i) ? 'checked' : ''}>${day}</label>`).join('')}</div>`;
}
function settingsView() {
  const s = state.settings;
  return heading('Shop settings', 'The practical details behind every happy order.') + readonly() + `
    <form data-form="settings" class="settings-form">${formError}
      <div class="settings-grid">
        <section class="panel">
          <h2>Your business</h2>
          ${input('shop_name', 'Shop name', brandName(s.shop_name), 'text', 'required maxlength="120"')}
          ${input('contact_email', 'Contact email', s.contact_email, 'email', 'required')}
          ${input('contact_phone', 'Contact number', s.contact_phone, 'tel', 'required maxlength="40"')}
          ${input('site_url', 'Ordering website URL', s.site_url || '', 'url', 'placeholder="https://thelittlebakerkitchen.com"', 'Order emails link customers to this website.')}
        </section>
        <section class="panel">
          <h2>Pickup</h2>
          ${textarea('pickup_address', 'Pickup address', s.pickup_address, '', 'required')}
          ${input('pickup_hours', 'Opening hours', s.pickup_hours, 'text', 'placeholder="Enter your actual pickup hours"')}
          ${textarea('pickup_instructions', 'Pickup instructions', s.pickup_instructions)}
        </section>
        ${paymentSettingsMarkup(s,Boolean(ownerLocked()))}
        <section class="panel settings-wide">
          <h2>Delivery & reminders</h2>
          <div class="settings-columns">
            <div>
              ${input('delivery_window', 'Delivery window', s.delivery_window || '9:00 AM – 6:00 PM', 'text', 'required')}
              <p class="help-text">Customers choose a date only. Arrival may be anytime in this window; morning courier booking is not a promised morning arrival.</p>
            </div>
            <div>
              ${input('reminder_time', 'Fulfillment-day reminder time · Manila', s.reminder_time || '08:00', 'time', 'required')}
              ${check('reminders_enabled', 'Send reminders for active paid orders due that day', s.reminders_enabled)}
              <p class="help-text">Requires a configured email service and scheduler. Saved settings alone do not confirm email delivery.</p>
            </div>
          </div>
        </section>
        <section class="panel settings-wide">
          <h2>Production schedule</h2>
          <div class="settings-columns">
            <div>
              ${weekdayFields('production_weekdays', 'Production weekdays', s.production_weekdays)}
              ${input('cutoff_time', 'Optional order cutoff · Manila', s.cutoff_time || '', 'time', '', 'Before the cutoff, today counts if it is an eligible production day. At or after the cutoff, counting starts tomorrow. Leave blank to always start counting tomorrow.')}
              <p class="help-text">Product lead times use full production days, excluding the fulfillment date and any extra days off.</p>
            </div>
            ${dateCalendar('nonproduction_dates', 'Additional non-production dates', s.nonproduction_dates, 'These dates do not count toward product lead times. They do not close pickup or delivery bookings.', manilaDate(), Boolean(ownerLocked()), { mode: 'closures' })}
          </div>
        </section>
        <section class="panel settings-wide">
          <h2>Fulfillment availability</h2>
          ${weekdayFields('fulfillment_weekdays', 'Pickup & delivery weekdays', s.fulfillment_weekdays)}
          <div class="settings-columns">
            ${dateCalendar('blocked_dates', 'Dates closed to new fulfillment bookings', s.blocked_dates, 'No new pickup or delivery bookings on these dates. Existing bookings stay intact. These dates can still be production days.', manilaDate(), Boolean(ownerLocked()), { mode: 'closures' })}
            ${dateCalendar('delivery_blocked_dates', 'Dates closed to new delivery bookings', s.delivery_blocked_dates, 'Delivery is unavailable on these dates. Pickup remains available unless also closed above. Existing bookings stay intact.', manilaDate(), Boolean(ownerLocked()), { mode: 'closures' })}
          </div>
        </section>
        <section class="panel settings-wide">
          <h2>Ordering status</h2>
          ${check('paused', 'Pause new orders', s.paused !== false)}
          ${textarea('pause_message', 'Message while orders are paused', s.pause_message || '', 'Existing order access and eligible proof uploads stay available.')}
        </section>
      </div>
      <div class="dialog-actions"><button class="button" ${ownerLocked()} type="submit">Save shop settings</button></div>
    </form>
    <section class="panel settings-delivery-zones">
      <div class="section-heading"><h2>Delivery zones</h2><button class="button button-secondary" data-action="new-zone" ${owner() ? '' : 'disabled'}>+ Add zone</button></div>
      ${state.zones.length ? state.zones.map(zone => `<div class="zone-card"><div class="section-heading no-margin"><strong>${esc(zone.name)} · ${money(zone.fee_cents)}</strong><span>${badge(zone.active ? 'active' : 'inactive')} <button class="button button-quiet" data-action="edit-zone" data-id="${esc(zone.id)}">Edit</button></span></div><p>${esc(zone.localities.join(' · '))}</p>${zone.description ? `<p class="zone-description">${esc(zone.description)}</p>` : ''}</div>`).join('') : empty('Define where you deliver', 'Add specific city / barangay combinations and their fixed fees. Checkout blocks addresses outside your active covered locations.')}
    </section>`;
}
function teamView() {
  return heading('Your kitchen team', 'Give the right people access to daily operations.') + readonly() + `<section class="panel"><div class="section-heading"><h2>Team members</h2><button class="button button-secondary" data-action="load-team" ${ownerLocked()}>Refresh team</button></div>${state.staff.length ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Email</th><th>Role</th></tr></thead><tbody>${state.staff.map(person => `<tr><td>${esc(person.email)}</td><td>${badge(person.role)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Load the team after signing in as an owner. First-owner setup is completed through the protected database setup steps.</p>'}<div class="subsection"><h3>Add or change access</h3><p class="muted">The person must already have a verified customer account. Owners manage the catalog, settings, promo codes, and team. Staff manage orders and daily quantities.</p><form data-form="staff">${formError}<div class="field-row">${input('email', 'Verified account email', '', 'email', 'required')}${select('role', 'Access level', option('staff', 'Staff', 'staff') + option('owner', 'Owner', 'staff') + option('none', 'Remove team access', 'staff'))}</div><button type="submit" class="button" ${ownerLocked()}>Update access</button></form></div></section>`;
}

function openProduct(id) {
  if (productUpload) return;
  productPhotoError = '';
  productCopySource = null;
  productDraft = clone(state.products.find(p => p.id === id) || { name: '', description: '', category_id: '', category_ids: [], price_cents: 0, min_quantity: 1, lead_days: 1, active: false, pickup_only: false, allow_same_day: false, photos: [], option_groups: [], sort_order: 0 });
  renderProductDialog();
}
function duplicateProduct(id) {
  if (productUpload) return;
  productPhotoError = '';
  if (!state.connected || state.role !== 'owner') throw Error('Only the owner can duplicate products.');
  const source=state.products.find(p=>p.id===id);
  productDraft=duplicateProductDraft(source,state.products);productCopySource=source.name;
  renderProductDialog();
}
function captureProduct() {
  const form = $('[data-form="product"]');
  if (!form) return;
  Object.assign(productDraft, { name: fieldValue(form, 'name'), description: fieldValue(form, 'description'), category_ids: $$('[name="category_ids"]:checked', form).map(input => input.value), category_id: $('[name="category_ids"]:checked', form)?.value || null, price_cents: cents(fieldValue(form, 'price')), min_quantity: Number(fieldValue(form, 'min_quantity')), lead_days: Number(fieldValue(form, 'lead_days')), active: fieldChecked(form, 'active'), pickup_only: fieldChecked(form, 'pickup_only'), allow_same_day: fieldChecked(form, 'allow_same_day'), label: productLabelSettings({ enabled: fieldChecked(form, 'label_enabled'), text: fieldValue(form, 'label_text'), color: fieldValue(form, 'label_color') }) });
  productDraft.option_groups.forEach((group, gi) => { group.label = fieldValue(form, `group_label_${gi}`); group.required_count = Number(fieldValue(form, `group_count_${gi}`)); group.choices.forEach((choice, ci) => { choice.label = fieldValue(form, `choice_label_${gi}_${ci}`); choice.surcharge_cents = cents(fieldValue(form, `choice_price_${gi}_${ci}`)); choice.active = fieldChecked(form, `choice_active_${gi}_${ci}`); }); });
}
function productLabelEditor(value) {
  const saved = productLabelSettings(value);
  return `<div class="subsection product-label-editor"><h3>Product label</h3><p class="muted">An optional badge on this product’s shop photo. For example: Best seller, New, or Make it yours.</p>${check('label_enabled', 'Show product label', saved.enabled, ownerLocked())}<div class="field-row">${input('label_text', 'Label text', saved.text, 'text', `maxlength="${MAX_LABEL_LENGTH}" placeholder="e.g. Best seller"`, `Up to ${MAX_LABEL_LENGTH} characters.`)}${input('label_color', 'Label color', saved.color, 'color', '', 'Text automatically uses black or white for readability.')}</div><div class="product-label-preview"><span class="muted">Preview</span><span class="product-label" data-label-preview></span><span class="muted" data-label-empty>No label will appear on this product.</span></div></div>`;
}
function updateProductLabelPreview() {
  const form = $('[data-form="product"]');
  const enabled = fieldChecked(form, 'label_enabled');
  const text = form.elements.namedItem('label_text');
  const color = form.elements.namedItem('label_color');
  text.disabled = color.disabled = !enabled || Boolean(ownerLocked());
  text.required = enabled;
  text.setCustomValidity(enabled && !text.value.trim() ? 'Enter text for your product label, or turn the label off.' : '');
  const saved = productLabelSettings({ enabled, text: text.value, color: color.value });
  const preview = $('[data-label-preview]', form);
  preview.hidden = !enabled;
  preview.textContent = saved.text || 'Your label';
  preview.style.backgroundColor = saved.color;
  preview.style.color = labelTextColor(saved.color);
  $('[data-label-empty]', form).hidden = enabled;
}
function canReorderPhotos() {
  const form = $('[data-form="product"]');
  return Boolean(form && !ownerLocked() && !$('button[type="submit"]', form).disabled && form.dataset.busy !== 'true');
}
function bindPhotoOrder() {
  clearPhotoDrag();
  clearPhotoDrag = bindProductPhotoOrder($('#product-photo-order .photo-list'), {
    canMove: canReorderPhotos,
    onMove(from, to) {
      if (!canReorderPhotos() || from === to) return;
      const [photo] = productDraft.photos.splice(from, 1);
      productDraft.photos.splice(to, 0, photo);
      $('#product-photo-order').innerHTML = renderProductPhotos(productDraft.photos, { escapeHtml: esc, safeImage, disabled: false });
      bindPhotoOrder();
      $('#photo-order-status').textContent = `Photo moved to position ${to + 1} of ${productDraft.photos.length}.${to === 0 ? ' This is the menu cover.' : ''}`;
      $(`[data-photo-move="${to}"]`).focus({ preventScroll: true });
    },
  });
}
function renderProductDialog(view = {}) {
  const p = productDraft;
  showDialog(productCopySource ? 'Duplicate product' : p.id ? 'Edit product' : 'Add a little deliciousness', `<form data-form="product">${formError}${productCopySource?`<p class="notice">Unpublished copy of <strong>${esc(productCopySource)}</strong>. Edit the details below. Turn on “Show this product in the shop” when you are ready to publish.</p>`:''}<div class="field-row">${input('name', 'Product name', p.name, 'text', 'required maxlength="160"')}</div><fieldset class="product-categories"><legend>Categories</legend><p class="help-text">Choose every category where this product should appear. Leave all clear for Uncategorized.</p><div class="product-category-options">${state.categories.map(c => `<label class="check-field"><input type="checkbox" name="category_ids" value="${esc(c.id)}" ${productCategoryIds(p, state.categories).includes(c.id) ? 'checked' : ''} ${ownerLocked()}>${esc(c.name)}</label>`).join('') || '<span class="muted">Add a category to organize products.</span>'}</div></fieldset>${textarea('description', 'Description', p.description, 'Describe the bake, what is included, and anything customers should know.', 'maxlength="6000"')}<div class="field-row three">${input('price', 'Base price · PHP', amount(p.price_cents), 'number', 'required min="0" max="9999999" step="0.01"')}${input('min_quantity', 'Minimum sellable units', p.min_quantity, 'number', 'required min="1" max="9999" step="1"', 'For a cookie box, one unit is one whole box.')}${input('lead_days', 'Full production days', p.lead_days, 'number', 'required min="0" max="365" step="1"')}</div><div class="field-row">${check('active', 'Show this product in the shop', p.active)}</div><div class="subsection"><h3>Fulfillment</h3>${check('pickup_only', 'Pickup only — this product cannot be delivered', p.pickup_only === true, ownerLocked())}<p class="help-text">Use for cakes, fragile products, or any item you do not deliver. An order containing this product must use pickup.</p>${check('allow_same_day', 'Allow same-day orders', p.allow_same_day === true, ownerLocked())}<p class="help-text">For ready-stock products with 0 full production days. Same-day orders follow the cutoff in Production schedule; after the cutoff, the earliest date is tomorrow. With no cutoff, same-day orders remain available throughout the day. The fulfillment date must be open with stock available, and every product in the basket must allow same-day orders.</p></div>${productLabelEditor(p.label)}<div class="subsection"><h3>Product photos</h3><p class="muted">JPEG, PNG, WebP, or HEIC/HEIF · up to 25 MB each. Photos are optimized up to 1600 px when possible. If conversion is unavailable, valid originals are kept. The first photo is the menu cover. Product photos are public.</p><p class="help-text" id="photo-order-help">Drag photos to rearrange them. On a keyboard, focus a photo and use the arrow keys. Save the product to publish the new order.</p><div id="product-photo-order">${renderProductPhotos(p.photos, { escapeHtml: esc, safeImage, disabled: Boolean(ownerLocked()) })}</div><p class="sr-only" id="photo-order-status" role="status" aria-live="polite" aria-atomic="true"></p>${input('photos', 'Upload photos', '', 'file', `accept="${productImageAccept}" multiple id="product-photos" ${ownerLocked()}`)}<p id="product-photo-status" role="status" tabindex="-1" class="${productPhotoError?'form-error':'help-text'}">${esc(productPhotoError)}</p>${productPhotoError?'<button type="button" class="button button-secondary" data-action="skip-failed-product-photo">Continue without the failed photo</button>':''}</div><div class="subsection"><div class="section-heading"><h3 class="no-margin">Options & mixed boxes</h3><button type="button" class="button button-secondary" data-action="add-group">+ Add option group</button></div><p class="muted">A required count of 1 creates a single choice. Larger counts let customers build a mix. A box of six requires six selections in total; only the box quantity uses daily stock.</p><div>${p.option_groups.map((group, gi) => `<div class="option-group"><div class="section-heading"><strong>Option group ${gi + 1}</strong><button class="button button-quiet" type="button" data-action="remove-group" data-index="${gi}">Remove group</button></div><div class="field-row">${input(`group_label_${gi}`, 'Group name', group.label, 'text', 'required placeholder="Flavors, size, or packaging"')}${input(`group_count_${gi}`, 'Required selections per unit', group.required_count, 'number', 'required min="1" max="100" step="1"')}</div><div class="option-choices">${group.choices.map((choice, ci) => `<div class="option-choice">${input(`choice_label_${gi}_${ci}`, 'Choice name', choice.label, 'text', 'required')}${input(`choice_price_${gi}_${ci}`, 'Surcharge · PHP / choice', amount(choice.surcharge_cents), 'number', 'required min="0" step="0.01"')}${check(`choice_active_${gi}_${ci}`, 'Available', choice.active !== false)}<button type="button" class="icon-button" data-action="remove-choice" data-group="${gi}" data-index="${ci}" aria-label="Remove choice">×</button></div>`).join('')}</div><button type="button" class="button button-quiet" data-action="add-choice" data-index="${gi}">+ Add choice</button></div>`).join('')}</div></div>${actions(productCopySource ? (p.active?'Publish product':'Save unpublished copy') : p.id ? 'Save product' : 'Create product')}${!productCopySource && p.id && state.connected && state.role === 'owner' ? `<section class="product-delete-section"><div><h3>Delete product</h3><p class="help-text">Permanently remove a product that has never been ordered. Products with order history can be hidden using “Show this product in the shop” above.</p></div><button type="button" class="button button-secondary product-delete-button" data-action="delete-product" data-id="${esc(p.id)}">Delete product</button></section>` : ''}</form>`, view);
  bindPhotoOrder();
  if(productCopySource){const form=$('[data-form="product"]');form.elements.active.addEventListener('change',()=>{if(form.dataset.busy!=='true')$('button[type="submit"]',form).textContent=form.elements.active.checked?'Publish product':'Save unpublished copy';});}
  updateProductLabelPreview();
  for (const name of ['label_enabled', 'label_text', 'label_color']) {
    $('[data-form="product"]').elements.namedItem(name).addEventListener('input', updateProductLabelPreview);
  }
}
function catalogOrderDialog(kind) {
  if (!showDialog(kind === 'products' ? 'Rearrange products' : 'Menu categories', '<div id="catalog-order-editor"></div>')) return;
  catalogOrder = mountCatalogOrder($('#catalog-order-editor'), {
    kind, items: state[kind], categories: state.categories, editable: !ownerLocked(), api, escapeHtml: esc, safeImage,
    onSaved(items) { state[kind] = items; state.products = orderedCatalogProducts(state.products, state.categories); render(); },
  });
}
function categoriesDialog() { catalogOrderDialog('categories'); }

function categoryDialog(id) {
  const c = state.categories.find(item => item.id === id) || { name: '', sort_order: 0 };
  showDialog(c.id ? 'Edit category' : 'Add category', `<form data-form="category" data-id="${esc(c.id || '')}">${formError}${input('name', 'Category name', c.name, 'text', 'required maxlength="100"')}${c.id ? `<button type="button" class="button button-quiet" data-action="delete-category" data-id="${esc(c.id)}" ${ownerLocked()}>Remove category</button><p class="help-text">Products remain in your catalog. Those with no other category become Uncategorized.</p>` : ''}${actions(c.id ? 'Save category' : 'Add category')}</form>`);
}
function zoneDialog(id) {
  const z = state.zones.find(zone => zone.id === id) || { name: '', description: '', localities: [], fee_cents: 0, active: true };
  showDialog(z.id ? 'Edit delivery zone' : 'Add delivery zone', `<form data-form="zone" data-id="${esc(z.id || '')}">${formError}<div class="field-row">${input('name', 'Zone name', z.name, 'text', 'required')}${input('fee', 'Fixed delivery fee · PHP', amount(z.fee_cents), 'number', 'required min="0" step="0.01"')}</div>${textarea('localities', 'Covered city / barangay locations', z.localities.join('\n'), 'One complete location per line, for example “City / Barangay”. Customers select one exact covered location and enter their street address separately. Do not list the same location in multiple active zones.', 'required rows="5"')}${textarea('description', 'Delivery-zone description (optional)', z.description || '', 'Shown to customers when they choose a covered location. For example: If one Lalamove motorcycle is not enough for your order, we will contact you to arrange delivery. This message does not add a fee automatically.', 'maxlength="2000" rows="4"')}${check('active', 'Allow delivery to this zone', z.active)}${actions('Save zone')}</form>`);
}
function localTimestamp(value) { return value ? new Date(new Date(value).getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 16) : ''; }
function promoDialog(id) {
  const p = state.promos.find(promo => promo.id === id) || { code: '', kind: 'percent', value: 10, min_subtotal_cents: 0, cap_cents: null, per_account_limit: 1, global_limit: 100, expires_at: '', active: false };
  showDialog(p.id ? 'Edit promo code' : 'Create promo code', `<form data-form="promo" data-id="${esc(p.id || '')}">${formError}<div class="field-row">${input('code', 'Promo code', p.code, 'text', 'required maxlength="40" pattern="[A-Za-z0-9_-]+" autocomplete="off"')}${select('kind', 'Discount type', option('percent', 'Percentage', p.kind) + option('fixed', 'Fixed amount · PHP', p.kind), 'id="promo-kind"')}</div><div class="field-row">${input('value', p.kind === 'percent' ? 'Discount percentage' : 'Discount · PHP', p.kind === 'percent' ? p.value : amount(p.value), 'number', `required min="${p.kind === 'percent' ? '1' : '.01'}" step="${p.kind === 'percent' ? '1' : '.01'}" ${p.kind === 'percent' ? 'max="100"' : ''} id="promo-value"`)}${input('min_subtotal', 'Minimum product subtotal · PHP', amount(p.min_subtotal_cents), 'number', 'required min="0" step="0.01"')}</div><div class="field-row">${input('cap', 'Maximum percentage discount · PHP', p.cap_cents == null ? '' : amount(p.cap_cents), 'number', `min="0" step="0.01" ${p.kind === 'percent' ? '' : 'disabled'}`, 'Optional. Available only for percentage discounts.')}${input('expires_at', 'Expires at · Manila time', localTimestamp(p.expires_at), 'datetime-local', 'required')}</div><div class="field-row">${input('per_account_limit', 'Maximum uses per verified account', p.per_account_limit, 'number', 'required min="1" step="1"')}${input('global_limit', 'Maximum total uses', p.global_limit, 'number', 'required min="1" step="1"')}</div>${check('active', 'Make this code active', p.active)}<p class="muted">Saved orders keep their reserved discount rules if this code is later edited, expires, or is deactivated. Paid cancellations do not restore a use.</p>${actions('Save promo code')}</form>`);
}

function selectionText(item) {
  if (Array.isArray(item.selection_labels) && item.selection_labels.length) return item.selection_labels.map(v => typeof v === 'string' ? v : `${v.group ? v.group + ': ' : ''}${v.quantity || v.count ? `${v.quantity || v.count} × ` : ''}${v.label || v.name || ''}${Number(v.surcharge_cents) > 0 ? ` (+${money(v.surcharge_cents)} each; +${money(v.surcharge_cents * (v.quantity || v.count || 1))} per unit)` : ''}`).join(' · ');
  const product = state.products.find(p => p.id === item.product_id);
  return Object.entries(item.selections || {}).flatMap(([groupId, choices]) => Object.entries(choices).filter(([, count]) => Number(count) > 0).map(([choiceId, count]) => { const group = product?.option_groups?.find(g => g.id === groupId); const choice = group?.choices.find(c => c.id === choiceId); return `${choice?.label || choiceId} × ${count}${Number(choice?.surcharge_cents) > 0 ? ` (+${money(choice.surcharge_cents)} each; +${money(choice.surcharge_cents * count)} per unit)` : ''}`; })).join(' · ');
}
function itemTable(items) {
  return `<div class="table-wrap"><table class="data-table"><thead><tr><th>Product & options</th><th>Units</th><th>Unit price</th><th>Subtotal</th></tr></thead><tbody>${items.map(item => `<tr><td>${esc(item.name)}<small style="white-space:normal">${esc([item.description,selectionText(item)].filter(Boolean).join(' · '))}</small></td><td>${item.quantity}</td><td>${money(item.unit_price_cents)}</td><td>${money(item.line_total_cents ?? item.quantity * item.unit_price_cents)}</td></tr>`).join('')}</tbody></table></div>`;
}
function totals(order) {
  return `<div class="order-total"><div><span>Product subtotal</span><span>${money(order.subtotal_cents)}</span></div><div><span>Discount${order.promo_snapshot?.code ? ` · ${esc(order.promo_snapshot.code)}` : ''}</span><span>− ${money(order.discount_cents)}</span></div><div><span>Delivery fee</span><span>${order.deferred_delivery&&order.delivery_payment_status==='pending'?(isPaymentClosed(order)?'Fee not set':'Fee pending'):money(order.delivery_cents)}</span></div><div class="grand-total"><span>Current total</span><span>${money(order.total_cents)}</span></div>${order.payment_status === 'paid' ? `<div><span>Original approved payment</span><span>${money(order.paid_amount_cents)}</span></div>` : ''}${order.deferred_delivery?`<div><span>${esc(deliveryStatusText(order))}</span><span>${order.delivery_paid_cents?money(order.delivery_paid_cents):''}</span></div>`:''}</div>`;
}
function mountPrivateOrderLink(section, orderId) {
  const input = $('input', section);
  const button = $('button', section);
  const status = $('[role="status"]', section);

  async function loadLink() {
    button.disabled = true;
    button.textContent = 'Copy link';
    input.placeholder = 'Loading link…';
    status.textContent = 'Loading link…';
    try {
      const order = await api('staff_order_link', { order_id: orderId });
      if (!order?.access_token) throw new Error('Missing order link');
      input.value = posOrderUrl(order, state.settings.site_url || document.baseURI);
      input.removeAttribute('placeholder');
      status.textContent = '';
    } catch {
      input.placeholder = 'Link unavailable';
      button.textContent = 'Retry';
      status.textContent = 'The link could not be loaded.';
    } finally {
      button.disabled = false;
    }
  }

  button.addEventListener('click', async () => {
    if (!input.value) {
      await loadLink();
      return;
    }
    try {
      await navigator.clipboard.writeText(input.value);
      button.textContent = 'Copied';
      status.classList.add('sr-only');
      status.textContent = 'Link copied.';
    } catch {
      input.focus({ preventScroll: true });
      input.select();
      button.textContent = 'Copy link';
      status.classList.remove('sr-only');
      status.textContent = 'Copy the selected link.';
    }
  });

  void loadLink();
}

async function openOrder(id, { showPhotos = false, showTracking = false } = {}) {
  showDialog('Opening order', '<p class="loading-text">Loading the saved order and its history…</p>');
  try {
    activeOrder = await api('get_order', { order_id: id });
    const view = showPhotos ? { focusSelector: '[data-order-photos]' } : {};
    if (showTracking && canEditDeliveryTracking(activeOrder)) Object.assign(view, {
      preserveScroll: true, focusSelector: '[data-form="delivery-tracking"] input',
    });
    renderOrderDialog(view);
    if (showPhotos) requestAnimationFrame(() => $('[data-order-photos]', modal)?.scrollIntoView({ block: 'nearest' }));
  } catch (error) {
    showDialog('Unable to open order', `<p class="notice danger">${esc(error.message)}</p>`);
  }
}
function renderOrderDialog(view = {}) {
  const o = activeOrder;
  const isPOS = o.source === 'popup' || o.source === 'direct_message';
  const open = isActiveFulfillment(o);
  const canProgress = o.payment_status === 'paid' && open;
  const canMarkRefund = o.refund_label || o.source !== 'popup' || o.fulfillment_status !== 'completed' || state.role === 'owner';
  const canReopen = o.payment_status === 'paid' && o.fulfillment_status === 'completed' && !o.refund_label && ['website', 'direct_message'].includes(o.source || 'website');
  const statuses = ['confirmed', 'preparing', o.method === 'pickup' ? 'ready_for_pickup' : 'out_for_delivery', 'completed'];
  const address = o.address ? [o.address.line1, o.address.line2, o.address.locality, o.address.postal_code].filter(Boolean).join('\n') : '';
  const notes = o.staff_notes || (o.history || []).filter(event => event.action === 'staff_note').map(event => ({ note: event.reason }));
  const privateOrderLink = ['website', 'direct_message'].includes(o.source || 'website') && state.connected
    ? `<div class="field direct-order-link no-print" data-private-order-link>
        <label for="direct-order-url">Private order link</label>
        <div class="direct-order-link-row">
          <input id="direct-order-url" type="text" readonly>
          <button type="button" class="button button-secondary" disabled>Copy link</button>
        </div>
        <p class="help-text sr-only" role="status"></p>
      </div>` : '';
  const trackingEditor = canEditDeliveryTracking(o) ? orderTrackingEditor(o) : '';
  const editOrderButton = !isPOS && open ? '<button type="button" class="button button-secondary no-print" data-action="edit-order">Edit order</button>' : '';
  const dialogView = privateOrderLink && !view.preserveScroll ? { focusSelector: '#order-dialog-summary', ...view } : view;
  showDialog(o.reference, `<div id="print-order"><p id="order-dialog-summary" class="muted" tabindex="-1">${esc(salesSource(o))} · Placed ${esc(dateTime(o.created_at))} · Revision ${o.revision}</p><div ${editOrderButton ? 'class="website-order-detail-heading"' : ''}><div class="order-status-row">${badge(displayPaymentStatus(o))} ${badge(fulfillmentStatus(o))}${o.refund_label ? ' ' + badge('refund') : ''}</div>${editOrderButton}</div><div class="order-detail-grid"><section class="detail-section"><h3>Buyer</h3><p><strong>${esc(o.buyer?.name)}</strong>\n${esc(o.buyer?.email)}\n${esc(o.buyer?.phone)}</p>${o.buyer?.social_username ? `<p>${esc(o.buyer.social_platform?.toLowerCase() === 'na' ? 'Social contact' : label(o.buyer.social_platform))}: ${esc(o.buyer.social_username)}</p>` : ''}</section><section class="detail-section"><h3>${esc(o.source==='popup'?'In-person sale':label(o.method))} · ${esc(humanDate(o.fulfillment_date))}</h3>${o.method === 'delivery' ? `<p><strong>${esc(o.recipient?.name)}</strong>\n${esc(o.recipient?.phone)}\n${esc(address)}</p>` : `<p>${esc((o.source==='popup'?o.event_location:o.pickup_address || state.settings.pickup_address) || '')}</p>`}${o.method === 'delivery' && o.delivery_zone_description ? `<p class="zone-description">${esc(o.delivery_zone_description)}</p>` : ''}${deliveryTrackingLink(o, esc)}${o.instructions ? `<p>Instructions: ${esc(o.instructions)}</p>` : ''}</section></div>${itemTable(o.items)}${totals(o)}${privateOrderLink}${o.source === 'direct_message' ? orderPhotosMarkup() : ''}${!o.deferred_delivery && o.payment_status === 'paid' && !o.refund_label ? '<p class="muted">Any difference after an order edit is settled directly with the customer. The original payment record and current fulfillment progress are retained.</p>' : ''}<section class="detail-section proof-block"><h3>${o.proof_stage==='delivery'?'Delivery payment':'Initial payment'}</h3><p>Reference: ${esc((o.proof_stage==='delivery'?o.delivery_payment_reference:o.payment_reference) || 'Not provided')}</p>${o.proof_path ? '<button class="button button-secondary" data-action="view-proof">View private payment proof ↗</button>' : `<p class="muted">${o.payment_status === 'awaiting_payment' && open ? o.source==='direct_message'?'Reservation stays active until cancelled.':`Proof deadline: ${esc(dateTime(o.payment_deadline))}` : 'No payment proof on this order.'}</p>`}<div id="proof-viewer"></div></section>${o.refund_label ? '<p class="notice">Fulfillment is cancelled. The full refund is marked for your records. The kitchen handles the money transfer manually.</p>' : ''}<div class="order-toolbar">${isPOS ? '<button class="button" data-action="pos-open-order">Open POS order</button>' : ''}${!isPOS && needsPaymentReview(o) ? '<button class="button" data-action="payment-approve">Approve full payment</button><button class="button button-secondary" data-action="payment-reject">Reject payment</button>' : ''}${canReopen ? '<button class="button button-secondary" data-action="reopen-order">Return to paid</button>' : ''}${canProgress ? `<select id="next-fulfillment" aria-label="Fulfillment status">${options(statuses, o.fulfillment_status, null)}</select><button class="button button-secondary" data-action="fulfill-order">Update progress</button>` : ''}${isPOS ? (open?'<button class="button button-quiet" data-action="cancel-order">Cancel order</button>':'') : open ? '<button class="button button-quiet" data-action="cancel-order">Cancel order</button>' : '<button class="button button-secondary" data-action="edit-contact">Edit contact details</button>'}${canMarkRefund ? `<button class="button button-quiet" data-action="refund-label">${o.refund_label ? 'Remove refund mark' : 'Mark full refund'}</button>` : ''}<button class="button button-quiet" data-action="print-order">Print summary</button></div>${renderPickupReminder(o, { escapeHtml: esc, dateTime, connected: state.connected })}${trackingEditor}${state.role === 'owner' && state.connected && o.method === 'delivery' ? '<details class="delivery-accounting private-staff"><summary>Delivery accounting</summary><div class="delivery-accounting-content"></div></details>' : ''}<section class="private-staff"><h3>Private staff notes</h3>${notes.map(note => `<p class="muted">${esc(typeof note === 'string' ? note : note.note || note.text || '')}</p>`).join('')}<form data-form="staff-note">${formError}${textarea('note', 'Add a private note', '', 'Visible only to authorized team members.', 'required maxlength="4000"')}<button type="submit" class="button button-secondary">Save note</button></form></section><section class="subsection history-block"><h3>Order history</h3><ol class="history">${(o.history || []).slice().reverse().map(event => `<li><strong>${esc(label(event.action))}</strong>${event.reason ? ` — ${esc(event.reason)}` : ''}<small>${esc(dateTime(event.at || event.created_at))} · ${esc(typeof event.actor === 'object' ? event.actor.email || event.actor.id || 'Team member' : event.actor || 'System')}</small>${event.before || event.after ? `<details><summary>View recorded changes</summary><div class="change-grid"><div><strong>Before</strong>${historySnapshot(event.before)}</div><div><strong>After</strong>${historySnapshot(event.after)}</div></div></details>` : ''}</li>`).join('') || '<li>Order history is recorded as changes are made.</li>'}</ol></section></div>`, dialogView);
  const linkSection = $('[data-private-order-link]', modal);
  if (linkSection) mountPrivateOrderLink(linkSection, o.id);
  const photos = $('[data-order-photos]', modal);
  if (photos) mountOrderPhotos(photos, o.id, { esc, confirm: confirmDialog });
  const deliverySection = $('.delivery-accounting', modal);
  deliverySection?.addEventListener('toggle', () => {
    if (!deliverySection.open || deliverySection.dataset.loaded) return;
    deliverySection.dataset.loaded = 'true';
    mountDeliveryAccounting($('.delivery-accounting-content', deliverySection), o, { api, money, escapeHtml: esc, today: manilaDate() });
  });
}
function historySnapshot(value) {
  if (!value) return '<p>—</p>';
  if (typeof value !== 'object') return `<p>${esc(value)}</p>`;
  return `<dl>${Object.entries(value).filter(([key]) => !/token|proof_path|secret/.test(key)).map(([key, val]) => `<dt>${esc(label(key))}</dt><dd>${key.endsWith('_cents') && typeof val === 'number' ? money(val) : Array.isArray(val) && key === 'items' ? val.map(item => `${item.name || item.product_id} × ${item.quantity} · ${money(item.unit_price_cents)}${selectionText(item) ? ` · ${selectionText(item)}` : ''}`).map(esc).join('<br>') : esc(typeof val === 'object' ? Object.entries(val || {}).map(([k, v]) => `${label(k)}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join('\n') : String(val ?? '—'))}</dd>`).join('')}</dl>`;
}
function orderActionDialog(action) {
  const o = activeOrder;
  const removeRefundMessage = o.fulfillment_status === 'cancelled'
    ? 'Remove the refund mark from this order. Fulfillment stays cancelled and the order stays out of sales and fulfillment lists.'
    : `This refund mark predates automatic cancellation. Clearing it will show the saved fulfillment status (${label(o.fulfillment_status)}) and update checklist and sales eligibility.`;
  const content = {
    'approve_payment': ['Approve full initial payment', `Confirm that you have received ${money(o.total_cents)} in full for ${o.reference}. Approval marks payment Paid and fulfillment Confirmed.`, false],
    'reject_payment': ['Reject payment & close order', 'The order will become Rejected and Cancelled. Held product quantities and the unused promo reservation are released. This order will not accept another proof upload.', true],
    'cancel_order': ['Cancel this order', 'Record why this order is being cancelled. Any pending payment review will close and its payment status will become Cancelled. An approved payment remains Paid. Cancellation does not indicate that a refund has been made.', true],
    'reopen_order': ['Return to paid', `Return ${o.reference} to paid, pending fulfillment if it was marked Completed by mistake. Payment stays Paid, and its items, amounts, date and reserved stock stay unchanged. You can edit the order and update fulfillment progress again. Record the reason below.`, true],
    'set_refund_label': [o.refund_label ? 'Remove refund mark' : 'Mark full refund', o.refund_label
      ? removeRefundMessage
      : 'Mark the entire order for a refund and cancel fulfillment. Removing the mark later leaves the order cancelled. Send any money owed to the customer manually.', true]
  }[action];
  const paidStockChoice = o.payment_status === 'paid' && (action === 'cancel_order' || (action === 'set_refund_label' && !o.refund_label && !['cancelled', 'expired'].includes(o.fulfillment_status)));
  const closingOrder = isActiveFulfillment(o) && (action === 'cancel_order' || (action === 'set_refund_label' && !o.refund_label));
  const reasonLabel = closingOrder ? 'Cancellation reason (visible to the customer)' : 'Reason';
  const stockLabel = o.source === 'popup' ? 'Return these items to sellable event stock.' : 'Return these units to sellable stock.';
  const completedPopupRefund = action === 'set_refund_label' && !o.refund_label && o.source === 'popup' && o.fulfillment_status === 'completed';
  showDialog(content[0], `<form data-form="order-action" data-operation="${action}">${formError}<p class="muted">${esc(content[1])}</p>${action === 'approve_payment' ? `<p class="notice">Payment reference: <strong>${esc(o.payment_reference || '—')}</strong>. Check the private proof and your receiving account before approving.</p>` : ''}${content[2] ? textarea('reason', reasonLabel, '', '', completedPopupRefund ? 'required minlength="3" maxlength="500"' : 'required maxlength="4000"') : ''}${paidStockChoice ? check('restore_stock', stockLabel, false) + '<p class="help-text">Select only if you can sell these items again.</p>' : ''}<div class="dialog-actions"><button type="button" class="button button-secondary" data-action="back-order">Back</button><button type="submit" class="button ${action === 'reject_payment' || action === 'cancel_order' || (action === 'set_refund_label' && !o.refund_label) ? 'button-danger' : ''}">${esc(content[0])}</button></div></form>`);
}

function trackingField(value = '') {
  return input('delivery_tracking_url', 'Courier tracking link · optional', value, 'url', 'maxlength="2048" inputmode="url" autocomplete="off" placeholder="https://…"', 'The customer can see this link on their order page. Saving after dispatch or replacing a link on an active delivery queues an email update. Leave blank to remove the link.');
}
function orderTrackingEditor(order) {
  return `<section class="detail-section no-print private-staff" data-order-tracking>
    <form data-form="delivery-tracking">${formError}${trackingField(order.delivery_tracking_url || '')}
      <button class="button button-secondary" type="submit">Save tracking link</button>
    </form>
  </section>`;
}
function contactDialog() {
  const o = activeOrder;
  showDialog(`Contact details · ${o.reference}`, `<form data-form="order-contact">${formError}<p class="notice">This order is closed or completed. You can correct contact information and add notes while preserving its items, fulfillment details, and totals.</p><h3>Buyer details</h3><div class="field-row three">${input('buyer_name', 'Name', o.buyer.name, 'text', 'required')}${input('buyer_email', 'Email', o.buyer.email, 'email', 'required')}${input('buyer_phone', 'Contact number', o.buyer.phone, 'tel', 'required')}</div>${socialFields(o.buyer)}${o.method === 'delivery' ? `<h3>Recipient details</h3><div class="field-row">${input('recipient_name', 'Recipient name', o.recipient?.name, 'text', 'required')}${input('recipient_phone', 'Recipient contact number', o.recipient?.phone, 'tel', 'required')}</div>` : ''}${o.method === 'delivery' ? trackingField(o.delivery_tracking_url || '') : ''}${textarea('instructions', 'Recorded fulfillment instructions', o.instructions || '')}${textarea('reason', 'Reason for correction · optional', '', 'Leave blank to record N/A.', 'maxlength="4000"')}<div class="dialog-actions"><button type="button" class="button button-secondary" data-action="back-order">Back</button><button class="button" type="submit">Save contact correction</button></div></form>`);
}
function configKey(item) {
  const sorted = Object.fromEntries(Object.entries(item.selections || {}).sort(([a], [b]) => a.localeCompare(b)).map(([key, values]) => [key, Object.fromEntries(Object.entries(values).filter(([, n]) => Number(n) > 0).sort(([a], [b]) => a.localeCompare(b)))]));
  return item.product_id + ':' + JSON.stringify(sorted);
}
function newSelections(product) {
  return Object.fromEntries((product.option_groups || []).map(group => { const first = group.choices.find(choice => choice.active !== false); return [group.id, first ? { [first.id]: group.required_count } : {}]; }));
}
function editItemPrice(item) {
  const existing = activeOrder.items.find(original => configKey(original) === configKey(item));
  if (existing) return existing.unit_price_cents;
  const product = state.products.find(p => p.id === item.product_id);
  return (product?.price_cents || 0) + (product?.option_groups || []).reduce((sum, group) => sum + group.choices.reduce((total, choice) => total + choice.surcharge_cents * Number(item.selections?.[group.id]?.[choice.id] || 0), 0), 0);
}
function savedPromoDiscount(subtotal) {
  const snapshot = activeOrder.promo_snapshot;
  if (!snapshot) return 0;
  const p = snapshot.rules || snapshot;
  if (subtotal < Number(p.min_subtotal_cents || 0)) return 0;
  const discount = p.kind === 'fixed' ? Number(p.value || 0) : Math.round(subtotal * Number(p.value || 0) / 100);
  return Math.min(subtotal, Math.max(0, p.kind === 'percent' && p.cap_cents != null ? Math.min(discount, p.cap_cents) : discount));
}
function captureEdit() {
  const form = $('[data-form="order-edit"]');
  if (!form) return;
  editDraft.fulfillment_date = fieldValue(form, 'fulfillment_date'); editDraft.method = fieldValue(form, 'method');
  editDraft.buyer = { name: fieldValue(form, 'buyer_name'), email: fieldValue(form, 'buyer_email'), phone: fieldValue(form, 'buyer_phone'), social_platform: fieldValue(form, 'social_platform'), social_username: fieldValue(form, 'social_username') };
  editDraft.recipient = { name: fieldValue(form, 'recipient_name'), phone: fieldValue(form, 'recipient_phone') };
  editDraft.address = { locality: fieldValue(form, 'locality'), line1: fieldValue(form, 'line1'), line2: fieldValue(form, 'line2'), postal_code: fieldValue(form, 'postal_code') };
  if (form.elements.namedItem('delivery_tracking_url')) editDraft.delivery_tracking_url = fieldValue(form, 'delivery_tracking_url');
  editDraft.instructions = fieldValue(form, 'instructions'); editDraft.delivery_cents = cents(fieldValue(form, 'delivery_fee')); editDraft.reason = fieldValue(form, 'reason');
  editDraft.items.forEach((item, index) => { item.quantity = Number(fieldValue(form, `qty_${index}`)); const product = state.products.find(p => p.id === item.product_id); if (!product || item.preserve_configuration) return; (product.option_groups || []).forEach((group, gi) => { if (group.required_count === 1) { const choice = fieldValue(form, `selection_${index}_${gi}`); item.selections[group.id] = choice ? { [choice]: 1 } : {}; } else { item.selections[group.id] = Object.fromEntries(group.choices.map((choice, ci) => [choice.id, Number(fieldValue(form, `mix_${index}_${gi}_${ci}`))]).filter(([, count]) => count > 0)); } }); });
}
function startEditOrder() {
  editDraft = clone({
    fulfillment_date: activeOrder.fulfillment_date,
    method: activeOrder.method,
    buyer: activeOrder.buyer || {},
    recipient: activeOrder.recipient || {},
    address: activeOrder.address || {},
    instructions: activeOrder.instructions || '',
    delivery_tracking_url: activeOrder.delivery_tracking_url || '',
    delivery_cents: activeOrder.delivery_cents || 0,
    items: activeOrder.items.map(item => ({
      product_id: item.product_id, quantity: item.quantity, selections: item.selections || {}, preserve_configuration: true,
    })),
    reason: '',
  });
  renderEditOrder();
}

function editCatalogMarkup(query = '') {
  const term = query.trim().toLowerCase();
  const products = state.products
    .filter(product => product.active && product.name.toLowerCase().includes(term))
    .sort((a, b) => a.name.localeCompare(b.name));
  if (!products.length) return '<p class="muted">No matching products.</p>';
  return products.map(product =>
    `<button type="button" class="pos-product" data-action="add-edit-item" data-id="${esc(product.id)}" aria-label="Add ${esc(product.name)}">
      <strong>${esc(product.name)}</strong>
      <span>${money(product.price_cents)}</span>
      ${product.pickup_only ? '<small>Pickup only</small>' : ''}
    </button>`
  ).join('');
}

function editItemConfiguration(item, index, product, original) {
  const groups = product?.option_groups || [];
  if (item.preserve_configuration) {
    const saved = selectionText(original || item);
    const changeOptions = product?.active && (groups.length || Object.keys(item.selections).length);
    return `${saved ? `<small class="pos-cart-description">${esc(saved)}</small>` : ''}
      ${changeOptions ? `<button type="button" class="button button-quiet" data-action="change-edit-options" data-index="${index}">Change options</button>` : ''}`;
  }
  return groups.map((group, gi) => {
    const picked = item.selections[group.id] || {};
    const controls = group.required_count === 1
      ? select(`selection_${index}_${gi}`, 'Selected choice', group.choices.map(choice =>
        option(choice.id, `${choice.label} (+${money(choice.surcharge_cents)})${choice.active === false ? ' · unavailable' : ''}`,
          Object.keys(picked).find(key => picked[key] > 0))).join(''), 'data-edit-value')
      : `<div class="mix-fields">${group.choices.map((choice, ci) =>
        input(`mix_${index}_${gi}_${ci}`, `${choice.label} · +${money(choice.surcharge_cents)}`, picked[choice.id] || 0, 'number',
          `required min="0" max="${group.required_count}" step="1" data-edit-value`)).join('')}</div>`;
    return `<div><strong>${esc(group.label)} · ${group.required_count} per unit</strong>${controls}</div>`;
  }).join('');
}

function editItemMarkup(item, index) {
  const product = state.products.find(p => p.id === item.product_id);
  const original = activeOrder.items.find(i => configKey(i) === configKey(item)) || activeOrder.items.find(i => i.product_id === item.product_id);
  const name = esc(item.preserve_configuration ? original?.name || product?.name || 'Saved product' : product?.name || original?.name || 'Saved product');
  return `<li data-edit-item="${index}" tabindex="-1">
    <div class="website-order-line">
      <div class="pos-cart-info"><strong>${name}</strong><div id="edit-price-${index}" class="website-order-line-price"></div></div>
      <div class="pos-cart-controls">
        <span class="pos-quantity">
          <button type="button" data-action="edit-item-quantity" data-index="${index}" data-delta="-1" aria-label="Decrease ${name} quantity">−</button>
          <input name="qty_${index}" aria-label="${name} quantity" value="${esc(item.quantity)}" type="number" inputmode="numeric" min="1" max="9999" step="1" required data-edit-value>
          <button type="button" data-action="edit-item-quantity" data-index="${index}" data-delta="1" aria-label="Increase ${name} quantity">+</button>
        </span>
        <button type="button" class="button button-secondary website-order-remove" data-action="remove-edit-item" data-index="${index}" aria-label="Remove ${name}">×</button>
      </div>
    </div>
    <div class="website-order-options">${editItemConfiguration(item, index, product, original)}</div>
  </li>`;
}

function showEditPane(pane) {
  const form = $('[data-form="order-edit"]', modal);
  form.dataset.pane = pane;
  for (const button of $$('[data-action="edit-order-pane"]', form)) {
    button.setAttribute('aria-pressed', String(button.dataset.pane === pane));
  }
}

function renderEditItems() {
  $('#edit-items').innerHTML = editDraft.items.map(editItemMarkup).join('') || '<li class="pos-empty">Choose products to add to the order.</li>';
  $('#edit-save-notice').replaceChildren();
  updateEditPreview();
}

function addEditProduct(id) {
  const product = state.products.find(p => p.id === id && p.active);
  if (!product) return;
  captureEdit();
  const item = { product_id: id, quantity: product.min_quantity || 1, selections: newSelections(product) };
  const hasOptions = Boolean(product.option_groups?.length);
  const existing = hasOptions ? -1 : editDraft.items.findIndex(line => configKey(line) === configKey(item));
  if (existing === -1) editDraft.items.push(item);
  else {
    const line = editDraft.items[existing];
    if (line.quantity >= 9999) throw new Error('The quantity cannot exceed 9,999 per line.');
    line.quantity = Math.max(1, line.quantity + 1);
  }
  renderEditItems();
  if (hasOptions) {
    showEditPane('order');
    $(`[data-edit-item="${editDraft.items.length - 1}"]`, modal).focus();
  }
}

function renderEditOrder() {
  const d = editDraft, delivery = d.method === 'delivery';
  const localityOptions = [...new Set([...state.zones.filter(z => z.active).flatMap(z => z.localities), d.address?.locality].filter(Boolean))];
  const deliveryRequired = 'data-edit-delivery-required' + (delivery ? ' required' : '');
  const rendered = showDialog(`Edit ${activeOrder.reference}`, `<form class="website-order-form" data-form="order-edit" data-pane="order">
    <div class="website-order-panes" role="group" aria-label="Order editor view">
      <button type="button" class="button button-secondary" data-action="edit-order-pane" data-pane="products" aria-pressed="false">Products</button>
      <button type="button" class="button button-secondary" data-action="edit-order-pane" data-pane="order" aria-pressed="true">Order <span id="edit-item-count"></span></button>
    </div>
    ${formError}
    <div class="pos-layout website-order-layout">
      <section class="panel pos-products-panel" aria-labelledby="website-edit-products">
        <h3 id="website-edit-products">Products</h3>
        <label class="field">Find a product<input type="search" data-edit-product-search autocomplete="off" placeholder="Search products"></label>
        <div class="pos-catalog" id="edit-product-results">${editCatalogMarkup()}</div>
      </section>
      <section class="panel pos-basket-panel" aria-labelledby="website-edit-order">
        <h3 id="website-edit-order">Order</h3>
        <ul class="pos-cart" id="edit-items"></ul>
        <div id="edit-totals"></div>
        <div class="field-row website-order-fulfillment">
          ${input('fulfillment_date', 'Fulfillment date', d.fulfillment_date, 'date', 'required')}
          ${select('method', 'Fulfillment', option('pickup', 'Pickup', d.method) + option('delivery', 'Delivery', d.method), 'id="edit-method"')}
        </div>
        <details class="website-order-details"><summary>Buyer details</summary>
          ${input('buyer_name', 'Name', d.buyer.name, 'text', 'required')}
          <div class="field-row">${input('buyer_email', 'Email', d.buyer.email, 'email', 'required')}${input('buyer_phone', 'Contact number', d.buyer.phone, 'tel', 'required')}</div>
          ${socialFields(d.buyer)}
        </details>
        <details class="website-order-details" id="edit-delivery" open ${delivery ? '' : 'hidden'}><summary>Delivery recipient &amp; address</summary>
          <div class="field-row">${input('recipient_name', 'Recipient name', d.recipient.name, 'text', deliveryRequired)}${input('recipient_phone', 'Recipient contact number', d.recipient.phone, 'tel', deliveryRequired)}</div>
          ${select('locality', 'Covered city / barangay', option('', 'Select location', d.address.locality) + localityOptions.map(locality => option(locality, locality, d.address.locality)).join(''), 'id="edit-locality" ' + deliveryRequired)}
          ${input('line1', 'Street address / building', d.address.line1, 'text', deliveryRequired)}
          <div class="field-row">${input('line2', 'Unit / floor / additional address', d.address.line2)}${input('postal_code', 'Postal code', d.address.postal_code)}</div>
          ${input('delivery_fee', 'Delivery fee override · PHP', amount(delivery ? d.delivery_cents : 0), 'number', 'min="0" step="0.01" data-edit-value ' + deliveryRequired, 'The zone fee is suggested when the location changes.')}
          <div data-edit-tracking-field>${delivery ? trackingField(d.delivery_tracking_url) : ''}</div>
        </details>
        <details class="website-order-details"><summary>Instructions and edit reason</summary>
          ${textarea('instructions', 'Fulfillment instructions', d.instructions)}
          ${textarea('reason', 'Reason for these changes · optional', d.reason, 'The edit and staff member are recorded in order history.', 'maxlength="4000"')}
        </details>
        <div id="edit-save-notice"></div>
      </section>
    </div>
    <div class="dialog-actions website-order-actions">
      <button type="button" class="button button-secondary" data-action="back-order">Back</button>
      <button type="submit" class="button" id="save-order-edit">Save changes</button>
    </div>
  </form>`);
  if (!rendered) return;
  renderEditItems();
  const form = $('[data-form="order-edit"]', modal);
  form.addEventListener('invalid', event => {
    showEditPane('order');
    const details = event.target.closest('details.website-order-details');
    if (details) details.open = true;
  }, true);
}

function editChanges() {
  const draft = clone(editDraft);
  if (draft.method === 'pickup') { draft.recipient = null; draft.address = null; draft.delivery_cents = 0; draft.delivery_tracking_url = ''; } else draft.delivery_tracking_url = deliveryTrackingUrlForSave(draft.delivery_tracking_url || '');
  const changes = {};
  for (const key of ['fulfillment_date', 'method', 'buyer', 'recipient', 'address', 'instructions', 'delivery_cents']) if (stable(draft[key]) !== stable(activeOrder[key])) changes[key] = draft[key];
  if (draft.delivery_tracking_url !== (activeOrder.delivery_tracking_url || '')) changes.delivery_tracking_url = draft.delivery_tracking_url;
  const items = draft.items.map(({ product_id, quantity, selections }) => ({ product_id, quantity, selections }));
  const originals = activeOrder.items.map(item => ({ product_id: item.product_id, quantity: item.quantity, selections: item.selections || {} }));
  if (stable(items) !== stable(originals)) changes.items = items;
  return changes;
}
function validateEdit() {
  if (editDraft.method === 'delivery') deliveryTrackingUrlForSave(editDraft.delivery_tracking_url || '');
  if (!editDraft.items.length) throw new Error('An order must contain at least one product. Use cancellation to close the order.');
  for (const item of editDraft.items) {
    if (item.preserve_configuration) continue;
    const product = state.products.find(p => p.id === item.product_id);
    for (const group of product?.option_groups || []) {
      if (Object.values(item.selections[group.id] || {}).reduce((sum, count) => sum + Number(count), 0) !== group.required_count) throw new Error(`${product.name}: select exactly ${group.required_count} choices for ${group.label} per unit.`);
    }
  }
  const socialError = socialContactMessage(editDraft.buyer.social_platform, editDraft.buyer.social_username, { required: false });
  if (socialError) throw new Error(socialError);
}
function updateEditPreview() {
  const subtotal = editDraft.items.reduce((sum, item) => sum + editItemPrice(item) * item.quantity, 0);
  const discount = savedPromoDiscount(subtotal);
  const fee = editDraft.method === 'pickup' ? 0 : editDraft.delivery_cents;
  editDraft.items.forEach((item, index) => {
    const card = $(`[data-edit-item="${index}"]`, modal);
    const price = editItemPrice(item);
    $(`#edit-price-${index}`, card).textContent = `${money(price)} each${item.quantity > 1 ? ' · ' + money(price * item.quantity) + ' total' : ''}`;
    $('[data-delta="-1"]', card).disabled = item.quantity <= 1;
    $('[data-delta="1"]', card).disabled = item.quantity >= 9999;
  });
  const count = editDraft.items.reduce((total, item) => total + (item.quantity || 0), 0);
  $('#edit-item-count').textContent = `(${count})`;
  $('#edit-totals').innerHTML = totals({ ...activeOrder, subtotal_cents: subtotal, discount_cents: discount, delivery_cents: fee, total_cents: subtotal - discount + fee });
}

function stable(value) {
  if (Array.isArray(value)) return JSON.stringify(value.map(v => JSON.parse(stable(v))));
  if (value && typeof value === 'object') return JSON.stringify(Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined && v !== null && v !== '').sort(([a], [b]) => a.localeCompare(b)).map(([key, val]) => [key, JSON.parse(stable(val))])));
  return JSON.stringify(value ?? null);
}

function validDateList(value, title) {
  const dates = [...new Set(list(value))];
  if (dates.some(date => !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(new Date(`${date}T12:00:00Z`).getTime()) || new Date(`${date}T12:00:00Z`).toISOString().slice(0, 10) !== date)) throw new Error(`${title}: a selected date is invalid. Reload shop settings and select the date again.`);
  return dates.sort();
}
function orderMutationPayload(extra = {}) {
  return { order_id: activeOrder.id, revision: activeOrder.revision, idempotency_key: uid(), ...extra };
}
async function updateActive(action, payload, { preserveScroll = false, message } = {}) {
  const result = await api(action, payload);
  activeOrder = result;
  await refresh();
  renderOrderDialog({ preserveScroll });
  toast(message || (action === 'reopen_order' ? 'Returned to paid, pending fulfillment. You can edit the order again.' : 'Order updated.'));
}
async function loadTeam() {
  if (!state.connected) return;
  state.staff = await api('list_staff');
  render();
}
const deletingProducts = new Set();
async function deleteProduct(button, id) {
  if (!state.connected || state.role !== 'owner') throw new Error('Only the owner can delete products.');
  if (deletingProducts.has(id)) return;
  const product = state.products.find(p => p.id === id);
  if (!product) throw new Error('Product not found. Refresh Products and try again.');
  const expected = clone(product);
  deletingProducts.add(id);
  try {
    if (!await confirmDialog(`Delete “${product.name}”? This permanently removes the product and its daily quantities. Products used in orders cannot be deleted; hide them instead.`, {
      title: 'Delete product?', confirmLabel: 'Delete product', cancelLabel: 'Keep product', danger: true,
      parentDialog: modal.open ? modal : undefined,
    })) return;
    button.disabled = true;
    await api('delete_product', { id, expected_product: expected });
    state.products = state.products.filter(p => p.id !== id);
    state.inventory = state.inventory.filter(row => row.product_id !== id);
    delete state.inventoryDrafts[id];
    if (modal.open && productDraft?.id === id && $('[data-form="product"]', modal)) {
      await closeDialog(); productDraft = null;
    }
    render(); toast('Product deleted.');
  } finally { deletingProducts.delete(id); button.disabled = false; }
}

async function onAction(button) {
  if (button.disabled || productUpload) return;
  const action = button.dataset.action;
  const id = button.dataset.id;
  const index = Number(button.dataset.index);
  if (catalogOrder && action !== 'close-dialog' && !await leaveCatalogEditor()) return;
  switch (action) {
    case 'skip-failed-product-photo': captureProduct(); productPhotoError=''; renderProductDialog({preserveScroll:true}); break;
    case 'acknowledge-email-alert': {
      const row = state.email_status.find(item => item.id === id);
      if (!row || row.alert_acknowledged) break;
      button.disabled = true;
      try {
        const result = await api('acknowledge_email_alert', { id, attempts: row.attempts, status: row.status, last_error: row.last_error });
        Object.assign(row, result);
        const card = $('#email-delivery');
        if (card) {
          const top = card.getBoundingClientRect().top, scroll = window.scrollY;
          card.outerHTML = emailStatusCard();
          window.scrollTo({top:scroll + $('#email-delivery').getBoundingClientRect().top - top,behavior:'instant'});
          ($('#email-delivery [data-action="acknowledge-email-alert"]') || $('#email-delivery h2'))?.focus({preventScroll:true});
        }
        toast('Alert acknowledged. Email records and scheduled retries are unchanged.');
      } finally { button.disabled = false; }
      break;
    }
    case 'unlimit-quantity': state.inventoryDrafts[id] = ''; updateInventoryProducts(); $(`[data-quantity-id="${CSS.escape(id)}"]`)?.focus(); break;
    case 'reset-quantities': state.inventoryDrafts = {}; updateInventoryProducts(); break;
    case 'close-dialog': await closeDialog(); break;
    case 'refresh': await Promise.all([refresh(), visitorPoller.refresh()]); toast('Dashboard refreshed.'); break;
    case 'upcoming': state.selectedOrderId=null;state.orderView='all';state.filters={search:'',payment:'',fulfillment:'',date:'',method:'',refund:'',upcoming:true};state.printSelection.clear();state.view='orders';render();break;
    case 'clear-filters': state.filters = { search: '', payment: '', fulfillment: '', date: '', method: '', refund: '', upcoming: false }; state.printSelection.clear(); render(); break;
    case 'clear-print-selection': state.printSelection.clear(); syncOrderPrintSelection(); break;
    case 'print-selected-orders': {
      const ids = filteredOrders().filter(order => state.printSelection.has(order.id)).map(order => order.id);
      if (ids.length) await printOrderSlips(() => loadPrintOrders(ids), { products: state.products, settings: state.settings });
      break;
    }
    case 'clear-product-filters':
      state.orderView='all';state.selectedOrderId=null;
if(location.hash==='#orders')state.view='orders';
state.productFilters = { search: '', status: '', category: '' };
      $$('[data-product-filter]').forEach(control => { control.value = ''; });
      updateProductResults(); $('#product-search').focus(); break;
    case 'new-product': openProduct(); break;
    case 'edit-product': openProduct(id); break;
    case 'duplicate-product': duplicateProduct(id); break;
    case 'delete-product': await deleteProduct(button, id); break;
    case 'categories': categoriesDialog(); break;
    case 'reorder-products': if (!ownerLocked()) catalogOrderDialog('products'); break;
    case 'new-category': categoryDialog(); break;
    case 'edit-category': categoryDialog(id); break;
    case 'delete-category': showDialog('Remove category', `<form data-form="delete-category" data-id="${esc(id)}">${formError}<p class="muted">Remove this category? Products remain in your catalog. Those with no other category become Uncategorized.</p>${actions('Remove category')}</form>`); break;
    case 'add-group': captureProduct(); productDraft.option_groups.push({ id: uid(), label: '', required_count: 1, choices: [{ id: uid(), label: '', surcharge_cents: 0, active: true }] }); renderProductDialog({ preserveScroll: true, focusSelector: `[name="group_label_${productDraft.option_groups.length - 1}"]` }); break;
    case 'remove-group': captureProduct(); productDraft.option_groups.splice(index, 1); renderProductDialog({ preserveScroll: true, focusSelector: productDraft.option_groups.length ? `[name="group_label_${Math.min(index, productDraft.option_groups.length - 1)}"]` : '[data-action="add-group"]' }); break;
    case 'add-choice': captureProduct(); productDraft.option_groups[index].choices.push({ id: uid(), label: '', surcharge_cents: 0, active: true }); renderProductDialog({ preserveScroll: true, focusSelector: `[name="choice_label_${index}_${productDraft.option_groups[index].choices.length - 1}"]` }); break;
    case 'remove-choice': {
      captureProduct(); const group = Number(button.dataset.group), choices = productDraft.option_groups[group].choices; choices.splice(index, 1);
      renderProductDialog({ preserveScroll: true, focusSelector: choices.length ? `[name="choice_label_${group}_${Math.min(index, choices.length - 1)}"]` : `[data-action="add-choice"][data-index="${group}"]` }); break;
    }
    case 'remove-photo': captureProduct(); productDraft.photos.splice(index, 1); renderProductDialog({ preserveScroll: true }); break;
    case 'new-zone': zoneDialog(); break;
    case 'edit-zone': zoneDialog(id); break;
    case 'new-promo': promoDialog(); break;
    case 'edit-promo': promoDialog(id); break;
    case 'delete-promo': deletePromoDialog(id); break;
    case 'load-team': await loadTeam(); break;
    case 'order-view': state.selectedOrderId=null;state.orderView=button.dataset.orderView;state.filters={search:'',payment:'',fulfillment:'',date:'',method:'',refund:'',upcoming:false};state.printSelection.clear();state.view='orders';render();break;
    case 'select-order': selectQuickOrder(id);break;
    case 'close-quick-order': closeQuickOrder();break;
    case 'quick-order': await quickOrderAction(id,button.dataset.intent);break;
    case 'open-order': await openOrder(id); break;
    case 'back-order': renderOrderDialog(); break;
    case 'send-pickup-reminder': {
      const orderId = activeOrder.id;
      button.dataset.requestKey ||= uid();
      button.disabled = true; button.textContent = 'Queuing reminder…';
      try {
        const result = await api('send_pickup_reminder', { order_id: orderId, revision: activeOrder.revision, idempotency_key: button.dataset.requestKey });
        if (activeOrder?.id === orderId) {
          activeOrder = result;
          if (modal.open) renderOrderDialog({ preserveScroll: true });
        }
        toast(result.pickup_reminder?.status === 'sent' ? 'This reminder has already been sent.' : 'Pickup reminder queued for email delivery.');
      } finally { button.disabled = false; button.textContent = 'Send pickup reminder'; }
      break;
    }
    case 'refresh-pickup-reminder': {
      const orderId = activeOrder.id;
      const result = await api('get_order', { order_id: orderId });
      if (activeOrder?.id === orderId) {
        activeOrder = result;
        if (modal.open) renderOrderDialog({ preserveScroll: true });
      }
      break;
    }
    case 'payment-approve': orderActionDialog('approve_payment'); break;
    case 'payment-reject': orderActionDialog('reject_payment'); break;
    case 'cancel-order': orderActionDialog('cancel_order'); break;
    case 'reopen-order': orderActionDialog('reopen_order'); break;
    case 'refund-label': orderActionDialog('set_refund_label'); break;
    case 'fulfill-order': {
      if (!isActiveFulfillment(activeOrder)) { toast('This order is closed.'); break; }
      const status = $('#next-fulfillment').value;
      if (status === activeOrder.fulfillment_status) { toast('This order already has that fulfillment status.'); break; }
      await updateActive('set_fulfillment', orderMutationPayload({ status })); break;
    }
    case 'view-proof': {
      button.disabled = true;
      try {
        const response = await api('proof_url', { order_id: activeOrder.id });
        const url = typeof response === 'string' ? response : response.url;
        if (!/^https:\/\//.test(url || '')) throw new Error('The proof service did not return a valid private viewing link.');
        $('#proof-viewer').innerHTML = `<div style="margin-top:14px"><img class="proof-image" src="${esc(url)}" alt="Submitted payment proof" referrerpolicy="no-referrer"><p class="proof-note">Private viewing link expires in five minutes. Refresh this view if the image no longer loads.</p></div>`;
      } finally { button.disabled = false; }
      break;
    }
    case 'edit-order': startEditOrder(); break;
    case 'edit-contact': contactDialog(); break;
    case 'edit-order-pane': showEditPane(button.dataset.pane); break;
    case 'change-edit-options': {
      captureEdit();
      const item = editDraft.items[index];
      const product = state.products.find(p => p.id === item.product_id);
      item.preserve_configuration = false;
      item.selections = newSelections(product);
      renderEditItems();
      $(`[data-edit-item="${index}"]`, modal).focus();
      break;
    }
    case 'add-edit-item': addEditProduct(id); break;
    case 'edit-item-quantity': {
      const quantity = $(`[name="qty_${index}"]`, modal);
      const next = Number(quantity.value) + Number(button.dataset.delta);
      if (Number.isInteger(next) && next >= 1 && next <= 9999) {
        quantity.value = String(next);
        quantity.dispatchEvent(new Event('input', { bubbles: true }));
      }
      break;
    }
    case 'remove-edit-item': {
      captureEdit();
      editDraft.items.splice(index, 1);
      renderEditItems();
      break;
    }
    case 'pos-open-order': state.posOrderId=activeOrder.id;modal.close();state.view='pos';render();break;
    case 'print-order': await printOrderSlips(activeOrder, { products: state.products, settings: state.settings }); break;
    case 'export-orders': exportOrders(); break;
  }
}
function csvCell(value) {
  let text = String(value ?? '');
  if (/^[\s]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}
function exportOrders() {
  const orders = filteredOrders();
  if (!orders.length) { toast('There are no matching orders to export.'); return; }
  const rows = [['Order reference', 'Placed at (Asia/Manila)', 'Fulfillment date', 'Method', 'Payment status', 'Fulfillment status', 'Refund label', 'Buyer name', 'Buyer email', 'Buyer phone', 'Recipient name', 'Recipient phone', 'Address', 'Items', 'Subtotal PHP', 'Discount PHP', 'Delivery PHP', 'Current total PHP', 'Originally approved PHP', 'Payment reference', 'Instructions']];
  orders.forEach(o => rows.push([o.reference, dateTime(o.created_at), o.fulfillment_date, label(o.method), label(displayPaymentStatus(o)), label(fulfillmentStatus(o)), o.refund_label ? 'Yes' : 'No', o.buyer?.name, o.buyer?.email, o.buyer?.phone, o.recipient?.name, o.recipient?.phone, [o.address?.line1, o.address?.line2, o.address?.locality, o.address?.postal_code].filter(Boolean).join(', '), o.items.map(item => `${item.name} × ${item.quantity}${selectionText(item) ? ` (${selectionText(item)})` : ''}`).join('; '), amount(o.subtotal_cents), amount(o.discount_cents), amount(o.delivery_cents), amount(o.total_cents), o.paid_amount_cents == null ? '' : amount(o.paid_amount_cents), o.payment_reference, o.instructions]));
  const blob = new Blob(['\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a'); link.href = url; link.download = `tlb-orders-${manilaDate()}.csv`; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

document.addEventListener('click', async event => {
  const view = event.target.closest('[data-view]');
  if(view && $('#pos-manager')?.dataset.busy==='true'){toast('Please wait until the POS save is confirmed.');return;}
  if(view && $('#pos-manager')?.dataset.dirty==='true'&&!await confirmDialog('Your unsaved POS changes will be lost.',{title:'Leave point of sale?',confirmLabel:'Discard changes',cancelLabel:'Keep editing'}))return;
  if(view){const newsletterEditor=$('#voucher-manager')||$('#newsletter-manager')||$('#newsletter-offer-manager');if(newsletterEditor?.dataset.busy==='true'){toast('Please wait for the newsletter update to finish.');return;}if(newsletterEditor?.dataset.dirty==='true'&&!await confirmDialog('Your unsaved newsletter changes will be lost.',{title:'Discard newsletter changes?',confirmLabel:'Discard changes',cancelLabel:'Keep editing',danger:true}))return;}
  if(view&&$('#maintenance-manager')?.dataset.busy==='true'){toast('Please wait for maintenance settings to finish saving.');return;}
  if(view && $('#payment-options-editor')?.dataset.busy==='true'){toast('Please wait for the settings save to finish.');return;}
  if(view && $('#payment-options-editor')?.dataset.dirty==='true'&&!await confirmDialog('Your unsaved payment options will be lost.',{title:'Discard payment changes?',confirmLabel:'Discard changes',cancelLabel:'Keep editing',danger:true}))return;
  if(view && $('#homepage-manager')?.dataset.busy==='true'){toast('Please wait for the website content update to finish.');return;}
  if(view && $('#homepage-manager')?.dataset.dirty==='true'&&!await confirmDialog('Your unsaved website content changes will be lost.',{title:'Discard website content changes?',confirmLabel:'Discard changes',cancelLabel:'Keep editing',danger:true}))return;
  if(view && $('#academy-manager')?.dataset.busy==='true'){toast('Please wait for the Academy update to finish.');return;}
  if(view && $('#academy-manager')?.dataset.dirty==='true'&&!await confirmDialog('Your unsaved Academy changes will be lost.',{title:'Discard your changes?',confirmLabel:'Discard changes',cancelLabel:'Keep editing',danger:true}))return;
  if (view && $('#accounting-manager')?.dataset.busy === 'true') { toast('Please wait for the accounting update to finish.'); return; }
  if (view && $('#accounting-manager')?.dataset.dirty === 'true' && !await confirmDialog('Your unsaved accounting entry will be lost.',{title:'Discard your changes?',confirmLabel:'Discard changes',cancelLabel:'Keep editing',danger:true})) return;
  if (view && $('#gallery-manager')?.dataset.busy === 'true') { toast('Please wait for the gallery operation to finish.'); return; }
  if (view && $('#party-cart-photo-manager')?.dataset.busy === 'true') { toast('Please wait for the photo operation to finish.'); return; }
  if (view && $('#party-cart-photo-manager')?.dataset.dirty === 'true' && !await confirmDialog('Your unsaved photo changes will be lost.',{title:'Discard your changes?',confirmLabel:'Discard changes',cancelLabel:'Keep editing',danger:true})) return;
  if (view && $('#party-package-manager')?.dataset.busy === 'true') { toast('Please wait for the package operation to finish.'); return; }
  if (view && $('#party-package-manager')?.dataset.dirty === 'true' && !await confirmDialog('Your unsaved package changes will be lost.',{title:'Discard your changes?',confirmLabel:'Discard changes',cancelLabel:'Keep editing',danger:true})) return;
  if (view && (view.dataset.view === 'checklist' || location.hash === '#checklist')) {
    const url = new URL(location.href);
    url.hash = view.dataset.view === 'checklist' ? 'checklist' : '';
    history.replaceState(history.state, '', url);
  }
  if (view) { if(view.dataset.view==='orders')state.selectedOrderId=null;state.view = view.dataset.view; render(); if (state.view === 'analytics' && state.connected) { try { await refresh(); } catch (error) { toast('Analytics could not refresh. The last loaded figures are shown. ' + error.message, 'error'); } } if (state.view === 'team' && state.connected && state.role === 'owner') { try { await loadTeam(); } catch (error) { toast(error.message, 'error'); } } return; }
  const button = event.target.closest('[data-action]');
  if (!button) {
    const row=event.target.closest('#order-table [data-order-row]');
    if(row&&!event.target.closest('a,button,input,select,textarea,label,[contenteditable]')&&!window.getSelection()?.toString())selectQuickOrder(row.dataset.orderRow);
    return;
  }
  event.preventDefault();
  if (button.dataset.busy === 'true') return;
  button.dataset.busy = 'true';
  try { await onAction(button); } catch (error) { toast(error.message || 'Something went wrong. Please try again.', 'error'); } finally { button.dataset.busy = 'false'; }
});
document.addEventListener('input', event => {
  const target = event.target;
  if (target.hasAttribute('data-quantity-id')) {
    const id = target.dataset.quantityId;
    state.inventoryDrafts[id] = target.value;
    target.placeholder = 'No limit';
    $('[data-quantity-status]', target.closest('[data-quantity-product]')).textContent = quantityStatus(quantitySelection(id, state.inventoryDates, state.inventory, state.inventoryDrafts), state.inventoryDates);
    $('#quantity-save-summary').textContent = inventorySaveSummary();
  }
  if (target.hasAttribute('data-edit-product-search')) {
    $('#edit-product-results').innerHTML = editCatalogMarkup(target.value);
    return;
  }
  if (target.closest('[data-form="order-edit"]')) $('#edit-save-notice').innerHTML = '';
  if (target.dataset.productFilter === 'search') {
    state.productFilters.search = target.value;
    updateProductResults();
    return;
  }
  if (target.dataset.filter) {
    state.printSelection.clear();
    state.filters[target.dataset.filter] = target.type === 'checkbox' ? target.checked : target.value;
    updateOrderResults();
  }
  if (target.hasAttribute('data-edit-value') && editDraft) { captureEdit(); updateEditPreview(); }
});
document.addEventListener('change', async event => {
  const target = event.target;
  try {
    if (target.id === 'select-print-orders') {
      filteredOrders().forEach(order => target.checked ? state.printSelection.add(order.id) : state.printSelection.delete(order.id));
      syncOrderPrintSelection(); return;
    }
    if (target.hasAttribute('data-print-order')) {
      if (target.checked) state.printSelection.add(target.dataset.printOrder);
      else state.printSelection.delete(target.dataset.printOrder);
      syncOrderPrintSelection(); return;
    }
    if (target.id === 'promo-status-filter') {
      state.promoFilter = target.value;
      syncPromoStatuses();
      return;
    }
    if (target.dataset.productFilter && target.tagName === 'SELECT') {
      state.productFilters[target.dataset.productFilter] = target.value;
      updateProductResults();
      return;
    }
    if (target.name === 'social_platform' && target.closest('[data-form="order-edit"], [data-form="order-contact"]')) {
      syncAdminSocial(target.form);
      if (target.closest('[data-form="order-edit"]')) $('#edit-save-notice').innerHTML = '';
    }
    if (target.id === 'analytics-period') {
      const period = target.value;
      const previousRange = state.analyticsFilter.period === 'custom' ? state.analyticsFilter : analyticsDateRange(state.analyticsFilter.period, manilaDate());
      state.analyticsFilter = { period, ...(period === 'custom' ? { start: previousRange.start || manilaDate(), end: previousRange.end || manilaDate() } : analyticsDateRange(period, manilaDate())) };
      render(); $('#analytics-period')?.focus();
      return;
    }
    if (target.name === 'inventory_dates') { state.inventoryDates = calendarDates(target.value); updateInventoryProducts(); }
    if (target.id === 'promo-kind') {
      target.form.elements.namedItem('cap').disabled = target.value !== 'percent';
      const value = $('#promo-value');
      value.previousSibling.textContent = target.value === 'percent' ? 'Discount percentage' : 'Discount · PHP';
      value.value = ''; value.min = target.value === 'percent' ? '1' : '.01'; value.step = target.value === 'percent' ? '1' : '.01';
      if (target.value === 'percent') value.max = '100'; else value.removeAttribute('max');
    }
    if (target.id === 'product-photos') {
      if (productUpload) return;
      captureProduct();
      const files = [...target.files];
      if (!files.length) return;
      if (files.length + productDraft.photos.length > 12) throw new Error('Use up to 12 photos per product.');
      const form = target.closest('form');
      const errorBox = $('.form-error', form); errorBox.textContent = '';
      const draft = productDraft, buttons = [...form.querySelectorAll('button'), $('#dialog-close')].map(button=>[button,button.disabled]);
      productUpload = {draft,form}; productPhotoError=''; form.dataset.busy='true'; target.disabled = true;
      buttons.forEach(([button])=>button.disabled=true);
      let currentFile;
      try {
        for (const file of files) {
          currentFile=file;
          toast(`Preparing ${file.name}…`);
          $('#product-photo-status').textContent=`Preparing ${file.name}…`;
          const prepared = await prepareProductImage(file);
          toast(`Uploading ${prepared.name}…`);
          $('#product-photo-status').textContent=`Uploading ${prepared.name}…`;
          const result = await upload(prepared, { kind: 'product' });
          if (!safeImage(result.url)) throw new Error('The upload service did not return a valid image URL.');
          if (productDraft !== draft || !form.isConnected) throw new Error('The product editor changed. Open the product and retry the photo.');
          draft.photos.push(result.url);
        }
        toast('Photos uploaded. Save the product to publish your changes.');
      } catch (error) { productPhotoError=`${currentFile?.name || 'Photo'} was not uploaded. ${error.message} Choose the failed photo again to retry, or explicitly continue without it.`; }
      finally {
        if (productDraft === draft && form.isConnected) captureProduct();
        productUpload=null;form.dataset.busy='false';buttons.forEach(([button,disabled])=>button.disabled=disabled);target.disabled=false;
        if (productDraft === draft && form.isConnected) renderProductDialog({preserveScroll:true,focusSelector:productPhotoError?'#product-photo-status':undefined});
      }
    }
    if (target.id === 'edit-method') {
      captureEdit();
      const delivery = editDraft.method === 'delivery';
      const fields = $('#edit-delivery', target.form);
      fields.hidden = !delivery;
      if (delivery) fields.open = true;
      for (const field of $$('[data-edit-delivery-required]', fields)) field.required = delivery;
      $('[data-edit-tracking-field]', fields).innerHTML = delivery ? trackingField(editDraft.delivery_tracking_url) : '';
      editDraft.delivery_cents = delivery ? state.zones.find(zone => zone.active && zone.localities.includes(editDraft.address.locality))?.fee_cents || 0 : 0;
      $('[name="delivery_fee"]', target.form).value = amount(editDraft.delivery_cents);
      updateEditPreview();
    }
    if (target.id === 'edit-locality') {
      captureEdit();
      editDraft.delivery_cents = state.zones.find(zone => zone.active && zone.localities.includes(target.value))?.fee_cents || 0;
      $('[name="delivery_fee"]', target.form).value = amount(editDraft.delivery_cents); updateEditPreview();
    }
  } catch (error) { toast(error.message, 'error'); }
});

document.addEventListener('submit', async event => {
  const analyticsForm = event.target.closest('#analytics-filters');
  if (analyticsForm) {
    event.preventDefault();
    const start = fieldValue(analyticsForm, 'start');
    const end = fieldValue(analyticsForm, 'end');
    if (!analyticsForm.reportValidity()) return;
    if (!start || !end || end > manilaDate() || buildAnalytics([], { start, end, today: manilaDate() }).invalidRange) {
      $('#analytics-filter-error').textContent = 'Choose valid dates, with the end on or after the start and no later than today.';
      return;
    }
    state.analyticsFilter = { period: 'custom', start, end };
    render(); $('#analytics-period')?.focus();
    return;
  }
  const form = event.target.closest('form[data-form]');
  if (!form) return;
  event.preventDefault();
  if (form.dataset.busy === 'true') return;
  const errorBox = $('.form-error', form);
  errorBox.textContent = '';
  if (!state.connected) { errorBox.textContent = 'Complete backend setup and sign in as an authorized team member before saving.'; return; }
  if (!form.reportValidity()) return;
  form.dataset.busy = 'true';
  const submit = $('button[type="submit"]', form); const previousText = submit.textContent;
  submit.disabled = true; submit.textContent = 'Saving…';
  try {
    await submitForm(form);
  } catch (error) {
    errorBox.textContent = error.message || 'Your changes could not be saved. Please try again.';
    errorBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  } finally { form.dataset.busy = 'false'; submit.disabled = false; submit.textContent = previousText; }
});
async function submitForm(form) {
  const type = form.dataset.form;
  switch (type) {
    case 'product': {
      if (productUpload) throw Error('Wait for the photos to finish uploading.');
      if (productPhotoError) throw Error('A photo has not uploaded. Retry it or choose Continue without the failed photo.');
      captureProduct();
      if (productDraft.allow_same_day && productDraft.lead_days !== 0) throw new Error('Same-day orders require 0 full production days. Set full production days to 0, or turn off Allow same-day orders.');
      if (productDraft.label.enabled && !productDraft.label.text) throw new Error('Enter text for your product label, or turn the label off.');
      if (productDraft.option_groups.some(group => !group.choices.length || !group.choices.some(choice => choice.active))) throw new Error('Every option group needs at least one available choice.');
      await api('save_product', { product: productDraft, preserve_order: true });
      const copied=!!productCopySource,published=productDraft.active;closeDialog(); await refresh(); toast(copied?(published?'Product copy published.':'Unpublished copy saved. Turn on Show this product in the shop when ready.'):'Product saved.'); break;
    }
    case 'category': await api('save_category', { category: { ...(form.dataset.id ? { id: form.dataset.id } : {}), name: fieldValue(form, 'name') }, preserve_order: true }); closeDialog(); await refresh(); toast('Category saved.'); break;
    case 'delete-category': await api('delete_category', { id: form.dataset.id }); closeDialog(); await refresh(); toast('Category removed. Products are preserved.'); break;
    case 'zone': {
      const localities = [...new Set(list(fieldValue(form, 'localities')))];
      if (!localities.length) throw new Error('Add at least one covered city / barangay location.');
      await api('save_zone', { zone: { ...(form.dataset.id ? { id: form.dataset.id } : {}), name: fieldValue(form, 'name'), description: fieldValue(form, 'description'), localities, fee_cents: cents(fieldValue(form, 'fee')), active: fieldChecked(form, 'active') } });
      closeDialog(); await refresh(); toast('Delivery zone saved.'); break;
    }
    case 'inventory': {
      const rows = quantitySaveRows(state.products, state.inventory, state.inventoryDates, state.inventoryDrafts, manilaDate());
      const dateCount = state.inventoryDates.length;
      if (!rows.length) { state.inventoryDrafts = {}; state.inventoryDates = []; render(); toast('Quantities are already up to date.'); break; }
      const controls = [...$$('input, button, textarea', form), ...$$('[data-view]')].filter(control => !control.disabled);
      controls.forEach(control => { control.disabled = true; });
      try {
        state.inventory = await api('save_inventory', { rows });
        state.inventoryDrafts = {};
        state.inventoryDates = [];
        render(); toast(`Quantities saved for ${dateCount} selected date${dateCount === 1 ? '' : 's'}.`);
      } finally { controls.forEach(control => { control.disabled = false; }); }
      break;
    }
    case 'settings': {
      const settings = { ...state.settings };
      ['shop_name', 'contact_email', 'contact_phone', 'pickup_address', 'pickup_hours', 'pickup_instructions', 'site_url', 'delivery_window', 'pause_message', 'reminder_time'].forEach(key => { settings[key] = fieldValue(form, key); });
      Object.assign(settings,readPaymentSettings(form));
      settings.paused = fieldChecked(form, 'paused'); settings.reminders_enabled = fieldChecked(form, 'reminders_enabled'); settings.cutoff_time = fieldValue(form, 'cutoff_time') || null;
      settings.production_weekdays = $$('[name="production_weekdays"]:checked', form).map(field => Number(field.value));
      settings.fulfillment_weekdays = $$('[name="fulfillment_weekdays"]:checked', form).map(field => Number(field.value));
      if (!settings.production_weekdays.length || !settings.fulfillment_weekdays.length) throw new Error('Select at least one production weekday and one fulfillment weekday. Use the pause setting to close new orders temporarily.');
      settings.nonproduction_dates = validDateList(fieldValue(form, 'nonproduction_dates'), 'Non-production dates');
      settings.blocked_dates = validDateList(fieldValue(form, 'blocked_dates'), 'Blocked fulfillment dates');
      settings.delivery_blocked_dates = validDateList(fieldValue(form, 'delivery_blocked_dates'), 'Blocked delivery dates');
      const paymentEditor=$('#payment-options-editor');paymentEditor.dataset.busy='true';
      const settingsControls=$$('input,select,textarea,button',form).map(control=>[control,control.disabled]);settingsControls.forEach(([control])=>control.disabled=true);
      try { await api('save_settings', { settings }); paymentEditor.dataset.dirty='false'; await refresh(); toast('Shop settings saved.'); }
      finally { if(paymentEditor.isConnected)paymentEditor.dataset.busy='false'; settingsControls.forEach(([control,disabled])=>control.disabled=disabled); }
      break;
    }
    case 'delete-promo':
      await api('delete_promo', { id: form.dataset.id });
      state.promos = state.promos.filter(promo => promo.id !== form.dataset.id);
      closeDialog(); render(); toast('Promo code deleted. Existing orders are preserved.'); break;
    case 'promo': {
      const kind = fieldValue(form, 'kind');
      const expiry = new Date(fieldValue(form, 'expires_at') + ':00+08:00');
      if (Number.isNaN(expiry.getTime())) throw new Error('Enter a valid promo expiry date and time in Manila time.');
      const promo = { ...(form.dataset.id ? { id: form.dataset.id } : {}), code: fieldValue(form, 'code').toUpperCase(), kind, value: kind === 'percent' ? Number(fieldValue(form, 'value')) : cents(fieldValue(form, 'value')), min_subtotal_cents: cents(fieldValue(form, 'min_subtotal')), cap_cents: kind === 'percent' && fieldValue(form, 'cap') !== '' ? cents(fieldValue(form, 'cap')) : null, per_account_limit: Number(fieldValue(form, 'per_account_limit')), global_limit: Number(fieldValue(form, 'global_limit')), expires_at: expiry.toISOString(), active: fieldChecked(form, 'active') };
      await api('save_promo', { promo }); closeDialog(); await refresh(); toast('Promo code saved.'); break;
    }
    case 'staff': await api('save_staff', { email: fieldValue(form, 'email'), role: fieldValue(form, 'role') }); await loadTeam(); toast('Team access updated.'); break;
    case 'staff-note': await updateActive('add_staff_note', orderMutationPayload({ note: fieldValue(form, 'note') })); break;
    case 'order-progress': {
      const next=orderNextStep(activeOrder);
      if(next.action!=='progress'||next.status!==form.dataset.status)throw Error('Order progress changed. Reopen the order and try again.');
      await updateActive('set_fulfillment',orderMutationPayload({status:next.status}));break;
    }
    case 'order-action': {
      const operation = form.dataset.operation;
      const payload = orderMutationPayload({ reason: fieldValue(form, 'reason') });
      if (operation === 'cancel_order') payload.restore_stock = activeOrder.payment_status === 'paid' ? fieldChecked(form, 'restore_stock') : true;
      if (operation === 'set_refund_label') {
        payload.enabled = !activeOrder.refund_label;
        if (payload.enabled) {
          payload.cancel_fulfillment = true;
          if (form.elements.namedItem('restore_stock')) payload.restore_stock = fieldChecked(form, 'restore_stock');
        }
      }
      await updateActive(operation, payload); break;
    }
    case 'delivery-tracking': {
      if (!canEditDeliveryTracking(activeOrder)) throw new Error('Tracking is available for active website delivery orders.');
      const tracking = deliveryTrackingUrlForSave(fieldValue(form, 'delivery_tracking_url'));
      if (tracking === (activeOrder.delivery_tracking_url || '')) {
        toast('Tracking link is up to date.');
        break;
      }
      await updateActive('edit_order', orderMutationPayload({
        changes: { delivery_tracking_url: tracking },
        reason: tracking ? 'Update courier tracking link' : 'Remove courier tracking link',
      }), { preserveScroll: true, message: tracking ? 'Tracking link saved.' : 'Tracking link removed.' });
      break;
    }
    case 'order-contact': {
      const buyer = { ...activeOrder.buyer, name: fieldValue(form, 'buyer_name'), email: fieldValue(form, 'buyer_email'), phone: fieldValue(form, 'buyer_phone'), social_platform: fieldValue(form, 'social_platform'), social_username: fieldValue(form, 'social_username') };
      const socialError = socialContactMessage(buyer.social_platform, buyer.social_username, { required: false });
      if (socialError) throw new Error(socialError);
      const changes = { buyer, instructions: fieldValue(form, 'instructions') };
      if (activeOrder.method === 'delivery') { changes.recipient = { ...activeOrder.recipient, name: fieldValue(form, 'recipient_name'), phone: fieldValue(form, 'recipient_phone') }; const tracking = deliveryTrackingUrlForSave(fieldValue(form, 'delivery_tracking_url')); if (tracking !== (activeOrder.delivery_tracking_url || '')) changes.delivery_tracking_url = tracking; }
      await updateActive('edit_order', orderMutationPayload({ changes, reason: normalizeOrderEditReason(fieldValue(form, 'reason')) })); break;
    }
    case 'order-edit': {
      captureEdit(); validateEdit();
      const changes = editChanges();
      if (!Object.keys(changes).length) throw new Error('There are no changes to save.');
      const original = activeOrder;
      const reason = editDraft.reason;
      const submitted = stable({ changes, reason });
      const isCurrent = () => {
        if (!form.isConnected || !modal.open || activeOrder?.id !== original.id || activeOrder.revision !== original.revision) return false;
        captureEdit();
        return stable({ changes: editChanges(), reason: editDraft.reason }) === submitted;
      };
      const reviewOverrides = orderOverrideReview(editDraft, {parentDialog: modal, isCurrent, allowOverrides: state.role === 'owner'});
      const idempotencyKey = uid();
      // Hold this form steady during the server check; restore each control afterward.
      const controls = [...form.elements].map(control => [control, control.disabled]);
      controls.forEach(([control]) => { control.disabled = true; });
      try {
        const payload = await reviewOverrides(approval => prepareOrderSave({
          order: original, changes, reason, idempotencyKey,
          preview: request => api('preview_edit_order', {...request, ...approval}),
          isCurrent,
          onPreview: checked => {
            $('#edit-totals').innerHTML = totals({ ...original, ...checked });
            $('#edit-save-notice').innerHTML = `${checked.method === 'delivery' && checked.delivery_zone_description ? `<section class="detail-section"><h3>Delivery notes${checked.delivery_zone_name ? ` · ${esc(checked.delivery_zone_name)}` : ''}</h3><p class="zone-description">${esc(checked.delivery_zone_description)}</p></section>` : ''}`;
          },
          confirmTotalChange: details => confirmOrderTotalChange(details, { money, parentDialog: modal }),
        }));
        const saved = payload && await reviewOverrides(async approval => {
          await updateActive('edit_order', {...payload, ...approval});
          return true;
        });
        if (!saved && isCurrent()) {
          $('#edit-save-notice').insertAdjacentHTML('beforeend', '<p class="notice">Changes have not been saved. You can keep editing or go back to the order.</p>');
        }
      } catch (error) {
        if (error.message?.includes('Prices changed since the amendment preview')) throw new Error('Prices or delivery details changed while saving. Click Save changes again to check the latest total.');
        throw error;
      } finally { controls.forEach(([control, disabled]) => { control.disabled = disabled; }); }
      break;
    }
  }
}

async function init() {
  await ready;
  if (!configured) { $('#shop-status').textContent = 'Draft · setup pending'; render(); return; }
  try {
    if (!auth) throw new Error('The account service could not be initialized. Check the public backend configuration.');
    const { data, error } = await auth.getSession();
    if (error) throw error;
    if (!data.session) {
      $('#shop-status').textContent = 'Staff sign-in required';
      $('#workspace').innerHTML = heading('Welcome to the kitchen', 'Sign in with your authorized owner or staff account.') + `<section class="panel">${empty('Your dashboard is private', 'Only an owner or authorized staff member can access shop administration.', '<a class="button" href="'+staffSignInUrl()+'">Sign in to manage the shop</a>')}</section>`;
      $('#admin-nav').hidden = true;
      $('#admin-nav-toggle').hidden = true;
      return;
    }
    await refresh();
    auth.onAuthStateChange(event => { if (event === 'SIGNED_OUT') { state.connected = false; visitorPoller.reset(); location.replace(staffSignInUrl()); } });
  } catch (error) {
    $('#shop-status').textContent = 'Dashboard unavailable';
    $('#admin-nav').hidden = true;
    $('#admin-nav-toggle').hidden = true;
    $('#workspace').innerHTML = heading('Dashboard access', 'Your shop information is protected.') + `<section class="panel"><p class="notice danger">${esc(error.message)}</p><p class="muted">Sign in using an authorized team account. For a new installation, follow the first-owner setup steps.</p><div class="row-actions"><a class="button" href="${staffSignInUrl()}">Open account</a><a class="button button-secondary" href="docs/SETUP.md" target="_blank" rel="noopener">Setup guide</a></div></section>`;
  }
}
init();
