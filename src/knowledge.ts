import { OdooApiError } from './errors.js'

/** One literal replacement applied to a knowledge page body. */
export type Patch = readonly [oldText: string, newText: string]

/**
 * Applies exact-anchor replacements to a knowledge page.
 *
 * Every anchor must match exactly once: a silent no-op on a 60 KB page is worse
 * than a hard failure. This mirrors the rule of `kb.py`, the workspace script
 * that patched these pages before the plugin existed.
 */
export function applyPatch(content: string, patches: readonly Patch[]): string {
  let next = content
  for (const [oldText, newText] of patches) {
    if (oldText.length === 0) {
      throw new OdooApiError('A patch anchor must not be empty.', { code: 'PATCH_ANCHOR' })
    }
    const count = next.split(oldText).length - 1
    if (count !== 1) {
      throw new OdooApiError(
        `Anchor found ${count} times, expected exactly 1: ${oldText.slice(0, 80)}`,
        { code: 'PATCH_ANCHOR', detail: `matches=${count}` },
      )
    }
    next = next.replace(oldText, newText)
  }
  return next
}

/** Rejects an empty or over-long page name before it reaches Odoo. */
export function assertPageName(name: string): void {
  const trimmed = name.trim()
  if (trimmed.length === 0 || trimmed.length > 200) {
    throw new OdooApiError('A page name must be 1 to 200 characters.', { code: 'INVALID_INPUT' })
  }
}
