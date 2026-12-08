"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Coffee, KeyRound } from "lucide-react";
import { supabase } from "@/lib/supabase";

export default function StaffLogin({
  onSignedIn,
  redirectTo,
}: {
  onSignedIn?: () => void;
  redirectTo?: string;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!supabase) {
      setError("Supabase is not configured. Add the environment variables from .env.example.");
      return;
    }
    setPending(true);
    const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
    setPending(false);
    if (signInError) {
      setError("We couldn’t sign you in. Check your email and password, then try again.");
      return;
    }
    if (redirectTo) {
      window.location.assign(redirectTo);
    } else {
      onSignedIn?.();
    }
  }

  return (
    <main className="staff-login-page">
      <header className="staff-login-top">
        <Link className="brand-lockup" href="/">
          <span className="brand-mark"><Coffee size={20} /></span>
          <span>the little table <small>STAFF SPACE</small></span>
        </Link>
        <Link className="staff-back-link" href="/"><ArrowLeft size={15} /> Back to the menu</Link>
      </header>
      <section className="login-card">
        <span className="login-icon"><KeyRound size={20} /></span>
        <span className="eyebrow">GOOD TO HAVE YOU BACK</span>
        <h1>Staff sign in<span>.</span></h1>
        <p>Sign in with the staff account set up by your cafe manager.</p>
        <form onSubmit={submit} className="login-form">
          <label>Email address<input type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@yourcafe.com" /></label>
          <label>Password<input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Your password" /></label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="button button-dark" type="submit" disabled={pending}>{pending ? "Signing in…" : "Sign in to staff space"}</button>
        </form>
        <p className="login-footnote">Need an account? Ask your manager to add you in Supabase.</p>
      </section>
      <footer className="login-footer">THE LITTLE TABLE · STAFF ONLY</footer>
    </main>
  );
}
