import test from 'node:test';
import assert from 'node:assert/strict';
import {elioShopCard, elioPaidInvitation} from '../assets/ordering/elio-promo.js';

const paid = {source:'website', payment_status:'paid', fulfillment_status:'confirmed', total_cents:120000, paid_amount_cents:120000};

test('both ELIO links go to box selection and carry only their public referral tags', () => {
  for (const [placement, markup] of [['shop_card', elioShopCard()], ['paid_order', elioPaidInvitation({...paid, reference:'SAMPLE-PRIVATE', access_token:'sample-token'})]]) {
    const href = markup.match(/href="([^"]+)"/)[1].replaceAll('&amp;', '&');
    const url = new URL(href);
    assert.equal(url.origin + url.pathname + url.hash, 'https://eliocheesecakes.com/order.html#cheesecake-boxes');
    assert.deepEqual(Object.fromEntries(url.searchParams), {utm_source:'tlb_kitchen',utm_medium:'referral',utm_campaign:'meet_elio',utm_content:placement});
    assert.match(markup, /rel="noopener noreferrer"/);
    assert.doesNotMatch(markup, /sample-token|SAMPLE-PRIVATE/);
  }
});

test('only settled website orders display the paid invitation', () => {
  for (const change of [{payment_status:'awaiting_payment'}, {payment_status:'under_review'}, {fulfillment_status:'cancelled'},
    {fulfillment_status:'expired'}, {refund_label:true}, {source:'popup'}, {source:'direct_message'},
    {paid_amount_cents:100000}, {deferred_delivery:true,delivery_payment_status:'pending'}]) {
    assert.equal(elioPaidInvitation({...paid,...change}), '');
  }
  assert.ok(elioPaidInvitation({...paid, fulfillment_status:'completed'}));
  assert.ok(elioPaidInvitation({...paid, paid_amount_cents:null, source:undefined}));
});
