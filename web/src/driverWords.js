// The words of the page of a driver with an account. What it shares with the page of a driver from outside is in guestWords.js.
import { WORDS } from './guestWords.js';

const MORE = {
  bn: {
    menu: { map: 'আমার ট্রিপ', home: 'বাসের সময়', history: 'আগের ট্রিপ', timetable: 'রুট', logout: 'বের হন' },
    passenger: 'যাত্রী ট্রিপ', parcel: 'পার্সেল ট্রিপ', mixed: 'যাত্রী ও পার্সেল', charter: 'রিজার্ভ ট্রিপ', people: 'যাত্রী', parcels: 'পার্সেল', map: 'ম্যাপ',
    liveMore: 'অফিস গাড়ি দেখছে', noNetMore: 'চালাতে থাকুন। ইন্টারনেট এলে গাড়ি আবার দেখা যাবে।', precise: 'ফোনের সেটিংসে লোকেশনে “Precise” চালু করুন।', reconnect: 'ইন্টারনেট নেই',
    noTrip: 'এখন ট্রিপ নেই', noTripMore: 'অফিস ট্রিপ দিলে এখানে আসবে।', ready: 'ট্রিপ তৈরি', readyMore: 'গাড়ি ছাড়ার আগে “শুরু” চাপুন।', startsAt: 'ছাড়বে', overMore: 'এখন আর কেউ আপনার লোকেশন দেখছে না।', goOn: 'আগের ট্রিপ আবার চালু করুন',
    next: 'পরের স্টপ', last: 'শেষ স্টপ', minutes: 'মিনিট', nearly: 'এসে গেছেন', waitingHere: 'জন দাঁড়িয়ে আছে', nobody: 'কেউ দাঁড়িয়ে নেই', toBoard: 'জনের বুকিং', later: 'এর পরে',
    aboard: 'গাড়িতে', free: 'সিট খালি', less: 'একজন কমান', more: 'একজন বাড়ান', counterHint: 'বুকিং ছাড়া কেউ উঠলে +, নামলে −', gotOn: 'উঠেছে', absent: 'আসেনি', undo: 'ভুল হয়েছে', came: 'এসেছে', noStop: 'স্টপ বলা নেই', noBookings: 'কোনো বুকিং বাকি নেই', space: 'গাড়িতে জায়গা', empty: 'খালি', seats: 'সিট আছে', full: 'ভর্তি',
    delivered: 'দেওয়া হয়েছে', cash: 'আপনার কাছে নগদ', cashMore: 'অফিসে জমা দিন', allDone: 'সব পার্সেল দেওয়া হয়েছে', noParcels: 'কোনো পার্সেল নেই', noParcelsMore: 'অফিস তুলে দিলে এখানে আসবে।', left: 'বাকি পথ', leftParcels: 'টি পার্সেল এখনো বাকি। পরেও দিতে পারবেন।',
    call: 'কল', way: 'রাস্তা', give: 'দিয়ে দিন', problem: 'সমস্যা', take: 'নিন', kg: 'কেজি', failedOnes: 'দেওয়া যায়নি', locked: 'ভুল কোড বেশি হয়েছে। অফিসে ফোন করুন।', nearNext: 'পরের স্টপে',
    why: 'কী সমস্যা?', nobodyHome: 'কেউ নেই', noAnswer: 'ফোন ধরে না', noAddress: 'ঠিকানা পাইনি', refused: 'নেবে না', otherReason: 'অন্য কিছু', write: 'লিখুন', send: 'পাঠান', back: 'ফিরে যান',
    askCash: 'টাকা নিন', gotCash: 'টাকা পেয়েছি', askCode: 'যিনি নেবেন তার কাছ থেকে ৪ সংখ্যার কোড নিন', askPhoto: 'পার্সেলের ছবি তুলুন', photo: 'ছবি তুলুন', photoSaved: 'ছবি আছে। আবার তুলবেন?', photoAgain: 'আবার তুলতে ছবিতে চাপুন', optional: 'না তুললেও চলে', askSign: 'যিনি নেবেন তার সই নিন', signHere: 'আঙুল দিয়ে এখানে সই', clear: 'মুছুন', signSaved: 'সই নেওয়া আছে', askWho: 'কে নিল?', someoneElse: 'অন্য কেউ', theirName: 'তার নাম', nextStep: 'পরের ধাপ', done: 'দিয়েছি', saving: 'একটু অপেক্ষা করুন…', wrongCode: 'কোড ভুল। আবার জিজ্ঞেস করুন।',
    fuel: 'তেল নিয়েছি', litres: 'কত লিটার', paid: 'কত টাকা', odometer: 'মিটারে কত কিমি (না দিলেও চলে)', save: 'সেভ করুন', saved: 'লেখা হয়েছে',
  },
  en: {
    menu: { map: 'My trip', home: 'Bus schedule', history: 'My history', timetable: 'Routes', logout: 'Logout' },
    passenger: 'Passenger trip', parcel: 'Parcel trip', mixed: 'Riders and parcels', charter: 'Charter trip', people: 'Riders', parcels: 'Parcels', map: 'Map',
    liveMore: 'The office sees the vehicle', noNetMore: 'Keep driving. The vehicle is seen again when it is back.', precise: 'Turn on “Precise” location in the settings of the phone.', reconnect: 'No internet',
    noTrip: 'No trip now', noTripMore: 'It comes here when the office gives you one.', ready: 'Your trip is ready', readyMore: 'Press Start before you leave.', startsAt: 'Leaves', overMore: 'Nobody sees your location now.', goOn: 'Go on with the last trip',
    next: 'Next stop', last: 'Last stop', minutes: 'min', nearly: 'You are there', waitingHere: 'waiting', nobody: 'Nobody waits', toBoard: 'booked', later: 'After that',
    aboard: 'On board', free: 'Seats free', less: 'One less', more: 'One more', counterHint: 'Without a booking: + gets on, − gets off', gotOn: 'On board', absent: 'Absent', undo: 'Undo', came: 'Came', noStop: 'No stop given', noBookings: 'No booking is open', space: 'Room in the vehicle', empty: 'Empty', seats: 'Seats free', full: 'Full',
    delivered: 'delivered', cash: 'Cash you hold', cashMore: 'Give it to the office', allDone: 'All parcels are delivered', noParcels: 'No parcels', noParcelsMore: 'They come here when the office loads them.', left: 'Still to go', leftParcels: 'parcels are left. You can deliver them later too.',
    call: 'Call', way: 'Way', give: 'Hand over', problem: 'Problem', take: 'Take', kg: 'kg', failedOnes: 'Not delivered', locked: 'Too many wrong codes. Call the office.', nearNext: 'At the next stop',
    why: 'What is the problem?', nobodyHome: 'Nobody home', noAnswer: 'No answer', noAddress: 'Address not found', refused: 'Refused', otherReason: 'Something else', write: 'Write it', send: 'Send', back: 'Back',
    askCash: 'Take the money', gotCash: 'I have the money', askCode: 'Ask the receiver for the code of 4 digits', askPhoto: 'Take a photo of the parcel', photo: 'Take a photo', photoSaved: 'Photo is saved. Take another?', photoAgain: 'Tap the picture to take it again', optional: 'optional', askSign: 'Let the receiver sign', signHere: 'Sign here with a finger', clear: 'Clear', signSaved: 'A signature is saved already', askWho: 'Who took it?', someoneElse: 'Someone else', theirName: 'Their name', nextStep: 'Next', done: 'Delivered', saving: 'Please wait…', wrongCode: 'Wrong code. Ask again.',
    fuel: 'I took fuel', litres: 'Litres', paid: 'Paid (৳)', odometer: 'Odometer, km (optional)', save: 'Save', saved: 'Written down',
  },
};
export const DRIVER_WORDS = { bn: { ...WORDS.bn, ...MORE.bn }, en: { ...WORDS.en, ...MORE.en } };

const CODES = { wrong_code: 'wrongCode', locked: 'locked' };
/** What to remember of an error: the key of our own words where there are some, or else the text of the server. */
export const troubleOf = (e) => CODES[e.code] ?? (e instanceof TypeError ? 'offline' : e.message);
/** The server speaks English; to someone who chose Bangla only the next step helps. */
export const say = (t, lang, trouble) => t[trouble] ?? (lang === 'en' ? trouble : t.failed);
