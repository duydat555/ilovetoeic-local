import AsyncStorage from "@react-native-async-storage/async-storage";

const key = "ilovetoeic.local.welcome.v1";

export async function hasSeenWelcome(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(key)) === "1";
  } catch {
    return true; // never trap the user on the welcome screen if storage fails
  }
}

export async function markWelcomeSeen() {
  try {
    await AsyncStorage.setItem(key, "1");
  } catch {
    /* non-critical */
  }
}
