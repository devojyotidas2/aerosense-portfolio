import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  getOpenMeteoAirQuality,
  getOpenMeteoWeather,
  getReverseLocationName,
  searchLocations,
} from './api'
import {
  CPCB_AQI_CATEGORIES,
  getCPCB_AQI_Details,
  getCPCB_PollutantCategory,
} from './cpcbAqi'
import type {
  LiveAirQualityReading,
  LiveWeatherReading,
  LocationSearchResult,
  PollutantKey,
} from './types'
import './App.css'

interface SelectedLocation {
  latitude: number
  longitude: number
  label: string
}

const pollutantMetadata: {
  key: PollutantKey
  label: string
  unit: string
  digits: number
}[] = [
  { key: 'PM2.5', label: 'Fine particles', unit: 'µg/m³', digits: 1 },
  { key: 'PM10', label: 'Coarse particles', unit: 'µg/m³', digits: 1 },
  { key: 'NO2', label: 'Nitrogen dioxide', unit: 'µg/m³', digits: 1 },
  { key: 'SO2', label: 'Sulphur dioxide', unit: 'µg/m³', digits: 1 },
  { key: 'CO', label: 'Carbon monoxide', unit: 'mg/m³', digits: 3 },
  { key: 'O3', label: 'Ozone', unit: 'µg/m³', digits: 1 },
]

function formatLocationResult(location: LocationSearchResult) {
  return [...new Set(
    [location.name, location.admin2, location.admin1, location.country]
      .filter((part): part is string => Boolean(part)),
  )].join(', ')
}

function formatMeasurement(value: number | null | undefined, unit: string, digits = 0) {
  return typeof value === 'number' && Number.isFinite(value)
    ? `${value.toFixed(digits)}${unit}`
    : 'Unavailable'
}

function describeWeather(code: number | null | undefined) {
  if (code === null || code === undefined) return 'Description unavailable'
  if (code === 0) return 'Clear sky'
  if (code <= 2) return 'Mostly clear'
  if (code === 3) return 'Overcast'
  if ([45, 48].includes(code)) return 'Fog'
  if ([51, 53, 55, 56, 57].includes(code)) return 'Drizzle'
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return 'Rain'
  if ([71, 73, 75, 77, 85, 86].includes(code)) return 'Snow'
  if ([95, 96, 99].includes(code)) return 'Thunderstorms'
  return 'Description unavailable'
}

