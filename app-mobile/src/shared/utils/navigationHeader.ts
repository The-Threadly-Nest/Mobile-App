// The supplied 24px SVG has 7.5px of empty space before its visible path.
export const navigationHeaderLayout = { flexDirection: "row", columnGap: 8, alignItems: "center", justifyContent: "flex-start" } as const;
export const navigationTitleLayout = { marginLeft: 0, marginStart: 0, paddingLeft: 0, paddingStart: 0, textAlign: "left" } as const;
export function navigationBackLayout(headerInset: number) {
  return { width: 24, minWidth: 24, maxWidth: 24, height: 44, padding: 0, paddingHorizontal: 0, marginRight: 0, marginEnd: 0, marginLeft: 22.5 - headerInset, alignItems: "center", justifyContent: "center", borderWidth: 0, borderRadius: 0, backgroundColor: "transparent", elevation: 0, shadowOpacity: 0 } as const;
}
