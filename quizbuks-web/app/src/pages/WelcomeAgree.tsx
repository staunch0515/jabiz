import { Checkbox, Label } from '@jabiz/ui'
import { Fragment } from 'react'
import { useTranslation } from 'react-i18next'
import { APP } from '../messages'
import { LegalLink } from '../qb/ConsentGate'
import './account/messages'

const TERMS = '\u0001'
const PRIVACY = '\u0002'

/**
 * The welcome step's "I agree to the terms and the privacy policy" (boards ㉟b, ㉟b2), the links where each language
 * puts them (`set.welcome.agreeLine`: in Japanese both come first, 「利用規約とプライバシーポリシーに同意します」). The
 * words around the links are the checkbox's labels; its name is the whole line.
 */
export function WelcomeAgree({ id, checked, onChange, invalid }: {
  id: string
  checked: boolean
  onChange: (checked: boolean) => void
  invalid?: boolean
}) {
  const { t } = useTranslation(APP)
  const line = t('set.welcome.agreeLine', { terms: TERMS, privacy: PRIVACY, interpolation: { escapeValue: false } })
  return (
    <div className="flex items-start gap-2.5 text-sm leading-normal">
      <Checkbox id={id} checked={checked} className="mt-0.5 size-[22px] rounded-md" aria-labelledby={`${id}-line`}
        aria-invalid={invalid ? true : undefined} data-testid="profile-terms"
        onCheckedChange={(value) => onChange(value === true)} />
      <span id={`${id}-line`} data-testid="profile-terms-line">
        {line.split(new RegExp(`([${TERMS}${PRIVACY}])`)).map((part, index) => (
          <Fragment key={index}>
            {part === TERMS ? <LegalLink kind="TERMS_APP" />
              : part === PRIVACY ? <LegalLink kind="PRIVACY" />
                : part && <Label htmlFor={id} className="inline font-normal">{part}</Label>}
          </Fragment>
        ))}
      </span>
    </div>
  )
}
