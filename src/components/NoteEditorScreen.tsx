import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useColaIa } from '../hooks/useAiQueue';
import { useKeyboardOffset } from '../hooks/useKeyboardOffset';
import { useNote } from '../hooks/useNotes';
import { HistorialBloques } from '../lib/blockHistory';
import {
  asegurarBloqueFinalTexto,
  calcularNumeracion,
  crearBloqueDivisor,
  crearBloqueImagen,
  crearBloqueTabla,
  crearBloqueTexto,
  normalizarBloques,
} from '../lib/blocks';
import type { TableBlock } from '../lib/blocks';
import type { PeticionFoco } from '../lib/blocks';
import {
  dividirEnCaret,
  htmlATexto,
  quitarColorSeleccion,
} from '../lib/editorDom';
import { dispararCamara, dispararImagenPortapapeles } from '../lib/mediaTriggers';
import type { ContextoMedia } from '../lib/mediaTriggers';
import type { Atajo } from '../lib/shortcuts';
import {
  agregarColumnaDespues,
  agregarFilaDespues,
  anclaDe,
  aplicarBordes,
  bloqueDe,
  combinarRango,
  contarCeldasVisibles,
  descombinarCelda,
  expandirRango,
  mapearRango,
  rangoDeBloque,
  siguienteCelda,
} from '../lib/tableOps';
import type { Rango } from '../lib/tableOps';
import { plainTextToHtml } from '../lib/text';
import { descartarEscaneoPendiente, reintentarCola } from '../services/aiQueueService';
import { exportarNotaAPdf } from '../services/pdfExportService';
import { loadBlocks, saveBlocks, subscribeBlocks, updateNote } from '../services/notesService';
import type {
  Block,
  BlockContent,
  CellBorderMode,
  TableCell,
  HorizontalAlign,
  ImageBlockContent,
  OriginalScanAccordionContent,
  TextBlockContent,
} from '../types/note';
import ColorPicker from './ColorPicker';
import DividerBlockView from './DividerBlockView';
import EditorToolbar from './EditorToolbar';
import type { ModoCombinar } from './EditorToolbar';
import ImageBlockView from './ImageBlockView';
import ScanAccordionBlockView from './ScanAccordionBlockView';
import ScanSessionScreen from './ScanSessionScreen';
import TableBlockView from './TableBlockView';
import TagEditor from './TagEditor';
import TextBlockView from './TextBlockView';

interface NoteEditorScreenProps {
  noteId: string;
  onClose: () => void;
  onDelete: () => void;
}

type ObjetivoActivo =
  | { id: string; tipo: 'texto' }
  | { id: string; tipo: 'tabla'; fila: number; col: number }
  | { id: string; tipo: 'leyenda' };

interface MarcoBloqueProps {
  id: string;
  etiqueta: string;
  confirmar: boolean;
  onEliminar: (id: string, confirmar: boolean) => void;
  children: ReactNode;
}

function MarcoBloque({ id, etiqueta, confirmar, onEliminar, children }: MarcoBloqueProps) {
  return (
    <div data-bloque-id={id} className="group relative my-1">
      {children}
      <button
        type="button"
        aria-label={`Eliminar bloque de ${etiqueta}`}
        onClick={() => onEliminar(id, confirmar)}
        className="absolute -top-2 right-0 flex h-7 w-7 items-center justify-center rounded-full border border-borde bg-superficie text-xs text-suave"
      >
        ✕
      </button>
    </div>
  );
}

