import {
  crearBloqueTabla,
  crearBloqueTexto,
} from '../lib/blocks';
import { leerGeminiApiKey, leerGeminiModelo } from '../lib/settings';
import { normalizeTag } from '../lib/tags';
import { plainTextToHtml } from '../lib/text';
import type { Block, TextLineFormat } from '../types/note';
import { leerImagenBase64 } from './imageService';

export type TipoErrorGemini = 'sin_clave' | 'red' | 'api' | 'respuesta';

export class ErrorGemini extends Error {
  readonly tipo: TipoErrorGemini;
  readonly estado: number | null;

  constructor(tipo: TipoErrorGemini, mensaje: string, estado: number | null = null) {
    super(mensaje);
    this.name = 'ErrorGemini';
    this.tipo = tipo;
    this.estado = estado;
  }
}

export type TipoBloqueEscaneado =
  | 'paragraph'
  | 'heading1'
  | 'heading2'
  | 'bullet'
  | 'numbered'
  | 'checklist'
  | 'table';

export interface BloqueEscaneado {
  type: TipoBloqueEscaneado;
  text: string;
  checked: boolean;
  tableRows: string[][];
}

export interface ResultadoEscaneo {
  suggestedTitle: string;
  suggestedTags: string[];
  blocks: BloqueEscaneado[];
}

const URL_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const TIEMPO_MAXIMO_MS = 150_000;
const MAX_ETIQUETAS = 3;
const MAX_FILAS_TABLA = 40;
const MAX_COLUMNAS_TABLA = 12;
const TIPOS_VALIDOS: readonly TipoBloqueEscaneado[] = [
  'paragraph',
  'heading1',
  'heading2',
  'bullet',
  'numbered',
  'checklist',
  'table',
];

const INSTRUCCION_SISTEMA = `Eres un transcriptor experto de apuntes escritos a mano y de documentos fotografiados.
Recibirás una o varias fotos de páginas, ya ordenadas: la primera imagen es la primera página.
Transcribe TODO el contenido manteniendo el orden de lectura y el orden de las páginas, sin resumir ni inventar texto.
Conserva el idioma original. Si una palabra es ilegible escribe [ilegible].
Si un párrafo continúa en la página siguiente, únelo en un solo bloque.
Clasifica cada fragmento en un bloque:
- "heading1" para el título principal y "heading2" para subtítulos.
- "paragraph" para texto corrido (una sola línea de texto por bloque, sin saltos de línea).
- "bullet" para listas con viñetas, "numbered" para listas numeradas y "checklist" para casillas de verificación. En las listas escribe un elemento por línea, sin el símbolo ni el número, y usa "checked" en true solo si la casilla está marcada.
- "table" para cualquier cuadro, tabla o cuadrícula dibujada a mano. Reconstruye cada fila en "tableRows" con una entrada "cells" por columna; todas las filas deben tener el mismo número de celdas y las celdas vacías van como cadena vacía. No pongas texto en "text" para las tablas.
Además sugiere un título breve y descriptivo en "suggestedTitle" y hasta 3 etiquetas cortas en minúsculas en "suggestedTags".
Responde únicamente con el JSON que pide el esquema.`;

const ESQUEMA_RESPUESTA = {
  type: 'OBJECT',
  properties: {
    suggestedTitle: { type: 'STRING' },
    suggestedTags: { type: 'ARRAY', items: { type: 'STRING' }, maxItems: MAX_ETIQUETAS },
    blocks: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          type: { type: 'STRING', format: 'enum', enum: [...TIPOS_VALIDOS] },
          text: { type: 'STRING' },
          checked: { type: 'BOOLEAN' },
          tableRows: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: { cells: { type: 'ARRAY', items: { type: 'STRING' } } },
              required: ['cells'],
            },
          },
        },
        required: ['type'],
        propertyOrdering: ['type', 'text', 'checked', 'tableRows'],
      },
    },
  },
  required: ['suggestedTitle', 'suggestedTags', 'blocks'],
  propertyOrdering: ['suggestedTitle', 'suggestedTags', 'blocks'],
};

interface RespuestaGemini {
  candidates?: Array<{
    finishReason?: string;
    content?: { parts?: Array<{ text?: string; thought?: boolean }> };
  }>;
  promptFeedback?: { blockReason?: string };
  error?: { message?: string; status?: string };
}

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

