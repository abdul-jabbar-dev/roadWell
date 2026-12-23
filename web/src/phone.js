// Phone numbers in links.
export const digits = (phone) => (phone ?? '').replace(/[^\d+]/g, '');
/** WhatsApp wants the country too: 017… is a number of Bangladesh. */
const abroad = (phone) => digits(phone).replace(/^\+/, '').replace(/^00/, '').replace(/^0(?=1\d{9}$)/, '880');
export const whatsapp = (phone, text) => `https://wa.me/${abroad(phone)}?text=${encodeURIComponent(text)}`;
export const sms = (phone, text) => `sms:${digits(phone)}?body=${encodeURIComponent(text)}`;
