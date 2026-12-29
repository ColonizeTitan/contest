// The branching story, played inside the plan editor. Every scene reads the plan as it is now, and every
// choice changes the plan. A saved path is { start, steps: [{ s: scene, c: choice, set }] }, so anybody can
// go back to a decision, or fork a plan from one of its decisions and choose differently.
import * as Sim from './sim.js';

const pc = (x) => `${Math.round(x * 100)}%`, n = (x) => Math.round(x).toLocaleString('en-US');
const billions = (x) => `$${n(x / 1e9)} billion`;
export function look(params) { // what the scenes can see
  const p = Sim.clean(params), m = Sim.manyMissions(p, 120), b = Sim.budget(p);
  return { p, m, b, dose: Sim.doseRate(p.shield) * p.transit, rpm: p.spinG > 0.01 ? Sim.rpm(p.spinG, p.radius) : 0,
    fed: Math.min(1, Math.min(1.2, p.garden / 40) * Math.min(1, Math.max(0, (p.power - 3) / 8))), killer: m.blame[0] };
}
const up = { chem: 'ntr', ntr: 'nep', nep: 'fusion' };
const hub = 'hub';
// to: the next scene (default: back to the guide). set: the settings that the choice changes.
// mod and risk become sentences in the written plan.
export const SCENES = {
  hub: { title: 'Ines, at navigation', say: (c, seen) => [
    seen.length ? `Back again. ${c.killer ? `Right now, the thing most likely to kill people in your plan is this: ${c.killer.name.toLowerCase()}.` : 'Right now, nothing in your plan stands out as a killer.'}` : `You picked a plan that somebody else started, so we fly it as it is and you tell me what to change. ${c.killer ? `I ran it before you came. The worst of it is ${c.killer.name.toLowerCase()}.` : 'I ran it before you came, and it holds up well.'}`,
    `In the middle run, ${pc(c.m.survive)} of the people are alive after 30 years, and the bill is ${billions(c.b.total)}. Where do you want to go?`],
    choices: [
      { id: 'trip', label: 'The voyage', to: 'dose', nav: 1 }, { id: 'land', label: 'The landing', to: 'landing', nav: 1 }, { id: 'live', label: 'Food and power', to: 'food', nav: 1 },
      { id: 'break', label: 'Things that break', to: 'breakdown', nav: 1 }, { id: 'people', label: 'The people', to: 'people', nav: 1 }, { id: 'grow', label: 'The next 30 years', to: 'grow', nav: 1 }, { id: 'money', label: 'The bill', to: 'money', nav: 1 },
      { id: 'done', label: 'I am finished. Write it up.', to: 'end', nav: 1 }] },

  dose: { title: 'Year one: the dosimeter', say: (c) => [`Dr. Ruth taps the badge on your collar. "At this rate you arrive with ${c.dose.toFixed(2)} sieverts. NASA ends a career at 0.6."`, c.dose > 0.6 ? 'Cosmic rays come from every side and do not stop. You can carry more shield, or you can spend less time out here.' : 'That is within the limit. You could still trade some of the shield for speed or money.'],
    choices: [
      { id: 'shield', label: 'Carry a thicker water shield', if: (p) => p.shield < 900, set: (p) => ({ shield: Math.min(1000, Math.max(p.shield + 80, Math.ceil(Sim.FACTS.shieldLength * Math.log(Sim.FACTS.gcrSvPerYear * p.transit / Sim.FACTS.careerLimitSv) / 5) * 5)) }), to: 'water', mod: (p) => `The cabin has a water shield of ${p.shield} g/cm2.`, risk: 'Radiation on the voyage: a thick water shield lowers the dose. It adds mass, which must be launched.' },
      { id: 'fast', label: (p) => `Change to ${Sim.PROPULSION[up[p.prop]]?.name.toLowerCase()} engines and go faster`, if: (p) => !!up[p.prop], set: (p) => ({ prop: up[p.prop], transit: Sim.PROPULSION[up[p.prop]].min + 0.5 }), to: 'engine', mod: (p) => `The ship uses ${Sim.PROPULSION[p.prop].name.toLowerCase()} propulsion and arrives in ${p.transit} years.`, risk: 'Radiation on the voyage: a shorter trip lowers the dose. It depends on an engine that is less proven.' },
      { id: 'accept', label: 'Accept the dose, and tell people the truth', set: () => ({}), to: 'spin', mod: () => 'Passengers are told their expected radiation dose before they buy a ticket, and they can withdraw without a penalty.', risk: (p, c) => `Radiation on the voyage: the plan accepts about ${c.dose.toFixed(1)} Sv. Each sievert adds about 5% to the lifetime risk of a fatal cancer.` }] },
  water: { title: 'What the water is for', say: () => ['A shield that thick is a small lake. The chief engineer asks what happens to it when you arrive.'],
    choices: [
      { id: 'garden', label: 'Give it to the greenhouse', set: (p) => ({ garden: Math.min(60, p.garden + 8) }), to: 'spin', mod: () => 'After arrival, the shield water starts a larger greenhouse.' },
      { id: 'keep', label: 'Leave it in orbit as a lifeboat', set: () => ({ shelter: true }), to: 'spin', mod: () => 'The shielded ship stays in orbit as a refuge and storm shelter.', risk: 'Loss of the base: the ship in orbit can shelter people, if there is fuel to reach it.' }] },
  engine: { title: 'The engine nobody has flown', say: (c) => [`"Readiness level ${Sim.trlOf(c.p, 'prop')} of 9," says Tomás. "That means years of tests before anyone boards. Who goes first?"`],
    choices: [
      { id: 'test', label: 'Fly it without people first', set: (p) => ({ trl_prop: Math.min(9, Sim.trlOf(p, 'prop') + 1) }), to: 'spin', mod: () => 'An uncrewed flight proves the engine before any passenger boards, and cargo goes on that flight.', risk: 'Engine failure: an uncrewed flight finds faults before people depend on the engine.' },
      { id: 'slow', label: 'Run it gently and arrive later', set: (p) => ({ transit: Math.min(9, p.transit + 1) }), to: 'spin', mod: (p) => `The engine runs below full power, so the trip takes ${p.transit} years.` }] },
  spin: { title: 'Year two: the floor moves', say: (c) => [c.rpm ? `The ship turns at ${c.rpm.toFixed(1)} rpm to give you ${c.p.spinG.toFixed(2)} g. ${c.rpm > 2 ? 'Some passengers are sick each time they turn their heads. Two rpm would be comfortable for most people.' : 'Nobody complains about the spin.'}` : 'The ship does not spin. Your legs are getting thin, and so are your bones.', 'Titan itself will give you 0.138 g. Nobody knows if a body can live with that for 30 years.'],
    choices: [
      { id: 'long', label: 'Let the arm out until the ship turns at 2 rpm', if: (p) => p.spinG > 0.05 && Sim.rpm(p.spinG, p.radius) > 2.05, set: (p) => ({ radius: Math.min(1000, Math.ceil(p.spinG * 9.80665 / (2 * Math.PI / 30) ** 2)) }), mod: (p) => `The spin radius is ${p.radius} m, so the ship turns at 2 rpm or less.`, risk: 'A longer spin arm: more cable or truss that can be cut by debris. Use several separate load paths.' },
      { id: 'less', label: 'Slow the spin to Mars gravity, 0.38 g', if: (p) => p.spinG > 0.4 || p.spinG < 0.3, set: () => ({ spinG: 0.38 }), mod: () => 'The ship gives its passengers 0.38 g, like the surface of Mars.' },
      { id: 'step', label: 'Lower the gravity a little each month until it matches Titan', set: (p) => ({ spinG: Math.max(0.38, Math.min(0.6, p.spinG)) }), mod: () => 'The spin slows during the voyage, so bodies adapt to Titan before the landing.', risk: 'Low gravity: the health effects of 0.138 g over many years are unknown. Doctors measure bone and muscle every month.' },
      { id: 'same', label: 'Leave it as it is', set: () => ({}) }] },

  landing: { title: 'Two hours to the ground', say: (c) => [`The parachutes are the easy part: the air is thick and you fall slowly. "What worries me," says Kofi, "is that you have ${c.p.lander2 ? 'two landers and one landing site' : 'one lander for ' + n(c.p.crew) + ' people'}."`],
    choices: [
      { id: 'spare', label: 'Bring a spare lander', if: (p) => !p.lander2, set: () => ({ lander2: true }), to: 'first', mod: () => 'The ship carries a spare lander.', risk: 'Lander failure: a second lander can take over during the descent.' },
      { id: 'split', label: 'Land in several groups', set: () => ({ lander2: true, reserve: Sim.DEFAULTS.reserve }), to: 'first', mod: () => 'People land in several groups. Each group waits until the one before it is safe.', risk: 'Lander failure: small groups limit the loss in one accident. The last group waits longest in orbit.' },
      { id: 'cargo', label: 'Send the cargo down first, months ahead', set: (p) => ({ reserve: Math.min(72, p.reserve + 12), spares: Math.min(40, p.spares + 3) }), to: 'first', mod: () => 'Cargo and power equipment land and start up before any person leaves the ship.', risk: 'A bad landing site: robots test the site with cargo before people come down.' },
      { id: 'go', label: 'Go now. The weather is good.', set: () => ({}), to: 'first' }] },
  first: { title: 'The first footprint', say: () => ['The hatch opens on orange haze and a beach of rounded ice. The camera is on. The company would like you to plant its flag.'],
    choices: [
      { id: 'all', label: 'Say that this place belongs to nobody', set: () => ({}), mod: () => 'The settlement claims no territory. The Outer Space Treaty (1967) does not let a nation do so.' },
      { id: 'clean', label: 'Take samples first, before we contaminate it', set: () => ({}), mod: () => 'Scientists seal and store surface samples before building starts, to protect any evidence of prebiotic chemistry.', risk: 'Contamination: Titan has complex organic chemistry that human microbes could spoil. Set a protected area where nobody builds.' },
      { id: 'work', label: 'Skip the speech and start the heaters', set: (p) => ({ power: Math.min(40, p.power + 1) }), mod: () => 'Power comes first: no other work starts until the heaters run.' }] },

  food: { title: 'The first winter in the greenhouse', say: (c) => [c.fed >= 1 ? 'Maren has more beans than she can store. The beds and the lamps are both big enough.' : `Maren counts the trays twice. "This feeds ${pc(c.fed)} of us," she says. "The rest comes out of the reserve, and the reserve is ${n(c.p.reserve)} months."`, `You have ${c.p.garden} m2 of beds and ${c.p.power} kW for each person.`],
    choices: [
      { id: 'grow', label: 'Build enough beds and lamps for everyone', if: (p) => p.garden < 44 || p.power < 12, set: (p) => ({ garden: Math.max(44, p.garden), power: Math.max(12.5, p.power) }), to: 'beds', mod: (p) => `The greenhouse has ${p.garden} m2 for each person, with full lighting, so the settlement grows all of its food.`, risk: 'Food: the settlement must not depend on a ship for its next meal. The greenhouse is as critical as the air supply.' },
      { id: 'ships', label: 'Buy food from Earth, and send ships more often', set: (p) => ({ resupply: p.resupply ? Math.max(1, Math.min(2, p.resupply)) : 2, reserve: Math.min(72, p.reserve + 12) }), to: 'late', mod: (p) => `A supply ship comes every ${p.resupply === 1 ? 'year' : p.resupply + ' years'}, and the settlement keeps ${p.reserve} months of food.`, risk: 'Dependence on supply ships: one failed launch, strike or bankruptcy on Earth can become a famine.' },
      { id: 'fewer', label: 'Send fewer people', if: (p) => p.crew > 6, set: (p) => ({ crew: Math.max(4, Math.round(p.crew / 2)), garden: Math.min(60, p.garden + 6) }), mod: (p) => `The first crew is ${p.crew} people, which is as many as the greenhouse can support.` },
      { id: 'same', label: 'The reserve will do', if: (p, c) => c.fed >= 0.6, set: () => ({}), to: 'beds' }] },
  beds: { title: 'What goes in the beds', say: () => ['There is one crop that gives the most food for each watt. If every bed holds the same plant, you eat well until something eats the plant.'],
    choices: [
      { id: 'mix', label: 'Twelve crops and a seed bank', set: () => ({ seeds: true }), to: 'lamps', mod: () => 'The greenhouse grows at least twelve crops, and a seed bank can replace any of them.', risk: 'Crop disease: many varieties and a seed bank stop one infection from taking the whole harvest.' },
      { id: 'one', label: 'The best crop, everywhere', set: () => ({ seeds: false, reserve: 36 }), to: 'lamps', mod: () => 'The greenhouse grows one high-yield crop, and a 36-month reserve covers a failed harvest.', risk: 'Crop disease: one variety means one infection can take the whole harvest.' }] },
  late: { title: 'The ship is late', say: () => ['A message from Earth, 80 minutes old: the launch has slipped by a year. The company is "exploring options".'],
    choices: [
      { id: 'law', label: 'Put the supply money in escrow before anyone leaves', set: () => ({}), to: 'lamps', mod: () => 'Money for the supply ships is in escrow on Earth before the first departure, so a bankruptcy cannot strand the settlement.', risk: 'Financial failure on Earth: an escrow account and a second launch company pay for the next ship.' },
      { id: 'grow', label: 'Never depend on them again. Build more beds.', set: (p) => ({ garden: Math.max(44, p.garden), power: Math.max(12.5, p.power) }), to: 'beds', mod: () => 'After the first ship, the settlement grows all of its own food.' }] },
  lamps: { title: 'The lights go out', say: (c) => [`At 94 K, a warm room without heat becomes deadly within hours. ${c.p.reactor2 ? 'The second reactor starts by itself, and most people sleep through it.' : 'There is one reactor, and Tomás is running toward it.'}`],
    choices: [
      { id: 'two', label: 'Install a second reactor', if: (p) => !p.reactor2, set: () => ({ reactor2: true }), mod: () => 'Two independent reactors each carry the heat and air load alone.', risk: 'Reactor failure: a second reactor in a separate building keeps people warm.' },
      { id: 'apart', label: 'Move the second reactor to its own building, far from the first', if: (p) => p.reactor2, set: (p) => ({ spares: Math.min(40, p.spares + 2) }), mod: () => 'The two reactors stand in separate buildings, so one accident cannot stop both.', risk: 'Reactor failure: a fire or a leak at one reactor cannot reach the other.' },
      { id: 'one', label: 'Keep one, and carry more spare parts', if: (p) => !p.reactor2, set: (p) => ({ spares: Math.min(40, p.spares + 8) }), mod: (p) => `Spare parts are ${p.spares}% of the dry mass.`, risk: 'Equipment failure: a large stock of parts and a workshop shorten each repair.' },
      { id: 'drill', label: 'Hold an evacuation drill every month', set: () => ({ psych: true }), mod: () => 'Everyone practices moving to one warm shelter in ten minutes.' }] },

  breakdown: { title: 'Three alarms', say: (c) => { const no = Object.entries(Sim.FIXES).filter(([k]) => !c.p[k] && k !== 'lander2').map(([, v]) => v[0].toLowerCase()); return ['A hiss in the west dome, a man with chest pain, and a suit heater that quit two kilometers from the door. All on one Tuesday.', no.length ? `Your plan has no ${no.join(', and no ')}.` : 'Your plan has equipment for each of these. Everyone lives through the Tuesday.']; },
    choices: [
      { id: 'hull', label: 'Double every hull', if: (p) => !p.hull2, set: () => ({ hull2: true }), to: 'breakdown', mod: () => 'Every habitat has a double hull with a sensor between the walls.', risk: 'Leaks: outside air brings methane, which can burn in cabin oxygen. A double hull contains a leak.' },
      { id: 'clinic', label: 'Bring a surgeon and a clinic', if: (p) => !p.medbay, set: () => ({ medbay: true }), to: 'breakdown', mod: () => 'The first crew includes a surgeon and a clinic.', risk: 'Medical emergencies: a radio answer takes more than two hours, so the settlement treats its own patients.' },
      { id: 'suits', label: 'Put two heater circuits in each suit', if: (p) => !p.suits, set: () => ({ suits: true }), to: 'breakdown', mod: () => 'Each suit has two heater circuits, and nobody goes out alone.', risk: 'Suit failure: a second heater circuit and a partner give time to walk back.' },
      { id: 'parts', label: 'Make parts here instead of waiting for them', set: (p) => ({ spares: Math.min(40, p.spares + 6), closure: Math.min(97, p.closure + 2) }), mod: () => 'A workshop makes parts from local plastics and recycled metal.', risk: 'Metal shortage: Titan probably has very little metal at the surface, so the settlement recycles every metal part and imports the rest.' },
      { id: 'enough', label: 'We can live with these risks', set: () => ({}) }] },

  people: { title: 'The meeting about the air', say: (c) => ['Someone has not paid for air this month. The company\'s contract says what happens next. Yusuf has called everyone to the dining hall.', c.p.psych ? 'There are private rooms and a trained mediator, so people are talking and not shouting.' : 'Nobody has had a private room in four years, and it shows.'],
    choices: [
      { id: 'right', label: 'Air, water, food and care are rights. Nobody is billed for them.', set: () => ({ psych: true }), to: 'vote', mod: () => 'Air, water, food, shelter and medical care are free to every resident. Shared work and a levy on exports pay for them.', risk: 'Power over the air supply: whoever controls life support controls everyone. The plan makes life support a right, not a product.' },
      { id: 'coop', label: 'The residents own the life-support plant together', set: () => ({ psych: true }), to: 'vote', mod: () => 'A cooperative of all residents owns the life-support plant, with one vote for each person.', risk: 'Power over the air supply: resident ownership prevents a private monopoly. It needs open accounts and a dispute process.' },
      { id: 'firm', label: 'A contract is a contract, but nobody is cut off', set: () => ({}), to: 'vote', mod: () => 'The company sells life support under a contract that forbids it to cut anybody off. Debts are settled by an independent arbitrator.', risk: 'Power over the air supply: debt can become forced labor. An outside arbitrator can cancel debts.' }] },
  vote: { title: 'Who decides', say: () => ['It is past midnight, though midnight means little when a day lasts 16 Earth days. Before they go to bed, people want to know who makes the next decision like this.'],
    choices: [
      { id: 'council', label: 'An elected council, with the right to recall it', set: () => ({}), mod: () => 'Residents elect a council each year and can recall it.' },
      { id: 'lot', label: 'A jury of residents, chosen by lot', set: () => ({}), mod: () => 'A jury of residents, chosen by lot, decides disputes and reviews the rules.' },
      { id: 'captain', label: 'The captain, until the settlement is safe', set: () => ({}), mod: () => 'The captain has command for the first five years, and then an elected council takes over.', risk: 'Emergency command that never ends: the plan sets the end date before departure.' },
      { id: 'leave', label: 'First, a guaranteed seat home for anyone who asks', set: (p) => ({ resupply: p.resupply || 6 }), mod: () => 'Each supply ship keeps return seats, and anybody may use one without a charge.', risk: 'People who want to leave: free return seats keep residence voluntary.' }] },

  grow: { title: 'Year ten: the photograph', say: (c) => [`Someone wants a picture of everyone. In the middle run there are ${n(c.m.band[Math.min(29, Math.ceil(c.p.transit) + 9)].mid)} of you now. ${c.p.resupply ? `A ship comes every ${c.p.resupply} years.` : 'No more ships are coming.'}`, 'A couple at the back ask you whether they may have a child here.'],
    choices: [
      { id: 'yes', label: 'Yes, when the doctors know that it is safe', set: () => ({ births: 10, medbay: true }), mod: () => 'Births start only after animal studies at 0.138 g show that pregnancy is safe.', risk: 'Children on Titan: nobody knows how a child grows in low gravity, and a child cannot consent. Independent doctors decide when births may start.' },
      { id: 'ships', label: 'Not yet. Grow by welcoming people from Earth.', set: (p) => ({ resupply: p.resupply ? Math.min(4, p.resupply) : 4, arrivals: Math.max(50, p.arrivals), births: 0 }), mod: (p) => `New colonists arrive every ${p.resupply} years, about ${p.arrivals}% of the first crew each time.`, risk: 'Too many arrivals: the greenhouse and the power plant must grow before each ship comes.' },
      { id: 'small', label: 'Stay small. This is a station, not a nation.', set: () => ({ arrivals: 10, births: 0 }), mod: () => 'The settlement stays small. New people only replace those who go home.' }] },

  money: { title: 'The bill', say: (c) => [`The auditor slides one page across the table: ${billions(c.b.total)}, or ${billions(c.b.fare)} for each passenger. The largest line is "${[...c.b.lines].sort((a, b) => b.cost - a.cost)[0].name.toLowerCase()}".`],
    choices: [
      { id: 'more', label: 'Take more people and share the cost', set: (p) => ({ crew: Math.min(10000, Math.round(p.crew * 2)) }), mod: (p) => `The first ship carries ${n(p.crew)} people, which lowers the cost for each one.` },
      { id: 'steps', label: 'Prove each machine on the Moon first', set: (p) => ({ trl_loop: Math.min(9, Sim.trlOf(p, 'loop') + 1), trl_reactor: Math.min(9, Sim.trlOf(p, 'reactor') + 1), trl_ice: Math.min(9, Sim.trlOf(p, 'ice') + 1) }), mod: () => 'Life support, the reactor and the ice plant are proven at a lunar base first, and other programs share that cost.', risk: 'New technology: a lunar base finds faults three days from home, not years.' },
      { id: 'public', label: 'Pay for it with a progressive public fund, not with ticket sales', set: () => ({}), mod: () => 'A public fund with progressive contributions pays for the settlement, so seats go to people by qualification and lottery, not by wealth.', risk: 'Only rich people can go: public funding keeps seats open to everyone. It also makes the program depend on elections.' },
      { id: 'same', label: 'It costs what it costs', set: () => ({}) }] },
  // The scenes below belong to the mission (mission.js). The editor shows them only for a plan that came from a mission.
  crew: { title: 'How many of you?', say: (c) => [`The ship was drawn for ${n(c.p.crew)}. More hands get more done, and more mouths empty the same pantry.`],
    choices: [
      { id: 'few', label: (p) => `A small crew: ${n(Math.max(4, Math.round(p.crew / 2)))}`, if: (p) => p.crew > 6, note: 'Cheaper. Each loss hurts more.', set: (p) => ({ crew: Math.max(4, Math.round(p.crew / 2)) }), mod: (p) => `The first crew is ${n(p.crew)} people.`, risk: 'A small crew: one accident can take the only person who knows a job. Everyone trains for two.' },
      { id: 'plan', label: (p) => `As drawn: ${n(p.crew)}`, note: 'What the engineers had in mind.', set: () => ({}) },
      { id: 'many', label: (p) => `Double it: ${n(p.crew * 2)}`, note: 'A town from the first day, and a larger bill.', set: (p) => ({ crew: Math.min(10000, p.crew * 2) }), mod: (p) => `The first crew is ${n(p.crew)} people, enough to start as a town.` }] },
  seats: { title: 'Who gets a seat?', say: () => ['Six people know something that nobody else on board knows. There are three seats, and the ones who stay behind take their equipment with them.'],
    choices: [
      { id: 'ruth', label: 'Dr. Ruth, physician', if: (p) => !p.medbay, note: 'Brings a clinic. Earth cannot talk you through surgery.', set: () => ({ medbay: true }), mod: () => 'The first crew includes a surgeon and a clinic.', risk: 'Medical emergencies: a radio answer takes more than two hours, so the settlement treats its own patients.' },
      { id: 'tomas', label: 'Tomás, reactor engineer', if: (p) => !p.reactor2, note: 'Will not go without a second reactor.', set: () => ({ reactor2: true }), mod: () => 'Two independent reactors each carry the heat and air load alone.', risk: 'Reactor failure: a second reactor in a separate building keeps people warm.' },
      { id: 'yusuf', label: 'Yusuf, settlement steward', if: (p) => !p.psych, note: 'Keeps the peace, and gives everyone a door that shuts.', set: () => ({ psych: true }), mod: () => 'Everyone has a private room, and a trained mediator hears disputes.', risk: 'Conflict: years indoors with the same people wear everyone down. Privacy and a mediator help.' },
      { id: 'maren', label: 'Maren, greenhouse keeper', if: (p) => !p.seeds, note: 'Carries a seed bank with twelve crops in it.', set: () => ({ seeds: true }), mod: () => 'The greenhouse grows at least twelve crops, and a seed bank can replace any of them.', risk: 'Crop disease: many varieties and a seed bank stop one infection from taking the whole harvest.' },
      { id: 'kofi', label: 'Kofi, pilot', if: (p) => !p.lander2, note: 'Flies the second lander. You land once.', set: () => ({ lander2: true }), mod: () => 'The ship carries a spare lander and a second pilot.', risk: 'Lander failure: a second lander can take over during the descent.' },
      { id: 'dev', label: 'Dev, ice miner', if: (p) => !p.suits, note: 'Builds suits with two heaters. He has needed both.', set: () => ({ suits: true }), mod: () => 'Each suit has two heater circuits, and nobody goes out alone.', risk: 'Suit failure: a second heater circuit and a partner give time to walk back.' }] },
  hold: { title: 'One hold left', say: (c) => [`There is room for one more thing before the doors close. The trip takes ${c.p.transit} years, and you will arrive with ${c.dose.toFixed(1)} sieverts. NASA ends a career at 0.6.`],
    choices: [
      { id: 'water', label: 'Water, packed around the cabin', note: 'Stops some of the radiation.', set: (p) => ({ shield: Math.min(1000, p.shield + 120) }), mod: (p) => `The cabin has a water shield of ${p.shield} g/cm2.`, risk: 'Radiation on the voyage: a thick water shield lowers the dose. It adds mass, which must be launched.' },
      { id: 'food', label: 'Another year of food', note: 'For the harvest that fails.', set: (p) => ({ reserve: Math.min(72, p.reserve + 12) }), mod: (p) => `The settlement lands with ${p.reserve} months of food.`, risk: 'Food: a long reserve covers a failed harvest or a late ship.' },
      { id: 'parts', label: 'Spare parts and a workshop', note: 'For everything else that fails.', set: (p) => ({ spares: Math.min(40, p.spares + 10) }), mod: (p) => `Spare parts are ${p.spares}% of the dry mass.`, risk: 'Equipment failure: a large stock of parts and a workshop shorten each repair.' }] },
  storm: { title: 'Forty minutes', say: () => ['The Sun has thrown something at you. The protons arrive in forty minutes, and the only thick walls on the ship are the water tanks.', 'If everyone goes in, nobody tends the ship\'s garden for two days.'],
    choices: [
      { id: 'tank', label: 'Everyone into the tanks. Let the garden go.', note: 'Costs four months of food.', set: (p) => ({ shelter: true, reserve: Math.max(3, p.reserve - 4) }), mod: () => 'The water tanks are the storm shelter, and everyone fits inside.', risk: 'Solar storms: warning time can be under an hour. The crew practices getting to the shelter.' },
      { id: 'stay', label: 'Ask for volunteers to stay at the lamps', note: 'Saves the food. Risks the volunteers, in this storm and the next.', set: () => ({ shelter: false }), mod: () => 'The ship has no storm shelter that fits everyone at once.', risk: 'Solar storms: some of the crew work outside the shelter during a storm, and the dose can kill them.' }] },
  work: { title: 'All hands', say: () => ['There is always more to do than there are people to do it. What comes first?'],
    choices: [
      { id: 'homes', label: 'Raise another dome', note: 'Rooms with doors, and space for newcomers.', set: (p) => ({ psych: true, arrivals: Math.min(100, p.arrivals + 10) }), mod: () => 'The settlement builds private rooms before it invites more people.' },
      { id: 'food', label: 'Plant a new greenhouse', note: 'More to eat.', set: (p) => ({ garden: Math.min(60, p.garden + 6) }), mod: (p) => `The greenhouse grows to ${p.garden} m2 for each person.` },
      { id: 'power', label: 'Refuel the reactor', note: 'Heat first, then lamps.', set: (p) => ({ power: Math.min(40, p.power + 3) }), mod: (p) => `The reactors supply ${p.power} kW for each person.` },
      { id: 'ice', label: 'Cut ice at the shore', note: 'Fresh water and oxygen, so less wear on the recyclers.', set: (p) => ({ closure: Math.max(p.closure, Math.min(96, p.closure + 2)) }), mod: () => 'Local ice tops up the water and oxygen, so the recyclers run below their limit.' },
      { id: 'fuel', label: 'Finish the methane line', note: 'Plastics for the workshop.', set: (p) => ({ spares: Math.min(40, p.spares + 4) }), mod: () => 'The methane plant feeds a workshop that makes plastic parts.' },
      { id: 'science', label: 'Read the weather', note: 'Know when to come indoors.', set: () => ({ suits: true }), mod: () => 'Balloons watch the weather, and each suit has a second heater circuit for the walk back.' }] },
  end: { title: 'The write-up', say: (c, seen) => [`In the middle run, ${pc(c.m.survive)} of the people are alive after 30 years, for ${billions(c.b.total)}.`, seen.length ? 'Your decisions are now in the written plan below. Edit them, add what the story did not ask about, and submit it.' : 'You changed nothing. Go back to the guide, or write your changes by hand below.'], choices: [{ id: 'back', label: 'Go back to Ines', to: hub, nav: 1 }] },
};

