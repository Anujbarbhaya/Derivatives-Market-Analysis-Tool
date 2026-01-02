"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { supabase } from "../../src/lib/supabaseClient";

export default function LoginPage() {
  const router = useRouter();

  const [mode, setMode] = useState("login"); // "login" or "signup"
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    if (!email || !password) {
      setError("Email and password are required.");
      setLoading(false);
      return;
    }

    if (!phone) {
      setError("Please add a phone number so alerts can be sent later.");
      setLoading(false);
      return;
    }

    try {
      let user = null;

      if (mode === "signup") {
        // SIGN UP (user will be logged in immediately if email confirmation is OFF)
        const { data, error: signUpError } = await supabase.auth.signUp({
          email,
          password,
        });

        if (signUpError) {
          setError(signUpError.message);
          setLoading(false);
          return;
        }

        user = data?.user || null;
      } else {
        // LOGIN
        const { data, error: signInError } =
          await supabase.auth.signInWithPassword({
            email,
            password,
          });

        if (signInError) {
          setError(signInError.message);
          setLoading(false);
          return;
        }

        user = data?.user || null;
      }

      // Extra safety: get current auth user (should be set now)
      if (!user) {
        const { data: userData, error: getUserError } =
          await supabase.auth.getUser();
        if (getUserError || !userData?.user) {
          setError("Could not fetch user after auth.");
          setLoading(false);
          return;
        }
        user = userData.user;
      }

      // At this point, user is logged in → auth.uid() is set
      // This satisfies RLS: auth.uid() = id on profiles
      const { error: profileError } = await supabase
        .from("profiles")
        .upsert(
          {
            id: user.id,
            phone,
          },
          { onConflict: "id" }
        );

      if (profileError) {
        // This is where duplicate phone error will appear
        setError(profileError.message || "Error saving phone number.");
        setLoading(false);
        return;
      }

      if (typeof window !== "undefined") {
        localStorage.setItem("tta_logged_in", "true");
      }

      router.push("/dashboard");
    } catch (err) {
      console.error(err);
      setError("Unexpected error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="center-shell">
      <div className="center-shell-header">
        <div className="tag" style={{ display: "inline-block", marginBottom: 8 }}>
          {mode === "login" ? "SIGN IN" : "CREATE ACCOUNT"}
        </div>
        <h1 className="center-shell-title">
          {mode === "login" ? "Welcome back" : "Create your account"}
        </h1>
        <p className="center-shell-sub">
          {mode === "login"
            ? "Log in to manage today’s levels, zones, and trade plan. Alerts and SMS plug in once Supabase + Gemini are fully wired."
            : "Sign up with your email and phone so the system can text you alerts once everything is connected."}
        </p>
      </div>

      {/* Mode toggle */}
      <div className="link-row" style={{ marginBottom: 8 }}>
        <button
          type="button"
          className="btn link-btn"
          style={{
            opacity: mode === "login" ? 1 : 0.6,
            borderColor:
              mode === "login"
                ? "rgba(255,255,255,0.85)"
                : "rgba(248,250,252,0.4)",
          }}
          onClick={() => setMode("login")}
        >
          <span className="icon">🔑</span> Login
        </button>
        <button
          type="button"
          className="btn link-btn"
          style={{
            opacity: mode === "signup" ? 1 : 0.6,
            borderColor:
              mode === "signup"
                ? "rgba(255,255,255,0.85)"
                : "rgba(248,250,252,0.4)",
          }}
          onClick={() => setMode("signup")}
        >
          <span className="icon">✨</span> Sign Up
        </button>
      </div>

      {error && (
        <div
          style={{
            marginTop: 6,
            marginBottom: 4,
            fontSize: "0.8rem",
            color: "#fecaca",
            borderRadius: 8,
            padding: "6px 8px",
            backgroundColor: "rgba(127,29,29,0.35)",
            border: "1px solid rgba(248,113,113,0.6)",
          }}
        >
          {error}
        </div>
      )}

      <form className="auth-form" onSubmit={handleSubmit}>
        <div className="field">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
          />
        </div>

        <div className="field">
          <label htmlFor="phone">Phone number (for alerts)</label>
          <input
            id="phone"
            type="tel"
            placeholder="e.g. +1 555 123 4567"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            autoComplete="tel"
          />
        </div>

        <div className="field">
          <label htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
          />
        </div>

        <button
          type="submit"
          className="btn btn-primary"
          style={{ width: "100%", marginTop: 6, opacity: loading ? 0.7 : 1 }}
          disabled={loading}
        >
          <span className="icon">➡</span>{" "}
          {loading
            ? mode === "login"
              ? "Signing in..."
              : "Creating account..."
            : mode === "login"
            ? "Sign In"
            : "Create Account"}
        </button>
      </form>

      <div className="auth-footer">
        <span>
          {mode === "login"
            ? "Need an account? Use the Sign Up tab above."
            : "Already have an account? Use the Login tab above."}
        </span>
        <br />
        <Link href="/login">Reload login page</Link>
      </div>
    </div>
  );
}
