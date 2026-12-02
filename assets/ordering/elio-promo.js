import { isPaymentClosed } from './refund-status.js?v=website-editor-20261127';

const boxPage = 'https://eliocheesecakes.com/order.html?utm_source=tlb_kitchen&utm_medium=referral&utm_campaign=meet_elio';
const arrow = '<span aria-hidden="true">↗</span>';

function boxLink(placement, label, className) {
  return `<a class="${className}" href="${boxPage}&amp;utm_content=${placement}#cheesecake-boxes" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">${label} ${arrow}<span class="sr-only"> (opens in a new tab)</span></a>`;
}

export function elioShopCard() {
  return `<section class="elio-shop-card" id="meet-elio" aria-labelledby="meet-elio-title">
    <div class="elio-shop-image"><img src="assets/img/brands/elio-cheesecake-box.webp" alt="An open ELIO gift box with three square Basque cheesecakes" width="1648" height="1134" loading="lazy" decoding="async"></div>
    <div class="elio-shop-copy">
      <p class="elio-overline">From the TLB Kitchen family</p>
      <h3 id="meet-elio-title">Meet ELIO</h3>
      <p>Our sister bakery makes little square Basque cheesecakes. Pick three flavors to share a box, or keep a favorite for yourself.</p>
      ${boxLink('shop_card', 'Explore ELIO’s boxes', 'elio-shop-link')}
    </div>
  </section>`;
}

export function elioPaidInvitation(order) {
  const received = Number(order.paid_amount_cents ?? order.total_cents) + Number(order.delivery_paid_cents ?? 0);
  if ((order.source ?? 'website') !== 'website' || order.payment_status !== 'paid' || isPaymentClosed(order)
    || received < order.total_cents || order.fulfillment_status === 'refunded'
    || (order.deferred_delivery && order.delivery_payment_status !== 'paid')) return '';
  return `<div class="elio-paid-invitation" id="elio-thank-you">
    <p>Love Basque cheesecake? Meet ELIO, our creamiest basque cheesecakes</p>
    ${boxLink('paid_order', 'See ELIO’s cheesecake boxes', 'elio-paid-link')}
  </div>`;
}
