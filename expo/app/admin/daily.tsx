import { useState } from "react";

import { ExportButtons } from "@/components/ExportButtons";
import { Avatar, Badge, DaySwitcher, Empty, Row, Screen, Section, type Tone } from "@/components/kit";
import { dayInfo, type DayStatus } from "@/lib/engine/month";
import { STATUS_TEXT, dailyPdf, dailyRows } from "@/lib/export/reports";
import { useDB } from "@/lib/store";
import { clock, dayKeyOf, dayLabel, hm } from "@/lib/time";

const TONE: Record<DayStatus, Tone> = { present: "ok", incomplete: "warn", leave: "info", absent_j: "info", absent_u: "bad", waiting: "muted", off: "muted", future: "muted", none: "muted" };

export default function Daily() {
  const db = useDB();
  const now = Date.now();
  const [day, setDay] = useState(dayKeyOf(now));
  const rows = db.employees.map((e) => ({ e, d: dayInfo(db, e, day, now) })).filter((x) => x.d.status !== "none");
  const holiday = db.holidays.find((h) => h.day === day);
  return (
    <Screen>
      <DaySwitcher day={day} onChange={setDay} max={dayKeyOf(now)} />
      {rows.length ? (
        <Section footer={holiday ? `تعطیل: ${holiday.title}` : undefined}>
          {rows.map(({ e, d }) => {
            const notes = [...d.absences.map((a) => a.reason), d.leave?.note, ...d.sessions.map((s) => s.note)].filter(Boolean).join(" · ");
            const times = d.firstIn ? `ورود ${clock(d.firstIn)} · ${d.lastOut ? `خروج ${clock(d.lastOut)} · حضور ${hm(d.workedMin)}` : "خروج ثبت نشده"}` : "بدون تردد";
            const extra = `${d.lateMin ? ` · تأخیر ${hm(d.lateMin)}` : ""}${d.earlyMin ? ` · خروج زودهنگام ${hm(d.earlyMin)}` : ""}${d.manual ? " · ثبت مدیر" : ""}${notes ? ` · ${notes}` : ""}`;
            return <Row key={e.id} left={<Avatar employee={e} size={40} />} title={e.fullName} subtitle={times + extra} right={<Badge label={STATUS_TEXT[d.status]} tone={TONE[d.status]} />} />;
          })}
        </Section>
      ) : (
        <Empty icon="doc.text" title="برای این روز کارمندی نیست" description={dayLabel(day)} />
      )}
      {rows.length ? <ExportButtons name={`ariana-daily-${day}`} pdf={() => dailyPdf(db, day, now)} sheets={() => [{ name: "گزارش روزانه", rows: dailyRows(db, day, now) }]} csv={() => dailyRows(db, day, now)} /> : null}
    </Screen>
  );
}
