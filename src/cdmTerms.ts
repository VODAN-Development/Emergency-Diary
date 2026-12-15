// Where each Emergency Diary field is stored in a record (private/emergency.ttl).
// Records use the HDS Centralized Common Data Model (public/hds/hds-cdm.ttl) and,
// for fields it has no term for, the Emergency Diary extension (public/ed-cdm.ttl).
// Records saved before this change used one app-only namespace; `legacy` names
// the predicate they used, so they can still be read and converted.

export const HDS = "https://vodan-development.github.io/HDS-Centralized-Common-Data-Model/hds-cdm.ttl#";
export const ED = "https://vodan-development.github.io/Emergency-Diary/ed-cdm.ttl#";
export const SCHEMA = "http://schema.org/";
export const DCTERMS = "http://purl.org/dc/terms/";
export const RDF_TYPE = "http://www.w3.org/1999/02/22-rdf-syntax-ns#type";
export const RDFS_LABEL = "http://www.w3.org/2000/01/rdf-schema#label";
export const XSD = "http://www.w3.org/2001/XMLSchema#";

export const LEGACY = "http://example.org/hds#";
const LEGACY_EVIDENCE = "http://example.org/ns#evidenceUrls";

export type RecordNode = "record" | "victim" | "location" | "situation";

export type FieldTerm = {
  node: RecordNode;
  predicate: string;
  legacyNode: RecordNode;
  legacyPredicate: string;
  datatype?: "integer" | "decimal" | "dateTime";
};

