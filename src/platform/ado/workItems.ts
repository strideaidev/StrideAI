import { errorText } from "../../lib/errors";
import { cached, HOUR, invalidate } from "../cache";
import {
  AdoProject,
  apiUrl,
  collectionUrl,
  escapeWiqlString,
  failedStatus,
  projectApi,
  request,
  supportsApiVersion,
  WorkItem,
  WorkItemRelation,
} from "./core";
import { queryByWiql } from "./queries";
import { BacklogLevel, backlogLevels, RawBacklogConfiguration } from "../../lib/backlogLevels";

export async function getWorkItem(project: AdoProject, id: number): Promise<WorkItem> {
  const item = await request<Partial<WorkItem> | undefined>(`${apiUrl(project, `workitems/${id}`)}?$expand=relations&api-version=7.0`);
  if (!item || typeof item !== "object" || !item.fields || typeof item.fields !== "object")
    throw new Error(`Work item #${id} was not found or cannot be read with your permissions.`);
  return item as WorkItem;
}

export const SUMMARY_FIELDS = [
  "System.Id",
  "System.Title",
  "System.WorkItemType",
  "System.State",
  "System.AssignedTo",
  "System.AreaPath",
  "System.IterationPath",
  "System.ChangedDate",
];
const CLOSED_STATES = "('Closed', 'Done', 'Removed', 'Completed', 'Resolved')";

/** Reads up to 200 work items; with asOf (ISO date), as they were at that moment, and items that didn't exist yet are left out. */
export async function getWorkItemsBatch(project: AdoProject, ids: number[], fields = SUMMARY_FIELDS, asOf?: string): Promise<WorkItem[]> {
  if (!ids.length) return [];
  const url = new URL(apiUrl(project, "workitems"));
  url.searchParams.set("ids", ids.slice(0, 200).join(","));
  // No fields means all of them, for example to compare an item before and after a change.
  if (fields.length) url.searchParams.set("fields", fields.join(","));
  if (asOf) url.searchParams.set("asOf", asOf);
  url.searchParams.set("errorPolicy", "omit");
  url.searchParams.set("api-version", "7.0");
  const result = await request<{ value?: (WorkItem | null)[] }>(url.toString());
  return (result.value || []).filter((item): item is WorkItem => !!item);
}

/** Work items with their links, for walking relations; all fields come along because the API can't filter them with $expand. */
export async function getWorkItemsWithRelations(project: AdoProject, ids: number[]): Promise<WorkItem[]> {
  const batches: number[][] = [];
  for (let index = 0; index < ids.length; index += 200) batches.push(ids.slice(index, index + 200));
  const results = await Promise.all(
    batches.map(async (batch) => {
      const url = new URL(apiUrl(project, "workitems"));
      url.searchParams.set("ids", batch.join(","));
      url.searchParams.set("$expand", "relations");
      url.searchParams.set("errorPolicy", "omit");
      url.searchParams.set("api-version", "7.0");
      const result = await request<{ value?: (WorkItem | null)[] }>(url.toString());
      return (result.value || []).filter((item): item is WorkItem => !!item);
    }),
  );
  return results.flat();
}

async function runWiql(project: AdoProject, query: string, top: number): Promise<number[]> {
  const result = await request<{ workItems?: { id: number }[] }>(
    `${apiUrl(project, "wiql")}?$top=${Math.max(1, Math.min(200, Math.floor(top)))}&api-version=7.0`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query }) },
  );
  return (result.workItems || []).map((item) => item.id);
}

export interface WorkItemSearch {
  text?: string;
  type?: string;
  state?: string;
  assignedToMe?: boolean;
  activeOnly?: boolean;
  top?: number;
}

