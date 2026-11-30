export const MARKET_TAX = { rate: 5, discountRate: 3, rounding: 'floor' as 'ceil' | 'floor' }

/** Tax on a fill. ceil never leaves the seller less than 1 credit; floor never exceeds the rate. */
export function fillTax(gross: number, discount: boolean, rounding = MARKET_TAX.rounding) {
  const scaled = gross * (discount ? MARKET_TAX.discountRate : MARKET_TAX.rate) / 100
  return rounding === 'floor' ? Math.floor(scaled) : Math.min(gross - 1, Math.ceil(scaled))
}
