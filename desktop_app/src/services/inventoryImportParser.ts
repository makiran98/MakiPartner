export interface ParsedInventoryItem {
  id:string
  nombre:string
  categoria:string
  cantidad:number
  valorUnitario:number
  unidadMedida:string
  notas:string
  estado:'Bueno'
  ubicacion:string
}
function parseImportNumber(raw:string):number {
  const value=raw.trim().replace(/[^\d,.-]/g,'')
  if(!value) return NaN
  const comma=value.lastIndexOf(','),dot=value.lastIndexOf('.')
  let normalized=value
  if(comma>=0&&dot>=0) {
    const decimal=comma>dot?',':'.'
    normalized=value.replace(decimal===','?/\./g:/,/g,'').replace(decimal,'.')
  } else if(comma>=0) normalized=/,\d{1,2}$/.test(value)?value.replace(/\./g,'').replace(',','.'):value.replace(/,/g,'')
  else if((value.match(/\./g)||[]).length>1) normalized=value.replace(/\./g,'')
  else if(dot>=0&&!/\.\d{1,2}$/.test(value)) normalized=value.replace(/\./g,'')
  return Number(normalized)
}
export function parseInventoryText(texto:string):ParsedInventoryItem[] {
  if(!texto.trim()) return []
  const rows=texto.split(/\r?\n/).filter(line=>line.trim().length>2)
  const result:ParsedInventoryItem[]=[]
  const quantityPattern=/(?:\bx\s*(\d{1,7})\b|\b(\d{1,7})\s*(?:x|unid(?:ades?)?|pcs?|u|piezas?|sacos?|frascos?|cajas?|fundas?|kit|kg|lt?s?|m\b))/i
  const currencyPattern=/(?:\$|USD\s*)\s*(\d[\d.,]*)/i
  const numberPattern=/\d[\d.,]*/g
  rows.forEach((line,index)=>{
    const quantityMatch=quantityPattern.exec(line)
    const quantity=quantityMatch?Number(quantityMatch[1]||quantityMatch[2]):1
    const currencyMatch=currencyPattern.exec(line)
    let unitPrice=currencyMatch?parseImportNumber(currencyMatch[1]):NaN
    if(!Number.isFinite(unitPrice)) {
      const numbers=[...line.matchAll(numberPattern)]
      const priceToken=numbers.find(match=>!quantityMatch||(match.index??-1)<quantityMatch.index||(match.index??-1)>=quantityMatch.index+quantityMatch[0].length)
      unitPrice=priceToken?parseImportNumber(priceToken[0]):NaN
    }
    if(!Number.isSafeInteger(quantity)||quantity<=0||!Number.isFinite(unitPrice)||unitPrice<0||unitPrice>=1_000_000) return
    const name=line.replace(currencyPattern,'').replace(quantityPattern,'').replace(/\$?\s*\d[\d.,]*/g,'').replace(/\s+/g,' ').trim().replace(/^[-:;,.]+|[-:;,.]+$/g,'')
    if(name.length<2) return
    const low=name.toLowerCase()
    let category='Otro'
    if(/comput|laptop|pc|monitor|servidor|teclad|mouse|impres/i.test(low)) category='Tecnología'
    else if(/silla|escritorio|mesa|mueble|estante|armario/i.test(low)) category='Mobiliario'
    else if(/balanceado|larva|semilla|insumo|abono|fertil/i.test(low)) category='Insumos'
    else if(/camiseta|jean|ropa|blusa|vestido|calzado|zapato/i.test(low)) category='Mercadería'
    else if(/pastilla|medicament|suero|alcohol|fármaco|antibiótico/i.test(low)) category='Medicamento'
    else if(/bebida|gaseosa|agua|jugo|leche|alimento/i.test(low)) category='Alimentos'
    else if(/herramienta|martillo|taladro|sierra|llave/i.test(low)) category='Herramientas'
    result.push({id:'parse-'+Date.now()+'-'+index,nombre:name.slice(0,80),categoria:category,cantidad:quantity,valorUnitario:unitPrice,unidadMedida:quantityMatch?quantityMatch[0].replace(/x\s*|\d+\s*/gi,'').trim()||'Unidades':'Unidades',estado:'Bueno',ubicacion:'Por asignar',notas:'Importado para revisión; verificar cantidad y costo antes de confirmar.'})
  })
  return result
}
