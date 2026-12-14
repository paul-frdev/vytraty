export interface Category {
  id: string
  name: string
  icon: string | null
  color: string | null
  sort_order: number
  archived: boolean
}

export interface Expense {
  id: string
  amount_kop: number
  category_id: string | null
  spent_on: string // YYYY-MM-DD; start of the period when period_end is set
  period_end?: string | null // YYYY-MM-DD, inclusive; null = a single-day expense
  comment: string | null
  created_at: string
  pending?: true // added offline, not yet on the server
}

export type ExpenseInput = Pick<Expense, 'amount_kop' | 'category_id' | 'spent_on' | 'period_end' | 'comment'>

export interface Budget {
  id: string
  category_id: string | null // null = overall monthly limit
  monthly_limit_kop: number
  warn_at_percent: number
}
