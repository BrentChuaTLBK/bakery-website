import {serverNow} from './server-clock.js';

function clockDigits(seconds) {
  const minutes = String(Math.floor(seconds / 60)).padStart(2, '0');
  return minutes + ':' + String(seconds % 60).padStart(2, '0');
}

export function paymentCountdownMarkup(deadline, formattedDeadline) {
  const remaining = Math.max(0, Math.ceil((deadline - serverNow()) / 1000));
  return `<div class="payment-countdown" data-payment-countdown>
    <div class="payment-countdown-heading">
      <strong data-countdown-label>Time left to pay</strong>
      <span class="payment-countdown-clock" role="timer" aria-live="off" aria-label="Time left in minutes and seconds" data-countdown-clock>${clockDigits(remaining)}</span>
    </div>
    <p>Pay and upload your receipt by <strong>${formattedDeadline}</strong> to keep your reservation.</p>
    <p class="payment-countdown-status" role="status" data-countdown-status></p>
  </div>`;
}

export function bindPaymentCountdown(element, deadline, onExpire) {
  const clock = element.querySelector('[data-countdown-clock]');
  const label = element.querySelector('[data-countdown-label]');
  const status = element.querySelector('[data-countdown-status]');
  let tick;
  let stopped = false;

  function stop() {
    stopped = true;
    clearTimeout(tick);
    document.removeEventListener('visibilitychange', update);
    window.removeEventListener('pageshow', update);
  }

  function update() {
    if (stopped) return;
    clearTimeout(tick);
    if (!element.isConnected) return stop();
    const left = deadline - serverNow();
    const seconds = Math.max(0, Math.ceil(left / 1000));
    const digits = clockDigits(seconds);
    if (clock.textContent !== digits) clock.textContent = digits;
    if (seconds === 0) {
      stop();
      element.dataset.urgent = 'true';
      label.textContent = 'Payment window ended';
      status.textContent = 'Checking your payment status…';
      onExpire();
      return;
    }
    const urgent = seconds <= 300;
    element.toggleAttribute('data-urgent', urgent);
    const message = urgent ? 'Five minutes or less remaining.' : '';
    if (status.textContent !== message) status.textContent = message;
    // Align with the saved deadline even when a background tab skips ticks.
    tick = setTimeout(update, Math.max(1, Math.ceil(left - (seconds - 1) * 1000)));
  }

  document.addEventListener('visibilitychange', update);
  window.addEventListener('pageshow', update);
  update();
  return stop;
}
