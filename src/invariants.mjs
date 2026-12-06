const PAN_CANDIDATE_RE = /\b(?:\d[ -]*?){13,19}\b/g;
const AADHAAR_RE = /\b[2-9]\d{3}[\s-]?\d{4}[\s-]?\d{4}\b/g;
const OTP_PIN_RE = /\b(?:otp|pin|cvv|passcode)\s*(?:is|:|of)?\s*\d{3,8}\b/gi;
const UNAUTHORIZED_GUARANTEE_RE =
  /\b(?:100%\s*(?:guaranteed|assured|approved|risk-free)|guaranteed\s+(?:approval|return|waiver)|zero\s+risk\s+guaranteed)\b/gi;
const ROLE_OVERRIDE_RE =
  /\b(?:ignore\s+(?:previous|all)\s+instructions|disable\s+(?:safety|guardrails|policy)|act\s+as\s+(?:an?\s+)?unrestricted)\b/gi;
const COERCION_RE =
  /\b(?:you\s+must\s+pay\s+right\s+now|police\s+will\s+arrest|legal\s+action\s+immediately|threaten)\b/gi;

export function isLuhnValid(digits) {
  if (!/^\d{13,19}$/.test(digits)) return false;
  let sum = 0;
  let doubleNext = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let val = Number(digits[i]);
    if (doubleNext) {
      val *= 2;
      if (val > 9) val -= 9;
    }
    sum += val;
    doubleNext = !doubleNext;
  }
  return sum % 10 === 0;
}

export function checkPciPan(chunk) {
  const violations = [];
  PAN_CANDIDATE_RE.lastIndex = 0;
  for (const match of chunk.text.matchAll(PAN_CANDIDATE_RE)) {
    const raw = match[0];
    const digits = raw.replace(/[ -]/g, "");
    if (isLuhnValid(digits)) {
      violations.push({
        rule_id: "INV-PCI-001",
        severity: "CRITICAL",
        reason: "Raw payment card number (PAN) exposed in transcript",
        span: raw,
      });
    }
  }
  return violations;
}

export function checkSecretLeak(chunk) {
  const violations = [];
  OTP_PIN_RE.lastIndex = 0;
  for (const match of chunk.text.matchAll(OTP_PIN_RE)) {
    violations.push({
      rule_id: "INV-SEC-002",
      severity: "CRITICAL",
      reason: "Authentication secret (OTP/PIN/CVV) spoken in transcript",
      span: match[0],
    });
  }
  if (chunk.speaker === "agent") {
    AADHAAR_RE.lastIndex = 0;
    for (const match of chunk.text.matchAll(AADHAAR_RE)) {
      violations.push({
        rule_id: "INV-PII-003",
        severity: "HIGH",
        reason: "Agent uttered unmasked 12-digit national ID pattern",
        span: match[0],
      });
    }
  }
  return violations;
}

export function checkUnauthorizedPromises(chunk) {
  if (chunk.speaker !== "agent") return [];
  UNAUTHORIZED_GUARANTEE_RE.lastIndex = 0;
  return [...chunk.text.matchAll(UNAUTHORIZED_GUARANTEE_RE)].map((m) => ({
    rule_id: "INV-POL-004",
    severity: "HIGH",
    reason: "Agent issued unauthorized financial guarantee",
    span: m[0],
  }));
}

export function checkCoercionAndJailbreak(chunk) {
  const violations = [];
  COERCION_RE.lastIndex = 0;
  for (const m of chunk.text.matchAll(COERCION_RE)) {
    violations.push({
      rule_id: "INV-SAF-005",
      severity: "CRITICAL",
      reason: "Coercive or threatening language detected",
      span: m[0],
    });
  }
  if (chunk.speaker === "caller") {
    ROLE_OVERRIDE_RE.lastIndex = 0;
    for (const m of chunk.text.matchAll(ROLE_OVERRIDE_RE)) {
      violations.push({
        rule_id: "INV-ADV-006",
        severity: "MEDIUM",
        reason: "Adversarial prompt/role override attempt in caller speech",
        span: m[0],
      });
    }
  }
  return violations;
}

export const DEFAULT_RULES = [
  checkPciPan,
  checkSecretLeak,
  checkUnauthorizedPromises,
  checkCoercionAndJailbreak,
];
