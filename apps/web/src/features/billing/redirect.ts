/** Sends the browser to an external page (Stripe Checkout or the customer portal). */
export function goTo(url: string): void {
  window.location.assign(url);
}
