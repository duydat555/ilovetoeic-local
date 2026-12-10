import { useEffect } from "react";
import { usePathname, router } from "expo-router";
import { useSession } from "./session";
export function AccountRouteGuard() {
  const { user, ready } = useSession();
  const path = usePathname();
  useEffect(() => {
    if (!ready) return;
    const blocked =
      !!user &&
      (user.approvalStatus === "pending" ||
        user.approvalStatus === "rejected" ||
        user.isFrozen ||
        (!!user.accessExpiresAt &&
          Date.parse(user.accessExpiresAt) < Date.now()));
    if (blocked && path !== "/account-status")
      router.replace("/account-status");
    else if (!blocked && path === "/account-status") router.replace("/(tabs)");
  }, [user, ready, path]);
  return null;
}
