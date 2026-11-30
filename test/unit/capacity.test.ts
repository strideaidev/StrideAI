import {
  combine,
  loadPercent,
  loadStatus,
  sprintOnDate,
  teamCapacity,
  TeamCapacityInput,
  weekdayNumbers,
  workingDaysBetween,
} from "../../src/features/capacity/capacity";
import { parseSprintChoice, pickSprint } from "../../src/features/capacity/loadCapacity";
import { addDays, isWorkingDay } from "../../src/lib/calendar";
import { capacityCsv, capacityRows } from "../../src/features/capacity/capacityExport";
import { pdfFromJpeg } from "../../src/lib/pdfImage";

let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail));
  }
}

const MON_FRI = [1, 2, 3, 4, 5];
// Sprint Mon 2026-11-23 to Fri 2026-12-04: ten working days.
const base = (extra: Partial<TeamCapacityInput> = {}): TeamCapacityInput => ({
  team: { id: "t1", name: "Alpha" },
  sprint: { id: "s1", name: "Sprint 5", path: "Proj\\Sprint 5", start: "2026-11-23T00:00:00Z", finish: "2026-12-04T00:00:00Z" },
  workingDays: MON_FRI,
  teamDaysOff: [],
  people: [],
  items: [],
  today: "2026-11-23",
  ...extra,
});

// Working days and team settings.
check("ten weekdays in a two-week sprint", workingDaysBetween("2026-11-23", "2026-12-04", MON_FRI).length === 10);
check("six-day week counts Saturdays", workingDaysBetween("2026-11-23", "2026-12-04", [1, 2, 3, 4, 5, 6]).length === 11);
check("calendar: no working days set means Monday to Friday", workingDaysBetween("2026-11-23", "2026-12-04", []).length === 10);
check(
  "calendar: adding days crosses months and goes back",
  addDays("2026-11-30", 1) === "2026-12-01" && addDays("2026-12-01", -1) === "2026-11-30",
);
check(
  "calendar: a day off is not a working day, as a list or a set",
  !isWorkingDay("2026-12-01", MON_FRI, ["2026-12-01"]) &&
    !isWorkingDay("2026-12-01T00:00:00Z", MON_FRI, new Set(["2026-12-01"])) &&
    isWorkingDay("2026-12-02", MON_FRI, ["2026-12-01"]) &&
    !isWorkingDay("2026-12-05", MON_FRI),
);
check("weekday names map to numbers", JSON.stringify(weekdayNumbers(["monday", "Tuesday", "sunday"])) === JSON.stringify([1, 2, 0]));
check("unknown working days fall back to Monday to Friday", JSON.stringify(weekdayNumbers(undefined)) === JSON.stringify(MON_FRI));

// Days left: from today, or the sprint start if later, minus team days off.
{
  const before = teamCapacity(base({ today: "2026-11-01" }));
  check("before the sprint every day is left", before.daysLeft === 10 && before.workDays === 10, before);
  const middle = teamCapacity(base({ today: "2026-11-30", teamDaysOff: [{ start: "2026-12-01T00:00:00Z", end: "2026-12-01T00:00:00Z" }] }));
  check("team day off removes a day", middle.workDays === 9 && middle.daysLeft === 4, middle);
  const after = teamCapacity(base({ today: "2026-12-10" }));
  check("after the sprint no days are left", after.daysLeft === 0);
}

// Capacity, days off and activities.
{
  const result = teamCapacity(
    base({
      today: "2026-11-30",
      people: [
        {
          id: "a",
          uniqueName: "ana@contoso.com",
          name: "Ana",
          activities: [{ name: "Development", perDay: 6 }],
          daysOff: [{ start: "2026-12-03T00:00:00Z", end: "2026-12-04T00:00:00Z" }],
        },
        {
          id: "b",
          uniqueName: "ben@contoso.com",
          name: "Ben",
          activities: [
            { name: "Development", perDay: 2 },
            { name: "Testing", perDay: 4 },
          ],
          daysOff: [],
        },
        { id: "c", uniqueName: "cy@contoso.com", name: "Cy", activities: [], daysOff: [] },
      ],
      items: [
        { id: 1, assignedTo: { uniqueName: "ANA@contoso.com", name: "Ana" }, activity: "Development", remaining: 10 },
        { id: 2, assignedTo: { id: "a", name: "Ana L." }, remaining: 9 },
        { id: 3, assignedTo: { uniqueName: "ben@contoso.com", name: "Ben" }, remaining: 5 },
        { id: 4, assignedTo: { uniqueName: "ben@contoso.com", name: "Ben" }, activity: "Testing", remaining: 12 },
        { id: 5, remaining: 3 },
        { id: 6, assignedTo: { uniqueName: "dee@contoso.com", name: "Dee" }, activity: "Design", remaining: 4 },
        { id: 7, assignedTo: { uniqueName: "cy@contoso.com", name: "Cy" }, remaining: -2 },
      ],
    }),
  );
  const person = (name: string) => result.people.find((row) => row.name === name);
  const activity = (name: string) => result.activities.find((row) => row.name === name);
  // Five days left (Mon 30 Nov to Fri 4 Dec); Ana is off Thursday and Friday.
  check("own days off lower capacity", person("Ana")?.capacity === 18 && person("Ana")?.daysOff === 2, person("Ana"));
  check("capacity per day adds all activities", person("Ben")?.capacity === 30, person("Ben"));
  check("matched by identity id when the name differs", person("Ana")?.work === 19, person("Ana"));
  check("no Activity counts toward the single activity", activity("Development")?.work === 19, activity("Development"));
  check("no Activity with two activities stays Unassigned", activity("")?.work === 8, activity(""));
  check(
    "activity capacity adds people",
    activity("Development")?.capacity === 28 && activity("Testing")?.capacity === 20,
    result.activities,
  );
  check("people without capacity show without capacity", person("Dee")?.capacity === undefined && person("Dee")?.work === 4);
  check("people on the Capacity page with nothing set still show", !!person("Cy") && person("Cy")?.capacity === undefined);
  check("negative remaining work counts as zero", person("Cy")?.work === 0);
  check(
    "unassigned work becomes its own row",
    result.people.some((row) => row.key === "" && row.work === 3),
  );
  check("team totals", result.work === 43 && result.capacity === 48, { work: result.work, capacity: result.capacity });
  check("status green when it fits", loadStatus({ work: 18, capacity: 18 }) === "fits");
  check("status red when over", loadStatus({ work: 41.5, capacity: 36 }) === "over" && loadPercent({ work: 41.5, capacity: 36 }) === 115);
  check("no bar without capacity", loadStatus({ work: 4 }) === "none" && loadPercent({ work: 4 }) === undefined);
  check("no capacity left but work is over", loadStatus({ work: 2, capacity: 0 }) === "over");
}

