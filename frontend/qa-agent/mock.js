import { assertionIds, drift, evidenceIds, ids, originalName, regression, renamedName, steps } from "./policy.js";

export function mockProvider() {
  const responses = {
    design: { cases: ids.map((id) => ({ id, requirement: "AUTH-01", risk: "high",
      fixture: "synthetic_registered_user", precondition: "signed_out", steps, assertions: assertionIds, evidence: evidenceIds })) },
    analysis: { findings: [
      { id: drift, classification: "locator_drift", confidence: 0.99, evidence: `initial:${drift}`, alternative: "product_defect" },
      { id: regression, classification: "product_defect", confidence: 0.99, evidence: `initial:${regression}`, alternative: "environment_failure" },
    ] },
    healing: { id: drift, step: "clickFormSubmit", role: "button", from: originalName, to: renamedName, assertions: assertionIds },
    revalidation: { repair: "verified", defect: "still_failing", scope: "controlled_chromium_demo",
      repairEvidence: `revalidation:${drift}`, defectEvidence: `revalidation:${regression}` },
  };
  return { model: "deterministic mock", attempts: [], remaining: () => null,
    ask: async ({ stage, validate }) => validate(structuredClone(responses[stage])) };
}
