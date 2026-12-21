import xlsx from 'xlsx';

const workbook = xlsx.readFile('plantillas de inventario/IC-Online-IT-Equipment-Inventory-Template-Example-27025_ES.xlsx');
const sheetName = workbook.SheetNames[0];
const sheet = workbook.Sheets[sheetName];
const data = xlsx.utils.sheet_to_json(sheet, { header: 1 });

console.log("Sheet Name:", sheetName);
console.log("First 10 rows:");
data.slice(0, 10).forEach((row, i) => {
  console.log(`Row ${i}:`, row);
});
