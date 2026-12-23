import healthAdvisoryMarkdown from '../../knowledge base/Airwise_Health_Advisory_Expert_System.md?raw'
import protectionMeasuresMarkdown from '../../knowledge base/Airwise_AQI_Protection_Measures.md?raw'

export type AQICategory = 'Good' | 'Satisfactory' | 'Moderate' | 'Poor' | 'Very Poor' | 'Severe'
export type RiskLevel = 'Low' | 'Moderate' | 'High'
export type HealthConditionId = 'asthma' | 'heart' | 'allergies' | 'sinus' | 'cold-flu' | 'copd'
export type ProtectionMeasureId = 'air_purifier' | 'car_filter' | 'n95_mask' | 'stay_indoors'

export interface HealthConditionDefinition {
  id: HealthConditionId
  name: string
}

export interface HealthRiskDetails {
  meaning: string
  symptoms: string[]
  dos: string[]
  donts: string[]
}

export interface HealthAdvisory {
  condition: HealthConditionDefinition
  risk: RiskLevel
  details: HealthRiskDetails
  emergency: string
}

export interface ProtectionMeasure {
  id: ProtectionMeasureId
  name: string
  label: string
  explanation: string
}

interface ParsedHealthProfile {
  condition: HealthConditionDefinition
  risks: Record<RiskLevel, HealthRiskDetails>
  emergency: string
}

const conditionDefinitions: HealthConditionDefinition[] = [
  { id: 'asthma', name: 'Asthma' },
  { id: 'heart', name: 'Heart Issues' },
  { id: 'allergies', name: 'Allergies' },
  { id: 'sinus', name: 'Sinus' },
  { id: 'cold-flu', name: 'Cold/Flu' },
  { id: 'copd', name: 'Chronic (COPD)' },
]

const conditionHeadingById: Record<HealthConditionId, string> = {
  asthma: '# 2. Asthma',
  heart: '# 3. Heart Issues',
  allergies: '# 4. Allergies',
  sinus: '# 5. Sinus Problems',
  'cold-flu': '# 6. Cold or Flu',
  copd: '# 7. Chronic Respiratory Diseases',
}

function extractHeadingSection(markdown: string, heading: string, nextHeadingPattern: RegExp): string {
  const start = markdown.indexOf(heading)
  if (start < 0) {
    throw new Error(`Knowledge-base section not found: ${heading}`)
  }

  const contentStart = start + heading.length
  const remaining = markdown.slice(contentStart)
  const next = remaining.match(nextHeadingPattern)
  return remaining.slice(0, next?.index ?? remaining.length)
}

function normalizeText(value: string): string {
  return value.replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim()
}

