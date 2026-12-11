# CLAUDE.md — Reglas de Arquitectura y Restricciones Técnicas

## 1. Stack Tecnológico Obligatorio
- **Frontend:** React 18 + TypeScript + Vite + Tailwind CSS.
- **Runtime Móvil:** Capacitor 6 configurado para Android 15 (`targetSdkVersion = 35`, `minSdkVersion = 24`).
- **Base de Datos Local:** `@capacitor-community/sqlite` (100% offline-first).
- **Sistema de Archivos:** `@capacitor/filesystem` (las imágenes NUNCA se guardan como base64 pesado dentro de SQLite).
- **Cámara:** `@capacitor/camera`.
- **Sincronización Nube:** Google Drive REST API v3 mediante OAuth (`@codetrix-studio/capacitor-google-auth`), sin servidores intermediarios.
- **IA:** Gemini REST API (`gemini-2.5-flash`) invocada directamente desde el cliente usando la API Key del usuario almacenada en preferencias locales.

## 2. Restricciones de Rendimiento (Android 15 Gama Media/Baja)
- **Optimización de RAM:** Toda imagen capturada, pegada o compartida DEBE comprimirse a formato `image/webp` (calidad `0.78`, lado máximo `1280px`) antes de guardarse en disco. En la vista de nota se renderiza su `URI` local con `loading="lazy"`.
- **Sin librerías pesadas innecesarias:** No instalar suites completas de hojas de cálculo (como Handsontable o AG Grid) que degraden el WebView móvil; construir un componente de tabla nativo en React ligero y modular.
- **Arranque rápido:** La aplicación debe abrir directamente en la pantalla de lista de notas recientes sin pantallas de carga bloqueantes.

## 3. Reglas de Seguridad e Integridad de Código
- **Prohibido `eval()`:** El evaluador de fórmulas de tablas (`+`, `-`, `*`, `/`, `SUMA`, `CONTAR`, `FILTRAR`) debe implementarse mediante un parser/evaluador determinista propio, jamás con `eval()` ni `new Function()`.
- **Cero regresiones:** Al agregar nuevas funcionalidades, está prohibido eliminar botones de la barra del teclado, atajos Markdown o columnas de SQLite definidas en `SPEC.md`.
- **Compilación CI/CD:** Mantener funcional `.github/workflows/build-apk.yml` para generar `app-debug.apk` en cada push a `main`.
- **Idioma de la interfaz:** Toda la UI, mensajes de error de fórmulas y etiquetas deben estar en **español**.