export async function searchWorkItems(project: AdoProject, search: WorkItemSearch): Promise<WorkItem[]> {
  const clauses = ["[System.TeamProject] = @project"];
  const text = search.text?.trim();
  if (text) {
    const id = Number(text.replace(/^#/, ""));
    clauses.push(
      Number.isSafeInteger(id) && id > 0
        ? `([System.Id] = ${id} OR [System.Title] CONTAINS '${escapeWiqlString(text)}')`
        : `[System.Title] CONTAINS '${escapeWiqlString(text)}'`,
    );
  }
  if (search.type?.trim()) clauses.push(`[System.WorkItemType] = '${escapeWiqlString(search.type.trim())}'`);
  if (search.state?.trim()) clauses.push(`[System.State] = '${escapeWiqlString(search.state.trim())}'`);
  else if (search.activeOnly) clauses.push(`[System.State] NOT IN ${CLOSED_STATES}`);
  if (search.assignedToMe) clauses.push("[System.AssignedTo] = @Me");
  const query = `SELECT [System.Id] FROM WorkItems WHERE ${clauses.join(" AND ")} ORDER BY [System.ChangedDate] DESC`;
  const ids = await runWiql(project, query, Math.min(search.top || 15, 25));
  return getWorkItemsBatch(project, ids);
}

export interface WorkItemComment {
  text: string;
  createdBy: string;
  createdDate: string;
}

export async function getWorkItemComments(project: AdoProject, id: number, top = 10): Promise<WorkItemComment[]> {
  const result = await request<{ comments?: { text?: string; createdBy?: { displayName?: string }; createdDate?: string }[] }>(
    `${apiUrl(project, `workItems/${id}/comments`)}?$top=${top}&order=desc&api-version=7.1-preview.4`,
  );
  return (result.comments || []).map((comment) => ({
    text: comment.text || "",
    createdBy: comment.createdBy?.displayName || "",
    createdDate: comment.createdDate || "",
  }));
}

export async function addWorkItemComment(project: AdoProject, id: number, markdown: string): Promise<{ id: number }> {
  // Markdown comments arrived with REST 7.1; older servers store comments as HTML.
  const asMarkdown = supportsApiVersion(7.1);
  return request<{ id: number }>(
    `${apiUrl(project, `workItems/${id}/comments`)}?${asMarkdown ? "format=markdown&" : ""}api-version=7.1-preview.4`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: asMarkdown ? markdown : markdownToHtml(markdown) }),
    },
  );
}

export interface WorkItemLink {
  rel: "parent" | "tests" | "related" | "sharedSteps" | "predecessor";
  id: number;
}

export interface NewWorkItem {
  type: string;
  fields: Record<string, unknown>;
  links?: WorkItemLink[];
}

const LINK_TYPES: Record<WorkItemLink["rel"], string> = {
  parent: "System.LinkTypes.Hierarchy-Reverse",
  tests: "Microsoft.VSTS.Common.TestedBy-Reverse",
  related: "System.LinkTypes.Related",
  sharedSteps: "Microsoft.VSTS.TestCase.SharedStepReferencedBy-Reverse",
  predecessor: "System.LinkTypes.Dependency-Reverse",
};

/** The relation name Azure DevOps uses for a link kind, for links added after both items exist. */
export const linkTypeName = (rel: WorkItemLink["rel"]): string => LINK_TYPES[rel];

async function fieldOperations(project: AdoProject, fields: Record<string, unknown>): Promise<unknown[]> {
  const definitions = await getFieldDefinitions(project).catch(() => new Map<string, FieldDefinition>());
  return Object.entries(fields).map(([field, value]) => ({
    op: "add",
    path: `/fields/${field}`,
    value: fieldValue(field, value, definitions.get(field.toLowerCase())?.type),
  }));
}

/**
 * Creates a work item. With validateOnly, Azure DevOps checks the fields against the process rules and creates
 * nothing, so a whole set can be checked before the first item exists.
 */
