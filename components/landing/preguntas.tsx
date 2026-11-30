import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"

// Se exporta porque el JSON-LD de la landing y llms.txt responden con estas
// mismas preguntas: una sola fuente, para que la respuesta que cita un
// asistente sea palabra por palabra la que lee el visitante.
export const PREGUNTAS = [
  {
    pregunta: "¿Mi cliente necesita instalar algo?",
    respuesta:
      "No. Escanea el código con la cámara de su teléfono y su tarjeta se abre en el navegador. No hay aplicación que bajar ni contraseña que recordar.",
  },
  {
    pregunta: "¿Cómo se une alguien a mi tarjeta?",
    respuesta:
      "Escaneando el código QR que imprimes y pones en tu local, o abriendo el enlace que puedes mandar por mensaje. Solo deja su nombre y su correo.",
  },
  {
    pregunta: "¿Y si mi cliente cambia de teléfono?",
    respuesta:
      "Su tarjeta y sus sellos viven en su cuenta, no en el aparato. Entra desde el teléfono nuevo con el mismo correo y sigue donde estaba.",
  },
  {
    pregunta: "¿Necesito una terminal o un lector especial?",
    respuesta:
      "No. Sellas desde el escáner del panel, con la cámara del teléfono o de la tableta que ya tengas.",
  },
  {
    pregunta: "¿Puedo cambiar el diseño después de repartir los códigos?",
    respuesta:
      "Sí. El código impreso sigue sirviendo: apunta a la tarjeta, no al diseño. Cambias los colores o el logo y la tarjeta de todos cambia.",
  },
  {
    // Nombra el producto en la pregunta y en la respuesta: así la respuesta se
    // sostiene sola cuando un asistente la cita fuera de la página.
    pregunta: "¿Cuánto cuesta Koda Fidelity?",
    respuesta:
      "Koda Fidelity cuesta 149 pesos al mes en el plan Lite (1,490 al año) y 299 al mes en el plan Pro (2,990 al año). Crear tu cuenta y diseñar tu tarjeta no cuesta: el plan se contrata cuando la publicas.",
  },
]

export function Preguntas() {
  return (
    <Accordion type="multiple" defaultValue={[PREGUNTAS[0].pregunta]} className="mx-auto max-w-2xl border-y border-border">
      {PREGUNTAS.map(({ pregunta, respuesta }) => (
        <AccordionItem key={pregunta} value={pregunta}>
          <AccordionTrigger className="min-h-11 px-2 py-4 text-base text-foreground">
            {pregunta}
          </AccordionTrigger>
          <AccordionContent className="px-2 pr-8 text-base leading-relaxed text-muted-foreground">
            {respuesta}
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  )
}
