import { router, type Href } from "expo-router";
import { Alert } from "react-native";
import { studentDestination } from "./student-routes";
export function openScreen(path: string, _title?: string) {
  const target = studentDestination(path);
  if (target) router.push(target as Href);
  else
    Alert.alert(
      "Chưa mở được nội dung",
      "Nội dung này không nằm trong ứng dụng học viên.",
    );
}
