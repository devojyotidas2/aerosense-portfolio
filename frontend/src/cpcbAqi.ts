import type { PollutantKey } from './types'

export interface CPCBAQICategory {
  label: string
  range: string
  min: number
  max: number
  color: string
  description: string
}

export interface CPCBPollutantBand {
  label: string
  range: string
  color: string
  width: number
}

export interface CPCBPollutantScale {
  max: number
  bands: CPCBPollutantBand[]
}

type ParticulatePollutantKey = 'PM2.5' | 'PM10'

export const CPCB_AQI_CATEGORIES: CPCBAQICategory[] = [
  { label: 'Good', range: '0–50', min: 0, max: 50, color: '#00a651', description: 'Air quality is good. Enjoy your usual outdoor activities.' },
  { label: 'Satisfactory', range: '51–100', min: 51, max: 100, color: '#7cb342', description: 'Air quality is acceptable; sensitive people may experience minor discomfort.' },
  { label: 'Moderate', range: '101–200', min: 101, max: 200, color: '#d3a900', description: 'People with asthma or heart or lung conditions may experience discomfort.' },
  { label: 'Poor', range: '201–300', min: 201, max: 300, color: '#e87518', description: 'Prolonged exposure may cause breathing discomfort. Reduce time outdoors.' },
  { label: 'Very Poor', range: '301–400', min: 301, max: 400, color: '#d73332', description: 'Prolonged exposure may affect healthy people; people with existing conditions may be more affected.' },
  { label: 'Severe', range: '401–500', min: 401, max: 500, color: '#7e263d', description: 'Health effects may occur even during light activity. Follow local health advice.' },
]

interface CPCBBreakpoint {
  concentrationLow: number
  concentrationHigh: number
  aqiLow: number
  aqiHigh: number
}

interface PollutantDefinition {
  averagingHours: number
  precision: number
  breakpoints: CPCBBreakpoint[]
}

export interface CPCBHourlySample {
  pollutants: Record<PollutantKey, number | null>
}

const pollutantDefinitions: Record<PollutantKey, PollutantDefinition> = {
  'PM2.5': {
    averagingHours: 24,
    precision: 0,
    breakpoints: [
      { concentrationLow: 0, concentrationHigh: 30, aqiLow: 0, aqiHigh: 50 },
      { concentrationLow: 31, concentrationHigh: 60, aqiLow: 51, aqiHigh: 100 },
      { concentrationLow: 61, concentrationHigh: 90, aqiLow: 101, aqiHigh: 200 },
      { concentrationLow: 91, concentrationHigh: 120, aqiLow: 201, aqiHigh: 300 },
      { concentrationLow: 121, concentrationHigh: 250, aqiLow: 301, aqiHigh: 400 },
    ],
  },
  PM10: {
    averagingHours: 24,
    precision: 0,
    breakpoints: [
      { concentrationLow: 0, concentrationHigh: 50, aqiLow: 0, aqiHigh: 50 },
      { concentrationLow: 51, concentrationHigh: 100, aqiLow: 51, aqiHigh: 100 },
      { concentrationLow: 101, concentrationHigh: 250, aqiLow: 101, aqiHigh: 200 },
      { concentrationLow: 251, concentrationHigh: 350, aqiLow: 201, aqiHigh: 300 },
      { concentrationLow: 351, concentrationHigh: 430, aqiLow: 301, aqiHigh: 400 },
    ],
  },
  NO2: {
    averagingHours: 24,
    precision: 0,
    breakpoints: [
      { concentrationLow: 0, concentrationHigh: 40, aqiLow: 0, aqiHigh: 50 },
      { concentrationLow: 41, concentrationHigh: 80, aqiLow: 51, aqiHigh: 100 },
      { concentrationLow: 81, concentrationHigh: 180, aqiLow: 101, aqiHigh: 200 },
      { concentrationLow: 181, concentrationHigh: 280, aqiLow: 201, aqiHigh: 300 },
      { concentrationLow: 281, concentrationHigh: 400, aqiLow: 301, aqiHigh: 400 },
    ],
  },
  SO2: {
    averagingHours: 24,
    precision: 0,
    breakpoints: [
      { concentrationLow: 0, concentrationHigh: 40, aqiLow: 0, aqiHigh: 50 },
      { concentrationLow: 41, concentrationHigh: 80, aqiLow: 51, aqiHigh: 100 },
      { concentrationLow: 81, concentrationHigh: 380, aqiLow: 101, aqiHigh: 200 },
      { concentrationLow: 381, concentrationHigh: 800, aqiLow: 201, aqiHigh: 300 },
      { concentrationLow: 801, concentrationHigh: 1600, aqiLow: 301, aqiHigh: 400 },
    ],
  },
  CO: {
    averagingHours: 8,
    precision: 1,
    breakpoints: [
      { concentrationLow: 0, concentrationHigh: 1, aqiLow: 0, aqiHigh: 50 },
      { concentrationLow: 1.1, concentrationHigh: 2, aqiLow: 51, aqiHigh: 100 },
      { concentrationLow: 2.1, concentrationHigh: 10, aqiLow: 101, aqiHigh: 200 },
      { concentrationLow: 10.1, concentrationHigh: 17, aqiLow: 201, aqiHigh: 300 },
      { concentrationLow: 17.1, concentrationHigh: 34, aqiLow: 301, aqiHigh: 400 },
    ],
  },
  O3: {
    averagingHours: 8,
    precision: 0,
    breakpoints: [
      { concentrationLow: 0, concentrationHigh: 50, aqiLow: 0, aqiHigh: 50 },
      { concentrationLow: 51, concentrationHigh: 100, aqiLow: 51, aqiHigh: 100 },
      { concentrationLow: 101, concentrationHigh: 168, aqiLow: 101, aqiHigh: 200 },
      { concentrationLow: 169, concentrationHigh: 208, aqiLow: 201, aqiHigh: 300 },
      { concentrationLow: 209, concentrationHigh: 748, aqiLow: 301, aqiHigh: 400 },
    ],
  },
}

