import { useMutation } from '@tanstack/react-query'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router'
import { Field, Notice, Spinner } from '@/components/ui'
import { LiquidGlassCard } from '@/glass/LiquidGlassCard'
import { MagneticButton } from '@/glass/MagneticButton'
import { accountApi, ApiError } from '@/lib/api'
import { useMeta, useSession, useSetSession } from '@/lib/session'
import { usePageTitle } from '@/lib/usePageTitle'
import { safeNext } from '@/lib/safeNext'

function AuthCard({ title, intro, children, footer }: { title: string; intro?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  usePageTitle(title)
  return (
    <div className="shell grid place-items-center py-12 sm:py-20">
      <LiquidGlassCard tilt={3} className="w-full max-w-md" contentClassName="p-6 sm:p-9">
        <h1 className="text-[1.75rem] leading-tight font-semibold tracking-[-0.03em] text-navy">{title}</h1>
        {intro && <p className="mt-2 text-[0.9375rem] leading-relaxed text-muted">{intro}</p>}
        <div className="mt-7">{children}</div>
        {footer && <p className="mt-7 border-t border-line pt-5 text-sm text-muted">{footer}</p>}
      </LiquidGlassCard>
    </div>
  )
}

const textLink = 'font-medium text-steel underline-offset-4 hover:underline'
const read = (event: FormEvent<HTMLFormElement>, name: string) => String(new FormData(event.currentTarget).get(name) ?? '')
const fieldsOf = (error: Error | null) => (error instanceof ApiError ? error.fields : {})

export function Login() {
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'))
  const { user } = useSession()
  const setSession = useSetSession()
  const login = useMutation({ mutationFn: accountApi.login, onSuccess: setSession })
  if (user) return <Navigate to={next} replace />
  return (
    <AuthCard title="Sign in" footer={<>New to APIWatch? <Link className={textLink} to="/register">Create an account</Link></>}>
      <form className="space-y-5" onSubmit={(event) => {
        event.preventDefault()
        login.mutate({ email: read(event, 'email'), password: read(event, 'password') })
      }}>
        {login.error && <Notice>{login.error.message}</Notice>}
        <Field label="Email" name="email" type="email" required autoComplete="email" error={fieldsOf(login.error).email} />
        <Field label="Password" name="password" type="password" required autoComplete="current-password" />
        <MagneticButton type="submit" className="w-full" disabled={login.isPending}>{login.isPending ? 'Signing in' : 'Sign in'}</MagneticButton>
        <p className="text-center text-sm"><Link className={textLink} to="/forgot-password">Forgot your password?</Link></p>
      </form>
    </AuthCard>
  )
}

export function Register() {
  const { user } = useSession()
  const setSession = useSetSession()
  const register = useMutation({ mutationFn: accountApi.register, onSuccess: setSession })
  const errors = fieldsOf(register.error)
  if (user) return <Navigate to="/app" replace />
  return (
    <AuthCard title="Create your account" intro="Free, with no card required." footer={<>Already have an account? <Link className={textLink} to="/login">Sign in</Link></>}>
      <form className="space-y-5" onSubmit={(event) => {
        event.preventDefault()
        register.mutate({ name: read(event, 'name'), email: read(event, 'email'), password: read(event, 'password') })
      }}>
        {register.error && <Notice>{register.error.message}</Notice>}
        <Field label="Name" name="name" required maxLength={80} autoComplete="name" error={errors.name} />
        <Field label="Email" name="email" type="email" required maxLength={254} autoComplete="email" error={errors.email} />
        <Field label="Password" name="password" type="password" required minLength={10} maxLength={128} autoComplete="new-password" hint="At least 10 characters." error={errors.password} />
        <MagneticButton type="submit" className="w-full" disabled={register.isPending}>{register.isPending ? 'Creating account' : 'Create account'}</MagneticButton>
        <p className="text-[0.8125rem] leading-relaxed text-muted">
          By creating an account you accept the <Link className={textLink} to="/terms">Terms</Link> and <Link className={textLink} to="/privacy">Privacy</Link> notice.
        </p>
      </form>
    </AuthCard>
  )
}

export function ForgotPassword() {
  const { data: meta } = useMeta()
  const request = useMutation({ mutationFn: accountApi.forgotPassword })
  const back = <Link className={textLink} to="/login">Back to sign in</Link>
  if (meta && !meta.email_enabled) {
    return (
      <AuthCard title="Reset your password" footer={back}>
        <Notice tone="warn">This server has no outgoing email configured, so it cannot send reset links. Contact whoever runs it.</Notice>
      </AuthCard>
    )
  }
  return (
    <AuthCard title="Reset your password" intro="We will email you a link to choose a new one." footer={back}>
      {request.isSuccess ? (
        <Notice tone="ok">If an account uses {request.variables.email}, a reset link is on its way. It works for 30 minutes.</Notice>
      ) : (
        <form className="space-y-5" onSubmit={(event) => {
          event.preventDefault()
          request.mutate({ email: read(event, 'email') })
        }}>
          {request.error && <Notice>{request.error.message}</Notice>}
          <Field label="Email" name="email" type="email" required autoComplete="email" error={fieldsOf(request.error).email} />
          <MagneticButton type="submit" className="w-full" disabled={request.isPending}>Send reset link</MagneticButton>
        </form>
      )}
    </AuthCard>
  )
}

/** Reads a one-time token from the URL fragment, then removes it from the address bar. */
function useFragmentToken(): string {
  const { hash, pathname } = useLocation()
  const navigate = useNavigate()
  const [token] = useState(() => hash.slice(1))
  useEffect(() => {
    if (hash) void navigate(pathname, { replace: true })
  }, [hash, pathname, navigate])
  return token
}

export function ResetPassword() {
  const token = useFragmentToken()
  const setSession = useSetSession()
  const reset = useMutation({ mutationFn: accountApi.resetPassword, onSuccess: () => setSession(null) })
  if (!token) {
    return (
      <AuthCard title="Choose a new password">
        <Notice>This link is incomplete. Request a new one from the <Link className="underline" to="/forgot-password">reset page</Link>.</Notice>
      </AuthCard>
    )
  }
  return (
    <AuthCard title="Choose a new password">
      {reset.isSuccess ? (
        <div className="space-y-5">
          <Notice tone="ok">Your password is changed, and every device has been signed out.</Notice>
          <MagneticButton to="/login" className="w-full">Sign in</MagneticButton>
        </div>
      ) : (
        <form className="space-y-5" onSubmit={(event) => {
          event.preventDefault()
          reset.mutate({ token, password: read(event, 'password') })
        }}>
          {reset.error && <Notice>{reset.error.message}</Notice>}
          <Field label="New password" name="password" type="password" required minLength={10} maxLength={128} autoComplete="new-password" hint="At least 10 characters." error={fieldsOf(reset.error).password} />
          <MagneticButton type="submit" className="w-full" disabled={reset.isPending}>Change password</MagneticButton>
        </form>
      )}
    </AuthCard>
  )
}

export function VerifyEmail() {
  const token = useFragmentToken()
  const { user, refetch } = useSession()
  const verify = useMutation({ mutationFn: accountApi.verifyEmail, onSuccess: () => refetch() })
  const { mutate } = verify
  const sent = useRef(false)
  useEffect(() => {
    // The token is single-use, so a repeated effect must not spend it twice.
    if (!token || sent.current) return
    sent.current = true
    mutate({ token })
  }, [token, mutate])
  return (
    <AuthCard title="Confirm your email">
      {!token ? (
        <Notice>This link is incomplete. Open the full link from your email.</Notice>
      ) : verify.isSuccess ? (
        <Notice tone="ok">Your address is confirmed. Incident alerts will go to it.</Notice>
      ) : verify.error ? (
        <Notice>{verify.error.message} You can request a new link in Settings.</Notice>
      ) : (
        <Spinner label="Confirming" />
      )}
      <MagneticButton to={user ? '/app' : '/login'} className="mt-6 w-full">{user ? 'Open dashboard' : 'Sign in'}</MagneticButton>
    </AuthCard>
  )
}
