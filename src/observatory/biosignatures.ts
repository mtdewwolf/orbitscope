import type { Datum } from './catalog.ts'

export type Study = { year: number; instrument: string; result: string; url: string }
function evidence(
  world: string,
  signal: string,
  kind: string,
  summary: string,
  studies: Study[],
): Datum {
  return {
    id: world + '-' + signal,
    name: world + ' · ' + signal,
    kind,
    info: summary,
    quality:
      kind === 'Disputed signal' || kind === 'Potential biosignature' ? 'Candidate' : 'Observed',
    studies,
    target: world === 'K2-18 b' ? 'worlds:K2-18 b' : world,
  }
}

// Publication years refer to the linked studies, not the dates of observations.
export const biosignatures = [
  evidence(
    'K2-18 b',
    'Dimethyl sulfide',
    'Disputed signal',
    'DMS and dimethyl disulfide (DMDS) have overlapping absorption bands. The identification depends on which alternative molecules the analysis allows.',
    [
      {
        year: 2023,
        instrument: 'Webb · near infrared',
        result:
          'The original analysis reported methane, carbon dioxide and a tentative trace of DMS.',
        url: 'https://science.nasa.gov/missions/webb/webb-discovers-methane-carbon-dioxide-in-atmosphere-of-k2-18-b/',
      },
      {
        year: 2025,
        instrument: 'Webb · near infrared reanalysis',
        result:
          'Independent processing recovered methane. Evidence for DMS and carbon dioxide was weak across the models tested.',
        url: 'https://arxiv.org/abs/2501.18477',
      },
      {
        year: 2025,
        instrument: 'Webb · MIRI',
        result:
          'A mid-infrared study proposed DMS or DMDS as an explanation for features in the spectrum.',
        url: 'https://arxiv.org/abs/2504.12267',
      },
      {
        year: 2025,
        instrument: 'Webb · three instruments',
        result:
          'A joint analysis found that other gases such as ethane fit equally well. The team could not establish a sulfur gas detection.',
        url: 'https://arxiv.org/abs/2505.13407',
      },
    ],
  ),
  evidence(
    'Mars',
    'Cheyava Falls',
    'Potential biosignature',
    'The chemistry around tiny spots in this Jezero Crater rock could record ancient microbial activity. Geological reactions remain possible.',
    [
      {
        year: 2025,
        instrument: 'Perseverance · PIXL',
        result:
          'A mineral map places vivianite and greigite in the altered rock. The minerals preserve clues to past chemical reactions.',
        url: 'https://www.jpl.nasa.gov/images/pia26640-perseverances-pixl-finds-vivianite-greigite-in-cheyava-falls-sample/',
      },
      {
        year: 2025,
        instrument: 'Perseverance · imaging',
        result:
          'Similar spots on Earth can form through microbial processes. The shape alone cannot distinguish how these formed.',
        url: 'https://science.nasa.gov/image-article/apod-2025-september-28-leopard-spots-on-martian-rocks/',
      },
    ],
  ),
  evidence(
    'Venus',
    'Phosphine',
    'Disputed signal',
    'Different instruments probe different atmospheric layers. Reports of phosphine (PH₃) remain sensitive to calibration and altitude.',
    [
      {
        year: 2020,
        instrument: 'JCMT and ALMA',
        result:
          'A radio absorption line was attributed to phosphine. The authors later revised the data calibration.',
        url: 'https://www.nature.com/articles/s41550-020-1174-4',
      },
      {
        year: 2022,
        instrument: 'SOFIA · GREAT',
        result:
          'The team found no phosphine signal and set an upper limit of 0.8 parts per billion at altitudes of 75–110 km.',
        url: 'https://ntrs.nasa.gov/api/citations/20220015999/downloads/venusPH3_221017.pdf',
      },
    ],
  ),
  evidence(
    'Mars',
    'Organic molecules',
    'Organic chemistry',
    'Carbon compounds can form through geology or biology. Their presence alone cannot reveal their origin.',
    [
      {
        year: 2026,
        instrument: 'Curiosity · sample analysis',
        result:
          'Analysis of a sample drilled in 2020 identified a variety of organics, including benzothiophene.',
        url: 'https://www.nasa.gov/missions/mars-science-laboratory/curiosity-rover/nasas-curiosity-finds-organic-molecules-never-seen-before-on-mars/',
      },
    ],
  ),
  evidence(
    'Enceladus',
    'Molecular hydrogen',
    'Habitability clue',
    'Hydrogen can supply chemical energy for microbes. Reactions between rock and water can produce the gas without life.',
    [
      {
        year: 2017,
        instrument: 'Cassini · INMS',
        result:
          'Cassini measured hydrogen in material escaping from the moon. This supports the possibility of hydrothermal activity on the seafloor.',
        url: 'https://science.nasa.gov/missions/cassini/cassini-at-enceladus-a-decade-plus-of-discovery/',
      },
    ],
  ),
  evidence(
    'Europa',
    'Carbon dioxide',
    'Habitability clue',
    'The location of CO₂ on the ice offers a way to investigate carbon in the ocean below.',
    [
      {
        year: 2023,
        instrument: 'Webb · NIRSpec',
        result:
          'Carbon dioxide is concentrated in disrupted terrain at Tara Regio. An internal source in the ocean is likely.',
        url: 'https://science.nasa.gov/missions/webb/nasas-webb-finds-carbon-source-on-surface-of-jupiters-moon-europa/',
      },
    ],
  ),
]
