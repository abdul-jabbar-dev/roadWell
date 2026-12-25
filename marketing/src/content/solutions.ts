import type { Qa } from './faq';

export type Solution = {
  id: string;
  name: string;
  heading: string;
  lead: string;
  teaser: string;
  needs: { need: string; answer: string }[];
  question: Qa;
};

export const SOLUTIONS: Solution[] = [
  {
    id: 'staff',
    name: 'Staff and factory buses',
    heading: 'Employee bus tracking for offices and factories',
    lead: 'Your staff know when to leave home. Your transport desk knows which bus will be late for the shift, before the shift starts.',
    teaser: 'See which bus will miss the start of a shift, while there is still time to act.',
    needs: [
      { need: 'Who will be late for the shift?', answer: 'The shift arrival report compares each bus with the start of the shift.' },
      { need: 'Buses for several offices', answer: 'Give each branch its own routes, people and join code. A branch admin sees only that branch.' },
      { need: 'Rented staff buses', answer: 'The company that rents you buses gets a login that shows only its own buses, drivers and trips.' },
      { need: 'The same trips every working day', answer: 'Plan a trip once, choose the days, and set holidays. Each day’s trip is ready before the driver arrives.' },
      { need: 'Seats', answer: 'Regular riders can hold a seat, and others book one that is free.' },
    ],
    question: { q: 'What is employee bus tracking software?', a: 'It shows where each staff bus is, when it will reach each stop, and whether it will arrive before the shift. Employees see it on their phones, and the transport desk sees all buses on one screen.' },
  },
  {
    id: 'school',
    name: 'School buses',
    heading: 'School bus tracking that families can check themselves',
    lead: 'Nobody has to stand at the roadside and guess. The family sees the bus on the way, and the school decides who is allowed to look.',
    teaser: 'Families check the bus themselves. The school approves every person who can see it.',
    needs: [
      { need: 'Only our families may see the bus', answer: 'A join code is not enough. The school approves each person, and can make a route visible only to chosen people.' },
      { need: 'The driver needs help', answer: 'Two presses on SOS and the call shows on every office screen, with the bus and its place.' },
      { need: 'Driving too fast', answer: 'Set a speed limit for your organization and see when a bus goes over it.' },
      { need: 'Papers of the vehicle', answer: 'Keep fitness, tax token, insurance and licences in one place. You are warned 30 days before one runs out.' },
      { need: 'A change for tomorrow', answer: 'Post a notice and it shows in the app, above the buses.' },
    ],
    question: { q: 'Can parents see the school bus?', a: 'Yes. A parent registers in the Rider app or the browser with the school’s code, and the school approves them. Then they see the bus, its next stop and its arrival time.' },
  },
  {
    id: 'university',
    name: 'University and campus buses',
    heading: 'University bus tracking for the whole campus',
    lead: 'Students see which bus is coming, where it is and whether a seat is free. The transport office stops answering the same question all morning.',
    teaser: 'Students see the timetable, the live bus and the free seats in one place.',
    needs: [
      { need: 'Many routes from many areas', answer: 'Students see the routes near them first, with the walk to the stop.' },
      { need: 'Full buses', answer: 'Riders see free seats before the bus arrives. The driver counts people who get on without a booking.' },
      { need: 'Several campuses', answer: 'Use a branch for each campus, with its own transport staff.' },
      { need: 'New students every semester', answer: 'Share one code. The transport office approves the requests from a list.' },
      { need: 'Exam days and holidays', answer: 'Skip or change one day of a plan without touching the rest.' },
    ],
    question: { q: 'How does a university bus tracking system work?', a: 'The driver’s phone sends the bus location during the trip. Students and staff open the app and see the bus on the map, its next stop and how many minutes are left.' },
  },
  {
    id: 'shuttle',
    name: 'Shuttles and hired vehicles',
    heading: 'Shuttle tracking software for your own and hired vehicles',
    lead: 'Run your regular shuttles from a schedule. When you hire a bus or a microbus for one day, send its driver a link and it is on your map too.',
    teaser: 'Send a hired driver one link, and the vehicle is on your map for that trip.',
    needs: [
      { need: 'A driver we do not know', answer: 'An instant link works for one trip only. The driver needs no app and no account.' },
      { need: 'The same loop many times a day', answer: 'Plan each departure. If a bus is still away, you see the later start before it happens.' },
      { need: 'Goods as well as people', answer: 'Load parcels on a trip, and let the driver confirm the handover with a code.' },
      { need: 'A vehicle that breaks down', answer: 'Change the vehicle or driver on the road. Riders keep their seats.' },
      { need: 'What it costs', answer: 'Switch on costs to record fuel, tolls and repairs for each trip.' },
    ],
    question: { q: 'What does shuttle tracking software do?', a: 'It shows each shuttle on a live map, works out when it reaches the next stops, and lets one person plan, start and change trips. Riders see the arrival time on their phones.' },
  },
];
