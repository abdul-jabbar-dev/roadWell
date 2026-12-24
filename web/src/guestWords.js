// The words of the page for a driver from outside. Short and spoken, because many drivers read little. Bangla first.
import { useSyncExternalStore } from 'react';

const KEY = 'routewell.go.lang';
const read = () => { try { return localStorage.getItem(KEY) === 'en' ? 'en' : 'bn'; } catch { return 'bn'; } };
let lang = read();
const heard = new Set();
const listen = (fn) => { heard.add(fn); return () => heard.delete(fn); };
const change = () => {
  lang = lang === 'bn' ? 'en' : 'bn';
  try { localStorage.setItem(KEY, lang); } catch { /* it stays for this visit */ }
  heard.forEach((fn) => fn());
};
/** [language, change to the other one]. The same for every part of the page. */
export const useLang = () => [useSyncExternalStore(listen, () => lang), change];

export const WORDS = {
  bn: {
    other: 'English', loading: 'একটু অপেক্ষা করুন…',
    carry: 'নিতে হবে', from: 'তুলবেন', goTo: 'যেতে হবে', ownWay: 'আপনার ট্রিপ', phone: 'আপনার মোবাইল নম্বর', start: 'শুরু', finding: 'একটু অপেক্ষা করুন…', allow: 'ফোন জিজ্ঞেস করলে Allow বা “অনুমতি দিন” চাপুন।',
    consent: (org) => `শুরু থেকে শেষ পর্যন্ত ${org} আপনার লোকেশন, গতি আর মোবাইল নম্বর দেখবে।`, riders: 'তাদের যাত্রীরাও ম্যাপে গাড়ি দেখবে।',
    live: 'ঠিক আছে, চালান', liveMore: 'অফিস আপনার গাড়ি দেখছে', noNet: 'ইন্টারনেট নেই', noNetMore: 'চালাতে থাকুন। ইন্টারনেট এলে নিজে নিজে যাবে।', noGps: 'লোকেশন পাচ্ছি না', noGpsMore: 'ফোনের লোকেশন চালু করুন, খোলা জায়গায় যান।',
    left: 'বাকি পথ', arrives: 'পৌঁছাবেন', jam: 'জ্যাম', broken: 'গাড়ি নষ্ট', accident: 'দুর্ঘটনা', told: 'অফিস জানে। ঠিক হলে আবার চাপুন।', screen: 'পাওয়ার বাটন চাপবেন না, অন্য অ্যাপে যাবেন না। স্ক্রিন বন্ধ হলে লোকেশন যায় না।',
    noticeTitle: 'লোকেশন যাচ্ছে না!', noticeText: 'এখানে চাপুন। স্ক্রিন কালো থাকবে, লোকেশন যাবে।', allowNotice: 'স্ক্রিন বন্ধ হলে আমাকে জানান',
    dark: 'স্ক্রিন কালো করুন', hold: 'খুলতে ১ সেকেন্ড চেপে ধরুন', wasOff: 'পেজ বন্ধ ছিল, লোকেশন যায়নি', mayGoOff: 'ব্যাটারি সেভার বন্ধ করুন, ফোন চার্জে দিন', seconds: 'সেকেন্ড', minutes: 'মিনিট',
    end: 'শেষ', sure: 'ট্রিপ শেষ?', yes: 'হ্যাঁ, শেষ', no: 'না, চলছে',
    over: 'ট্রিপ শেষ', overMore: 'ধন্যবাদ। এখন আর কেউ আপনার লোকেশন দেখছে না।', sending: 'শেষ খবর যাচ্ছে। পেজ বন্ধ করবেন না।', mistake: 'ভুলে শেষ করেছেন?', resume: 'আবার চালু করুন',
    elsewhere: 'এই ফোন থেকে লোকেশন যাচ্ছে না', here: 'এই ফোন থেকে চালু করুন',
    dead: 'এই লিংক আর কাজ করে না', deadMore: 'অফিস থেকে নতুন লিংক নিন।', paused: 'এখন সার্ভিস বন্ধ', pausedMore: 'অফিসে ফোন করুন।',
    denied: 'লোকেশন বন্ধ আছে। ফোন বা ব্রাউজারের সেটিংস থেকে লোকেশন Allow করুন, তারপর আবার চাপুন।', rough: 'ফোন ঠিক জায়গা দিচ্ছে না। লোকেশনে “Precise” চালু করুন, খোলা জায়গায় গিয়ে আবার চাপুন।', badPhone: 'মোবাইল নম্বর ঠিক নেই। আবার লিখুন।', offline: 'ইন্টারনেট নেই। আবার চাপুন।', failed: 'হলো না। আবার চাপুন, না হলে অফিসে ফোন করুন।',
    fromOffice: 'অফিস থেকে', poke: 'অফিস আপনাকে খুঁজছে', pokeMore: 'ইন্টারনেট আর লোকেশন চালু রাখুন।', gotIt: 'ঠিক আছে',
    sosShort: 'বিপদ', sos: 'বিপদ! সাহায্য চাই', sosSure: 'আবার চাপুন, অফিসে যাবে', sosSent: 'অফিস জেনেছে', sosWaiting: 'ইন্টারনেট নেই! অফিসে ফোন করুন', sosSeen: 'অফিস আপনার বিপদের খবর দেখেছে',
    speed: 'গতি', kmh: 'কিমি/ঘ', km: 'কিমি', m: 'মিটার',
  },
  en: {
    other: 'বাংলা', loading: 'Please wait…',
    carry: 'You carry', from: 'Pick up from', goTo: 'Go to', ownWay: 'Your trip', phone: 'Your phone number', start: 'Start', finding: 'Please wait…', allow: 'When the phone asks, press Allow.',
    consent: (org) => `From start to end, ${org} sees your location, speed and phone number.`, riders: 'Their riders see the vehicle on the map too.',
    live: 'All good, drive', liveMore: 'The office sees your vehicle', noNet: 'No internet', noNetMore: 'Keep driving. It is sent by itself later.', noGps: 'No location', noGpsMore: 'Turn on location and go outside.',
    left: 'Still to go', arrives: 'You arrive', jam: 'Traffic jam', broken: 'Broken down', accident: 'Accident', told: 'The office knows. Press again when it is over.', screen: 'Do not press the power button or open another app. With the screen off no location is sent.',
    noticeTitle: 'No location is sent!', noticeText: 'Press here. The screen stays black and the location is sent.', allowNotice: 'Tell me when the screen goes off',
    dark: 'Make the screen black', hold: 'Hold for 1 second to open', wasOff: 'The page was off, no location sent', mayGoOff: 'Turn off battery saver, charge the phone', seconds: 'seconds', minutes: 'minutes',
    end: 'End', sure: 'End the trip?', yes: 'Yes, end', no: 'No, go on',
    over: 'The trip is over', overMore: 'Thank you. Nobody sees your location now.', sending: 'Sending the last part. Do not close this page.', mistake: 'Ended by mistake?', resume: 'Go on',
    elsewhere: 'This phone sends no location', here: 'Send from this phone',
    dead: 'This link does not work any more', deadMore: 'Ask the office for a new one.', paused: 'The service is stopped now', pausedMore: 'Call the office.',
    denied: 'Location is off. Allow it in the settings of your phone or browser, then press again.', rough: 'The phone gives only a rough place. Turn on “Precise” location, go outside and press again.', badPhone: 'The phone number is not right. Write it again.', offline: 'No internet. Press again.', failed: 'It did not work. Press again, or call the office.',
    fromOffice: 'From the office', poke: 'The office is looking for you', pokeMore: 'Keep internet and location on.', gotIt: 'OK',
    sosShort: 'SOS', sos: 'SOS: I need help', sosSure: 'Press again to tell the office', sosSent: 'The office is told', sosWaiting: 'No internet! Call the office', sosSeen: 'The office has seen your SOS',
    speed: 'Speed', kmh: 'km/h', km: 'km', m: 'm',
  },
};
const locale = { bn: 'bn-BD', en: 'en-US' };
export const distanceIn = (lang, m) => (m < 1000 ? `${Math.round(m).toLocaleString(locale[lang])} ${WORDS[lang].m}` : `${(m / 1000).toLocaleString(locale[lang], { maximumFractionDigits: 1 })} ${WORDS[lang].km}`);
export const numberIn = (lang, n) => Number(n).toLocaleString(locale[lang], { maximumFractionDigits: 1 });
export const takaIn = (lang, n) => `৳${numberIn(lang, n)}`;
/** Hours and minutes only: "am" and "pm" are more to read, and here they are never in doubt. */
export const clockIn = (lang, ms) => new Intl.DateTimeFormat(locale[lang], { hour: 'numeric', minute: '2-digit', hour12: true }).formatToParts(ms).filter((p) => p.type !== 'dayPeriod').map((p) => p.value).join('').trim();
/** ০১৭… typed on a Bangla keyboard is the same number. */
export const plainDigits = (text) => text.replace(/[০-৯]/g, (d) => '০১২৩৪৫৬৭৮৯'.indexOf(d));
