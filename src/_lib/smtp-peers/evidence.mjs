export function provided(component, explanation, source, references = []) {
  return { status: "provided", label: "Provided", component, explanation, source, references };
}

export function external(component, explanation, source, references = []) {
  return { status: "external", label: "Handled elsewhere", component, explanation, source, references };
}

// A built-in setting can satisfy the policy once enabled, while the default-behavior check earns no point.
export function optIn(component, explanation, source, references = []) {
  return { status: "opt-in", label: "Opt-in", component, explanation, source, references };
}

export function open(component, explanation, source, references = []) {
  return { status: "open", label: "Unverified", component, explanation, source, references };
}

export function pipelineEvidence({ status, label = "SMTP command path", text, source, references }) {
  return { provided, external, open }[status](label, text, source, references);
}
