import { describe, expect, it } from 'vitest'
import { passwordError } from '../src/lib/authErrors'
import { loginSchema, passwordSchema, signupSchema } from '../src/lib/schemas'

const message = (password: string) => {
  const res = passwordSchema.safeParse({ password })
  return res.success ? null : res.error.issues.map((i) => i.message).join(' | ')
}

describe('new password', () => {
  it('accepts 8+ characters with a Latin letter and a digit', () => {
    expect(message('kavun123')).toBeNull()
    expect(message('мій кавун a1')).toBeNull()
    expect(message('a1' + 'x'.repeat(70))).toBeNull()
  })

  it('names everything that is missing', () => {
    expect(message('')).toBe('Введіть пароль.')
    expect(message('abc')).toBe('Ще потрібно: щонайменше 8 символів, цифра.')
    expect(message('кавун12345')).toBe('Ще потрібно: латинська літера.')
    expect(message('abcdefgh')).toBe('Ще потрібно: цифра.')
  })

  it('limits the length in bytes, like Supabase', () => {
    expect(message('a1' + 'x'.repeat(71))).toMatch(/задовгий/)
    expect(message('a1' + 'я'.repeat(35))).toBeNull()
    expect(message('a1' + 'я'.repeat(36))).toMatch(/задовгий/)
  })

  it('applies to sign-up but not to sign-in', () => {
    const old = { email: 'a@example.com', password: 'abc123' }
    expect(signupSchema.safeParse(old).success).toBe(false)
    expect(loginSchema.safeParse(old).success).toBe(true)
    expect(loginSchema.safeParse({ ...old, password: '' }).success).toBe(false)
  })
})

describe('passwordError', () => {
  it('translates Supabase rejections', () => {
    expect(passwordError('Password should be at least 10 characters.')).toContain('щонайменше 10')
    expect(passwordError('Password should contain at least one character of each: abc, 0123456789.')).toContain('надто простий')
    expect(passwordError('Password is known to be weak and easy to guess, please choose a different one.')).toContain('зламаних')
    expect(passwordError('Password cannot be longer than 72 characters')).toContain('задовгий')
    expect(passwordError('Invalid login credentials')).toBeNull()
  })
})
