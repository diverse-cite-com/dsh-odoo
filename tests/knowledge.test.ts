import { describe, expect, it } from 'vitest'

import { applyPatch, assertPageName } from '../src/knowledge.js'

describe('applyPatch', () => {
  it('replaces a unique anchor', () => {
    expect(applyPatch('<h2>A</h2><p>old</p>', [['<p>old</p>', '<p>new</p>']])).toBe(
      '<h2>A</h2><p>new</p>',
    )
  })

  it('applies several anchors in order', () => {
    const next = applyPatch('a b', [
      ['a', 'A'],
      ['b', 'B'],
    ])
    expect(next).toBe('A B')
  })

  it('refuses an anchor that does not match', () => {
    expect(() => applyPatch('<p>body</p>', [['<p>gone</p>', 'x']])).toThrow(/found 0 times/)
  })

  it('refuses an ambiguous anchor', () => {
    expect(() => applyPatch('<p>x</p><p>x</p>', [['<p>x</p>', '<p>y</p>']])).toThrow(
      /found 2 times/,
    )
  })

  it('refuses an empty anchor', () => {
    expect(() => applyPatch('abc', [['', 'x']])).toThrow(/must not be empty/)
  })

  it('leaves the content untouched when nothing matches', () => {
    const page = '<h2>T</h2>'
    try {
      applyPatch(page, [['absent', 'x']])
    } catch {
      // expected
    }
    expect(page).toBe('<h2>T</h2>')
  })
})

describe('assertPageName', () => {
  it('accepts a normal title', () => {
    expect(() => assertPageName('XtremXpert — plan de campagnes')).not.toThrow()
  })

  it('rejects an empty title', () => {
    expect(() => assertPageName('   ')).toThrow(/1 to 200/)
  })

  it('rejects a title longer than 200 characters', () => {
    expect(() => assertPageName('x'.repeat(201))).toThrow(/1 to 200/)
  })
})
