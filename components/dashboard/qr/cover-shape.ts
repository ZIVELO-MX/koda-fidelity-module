export type MarkShape = "square" | "rounded" | "circle"
export type CoverLogoShape = MarkShape | "rectangle"

export const coverLogoCorners: Record<CoverLogoShape, string> = {
  square: "rounded-none",
  rounded: "rounded-lg",
  circle: "rounded-full",
  rectangle: "rounded-lg",
}
