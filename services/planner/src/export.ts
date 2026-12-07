import ExcelJS from "exceljs";
import { macrosForQty, unitLabel } from "@thalifit/core";
import type { PlanDto } from "./plan-repo.js";

const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const SLOT_LABEL: Record<string, string> = { breakfast: "Breakfast", lunch: "Lunch", snack: "Evening Snack", dinner: "Dinner" };
const HEADER_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F172A" } };
const TOTAL_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD1FAE5" } };

/** Strip characters spreadsheet apps treat as formulas to prevent CSV/Excel injection. */
const safeCell = (s: string) => (/^[=+\-@\t\r]/.test(s) ? `'${s}` : s);

interface WorkoutDayLike {
  dayIndex: number;
  focus: string;
  exercises: { name: string; sets: number; reps: string; load: string; note: string }[];
}

/**
 * Builds an .xlsx where every total is a live formula: users can edit quantities
 * in Excel / Google Sheets and calories, protein and fibre recalculate.
 */
export async function buildPlanWorkbook(plan: PlanDto, opts: { name: string; workouts: WorkoutDayLike[] | null }): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "ThaliFit";
  wb.created = new Date();

  const summary = wb.addWorksheet("Week Summary", { views: [{ state: "frozen", ySplit: 5 }] });
  summary.columns = [{ width: 14 }, { width: 13 }, { width: 16 }, { width: 14 }, { width: 13 }, { width: 11 }, { width: 13 }];
  summary.addRow([`ThaliFit weekly plan — ${safeCell(opts.name || "My plan")}`]).font = { bold: true, size: 14 };
  const t = plan.targets as Record<string, number>;
  summary.addRow([`Week of ${plan.weekStart}`, "", `Targets: ${t.calories} kcal`, `${t.protein} g protein`, `${t.fiber} g fibre`, `${t.waterMl} ml water`]);
  summary.addRow(["Edit the Qty column on any day sheet — totals update automatically. Values are estimates."]).font = { italic: true, color: { argb: "FF64748B" } };
  summary.addRow([]);
  const head = summary.addRow(["Day", "Date", "Calories (kcal)", "Protein (g)", "Carbs (g)", "Fat (g)", "Fibre (g)"]);
  head.eachCell((c) => {
    c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = HEADER_FILL;
  });

  for (const day of plan.days) {
    const ws = wb.addWorksheet(DAY_NAMES[day.dayIndex]!);
    ws.columns = [
      { width: 15 }, { width: 42 }, { width: 8 }, { width: 9 }, { width: 8 },
      { width: 11 }, { width: 11 }, { width: 11 }, { width: 10 }, { width: 11 },
      { width: 12 }, { width: 12 }, { width: 11 }, { width: 10 }, { width: 11 },
    ];
    ws.addRow([`${DAY_NAMES[day.dayIndex]} ${day.date}${day.isFasting ? " — vrat / fasting day" : ""}`]).font = { bold: true, size: 13 };
    ws.addRow(["Nutrients are per 100 g / 100 ml, or per piece when Basis = piece."]).font = { italic: true, color: { argb: "FF64748B" } };
    ws.addRow([]);
    const h = ws.addRow(["Meal", "Food", "Qty", "Unit", "Basis", "kcal/basis", "Protein/basis", "Carbs/basis", "Fat/basis", "Fibre/basis", "Calories", "Protein (g)", "Carbs (g)", "Fat (g)", "Fibre (g)"]);
    h.eachCell((c) => {
      c.font = { bold: true, color: { argb: "FFFFFFFF" } };
      c.fill = HEADER_FILL;
    });
    const first = ws.rowCount + 1;
    for (const meal of day.meals) {
      for (const it of meal.items) {
        const r = ws.rowCount + 1;
        const tot = macrosForQty(it.per, it.basis, it.qty);
        const f = (col: string, value: number, dp: number) => ({ formula: `ROUND(IF($E${r}="piece",$C${r},$C${r}/100)*${col}${r},${dp})`, result: Number(value.toFixed(dp)) });
        ws.addRow([
          SLOT_LABEL[meal.slot],
          safeCell(it.name),
          it.qty,
          unitLabel(it.basis, it.pieceName ?? undefined),
          it.basis,
          it.per.kcal,
          it.per.protein,
          it.per.carbs,
          it.per.fat,
          it.per.fiber,
          f("F", tot.kcal, 0),
          f("G", tot.protein, 1),
          f("H", tot.carbs, 1),
          f("I", tot.fat, 1),
          f("J", tot.fiber, 1),
        ]);
        ws.getCell(`C${r}`).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEF9C3" } };
      }
    }
    const last = Math.max(first, ws.rowCount);
    const totalRow = ws.rowCount + 1;
    const sum = (col: string, v: number) => ({ formula: `SUM(${col}${first}:${col}${last})`, result: v });
    const totalLine = ws.addRow(["DAILY TOTAL", "", "", "", "", "", "", "", "", "", sum("K", day.totals.kcal), sum("L", day.totals.protein), sum("M", day.totals.carbs), sum("N", day.totals.fat), sum("O", day.totals.fiber)]);
    totalLine.font = { bold: true };
    totalLine.eachCell((c) => (c.fill = TOTAL_FILL));

    const sheet = `'${DAY_NAMES[day.dayIndex]}'`;
    summary.addRow([
      DAY_NAMES[day.dayIndex],
      day.date,
      { formula: `${sheet}!K${totalRow}`, result: day.totals.kcal },
      { formula: `${sheet}!L${totalRow}`, result: day.totals.protein },
      { formula: `${sheet}!M${totalRow}`, result: day.totals.carbs },
      { formula: `${sheet}!N${totalRow}`, result: day.totals.fat },
      { formula: `${sheet}!O${totalRow}`, result: day.totals.fiber },
    ]);

    const wd = opts.workouts?.find((w) => w.dayIndex === day.dayIndex);
    if (wd?.exercises.length) {
      ws.addRow([]);
      ws.addRow([`Workout — ${wd.focus.replace(/_/g, " ")}`]).font = { bold: true };
      ws.addRow(["Exercise", "", "Sets", "Reps", "", "Load"]).font = { bold: true };
      for (const e of wd.exercises) ws.addRow([safeCell(e.name), safeCell(e.note), e.sets, safeCell(e.reps), "", safeCell(e.load)]);
    }
  }
  const avgRow = summary.addRow([
    "WEEKLY AVERAGE",
    "",
    { formula: "ROUND(AVERAGE(C6:C12),0)" },
    { formula: "ROUND(AVERAGE(D6:D12),1)" },
    { formula: "ROUND(AVERAGE(E6:E12),1)" },
    { formula: "ROUND(AVERAGE(F6:F12),1)" },
    { formula: "ROUND(AVERAGE(G6:G12),1)" },
  ]);
  avgRow.font = { bold: true };
  avgRow.eachCell((c) => (c.fill = TOTAL_FILL));

  return Buffer.from(await wb.xlsx.writeBuffer());
}
