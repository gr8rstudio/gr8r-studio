import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { Button } from './primitives'
import { Icon } from './icon'

export function AuthScreen({ mode }: { mode: 'login' | 'signup' }) {
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const isSignup = mode === 'signup'

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setPending(true)
    try {
      const response = await fetch(`/api/auth/${isSignup ? 'sign-up' : 'sign-in'}/email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(isSignup ? { name, email, password } : { email, password }),
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.message || 'Check your details and try again.')
      await navigate({ to: '/' })
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Sign in could not be completed.')
    } finally {
      setPending(false)
    }
  }

  return <main style={{ display: 'grid', minHeight: '100vh', gridTemplateColumns: 'minmax(0, 1fr) minmax(360px, .8fr)', background: 'var(--zyt-paper)' }}>
    <section style={{ display: 'grid', alignContent: 'space-between', padding: 'clamp(24px, 5vw, 64px)', background: '#edf1e9' }}>
      <Link to="/" className="zyt-brand" style={{ padding: 0, width: 'fit-content' }}><span className="zyt-mark">zy</span><span><span className="zyt-brand-name">ZYT</span><span className="zyt-brand-sub" style={{ display: 'block' }}>Autopilot workspace</span></span></Link>
      <div style={{ maxWidth: 480, padding: '48px 0' }}><p className="zyt-eyebrow">One workspace, connected</p><h1 style={{ margin: '10px 0 15px', fontFamily: 'Manrope, sans-serif', fontSize: 'clamp(31px, 4vw, 52px)', lineHeight: 1.08, letterSpacing: '-.065em' }}>Make room for the work that matters.</h1><p style={{ maxWidth: 380, color: 'var(--zyt-muted)', fontSize: 13, lineHeight: 1.7 }}>Projects, email, meetings, and decisions stay close enough to move together.</p></div>
      <div className="zyt-row zyt-muted zyt-small"><Icon name="check" size={13} />Workspace access is protected by member accounts.</div>
    </section>
    <section style={{ display: 'grid', placeItems: 'center', padding: 24 }}>
      <form onSubmit={submit} style={{ width: 'min(370px, 100%)' }}>
        <div className="zyt-eyebrow">{isSignup ? 'New workspace account' : 'Welcome back'}</div>
        <h2 style={{ margin: '7px 0 6px', fontFamily: 'Manrope, sans-serif', fontSize: 25, letterSpacing: '-.05em' }}>{isSignup ? 'Create your account' : 'Sign in to ZYT'}</h2>
        <p className="zyt-muted zyt-small" style={{ margin: '0 0 23px' }}>{isSignup ? 'Start with your email and a secure password.' : 'Continue to your workspace.'}</p>
        <div className="zyt-stack">
          {isSignup && <label className="zyt-field">Name<input className="zyt-input" autoComplete="name" required value={name} onChange={event => setName(event.target.value)} /></label>}
          <label className="zyt-field">Email<input className="zyt-input" type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} /></label>
          <label className="zyt-field">Password<input className="zyt-input" type="password" autoComplete={isSignup ? 'new-password' : 'current-password'} required minLength={8} value={password} onChange={event => setPassword(event.target.value)} /></label>
          {error && <div className="zyt-error" role="alert">{error}</div>}
          <Button type="submit" variant="primary" disabled={pending} style={{ width: '100%', minHeight: 38, marginTop: 5 }}>{pending ? 'Please wait…' : isSignup ? 'Create account' : 'Sign in'}<Icon name="arrow" size={14} /></Button>
        </div>
        <p className="zyt-muted zyt-small" style={{ marginTop: 17, textAlign: 'center' }}>{isSignup ? 'Already have an account? ' : 'New to ZYT? '}<Link to={isSignup ? '/login' : '/signup'} style={{ color: 'var(--zyt-green-deep)', fontWeight: 700 }}>{isSignup ? 'Sign in' : 'Create an account'}</Link></p>
      </form>
    </section>
  </main>
}
