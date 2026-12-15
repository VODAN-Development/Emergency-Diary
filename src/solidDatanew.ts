import * as $rdf from "rdflib";
import { solidFetch } from "./auth";
import SHACLValidator from "rdf-validate-shacl";
import datasetFactory from "@rdfjs/dataset";
import dataFactory from "@rdfjs/data-model";
import type { BlankNode, Quad_Object } from "@rdfjs/types";
import {
  CLASSES,
  FIELDS,
  LEGACY_CATEGORY,
  LEGACY_RECORD_CLASS,
  LINKS,
  RDF_TYPE,
  RECORD_LOCATION_CATEGORY,
  VICTIM_CLASSES,
  XSD,
  nodeIri,
  type FieldName,
} from "./cdmTerms";

const EMERGENCY_FILE = "private/emergency.ttl";
const NGO_LIST_FILE = "private/ngoList.ttl";

export type EmergencyData = {
  recordId: string;
  recordDate: string;
  victimId: string;
  victimCategory: string;
  numberOfVictims: string;
  nationality: string;
  victimGender: string;
  victimAge: string;
  groupNationalities: string;
  groupGenders: string;
  groupAges: string;
  country: string;
  state: string;
  town: string;
  village: string;
  latitude: string;
  longitude: string;
  locationId: string;
  locationName: string;
  locationType: string;
  situationDescription: string;
  accommodation: string;
  accommodationNeeds: string;
  needsDescription: string;
  captivityStatus: string;
  helpReasons: string;
  extraInfo: string;
  contactPhoneSelf: string;
  contactPhoneTrusted: string;
  contactMessenger: string;
  contactOtherHandles: string;
  contactRequest: string;
  gps: string;
  evidenceUrls: string;
  trauma: string;
  CaptivityDetail: string;
  healthStatus: string;
};

// "central": stored with the HDS Centralized CDM (public/hds/hds-cdm.ttl) and
// the Emergency Diary extension (public/ed-cdm.ttl).
// "legacy": saved by an earlier version of the app, with its own namespace.
export type RecordFormat = "central" | "legacy";

// Rebuild rdflib statements as RDF/JS quads in the default graph. Both the
// data and shapes are graphs; rdflib's parser document graph is not data here.
function toDataset(...stores: $rdf.IndexedFormula[]) {
  const dataset = datasetFactory.dataset();
  const rdfFirst = dataFactory.namedNode("http://www.w3.org/1999/02/22-rdf-syntax-ns#first");
  const rdfRest = dataFactory.namedNode("http://www.w3.org/1999/02/22-rdf-syntax-ns#rest");
  const rdfNil = dataFactory.namedNode("http://www.w3.org/1999/02/22-rdf-syntax-ns#nil");
  for (const store of stores) {
    // Blank node labels are only unique within one parsed document.
    const blankNodes = new Map<string, BlankNode>();
    const convert = (term: $rdf.Node): Quad_Object => {
      switch (term.termType) {
        case "NamedNode": return dataFactory.namedNode(term.value);
        case "BlankNode": {
          let node = blankNodes.get(term.value);
          if (!node) {
            node = dataFactory.blankNode();
            blankNodes.set(term.value, node);
          }
          return node;
        }
        case "Literal": {
          if (!$rdf.isLiteral(term)) throw new Error("Invalid RDF literal.");
          return dataFactory.literal(term.value,
            term.language || dataFactory.namedNode(term.datatype.value));
        }
        case "Collection": {
          if (!$rdf.isCollection(term)) throw new Error("Invalid RDF collection.");
          // rdflib uses Collection terms for Turtle lists; SHACL sh:in needs
          // standard RDF first/rest quads instead.
          let head: Quad_Object = rdfNil;
          for (const item of [...term.elements].reverse()) {
            const node = dataFactory.blankNode();
            dataset.add(dataFactory.quad(node, rdfFirst, convert(item)));
            dataset.add(dataFactory.quad(node, rdfRest, head));
            head = node;
          }
          return head;
        }
        default: throw new Error(`Unsupported RDF term: ${term.termType}`);
      }
    };
    for (const statement of store.statements) {
      const subject = convert(statement.subject);
      if (subject.termType !== "NamedNode" && subject.termType !== "BlankNode") {
        throw new Error("Invalid RDF subject.");
      }
      dataset.add(dataFactory.quad(subject,
        dataFactory.namedNode(statement.predicate.value), convert(statement.object)));
    }
  }
  return dataset;
}

