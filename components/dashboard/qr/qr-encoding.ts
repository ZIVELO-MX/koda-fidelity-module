export function qrEncoding(url: string) {
  const bytes = new TextEncoder().encode(url).length
  const available = bytes > 0 && bytes <= 2953
  // H at 58 bytes fits in version 6, before central alignment markers.
  const canShowMark = available && bytes <= 58
  const level = bytes <= 58 ? "H" : bytes <= 1800 ? "M" : "L"
  return { available, canShowMark, level } as const
}
