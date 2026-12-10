import React from "react";
import { View } from "react-native";
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import { colors } from "../core/theme";
export function GlassControls({ children }: React.PropsWithChildren) {
  return isLiquidGlassAvailable() ? (
    <GlassView
      style={{ padding: 16, borderRadius: 24 }}
      glassEffectStyle="regular"
    >
      {children}
    </GlassView>
  ) : (
    <View
      style={{ padding: 16, borderRadius: 24, backgroundColor: colors.canvas }}
    >
      {children}
    </View>
  );
}
