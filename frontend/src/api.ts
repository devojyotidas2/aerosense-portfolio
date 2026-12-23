import type {
  CurrentPredictionResponse,
  AQIForecastPoint,
  Forecast24HourResponse,
  Forecast7DayResponse,
  HealthStatus,
  HistoryResponse,
  LocationSearchResult,
  LiveAirQualityReading,
  LiveWeatherReading,
  LiveReadingsResponse,
  NearbyHealthFacility,
  PollutantKey,
  Pollutants,
  CalendarYearData,
  GlobalRankingType,
  GlobalRankingsResponse,
} from './types'
import { calculateCPCB_AQI, type CPCBHourlySample } from './cpcbAqi'

const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '')

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...init?.headers,
    },
  })

  if (!response.ok) {
    let detail = `Request failed (${response.status})`
    try {
      const body = (await response.json()) as { detail?: string }
      if (body.detail) detail = body.detail
    } catch {
      detail = `${detail}: ${response.statusText}`
    }
    throw new Error(detail)
  }

  return (await response.json()) as T
}

function postPollutants<T>(path: string, pollutants: Pollutants) {
  return request<T>(path, {
    method: 'POST',
    body: JSON.stringify({ pollutants }),
  })
}

export function getHealth() {
  return request<HealthStatus>('/health')
}

export function getHistory() {
  return request<HistoryResponse>('/history?limit=8')
}

export function getGlobalRankings(type: GlobalRankingType) {
  return request<GlobalRankingsResponse>(`/rankings/${type}`)
}

export function getPrediction(pollutants: Pollutants) {
  return postPollutants<CurrentPredictionResponse>('/predict', pollutants)
}

export function getTwentyFourHourForecast(pollutants: Pollutants) {
  return postPollutants<Forecast24HourResponse>('/24hours', pollutants)
}

export function getSevenDayForecast(pollutants: Pollutants) {
  return postPollutants<Forecast7DayResponse>('/7days', pollutants)
}

async function searchIndianPostalCode(postalCode: string): Promise<LocationSearchResult[]> {
  const [postalResponse, coordinatesResponse] = await Promise.all([
    fetch(`https://api.postalpincode.in/pincode/${encodeURIComponent(postalCode)}`),
    fetch(`https://api.zippopotam.us/IN/${encodeURIComponent(postalCode)}`),
  ])
  if (!postalResponse.ok) {
    throw new Error(`India Post lookup failed with HTTP ${postalResponse.status}.`)
  }
  if (!coordinatesResponse.ok) {
    if (coordinatesResponse.status === 404) return []
    throw new Error(`Postal-code coordinate lookup failed with HTTP ${coordinatesResponse.status}.`)
  }

  const postalData = (await postalResponse.json()) as {
    Status?: string
    PostOffice?: {
      Name: string
      District?: string
      State?: string
      Country?: string
    }[] | null
  }[]
  const coordinateData = (await coordinatesResponse.json()) as {
    places?: {
      latitude: string
      longitude: string
    }[]
  }
  const offices = postalData[0]?.Status === 'Success' ? postalData[0].PostOffice : null
  const coordinates = coordinateData.places?.[0]
  if (!offices?.length || !coordinates) return []

  const latitude = Number(coordinates.latitude)
  const longitude = Number(coordinates.longitude)
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    throw new Error('Postal-code lookup returned invalid coordinates.')
  }

  return offices.map((office, index) => ({
    id: index + 1,
    name: office.Name,
    admin2: office.District,
    admin1: office.State,
    country: office.Country || 'India',
    latitude,
    longitude,
  }))
}

export async function searchLocations(query: string): Promise<LocationSearchResult[]> {
  if (/^[1-9]\d{5}$/.test(query)) {
    return searchIndianPostalCode(query)
  }

  const url = new URL('https://geocoding-api.open-meteo.com/v1/search')
  url.search = new URLSearchParams({
    name: query,
    count: '5',
    language: 'en',
    format: 'json',
  }).toString()

  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(`Location search failed with HTTP ${response.status}.`)
  }

  const body = (await response.json()) as { results?: LocationSearchResult[] }
  return body.results || []
}

