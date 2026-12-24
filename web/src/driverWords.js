// The words of the page of a driver with an account. What it shares with the page of a driver from outside is in guestWords.js.
import { WORDS } from './guestWords.js';

export const UNITS = { piece: 'pieces', carton: 'cartons', sack: 'sacks', roll: 'rolls', dozen: 'dozen', kg: 'kg' };
/** The word for so many of them: '1 carton'. In Bangla it stays the same. */
export const unitFor = (units, unit, n) => (units === UNITS && n === 1 ? UNITS[unit].replace(/s$/, '') : units[unit]);

const MORE = {
  bn: {
    remind: { title: 'ট্রিপের আগে জানাবো?', text: 'ছাড়ার ৩০ মিনিট আগে একবার, অ্যাপ বন্ধ থাকলেও। বাড়তি কিছু পাঠানো হবে না।', on: 'হ্যাঁ, জানান', no: 'এখন না', denied: 'ফোনে এই অ্যাপের নোটিফিকেশন বন্ধ করা আছে। ফোনের সেটিংস থেকে চালু করুন।', install: 'আইফোনে আগে শেয়ার বাটন থেকে “Add to Home Screen” চাপুন, তারপর সেখান থেকে খুলুন।', isOn: 'ট্রিপের আগে জানাবে', isOff: 'ট্রিপের আগে জানাবে না' },
    upNext: 'সামনের ট্রিপ', today: 'আজ', tomorrow: 'কাল',
    menu: { map: 'আমার ট্রিপ', home: 'বাসের সময়', history: 'আগের ট্রিপ', timetable: 'রুট', logout: 'বের হন' },
    passenger: 'যাত্রী ট্রিপ', parcel: 'পার্সেল ট্রিপ', mixed: 'যাত্রী ও পার্সেল', charter: 'রিজার্ভ ট্রিপ', people: 'যাত্রী', parcels: 'পার্সেল', map: 'ম্যাপ',
    liveMore: 'অফিস গাড়ি দেখছে', noNetMore: 'চালাতে থাকুন। ইন্টারনেট এলে গাড়ি আবার দেখা যাবে।', elsewhere: 'এই ট্রিপ এখন আরেকটা ফোনে চলছে। এই ফোনে চালাতে চাইলে উপরের বাটন চাপুন।', precise: 'ফোনের সেটিংসে লোকেশনে “Precise” চালু করুন।', reconnect: 'ইন্টারনেট নেই',
    noTrip: 'এখন ট্রিপ নেই', noTripMore: 'অফিস ট্রিপ দিলে এখানে আসবে।', ready: 'ট্রিপ তৈরি', readyMore: 'গাড়ি ছাড়ার আগে “শুরু” চাপুন।', startsAt: 'ছাড়বে', overMore: 'এখন আর কেউ আপনার লোকেশন দেখছে না।', goOn: 'আগের ট্রিপ আবার চালু করুন',
    next: 'পরের স্টপ', last: 'শেষ স্টপ', minutes: 'মিনিট', nearly: 'এসে গেছেন', waitingHere: 'জন দাঁড়িয়ে আছে', nobody: 'কেউ দাঁড়িয়ে নেই', toBoard: 'জনের বুকিং', later: 'এর পরে',
    aboard: 'গাড়িতে', free: 'সিট খালি', less: 'একজন কমান', more: 'একজন বাড়ান', counterHint: 'সিটে চাপুন: কেউ বসলে সবুজ, আবার চাপলে খালি', front: 'সামনে', seat: 'সিট', seatsIn: 'সিট', seatFree: 'খালি', seatBooked: 'বুকিং', seatOut: 'নষ্ট', standing: 'দাঁড়িয়ে', noSeat: 'সিট আর খালি নেই', gotOn: 'উঠেছে', absent: 'আসেনি', undo: 'ভুল হয়েছে', came: 'এসেছে', noStop: 'স্টপ বলা নেই', noBookings: 'কোনো বুকিং বাকি নেই', space: 'গাড়িতে জায়গা', empty: 'খালি', seats: 'সিট আছে', full: 'ভর্তি',
    delivered: 'দেওয়া হয়েছে', cash: 'আপনার কাছে নগদ', cashMore: 'অফিসে জমা দিন', allDone: 'সব পার্সেল দেওয়া হয়েছে', noParcels: 'কোনো পার্সেল নেই', noParcelsMore: 'অফিস তুলে দিলে এখানে আসবে।', left: 'বাকি পথ', leftParcels: 'টি পার্সেল এখনো বাকি। পরেও দিতে পারবেন।',
    call: 'কল', way: 'রাস্তা', give: 'দিয়ে দিন', problem: 'সমস্যা', take: 'নিন', kg: 'কেজি', failedOnes: 'দেওয়া যায়নি', locked: 'ভুল কোড বেশি হয়েছে। অফিসে ফোন করুন।', nearNext: 'পরের স্টপে',
    why: 'কী সমস্যা?', nobodyHome: 'কেউ নেই', noAnswer: 'ফোন ধরে না', noAddress: 'ঠিকানা পাইনি', refused: 'নেবে না', otherReason: 'অন্য কিছু', write: 'লিখুন', send: 'পাঠান', back: 'ফিরে যান',
    askCash: 'টাকা নিন', howMuch: 'কত টাকা নিলেন?', optional: 'না নিলে খালি রাখুন', lessPaid: 'কম নিচ্ছেন', askCode: 'যিনি নেবেন তার কাছ থেকে ৪ সংখ্যার কোড নিন', someoneElse: 'অন্য কেউ নিয়েছে', theirName: 'তার নাম', done: 'দিয়েছি', saving: 'একটু অপেক্ষা করুন…', wrongCode: 'কোড ভুল। আবার জিজ্ঞেস করুন।',
    costs: 'পথের খরচ', paidFor: { fuel: 'তেল', toll: 'টোল', case: 'মামলা', maintenance: 'মেরামত', other: 'অন্য' }, howMuchPaid: 'কত টাকা দিলেন?', litres: 'কত লিটার', litre: 'লিটার', odometer: 'মিটারে কত কিমি (না দিলেও চলে)', noteMaybe: 'কোথায়, কেন (না দিলেও চলে)', save: 'সেভ করুন',
    addPhoto: 'রসিদের ছবি দিন (না দিলেও চলে)', otherPhoto: 'অন্য ছবি দিন', hasPhoto: 'ছবি আছে', badPhoto: 'এই ছবি নেওয়া যাচ্ছে না। আরেকটা দিন।', photoLeft: 'টাকা লেখা হয়েছে, ছবি যায়নি। আবার চাপুন।', withoutPhoto: 'ছবি ছাড়াই থাক', takeBack: 'মুছুন',
    units: { piece: 'পিস', carton: 'কার্টন', sack: 'বস্তা', roll: 'রোল', dozen: 'ডজন', kg: 'কেজি' }, pickUp: 'তুলবেন', countGoods: 'মাল গুনে নিন', countAgain: 'আবার গুনুন', countTogether: 'যিনি নেবেন, তার সাথে গুনুন', countFirst: 'আগে মাল গুনে নিন।', fewer: 'কম', extra: 'বেশি', oneLess: 'একটা কমান', oneMore: 'একটা বাড়ান',
    allRight: 'সব ঠিক আছে', saveOff: 'কম-বেশি লিখে রাখুন', whatHappened: 'কী হয়েছে (না লিখলেও চলে)', goodsPhoto: 'মালের ছবি দিন (না দিলেও চলে)', countPhotoLeft: 'হিসাব লেখা হয়েছে, ছবি যায়নি। আবার চাপুন।', sendPhoto: 'ছবি আবার পাঠান', seePhoto: 'ছবি দেখুন',
  },
  en: {
    remind: { title: 'Remind you before a trip?', text: 'Once, 30 minutes before you leave, also when the app is closed. Nothing else is sent.', on: 'Yes, remind me', no: 'Not now', denied: 'Notifications of this app are blocked on your phone. Allow them in the settings of the phone.', install: 'On an iPhone, first press Share and “Add to Home Screen”, then open the app from there.', isOn: 'Reminders are on', isOff: 'Reminders are off' },
    upNext: 'Your next trips', today: 'Today', tomorrow: 'Tomorrow',
    menu: { map: 'My trip', home: 'Bus schedule', history: 'My history', timetable: 'Routes', logout: 'Logout' },
    passenger: 'Passenger trip', parcel: 'Parcel trip', mixed: 'Riders and parcels', charter: 'Charter trip', people: 'Riders', parcels: 'Parcels', map: 'Map',
    liveMore: 'The office sees the vehicle', noNetMore: 'Keep driving. The vehicle is seen again when it is back.', elsewhere: 'Another phone drives this trip now. To go on with this one, press the button above.', precise: 'Turn on “Precise” location in the settings of the phone.', reconnect: 'No internet',
    noTrip: 'No trip now', noTripMore: 'It comes here when the office gives you one.', ready: 'Your trip is ready', readyMore: 'Press Start before you leave.', startsAt: 'Leaves', overMore: 'Nobody sees your location now.', goOn: 'Go on with the last trip',
    next: 'Next stop', last: 'Last stop', minutes: 'min', nearly: 'You are there', waitingHere: 'waiting', nobody: 'Nobody waits', toBoard: 'booked', later: 'After that',
    aboard: 'On board', free: 'Seats free', less: 'One less', more: 'One more', counterHint: 'Tap a seat: green is taken, tap again to free it', front: 'Front', seat: 'Seat', seatsIn: 'seats', seatFree: 'Free', seatBooked: 'Booked', seatOut: 'Broken', standing: 'Standing', noSeat: 'No seat is free any more', gotOn: 'On board', absent: 'Absent', undo: 'Undo', came: 'Came', noStop: 'No stop given', noBookings: 'No booking is open', space: 'Room in the vehicle', empty: 'Empty', seats: 'Seats free', full: 'Full',
    delivered: 'delivered', cash: 'Cash you hold', cashMore: 'Give it to the office', allDone: 'All parcels are delivered', noParcels: 'No parcels', noParcelsMore: 'They come here when the office loads them.', left: 'Still to go', leftParcels: 'parcels are left. You can deliver them later too.',
    call: 'Call', way: 'Way', give: 'Hand over', problem: 'Problem', take: 'Take', kg: 'kg', failedOnes: 'Not delivered', locked: 'Too many wrong codes. Call the office.', nearNext: 'At the next stop',
    why: 'What is the problem?', nobodyHome: 'Nobody home', noAnswer: 'No answer', noAddress: 'Address not found', refused: 'Refused', otherReason: 'Something else', write: 'Write it', send: 'Send', back: 'Back',
    askCash: 'Take the money', howMuch: 'How much did you take?', optional: 'leave it empty if nothing', lessPaid: 'less than asked', askCode: 'Ask the receiver for the code of 4 digits', someoneElse: 'Someone else took it', theirName: 'Their name', done: 'Delivered', saving: 'Please wait…', wrongCode: 'Wrong code. Ask again.',
    costs: 'Costs on the way', paidFor: { fuel: 'Fuel', toll: 'Toll', case: 'Case', maintenance: 'Repair', other: 'Other' }, howMuchPaid: 'How much did you pay?', litres: 'Litres', litre: 'litres', odometer: 'Odometer, km (optional)', noteMaybe: 'Where, why (optional)', save: 'Save',
    addPhoto: 'Add a picture of the receipt (optional)', otherPhoto: 'Another picture', hasPhoto: 'picture', badPhoto: 'This picture cannot be used. Try another one.', photoLeft: 'The amount is saved, the picture is not. Press again.', withoutPhoto: 'Leave it without a picture', takeBack: 'Delete',
    units: UNITS, pickUp: 'Pick up from', countGoods: 'Count the goods', countAgain: 'Count again', countTogether: 'Count together with the receiver', countFirst: 'Count the goods first.', fewer: 'less', extra: 'more', oneLess: 'one less', oneMore: 'one more',
    allRight: 'All is right', saveOff: 'Write down the difference', whatHappened: 'What happened (optional)', goodsPhoto: 'Add a picture of the goods (optional)', countPhotoLeft: 'The count is saved, the picture is not. Press again.', sendPhoto: 'Send the picture again', seePhoto: 'see the picture',
  },
};
export const DRIVER_WORDS = { bn: { ...WORDS.bn, ...MORE.bn }, en: { ...WORDS.en, ...MORE.en } };

const CODES = { wrong_code: 'wrongCode', locked: 'locked', full: 'noSeat', count: 'countFirst' };
/** What to remember of an error: the key of our own words where there are some, or else the text of the server. */
export const troubleOf = (e) => CODES[e.code] ?? (e instanceof TypeError ? 'offline' : e.message);
/** The server speaks English; to someone who chose Bangla only the next step helps. */
export const say = (t, lang, trouble) => t[trouble] ?? (lang === 'en' ? trouble : t.failed);
