import { useMutation } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { Field, Notice } from '@/components/ui'
import { MagneticButton } from '@/glass/MagneticButton'
import { accountApi, ApiError } from '@/lib/api'
import { useMeta, useSession, useSetSession } from '@/lib/session'
import type { User } from '@/lib/types'
import { usePageTitle } from '@/lib/usePageTitle'
import { PageHeader, Panel } from './widgets'

export default function SettingsPage() {
  usePageTitle('Settings')
  const { user } = useSession()
  if (!user) return null
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <PageHeader title="Settings" />
      <Profile user={user} />
      <Alerts user={user} />
      <Password />
      <DeleteAccount />
    </div>
  )
}

const fieldError = (error: Error | null, name: string) => (error instanceof ApiError ? error.fields[name] : undefined)

function Profile({ user }: { user: User }) {
  const setSession = useSetSession()
  const save = useMutation({ mutationFn: accountApi.updateProfile, onSuccess: setSession })
  return (
    <Panel title="Profile" className="pb-6">
      <form
        className="space-y-5 px-5 pt-4"
        onSubmit={(event) => {
          event.preventDefault()
          save.mutate({ name: String(new FormData(event.currentTarget).get('name')) })
        }}
      >
        <Field label="Name" name="name" required maxLength={80} defaultValue={user.name} autoComplete="name" error={fieldError(save.error, 'name')} />
        <Field label="Email" value={user.email} readOnly className="opacity-80" />
        <div className="flex items-center gap-4">
          <MagneticButton type="submit" disabled={save.isPending}>Save profile</MagneticButton>
          <span role="status" className="text-sm text-ok">{save.isSuccess && 'Saved'}</span>
        </div>
        {save.error && <Notice>{save.error.message}</Notice>}
      </form>
    </Panel>
  )
}

function Alerts({ user }: { user: User }) {
  const setSession = useSetSession()
  const { data: meta } = useMeta()
  const [enabled, setEnabled] = useState(user.alerts_enabled)
  const toggle = useMutation({
    mutationFn: accountApi.updateProfile,
    onSuccess: setSession,
    onError: () => setEnabled(user.alerts_enabled),
  })
  const resend = useMutation({ mutationFn: accountApi.resendVerification })
  return (
    <Panel title="Email alerts" className="pb-6">
      <div className="space-y-4 px-5 pt-3">
        {meta && !meta.email_enabled && (
          <Notice tone="warn">This server has no outgoing email configured, so alerts are not being sent. Incidents still appear in APIWatch.</Notice>
        )}
        {meta?.email_enabled && !user.email_verified && (
          <Notice tone="info">
            Confirm {user.email} to receive alerts.{' '}
            {resend.isSuccess ? (
              'A new link is on its way.'
            ) : (
              <button type="button" disabled={resend.isPending} onClick={() => resend.mutate()} className="font-medium underline underline-offset-4">Send a new link</button>
            )}
            {resend.error && <span className="block text-bad">{resend.error.message}</span>}
          </Notice>
        )}
        <label className="flex min-h-11 items-center gap-3 text-[0.9375rem]">
          <input
            type="checkbox"
            className="size-5 accent-navy-2"
            checked={enabled}
            disabled={toggle.isPending}
            onChange={(event) => {
              setEnabled(event.target.checked)
              toggle.mutate({ alerts_enabled: event.target.checked })
            }}
          />
          Email me when an incident opens and when it recovers
        </label>
        {toggle.error && <Notice>{toggle.error.message}</Notice>}
      </div>
    </Panel>
  )
}

function Password() {
  const change = useMutation({ mutationFn: accountApi.changePassword })
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    change.mutate(
      { current_password: String(data.get('current_password')), new_password: String(data.get('new_password')) },
      { onSuccess: () => form.reset() },
    )
  }
  return (
    <Panel title="Password" className="pb-6">
      <form className="space-y-5 px-5 pt-4" onSubmit={onSubmit}>
        <Field label="Current password" name="current_password" type="password" required autoComplete="current-password" />
        <Field label="New password" name="new_password" type="password" required minLength={10} maxLength={128} autoComplete="new-password" hint="At least 10 characters. Other devices will be signed out." error={fieldError(change.error, 'new_password')} />
        <div className="flex items-center gap-4">
          <MagneticButton type="submit" disabled={change.isPending}>Change password</MagneticButton>
          <span role="status" className="text-sm text-ok">{change.isSuccess && 'Password changed'}</span>
        </div>
        {change.error && <Notice>{change.error.message}</Notice>}
      </form>
    </Panel>
  )
}

function DeleteAccount() {
  const navigate = useNavigate()
  const setSession = useSetSession()
  const remove = useMutation({
    mutationFn: accountApi.deleteAccount,
    onSuccess: async () => {
      await navigate('/')
      setSession(null)
    },
  })
  return (
    <Panel title="Delete account" className="pb-5">
      <details className="px-5 pt-2">
        <summary className="min-h-11 content-center text-sm font-medium text-bad">Delete my account and all monitoring data</summary>
        <form
          className="mt-3 space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            remove.mutate({ password: String(new FormData(event.currentTarget).get('password')) })
          }}
        >
          <p className="text-sm leading-relaxed text-muted">This removes your monitors, history and incidents immediately. It cannot be undone.</p>
          <Field label="Confirm with your password" name="password" type="password" required autoComplete="current-password" />
          <MagneticButton type="submit" variant="danger" disabled={remove.isPending}>Delete account</MagneticButton>
          {remove.error && <Notice>{remove.error.message}</Notice>}
        </form>
      </details>
    </Panel>
  )
}