function extractList(section: string, heading: string): string[] {
  const headingIndex = section.indexOf(`### ${heading}`)
  if (headingIndex < 0) return []

  const rest = section.slice(headingIndex + heading.length + 4)
  const nextHeading = rest.match(/\n### /)
  const block = rest.slice(0, nextHeading?.index ?? rest.length)
  const items: string[] = []
  let current = ''

  for (const line of block.split(/\r?\n/).map((item) => item.trim())) {
    if (line.startsWith('- ')) {
      if (current) items.push(normalizeText(current))
      current = line.slice(2)
    } else if (line && current) {
      current += ` ${line}`
    }
  }
  if (current) items.push(normalizeText(current))
  return items
}

function extractMeaning(section: string): string {
  const match = section.match(/\*\*Meaning:\*\*([\s\S]*?)(?=\n\n###|\n\n##|$)/)
  return match ? normalizeText(match[1]) : ''
}

function parseRiskSection(section: string): HealthRiskDetails {
  return {
    meaning: extractMeaning(section),
    symptoms: extractList(section, 'Possible symptoms to monitor'),
    dos: extractList(section, "Do's"),
    donts: extractList(section, "Don'ts"),
  }
}

function parseHealthProfile(
  condition: HealthConditionDefinition,
  emergency: string,
): ParsedHealthProfile {
  const section = extractHeadingSection(
    healthAdvisoryMarkdown,
    conditionHeadingById[condition.id],
    /\n# \d+\./,
  )
  const riskMatches = [...section.matchAll(/^## [A-C]\. (Low|Moderate|High) risk\s*$/gm)]
  const risks = {} as Record<RiskLevel, HealthRiskDetails>

  for (const [index, match] of riskMatches.entries()) {
    const start = match.index ?? 0
    const nextStart = riskMatches[index + 1]?.index ?? section.length
    const level = match[1] as RiskLevel
    risks[level] = parseRiskSection(section.slice(start, nextStart))
  }

  if (!risks.Low || !risks.Moderate || !risks.High) {
    throw new Error(`Incomplete health advisory risk data for ${condition.name}`)
  }

  return { condition, risks, emergency }
}

function parseEmergencyWarnings(): Record<HealthConditionId, string> {
  const section = extractHeadingSection(
    healthAdvisoryMarkdown,
    '# 8. Common Emergency Warning System',
    /\n# \d+\./,
  )
  const warnings = {} as Record<HealthConditionId, string>
  const conditionNames: Record<string, HealthConditionId> = {
    Asthma: 'asthma',
    'Heart issues': 'heart',
    Allergies: 'allergies',
    Sinus: 'sinus',
    'Cold/flu': 'cold-flu',
    COPD: 'copd',
  }

  for (const line of section.split(/\r?\n/)) {
    const match = line.trim().match(/^(.+?)\s{2,}(.+)$/)
    if (!match) continue
    const conditionId = conditionNames[match[1]]
    if (conditionId) warnings[conditionId] = normalizeText(match[2])
  }

  if (Object.keys(warnings).length !== conditionDefinitions.length) {
    throw new Error('Incomplete emergency warning data in the health advisory knowledge base')
  }

  return warnings
}

function parseTableRows(markdown: string): string[][] {
  return markdown
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith('|') && line.endsWith('|'))
    .map((line) => line.slice(1, -1).split('|').map((cell) => normalizeText(cell)))
    .filter((cells) => !cells.every((cell) => /^[-: ]+$/.test(cell)))
}

function parseProtectionMeasures(): Record<AQICategory, ProtectionMeasure[]> {
  const labelsSection = extractHeadingSection(
    protectionMeasuresMarkdown,
    '## 3. One-word labels below the four icons',
    /\n## 4\./,
  )
  const labelRows = parseTableRows(labelsSection)
  const labelsByCategory = new Map<AQICategory, string[]>()

  for (const row of labelRows.slice(1)) {
    const category = row[0].split('(')[0].trim() as AQICategory
    if (category) labelsByCategory.set(category, row.slice(1))
  }

  const measureDefinitions: {
    id: ProtectionMeasureId
    name: string
    heading: string
    nextHeading: string
  }[] = [
    { id: 'air_purifier', name: 'Air Purifier', heading: '### 4.1 Air Purifier', nextHeading: '### 4.2 Car Filter' },
    { id: 'car_filter', name: 'Car Filter', heading: '### 4.2 Car Filter', nextHeading: '### 4.3 N95 Mask' },
    { id: 'n95_mask', name: 'N95 Mask', heading: '### 4.3 N95 Mask', nextHeading: '### 4.4 Stay Indoors' },
    { id: 'stay_indoors', name: 'Stay Indoors', heading: '### 4.4 Stay Indoors', nextHeading: '## 5.' },
  ]

  const explanationByMeasure = new Map<ProtectionMeasureId, Map<AQICategory, string>>()
  for (const definition of measureDefinitions) {
    const section = extractHeadingSection(
      protectionMeasuresMarkdown,
      definition.heading,
      new RegExp(`\\n${definition.nextHeading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`),
    )
    const explanationRows = parseTableRows(section)
    const explanations = new Map<AQICategory, string>()
    for (const row of explanationRows.slice(1)) {
      explanations.set(row[0] as AQICategory, row[1])
    }
    explanationByMeasure.set(definition.id, explanations)
  }

  const result = {} as Record<AQICategory, ProtectionMeasure[]>
  const categories: AQICategory[] = ['Good', 'Satisfactory', 'Moderate', 'Poor', 'Very Poor', 'Severe']
  for (const category of categories) {
    const labels = labelsByCategory.get(category)
    if (!labels) throw new Error(`Missing protection labels for ${category}`)

    result[category] = measureDefinitions.map((definition, index) => {
      const explanation = explanationByMeasure.get(definition.id)?.get(category)
      if (!explanation) throw new Error(`Missing ${definition.name} explanation for ${category}`)
      return {
        id: definition.id,
        name: definition.name,
        label: labels[index],
        explanation,
      }
    })
  }

  return result
}

const emergencyWarnings = parseEmergencyWarnings()
const healthProfiles = Object.fromEntries(
  conditionDefinitions.map((condition) => [
    condition.id,
    parseHealthProfile(condition, emergencyWarnings[condition.id]),
  ]),
) as Record<HealthConditionId, ParsedHealthProfile>

const protectionMeasures = parseProtectionMeasures()

export function getHealthConditions(): HealthConditionDefinition[] {
  return conditionDefinitions
}

export function getHealthAdvisory(
  conditionId: HealthConditionId,
  category: AQICategory,
): HealthAdvisory {
  const profile = healthProfiles[conditionId]
  const risk = getRiskLevel(category)
  return {
    condition: profile.condition,
    risk,
    details: profile.risks[risk],
    emergency: profile.emergency,
  }
}

export function getRiskLevel(category: AQICategory): RiskLevel {
  if (category === 'Good' || category === 'Satisfactory') return 'Low'
  if (category === 'Moderate') return 'Moderate'
  return 'High'
}

export function getProtectionMeasures(category: AQICategory): ProtectionMeasure[] {
  return protectionMeasures[category]
}
