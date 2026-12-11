import { QueryEngine } from "@comunica/query-sparql";
import { bindingToRefugeeData, recordPatterns, recordSelect, sparqlString } from "./recordQuery";
import type { Bindings } from "@comunica/types";

export type SolidFetch = typeof fetch;

export type RefugeeData = {
  country?: string;
  town?: string;
  nationality?: string;
  locationType?: string;
  accommodation?: string;
  accommodationNeeds?: string;
  age?: number;
  numberOfVictims?: number;
  recordDate?: string;
  victimCategory?: string;
  state?: string;
  village?: string;
  locationName?: string;
  captivityStatus?: string;
  trauma?: string;
  healthStatus?: string;
  CaptivityDetail?: string
  gender?: string;
  helpReasons?: string;
  evidenceUrls?: string;
};

export type RefugeeDataWithSource = RefugeeData & {
  sourceUrl: string;
};

export type QueryFilters = {
  country?: string;
  need?: string;
};

const myEngine = new QueryEngine();

async function executeQuery<T>(
  query: string,
  sources: string[],
  fetch: SolidFetch,
  mapper: (binding: Bindings) => T,
): Promise<T[]> {
  const validSources = sources.filter(
    (s) => s && s.trim() !== "" && s.startsWith("http"),
  );

  if (!validSources.length) {
    console.warn("No valid sources provided to executeQuery");
    return [];
  }

  console.log("Executing query with valid sources:", validSources);

  try {
    // Comunica Solid engine expects an authenticated fetch
    const bindingsStream = await myEngine.queryBindings(query, {
      sources: validSources,
      fetch,
    });

    const results: T[] = [];
    const bindings = await bindingsStream.toArray();
    for (const binding of bindings) {
      results.push(mapper(binding));
    }

    return results;
  } catch (error) {
    console.error("Error in executeQuery:", error);
    throw error;
  }
}

export async function queryRefugeeData(
  emergencyFileUrls: string[],
  fetch: SolidFetch,
  filters: QueryFilters = {},
): Promise<RefugeeDataWithSource[]> {
  const results: RefugeeDataWithSource[] = [];

  for (const source of emergencyFileUrls) {
    if (!source || source.trim() === "") continue;

    const filtersSparql = [
      filters.country ? `FILTER(?country = ${sparqlString(filters.country)})` : "",
      filters.need ? `FILTER(CONTAINS(STR(?accommodationNeeds), ${sparqlString(filters.need)}))` : "",
    ].join("\n    ");

    const query = `
  SELECT ${recordSelect()}
  WHERE {
    ${recordPatterns(source)}
    ${filtersSparql}
  }
  LIMIT 1
`;

    try {
      const fileResults = await executeQuery(query, [source], fetch, bindingToRefugeeData);
      if (fileResults.length > 0) {
        results.push({ ...fileResults[0], sourceUrl: source });
      }
    } catch (err) {
      console.error(`Error querying file ${source}:`, err);
    }
  }

  return results;
}

export async function queryCountryStatistics(
  emergencyFileUrls: string[],
  fetch: SolidFetch,
  filters: QueryFilters = {},
): Promise<{ country: string; count: number }[]> {
  const data = await queryRefugeeData(emergencyFileUrls, fetch, filters);

  const stats: Record<string, number> = {};
  for (const row of data) {
    const c = row.country || "Unknown";
    stats[c] = (stats[c] || 0) + 1;
  }

  return Object.entries(stats).map(([country, count]) => ({ country, count }));
}

export async function queryAccommodationNeeds(
  emergencyFileUrls: string[],
  fetch: SolidFetch,
  filters: QueryFilters = {},
): Promise<{ need: string; count: number }[]> {
  const data = await queryRefugeeData(emergencyFileUrls, fetch, filters);

  const stats: Record<string, number> = {};
  for (const row of data) {
    const n = row.accommodationNeeds || "Unknown";
    stats[n] = (stats[n] || 0) + 1;
  }

  return Object.entries(stats).map(([need, count]) => ({ need, count }));
}
