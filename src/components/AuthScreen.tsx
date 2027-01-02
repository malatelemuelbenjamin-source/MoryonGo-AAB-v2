import React, { useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  Mail,
  MailCheck,
  RefreshCw,
  ShieldCheck,
  UserRound,
  X
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { app } from "../firebase";
import {
  type EmailAuthFieldErrorCode,
  evaluatePasswordStrength,
  normalizeAuthEmail,
  normalizeDisplayName,
  validateAuthEmail,
  validateAuthPassword,
  validateDisplayName,
  validatePasswordConfirmation
} from "../utils/emailAuthValidation";

interface LocaleProps {
  fil: boolean;
}

function fieldErrorMessage(code: EmailAuthFieldErrorCode, fil: boolean): string {
  switch (code) {
    case "email_required":
      return fil ? "Ilagay ang iyong email." : "Enter your email address.";
    case "email_invalid":
      return fil ? "Hindi wasto ang email address." : "Enter a valid email address.";
    case "name_required":
      return fil ? "Ilagay ang iyong pangalan." : "Enter your name.";
    case "name_length":
      return fil ? "Gamitin ang 2–60 character na pangalan." : "Use a name with 2–60 characters.";
    case "password_required":
      return fil ? "Ilagay ang password." : "Enter your password.";
    case "password_short":
      return fil ? "Kailangan ng hindi bababa sa 8 character." : "Use at least 8 characters.";
    case "password_long":
      return fil ? "Masyadong mahaba ang password (max 128)." : "Password is too long (max 128 characters).";
    case "password_weak":
      return fil
        ? "Gumamit ng kahit isang letra at isang numero."
        : "Include at least one letter and one number.";
    case "confirm_required":
      return fil ? "Ulitin ang password." : "Re-enter your password.";
    case "confirm_mismatch":
      return fil ? "Hindi tugma ang mga password." : "Passwords do not match.";
    default:
      return fil ? "Hindi wasto ang input." : "Invalid input.";
  }
}

function strengthLabel(level: number, fil: boolean): string {
  switch (level) {
    case 4:
      return fil ? "Napakalakas" : "Strong";
    case 3:
      return fil ? "Malakas" : "Good";
    case 2:
      return fil ? "Katamtaman" : "Fair";
    default:
      return fil ? "Mahina" : "Weak";
  }
}

const GoogleMark: React.FC = () => (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
    <path
      fill="#EA4335"
      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
    />
    <path
      fill="#4285F4"
      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
    />
    <path
      fill="#FBBC05"
      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
    />
    <path
      fill="#34A853"
      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
    />
  </svg>
);

export const AuthGateLoading: React.FC<LocaleProps> = ({ fil }) => (
  <div
    className="authv-card authv-loading-card"
    data-testid="auth_gate_loading"
    role="status"
    aria-live="polite"
  >
    <img
      className="authv-logo"
      src="/moryongo_badge.jpg"
      alt=""
      width={56}
      height={56}
      aria-hidden="true"
      onError={(e) => {
        (e.currentTarget as HTMLImageElement).style.display = "none";
      }}
    />
    <div className="authv-spinner" aria-hidden="true" />
    <div className="authv-title" style={{ fontSize: "1.15rem" }}>
      MoryonGo
    </div>
    <p className="authv-sub">
      {fil ? "Tinitingnan ang session ng account…" : "Checking your account session…"}
    </p>
  </div>
);

export const AuthScreen: React.FC<LocaleProps> = ({ fil }) => {
  const {
    isSigningIn,
    authError,
    authErrorCode,
    browserFallbackUrl,
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    sendPasswordReset,
    clearAuthError
  } = useAuth();

  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<string, string>>>({});
  const [notice, setNotice] = useState<string | null>(null);

  const projectId = app.options.projectId || "";
  const providersConsoleUrl = projectId
    ? `https://console.firebase.google.com/project/${projectId}/authentication/providers`
    : "";

  const strength = evaluatePasswordStrength(password);
  const passwordRuleLength = password.length >= 8;
  const passwordRuleMixed = /[A-Za-z]/.test(password) && /[0-9]/.test(password);
  const passwordRuleMatch = confirmPassword.length > 0 && password === confirmPassword;

  const switchMode = (next: "signin" | "signup") => {
    if (next === mode) return;
    setMode(next);
    setFieldErrors({});
    setNotice(null);
    setConfirmPassword("");
    clearAuthError();
  };

  const clearFieldError = (field: string) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
    if (authError) clearAuthError();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSigningIn) return;
    setNotice(null);

    const errors: Partial<Record<string, string>> = {};
    if (mode === "signup") {
      const nameErr = validateDisplayName(displayName);
      if (nameErr) errors.displayName = fieldErrorMessage(nameErr, fil);
    }
    const emailErr = validateAuthEmail(email);
    if (emailErr) errors.email = fieldErrorMessage(emailErr, fil);
    const passErr = validateAuthPassword(password);
    if (passErr) errors.password = fieldErrorMessage(passErr, fil);
    if (mode === "signup") {
      const confirmErr = validatePasswordConfirmation(password, confirmPassword);
      if (confirmErr) errors.confirmPassword = fieldErrorMessage(confirmErr, fil);
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});

    const cleanEmail = normalizeAuthEmail(email);
    if (mode === "signin") {
      await signInWithEmail(cleanEmail, password);
    } else {
      await signUpWithEmail(normalizeDisplayName(displayName), cleanEmail, password);
    }
  };

  const handleForgotPassword = async () => {
    if (isSigningIn) return;
    setNotice(null);
    const emailErr = validateAuthEmail(email);
    if (emailErr) {
      setFieldErrors({ email: fieldErrorMessage(emailErr, fil) });
      return;
    }
    setFieldErrors({});
    const ok = await sendPasswordReset(normalizeAuthEmail(email));
    if (ok) {
      setNotice(
        fil
          ? "Kung may account para sa email na ito, naipadala ang password reset link."
          : "If an account exists for this email, a password reset link was sent."
      );
    }
  };

  const showConsoleHelp = authErrorCode === "auth/operation-not-allowed" && Boolean(providersConsoleUrl);
  const inputType = showPassword ? "text" : "password";
  const submitLabel = isSigningIn
    ? mode === "signin"
      ? fil
        ? "Nag-sa-sign in…"
        : "Signing in…"
      : fil
        ? "Ginagawa ang account…"
        : "Creating account…"
    : mode === "signin"
      ? fil
        ? "Mag-sign In"
        : "Sign In"
      : fil
        ? "Gumawa ng Account"
        : "Create Account";

  return (
    <section className="authv-card" data-testid="auth_screen" aria-labelledby="authv-heading">
      <div className="authv-accent" aria-hidden="true" />
      <div className="authv-brand">
        <img
          className="authv-logo"
          src="/moryongo_badge.jpg"
          alt="MoryonGo logo"
          width={64}
          height={64}
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).style.display = "none";
          }}
        />
        <span className="authv-pill">
          <ShieldCheck size={13} aria-hidden="true" />
          {fil ? "Ligtas na account access" : "Secure account access"}
        </span>
        <h1 id="authv-heading" className="authv-title">
          MoryonGo
        </h1>
        <p className="authv-sub">
          {mode === "signin"
            ? fil
              ? "Mag-sign in para buksan ang iyong dashboard."
              : "Sign in to open your MoryonGo dashboard."
            : fil
              ? "Gumawa ng account. Magpapadala kami ng verification link sa email mo."
              : "Create your account. We will send a verification link to your email."}
        </p>
      </div>

      <div className="authv-tabs" role="tablist" aria-label={fil ? "Sign in o Sign up" : "Sign in or Sign up"}>
        <button
          type="button"
          role="tab"
          id="authv-tab-signin"
          aria-selected={mode === "signin"}
          aria-controls="authv-form-panel"
          data-testid="auth_signin_tab"
          className="authv-tab"
          onClick={() => switchMode("signin")}
        >
          {fil ? "Sign In" : "Sign In"}
        </button>
        <button
          type="button"
          role="tab"
          id="authv-tab-signup"
          aria-selected={mode === "signup"}
          aria-controls="authv-form-panel"
          data-testid="auth_signup_tab"
          className="authv-tab"
          onClick={() => switchMode("signup")}
        >
          {fil ? "Sign Up" : "Sign Up"}
        </button>
      </div>

      <form
        id="authv-form-panel"
        role="tabpanel"
        aria-labelledby={mode === "signin" ? "authv-tab-signin" : "authv-tab-signup"}
        className="authv-form"
        noValidate
        onSubmit={(e) => void handleSubmit(e)}
      >
        {mode === "signup" && (
          <div className="authv-field">
            <label className="authv-label" htmlFor="authv-name">
              {fil ? "Buong pangalan" : "Full name"}
            </label>
            <div className="authv-input-wrap">
              <UserRound className="authv-input-icon" size={17} aria-hidden="true" />
              <input
                id="authv-name"
                className="authv-input has-icon"
                type="text"
                name="name"
                autoComplete="name"
                placeholder={fil ? "Hal. Juan Dela Cruz" : "e.g. Juan Dela Cruz"}
                value={displayName}
                maxLength={80}
                aria-invalid={Boolean(fieldErrors.displayName)}
                data-testid="auth_display_name_input"
                onChange={(e) => {
                  setDisplayName(e.target.value);
                  clearFieldError("displayName");
                }}
              />
            </div>
            {fieldErrors.displayName && (
              <span className="authv-field-error" role="alert">
                {fieldErrors.displayName}
              </span>
            )}
          </div>
        )}

        <div className="authv-field">
          <label className="authv-label" htmlFor="authv-email">
            {fil ? "Email" : "Email"}
          </label>
          <div className="authv-input-wrap">
            <Mail className="authv-input-icon" size={17} aria-hidden="true" />
            <input
              id="authv-email"
              className="authv-input has-icon"
              type="email"
              name="email"
              inputMode="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              autoComplete="email"
              placeholder="name@example.com"
              value={email}
              maxLength={200}
              aria-invalid={Boolean(fieldErrors.email)}
              data-testid="auth_email_input"
              onChange={(e) => {
                setEmail(e.target.value);
                clearFieldError("email");
              }}
            />
          </div>
          {fieldErrors.email && (
            <span className="authv-field-error" role="alert">
              {fieldErrors.email}
            </span>
          )}
        </div>

        <div className="authv-field">
          <label className="authv-label" htmlFor="authv-password">
            {fil ? "Password" : "Password"}
          </label>
          <div className="authv-input-wrap">
            <Lock className="authv-input-icon" size={17} aria-hidden="true" />
            <input
              id="authv-password"
              className="authv-input has-icon has-toggle"
              type={inputType}
              name="password"
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
              placeholder={
                mode === "signin"
                  ? "••••••••"
                  : fil
                    ? "8+ character, letra at numero"
                    : "8+ characters, letter and number"
              }
              value={password}
              maxLength={128}
              aria-invalid={Boolean(fieldErrors.password)}
              data-testid="auth_password_input"
              onChange={(e) => {
                setPassword(e.target.value);
                clearFieldError("password");
              }}
            />
            <button
              type="button"
              className="authv-toggle"
              aria-label={
                showPassword
                  ? fil
                    ? "Itago ang password"
                    : "Hide password"
                  : fil
                    ? "Ipakita ang password"
                    : "Show password"
              }
              aria-pressed={showPassword}
              data-testid="auth_password_toggle"
              onClick={() => setShowPassword((v) => !v)}
            >
              {showPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
            </button>
          </div>
          {mode === "signup" && password.length > 0 && (
            <div
              className="authv-strength"
              data-level={strength.level}
              data-testid="auth_password_strength"
              aria-live="polite"
            >
              <div className="authv-strength-bars" aria-hidden="true">
                {[0, 1, 2, 3].map((i) => (
                  <span key={i} className={i < strength.score ? "on" : ""} />
                ))}
              </div>
              <span className="authv-strength-label">{strengthLabel(strength.level, fil)}</span>
            </div>
          )}
          {mode === "signup" && (
            <ul className="authv-rules" aria-label={fil ? "Password rules" : "Password rules"}>
              <li data-ok={passwordRuleLength} data-testid="auth_rule_length">
                {passwordRuleLength ? (
                  <Check size={13} aria-hidden="true" />
                ) : (
                  <X size={13} aria-hidden="true" />
                )}
                {fil ? "8+ character" : "8+ characters"}
              </li>
              <li data-ok={passwordRuleMixed} data-testid="auth_rule_mixed">
                {passwordRuleMixed ? (
                  <Check size={13} aria-hidden="true" />
                ) : (
                  <X size={13} aria-hidden="true" />
                )}
                {fil ? "May letra at numero" : "Letter and number"}
              </li>
              <li data-ok={passwordRuleMatch} data-testid="auth_rule_match">
                {passwordRuleMatch ? (
                  <Check size={13} aria-hidden="true" />
                ) : (
                  <X size={13} aria-hidden="true" />
                )}
                {fil ? "Tugma ang password" : "Passwords match"}
              </li>
            </ul>
          )}
          {fieldErrors.password && (
            <span className="authv-field-error" role="alert">
              {fieldErrors.password}
            </span>
          )}
        </div>

        {mode === "signup" && (
          <div className="authv-field">
            <label className="authv-label" htmlFor="authv-confirm">
              {fil ? "Ulitin ang password" : "Confirm password"}
            </label>
            <div className="authv-input-wrap">
              <Lock className="authv-input-icon" size={17} aria-hidden="true" />
              <input
                id="authv-confirm"
                className="authv-input has-icon"
                type={inputType}
                name="confirm-password"
                autoComplete="new-password"
                placeholder="••••••••"
                value={confirmPassword}
                maxLength={128}
                aria-invalid={Boolean(fieldErrors.confirmPassword)}
                data-testid="auth_confirm_password_input"
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  clearFieldError("confirmPassword");
                }}
              />
            </div>
            {fieldErrors.confirmPassword && (
              <span className="authv-field-error" role="alert">
                {fieldErrors.confirmPassword}
              </span>
            )}
          </div>
        )}

        {mode === "signin" && (
          <button
            type="button"
            className="authv-link-btn"
            data-testid="auth_forgot_password_btn"
            disabled={isSigningIn}
            onClick={() => void handleForgotPassword()}
          >
            {fil ? "Nakalimutan ang password?" : "Forgot password?"}
          </button>
        )}

        {authError && (
          <div className="authv-alert error" role="alert" data-testid="auth_form_error">
            <AlertCircle size={16} aria-hidden="true" style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              {authError}
              {showConsoleHelp && (
                <a
                  className="authv-console-link"
                  href={providersConsoleUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {fil ? "Buksan ang Firebase Console ↗" : "Open Firebase Console ↗"}
                </a>
              )}
            </div>
          </div>
        )}
        {notice && !authError && (
          <div className="authv-alert ok" role="status" data-testid="auth_form_notice">
            <CheckCircle2 size={16} aria-hidden="true" style={{ flexShrink: 0, marginTop: 1 }} />
            <div>{notice}</div>
          </div>
        )}

        <button
          type="submit"
          className="authv-submit"
          data-testid="auth_form_submit"
          disabled={isSigningIn}
        >
          <span>{submitLabel}</span>
          {!isSigningIn && <ArrowRight size={17} aria-hidden="true" />}
        </button>

        <p className="authv-trust">
          <Lock size={12} aria-hidden="true" />
          {fil
            ? "Pinoprotektahan ng Firebase Authentication. Hindi namin nakikita o nase-save ang password mo."
            : "Protected by Firebase Authentication. Your password is never stored by the app."}
        </p>
      </form>

      <div className="authv-divider" aria-hidden="true">
        {fil ? "o kaya" : "or"}
      </div>

      <button
        type="button"
        data-testid="auth_gate_signin_btn"
        className="auth-google-btn authv-google-btn"
        disabled={isSigningIn}
        onClick={() => {
          clearAuthError();
          void signInWithGoogle();
        }}
      >
        <GoogleMark />
        <span>
          {isSigningIn
            ? fil
              ? "Nag-sa-sign in…"
              : "Signing in…"
            : fil
              ? "Magpatuloy gamit ang Google"
              : "Continue with Google"}
        </span>
      </button>

      {browserFallbackUrl && (
        <a
          href={browserFallbackUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="auth-inline-fallback-link"
          data-testid="auth_gate_fallback_link"
          style={{ marginTop: 10 }}
        >
          {fil
            ? "Buksan ang sign-in page sa bagong tab ↗"
            : "Open the sign-in page in a new tab ↗"}
        </a>
      )}

      <p className="authv-footer-note">
        {fil
          ? "Guest mode is no longer available. Sign in muna gamit ang form sa itaas bago makapasok sa dashboard. Optional ang Google sign-in sa ibaba, kasama ang admin."
          : "Guest mode is no longer available. Sign in with the form above before entering the dashboard. Google sign-in below is optional, including for admin accounts."}
      </p>
    </section>
  );
};

