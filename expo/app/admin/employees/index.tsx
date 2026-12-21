import { useRouter } from "expo-router";
import { FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar, Badge, Btn, Empty, Row } from "@/components/kit";
import { readable } from "@/lib/layout";
import { useDB } from "@/lib/store";
import { fa } from "@/lib/time";

export default function Employees() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const db = useDB();
  const faces = new Set(db.faces.map((f) => f.employeeId));
  const list = [...db.employees].sort((a, b) => Number(b.active) - Number(a.active) || a.fullName.localeCompare(b.fullName, "fa"));
  return (
    <View className="flex-1 bg-background" style={{ direction: "rtl" }}>
      <FlatList
        data={list}
        keyExtractor={(e) => e.id}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[readable, { padding: 16, paddingBottom: 24 }]}
        ItemSeparatorComponent={() => <View className="h-stack" />}
        ListEmptyComponent={<Empty icon="person.badge.plus" title="هنوز کارمندی ثبت نشده است" description="کارمند را اضافه کنید، سپس چهره او را ثبت کنید تا بتواند تردد ثبت کند." />}
        renderItem={({ item }) => (
          <View className="overflow-hidden rounded-card bg-card">
            <Row
              left={<Avatar employee={item} />}
              title={item.fullName}
              subtitle={`شناسه ${fa(item.code)}`}
              right={<Badge label={!item.active ? "غیرفعال" : faces.has(item.id) ? "چهره ثبت‌شده" : "بدون چهره"} tone={!item.active ? "muted" : faces.has(item.id) ? "ok" : "warn"} />}
              onPress={() => router.push({ pathname: "/admin/employees/[id]", params: { id: item.id } })}
            />
          </View>
        )}
      />
      <View className="border-t-hairline border-border bg-background px-inset pt-item" style={{ paddingBottom: insets.bottom + 12 }}>
        <View style={readable}>
          <Btn label="افزودن کارمند" onPress={() => router.push("/admin/employees/edit")} />
        </View>
      </View>
    </View>
  );
}
