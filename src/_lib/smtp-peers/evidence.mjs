export function provided(component, explanation, source, references = []) {
  return { status: "provided", label: "Provided", component, explanation, source, references };
}

export function external(component, explanation, source) {
  return { status: "external", label: "Handled elsewhere", component, explanation, source };
}

export function open(component, explanation, source) {
  return { status: "open", label: "Unverified", component, explanation, source };
}
