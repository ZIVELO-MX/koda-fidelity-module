import { soloAdministradores } from "@/lib/solo-administradores"

export default async function SoloAdministradoresLayout({ children }: { children: React.ReactNode }) {
  await soloAdministradores()
  return children
}
