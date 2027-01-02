// The short order code customers see and use for tracking: the 6 characters
// after the dash in order_number ("20261215-A1B2C3" -> "A1B2C3").
export function orderCode(orderNumber) {
  return String(orderNumber || '').split('-').pop()
}