async function fetchTurtle(path: string, what: string): Promise<$rdf.IndexedFormula> {
  const response = await fetch(path);
  if (!response.ok) {
    throw new Error(`Could not load ${what}: ${response.status} ${response.statusText}`);
  }
  const text = await response.text();
  const store = $rdf.graph();
  try {
    $rdf.parse(text, store, window.location.origin + path, "text/turtle");
  } catch (error) {
    throw new Error(`Could not parse ${what}.`, { cause: error });
  }
  return store;
}

const SH_NODE_SHAPE = $rdf.sym("http://www.w3.org/ns/shacl#NodeShape");
const REQUIRED_SHAPES = [
  // Emergency Diary shapes (public/shapes.ttl)
  ...["Record", "Situation", "Victim", "Location"].map(
    (name) => `https://vodan-development.github.io/Emergency-Diary/shapes.ttl#${name}Shape`),
  // Central CDM shapes (public/hds/hds-cdm-shapes.ttl)
  ...["RecordShape", "IncidentShape", "LocationAssertionShape", "VictimGroupShape", "PersonShape"].map(
    (name) => `https://github.com/VODAN-Development/HDS-Centralized-Common-Data-Model#${name}`),
];

// Checks the record against the Emergency Diary shapes and the central CDM's
// shapes. The central CDM itself is added to the data graph, because its
// shapes check classes through rdfs:subClassOf and location categories
// through skos:inScheme.
async function validateData(store: $rdf.IndexedFormula): Promise<void> {
  const [shapesStore, centralShapes, centralCdm] = await Promise.all([
    fetchTurtle("/shapes.ttl", "SHACL shapes"),
    fetchTurtle("/hds/hds-cdm-shapes.ttl", "the central CDM's SHACL shapes"),
    fetchTurtle("/hds/hds-cdm.ttl", "the central CDM"),
  ]);
  // An empty or unrelated Turtle document must not silently disable validation.
  const rdfType = $rdf.sym(RDF_TYPE);
  for (const shape of REQUIRED_SHAPES) {
    if (!shapesStore.holds($rdf.sym(shape), rdfType, SH_NODE_SHAPE) &&
        !centralShapes.holds($rdf.sym(shape), rdfType, SH_NODE_SHAPE)) {
      throw new Error(`Missing SHACL shape: ${shape.split("#").pop()}.`);
    }
  }

  const validator = new SHACLValidator(toDataset(shapesStore, centralShapes));
  const report = await validator.validate(toDataset(store, centralCdm));
  if (!report.conforms) {
    const messages = report.results.flatMap((result) => {
      const messages = result.message.map((message) => message.value);
      return messages.length ? messages : [`Invalid value for ${result.path?.value || result.focusNode.value}.`];
    });
    throw new Error(`Validation failed:\n${[...new Set(messages)].map((message) => `- ${message}`).join("\n")}`);
  }
}

