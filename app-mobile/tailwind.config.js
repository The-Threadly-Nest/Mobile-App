/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./app/**/*.{js,jsx,ts,tsx}", "./src/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        charcoal: "#404040",
        tomato: "#F96951",
        mocha: "#453332",
        white: "#FFFFFF",
        // Legacy utility aliases stay compatible, using only the brand palette.
        cream: "#FFFFFF",
        oxblood: "#453332",
        gold: "#F1E194",
        ink: "#453332",
        grey100: "#FFFFFF",
        grey300: "#DFDFDF",
        grey500: "#453332",
        grey700: "#453332",
      },
      textColor: { black: "#000000", charcoal: "#404040" },
      fontFamily: {
        // Preserve utility names while separating editorial and functional text.
        display: ["Fraunces-SemiBold"],
        "display-regular": ["Fraunces-Regular"],
        // Body, buttons, labels, forms, chat — everything small/dense
        body: ["InstrumentSans-Regular"],
        "body-medium": ["InstrumentSans-Medium"],
        "body-semibold": ["InstrumentSans-SemiBold"],
        "body-bold": ["InstrumentSans-Bold"],
      },
      borderRadius: { none: "0px", pill: "999px" },
    },
  },
  plugins: [],
};
