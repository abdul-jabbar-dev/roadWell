// The words that both apps use, in three languages; each app adds its own. Short and spoken, because many people read little.
// Each is [Bangla, English, Hindi]. No phone code in here, so that it can be tested.
// Numbers and times are written here too, not by the phone: old phones do that wrong, and it is slow.
export const LANGS = [['bn', 'বাংলা'], ['en', 'English'], ['hi', 'हिन्दी']];

const W = {
  // general
  wait: ['একটু অপেক্ষা করুন…', 'Please wait…', 'थोड़ा रुकिए…'],
  save: ['সেভ করুন', 'Save', 'सेव करें'],
  back: ['ফিরে যান', 'Back', 'वापस'],
  close: ['বন্ধ করুন', 'Close', 'बंद करें'],
  change: ['বদলান', 'Change', 'बदलें'],
  again: ['আবার চেষ্টা করুন', 'Try again', 'फिर कोशिश करें'],
  offline: ['ইন্টারনেট নেই। আবার চাপুন।', 'No internet. Press again.', 'इंटरनेट नहीं है। फिर दबाएँ।'],
  slow: ['সার্ভার উত্তর দেয়নি। দেখে নিন সেভ হয়েছে কি না, তারপর আবার চাপুন।', 'The server did not answer. Look if it was saved, then press again.', 'सर्वर ने जवाब नहीं दिया। देख लें सेव हुआ या नहीं, फिर दबाएँ।'],
  failed: ['হলো না। আবার চাপুন, না হলে অফিসে ফোন করুন।', 'It did not work. Press again, or call the office.', 'नहीं हुआ। फिर दबाएँ, नहीं तो ऑफ़िस को फ़ोन करें।'],
  busLimit: ['প্ল্যানের সব জায়গা ভরা। আগে একটা গাড়ি নিষ্ক্রিয় করুন, বা প্ল্যানে বাস বাড়ান।', 'Your plan is full. Deactivate a vehicle first, or add buses to the plan.', 'प्लान में जगह नहीं। पहले एक गाड़ी निष्क्रिय करें, या प्लान में बसें बढ़ाएँ।'],
  swapUsed: ['দিনে একবারই এক গাড়ির বদলে আরেকটা দেওয়া যায়, আজ তা হয়ে গেছে। কাল করুন, বা প্ল্যানে বাস বাড়ান।', 'One vehicle a day can take the place of another, and today that was done. Try tomorrow, or add buses to the plan.', 'दिन में एक ही बार गाड़ी बदली जा सकती है, आज हो चुकी। कल करें, या प्लान में बसें बढ़ाएँ।'],
  expired: ['লগইনের মেয়াদ শেষ। আবার লগইন করুন।', 'Your login has ended. Log in again.', 'लॉगिन की मियाद ख़त्म। फिर से लॉगिन करें।'],
  version: ['ভার্সন', 'Version', 'वर्शन'],
  newVersion: ['নতুন ভার্সন এসেছে', 'A new version is here', 'नया वर्शन आ गया है'],
  update: ['আপডেট', 'Update', 'अपडेट'],
  updating: ['নামছে', 'Loading', 'आ रहा है'],
  install: ['ইনস্টল', 'Install', 'इंस्टॉल'],
  installMore: ['ফোন জিজ্ঞেস করলে “ইনস্টল” বা “আপডেট” চাপুন।', 'When the phone asks, press Install or Update.', 'फ़ोन पूछे तो “इंस्टॉल” या “अपडेट” दबाएँ।'],
  upTitle: ['আপডেট চলছে', 'The app is being updated', 'ऐप अपडेट हो रहा है'],
  upWait: ['একটু অপেক্ষা করুন, অ্যাপ বন্ধ করবেন না।', 'One moment, keep the app open.', 'थोड़ा रुकें, ऐप बंद न करें।'],
  upStart: ['নামা শেষ। নতুন ভার্সন চালু হচ্ছে…', 'Loaded. The new version starts…', 'आ गया। नया वर्शन शुरू हो रहा है…'],
  upReady: ['নামা শেষ। এখন ইনস্টল করুন।', 'Loaded. Install it now.', 'आ गया। अब इंस्टॉल करें।'],
  upBadTitle: ['আপডেট হয়নি', 'It was not updated', 'अपडेट नहीं हुआ'],
  upDone: ['আপডেট হয়ে গেছে', 'The app is updated', 'ऐप अपडेट हो गया'],
  notNow: ['পরে', 'Later', 'बाद में'],
  noRoom: ['নামানো গেল না। ইন্টারনেট আর ফোনের খালি জায়গা দেখুন।', 'It could not be loaded. Look at the internet and the free space of the phone.', 'डाउनलोड नहीं हुआ। इंटरनेट और फ़ोन की ख़ाली जगह देखें।'],
  broke: ['এই পাতায় সমস্যা হয়েছে', 'This page has a problem', 'इस पेज में दिक्कत है'],
  today: ['আজ', 'Today', 'आज'],
  yesterday: ['গতকাল', 'Yesterday', 'कल (बीता)'],
  tomorrow: ['কাল', 'Tomorrow', 'कल'],
  day: ['দিন', 'd', 'दिन'],
  hour: ['ঘণ্টা', 'h', 'घंटे'],
  minute: ['মিনিট', 'min', 'मिनट'],
  km: ['কিমি', 'km', 'किमी'],
  m: ['মিটার', 'm', 'मीटर'],
  kmh: ['কিমি/ঘণ্টা', 'km/h', 'किमी/घंटा'],

  // login
  email: ['ইমেইল', 'Email', 'ईमेल'],
  password: ['পাসওয়ার্ড', 'Password', 'पासवर्ड'],
  show: ['দেখুন', 'Show', 'दिखाएँ'],
  hide: ['লুকান', 'Hide', 'छिपाएँ'],
  login: ['লগইন', 'Log in', 'लॉगिन'],
  both: ['ইমেইল আর পাসওয়ার্ড দুটোই লিখুন।', 'Write your email and your password.', 'ईमेल और पासवर्ड दोनों लिखें।'],
  wrongLogin: ['ইমেইল বা পাসওয়ার্ড ঠিক নেই।', 'The email or the password is wrong.', 'ईमेल या पासवर्ड ग़लत है।'],
  waking: ['সার্ভার চালু হচ্ছে। এক মিনিট লাগতে পারে।', 'The server is waking up. It can take a minute.', 'सर्वर चालू हो रहा है। एक मिनट लग सकता है।'],
  forgot: ['পাসওয়ার্ড ভুলে গেছি', 'I forgot my password', 'पासवर्ड भूल गया'],
  forgotFirst: ['আগে উপরে আপনার ইমেইল লিখুন।', 'First write your email above.', 'पहले ऊपर अपना ईमेल लिखें।'],
  forgotSent: ['ইমেইলে একটা লিংক গেছে। সেটা খুলে নতুন পাসওয়ার্ড দিন।', 'A link is on its way to your email. Open it and choose a new password.', 'ईमेल पर एक लिंक भेजा है। उसे खोलकर नया पासवर्ड बनाएँ।'],
  forgotOffice: ['অফিসে ফোন করুন, তারা নতুন পাসওয়ার্ড দেবে।', 'Call the office. They give you a new one.', 'ऑफ़िस को फ़ोन करें, वे नया पासवर्ड देंगे।'],

  // tabs
  tabMap: ['ম্যাপ', 'Map', 'मैप'],
  tabPlan: ['সময়সূচি', 'Schedule', 'समय'],
  tabMe: ['আমি', 'Me', 'मैं'],

  // what is going on: a title and one line under it
  noNet: ['ইন্টারনেট নেই', 'No internet', 'इंटरनेट नहीं है'],
  loading: ['খবর আনছি…', 'Getting the news…', 'ख़बर ला रहे हैं…'],
  blocked: ['আপনার অ্যাকাউন্ট এখন বন্ধ', 'Your account is closed now', 'आपका अकाउंट अभी बंद है'],

  // the trip
  passenger: ['যাত্রী ট্রিপ', 'Passenger trip', 'सवारी ट्रिप'],
  parcel: ['পার্সেল ট্রিপ', 'Parcel trip', 'पार्सल ट्रिप'],
  mixed: ['যাত্রী ও পার্সেল', 'Riders and parcels', 'सवारी और पार्सल'],
  charter: ['রিজার্ভ ট্রিপ', 'Charter trip', 'रिज़र्व ट्रिप'],
  next: ['পরের স্টপ', 'Next stop', 'अगला स्टॉप'],
  nearly: ['এসে গেছেন', 'You are there', 'पहुँच गए'],
  jam: ['জ্যাম', 'Traffic jam', 'जाम'],
  broken: ['গাড়ি নষ্ট', 'Broken down', 'गाड़ी ख़राब'],
  accident: ['দুর্ঘটনা', 'Accident', 'दुर्घटना'],
  gotIt: ['ঠিক আছে', 'OK', 'ठीक है'],

  // a trip the driver makes
  route: ['রুট', 'Route', 'रूट'],

  // riders
  waitingHere: ['জন দাঁড়িয়ে আছে', 'waiting', 'लोग खड़े हैं'],
  onRoad: ['রাস্তায়, দুই স্টপের মাঝে', 'On the road, between two stops', 'सड़क पर, दो स्टॉप के बीच'],

  // the way of a trip
  stood: ['দাঁড়িয়ে ছিল', 'stood', 'रुकी थी'],
  wasHere: ['তখন গাড়ি এখানে ছিল', 'It was here at this time', 'तब गाड़ी यहाँ थी'],
  tapWay: ['লাইনের যেকোনো জায়গায় চাপুন, কখন ছিল দেখাবে।', 'Press the line anywhere to see the time there.', 'लाइन पर कहीं भी दबाएँ, वहाँ का समय दिखेगा।'],
  noWay: ['এই ট্রিপের কোনো লোকেশন আসেনি।', 'No position of this trip came.', 'इस ट्रिप की कोई लोकेशन नहीं आई।'],
  free: ['সিট খালি', 'Seats free', 'सीट ख़ाली'],
  front: ['সামনে', 'Front', 'आगे'],
  seat: ['সিট', 'Seat', 'सीट'],
  seatFree: ['খালি', 'Free', 'ख़ाली'],
  seatOut: ['বন্ধ', 'Not in use', 'बंद'],
  noSeat: ['সিট আর খালি নেই', 'No seat is free any more', 'कोई सीट ख़ाली नहीं'],
  empty: ['খালি', 'Empty', 'ख़ाली'],
  seats: ['সিট আছে', 'Seats free', 'सीट है'],
  full: ['ভর্তি', 'Full', 'भरी'],

  // parcels
  call: ['কল', 'Call', 'कॉल'],

  // pictures
  photo: ['ছবি (না দিলেও চলে)', 'A picture (optional)', 'फ़ोटो (ज़रूरी नहीं)'],
  camera: ['ছবি তুলুন', 'Take one', 'फ़ोटो लें'],
  gallery: ['গ্যালারি থেকে', 'From the gallery', 'गैलरी से'],
  badPhoto: ['এই ছবি নেওয়া যাচ্ছে না। আরেকটা দিন।', 'This picture cannot be used. Try another one.', 'यह फ़ोटो नहीं चलेगी। दूसरी दें।'],
  noCamera: ['ক্যামেরার অনুমতি নেই। ফোনের সেটিংস থেকে দিন।', 'The camera is not allowed. Allow it in the settings of the phone.', 'कैमरे की इजाज़त नहीं है। फ़ोन की सेटिंग से दें।'],

  // costs
  total: ['মোট', 'Total', 'कुल'],

  // the coming trips, and the day
  now: ['এখনই', 'now', 'अभी'],
  routes: ['রুট', 'Routes', 'रूट'],
  noBoard: ['আজ কোনো ট্রিপ নেই।', 'There are no trips today.', 'आज कोई ट्रिप नहीं।'],
  noRoutes: ['এখনো কোনো রুট নেই।', 'No routes yet.', 'अभी कोई रूट नहीं।'],
  toBase: ['বেসের দিকে', 'To the base', 'बेस की तरफ़'],
  fromBase: ['বেস থেকে', 'From the base', 'बेस से'],
  noFixed: ['নির্দিষ্ট রুট নেই', 'No fixed route', 'तय रूट नहीं'],
  special: ['শুধু এই ট্রিপে আলাদা', 'Changed for this trip', 'सिर्फ़ इस ट्रिप में अलग'],
  stWait: ['ড্রাইভারের অপেক্ষায়', 'Waiting for the driver', 'ड्राइवर का इंतज़ार'],
  stLater: ['পরে ছাড়বে', 'Scheduled', 'बाद में निकलेगी'],
  stNow: ['এখনকার ট্রিপ', 'Now', 'अभी की ट्रिप'],
  stLive: ['চলছে', 'On the way', 'चल रही है'],
  stQuiet: ['লোকেশন নেই', 'No location', 'लोकेशन नहीं'],
  stOver: ['শেষ', 'Over', 'ख़त्म'],
  stEarly: ['আগে শেষ', 'Ended early', 'पहले ख़त्म'],
  stNever: ['শুরু হয়নি', 'Did not begin', 'शुरू नहीं हुई'],
  onTime: ['সময়মতো', 'On time', 'समय पर'],
  late: ['দেরি', 'late', 'देर'],
  early: ['আগে', 'early', 'पहले'],
  findRoute: ['রুট বা স্টপ খুঁজুন', 'Find a route or a stop', 'रूट या स्टॉप खोजें'],
  notFound: ['কিছু পাওয়া যায়নি।', 'Nothing was found.', 'कुछ नहीं मिला।'],
  stopsWord: ['স্টপ', 'stops', 'स्टॉप'],
  about: ['প্রায়', 'about', 'लगभग'],

  // map
  wholeRoute: ['পুরো রাস্তা', 'Whole route', 'पूरा रास्ता'],
  noMap: ['ম্যাপ আসছে না। ইন্টারনেট এলে আসবে।', 'The map does not load. It comes with the internet.', 'मैप नहीं आ रहा। इंटरनेट आने पर आएगा।'],

  // me
  phone: ['ফোন', 'Phone', 'फ़ोन'],
  noPhone: ['দেওয়া নেই', 'Not given', 'नहीं दिया'],
  badPhone: ['মোবাইল নম্বর ঠিক নেই। আবার লিখুন।', 'The phone number is not right. Write it again.', 'मोबाइल नंबर ठीक नहीं है। फिर लिखें।'],
  picture: ['আমার ছবি', 'My picture', 'मेरी फ़ोटो'],
  id: ['আইডি', 'ID', 'आईडी'],
  branch: ['শাখা', 'Branch', 'शाखा'],
  trips: ['ট্রিপ', 'Trips', 'ट्रिप'],
  language: ['ভাষা', 'Language', 'भाषा'],
  look: ['রং', 'Look', 'रंग'],
  light: ['সাদা', 'Light', 'उजला'],
  dark: ['কালো', 'Dark', 'काला'],
  likePhone: ['ফোনের মতো', 'As phone', 'फ़ोन जैसा'],
  gpsDenied: ['লোকেশনের অনুমতি নেই', 'Location is not allowed', 'लोकेशन की इजाज़त नहीं'],
  gpsDeniedMore: ['এখানে চাপুন, অনুমতিতে গিয়ে লোকেশন দিন।', 'Press here, open Permissions and allow location.', 'यहाँ दबाएँ, परमिशन में लोकेशन दें।'],
  gpsOff: ['ফোনের লোকেশন বন্ধ', 'Location is off', 'फ़ोन की लोकेशन बंद है'],
  gpsOffMore: ['এখানে চেপে চালু করুন।', 'Press here to turn it on.', 'यहाँ दबाकर चालू करें।'],
  newPassword: ['পাসওয়ার্ড বদলান', 'Change password', 'पासवर्ड बदलें'],
  passwordRule: ['নতুন পাসওয়ার্ড, কমপক্ষে ৮ অক্ষর', 'New password, 8 characters or more', 'नया पासवर्ड, कम से कम 8 अक्षर'],
  passwordSaved: ['নতুন পাসওয়ার্ড সেভ হয়েছে।', 'Your new password is saved.', 'नया पासवर्ड सेव हो गया।'],
  logout: ['বের হন', 'Log out', 'लॉग आउट'],
  logoutSure: ['অ্যাপ থেকে বের হবেন?', 'Log out of the app?', 'ऐप से लॉग आउट करें?'],
  everyDay: ['প্রতিদিন', 'Every day', 'हर दिन'],

  // what the phone must allow, asked when the app starts (Ready.jsx)
  chkTitle: ['ফোনটা একবার ঠিক করে নিন', 'Set up this phone once', 'फ़ोन एक बार सेट कर लें'],
  chkMore: ['অ্যাপ ঠিকমতো চলতে এগুলো লাগবে', 'The app needs these to work well', 'ऐप ठीक चलने के लिए ये चाहिए'],
  chkGo: ['একে একে চালু করুন', 'Turn them on one by one', 'एक-एक करके चालू करें'],
  chkHow: ['ফোন জিজ্ঞেস করলে “Allow” চাপুন। কিছু জিনিস সেটিংসে খুলবে: সেখানে চালু করে ফিরে আসুন।', 'Press Allow when the phone asks. Some open the settings: turn it on there and come back.', 'फ़ोन पूछे तो “Allow” दबाएँ। कुछ चीज़ें सेटिंग में खुलेंगी: वहाँ चालू करके वापस आएँ।'],
  chkLocateMore: ['অ্যাপ যেন বুঝতে পারে আপনি কোথায়।', 'So that the app knows where you are.', 'ताकि ऐप जाने कि आप कहाँ हैं।'],
  chkGpsMore: ['ফোনের লোকেশন (GPS) চালু থাকতে হবে।', 'The location (GPS) of the phone has to be on.', 'फ़ोन की लोकेशन (GPS) चालू होनी चाहिए।'],
  chkSaverMore: ['Bahonix-কে “Unrestricted” বা “Don’t optimise” করুন।', 'Set Bahonix to “Unrestricted” or “Don’t optimise”.', 'Bahonix को “Unrestricted” या “Don’t optimise” करें।'],
  chkTell: ['নোটিফিকেশন বন্ধ', 'Notifications are off', 'सूचना बंद है'],
  chkTellMore: ['খবর আর সময়মতো মনে করানো যেন ফোনে আসে।', 'So that messages and reminders reach you on time.', 'ताकि ख़बर और याद दिलाना समय पर आए।'],
  precise: ['ফোন ঠিক জায়গা দিচ্ছে না', 'The phone gives only a rough place', 'फ़ोन सही जगह नहीं दे रहा'],
  preciseMore: ['লোকেশনের অনুমতিতে “Precise” চালু করুন।', 'Turn on “Precise” in the location permission.', 'लोकेशन परमिशन में “Precise” चालू करें।'],
  saver: ['স্ক্রিন বন্ধ হলে ফোন অ্যাপটা থামিয়ে দিতে পারে', 'The phone may stop the app when the screen is off', 'स्क्रीन बंद होने पर फ़ोन ऐप रोक सकता है'],
  autostart: ['Xiaomi, Oppo, Vivo, Realme ফোনে “Autostart” চালু রাখুন', 'On Xiaomi, Oppo, Vivo and Realme keep “Autostart” on', 'Xiaomi, Oppo, Vivo, Realme में “Autostart” चालू रखें'],
};
const AT = { bn: 0, en: 1, hi: 2 };
const made = {};
/** All words of one language. */
export const wordsOf = (lang) => (made[lang] ??= Object.fromEntries(Object.entries(W).map(([k, v]) => [k, v[AT[lang]]])));
/** An app brings its own words, before the first screen is drawn. */
export const addWords = (more) => { Object.assign(W, more); for (const k of Object.keys(made)) delete made[k]; };
export const allWords = () => Object.entries(W);