// Several teams: capacity adds up, a shared task counts once.
{
  const ana = { id: "a", uniqueName: "ana@contoso.com", name: "Ana", daysOff: [] };
  const alpha = teamCapacity(
    base({
      people: [{ ...ana, activities: [{ name: "Development", perDay: 4 }] }],
      items: [
        { id: 1, assignedTo: { uniqueName: "ana@contoso.com", name: "Ana" }, remaining: 20 },
        { id: 9, assignedTo: { uniqueName: "ana@contoso.com", name: "Ana" }, remaining: 5 },
      ],
    }),
  );
  const beta = teamCapacity(
    base({
      team: { id: "t2", name: "Beta" },
      people: [{ ...ana, activities: [{ name: "Testing", perDay: 2 }] }],
      items: [
        { id: 2, assignedTo: { uniqueName: "ana@contoso.com", name: "Ana" }, remaining: 10 },
        { id: 9, assignedTo: { uniqueName: "ana@contoso.com", name: "Ana" }, remaining: 5 },
      ],
    }),
  );
  const all = combine([alpha, beta]);
  const person = all.people.find((row) => row.name === "Ana");
  check("one row per person across teams", all.people.filter((row) => row.name === "Ana").length === 1);
  check("capacity adds across teams", person?.capacity === 60, person);
  check("a task in two teams' areas counts once", person?.work === 35 && all.work === 35, person);
  check("per-team split credits the first team", person?.teams.find((part) => part.team === "Alpha")?.work === 25, person?.teams);
  check("activities from both teams", all.activities.map((row) => row.name).join(",") === "Development,Testing", all.activities);
  check("team totals kept", all.teams.length === 2 && all.capacity === 60);

  // Exports.
  const overview = { ...all, sprintChoice: { kind: "current" as const }, problems: [] };
  const rows = capacityRows(overview, "person");
  check(
    "export rows have a header and each team of a person",
    rows[0].length === 6 && rows.length === 4 && String(rows[2][0]).includes("›"),
    rows,
  );
  const csv = capacityCsv(overview, "team");
  check("csv lists every team and its people", csv.split("\n").length === 5 && csv.includes("Alpha › Ana"), csv);
}

// Sprint choice.
{
  check("current by default", parseSprintChoice(undefined).kind === "current" && parseSprintChoice("current").kind === "current");
  check("a date picks by date", parseSprintChoice("2026-11-30").kind === "date");
  check("anything else is a path", parseSprintChoice("Proj\\Sprint 5").kind === "path");
  const sprints = [
    {
      id: "1",
      name: "Sprint 4",
      path: "Proj\\Sprint 4",
      attributes: { startDate: "2026-11-09T00:00:00Z", finishDate: "2026-11-20T00:00:00Z", timeFrame: 0 },
    },
    {
      id: "2",
      name: "Sprint 5",
      path: "Proj\\Sprint 5",
      attributes: { startDate: "2026-11-23T00:00:00Z", finishDate: "2026-12-04T00:00:00Z", timeFrame: 1 },
    },
  ];
  check("current sprint by time frame", pickSprint(sprints, { kind: "current" })?.id === "2");
  check("sprint on a date", sprintOnDate(sprints, "2026-11-12")?.id === "1");
  check("sprint by name", pickSprint(sprints, { kind: "path", path: "sprint 4" })?.id === "1");
  check("no sprint on a date outside", pickSprint(sprints, { kind: "date", date: "2027-01-01" }) === undefined);
}

// PDF writer: a valid file around a JPEG.
{
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  const pdf = pdfFromJpeg(jpeg, 200, 100);
  const text = new TextDecoder("latin1").decode(pdf);
  check("pdf header and trailer", text.startsWith("%PDF-1.4") && text.trimEnd().endsWith("%%EOF"));
  const xref = Number(/startxref\s+(\d+)/.exec(text)?.[1]);
  check("startxref points at the xref table", text.slice(xref, xref + 4) === "xref", xref);
  const offsets = [...text.matchAll(/(\d{10}) 00000 n/g)].map((match) => Number(match[1]));
  check(
    "every object offset is right",
    offsets.length === 5 && offsets.every((offset, index) => text.slice(offset).startsWith(`${index + 1} 0 obj`)),
    offsets,
  );
  check("the image is embedded as JPEG", text.includes("/DCTDecode") && text.includes("/Width 200"));
}

if (failures) {
  console.log(`${failures} failed`);
  process.exit(1);
}
