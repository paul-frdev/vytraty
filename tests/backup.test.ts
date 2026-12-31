import { beforeEach, describe, expect, it, vi } from 'vitest'

const fake = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import('./fakeSupabase').createFakeSupabase> }))
vi.mock('../src/lib/supabase', async () => {
  const { createFakeSupabase } = await import('./fakeSupabase')
  fake.db = createFakeSupabase()
  return { supabase: fake.db.client, isConfigured: true }
})

const { backupToCsv, fetchBackup, importRows, parseBackupJson, rowsFromBackup, rowsFromCsv } = await import('../src/lib/backup')
const { parseCsv, toCsv } = await import('../src/lib/csv')
type BackupFile = import('../src/lib/backup').BackupFile

const cat = (id: string, name: string, sort_order: number) => ({ id, name, icon: null, color: '#0f766e', sort_order, archived: false })
const exp = (id: string, spent_on: string, amount_kop: number, category_id: string | null, comment: string | null, period_end: string | null = null) =>
  ({ id, spent_on, amount_kop, category_id, comment, period_end, created_at: `${spent_on}T10:00:00Z` })

function sample(): BackupFile {
  return {
    app: 'vytraty', version: 1, exported_at: '2026-12-17T12:00:00Z',
    categories: [cat('c-food', 'Їжа', 1), cat('c-home', 'Житло', 2)],
    expenses: [
      exp('e1', '2026-12-01', 125050, 'c-food', 'Сільпо; «акція», "знижка"'),
      { ...exp('e2', '2026-12-05', 1500000, 'c-home', 'Оренда\nгрудень', '2026-12-31'), recurring_id: 'r1' },
      exp('e3', '2026-12-31', 99, null, null),
    ],
    budgets: [{ id: 'b1', category_id: null, monthly_limit_kop: 3000000, warn_at_percent: 80 }, { id: 'b2', category_id: 'c-food', monthly_limit_kop: 800000, warn_at_percent: 90, period: 'week' }],
    recurring: [{ id: 'r1', title: 'Оренда', amount_kop: 1500000, category_id: 'c-home', frequency: 'monthly', start_date: '2026-11-05', occurrences: 2, next_due: '2027-01-05', remind_days_before: 2, active: true }],
    planned: [{ id: 'p1', title: 'Подарунки', amount_kop: 200000, category_id: 'c-home', due_date: '2027-01-31' }],
    income: [{ id: 'i1', source: 'Зарплата', amount_kop: 2400000, comment: null, received_on: '2026-12-05', regular_id: 'g1' }, { id: 'i2', source: 'Переказ', amount_kop: 50000, comment: 'Борг', received_on: '2026-12-07' }, { id: 'i3', source: 'Переказ', amount_kop: 50000, comment: 'Борг', received_on: '2026-12-07' }],
    regular_income: [{ id: 'g1', source: 'Зарплата', amount_kop: 2400000, comment: null, start_date: '2026-12-05', occurrences: 1, next_due: '2027-01-05' }],
  }
}

/** Rows as CSV can hold them: only JSON keeps which regular payment recorded an expense. */
const csvRows = (b: BackupFile) => rowsFromBackup(b).map(({ recurring_id: _, ...row }) => row)

beforeEach(() => { fake.db.reset() })