// The form stores a calendar date. Preserve it as midnight UTC for the
// modification time. The validator's datatype library does not reject every
// impossible calendar date/time, so check the lexical value before creating a
// typed literal too.
function recordTimestamp(value: string): string {
  if (!value.trim()) return ""; // SHACL reports the missing required value.
  const timestamp = /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00Z` : value;
  const match = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:0\d|1[0-3]):[0-5]\d|[+-]14:00)?$/.exec(timestamp);
  const calendarDate = match ? new Date(`${match[1]}T00:00:00Z`) : null;
  if (!calendarDate || !Number.isFinite(calendarDate.getTime()) ||
      calendarDate.toISOString().slice(0, 10) !== match?.[1]) {
    throw new Error("Validation failed:\n- Record must have a valid updated timestamp (xsd:dateTime).");
  }
  return timestamp;
}

// Builds the record graph. Exported for tests.
export function buildRecordGraph(fileUrl: string, data: EmergencyData): $rdf.IndexedFormula {
  const store = $rdf.graph();
  const node = (name: "record" | "victim" | "location" | "situation") => $rdf.sym(nodeIri(fileUrl, name));
  const type = $rdf.sym(RDF_TYPE);
  const record = node("record");
  const situation = node("situation");
  const victim = node("victim");
  const location = node("location");

  store.add(record, type, $rdf.sym(CLASSES.record));
  store.add(record, $rdf.sym(LINKS.describesIncident), situation);
  store.add(situation, type, $rdf.sym(CLASSES.situation));
  store.add(situation, $rdf.sym(LINKS.involves), victim);
  store.add(situation, $rdf.sym(LINKS.hasLocation), location);
  store.add(location, type, $rdf.sym(CLASSES.location));
  store.add(location, $rdf.sym(LINKS.locationType), $rdf.sym(RECORD_LOCATION_CATEGORY));

  // The category is the class of the victim. Any other value gets no class,
  // and the shapes report "Category must be Individual or Group."
  const victimClass = VICTIM_CLASSES[data.victimCategory as keyof typeof VICTIM_CLASSES];
  if (victimClass) {
    store.add(victim, type, $rdf.sym(victimClass));
    store.add(victim, $rdf.sym(LINKS.actorType), $rdf.lit("victim"));
  }

  for (const [field, term] of Object.entries(FIELDS) as [FieldName, (typeof FIELDS)[FieldName]][]) {
    const raw = data[field] ?? "";
    const value = field === "recordDate" ? recordTimestamp(raw) : raw;
    if (!value.trim()) continue;
    const literal = "datatype" in term
      ? $rdf.literal(value.trim(), $rdf.sym(XSD + term.datatype))
      : $rdf.lit(value);
    store.add(node(term.node), $rdf.sym(term.predicate), literal);
  }

  // A group's size is its number of victims.
  if (victimClass === VICTIM_CLASSES.Group && data.numberOfVictims.trim()) {
    store.add(victim, $rdf.sym(LINKS.groupSize),
      $rdf.literal(data.numberOfVictims.trim(), $rdf.sym(XSD + "integer")));
  }
  return store;
}

export async function saveEmergencyData(
  podBaseUrl: string,
  data: EmergencyData,
): Promise<string> {
  const fileUrl = `${podBaseUrl}${EMERGENCY_FILE}`;
  const store = buildRecordGraph(fileUrl, data);

  // VALIDATE
  await validateData(store);

  const serialized = $rdf.serialize(null, store, fileUrl, "text/turtle");

  const response = await solidFetch(fileUrl, {
    method: "PUT",
    headers: {
      "Content-Type": "text/turtle",
    },
    body: serialized,
  });

  if (!response.ok) {
    throw new Error(`Failed to save: ${response.status} ${response.statusText}`);
  }

  return fileUrl;
}

export async function loadEmergencyData(
  podBaseUrl: string,
): Promise<EmergencyData | null> {
  return loadEmergencyDataFromUrl(`${podBaseUrl}${EMERGENCY_FILE}`);
}

// Reads the same emergency-record shape from an arbitrary file URL, so
// callers migrating data away from an older location (e.g. a legacy
// `public/emergency.ttl`) can parse it before it is rewritten under its new,
// private URL (the record's internal node IRIs are rooted at `fileUrl`, so
// they must match where the data is actually being read from).
export async function loadEmergencyDataFromUrl(
  fileUrl: string,
): Promise<EmergencyData | null> {
  return (await loadEmergencyRecordFromUrl(fileUrl))?.data ?? null;
}

export async function loadEmergencyRecordFromUrl(
  fileUrl: string,
): Promise<{ data: EmergencyData; format: RecordFormat } | null> {
  let ttlContent: string;
  try {
    const response = await solidFetch(fileUrl);
    if (!response.ok) {
      return null;
    }
    ttlContent = await response.text();
  } catch {
    return null;
  }

  const store = $rdf.graph();
  try {
    $rdf.parse(ttlContent, store, fileUrl, "text/turtle");
  } catch (error) {
    console.error("Failed to parse RDF:", error);
    return null;
  }
  return readRecordGraph(store, fileUrl);
}

// Reads a record in either format. Exported for tests.
export function readRecordGraph(
  store: $rdf.IndexedFormula,
  fileUrl: string,
): { data: EmergencyData; format: RecordFormat } {
  const node = (name: "record" | "victim" | "location" | "situation") => $rdf.sym(nodeIri(fileUrl, name));
  const type = $rdf.sym(RDF_TYPE);
  const isLegacy = store.holds(node("record"), type, $rdf.sym(LEGACY_RECORD_CLASS)) &&
    !store.holds(node("record"), type, $rdf.sym(CLASSES.record));
  const format: RecordFormat = isLegacy ? "legacy" : "central";

  const data = emptyEmergencyData();
  for (const [field, term] of Object.entries(FIELDS) as [FieldName, (typeof FIELDS)[FieldName]][]) {
    const value = isLegacy
      ? store.any(node(term.legacyNode), $rdf.sym(term.legacyPredicate), null)
      : store.any(node(term.node), $rdf.sym(term.predicate), null);
    data[field] = value?.value || "";
  }
  data.recordDate = data.recordDate.split("T")[0];

  if (isLegacy) {
    data.victimCategory = store.any(node("victim"), $rdf.sym(LEGACY_CATEGORY), null)?.value || "";
  } else if (store.holds(node("victim"), type, $rdf.sym(VICTIM_CLASSES.Group))) {
    data.victimCategory = "Group";
  } else if (store.holds(node("victim"), type, $rdf.sym(VICTIM_CLASSES.Individual))) {
    data.victimCategory = "Individual";
  }

  data.gps = data.latitude && data.longitude ? `${data.latitude}, ${data.longitude}` : "";
  return { data, format };
}

// Rewrites a record saved by an earlier version of the app in the central CDM
// format, at the same URL, so its access rules stay as they are. If the old
// record does not pass validation, it is left unchanged and can still be read.
export async function upgradeEmergencyRecord(podBaseUrl: string): Promise<boolean> {
  const loaded = await loadEmergencyRecordFromUrl(`${podBaseUrl}${EMERGENCY_FILE}`);
  if (!loaded || loaded.format !== "legacy") return false;
  await saveEmergencyData(podBaseUrl, loaded.data);
  return true;
}

export async function saveNgoList(
  podBaseUrl: string,
  ngos: string[],
): Promise<string> {
  const fileUrl = `${podBaseUrl}${NGO_LIST_FILE}`;
  const store = $rdf.graph();

  const listNode = $rdf.sym(`${fileUrl}#ngoList`);
  const RDF_TYPE = $rdf.sym("http://www.w3.org/1999/02/22-rdf-syntax-ns#type");
  const HAS_NGO = $rdf.sym("http://example.org/ns/hasNGO");

  store.add(listNode, RDF_TYPE, $rdf.sym("http://example.org/ns/NgoList"));

  ngos.forEach((ngoLabel) => {
    store.add(listNode, HAS_NGO, $rdf.literal(ngoLabel));
  });

  const serialized = $rdf.serialize(null, store, fileUrl, "text/turtle");

  const response = await solidFetch(fileUrl, {
    method: "PUT",
    headers: {
      "Content-Type": "text/turtle",
    },
    body: serialized,
  });

  if (!response.ok) {
    throw new Error(`Failed to save NGO list: ${response.status} ${response.statusText}`);
  }

  return fileUrl;
}

