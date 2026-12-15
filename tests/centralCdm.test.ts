import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as rdf from 'rdflib';
import { Parser, Store } from 'n3';
import { QueryEngine } from '@comunica/query-sparql';

const mocks = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock('../src/auth', () => ({ solidFetch: mocks.fetch }));
import {
  buildRecordGraph, readRecordGraph, saveEmergencyData, upgradeEmergencyRecord, type EmergencyData,
} from '../src/solidDatanew';
import { DCTERMS, ED, HDS, SCHEMA } from '../src/cdmTerms';
import { bindingToRefugeeData, recordPatterns, recordSelect } from '../src/recordQuery';

const read = (path: string) => readFileSync(new URL(`../public${path}`, import.meta.url), 'utf8');
const files: Record<string, string> = Object.fromEntries(
  ['/shapes.ttl', '/hds/hds-cdm-shapes.ttl', '/hds/hds-cdm.ttl', '/ed-cdm.ttl'].map((path) => [path, read(path)]));
const pod = 'https://example.test/pod/';
const fileUrl = `${pod}private/emergency.ttl`;

const full = (): EmergencyData => ({
  recordId: 'REC-1', recordDate: '2026-11-12', victimId: 'VIC-1', victimCategory: 'Group',
  numberOfVictims: '3', nationality: 'Eritrean', victimGender: 'Female', victimAge: '25',
  groupNationalities: 'Eritrean; Ethiopian', groupGenders: 'Mixed', groupAges: '3, 30',
  country: 'Libya', state: 'Tripoli', town: 'Tripoli', village: 'V', latitude: '32.88', longitude: '13.19',
  locationId: 'LOC-1', locationName: 'Camp X', locationType: 'Human Trafficking/Smuggling camp',
  situationDescription: 'Held in a warehouse', accommodation: 'No accommodation',
  accommodationNeeds: 'Health; Protection', needsDescription: 'Medicine', captivityStatus: 'Yes',
  helpReasons: 'abducted; extorted', extraInfo: 'x', contactPhoneSelf: '+1', contactPhoneTrusted: '+2',
  contactMessenger: 'Signal', contactOtherHandles: '@h', contactRequest: 'Call my brother',
  gps: '32.88, 13.19', evidenceUrls: `${pod}private/evidence/a.jpg; ${pod}private/evidence/b.jpg`,
  trauma: 'Bruises; Cuts', CaptivityDetail: 'Since May', healthStatus: 'Weak',
});

// A record as the app wrote it before the central CDM was adopted.
const legacyTurtle = `
@prefix hds: <http://example.org/hds#> .
@prefix ex: <http://example.org/ns#> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
<#record> a hds:Record ; hds:id "REC-OLD" ; hds:updatedAt "2025-09-01T00:00:00Z"^^xsd:dateTime ;
  hds:hasVictim <#victim> ; hds:hasLocation <#location> ; hds:hasSituation <#situation> .
<#victim> a hds:Victim ; hds:victimId "VIC-OLD" ; hds:category "Individual" ; hds:number 1 ;
  hds:nationality "Eritrean" ; hds:gender "Male" ; hds:age 40 .
<#location> a hds:Location ; hds:country "Ethiopia" ; hds:town "Shire" ; hds:latitude 14.1 ; hds:longitude 38.3 ;
  hds:locationType "Refugee/IDP camp" ; hds:locationName "Hitsats" .
<#situation> a hds:Situation ; hds:description "Old record" ; hds:accommodation "Tent" ;
  hds:accommodationNeeds "Food security" ; hds:captivityStatus "No" ; hds:helpReasons "threatened" ;
  hds:trauma "Burns" ; hds:healthStatus "Fever" ; hds:CaptivityDetail "-" ; ex:evidenceUrls "${pod}private/evidence/c.jpg" .
`;

function parse(turtle: string): rdf.IndexedFormula {
  const store = rdf.graph();
  rdf.parse(turtle, store, fileUrl, 'text/turtle');
  return store;
}

beforeEach(() => {
  mocks.fetch.mockReset();
  vi.stubGlobal('window', { location: { origin: 'https://diary.test' } });
  vi.stubGlobal('fetch', vi.fn().mockImplementation(async (path: string) =>
    new Response(files[path], { status: files[path] ? 200 : 404 })));
});
afterEach(() => vi.unstubAllGlobals());

