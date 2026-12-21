
import { describe, expect, it } from 'vitest'

import {
  navigationItems,
  getNavigationItem,
  getPageTitle,
} from './navigation'

describe('Navigation configuration', () => {
  it('defines five workspace destinations', () => {
    expect(navigationItems).toHaveLength(5)
  })

  it('defines unique navigation paths', () => {
    const paths = navigationItems.map((item) => item.path)

    expect(new Set(paths).size).toBe(paths.length)
  })

  it('defines unique navigation labels', () => {
    const labels = navigationItems.map((item) => item.label)

    expect(new Set(labels).size).toBe(labels.length)
  })

  it('provides an icon for every destination', () => {
    navigationItems.forEach((item) => {
      expect(item.icon).toBeDefined()
    })
  })

  it('uses exact matching for the overview route', () => {
    expect(navigationItems[0].end).toBe(true)
  })

  it.each([
    ['/', 'Overview'],
    ['/datasets', 'Datasets'],
    ['/experiments', 'Experiments'],
    ['/models', 'Model Registry'],
    ['/predictions', 'Predictions'],
  ])('resolves %s to %s', (path, label) => {
    expect(getNavigationItem(path)?.label).toBe(label)
    expect(getPageTitle(path)).toBe(label)
  })

  it.each([
    ['/datasets/123', 'Datasets'],
    ['/experiments/123/runs', 'Experiments'],
    ['/models/123', 'Model Registry'],
    ['/predictions/batch', 'Predictions'],
  ])('resolves nested navigation path %s', (path, label) => {
    expect(getPageTitle(path)).toBe(label)
  })

  it.each([
    '/unknown',
    '/datasets-other',
    '/experiments-old',
    '/models123',
    '/predictions-other',
    '/overview',
  ])('rejects unknown navigation path %s', (path) => {
    expect(getNavigationItem(path)).toBeUndefined()
    expect(getPageTitle(path)).toBe('Page not found')
  })
})