const UNITS = {
  piece: ['পিস', 'pieces', 'नग'], carton: ['কার্টন', 'cartons', 'कार्टन'], sack: ['বস্তা', 'sacks', 'बोरी'],
  roll: ['রোল', 'rolls', 'रोल'], dozen: ['ডজন', 'dozen', 'दर्जन'], kg: ['কেজি', 'kg', 'किलो'],
};
/** '3 cartons', '1 carton'. */
export const amountIn = (lang, n, unit) => {
  const word = UNITS[unit]?.[AT[lang]] ?? unit;
  return `${numberIn(lang, n)} ${lang === 'en' && n === 1 ? word.replace(/s$/, '') : word}`;
};

const DIGITS = '০১২৩৪৫৬৭৮৯';
/** 12:30 → ১২:৩০ in Bangla. In Hindi people write the common digits. */
export const digitsIn = (lang, text) => (lang === 'bn' ? String(text).replace(/\d/g, (d) => DIGITS[d]) : String(text));
/** ০১৭… typed on a Bangla keyboard is the same number. */
export const plainDigits = (text) => text.replace(/[০-৯]/g, (d) => DIGITS.indexOf(d)).replace(/[०-९]/g, (d) => '०१२३४५६७८९'.indexOf(d));
/** At most one decimal, with the commas of the country: 12,34,567. */
export function numberIn(lang, x) {
  const n = Math.round(Number(x) * 10) / 10, [whole, part] = String(Math.abs(n)).split('.');
  const grouped = lang === 'en' ? whole.replace(/\B(?=(\d{3})+$)/g, ',') : whole.replace(/\B(?=(\d{2})*\d{3}$)/g, ',');
  return digitsIn(lang, `${n < 0 ? '−' : ''}${grouped}${part ? `.${part}` : ''}`);
}
export const takaIn = (lang, n) => `৳${numberIn(lang, n)}`;
export const distanceIn = (lang, m) => (m < 1000 ? `${numberIn(lang, Math.round(m / 10) * 10)} ${wordsOf(lang).m}` : `${numberIn(lang, m / 1000)} ${wordsOf(lang).km}`);

