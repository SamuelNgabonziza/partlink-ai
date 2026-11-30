export const sessionBoundary = "partlink.account-session-boundary";

function publish(value: string) {
  try {
    localStorage.setItem(sessionBoundary, value);
  } catch {
    try {
      const channel = new BroadcastChannel(sessionBoundary);
      channel.postMessage(value);
      channel.close();
    } catch { /* Requests independently verify the account. */ }
  }
}

export function announceSessionBoundary() {
  publish("change-" + crypto.randomUUID());
  window.dispatchEvent(new Event(sessionBoundary));
}

export function announceVerifiedOwner(owner: string) {
  publish("owner-" + owner);
}
