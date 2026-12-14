'use client'
import { useEffect, useState } from 'react'
import { CheckCircle2, Flower2 } from 'lucide-react'
import { motion, useReducedMotion } from 'framer-motion'
import { message, request } from '@/lib/client'
import { money } from '@/lib/model'

export function PhoneCheck({
  phone,
  verified,
  onVerified,
  enabled,
  testing,
}: {
  phone: string
  verified: boolean
  onVerified: (validFor: number) => void
  enabled: boolean
  testing: boolean
}) {
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  const [cooldown, wait] = useState(0)
  const [busy, setBusy] = useState(false)
  const [note, say] = useState('')
  const valid = /^[6-9]\d{9}$/.test(phone)
  useEffect(() => {
    if (cooldown <= 0) return
    const t = setTimeout(() => wait((s) => s - 1), 1000)
    return () => clearTimeout(t)
  }, [cooldown])
  useEffect(() => {
    setSent(false)
    setCode('')
    say('')
    wait(0)
  }, [phone])
  async function handle(verify: boolean) {
    setBusy(true)
    say('')
    try {
      if (verify) {
        const { validFor } = await request<{ validFor: number }>('otp-verify', {
          phone,
          code,
        })
        onVerified(validFor)
        setCode('')
      } else {
        await request('otp-send', { phone })
        setSent(true)
        wait(60)
        setCode('')
        say('A six-digit code was sent. It expires in five minutes.')
      }
    } catch (e) {
      say(message(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="phone-check">
      {verified ? (
        <span className="row verified">
          <CheckCircle2 /> Mobile verified
        </span>
      ) : (
        <>
          <div className="row flex-wrap">
            <button
              type="button"
              className="pill"
              disabled={!enabled || !valid || busy || cooldown > 0}
              onClick={() => handle(false)}
            >
              {cooldown
                ? 'Resend in ' + cooldown + 's'
                : sent
                  ? 'Resend OTP'
                  : 'Generate OTP'}
            </button>
            <small>+91 {phone}</small>
          </div>
          {sent && (
            <div className="row">
              <label className="flex-1 min-w-0">
                OTP
                <input
                  required
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  pattern="[0-9]{6}"
                  placeholder="6-digit code"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                />
              </label>
              <button
                type="button"
                className="pill self-end"
                disabled={busy || code.length !== 6}
                onClick={() => handle(true)}
              >
                Verify OTP
              </button>
            </div>
          )}
          {!enabled && (
            <small>
              {testing
                ? 'SMS is not configured. Only local Razorpay test payments are enabled.'
                : 'SMS verification is currently unavailable. Please try again later.'}
            </small>
          )}
          {enabled && (
            <output aria-live="polite">{busy ? 'Please wait…' : note}</output>
          )}
        </>
      )}
    </section>
  )
}

export type Receipt = {
  id: string
  amount: number
  confirmed: boolean
  test: boolean
}
export function Confirmation({
  order,
  close,
}: {
  order: Receipt
  close: () => void
}) {
  const reduced = useReducedMotion()
  return (
    <section className="order-confirmation stack" role="status">
      {order.confirmed && (
        <div className="celebrate" aria-hidden="true">
          {!reduced &&
            Array.from({ length: 30 }, (_, i) => {
              const angle = ((i % 15) * 2 * Math.PI) / 15
              const distance = i < 15 ? 78 : 116
              return (
                <motion.i
                  key={i}
                  style={{
                    background: ['#cf446f', '#df9a26', '#944679', '#698249'][
                      i % 4
                    ],
                  }}
                  initial={{ x: 0, y: 0, rotate: 0, scale: 0, opacity: 0 }}
                  animate={{
                    x: Math.cos(angle) * distance,
                    y: Math.sin(angle) * distance * 0.66,
                    rotate: angle * 100,
                    scale: [0, 1.15, 1, 0.4],
                    opacity: [0, 1, 1, 0],
                  }}
                  transition={{
                    duration: 1.45,
                    delay: i < 15 ? 0.12 : 0.38,
                    ease: 'easeOut',
                  }}
                />
              )
            })}
          <motion.div
            initial={reduced ? false : { scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ type: 'spring', bounce: 0.56, duration: 0.7 }}
          >
            <Flower2 />
          </motion.div>
        </div>
      )}
      <h2>
        {order.confirmed
          ? order.test
            ? 'Test order confirmed!'
            : 'Order confirmed!'
          : 'Payment verification pending'}
      </h2>
      <p>
        {order.confirmed
          ? order.test
            ? 'Razorpay test mode. No money was charged.'
            : 'Thank you for choosing Kusuma. Your payment has been received.'
          : 'Please check your order status or contact the store before trying again.'}
      </p>
      <strong>{money(order.amount / 100)}</strong>
      <p>
        Order number
        <br />
        <code>{order.id}</code>
      </p>
      <button type="button" className="pill" onClick={close}>
        Continue shopping
      </button>
    </section>
  )
}
