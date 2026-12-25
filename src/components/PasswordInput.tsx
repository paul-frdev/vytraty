import { forwardRef, useState, type InputHTMLAttributes } from 'react'
import { passwordRules } from '../lib/schemas'
import { Icon } from './Icon'
import { cn, fieldClass } from './styles'

/** Password field with a button that shows what was typed. */
export const PasswordInput = forwardRef<HTMLInputElement, Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>>(function PasswordInput({ className, ...rest }, ref) {
  const [shown, setShown] = useState(false)
  return (
    <span className="relative flex w-full">
      <input ref={ref} type={shown ? 'text' : 'password'} autoCapitalize="none" autoCorrect="off" spellCheck={false} className={cn(fieldClass, className, 'w-full pr-11')} {...rest} />
      <button
        type="button"
        className="absolute inset-y-0 right-0 inline-flex w-11 items-center justify-center rounded-xl text-muted"
        aria-label={shown ? 'Сховати пароль' : 'Показати пароль'}
        // Keeps focus in the field, so the phone keyboard stays open and validation does not fire early.
        onPointerDown={(e) => e.preventDefault()}
        onClick={() => setShown(!shown)}
      >
        <Icon name={shown ? 'eye-off' : 'eye'} size={20} />
      </button>
    </span>
  )
})

/** Requirements for a new password, ticked off while typing. */
export function PasswordRules({ id, value }: { id: string; value: string }) {
  return (
    <ul id={id} className="m-0 flex list-none flex-col gap-0.5 p-0 text-[13px]">
      {passwordRules.map(({ label, ok }) => {
        const done = ok(value)
        return (
          <li key={label} className={cn('flex items-center gap-1.5', done ? 'text-emerald-700 dark:text-emerald-400' : 'text-muted')}>
            <span aria-hidden="true" className="w-3.5 text-center">{done ? '✓' : '•'}</span>
            {label}
            {done && <span className="sr-only"> (виконано)</span>}
          </li>
        )
      })}
    </ul>
  )
}
