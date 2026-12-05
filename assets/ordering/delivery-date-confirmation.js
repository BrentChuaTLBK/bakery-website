import {formatDate} from './client.js?v=approved-20261002-1';
import {confirmDialog} from './site-dialog.js?v=brand-20261001';

// Keep the confirmed exceptions with this draft through preview and save.
export function orderOverrideReview({method, fulfillment_date: date}, {parentDialog, isCurrent = () => true, allowOverrides = false} = {}) {
  const approval = allowOverrides ? {review_overrides:true} : {};
  return async function run(request) {
    while (true) {
      try {
        return await request({...approval});
      } catch (error) {
        // An older database still supports the closed-delivery-date confirmation.
        const closedDate = error.code === 'TLB01' ||
          error.message === 'This fulfillment date is closed to new delivery bookings. Confirm this date to continue.';
        if (closedDate && !approval.confirmed_delivery_date && method === 'delivery' && date) {
          if (!isCurrent()) return null;
          const accepted = await confirmDialog(
            `Delivery bookings are closed on ${formatDate(date)}. Accept delivery on that date for this order?`,
            {title: 'Use this closed delivery date?', confirmLabel: 'Use this date', cancelLabel: 'Keep editing', parentDialog}
          );
          if (!accepted || !isCurrent()) return null;
          approval.confirmed_delivery_date = date;
          continue;
        }
        if (error.code !== 'TLB04' || !allowOverrides) throw error;
        let restrictions;
        try { restrictions = JSON.parse(error.message); } catch { throw error; }
        if (!restrictions || Array.isArray(restrictions) || typeof restrictions !== 'object') throw error;
        const descriptions = Object.values(restrictions);
        if (!descriptions.length || descriptions.some(text => typeof text !== 'string') ||
            JSON.stringify(restrictions) === JSON.stringify(approval.confirmed_overrides)) throw error;
        if (!isCurrent()) return null;
        const accepted = await confirmDialog(
          'Allow these exceptions for this order?\n\n' + [...new Set(descriptions)].map(text => '• ' + text).join('\n'),
          {title: 'Confirm order overrides', confirmLabel: 'Confirm overrides', cancelLabel: 'Keep editing', parentDialog}
        );
        if (!accepted || !isCurrent()) return null;
        approval.confirmed_overrides = restrictions;
      }
    }
  };
}

export {orderOverrideReview as deliveryDateReview};