export async function loadNgoList(
  podBaseUrl: string,
): Promise<string[] | null> {
  return loadNgoListFromUrl(`${podBaseUrl}${NGO_LIST_FILE}`);
}

// Same as `loadNgoList`, but for an arbitrary file URL - lets migration code
// read a legacy `public/ngoList.ttl` using its own (old) URL as the base IRI,
// which is what its internal `#ngoList` node is actually rooted at.
export async function loadNgoListFromUrl(
  fileUrl: string,
): Promise<string[] | null> {
  let ttlContent: string;
  try {
    const response = await solidFetch(fileUrl);
    if (!response.ok) {
      // No list saved yet is an empty list; any other failure is "unknown".
      return response.status === 404 ? [] : null;
    }
    ttlContent = await response.text();
  } catch {
    return null;
  }

  const store = $rdf.graph();
  try {
    $rdf.parse(ttlContent, store, fileUrl, "text/turtle");
  } catch (error) {
    console.error("Failed to parse NGO list RDF:", error);
    return null;
  }

  const listNode = $rdf.sym(`${fileUrl}#ngoList`);
  const HAS_NGO = $rdf.sym("http://example.org/ns/hasNGO");

  const ngos = store.each(listNode, HAS_NGO, null).map((ngo) => ngo.value);

  return ngos;
}