describe('records use the central CDM', () => {
  it('writes only terms declared in the central CDM, the extension, or reused vocabularies', () => {
    const declared = new Set<string>();
    for (const path of ['/hds/hds-cdm.ttl', '/ed-cdm.ttl']) {
      const store = rdf.graph();
      rdf.parse(files[path], store, 'https://diary.test' + path, 'text/turtle');
      store.statements.forEach((s) => declared.add(s.subject.value));
    }
    const reused = [
      'http://www.w3.org/1999/02/22-rdf-syntax-ns#type', 'http://www.w3.org/2000/01/rdf-schema#label',
      DCTERMS + 'identifier', DCTERMS + 'modified', DCTERMS + 'description',
      SCHEMA + 'addressCountry', SCHEMA + 'addressRegion', SCHEMA + 'addressLocality',
      SCHEMA + 'latitude', SCHEMA + 'longitude',
    ];
    const graph = buildRecordGraph(fileUrl, full());
    const terms = new Set(graph.statements.flatMap((s) => [s.predicate.value,
      ...(s.predicate.value.endsWith('#type') || s.predicate.value === HDS + 'locationType' ? [s.object.value] : [])]));
    const undeclared = [...terms].filter((t) => !declared.has(t) && !reused.includes(t));
    expect(undeclared).toEqual([]);
    expect([...terms].some((t) => t.startsWith('http://example.org/'))).toBe(false);
    expect([...terms].filter((t) => t.startsWith(ED)).length).toBeGreaterThan(0);
  });

  it('reads back every field it writes, for a group and an individual', () => {
    for (const data of [full(), { ...full(), victimCategory: 'Individual', numberOfVictims: '1' }]) {
      const store = parse(rdf.serialize(null, buildRecordGraph(fileUrl, data), fileUrl, 'text/turtle') as string);
      const { data: back, format } = readRecordGraph(store, fileUrl);
      expect(format).toBe('central');
      expect(back).toEqual(data);
    }
  });

  it('saves a full record that passes the Emergency Diary and central shapes', async () => {
    mocks.fetch.mockResolvedValue(new Response('', { status: 201 }));
    await saveEmergencyData(pod, full());
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
  });
});

describe('records saved before the change', () => {
  it('are read in full, including the old evidence and health predicates', () => {
    const { data, format } = readRecordGraph(parse(legacyTurtle), fileUrl);
    expect(format).toBe('legacy');
    expect(data).toMatchObject({
      recordId: 'REC-OLD', recordDate: '2025-09-01', victimCategory: 'Individual', numberOfVictims: '1',
      victimAge: '40', country: 'Ethiopia', locationType: 'Refugee/IDP camp', trauma: 'Burns',
      healthStatus: 'Fever', evidenceUrls: `${pod}private/evidence/c.jpg`, gps: '14.1, 38.3',
    });
  });

  it('are rewritten in the central format at the same URL on login', async () => {
    mocks.fetch.mockImplementation(async (_url: string, init?: RequestInit) =>
      init?.method === 'PUT' ? new Response('', { status: 200 }) : new Response(legacyTurtle));
    expect(await upgradeEmergencyRecord(pod)).toBe(true);
    const put = mocks.fetch.mock.calls.find(([, init]) => init?.method === 'PUT');
    expect(put?.[0]).toBe(fileUrl);
    const { data, format } = readRecordGraph(parse(put?.[1].body), fileUrl);
    expect(format).toBe('central');
    expect(data).toEqual(readRecordGraph(parse(legacyTurtle), fileUrl).data);
  });

  it('are left unchanged if they do not pass validation', async () => {
    const invalid = legacyTurtle.replace('hds:captivityStatus "No" ;', '');
    mocks.fetch.mockImplementation(async () => new Response(invalid));
    await expect(upgradeEmergencyRecord(pod)).rejects.toThrow('Captivity status must be Yes or No.');
    expect(mocks.fetch.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(false);
  });

  it('are not rewritten again once converted', async () => {
    const central = rdf.serialize(null, buildRecordGraph(fileUrl, full()), fileUrl, 'text/turtle') as string;
    mocks.fetch.mockImplementation(async () => new Response(central));
    expect(await upgradeEmergencyRecord(pod)).toBe(false);
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
  });
});

describe('NGO dashboard query', () => {
  async function query(turtle: string) {
    const store = new Store(new Parser({ baseIRI: fileUrl }).parse(turtle));
    const engine = new QueryEngine();
    const bindings = await (await engine.queryBindings(
      `SELECT ${recordSelect()} WHERE { ${recordPatterns(fileUrl)} } LIMIT 1`, { sources: [store] })).toArray();
    expect(bindings).toHaveLength(1);
    return bindingToRefugeeData(bindings[0]);
  }

  it('reads a record in the central format', { timeout: 60000 }, async () => {
    const turtle = rdf.serialize(null, buildRecordGraph(fileUrl, full()), fileUrl, 'text/turtle') as string;
    expect(await query(turtle)).toMatchObject({
      country: 'Libya', victimCategory: 'Group', numberOfVictims: 3, age: 25, gender: 'Female',
      accommodationNeeds: 'Health; Protection', locationType: 'Human Trafficking/Smuggling camp',
      healthStatus: 'Weak', trauma: 'Bruises; Cuts', CaptivityDetail: 'Since May',
      evidenceUrls: full().evidenceUrls,
    });
  });

  it('reads a record that has not been converted yet', async () => {
    expect(await query(legacyTurtle)).toMatchObject({
      country: 'Ethiopia', victimCategory: 'Individual', numberOfVictims: 1, age: 40,
      accommodationNeeds: 'Food security', healthStatus: 'Fever', trauma: 'Burns',
      evidenceUrls: `${pod}private/evidence/c.jpg`,
    });
  });
});
