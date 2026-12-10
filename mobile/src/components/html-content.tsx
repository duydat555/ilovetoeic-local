import React, { memo, useMemo } from "react";
import { useWindowDimensions } from "react-native";
import { router } from "expo-router";
import RenderHTML, { defaultSystemFonts } from "react-native-render-html";
import { PressableScale as Pressable } from "./motion";
import { htmlToText } from "../features/vocabulary-study";
import { colors, fonts } from "../core/theme";
const systemFonts = [...defaultSystemFonts, ...Object.values(fonts)];
const baseStyle = {
  color: colors.navy,
  fontFamily: fonts.regular,
  fontSize: 16,
  lineHeight: 27,
};
/** Longest passage text sent to the dictionary as word choices. */
const MAX_LOOKUP_TEXT = 1200;
/**
 * Question/passage HTML. Long-press opens the dictionary with this text so the
 * learner can pick a word ("Tra từ", like highlighting on the web). Pass
 * `lookup={false}` where long-press already means something else.
 */
export const HtmlContent = memo(function HtmlContent({
  html,
  lookup = true,
}: {
  html?: string | null;
  lookup?: boolean;
}) {
  const { width } = useWindowDimensions();
  const source = useMemo(() => ({ html: html || "" }), [html]);
  if (!html) return null;
  const content = (
    <RenderHTML
      contentWidth={Math.min(760, width - 40)}
      source={source}
      systemFonts={systemFonts}
      baseStyle={baseStyle}
    />
  );
  if (!lookup) return content;
  return (
    <Pressable
      accessibilityHint="Nhấn giữ để tra từ trong đoạn này"
      scaleTo={1}
      delayLongPress={450}
      onLongPress={() => {
        const text = htmlToText(html).slice(0, MAX_LOOKUP_TEXT);
        if (/[A-Za-z]{2}/.test(text))
          router.push({ pathname: "/dictionary", params: { context: text } });
      }}
    >
      {content}
    </Pressable>
  );
});
