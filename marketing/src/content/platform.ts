import type { ScreenId } from './screens';

export type Item = { title: string; text: string };
export type Module = { id: string; name: string; title: string; text: string; screen: ScreenId; items: Item[] };

const EN: Module[] = [
  { id: 'live', name: 'Live operations', title: 'Every vehicle, on one screen', screen: 'map',
    text: 'Dispatchers see each vehicle with its driver, next stop and delay, and act on exceptions while the vehicle is still on the road.',
    items: [
      { title: 'Arrival times', text: 'Recalculated for every stop as traffic changes.' },
      { title: 'Exceptions first', text: 'Late, off route, broken down and out of contact.' },
      { title: 'Vehicle or driver change', text: 'Reassign a running trip. Bookings and goods stay on it.' },
      { title: '30 days of history', text: 'Route driven, stop times, delays and top speed.' },
    ] },
  { id: 'planning', name: 'Scheduling', title: 'One plan for shifts, routes and branches', screen: 'schedules',
    text: 'Recurring trips are created from the plan each day, with vehicle and driver assigned. Planners handle only the changes.',
    items: [
      { title: 'Shifts and holidays', text: 'Set for one branch or the whole organization.' },
      { title: 'Conflict checks', text: 'Double bookings and missing drivers appear before departure.' },
      { title: 'Knock-on delays', text: 'See how a late trip affects the next one.' },
      { title: 'Branch control', text: 'Own routes and staff for each branch, one view for head office.' },
    ] },
  { id: 'passengers', name: 'Passenger service', title: 'Passengers informed without a phone call', screen: 'rider',
    text: 'Employees, students and guests follow their own bus and know when to leave.',
    items: [
      { title: 'Minutes to the stop', text: 'With an alert when it is time to walk.' },
      { title: 'Seat booking', text: 'Single bookings, and fixed seats for regular passengers.' },
      { title: 'Waiting passengers', text: 'Drivers and dispatchers see the number at each stop.' },
      { title: 'Approved access', text: 'Your office admits each person, and can remove them.' },
    ] },
  { id: 'drivers', name: 'Drivers and safety', title: 'Clear duty records and faster help', screen: 'driver',
    text: 'A simple driver app in Bangla or English, with the records that a safety review needs.',
    items: [
      { title: 'Duty and overtime', text: 'Check-in, check-out and driving hours for each driver.' },
      { title: 'Rest and papers', text: 'Your rules warn about, or stop, a trip without enough rest or with expired papers.' },
      { title: 'Speed limit', text: 'Speeding is reported and kept with the trip.' },
      { title: 'SOS', text: 'Two presses alert the office until somebody responds.' },
    ] },
  { id: 'goods', name: 'Goods and delivery', title: 'Every handover counted and confirmed', screen: 'parcels',
    text: 'Move stock and parcels on dedicated or scheduled trips, with evidence from loading to receipt.',
    items: [
      { title: 'Count at both ends', text: 'A difference is reported to the office at once.' },
      { title: 'Handover code', text: 'Goods are released only against the receiver’s code.' },
      { title: 'Photo and signature', text: 'Proof of delivery, kept for 90 days.' },
      { title: 'Weight limits', text: 'Parcels join the next trip that has capacity.' },
    ] },
  { id: 'vendors', name: 'Vendor management', title: 'Pay vendors for the service delivered', screen: 'vendors',
    text: 'Hired vehicles run on the same map and are measured against the target in your contract.',
    items: [
      { title: 'On-time target', text: 'Penalties follow from the target you agreed.' },
      { title: 'Billing export', text: 'Completed trips at the agreed price.' },
      { title: 'Vendor login', text: 'Vendors manage their own drivers and vehicles.' },
      { title: 'One-trip hire', text: 'Send a link to the driver. No app or account is needed.' },
    ] },
  { id: 'cost', name: 'Fuel and cost', title: 'The true cost of every trip', screen: 'cost',
    text: 'Fuel, tolls, repairs and vendor rent come together per trip, route, kilometre and passenger.',
    items: [
      { title: 'Fuel check', text: 'Litres filled against distance and expected mileage.' },
      { title: 'Route margin', text: 'Cost of each route against the price you bill.' },
      { title: 'Occupancy', text: 'Passengers and free seats on each trip.' },
      { title: 'Export', text: 'Trips, costs and vendor bills as spreadsheet files.' },
    ] },
];