export const options = (scene, params) => { const c = look(params); return SCENES[scene].choices.filter((x) => !x.if || x.if(c.p, c)).map((x) => ({ ...x, label: typeof x.label === 'function' ? x.label(c.p, c) : x.label })); };
export function replay(path, k = path.steps.length) { let p = Sim.clean(path.start); for (const s of path.steps.slice(0, k)) p = Sim.clean({ ...p, ...s.set }); return p; }
export function choose(scene, id, params) { // the choice, the settings it changes, and where the story goes
  const c = look(params), x = SCENES[scene].choices.find((x) => x.id === id), set = x.set ? x.set(c.p, c) : {}, after = Sim.clean({ ...c.p, ...set });
  return { step: x.nav ? null : { s: scene, c: id, set }, after, next: x.to || hub };
}
export function describe(step, path, k) { // text for a saved decision; unknown ids from an older version are skipped
  const scene = SCENES[step.s], x = scene && scene.choices.find((x) => x.id === step.c); if (!x) return null;
  const before = replay(path, k), after = replay(path, k + 1), c = look(before);
  return { scene: scene.title, label: typeof x.label === 'function' ? x.label(c.p, c) : x.label, mod: x.mod ? x.mod(after, look(after)) : '', risk: typeof x.risk === 'function' ? x.risk(after, c) : x.risk || '' };
}
export function writeUp(path) { const d = path.steps.map((s, k) => describe(s, path, k)).filter(Boolean); return { mods: d.map((x) => x.mod).filter(Boolean).join('\n\n'), risks: d.map((x) => x.risk).filter(Boolean).join('\n\n') }; }
export const afterStep = (step) => { const x = SCENES[step.s]?.choices.find((x) => x.id === step.c); return x?.to || hub; };
