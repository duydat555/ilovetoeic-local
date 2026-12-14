import React from "react";
import { describe, expect, it, jest } from "@jest/globals";
import { Pressable, Text, View } from "react-native";
import { ChevronDown } from "lucide-react-native";
import { render, screen } from "@testing-library/react-native";
import { SelectField } from "../src/components/actions";
import { auditTree } from "./helpers/ui-audit";

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), back: jest.fn() },
}));

const audit = () => auditTree(screen.toJSON() as never);

describe("layout rules of the UI audit", () => {
  it("flags a wide tappable row whose icon hugs the text (the broken dropdown)", async () => {
    await render(
      <Pressable
        accessibilityRole="button"
        onPress={() => undefined}
        style={{
          minWidth: 150,
          minHeight: 44,
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
        }}
      >
        <Text>0.75x</Text>
        <ChevronDown size={18} />
      </Pressable>,
    );
    expect(audit().map((f) => f.rule)).toContain("row-not-spread");
  });

  it("accepts the same row once it is spread", async () => {
    await render(
      <Pressable
        accessibilityRole="button"
        onPress={() => undefined}
        style={{
          minWidth: 150,
          minHeight: 44,
          flexDirection: "row",
          justifyContent: "space-between",
        }}
      >
        <Text>0.75x</Text>
        <ChevronDown size={18} />
      </Pressable>,
    );
    expect(audit().map((f) => f.rule)).not.toContain("row-not-spread");
  });

  it("flags a card padded unevenly top and bottom", async () => {
    await render(
      <View
        style={{
          backgroundColor: "white",
          borderRadius: 16,
          paddingTop: 12,
          paddingBottom: 32,
        }}
      >
        <Text>x</Text>
      </View>,
    );
    expect(audit().map((f) => f.rule)).toContain("padding-lopsided");
  });

  it("the real SelectField stays spread even when made wide", async () => {
    await render(
      <SelectField
        label="Tốc độ phát"
        value={1}
        options={[{ value: 1, label: "1x" }]}
        onChange={() => undefined}
        style={{ minWidth: 150 }}
      />,
    );
    expect(audit().map((f) => f.rule)).not.toContain("row-not-spread");
  });
});