interface EmailVerificationScreenProps extends LocaleProps {
  email: string;
}

export const EmailVerificationScreen: React.FC<EmailVerificationScreenProps> = ({ fil, email }) => {
  const {
    isSigningIn,
    authError,
    resendVerificationEmail,
    refreshEmailVerification,
    signOutUser,
    clearAuthError
  } = useAuth();
  const [notice, setNotice] = useState<string | null>(null);

  const handleResend = async () => {
    setNotice(null);
    const ok = await resendVerificationEmail();
    if (ok) {
      setNotice(fil ? "Naipadala muli ang verification email." : "Verification email sent again.");
    }
  };

  const handleCheck = async () => {
    setNotice(null);
    await refreshEmailVerification();
  };

  const handleSignOut = async () => {
    clearAuthError();
    await signOutUser();
  };

  return (
    <section className="authv-card" data-testid="auth_verify_screen" aria-labelledby="authv-verify-heading">
      <div className="authv-accent" aria-hidden="true" />
      <div className="authv-brand">
        <div className="authv-verify-icon" aria-hidden="true">
          <MailCheck size={34} />
        </div>
        <span className="authv-pill">
          <ShieldCheck size={13} aria-hidden="true" />
          {fil ? "Isang hakbang na lang" : "One step left"}
        </span>
        <h1 id="authv-verify-heading" className="authv-title" style={{ fontSize: "1.3rem" }}>
          {fil ? "I-verify ang email" : "Verify your email"}
        </h1>
        <p className="authv-sub">
          {fil ? "Nagpadala kami ng verification link sa:" : "We sent a verification link to:"}
        </p>
        <p className="authv-verify-email" data-testid="auth_verify_email">
          {email}
        </p>
      </div>
      <div className="authv-form">
        <p className="authv-hint" style={{ textAlign: "center", fontSize: "0.78rem" }}>
          {fil
            ? "Buksan ang link sa iyong email, pagkatapos pindutin ang button sa ibaba para magpatuloy sa dashboard."
            : "Open the link in your email, then tap the button below to continue to the dashboard."}
        </p>
        {authError && (
          <div className="authv-alert error" role="alert" data-testid="auth_verify_error">
            <AlertCircle size={16} aria-hidden="true" style={{ flexShrink: 0, marginTop: 1 }} />
            <div>{authError}</div>
          </div>
        )}
        {notice && !authError && (
          <div className="authv-alert ok" role="status" data-testid="auth_verify_notice">
            <CheckCircle2 size={16} aria-hidden="true" style={{ flexShrink: 0, marginTop: 1 }} />
            <div>{notice}</div>
          </div>
        )}
        <button
          type="button"
          className="authv-submit"
          data-testid="auth_verify_check_btn"
          disabled={isSigningIn}
          onClick={() => void handleCheck()}
        >
          <span>
            {isSigningIn
              ? fil
                ? "Tinitingnan…"
                : "Checking…"
              : fil
                ? "Na-verify ko na ang email"
                : "I've verified my email"}
          </span>
          {!isSigningIn && <CheckCircle2 size={17} aria-hidden="true" />}
        </button>
        <button
          type="button"
          className="outline-btn authv-outline-btn"
          data-testid="auth_verify_resend_btn"
          disabled={isSigningIn}
          onClick={() => void handleResend()}
        >
          <RefreshCw size={15} aria-hidden="true" />
          {fil ? "Ipadala muli ang verification email" : "Resend verification email"}
        </button>
        <button
          type="button"
          className="authv-link-btn"
          style={{ alignSelf: "center" }}
          data-testid="auth_verify_signout_btn"
          disabled={isSigningIn}
          onClick={() => void handleSignOut()}
        >
          <LogOut size={14} aria-hidden="true" />
          {fil ? "Gumamit ng ibang account" : "Use a different account"}
        </button>
      </div>
    </section>
  );
};
