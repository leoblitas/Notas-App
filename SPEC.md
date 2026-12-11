# SPEC.md — Especificación Funcional del Proyecto

## 1. Alcance Cerrado (28 Funcionalidades)

### A. Captura Rápida, Editor y Teclado
- **[#2] Atajos rápidos al escribir en bloques de texto:**
  - `[ ] ` -> Convierte la línea en casilla de verificación (checklist interactiva).
  - `- ` o `* ` -> Convierte la línea en lista con viñetas.
  - `1. ` -> Convierte la línea en lista numerada.
  - `# ` -> Convierte la línea en Título 1.
  - `## ` -> Convierte la línea en Título 2.
  - `/t` -> Inserta inmediatamente un bloque de tabla debajo del bloque actual.
  - `---` -> Inserta una línea divisoria horizontal.
  - `= ` (dentro de una celda de tabla) -> Activa el modo fórmula.
- **[#3] Barra flotante horizontal deslizable (`overflow-x-auto`) sobre el teclado virtual:**
  - **Botones siempre visibles (texto y general):**
    1. Insertar tabla (`NxM`)
    2. Cámara directa inline
    3. Pegar desde portapapeles (imagen o texto)
    4. Deshacer (del bloque activo)
    5. Rehacer (del bloque activo)
    6. Negrita (`B`)
    7. Cursiva (`I`)
    8. Subrayado (`U`)
    9. Color de letra (selector compacto de colores)
    10. Alineación horizontal (Izquierda / Centro / Derecha)
  - **Botones contextuales adicionales (visibles al enfocar una celda de tabla):**
    11. Siguiente celda (`Tab` / avanza a la derecha o crea fila nueva al final)
    12. Agregar fila abajo (`+Fila`)
    13. Agregar columna a la derecha (`+Col`)
    14. Color de fondo de celda
    15. Bordes de celda (todos, exterior, inferior, sin bordes)
    16. Combinar / Descombinar celdas seleccionadas (horizontal y vertical)
    17. Insertar símbolo `=` (fórmula)
- **[#4] Autoguardado y Sincronización:** Guardado automático en SQLite local en cada cambio (`debounce` 300 ms). Sincronización bidireccional automática con Google Drive (carpeta `ApuntesApp_Backup`) al detectar conexión a internet.
- **[#5] Pantalla principal:** Abre en la lista de notas recientes con sección superior fija para **Notas Ancladas** y filtro rápido por etiquetas.
- **[#8] Deshacer / Rehacer:** Pila de historial independiente por bloque dentro de la nota activa.
- **[#9] Búsqueda instantánea global:** Filtra notas en tiempo real buscando coincidencias en título, etiquetas, bloques de texto, contenido/resultados de celdas de tabla y pies de foto.
- **[#42] Etiquetas:** Soporte de múltiples etiquetas por nota para organización y filtrado.

### B. Motor de Tablas Estilo Sheets
- **[#11] Inserción rápida `NxM`:** Selector táctil de filas y columnas al pulsar `/t` o el botón de tabla.
- **[#12] Salto fluido entre celdas:** El botón "Siguiente celda" desplaza el foco horizontalmente y añade una fila automáticamente si está en la última celda.
- **[#14] Fórmulas matemáticas y de datos:**
  - Operaciones aritméticas: `+`, `-`, `*`, `/`, paréntesis y referencias de celdas (`A1`, `B2`).
  - Funciones soportadas: `=SUMA(rango)`, `=CONTAR(rango)` y `=FILTRAR(rango; condicion)` (ej. `=FILTRAR(A2:C10; B2:B10>50)` o `=FILTRAR(A2:C10; C2:C10="Pagado")`).
  - **Restricción crítica de `FILTRAR`:** Solo opera en rangos sin celdas combinadas. Si el rango evaluado contiene celdas combinadas (`rowSpan > 1` o `colSpan > 1`), debe mostrar `#RANGO_COMBINADO`.
- **[#15] Estilo de celda:** Color de fondo, color de texto, alineación horizontal y bordes configurables por celda.
- **[#19] Combinar celdas:** Unión de celdas contiguas tanto horizontal (`colSpan`) como verticalmente (`rowSpan`).
- **[#21] Redimensionar columnas:** Control táctil arrastrable en la cabecera de columna para ajustar su ancho.

### C. Imágenes y Multimedia
- **[#23] Cámara directa inline:** Toma foto desde la barra del teclado e inserta un bloque de imagen en la posición actual.
- **[#24] Pegado directo desde portapapeles:** Soporta pegar capturas de pantalla o imágenes copiadas directamente como bloque de imagen.
- **[#25] Compresión automática:** Conversión a WebP (máx. 1280 px) guardada en `@capacitor/filesystem`.
- **[#27] Visor táctil:** Al tocar cualquier imagen se abre en pantalla completa con gesto de zoom (*pinch-to-zoom*).
- **[#28] Pie de foto indexable:** Campo de texto opcional bajo cada imagen incluido en el índice del buscador global.

### D. Escáner de Apuntes Manuscritos con Gemini
- **[#31] Manuscrito a bloques nativos:** Envía la foto a `gemini-2.5-flash` con `responseSchema` JSON para obtener bloques de texto editables.
- **[#32] Reconstrucción de tablas manuscritas:** Gemini detecta cuadros dibujados a mano y los devuelve como bloques de tabla nativos editables.
- **[#35] Escaneo por lotes:** Permite capturar o seleccionar múltiples páginas en una sesión y consolidarlas en orden dentro de una misma nota.
- **[#36] Auto-titulado y etiquetas:** Gemini sugiere automáticamente el título de la nota y hasta 3 etiquetas temáticas.
- **[#38] Respaldo visual plegable:** Guarda las fotos originales del cuaderno dentro de un bloque acordeón colapsado encima de la transcripción para verificación visual.
- **[#39] Cola offline IA:** Si no hay internet al escanear, las imágenes quedan en una cola pendiente en SQLite y se procesan automáticamente al recuperar conexión.

### E. Personalización, Exportación y Sistema
- **[#40] Temas y Modo Oscuro AMOLED:** Selector de tema claro, oscuro estándar y negro puro AMOLED (`#000000`), más colores de acento.
- **[#41] Control tipográfico:** Ajuste global de familia tipográfica (Sans-serif, Serif, Monoespaciada), tamaño base (14 px – 20 px) e interlineado.
- **[#47] Exportación a PDF:** Genera y comparte un documento PDF limpio maquetando texto, tablas con sus bordes/colores e imágenes.
- **[#50] Compartir desde Android:** Configura el intent `ACTION_SEND` en `AndroidManifest.xml` para recibir texto o imágenes enviadas desde otras apps hacia una nota nueva o existente.

---

## 2. Esquema de Base de Datos SQLite

```sql
CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL DEFAULT '',
  color TEXT DEFAULT NULL,
  is_pinned INTEGER NOT NULL DEFAULT 0,
  tags_json TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER DEFAULT NULL,
  sync_status TEXT NOT NULL DEFAULT 'pending' -- 'synced' | 'pending'
);

CREATE TABLE IF NOT EXISTS blocks (
  id TEXT PRIMARY KEY,
  note_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  type TEXT NOT NULL, -- 'text' | 'table' | 'image' | 'divider' | 'original_scan_accordion'
  content_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS ai_queue (
  id TEXT PRIMARY KEY,
  note_id TEXT NOT NULL,
  image_uris_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued', -- 'queued' | 'processing' | 'failed'
  created_at INTEGER NOT NULL
);