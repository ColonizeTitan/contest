// Story and conversation text. The NavComms passage is from the contest's 2016 Twine source by Jim Salsman.
export const GUIDE = 'Ines Okafor, Navigation and Communications Officer';
export const STORY = {
  intro: { title: 'Before you board', text: [
    'You have booked a commercial fare to Titan, the largest moon of Saturn. The ground is water ice at 94 K. The air is mostly nitrogen, 1.5 times as thick as at sea level on Earth, and the rain is methane.',
    'The line needs one number from you first. What would it cost to build a colony there? Give your honest estimate; there is no wrong answer yet.'] },
  fare: { title: 'Your ticket price' },
  nav: { title: 'Welcome aboard', text: [
    `Hello. I'm ${GUIDE}, your guide, for the next thirty seconds at least, to navigational communications.`,
    'As you agreed when you bid on your commercial fare, you are going to be helping to colonize Titan. As this is a private cruise, you will not be penalized if you fail to help colonize Titan, but you may be penalized if you hinder the colonization of the Saturnian moons.',
    'Your initial assignment is easy: draft your colonization plan. You have been provided with information processing equipment similar to that found on Earth, with which you may draft a new plan, or edit any of the example plans. Our experts will evaluate plans and questions you may submit. If you are lucky, your design might be chosen as a prototype station colony closer to Earth.',
    'Safe journey and many happy returns!'] },
};
const n = (x) => x.toLocaleString('en-US');
const back = ['Something else.', 'start'], bye = ['Goodbye.', null];
export const PEOPLE = [
  { id: 'ines', name: 'Ines', role: 'Navigation and communications', suit: 0x7a5fb0, at: [.35, 1.8], talk: {
    start: { say: (c) => `You made it down. ${n(c.boarded)} ${c.boarded === 1 ? 'person has' : 'people have'} boarded so far. Do you need directions, or a radio?`, go: [['How do I call home?', 'radio'], ['What should I do here?', 'todo'], ['Are you a robot?', 'robot'], bye] },
    radio: { say: 'Send a message and wait. One way takes between 68 and 90 minutes, so nobody on Earth can talk you through an emergency. That is why the plans need a clinic.', go: [back, bye] },
    todo: { say: 'Try a shift to help the whole town grow. Or create a plan for the contest and see how many people survive 30 years.', go: [['Where are the plans?', null, '#/plans'], back, bye] },
    robot: { say: 'No. I checked.', go: [['And the others?', 'others'], back, bye] },
    others: { say: 'Most of them. A blue light means that a person indoors is driving. A green light means that it makes up its own mind.', go: [back, bye] } } },
  { id: 'tomas', name: 'Tomás', role: 'Reactor engineer', kind: 'remote', suit: 0xf4d06f, at: [16, -8], talk: {
    start: { say: (c) => `The reactor crew has done ${n(c.power)} shifts. Ask me why we have no solar panels.`, go: [['Why no solar panels?', 'solar'], ['What if the reactor stops?', 'stop'], ['Are you a robot?', 'robot'], bye] },
    solar: { say: 'Saturn gets about 1% of the sunlight that Earth gets, and the haze takes most of that. On the ground it is roughly a thousandth of a sunny day at home.', go: [['And the crops?', 'lamps'], back, bye] },
    lamps: { say: 'Lamps, all of them. In your plan, power goes to heat and air first. The greenhouse gets what is left.', go: [back, bye] },
    stop: { say: 'It is 94 kelvin outside. We would have hours, not days. A second reactor looks expensive until the first one trips.', go: [back, bye] },
    robot: { say: 'This is. I am Tomás, and I am in the dome with a cup of tea. When the job is next to a reactor, you send a machine.', go: [['Why not drive it from Earth?', 'far'], back, bye] },
    far: { say: 'Because the picture takes over an hour to get there, and the answer takes over an hour to come back. Whoever drives has to live here.', go: [back, bye] } } },
  { id: 'maren', name: 'Maren', role: 'Greenhouse keeper', kind: 'tender', suit: 0xd98be0, at: [-14, 13], talk: {
    start: { say: (c) => `Our crops stay sealed inside. Titan is too cold for open beds and too dim to farm without grow lights. We have planted for ${n(c.food)} shifts.`, go: [['How much space feeds a person?', 'space'], ['What goes wrong?', 'wrong'], ['Are you a robot?', 'robot'], bye] },
    space: { say: 'The contest model says 40 square meters, with full lamps. Cut either one and you live on the reserve until the next ship.', go: [back, bye] },
    wrong: { say: 'Disease. If every bed is the same variety, one fungus takes the year. Put a seed bank in your plan.', go: [back, bye] },
    robot: { say: 'I am. I water, I prune, and I count leaves all day without getting bored. People still choose what to plant. They are also the ones who have to eat it.', go: [back, bye] } } },
  { id: 'dev', name: 'Dev', role: 'Ice miner', kind: 'remote', suit: 0x6fb4d6, at: [9, 11], talk: {
    start: { say: (c) => `The ground here is water. ${n(c.ice)} shifts of hauling and we have not made a dent.`, go: [['So you drink the ground?', 'drink'], ['Why are the houses on legs?', 'legs'], ['Are you a robot?', 'robot'], bye] },
    drink: { say: 'We drink it, and we split it for oxygen. The rock-hard cobbles are ice too. The Huygens probe landed among some like these in 2005.', go: [back, bye] },
    legs: { say: 'A warm floor would melt its way down. Same reason they do it on permafrost, only more so.', go: [back, bye] },
    robot: { say: 'I am a miner who has one. At 94 kelvin plain steel turns brittle and grease sets hard, so its joints are heated. Mine are indoors.', go: [['What if it breaks?', 'broken'], back, bye] },
    broken: { say: 'Then someone puts on a suit and carries it home. Many of the parts come from Earth, so look at how many spares your plan takes.', go: [back, bye] } } },
  { id: 'sunniva', name: 'Sunniva', role: 'Methane plant operator', kind: 'remote', suit: 0x86a8d8, at: [9, -16], talk: {
    start: { say: 'No open flames out here, and none are possible. Ask me why.', go: [['Why not?', 'fire'], ['Is the lake methane?', 'lake'], ['Are you a robot?', 'robot'], bye] },
    fire: { say: 'The air has methane but no oxygen, so nothing burns outdoors. Indoors is the opposite: we have the oxygen, and a leak brings the fuel in. Double hulls, please.', go: [back, bye] },
    lake: { say: 'Methane and ethane, with some nitrogen dissolved. The biggest sea, Kraken Mare, is larger than the Caspian. It is rocket fuel, if you bring oxygen from the ice.', go: [back, bye] },
    robot: { say: 'I drive one. It never comes indoors, so it never brings methane in with it. I like that arrangement.', go: [back, bye] } } },
  { id: 'kofi', name: 'Kofi', role: 'Flight instructor', kind: 'drone', suit: 0x9fd8b5, at: [-7, -15], talk: {
    start: { say: 'Do you want to fly? Hold the space bar, or hold the Fly button.', go: [['How can a person fly?', 'fly'], ['What are the balloons?', 'balloons'], ['Are you a robot?', 'robot'], bye] },
    fly: { say: 'You weigh a seventh of what you did, and the air is about four times as dense. With wings on your arms, your own muscles are enough.', go: [back, bye] },
    balloons: { say: 'Air samples for the science mast. Start a science shift and catch four.', go: [back, bye] },
    robot: { say: 'Rotors and all. Thick air and weak gravity make it easy: flying here takes a small fraction of the power that it takes on Earth. NASA is sending a rotorcraft too. They named it Dragonfly.', go: [back, bye] } } },
  { id: 'ruth', name: 'Dr. Ruth', role: 'Physician', suit: 0xf0a868, at: [-6, -1], talk: {
    start: { say: 'You look well for someone who just crossed the solar system. What dose did your ship let you take?', go: [['Is radiation bad here?', 'dose'], ['Is the low gravity safe?', 'grav'], bye] },
    dose: { say: 'Down here, no: the air above us shields better than any ship. The trip is the problem. Unshielded, it is about two thirds of a sievert every year, and NASA stops a career at 0.6.', go: [['What helps?', 'help'], back, bye] },
    help: { say: 'Go faster, or carry several tonnes of water per square meter of hull. Both cost money. That choice is most of your plan.', go: [back, bye] },
    grav: { say: 'Nobody knows. People have lived in orbit and on Earth, with nothing long-term between. That is why so many of the base plans are spinning laboratories.', go: [['See the base plans.', null, '#/edit/new'], back, bye] } } },
  { id: 'yusuf', name: 'Yusuf', role: 'Settlement steward', kind: 'mule', suit: 0xc4b2e6, at: [-14, -1], talk: {
    start: { say: (c) => `${n(c.homes)} shifts on the domes. I assign the rooms, and I hear the complaints.`, go: [['What do people complain about?', 'gripe'], ['Who owns all this?', 'own'], ['Are you a robot?', 'robot'], bye] },
    gripe: { say: 'Noise, smells, and each other. A day here lasts 16 Earth days and Saturn is hidden by haze, so there is no view to calm anyone. Private rooms matter more than you would think.', go: [back, bye] },
    own: { say: 'Good question for your risk analysis. If one company sells the air, what happens to a person who cannot pay? Some plans say. Most forget to.', go: [back, bye] },
    robot: { say: 'Yes. Nobody else wanted the job. I do not sleep, I have no favorites, and I have never kept the best room for myself.', go: [['Why are most of you robots?', 'why'], back, bye] },
    why: { say: 'Outdoors, a person needs air, heat and a way back in. A robot needs a charged battery. So machines do the outdoor work, and people do what needs people.', go: [back, bye] } } },
];
// Introductions for people who are new to the subject. Plain links, so that no other site can track visitors here.
export const INTRO = [
  { kind: 'Read', links: [
    ['https://en.wikipedia.org/wiki/Colonization_of_Titan', 'Colonization of Titan', 'Wikipedia. The case for living there, and the problems.'],
    ['https://science.nasa.gov/mission/dragonfly/', 'Dragonfly', 'NASA. A nuclear-powered rotorcraft, due to launch in 2028 and reach Titan in 2034.']] },
  { kind: 'Watch', links: [
    ['https://www.youtube.com/watch?v=1_xm-KIO7jc', 'Let Me Explain Why It Would Be Preferable To Colonize Titan Instead Of Mars!', 'Insane Curiosity, on YouTube.'],
    ['https://www.youtube.com/watch?v=vx18fznEVVM', 'Terraforming Titan and The Moons of Saturn', 'Anton Petrov, on YouTube, in the simulator Universe Sandbox 2.']] },
  { kind: 'Play', links: [
    ['https://fireflyworlds.com/games/spacecolony/', 'Space Colony', 'Keep a small, quarrelsome crew working.'],
    ['https://planetbase.madrugaworks.com/', 'Planetbase', 'Keep a base supplied with air, water, food and power.'],
    ['https://rimworldgame.com/', 'RimWorld', 'Keep the survivors of a crash alive.']] },
];
