export type PollutantKey = 'PM2.5' | 'PM10' | 'NO2' | 'SO2' | 'CO' | 'O3'

export type Pollutants = Record<PollutantKey, number>

export type CalendarMetric = 'AQI' | PollutantKey

export type CalendarYearData = Record<
  string,
  Partial<Record<CalendarMetric, number>>
>

export interface LocationSearchResult {
  id: number
  name: string
  latitude: number
  longitude: number
  admin2?: string
  admin1?: string
  country?: string
}

export interface NearbyHealthFacility {
  id: string
  name: string
  category: string
  specialty: string
  latitude: number
  longitude: number
  distanceKm: number
}

export type GlobalRankingType = 'live-cities' | 'annual-cities' | 'annual-countries'

export interface GlobalRankingEntry {
  rank: number
  name: string
  value: number
  status: string | null
  monthly_values: (number | null)[]
  url: string | null
}

export interface GlobalRankingsResponse {
  type: GlobalRankingType
  year: number | null
  updated_at: string | null
  aqi_scale: string
  source_name: string
  source_url: string
  is_live: boolean
  entries: GlobalRankingEntry[]
}

export interface HealthStatus {
  status: string
  timestamp: string
  model_loaded: boolean
  database_status: string
  server: string
  aqi_scale: 'US_AQI'
  aqi_status: 'provider'
}

export interface CurrentPrediction {
  aqi: number
  timestamp: string
  level: string
  color: string
  emoji: string
  health_message: string
}

export interface CurrentPredictionResponse {
  prediction: CurrentPrediction
  plot: string
  status: string
}

export interface Forecast24HourItem {
  timestamp: string
  predicted_aqi: number
  hour_ahead: number
  level: string
  color: string
  emoji: string
  health_message: string
}

export interface Forecast24HourResponse {
  forecasts: Forecast24HourItem[]
  statistics: {
    average: number
    min: number
    max: number
    median: number
    std: number
  }
  recommendations: {
    best_time_outdoor: string
    avoid_time: string
    overall_trend: string
  }
  plot?: string
}

export interface Forecast7DayItem {
  date: string
  predicted_aqi: number
  level: string
  color: string
  emoji: string
  health_message: string
  is_weekend: boolean
  day_name: string
}

export interface Forecast7DayResponse {
  forecasts: Forecast7DayItem[]
  weekly_statistics: {
    average: number
    best_day: string
    worst_day: string
    trend: string
    weekday_avg: number | null
    weekend_avg: number | null
  }
  plot?: string
}

export interface HistoryRecord {
  id: number
  timestamp: string | null
  forecast_type: string
  predicted_aqi: number
  level: string | null
  color: string | null
}

export interface HistoryResponse {
  total: number
  limit: number
  skip: number
  records: HistoryRecord[]
}

export interface LiveReadingsResponse {
  current?: Record<string, unknown> & { time?: string }
  hourly?: {
    time?: string[]
    pm10?: (number | null)[]
    pm2_5?: (number | null)[]
    carbon_monoxide?: (number | null)[]
    nitrogen_dioxide?: (number | null)[]
    sulphur_dioxide?: (number | null)[]
    ozone?: (number | null)[]
  }
  timezone?: string
  timezone_abbreviation?: string
  utc_offset_seconds?: number
}

export interface AQIForecastPoint {
  time: string
  value: number | null
  daily_min?: number
  daily_max?: number
  daily_average?: number
}

export interface LiveAirQualityReading {
  current: AQIForecastPoint & { value: number }
  hourly_history: AQIForecastPoint[]
  hourly_pollutants: Record<PollutantKey, AQIForecastPoint[]>
  hourly_forecast: AQIForecastPoint[]
  daily_forecast: AQIForecastPoint[]
  pollutants: Record<PollutantKey, number | null>
  source: string
  timezone: string
  timezone_abbreviation: string
  fetched_at: string
  data_time: string
  freshness: 'fresh' | 'stale'
}

export interface LiveWeatherReading {
  time: string
  timezone_abbreviation: string
  temperature_c: number | null
  apparent_temperature_c: number | null
  relative_humidity_percent: number | null
  wind_speed_kmh: number | null
  uv_index: number | null
  weather_code: number | null
}