const BN: Module[] = [
  { id: 'live', name: 'লাইভ পরিচালনা', title: 'প্রতিটি গাড়ি এক পর্দায়', screen: 'map',
    text: 'ড্রাইভার, পরের স্টপ ও দেরিসহ প্রতিটি গাড়ি দেখা যায়। গাড়ি রাস্তায় থাকতেই অফিস ব্যবস্থা নিতে পারে।',
    items: [
      { title: 'পৌঁছানোর সময়', text: 'যানজট অনুযায়ী প্রতিটি স্টপের সময় হালনাগাদ হয়।' },
      { title: 'ব্যতিক্রম সবার আগে', text: 'দেরি, ভুল পথ, গাড়ি নষ্ট বা যোগাযোগ বিচ্ছিন্ন।' },
      { title: 'গাড়ি বা ড্রাইভার বদল', text: 'চলতি ট্রিপেই করা যায়। বুকিং ও পণ্য ঠিক থাকে।' },
      { title: '৩০ দিনের ইতিহাস', text: 'পথ, স্টপের সময়, দেরি ও সর্বোচ্চ গতি।' },
    ] },
  { id: 'planning', name: 'সময়সূচি', title: 'শিফট, রুট ও ব্রাঞ্চের এক পরিকল্পনা', screen: 'schedules',
    text: 'নিয়মিত ট্রিপ প্রতিদিন গাড়ি ও ড্রাইভারসহ তৈরি হয়। আপনি শুধু পরিবর্তনগুলো দেখেন।',
    items: [
      { title: 'শিফট ও ছুটি', text: 'এক ব্রাঞ্চ বা পুরো প্রতিষ্ঠানের জন্য।' },
      { title: 'সংঘাত যাচাই', text: 'একই গাড়ির দুই ট্রিপ বা ড্রাইভারের অভাব আগেই ধরা পড়ে।' },
      { title: 'দেরির প্রভাব', text: 'এক ট্রিপ দেরি হলে পরেরটির কী হবে তা দেখা যায়।' },
      { title: 'ব্রাঞ্চের নিয়ন্ত্রণ', text: 'ব্রাঞ্চের নিজস্ব রুট ও কর্মী, প্রধান অফিসে সব একসাথে।' },
    ] },
  { id: 'passengers', name: 'যাত্রী সেবা', title: 'ফোন ছাড়াই যাত্রীর কাছে সঠিক তথ্য', screen: 'rider',
    text: 'কর্মী, শিক্ষার্থী ও অতিথি নিজের বাস দেখেন, আর জানেন কখন বের হতে হবে।',
    items: [
      { title: 'স্টপে আসার সময়', text: 'বের হওয়ার সময় হলে সতর্কবার্তা।' },
      { title: 'সিট বুকিং', text: 'একবারের বুকিং, আর নিয়মিত যাত্রীর নির্দিষ্ট সিট।' },
      { title: 'অপেক্ষমাণ যাত্রী', text: 'কোন স্টপে কতজন, ড্রাইভার ও অফিস দেখে।' },
      { title: 'অনুমোদিত প্রবেশ', text: 'আপনার অফিস প্রত্যেককে অনুমতি দেয়, বাতিলও করতে পারে।' },
    ] },
  { id: 'drivers', name: 'ড্রাইভার ও নিরাপত্তা', title: 'ডিউটির স্পষ্ট রেকর্ড, দ্রুত সহায়তা', screen: 'driver',
    text: 'বাংলা ড্রাইভার অ্যাপ, সাথে নিরাপত্তা পর্যালোচনার জন্য দরকারি রেকর্ড।',
    items: [
      { title: 'ডিউটি ও ওভারটাইম', text: 'প্রত্যেক ড্রাইভারের শুরু, শেষ ও চালানোর সময়।' },
      { title: 'বিরতি ও কাগজপত্র', text: 'বিরতি কম বা কাগজের মেয়াদ শেষ হলে সতর্কতা, অথবা ট্রিপ বন্ধ।' },
      { title: 'গতিসীমা', text: 'সীমা পার হলে অফিস জানে, ট্রিপের সাথে রেকর্ড থাকে।' },
      { title: 'SOS', text: 'দুইবার চাপলে সংকেত যায়, কেউ সাড়া না দেওয়া পর্যন্ত থাকে।' },
    ] },
  { id: 'goods', name: 'পণ্য ও ডেলিভারি', title: 'প্রতিটি হস্তান্তর গণনা করা ও নিশ্চিত', screen: 'parcels',
    text: 'আলাদা বা নিয়মিত ট্রিপে পণ্য পাঠান, তোলা থেকে বুঝে নেওয়া পর্যন্ত প্রমাণসহ।',
    items: [
      { title: 'দুই প্রান্তে গণনা', text: 'সংখ্যা না মিললে অফিস সাথে সাথে জানে।' },
      { title: 'হস্তান্তর কোড', text: 'প্রাপকের কোড ছাড়া পণ্য দেওয়া হয় না।' },
      { title: 'ছবি ও স্বাক্ষর', text: 'ডেলিভারির প্রমাণ, ৯০ দিন সংরক্ষিত।' },
      { title: 'ওজনের সীমা', text: 'জায়গা থাকলে পার্সেল পরের ট্রিপে ওঠে।' },
    ] },
  { id: 'vendors', name: 'ভেন্ডর ব্যবস্থাপনা', title: 'যে সেবা পেয়েছেন, শুধু তার বিল', screen: 'vendors',
    text: 'ভাড়ার গাড়িও একই ম্যাপে চলে, আর চুক্তির লক্ষ্যের সাথে মাপা হয়।',
    items: [
      { title: 'সময়ানুবর্তিতার লক্ষ্য', text: 'আপনার ঠিক করা লক্ষ্য থেকে জরিমানা হিসাব হয়।' },
      { title: 'বিলের তথ্য', text: 'সম্পন্ন ট্রিপ, চুক্তির দামে।' },
      { title: 'ভেন্ডরের লগইন', text: 'ভেন্ডর নিজের ড্রাইভার ও গাড়ি সামলান।' },
      { title: 'এক ট্রিপের ভাড়া', text: 'ড্রাইভারকে লিংক পাঠান। অ্যাপ বা অ্যাকাউন্ট লাগে না।' },
    ] },
  { id: 'cost', name: 'তেল ও খরচ', title: 'প্রতিটি ট্রিপের প্রকৃত খরচ', screen: 'cost',
    text: 'তেল, টোল, মেরামত ও ভাড়া মিলিয়ে ট্রিপ, রুট, কিলোমিটার ও যাত্রীপ্রতি হিসাব।',
    items: [
      { title: 'তেলের হিসাব', text: 'দূরত্ব ও মাইলেজের সাথে ভরা তেলের তুলনা।' },
      { title: 'রুটের লাভ', text: 'রুটের খরচ আর আপনার বিল পাশাপাশি।' },
      { title: 'সিটের ব্যবহার', text: 'প্রতি ট্রিপে যাত্রী ও খালি সিট।' },
      { title: 'এক্সপোর্ট', text: 'ট্রিপ, খরচ ও বিল স্প্রেডশিট ফাইলে।' },
    ] },
];

export const MODULES = { en: EN, bn: BN };