export async function getReverseLocationName(latitude: number, longitude: number): Promise<string> {
  const url = new URL('https://api.bigdatacloud.net/data/reverse-geocode-client')
  url.search = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    localityLanguage: 'en',
  }).toString()

  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(`Location name lookup failed with HTTP ${response.status}.`)
  }

  const body = (await response.json()) as {
    city?: string
    locality?: string
    principalSubdivision?: string
    countryName?: string
  }
  const area = body.locality || body.city
  const region = body.principalSubdivision && body.principalSubdivision !== area
    ? body.principalSubdivision
    : body.countryName

  if (!area && !region) {
    throw new Error('The location service did not return a nearby area name.')
  }

  return [area, region].filter(Boolean).join(', ')
}

export async function getNearbyHealthFacilities(
  latitude: number,
  longitude: number,
  signal?: AbortSignal,
): Promise<NearbyHealthFacility[]> {
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    throw new Error('A valid latitude and longitude are required to find nearby medical facilities.')
  }

  const radiusKm = 10
  const latitudeOffset = radiusKm / 111.32
  const longitudeOffset = Math.min(
    180,
    radiusKm / (111.32 * Math.max(Math.cos(latitude * Math.PI / 180), 0.01)),
  )
  const viewbox = [
    Math.max(-180, longitude - longitudeOffset),
    Math.min(90, latitude + latitudeOffset),
    Math.min(180, longitude + longitudeOffset),
    Math.max(-90, latitude - latitudeOffset),
  ].join(',')

  interface NominatimFacilityResult {
    osm_type?: string
    osm_id?: number
    name?: string
    lat?: string
    lon?: string
    extratags?: Record<string, string>
  }

  async function searchAmenity(amenity: 'hospital' | 'clinic', category: string) {
    const url = new URL('https://nominatim.openstreetmap.org/search')
    url.search = new URLSearchParams({
      amenity,
      format: 'jsonv2',
      limit: '50',
      extratags: '1',
      viewbox,
      bounded: '1',
      'accept-language': 'en',
    }).toString()

    const response = await fetch(url, { signal })
    if (!response.ok) {
      throw new Error(`Nearby respiratory-care search failed with HTTP ${response.status}.`)
    }

    const body = await response.json() as unknown
    if (!Array.isArray(body)) {
      throw new Error('Nearby respiratory-care search returned an invalid response.')
    }

    return body.flatMap((item): NearbyHealthFacility[] => {
      if (!item || typeof item !== 'object') return []
      const result = item as NominatimFacilityResult
      const listedSpecialties = result.extratags?.['healthcare:speciality'] || ''
      const name = result.name || ''
      const respiratoryCare = /\b(respiratory|pulmonary|pulmonology|pulmonologist|pneumology|pneumologist|chest|lung|asthma|allergy|allergist)\b/i
      const generalCare = /(?:^|;)\s*(general|general medicine|internal[ _]medicine|emergency)\s*(?:;|$)/i.test(listedSpecialties)
        || /\b(general hospital|multi[\s-]?specialit(?:y|ies)|medical college and hospital)\b/i.test(name)
        || result.extratags?.emergency === 'yes'
      const unrelatedFacility = /\b(dental|dentistr\w*|homeopath\w*|homoeopath\w*|homoepath\w*|ayurved\w*|unani|siddha|cancer|oncolog\w*|neurolog\w*|neuroscien\w*|ophthalm\w*|eye care|dermatolog\w*|skin clinic)\b/i.test(name)
      const hasRespiratoryCare = respiratoryCare.test(`${name} ${listedSpecialties}`)
      if (unrelatedFacility || (!hasRespiratoryCare && !generalCare)) {
        return []
      }

      const facilityLatitude = Number(result.lat)
      const facilityLongitude = Number(result.lon)
      if (
        !result.name ||
        typeof result.osm_type !== 'string' ||
        typeof result.osm_id !== 'number' ||
        !Number.isFinite(facilityLatitude) ||
        !Number.isFinite(facilityLongitude)
      ) {
        return []
      }

      const distanceKm = getDistanceInKm(latitude, longitude, facilityLatitude, facilityLongitude)
      if (distanceKm > radiusKm) return []

      return [{
        id: `${result.osm_type}-${result.osm_id}`,
        name,
        category,
        specialty: hasRespiratoryCare
          ? 'Respiratory / pulmonary care'
          : 'General medicine / emergency care',
        latitude: facilityLatitude,
        longitude: facilityLongitude,
        distanceKm,
      }]
    })
  }

  const hospitals = await searchAmenity('hospital', 'Hospital')
  await new Promise((resolve) => setTimeout(resolve, 1100))
  if (signal?.aborted) throw new DOMException('Nearby medical search was cancelled.', 'AbortError')
  const clinics = await searchAmenity('clinic', 'Clinic')
  const uniqueFacilities = new Map<string, NearbyHealthFacility>()
  for (const facility of [...hospitals, ...clinics]) {
    uniqueFacilities.set(facility.id, facility)
  }

  return [...uniqueFacilities.values()]
    .sort((left, right) => left.distanceKm - right.distanceKm)
    .slice(0, 8)
}