export async function createWorkItem(
  project: AdoProject,
  item: NewWorkItem,
  options: { validateOnly?: boolean } = {},
): Promise<SavedWorkItem> {
  const links = (item.links || []).map((link) => ({
    op: "add",
    path: "/relations/-",
    value: { rel: LINK_TYPES[link.rel], url: `${collectionUrl(project)}_apis/wit/workItems/${link.id}` },
  }));
  const type = item.type.trim();
  try {
    return await saveFollowingRules(
      project,
      async () => type,
      type,
      item.fields,
      async (fields) =>
        request<WorkItem>(
          `${apiUrl(project, `workitems/$${encodeURIComponent(type)}`)}?api-version=7.0${options.validateOnly ? "&validateOnly=true" : ""}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json-patch+json" },
            body: JSON.stringify([...(await fieldOperations(project, fields)), ...links]),
          },
        ),
    );
  } catch (error) {
    throw error instanceof WorkItemRuleError ? error : await explainCreateError(project, item, error);
  }
}

/**
 * Turns a refused create into what to change: processes differ (Basic has Issue, Scrum has Product Backlog Item,
 * Agile has User Story), and so do their fields, so a type or field from another process is the usual cause.
 */
async function explainCreateError(project: AdoProject, item: NewWorkItem, error: unknown): Promise<unknown> {
  const status = failedStatus(error);
  if (status !== 400 && status !== 404) return error;
  const types = await listWorkItemTypes(project).catch(() => []);
  const type = types.find((candidate) => candidate.name.toLowerCase() === item.type.trim().toLowerCase());
  if (types.length && !type)
    return new Error(
      `'${item.type}' isn't a work item type in this project's process. Use one of: ${types.map((candidate) => candidate.name).join(", ")}.`,
      { cause: error },
    );
  if (!type) return error;
  const fields = await getWorkItemTypeFields(project, type.name).catch(() => []);
  const known = new Set(fields.map((field) => field.referenceName.toLowerCase()));
  const unknown = Object.keys(item.fields).filter((field) => !known.has(field.toLowerCase()));
  if (fields.length && unknown.length)
    return new Error(`${type.name} in this project has no field ${unknown.join(", ")}. Leave it out or use a field ${type.name} has.`, {
      cause: error,
    });
  return error;
}

export async function updateWorkItem(project: AdoProject, id: number, fields: Record<string, unknown>): Promise<SavedWorkItem> {
  const type = async () => String((await getWorkItem(project, id)).fields["System.WorkItemType"] || "");
  return saveFollowingRules(project, type, `#${id}`, fields, async (values) =>
    request<WorkItem>(`${apiUrl(project, `workitems/${id}`)}?api-version=7.0`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json-patch+json" },
      body: JSON.stringify(await fieldOperations(project, values)),
    }),
  );
}

export interface RuleProblem {
  field: string;
  name: string;
  reason: string;
  allowedValues?: string[];
}

/** A saved work item, with the fields StrideAI filled because a rule allowed only one value. */
export type SavedWorkItem = WorkItem & { filledByRules?: Record<string, unknown> };

/** A save refused by the rules of the project's process (TF401320), with what each field needs. */
export class WorkItemRuleError extends Error {
  constructor(
    message: string,
    readonly problems: RuleProblem[],
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

const REQUIRED = "is required";
// HasValues and LimitedToValues describe the field, not the failure, so the Invalid* flags decide first.
const RULE_REASONS: [RegExp, string][] = [
  [/invalidEmpty/i, REQUIRED],
  [/invalidListValue|invalidPattern|invalidFormat|invalidType|invalidDate|invalidTooLong/i, "has a value this field doesn't allow"],
  [
    /readOnly|invalidNotEmpty|invalidNotOldValue|invalidComputedField|invalidValue(Not)?InOtherField/i,
    "can't be set or changed by you here",
  ],
  [/required/i, REQUIRED],
];

type RuleDetail = { fieldReferenceName?: string; FieldReferenceName?: string; fieldStatusFlags?: string; FieldStatusFlags?: string };

/** Each field a rule refused, from the error details, or from the message when a server sends none. */
function ruleErrors(error: unknown): { field: string; flags: string }[] {
  const details = (error as { customProperties?: RuleDetail & { RuleValidationErrors?: RuleDetail[] } } | undefined)?.customProperties;
  const list = Array.isArray(details?.RuleValidationErrors) ? details.RuleValidationErrors : details ? [details] : [];
  const fromDetails = list
    .map((detail) => ({
      field: String(detail.fieldReferenceName || detail.FieldReferenceName || ""),
      flags: String(detail.fieldStatusFlags || detail.FieldStatusFlags || ""),
    }))
    .filter((detail) => detail.field);
  if (fromDetails.length) return fromDetails;
  return [...errorText(error).matchAll(/TF401320: Rule Error for field (.+?)\. Error code: ([^.]+)\./g)].map((match) => ({
    field: match[1].trim(),
    flags: match[2],
  }));
}

/**
 * Saves; when the project's rules refuse it, fills required fields that allow only one value and tries again,
 * otherwise fails naming each field and what it needs. Rules can depend on state and other fields, and XML
 * processes have no rules API, so the server's answer is the one source that works for every process.
 */
async function saveFollowingRules(
  project: AdoProject,
  readType: () => Promise<string>,
  label: string,
  fields: Record<string, unknown>,
  save: (fields: Record<string, unknown>) => Promise<WorkItem>,
): Promise<SavedWorkItem> {
  try {
    return await save(fields);
  } catch (error) {
    const refused = ruleErrors(error);
    if (!refused.length) throw error;
    const type = await readType().catch(() => "");
    const known = type ? await getWorkItemTypeFields(project, type).catch(() => []) : [];
    const problems = refused.map(({ field, flags }): RuleProblem => {
      const definition = known.find((candidate) =>
        [candidate.referenceName, candidate.name].some((name) => name.toLowerCase() === field.toLowerCase()),
      );
      return {
        field: definition?.referenceName || field,
        name: definition?.name || field,
        reason: RULE_REASONS.find(([pattern]) => pattern.test(flags))?.[1] || `breaks a rule (${flags.trim()})`,
        allowedValues: definition?.allowedValues?.length ? definition.allowedValues : undefined,
      };
    });
    const forced = problems.flatMap((problem) =>
      problem.reason === REQUIRED && problem.allowedValues?.length === 1 && !(problem.field in fields)
        ? [[problem.field, problem.allowedValues[0]]]
        : [],
    );
    if (forced.length) {
      const filled = Object.fromEntries(forced);
      const saved = await saveFollowingRules(project, async () => type, label, { ...fields, ...filled }, save);
      return { ...saved, filledByRules: { ...filled, ...saved.filledByRules } };
    }
    const detail = problems
      .map(
        (problem) =>
          `${problem.name} (${problem.field}) ${problem.reason}${problem.allowedValues ? `: ${problem.allowedValues.slice(0, 25).join(", ")}` : ""}`,
      )
      .join("; ");
    const subject = type && type !== label ? `${label} (${type})` : label;
    throw new WorkItemRuleError(`${subject} can't be saved under this project's work item rules: ${detail}.`, problems, { cause: error });
  }
}

export interface WorkItemTypeInfo {
  name: string;
  description?: string;
  isDisabled?: boolean;
  states?: { name: string; category?: string }[];
}

export async function listWorkItemTypes(project: AdoProject): Promise<WorkItemTypeInfo[]> {
  return cached(`${project.id}|types`, { ttl: 12 * HOUR, dependents: `${project.id}|typefields|` }, async () => {
    const result = await request<{ value?: WorkItemTypeInfo[] }>(`${apiUrl(project, "workitemtypes")}?api-version=7.0`);
    return (result.value || [])
      .filter((type) => !type.isDisabled)
      .map((type) => ({
        name: type.name,
        description: type.description,
        states: (type.states || []).map((state) => ({ name: state.name, category: state.category })),
      }));
  });
}

export interface WorkItemTypeField {
  referenceName: string;
  name: string;
  alwaysRequired?: boolean;
  allowedValues?: string[];
  defaultValue?: unknown;
  helpText?: string;
}

export async function getWorkItemTypeFields(project: AdoProject, type: string): Promise<WorkItemTypeField[]> {
  return cached(`${project.id}|typefields|${type.trim().toLowerCase()}`, { ttl: 12 * HOUR }, async () => {
    const result = await request<{ value?: WorkItemTypeField[] }>(
      `${apiUrl(project, `workitemtypes/${encodeURIComponent(type)}/fields`)}?$expand=allowedValues&api-version=7.0`,
    );
    return (result.value || []).map((field) => ({
      referenceName: field.referenceName,
      name: field.name,
      alwaysRequired: field.alwaysRequired,
      allowedValues: field.allowedValues,
      defaultValue: field.defaultValue,
      helpText: field.helpText,
    }));
  });
}

export interface FieldDefinition {
  referenceName: string;
  name: string;
  type?: string;
  description?: string;
  isIdentity?: boolean;
  readOnly?: boolean;
}

/** All fields in the project keyed by lower-case reference name; adds type and description that the work item type API omits. */
export async function getFieldDefinitions(project: AdoProject): Promise<Map<string, FieldDefinition>> {
  const fields = await cached(`${project.id}|fields`, { ttl: 12 * HOUR, dependents: `${project.id}|typefields|` }, async () => {
    const result = await request<{ value?: FieldDefinition[] }>(`${apiUrl(project, "fields")}?api-version=7.0`);
    return (result.value || []).map((field) => ({
      referenceName: field.referenceName,
      name: field.name,
      type: field.type,
      description: field.description,
      isIdentity: field.isIdentity,
      readOnly: field.readOnly,
    }));
  });
  return new Map(fields.map((field) => [field.referenceName.toLowerCase(), field]));
}

/** Forgets cached process metadata (types, states, fields) so the next call reads it again. */
/**
 * The project's backlog levels from its process, top level first. Read with the default team's view, which only
 * changes which levels are marked hidden. Empty when the configuration can't be read, so callers fall back to asking.
 */
export async function listBacklogLevels(project: AdoProject): Promise<BacklogLevel[]> {
  return cached(`${project.id}|backlogs`, { ttl: 12 * HOUR }, async () =>
    backlogLevels(await request<RawBacklogConfiguration>(projectApi(project, "work/backlogconfiguration?api-version=7.0"))),
  );
}

export function invalidateProcessCache(project: AdoProject): Promise<void[]> {
  return Promise.all([
    invalidate(`${project.id}|types`),
    invalidate(`${project.id}|typefields|`),
    invalidate(`${project.id}|fields`),
    invalidate(`${project.id}|backlogs`),
  ]);
}

const HTML_FIELDS = new Set([
  "System.Description",
  "System.History",
  "Microsoft.VSTS.Common.AcceptanceCriteria",
  "Microsoft.VSTS.TCM.ReproSteps",
  "Microsoft.VSTS.TCM.SystemInfo",
]);

function fieldValue(field: string, value: unknown, type?: string): unknown {
  if (field === "Microsoft.VSTS.TCM.Steps" && Array.isArray(value)) return testStepsXml(value as TestStep[]);
  if ((type === "html" || HTML_FIELDS.has(field)) && typeof value === "string")
    return /^\s*<[a-z][\s\S]*>/i.test(value) ? markdownInHtml(value) : markdownToHtml(value);
  return value;
}

/**
 * A model sometimes writes HTML with Markdown emphasis left inside it ("<p>**Value:** faster checkout</p>"), which a work
 * item then shows with the stars. Bold and inline code in the text between the tags become HTML; tags, attributes and
 * anything inside code or pre are left as they are.
 */
export function markdownInHtml(html: string): string {
  let verbatim = 0;
  return html
    .split(/(<[^>]*>)/)
    .map((part) => {
      if (part.startsWith("<")) {
        const tag = /^<(\/)?(code|pre)\b/i.exec(part);
        if (tag) verbatim = Math.max(0, verbatim + (tag[1] ? -1 : 1));
        return part;
      }
      return verbatim ? part : part.replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>").replace(/`([^`\n]+)`/g, "<code>$1</code>");
    })
    .join("");
}

export interface TestStep {
  action: string;
  expected?: string;
  /** A Shared Steps work item to insert here instead of a step of its own. */
  sharedStepsId?: number;
}

export function testStepsXml(steps: TestStep[]): string {
  const cell = (text: string) => escapeXml(`<DIV><P>${escapeXml(text || "").replace(/\r?\n/g, "<BR/>")}</P></DIV>`);
  const body = steps
    .map((step, index) =>
      step.sharedStepsId
        ? `<compref id="${index + 2}" ref="${step.sharedStepsId}"/>`
        : `<step id="${index + 2}" type="${step.expected ? "ValidateStep" : "ActionStep"}">` +
          `<parameterizedString isformatted="true">${cell(step.action)}</parameterizedString>` +
          `<parameterizedString isformatted="true">${cell(step.expected || "")}</parameterizedString><description/></step>`,
    )
    .join("");
  return `<steps id="0" last="${steps.length + 1}">${body}</steps>`;
}

/** A Gherkin Scenario Outline's Examples: the steps name each value as @name, and each row runs the test once. */
export interface TestParameters {
  names: string[];
  rows: string[][];
}

export const MAX_PARAMETERS = 6;
export const MAX_PARAMETER_ROWS = 20;

/** Well-formed parameters or nothing: names a tester can type after @, at most 6 of them and 20 rows of values. */
export function cleanTestParameters(value: unknown): TestParameters | undefined {
  const source = value && typeof value === "object" ? (value as Record<string, unknown>) : undefined;
  if (!source || !Array.isArray(source.names) || !Array.isArray(source.rows)) return undefined;
  const names: string[] = [];
  for (const raw of source.names) {
    const name = String(raw ?? "")
      .trim()
      .replace(/^[@<]|>$/g, "");
    if (/^[A-Za-z][A-Za-z0-9_]{0,29}$/.test(name) && !names.some((known) => known.toLowerCase() === name.toLowerCase())) names.push(name);
  }
  const used = names.slice(0, MAX_PARAMETERS);
  if (!used.length) return undefined;
  const rows = source.rows
    .filter(Array.isArray)
    .map((row) =>
      used.map((_, index) =>
        String((row as unknown[])[index] ?? "")
          .trim()
          .slice(0, 200),
      ),
    )
    .filter((row) => row.some(Boolean))
    .slice(0, MAX_PARAMETER_ROWS);
  return rows.length ? { names: used, rows } : undefined;
}

/** The fields that hold a test case's own parameters and their values, in the shape Azure Test Plans reads. */
export function testParameterFields(parameters: TestParameters): Record<string, string> {
  const columns = parameters.names.map((name) => `<xs:element name="${name}" type="xs:string" minOccurs="0" />`).join("");
  const schema =
    `<xs:schema id="NewDataSet" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:msdata="urn:schemas-microsoft-com:xml-msdata">` +
    `<xs:element name="NewDataSet" msdata:IsDataSet="true" msdata:Locale=""><xs:complexType><xs:choice minOccurs="0" maxOccurs="unbounded">` +
    `<xs:element name="Table1"><xs:complexType><xs:sequence>${columns}</xs:sequence></xs:complexType></xs:element>` +
    `</xs:choice></xs:complexType></xs:element></xs:schema>`;
  const rows = parameters.rows
    .map((row) => `<Table1>${parameters.names.map((name, index) => `<${name}>${escapeXml(row[index] || "")}</${name}>`).join("")}</Table1>`)
    .join("");
  return {
    "Microsoft.VSTS.TCM.Parameters": `<parameters>${parameters.names.map((name) => `<param name="${name}" bind="default"/>`).join("")}</parameters>`,
    "Microsoft.VSTS.TCM.LocalDataSource": `<NewDataSet>${schema}${rows}</NewDataSet>`,
  };
}

function escapeXml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Small Markdown subset (paragraphs, bullet/numbered lists, bold, inline code) for HTML work item fields. */
function markdownToHtml(text: string): string {
  const inline = (line: string) =>
    escapeXml(line)
      .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
      .replace(/(^|[\s(])[_*]([^_*]+)[_*](?=$|[\s).,!?:;])/g, "$1<i>$2</i>")
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2">$1</a>');
  const out: string[] = [];
  let list: "ul" | "ol" | undefined;
  for (const raw of text.replace(/\r\n/g, "\n").split("\n")) {
    const bullet = raw.match(/^\s*[-*+]\s+(.*)$/);
    const numbered = raw.match(/^\s*\d+[.)]\s+(.*)$/);
    const kind = bullet ? "ul" : numbered ? "ol" : undefined;
    if (list && kind !== list) {
      out.push(`</${list}>`);
      list = undefined;
    }
    if (kind) {
      if (!list) out.push(`<${kind}>`);
      list = kind;
      out.push(`<li>${inline((bullet || numbered)![1])}</li>`);
    } else if (raw.trim()) {
      const heading = raw.match(/^#{1,6}\s+(.*)$/);
      out.push(heading ? `<div><b>${inline(heading[1])}</b></div>` : `<div>${inline(raw)}</div>`);
    } else {
      out.push("<br>");
    }
  }
  if (list) out.push(`</${list}>`);
  return out.join("");
}

export function personName(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "displayName" in value) return String((value as { displayName: unknown }).displayName);
  return "";
}

export interface WorkItemUpdate {
  rev?: number;
  revisedBy?: { displayName?: string };
  revisedDate?: string;
  fields?: Record<string, { oldValue?: unknown; newValue?: unknown }>;
  relations?: { added?: WorkItemRelation[]; removed?: WorkItemRelation[] };
}

/** Up to 200 updates, oldest first; skip passes over the first ones, for example to read an item's newest updates. */
export async function getWorkItemUpdates(project: AdoProject, id: number, skip = 0): Promise<WorkItemUpdate[]> {
  const from = skip > 0 ? `&$skip=${Math.floor(skip)}` : "";
  const result = await request<{ value?: WorkItemUpdate[] }>(
    `${apiUrl(project, `workitems/${id}/updates`)}?$top=200${from}&api-version=7.0`,
  );
  return result.value || [];
}

export async function addWorkItemRelation(
  project: AdoProject,
  id: number,
  rel: string,
  url: string,
  attributes?: Record<string, unknown>,
): Promise<WorkItem> {
  return request<WorkItem>(`${apiUrl(project, `workitems/${id}`)}?api-version=7.0`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json-patch+json" },
    body: JSON.stringify([{ op: "add", path: "/relations/-", value: { rel, url, ...(attributes ? { attributes } : {}) } }]),
  });
}

/** Moves a work item to the project's Recycle Bin, where it can be restored; it is not destroyed. */
export async function recycleWorkItem(project: AdoProject, id: number): Promise<void> {
  await request<unknown>(`${apiUrl(project, `workitems/${id}`)}?api-version=7.0`, { method: "DELETE" });
}

/** Uploads a file to work item tracking; attach it to an item with addWorkItemRelation("AttachedFile", url). */
export async function uploadAttachment(project: AdoProject, fileName: string, data: Blob): Promise<{ id: string; url: string }> {
  return request<{ id: string; url: string }>(
    `${apiUrl(project, "attachments")}?fileName=${encodeURIComponent(fileName)}&api-version=7.0`,
    {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: data,
    },
  );
}

/** Runs WIQL with any number of results (up to 20 000) and returns the IDs. */
export async function queryIds(project: AdoProject, query: string, top = 1000): Promise<number[]> {
  const result = await queryByWiql(project, query, undefined, Math.min(top, 20000));
  return (result.workItems || []).map((item) => item.id);
}

/** Loads many work items in batches of 200, optionally as they were at asOf. */
export async function getWorkItemsMany(project: AdoProject, ids: number[], fields: string[], asOf?: string): Promise<WorkItem[]> {
  const batches: number[][] = [];
  for (let index = 0; index < ids.length; index += 200) batches.push(ids.slice(index, index + 200));
  const results = await Promise.all(batches.map((batch) => getWorkItemsBatch(project, batch, fields, asOf)));
  return results.flat();
}

/** The project's bug work item type (Bug in Agile, Scrum and CMMI; Issue in Basic), or undefined when it has none. */
export async function getBugType(project: AdoProject): Promise<string | undefined> {
  try {
    return await cached(`${project.id}|bugType`, { ttl: 12 * HOUR }, async () => {
      const category = await request<{ defaultWorkItemType?: { name?: string } }>(
        `${apiUrl(project, "workitemtypecategories/Microsoft.BugCategory")}?api-version=7.0`,
      );
      return category?.defaultWorkItemType?.name || "";
    }).then((name) => name || undefined);
  } catch {
    return undefined;
  }
}
