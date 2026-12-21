# MakiPartner — Documentación Técnica Maestra
**Versión:** 1.0.0 (Beta)  
**Autor:** Daniel Maki  
**Contacto:** daniel@makipartner.com  
**Repositorio:** `D:\IMPERIO MAKI\MakiPartner\`  
**Fecha de Creación:** Junio 2026  
**Estado Actual:** Beta cerrada (6 testers activos)

---

## Índice
1. [¿Qué es MakiPartner?](#1-qué-es-makipartner)
2. [Stack Tecnológico Completo](#2-stack-tecnológico-completo)
3. [Arquitectura General del Sistema](#3-arquitectura-general-del-sistema)
4. [Estructura de Carpetas del Proyecto](#4-estructura-de-carpetas-del-proyecto)
5. [Proceso Principal de Electron (Backend)](#5-proceso-principal-de-electron-backend)
6. [Base de Datos: Doble Capa SQLite + Dexie](#6-base-de-datos-doble-capa-sqlite--dexie)
7. [Módulos y Pantallas (Frontend React)](#7-módulos-y-pantallas-frontend-react)
8. [Sistema de Autenticación y Roles](#8-sistema-de-autenticación-y-roles)
9. [Sistema de Licencias Offline](#9-sistema-de-licencias-offline)
10. [Sistema P2P — Conexión entre Despachos](#10-sistema-p2p--conexión-entre-despachos)
11. [Sistema de Internacionalización (i18n)](#11-sistema-de-internacionalización-i18n)
12. [Empaquetado y Distribución](#12-empaquetado-y-distribución)
13. [Página Web Oficial (MakiWeb)](#13-página-web-oficial-makiweb)
14. [Funcionalidades COMPLETADAS](#14-funcionalidades-completadas)
15. [Funcionalidades PENDIENTES (Roadmap con Capital)](#15-funcionalidades-pendientes-roadmap-con-capital)
16. [Guía de Continuación para el Agente](#16-guía-de-continuación-para-el-agente)

---

## 1. ¿Qué es MakiPartner?

MakiPartner es un **software de escritorio de gestión contable y administrativa** con arquitectura **P2P (Peer-to-Peer)**, diseñado exclusivamente para **despachos contables, firmas de auditoría y contadores independientes** en Latinoamérica.

Su propuesta de valor central es:
- **Sin servidores de terceros:** La información financiera de los clientes nunca sale del disco duro del despacho.
- **Sin nubes públicas:** No hay dependencia de Google Drive, Dropbox, AWS, etc.
- **Sin mensualidades:** El modelo de negocio es de **licencia por tiempo** (anual, semestral o vitalicia) pagada una sola vez.
- **Conexión directa encriptada:** Los empleados del despacho se conectan en tiempo real a la computadora del Jefe mediante túneles WebRTC/WebSockets encriptados.

**Mercado objetivo:** Contadores independientes y despachos contables de Ecuador, Colombia, Perú, México y toda Latinoamérica hispanohablante.

---

## 2. Stack Tecnológico Completo

### Frontend (Interfaz de Usuario)
| Tecnología | Versión | Uso |
|---|---|---|
| React | 19.2.7 | Framework principal de UI |
| TypeScript | ~6.0.2 | Tipado estático en todo el proyecto |
| Vite | 8.1.0 | Bundler y servidor de desarrollo |
| Framer Motion | 12.41.0 | Animaciones y transiciones premium |
| Lucide React | 1.21.0 | Librería de íconos |
| TailwindCSS | 4.3.1 | Utilidades de estilos (uso mínimo) |
| CSS Vanilla | — | Estilos principales inline (dark mode) |

### Backend (Proceso Principal Electron)
| Tecnología | Versión | Uso |
|---|---|---|
| Electron | 42.5.0 | Runtime de escritorio multiplataforma |
| Node.js | (bundled) | Runtime del proceso principal |
| CommonJS (.cjs) | — | Módulos del proceso principal Electron |

### Base de Datos
| Tecnología | Versión | Uso |
|---|---|---|
| better-sqlite3 | 12.11.1 | Base de datos SQLite principal (Electron) |
| better-sqlite3-multiple-ciphers | 12.11.1 | Versión encriptada de SQLite |
| Dexie | 4.4.4 | IndexedDB para fallback en navegador/web |
| dexie-encrypted | 2.0.0 | Encriptación de Dexie |

### Networking / P2P
| Tecnología | Versión | Uso |
|---|---|---|
| ws | 8.21.0 | WebSockets para chat y señalización P2P |
| nat-upnp-2 | 3.0.3 | Apertura automática de puertos en el router (UPnP) |
| WebRTC | nativo | Transferencia P2P de archivos entre pares |

### Procesamiento de Documentos
| Tecnología | Versión | Uso |
|---|---|---|
| pdfjs-dist | 6.0.227 | Visualización y lectura de PDFs |
| tesseract.js | 7.0.0 | OCR: extracción de texto de imágenes/PDFs |
| xlsx | 0.18.5 | Lectura y escritura de archivos Excel |
| exceljs | 4.4.0 | Generación avanzada de Excel con formatos |
| jspdf | 4.2.1 | Generación de reportes en PDF |
| jspdf-autotable | 5.0.8 | Tablas automáticas en PDF |
| mammoth | 1.12.0 | Conversión de archivos Word (.docx) a HTML |
| file-saver | 2.0.5 | Descarga de archivos generados |

### Seguridad y Licencias
| Tecnología | Versión | Uso |
|---|---|---|
| crypto-js | 4.2.0 | Encriptación AES para datos sensibles |
| node-machine-id | 1.1.12 | Obtención del ID único del hardware (Hardware Lock) |
| javascript-obfuscator | 5.4.3 | Ofuscación del código JS del frontend |
| zod | 4.4.3 | Validación de esquemas de datos |

### Actualización Automática
| Tecnología | Versión | Uso |
|---|---|---|
| electron-updater | 6.8.9 | Auto-update (instalado pero sin configurar) |

---

## 3. Arquitectura General del Sistema

```
┌─────────────────────────────────────────────────────────────────┐
│                        MAKIPARTNER v1.0.0                       │
│                                                                 │
│  ┌──────────────────────────────────────────────────────────┐   │
│  │                  FRONTEND (React + Vite)                  │   │
│  │  WelcomeScreen → App.tsx (Router) → [Módulos]           │   │
│  │  Context API:                                            │   │
│  │  AuthContext | EmpresasContext | NotifContext            │   │
│  │  i18nContext | ConfigContext | FilesContext              │   │
│  └──────────────────┬───────────────────────────────────────┘   │
│                     │ IPC Bridge (preload.cjs)                  │
│  ┌──────────────────▼───────────────────────────────────────┐   │
│  │               PROCESO PRINCIPAL (Electron)                │   │
│  │  main.cjs          → Ventana, Tray, Power Blocker        │   │
│  │  database.cjs      → SQLite (CRUD todas las entidades)   │   │
│  │  chatServer.cjs    → WebSocket Server (chat LAN)         │   │
│  │  p2pSecureServer.cjs → Servidor P2P + WebRTC + UPnP     │   │
│  │  preload.cjs       → API expuesta al Frontend (IPC)      │   │
│  └──────────────────┬───────────────────────────────────────┘   │
│                     │                                           │
│  ┌──────────────────▼───────────────────────────────────────┐   │
│  │                BASE DE DATOS LOCAL (SQLite)               │   │
│  │  Tablas: users | empresas | activos | historial_inv      │   │
│  │          empleados_rrhh | config | licencias             │   │
│  └──────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────┘
                              │
                   Conexión P2P Encriptada
                   (WebRTC / WebSockets LAN)
                              │
