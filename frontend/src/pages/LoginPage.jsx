import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { PANEL_META, useAuth } from '../context/AuthContext';
import { HERO_IMAGE } from '../utils/media';
import { ErrorAlert } from '../components/StateViews';

const DEMO_PASSWORD = 'DemoPassword@2026';
const DEMO_ACCOUNTS = [
  { label: 'Ananya Rao', kind: 'Customer', email: 'customer1@bengalurubites.in', badge: 'bg-emerald-100 text-emerald-800' },
  { label: 'Vikram Shetty · Multi-role owner', kind: 'Customer + Restaurant', email: 'owner.multi@bengalurubites.in', badge: 'bg-amber-100 text-amber-800' },
  { label: 'Indiranagar Spice Route', kind: 'Restaurant manager', email: 'staff.indiranagar@bengalurubites.in', badge: 'bg-indigo-100 text-indigo-800' },
  { label: 'Koramangala Biryani House', kind: 'Restaurant manager', email: 'staff.koramangala@bengalurubites.in', badge: 'bg-indigo-100 text-indigo-800' },
  { label: 'Manjunath S', kind: 'Delivery partner', email: 'partner1@bengalurubites.in', badge: 'bg-sky-100 text-sky-800' },
  { label: 'Imran Khan', kind: 'Delivery partner', email: 'partner2@bengalurubites.in', badge: 'bg-sky-100 text-sky-800' },
  { label: 'Priya Menon', kind: 'Platform admin', email: 'admin@bengalurubites.in', badge: 'bg-purple-100 text-purple-800' },
];

