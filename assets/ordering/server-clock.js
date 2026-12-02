let serverTime = NaN;
let receivedAt = 0;
let receivedWallTime = 0;

export function recordServerTime(timestamp) {
  const time = Date.parse(timestamp);
  if (Number.isFinite(time)) {
    serverTime = time;
    receivedAt = performance.now();
    receivedWallTime = Date.now();
  }
}

export function serverNow() {
  return Number.isFinite(serverTime) ? serverTime + performance.now() - receivedAt : Date.now();
}

function resumeClock() {
  if (!Number.isFinite(serverTime)) return;
  const monotonic = performance.now();
  const wall = Date.now();
  // Some mobile browsers suspend the monotonic clock while the phone is asleep.
  serverTime += Math.max(monotonic - receivedAt, wall - receivedWallTime);
  receivedAt = monotonic;
  receivedWallTime = wall;
}

document.addEventListener('visibilitychange', () => { if (!document.hidden) resumeClock(); });
window.addEventListener('pageshow', resumeClock);
