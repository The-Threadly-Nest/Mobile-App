export const colors = { primary: "#F96951", secondary: "#453332", background: "#FFFFFF", grey: "#DFDFDF", additionalText: "#404040", progress: "#F1E194", body: "#000000", success: "#43A047" } as const;
// Rounded inputs/search are an explicit product override of the PDF's 8px inputs.
export const radii = { button: 36, input: 36, search: 36, chat: 12, exploreCard: 8, commentCard: 24, fashionHouseCard: 24, productDetails: 8 } as const;
export const textStyles = {
  headingL: { fontFamily: "Fraunces-SemiBold", fontSize: 24, lineHeight: 32 },
  headingS: { fontFamily: "Fraunces-SemiBold", fontSize: 16, lineHeight: 24 },
  editorial: { fontFamily: "Fraunces-Regular", fontSize: 16, lineHeight: 24 },
  titleSemibold: { fontFamily: "InstrumentSans-SemiBold", fontSize: 20, lineHeight: 28 },
  titleMedium: { fontFamily: "InstrumentSans-Medium", fontSize: 20, lineHeight: 28 },
  bodyL: { fontFamily: "InstrumentSans-Regular", fontSize: 16, lineHeight: 24 },
  bodyLMedium: { fontFamily: "InstrumentSans-Medium", fontSize: 16, lineHeight: 24 },
  bodyLSemibold: { fontFamily: "InstrumentSans-SemiBold", fontSize: 16, lineHeight: 24 },
  bodyM: { fontFamily: "InstrumentSans-Regular", fontSize: 14, lineHeight: 20 },
  bodyMMedium: { fontFamily: "InstrumentSans-Medium", fontSize: 14, lineHeight: 20 },
  bodyMSemibold: { fontFamily: "InstrumentSans-SemiBold", fontSize: 14, lineHeight: 20 },
  caption: { fontFamily: "InstrumentSans-Regular", fontSize: 12, lineHeight: 18 },
  captionMedium: { fontFamily: "InstrumentSans-Medium", fontSize: 12, lineHeight: 18 },
} as const;
