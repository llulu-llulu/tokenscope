export type Settings = {
  budget: number
  reserve: number
  inputBudget: number
  price: number
}

export function makeSettings(budget: number, reserve: number, price: number): Settings {
  if (!Number.isInteger(budget) || budget < 1 || budget > 100_000_000)
    throw new RangeError('上下文预算应为 1 至 100,000,000 的整数')
  if (!Number.isInteger(reserve) || reserve < 0 || reserve > budget)
    throw new RangeError('预留数量不能超过上下文预算')
  if (!Number.isFinite(price) || price < 0 || price > 1_000_000) throw new RangeError('单价超出范围')
  return { budget, reserve, inputBudget: budget - reserve, price }
}

// Older releases stored only budget, price and theme. Never trust a persisted derived value.
export function readPreferences(raw: string | null) {
  if (raw) {
    try {
      const p = JSON.parse(raw)
      return { settings: makeSettings(p.budget, p.reserve ?? 0, p.price), dark: p.dark === true }
    } catch {
      /* Invalid preferences should not block startup. */
    }
  }
  return { settings: makeSettings(128000, 0, 2.5), dark: false }
}
