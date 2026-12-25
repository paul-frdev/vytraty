/** Supabase's messages about a rejected new password, in Ukrainian; null when the message is about something else. */
export function passwordError(message: string): string | null {
  const m = message.toLowerCase()
  if (m.includes('known to be weak')) return 'Цей пароль є у списках зламаних. Придумайте інший.'
  const length = m.match(/password should be at least (\d+)/)
  if (length) return `Пароль закороткий: потрібно щонайменше ${length[1]} символів.`
  if (m.includes('password should contain')) return 'Пароль надто простий: додайте латинські літери й цифри.'
  if (m.includes('password cannot be longer')) return 'Пароль задовгий: до 72 символів.'
  return null
}
