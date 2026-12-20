import { parseCdm } from './conjunction.ts'

// Numeric subset of NASA CARA's Omitron test case. No link to present-day satellite elements.
export function encounterExample() {
  const example = parseCdm(`CCSDS_CDM_VERS = 1.0
TCA = 2008-06-27T15:34:55.320
COMMENT HBR = 20.0
OBJECT = OBJECT1
OBJECT_DESIGNATOR = 28376
REF_FRAME = EME2000
X = -1818.269382
Y = 1040.563930
Z = -6772.707308
X_DOT = -3.609802798
Y_DOT = 6.269245755
Z_DOT = 1.933211527
CR_R = 1.858000000000000e+01
CT_R = -1.744999999999664e-01
CT_T = 1.190000000000000e+03
CN_R = 2.086000000000027e+00
CN_T = 1.275000000000094e+00
CN_N = 3.391999999999984e+00
OBJECT = OBJECT2
OBJECT_DESIGNATOR = 1399
REF_FRAME = EME2000
X = -1818.277060
Y = 1040.554778
Z = -6772.707872
X_DOT = 6.316590032
Y_DOT = -3.383797284
Z_DOT = -2.177018239
CR_R = 1.406000000000001e+02
CT_R = -5.145999999999999e+02
CT_T = 9.417000000000000e+03
CN_R = -2.912999999999997e+01
CN_T = 3.658000000000002e+02
CN_N = 5.071000000000074e+01`)
  return {
    ...example,
    id: 'example-omitron',
    name: 'NASA test case · 2008',
    info: example.info.replace('Imported CDM', 'Historical example'),
    url: 'https://github.com/nasa/CARA_Analysis_Tools/blob/master/DataFiles/SampleCDMs/OmitronTestCase_Test01_HighPc.cdm',
  }
}
