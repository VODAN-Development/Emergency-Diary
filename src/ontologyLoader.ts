import * as $rdf from "rdflib";

// The data model a record uses: the HDS Centralized Common Data Model (pinned
// copy) and the Emergency Diary extension. Loaded for the CDM panel in the NGO
// dashboard.
const ONTOLOGY_FILES = ["/hds/hds-cdm.ttl", "/ed-cdm.ttl"];

let ontologyStore: $rdf.IndexedFormula | null = null;

export async function loadOntology(): Promise<void> {
  if (ontologyStore) return;
  const store = $rdf.graph();
  for (const path of ONTOLOGY_FILES) {
    const response = await fetch(path);
    if (!response.ok) {
      throw new Error(`Could not load ${path}: ${response.status} ${response.statusText}`);
    }
    $rdf.parse(await response.text(), store, window.location.origin + path, "text/turtle");
  }
  ontologyStore = store;
}

export function getOntologyStore(): $rdf.IndexedFormula | null {
  return ontologyStore;
}