function elementoEditable(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-bloque-id="${id}"] [contenteditable="true"]`);
}

export default function NoteEditorScreen({ noteId, onClose, onDelete }: NoteEditorScreenProps) {
  const nota = useNote(noteId);
  const existe = nota !== undefined;
  const [bloques, setBloques] = useState<Block[]>([]);
  const [cargado, setCargado] = useState(false);
  const [activo, setActivo] = useState<ObjetivoActivo | null>(null);
  const [peticion, setPeticion] = useState<PeticionFoco | null>(null);
  const [rango, setRango] = useState<(Rango & { id: string }) | null>(null);
  const [modoRango, setModoRango] = useState<string | null>(null);
  const [peticionSelectorTabla, setPeticionSelectorTabla] = useState(0);
  const [escaneando, setEscaneando] = useState(false);
  const [menuAbierto, setMenuAbierto] = useState(false);
  const [exportando, setExportando] = useState(false);
  const pendientesIa = useColaIa(noteId);
  const [historial] = useState(() => new HistorialBloques());
  const bloquesRef = useRef<Block[]>([]);
  const activoRef = useRef<ObjetivoActivo | null>(null);
  const tokenRef = useRef(0);
  const principal = useRef<HTMLElement>(null);
  const desplazamientoTeclado = useKeyboardOffset();

  activoRef.current = activo;

  useEffect(() => {
    let cancelado = false;
    void loadBlocks(noteId).then((cargados) => {
      if (cancelado) {
        return;
      }
      const normalizados = normalizarBloques(noteId, cargados);
      bloquesRef.current = normalizados.bloques;
      setBloques(normalizados.bloques);
      setCargado(true);
      if (normalizados.cambiado) {
        saveBlocks(noteId, normalizados.bloques);
      }
    });
    return () => {
      cancelado = true;
    };
  }, [noteId]);

  useEffect(
    () =>
      subscribeBlocks(noteId, () => {
        void loadBlocks(noteId).then((actuales) => {
          const normalizados = normalizarBloques(noteId, actuales);
          bloquesRef.current = normalizados.bloques;
          setBloques(normalizados.bloques);
        });
      }),
    [noteId],
  );

  const aplicar = useCallback(
    (siguientes: Block[]): void => {
      bloquesRef.current = siguientes;
      setBloques(siguientes);
      saveBlocks(noteId, siguientes);
    },
    [noteId],
  );

  const pedirFoco = useCallback(
    (id: string, posicion: 'inicio' | 'fin' | number, celda?: { fila: number; col: number }): void => {
      tokenRef.current += 1;
      setPeticion({ id, posicion, token: tokenRef.current, fila: celda?.fila, col: celda?.col });
    },
    [],
  );

  const atenderFoco = useCallback((token: number): void => {
    setPeticion((actual) => (actual !== null && actual.token === token ? null : actual));
  }, []);

  function cambiarContenido(
    id: string,
    contenido: BlockContent,
    forzar: boolean,
    registrar = true,
  ): void {
    const actuales = bloquesRef.current;
    const indice = actuales.findIndex((bloque) => bloque.id === id);
    if (indice < 0) {
      return;
    }
    const previo = actuales[indice];
    if (registrar) {
      historial.registrar(id, previo.content, forzar);
    }
    const actualizado = { ...previo, content: contenido, updatedAt: Date.now() } as Block;
    aplicar(actuales.map((bloque, i) => (i === indice ? actualizado : bloque)));
  }

  function insertarDespues(idReferencia: string | null, nuevos: Block[]): void {
    const actuales = bloquesRef.current;
    const indiceReferencia =
      idReferencia === null ? -1 : actuales.findIndex((bloque) => bloque.id === idReferencia);
    const posicion = indiceReferencia < 0 ? actuales.length : indiceReferencia + 1;
    const siguientes = [...actuales.slice(0, posicion), ...nuevos, ...actuales.slice(posicion)];
    aplicar(asegurarBloqueFinalTexto(noteId, siguientes));
  }

  function eliminarBloque(id: string, confirmar: boolean): void {
    if (confirmar && !window.confirm('¿Eliminar este bloque?')) {
      return;
    }
    const actuales = bloquesRef.current;
    const indice = actuales.findIndex((bloque) => bloque.id === id);
    if (indice < 0) {
      return;
    }
    historial.olvidar(id);
    const restantes = asegurarBloqueFinalTexto(
      noteId,
      actuales.filter((bloque) => bloque.id !== id),
    );
    aplicar(restantes);
    setActivo(null);
  }

  function manejarCambioTexto(id: string, contenido: TextBlockContent, forzar: boolean): void {
    cambiarContenido(id, contenido, forzar);
  }

  function manejarAtajo(id: string, atajo: Atajo, resto: string): void {
    const actuales = bloquesRef.current;
    const indice = actuales.findIndex((bloque) => bloque.id === id);
    const bloque = actuales[indice];
    if (!bloque || bloque.type !== 'text') {
      return;
    }

    if (atajo.kind === 'formato') {
      cambiarContenido(
        id,
        {
          ...bloque.content,
          format: atajo.formato,
          checked: false,
          html: plainTextToHtml(resto),
          text: resto,
        },
        true,
      );
      pedirFoco(id, 0);
      return;
    }

    if (atajo.kind === 'tabla') {
      cambiarContenido(id, { ...bloque.content, html: '', text: '' }, true);
      pedirFoco(id, 'inicio');
      setPeticionSelectorTabla((anterior) => anterior + 1);
      return;
    }

    const divisor = crearBloqueDivisor(noteId);
    const lista = [...actuales.slice(0, indice), divisor, ...actuales.slice(indice + 1)];
    historial.olvidar(id);
    let destino = lista[indice + 1];
    if (!destino || destino.type !== 'text') {
      destino = crearBloqueTexto(noteId);
      lista.splice(indice + 1, 0, destino);
    }
    aplicar(asegurarBloqueFinalTexto(noteId, lista));
    pedirFoco(destino.id, 'inicio');
  }

  function manejarEnter(id: string, antes: string, despues: string): void {
    const bloque = bloquesRef.current.find((candidato) => candidato.id === id);
    if (!bloque || bloque.type !== 'text') {
      return;
    }
    const contenido = bloque.content;

    if (contenido.format !== 'paragraph' && contenido.text.trim() === '') {
      cambiarContenido(id, { ...contenido, format: 'paragraph', checked: false, html: '', text: '' }, true);
      pedirFoco(id, 'inicio');
      return;
    }

    const formatoNuevo =
      contenido.format === 'h1' || contenido.format === 'h2' ? 'paragraph' : contenido.format;
    cambiarContenido(id, { ...contenido, html: antes, text: htmlATexto(antes) }, true);
    const nuevo = crearBloqueTexto(noteId, {
      format: formatoNuevo,
      html: despues,
      text: htmlATexto(despues),
      align: contenido.align,
    });
    insertarDespues(id, [nuevo]);
    pedirFoco(nuevo.id, 'inicio');
  }

  function manejarRetrocesoInicio(id: string): void {
    const actuales = bloquesRef.current;
    const indice = actuales.findIndex((bloque) => bloque.id === id);
    const bloque = actuales[indice];
    if (!bloque || bloque.type !== 'text') {
      return;
    }
    const contenido = bloque.content;

    if (contenido.format !== 'paragraph') {
      cambiarContenido(id, { ...contenido, format: 'paragraph', checked: false }, true);
      pedirFoco(id, 0);
      return;
    }
    if (indice === 0) {
      return;
    }

    const previo = actuales[indice - 1];
    if (previo.type === 'text') {
      const unionHtml = previo.content.html + contenido.html;
      const unionTexto = previo.content.text + contenido.text;
      historial.registrar(previo.id, previo.content, true);
      historial.olvidar(id);
      aplicar(
        actuales
          .filter((candidato) => candidato.id !== id)
          .map((candidato) =>
            candidato.id === previo.id && candidato.type === 'text'
              ? { ...candidato, content: { ...candidato.content, html: unionHtml, text: unionTexto } }
              : candidato,
          ),
      );
      pedirFoco(previo.id, previo.content.text.length);
      return;
    }

    if (previo.type === 'divider') {
      historial.olvidar(previo.id);
      aplicar(actuales.filter((candidato) => candidato.id !== previo.id));
      pedirFoco(id, 'inicio');
    }
  }

  function insertarTexto(id: string, texto: string): void {
    const elemento = elementoEditable(id);
    const bloque = bloquesRef.current.find((candidato) => candidato.id === id);
    if (!elemento || !bloque || bloque.type !== 'text') {
      return;
    }
    const lineas = texto.replace(/\r\n?/g, '\n').split('\n');
    if (document.activeElement !== elemento) {
      elemento.focus();
    }
    document.execCommand('insertText', false, lineas[0]);
    if (lineas.length === 1) {
      return;
    }

    const partes = dividirEnCaret(elemento);
    const actual = bloquesRef.current.find((candidato) => candidato.id === id);
    if (!actual || actual.type !== 'text') {
      return;
    }
    const formato =
      actual.content.format === 'h1' || actual.content.format === 'h2'
        ? 'paragraph'
        : actual.content.format;
    cambiarContenido(id, { ...actual.content, html: partes.antes, text: htmlATexto(partes.antes) }, true);

    const restantes = lineas.slice(1);
    const nuevos = restantes.map((linea, indice) => {
      const esUltima = indice === restantes.length - 1;
      const html = plainTextToHtml(linea) + (esUltima ? partes.despues : '');
      return crearBloqueTexto(noteId, {
        format: formato,
        align: actual.content.align,
        html,
        text: htmlATexto(html),
      });
    });
    insertarDespues(id, nuevos);
    pedirFoco(nuevos[nuevos.length - 1].id, lineas[lineas.length - 1].length);
  }

  function crearContextoMedia(): ContextoMedia {
    const objetivo = activoRef.current;
    const ultimo = bloquesRef.current[bloquesRef.current.length - 1];
    return {
      noteId,
      despuesDeBloqueId: objetivo ? objetivo.id : ultimo ? ultimo.id : null,
      insertarImagen: (contenido: ImageBlockContent, despuesDe: string | null): string => {
        const bloque = crearBloqueImagen(noteId, contenido);
        insertarDespues(despuesDe, [bloque]);
        const lista = bloquesRef.current;
        const siguiente = lista[lista.findIndex((candidato) => candidato.id === bloque.id) + 1];
        if (siguiente && siguiente.type === 'text') {
          pedirFoco(siguiente.id, 'inicio');
        }
        return bloque.id;
      },
    };
  }

  function avisarErrorMedia(error: unknown): void {
    console.error('Error al insertar la imagen', error);
    window.alert(error instanceof Error ? error.message : 'No se pudo insertar la imagen.');
  }

  function manejarPegarImagen(_id: string, imagen: Blob): void {
    const contexto = crearContextoMedia();
    dispararImagenPortapapeles(contexto, imagen)
      .then((atendido) => {
        if (!atendido) {
          window.alert('El pegado de imágenes no está disponible en este momento.');
        }
      })
      .catch(avisarErrorMedia);
  }

  function accionCamara(): void {
    const contexto = crearContextoMedia();
    dispararCamara(contexto)
      .then((atendido) => {
        if (!atendido) {
          window.alert('La cámara directa no está disponible en este momento.');
        }
      })
      .catch(avisarErrorMedia);
  }

  async function accionPegar(): Promise<void> {
    const objetivo = activoRef.current;
    const insertarEnActivo = (texto: string): void => {
      if (objetivo && objetivo.tipo === 'texto') {
        insertarTexto(objetivo.id, texto);
        return;
      }
      const enfocado = document.activeElement;
      if (enfocado instanceof HTMLInputElement) {
        document.execCommand('insertText', false, texto.replace(/\s*\n\s*/g, ' '));
      }
    };

    try {
      if (typeof navigator.clipboard.read === 'function') {
        const elementos = await navigator.clipboard.read();
        for (const elemento of elementos) {
          const tipoImagen = elemento.types.find((tipo) => tipo.startsWith('image/'));
          if (tipoImagen) {
            manejarPegarImagen(objetivo ? objetivo.id : '', await elemento.getType(tipoImagen));
            return;
          }
        }
        for (const elemento of elementos) {
          if (elemento.types.includes('text/plain')) {
            const texto = await (await elemento.getType('text/plain')).text();
            if (texto !== '') {
              insertarEnActivo(texto);
              return;
            }
          }
        }
        window.alert('El portapapeles está vacío o tiene un formato no compatible.');
        return;
      }
      const texto = await navigator.clipboard.readText();
      if (texto === '') {
        window.alert('El portapapeles está vacío.');
        return;
      }
      insertarEnActivo(texto);
    } catch (error) {
      console.error('No se pudo leer el portapapeles', error);
      window.alert('No se pudo leer el portapapeles. Revisa los permisos de la aplicación.');
    }
  }

  function insertarTablaDesdeBarra(filas: number, columnas: number): void {
    const objetivo = activoRef.current;
    const ultimo = bloquesRef.current[bloquesRef.current.length - 1];
    const tabla = crearBloqueTabla(noteId, filas, columnas);
    insertarDespues(objetivo ? objetivo.id : ultimo ? ultimo.id : null, [tabla]);
    pedirFoco(tabla.id, 'inicio');
  }

  function deshacer(): void {
    const objetivo = activoRef.current;
    if (!objetivo) {
      return;
    }
    const bloque = bloquesRef.current.find((candidato) => candidato.id === objetivo.id);
    if (!bloque) {
      return;
    }
    const anterior = historial.deshacer(objetivo.id, bloque.content);
    if (anterior === null) {
      return;
    }
    cambiarContenido(objetivo.id, anterior, true, false);
    if (bloque.type === 'text') {
      pedirFoco(objetivo.id, 'fin');
    }
  }

  function rehacer(): void {
    const objetivo = activoRef.current;
    if (!objetivo) {
      return;
    }
    const bloque = bloquesRef.current.find((candidato) => candidato.id === objetivo.id);
    if (!bloque) {
      return;
    }
    const siguiente = historial.rehacer(objetivo.id, bloque.content);
    if (siguiente === null) {
      return;
    }
    cambiarContenido(objetivo.id, siguiente, true, false);
    if (bloque.type === 'text') {
      pedirFoco(objetivo.id, 'fin');
    }
  }

  function formatoEnLinea(comando: 'bold' | 'italic' | 'underline'): void {
    const objetivo = activoRef.current;
    if (!objetivo || objetivo.tipo !== 'texto') {
      return;
    }
    const elemento = elementoEditable(objetivo.id);
    if (!elemento) {
      return;
    }
    if (document.activeElement !== elemento) {
      elemento.focus();
    }
    document.execCommand(comando, false);
  }

  function aplicarColor(color: string | null): void {
    const objetivo = activoRef.current;
    if (!objetivo) {
      return;
    }
    if (objetivo.tipo === 'tabla') {
      modificarCeldaActiva(objetivo, (celda) => ({ ...celda, textColor: color }));
      return;
    }
    if (objetivo.tipo !== 'texto') {
      return;
    }
    const elemento = elementoEditable(objetivo.id);
    if (!elemento) {
      return;
    }
    if (document.activeElement !== elemento) {
      elemento.focus();
    }
    if (color === null) {
      quitarColorSeleccion(elemento);
      return;
    }
    document.execCommand('styleWithCSS', false, 'true');
    document.execCommand('foreColor', false, color);
  }

  function tablaActiva(): { bloque: TableBlock; objetivo: Extract<ObjetivoActivo, { tipo: 'tabla' }> } | null {
    const objetivo = activoRef.current;
    if (!objetivo || objetivo.tipo !== 'tabla') {
      return null;
    }
    const bloque = bloquesRef.current.find((candidato) => candidato.id === objetivo.id);
    if (!bloque || bloque.type !== 'table') {
      return null;
    }
    return { bloque, objetivo };
  }

  function rangoObjetivo(bloque: TableBlock, objetivo: { fila: number; col: number }): Rango {
    if (rango !== null && rango.id === bloque.id) {
      return expandirRango(bloque.content.cells, rango);
    }
    return rangoDeBloque(bloqueDe(bloque.content.cells, objetivo.fila, objetivo.col));
  }

  function modificarCeldaActiva(
    objetivo: Extract<ObjetivoActivo, { tipo: 'tabla' }>,
    transformar: (celda: TableCell) => TableCell,
  ): void {
    const bloque = bloquesRef.current.find((candidato) => candidato.id === objetivo.id);
    if (!bloque || bloque.type !== 'table') {
      return;
    }
    const area = rangoObjetivo(bloque, objetivo);
    const celdas = mapearRango(bloque.content.cells, area, transformar);
    cambiarContenido(objetivo.id, { ...bloque.content, cells: celdas }, true);
  }

  function siguienteCeldaTabla(): void {
    const actual = tablaActiva();
    if (!actual) {
      return;
    }
    const { bloque, objetivo } = actual;
    const resultado = siguienteCelda(bloque.content, objetivo.fila, objetivo.col);
    if (resultado.tabla !== bloque.content) {
      cambiarContenido(bloque.id, resultado.tabla, true);
    }
    setRango(null);
    setModoRango(null);
    pedirFoco(bloque.id, 'fin', { fila: resultado.fila, col: resultado.col });
  }

  function agregarFilaTabla(): void {
    const actual = tablaActiva();
    if (!actual) {
      return;
    }
    const { bloque, objetivo } = actual;
    const area = rangoObjetivo(bloque, objetivo);
    cambiarContenido(bloque.id, agregarFilaDespues(bloque.content, area.r2), true);
    setRango(null);
    setModoRango(null);
  }

  function agregarColumnaTabla(): void {
    const actual = tablaActiva();
    if (!actual) {
      return;
    }
    const { bloque, objetivo } = actual;
    const area = rangoObjetivo(bloque, objetivo);
    cambiarContenido(bloque.id, agregarColumnaDespues(bloque.content, area.c2), true);
    setRango(null);
    setModoRango(null);
  }

  function aplicarColorFondo(color: string | null): void {
    const actual = tablaActiva();
    if (!actual) {
      return;
    }
    modificarCeldaActiva(actual.objetivo, (celda) => ({ ...celda, bgColor: color }));
  }

  function aplicarModoBordes(modo: CellBorderMode): void {
    const actual = tablaActiva();
    if (!actual) {
      return;
    }
    const { bloque, objetivo } = actual;
    const area = rangoObjetivo(bloque, objetivo);
    cambiarContenido(
      bloque.id,
      { ...bloque.content, cells: aplicarBordes(bloque.content.cells, area, modo) },
      true,
    );
  }

  function accionCombinar(): void {
    const actual = tablaActiva();
    if (!actual) {
      return;
    }
    const { bloque, objetivo } = actual;
    const celdas = bloque.content.cells;

    if (rango !== null && rango.id === bloque.id) {
      const area = expandirRango(celdas, rango);
      setRango(null);
      setModoRango(null);
      if (contarCeldasVisibles(celdas, area) < 2) {
        return;
      }
      cambiarContenido(bloque.id, { ...bloque.content, cells: combinarRango(celdas, area) }, true);
      pedirFoco(bloque.id, 'fin', { fila: area.r1, col: area.c1 });
      return;
    }

    const ancla = anclaDe(celdas, objetivo.fila, objetivo.col);
    const principal = celdas[ancla.row][ancla.col];
    if (principal.rowSpan > 1 || principal.colSpan > 1) {
      cambiarContenido(
        bloque.id,
        { ...bloque.content, cells: descombinarCelda(celdas, ancla.row, ancla.col) },
        true,
      );
      setModoRango(null);
      return;
    }

    setModoRango((actualModo) => (actualModo === bloque.id ? null : bloque.id));
  }

  function elegirFinRango(id: string, fila: number, col: number): void {
    const actual = tablaActiva();
    if (!actual || actual.bloque.id !== id) {
      setModoRango(null);
      return;
    }
    const area = expandirRango(actual.bloque.content.cells, {
      r1: actual.objetivo.fila,
      c1: actual.objetivo.col,
      r2: fila,
      c2: col,
    });
    setRango({ id, ...area });
    setModoRango(null);
  }

  function insertarIgual(): void {
    const campo = document.activeElement;
    if (!(campo instanceof HTMLInputElement) || campo.dataset.celda === undefined) {
      return;
    }
    if (campo.value === '' || campo.value.startsWith('=')) {
      document.execCommand('insertText', false, '=');
      return;
    }
    campo.setSelectionRange(0, 0);
    document.execCommand('insertText', false, '=');
  }

  function alinear(alineacion: HorizontalAlign): void {
    const objetivo = activoRef.current;
    if (!objetivo) {
      return;
    }
    if (objetivo.tipo === 'tabla') {
      modificarCeldaActiva(objetivo, (celda) => ({ ...celda, align: alineacion }));
      return;
    }
    if (objetivo.tipo !== 'texto') {
      return;
    }
    const bloque = bloquesRef.current.find((candidato) => candidato.id === objetivo.id);
    if (bloque && bloque.type === 'text') {
      cambiarContenido(objetivo.id, { ...bloque.content, align: alineacion }, true);
    }
  }

  const deshacerRef = useRef(deshacer);
  const rehacerRef = useRef(rehacer);
  deshacerRef.current = deshacer;
  rehacerRef.current = rehacer;

  useEffect(() => {
    const contenedor = principal.current;
    if (!contenedor) {
      return undefined;
    }
    const manejar = (evento: Event): void => {
      const tipo = (evento as InputEvent).inputType;
      if (tipo === 'historyUndo') {
        evento.preventDefault();
        deshacerRef.current();
      } else if (tipo === 'historyRedo') {
        evento.preventDefault();
        rehacerRef.current();
      }
    };
    contenedor.addEventListener('beforeinput', manejar);
    return () => {
      contenedor.removeEventListener('beforeinput', manejar);
    };
  }, [existe]);

  const alEnfocarTexto = useCallback((id: string): void => {
    setActivo({ id, tipo: 'texto' });
  }, []);

  const alEnfocarCelda = useCallback((id: string, fila: number, col: number): void => {
    setActivo({ id, tipo: 'tabla', fila, col });
    setRango(null);
    setModoRango(null);
  }, []);

  const alEnfocarLeyenda = useCallback((id: string): void => {
    setActivo({ id, tipo: 'leyenda' });
  }, []);

  const alDesenfocar = useCallback((): void => {
    window.requestAnimationFrame(() => {
      const enfocado = document.activeElement;
      if (!(enfocado instanceof HTMLElement) || enfocado.closest('[data-bloque-id]') === null) {
        setActivo(null);
      }
    });
  }, []);

  const numeracion = useMemo(() => calcularNumeracion(bloques), [bloques]);

  if (!nota) {
    return null;
  }

  function enfocarPrimerTexto(): void {
    const primero = bloquesRef.current.find((bloque) => bloque.type === 'text');
    if (primero) {
      pedirFoco(primero.id, 'inicio');
    }
  }

  function enfocarFinal(): void {
    const ultimo = bloquesRef.current[bloquesRef.current.length - 1];
    if (ultimo && ultimo.type === 'text') {
      pedirFoco(ultimo.id, 'fin');
    }
  }

  function exportarPdf(): void {
    setMenuAbierto(false);
    if (!nota || exportando) {
      return;
    }
    setExportando(true);
    exportarNotaAPdf(nota, bloquesRef.current)
      .catch((error: unknown) => {
        const mensaje = error instanceof Error ? error.message : '';
        if (/cancel/i.test(mensaje)) {
          return;
        }
        console.error('No se pudo exportar la nota a PDF', error);
        window.alert('No se pudo exportar la nota a PDF.');
      })
      .finally(() => setExportando(false));
  }

  function confirmarEliminar(): void {
    if (window.confirm('¿Eliminar esta nota?')) {
      onDelete();
    }
  }

  const bloqueActivo = activo ? bloques.find((bloque) => bloque.id === activo.id) : undefined;
  let alineacionActiva: HorizontalAlign = 'left';
  if (bloqueActivo && bloqueActivo.type === 'text') {
    alineacionActiva = bloqueActivo.content.align;
  } else if (bloqueActivo && bloqueActivo.type === 'table' && activo && activo.tipo === 'tabla') {
    alineacionActiva = bloqueActivo.content.cells[activo.fila]?.[activo.col]?.align ?? 'left';
  }

  let modoCombinar: ModoCombinar = 'seleccionar';
  if (bloqueActivo && bloqueActivo.type === 'table' && activo && activo.tipo === 'tabla') {
    if (rango !== null && rango.id === bloqueActivo.id) {
      modoCombinar = 'combinar';
    } else {
      const ancla = anclaDe(bloqueActivo.content.cells, activo.fila, activo.col);
      const principal = bloqueActivo.content.cells[ancla.row]?.[ancla.col];
      if (principal && (principal.rowSpan > 1 || principal.colSpan > 1)) {
        modoCombinar = 'descombinar';
      }
    }
  }

  const primerTextoId = bloques.find((bloque) => bloque.type === 'text')?.id;
  const soloUnBloque = bloques.length === 1;

  return (
    <div className="flex h-full flex-col bg-fondo text-texto">
      <header className="flex shrink-0 items-center justify-between border-b border-borde px-2 pb-2 pt-[max(env(safe-area-inset-top),0.5rem)]">
        <button
          type="button"
          aria-label="Volver a la lista"
          onClick={onClose}
          className="flex h-10 w-10 items-center justify-center rounded-full text-xl"
        >
          ←
        </button>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setEscaneando(true)}
            className="rounded-full bg-superficie px-3 py-1.5 text-sm text-texto"
          >
            Escanear
          </button>
          <button
            type="button"
            aria-pressed={nota.isPinned}
            onClick={() => updateNote(noteId, { isPinned: !nota.isPinned })}
            className={`rounded-full px-3 py-1.5 text-sm ${
              nota.isPinned ? 'bg-acento text-white' : 'bg-superficie text-texto'
            }`}
          >
            {nota.isPinned ? 'Anclada' : 'Anclar'}
          </button>
          <button
            type="button"
            onClick={confirmarEliminar}
            className="rounded-full bg-superficie px-3 py-1.5 text-sm text-texto"
          >
            Eliminar
          </button>
          <div className="relative">
            <button
              type="button"
              aria-label="Más opciones"
              aria-haspopup="menu"
              aria-expanded={menuAbierto}
              onClick={() => setMenuAbierto((abierto) => !abierto)}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-superficie text-lg text-texto"
            >
              ⋯
            </button>
            {menuAbierto && (
              <div
                role="menu"
                className="absolute right-0 top-full z-30 mt-1 w-48 rounded-lg border border-borde bg-fondo p-1 shadow-lg"
              >
                <button
                  type="button"
                  role="menuitem"
                  disabled={exportando}
                  onClick={exportarPdf}
                  className="w-full rounded-md px-3 py-2 text-left text-sm text-texto disabled:opacity-50"
                >
                  {exportando ? 'Exportando…' : 'Exportar a PDF'}
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {pendientesIa.length > 0 && (
        <div role="status" className="shrink-0 border-b border-borde bg-superficie px-4 py-2 text-sm text-texto">
          {pendientesIa.map(({ item, error }) => (
            <div key={item.id} className="flex items-center justify-between gap-2 py-0.5">
              <span>
                {item.status === 'failed'
                  ? `Error de IA: ${error ?? 'no se pudo procesar el escaneo.'}`
                  : item.status === 'processing'
                    ? 'Procesando con IA…'
                    : 'Pendiente de IA: se transcribirá al recuperar la conexión.'}
              </span>
              {item.status === 'failed' && (
                <span className="flex shrink-0 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      void reintentarCola(noteId);
                    }}
                    className="rounded-full bg-acento px-3 py-1 text-xs text-white"
                  >
                    Reintentar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void descartarEscaneoPendiente(item.id);
                    }}
                    className="rounded-full border border-borde px-3 py-1 text-xs text-texto"
                  >
                    Descartar
                  </button>
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      <main ref={principal} className="flex-1 scroll-pb-20 overflow-y-auto px-4 py-4 pb-28">
        <input
          type="text"
          value={nota.title}
          onChange={(evento) => updateNote(noteId, { title: evento.target.value })}
          onKeyDown={(evento) => {
            if (evento.key === 'Enter') {
              evento.preventDefault();
              enfocarPrimerTexto();
            }
          }}
          placeholder="Título"
          aria-label="Título de la nota"
          enterKeyHint="next"
          className="w-full bg-transparent font-semibold text-texto outline-none placeholder:text-suave"
          style={{ fontSize: 'calc(var(--tamano-base) * 1.5)' }}
        />

        <div className="mt-4">
          <ColorPicker value={nota.color} onChange={(color) => updateNote(noteId, { color })} />
        </div>

        <div className="mt-4">
          <TagEditor note={nota} />
        </div>

        <div className="mt-6" aria-label="Contenido de la nota">
          {bloques.map((bloque, indice) => {
            switch (bloque.type) {
              case 'text':
                return (
                  <div key={bloque.id} data-bloque-id={bloque.id}>
                    <TextBlockView
                      bloque={bloque}
                      numero={numeracion[indice]}
                      marcador={
                        soloUnBloque || bloque.id === primerTextoId ? 'Escribe tus apuntes aquí' : ''
                      }
                      peticionFoco={peticion}
                      onFocoAtendido={atenderFoco}
                      onFoco={alEnfocarTexto}
                      onDesenfoque={alDesenfocar}
                      onCambio={manejarCambioTexto}
                      onAtajo={manejarAtajo}
                      onEnter={manejarEnter}
                      onRetrocesoInicio={manejarRetrocesoInicio}
                      onPegarTexto={insertarTexto}
                      onPegarImagen={manejarPegarImagen}
                    />
                  </div>
                );
              case 'table':
                return (
                  <MarcoBloque
                    key={bloque.id}
                    id={bloque.id}
                    etiqueta="tabla"
                    confirmar
                    onEliminar={eliminarBloque}
                  >
                    <TableBlockView
                      bloque={bloque}
                      celdaActiva={
                        activo && activo.tipo === 'tabla' && activo.id === bloque.id
                          ? { fila: activo.fila, col: activo.col }
                          : null
                      }
                      rango={rango !== null && rango.id === bloque.id ? rango : null}
                      modoRango={modoRango === bloque.id}
                      peticionFoco={peticion}
                      onFocoAtendido={atenderFoco}
                      onFoco={alEnfocarCelda}
                      onDesenfoque={alDesenfocar}
                      onCambio={(id, contenido, forzar) => cambiarContenido(id, contenido, forzar)}
                      onSiguienteCelda={siguienteCeldaTabla}
                      onElegirFinRango={elegirFinRango}
                    />
                  </MarcoBloque>
                );
              case 'image':
                return (
                  <MarcoBloque
                    key={bloque.id}
                    id={bloque.id}
                    etiqueta="imagen"
                    confirmar
                    onEliminar={eliminarBloque}
                  >
                    <ImageBlockView
                      bloque={bloque}
                      onFoco={alEnfocarLeyenda}
                      onDesenfoque={alDesenfocar}
                      onCambio={(id, contenido, forzar) => cambiarContenido(id, contenido, forzar)}
                    />
                  </MarcoBloque>
                );
              case 'divider':
                return (
                  <MarcoBloque
                    key={bloque.id}
                    id={bloque.id}
                    etiqueta="divisor"
                    confirmar={false}
                    onEliminar={eliminarBloque}
                  >
                    <DividerBlockView />
                  </MarcoBloque>
                );
              case 'original_scan_accordion':
                return (
                  <MarcoBloque
                    key={bloque.id}
                    id={bloque.id}
                    etiqueta="fotos originales"
                    confirmar
                    onEliminar={eliminarBloque}
                  >
                    <ScanAccordionBlockView
                      bloque={bloque}
                      onCambio={(
                        id: string,
                        contenido: OriginalScanAccordionContent,
                        forzar: boolean,
                      ) => cambiarContenido(id, contenido, forzar)}
                    />
                  </MarcoBloque>
                );
            }
          })}
        </div>

        <div
          aria-hidden="true"
          onClick={enfocarFinal}
          className="min-h-[30vh]"
        />
      </main>

      <EditorToolbar
        visible={cargado && activo !== null}
        desplazamientoTeclado={desplazamientoTeclado}
        puedeDeshacer={activo !== null && historial.puedeDeshacer(activo.id)}
        puedeRehacer={activo !== null && historial.puedeRehacer(activo.id)}
        alineacion={alineacionActiva}
        onInsertarTabla={insertarTablaDesdeBarra}
        onCamara={accionCamara}
        onPegar={() => {
          void accionPegar();
        }}
        onDeshacer={deshacer}
        onRehacer={rehacer}
        onNegrita={() => formatoEnLinea('bold')}
        onCursiva={() => formatoEnLinea('italic')}
        onSubrayado={() => formatoEnLinea('underline')}
        onColor={aplicarColor}
        onAlinear={alinear}
        peticionSelectorTabla={peticionSelectorTabla}
        contextoCelda={activo !== null && activo.tipo === 'tabla'}
        modoCombinar={modoCombinar}
        onSiguienteCelda={siguienteCeldaTabla}
        onAgregarFila={agregarFilaTabla}
        onAgregarColumna={agregarColumnaTabla}
        onColorFondo={aplicarColorFondo}
        onBordes={aplicarModoBordes}
        onCombinar={accionCombinar}
        onInsertarIgual={insertarIgual}
      />

      {escaneando && <ScanSessionScreen noteId={noteId} onClose={() => setEscaneando(false)} />}
    </div>
  );
}
