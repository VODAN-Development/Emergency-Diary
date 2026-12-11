import { QueryEngine } from "@comunica/query-sparql";
import type { RefugeeDataWithSource } from "./comunicaQuery";
import { bindingToRefugeeData, recordPatterns, recordSelect, sparqlString } from "./recordQuery";

export type SolidFetch = typeof fetch;

const myEngine = new QueryEngine();

export type BuilderItem = {
  id: string;
  type: "field" | "condition" | "value";
  value: string;
  fieldType?: string;
};

const getVarName = (field: string) => {
  switch (field) {
    case "Country":
      return "?country";
    case "Town":
      return "?town";
    case "Nationality":
      return "?nationality";
    case "Location Type":
      return "?locationType";
    case "Accommodation":
      return "?accommodation";
    case "Needs":
      return "?accommodationNeeds";
    case "Age":
      return "?age";
    case "Number of Victims":
      return "?numberOfVictims";
    case "Date":
      return "?recordDate";
    case "Category":
      return "?victimCategory";
    case "State / Region":
      return "?state";
    case "Village":
      return "?village";
    case "Location Name":
      return "?locationName";
    case "Captivity Status":
      return "?captivityStatus";
    case "Gender":
      return "?gender";
    case "Why Need Help":
      return "?helpReasons";
    case "Uploaded Picture":
      return "?evidenceUrls";
         // ================= NEW FIELDS =================
    case "Trauma":
      return "?trauma";
    case "Health Status":
      return "?healthStatus";
    case "Captivity Detail":
      return "?CaptivityDetail";
    // ==============================================
    default:
      return "?unknown";
  }
};

export async function executeCustomQuery(
  chain: BuilderItem[],
  sources: string[],
  fetch: SolidFetch,
): Promise<RefugeeDataWithSource[]> {
  if (!sources || sources.length === 0) return [];


  const andGroups: string[][] = [];
  let currentOrGroup: string[] = [];
  let currentClauseItems: BuilderItem[] = [];

  const processClause = (items: BuilderItem[]): string | null => {
    if (items.length === 0) return null;

    let field = "";
    let op = "";
    let value = "";
    let fieldType = "";

    for (const item of items) {
      if (item.type === "field") {
        field = item.value;
      } else if (item.type === "condition") {
        if (item.value === "Equals") op = "=";
        else if (item.value === "Greater Than") op = ">";
        else if (item.value === "Less Than") op = "<";
        else if (item.value === "Greater Than or Equal") op = ">=";
        else if (item.value === "Less Than or Equal") op = "<=";
      } else if (item.type === "value") {
        value = item.value;
        fieldType = item.fieldType || field;
      }
    }

    if (field && value && op) {
      const key = fieldType || field;

      if (key === "Uploaded Picture") {
        const evVar = getVarName("Uploaded Picture");
        if (value === "Yes") {
          return `BOUND(${evVar})`;
        }
        if (value === "No") {
          return `!BOUND(${evVar})`;
        }
      }

      if (key === "Why Need Help") {
        const varName = getVarName("Why Need Help");

        return `CONTAINS(STR(${varName}), ${sparqlString(value)})`;
      }

      const varName = getVarName(key);

      const isNumeric = key === "Age" || key === "Number of Victims";
      const isDate = key === "Date";

      let valStr: string;
      let varExpr: string;

      if (isNumeric) {
        if (!/^-?\d+$/.test(value.trim())) return null;
        valStr = value.trim();
        varExpr = `<http://www.w3.org/2001/XMLSchema#integer>(${varName})`;
      } else if (isDate) {
        valStr = sparqlString(value);
        varExpr = varName;
      } else {
        valStr = sparqlString(value);
        varExpr = varName;
      }

      return `${varExpr} ${op} ${valStr}`;
    }

    return null;
  };

  for (let i = 0; i < chain.length; i++) {
    const item = chain[i];

    if (
      item.type === "condition" &&
      (item.value === "AND" || item.value === "OR")
    ) {
      const clauseSparql = processClause(currentClauseItems);
      if (clauseSparql) {
        currentOrGroup.push(clauseSparql);
      }
      currentClauseItems = [];

      if (item.value === "AND") {
        if (currentOrGroup.length > 0) {
          andGroups.push(currentOrGroup);
        }
        currentOrGroup = [];
      }
    } else {
      currentClauseItems.push(item);
    }
  }

  const finalClauseSparql = processClause(currentClauseItems);
  if (finalClauseSparql) {
    currentOrGroup.push(finalClauseSparql);
  }
  if (currentOrGroup.length > 0) {
    andGroups.push(currentOrGroup);
  }

  const sparqlFilter = andGroups
    .map((group) => {
      const groupStr = group.map((c) => `(${c})`).join(" || ");
      return `(${groupStr})`;
    })
    .join(" && ");

  const filterBlock = sparqlFilter ? `FILTER (${sparqlFilter})` : "";

  const results: RefugeeDataWithSource[] = [];

  for (const source of sources) {
    const query = `
  SELECT ${recordSelect()}
  WHERE {
    ${recordPatterns(source)}
    ${filterBlock}
  }
  LIMIT 1
`;
    try {
      const bindingsStream = await myEngine.queryBindings(query, {
        sources: [source],
        fetch,
      });
      const bindings = await bindingsStream.toArray();
      for (const binding of bindings) {
        results.push({ ...bindingToRefugeeData(binding), sourceUrl: source });
      }
    } catch (err) {
      console.error(`Error querying source ${source}:`, err);
    }
  }

  return results;
}
