import { useState } from "react";
import { FlatList, View } from "react-native";

import { Choice, Empty, T } from "@/components/kit";
import { readable } from "@/lib/layout";
import { useDB } from "@/lib/store";
import { dateTime } from "@/lib/time";

const ACTOR = { manager: "مدیر", system: "سامانه", kiosk: "ثبت تردد" } as const;

export default function Audit() {
  const db = useDB();
  const [filter, setFilter] = useState<"all" | "manager" | "system">("all");
  const list = db.audit.filter((l) => filter === "all" || l.actor === filter).reverse();
  return (
    <View className="flex-1 bg-background" style={{ direction: "rtl" }}>
      <FlatList
        data={list}
        keyExtractor={(l) => l.id}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[readable, { padding: 16, paddingBottom: 40 }]}
        ListHeaderComponent={
          <View className="pb-inset">
            <Choice value={filter} onChange={setFilter} options={[{ label: "همه", value: "all" }, { label: "تغییرات مدیر", value: "manager" }, { label: "ثبت‌های خودکار", value: "system" }]} />
          </View>
        }
        ItemSeparatorComponent={() => <View className="h-hairline bg-border" />}
        ListEmptyComponent={<Empty icon="arrow.counterclockwise" title="هنوز تغییری ثبت نشده است" description="هر تغییر در کارکنان، موظفی، مرخصی، غیبت، تسویه و تنظیمات با زمان و دلیل اینجا می‌ماند." />}
        renderItem={({ item }) => (
          <View className="gap-[2px] py-item">
            <T w="medium">{item.summary}</T>
            {item.before || item.after ? <T size={13} className="text-muted-foreground">{`${item.before ? `قبلی: ${item.before}` : ""}${item.before && item.after ? "  ←  " : ""}${item.after ? `جدید: ${item.after}` : ""}`}</T> : null}
            {item.reason ? <T size={13} className="text-muted-foreground">{`دلیل: ${item.reason}`}</T> : null}
            <T size={13} className="text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>{`${ACTOR[item.actor]} · ${dateTime(item.at)}`}</T>
          </View>
        )}
      />
    </View>
  );
}
