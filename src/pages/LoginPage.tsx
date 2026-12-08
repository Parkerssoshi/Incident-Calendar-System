import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Mail,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { ApiError, authApi } from "../lib/api";

export function LoginPage() {
  const { user, loading, setUser } = useAuth();
  const navigate = useNavigate();

  const [step, setStep] = useState<"email" | "otp">("email");
  const [email, setEmail] = useState("");
  const [digits, setDigits] = useState<string[]>(["", "", "", "", "", ""]);
  const [cooldown, setCooldown] = useState(0);
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const otpRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (cooldown <= 0) {
      return;
    }
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  if (!loading && user) {
    return <Navigate to="/calendar" replace />;
  }

  async function requestOtpForEmail(targetEmail: string) {
    setError(null);
    setInfoMessage(null);
    setSubmitting(true);
    try {
      const res = await authApi.requestOtp(targetEmail);
      setStep("otp");
      setCooldown(res.cooldownSeconds || 60);
      setDevOtp(res.devOtp ?? null);
      setInfoMessage(`ส่งรหัส OTP 6 หลักไปยัง ${targetEmail.trim().toLowerCase()} แล้ว`);
      setDigits(["", "", "", "", "", ""]);
      window.setTimeout(() => {
        otpRefs.current[0]?.focus();
      }, 40);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        const data = err.data as { retryAfterSeconds?: number } | null;
        if (
          err.status === 429 &&
          data &&
          typeof data.retryAfterSeconds === "number"
        ) {
          setCooldown(data.retryAfterSeconds);
        }
      } else {
        setError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาลองใหม่");
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleEmailSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    const normalized = email.trim().toLowerCase();
    if (!normalized) {
      setError("กรุณากรอกอีเมล");
      return;
    }
    setEmail(normalized);
    await requestOtpForEmail(normalized);
  }

  async function submitOtpCode(code: string) {
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await authApi.verifyOtp(email.trim().toLowerCase(), code);
      setUser(res.user);
      navigate("/calendar", { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("ไม่สามารถยืนยัน OTP ได้ กรุณาลองใหม่");
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleOtpSubmit(e: FormEvent) {
    e.preventDefault();
    const code = digits.join("");
    if (!/^\d{6}$/.test(code)) {
      setError("กรุณากรอกรหัส OTP ให้ครบ 6 หลัก");
      return;
    }
    await submitOtpCode(code);
  }

  function handleDigitChange(index: number, rawValue: string) {
    const cleaned = rawValue.replace(/\D/g, "");
    if (!cleaned) {
      setDigits((prev) => {
        const next = [...prev];
        next[index] = "";
        return next;
      });
      return;
    }

    if (cleaned.length > 1) {
      // Support mobile/autofill multi-char insertion in any box
      const chars = cleaned.slice(0, 6).split("");
      const next = ["", "", "", "", "", ""];
      chars.forEach((ch, idx) => {
        next[idx] = ch;
      });
      setDigits(next);
      const focusIdx = Math.min(chars.length, 5);
      otpRefs.current[focusIdx]?.focus();
      return;
    }

    setDigits((prev) => {
      const next = [...prev];
      next[index] = cleaned;
      return next;
    });

    if (index < 5) {
      otpRefs.current[index + 1]?.focus();
    }
  }

  function handleDigitKeyDown(index: number, e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace") {
      if (digits[index]) {
        setDigits((prev) => {
          const next = [...prev];
          next[index] = "";
          return next;
        });
      } else if (index > 0) {
        otpRefs.current[index - 1]?.focus();
      }
    } else if (e.key === "ArrowLeft" && index > 0) {
      e.preventDefault();
      otpRefs.current[index - 1]?.focus();
    } else if (e.key === "ArrowRight" && index < 5) {
      e.preventDefault();
      otpRefs.current[index + 1]?.focus();
    }
  }

  function handleOtpPaste(e: ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "");
    if (!pasted) {
      return;
    }
    e.preventDefault();
    const chars = pasted.slice(0, 6).split("");
    const next = ["", "", "", "", "", ""];
    chars.forEach((ch, idx) => {
      next[idx] = ch;
    });
    setDigits(next);
    const targetIdx = Math.min(chars.length, 6) - 1;
    if (targetIdx >= 0) {
      otpRefs.current[targetIdx]?.focus();
    }
  }

  function handleFillDevOtp() {
    if (!devOtp || !/^\d{6}$/.test(devOtp)) return;
    setDigits(devOtp.split(""));
    otpRefs.current[5]?.focus();
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-50 via-blue-50/40 to-slate-100 p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-xl shadow-slate-200/60 sm:p-8">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-sm">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">Incident Calendar</h1>
          <p className="mt-1 text-sm text-slate-500">
            เข้าสู่ระบบด้วย Email OTP (เฉพาะผู้ใช้งานที่ได้รับอนุญาต)
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {infoMessage && (
          <div
            role="status"
            className="mb-4 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-800"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{infoMessage}</span>
          </div>
        )}

        {step === "email" ? (
          <form onSubmit={handleEmailSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="block text-sm font-medium text-slate-700"
              >
                อีเมลผู้ใช้งาน <span className="text-red-600">*</span>
              </label>
              <div className="relative mt-1.5">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  required
                  autoFocus
                  autoComplete="email"
                  spellCheck={false}
                  autoCapitalize="none"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <KeyRound className="h-4 w-4" />
              <span>{submitting ? "กำลังส่งรหัส OTP..." : "ส่งรหัส OTP"}</span>
            </button>
          </form>
        ) : (
          <form onSubmit={handleOtpSubmit} className="space-y-5">
            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
              <span className="truncate font-medium text-slate-800">{email}</span>
              <button
                type="button"
                onClick={() => {
                  setStep("email");
                  setError(null);
                  setInfoMessage(null);
                  setDevOtp(null);
                }}
                className="inline-flex shrink-0 items-center gap-1 font-semibold text-blue-600 hover:text-blue-700"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>เปลี่ยนอีเมล</span>
              </button>
            </div>

            {devOtp && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <Sparkles className="h-4 w-4 text-amber-600" />
                    <span>Dev Mode OTP: {devOtp}</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleFillDevOtp}
                    className="rounded-lg bg-amber-600 px-2.5 py-1 font-semibold text-white hover:bg-amber-700"
                  >
                    กรอกอัตโนมัติ
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-amber-700">
                  แสดงเฉพาะใน Local Dev Console Mode เท่านั้น
                </p>
              </div>
            )}

            <fieldset>
              <legend className="mb-2 block text-center text-sm font-medium text-slate-700">
                กรอกรหัส OTP 6 หลัก (รองรับการวาง Paste)
              </legend>
              <div className="grid grid-cols-6 gap-2">
                {digits.map((digit, index) => (
                  <input
                    key={index}
                    ref={(el) => {
                      otpRefs.current[index] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    autoComplete={index === 0 ? "one-time-code" : "off"}
                    aria-label={`รหัส OTP หลักที่ ${index + 1}`}
                    value={digit}
                    onChange={(e) => handleDigitChange(index, e.target.value)}
                    onKeyDown={(e) => handleDigitKeyDown(index, e)}
                    onPaste={handleOtpPaste}
                    className="h-12 w-full rounded-xl border border-slate-300 bg-white text-center text-lg font-bold text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                ))}
              </div>
            </fieldset>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? "กำลังตรวจสอบ..." : "ยืนยันและเข้าสู่ระบบ"}
            </button>

            <div className="text-center text-xs text-slate-500">
              {cooldown > 0 ? (
                <span>ส่งรหัส OTP ใหม่ได้ในอีก {cooldown} วินาที</span>
              ) : (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void requestOtpForEmail(email)}
                  className="font-semibold text-blue-600 hover:text-blue-700 disabled:opacity-60"
                >
                  ส่งรหัส OTP อีกครั้ง
                </button>
              )}
            </div>
          </form>
        )}
      </div>
    </main>
  );
}
