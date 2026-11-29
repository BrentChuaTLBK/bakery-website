import {formatDate} from './client.js?v=approved-20261002-1';
import {confirmDialog} from './site-dialog.js?v=brand-20261001';

// Keep one confirmation for the preview and save of this order draft.
export function deliveryDateReview({method, fulfillment_date: date}, {parentDialog, isCurrent = () => true} = {}) {
  let confirmed = false;
  return async function run(request) {
    try {
      return await request(confirmed ? {confirmed_delivery_date: date} : {});
    } catch (error) {
      // Older cached API clients expose the message without the database code.
      const needsConfirmation = error.code === 'TLB01' ||
        error.message === 'This fulfillment date is closed to new delivery bookings. Confirm this date to continue.';
      if (!needsConfirmation || confirmed || method !== 'delivery' || !date) throw error;
    }
    if (!isCurrent()) return null;
    const accepted = await confirmDialog(
      `Delivery bookings are closed on ${formatDate(date)}. Accept delivery on that date for this order?`,
      {title: 'Use this closed delivery date?', confirmLabel: 'Use this date', cancelLabel: 'Keep editing', parentDialog}
    );
    if (!accepted || !isCurrent()) return null;
    confirmed = true;
    return request({confirmed_delivery_date: date});
  };
}