┌─────────────────────────────▼───────────────────────────────────┐
│                  COMPUTADORA DEL EMPLEADO                        │
│            (Misma app, rol: empleado_XXXX)                      │
└─────────────────────────────────────────────────────────────────┘
```

---

## 4. Estructura de Carpetas del Proyecto

```
D:\IMPERIO MAKI\MakiPartner\
│
├── desktop_app/                   ← APLICACIÓN PRINCIPAL
│   ├── electron/                  ← Backend Node.js
│   │   ├── main.cjs               ← Proceso principal Electron
│   │   ├── database.cjs           ← Capa de acceso a SQLite
│   │   ├── chatServer.cjs         ← Servidor WebSocket de Chat
│   │   ├── p2pSecureServer.cjs    ← Motor P2P (WebRTC + UPnP)
│   │   └── preload.cjs            ← API Bridge IPC → Frontend
│   │
│   ├── src/                       ← Frontend React + TypeScript
│   │   ├── main.tsx               ← Punto de entrada React
│   │   ├── App.tsx                ← Router principal + Shell de la app
│   │   ├── index.css              ← Estilos globales base
│   │   │
│   │   ├── WelcomeScreen.tsx      ← Login/Registro inicial
│   │   ├── Activacion.tsx         ← Sistema de activación de licencias
│   │   ├── LockScreen.tsx         ← Pantalla de bloqueo con PIN
│   │   ├── OnboardingScreen.tsx   ← Tutorial de bienvenida
│   │   ├── LockedFeature.tsx      ← Componente de módulo bloqueado
│   │   │
│   │   ├── Empresas.tsx           ← Módulo: Gestión de Empresas/Clientes
│   │   ├── CalendarioFiscal.tsx   ← Módulo: Calendario Fiscal y Vencimientos
│   │   ├── ConciliacionBancaria.tsx ← Módulo: Conciliación Bancaria
│   │   ├── FileManager.tsx        ← Módulo: Gestor de Archivos P2P
│   │   ├── Inventario.tsx         ← Módulo: Inventario de Empresas
│   │   ├── RecursosHumanos.tsx    ← Módulo: RRHH y Nómina
│   │   ├── GestionEquipo.tsx      ← Módulo: Gestión del Equipo del Despacho
│   │   ├── ActivosEstudio.tsx     ← Módulo: Activos del Despacho
│   │   ├── AnalisisIA.tsx         ← Módulo: Análisis con IA Local
│   │   ├── OCRFacturas.tsx        ← Módulo: OCR y Lectura de Facturas
│   │   ├── ImportadorGeneral.tsx  ← Módulo: Importador de datos externos
│   │   ├── EstadosFinancieros.tsx ← Módulo: Estados Financieros
│   │   ├── ExportacionFiscal.tsx  ← Módulo: Exportación Fiscal
│   │   ├── Comunicaciones.tsx     ← Módulo: Comunicaciones (parcial)
│   │   ├── CalculadoraTributaria.tsx ← Módulo: Calculadora Tributaria (básico)
│   │   ├── CalculadoraLaboral.tsx ← Módulo: Calculadora Laboral
│   │   │
│   │   ├── P2PPanel.tsx           ← Panel de control de conexión P2P
│   │   ├── NotifPanel.tsx         ← Panel de notificaciones
│   │   │
│   │   ├── context/               ← Estado global (React Context API)
│   │   │   ├── AuthContext.tsx    ← Autenticación, usuarios, roles
│   │   │   ├── EmpresasContext.tsx ← Lista de empresas activa
│   │   │   ├── NotifContext.tsx   ← Sistema de notificaciones
│   │   │   ├── ConfigContext.tsx  ← Configuración global
│   │   │   ├── FilesContext.tsx   ← Estado del gestor de archivos
│   │   │   └── i18nContext.tsx    ← Contexto de idioma activo
│   │   │
│   │   ├── db/
│   │   │   └── database.ts        ← Esquema Dexie (IndexedDB fallback)
│   │   │
│   │   ├── i18n/
│   │   │   └── translations.ts    ← Traducciones (ES, EN, PT) ~ 116 KB
│   │   │
│   │   ├── hooks/                 ← Custom React Hooks
│   │   ├── components/            ← Componentes reutilizables
│   │   ├── schemas/               ← Esquemas Zod de validación
│   │   └── workers/               ← Web Workers (procesamiento async)
│   │
│   ├── public/
│   │   ├── icon.ico               ← Ícono Windows
│   │   └── icon.png               ← Ícono Mac/Linux
│   │
│   ├── build/
│   │   └── installer.nsh          ← Script NSIS del instalador Windows
│   │
│   ├── package.json               ← Dependencias y scripts de build
│   ├── vite.config.ts             ← Configuración Vite
│   ├── tsconfig.app.json          ← Configuración TypeScript
│   └── signaling-server.cjs       ← Servidor de señalización WebRTC externo
│
├── build_output/                  ← Compilados (ignorado en git)
├── instalador de windows/         ← MakiPartner-Windows-1.0.0.exe
├── instalador de linux/           ← MakiPartner-Linux-1.0.0.zip
├── instalador de mac/             ← Pendiente (requiere Mac físico)
│
├── index.html                     ← Landing Page principal (MakiWeb)
├── makipartner.html               ← Página de producto MakiPartner
├── planes.html                    ← Página de precios
├── checkout.html                  ← Página de pago
├── funcionalidades.html           ← Página de funcionalidades
├── contacto.html                  ← Página de contacto
├── admin.html                     ← Panel de administración básico
├── logo.png                       ← Logo oficial MakiPartner
└── supabase_licenses.sql          ← Esquema SQL para licencias (pendiente)
```

---

## 5. Proceso Principal de Electron (Backend)

### `electron/main.cjs` — Proceso Principal
- Crear y gestionar la `BrowserWindow` principal.
- Crear el ícono en la **bandeja del sistema (Tray)**.
- Iniciar el `PowerSaveBlocker` para evitar que Windows suspenda la red.
- Deshabilitar hibernación en Windows (`powercfg /h off`).
- Exponer el `machineId` al frontend para el sistema de licencias.
- Gestionar el auto-updater (`electron-updater`).
- Registrar todos los handlers IPC.

### `electron/database.cjs` — Capa de Datos SQLite

**Tablas existentes:**
| Tabla | Descripción |
|---|---|
| users | Usuarios del despacho (Jefe + Empleados) |
| empresas | Cartera de empresas clientes |
| activos | Inventario de activos del despacho |
| historial_inventario | Historial de inventarios por empresa |
| empleados_rrhh | Empleados de las empresas clientes (RRHH) |
| config | Configuración general (pares clave-valor) |

**Claves de configuración en `config`:**
| Clave | Descripción |
|---|---|
| license_status | 'active' o 'inactive' |
| license_key | Llave de activación usada |
| license_plan | 'independiente', 'pro', 'empresarial' |
| onboarding_done | Si ya completó el tutorial inicial |

### `electron/chatServer.cjs` — Servidor de Chat LAN
- Levanta un servidor WebSocket en el puerto `3001`.
- Los mensajes viajan por la red local (LAN), nunca por internet.

### `electron/p2pSecureServer.cjs` — Motor P2P
- Gestiona la conexión directa entre pares usando WebRTC.
- Usa `nat-upnp-2` para abrir puertos automáticamente en el router.
- Encripta todo el tráfico en tránsito.

### `electron/preload.cjs` — API Bridge
Expone funciones seguras al frontend a través de `window.makiElectron`:
- `window.makiElectron.db` → Operaciones de base de datos
- `window.makiElectron.chat` → Funciones de chat
- `window.makiElectron.folder` → Acceso al sistema de archivos
- `window.makiElectron.machineId` → ID del hardware

---

## 6. Base de Datos: Doble Capa SQLite + Dexie

### Capa 1: SQLite (en Electron — Producción)
- Usa `better-sqlite3` para acceso síncrono de alta performance.
- Se almacena en `AppData\Roaming\MakiPartner\makipartner.db` en Windows.
- Toda la información real del despacho vive aquí.

### Capa 2: Dexie / IndexedDB (en Navegador — Desarrollo/Demo)
- Fallback automático cuando la app corre en navegador (modo `npm run dev`).
- Schema definido en `src/db/database.ts`.

**Entidades del schema Dexie:**
- `EmpresaEntity` — Empresa cliente con RUC, estado, responsable
- `ConfiguracionEntity` — Config del despacho
- `ActivoEstudioEntity` — Activos del despacho con depreciación
- `EmpleadoClienteEntity` — Empleados de las empresas clientes
- `HistorialInventarioEntity` — Historial de inventarios
- `MiembroEquipoEntity` — Miembros del equipo del despacho

---

## 7. Módulos y Pantallas (Frontend React)

### Pantallas de Acceso
| Archivo | Descripción | Estado |
|---|---|---|
| WelcomeScreen.tsx | Login, Registro de Jefe, Login de Empleado | Completo |
| Activacion.tsx | Activación de licencia (offline key) | Completo |
| LockScreen.tsx | Bloqueo de pantalla con PIN | Completo |
| OnboardingScreen.tsx | Tutorial inicial de bienvenida | Completo |

### Módulos del Despacho
| Módulo | Archivo | Estado |
|---|---|---|
| Dashboard | App.tsx (interno) | Completo |
| Empresas | Empresas.tsx | Completo |
| Calendario Fiscal | CalendarioFiscal.tsx | Completo |
| Conciliación | ConciliacionBancaria.tsx | Completo |
| Archivos P2P | FileManager.tsx | Completo |
| Inventario | Inventario.tsx | Completo |
| RRHH | RecursosHumanos.tsx | Completo |
| Equipo | GestionEquipo.tsx | Completo |
| Activos | ActivosEstudio.tsx | Completo |
| IA Local | AnalisisIA.tsx | Completo |
| OCR | OCRFacturas.tsx | Completo |
| Importador | ImportadorGeneral.tsx | Completo |
| Estados Financieros | EstadosFinancieros.tsx | Completo |
| Exportación Fiscal | ExportacionFiscal.tsx | Completo |
| Calculadora Laboral | CalculadoraLaboral.tsx | Completo |
| Comunicaciones | Comunicaciones.tsx | Parcial |
| Calculadora Tributaria | CalculadoraTributaria.tsx | Básico |

---

## 8. Sistema de Autenticación y Roles

### Tipos de Roles (`RoleType`)
| Rol | Código | Acceso |
|---|---|---|
| Jefe / Director | jefe | Acceso total a todos los módulos |
| Empleado Full | empleado_full | Casi todos los módulos |
| Auxiliar de Finanzas | empleado_finanzas | Empresas, Conciliación, Archivos |
| Especialista RRHH | empleado_rrhh | RRHH, Comunicaciones |
| Control de Inventario | empleado_inventario | Inventario |
| Acceso Limitado | empleado_limitado | Dashboard, Empresas |

### Modelo de Usuario
```typescript
interface User {
  id: string        // UUID
  nombre: string    // Nombre de usuario
  email: string     // Correo (actualmente vacío — PENDIENTE)
  role: RoleType    // Rol asignado
  pin?: string      // PIN 4 dígitos (para empleados)
  password?: string // Contraseña (para el Jefe)
  cargo?: string    // Título del cargo
  avatar?: string   // URL de imagen (opcional)
}
```

**NOTA:** El campo `email` existe en la interfaz pero NO se pide ni se valida en el registro actual. Esta es la funcionalidad pendiente #1.

---

## 9. Sistema de Licencias Offline

### Formato de Llaves
```
MAKI-KEY-{PLAN}-{MACHINE_ID_O_UNIVERSAL}-{FECHA_O_PERP}-LCS
```

**Ejemplos:**
- Anual anclada a hardware: `MAKI-KEY-EMP-9F8D7C6B-20270802-LCS`
- Perpetua anclada a hardware: `MAKI-KEY-EMP-9F8D7C6B-PERP-LCS`
- Universal Beta (cualquier máquina): `MAKI-KEY-EMP-UNIVERSAL-20270802-LCS`

**Planes:**
| Segmento del Key | Plan |
|---|---|
| -IND- | Independiente |
| -PRO- | Pro |
| -EMP- | Empresarial |

### Validación en Dos Lugares
1. `Activacion.tsx` — Al ingresar la llave: verifica formato, Machine ID o UNIVERSAL, y fecha de expiración. Guarda en SQLite.
2. `App.tsx → checkLicense()` — En cada inicio: re-valida la fecha. Si venció, revoca el acceso automáticamente.

### Llaves Betas Activas (Agosto 2027)
Las 6 llaves beta usan el patrón UNIVERSAL y vencen el 02/08/2027:
```
MAKI-KEY-EMP-UNIVERSAL-20270802-LCS
```

---

## 10. Sistema P2P — Conexión entre Despachos

### Topología
```
[Empleado A] ←─ WebRTC/WS ─→ [Jefe (Servidor)] ←─ WebRTC/WS ─→ [Empleado B]
```
El Jefe siempre actúa como nodo central.

### Protocolo de Conexión
1. El Jefe activa el servidor P2P en `p2pSecureServer.cjs`.
2. UPnP abre el puerto en el router automáticamente.
3. El empleado ingresa el código de despacho en la app.
4. Se establece la conexión directa encriptada.

---

## 11. Sistema de Internacionalización (i18n)

- Archivo: `src/i18n/translations.ts` (~116 KB)
- Idiomas: Español (ES), Inglés (EN), Portugués (PT)
- Detección automática del idioma del sistema operativo
- Hook: `useT()` del `i18nContext`

---

## 12. Empaquetado y Distribución

### Comandos de Build
```bash
npm run electron:build:win      # Solo Windows
npm run electron:build:linux    # Solo Linux
npm run electron:build:all      # Windows + Linux
npm run electron:build:mac      # Mac (requiere Mac físico)
```

### Salidas del Build
| Plataforma | Formato | Destino |
|---|---|---|
| Windows | .exe (NSIS Installer) | instalador de windows\MakiPartner-Windows-1.0.0.exe |
| Linux | .zip | instalador de linux\MakiPartner-Linux-1.0.0.zip |
| Mac | .dmg | instalador de mac\ (pendiente) |

### Firma de Código
Actualmente usa certificado local autofirmado (genera advertencia azul de Windows).
Pendiente: Comprar certificado EV (~$300/año) de DigiCert, GlobalSign o Sectigo.

---

## 13. Página Web Oficial (MakiWeb)

Vive en la raíz del repositorio. Desplegada en GitHub Pages / Netlify.

### Planes de Precios Actuales
| Plan | Precio Mensual | Precio Anual | Usuarios |
|---|---|---|---|
| Independiente | $20/mes | $180/año | 1 |
| Pro | $40/mes | $360/año | Hasta 5 |
| Empresarial | $80/mes | $720/año | Ilimitado |

---

## 14. Funcionalidades COMPLETADAS

- Instalador Windows (NSIS) y Linux (ZIP)
- Login por nombre de usuario y contraseña (sin correo)
- Sistema de roles con restricción de pestañas por rol
- Sistema de licencias offline ancladas a hardware
- Licencias con fecha de caducidad embebida
- Llaves UNIVERSAL para betas
- Validación de licencia en cada inicio
- Bloqueo automático si la licencia caduca
- Todos los módulos contables (ver sección 7)
- Internacionalización ES/EN/PT
- Protección anti-hibernación del servidor
- Pantalla de bloqueo con PIN
- Onboarding interactivo
- Página web oficial con precios

---

## 15. Funcionalidades PENDIENTES (Roadmap con Capital)

### ALTA PRIORIDAD

#### 1. Correo Electrónico como Credencial (v2.0)
- Agregar campo email obligatorio en el registro del Jefe
- Para usuarios existentes: pantalla de migración suave al actualizar
- Crear cuenta en Supabase Auth con ese correo
- Usar correo para recuperación de contraseña y compras online
- Archivos a modificar: `WelcomeScreen.tsx`, `AuthContext.tsx`, `electron/database.cjs`
- Dependencias nuevas: `@supabase/supabase-js`

#### 2. Certificado de Código (Code Signing)
- Comprar certificado EV (~$300/año) de DigiCert o GlobalSign
- Configurar en `package.json` sección `build.win.certificateFile`
- Elimina el 100% de la advertencia azul de Windows

#### 3. Sistema de Pagos y Licencias Online
- Integrar Stripe (o PayPhone para Ecuador) en `checkout.html`
- Al pagar, generar llave automáticamente via webhook
- Guardar en Supabase (esquema ya existe en `supabase_licenses.sql`)
- Enviar llave al correo del cliente automáticamente

#### 4. Actualizaciones Automáticas (Auto-Update)
- `electron-updater` ya está instalado (v6.8.9)
- Configurar `autoUpdater.setFeedURL()` en `electron/main.cjs` apuntando a GitHub Releases
- Publicar cada versión como GitHub Release con `.exe` y `.blockmap`
- Requiere Certificado de Código primero

#### 5. Panel de Administración de Licencias
- Crear panel web privado (base en `admin.html`)
- Ingresar Machine ID del cliente → sistema genera la llave
- Registrar todas las licencias vendidas en Supabase
- Ver licencias activas y próximas a vencer

### MEDIA PRIORIDAD

#### 6. Módulo de Comunicaciones Completo
- `Comunicaciones.tsx` existe pero está parcialmente implementado
- Finalizar chat en tiempo real usando `chatServer.cjs` existente

#### 7. Módulo de Facturación Electrónica
- Generación de facturas según formatos del SRI (Ecuador), DIAN (Colombia), SUNAT (Perú)
- Archivo nuevo: `FacturacionElectronica.tsx`

#### 8. Módulo de Declaraciones SRI (Ecuador)
- Formularios 104, 103, 102, 101 del SRI de Ecuador
- Archivo nuevo: `DeclaracionesSRI.tsx`

#### 9. Instalador Mac (.dmg)
- Requiere Mac física con Xcode, o servicio de build Mac (GitHub Actions)
- Comando ya existe: `npm run electron:build:mac`

#### 10. Recuperación de Contraseña
- Flujo de "Olvidé mi contraseña" que envíe código al correo
- Requiere funcionalidad #1 primero

### BAJA PRIORIDAD

#### 11. App Móvil (iOS / Android)
- React Native (reutilizando 60% del código React actual)

#### 12. Módulo de Tributaria Avanzada
- Completar `CalculadoraTributaria.tsx` con todos los cálculos

#### 13. Integración Bancaria Directa
- API directa con bancos ecuatorianos para importar extractos automáticamente

---

## 16. Guía de Continuación para el Agente

> Esta sección es para el agente de IA que continúe el desarrollo.

### Contexto Crítico
- El proyecto usa **ESM (`"type": "module"`)** en `package.json` para el frontend.
- El proceso Electron usa **CommonJS (`.cjs`)** — nunca mezclar sintaxis.
- El acceso a SQLite solo está disponible en el proceso Electron. En browser usa Dexie (fallback automático).
- Detección de entorno: `typeof window !== 'undefined' && !!(window as any).makiElectron`

### Convenciones de Código
- Todos los estilos son **inline CSS** con dark mode.
- Paleta: Azul `#00aaff`, Azul oscuro `#0055ff`, Verde `#22c55e`, Rojo `#ff003c`, Fondo `#1a1d2d`.
- Animaciones con **Framer Motion** (`motion.div`, `AnimatePresence`).
- Íconos exclusivamente de **Lucide React**.
- TypeScript estricto: siempre definir interfaces antes de usarlas.

### Comandos de Desarrollo
```bash
cd desktop_app
npm run dev                  # Modo browser (sin Electron)
npm run electron:dev         # Modo Electron en desarrollo
npm run electron:build:all   # Compilar Windows + Linux
npm run lint                 # Linter
npm run test                 # Tests
```

### Archivos Más Importantes
1. `electron/main.cjs` — Cómo inicia la app
2. `electron/database.cjs` — Todas las operaciones de datos
3. `src/App.tsx` — Router principal y lógica de licencias
4. `src/context/AuthContext.tsx` — Sistema de usuarios y roles
5. `src/Activacion.tsx` — Sistema de licencias offline
6. `src/WelcomeScreen.tsx` — Flujo de autenticación completo

### Primera Tarea al Retomar con Capital
1. Agregar campo email en registro del Jefe (`WelcomeScreen.tsx`)
2. Crear cuenta en Supabase Auth
3. Configurar auto-updater en `electron/main.cjs`
4. Integrar Stripe en `checkout.html`

Todo lo demás depende de estos 4 puntos.

---

*Documento generado el 03 de Agosto de 2026.*  
*MakiPartner v1.0.0 Beta — Leer este documento completo antes de hacer cualquier cambio al proyecto.*
