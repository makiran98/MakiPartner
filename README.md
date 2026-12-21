# 📊 MakiPartner

**MakiPartner** es un sistema integral de contabilidad profesional diseñado para firmas contables y corporaciones. Incluye potentes herramientas para el analisis financiero, conciliacion bancaria inteligente, calculos tributarios y laborales, y gestion avanzada de inventarios y activos.

![MakiPartner](logo%20transparente.png)

## 🌟 Caracteristicas Principales

*   **🏢 Gestion Multi-Empresa:** Administra multiples empresas, clientes y sucursales desde un solo lugar.
*   **🤖 Analisis con Inteligencia Artificial:** Integracion de IA para recomendaciones fiscales y analisis automatico de documentos.
*   **📱 Multiplataforma:** Disponible como aplicacion web y de escritorio (Windows, Mac, Linux).
*   **🌍 Internacionalizacion Dinamica:** Adaptado automaticamente a las normativas de Colombia, Ecuador, Mexico, Peru y USA.
*   **📈 Control de Inventarios y Activos:** Seguimiento en tiempo real con exportacion a PDF y Excel.
*   **💬 Comunicaciones y P2P:** Chat interno para equipos y sincronizacion P2P para trabajo colaborativo sin depender 100% de la nube.
*   **🎨 Diseño Premium:** Interfaz moderna (Glassmorphism), oscura y altamente interactiva.

---

## 🏗️ Estructura del Proyecto

El repositorio esta dividido en las siguientes secciones principales:

*   📂 **desktop_app/**: Contiene el codigo fuente principal (React + TypeScript + Vite + Electron).
*   📂 **landing_page/**: Paginas web promocionales y de checkout.
*   📂 **instalador de windows/**: Ejecutable compilado (.exe).
*   📂 **instalador de linux/**: Ejecutable compilado (.zip).
*   📂 **instalador de mac/**: Guia y configuraciones para compilacion en Mac.

---

## 🚀 Entorno de Desarrollo (Local)

### Requisitos Previos
*   [Node.js](https://nodejs.org/) (Version 18 o superior)
*   NPM (Viene incluido con Node.js)

### Instrucciones

1. **Navegar a la carpeta principal de la app:**
   cd desktop_app

2. **Instalar las dependencias:**
   npm install

3. **Ejecutar el servidor de desarrollo (Modo Web):**
   npm run dev

4. **Ejecutar en modo de Escritorio (Electron):**
   npm run electron:dev

---

## 📦 Compilar Instaladores (Produccion)

Si deseas generar los instaladores listos para distribuir a tus usuarios, navega a \desktop_app\ y utiliza los siguientes comandos:

*   **Para Windows (.exe):**
    npm run electron:build:win

*   **Para Linux (.zip):**
    npm run electron:build:linux

*   **Para Mac (.dmg):**
    *(Nota: Requiere ser ejecutado desde un sistema operativo macOS)*
    npm run electron:build:mac

---

## 🛠️ Tecnologias Utilizadas

*   **Frontend:** React, TypeScript, Vite
*   **Escritorio:** Electron, electron-builder
*   **Estilos:** CSS Vanilla (Glassmorphism, Variables CSS Dinamicas)
*   **Iconos:** Lucide-React
*   **Procesamiento de Archivos:** jsPDF, SheetJS (xlsx), html2canvas

---

*© 2026 Daniel Maki - Imperio Maki. Todos los derechos reservados.*
