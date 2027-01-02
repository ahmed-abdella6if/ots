// Admin: a WhatsApp link to the customer with their order code and tracking
// link already typed. Nothing is sent until the admin presses send in WhatsApp.

import { orderCode } from './orderCode'

const STORE_URL = 'https://www.otskuwait.com'

// wa.me needs the country code; Kuwaiti numbers are usually saved without it.
function whatsappNumber(phone) {
  let digits = String(phone || '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\D/g, '')
    .replace(/^00/, '')
  if (digits.length === 8) digits = `965${digits}`
  return digits.length >= 10 && digits.length <= 15 ? digits : null
}

/** null when the order's phone number can't be used on WhatsApp. */
export function whatsappTrackingLink({ orderNumber, customerName, customerPhone }) {
  const number = whatsappNumber(customerPhone)
  if (!number) return null
  const code = orderCode(orderNumber)
  const name = String(customerName || '').trim()
  const message = [
    name ? `أهلاً ${name}،` : 'أهلاً،',
    'شكراً لطلبك من OTS Kuwait.',
    `رقم طلبك: ${code}`,
    'تقدر تتابع حالة الطلب من هنا (اكتب رقم تليفونك اللي طلبت بيه):',
    `${STORE_URL}/track?code=${code}`,
  ].join('\n')
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`
}