function mensajeDeEstado(estado: number, detalle: string, modelo: string): string {
  if (estado === 404) {
    return `El modelo «${modelo}» no existe o fue retirado. Cámbialo en Ajustes.`;
  }
  if (estado === 401 || estado === 403 || /api key/i.test(detalle)) {
    return 'Gemini rechazó la API Key. Revísala en Ajustes.';
  }
  if (estado === 429) {
    return 'Se alcanzó el límite de uso de Gemini. Inténtalo de nuevo en unos minutos.';
  }
  if (estado >= 500) {
    return 'El servicio de Gemini no está disponible en este momento. Inténtalo más tarde.';
  }
  return detalle !== '' ? `Gemini devolvió un error: ${detalle}` : `Gemini devolvió el error ${estado}.`;
}

function validarBloque(crudo: unknown): BloqueEscaneado | null {
  if (!esObjeto(crudo)) {
    return null;
  }
  const tipo = TIPOS_VALIDOS.find((candidato) => candidato === crudo.type);
  if (!tipo) {
    return null;
  }
  const filas: string[][] = [];
  if (Array.isArray(crudo.tableRows)) {
    for (const fila of crudo.tableRows) {
      if (esObjeto(fila) && Array.isArray(fila.cells)) {
        filas.push(fila.cells.map((celda) => (typeof celda === 'string' ? celda : String(celda ?? ''))));
      }
    }
  }
  return {
    type: tipo,
    text: typeof crudo.text === 'string' ? crudo.text : '',
    checked: crudo.checked === true,
    tableRows: filas,
  };
}

export function validarRespuesta(crudo: unknown): ResultadoEscaneo {
  if (!esObjeto(crudo) || !Array.isArray(crudo.blocks)) {
    throw new ErrorGemini('respuesta', 'La IA devolvió una respuesta con un formato inesperado.');
  }
  const etiquetas: string[] = [];
  if (Array.isArray(crudo.suggestedTags)) {
    for (const etiqueta of crudo.suggestedTags) {
      const limpia = typeof etiqueta === 'string' ? normalizeTag(etiqueta) : '';
      if (limpia !== '' && !etiquetas.includes(limpia) && etiquetas.length < MAX_ETIQUETAS) {
        etiquetas.push(limpia);
      }
    }
  }
  const bloques = crudo.blocks
    .map((bloque) => validarBloque(bloque))
    .filter((bloque): bloque is BloqueEscaneado => bloque !== null);

  return {
    suggestedTitle: typeof crudo.suggestedTitle === 'string' ? crudo.suggestedTitle.trim() : '',
    suggestedTags: etiquetas,
    blocks: bloques,
  };
}