function getDistanceInKm(
  latitude: number,
  longitude: number,
  destinationLatitude: number,
  destinationLongitude: number,
) {
  const degreesToRadians = Math.PI / 180
  const latitudeDifference = (destinationLatitude - latitude) * degreesToRadians
  const longitudeDifference = (destinationLongitude - longitude) * degreesToRadians
  const haversine = Math.sin(latitudeDifference / 2) ** 2
    + Math.cos(latitude * degreesToRadians)
    * Math.cos(destinationLatitude * degreesToRadians)
    * Math.sin(longitudeDifference / 2) ** 2
  return 6371 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine))
}

export async function getOpenMeteoAirQuality(latitude: number, longitude: number): Promise<LiveAirQualityReading> {
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    throw new Error('A valid latitude and longitude are required for live readings.')
  }

  const url = new URL('https://air-quality-api.open-meteo.com/v1/air-quality')
  url.search = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    current: 'pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone',
    hourly: 'pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone',
    past_days: '30',
    forecast_days: '7',
    timezone: 'auto',
  }).toString()

  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(`Live air-quality service returned HTTP ${response.status}.`)
  }

  const body = (await response.json()) as LiveReadingsResponse
  const current = body.current
  const currentTime = current?.time
  const offset = body.utc_offset_seconds
  if (
    typeof currentTime !== 'string' ||
    typeof offset !== 'number' ||
    !Number.isFinite(offset)
  ) {
    throw new Error('Open-Meteo response is missing a valid current timestamp or timezone offset.')
  }
  const read = (key: string): number | null => {
    const value = current?.[key]
    return typeof value === 'number' && Number.isFinite(value) ? value : null
  }

  const hourly = body.hourly
  const hourlyTimes = hourly?.time
  const hourlySeries = {
    'PM2.5': hourly?.pm2_5,
    PM10: hourly?.pm10,
    NO2: hourly?.nitrogen_dioxide,
    SO2: hourly?.sulphur_dioxide,
    CO: hourly?.carbon_monoxide,
    O3: hourly?.ozone,
  } satisfies Record<PollutantKey, (number | null)[] | undefined>
  if (
    !hourlyTimes ||
    Object.values(hourlySeries).some((values) => !values || values.length !== hourlyTimes.length)
  ) {
    throw new Error('Open-Meteo response is missing aligned hourly pollutant data.')
  }

  const readHourly = (values: (number | null)[], index: number, divisor = 1): number | null => {
    const value = values[index]
    return typeof value === 'number' && Number.isFinite(value) ? value / divisor : null
  }
  const hourlySamples: CPCBHourlySample[] = hourlyTimes.map((_, index) => ({
    pollutants: {
      'PM2.5': readHourly(hourlySeries['PM2.5']!, index),
      PM10: readHourly(hourlySeries.PM10!, index),
      NO2: readHourly(hourlySeries.NO2!, index),
      SO2: readHourly(hourlySeries.SO2!, index),
      CO: readHourly(hourlySeries.CO!, index, 1000),
      O3: readHourly(hourlySeries.O3!, index),
    },
  }))
  const currentSampleIndex = hourlyTimes.reduce(
    (latestIndex, time, index) => time <= currentTime ? index : latestIndex,
    -1,
  )
  if (currentSampleIndex < 0) {
    throw new Error('Open-Meteo response has no hourly pollutant sample at or before the current time.')
  }
  const currentAQI = calculateCPCB_AQI(hourlySamples.slice(0, currentSampleIndex + 1))
  if (currentAQI === null) {
    throw new Error('Not enough recent hourly pollutant data to calculate a CPCB-style AQI.')
  }

  const hourlyForecast = hourlyTimes
    .map((time, index) => ({
      time,
      value: time > currentTime
        ? calculateCPCB_AQI(hourlySamples.slice(0, index + 1))
        : null,
    }))
    .filter((point) => point.time > currentTime)
  const dates = [...new Set(
    hourlyTimes
      .map((time) => time.slice(0, 10))
      .filter((date) => date >= currentTime.slice(0, 10)),
  )]
  if (dates.length < 7) {
    throw new Error(`Open-Meteo returned only ${dates.length} forecast days; seven days are required.`)
  }
  const carbonMonoxide = read('carbon_monoxide')

  const localAsUtc = Date.parse(`${currentTime}Z`)
  if (Number.isNaN(localAsUtc)) {
    throw new Error('Open-Meteo returned an invalid current AQI timestamp.')
  }
  const dataTime = new Date(localAsUtc - offset * 1000)
  const fetchedAt = new Date()
  const freshness = Math.abs(fetchedAt.getTime() - dataTime.getTime()) <= 2 * 60 * 60 * 1000
    ? 'fresh'
    : 'stale'
  const next24Hours = hourlyForecast
    .slice(0, 24)
  if (next24Hours.length === 0) {
    throw new Error('Open-Meteo returned no future hourly pollutant data for an AQI forecast.')
  }

  const dailyValues = new Map<string, number[]>()
  dailyValues.set(currentTime.slice(0, 10), [currentAQI])
  for (const point of hourlyForecast) {
    if (point.value === null) continue
    const date = point.time.slice(0, 10)
    const values = dailyValues.get(date) || []
    values.push(point.value)
    dailyValues.set(date, values)
  }

  const historyTimes = hourlyTimes.slice(0, currentSampleIndex + 1)
  const historyStartIndex = hourlyTimes.indexOf(historyTimes[0])
  const hourlyHistory = historyTimes.map((time, offset) => {
    const index = historyStartIndex + offset
    return {
      time,
      value: calculateCPCB_AQI(hourlySamples.slice(0, index + 1)),
    }
  })
  const hourlyPollutants = Object.fromEntries(
    (Object.keys(hourlySeries) as PollutantKey[]).map((key) => [
      key,
      historyTimes.map((time, offset) => {
        const index = historyStartIndex + offset
        const divisor = key === 'CO' ? 1000 : 1
        return {
          time,
          value: readHourly(hourlySeries[key]!, index, divisor),
        }
      }),
    ]),
  ) as Record<PollutantKey, AQIForecastPoint[]>

  return {
    current: { time: currentTime, value: currentAQI },
    hourly_history: hourlyHistory,
    hourly_pollutants: hourlyPollutants,
    hourly_forecast: next24Hours,
    daily_forecast: dates.map((date) => {
      const values = dailyValues.get(date) || []
      return { time: date, value: values.length ? Math.max(...values) : null }
    }),
    pollutants: {
      'PM2.5': read('pm2_5'),
      PM10: read('pm10'),
      NO2: read('nitrogen_dioxide'),
      SO2: read('sulphur_dioxide'),
      CO: carbonMonoxide === null ? null : carbonMonoxide / 1000,
      O3: read('ozone'),
    },
    source: 'CPCB-style estimate from Open-Meteo modelled pollutants',
    timezone: body.timezone || 'UTC',
    timezone_abbreviation: body.timezone_abbreviation || 'UTC',
    data_time: currentTime,
    fetched_at: fetchedAt.toISOString(),
    freshness,
  }
}

