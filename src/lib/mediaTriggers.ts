import type { ImageBlockContent } from '../types/note';

export interface ContextoMedia {
  noteId: string;
  despuesDeBloqueId: string | null;
  insertarImagen: (contenido: ImageBlockContent, despuesDeBloqueId: string | null) => string;
}

export type ManejadorCamara = (contexto: ContextoMedia) => Promise<void> | void;
export type ManejadorImagenPortapapeles = (
  contexto: ContextoMedia,
  imagen: Blob,
) => Promise<void> | void;

let manejadorCamara: ManejadorCamara | null = null;
let manejadorImagenPortapapeles: ManejadorImagenPortapapeles | null = null;

export function registrarManejadorCamara(manejador: ManejadorCamara | null): void {
  manejadorCamara = manejador;
}

export function registrarManejadorImagenPortapapeles(
  manejador: ManejadorImagenPortapapeles | null,
): void {
  manejadorImagenPortapapeles = manejador;
}

export async function dispararCamara(contexto: ContextoMedia): Promise<boolean> {
  if (!manejadorCamara) {
    return false;
  }
  await manejadorCamara(contexto);
  return true;
}

export async function dispararImagenPortapapeles(
  contexto: ContextoMedia,
  imagen: Blob,
): Promise<boolean> {
  if (!manejadorImagenPortapapeles) {
    return false;
  }
  await manejadorImagenPortapapeles(contexto, imagen);
  return true;
}