describe('CSV: формат', () => {
  it('лапки, крапка з комою, переноси рядків, BOM для Excel', () => {
    const rows = [['a', 'b;c', 'd "e"', 'f\ng'], [1, 2.5, '', ',']]
    const text = toCsv(rows)
    expect(text.startsWith('\ufeff')).toBe(true)
    expect(parseCsv(text)).toEqual(rows.map((r) => r.map(String)))
  })
  it('текст, схожий на формулу, Excel не виконає, а імпорт повертає його без змін', () => {
    const texts = ['=1+1', '+380', '-', '@a', "'=x", "''=x", "'звичайний", 'a=b', '=HYPERLINK("x";"y")']
    const cells = toCsv([texts])
    expect(cells).not.toMatch(/(^\ufeff?|;)"?[=+\-@]/)
    expect(cells).toContain("'=1+1;'+380;'-;'@a;''=x;'''=x;'звичайний;a=b")
    expect(parseCsv(cells)).toEqual([texts])
  })

  it('сам визначає роздільник «,» і пропускає порожні рядки', () => {
    expect(parseCsv('a,b\r\n\r\n1,"2,5"\n')).toEqual([['a', 'b'], ['1', '2,5']])
  })
})

describe('CSV: експорт і імпорт назад без втрат', () => {
  it('усі поля витрати повертаються такими ж', () => {
    const b = sample()
    const csv = backupToCsv(b)
    expect(csv.split('\r\n')[0]).toBe('\ufeffДата;Сума;Категорія;Коментар;Період до;Поділ')
    const { rows, errors } = rowsFromCsv(csv)
    expect(errors).toEqual([])
    expect(rows).toEqual(csvRows(b))
    expect(rows[0]).toEqual({ spent_on: '2026-12-01', period_end: null, amount_kop: 125050, category: 'Їжа', comment: 'Сільпо; «акція», "знижка"' })
    expect(rows[1].period_end).toBe('2026-12-31')
    expect(rows[2]).toMatchObject({ amount_kop: 99, category: 'Інше', comment: null })
  })

  it('файл з Excel або банку: англійські заголовки, інший порядок, дд.мм.рррр', () => {
    const { rows, errors } = rowsFromCsv('Comment,Amount,Date,Category\nКава,"45,00",03.12.2026,Їжа\n,1200,2026-12-04,\n')
    expect(errors).toEqual([])
    expect(rows).toEqual([
      { spent_on: '2026-12-03', period_end: null, amount_kop: 4500, category: 'Їжа', comment: 'Кава' },
      { spent_on: '2026-12-04', period_end: null, amount_kop: 120000, category: 'Інше', comment: null },
    ])
  })

  it('без заголовка: порядок Дата;Сума;Категорія;Коментар', () => {
    expect(rowsFromCsv('2026-12-01;10;Їжа;хліб').rows).toEqual([{ spent_on: '2026-12-01', period_end: null, amount_kop: 1000, category: 'Їжа', comment: 'хліб' }])
  })

  it('погані рядки пропускає з поясненням і номером рядка', () => {
    const { rows, errors } = rowsFromCsv('Дата;Сума;Період до\nвчора;10;\n2026-12-01;-5;\n2026-12-10;5;2026-12-01\n2026-12-11;5;\n')
    expect(rows).toHaveLength(1)
    expect(errors).toEqual([
      'Рядок 2: незрозуміла дата «вчора»',
      'Рядок 3: незрозуміла сума «-5»',
      'Рядок 4: кінець періоду раніше за початок',
    ])
    expect(rowsFromCsv('').errors).toEqual(['Файл порожній.'])
  })
})

describe('JSON: резервна копія', () => {
  it('приймає лише файл «Витрат»', () => {
    expect(parseBackupJson(JSON.stringify(sample())).expenses).toHaveLength(3)
    expect(() => parseBackupJson('{"app":"other","expenses":[],"categories":[]}')).toThrow('Це не файл резервної копії')
    expect(() => parseBackupJson('not json')).toThrow()
  })

  it('експорт → імпорт у порожній акаунт відновлює витрати, категорії, бюджети й регулярні платежі', async () => {
    const file = parseBackupJson(JSON.stringify(sample()))
    const res = await importRows(rowsFromBackup(file), file)
    expect(res).toEqual({ added: 3, skipped: 0, newCategories: 3, recurring: 1, planned: 1, income: 4, errors: [] })

    const back = await fetchBackup()
    const names = new Map(back.categories.map((c) => [c.id, c.name]))
    expect(back.categories.map((c) => c.name).sort()).toEqual(['Житло', 'Інше', 'Їжа'].sort())
    expect(back.expenses.map((e) => [e.spent_on, e.amount_kop, names.get(e.category_id!), e.comment, e.period_end])).toEqual([
      ['2026-12-01', 125050, 'Їжа', 'Сільпо; «акція», "знижка"', null],
      ['2026-12-05', 1500000, 'Житло', 'Оренда\nгрудень', '2026-12-31'],
      ['2026-12-31', 99, 'Інше', null, null],
    ])
    expect(back.budgets.map((b) => [b.category_id && names.get(b.category_id), b.monthly_limit_kop, b.warn_at_percent, b.period])).toEqual([[null, 3000000, 80, undefined], ['Їжа', 800000, 90, 'week']])
    expect(back.recurring).toHaveLength(1)
    expect(back.recurring![0]).toMatchObject({ title: 'Оренда', occurrences: 2, next_due: '2027-01-05' })
    expect(names.get(back.recurring![0].category_id!)).toBe('Житло')
    expect(back.expenses.map((e) => e.recurring_id)).toEqual([undefined, back.recurring![0].id, undefined])
    expect(back.planned).toEqual([expect.objectContaining({ title: 'Подарунки', amount_kop: 200000, due_date: '2027-01-31', category_id: back.recurring![0].category_id })])
    expect(back.income!.map((i) => [i.received_on, i.source, i.amount_kop, i.comment])).toEqual([['2026-12-05', 'Зарплата', 2400000, null], ['2026-12-07', 'Переказ', 50000, 'Борг'], ['2026-12-07', 'Переказ', 50000, 'Борг']])
    expect(back.income!.map((i) => i.regular_id ?? null)).toEqual([back.regular_income![0].id, null, null])
    expect(back.regular_income).toMatchObject([{ source: 'Зарплата', occurrences: 1, next_due: '2027-01-05' }])
  })

  it('повторний імпорт того ж файлу нічого не дублює', async () => {
    const file = sample()
    await importRows(rowsFromBackup(file), file)
    const again = await importRows(rowsFromBackup(file), file)
    expect(again).toEqual({ added: 0, skipped: 3, newCategories: 0, recurring: 0, planned: 0, income: 0, errors: [] })
    expect(fake.db.tables.expenses).toHaveLength(3)
    expect(fake.db.tables.budgets).toHaveLength(2)
    expect(fake.db.tables.recurring_payments).toHaveLength(1)
  })

  it('списання, виправлене після копії, не заважає імпорту: друге на ту саму дату лишається без зв\'язку', async () => {
    const file = sample()
    await importRows(rowsFromBackup(file), file)
    fake.db.tables.expenses.find((e) => e.recurring_id)!.amount_kop = 1600000
    expect(await importRows(rowsFromBackup(file), file)).toMatchObject({ added: 1, recurring: 0 })
    expect(fake.db.tables.expenses.filter((e) => e.spent_on === '2026-12-05').map((e) => [e.amount_kop, !!e.recurring_id])).toEqual([[1600000, true], [1500000, false]])
  })

  it('надходження, виправлене після копії, не заважає імпорту: друге на ту саму дату лишається без зв\'язку', async () => {
    const file = sample()
    await importRows(rowsFromBackup(file), file)
    Object.assign(fake.db.tables.income[0], { amount_kop: 2500000 })
    expect((await importRows(rowsFromBackup(file), file)).income).toBe(1)
    const salary = fake.db.tables.income.filter((i) => i.source === 'Зарплата')
    expect(salary.map((i) => [i.amount_kop, !!i.regular_id])).toEqual([[2500000, true], [2400000, false]])
  })

  it('копія без regular_id теж відновлюється', async () => {
    const file = sample()
    delete file.income![0].regular_id
    expect((await importRows(rowsFromBackup(file), file)).income).toBe(4)
    expect(fake.db.tables.income.every((i) => i.regular_id === null)).toBe(true)
  })

  it('дві однакові покупки за день відновлюються обидві, а повторний імпорт не додає третю', async () => {
    const file = sample()
    file.expenses = [exp('m1', '2026-12-02', 800, 'c-food', 'Метро'), exp('m2', '2026-12-02', 800, 'c-food', 'Метро')]
    expect((await importRows(rowsFromBackup(file), file)).added).toBe(2)
    expect(await importRows(rowsFromBackup(file), file)).toMatchObject({ added: 0, skipped: 2 })
    fake.db.tables.expenses.pop()
    expect(await importRows(rowsFromBackup(file), file)).toMatchObject({ added: 1, skipped: 1 })
  })

  it('категорія без витрат відновлюється разом зі своїм лімітом, архівна залишається в архіві', async () => {
    const file = sample()
    file.categories.push(cat('c-gift', 'Подарунки', 3), { ...cat('c-old', 'Старе', 4), archived: true })
    file.budgets.push({ id: 'b3', category_id: 'c-gift', monthly_limit_kop: 50000, warn_at_percent: 80 })
    await importRows(rowsFromBackup(file), file)
    const back = await fetchBackup()
    const gift = back.categories.find((c) => c.name === 'Подарунки')!
    expect(back.budgets.find((b) => b.category_id === gift.id)?.monthly_limit_kop).toBe(50000)
    expect(back.categories.filter((c) => c.archived).map((c) => c.name)).toEqual(['Старе'])
  })

  it('старі копії без регулярних платежів теж імпортуються', async () => {
    const { recurring: _, ...old } = sample()
    expect((await importRows(rowsFromBackup(old), old)).recurring).toBe(0)
  })

  it('категорії зіставляються без урахування регістру', async () => {
    fake.db.tables.categories = [cat('mine', 'їжа', 1)]
    const res = await importRows(rowsFromCsv('Дата;Сума;Категорія\n2026-12-01;10;ЇЖА').rows)
    expect(res.newCategories).toBe(0)
    expect(fake.db.tables.expenses[0].category_id).toBe('mine')
  })
})

describe('поділ чека', () => {
  const split = () => {
    const file = sample()
    file.categories.push(cat('c-chem', 'Хімія | 5,00 засоби', 3), cat('c-pets', 'Тварини', 4))
    file.expenses[0] = { ...file.expenses[0], splits: [{ category_id: 'c-chem', amount_kop: 18000 }, { category_id: 'c-pets', amount_kop: 5050 }] }
    return file
  }
  const restored = async () => {
    const back = await fetchBackup()
    const names = new Map(back.categories.map((c) => [c.id, c.name]))
    return back.expenses.filter((e) => 'splits' in e).map((e) => [e.amount_kop, names.get(e.category_id!), e.splits!.map((p) => [names.get(p.category_id), p.amount_kop])])
  }

  it('JSON: частини відновлюються у своїх категоріях, без дублів при повторі', async () => {
    const file = split()
    await importRows(rowsFromBackup(file), file)
    expect(await restored()).toEqual([[125050, 'Їжа', [['Хімія | 5,00 засоби', 18000], ['Тварини', 5050]]]])
    expect(await importRows(rowsFromBackup(file), file)).toMatchObject({ added: 0, skipped: 3 })
  })

  it('CSV: один рядок на чек, назад без втрат', async () => {
    const file = split()
    file.categories[2].name = 'Побутова хімія'
    const csv = backupToCsv(file)
    expect(csv).toContain(';"180,00 Побутова хімія | 50,50 Тварини"')
    const { rows, errors } = rowsFromCsv(csv)
    expect(errors).toEqual([])
    expect(rows).toEqual(csvRows(file))
    await importRows(rows) // creates the parts' categories too
    expect(await restored()).toEqual([[125050, 'Їжа', [['Побутова хімія', 18000], ['Тварини', 5050]]]])
  })

  it('CSV: незрозумілий або завеликий поділ → пояснення', () => {
    const { rows, errors } = rowsFromCsv('Дата;Сума;Категорія;Поділ\n2026-12-01;100;Їжа;абв\n2026-12-01;100;Їжа;"100,00 Хімія"\n')
    expect(rows).toEqual([])
    expect(errors).toEqual(['Рядок 2: незрозумілий поділ «абв»', 'Рядок 3: незрозумілий поділ «100,00 Хімія»'])
  })
})

describe('іконка витрати', () => {
  it('JSON-копія зберігає й відновлює іконку; без іконки поле не надсилається', async () => {
    const file = sample()
    file.expenses[0] = { ...file.expenses[0], icon: '☕' }
    await importRows(rowsFromBackup(file), file)
    const inserted = fake.db.calls.filter((c) => c.table === 'expenses' && c.op === 'insert').flatMap((c) => c.payload as Record<string, unknown>[])
    expect(inserted.filter((r) => 'icon' in r).map((r) => r.icon)).toEqual(['☕'])
    const back = await fetchBackup()
    expect(back.expenses.filter((e) => e.icon).map((e) => e.icon)).toEqual(['☕'])
    expect(back.expenses.filter((e) => !e.icon).every((e) => !('icon' in e))).toBe(true)
  })
})

describe('копія не губить дані мовчки', () => {
  // Requests start in this order: categories, expenses, budgets, recurring_payments, planned_expenses, income, regular_income.
  it.each([['регулярні платежі', 3], ['плани', 4], ['надходження', 5]])('збій під час читання (%s) зупиняє копію', async (_, before) => {
    for (let i = 0; i < before; i++) fake.db.passNext()
    fake.db.failNext({ message: 'permission denied', code: '42501' })
    await expect(fetchBackup()).rejects.toThrow('permission denied')
  })

  it('таблиць ще немає (міграції не виконано): копія робиться без них', async () => {
    for (let i = 0; i < 3; i++) fake.db.passNext()
    for (let i = 0; i < 4; i++) fake.db.failNext({ message: 'no table', code: 'PGRST205' })
    await expect(fetchBackup()).resolves.toMatchObject({ recurring: [], planned: [], income: [], regular_income: [] })
  })
})