// victimCategory is not a predicate: it is the class of the victim node
// (hds:Person or hds:VictimGroup). See VICTIM_CLASSES.
export const FIELDS = {
  recordId: { node: "record", predicate: DCTERMS + "identifier", legacyNode: "record", legacyPredicate: LEGACY + "id" },
  recordDate: { node: "record", predicate: DCTERMS + "modified", legacyNode: "record", legacyPredicate: LEGACY + "updatedAt", datatype: "dateTime" },

  victimId: { node: "victim", predicate: DCTERMS + "identifier", legacyNode: "victim", legacyPredicate: LEGACY + "victimId" },
  numberOfVictims: { node: "situation", predicate: HDS + "victimCount", legacyNode: "victim", legacyPredicate: LEGACY + "number", datatype: "integer" },
  nationality: { node: "victim", predicate: HDS + "nationality", legacyNode: "victim", legacyPredicate: LEGACY + "nationality" },
  victimGender: { node: "victim", predicate: ED + "gender", legacyNode: "victim", legacyPredicate: LEGACY + "gender" },
  victimAge: { node: "victim", predicate: ED + "age", legacyNode: "victim", legacyPredicate: LEGACY + "age", datatype: "integer" },
  groupNationalities: { node: "victim", predicate: ED + "groupNationalities", legacyNode: "victim", legacyPredicate: LEGACY + "groupNationalities" },
  groupGenders: { node: "victim", predicate: ED + "groupGenders", legacyNode: "victim", legacyPredicate: LEGACY + "groupGenders" },
  groupAges: { node: "victim", predicate: ED + "groupAges", legacyNode: "victim", legacyPredicate: LEGACY + "groupAges" },
  // Older records stored the health condition on the situation.
  healthStatus: { node: "victim", predicate: ED + "healthStatus", legacyNode: "situation", legacyPredicate: LEGACY + "healthStatus" },

  country: { node: "location", predicate: SCHEMA + "addressCountry", legacyNode: "location", legacyPredicate: LEGACY + "country" },
  state: { node: "location", predicate: SCHEMA + "addressRegion", legacyNode: "location", legacyPredicate: LEGACY + "state" },
  town: { node: "location", predicate: SCHEMA + "addressLocality", legacyNode: "location", legacyPredicate: LEGACY + "town" },
  village: { node: "location", predicate: ED + "village", legacyNode: "location", legacyPredicate: LEGACY + "village" },
  latitude: { node: "location", predicate: SCHEMA + "latitude", legacyNode: "location", legacyPredicate: LEGACY + "latitude", datatype: "decimal" },
  longitude: { node: "location", predicate: SCHEMA + "longitude", legacyNode: "location", legacyPredicate: LEGACY + "longitude", datatype: "decimal" },
  locationId: { node: "location", predicate: DCTERMS + "identifier", legacyNode: "location", legacyPredicate: LEGACY + "locationId" },
  locationName: { node: "location", predicate: RDFS_LABEL, legacyNode: "location", legacyPredicate: LEGACY + "locationName" },
  locationType: { node: "location", predicate: ED + "campType", legacyNode: "location", legacyPredicate: LEGACY + "locationType" },

  situationDescription: { node: "situation", predicate: DCTERMS + "description", legacyNode: "situation", legacyPredicate: LEGACY + "description" },
  accommodation: { node: "situation", predicate: ED + "accommodation", legacyNode: "situation", legacyPredicate: LEGACY + "accommodation" },
  accommodationNeeds: { node: "situation", predicate: ED + "accommodationNeeds", legacyNode: "situation", legacyPredicate: LEGACY + "accommodationNeeds" },
  needsDescription: { node: "situation", predicate: ED + "needsDescription", legacyNode: "situation", legacyPredicate: LEGACY + "needsDescription" },
  trauma: { node: "situation", predicate: ED + "trauma", legacyNode: "situation", legacyPredicate: LEGACY + "trauma" },
  captivityStatus: { node: "situation", predicate: ED + "captivityStatus", legacyNode: "situation", legacyPredicate: LEGACY + "captivityStatus" },
  CaptivityDetail: { node: "situation", predicate: ED + "captivityDetail", legacyNode: "situation", legacyPredicate: LEGACY + "CaptivityDetail" },
  helpReasons: { node: "situation", predicate: ED + "helpReasons", legacyNode: "situation", legacyPredicate: LEGACY + "helpReasons" },
  extraInfo: { node: "situation", predicate: ED + "extraInfo", legacyNode: "situation", legacyPredicate: LEGACY + "extraInfo" },
  contactPhoneSelf: { node: "situation", predicate: ED + "contactPhoneSelf", legacyNode: "situation", legacyPredicate: LEGACY + "contactPhoneSelf" },
  contactPhoneTrusted: { node: "situation", predicate: ED + "contactPhoneTrusted", legacyNode: "situation", legacyPredicate: LEGACY + "contactPhoneTrusted" },
  contactMessenger: { node: "situation", predicate: ED + "contactMessenger", legacyNode: "situation", legacyPredicate: LEGACY + "contactMessenger" },
  contactOtherHandles: { node: "situation", predicate: ED + "contactOtherHandles", legacyNode: "situation", legacyPredicate: LEGACY + "contactOtherHandles" },
  contactRequest: { node: "situation", predicate: ED + "contactRequest", legacyNode: "situation", legacyPredicate: LEGACY + "contactRequest" },
  evidenceUrls: { node: "situation", predicate: ED + "evidenceUrls", legacyNode: "situation", legacyPredicate: LEGACY_EVIDENCE },
} as const satisfies Record<string, FieldTerm>;

export type FieldName = keyof typeof FIELDS;

export const VICTIM_CLASSES = {
  Individual: HDS + "Person",
  Group: HDS + "VictimGroup",
} as const;

export const CLASSES = {
  record: HDS + "Record",
  situation: HDS + "Incident",
  location: HDS + "LocationAssertion",
} as const;

export const LINKS = {
  describesIncident: HDS + "describesIncident",
  involves: HDS + "involves",
  hasLocation: HDS + "hasLocation",
  actorType: HDS + "actorType",
  locationType: HDS + "locationType",
  groupSize: HDS + "groupSize",
} as const;

// The record is where the refugee is when they write it.
export const RECORD_LOCATION_CATEGORY = HDS + "reportingLocation";

export const LEGACY_RECORD_CLASS = LEGACY + "Record";
export const LEGACY_CATEGORY = LEGACY + "category";

export function nodeIri(fileUrl: string, node: RecordNode): string {
  return `${fileUrl}#${node}`;
}
