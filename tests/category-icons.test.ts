import { afterEach, describe, expect, it, vi } from 'vitest'
import { ICON_GROUPS, firstSymbol } from '../src/lib/categoryIcons'
import { confirmDialog, setConfirmHandler } from '../src/lib/confirm'

describe('firstSymbol', () => {
  it('keeps a whole emoji, including ones built from several code points', () => {
    expect(firstSymbol('☕')).toBe('☕')
    expect(firstSymbol(' 👨‍👩‍👧 extra')).toBe('👨‍👩‍👧')
    expect(firstSymbol('🛋️')).toBe('🛋️')
  })
  it('takes a letter too, and returns null for blank input', () => {
    expect(firstSymbol('Кава')).toBe('К')
    expect(firstSymbol('   ')).toBeNull()
  })
  it('offers no duplicate icons', () => {
    const all = ICON_GROUPS.flatMap((g) => g.icons)
    expect(new Set(all).size).toBe(all.length)
  })
})

describe('confirmDialog', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('goes through the in-app host when one is mounted', async () => {
    const off = setConfirmHandler((r) => r.resolve(r.title === 'Видалити?'))
    await expect(confirmDialog({ title: 'Видалити?' })).resolves.toBe(true)
    await expect(confirmDialog({ title: 'Інше' })).resolves.toBe(false)
    off()
  })

  it('falls back to the browser dialog without a host', async () => {
    const confirm = vi.fn(() => true)
    vi.stubGlobal('window', { confirm })
    await expect(confirmDialog({ title: 'Так?', text: 'Деталі' })).resolves.toBe(true)
    expect(confirm).toHaveBeenCalledWith('Так?\n\nДеталі')
  })
})

describe('withIcon', () => {
  const food = { id: 'f', name: 'Їжа', icon: '🍎', color: '#15803d', sort_order: 1, archived: false }
  it('іконка витрати перекриває іконку категорії, колір лишається', async () => {
    const { withIcon } = await import('../src/lib/categoryIcons')
    expect(withIcon(food, '☕')).toMatchObject({ icon: '☕', color: '#15803d', name: 'Їжа' })
    expect(withIcon(food, null)).toBe(food)
    expect(withIcon(undefined, '☕')?.icon).toBe('☕')
  })
})
