// The words of the driver app in three languages. Short and spoken, because many drivers read little.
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
  expired: ['লগইনের মেয়াদ শেষ। আবার লগইন করুন।', 'Your login has ended. Log in again.', 'लॉगिन की मियाद ख़त्म। फिर से लॉगिन करें।'],
  broke: ['এই পাতায় সমস্যা হয়েছে', 'This page has a problem', 'इस पेज में दिक्कत है'],
  brokeMore: ['আপনার ট্রিপ আর লোকেশন ঠিক আছে।', 'Your trip and your location go on.', 'आपकी ट्रिप और लोकेशन ठीक चल रही है।'],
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
  hello: ['ড্রাইভার লগইন', 'Driver login', 'ड्राइवर लॉगिन'],
  helloMore: ['অফিস যে ইমেইল আর পাসওয়ার্ড দিয়েছে, সেটা লিখুন।', 'Use the email and password from your office.', 'ऑफ़िस से मिला ईमेल और पासवर्ड लिखें।'],
  email: ['ইমেইল', 'Email', 'ईमेल'],
  password: ['পাসওয়ার্ড', 'Password', 'पासवर्ड'],
  show: ['দেখুন', 'Show', 'दिखाएँ'],
  hide: ['লুকান', 'Hide', 'छिपाएँ'],
  login: ['লগইন', 'Log in', 'लॉगिन'],
  both: ['ইমেইল আর পাসওয়ার্ড দুটোই লিখুন।', 'Write your email and your password.', 'ईमेल और पासवर्ड दोनों लिखें।'],
  wrongLogin: ['ইমেইল বা পাসওয়ার্ড ঠিক নেই।', 'The email or the password is wrong.', 'ईमेल या पासवर्ड ग़लत है।'],
  notDriver: ['এই অ্যাপ শুধু ড্রাইভারের জন্য। অফিসকে বলুন আপনাকে ড্রাইভার করে দিতে।', 'This app is for drivers. Ask the office to make you a driver.', 'यह ऐप सिर्फ़ ड्राइवर के लिए है। ऑफ़िस से कहें आपको ड्राइवर बनाए।'],
  waking: ['সার্ভার চালু হচ্ছে। এক মিনিট লাগতে পারে।', 'The server is waking up. It can take a minute.', 'सर्वर चालू हो रहा है। एक मिनट लग सकता है।'],
  forgot: ['পাসওয়ার্ড ভুলে গেছি', 'I forgot my password', 'पासवर्ड भूल गया'],
  forgotFirst: ['আগে উপরে আপনার ইমেইল লিখুন।', 'First write your email above.', 'पहले ऊपर अपना ईमेल लिखें।'],
  forgotSent: ['ইমেইলে একটা লিংক গেছে। সেটা খুলে নতুন পাসওয়ার্ড দিন।', 'A link is on its way to your email. Open it and choose a new password.', 'ईमेल पर एक लिंक भेजा है। उसे खोलकर नया पासवर्ड बनाएँ।'],
  forgotOffice: ['অফিসে ফোন করুন, তারা নতুন পাসওয়ার্ড দেবে।', 'Call the office. They give you a new one.', 'ऑफ़िस को फ़ोन करें, वे नया पासवर्ड देंगे।'],

  // tabs
  tabTrip: ['ট্রিপ', 'Trip', 'ट्रिप'],
  tabMap: ['ম্যাপ', 'Map', 'मैप'],
  tabPlan: ['সময়সূচি', 'Schedule', 'समय'],
  tabMe: ['আমি', 'Me', 'मैं'],

  // what is going on: a title and one line under it
  live: ['ঠিক আছে, চালান', 'All good, drive', 'सब ठीक है, चलाइए'],
  liveMore: ['অফিস আপনার গাড়ি দেখছে', 'The office sees your vehicle', 'ऑफ़िस आपकी गाड़ी देख रहा है'],
  noNet: ['ইন্টারনেট নেই', 'No internet', 'इंटरनेट नहीं है'],
  noNetMore: ['চালাতে থাকুন। সব জমা থাকছে, পরে নিজে যাবে।', 'Keep driving. All is kept and sent by itself later.', 'चलाते रहिए। सब जमा है, बाद में ख़ुद जाएगा।'],
  noNetIdle: ['ইন্টারনেট এলে নতুন খবর দেখাবে।', 'The latest news comes with the internet.', 'इंटरनेट आने पर नई ख़बर दिखेगी।'],
  noGps: ['লোকেশন পাচ্ছি না', 'No location', 'लोकेशन नहीं मिल रही'],
  noGpsMore: ['ফোনের লোকেশন চালু রাখুন, খোলা জায়গায় যান।', 'Keep location on and go outside.', 'फ़ोन की लोकेशन चालू रखें, खुली जगह जाएँ।'],
  fake: ['নকল লোকেশন চালু আছে', 'A fake location app is on', 'नक़ली लोकेशन चालू है'],
  fakeMore: ['সেই অ্যাপটা বন্ধ করুন।', 'Turn that app off.', 'वह ऐप बंद करें।'],
  finding: ['লোকেশন খুঁজছি…', 'Looking for your place…', 'लोकेशन ढूँढ रहे हैं…'],
  loading: ['খবর আনছি…', 'Getting the news…', 'ख़बर ला रहे हैं…'],
  ready: ['ট্রিপ তৈরি', 'Your trip is ready', 'ट्रिप तैयार है'],
  readyMore: ['গাড়ি ছাড়ার আগে “শুরু” চাপুন।', 'Press Start before you leave.', 'गाड़ी निकालने से पहले “शुरू” दबाएँ।'],
  noTrip: ['এখন ট্রিপ নেই', 'No trip now', 'अभी कोई ट्रिप नहीं'],
  noTripMore: ['অফিস ট্রিপ দিলে এখানে আসবে।', 'It comes here when the office gives you one.', 'ऑफ़िस ट्रिप देगा तो यहाँ आएगी।'],
  over: ['ট্রিপ শেষ', 'The trip is over', 'ट्रिप ख़त्म'],
  overMore: ['এখন আর কেউ আপনার লোকেশন দেখছে না।', 'Nobody sees your location now.', 'अब कोई आपकी लोकेशन नहीं देख रहा।'],
  sendingMore: ['শেষ খবর জমা আছে, ইন্টারনেট এলে যাবে।', 'The last part is kept and goes when there is internet.', 'आख़िरी ख़बर जमा है, इंटरनेट आने पर जाएगी।'],
  blocked: ['আপনার অ্যাকাউন্ট এখন বন্ধ', 'Your account is closed now', 'आपका अकाउंट अभी बंद है'],
  blockedMore: ['অফিসে ফোন করুন।', 'Call the office.', 'ऑफ़िस को फ़ोन करें।'],
  kept: ['জমা আছে', 'kept', 'जमा'],

  // the trip
  passenger: ['যাত্রী ট্রিপ', 'Passenger trip', 'सवारी ट्रिप'],
  parcel: ['পার্সেল ট্রিপ', 'Parcel trip', 'पार्सल ट्रिप'],
  mixed: ['যাত্রী ও পার্সেল', 'Riders and parcels', 'सवारी और पार्सल'],
  charter: ['রিজার্ভ ট্রিপ', 'Charter trip', 'रिज़र्व ट्रिप'],
  startsAt: ['ছাড়বে', 'Leaves', 'निकलेगी'],
  start: ['শুরু', 'Start', 'शुरू'],
  goOn: ['চালিয়ে যান', 'Go on', 'जारी रखें'],
  resume: ['আগের ট্রিপ আবার চালু করুন', 'Go on with the last trip', 'पिछली ट्रिप फिर शुरू करें'],
  end: ['ট্রিপ শেষ করুন', 'End the trip', 'ट्रिप ख़त्म करें'],
  sure: ['ট্রিপ শেষ করবেন?', 'End the trip?', 'ट्रिप ख़त्म करें?'],
  sureMore: ['এর পরে অফিস আর আপনার গাড়ি দেখবে না।', 'After this the office no longer sees your vehicle.', 'इसके बाद ऑफ़िस आपकी गाड़ी नहीं देखेगा।'],
  yes: ['হ্যাঁ, শেষ', 'Yes, end', 'हाँ, ख़त्म'],
  no: ['না, চলছে', 'No, go on', 'नहीं, चल रही है'],
  speed: ['গতি', 'Speed', 'रफ़्तार'],
  left: ['বাকি পথ', 'Still to go', 'बाक़ी रास्ता'],
  arrives: ['পৌঁছাবেন', 'You arrive', 'पहुँचेंगे'],
  next: ['পরের স্টপ', 'Next stop', 'अगला स्टॉप'],
  last: ['শেষ স্টপ', 'Last stop', 'आख़िरी स्टॉप'],
  nearly: ['এসে গেছেন', 'You are there', 'पहुँच गए'],
  offRoute: ['রুটের বাইরে আছেন', 'You are off the route', 'आप रूट से बाहर हैं'],
  jam: ['জ্যাম', 'Traffic jam', 'जाम'],
  broken: ['গাড়ি নষ্ট', 'Broken down', 'गाड़ी ख़राब'],
  accident: ['দুর্ঘটনা', 'Accident', 'दुर्घटना'],
  told: ['অফিস জানে। ঠিক হলে আবার চাপুন।', 'The office knows. Press again when it is over.', 'ऑफ़िस को पता है। ठीक होने पर फिर दबाएँ।'],
  sosShort: ['বিপদ', 'SOS', 'मदद'],
  sosSure: ['আবার চাপুন, অফিসে বিপদের খবর যাবে', 'Press again to call the office for help', 'फिर दबाएँ, ऑफ़िस को मदद की ख़बर जाएगी'],
  sosSent: ['অফিস আপনার বিপদের খবর পেয়েছে', 'The office is told', 'ऑफ़िस को ख़बर मिल गई'],
  sosWaiting: ['ইন্টারনেট নেই! অফিসে ফোন করুন। চেষ্টা চলছে…', 'No internet! Call the office. Still trying…', 'इंटरनेट नहीं! ऑफ़िस को फ़ोन करें। कोशिश जारी है…'],
  sosSeen: ['অফিস আপনার বিপদের খবর দেখেছে', 'The office has seen your SOS', 'ऑफ़िस ने आपकी मदद की ख़बर देख ली'],
  fromOffice: ['অফিস থেকে', 'From the office', 'ऑफ़िस से'],
  poke: ['অফিস আপনাকে খুঁজছে', 'The office is looking for you', 'ऑफ़िस आपको ढूँढ रहा है'],
  pokeMore: ['ইন্টারনেট আর লোকেশন চালু রাখুন।', 'Keep internet and location on.', 'इंटरनेट और लोकेशन चालू रखें।'],
  gotIt: ['ঠিক আছে', 'OK', 'ठीक है'],

  // a trip the driver makes
  own: ['নিজে ট্রিপ শুরু করুন', 'Start a trip yourself', 'ख़ुद ट्रिप शुरू करें'],
  ownMore: ['অফিস ট্রিপ না দিলে, রুট আর গাড়ি বেছে নিন।', 'When the office gave you none: choose the route and the vehicle.', 'ऑफ़िस ने ट्रिप न दी हो तो रूट और गाड़ी चुनें।'],
  route: ['রুট', 'Route', 'रूट'],
  vehicle: ['গাড়ি', 'Vehicle', 'गाड़ी'],
  way: ['কোন দিকে?', 'Which way?', 'किस तरफ़?'],
  inUse: ['চলছে', 'in use', 'चल रही है'],
  makeTrip: ['এই ট্রিপ শুরু করুন', 'Start this trip', 'यह ट्रिप शुरू करें'],

  // riders
  people: ['যাত্রী', 'Riders', 'सवारी'],
  parcels: ['পার্সেল', 'Parcels', 'पार्सल'],
  waitingHere: ['জন দাঁড়িয়ে আছে', 'waiting', 'लोग खड़े हैं'],
  nobody: ['কেউ দাঁড়িয়ে নেই', 'Nobody waits', 'कोई खड़ा नहीं'],
  toBoard: ['জনের বুকিং', 'booked', 'की बुकिंग'],
  later: ['এর পরে', 'After that', 'इसके बाद'],
  aboard: ['গাড়িতে', 'On board', 'गाड़ी में'],
  free: ['সিট খালি', 'Seats free', 'सीट ख़ाली'],
  less: ['একজন কমান', 'One less', 'एक कम'],
  more: ['একজন বাড়ান', 'One more', 'एक ज़्यादा'],
  seatPlan: ['সিট দেখুন', 'Show the seats', 'सीटें देखें'],
  seatHint: ['সিটে চাপুন: কেউ বসলে সবুজ, আবার চাপলে খালি', 'Tap a seat: green is taken, tap again to free it', 'सीट दबाएँ: बैठने पर हरी, फिर दबाने पर ख़ाली'],
  front: ['সামনে', 'Front', 'आगे'],
  seat: ['সিট', 'Seat', 'सीट'],
  seatFree: ['খালি', 'Free', 'ख़ाली'],
  seatBooked: ['বুকিং', 'Booked', 'बुक'],
  seatOut: ['নষ্ট', 'Broken', 'ख़राब'],
  standing: ['দাঁড়িয়ে', 'Standing', 'खड़े'],
  noSeat: ['সিট আর খালি নেই', 'No seat is free any more', 'कोई सीट ख़ाली नहीं'],
  gotOn: ['উঠেছে', 'On board', 'चढ़ गया'],
  absent: ['আসেনি', 'Absent', 'नहीं आया'],
  undo: ['ভুল হয়েছে', 'Undo', 'ग़लती हुई'],
  came: ['এসেছে', 'Came', 'आ गया'],
  noStop: ['স্টপ বলা নেই', 'No stop given', 'स्टॉप नहीं बताया'],
  noBookings: ['কোনো বুকিং বাকি নেই', 'No booking is open', 'कोई बुकिंग बाक़ी नहीं'],
  space: ['গাড়িতে জায়গা', 'Room in the vehicle', 'गाड़ी में जगह'],
  empty: ['খালি', 'Empty', 'ख़ाली'],
  seats: ['সিট আছে', 'Seats free', 'सीट है'],
  full: ['ভর্তি', 'Full', 'भरी'],

  // parcels
  delivered: ['দেওয়া হয়েছে', 'delivered', 'दे दिए'],
  cash: ['আপনার কাছে নগদ', 'Cash you hold', 'आपके पास नक़द'],
  cashMore: ['অফিসে জমা দিন', 'Give it to the office', 'ऑफ़िस में जमा करें'],
  allDone: ['সব পার্সেল দেওয়া হয়েছে', 'All parcels are delivered', 'सारे पार्सल दे दिए'],
  noParcels: ['কোনো পার্সেল নেই', 'No parcels', 'कोई पार्सल नहीं'],
  noParcelsMore: ['অফিস তুলে দিলে এখানে আসবে।', 'They come here when the office loads them.', 'ऑफ़िस चढ़ाएगा तो यहाँ आएँगे।'],
  leftParcels: ['টি পার্সেল এখনো বাকি। পরেও দিতে পারবেন।', 'parcels are left. You can deliver them later too.', 'पार्सल अभी बाक़ी हैं। बाद में भी दे सकते हैं।'],
  call: ['কল', 'Call', 'कॉल'],
  directions: ['রাস্তা', 'Way', 'रास्ता'],
  give: ['দিয়ে দিন', 'Hand over', 'दे दें'],
  problem: ['দেওয়া গেল না', 'Could not deliver', 'नहीं दे पाए'],
  take: ['নিন', 'Take', 'लें'],
  kg: ['কেজি', 'kg', 'किलो'],
  failedOnes: ['দেওয়া যায়নি', 'Not delivered', 'नहीं दिए गए'],
  locked: ['ভুল কোড বেশি হয়েছে। অফিসে ফোন করুন।', 'Too many wrong codes. Call the office.', 'बहुत बार ग़लत कोड। ऑफ़िस को फ़ोन करें।'],
  nearNext: ['পরের স্টপে', 'At the next stop', 'अगले स्टॉप पर'],
  why: ['কী সমস্যা?', 'What is the problem?', 'क्या दिक्कत है?'],
  nobodyHome: ['কেউ নেই', 'Nobody home', 'कोई नहीं है'],
  noAnswer: ['ফোন ধরে না', 'No answer', 'फ़ोन नहीं उठाते'],
  noAddress: ['ঠিকানা পাইনি', 'Address not found', 'पता नहीं मिला'],
  refused: ['নেবে না', 'Refused', 'लेने से मना'],
  otherReason: ['অন্য কিছু লিখুন', 'Write something else', 'कुछ और लिखें'],
  send: ['পাঠান', 'Send', 'भेजें'],
  askCash: ['টাকা নিন', 'Take the money', 'पैसे लें'],
  howMuch: ['কত টাকা নিলেন?', 'How much did you take?', 'कितने पैसे लिए?'],
  optional: ['না নিলে খালি রাখুন', 'leave it empty if nothing', 'न लिए हों तो ख़ाली छोड़ें'],
  lessPaid: ['কম নিচ্ছেন', 'less than asked', 'कम ले रहे हैं'],
  askCode: ['যিনি নেবেন তার কাছ থেকে ৪ সংখ্যার কোড নিন', 'Ask the receiver for the code of 4 digits', 'लेने वाले से 4 अंकों का कोड लें'],
  someoneElse: ['অন্য কেউ নিয়েছে', 'Someone else took it', 'किसी और ने लिया'],
  theirName: ['তার নাম', 'Their name', 'उनका नाम'],
  done: ['দিয়েছি', 'Delivered', 'दे दिया'],
  wrongCode: ['কোড ভুল। আবার জিজ্ঞেস করুন।', 'Wrong code. Ask again.', 'कोड ग़लत है। फिर पूछें।'],
  pickUp: ['তুলবেন', 'Pick up from', 'यहाँ से उठाएँ'],
  countGoods: ['মাল গুনে নিন', 'Count the goods', 'माल गिन लें'],
  countAgain: ['আবার গুনুন', 'Count again', 'फिर गिनें'],
  countTogether: ['যিনি নেবেন, তার সাথে গুনুন', 'Count together with the receiver', 'लेने वाले के साथ गिनें'],
  countFirst: ['আগে মাল গুনে নিন।', 'Count the goods first.', 'पहले माल गिन लें।'],
  fewer: ['কম', 'less', 'कम'],
  extra: ['বেশি', 'more', 'ज़्यादा'],
  oneLess: ['একটা কমান', 'one less', 'एक कम'],
  oneMore: ['একটা বাড়ান', 'one more', 'एक ज़्यादा'],
  allRight: ['সব ঠিক আছে', 'All is right', 'सब ठीक है'],
  saveOff: ['কম-বেশি লিখে রাখুন', 'Write down the difference', 'कम-ज़्यादा लिख लें'],
  whatHappened: ['কী হয়েছে (না লিখলেও চলে)', 'What happened (optional)', 'क्या हुआ (ज़रूरी नहीं)'],
  countPhotoLeft: ['হিসাব লেখা হয়েছে, ছবি যায়নি। আবার চাপুন।', 'The count is saved, the picture is not. Press again.', 'गिनती सेव हुई, फ़ोटो नहीं गई। फिर दबाएँ।'],
  sendPhoto: ['ছবি আবার পাঠান', 'Send the picture again', 'फ़ोटो फिर भेजें'],

  // pictures
  photo: ['ছবি (না দিলেও চলে)', 'A picture (optional)', 'फ़ोटो (ज़रूरी नहीं)'],
  camera: ['ছবি তুলুন', 'Take one', 'फ़ोटो लें'],
  gallery: ['গ্যালারি থেকে', 'From the gallery', 'गैलरी से'],
  badPhoto: ['এই ছবি নেওয়া যাচ্ছে না। আরেকটা দিন।', 'This picture cannot be used. Try another one.', 'यह फ़ोटो नहीं चलेगी। दूसरी दें।'],
  noCamera: ['ক্যামেরার অনুমতি নেই। ফোনের সেটিংস থেকে দিন।', 'The camera is not allowed. Allow it in the settings of the phone.', 'कैमरे की इजाज़त नहीं है। फ़ोन की सेटिंग से दें।'],
  withoutPhoto: ['ছবি ছাড়াই থাক', 'Leave it without a picture', 'बिना फ़ोटो रहने दें'],

  // costs
  costs: ['খরচ', 'Costs', 'ख़र्च'],
  costsOf: ['কোন ট্রিপের খরচ?', 'For which trip?', 'किस ट्रिप का ख़र्च?'],
  costsNow: ['এই ট্রিপ', 'This trip', 'यह ट्रिप'],
  noTripCost: ['কোনো ট্রিপের না, শুধু গাড়ির', 'No trip, only the vehicle', 'किसी ट्रिप का नहीं, सिर्फ़ गाड़ी का'],
  noCosts: ['এখনো কোনো খরচ লেখা নেই। উপরে চাপুন।', 'Nothing is written down yet. Press one above.', 'अभी कोई ख़र्च नहीं लिखा। ऊपर दबाएँ।'],
  total: ['মোট', 'Total', 'कुल'],
  byOffice: ['অফিস লিখেছে', 'written by the office', 'ऑफ़िस ने लिखा'],
  fuel: ['তেল', 'Fuel', 'तेल'],
  toll: ['টোল', 'Toll', 'टोल'],
  case: ['মামলা', 'Case', 'चालान'],
  maintenance: ['মেরামত', 'Repair', 'मरम्मत'],
  other: ['অন্য', 'Other', 'दूसरा'],
  allowance: ['ভাতা', 'Allowance', 'भत्ता'],
  paid: ['কত টাকা দিলেন?', 'How much did you pay?', 'कितने पैसे दिए?'],
  litres: ['কত লিটার', 'Litres', 'कितने लीटर'],
  litre: ['লিটার', 'litres', 'लीटर'],
  odometer: ['মিটারে কত কিমি (না দিলেও চলে)', 'Odometer, km (optional)', 'मीटर में कितने किमी (ज़रूरी नहीं)'],
  note: ['কোথায়, কেন (না দিলেও চলে)', 'Where, why (optional)', 'कहाँ, क्यों (ज़रूरी नहीं)'],
  hasPhoto: ['ছবি আছে', 'picture', 'फ़ोटो है'],
  photoLeft: ['টাকা লেখা হয়েছে, ছবি যায়নি। আবার চাপুন।', 'The amount is saved, the picture is not. Press again.', 'रक़म सेव हुई, फ़ोटो नहीं गई। फिर दबाएँ।'],
  remove: ['মুছুন', 'Delete', 'हटाएँ'],

  // the coming trips, and the day
  upNext: ['সামনের ট্রিপ', 'Your next trips', 'आने वाली ट्रिप'],
  noNext: ['আগামী ৭ দিনে আপনার কোনো ট্রিপ নেই।', 'You have no trip in the next 7 days.', 'अगले 7 दिन में आपकी कोई ट्रिप नहीं।'],
  afterThis: ['এর পরের ট্রিপ', 'After this trip', 'इसके बाद की ट्रिप'],
  now: ['এখনই', 'now', 'अभी'],
  mineTrips: ['আমার ট্রিপ', 'My trips', 'मेरी ट्रिप'],
  allTrips: ['আজকের সব', 'All of today', 'आज की सब'],
  routes: ['রুট', 'Routes', 'रूट'],
  noBoard: ['আজ কোনো ট্রিপ নেই।', 'There are no trips today.', 'आज कोई ट्रिप नहीं।'],
  noRoutes: ['এখনো কোনো রুট নেই।', 'No routes yet.', 'अभी कोई रूट नहीं।'],
  notice: ['নোটিশ', 'Notice', 'सूचना'],
  toBase: ['বেসের দিকে', 'To the base', 'बेस की तरफ़'],
  fromBase: ['বেস থেকে', 'From the base', 'बेस से'],
  noFixed: ['নির্দিষ্ট রুট নেই', 'No fixed route', 'तय रूट नहीं'],
  special: ['শুধু এই ট্রিপে আলাদা', 'Changed for this trip', 'सिर्फ़ इस ट्रिप में अलग'],
  isMine: ['আপনার', 'Yours', 'आपकी'],
  stWait: ['ড্রাইভারের অপেক্ষায়', 'Waiting for the driver', 'ड्राइवर का इंतज़ार'],
  stLater: ['পরে ছাড়বে', 'Scheduled', 'बाद में निकलेगी'],
  stLive: ['চলছে', 'On the way', 'चल रही है'],
  stQuiet: ['লোকেশন নেই', 'No location', 'लोकेशन नहीं'],
  stOver: ['শেষ', 'Over', 'ख़त्म'],
  stEarly: ['আগে শেষ', 'Ended early', 'पहले ख़त्म'],
  stNever: ['শুরু হয়নি', 'Did not begin', 'शुरू नहीं हुई'],
  onTime: ['সময়মতো', 'On time', 'समय पर'],
  late: ['দেরি', 'late', 'देर'],
  early: ['আগে', 'early', 'पहले'],
  stopsWord: ['স্টপ', 'stops', 'स्टॉप'],
  about: ['প্রায়', 'about', 'लगभग'],

  // map
  myBus: ['আমার গাড়ি', 'My vehicle', 'मेरी गाड़ी'],
  wholeRoute: ['পুরো রাস্তা', 'Whole route', 'पूरा रास्ता'],
  guide: ['গুগল ম্যাপে রাস্তা দেখুন', 'Open the way in Google Maps', 'गूगल मैप में रास्ता देखें'],
  noMap: ['ম্যাপ আসছে না। ইন্টারনেট এলে আসবে।', 'The map does not load. It comes with the internet.', 'मैप नहीं आ रहा। इंटरनेट आने पर आएगा।'],

  // history
  history: ['আগের ট্রিপ', 'My history', 'पुरानी ट्रिप'],
  noHistory: ['এই দিনে কোনো ট্রিপ নেই।', 'No trips on this day.', 'इस दिन कोई ट्रिप नहीं।'],
  carried: ['জন যাত্রী', 'riders', 'सवारी'],
  parcelsGiven: ['পার্সেল দিয়েছেন', 'parcels delivered', 'पार्सल दिए'],
  spent: ['খরচ', 'paid', 'ख़र्च'],
  topSpeed: ['সর্বোচ্চ গতি', 'Top speed', 'सबसे तेज़'],
  noGpsCame: ['লোকেশন আসেনি', 'No location came', 'लोकेशन नहीं आई'],

  // me
  driver: ['ড্রাইভার', 'Driver', 'ड्राइवर'],
  phone: ['ফোন', 'Phone', 'फ़ोन'],
  noPhone: ['দেওয়া নেই', 'Not given', 'नहीं दिया'],
  phoneWhy: ['অফিস এই নম্বরে ফোন করে।', 'The office calls this number.', 'ऑफ़िस इसी नंबर पर फ़ोन करता है।'],
  badPhone: ['মোবাইল নম্বর ঠিক নেই। আবার লিখুন।', 'The phone number is not right. Write it again.', 'मोबाइल नंबर ठीक नहीं है। फिर लिखें।'],
  picture: ['আমার ছবি', 'My picture', 'मेरी फ़ोटो'],
  id: ['আইডি', 'ID', 'आईडी'],
  branch: ['শাখা', 'Branch', 'शाखा'],
  vendor: ['মালিক', 'Vendor', 'मालिक'],
  contract: ['চাকরি', 'Contract', 'नौकरी'],
  permanent: ['স্থায়ী', 'Permanent', 'पक्की'],
  contractKind: ['চুক্তিতে', 'Contract', 'ठेके पर'],
  temporary: ['অস্থায়ী', 'Temporary', 'अस्थायी'],
  until: ['অ্যাপ চলবে', 'Access until', 'ऐप चलेगा'],
  papers: ['কাগজপত্র', 'Papers', 'काग़ज़ात'],
  ends: ['শেষ হবে', 'Until', 'तक'],
  ended: ['শেষ হয়ে গেছে', 'Ended', 'ख़त्म हो गया'],
  month: ['এই মাসে', 'This month', 'इस महीने'],
  trips: ['ট্রিপ', 'Trips', 'ट्रिप'],
  hours: ['ঘণ্টা রাস্তায়', 'Hours on the road', 'घंटे सड़क पर'],
  language: ['ভাষা', 'Language', 'भाषा'],
  look: ['রং', 'Look', 'रंग'],
  light: ['সাদা', 'Light', 'उजला'],
  dark: ['কালো', 'Dark', 'काला'],
  likePhone: ['ফোনের মতো', 'Like the phone', 'फ़ोन जैसा'],
  remindOn: ['ট্রিপের আগে মনে করাবে', 'Reminds you before a trip', 'ट्रिप से पहले याद दिलाएगा'],
  remindText: ['ছাড়ার ৩০ মিনিট আগে একবার, অ্যাপ বন্ধ থাকলেও।', 'Once, 30 minutes before you leave, also when the app is closed.', 'निकलने से 30 मिनट पहले एक बार, ऐप बंद हो तब भी।'],
  remindDenied: ['ফোনে এই অ্যাপের নোটিফিকেশন বন্ধ। এখানে চেপে চালু করুন।', 'Notifications of this app are blocked. Press here to allow them.', 'इस ऐप की सूचना बंद है। यहाँ दबाकर चालू करें।'],
  phoneReady: ['ফোন ঠিক আছে তো?', 'Is the phone ready?', 'फ़ोन तैयार है?'],
  gpsDenied: ['লোকেশনের অনুমতি নেই', 'Location is not allowed', 'लोकेशन की इजाज़त नहीं'],
  gpsDeniedMore: ['এখানে চাপুন, অনুমতিতে গিয়ে লোকেশন দিন।', 'Press here, open Permissions and allow location.', 'यहाँ दबाएँ, परमिशन में लोकेशन दें।'],
  gpsOff: ['ফোনের লোকেশন বন্ধ', 'Location is off', 'फ़ोन की लोकेशन बंद है'],
  gpsOffMore: ['এখানে চেপে চালু করুন।', 'Press here to turn it on.', 'यहाँ दबाकर चालू करें।'],
  precise: ['ফোন ঠিক জায়গা দিচ্ছে না', 'The phone gives only a rough place', 'फ़ोन सही जगह नहीं दे रहा'],
  preciseMore: ['লোকেশনের অনুমতিতে “Precise” চালু করুন।', 'Turn on “Precise” in the location permission.', 'लोकेशन परमिशन में “Precise” चालू करें।'],
  saver: ['স্ক্রিন বন্ধ হলে ফোন অ্যাপটা থামিয়ে দিতে পারে', 'The phone may stop the app when the screen is off', 'स्क्रीन बंद होने पर फ़ोन ऐप रोक सकता है'],
  saverMore: ['এখানে চেপে Routewell-কে “Unrestricted” বা “Don’t optimise” করুন।', 'Press here and set Routewell to “Unrestricted” or “Don’t optimise”.', 'यहाँ दबाकर Routewell को “Unrestricted” या “Don’t optimise” करें।'],
  autostart: ['Xiaomi, Oppo, Vivo, Realme ফোনে “Autostart” চালু রাখুন', 'On Xiaomi, Oppo, Vivo and Realme keep “Autostart” on', 'Xiaomi, Oppo, Vivo, Realme में “Autostart” चालू रखें'],
  newPassword: ['পাসওয়ার্ড বদলান', 'Change password', 'पासवर्ड बदलें'],
  passwordRule: ['নতুন পাসওয়ার্ড, কমপক্ষে ৮ অক্ষর', 'New password, 8 characters or more', 'नया पासवर्ड, कम से कम 8 अक्षर'],
  passwordSaved: ['নতুন পাসওয়ার্ড সেভ হয়েছে।', 'Your new password is saved.', 'नया पासवर्ड सेव हो गया।'],
  logout: ['বের হন', 'Log out', 'लॉग आउट'],
  logoutSure: ['অ্যাপ থেকে বের হবেন?', 'Log out of the app?', 'ऐप से लॉग आउट करें?'],
  logoutTrip: ['ট্রিপ চলছে। বের হলে অফিস আর গাড়ি দেখবে না।', 'A trip is running. If you log out the office no longer sees the vehicle.', 'ट्रिप चल रही है। लॉग आउट करने पर ऑफ़िस गाड़ी नहीं देखेगा।'],

  // what the phone shows outside the app
  running: ['ট্রিপ চলছে', 'Trip in progress', 'ट्रिप चल रही है'],
  runningMore: ['অফিস আপনার গাড়ি দেখছে। খুলতে চাপুন।', 'The office sees your vehicle. Tap to open.', 'ऑफ़िस आपकी गाड़ी देख रहा है। खोलने के लिए दबाएँ।'],
  soon: ['৩০ মিনিট পরে আপনার ট্রিপ', 'Your trip leaves in 30 minutes', '30 मिनट में आपकी ट्रिप'],
  chOffice: ['অফিসের খবর', 'Messages from the office', 'ऑफ़िस की ख़बर'],
  chRemind: ['ট্রিপের আগে', 'Before a trip', 'ट्रिप से पहले'],
};
const AT = { bn: 0, en: 1, hi: 2 };
const made = {};
/** All words of one language. */
export const wordsOf = (lang) => (made[lang] ??= Object.fromEntries(Object.entries(W).map(([k, v]) => [k, v[AT[lang]]])));
export const KEYS = Object.entries(W);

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

const CODES = { wrong_code: 'wrongCode', locked: 'locked', full: 'noSeat', count: 'countFirst' };
/** What to remember of an error: the key of our own words where there are some, or else the text of the server. */
export const troubleOf = (e) => CODES[e.code] ?? e.key ?? (e.status === 0 ? (e.late ? 'slow' : 'offline') : e.status === 401 ? 'expired' : e.message);
/** The server speaks English; to others only the next step helps. */
export const say = (lang, trouble) => wordsOf(lang)[trouble] ?? (lang === 'en' ? trouble : wordsOf(lang).failed);
