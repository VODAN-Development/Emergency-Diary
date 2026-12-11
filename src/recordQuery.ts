import type { Bindings } from "@comunica/types";
import { FIELDS, LEGACY_CATEGORY, RDF_TYPE, VICTIM_CLASSES, nodeIri, type FieldName } from "./cdmTerms";
import type { RefugeeData } from "./comunicaQuery";

// The SPARQL variables the NGO dashboard reads from one record, and the field
// each one comes from.
const QUERY_VARIABLES = {
  country: "country",
  town: "town",
  nationality: "nationality",
  locationType: "locationType",
  accommodation: "accommodation",
  accommodationNeeds: "accommodationNeeds",
  age: "victimAge",
  numberOfVictims: "numberOfVictims",
  recordDate: "recordDate",
  state: "state",
  village: "village",
  locationName: "locationName",
  captivityStatus: "captivityStatus",
  gender: "victimGender",
  helpReasons: "helpReasons",
  evidenceUrls: "evidenceUrls",
  trauma: "trauma",
  healthStatus: "healthStatus",
  CaptivityDetail: "CaptivityDetail",
} as const satisfies Record<string, FieldName>;

export const RECORD_QUERY_VARIABLES = [...Object.keys(QUERY_VARIABLES), "victimCategory"];

// SELECT clause and graph patterns for one record file. Every value is
// optional. A record is read in the central CDM format or, if its owner has
// not logged in since the change, in the earlier format.
export function recordSelect(): string {
  return RECORD_QUERY_VARIABLES.map((v) => `?${v}`).join(" ");
}

export function recordPatterns(fileUrl: string): string {
  const iri = (node: Parameters<typeof nodeIri>[1]) => `<${nodeIri(fileUrl, node)}>`;
  const patterns = Object.entries(QUERY_VARIABLES).map(([variable, field]) => {
    const term = FIELDS[field];
    return `OPTIONAL { { ${iri(term.node)} <${term.predicate}> ?${variable} . }
      UNION { ${iri(term.legacyNode)} <${term.legacyPredicate}> ?${variable} . } }`;
  });
  patterns.push(`OPTIONAL {
      { ${iri("victim")} <${RDF_TYPE}> <${VICTIM_CLASSES.Group}> . BIND("Group" AS ?victimCategory) }
      UNION { ${iri("victim")} <${RDF_TYPE}> <${VICTIM_CLASSES.Individual}> . BIND("Individual" AS ?victimCategory) }
      UNION { ${iri("victim")} <${LEGACY_CATEGORY}> ?victimCategory . } }`);
  return patterns.join("\n    ");
}

const toInt = (binding: Bindings, name: string) => {
  const literal = binding.get(name);
  return literal ? parseInt(literal.value, 10) : undefined;
};

export function bindingToRefugeeData(binding: Bindings): RefugeeData {
  const text = (name: string) => binding.get(name)?.value;
  return {
    country: text("country"),
    town: text("town"),
    nationality: text("nationality"),
    locationType: text("locationType"),
    accommodation: text("accommodation"),
    accommodationNeeds: text("accommodationNeeds"),
    age: toInt(binding, "age"),
    numberOfVictims: toInt(binding, "numberOfVictims"),
    recordDate: text("recordDate"),
    victimCategory: text("victimCategory"),
    state: text("state"),
    village: text("village"),
    locationName: text("locationName"),
    captivityStatus: text("captivityStatus"),
    gender: text("gender"),
    helpReasons: text("helpReasons"),
    evidenceUrls: text("evidenceUrls"),
    trauma: text("trauma"),
    healthStatus: text("healthStatus"),
    CaptivityDetail: text("CaptivityDetail"),
  };
}

// Escapes a value typed in the NGO dashboard for use in a SPARQL string literal.
export function sparqlString(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\r/g, "\\r")}"`;
}
