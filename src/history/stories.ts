export type Milestone = [date: string, description: string]
export type Story = { fact: string; events: Milestone[]; sources: string[] }
const nasa = (path: string) => 'https://science.nasa.gov/' + path + '/'
const planet = (key: string, fact: string, events: Milestone[], extra?: string): Story => ({
  fact,
  events,
  sources: [nasa(key + '/facts'), ...(extra ? [extra] : [])],
})

export const stories: Record<string, Story> = {
  JWST: {
    fact: 'Webb unfolded a sunshield the size of a tennis court and a mirror made of 18 gold-coated hexagons in space.',
    events: [
      ['Dec 25, 2021', 'An Ariane 5 rocket launched Webb from Kourou, French Guiana.'],
      [
        'Jan 24, 2022',
        'A final course correction put Webb into a halo orbit around the Sun–Earth L2 point.',
      ],
      [
        'July 12, 2022',
        'NASA and its partners released the first full set of Webb’s color images and spectra.',
      ],
    ],
    sources: [
      nasa('mission/webb/science-overview/science-explainers/telescope-overview'),
      nasa('asset/webb/webbs-unfolding-sequence'),
      nasa('mission/webb/webbs-first-images'),
    ],
  },
  VGR1: {
    fact: 'Voyager 1 is the farthest human-made object from Earth—radio signals traveling at the speed of light take over 23 hours each way to reach it.',
    events: [
      ['Sept 5, 1977', 'Launched aboard a Titan IIIE/Centaur from Cape Canaveral.'],
      ['March 1979', 'Flew past Jupiter and discovered active volcanism on Io.'],
      ['Feb 14, 1990', 'Turned its camera back to take the famous “Pale Blue Dot” portrait of Earth.'],
      ['Aug 25, 2012', 'Became the first spacecraft to cross the heliopause into interstellar space.'],
    ],
    sources: [nasa('mission/voyager'), 'https://voyager.jpl.nasa.gov/mission/status/'],
  },
  VGR2: {
    fact: 'Voyager 2 is the only spacecraft ever to visit all four giant planets—Jupiter, Saturn, Uranus, and Neptune.',
    events: [
      ['Aug 20, 1977', 'Launched 16 days before Voyager 1 on a slower “Grand Tour” trajectory.'],
      ['Jan 1986', 'Made the first and only close flyby of Uranus, discovering 11 new moons.'],
      ['Aug 1989', 'Flew within 4,950 km of Neptune’s north pole and photographed nitrogen geysers on Triton.'],
      ['Nov 5, 2018', 'Exited the heliosphere and joined Voyager 1 in interstellar space.'],
    ],
    sources: [nasa('mission/voyager'), 'https://voyager.jpl.nasa.gov/mission/status/'],
  },
  NHOR: {
    fact: 'New Horizons left Earth faster than any spacecraft before it—passing the Moon’s orbit in just nine hours.',
    events: [
      ['Jan 19, 2006', 'Launched aboard an Atlas V 551 from Cape Canaveral.'],
      ['July 14, 2015', 'Performed the first flyby of Pluto, revealing nitrogen-ice plains in Sputnik Planitia.'],
      ['Jan 1, 2019', 'Flew past Kuiper Belt contact binary Arrokoth—the most distant object ever explored up close.'],
    ],
    sources: [nasa('mission/new-horizons')],
  },
  PSP: {
    fact: 'Parker Solar Probe is the fastest human-made object in history, reaching roughly 692,000 km/h (192 km/s) during its closest dives through the Sun’s corona.',
    events: [
      ['Aug 12, 2018', 'Launched on a Delta IV Heavy to “touch the Sun.”'],
      ['April 28, 2021', 'Became the first spacecraft to fly directly inside the solar corona.'],
      ['Dec 24, 2024', 'Completed its closest-ever solar perihelion at just 6.1 million km above the solar surface.'],
    ],
    sources: [nasa('mission/parker-solar-probe')],
  },
  ECLIP: {
    fact: 'Europa Clipper carries solar arrays spanning over 30 meters—about the length of a basketball court—to gather faint sunlight at Jupiter.',
    events: [
      ['Oct 14, 2024', 'Launched aboard a SpaceX Falcon Heavy from Kennedy Space Center.'],
      ['March 1, 2025', 'Completed a Mars gravity-assist flyby to shape its course toward Jupiter.'],
      ['April 2030', 'Scheduled to enter Jupiter orbit and perform nearly 50 close flybys of icy moon Europa.'],
    ],
    sources: [nasa('mission/europa-clipper')],
  },
  PSYC: {
    fact: 'Psyche uses solar-electric Hall thrusters expelling glowing blue xenon plasma to spiral out to asteroid 16 Psyche, a world thought to be an exposed protoplanet core.',
    events: [
      ['Oct 13, 2023', 'Launched aboard a Falcon Heavy from Kennedy Space Center.'],
      ['May 2026', 'Scheduled Mars gravity assist to accelerate toward the outer main asteroid belt.'],
      ['Aug 2029', 'Planned arrival and orbital mapping campaign at 16 Psyche.'],
    ],
    sources: [nasa('mission/psyche')],
  },
  LUCY: {
    fact: 'Named after the famous hominin fossil, Lucy is the first mission to explore Jupiter’s Trojan asteroids—pristine time capsules trapped at Jupiter’s L4 and L5 Lagrange points.',
    events: [
      ['Oct 16, 2021', 'Launched from Cape Canaveral on a 12-year tour of 11 asteroids.'],
      ['Nov 1, 2023', 'Flew past asteroid Dinkinesh and discovered its tiny contact-binary moon Selam.'],
      ['April 20, 2025', 'Imaged main-belt asteroid 52246 Donaldjohanson en route to the L4 Trojans.'],
      ['Aug 2027', 'Arrives at Trojan asteroid 3548 Eurybates to begin its prime swarm tour.'],
    ],
    sources: [nasa('mission/lucy')],
  },
  Sun: planet(
    'sun',
    'It would take about 1.3 million Earths to fill the Sun.',
    [
      [
        '4.6 billion years ago',
        'The Sun formed inside a disk of gas and dust that also gave rise to the planets.',
      ],
      [
        '2021',
        'Parker Solar Probe became the first spacecraft to fly through the Sun’s outer atmosphere.',
      ],
    ],
    nasa('mission/parker-solar-probe'),
  ),
  Mercury: planet(
    'mercury',
    'From one sunrise to the next, Mercury goes around the Sun twice.',
    [
      ['4.5 billion years ago', 'Mercury formed in the inner Solar System.'],
      ['1974', 'Mariner 10 sent back the first close-up pictures of Mercury.'],
    ],
    nasa('mission/mariner-10'),
  ),
  Venus: planet(
    'venus',
    'Venus takes 243 Earth days to spin once, but only 225 to circle the Sun.',
    [
      ['1974', 'Mariner 10 flew past Venus on its way to Mercury.'],
      ['1994', 'The Magellan mission ended after radar mapped the surface through the clouds.'],
    ],
    nasa('mission/mariner-10'),
  ),
  Earth: planet(
    'earth',
    'One connected ocean covers about 71% of Earth and holds 97% of its water.',
    [
      ['4.5 billion years ago', 'Earth formed from material orbiting the young Sun.'],
      ['1968', 'Apollo 8 astronauts photographed Earth rising over the lunar horizon.'],
    ],
    'https://www.nasa.gov/mission/apollo-8/',
  ),
  Mars: planet(
    'mars',
    'The Valles Marineris canyon system could stretch from California to New York.',
    [
      ['4.5 billion years ago', 'Mars formed as the fourth planet from the Sun.'],
      ['2021', 'The Perseverance rover landed to search for signs of ancient life.'],
    ],
    nasa('mission/mars-2020-perseverance'),
  ),
  Jupiter: planet(
    'jupiter',
    'The Great Red Spot is a storm wider than Earth. It has lasted for centuries.',
    [
      ['4.6 billion years ago', 'Jupiter began taking shape as the Solar System’s oldest planet.'],
      ['1610', 'Galileo observed four moons circling Jupiter through a telescope.'],
    ],
  ),
  Saturn: planet(
    'saturn',
    'A six-sided jet stream about 30,000 km wide circles Saturn’s north pole.',
    [
      ['Early 1980s', 'Voyager images revealed the hexagon over Saturn’s north pole.'],
      ['2004', 'Cassini began orbiting Saturn to study the planet, its moons and its rings.'],
      ['2017', 'Cassini ended its mission by plunging into Saturn.'],
    ],
    nasa('mission/cassini'),
  ),
  Uranus: planet('uranus', 'Uranus spins on its side. Its axis is tilted by almost 98 degrees.', [
    ['1781', 'William Herschel spotted Uranus and initially thought it might be a comet or star.'],
    ['1986', 'Voyager 2 flew past Uranus and photographed its atmosphere.'],
  ]),
  Neptune: planet('neptune', 'Winds on Neptune can push clouds faster than 1,200 miles per hour.', [
    ['1846', 'Johann Galle found Neptune on his first night searching with Le Verrier’s predictions.'],
    ['1989', 'Voyager 2 made the first spacecraft flyby of Neptune.'],
    ['2011', 'Neptune completed its first full orbit since discovery.'],
  ]),
  Moon: planet(
    'moon',
    'Apollo crews brought 382 kilograms of lunar rocks and soil back to Earth.',
    [
      [
        '4.2–1.2 billion years ago',
        'Lava flooded impact basins to form the dark plains visible from Earth.',
      ],
      ['July 20, 1969', 'Apollo 11 carried the first people to land on the Moon.'],
    ],
    nasa('moon/missions'),
  ),
  Io: {
    fact: 'Io has hundreds of volcanoes. Some throw lava dozens of kilometers into the sky.',
    events: [['1979', 'Voyager 1 found evidence of active eruptions on Io.']],
    sources: [nasa('jupiter/moons/io')],
  },
  Europa: {
    fact: 'A salty ocean may lie beneath Europa’s shell of ice.',
    events: [],
    sources: [nasa('jupiter/moons/europa')],
  },
  Ganymede: {
    fact: 'Ganymede is larger than Mercury and has its own magnetic field.',
    events: [],
    sources: [nasa('jupiter/moons/ganymede')],
  },
  Titan: {
    fact: 'Rain fills rivers and lakes on Titan with liquid methane and ethane.',
    events: [['2005', 'The Huygens probe landed on Titan and sent data back from the surface.']],
    sources: [
      nasa('saturn/moons/titan/facts'),
      'https://www.esa.int/Newsroom/Press_Releases/Europe_reaches_new_frontier_Huygens_lands_on_Titan',
    ],
  },
  Enceladus: {
    fact: 'Jets on Enceladus spray water vapor and organic molecules into space.',
    events: [],
    sources: [nasa('saturn/moons/enceladus')],
  },
  a1: planet(
    'dwarf-planets/ceres',
    'Ceres alone accounts for about a quarter of the asteroid belt’s mass.',
    [
      ['1801', 'Giuseppe Piazzi discovered the first known object in the asteroid belt.'],
      ['2015', 'Dawn made Ceres the first dwarf planet visited by a spacecraft.'],
    ],
  ),
  a134340: planet(
    'dwarf-planets/pluto',
    'Pluto has mountains made of water ice, some coated with frozen methane.',
    [
      ['1930', 'Pluto was discovered and counted as the ninth planet.'],
      ['2006', 'The International Astronomical Union reclassified Pluto as a dwarf planet.'],
      ['2015', 'New Horizons flew past Pluto and photographed its heart-shaped region.'],
    ],
  ),
  a136108: {
    fact: 'Haumea spins once every four hours, fast enough to stretch its shape.',
    events: [
      ['2017', 'Astronomers announced a ring around Haumea after watching it pass in front of a star.'],
    ],
    sources: [nasa('dwarf-planets/haumea')],
  },
  a136199: {
    fact: 'When Eris gets cold enough, gases in its atmosphere can freeze and fall as snow.',
    events: [['2005', 'Scientists identified Eris in images taken at Palomar Observatory in 2003.']],
    sources: [nasa('dwarf-planets/eris')],
  },
  a136472: {
    fact: 'The discovery team nicknamed Makemake “Easterbunny” because they found it near Easter.',
    events: [
      ['2005', 'Astronomers spotted the world then known as 2005 FY9.'],
      ['2016', 'The discovery of a moon in Hubble images was announced.'],
    ],
    sources: [nasa('dwarf-planets/makemake')],
  },
  a4: {
    fact: 'Pieces of Vesta have reached Earth as meteorites.',
    events: [
      ['1807', 'Heinrich Wilhelm Olbers discovered Vesta.'],
      ['2011', 'Dawn entered orbit around Vesta.'],
    ],
    sources: [nasa('solar-system/asteroids/4-vesta')],
  },
  a101955: {
    fact: 'Bennu formed from rubble left behind when a larger body broke apart.',
    events: [
      ['2020', 'OSIRIS-REx collected a sample from Bennu’s surface.'],
      ['2023', 'The sample capsule returned to Earth.'],
    ],
    sources: [nasa('solar-system/asteroids/101955-bennu')],
  },
  a99942: {
    fact: 'In 2029 Apophis will pass closer to Earth than many geosynchronous satellites.',
    events: [['June 19, 2004', 'Astronomers discovered Apophis.']],
    sources: [nasa('solar-system/asteroids/apophis')],
  },
  '1P/Halley': {
    fact: 'Dust from Halley produces two meteor showers, the Eta Aquariids and the Orionids.',
    events: [
      ['1705', 'Edmond Halley predicted that the comet would return in 1758.'],
      ['1986', 'Giotto flew close enough to photograph the nucleus.'],
    ],
    sources: [nasa('solar-system/comets/1p-halley')],
  },
  '12P/Pons-Brooks': {
    fact: 'This comet can brighten suddenly as gas and dust erupt from its nucleus.',
    events: [
      ['July 12, 1812', 'Jean-Louis Pons spotted a faint object without an obvious comet tail.'],
      ['1883, 1954 and 2023', 'Observers recorded outbursts as the comet approached the Sun.'],
    ],
    sources: [
      'https://www.esa.int/Space_Safety/Planetary_Defence/Mother_of_Dragons_comet_visible_in_the_night_sky',
    ],
  },
  'Shoemaker-Levy 9': {
    fact: 'Jupiter’s gravity tore this comet into more than 20 pieces. The fragments struck the planet in 1994.',
    events: [
      ['July 1992', 'A close pass by Jupiter pulled the comet apart.'],
      ['1993', 'Carolyn and Gene Shoemaker and David Levy spotted the fragments in a photograph.'],
      ['July 1994', 'The fragments hit Jupiter. The orbit shown here is a historical model.'],
    ],
    sources: [nasa('solar-system/comets/p-shoemaker-levy-9')],
  },
  '2I/Borisov': {
    fact: 'Borisov was the first confirmed comet to visit the Solar System from another star.',
    events: [
      ['Aug 30, 2019', 'Amateur astronomer Gennady Borisov discovered the comet.'],
      ['Oct 2019', 'Hubble photographed the dust around its nucleus.'],
    ],
    sources: [nasa('solar-system/comets/2i-borisov')],
  },
  '3I/ATLAS': {
    fact: 'This comet was only the third known visitor from outside our Solar System.',
    events: [['July 1, 2025', 'An ATLAS telescope in Chile reported the interstellar comet.']],
    sources: [nasa('solar-system/comets/3i-atlas')],
  },
  '1I/ʻOumuamua': {
    fact: 'ʻOumuamua was the first known object to visit us from another star system.',
    events: [['Oct 19, 2017', 'Astronomers discovered the interstellar visitor.']],
    sources: [nasa('solar-system/comets/oumuamua')],
  },
  25544: {
    fact: 'The ISS crew can see about 16 sunrises and 16 sunsets in a single Earth day.',
    events: [
      [
        'Nov 2000',
        'The first resident crew arrived. The station has been continuously occupied ever since.',
      ],
    ],
    sources: ['https://www.nasa.gov/international-space-station/space-station-facts-and-figures/'],
  },
  20580: {
    fact: 'Hubble can hold its aim on a target the size of a coin from about 200 miles away.',
    events: [
      ['Dec 1993', 'Astronauts corrected Hubble’s blurry vision during its first servicing mission.'],
      ['May 2009', 'A final shuttle visit brought new instruments and repairs.'],
    ],
    sources: [
      nasa('mission/hubble/observatory/design/pointing-control'),
      nasa('mission/hubble/overview/hubble-timeline/hubble-history-timeline-full-text'),
    ],
  },
  48274: {
    fact: 'Tiangong’s Tianhe module has a docking port that faces straight down toward Earth.',
    events: [['June 17, 2021', 'The first crewed mission to Tianhe launched.']],
    sources: [
      'https://nssdc.gsfc.nasa.gov/planetary/chronology.html',
      'https://www.nasa.gov/wp-content/uploads/2023/05/fy-2021-and-2022-presidents-report.pdf#page=346',
    ],
  },
  43013: {
    fact: 'NOAA-20 and Suomi NPP were placed on the same orbital path about 50 minutes apart.',
    events: [['2017', 'The first JPSS spacecraft joined Suomi NPP in polar orbit.']],
    sources: ['https://www.nesdis.noaa.gov/news/two-satellites-one-orbit-many-benefits'],
  },
}
