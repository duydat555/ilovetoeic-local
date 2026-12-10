module.exports = {
  preset: "jest-expo",
  moduleNameMapper: {
    "^lucide-react-native$":
      "<rootDir>/node_modules/lucide-react-native/dist/cjs/lucide-react-native.js",
  },
  modulePaths: ["<rootDir>/node_modules"],
  testMatch: ["<rootDir>/tests/**/*.test.[jt]s?(x)"],
  clearMocks: true,
  forceExit: true,
  setupFiles: ["<rootDir>/tests/setup.ts"],
  transformIgnorePatterns: [
    "node_modules/(?!((jest-)?react-native|@react-native(-community)?|expo(nent)?|@expo(nent)?/.*|@expo/.*|expo-.*|react-native-.*|lucide-react-native)/)",
  ],
};
