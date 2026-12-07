import { useState } from "react";
import { supabase } from "./supabaseClient";
import "./App.css";

export default function App() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleGoogleSignIn() {
    setLoading(true);
    setError("");

    try {
      const { error: signInError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: window.location.origin,
        },
      });

      if (signInError) throw signInError;
    } catch (signInError) {
      setError(signInError?.message || "Could not start Google sign-in. Please try again.");
      setLoading(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="welcome-orb auth-orb" aria-hidden="true">
          <span>J</span>
        </div>
        <h1 id="auth-title">JESSY AI</h1>
        <p className="auth-subtitle">UBINTZE TECHNOLOGY</p>
        <h2>Welcome</h2>
        <p className="auth-description">
          Sign in with Google to continue to your JESSY AI account.
        </p>

        {error && <p className="auth-error" role="alert">{error}</p>}

        <button
          type="button"
          className="google-signin-button"
          onClick={handleGoogleSignIn}
          disabled={loading}
          aria-label={loading ? "Connecting to Google" : "Continue with Google"}
        >
          <img
            src="/jessy%20ai%20logo%20with%20bg%20.jpeg"
            alt="JESSY AI"
            className="jessy-signin-icon"
          />
        </button>
        <p className="auth-description" aria-live="polite">
          {loading ? "Connecting securely to Google…" : "Your account will open after sign-in."}
        </p>

        <footer>JESSY AI · UBINTZE TECHNOLOGY</footer>
      </section>
    </main>
  );
}