const PART = [[4, 'রাত', 'रात'], [6, 'ভোর', 'सुबह'], [12, 'সকাল', 'सुबह'], [15, 'দুপুর', 'दोपहर'], [18, 'বিকেল', 'शाम'], [20, 'সন্ধ্যা', 'शाम'], [24, 'রাত', 'रात']];
/** Hours and minutes only, for a time that cannot be mistaken. */
export const clockIn = (lang, ms) => { const d = new Date(ms); return digitsIn(lang, `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`); };
/** With the part of the day: সকাল ৮:৩০, 8:30 AM, सुबह 8:30. */
export function timeIn(lang, ms) {
  const h = new Date(ms).getHours();
  return lang === 'en' ? `${clockIn(lang, ms)} ${h < 12 ? 'AM' : 'PM'}` : `${PART.find(([end]) => h < end)[AT[lang] || 1]} ${clockIn(lang, ms)}`;
}
const MONTHS = {
  bn: ['জানু', 'ফেব', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টে', 'অক্টো', 'নভে', 'ডিসে'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  hi: ['जन', 'फ़र', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुल', 'अग', 'सित', 'अक्टू', 'नव', 'दिस'],
};
const WEEKDAYS = {
  bn: ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি'],
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  hi: ['रवि', 'सोम', 'मंगल', 'बुध', 'गुरु', 'शुक्र', 'शनि'],
};
/** The days a schedule runs on, '0123456' (0 = Sunday): 'Sun, Mon, Tue', or 'Every day'. Empty when none is known. */
export function weekdaysIn(lang, days) {
  const list = [...new Set((Array.isArray(days) ? days : [...String(days ?? '')]).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
  return list.length === 7 ? wordsOf(lang).everyDay : list.map((d) => WEEKDAYS[lang][d]).join(', ');
}
export const dateIn = (lang, ms) => { const d = new Date(ms); return digitsIn(lang, `${d.getDate()} ${MONTHS[lang][d.getMonth()]} ${d.getFullYear()}`); };
const DAY = 86_400_000;
const daysTo = (ms, now) => { const noon = (x) => new Date(x).setHours(12, 0, 0, 0); return Math.round((noon(ms) - noon(now)) / DAY); };
/** Today, tomorrow, yesterday, or the day with its date. */
export function dayIn(lang, ms, now = Date.now()) {
  const t = wordsOf(lang), d = new Date(ms);
  return { 0: t.today, 1: t.tomorrow, '-1': t.yesterday }[daysTo(ms, now)] ?? digitsIn(lang, `${WEEKDAYS[lang][d.getDay()]}, ${d.getDate()} ${MONTHS[lang][d.getMonth()]}`);
}
/** 1 h 20 min. Whole minutes; a day or more leaves the minutes away. */
export function spanIn(lang, ms) {
  const t = wordsOf(lang), m = Math.max(0, Math.round(ms / 60_000)), n = (x, word) => x > 0 && `${numberIn(lang, x)} ${word}`;
  return [n(Math.floor(m / 1440), t.day), n(Math.floor((m % 1440) / 60), t.hour), m < 1440 && n(m % 60, t.minute)].filter(Boolean).join(' ') || `${numberIn(lang, 0)} ${t.minute}`;
}
/** 'in 1 d 12 h', so that nobody mistakes the night. */
export function awayIn(lang, ms) {
  if (ms < 60_000) return wordsOf(lang).now;
  const span = spanIn(lang, ms);
  return lang === 'en' ? `in ${span}` : lang === 'hi' ? `${span} बाद` : `${span} পরে`;
}
/** Arrival against the timetable; two minutes are on time. */
export function delayIn(lang, seconds) {
  if (seconds == null) return null;
  const t = wordsOf(lang), m = Math.round(seconds / 60);
  return Math.abs(m) <= 2 ? t.onTime : `${spanIn(lang, Math.abs(m) * 60_000)} ${m > 0 ? t.late : t.early}`;
}

const CODES = { wrong_code: 'wrongCode', locked: 'locked', full: 'noSeat', count: 'countFirst', duty_trip: 'dutyTrip', phone_taken: 'phoneTaken', phone_fixed: 'phoneFixed', bus_limit: 'busLimit', swap_used: 'swapUsed' };
/** What to remember of an error: the key of our own words where there are some, or else the text of the server. */
export const troubleOf = (e) => CODES[e.code] ?? e.key ?? (e.status === 0 ? (e.late ? 'slow' : 'offline') : e.status === 401 ? 'expired' : e.message);
/** The server speaks English; to others only the next step helps. */
export const say = (lang, trouble) => wordsOf(lang)[trouble] ?? (lang === 'en' ? trouble : wordsOf(lang).failed);

// A ride by its code (RideCode.jsx, RideByCode.jsx).
addWords({
  rcButton: ['রাইড কোড', 'Ride code', 'राइड कोड'],
  rcSay: ['এই কোড যার কাছে থাকবে, অ্যাকাউন্ট ছাড়াই এই রাইড দেখতে পারবে। রাইড শেষ হলে কোডও শেষ।', 'Anyone with this code can follow this ride, without an account. It ends with the ride.', 'जिसके पास यह कोड है, वह बिना अकाउंट के यह राइड देख सकता है। राइड खत्म होने पर कोड भी खत्म।'],
  rcOff: ['এই রাইডের কোড বন্ধ আছে।', 'The code of this ride is switched off.', 'इस राइड का कोड बंद है।'],
  rcSwitchOff: ['বন্ধ করুন', 'Switch off', 'बंद करें'],
  rcOn: ['চালু করুন', 'Switch on', 'चालू करें'],
  rcHave: ['আমার কাছে রাইড কোড আছে', 'I have a ride code', 'मेरे पास राइड कोड है'],
  rcEnter: ['রাইডের ৬ অঙ্কের কোড লিখুন', 'Enter the 6-digit code of the ride', 'राइड का 6 अंकों का कोड लिखें'],
  rcSee: ['রাইড দেখুন', 'See the ride', 'राइड देखें'],
  rcLeave: ['বের হোন', 'Leave', 'बाहर निकलें'],
  rcOver: ['এই রাইড শেষ হয়ে গেছে।', 'This ride is over.', 'यह राइड खत्म हो गई।'],
  rcBad: ['এই কোড কাজ করছে না। মিলিয়ে দেখুন।', 'This code does not work. Check it.', 'यह कोड काम नहीं कर रहा। जाँच लें।'],
  rcMany: ['অনেকবার চেষ্টা হয়েছে। একটু পরে আবার করুন।', 'Too many tries. Wait a while.', 'बहुत बार कोशिश हुई। थोड़ी देर बाद करें।'],
  rcOffline: ['উত্তর আসছে না। আবার চেষ্টা হচ্ছে।', 'No answer. Trying again.', 'जवाब नहीं आ रहा। फिर कोशिश हो रही है।'],
  rcWaiting: ['গাড়ি এখনো তার অবস্থান পাঠায়নি।', 'The vehicle has not sent its place yet.', 'गाड़ी ने अभी अपनी जगह नहीं भेजी।'],
  rcPaused: ['গাড়ি থেমে আছে।', 'The vehicle is waiting.', 'गाड़ी रुकी हुई है।'],
  rcOld: ['দেখানো অবস্থানটা নতুন না।', 'The place shown is not new.', 'दिखाई गई जगह नई नहीं है।'],
  rcPassed: ['পার হয়েছে', 'Passed', 'निकल गया'],
  rcMin: ['মিনিট', 'min', 'मिनट'],
});

// Trip requests (rider/Requests.jsx, admin/pages/Requests.jsx).
addWords({
  rqTitle: ['ট্রিপ চান', 'Request a trip', 'ट्रिप माँगें'],
  rqPlaces: ['কোথায় কোথায় যাবেন', 'Where to', 'कहाँ-कहाँ जाना है'],
  rqDay: ['কোন দিন', 'Which day', 'किस दिन'],
  rqEarlier: ['আগের দিন', 'The day before', 'पिछला दिन'],
  rqLater: ['পরের দিন', 'The day after', 'अगला दिन'],
  rqTime: ['কয়টা থেকে (যেমন 08:30)', 'From what time (like 08:30)', 'कितने बजे से (जैसे 08:30)'],
  rqVehicle: ['কী ধরনের গাড়ি', 'Kind of vehicle', 'किस तरह की गाड़ी'],
  rqNote: ['নোট', 'Note', 'नोट'],
  rqSend: ['রিকোয়েস্ট পাঠান', 'Send request', 'अनुरोध भेजें'],
  rqMine: ['আমার রিকোয়েস্ট', 'My requests', 'मेरे अनुरोध'],
  rqNeedPlaces: ['কোথায় যাবেন লিখুন।', 'Write where you go.', 'कहाँ जाना है लिखें।'],
  rqNeedTime: ['সামনের একটা সময় দিন, যেমন 08:30।', 'Give a time still to come, like 08:30.', 'आगे का समय दें, जैसे 08:30।'],
  rqTakeBack: ['ফিরিয়ে নিন', 'Take back', 'वापस लें'],
  rqWaiting: ['অপেক্ষায়', 'Waiting', 'प्रतीक्षा में'],
  rqYes: ['হ্যাঁ', 'Yes', 'हाँ'],
  rqNo: ['না', 'No', 'नहीं'],
  rqCancelled: ['ফিরিয়ে নেওয়া', 'Taken back', 'वापस लिया'],
  rqOffice: ['ট্রিপ রিকোয়েস্ট', 'Trip requests', 'ट्रिप अनुरोध'],
  rqNone: ['কোনো রিকোয়েস্ট নেই।', 'No requests.', 'कोई अनुरोध नहीं।'],
  rqAsked: ['চেয়েছেন', 'asked', 'माँगे'],
  rqGranted: ['হ্যাঁ হয়েছে', 'granted', 'मंज़ूर'],
  rqMake: ['ট্রিপ তৈরি করুন', 'Make the trip', 'ट्रिप बनाएँ'],
  rqRefuse: ['না বলুন', 'Say no', 'मना करें'],
  rqRoute: ['রুট', 'Route', 'रूट'],
  rqBus: ['গাড়ি', 'Vehicle', 'गाड़ी'],
  rqDriver: ['ড্রাইভার', 'Driver', 'ड्राइवर'],
  rqReason: ['কেন না', 'Why not', 'क्यों नहीं'],
});
