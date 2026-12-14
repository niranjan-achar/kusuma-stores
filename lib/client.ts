import { createClient } from '@supabase/supabase-js'
export const auth =
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    ? createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      ).auth
    : null
export async function request<T = unknown>(
  action: string,
  body: unknown = {},
  personal = false,
): Promise<T> {
  const token = personal
    ? (await auth?.getSession())?.data.session?.access_token
    : null
  const response = await fetch('/api/' + action, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: JSON.stringify(body),
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result)
    throw Error(
      result?.error ||
        'The store is temporarily unavailable. Please try again.',
    )
  return result
}
export const message = (error: unknown) =>
  error instanceof Error ? error.message : 'Please try again.'