function formatForecastDay(value: string) {
  const date = new Date(`${value.slice(0, 10)}T00:00:00Z`)
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat([], {
      weekday: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(date)
}

function App() {
  const [location, setLocation] = useState<SelectedLocation | null>(null)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<LocationSearchResult[]>([])
  const [searchMessage, setSearchMessage] = useState('')
  const [searching, setSearching] = useState(false)
  const [locating, setLocating] = useState(false)
  const [reading, setReading] = useState<LiveAirQualityReading | null>(null)
  const [weather, setWeather] = useState<LiveWeatherReading | null>(null)
  const [airError, setAirError] = useState('')
  const [weatherError, setWeatherError] = useState('')
  const [loading, setLoading] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)
  const requestId = useRef(0)
  const searchId = useRef(0)
  const locationIntentId = useRef(0)

  useEffect(() => {
    if (!location) return

    let active = true
    const currentRequest = ++requestId.current

    const loadReadings = async () => {
      setLoading(true)
      setAirError('')
      setWeatherError('')

      const [airResult, weatherResult] = await Promise.allSettled([
        getOpenMeteoAirQuality(location.latitude, location.longitude),
        getOpenMeteoWeather(location.latitude, location.longitude),
      ])
      if (!active || requestId.current !== currentRequest) return

      if (airResult.status === 'fulfilled') {
        setReading(airResult.value)
        setSearchMessage(`Report updated for ${location.label}.`)
      } else {
        setReading(null)
        const message = airResult.reason instanceof Error
          ? airResult.reason.message
          : 'Air-quality data could not be loaded.'
        setAirError(message)
        setSearchMessage(`AQI for ${location.label} is unavailable right now.`)
      }

      if (weatherResult.status === 'fulfilled') {
        setWeather(weatherResult.value)
      } else {
        setWeather(null)
        setWeatherError(
          weatherResult.reason instanceof Error
            ? weatherResult.reason.message
            : 'Weather data could not be loaded.',
        )
      }

      setLoading(false)
    }

    void loadReadings()
    const intervalId = window.setInterval(() => {
      void loadReadings()
    }, 60 * 60 * 1000)

    return () => {
      active = false
      window.clearInterval(intervalId)
      if (requestId.current === currentRequest) requestId.current += 1
    }
  }, [location, refreshKey])

  async function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const currentSearch = ++searchId.current
    const search = query.trim()
    if (search.length < 2) {
      setSearching(false)
      setSearchMessage('Enter at least two characters to search.')
      setResults([])
      return
    }

    setSearching(true)
    setSearchMessage('')
    setResults([])
    try {
      const matches = await searchLocations(search)
      if (searchId.current !== currentSearch) return
      setResults(matches)
      setSearchMessage(matches.length ? 'Choose a result to load its report.' : 'No matching places found.')
    } catch (cause) {
      if (searchId.current !== currentSearch) return
      setSearchMessage(cause instanceof Error ? cause.message : 'Location search failed.')
    } finally {
      if (searchId.current === currentSearch) setSearching(false)
    }
  }

  function selectLocation(selected: SelectedLocation) {
    searchId.current += 1
    locationIntentId.current += 1
    setLocating(false)
    setLocation(selected)
    setResults([])
    setQuery('')
    setSearchMessage(`Loading a report for ${selected.label}.`)
    setReading(null)
    setWeather(null)
  }

  function requestCurrentLocation() {
    if (!navigator.geolocation) {
      setSearchMessage('Location access is unavailable. Search for a place instead.')
      return
    }

    const currentIntent = ++locationIntentId.current
    setLocating(true)
    setSearchMessage('Waiting for location permission…')
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        void (async () => {
          const { latitude, longitude } = coords
          let label = `${latitude.toFixed(2)}°, ${longitude.toFixed(2)}°`
          try {
            label = await getReverseLocationName(latitude, longitude)
          } catch {
            // Coordinates remain a usable location if reverse geocoding is unavailable.
          }
          if (locationIntentId.current !== currentIntent) return
          selectLocation({ latitude, longitude, label })
          setLocating(false)
        })()
      },
      (error) => {
        if (locationIntentId.current !== currentIntent) return
        const messages: Record<number, string> = {
          1: 'Location permission was denied. Search for a place instead.',
          2: 'Your location could not be determined. Try a place search.',
          3: 'The location request timed out. Try again or search for a place.',
        }
        setSearchMessage(messages[error.code] || 'Could not access your location.')
        setLocating(false)
      },
      { enableHighAccuracy: false, maximumAge: 15 * 60 * 1000, timeout: 15_000 },
    )
  }

  const currentAqi = reading?.current.value
  const category = currentAqi === undefined ? null : getCPCB_AQI_Details(currentAqi)
  const forecast = reading?.hourly_forecast.slice(0, 24) || []
  const dailyForecast = reading?.daily_forecast || []
  const forecastMaximum = Math.max(
    50,
    ...forecast.flatMap((point) => point.value === null ? [] : [point.value]),
  )

  return (
    <div className="observatory">
      <header className="masthead">
        <a className="wordmark" href="#" aria-label="Air quality field report home">
          <span className="wordmark-symbol" aria-hidden="true">A/</span>
          <span>
            <strong>AeroSense</strong>
            <small>FIELD REPORTS</small>
          </span>
        </a>
        <div className="masthead-note">
          <span className="status-dot" aria-hidden="true" />
          <span>MODELLED AIR · INDIA</span>
        </div>
      </header>

      <main className="report-layout">
        <aside className="search-rail" aria-labelledby="place-search-title">
          <p className="overline">FIELD DESK / 01</p>
          <h1 id="place-search-title">Choose a place</h1>
          <p className="rail-intro">
            Build a local air report by searching a city, area, or Indian PIN code.
          </p>

          <form className="place-search" role="search" onSubmit={handleSearch}>
            <label htmlFor="place-query">Location</label>
            <div className="search-control">
              <input
                id="place-query"
                value={query}
                onChange={(event) => {
                  searchId.current += 1
                  setSearching(false)
                  setQuery(event.target.value)
                  setResults([])
                  setSearchMessage('')
                }}
                placeholder="e.g. Pune or 110001"
                autoComplete="off"
              />
              <button type="submit" disabled={searching} aria-label="Search locations">
                {searching ? '…' : '→'}
              </button>
            </div>
          </form>

          <button
            className="location-button"
            type="button"
            onClick={requestCurrentLocation}
            disabled={locating}
          >
            <span aria-hidden="true">◎</span>
            {locating ? 'Finding location…' : 'Use my location'}
          </button>

          {searchMessage && (
            <p className="search-message" role="status">{searchMessage}</p>
          )}

          {results.length > 0 && (
            <ul className="location-results" aria-label="Location search results">
              {results.map((result) => (
                <li key={result.id}>
                  <button
                    type="button"
                    onClick={() => selectLocation({
                      latitude: result.latitude,
                      longitude: result.longitude,
                      label: formatLocationResult(result),
                    })}
                  >
                    <span>{result.name}</span>
                    <small>{formatLocationResult(result)}</small>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {location && (
            <div className="selected-place">
              <p className="overline">CURRENT REPORT</p>
              <strong>{location.label}</strong>
              <small>{location.latitude.toFixed(3)}°, {location.longitude.toFixed(3)}°</small>
            </div>
          )}

          <p className="privacy-note">
            Location access is optional. Search and coordinates are sent to external data providers.
          </p>
        </aside>

        <section className="report-main" aria-labelledby="report-title">
          <div className="report-heading">
            <div>
              <p className="overline">AIR QUALITY OBSERVATORY <span>—</span> CPCB-STYLE INDEX</p>
              <h2 id="report-title">{location?.label || 'A report for your area'}</h2>
            </div>
            {location && (
              <button
                className="refresh-button"
                type="button"
                onClick={() => setRefreshKey((value) => value + 1)}
                disabled={loading}
              >
                {loading ? 'Updating…' : 'Refresh report'}
              </button>
            )}
          </div>

          {!location && (
            <div className="empty-report">
              <span className="empty-mark" aria-hidden="true">+</span>
              <h3>Start with a location</h3>
              <p>Your report will include an AQI estimate, local weather, a short forecast, and pollutant readings.</p>
            </div>
          )}

          {location && (
            <>
              <div className="feature-grid">
                <section className="aqi-card" aria-label="Current AQI estimate" aria-live="polite">
                  <div className="card-topline">
                    <p className="overline">CURRENT AIR QUALITY</p>
                    <span className={reading?.freshness === 'stale' ? 'freshness stale' : 'freshness'}>
                      {reading?.freshness === 'stale' ? 'DELAYED' : reading ? 'LATEST' : 'LIVE'}
                    </span>
                  </div>
                  {currentAqi !== undefined ? (
                    <>
                      <div className="aqi-reading">
                        <strong>{Math.round(currentAqi)}</strong>
                        <span>
                          <b style={{ color: category?.color }}>{category?.label}</b>
                          <small>CPCB-style AQI</small>
                        </span>
                      </div>
                      <p className="aqi-description">{category?.description}</p>
                      <div className="scale-track" aria-label="AQI category scale from 0 to 500">
                        <div className="scale-bands">
                          {CPCB_AQI_CATEGORIES.map((item) => (
                            <span
                              key={item.label}
                              style={{ backgroundColor: item.color }}
                              title={`${item.label}: ${item.range}`}
                            />
                          ))}
                        </div>
                        <span
                          className="scale-marker"
                          style={{ left: `${Math.min(100, Math.max(0, currentAqi / 5))}%` }}
                          aria-hidden="true"
                        />
                      </div>
                      <div className="scale-labels">
                        <span>0</span><span>250</span><span>500</span>
                      </div>
                      <p className="reading-time">
                        Updated {reading?.current.time.replace('T', ' ')} {reading?.timezone_abbreviation}
                      </p>
                    </>
                  ) : (
                    <div className="reading-placeholder">
                      <strong>{loading ? '—' : 'No reading'}</strong>
                      <p role={airError ? 'alert' : 'status'}>
                        {airError || (loading ? 'Collecting recent pollutant data…' : 'AQI data is not available.')}
                      </p>
                    </div>
                  )}
                </section>

                <section className="weather-card" aria-label="Current local weather">
                  <div className="card-topline">
                    <p className="overline">LOCAL CONDITIONS</p>
                    <span aria-hidden="true">°</span>
                  </div>
                  <p className="weather-temperature">
                    {formatMeasurement(weather?.temperature_c, '°', 0)}
                  </p>
                  <p className="weather-description">{describeWeather(weather?.weather_code)}</p>
                  <dl className="weather-facts">
                    <div><dt>Feels like</dt><dd>{formatMeasurement(weather?.apparent_temperature_c, '°', 0)}</dd></div>
                    <div><dt>Humidity</dt><dd>{formatMeasurement(weather?.relative_humidity_percent, '%')}</dd></div>
                    <div><dt>Wind</dt><dd>{formatMeasurement(weather?.wind_speed_kmh, ' km/h')}</dd></div>
                    <div><dt>UV index</dt><dd>{formatMeasurement(weather?.uv_index, '')}</dd></div>
                  </dl>
                  {weatherError && <p className="inline-error" role="status">{weatherError}</p>}
                  {!weather && !weatherError && <p className="inline-note">{loading ? 'Weather is loading…' : 'Weather unavailable.'}</p>}
                </section>
              </div>

              <section className="forecast-section" aria-labelledby="forecast-title">
                <div className="section-heading">
                  <div>
                    <p className="overline">NEXT 24 HOURS</p>
                    <h3 id="forecast-title">Estimated AQI timeline</h3>
                  </div>
                  <span className="chart-unit">AQI · local time</span>
                </div>
                {forecast.length > 0 ? (
                  <div className="forecast-chart" role="img" aria-label="Hourly estimated AQI forecast">
                    {forecast.map((point, index) => {
                      const pointCategory = point.value === null
                        ? null
                        : getCPCB_AQI_Details(point.value)
                      return (
                        <div
                          className="forecast-column"
                          key={point.time}
                          title={`${point.time.slice(11, 16)}: ${point.value === null ? 'unavailable' : `AQI ${Math.round(point.value)}`}`}
                        >
                          <span className="forecast-value">
                            {point.value === null ? '—' : Math.round(point.value)}
                          </span>
                          <span
                            className={point.value === null ? 'forecast-bar unavailable' : 'forecast-bar'}
                            style={{
                              height: point.value === null
                                ? '4%'
                                : `${Math.max(5, point.value / forecastMaximum * 100)}%`,
                              backgroundColor: pointCategory?.color || undefined,
                            }}
                          />
                          <small>{index % 4 === 0 ? point.time.slice(11, 16) : ''}</small>
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <p className="empty-chart" role="status">
                    {loading ? 'Forecast is loading…' : 'Hourly forecast is unavailable.'}
                  </p>
                )}
                {dailyForecast.length > 0 && (
                  <div className="weekly-forecast" aria-label="Seven-day daily AQI forecast">
                    {dailyForecast.map((point) => {
                      const details = point.value === null
                        ? null
                        : getCPCB_AQI_Details(point.value)
                      return (
                        <div className="weekly-forecast-day" key={point.time}>
                          <span>{formatForecastDay(point.time)}</span>
                          <strong style={{ color: details?.color || undefined }}>
                            {point.value === null ? '—' : Math.round(point.value)}
                          </strong>
                          <small>{details?.label || 'Unavailable'}</small>
                        </div>
                      )
                    })}
                  </div>
                )}
                <p className="chart-note">
                  Hourly and daily peak values are modelled estimates. Missing values remain unavailable.
                </p>
              </section>

              <section className="pollutant-section" aria-labelledby="pollutant-title">
                <div className="section-heading">
                  <div>
                    <p className="overline">POLLUTANT PROFILE</p>
                    <h3 id="pollutant-title">What’s in the air</h3>
                  </div>
                  <span className="chart-unit">CURRENT CONCENTRATION</span>
                </div>
                <div className="pollutant-list">
                  {pollutantMetadata.map((pollutant, index) => {
                    const value = reading?.pollutants[pollutant.key]
                    const subIndex = typeof value === 'number'
                      ? getCPCB_PollutantCategory(pollutant.key, value)
                      : null
                    return (
                      <div className="pollutant-row" key={pollutant.key}>
                        <span className="pollutant-number">{String(index + 1).padStart(2, '0')}</span>
                        <span className="pollutant-name">
                          <strong>{pollutant.key}</strong>
                          <small>{pollutant.label}</small>
                        </span>
                        <span className="pollutant-reading">
                          {formatMeasurement(value, pollutant.unit, pollutant.digits)}
                        </span>
                        <span className="pollutant-indicator" style={{ backgroundColor: subIndex?.color || '#c9c5ba' }} />
                      </div>
                    )
                  })}
                </div>
              </section>
            </>
          )}

          <footer className="report-footer">
            <p>
              AQI and pollutant values are modelled estimates from Open-Meteo, not official monitoring-station readings.
            </p>
            <a href="https://open-meteo.com/en/docs/air-quality-api" target="_blank" rel="noreferrer">
              Data source ↗
            </a>
          </footer>
        </section>
      </main>
    </div>
  )
}

export default App