const particulateScaleMax: Record<ParticulatePollutantKey, number> = {
  'PM2.5': 500,
  PM10: 1000,
}

export function getCPCB_PollutantScale(key: ParticulatePollutantKey): CPCBPollutantScale {
  const definition = pollutantDefinitions[key]
  const max = particulateScaleMax[key]

  const bands = CPCB_AQI_CATEGORIES.map((category, index) => {
    const breakpoint = definition.breakpoints[index]
    const previousHigh = definition.breakpoints[index - 1]?.concentrationHigh ?? 0
    const high = breakpoint?.concentrationHigh ?? max
    return {
      label: category.label,
      range: breakpoint
        ? `${breakpoint.concentrationLow}–${breakpoint.concentrationHigh}`
        : `>${previousHigh}`,
      color: category.color,
      width: high - previousHigh,
    }
  })

  return { max, bands }
}

function getSubIndexFromConcentration(key: PollutantKey, value: number): number | null {
  if (!Number.isFinite(value) || value < 0) return null

  const definition = pollutantDefinitions[key]
  const concentration = Number(value.toFixed(definition.precision))
  const range = definition.breakpoints.find((item) => concentration <= item.concentrationHigh)

  if (!range) {
    const last = definition.breakpoints[definition.breakpoints.length - 1]
    const slope = (last.aqiHigh - last.aqiLow) / (last.concentrationHigh - last.concentrationLow)
    return Math.min(500, Math.round(last.aqiHigh + (concentration - last.concentrationHigh) * slope))
  }

  const proportion = (concentration - range.concentrationLow)
    / (range.concentrationHigh - range.concentrationLow)
  return Math.round(range.aqiLow + proportion * (range.aqiHigh - range.aqiLow))
}

function getSubIndex(key: PollutantKey, samples: CPCBHourlySample[]): number | null {
  const definition = pollutantDefinitions[key]
  const window = samples.slice(-definition.averagingHours)
  if (window.length !== definition.averagingHours) return null

  const values = window.map(({ pollutants }) => pollutants[key])
  if (values.some((value) => value === null || !Number.isFinite(value) || value < 0)) return null

  const average = values.reduce<number>((total, value) => total + (value || 0), 0) / values.length
  return getSubIndexFromConcentration(key, average)
}

export function calculateCPCB_AQI(samples: CPCBHourlySample[]): number | null {
  const subIndices = (Object.keys(pollutantDefinitions) as PollutantKey[])
    .map((key) => ({ key, value: getSubIndex(key, samples) }))
    .filter((entry): entry is { key: PollutantKey; value: number } => entry.value !== null)

  if (
    subIndices.length < 3 ||
    !subIndices.some(({ key }) => key === 'PM2.5' || key === 'PM10')
  ) {
    return null
  }

  return Math.max(...subIndices.map(({ value }) => value))
}

export function getCPCB_AQI_Details(aqi: number): CPCBAQICategory {
  return CPCB_AQI_CATEGORIES.find((category) => aqi <= category.max)
    || CPCB_AQI_CATEGORIES[CPCB_AQI_CATEGORIES.length - 1]
}

export function getCPCB_PollutantSubIndex(
  key: PollutantKey,
  concentration: number,
): number | null {
  return getSubIndexFromConcentration(key, concentration)
}

export function getCPCB_PollutantCategory(
  key: PollutantKey,
  concentration: number,
): CPCBAQICategory | null {
  const subIndex = getCPCB_PollutantSubIndex(key, concentration)
  return subIndex === null ? null : getCPCB_AQI_Details(subIndex)
}
