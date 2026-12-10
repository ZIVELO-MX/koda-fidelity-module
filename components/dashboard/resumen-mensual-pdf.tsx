import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer"
import { COLORES_KODA, textosDelResumen, type ResumenMensual } from "@/lib/resumen-mensual"

const { naranja, tinta, crema } = COLORES_KODA

// Formato de historia (9:16), como un resumen de fin de año.
const TAMANO: [number, number] = [360, 640]

const estilos = StyleSheet.create({
  pagina: { padding: 36, fontFamily: "Helvetica", justifyContent: "space-between" },
  marca: { fontSize: 10, fontFamily: "Helvetica-Bold", letterSpacing: 1 },
  pie: { fontSize: 9 },
  enorme: { fontSize: 44, fontFamily: "Helvetica-Bold", lineHeight: 1.05 },
  grande: { fontSize: 40, fontFamily: "Helvetica-Bold" },
  etiqueta: { fontSize: 13 },
  nota: { fontSize: 10, marginTop: 4 },
  cifra: { marginBottom: 26 },
})

/**
 * Helvetica del PDF solo trae Latin-1: el menos tipográfico y los espacios
 * finos de `Intl` se cambian por sus equivalentes, sin tocar las cifras.
 */
const paraPdf = (texto: string) => texto.replace(/−/g, "-").replace(/[   ]/g, " ")
const conMayuscula = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1)

/** Las cuatro páginas del resumen, con los mismos textos que la vista. */
export function ResumenMensualPdf({ resumen, negocio }: { resumen: ResumenMensual; negocio: string }) {
  const textos = textosDelResumen(resumen)
  const mes = conMayuscula(textos.mes)
  return (
    <Document title={`Resumen de ${textos.mes} · ${negocio}`} author="Koda Fidelity" language="es-MX">
      <Page size={TAMANO} style={[estilos.pagina, { backgroundColor: tinta, color: crema }]}>
        <Text style={[estilos.marca, { color: naranja }]}>KODA FIDELITY</Text>
        <View>
          <Text style={[estilos.etiqueta, { color: naranja, marginBottom: 10 }]}>Tu mes en {paraPdf(negocio)}</Text>
          <Text style={estilos.enorme}>{paraPdf(mes)}</Text>
        </View>
        <Text style={estilos.pie}>Resumen mensual</Text>
      </Page>

      <Page size={TAMANO} style={[estilos.pagina, { backgroundColor: naranja, color: tinta }]}>
        <Text style={estilos.marca}>{paraPdf(mes.toUpperCase())}</Text>
        <View>
          {textos.cifras.map(cifra => (
            <View key={cifra.etiqueta} style={estilos.cifra}>
              <Text style={estilos.etiqueta}>{cifra.etiqueta}</Text>
              <Text style={estilos.grande}>{cifra.valor}</Text>
              {cifra.cambio ? <Text style={estilos.nota}>{paraPdf(cifra.cambio)}</Text> : null}
            </View>
          ))}
        </View>
        <Text style={estilos.pie}>Comparado con el mes anterior.</Text>
      </Page>

      <Page size={TAMANO} style={[estilos.pagina, { backgroundColor: tinta, color: crema }]}>
        <Text style={[estilos.marca, { color: naranja }]}>{paraPdf(mes.toUpperCase())}</Text>
        <View>
          <Text style={estilos.etiqueta}>{textos.tiempo.etiqueta}</Text>
          <Text style={[estilos.enorme, { color: naranja, marginVertical: 8 }]}>{textos.tiempo.valor}</Text>
          <Text style={estilos.nota}>{paraPdf(textos.tiempo.nota)}</Text>
        </View>
        <Text style={estilos.pie}>Días de calendario del primer sello a la tarjeta llena.</Text>
      </Page>

      <Page size={TAMANO} style={[estilos.pagina, { backgroundColor: crema, color: tinta }]}>
        <Text style={[estilos.marca, { color: naranja }]}>KODA FIDELITY</Text>
        <View>
          <Text style={[estilos.etiqueta, { marginBottom: 8 }]}>{paraPdf(negocio)}</Text>
          <Text style={estilos.nota}>{paraPdf(textos.periodo)}</Text>
          <Text style={estilos.nota}>{paraPdf(textos.zona)}</Text>
          <Text style={estilos.nota}>{paraPdf(textos.guardado)}</Text>
        </View>
        <Text style={estilos.pie}>Gracias por consentir a tus clientes.</Text>
      </Page>
    </Document>
  )
}
