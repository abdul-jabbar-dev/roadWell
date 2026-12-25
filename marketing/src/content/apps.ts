import type { StaticImageData } from 'next/image';
import adminToday from '@/images/admin-today-phone.webp';
import driverLive from '@/images/driverphone-live-phone.webp';
import riderMap from '@/images/rider-map-desktop.webp';

export type AppInfo = {
  id: 'rider' | 'driver' | 'admin';
  name: string;
  lead: string;
  short: string;
  who: string;
  image: { src: StaticImageData; alt: string; wide: boolean };
  does: { title: string; text: string }[];
};

export const APPS: AppInfo[] = [
  {
    id: 'rider',
    name: 'Rider app',
    lead: 'Riders choose their route and stop once. After that the app opens on what they want to know: how many minutes are left.',
    short: 'See the bus move, the minutes to your stop, and when to leave home.',
    who: 'Employees, students, parents and members',
    image: { src: riderMap, wide: true, alt: 'Rider screen of Routewell in a browser: nearby routes with minutes until the bus, a button “I am waiting at Mirpur 10”, and the bus on the map' },
    does: [
      { title: 'Live map and arrival time', text: 'The bus, its next stop and the minutes to yours. In slow traffic the time moves with the speed of the bus.' },
      { title: '“Leave now” alert', text: 'Turn it on for your stop, and the phone tells you when it is time to walk.' },
      { title: '“I am waiting here”', text: 'One press tells the driver that somebody is at the stop.' },
      { title: 'Seats', text: 'See free seats and book one. Riders see that a seat is taken, never by whom.' },
      { title: 'Timetable and notices', text: 'Today’s trips, and messages from the office such as an earlier first bus.' },
    ],
  },
  {
    id: 'driver',
    name: 'Driver app',
    lead: 'The driver presses Start before leaving and End after arriving. The phone does the rest, also with the screen off.',
    short: 'Press Start and drive. Large buttons, in Bangla first.',
    who: 'Bus, microbus and shuttle drivers',
    image: { src: driverLive, wide: false, alt: 'Driver screen in Bangla during a trip: next stop in 7 minutes, buttons for jam, breakdown and accident, an SOS button, and a large red End button' },
    does: [
      { title: 'One button to start', text: 'The trip is already there from the schedule. The location is sent until the trip ends, and not after it.' },
      { title: 'Works without internet', text: 'Positions are saved on the phone and sent when the connection is back. Nothing that was recorded is lost.' },
      { title: 'Jam, breakdown, accident', text: 'One press tells the office and the riders. No typing and no phone call while driving.' },
      { title: 'SOS', text: 'Two presses show a call for help on every office screen that looks after this bus.' },
      { title: 'People and parcels', text: 'Mark seats, count people who stand, and hand over parcels on the way.' },
    ],
  },
  {
    id: 'admin',
    name: 'Admin app',
    lead: 'It opens on Today: which buses are on the road, which are late, and what needs you. Use it on Android, or on a computer in the browser.',
    short: 'Every bus, trip and problem on one screen, on the phone or the web.',
    who: 'Transport managers, branch admins and dispatchers',
    image: { src: adminToday, wide: false, alt: 'Admin screen on a phone: three of four buses on the road, on time two of two, and a list of live trips with their next stop and status' },
    does: [
      { title: 'Today', text: 'Buses on the road, late trips, riders waiting at stops, and a list of what needs a decision.' },
      { title: 'Schedules', text: 'Plan a trip once for the days you choose. You see hours ahead when a trip has no driver.' },
      { title: 'Changes on the road', text: 'Give a running trip another bus or driver. Riders, seats and parcels stay on the trip.' },
      { title: 'Roles and branches', text: 'A dispatcher runs trips but cannot change routes. A branch admin works only in the branches you choose.' },
      { title: 'Reports', text: 'Trip history with the road that was driven, shift arrival, driver duty, fuel check, and who changed what.' },
    ],
  },
];
