import { describe, expect, it } from 'vitest'
import { QUALITIES } from '../../chess/quality'
import { QUALITY_VARIATIONS, qualityVariation } from './qualityVariations'

describe('coach sentence library', () => {
  it('provides ten distinct templates for every move label', () => {
    for (const quality of QUALITIES) {
      expect(QUALITY_VARIATIONS[quality]).toHaveLength(10)
      expect(new Set(QUALITY_VARIATIONS[quality]).size).toBe(10)
    }
  })

  it('chooses a stable move-specific sentence and inserts SAN safely', () => {
    expect(qualityVariation('blunder', 1, 'Qh5')).toContain('Qh5')
    expect(qualityVariation('blunder', 11, 'Qh5')).toBe(qualityVariation('blunder', 1, 'Qh5'))
  })
})
