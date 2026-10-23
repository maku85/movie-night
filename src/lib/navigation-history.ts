// Module state lives for one full page load, which is exactly the lifetime we need: once the app
// has navigated on the client, "back" leads to an app page; before that it may lead off-site.
let navigatedInApp = false;

export function markInAppNavigation() {
  navigatedInApp = true;
}

export function canGoBackInApp(): boolean {
  if (navigatedInApp) {
    return true;
  }
  try {
    return new URL(document.referrer).origin === window.location.origin;
  } catch {
    return false;
  }
}
