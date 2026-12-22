import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { LogoUploadTipProvider, useLogoUploadTip } from "../logo-upload-tip"

function UploadActions() {
  const upload = useLogoUploadTip()
  return (
    <>
      <button onClick={() => upload({ width: 100, height: 100 })}>Cuadrado</button>
      <button onClick={() => upload({ width: 150, height: 100 })}>Rectangular</button>
    </>
  )
}

const tip = () => screen.queryByRole("dialog", { name: /juegan en cuadrado/ })

beforeEach(() => localStorage.clear())
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe("aviso de carga de Logo", () => {
  it("muestra el aviso una vez para un cuadrado y con cada rectangular", async () => {
    const fetchCore = vi.fn()
      .mockResolvedValueOnce(Response.json({ firstUpload: true }))
      .mockImplementation(async () => Response.json({ firstUpload: false }))
    vi.stubGlobal("fetch", fetchCore)
    render(<LogoUploadTipProvider businessId="negocio"><UploadActions /></LogoUploadTipProvider>)

    fireEvent.click(screen.getByText("Cuadrado"))
    expect(await screen.findByRole("dialog")).toBeInTheDocument()
    fireEvent.click(screen.getByText("Entendido"))
    await waitFor(() => expect(tip()).toBeNull())

    fireEvent.click(screen.getByText("Cuadrado"))
    await waitFor(() => expect(fetchCore).toHaveBeenCalledTimes(2))
    expect(tip()).toBeNull()

    for (let index = 0; index < 2; index++) {
      fireEvent.click(screen.getByText("Rectangular"))
      expect(await screen.findByRole("dialog")).toBeInTheDocument()
      fireEvent.click(screen.getByText("Entendido"))
      await waitFor(() => expect(tip()).toBeNull())
    }
  })

  it("respeta una carga ya registrada por otro producto", async () => {
    const fetchCore = vi.fn(async () => Response.json({ firstUpload: false }))
    vi.stubGlobal("fetch", fetchCore)
    render(<LogoUploadTipProvider businessId="compartido"><UploadActions /></LogoUploadTipProvider>)
    fireEvent.click(screen.getByText("Cuadrado"))
    await waitFor(() => expect(fetchCore).toHaveBeenCalledOnce())
    expect(tip()).toBeNull()
  })

  it("puede mostrar la primera carga en onboarding antes de crear el negocio", async () => {
    const fetchCore = vi.fn()
    vi.stubGlobal("fetch", fetchCore)
    render(<LogoUploadTipProvider><UploadActions /></LogoUploadTipProvider>)
    fireEvent.click(screen.getByText("Cuadrado"))
    expect(await screen.findByRole("dialog")).toBeInTheDocument()
    expect(fetchCore).not.toHaveBeenCalled()
  })
})
