import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { AgentError } from "./quota.js";

export const drift = "QA-LOGIN-01";
export const regression = "QA-LOGIN-02";
export const control = "QA-LOGIN-CONTROL";
export const ids = [drift, regression];
export const originalName = "Login";
export const renamedName = "Sign in";
export const steps = ["openLogin", "fillSyntheticAccount", "clickFormSubmit", "verifyLoginOutcome"];
export const evidenceIds = ["screenshot", "formSemantics", "loginHttpStatus"];
export const assertions = Object.freeze({
  loginHttp200: "POST /user/auth/login returns HTTP 200",
  homePath: "The browser navigates to /",
  hostingVisible: "The signed-in My Hosting control is visible",
});
export const assertionIds = Object.keys(assertions);
const classes = ["locator_drift", "product_defect", "environment_failure", "flaky_or_inconclusive", "unknown"];
const alternatives = ["product_defect", "locator_drift", "environment_failure", "flaky_or_inconclusive", "none"];

const object = (properties) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
const choice = (...values) => ({ type: "string", enum: values });
const array = (items, size) => ({ type: "array", items, minItems: size, maxItems: size });
export const schemas = {
  design: object({ cases: array(object({
    id: choice(...ids), requirement: choice("AUTH-01"), risk: choice("high"),
    fixture: choice("synthetic_registered_user"), precondition: choice("signed_out"),
    steps: array(choice(...steps), steps.length),
    assertions: array(choice(...assertionIds), assertionIds.length),
    evidence: array(choice(...evidenceIds), evidenceIds.length),
  }), 2) }),
  analysis: object({ findings: array(object({
    id: choice(...ids), classification: choice(...classes), confidence: { type: "number", minimum: 0, maximum: 1 },
    evidence: choice(...ids.map((id) => `initial:${id}`)), alternative: choice(...alternatives),
  }), 2) }),
  healing: object({ id: choice(drift), step: choice("clickFormSubmit"), role: choice("button"),
    from: choice(originalName), to: choice(renamedName), assertions: array(choice(...assertionIds), assertionIds.length),
  }),
  revalidation: object({ repair: choice("verified", "unverified"), defect: choice("still_failing", "unverified"),
    scope: choice("controlled_chromium_demo"),
    repairEvidence: choice(`revalidation:${drift}`), defectEvidence: choice(`revalidation:${regression}`),
  }),
};

export function validateShape(value, schema) {
  let valid;
  switch (schema.type) {
  case "object":
    valid = value && typeof value === "object" && !Array.isArray(value) &&
      isDeepStrictEqual(Object.keys(value).sort(), [...schema.required].sort());
    if (valid) Object.entries(schema.properties).forEach(([key, property]) => validateShape(value[key], property));
    break;
  case "array":
    valid = Array.isArray(value) && value.length === schema.minItems;
    if (valid) value.forEach((item) => validateShape(item, schema.items));
    break;
  case "string":
    valid = schema.enum.includes(value);
    break;
  case "number":
    valid = Number.isFinite(value) && value >= schema.minimum && value <= schema.maximum;
    break;
  default:
    valid = false;
  }
  if (!valid) throw new AgentError("response_schema_rejected");
  return value;
}

function hasMembers(actual, required) {
  return isDeepStrictEqual([...actual].sort(), [...required].sort());
}

export function validateDesign(response) {
  validateShape(response, schemas.design);
  if (!hasMembers(response.cases.map(({ id }) => id), ids)) throw new AgentError("case_set_rejected");
  for (const item of response.cases) {
    if (!isDeepStrictEqual(item.steps, steps) || !hasMembers(item.assertions, assertionIds) ||
        !hasMembers(item.evidence, evidenceIds)) throw new AgentError("scenario_contract_rejected");
  }
  return { cases: response.cases.map((item) => ({ ...structuredClone(item),
    locator: { scope: "login form", role: "button", name: originalName, exact: true },
  })) };
}

export function validateAnalysis(response) {
  validateShape(response, schemas.analysis);
  if (!hasMembers(response.findings.map(({ id }) => id), ids) ||
      response.findings.some((item) => item.evidence !== `initial:${item.id}`)) {
    throw new AgentError("analysis_evidence_rejected");
  }
  return response;
}

export function classify(record, baseline) {
  if (!record || !baseline || record.failure === "infrastructure" || baseline.outcome !== "passed") {
    return "environment_failure";
  }
  if (record.outcome !== "failed") return "unknown";
  if (record.failure === "timeout") return "flaky_or_inconclusive";
  const form = record.form ?? {};
  if (record.failure === "locator" && record.loginRequests === 0 && record.status === null && form.sameSubmit && form.old === 0 &&
      form.replacement === 1 && form.submitCount === 1 && baseline.form.old === 1 && baseline.status === 200) {
    return "locator_drift";
  }
  if (record.failure === "assertion" && record.loginRequests === 1 && form.matched === 1 && record.status === 503 &&
      record.home === false && record.hosting === false && baseline.status === 200) return "product_defect";
  return "unknown";
}

const digest = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const protectedPlan = (plan) => ({ cases: plan.cases.map(({ locator, ...item }) => ({
  ...item, locator: { ...locator, name: "<locally approved name>" },
})) });

export function integrity(before, after) {
  const beforeHash = digest(protectedPlan(before));
  const afterHash = digest(protectedPlan(after));
  return { before: beforeHash, after: afterHash, unchanged: beforeHash === afterHash };
}

export function applyRepair(original, proposal, localClass, modelClass) {
  validateShape(proposal, schemas.healing);
  const target = original.cases.find(({ id }) => id === proposal.id);
  if (localClass !== "locator_drift" || modelClass !== localClass || !target ||
      target.locator.name !== proposal.from || !hasMembers(proposal.assertions, target.assertions)) {
    throw new AgentError("repair_policy_blocked");
  }
  const plan = structuredClone(original);
  plan.cases.find(({ id }) => id === proposal.id).locator.name = proposal.to;
  const check = integrity(original, plan);
  if (!check.unchanged) throw new AgentError("plan_integrity_failed");
  return { plan, check, diff: `--- original-plan.json\n+++ healed-plan.json\n@@ ${proposal.id} / clickFormSubmit @@\n- getByRole("button", {name: "${proposal.from}", exact: true})\n+ getByRole("button", {name: "${proposal.to}", exact: true})` };
}

export function assess(initial, rerun, repair, related) {
  const before = initial[drift];
  const after = rerun[drift];
  const protectedFailure = rerun[regression];
  const verified = Boolean(repair?.check.unchanged && before?.failure === "locator" &&
    after?.outcome === "passed" && after.status === 200 && after.home && after.hosting);
  const stillFailing = classify(protectedFailure, rerun[control]) === "product_defect";
  const controlsPass = initial[control]?.outcome === "passed" && rerun[control]?.outcome === "passed" &&
    related.length === 2 && related.every(({ passed, expected, exit, failed, skipped }) =>
    passed === expected && exit === 0 && failed === 0 && skipped === 0);
  return { verified, stillFailing, controlsPass, complete: verified && stillFailing && controlsPass };
}

export const contract = { requirement: "AUTH-01", cases: ids, precondition: "signed_out",
  fixture: "synthetic_registered_user", risk: "high", steps, oracle: assertions, evidence: evidenceIds };
