import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import * as DocumentPicker from "expo-document-picker";
import { API_URL, api, getApiToken } from "../core/api";
export async function pickFile(type: string | string[]) {
  const result = await DocumentPicker.getDocumentAsync({
    type,
    copyToCacheDirectory: true,
    multiple: false,
  });
  return result.canceled ? null : result.assets[0];
}
export async function uploadFile<T>(
  path: string,
  uri: string,
  maxBytes: number,
) {
  const file = new File(uri);
  if (file.size > maxBytes)
    throw new Error("Tệp quá lớn. Hãy chọn tệp nhỏ hơn.");
  return api<T>(path, {
    method: "POST",
    body: await file.arrayBuffer(),
    headers: { "Content-Type": "application/octet-stream" },
  });
}
export async function exportFile(path: string, name: string, mimeType: string) {
  const file = new File(Paths.cache, `${Date.now()}-${name}`);
  await File.downloadFileAsync(API_URL + path, file, {
    headers: { Authorization: `Bearer ${getApiToken()}` },
  });
  if (!(await Sharing.isAvailableAsync()))
    throw new Error("Thiết bị này chưa hỗ trợ chia sẻ tệp.");
  await Sharing.shareAsync(file.uri, {
    mimeType,
    dialogTitle: "Lưu hoặc chia sẻ tệp",
  });
}
