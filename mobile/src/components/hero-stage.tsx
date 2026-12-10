import React from "react";
import { View, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import { colors } from "../core/theme";

/** Design frame is 402pt wide; the Hero Header is 512 (full) or 274 (short) tall. */
export const DESIGN_W = 402;

/**
 * Navy hero with study objects and the paper wave from the Figma Hero Header.
 * `area` is the height available for the hero; art scales to fit and children
 * receive `u`, which converts Figma points to this device's points.
 */
export function HeroStage({
  area,
  objects,
  full = true,
  children,
}: {
  area: number;
  objects?: number;
  full?: boolean;
  children?: (u: (n: number) => number) => React.ReactNode;
}) {
  const { width } = useWindowDimensions();
  const designH = full ? 512 : 274;
  const s = Math.min(Math.min(width, 520) / DESIGN_W, area / designH);
  const u = (n: number) => n * s;
  const wave = full
    ? require("../../assets/figma/wave-full.svg")
    : require("../../assets/figma/wave-short.svg");
  return (
    <View
      style={{ height: area, width: "100%", backgroundColor: colors.hero }}
      pointerEvents="box-none"
    >
      <Image
        source={wave}
        contentFit="fill"
        style={{
          position: "absolute",
          bottom: 0,
          width: "100%",
          height: u(full ? 246 : 124),
        }}
      />
      <View
        style={{
          position: "absolute",
          bottom: 0,
          alignSelf: "center",
          width: u(DESIGN_W),
          height: u(designH),
        }}
        pointerEvents="box-none"
      >
        {objects !== undefined && (
          <Image
            source={objects}
            contentFit="cover"
            style={{
              position: "absolute",
              top: u(48),
              width: u(DESIGN_W),
              height: u(DESIGN_W),
            }}
          />
        )}
        {/* the wave must sit above the objects but below the mascot */}
        <Image
          source={wave}
          contentFit="fill"
          style={{
            position: "absolute",
            top: u(full ? 266 : 150),
            width: u(DESIGN_W),
            height: u(full ? 246 : 124),
          }}
        />
        {children?.(u)}
      </View>
    </View>
  );
}

export const art = {
  objects: [
    require("../../assets/figma/objects-1.png") as number,
    require("../../assets/figma/objects-2.png") as number,
    require("../../assets/figma/objects-3.png") as number,
  ],
  sit: require("../../assets/figma/mascot-sit.png") as number,
  marker: require("../../assets/figma/ob1-mascot.png") as number,
  headphones: require("../../assets/figma/ob2-mascot.png") as number,
  stack: require("../../assets/figma/ob3-mascot.png") as number,
  ground: require("../../assets/figma/ground.svg") as number,
};