function parseEvidenceUrls(value: string): string[] {
  return value
    .split(";")
    .map((u) => u.trim())
    .filter(Boolean);
}

// Pure merge so callers (upload, migration, the form's Save button) can
// combine whatever is already on the Pod with whatever they themselves know
// about, without ever dropping a URL neither side mentioned.
export function mergeEvidenceUrls(
  existing: string,
  additional: string[],
): string {
  const merged = Array.from(
    new Set([...parseEvidenceUrls(existing), ...additional.filter(Boolean)]),
  );
  return merged.join("; ");
}

function emptyEmergencyData(): EmergencyData {
  return {
    recordId: "",
    recordDate: "",
    victimId: "",
    victimCategory: "",
    numberOfVictims: "",
    nationality: "",
    victimGender: "",
    victimAge: "",
    groupNationalities: "",
    groupGenders: "",
    groupAges: "",
    country: "",
    state: "",
    town: "",
    village: "",
    latitude: "",
    longitude: "",
    locationId: "",
    locationName: "",
    locationType: "",
    situationDescription: "",
    accommodation: "",
    accommodationNeeds: "",
    needsDescription: "",
    captivityStatus: "",
    helpReasons: "",
    extraInfo: "",
    contactPhoneSelf: "",
    contactPhoneTrusted: "",
    contactMessenger: "",
    contactOtherHandles: "",
    contactRequest: "",
    gps: "",
    evidenceUrls: "",
    trauma: "",
    CaptivityDetail: "",
    healthStatus: "",
  };
}

/**
 * Ensures every URL in `urlsToKeep` ends up in the record's evidenceUrls,
 * without touching any existing entry that isn't in `dropUrls` - so an
 * upload or a migration step can never clobber evidence links a user
 * hasn't saved over themselves (merge, not replace). Creates a minimal
 * record if none exists yet, rather than silently dropping the URLs.
 */
export async function ensureEvidenceUrlsPresent(
  podBaseUrl: string,
  urlsToKeep: string[],
  dropUrls: string[] = [],
): Promise<void> {
  const existing = await loadEmergencyData(podBaseUrl);
  const base = existing ?? emptyEmergencyData();

  const survivors = parseEvidenceUrls(base.evidenceUrls).filter(
    (u) => !dropUrls.includes(u),
  );
  const mergedStr = mergeEvidenceUrls(survivors.join("; "), urlsToKeep);

  if (mergedStr === base.evidenceUrls) {
    return;
  }

  await saveEmergencyData(podBaseUrl, { ...base, evidenceUrls: mergedStr });
}
