import { getCardIcon } from "@/lib/card-icons"
import { contraste } from "@/lib/color-marca"
import { cn } from "@/lib/utils"

interface CustomerCardListIconProps {
  iconName: string | null
  businessLogo: string | null
  businessName: string
  brandColor: string
  className?: string
}

export function CustomerCardListIcon({
  iconName,
  businessLogo,
  businessName,
  brandColor,
  className,
}: CustomerCardListIconProps) {
  const icon = getCardIcon(iconName)
  const IconComp = icon?.Icon

  return (
    <div
      className={cn(
        "w-10 h-10 rounded-xl flex items-center justify-center font-bold shrink-0 overflow-hidden",
        className,
      )}
      style={{ backgroundColor: brandColor, color: contraste("#ffffff", brandColor) >= 4.5 ? "#ffffff" : "#000000" }}
    >
      {iconName === "logo" && businessLogo ? (
        <img src={businessLogo} alt="" className="w-full h-full object-contain" />
      ) : IconComp ? (
        <IconComp className="h-5 w-5" />
      ) : (
        businessName.charAt(0)
      )}
    </div>
  )
}