export async function escanearPaginas(
  uris: string[],
  alProgreso?: (mensaje: string) => void,
): Promise<ResultadoEscaneo> {
  if (uris.length === 0) {
    throw new ErrorGemini('respuesta', 'No hay páginas para escanear.');
  }
  const clave = (await leerGeminiApiKey()).trim();
  if (clave === '') {
    throw new ErrorGemini('sin_clave', 'Falta la API Key de Gemini. Guárdala en Ajustes.');
  }
  const modelo = await leerGeminiModelo();

  alProgreso?.('Preparando las páginas…');
  const partes: unknown[] = [];
  for (let indice = 0; indice < uris.length; indice += 1) {
    let imagen: { data: string; mimeType: string };
    try {
      imagen = await leerImagenBase64(uris[indice]);
    } catch (error) {
      console.error('No se pudo leer una página del escaneo', error);
      throw new ErrorGemini('respuesta', `No se pudo leer la foto de la página ${indice + 1}.`);
    }
    partes.push({ text: `Página ${indice + 1} de ${uris.length}:` });
    partes.push({ inlineData: { mimeType: imagen.mimeType, data: imagen.data } });
  }

  const controlador = new AbortController();
  const temporizador = window.setTimeout(() => controlador.abort(), TIEMPO_MAXIMO_MS);

  alProgreso?.('Transcribiendo con Gemini…');
  let respuesta: Response;
  try {
    respuesta = await fetch(`${URL_BASE}/${encodeURIComponent(modelo)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': clave },
      signal: controlador.signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: INSTRUCCION_SISTEMA }] },
        contents: [{ role: 'user', parts: partes }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
          responseSchema: ESQUEMA_RESPUESTA,
        },
      }),
    });
  } catch (error) {
    console.error('No se pudo contactar con Gemini', error);
    throw new ErrorGemini('red', 'No se pudo conectar con Gemini. Revisa tu conexión a internet.');
  } finally {
    window.clearTimeout(temporizador);
  }

  let cuerpo: RespuestaGemini;
  try {
    cuerpo = (await respuesta.json()) as RespuestaGemini;
  } catch {
    if (!respuesta.ok) {
      throw new ErrorGemini('api', mensajeDeEstado(respuesta.status, '', modelo), respuesta.status);
    }
    throw new ErrorGemini('respuesta', 'La respuesta de Gemini no se pudo leer.');
  }

  if (!respuesta.ok) {
    const detalle = cuerpo.error?.message ?? '';
    throw new ErrorGemini('api', mensajeDeEstado(respuesta.status, detalle, modelo), respuesta.status);
  }

  const candidato = cuerpo.candidates?.[0];
  const texto = (candidato?.content?.parts ?? [])
    .filter((parte) => parte.thought !== true && typeof parte.text === 'string')
    .map((parte) => parte.text)
    .join('');

  if (texto.trim() === '') {
    const motivo = cuerpo.promptFeedback?.blockReason ?? candidato?.finishReason ?? 'sin contenido';
    throw new ErrorGemini('respuesta', `Gemini no devolvió texto (${motivo}).`);
  }

  let json: unknown;
  try {
    json = JSON.parse(texto);
  } catch {
    throw new ErrorGemini(
      'respuesta',
      'La respuesta de la IA llegó incompleta. Prueba con menos páginas.',
    );
  }
  return validarRespuesta(json);
}

const FORMATO_POR_TIPO: Record<Exclude<TipoBloqueEscaneado, 'table'>, TextLineFormat> = {
  paragraph: 'paragraph',
  heading1: 'h1',
  heading2: 'h2',
  bullet: 'bullet',
  numbered: 'numbered',
  checklist: 'checklist',
};

function quitarMarcador(linea: string): string {
  return linea.replace(/^\s*(?:[-*•▪◦]|\d+[.)]|\[[ xX]?\])\s+/, '').trim();
}

function textoDeCelda(valor: string): string {
  const limpio = valor.replace(/\s*\n\s*/g, ' ').trim();
  return limpio.startsWith('=') ? `'${limpio}` : limpio;
}

export function convertirABloques(noteId: string, resultado: ResultadoEscaneo): Block[] {
  const bloques: Block[] = [];

  for (const bloque of resultado.blocks) {
    if (bloque.type === 'table') {
      const filas = bloque.tableRows.slice(0, MAX_FILAS_TABLA);
      const columnas = Math.min(
        MAX_COLUMNAS_TABLA,
        filas.reduce((maximo, fila) => Math.max(maximo, fila.length), 0),
      );
      if (filas.length === 0 || columnas === 0) {
        continue;
      }
      const tabla = crearBloqueTabla(noteId, filas.length, columnas);
      filas.forEach((fila, indiceFila) => {
        for (let indiceCol = 0; indiceCol < columnas; indiceCol += 1) {
          tabla.content.cells[indiceFila][indiceCol].value = textoDeCelda(fila[indiceCol] ?? '');
        }
      });
      bloques.push(tabla);
      continue;
    }

    const formato = FORMATO_POR_TIPO[bloque.type];
    const esLista = bloque.type === 'bullet' || bloque.type === 'numbered' || bloque.type === 'checklist';
    const lineas = esLista
      ? bloque.text.split(/\r?\n/).map(quitarMarcador)
      : [bloque.text.replace(/\s*\r?\n\s*/g, ' ').trim()];

    for (const linea of lineas) {
      if (linea === '') {
        continue;
      }
      bloques.push(
        crearBloqueTexto(noteId, {
          format: formato,
          html: plainTextToHtml(linea),
          text: linea,
          checked: bloque.type === 'checklist' && bloque.checked,
        }),
      );
    }
  }

  return bloques;
}
