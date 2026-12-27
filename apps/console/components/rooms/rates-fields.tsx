import type { Rates } from '@easybook/contracts/schemas'
import { MoneyField, TextField } from '@/components/ui/form'
import { priceText } from '@/lib/money'
import { weekendName } from '@/lib/rates'
import { fill, text } from '@/lib/text'

/** The prices and guest limits of one room type. Read them with `readRates`. */
export function RatesFields({
  prefix = '',
  rates,
  open = false,
}: {
  prefix?: string
  rates?: Rates | null
  open?: boolean
}) {
  const number = (name: 'includedAdults' | 'maxAdults' | 'maxChildren' | 'minNights') => ({
    name: prefix + name,
    type: 'number',
    inputMode: 'numeric' as const,
    max: name === 'minNights' ? 90 : 50,
    min: name === 'maxChildren' ? 0 : 1,
  })
  return (
    <>
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <MoneyField
          label={text.rates.base}
          name={`${prefix}basePaise`}
          defaultValue={priceText(rates?.basePaise)}
        />
        <MoneyField
          label={fill(text.rates.weekend, { days: weekendName(rates?.weekendDays) })}
          name={`${prefix}weekendPaise`}
          hint={text.rates.weekendHint}
          optional
          defaultValue={priceText(rates?.weekendPaise)}
        />
      </div>
      <TextField
        label={text.rates.included}
        {...number('includedAdults')}
        defaultValue={rates?.includedAdults ?? 2}
      />
      <details open={open} className="group rounded-lg border border-mist bg-white">
        <summary className="min-h-11 px-4 py-2.5 font-semibold">{text.rates.more}</summary>
        <div className="grid items-start gap-4 px-4 pt-2 pb-4">
          <TextField
            label={text.rates.maxAdults}
            hint={text.rates.maxAdultsHint}
            optional
            {...number('maxAdults')}
            defaultValue={rates?.maxAdults ?? ''}
          />
          <MoneyField
            label={text.rates.extraAdult}
            name={`${prefix}extraAdultPaise`}
            optional
            allowZero
            defaultValue={priceText(rates?.extraAdultPaise)}
          />
          <TextField
            label={text.rates.maxChildren}
            {...number('maxChildren')}
            defaultValue={rates?.maxChildren ?? 0}
          />
          <MoneyField
            label={text.rates.extraChild}
            name={`${prefix}extraChildPaise`}
            optional
            allowZero
            defaultValue={priceText(rates?.extraChildPaise)}
          />
          <TextField
            label={text.rates.minNights}
            {...number('minNights')}
            defaultValue={rates?.minNights ?? 1}
          />
        </div>
      </details>
    </>
  )
}
