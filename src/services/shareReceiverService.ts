import { Capacitor, registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
import { Filesystem } from '@capacitor/filesystem';
import {
  asegurarBloqueFinalTexto,
  crearBloqueImagen,
  crearBloqueTexto,
} from '../lib/blocks';
import { plainTextToHtml } from '../lib/text';
import type { Block } from '../types/note';
import { guardarBlobComoImagen } from './imageService';
import { createNote, mutateBlocks, updateNote } from './notesService';

interface CompartidoNativo {
  text?: string;
  subject?: string;
  images?: string[];
}

interface ShareReceiverPlugin {
  addListener(
    evento: 'shareReceived',
    alRecibir: (datos: CompartidoNativo) => void,
  ): Promise<PluginListenerHandle>;
}

export interface ContenidoCompartido {
  texto: string;
  asunto: string;
  imagenes: string[];
}

export type DestinoCompartido = { tipo: 'nueva' } | { tipo: 'existente'; noteId: string };

const ShareReceiver = registerPlugin<ShareReceiverPlugin>('ShareReceiver');

export async function escucharCompartidos(
  alRecibir: (contenido: ContenidoCompartido) => void,
): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    return;
  }
  await ShareReceiver.addListener('shareReceived', (datos) => {
    const contenido: ContenidoCompartido = {
      texto: typeof datos.text === 'string' ? datos.text : '',
      asunto: typeof datos.subject === 'string' ? datos.subject : '',
      imagenes: Array.isArray(datos.images) ? datos.images.filter((ruta) => typeof ruta === 'string') : [],
    };
    if (contenido.texto.trim() !== '' || contenido.imagenes.length > 0) {
      alRecibir(contenido);
    }
  });
}

async function descartarTemporal(ruta: string): Promise<void> {
  try {
    await Filesystem.deleteFile({ path: ruta });
  } catch (error) {
    console.error('No se pudo borrar el archivo temporal compartido', error);
  }
}

async function comprimirCompartida(ruta: string): Promise<Block | null> {
  try {
    const respuesta = await fetch(Capacitor.convertFileSrc(ruta));
    if (!respuesta.ok) {
      return null;
    }
    const guardada = await guardarBlobComoImagen(await respuesta.blob());
    return crearBloqueImagen('', {
      uri: guardada.uri,
      caption: '',
      width: guardada.width,
      height: guardada.height,
    });
  } catch (error) {
    console.error('No se pudo procesar una imagen compartida', error);
    return null;
  } finally {
    void descartarTemporal(ruta);
  }
}

function bloquesDeTexto(texto: string): Block[] {
  return texto
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((linea) => linea.trimEnd())
    .filter((linea, indice, lineas) => linea !== '' || (indice > 0 && lineas[indice - 1] !== ''))
    .map((linea) =>
      crearBloqueTexto('', { html: plainTextToHtml(linea), text: linea }),
    );
}

export async function importarCompartido(
  contenido: ContenidoCompartido,
  destino: DestinoCompartido,
): Promise<string> {
  const bloquesNuevos: Block[] = bloquesDeTexto(contenido.texto);
  let fallidas = 0;
  for (const ruta of contenido.imagenes) {
    const bloque = await comprimirCompartida(ruta);
    if (bloque) {
      bloquesNuevos.push(bloque);
    } else {
      fallidas += 1;
    }
  }
  if (bloquesNuevos.length === 0) {
    throw new Error(
      fallidas > 0 ? 'No se pudieron procesar las imágenes recibidas.' : 'No hay contenido para guardar.',
    );
  }

  let noteId: string;
  if (destino.tipo === 'nueva') {
    const nota = await createNote();
    noteId = nota.id;
    if (contenido.asunto.trim() !== '') {
      updateNote(noteId, { title: contenido.asunto.trim() });
    }
  } else {
    noteId = destino.noteId;
  }

  const aplicado = await mutateBlocks(noteId, (bloques) => {
    const ultimo = bloques[bloques.length - 1];
    const base =
      ultimo !== undefined &&
      ultimo.type === 'text' &&
      ultimo.content.format === 'paragraph' &&
      ultimo.content.text.trim() === ''
        ? bloques.slice(0, -1)
        : bloques;
    return asegurarBloqueFinalTexto(noteId, [...base, ...bloquesNuevos]);
  });
  if (!aplicado) {
    throw new Error('La nota de destino ya no existe.');
  }
  return noteId;
}
