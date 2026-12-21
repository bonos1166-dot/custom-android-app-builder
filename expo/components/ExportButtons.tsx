import { useState } from "react";
import { View } from "react-native";

import { Btn, T, useRun } from "@/components/kit";
import { sharePdf, shareBytes, shareText } from "@/lib/export/share";
import { buildCsv, buildXlsx, type Cell, type SheetData } from "@/lib/export/xlsx";

/** PDF, Excel and CSV of whatever report the screen shows. */
export function ExportButtons({ name, pdf, sheets, csv }: { name: string; pdf: () => string; sheets: () => SheetData[]; csv: () => Cell[][] }) {
  const run = useRun();
  const [busy, setBusy] = useState<string | null>(null);
  const go = (kind: string, action: () => Promise<void>) => async () => {
    setBusy(kind);
    await run(action);
    setBusy(null);
  };
  return (
    <View className="gap-stack">
      <T size={13} w="medium" className="px-inline text-muted-foreground">خروجی گزارش</T>
      <View className="flex-row gap-stack">
        <Btn small kind="tinted" className="flex-1" label="PDF" loading={busy === "pdf"} onPress={go("pdf", () => sharePdf(`${name}.pdf`, pdf()))} />
        <Btn small kind="tinted" className="flex-1" label="Excel" loading={busy === "xlsx"} onPress={go("xlsx", () => shareBytes(`${name}.xlsx`, buildXlsx(sheets()), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))} />
        <Btn small kind="tinted" className="flex-1" label="CSV" loading={busy === "csv"} onPress={go("csv", () => shareText(`${name}.csv`, buildCsv(csv()), "text/csv"))} />
      </View>
    </View>
  );
}