export async function getOpenMeteoWeather(latitude: number, longitude: number): Promise<LiveWeatherReading> {
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    throw new Error('A valid latitude and longitude are required for current weather.')
  }

  const url = new URL('https://api.open-meteo.com/v1/forecast')
  url.search = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    current: 'temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,uv_index',
    timezone: 'auto',
  }).toString()

  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(`Current weather service returned HTTP ${response.status}.`)
  }

  const body = await response.json() as {
    current?: Record<string, unknown> & { time?: string }
    timezone_abbreviation?: string
  }
  const current = body.current
  if (typeof current?.time !== 'string') {
    throw new Error('Open-Meteo response is missing the current weather timestamp.')
  }

  const read = (key: string): number | null => {
    const value = current[key]
    return typeof value === 'number' && Number.isFinite(value) ? value : null
  }

  return {
    time: current.time,
    timezone_abbreviation: body.timezone_abbreviation || 'UTC',
    temperature_c: read('temperature_2m'),
    apparent_temperature_c: read('apparent_temperature'),
    relative_humidity_percent: read('relative_humidity_2m'),
    wind_speed_kmh: read('wind_speed_10m'),
    uv_index: read('uv_index'),
    weather_code: read('weather_code'),
  }
}

function formatLocalDate(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export async function getOpenMeteoCalendarData(
  latitude: number,
  longitude: number,
  year: number,
  signal?: AbortSignal,
): Promise<CalendarYearData> {
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    throw new Error('A valid latitude and longitude are required for calendar data.')
  }

  const currentYear = new Date().getFullYear()
  const endDate = year === currentYear
    ? formatLocalDate(new Date())
    : `${year}-12-31`
  const url = new URL('https://air-quality-api.open-meteo.com/v1/air-quality')
  url.search = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    hourly: 'pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone',
    start_date: `${year}-01-01`,
    end_date: endDate,
    timezone: 'auto',
  }).toString()

  const response = await fetch(url, { signal })
  if (!response.ok) {
    throw new Error(`Historical air-quality service returned HTTP ${response.status}.`)
  }

  const body = await response.json() as LiveReadingsResponse
  const hourly = body.hourly
  const times = hourly?.time
  const hourlySeries = {
    'PM2.5': hourly?.pm2_5,
    PM10: hourly?.pm10,
    NO2: hourly?.nitrogen_dioxide,
    SO2: hourly?.sulphur_dioxide,
    CO: hourly?.carbon_monoxide,
    O3: hourly?.ozone,
  } satisfies Record<PollutantKey, (number | null)[] | undefined>

  if (
    !times ||
    Object.values(hourlySeries).some((values) => !values || values.length !== times.length)
  ) {
    throw new Error('Historical air-quality response is missing aligned hourly pollutant data.')
  }

  const dailySamples = new Map<string, CPCBHourlySample[]>()
  const dailyTotals = new Map<string, Record<PollutantKey, number[]>>()

  times.forEach((time, index) => {
    const date = time.slice(0, 10)
    const pollutants = {
      'PM2.5': getValidCalendarValue(hourlySeries['PM2.5']![index]),
      PM10: getValidCalendarValue(hourlySeries.PM10![index]),
      NO2: getValidCalendarValue(hourlySeries.NO2![index]),
      SO2: getValidCalendarValue(hourlySeries.SO2![index]),
      CO: getValidCalendarValue(hourlySeries.CO![index], 1000),
      O3: getValidCalendarValue(hourlySeries.O3![index]),
    }
    const samples = dailySamples.get(date) || []
    samples.push({ pollutants })
    dailySamples.set(date, samples)

    const totals = dailyTotals.get(date) || {
      'PM2.5': [],
      PM10: [],
      NO2: [],
      SO2: [],
      CO: [],
      O3: [],
    }
    ;(Object.keys(pollutants) as PollutantKey[]).forEach((key) => {
      const value = pollutants[key]
      if (value !== null) totals[key].push(value)
    })
    dailyTotals.set(date, totals)
  })

  const calendarData: CalendarYearData = {}
  dailySamples.forEach((samples, date) => {
    const totals = dailyTotals.get(date)
    if (!totals) return

    const dayData: Partial<Record<'AQI' | PollutantKey, number>> = {}
    const aqi = calculateCPCB_AQI(samples)
    if (aqi !== null) dayData.AQI = aqi

    ;(Object.keys(totals) as PollutantKey[]).forEach((key) => {
      const values = totals[key]
      if (values.length) {
        dayData[key] = values.reduce((sum, value) => sum + value, 0) / values.length
      }
    })
    calendarData[date] = dayData
  })

  return calendarData
}

function getValidCalendarValue(value: number | null | undefined, divisor = 1): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value / divisor
    : null
}