export default function LoginPage() {
  const { user, activePanel, sessionNotice, login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [defaultAddress, setDefaultAddress] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (user) {
      const targetPanel = activePanel || user.roles?.[0] || 'customer';
      navigate(PANEL_META[targetPanel]?.path || '/customer', { replace: true });
    }
  }, [user, activePanel, navigate]);

  function redirectAfterAuth(result) {
    const roles = result.user.roles || [result.user.role];
    const requested = location.state?.from;
    if (requested && roles.length === 1 && requested.startsWith(PANEL_META[result.defaultPanel]?.path)) {
      navigate(requested, { replace: true });
      return;
    }
    navigate(PANEL_META[result.defaultPanel]?.path || '/customer', { replace: true });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const result = mode === 'login'
        ? await login(email, password)
        : await register({ fullName, email, phone, password, defaultAddress });
      redirectAfterAuth(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDemoLogin(account) {
    setError('');
    setSubmitting(true);
    try {
      redirectAfterAuth(await login(account.email, DEMO_PASSWORD));
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const inputClass = 'mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-3.5 py-3 text-sm text-stone-900 outline-none transition placeholder:text-stone-400 focus:border-[#e23744] focus:ring-4 focus:ring-rose-100';

  return (
    <main className="mx-auto max-w-5xl py-2 sm:py-6">
      <div className="overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-xl shadow-stone-900/5">
        <div className="grid min-h-[610px] lg:grid-cols-[0.9fr_1.1fr]">
          <section className="relative isolate flex min-h-48 flex-col justify-between overflow-hidden bg-[#b92c38] p-6 text-white sm:p-9 lg:min-h-full">
            <img src={HERO_IMAGE} alt="Bengaluru dishes ready to share" className="absolute inset-0 -z-20 h-full w-full object-cover" />
            <div className="absolute inset-0 -z-10 bg-gradient-to-br from-[#8f1e2a]/90 via-[#b92c38]/75 to-[#e23744]/60" />
            <div>
              <Link to="/customer" className="inline-flex items-center gap-2.5 rounded-full bg-white/15 px-3 py-2 backdrop-blur-sm focus:outline-none focus:ring-2 focus:ring-white">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-sm font-black text-[#e23744]">B</span>
                <span className="text-sm font-bold tracking-wide">BengaluruBites</span>
              </Link>
            </div>
            <div className="max-w-md py-8 lg:py-0">
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-white/75">Good food. Right here.</p>
              <h1 className="mt-3 text-3xl font-bold leading-tight sm:text-4xl">A little joy is just around the corner.</h1>
              <p className="mt-3 max-w-sm text-sm leading-relaxed text-white/85">Sign in to discover Bengaluru kitchens, follow your orders, and manage your restaurant or delivery work.</p>
            </div>
            <p className="hidden text-xs text-white/65 lg:block">Made for Bengaluru · Customer, restaurant, delivery and admin access</p>
          </section>

          <section className="flex flex-col p-5 sm:p-9 lg:p-10">
            <div className="mx-auto w-full max-w-md flex-1">
              <div className="flex gap-1 rounded-xl bg-stone-100 p-1" role="tablist" aria-label="Account access">
                {[['login', 'Sign in'], ['register', 'Create account']].map(([key, label]) => (
                  <button key={key} type="button" role="tab" aria-selected={mode === key} onClick={() => { setMode(key); setError(''); }} className={`flex-1 rounded-lg px-3 py-2.5 text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-[#e23744] ${mode === key ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500 hover:text-stone-800'}`}>{label}</button>
                ))}
              </div>

              <div className="mt-7">
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#c92e3b]">{mode === 'login' ? 'Welcome back' : 'Join BengaluruBites'}</p>
                <h2 className="mt-2 text-2xl font-bold tracking-tight text-stone-900">{mode === 'login' ? 'Sign in to continue' : 'Create your customer account'}</h2>
                <p className="mt-2 text-sm leading-relaxed text-stone-500">{mode === 'login' ? 'Use one account for all the panels you’re authorized to access.' : 'Your new account starts with customer access. You can apply for other roles later.'}</p>
              </div>

              {(error || sessionNotice) && <div className="mt-5"><ErrorAlert message={error || sessionNotice} /></div>}

              <form onSubmit={handleSubmit} className="mt-6 space-y-4">
                {mode === 'register' && <>
                  <div><label htmlFor="fullName" className="text-sm font-medium text-stone-700">Full name</label><input id="fullName" type="text" autoComplete="name" required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="e.g. Kiran Deshmukh" className={inputClass} /></div>
                  <div><label htmlFor="phone" className="text-sm font-medium text-stone-700">Phone number</label><input id="phone" type="tel" autoComplete="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98450 00000" className={inputClass} /></div>
                  <div><label htmlFor="address" className="text-sm font-medium text-stone-700">Bengaluru address <span className="font-normal text-stone-400">(optional)</span></label><input id="address" type="text" autoComplete="street-address" value={defaultAddress} onChange={(e) => setDefaultAddress(e.target.value)} placeholder="Locality, Bengaluru" className={inputClass} /></div>
                </>}
                <div><label htmlFor="email" className="text-sm font-medium text-stone-700">Email address</label><input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className={inputClass} /></div>
                <div><div className="flex items-center justify-between"><label htmlFor="password" className="text-sm font-medium text-stone-700">Password</label></div><input id="password" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Enter your password" className={inputClass} /></div>
                <button type="submit" disabled={submitting} className="w-full rounded-xl bg-[#e23744] px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#c92e3b] focus:outline-none focus:ring-4 focus:ring-rose-200 disabled:cursor-wait disabled:opacity-60">{submitting ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create customer account'}</button>
              </form>

              <details className="group mt-6 rounded-xl border border-stone-200 bg-stone-50 open:bg-white">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3.5 text-sm font-semibold text-stone-700 outline-none hover:text-[#c92e3b] focus-visible:ring-2 focus-visible:ring-[#e23744] [&::-webkit-details-marker]:hidden">
                  <span className="flex items-center gap-2"><span aria-hidden="true" className="text-[#e23744]">✦</span> Try a demo account</span><span className="text-stone-400 transition group-open:rotate-180">⌄</span>
                </summary>
                <div className="border-t border-stone-100 px-3 pb-3 pt-2">
                  <div className="mb-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-stone-600">Shared demo password: <code className="font-mono font-semibold text-stone-800">{DEMO_PASSWORD}</code></div>
                  <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                    {DEMO_ACCOUNTS.map((account) => <button key={account.email} type="button" disabled={submitting} onClick={() => handleDemoLogin(account)} className="flex w-full items-center justify-between gap-3 rounded-lg border border-stone-100 bg-white px-3 py-2 text-left transition hover:border-rose-200 hover:bg-rose-50/60 focus:outline-none focus:ring-2 focus:ring-[#e23744] disabled:opacity-50"><span className="min-w-0"><span className="flex items-center gap-2"><span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${account.badge}`}>{account.kind}</span><span className="truncate text-xs font-semibold text-stone-800">{account.label}</span></span><span className="mt-1 block truncate text-[11px] text-stone-500">{account.email}</span></span><span className="shrink-0 text-xs font-semibold text-[#c92e3b]">Use →</span></button>)}
                  </div>
                </div>
              </details>
            </div>
            <p className="mx-auto mt-6 w-full max-w-md text-center text-xs text-stone-400">By continuing, you agree to use this demo responsibly.</p>
          </section>
        </div>
      </div>
    </main>
  );
}
