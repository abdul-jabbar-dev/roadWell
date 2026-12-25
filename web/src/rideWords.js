// The words of a ride by its code (see RideCode.jsx): English and Bangla.
export const RIDE_WORDS = {
  en: {
    button: 'Ride code', say: 'Anyone with this code can follow this ride, without an account. It ends with the ride.', off: 'The code of this ride is switched off.', switchOff: 'Switch off', switchOn: 'Switch on',
    haveCode: 'I have a ride code', enter: 'Enter the 6-digit code of the ride', see: 'See the ride', back: 'Back', leave: 'Leave this ride',
    over: 'This ride is over.', bad_code: 'This code does not work. Check it, or ask for the code of the ride that runs now.', too_many: 'Too many tries. Wait a while.', offline: 'No answer. Trying again.',
    waiting: 'The vehicle has not sent its place yet.', paused: 'The vehicle is waiting.', old: 'The place shown is not new.', min: (n) => `${n} min`, passed: 'Passed',
  },
  bn: {
    button: 'রাইড কোড', say: 'এই কোড যার কাছে থাকবে, অ্যাকাউন্ট ছাড়াই এই রাইড দেখতে পারবে। রাইড শেষ হলে কোডও শেষ।', off: 'এই রাইডের কোড বন্ধ আছে।', switchOff: 'বন্ধ করুন', switchOn: 'চালু করুন',
    haveCode: 'আমার কাছে রাইড কোড আছে', enter: 'রাইডের ৬ অঙ্কের কোড লিখুন', see: 'রাইড দেখুন', back: 'ফিরে যান', leave: 'রাইড থেকে বের হোন',
    over: 'এই রাইড শেষ হয়ে গেছে।', bad_code: 'এই কোড কাজ করছে না। মিলিয়ে দেখুন, বা এখন যে রাইড চলছে তার কোড চান।', too_many: 'অনেকবার চেষ্টা হয়েছে। একটু পরে আবার করুন।', offline: 'উত্তর আসছে না। আবার চেষ্টা হচ্ছে।',
    waiting: 'গাড়ি এখনো তার অবস্থান পাঠায়নি।', paused: 'গাড়ি থেমে আছে।', old: 'দেখানো অবস্থানটা নতুন না।', min: (n) => `${n.toLocaleString('bn-BD')} মিনিট`, passed: 'পার হয়েছে',
  },
};
